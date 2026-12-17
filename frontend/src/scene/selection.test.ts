import { beforeEach, describe, expect, it } from "vitest";
import { emptyDoc, useScene } from "./store";
import { addShape, dropSelection, dropToFloor, duplicateSelection, groupSelection, removeSelection, selectedGroup, SHAPE_COLORS, stopIfLocked } from "./selection";
import { useToast } from "../ui/toast";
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

    it("leaves locked things alone when deleting, and says so", () => {
        const [box, sphere] = s().doc.objects.map((o) => o.id);
        s().run({ type: "lock", targets: [box], locked: true }, { select: false });
        s().selectMany([box, sphere]);
        useToast.getState().dismiss();
        removeSelection();
        expect(s().doc.objects.map((o) => o.id)).toEqual([box]);
        expect(useToast.getState().toast?.text).toBe("It's locked. Unlock it in the list to change it.");
    });

    it("won't drop a locked selection, and says so", () => {
        const [box] = s().selectedIds;
        s().run({ type: "transform", target: box, position: [0, 2, 0] }, { select: false });
        s().run({ type: "lock", targets: [box], locked: true }, { select: false });
        s().select(box);
        const before = s().doc.objects.find((o) => o.id === box)!.position[1];
        expect(dropSelection()).toBe(false);
        expect(s().doc.objects.find((o) => o.id === box)!.position[1]).toBe(before);
        expect(useToast.getState().toast?.text).toBe("It's locked. Unlock it in the list to change it.");
    });

    it("drops free pieces to the floor but leaves locked ones where they are", () => {
        const [box, sphere] = s().selectedIds;
        s().run(
            [
                { type: "transform", target: box, position: [0, 2, 0] },
                { type: "transform", target: sphere, position: [3, 2, 0] },
                { type: "lock", targets: [box], locked: true },
            ],
            { select: false },
        );
        const y = (id: string) => s().doc.objects.find((o) => o.id === id)!.position[1];
        expect(dropToFloor([[box], [sphere]])).toBe(true);
        expect(y(box)).toBe(2);
        expect(y(sphere)).toBeCloseTo(0.5);
        expect(useToast.getState().toast?.text).toBe("It's locked. Unlock it in the list to change it.");
    });

    it("says how many were deleted, so a locked one isn't reported gone", () => {
        const [box] = s().selectedIds;
        s().run({ type: "lock", targets: [box], locked: true }, { select: false });
        s().select(box);
        expect(removeSelection()).toBe(0);
        expect(s().doc.objects.some((o) => o.id === box)).toBe(true);
    });

    it("stops keys while anything selected is locked", () => {
        const [box, sphere] = s().doc.objects.map((o) => o.id);
        useToast.getState().dismiss();
        expect(stopIfLocked()).toBe(false);
        expect(useToast.getState().toast).toBeNull();
        s().run({ type: "lock", targets: [box, sphere], locked: true }, { select: false });
        s().selectMany([box, sphere]);
        expect(stopIfLocked()).toBe(true);
        expect(useToast.getState().toast?.text).toBe("Some are locked. Unlock them in the list to change them.");
    });

    it("says whether dropping to the floor moved anything", () => {
        const [box] = s().doc.objects.map((o) => o.id);
        s().run({ type: "transform", target: box, position: [0, 2, 0], relative: true }, { select: false });
        expect(dropToFloor([[box]])).toBe(true);
        expect(dropToFloor([[box]])).toBe(false);
    });
});
