import { describe, expect, it } from "vitest";
import type { SceneDoc, SceneObject } from "@shapeshift/shared/scene/schema";
import { filesToAdd, freeGroupName, placeAt } from "./addModel";
import { defaultPrintSize } from "./io";

const object = (name: string, group?: string): SceneObject => ({
    id: name,
    name,
    ...(group ? { group } : {}),
    geometry: { type: "box", width: 1, height: 1, depth: 1 },
    position: [0, 0.5, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    material: { color: "#ffffff", metalness: 0, roughness: 0.5, opacity: 1 },
});

const doc = (objects: SceneObject[]): SceneDoc => ({ version: 2, objects, lights: [], environment: "none", animation: { duration: 4, loop: true, tracks: [] } });

describe("adding a model", () => {
    it("moves it to a spot without lifting it", () => {
        expect(placeAt([object("a")], 3, -1.5)[0].position).toEqual([3, 0.5, -1.5]);
    });

    it("names its group so it doesn't join another", () => {
        expect(freeGroupName(doc([]), "car")).toBe("car");
        expect(freeGroupName(doc([object("car")]), "car")).toBe("car 2");
        expect(freeGroupName(doc([object("wheel", "car"), object("car 2")]), "car")).toBe("car 3");
    });

    it("takes the model files from a drop", () => {
        const file = (name: string) => new File(["x"], name);
        expect(filesToAdd([file("a.png"), file("b.stl"), file("c.OBJ")]).map((f) => f.name)).toEqual(["b.stl", "c.OBJ"]);
        // With none, the first is kept so the person is told why.
        expect(filesToAdd([file("a.png"), file("b.txt")]).map((f) => f.name)).toEqual(["a.png"]);
        expect(filesToAdd([])).toEqual([]);
    });
});

describe("print size to start on", () => {
    it("is the size in the scene at 10 cm a unit when that's a sensible print", () => {
        expect(defaultPrintSize(1)).toBe(100);
        expect(defaultPrintSize(0.5)).toBe(50);
        expect(defaultPrintSize(0.123456)).toBe(12.3);
        expect(defaultPrintSize(1.5)).toBe(150);
    });

    it("falls back to Medium for tiny or big scenes", () => {
        expect(defaultPrintSize(0.05)).toBe(100);
        expect(defaultPrintSize(3)).toBe(100);
    });
});
