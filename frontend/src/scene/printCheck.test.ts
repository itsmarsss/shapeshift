import { beforeEach, describe, expect, it } from "vitest";
import type { Command } from "@shapeshift/shared/scene/schema";
import { nameList, printCheck } from "./printCheck";
import { dropToFloor } from "./selection";
import { emptyDoc, useScene } from "./store";

const s = () => useScene.getState();
const build = (...commands: Command[]) => {
    s().run(commands);
    return s().doc;
};
const id = (name: string) => s().doc.objects.find((o) => o.name === name)!.id;
const box = (name: string, position: [number, number, number], size: [number, number, number] = [1, 1, 1], group?: string): Command => ({
    type: "add",
    primitive: "box",
    name,
    position,
    geometry: { type: "box", width: size[0], height: size[1], depth: size[2] },
    ...(group ? { group } : {}),
});
const check = (size = 100) => printCheck(s().doc, s().doc.objects, size);

beforeEach(() => s().load(emptyDoc()));

describe("print check", () => {
    it("finds nothing wrong with a solid block on the floor", () => {
        build(box("Base", [0, 0.5, 0]));
        expect(check()).toEqual([]);
    });

    it("has nothing to say about an empty print", () => {
        expect(printCheck(emptyDoc(), [], 100)).toEqual([]);
    });

    it("says a part over the floor floats, and can drop it", () => {
        build(box("Base", [0, 0.5, 0]), box("Ball", [3, 2, 0]));
        const rows = check();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ kind: "floating", title: "This part floats and will fall", ids: [id("Ball")], drop: [[id("Ball")]] });
        expect(rows[0].detail).toBe("Ball is in the air. Rest it on something.");
    });

    it("doesn't offer to drop a part floating over another, which would sink into it", () => {
        build(box("Base", [0, 0.5, 0]), box("Lid", [0, 1.45, 0], [1, 0.1, 1]));
        const [row] = check();
        expect(row).toMatchObject({ kind: "floating", ids: [id("Lid")] });
        expect(row.detail).toContain("above Base");
        expect(row.drop).toBeUndefined();
    });

    it("puts several floating parts in one row", () => {
        build(box("Base", [0, 0.5, 0]), box("A", [3, 2, 0]), box("B", [-3, 2, 0]));
        const rows = check();
        expect(rows).toHaveLength(1);
        expect(rows[0].title).toBe("Some parts float and will fall");
        expect(rows[0].detail).toBe("A and B are in the air. Rest them on something.");
        expect(rows[0].drop).toEqual([[id("A")], [id("B")]]);
    });

    it("says when a part stops just short of its own build", () => {
        build(box("Body", [0, 0.5, 0], [1, 1, 1], "Robot"), box("Arm", [0.64, 0.7, 0], [0.2, 0.1, 0.1], "Robot"));
        const [row] = check(1000);
        expect(row).toMatchObject({ kind: "floating", ids: [id("Arm")] });
        expect(row.detail).toContain("doesn't quite touch");
        expect(row.drop).toBeUndefined();
    });

    it("says nothing sits on the bed instead of calling every part floating", () => {
        build(box("Low", [0, 2, 0]), box("High", [0, 3, 0]));
        const rows = check();
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ kind: "unsupported", title: "Nothing sits on the bed" });
        expect(rows[0].drop).toEqual([[id("Low"), id("High")]]);
    });

    it("flags parts thinner than 5 mm at the chosen size", () => {
        build(box("Base", [0, 0.5, 0], [1, 1, 1]), box("Flag", [0, 1.5, 0], [0.02, 1, 0.5]));
        // The whole thing is 2 m tall, so at 100 mm the flag is 1 mm thin.
        const rows = check(100);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ kind: "tiny", title: "This prints tinier than 5 mm", ids: [id("Flag")] });
        expect(rows[0].detail).toContain("about 1 mm thin");
        // At 1000 mm it's 10 mm thin, which is fine.
        expect(check(1000)).toEqual([]);
    });

    it("leaves flat planes and holes out", () => {
        build(box("Base", [0, 0.5, 0]), { type: "add", primitive: "plane", name: "Sheet", position: [0, 3, 0] }, box("Cut", [0, 4, 0]));
        s().run({ type: "hole", target: id("Cut"), hole: true });
        expect(check()).toEqual([]);
    });

    it("shows the most important rows first, three at most", () => {
        build(box("Base", [0, 0.5, 0]), box("Ball", [3, 2, 0]), box("Pin", [0, 1.5, 0], [0.01, 1, 0.01]));
        expect(check().map((r) => r.kind)).toEqual(["floating", "tiny"]);
        s().load(emptyDoc());
        build(box("Up", [0, 2, 0]), box("Pin", [0, 3, 0], [0.01, 1, 0.01]));
        expect(check().map((r) => r.kind)).toEqual(["unsupported", "tiny"]);
    });

    it("only checks what's being printed", () => {
        build(box("Base", [0, 0.5, 0]), box("Ball", [3, 2, 0]));
        const base = s().doc.objects.filter((o) => o.name === "Base");
        expect(printCheck(s().doc, base, 100)).toEqual([]);
    });
});

describe("drop to floor", () => {
    it("lowers a piece as one, keeping its parts together, in one undo step", () => {
        build(box("Low", [0, 2, 0]), box("High", [0, 3, 0]));
        const before = s().past.length;
        dropToFloor([[id("Low"), id("High")]]);
        const y = (name: string) => s().doc.objects.find((o) => o.name === name)!.position[1];
        expect(y("Low")).toBeCloseTo(0.5);
        expect(y("High")).toBeCloseTo(1.5);
        expect(s().past.length).toBe(before + 1);
        s().undo();
        expect(y("Low")).toBeCloseTo(2);
        expect(check()).toHaveLength(1);
    });

    it("brings along the holes that cut a dropped piece", () => {
        build(box("Cup", [0, 2, 0], [1, 1, 1], "Mug"), box("Inside", [0, 2.2, 0], [0.6, 1, 0.6], "Mug"));
        s().run({ type: "hole", target: id("Inside"), hole: true });
        const [row] = check();
        expect(row.kind).toBe("unsupported");
        dropToFloor(row.drop!);
        const y = (name: string) => s().doc.objects.find((o) => o.name === name)!.position[1];
        // The cup's bottom decides how far both go down.
        expect(y("Cup")).toBeCloseTo(0.5);
        expect(y("Inside")).toBeCloseTo(0.7);
    });

    it("leaves a hole alone when it also cuts parts that stay put", () => {
        build(box("Base", [0, 0.5, 0], [1, 1, 1], "Kit"), box("Top", [3, 2, 0], [1, 1, 1], "Kit"), box("Cut", [0, 1, 0], [0.5, 0.5, 0.5], "Kit"));
        s().run({ type: "hole", target: id("Cut"), hole: true });
        dropToFloor([[id("Top")]]);
        expect(s().doc.objects.find((o) => o.name === "Top")!.position[1]).toBeCloseTo(0.5);
        expect(s().doc.objects.find((o) => o.name === "Cut")!.position[1]).toBeCloseTo(1);
    });

    it("fixes the floating row it was offered for", () => {
        build(box("Base", [0, 0.5, 0]), box("Ball", [3, 2, 0]));
        dropToFloor(check()[0].drop!);
        expect(check()).toEqual([]);
    });
});

describe("name lists", () => {
    it("reads like a sentence", () => {
        expect(nameList(["A"])).toBe("A");
        expect(nameList(["A", "B"])).toBe("A and B");
        expect(nameList(["A", "B", "C"])).toBe("A, B and C");
        expect(nameList(["A", "B", "C", "D", "E"])).toBe("A, B, C and 2 more");
    });
});
