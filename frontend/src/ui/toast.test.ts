import { afterEach, describe, expect, it, vi } from "vitest";
import { toast, useToast } from "./toast";

afterEach(() => {
    vi.useRealTimers();
    useToast.getState().dismiss();
});

describe("toast", () => {
    it("keeps the same note up when it comes again, instead of replacing it", () => {
        vi.useFakeTimers();
        toast("It's locked.");
        const first = useToast.getState().toast!.id;
        vi.advanceTimersByTime(4000);
        toast("It's locked.");
        expect(useToast.getState().toast!.id).toBe(first);
        // The timer starts over, so it's still up past the first one's end.
        vi.advanceTimersByTime(4000);
        expect(useToast.getState().toast?.id).toBe(first);
        vi.advanceTimersByTime(1500);
        expect(useToast.getState().toast).toBeNull();
    });

    it("replaces a note with a different one, or one with an action", () => {
        toast("Saved.");
        const first = useToast.getState().toast!.id;
        toast("Saved.", { label: "Undo", run: () => {} });
        expect(useToast.getState().toast!.id).not.toBe(first);
        expect(useToast.getState().toast!.action?.label).toBe("Undo");
    });
});
