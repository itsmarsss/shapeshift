import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { SceneDoc, type Geometry } from "@shapeshift/shared/scene/schema";
import { booleanGeometry, boxRoundness, buildGeometry, editableMesh, localBounds, maxBoxRadius, withBoxRoundness } from "./geometry";
import { cutGeometries, solidMeshes } from "./holes";
import { loadCsg } from "./csg";
import { stlBuffer, toThreeScene } from "./io";
import { emptyDoc, useScene } from "./store";

const s = () => useScene.getState();
const get = (name: string) => s().doc.objects.find((o) => o.name === name)!;

function volume(geometry: THREE.BufferGeometry) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.getAttribute("position");
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    let v = 0;
    for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
    return v;
}

type Box = Extract<Geometry, { type: "box" }>;
const box = (width: number, height: number, depth: number, radius?: number): Box => ({ type: "box", width, height, depth, ...(radius === undefined ? {} : { radius }) });

// Whether any point of the shape sits within `reach` of a corner of its box,
// looking down the given axis.
function reachesCorner(geometry: THREE.BufferGeometry, size: THREE.Vector3, along: "x" | "y" | "z", reach: number) {
    const [u, v] = (["x", "y", "z"] as const).filter((k) => k !== along);
    const p = geometry.getAttribute("position");
    const point = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
        point.fromBufferAttribute(p, i);
        if (size[u] / 2 - Math.abs(point[u]) < reach && size[v] / 2 - Math.abs(point[v]) < reach) return true;
    }
    return false;
}

beforeEach(() => s().load(emptyDoc()));

describe("rounded boxes", () => {
    it("stays a plain box without a radius, and saved scenes without one still load", () => {
        expect(buildGeometry(box(1, 2, 3))).toBeInstanceOf(THREE.BoxGeometry);
        expect(buildGeometry(box(1, 2, 3, 0)).getAttribute("position").count).toBe(24);
        expect(SceneDoc.safeParse({ ...emptyDoc(), objects: [{ id: "a", name: "Box", geometry: box(1, 1, 1), position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], material: { color: "#ffffff", metalness: 0, roughness: 0.5, opacity: 1 } }] }).success).toBe(true);
    });

    it("keeps its size and loses a little volume as it rounds", () => {
        let last = 8;
        for (const radius of [0.1, 0.4, 0.8, 1]) {
            const geometry = buildGeometry(box(2, 2, 2, radius));
            const size = localBounds(box(2, 2, 2, radius)).getSize(new THREE.Vector3());
            expect(size.toArray().map((v) => Math.round(v * 1e4) / 1e4)).toEqual([2, 2, 2]);
            const v = volume(geometry);
            expect(v).toBeGreaterThan(0);
            expect(v).toBeLessThan(last);
            last = v;
        }
        // Fully rounded, a cube is a ball.
        expect(last / ((4 / 3) * Math.PI)).toBeGreaterThan(0.97);
    });

    it("caps the radius at half the middle side", () => {
        expect(maxBoxRadius({ width: 4, height: 0.3, depth: 2 })).toBe(1);
        expect(volume(buildGeometry(box(4, 0.3, 2, 50)))).toBeCloseTo(volume(buildGeometry(box(4, 0.3, 2, 1))), 6);
    });

    it.each([
        ["lying flat", box(4, 0.3, 2, 0.6), "y"],
        ["standing on its side", box(0.3, 2, 4, 0.6), "x"],
        ["facing forward", box(4, 2, 0.3, 0.6), "z"],
    ] as const)("rounds a thin plate's corners past its thickness, %s", (_, g, along) => {
        const geometry = buildGeometry(g);
        const size = localBounds(g).getSize(new THREE.Vector3());
        expect([size.x, size.y, size.z].map((v) => Math.round(v * 1e5) / 1e5)).toEqual([g.width, g.height, g.depth]);
        expect(volume(geometry)).toBeGreaterThan(0);
        // The corners seen from the big face are cut back by the radius...
        expect(reachesCorner(geometry, size, along, 0.1)).toBe(false);
        // ...while a plain plate goes right into them.
        expect(reachesCorner(buildGeometry({ ...g, radius: 0 }), size, along, 0.1)).toBe(true);
        // About a rounded rectangle's area times the thickness, less the soft rim.
        const thickness = size[along];
        const area = g.width * g.height * g.depth / thickness - (4 - Math.PI) * 0.6 * 0.6;
        expect(volume(geometry)).toBeLessThan(area * thickness);
        expect(volume(geometry)).toBeGreaterThan(area * thickness * 0.85);
    });

    it("keeps the radius when its size changes", () => {
        s().run({ type: "add", primitive: "box", name: "Plate", geometry: box(2, 0.2, 1, 0.3) });
        const plate = get("Plate");
        s().run({ type: "geometry", target: plate.id, geometry: { ...plate.geometry, width: 3 } as Geometry });
        expect(get("Plate").geometry).toEqual(box(3, 0.2, 1, 0.3));
    });

    it("can have a hole cut through it, and exports the cut", async () => {
        await loadCsg();
        s().run([
            { type: "add", primitive: "box", name: "Plate", geometry: box(4, 0.3, 2, 0.6), position: [0, 0.15, 0] },
            { type: "add", primitive: "cylinder", name: "Hole", geometry: { type: "cylinder", radiusTop: 0.3, radiusBottom: 0.3, height: 1 }, position: [-1.2, 0.15, 0] },
            { type: "hole", target: "Hole", hole: true },
            { type: "group", name: "Tag", targets: ["Plate", "Hole"] },
        ]);
        const whole = volume(buildGeometry(get("Plate").geometry));
        const cut = cutGeometries(s().doc.objects).get(get("Plate").id)!;
        expect(cut.getAttribute("position").count).toBeGreaterThan(0);
        // The hole takes out a cylinder as tall as the plate.
        expect(volume(cut)).toBeCloseTo(whole - Math.PI * 0.09 * 0.3, 1);
        expect(volume(cut)).toBeLessThan(whole - 0.07);

        expect(solidMeshes(s().doc.objects).map((m) => m.object.name)).toEqual(["Plate"]);
        const stl = await stlBuffer(s().doc, { size: 40 });
        expect(stl.getUint32(80, true)).toBeGreaterThan(100);
        expect(toThreeScene(s().doc).children).toHaveLength(1);
    });

    it("can be combined for good with another shape", async () => {
        await loadCsg();
        s().run([
            { type: "add", primitive: "box", name: "Plate", geometry: box(4, 0.3, 2, 0.6), position: [0, 0.15, 0] },
            { type: "add", primitive: "cylinder", name: "Pin", geometry: { type: "cylinder", radiusTop: 0.3, radiusBottom: 0.3, height: 1 }, position: [0, 0.15, 0] },
        ]);
        const result = booleanGeometry("subtract", get("Plate"), get("Pin"));
        expect(result?.geometry.type).toBe("mesh");
        expect(result!.geometry.type === "mesh" && result!.geometry.indices.length).toBeGreaterThan(0);
    });
    it.each([
        ["a cube", box(1, 1, 1, 0.2)],
        ["a thin plate", box(5.2, 0.3, 2, 1)],
    ] as const)("gives %s a handful of points to edit, at its full size", (_, g) => {
        const mesh = editableMesh(g);
        // About as many as a ball has, not the hundreds it's drawn with.
        expect(mesh.positions.length / 3).toBeLessThan(200);
        const size = new THREE.Box3().setFromArray(mesh.positions).getSize(new THREE.Vector3());
        // Within a hair: the coarse bevel bulges a little at the corners.
        [g.width, g.height, g.depth].forEach((side, i) => expect(size.getComponent(i)).toBeCloseTo(side, 2));
    });
});

describe("corner roundness", () => {
    it("goes from sharp to as round as the box allows", () => {
        const plate = box(4, 0.3, 2);
        expect(boxRoundness(plate)).toBe(0);
        expect(withBoxRoundness(plate, 0.5)).toEqual(box(4, 0.3, 2, 0.5));
        expect(boxRoundness(withBoxRoundness(plate, 0.5))).toBe(0.5);
        expect(withBoxRoundness(plate, 1)).toEqual(box(4, 0.3, 2, 1));
        // Back to sharp leaves no radius behind.
        expect(withBoxRoundness(box(4, 0.3, 2, 0.5), 0)).toEqual(plate);
        // A radius bigger than the box allows reads as fully round.
        expect(boxRoundness(box(4, 0.3, 2, 5))).toBe(1);
    });
});
