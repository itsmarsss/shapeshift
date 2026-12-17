import { create } from "zustand";
import { isCompact } from "./compact";
import { useScene } from "../scene/store";

const ONBOARDED_KEY = "shapeshift-onboarded";

function firstVisit() {
    if (typeof window === "undefined" || new URL(location.href).searchParams.has("room")) return false;
    try {
        return !localStorage.getItem(ONBOARDED_KEY);
    } catch {
        return false;
    }
}

// Someone who hasn't been here before. The welcome tour doesn't open by
// itself: the get-started card offers it, so the first screen is something
// to do rather than something to read.
export const NEW_HERE = firstVisit();

// Remembers that this browser has seen the editor, so the welcome extras
// (the tour offer, the first-steps checklist) are for the first visit only.
export function markOnboarded() {
    try {
        localStorage.setItem(ONBOARDED_KEY, "1");
    } catch {
        // Storage is optional.
    }
}

// The tabs of Settings, so other places can open it at the right one.
export type SettingsSection = "appearance" | "viewport" | "editing" | "assistant" | "hands" | "gestures" | "shortcuts" | "data";

type UIState = {
    showInspector: boolean;
    // The inspector was opened for scene settings while nothing was selected.
    sceneOpen: boolean;
    showChat: boolean;
    showSettings: boolean;
    // The tab Settings should open at next; it takes this and clears it.
    settingsSection: SettingsSection | null;
    showTemplates: boolean;
    showFeedback: boolean;
    showHistory: boolean;
    showOnboarding: boolean;
    setShowInspector: (v: boolean) => void;
    setShowChat: (v: boolean) => void;
    setShowSettings: (v: boolean) => void;
    openSettings: (section?: SettingsSection) => void;
    setShowTemplates: (v: boolean) => void;
    setShowFeedback: (v: boolean) => void;
    setShowHistory: (v: boolean) => void;
    setShowOnboarding: (v: boolean) => void;
};

// On small screens the inspector, the assistant and the history share the
// bottom of the screen, so opening one closes the others, and all start closed.
// The assistant also starts closed on laptop-sized screens, where it would
// take a third of the view; the get-started card offers it instead.
// Narrow windows (under 1100px) also keep one panel open at a time, so the
// 3D view and the timeline under it keep enough room.
const NARROW_WIDTH = 1100;
const oneAtATime = () => isCompact() || (typeof window !== "undefined" && window.innerWidth < NARROW_WIDTH);

// On a first visit the scene panel also waits for the first shape: on an
// empty scene it only has settings, and the first screen should have one
// clear place to start (the get-started card).
export const useUI = create<UIState>()((set) => ({
    showInspector: !isCompact() && !NEW_HERE,
    sceneOpen: false,
    showChat: !isCompact() && typeof window !== "undefined" && window.innerWidth >= 1400,
    showSettings: false,
    settingsSection: null,
    showOnboarding: false,
    showTemplates: false,
    showFeedback: false,
    showHistory: false,
    setShowInspector: (showInspector) => set(showInspector && oneAtATime() ? { showInspector, showChat: false, showHistory: false } : { showInspector }),
    setShowChat: (showChat) => set(showChat && oneAtATime() ? { showChat, showInspector: false, showHistory: false } : { showChat }),
    setShowHistory: (showHistory) => set(showHistory && oneAtATime() ? { showHistory, showInspector: false, showChat: false } : { showHistory }),
    setShowSettings: (showSettings) => set({ showSettings }),
    openSettings: (section) => set({ showSettings: true, settingsSection: section ?? null }),
    setShowTemplates: (showTemplates) => set({ showTemplates }),
    setShowFeedback: (showFeedback) => set({ showFeedback }),
    setShowOnboarding: (showOnboarding) => {
        if (!showOnboarding) markOnboarded();
        set({ showOnboarding });
    },
}));

if (NEW_HERE) {
    const open = () => {
        stop();
        if (!isCompact()) useUI.getState().setShowInspector(true);
    };
    const stop = useScene.subscribe((s) => s.doc.objects.length > 0 && open());
    if (useScene.getState().doc.objects.length > 0) open();
}
