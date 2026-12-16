import { create } from "zustand";

// Whether a card from the toolbar rail (all shapes, lights) is open, so other
// cards in the middle of the view, like the start card, can step aside.
export const useRailPopup = create<{ open: boolean }>(() => ({ open: false }));
