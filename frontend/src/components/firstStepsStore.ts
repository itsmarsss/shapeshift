import { create } from "zustand";
import { useScene } from "../scene/store";
import { eventListeners, type EventName } from "../telemetry";

// The first-steps checklist for new visitors: each step ticks itself off when
// they do it, wherever they do it from. Kept in this browser only.

export type Step = "add" | "ask" | "move" | "color" | "hands" | "share";
export const STEPS: Step[] = ["add", "ask", "move", "color", "hands", "share"];

// The one example prompt the get-started card, the checklist and the
// assistant all suggest, so a beginner sees the same words everywhere.
export const STARTER_PROMPT = "Build a snowman with a hat and a carrot nose";

const KEY = "shapeshift-first-steps";
const ONBOARDED_KEY = "shapeshift-onboarded";

type Saved = { active: boolean; done: Step[] };

function load(): Saved {
    try {
        const saved = localStorage.getItem(KEY);
        if (saved) return JSON.parse(saved) as Saved;
        // Only people who haven't been here before get the checklist.
        const active = !localStorage.getItem(ONBOARDED_KEY) && !new URL(location.href).searchParams.has("room");
        // Saved right away: anything on the get-started card marks this
        // browser as onboarded, so a reload before the first tick would
        // otherwise lose the checklist for good.
        if (active) save({ active, done: [] });
        return { active, done: [] };
    } catch {
        return { active: false, done: [] };
    }
}

function save(state: Saved) {
    try {
        localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
        // Storage is optional.
    }
}

type FirstSteps = Saved & {
    mark: (step: Step) => void;
    hide: () => void;
};

export const useFirstSteps = create<FirstSteps>()((set, get) => ({
    ...load(),
    mark: (step) => {
        const { active, done } = get();
        if (!active || done.includes(step)) return;
        const next = { active, done: [...done, step] };
        save(next);
        set(next);
    },
    hide: () => {
        const next = { active: false, done: get().done };
        save(next);
        set(next);
    },
}));

// "ask" is ticked by the assistant itself, once a prompt has built something.
const FROM_EVENTS: Partial<Record<EventName, Step>> = { hands_on: "hands", share_created: "share" };
eventListeners.add((event) => {
    const step = FROM_EVENTS[event];
    if (step) useFirstSteps.getState().mark(step);
});

// Anything in the scene counts as adding a shape, so the checklist never
// opens at "0 done" right after someone added their first box.
if (useScene.getState().doc.objects.length) useFirstSteps.getState().mark("add");

// Adding, moving or recolouring a shape.
useScene.subscribe((state, prev) => {
    if (state.doc === prev.doc || !useFirstSteps.getState().active) return;
    if (state.doc.objects.length) useFirstSteps.getState().mark("add");
    const before = new Map(prev.doc.objects.map((o) => [o.id, o]));
    for (const object of state.doc.objects) {
        const old = before.get(object.id);
        if (!old || old === object) continue;
        const same = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]!) < 1e-6);
        // Only a move: a stretch or a turn isn't what the step asks for.
        if (!same(object.position, old.position)) useFirstSteps.getState().mark("move");
        if (object.material.color !== old.material.color) useFirstSteps.getState().mark("color");
    }
});
