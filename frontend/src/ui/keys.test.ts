import { describe, expect, it } from "vitest";
import { shortcut } from "./keys";

describe("shortcut", () => {
    it("writes Mac shortcuts with symbols", () => {
        expect(shortcut("Z", { mac: true })).toBe("⌘Z");
        expect(shortcut("Z", { shift: true, mac: true })).toBe("⇧⌘Z");
    });

    it("writes other shortcuts with Ctrl and Shift", () => {
        expect(shortcut("G", { mac: false })).toBe("Ctrl+G");
        expect(shortcut("G", { shift: true, mac: false })).toBe("Ctrl+Shift+G");
    });
});
