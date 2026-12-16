import { describe, expect, it } from "vitest";
import { PICKS, PICK_IDS, forPrint } from "./picks";

describe("landing template picks", () => {
    it("finds every template it lists", () => {
        expect(PICKS.map((t) => t.id)).toEqual(PICK_IDS);
        expect(new Set(PICK_IDS).size).toBe(PICK_IDS.length);
    });

    it("fills two rows of three", () => {
        expect(PICKS).toHaveLength(6);
    });

    it("shows the name keychain in the first row, and says it prints", () => {
        const at = PICKS.findIndex((t) => t.id === "keychain");
        expect(at).toBeGreaterThanOrEqual(0);
        expect(at).toBeLessThan(3);
        expect(forPrint(PICKS[at])).toBe(true);
        expect(PICKS[at].blurb.toLowerCase()).toContain("print");
    });

    it("draws scene templates without waiting", () => {
        expect(PICKS.filter((t) => !forPrint(t)).map((t) => t.id)).toEqual(["solar-system", "snowman", "house", "product", "cabin"]);
    });
});
