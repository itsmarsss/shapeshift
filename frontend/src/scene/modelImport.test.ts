import { describe, expect, it } from "vitest";
import * as THREE from "three";
import type { SceneDoc, SceneObject } from "@shapeshift/shared/scene/schema";
import { boundsIn } from "./geometry";
import { defaultPrintSize, stlBuffer } from "./io";
import { binaryStlTriangles, checkTriangles, ImportProblem, MAX_TRIANGLES, MODEL_ACCEPT, modelKind, modelName, parseModel, restOnFloor } from "./modelImport";

type Tri = [number, number, number][];

// The 12 triangles of a box from `min` to `max`, as a slicer would store it.
function boxTriangles(min: [number, number, number], max: [number, number, number]): Tri[] {
    const g = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2])
        .translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2)
        .toNonIndexed();
    const p = g.getAttribute("position");
    const tris: Tri[] = [];
    for (let i = 0; i < p.count; i += 3) tris.push([0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]) as Tri);
    return tris;
}

function binaryStl(tris: Tri[]): ArrayBuffer {
    const buffer = new ArrayBuffer(84 + tris.length * 50);
    const view = new DataView(buffer);
    view.setUint32(80, tris.length, true);
    tris.forEach((tri, i) => {
        const at = 84 + i * 50 + 12;
        tri.forEach((v, k) => v.forEach((n, axis) => view.setFloat32(at + k * 12 + axis * 4, n, true)));
    });
    return buffer;
}

function asciiStl(tris: Tri[]): ArrayBuffer {
    const facets = tris.map((t) => `facet normal 0 0 0\nouter loop\n${t.map((v) => `vertex ${v.join(" ")}`).join("\n")}\nendloop\nendfacet`);
    return new TextEncoder().encode(`solid part\n${facets.join("\n")}\nendsolid part\n`).buffer as ArrayBuffer;
}

function objText(tris: Tri[]): ArrayBuffer {
    const lines = tris.flatMap((t, i) => [...t.map((v) => `v ${v.join(" ")}`), `f ${i * 3 + 1} ${i * 3 + 2} ${i * 3 + 3}`]);
    return new TextEncoder().encode(lines.join("\n")).buffer as ArrayBuffer;
}

const size = (objects: SceneObject[]) => boundsIn(objects).getSize(new THREE.Vector3());

function doc(objects: SceneObject[]): SceneDoc {
    return { version: 2, objects: objects.map((o, i) => ({ ...o, id: `o${i}` })), lights: [], environment: "none", animation: { duration: 4, loop: true, tracks: [] } };
}

describe("model files", () => {
    it("knows which files it can read", () => {
        expect(modelKind("Keychain.STL")).toBe("stl");
        expect(modelKind("thing.obj")).toBe("obj");
        expect(modelKind("car.glb")).toBe("gltf");
        expect(modelKind("car.gltf")).toBe("gltf");
        expect(modelKind("photo.png")).toBeNull();
        expect(modelKind("stl")).toBeNull();
        expect(MODEL_ACCEPT).toBe(".stl,.obj,.glb,.gltf");
    });

    it("names the object after the file", () => {
        expect(modelName("my_cool-keychain v2.stl")).toBe("my cool keychain v2");
        expect(modelName("C:\\Downloads\\Benchy.stl")).toBe("Benchy");
        expect(modelName("-dash-.obj")).toBe("-dash-");
        expect(modelName(".stl")).toBe("Model");
    });
});

describe("STL import", () => {
    // A 50 × 10 mm keychain, 4 mm thick, lying flat on the bed (Z up), away from the origin.
    const keychain = boxTriangles([100, 20, 0], [150, 30, 4]);

    it("turns millimetres into scene units at the print scale, Y up, resting on the floor in the middle", async () => {
        const [o, ...rest] = await parseModel("keychain.stl", binaryStl(keychain));
        expect(rest).toEqual([]);
        expect(o.name).toBe("keychain");
        expect(o.geometry.type).toBe("mesh");
        const s = size([o]);
        expect(s.x).toBeCloseTo(0.5);
        expect(s.y).toBeCloseTo(0.04);
        expect(s.z).toBeCloseTo(0.1);
        const box = boundsIn([o]);
        expect(box.min.y).toBeCloseTo(0);
        expect(box.getCenter(new THREE.Vector3()).x).toBeCloseTo(0);
        expect(box.getCenter(new THREE.Vector3()).z).toBeCloseTo(0);
        // Its origin is its middle, like the built-in shapes.
        expect(o.position[1]).toBeCloseTo(0.02);
        expect(o.rotation).toEqual([0, 0, 0]);
        expect(o.scale).toEqual([1, 1, 1]);
    });

    it("reads text STLs the same", async () => {
        const [o] = await parseModel("keychain.stl", asciiStl(keychain));
        expect(size([o]).x).toBeCloseTo(0.5);
        expect(size([o]).y).toBeCloseTo(0.04);
    });

    it("prints at the size it was made", async () => {
        const objects = await parseModel("keychain.stl", binaryStl(keychain));
        const longest = Math.max(...size(objects).toArray());
        expect(defaultPrintSize(longest)).toBe(50);
        const out = await stlBuffer(doc(objects), { size: defaultPrintSize(longest) });
        const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
        const printed = new STLLoader().parse(out.buffer as ArrayBuffer);
        printed.computeBoundingBox();
        const bed = printed.boundingBox!.getSize(new THREE.Vector3());
        expect(bed.x).toBeCloseTo(50, 3);
        expect(bed.y).toBeCloseTo(10, 3);
        expect(bed.z).toBeCloseTo(4, 3);
    });

    it("reads the triangle count of a binary STL from its header", () => {
        expect(binaryStlTriangles(binaryStl(keychain))).toBe(12);
        expect(binaryStlTriangles(asciiStl(keychain))).toBeNull();
        expect(binaryStlTriangles(new ArrayBuffer(10))).toBeNull();
    });

    it("turns away a model with too many triangles", async () => {
        const huge = binaryStl([]);
        const big = new ArrayBuffer(84 + (MAX_TRIANGLES + 1) * 50);
        new Uint8Array(big).set(new Uint8Array(huge));
        new DataView(big).setUint32(80, MAX_TRIANGLES + 1, true);
        const refused = parseModel("statue.stl", big);
        await expect(refused).rejects.toBeInstanceOf(ImportProblem);
        await expect(refused).rejects.toThrow("This model is too detailed to add. It has 200,001 triangles and the limit is 200,000.");
    });

    it("allows up to the limit", () => {
        expect(() => checkTriangles(MAX_TRIANGLES)).not.toThrow();
        expect(() => checkTriangles(MAX_TRIANGLES + 1)).toThrow(ImportProblem);
    });

    it("adds nothing from an empty file", async () => {
        expect(await parseModel("empty.stl", binaryStl([]))).toEqual([]);
    });

    it("refuses files it can't read", async () => {
        await expect(parseModel("photo.png", new ArrayBuffer(4))).rejects.toThrow("ShapeShift can add .stl, .obj, .glb and .gltf models.");
    });
});

describe("OBJ import", () => {
    it("takes a big OBJ to be in millimetres", async () => {
        const [o] = await parseModel("bracket.obj", objText(boxTriangles([0, 0, 0], [40, 20, 30])));
        expect(o.name).toBe("bracket");
        const s = size([o]);
        expect(s.x).toBeCloseTo(0.4);
        expect(s.y).toBeCloseTo(0.2);
        expect(s.z).toBeCloseTo(0.3);
        expect(boundsIn([o]).min.y).toBeCloseTo(0);
    });

    it("keeps a small OBJ at its own size, Y up", async () => {
        const [o] = await parseModel("crate.obj", objText(boxTriangles([-1, -1, -1], [1, 2, 1])));
        const s = size([o]);
        expect(s.x).toBeCloseTo(2);
        expect(s.y).toBeCloseTo(3);
        expect(boundsIn([o]).min.y).toBeCloseTo(0);
    });
});

describe("restOnFloor", () => {
    it("moves several objects together onto the floor, centred", () => {
        const cube = (position: [number, number, number]): SceneObject => ({
            id: "",
            name: "Cube",
            geometry: { type: "box", width: 1, height: 1, depth: 1 },
            position,
            rotation: [0, 0, 0],
            scale: [1, 2, 1],
            material: { color: "#ffffff", metalness: 0, roughness: 0.5, opacity: 1 },
        });
        const placed = restOnFloor([cube([4, 5, 0]), cube([6, 5, 2])]);
        const box = boundsIn(placed);
        expect(box.min.y).toBeCloseTo(0);
        expect(box.getCenter(new THREE.Vector3()).x).toBeCloseTo(0);
        expect(box.getCenter(new THREE.Vector3()).z).toBeCloseTo(0);
        // They keep their places relative to each other.
        expect(placed[1].position[0] - placed[0].position[0]).toBeCloseTo(2);
        expect(placed[1].position[2] - placed[0].position[2]).toBeCloseTo(2);
    });
});
