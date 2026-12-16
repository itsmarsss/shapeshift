import { beforeEach, describe, expect, it } from "vitest";
import { emptyDoc, useScene } from "./store";
import { duplicateSelection, groupSelection, selectedGroup } from "./selection";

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

    it("leaves a group alone when grouped again", () => {
        groupSelection();
        groupSelection();
        expect(s().doc.objects.map((o) => o.group)).toEqual(["Group", "Group"]);
    });
});
