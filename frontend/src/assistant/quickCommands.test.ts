import { describe, expect, it } from "vitest";
import { parseQuickCommand, quickExamples, routeQuickCommand } from "./quickCommands";

describe("parseQuickCommand", () => {
    it("reads short commands, however they're said", () => {
        expect(parseQuickCommand("Undo.")).toEqual({ type: "undo" });
        expect(parseQuickCommand("please delete that")).toEqual({ type: "delete" });
        expect(parseQuickCommand("Duplicate it please")).toEqual({ type: "duplicate" });
        expect(parseQuickCommand("add a ball")).toEqual({ type: "add", primitive: "sphere" });
        expect(parseQuickCommand("Make a donut!")).toEqual({ type: "add", primitive: "torus" });
        expect(parseQuickCommand("zoom to fit")).toEqual({ type: "fit" });
        expect(parseQuickCommand("switch to preview mode")).toEqual({ type: "mode", mode: "render" });
        expect(parseQuickCommand("Reshape")).toEqual({ type: "mode", mode: "edit" });
    });

    it("reads colors, sizes, turns, mirrors and drops", () => {
        expect(parseQuickCommand("make it red")).toEqual({ type: "color", color: "#e5484d", name: "red" });
        expect(parseQuickCommand("Paint them blue.")).toMatchObject({ type: "color", name: "blue" });
        expect(parseQuickCommand("make it grey")).toMatchObject({ type: "color", name: "gray" });
        expect(parseQuickCommand("make red")).toMatchObject({ type: "color", name: "red" });
        expect(parseQuickCommand("make it bigger")).toEqual({ type: "resize", factor: 1.25 });
        expect(parseQuickCommand("make it half the size")).toEqual({ type: "resize", factor: 0.5 });
        expect(parseQuickCommand("smaller")).toEqual({ type: "resize", factor: 0.8 });
        expect(parseQuickCommand("mirror it")).toEqual({ type: "mirror", axis: "x" });
        expect(parseQuickCommand("flip it across the z axis")).toEqual({ type: "mirror", axis: "z" });
        expect(parseQuickCommand("flip it upside down")).toEqual({ type: "mirror", axis: "y" });
        expect(parseQuickCommand("drop it")).toEqual({ type: "drop" });
        expect(parseQuickCommand("put it on the ground")).toEqual({ type: "drop" });
        expect(parseQuickCommand("rotate it")).toEqual({ type: "rotate", turn: Math.PI / 2 });
        expect(parseQuickCommand("turn it around")).toEqual({ type: "rotate", turn: Math.PI });
        expect(parseQuickCommand("group them together")).toEqual({ type: "group" });
        expect(parseQuickCommand("ungroup")).toEqual({ type: "ungroup" });
    });

    it("leaves anything longer or unknown to the assistant", () => {
        expect(parseQuickCommand("add a box on top of the table")).toBeNull();
        expect(parseQuickCommand("add a dragon")).toBeNull();
        expect(parseQuickCommand("make it shiny red")).toBeNull();
        expect(parseQuickCommand("make it look like a car")).toBeNull();
        expect(parseQuickCommand("delete the red cube")).toBeNull();
        expect(parseQuickCommand("make the roof red")).toBeNull();
        expect(parseQuickCommand("make it twice as tall")).toBeNull();
        expect(parseQuickCommand("turn it")).toBeNull();
        expect(parseQuickCommand("")).toBeNull();
    });
});

describe("routeQuickCommand", () => {
    it("does commands about the selection only when something is selected", () => {
        expect(routeQuickCommand("make it red", 1)).toMatchObject({ type: "color" });
        // Nothing picked: the assistant knows from the chat what "it" is.
        expect(routeQuickCommand("make it red", 0)).toBeNull();
        expect(routeQuickCommand("delete it", 0)).toBeNull();
        expect(routeQuickCommand("mirror it", 0)).toBeNull();
        expect(routeQuickCommand("group them", 1)).toBeNull();
        expect(routeQuickCommand("group them", 2)).toEqual({ type: "group" });
    });

    it("does commands that need no selection either way", () => {
        expect(routeQuickCommand("undo", 0)).toEqual({ type: "undo" });
        expect(routeQuickCommand("add a box", 0)).toEqual({ type: "add", primitive: "box" });
        expect(routeQuickCommand("select all", 3)).toEqual({ type: "selectAll" });
    });

    it("suggests examples that are done here, for what's selected", () => {
        for (const selected of [0, 1])
            for (const example of quickExamples(selected)) expect(routeQuickCommand(example, selected)).not.toBeNull();
    });
});
