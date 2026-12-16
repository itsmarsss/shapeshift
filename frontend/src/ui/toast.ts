import { create } from "zustand";

// A short note at the bottom of the editor, in place of the browser's own
// alert boxes: what just happened or went wrong, with an optional action
// like Undo. One at a time; a new one replaces the last. The same note again
// (say, from a held key) just stays up longer instead of flashing.
export type Toast = { id: number; text: string; action?: { label: string; run: () => void } };

type ToastState = { toast: Toast | null; dismiss: () => void };

export const useToast = create<ToastState>()((set) => ({
    toast: null,
    dismiss: () => set({ toast: null }),
}));

let next = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

export function toast(text: string, action?: Toast["action"], ms = action ? 8000 : 5000) {
    const shown = useToast.getState().toast;
    const id = shown && !shown.action && !action && shown.text === text ? shown.id : ++next;
    if (id !== shown?.id) useToast.setState({ toast: { id, text, action } });
    clearTimeout(timer);
    timer = setTimeout(() => {
        if (useToast.getState().toast?.id === id) useToast.getState().dismiss();
    }, ms);
}
