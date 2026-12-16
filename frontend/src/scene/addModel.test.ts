import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SceneDoc, SceneObject } from "@shapeshift/shared/scene/schema";
import { ROOM_LIMITS } from "@shapeshift/shared/collab/protocol";
import { addModelFile, filesToAdd, fitsInRoom, freeGroupName, placeAt } from "./addModel";
import { defaultPrintSize } from "./io";
import { emptyDoc, useScene } from "./store";
import { useCollab } from "../collab/session";
import { useToast } from "../ui/toast";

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

// A box as a text STL, in millimetres.
function boxStl(name: string, mm: number) {
    const tri = (a: number[], b: number[], c: number[]) => `facet normal 0 0 0\nouter loop\n${[a, b, c].map((v) => `vertex ${v.join(" ")}`).join("\n")}\nendloop\nendfacet`;
    const p = (x: number, y: number, z: number) => [x * mm, y * mm, z * mm];
    const quads = [
        [p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0)],
        [p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)],
        [p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1)],
        [p(0, 1, 0), p(0, 1, 1), p(1, 1, 1), p(1, 1, 0)],
        [p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)],
        [p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1)],
    ];
    const facets = quads.flatMap(([a, b, c, d]) => [tri(a, b, c), tri(a, c, d)]);
    return new File([`solid x\n${facets.join("\n")}\nendsolid x\n`], name);
}

// A GLB with two triangles as separate parts.
function twoPartGlb(name: string) {
    const bin = new Uint8Array(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);
    const gltf = {
        asset: { version: "2.0" },
        scene: 0,
        scenes: [{ nodes: [0, 1] }],
        nodes: [
            { mesh: 0, name: "Wheel" },
            { mesh: 0, name: "Body", translation: [2, 0, 0] },
        ],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] }],
        bufferViews: [{ buffer: 0, byteLength: bin.length }],
        buffers: [{ byteLength: bin.length }],
    };
    let json = JSON.stringify(gltf);
    while (json.length % 4) json += " ";
    const jsonBytes = new TextEncoder().encode(json);
    const out = new Uint8Array(12 + 8 + jsonBytes.length + 8 + bin.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, 0x46546c67, true);
    view.setUint32(4, 2, true);
    view.setUint32(8, out.length, true);
    view.setUint32(12, jsonBytes.length, true);
    view.setUint32(16, 0x4e4f534a, true);
    out.set(jsonBytes, 20);
    const at = 20 + jsonBytes.length;
    view.setUint32(at, bin.length, true);
    view.setUint32(at + 4, 0x004e4942, true);
    out.set(bin, at + 8);
    return new File([out], name);
}

describe("addModelFile", () => {
    beforeEach(() => {
        useScene.getState().load(emptyDoc());
        useToast.setState({ toast: null });
    });
    afterEach(() => useCollab.setState({ roomId: null }));

    it("adds an STL as one object in one undo step, selected", async () => {
        await addModelFile(boxStl("my_part.stl", 20));
        const { doc, past, selectedIds } = useScene.getState();
        expect(doc.objects.map((o) => o.name)).toEqual(["my part"]);
        expect(past).toHaveLength(1);
        expect(selectedIds).toEqual([doc.objects[0].id]);
        useScene.getState().undo();
        expect(useScene.getState().doc.objects).toEqual([]);
    });

    it("groups a model in parts under the file name, still one undo step", async () => {
        await addModelFile(twoPartGlb("car.glb"));
        const { doc, past, selectedIds } = useScene.getState();
        expect(doc.objects.map((o) => [o.name, o.group])).toEqual([
            ["Wheel", "car"],
            ["Body", "car"],
        ]);
        expect(past).toHaveLength(1);
        expect(selectedIds).toHaveLength(2);
        useScene.getState().undo();
        expect(useScene.getState().doc.objects).toEqual([]);
    });

    it("says why when a file isn't a model", async () => {
        await addModelFile(new File(["x"], "photo.png"));
        expect(useScene.getState().doc.objects).toEqual([]);
        expect(useToast.getState().toast?.text).toMatch(/isn't a 3D model/);
    });

    it("turns away a model too big to send to a live room", async () => {
        const big = (n: number): SceneObject => ({ ...object("big"), geometry: { type: "mesh", positions: Array(n).fill(0.12345), indices: [] } });
        expect(fitsInRoom([big(1000)])).toBe(true);
        expect(fitsInRoom([big(ROOM_LIMITS.messageBytes / 4)])).toBe(false);

        // 40,000 separate triangles: under the triangle cap, too big for a room.
        const count = 40_000;
        const data = new ArrayBuffer(84 + count * 50);
        const view = new DataView(data);
        view.setUint32(80, count, true);
        for (let i = 0; i < count; i++) {
            const at = 84 + i * 50 + 12;
            const [x, y] = [(i % 200) * 0.37, Math.floor(i / 200) * 0.41];
            [x, y, 0, x + 0.3, y, 0.1, x, y + 0.3, 0.2].forEach((v, k) => view.setFloat32(at + k * 4, v, true));
        }
        const statue = new File([data], "statue.stl");

        useCollab.setState({ roomId: "room" });
        await addModelFile(statue);
        expect(useScene.getState().doc.objects).toEqual([]);
        expect(useToast.getState().toast?.text).toMatch(/too detailed to add in a live room/);
        await addModelFile(boxStl("small.stl", 20));
        expect(useScene.getState().doc.objects).toHaveLength(1);

        useCollab.setState({ roomId: null });
        await addModelFile(statue);
        expect(useScene.getState().doc.objects).toHaveLength(2);
    });
});
