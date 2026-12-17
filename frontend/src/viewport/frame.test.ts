import { beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import type { CameraControls } from "@react-three/drei";
import { emptyDoc, useScene } from "../scene/store";
import { attachControls, frameSelection, lightSpot, showIfOffscreen } from "./frame";

const s = () => useScene.getState();
const id = (name: string) => s().doc.objects.find((o) => o.name === name)!.id;

// A camera 8 m back from the origin, looking at it.
function fakeControls() {
    const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
    camera.position.set(0, 2, 8);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const fitToBox = vi.fn();
    const getTarget = (out: THREE.Vector3) => out.set(0, 0, 0);
    attachControls({ camera, fitToBox, getTarget } as unknown as CameraControls);
    return fitToBox;
}

describe("showIfOffscreen", () => {
    beforeEach(() => {
        useScene.setState({ doc: emptyDoc(), selectedIds: [], selectedId: null, past: [], future: [] });
    });

    it("leaves the camera alone when the new objects are in view", () => {
        const fit = fakeControls();
        s().run({ type: "add", primitive: "box", name: "Near", position: [0, 0.5, 0] });
        showIfOffscreen([id("Near")]);
        expect(fit).not.toHaveBeenCalled();
    });

    it("frames the scene when a new object sits off-screen", () => {
        const fit = fakeControls();
        s().run({ type: "add", primitive: "box", name: "Far", position: [12, 0.5, 0] });
        showIfOffscreen([id("Far")]);
        expect(fit).toHaveBeenCalledTimes(1);
    });

    it("ignores ground planes, which are big by nature", () => {
        const fit = fakeControls();
        s().run({ type: "add", primitive: "plane", name: "Ground", position: [0, 0, 0], geometry: { type: "plane", width: 40, height: 40 } });
        showIfOffscreen([id("Ground")]);
        expect(fit).not.toHaveBeenCalled();
    });
});

describe("lightSpot", () => {
    beforeEach(() => {
        useScene.setState({ doc: emptyDoc(), selectedIds: [], selectedId: null, past: [], future: [] });
    });

    const inView = (camera: THREE.Camera, p: THREE.Vector3Tuple) => {
        const v = new THREE.Vector3(...p).project(camera);
        return Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1;
    };

    it("puts a new light above the scene, in view, aimed at its middle", () => {
        fakeControls();
        s().run({ type: "add", primitive: "box", name: "Box", position: [0, 0.5, 0] });
        const spot = lightSpot()!;
        expect(spot.aim).toEqual([0, 0.5, 0]);
        expect(spot.position[1]).toBeGreaterThan(1);
        // Toward the camera, which sits on +z.
        expect(spot.position[2]).toBeGreaterThan(0);
        const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
        camera.position.set(0, 2, 8);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        expect(inView(camera, spot.position)).toBe(true);
        for (const light of ["point", "spot", "directional"] as const) s().run({ type: "addLight", light, ...lightSpot()! });
        const [a, b, c] = s().doc.lights.map((l) => new THREE.Vector3(...l.position));
        // Each one has a spot of its own.
        expect(a.distanceTo(b)).toBeGreaterThan(0.5);
        expect(b.distanceTo(c)).toBeGreaterThan(0.5);
        expect(s().doc.lights.every((l) => inView(camera, l.position))).toBe(true);
    });

    it("uses what the camera looks at when the scene is empty", () => {
        fakeControls();
        const spot = lightSpot()!;
        expect(spot.aim).toEqual([0, 0, 0]);
        expect(spot.position[1]).toBeGreaterThan(0);
    });

    it("frames a selected light together with the scene", () => {
        const fit = fakeControls();
        s().run({ type: "add", primitive: "box", name: "Box", position: [-3, 0.5, 0] });
        s().run({ type: "addLight", light: "point", position: [2, 3, 2] });
        frameSelection();
        const box = fit.mock.calls[0][0] as THREE.Box3;
        expect(box.min.x).toBeLessThanOrEqual(-3.5);
        expect(box.max.y).toBeGreaterThanOrEqual(3);
    });
});
