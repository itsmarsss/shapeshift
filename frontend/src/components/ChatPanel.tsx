import { useCallback, useEffect, useRef } from "react";
import { ModelPicker } from "./assistant/ModelPicker";
import { useModelChoice } from "../assistant/modelChoice";
import { DockToggle } from "./Dock";
import { useDockPanel } from "../ui/useDockLayout";
import styled from "styled-components";
import { AnimatePresence } from "motion/react";
import { slide } from "../ui/motion";
import { useAccount } from "../account/store";
import { Plus, X } from "@phosphor-icons/react";
import { PLANS } from "@shapeshift/shared/billing/plans";
import { useScene } from "../scene/store";
import { countChanges, useAssistant, type Turn } from "../assistant/store";
import { useUI } from "../ui/store";
import { COMPACT, useCompact } from "../ui/compact";
import { IconButton, Panel, PanelHeader, PanelTitle, TextButton } from "./ui";
import { Composer, type ComposerHandle } from "./assistant/Composer";
import { TurnView } from "./assistant/TurnView";
import { useSelectionWords } from "./assistant/selection";
import { STARTER_PROMPT } from "./firstStepsStore";

const Root = styled(Panel)<{ $running?: boolean }>`
    top: calc(var(--topbar) + var(--gap));
    bottom: var(--gap);
    right: var(--gap);
    width: 360px;
    z-index: 50;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);

    @media ${COMPACT} {
        top: auto;
        left: 0;
        right: 0;
        bottom: 0;
        width: auto;
        border-radius: 16px 16px 0 0;
        border-bottom: 0;
        padding-bottom: env(safe-area-inset-bottom, 0px);
        box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.4);
        z-index: 60;
        // The sheet grows with the chat, with the message box at its foot.
        // While a build runs it stays lower, so the scene stays in view.
        height: auto;
        max-height: ${(p) => (p.$running ? "50dvh" : "72vh")};
        transition: max-height 0.2s ease;
    }
`;

const Scroll = styled.div`
    flex: 1;
    overflow-y: auto;
    padding: 16px 12px 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 18px;
    scrollbar-width: thin;
`;

const Empty = styled.div`
    margin: auto 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
`;

const EmptyTitle = styled.div`
    font-size: 15px;
    font-weight: 600;
    margin-bottom: 4px;
`;

const EmptyText = styled.div`
    color: var(--text-muted);
    line-height: 1.5;
`;

const Cleared = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 6px 6px 10px;
    border-radius: var(--radius);
    background: var(--surface-raised);
    color: var(--text-muted);
    font-size: 12px;

    span {
        flex: 1;
    }
`;

const Suggestions = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
`;

const Suggestion = styled.button`
    text-align: left;
    padding: 9px 11px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--surface-raised);
    color: var(--text);
    line-height: 1.35;
    transition: border-color 0.12s ease, background 0.12s ease;

    &:hover:not(:disabled) {
        border-color: var(--border-strong);
        background: var(--surface-hover);
    }
`;

// The model and the allowance on one line. It never wraps, so no line can
// start with the dot between them.
const Hint = styled.div`
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    padding: 0 14px 10px;
    margin-top: -4px;
    color: var(--text-faint);
    font-size: 11px;
    white-space: nowrap;
    flex-shrink: 0;

    > select {
        flex-shrink: 0;
    }
    > * + *::before {
        content: "· ";
    }
`;

const Allowance = styled.span`
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    overflow: hidden;

    > span {
        overflow: hidden;
        text-overflow: ellipsis;
    }
    button,
    i {
        flex-shrink: 0;
        font-size: inherit;
        font-style: normal;
    }
`;

// Read out by screen readers when the assistant starts and finishes, instead
// of every word and line as it streams in.
const Announce = styled.div`
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
`;

// How many assistant prompts are left this month, so running out is never a
// surprise. On a costlier model it counts messages instead.
function PromptsLeft() {
    const usage = useAccount((s) => s.usage);
    const choice = useModelChoice();
    if (!usage) return null;
    const left = Math.max(0, usage.prompts.limit - usage.prompts.used);
    const low = left <= Math.max(3, usage.prompts.limit * 0.2);
    const cost = choice?.current.cost ?? 1;
    const guest = usage.plan === "guest";
    const count =
        cost > 1
            ? `${Math.floor(left / cost)} ${choice!.current.label} ${Math.floor(left / cost) === 1 ? "message" : "messages"} left`
            : `${left === 1 ? "1 prompt" : `${left} prompts`} left`;
    return (
        <Allowance style={{ color: low ? "var(--warning)" : undefined }}>
            <span>{guest ? count : `${count} this month`}</span>
            {guest && (
                <>
                    <i aria-hidden>·</i>
                    <TextButton $size="sm" onClick={() => useAccount.getState().setShowSignIn(true)}>
                        Sign in for {PLANS.free.prompts}
                    </TextButton>
                </>
            )}
        </Allowance>
    );
}

function useSuggestions(): string[] {
    const count = useScene((s) => s.doc.objects.length);
    const selection = useSelectionWords();
    if (selection && selection.count > 1) return ["Make these gold", "Line these up in a row", "Make them all the same size"];
    if (selection) return ["Make it shiny gold", "Make it twice as tall", "Put a small red ball on top"];
    if (count === 0) {
        // The snowman comes first: with the panel open, the start card hides its own snowman tile.
        return [STARTER_PROMPT, "Make a wooden table with four chairs", "Build a little red race car"];
    }
    return ["Line up five spheres in rainbow colors", "Add a ground plane under everything", "Describe what's in the scene"];
}

const PAGE_OPENED = Date.now();

// What a screen reader hears about the newest turn.
function announcement(turn: Turn | undefined): string {
    // A chat loaded from an earlier visit isn't news.
    if (!turn || turn.remote || turn.startedAt < PAGE_OPENED) return "";
    if (turn.status === "running") return "The assistant is working.";
    if (turn.status === "stopped") return "Stopped.";
    // Errors announce themselves as alerts.
    if (turn.status === "error") return "";
    const changes = countChanges(turn);
    return changes ? `Done. ${changes === 1 ? "1 change" : `${changes} changes`}.` : "Done.";
}

// Keeps the conversation scrolled to its end unless the reader has scrolled
// up. The panel can open long after the page loads (a phone sheet), so the
// element is watched from the moment it appears, not from the first render.
function useStickToBottom(dep: unknown) {
    const el = useRef<HTMLDivElement | null>(null);
    const stuck = useRef(true);
    const cleanup = useRef<() => void>(() => {});
    const toEnd = () => {
        if (el.current && stuck.current) el.current.scrollTop = el.current.scrollHeight;
    };
    const ref = useCallback((node: HTMLDivElement | null) => {
        cleanup.current();
        el.current = node;
        if (!node) return;
        stuck.current = true;
        node.scrollTop = node.scrollHeight;
        const onScroll = () => {
            stuck.current = node.scrollHeight - node.scrollTop - node.clientHeight < 40;
        };
        node.addEventListener("scroll", onScroll, { passive: true });
        // Stays at the end while things change size under it: the sheet
        // sliding open, pictures arriving, a reply growing.
        const ro = new ResizeObserver(toEnd);
        ro.observe(node);
        for (const child of node.children) ro.observe(child);
        cleanup.current = () => {
            node.removeEventListener("scroll", onScroll);
            ro.disconnect();
        };
    }, []);
    useEffect(toEnd, [dep]);
    return {
        ref,
        stick: () => {
            stuck.current = true;
        },
    };
}

function isTyping(target: EventTarget | null) {
    const el = target as HTMLElement | null;
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

// How long New chat can be undone.
const UNDO_MS = 8000;

export function ChatPanel() {
    const show = useUI((s) => s.showChat);
    const compact = useCompact();
    const place = useDockPanel<HTMLDivElement>("assistant");
    const setShow = useUI((s) => s.setShowChat);
    const turns = useAssistant((s) => s.turns);
    const running = useAssistant((s) => s.running);
    const cleared = useAssistant((s) => s.cleared);
    const reset = useAssistant((s) => s.reset);
    const undoReset = useAssistant((s) => s.undoReset);
    const forgetReset = useAssistant((s) => s.forgetReset);
    const loadInfo = useAssistant((s) => s.loadInfo);
    const suggestions = useSuggestions();
    const composer = useRef<ComposerHandle>(null);
    const { ref: scrollRef, stick } = useStickToBottom(turns);
    // Fix chips go under the newest reply that changed the scene.
    const checked = [...turns].reverse().find((t) => !t.remote && !t.local && t.touched?.length)?.id;

    useEffect(() => loadInfo(), [loadInfo]);

    useEffect(() => {
        if (!cleared) return;
        const timer = setTimeout(forgetReset, UNDO_MS);
        return () => clearTimeout(timer);
    }, [cleared, forgetReset]);

    // "/" opens the assistant and focuses the message field.
    useEffect(() => {
        function onKeyDown(e: KeyboardEvent) {
            if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || useUI.getState().showOnboarding) return;
            e.preventDefault();
            useUI.getState().setShowChat(true);
            requestAnimationFrame(() => composer.current?.focus());
        }
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, []);

    return (
        <AnimatePresence>
            {show && (
                <Root
                    key="panel"
                    ref={place.ref}
                    style={place.style}
                    {...place.panel}
                    {...slide(compact ? "bottom" : "right")}
                    role="dialog"
                    aria-label="Assistant"
                    $running={running}
                >
                    <PanelHeader {...place.handle}>
                        <PanelTitle>Assistant</PanelTitle>
                        <IconButton title="New chat" onClick={reset} disabled={turns.length === 0}>
                            <Plus size={16} />
                        </IconButton>
                        <DockToggle id="assistant" />
                        <IconButton title="Close" onClick={() => setShow(false)}>
                            <X size={16} />
                        </IconButton>
                    </PanelHeader>
                    <Announce role="status">{announcement(turns[turns.length - 1])}</Announce>
                    <Scroll ref={scrollRef}>
                        {turns.length === 0 ? (
                            <Empty>
                                {cleared && (
                                    <Cleared>
                                        <span>Chat cleared.</span>
                                        <TextButton $size="sm" onClick={undoReset}>
                                            Undo
                                        </TextButton>
                                    </Cleared>
                                )}
                                <div>
                                    <EmptyTitle>What should we make?</EmptyTitle>
                                    <EmptyText>Describe a change or a whole object. You can undo anything the assistant does.</EmptyText>
                                </div>
                                <Suggestions>
                                    {suggestions.map((s) => (
                                        <Suggestion
                                            key={s}
                                            onClick={() => {
                                                stick();
                                                composer.current?.send(s);
                                            }}
                                            disabled={running}
                                        >
                                            {s}
                                        </Suggestion>
                                    ))}
                                </Suggestions>
                            </Empty>
                        ) : (
                            turns.map((t, i) => <TurnView key={t.id} turn={t} last={i === turns.length - 1} checks={t.id === checked} />)
                        )}
                    </Scroll>
                    <div onSubmitCapture={stick} style={{ display: "contents" }}>
                        <Composer ref={composer} />
                    </div>
                    <Hint>
                        <ModelPicker />
                        <PromptsLeft />
                    </Hint>
                </Root>
            )}
        </AnimatePresence>
    );
}

export default ChatPanel;
