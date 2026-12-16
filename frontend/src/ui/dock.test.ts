import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDock } from "./dock";

beforeEach(() => {
    vi.stubGlobal("window", { innerHeight: 860 });
    useDock.getState().reset();
});

describe("dock layout", () => {
    it("leaves a panel where it was when it's dropped on its own stack", () => {
        const dock = useDock.getState();
        dock.move("history", { kind: "split", side: "bottom", index: 0 });
        dock.move("assistant", { kind: "split", side: "bottom", index: 1 });
        const before = useDock.getState().columns.bottom.map((s) => s.tabs);
        useDock.getState().move("history", { kind: "tab", side: "bottom", stack: 0 });
        expect(useDock.getState().columns.bottom.map((s) => s.tabs)).toEqual(before);
    });

    it("keeps room for the view between the top and bottom rows", () => {
        const dock = useDock.getState();
        dock.move("history", { kind: "split", side: "bottom", index: 0 });
        dock.move("inspector", { kind: "split", side: "top", index: 0 });
        useDock.getState().setSize("top", 600);
        useDock.getState().setSize("bottom", 600);
        const { top, bottom } = useDock.getState().height;
        expect(top + bottom).toBeLessThanOrEqual(860 - 48 - 160);
    });
});

describe("floating panels", () => {
    // The layout hook's module reads the page address and saved settings when it loads.
    beforeEach(() => {
        vi.stubGlobal("window", { innerHeight: 860, innerWidth: 1400, matchMedia: () => ({ matches: false, addEventListener: () => {} }), addEventListener: () => {} });
        vi.stubGlobal("location", new URL("http://localhost/"));
        vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
    });

    it("moves a just popped out panel into the view, away from its side", async () => {
        const { floatingRect } = await import("./useDockLayout");
        const right = floatingRect("assistant", { x: -1, y: -1 }, 1400, 900);
        expect(right).toMatchObject({ position: "fixed", left: 1400 - 360 - 80, top: 48 + 24, width: 360, height: 520 });
        expect(floatingRect("inspector", null, 1400, 900)).toMatchObject({ left: 80 });
    });

    it("keeps a saved spot on a smaller window", async () => {
        const { floatingRect } = await import("./useDockLayout");
        const r = floatingRect("history", { x: 1800, y: 1000 }, 1000, 700);
        expect(r.left).toBe(1000 - 360);
        expect(r.top).toBe(700 - 520);
    });
});
