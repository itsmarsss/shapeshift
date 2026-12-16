import { create } from "zustand";
import { MODEL_IDS, type ModelId } from "@shapeshift/shared/assistant/models";
import { useSettings } from "../settings/store";
import { nanoid } from "nanoid";
import { useScene, type SceneState } from "../scene/store";
import { useAccount } from "../account/store";
import { useFirstSteps } from "../components/firstStepsStore";
import { runTurn } from "./agent";
import { newTurnContext, type Activity, type TurnContext } from "./executor";
import type { AgentInfo, WireMessage } from "@shapeshift/shared/assistant/protocol";
import { AgentError, fetchAgentInfo, httpTransport, isQuota, type Transport } from "./transport";
import { loadChat, saveChat } from "./persist";
import { onRoomChat, sendChatTurn, useCollab } from "../collab/session";
import type { SharedTurn } from "@shapeshift/shared/collab/protocol";
import { track } from "../telemetry";
import { loadCsg } from "../scene/csg";
import { STAGGER_MS } from "../scene/spawn";
import { showIfOffscreen } from "../viewport/frame";
import { routeQuickCommand } from "./quickCommands";
import { runQuickCommand } from "./runQuickCommand";

type HistoryEntry = SceneState["past"][number];

export type Attachment = { data: string; thumbnail: string };

export type TurnItem = { kind: "text"; text: string } | { kind: "thinking"; text: string } | { kind: "activity"; activities: Activity[] };

export type TurnStatus = "running" | "done" | "error" | "stopped";

export type Turn = {
    id: string;
    // Who asked, when the turn happened in a shared room.
    author?: SharedTurn["author"];
    // Asked by someone else in the room; shown read-only.
    remote?: boolean;
    prompt: string;
    // Thumbnails of the pictures attached to the prompt.
    attachments?: string[];
    items: TurnItem[];
    status: TurnStatus;
    // `quota` is set when the monthly allowance ran out, or a visitor hit a
    // shared daily limit, to offer a way to get more.
    // `code` says why, so a busy or unset-up assistant can offer what works without it.
    error?: { message: string; retryable: boolean; quota?: boolean; code?: AgentError["code"] };
    // Done by the editor itself (a quick command like "make it red"), without
    // asking the model or using a prompt. `done` is false when it couldn't.
    local?: { done: boolean };
    // The objects the reply added or changed, which its fix chips check.
    touched?: string[];
    note?: string;
    // Stopped partway through a big job; "Keep going" picks it up.
    paused?: boolean;
    writing: string | null;
    entry?: HistoryEntry;
    startedAt: number;
    finishedAt?: number;
};

// How many things a turn changed in the scene.
export const countChanges = (turn: Turn) =>
    turn.items.reduce((n, item) => n + (item.kind === "activity" ? item.activities.filter((a) => a.changed).length : 0), 0);

// This person's newest message that went to the model. Quick commands after a
// failed reply don't take away its Retry.
export function lastAsked(turns: Turn[]): Turn | undefined {
    for (let i = turns.length - 1; i >= 0; i--) if (!turns[i].remote && !turns[i].local) return turns[i];
}

// Models offered by the server that aren't shown to people: they're for the
// Model lab, and stop early too often for beginners.
export const HIDDEN_MODELS: readonly string[] = ["gpt-oss"];

type AssistantState = {
    turns: Turn[];
    running: boolean;
    info: AgentInfo | null;
    // True for a few moments after New chat, while it can still be undone.
    cleared: boolean;
    send: (prompt: string, attachments?: Attachment[]) => void;
    // Does a message as a quick command, when it clearly is one. True when it did.
    quick: (message: string) => boolean;
    retry: () => void;
    stop: () => void;
    reset: () => void;
    undoReset: () => void;
    forgetReset: () => void;
    undoTurn: (id: string) => void;
    redoTurn: (id: string) => void;
    loadInfo: () => void;
};

const saved = typeof localStorage === "undefined" ? null : loadChat();

// The model-facing transcript. Not reactive: the UI renders `turns` instead.
let conversation: WireMessage[] = saved?.conversation ?? [];
let controller: AbortController | null = null;
const lastSaved = saved?.turns[saved.turns.length - 1];
// Lets Retry pick up a turn that failed before the page was reloaded.
let context: TurnContext | null = lastSaved?.status === "error" ? newTurnContext(`assistant:${lastSaved.id}`) : null;
// Sends the model picked in Settings with each step; the server checks it.
const pickedModel: Transport = (request, handlers, signal) => {
    const model = useSettings.getState().assistantModel;
    const usable = (MODEL_IDS as readonly string[]).includes(model) && !HIDDEN_MODELS.includes(model);
    return httpTransport({ ...request, ...(usable ? { model: model as ModelId } : {}) }, handlers, signal);
};
let transport: Transport = pickedModel;
// The chat as it was before New chat, until it's undone or forgotten.
let beforeReset: { conversation: WireMessage[]; context: TurnContext | null; turns: Turn[] } | null = null;

export function setTransportForTests(t: Transport) {
    transport = t;
}

const TOOL_LABELS: Record<string, string> = {
    add: "Adding",
    remove: "Removing",
    duplicate: "Duplicating",
    transform: "Positioning",
    material: "Styling",
    rename: "Renaming",
    boolean: "Combining",
    inspect: "Inspecting",
    select: "Selecting",
    undo: "Undoing",
};

export const useAssistant = create<AssistantState>()((set, get) => {
    const patchTurn = (id: string, fn: (t: Turn) => Partial<Turn>) =>
        set((s) => ({ turns: s.turns.map((t) => (t.id === id ? { ...t, ...fn(t) } : t)) }));

    async function drive(turnId: string, prompt?: string, images?: string[]) {
        controller = new AbortController();
        const ctx = context!;
        set({ running: true });
        try {
            const { stop } = await runTurn({
                conversation,
                prompt,
                images,
                transport,
                signal: controller.signal,
                ctx,
                handlers: {
                    onText: (text) => (
                        flushPaced(turnId),
                        patchTurn(turnId, (t) => {
                            const last = t.items[t.items.length - 1];
                            const items =
                                last?.kind === "text"
                                    ? [...t.items.slice(0, -1), { kind: "text" as const, text: last.text + text }]
                                    : [...t.items, { kind: "text" as const, text }];
                            return { items };
                        })
                    ),
                    onThinking: (text) => (
                        flushPaced(turnId),
                        patchTurn(turnId, (t) => {
                            const last = t.items[t.items.length - 1];
                            const items =
                                last?.kind === "thinking"
                                    ? [...t.items.slice(0, -1), { kind: "thinking" as const, text: last.text + text }]
                                    : [...t.items, { kind: "thinking" as const, text }];
                            return { items };
                        })
                    ),
                    onToolStart: (name) => patchTurn(turnId, () => ({ writing: TOOL_LABELS[name] ?? "Working" })),
                    // Listed one at a time, in step with the shapes growing in,
                    // so a build reads as it happens rather than all at once.
                    onActivities: (activities) =>
                        pace(turnId, activities, (one) =>
                            patchTurn(turnId, (t) => {
                                const last = t.items[t.items.length - 1];
                                const items =
                                    last?.kind === "activity"
                                        ? [...t.items.slice(0, -1), { kind: "activity" as const, activities: [...last.activities, one] }]
                                        : [...t.items, { kind: "activity" as const, activities: [one] }];
                                return { items, writing: null };
                            }),
                        ),
                },
            });
            const note =
                stop === "max_steps"
                    ? "That was a big job, so I paused partway."
                    : stop === "max_tokens"
                      ? "My reply got cut off. Try asking for less at once."
                      : stop === "refusal"
                        ? "I can't help with that one. Try describing it another way."
                        : undefined;
            flushPaced(turnId);
            patchTurn(turnId, () => ({ status: "done", note, paused: stop === "max_steps" || undefined, error: undefined }));
        } catch (err) {
            const error = err instanceof AgentError ? err : new AgentError("internal", "Something went wrong.");
            if (error.code === "aborted") patchTurn(turnId, () => ({ status: "stopped", error: undefined }));
            else
                patchTurn(turnId, () => ({
                    status: "error",
                    error: {
                        message: error.message,
                        retryable: error.code !== "bad_request" && error.code !== "not_configured" && !isQuota(error.code),
                        ...(isQuota(error.code) ? { quota: true } : {}),
                        code: error.code,
                    },
                }));
            if (error.code !== "aborted" && !(err instanceof AgentError)) console.error(err);
        } finally {
            void useAccount.getState().refreshUsage();
            const scene = useScene.getState();
            scene.endCoalesce();
            // Select what the turn made when it made one thing, so "it" means that next.
            const made = ctx.created.filter((id) => scene.doc.objects.some((o) => o.id === id));
            if (made.length === 1) scene.select(made[0]);
            if (made.length) showIfOffscreen(made);
            const entry = ctx.changed ? scene.past[scene.past.length - 1] : undefined;
            // The first-steps "ask" step is done once a prompt has built something, not when it was sent.
            if (ctx.changed) useFirstSteps.getState().mark("ask");
            const touched = ctx.changed ? [...ctx.touched] : undefined;
            patchTurn(turnId, (t) => ({ writing: null, finishedAt: Date.now(), entry: entry ?? t.entry, touched: touched ?? t.touched }));
            controller = null;
            set({ running: false });
            saveChat({ conversation, turns: get().turns.filter((t) => !t.remote) });
        }
    }

    return {
        turns: saved?.turns ?? [],
        running: false,
        info: null,
        cleared: false,

        send: (raw, attachments = []) => {
            // Short commands are done here, with no prompt used. Pictures
            // always go to the model.
            if (!attachments.length && get().quick(raw)) return;
            track("assistant_prompt");
            get().forgetReset();
            // The assistant may combine shapes; have the cutting library ready.
            void loadCsg();
            const prompt = raw.trim() || (attachments.length ? "Build this." : "");
            if (!prompt || get().running) return;
            const id = nanoid(8);
            context = newTurnContext(`assistant:${id}`);
            const collab = useCollab.getState();
            const author = collab.status === "live" && collab.you ? { id: collab.you.id, name: collab.name || collab.you.name, color: collab.you.color } : undefined;
            set((s) => ({
                turns: [
                    ...s.turns,
                    {
                        id,
                        ...(author ? { author } : {}),
                        prompt,
                        ...(attachments.length ? { attachments: attachments.map((a) => a.thumbnail) } : {}),
                        items: [],
                        status: "running",
                        writing: null,
                        startedAt: Date.now(),
                    },
                ],
            }));
            void drive(id, prompt, attachments.map((a) => a.data));
        },

        quick: (raw) => {
            const message = raw.trim();
            if (!message || get().running) return false;
            const before = useScene.getState();
            const command = routeQuickCommand(message, before.selectedIds.length);
            if (!command) return false;
            const startedAt = Date.now();
            const top = before.past[before.past.length - 1];
            const result = runQuickCommand(command);
            // Closing the assistant needs no reply.
            if (!result.text) return true;
            const after = useScene.getState();
            const newTop = after.past[after.past.length - 1];
            // Its own undo step, so the turn's Undo button works like a reply's.
            const entry = command.type !== "undo" && command.type !== "redo" && newTop !== top ? newTop : undefined;
            const collab = useCollab.getState();
            const author = collab.status === "live" && collab.you ? { id: collab.you.id, name: collab.name || collab.you.name, color: collab.you.color } : undefined;
            const turn: Turn = {
                id: nanoid(8),
                ...(author ? { author } : {}),
                prompt: message,
                items: [{ kind: "text", text: result.text }],
                status: "done",
                local: { done: result.done },
                writing: null,
                startedAt,
                finishedAt: Date.now(),
                ...(entry ? { entry } : {}),
            };
            get().forgetReset();
            set((s) => ({ turns: [...s.turns, turn] }));
            saveChat({ conversation, turns: get().turns.filter((t) => !t.remote) });
            return true;
        },

        retry: () => {
            const last = lastAsked(get().turns);
            if (!last || last.status !== "error" || get().running || !context) return;
            patchTurn(last.id, () => ({ status: "running", error: undefined }));
            void drive(last.id);
        },

        stop: () => controller?.abort(),

        reset: () => {
            controller?.abort();
            const local = get().turns.filter((t) => !t.remote);
            // Kept for a moment so New chat can be undone.
            // A reply that was still coming in can't pick up again, so it comes back stopped.
            const kept = local.map((t): Turn => (t.status === "running" ? { ...t, status: "stopped", writing: null, finishedAt: t.finishedAt ?? Date.now() } : t));
            beforeReset = kept.length ? { conversation, context, turns: kept } : null;
            conversation = [];
            context = null;
            set({ turns: [], running: false, cleared: !!beforeReset });
            saveChat({ conversation, turns: [] });
        },

        undoReset: () => {
            if (!beforeReset || get().running) return;
            ({ conversation, context } = beforeReset);
            const turns = beforeReset.turns;
            beforeReset = null;
            set((s) => ({ turns: [...turns, ...s.turns].sort((a, b) => a.startedAt - b.startedAt), cleared: false }));
            saveChat({ conversation, turns });
        },

        forgetReset: () => {
            beforeReset = null;
            if (get().cleared) set({ cleared: false });
        },

        undoTurn: (id) => {
            const turn = get().turns.find((t) => t.id === id);
            const scene = useScene.getState();
            if (!turn?.entry || scene.past[scene.past.length - 1] !== turn.entry) return;
            scene.undo();
            // Re-render so the button can flip to redo.
            patchTurn(id, () => ({}));
        },

        redoTurn: (id) => {
            const turn = get().turns.find((t) => t.id === id);
            const scene = useScene.getState();
            if (!turn?.entry || scene.future[0] !== turn.entry) return;
            scene.redo();
            patchTurn(id, () => ({}));
        },

        loadInfo: () => {
            if (get().info) return;
            void fetchAgentInfo().then((info) => info && set({ info }));
        },
    };
});

export function resetConversationForTests() {
    useAssistant.getState().reset();
}

// Shared rooms: send this user's turns as they change, and show everyone
// else's.

function toShared(t: Turn): SharedTurn | null {
    if (!t.author) return null;
    return {
        id: t.id,
        author: t.author,
        prompt: t.prompt,
        // Thinking stays with whoever asked; the room sees the reply and the changes.
        items: t.items.flatMap((item): SharedTurn["items"] =>
            item.kind === "thinking" ? [] : item.kind === "text"
                ? [item]
                : [{ kind: "activity" as const, activities: item.activities.map((a) => ({ id: a.id, label: a.label, ok: a.ok, error: a.error, color: a.color, changed: a.changed, target: a.target })) }]
        ),
        status: t.status,
        note: t.note,
        error: t.error?.message,
        writing: t.writing,
        startedAt: t.startedAt,
        finishedAt: t.finishedAt,
    };
}

function fromShared(t: SharedTurn): Turn {
    return {
        id: t.id,
        author: t.author,
        remote: true,
        prompt: t.prompt,
        items: t.items,
        status: t.status,
        note: t.note,
        error: t.error ? { message: t.error, retryable: false } : undefined,
        writing: t.writing ?? null,
        startedAt: t.startedAt,
        finishedAt: t.finishedAt,
    };
}

const SHARE_MS = 150;
// Each turn's activities waiting to be listed. A long build speeds up so it
// still finishes in a few seconds.
const queues = new Map<string, { waiting: Activity[]; timer: ReturnType<typeof setTimeout> | null; add: (one: Activity) => void }>();
// Lists anything still waiting straight away, before words or the end of the
// turn, so the list never ends up below what comes after it.
function flushPaced(turnId: string) {
    const q = queues.get(turnId);
    if (!q) return;
    if (q.timer) clearTimeout(q.timer);
    queues.delete(turnId);
    for (const one of q.waiting.splice(0)) q.add(one);
}
function pace(turnId: string, activities: Activity[], add: (one: Activity) => void) {
    const q = queues.get(turnId) ?? { waiting: [], timer: null, add };
    q.waiting.push(...activities);
    queues.set(turnId, q);
    const next = () => {
        const one = q.waiting.shift();
        if (!one) {
            q.timer = null;
            queues.delete(turnId);
            return;
        }
        add(one);
        q.timer = setTimeout(next, Math.min(STAGGER_MS, 4000 / Math.max(1, q.waiting.length + 1)));
    };
    if (!q.timer) next();
}

const shareTimers = new Map<string, ReturnType<typeof setTimeout>>();

useAssistant.subscribe((state, prev) => {
    if (state.turns === prev.turns) return;
    const before = new Map(prev.turns.map((t) => [t.id, t]));
    for (const turn of state.turns) {
        if (turn.remote || !turn.author || before.get(turn.id) === turn) continue;
        // Throttle streaming updates, but always send the final state.
        const done = turn.status !== "running";
        clearTimeout(shareTimers.get(turn.id));
        const flush = () => {
            shareTimers.delete(turn.id);
            const latest = useAssistant.getState().turns.find((t) => t.id === turn.id);
            const shared = latest && toShared(latest);
            if (shared) sendChatTurn(shared);
        };
        if (done) flush();
        else shareTimers.set(turn.id, setTimeout(flush, SHARE_MS));
    }
});

onRoomChat((incoming, replace) => {
    const you = useCollab.getState().you?.id;
    useAssistant.setState((s) => {
        let turns = replace ? s.turns.filter((t) => !t.remote) : s.turns.slice();
        for (const shared of incoming) {
            if (shared.author.id === you) continue;
            const at = turns.findIndex((t) => t.id === shared.id);
            if (at >= 0) {
                if (turns[at].remote) turns[at] = fromShared(shared);
            } else turns.push(fromShared(shared));
        }
        turns = turns.sort((a, b) => a.startedAt - b.startedAt);
        return { turns };
    });
});
