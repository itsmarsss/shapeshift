import { beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import type { CameraControls } from "@react-three/drei";
import { emptyDoc, useScene } from "../scene/store";
import { attachControls, showIfOffscreen } from "./frame";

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
    attachControls({ camera, fitToBox } as unknown as CameraControls);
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
