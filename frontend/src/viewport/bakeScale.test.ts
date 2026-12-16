import { describe, expect, it } from "vitest";
import { bakeScale } from "./bakeScale";

describe("bakeScale", () => {
    it("moves a box's stretch into its width, height and depth", () => {
        expect(bakeScale({ type: "box", width: 1, height: 1, depth: 1 }, [1.5, 2, 0.5])).toEqual({
            geometry: { type: "box", width: 1.5, height: 2, depth: 0.5 },
            scale: [1, 1, 1],
        });
    });

    it("keeps a mirror as scale", () => {
        expect(bakeScale({ type: "box", width: 1, height: 1, depth: 1 }, [-2, 1, 1])?.scale).toEqual([-1, 1, 1]);
    });

    it("moves only the height of a cylinder stretched unevenly across", () => {
        expect(bakeScale({ type: "cylinder", radiusTop: 0.5, radiusBottom: 0.5, height: 1 }, [2, 3, 1])).toEqual({
            geometry: { type: "cylinder", radiusTop: 0.5, radiusBottom: 0.5, height: 3 },
            scale: [2, 1, 1],
        });
    });

    it("moves an even stretch into a sphere's radius", () => {
        expect(bakeScale({ type: "sphere", radius: 0.5 }, [2, 2, 2])?.geometry).toEqual({ type: "sphere", radius: 1 });
        expect(bakeScale({ type: "sphere", radius: 0.5 }, [2, 1, 2])).toBeNull();
    });

    it("leaves an unstretched shape alone", () => {
        expect(bakeScale({ type: "box", width: 1, height: 1, depth: 1 }, [1, 1, 1])).toBeNull();
    });
});
