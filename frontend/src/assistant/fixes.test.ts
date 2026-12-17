import { beforeEach, describe, expect, it } from "vitest";
import type { Command } from "@shapeshift/shared/scene/schema";
import { fixChips, fixCommands } from "./fixes";
import { worldBounds } from "./assistant";
import { emptyDoc, useScene } from "../scene/store";

const s = () => useScene.getState();
const build = (...commands: Command[]) => {
    s().run(commands);
    return s().doc;
};
const id = (name: string) => s().doc.objects.find((o) => o.name === name)!.id;
const object = (name: string) => s().doc.objects.find((o) => o.name === name)!;
const box = (name: string, position: [number, number, number], size: [number, number, number] = [1, 1, 1], group?: string): Command => ({
    type: "add",
    primitive: "box",
    name,
    position,
    geometry: { type: "box", width: size[0], height: size[1], depth: size[2] },
    ...(group ? { group } : {}),
});
const ids = () => s().doc.objects.map((o) => o.id);

beforeEach(() => s().load(emptyDoc()));

describe("fix chips", () => {
    it("shows nothing for a build that rests where it should", () => {
        build(box("Base", [0, 0.5, 0]), box("Top", [0, 1.25, 0], [0.5, 0.5, 0.5]));
        expect(fixChips(s().doc, ids())).toEqual([]);
    });

    it("counts floating parts, gaps and sunken parts, one chip each", () => {
        build(box("Base", [0, 0.5, 0]), box("Lid", [0, 1.45, 0], [1, 0.1, 1]), box("Balloon", [4, 3, 0], [0.5, 0.5, 0.5]), box("Post", [8, 0, 0], [0.2, 2, 0.2]));
        const chips = fixChips(s().doc, ids());
        expect(chips.map((c) => [c.kind, c.count, c.label])).toEqual([
            ["floating", 2, "2 floating parts"],
            ["sunken", 1, "1 part under the ground"],
        ]);
    });

    it("only looks at what the reply touched", () => {
        build(box("Old balloon", [4, 3, 0]), box("New box", [0, 0.5, 0]));
        expect(fixChips(s().doc, [id("New box")])).toEqual([]);
        expect(fixChips(s().doc, [])).toEqual([]);
    });
});

describe("fix commands", () => {
    it("drops a floating part onto what's under it, as one undo step", () => {
        build(box("Base", [0, 0.5, 0]), box("Lid", [0, 1.45, 0], [1, 0.1, 1]));
        const before = s().past.length;
        s().run(fixCommands(s().doc, ids(), "floating"));
        expect(s().past.length).toBe(before + 1);
        expect(worldBounds(object("Lid")).min[1]).toBeCloseTo(1);
        expect(fixChips(s().doc, ids())).toEqual([]);
        s().undo();
        expect(object("Lid").position[1]).toBeCloseTo(1.45);
    });

    it("drops a floating part with nothing under it to the ground", () => {
        build(box("Balloon", [4, 3, 0], [0.5, 0.5, 0.5]));
        s().run(fixCommands(s().doc, ids(), "floating"));
        expect(worldBounds(object("Balloon")).min[1]).toBeCloseTo(0);
    });

    it("moves a floating cluster together, keeping its parts touching", () => {
        build(box("Body", [0, 2.5, 0], [1, 1, 1], "Bot"), box("Head", [0, 3.25, 0], [0.5, 0.5, 0.5], "Bot"));
        s().run(fixCommands(s().doc, ids(), "floating"));
        expect(worldBounds(object("Body")).min[1]).toBeCloseTo(0);
        expect(worldBounds(object("Head")).min[1]).toBeCloseTo(1);
    });

    it("settles a stack of floating parts in one fix", () => {
        build(box("Shelf", [5, 1.5, 0], [1, 0.2, 1]), box("Cup", [5, 2.5, 0], [0.2, 0.2, 0.2]));
        s().run(fixCommands(s().doc, ids(), "floating"));
        expect(worldBounds(object("Shelf")).min[1]).toBeCloseTo(0);
        expect(worldBounds(object("Cup")).min[1]).toBeCloseTo(0.2);
    });

    it("closes a small gap by moving the part to meet its neighbour", () => {
        build(box("Body", [0, 0.5, 0], [1, 1, 1], "Robot"), box("Arm", [0.64, 0.7, 0], [0.2, 0.1, 0.1], "Robot"));
        expect(fixChips(s().doc, ids()).map((c) => c.kind)).toEqual(["gap"]);
        s().run(fixCommands(s().doc, ids(), "gap"));
        expect(worldBounds(object("Arm")).min[0]).toBeCloseTo(0.5);
        expect(object("Arm").position[1]).toBeCloseTo(0.7);
        expect(fixChips(s().doc, ids())).toEqual([]);
    });

    it("lifts a sunken part onto the ground", () => {
        build(box("Post", [8, 0, 0], [0.2, 2, 0.2]));
        s().run(fixCommands(s().doc, ids(), "sunken"));
        expect(worldBounds(object("Post")).min[1]).toBeCloseTo(0);
    });

    it("leaves other kinds of problem alone", () => {
        build(box("Base", [0, 0.5, 0]), box("Lid", [0, 1.45, 0], [1, 0.1, 1]), box("Post", [8, 0, 0], [0.2, 2, 0.2]));
        const commands = fixCommands(s().doc, ids(), "sunken");
        expect(commands).toEqual([{ type: "transform", target: id("Post"), position: [0, 1, 0], relative: true }]);
        expect(fixCommands(s().doc, [], "floating")).toEqual([]);
    });
});
