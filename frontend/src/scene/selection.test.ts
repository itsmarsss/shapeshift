import { beforeEach, describe, expect, it } from "vitest";
import { emptyDoc, useScene } from "./store";
import { addShape, duplicateSelection, groupSelection, selectedGroup, SHAPE_COLORS } from "./selection";
import { DEFAULT_MATERIAL } from "./commands";

const s = () => useScene.getState();

beforeEach(() => {
    s().load(emptyDoc());
    s().run({ type: "add", primitive: "box" });
    s().run({ type: "add", primitive: "sphere" });
    s().selectMany(s().doc.objects.map((o) => o.id));
});

describe("selection", () => {
    it("copies a whole group as a new group of its own", () => {
        groupSelection();
        expect(selectedGroup()).toBe("Group");
        duplicateSelection();
        const groups = s().doc.objects.map((o) => o.group);
        expect(groups).toEqual(["Group", "Group", "Group 2", "Group 2"]);
        expect(selectedGroup()).toBe("Group 2");
    });

    it("gives added shapes soft colors in turn, and leaves other adds grey", () => {
        s().load(emptyDoc());
        for (let i = 0; i < SHAPE_COLORS.length + 1; i++) addShape("box");
        const colors = s().doc.objects.map((o) => o.material.color);
        expect(colors).toEqual([...SHAPE_COLORS, SHAPE_COLORS[0]]);
        // A deleted shape's color is the next one used.
        s().run({ type: "remove", target: s().doc.objects[2].id });
        addShape("sphere");
        expect(s().doc.objects.at(-1)!.material.color).toBe(SHAPE_COLORS[2]);
        // The assistant, templates and the library keep their own colors.
        s().run({ type: "add", primitive: "cone" });
        expect(s().doc.objects.at(-1)!.material.color).toBe(DEFAULT_MATERIAL.color);
    });

    it("leaves a group alone when grouped again", () => {
        groupSelection();
        groupSelection();
        expect(s().doc.objects.map((o) => o.group)).toEqual(["Group", "Group"]);
    });
});
