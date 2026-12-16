import { create } from "zustand";
import * as THREE from "three";
import type { CameraControls } from "@react-three/drei";
import { worldBounds } from "../assistant/assistant";
import { shownObjects } from "../scene/visibility";
import { useScene } from "../scene/store";
import type { SceneObject, Vec3 } from "@shapeshift/shared/scene/schema";

// Camera moves that buttons, shortcuts and dialogs outside the canvas can ask
// for. CameraBridge, inside the canvas, hands over the camera controls; a move
// asked for before they exist waits until they do.

export type ViewSide = "front" | "back" | "left" | "right" | "top" | "bottom";

// The camera's angles, for the view cube to follow.
export const useCameraAngles = create<{ azimuth: number; polar: number }>(() => ({ azimuth: 0, polar: Math.PI / 3 }));

let controls: CameraControls | null = null;
let pending: (() => void) | null = null;
// Asks the canvas for a frame; it only draws when something changes.
let redraw = () => {};

// The 3D view's canvas, which sits below the top bar rather than filling the window.
let canvas: HTMLCanvasElement | null = null;

export function attachControls(next: CameraControls | null, invalidate?: () => void, element?: HTMLCanvasElement) {
    controls = next;
    if (invalidate) redraw = invalidate;
    if (element) canvas = element;
    if (next && pending) {
        const run = pending;
        pending = null;
        run();
    }
}

// The camera's controls, once the canvas has them.
export const cameraControls = () => controls;

function withControls(move: (c: CameraControls) => void) {
    if (controls) move(controls);
    else pending = () => move(controls!);
}

// Room around what's framed, plus room for the panels covering the sides and
// bottom, so it lands in the part of the view that's still visible.
function padding(box: THREE.Box3) {
    const editor = typeof document === "undefined" ? null : document.querySelector<HTMLElement>("[data-editor]");
    const css = editor ? getComputedStyle(editor) : null;
    const px = (name: string) => parseFloat(css?.getPropertyValue(name) ?? "") || 0;
    const width = editor?.clientWidth || (typeof window === "undefined" ? 1200 : window.innerWidth);
    const height = editor?.clientHeight || (typeof window === "undefined" ? 800 : window.innerHeight);
    const left = px("--left-inset");
    const right = px("--right-inset");
    const bottom = px("--bottom-offset");
    const freeWidth = Math.max(200, width - left - right);
    const freeHeight = Math.max(200, height - bottom);
    const size = box.getSize(new THREE.Vector3());
    const across = Math.max(size.x, size.z) + 1.2;
    const tall = size.y + 1.2;
    return {
        paddingTop: 0.6,
        paddingBottom: 0.6 + (tall * bottom) / freeHeight,
        paddingLeft: 0.6 + (across * left) / freeWidth,
        paddingRight: 0.6 + (across * right) / freeWidth,
    };
}

// The objects' combined bounds. With `skipPlanes`, flat ground planes are left
// out unless there's nothing else.
function objectsBox(objects: SceneObject[], skipPlanes = true) {
    const solid = skipPlanes ? objects.filter((o) => o.geometry.type !== "plane") : objects;
    const box = new THREE.Box3();
    for (const o of solid.length ? solid : objects) {
        const b = worldBounds(o);
        box.expandByPoint(new THREE.Vector3(...b.min)).expandByPoint(new THREE.Vector3(...b.max));
    }
    return box;
}

// Everything, or just the selection when there is one. Flat ground planes are
// left out of "everything", so the camera frames the subject. Selected lights
// alone come with the scene around them, so they're seen in context rather
// than as a dot in empty space.
function bounds(onlySelection: boolean) {
    const { doc, selectedIds } = useScene.getState();
    const picked = onlySelection ? selectedIds : [];
    // Hidden objects aren't drawn, so the camera leaves them out.
    const shown = shownObjects(doc.objects);
    const objects = picked.length ? shown.filter((o) => picked.includes(o.id)) : shown;
    const lights = picked.length ? doc.lights.filter((l) => picked.includes(l.id)) : [];
    const box = objects.length ? objectsBox(objects, !picked.length) : objectsBox(shown);
    for (const l of lights) box.expandByPoint(new THREE.Vector3(...l.position));
    if (box.isEmpty()) return null;
    // A single point (one light) still needs some room around it.
    if (box.getSize(new THREE.Vector3()).length() < 0.5) box.expandByScalar(0.5);
    return box;
}

// The whole scene's bounds (flat ground planes left out), for the spinning
// clip to circle. Null when the scene is empty.
export const sceneBounds = () => bounds(false);

export function frameScene() {
    withControls((c) => {
        const box = bounds(false);
        if (box) void c.fitToBox(box, true, padding(box));
    });
}

// Frames the scene when any of these objects sit partly outside the view: a
// build the assistant just made shouldn't land off-screen. Leaves the camera
// alone when all of them are already in view, so small changes don't jolt it.
export function showIfOffscreen(ids: string[]) {
    withControls((c) => {
        const { doc } = useScene.getState();
        const box = new THREE.Box3();
        for (const o of doc.objects)
            if (ids.includes(o.id) && !o.hidden && o.geometry.type !== "plane") {
                const b = worldBounds(o);
                box.expandByPoint(new THREE.Vector3(...b.min)).expandByPoint(new THREE.Vector3(...b.max));
            }
        if (box.isEmpty()) return;
        const camera = c.camera;
        camera.updateMatrixWorld();
        const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        const corner = new THREE.Vector3();
        for (let i = 0; i < 8; i++) {
            corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
            if (!frustum.containsPoint(corner)) return frameScene();
        }
    });
}

export function frameSelection() {
    withControls((c) => {
        const box = bounds(true);
        if (box) void c.fitToBox(box, true, padding(box));
    });
}

// Whether a point shows on screen, clear of the edges (the top bar and the
// rail sit over them).
function onScreen(camera: THREE.Camera, point: THREE.Vector3) {
    const p = point.clone().project(camera);
    return p.z < 1 && Math.abs(p.x) < 0.8 && p.y > -0.75 && p.y < 0.7;
}

// Where a new light goes so it lands in view: above the scene and a little
// toward the camera, aimed at the scene's middle (with nothing in the scene,
// above what the camera looks at). A light already there pushes the new one
// to the side. Null until the view exists, so the light keeps its default.
export function lightSpot(): { position: Vec3; aim: Vec3 } | null {
    if (!controls) return null;
    const camera = controls.camera;
    camera.updateMatrixWorld();
    const { doc } = useScene.getState();
    const box = objectsBox(shownObjects(doc.objects));
    const target = controls.getTarget(new THREE.Vector3());
    const center = box.isEmpty() ? new THREE.Vector3(target.x, 0, target.z) : box.getCenter(new THREE.Vector3());
    const top = box.isEmpty() ? 0 : box.max.y;
    const reach = box.isEmpty() ? 1 : Math.max(1, Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2);
    const toward = camera.position.clone().sub(center).setY(0);
    if (toward.lengthSq() < 1e-6) toward.set(0, 0, 1);
    toward.normalize();
    const side = new THREE.Vector3(toward.z, 0, -toward.x);
    const taken = (p: THREE.Vector3) => doc.lights.some((l) => p.distanceTo(new THREE.Vector3(...l.position)) < 0.6);
    let fallback: THREE.Vector3 | null = null;
    for (const rise of [2, 1.5, 1, 0.6])
        for (const shift of [0, 1, -1, 2, -2]) {
            const p = center.clone().addScaledVector(toward, reach * 0.5).addScaledVector(side, shift);
            p.y = top + rise;
            if (!onScreen(camera, p)) continue;
            if (!taken(p)) return { position: p.toArray() as Vec3, aim: center.toArray() as Vec3 };
            fallback ??= p;
        }
    const p = fallback ?? center.clone().setY(top + 0.6);
    return { position: p.toArray() as Vec3, aim: center.toArray() as Vec3 };
}

// Side views sit a hair above level: exactly level, the gizmo flips its up arrow.
const LEVEL = Math.PI / 2 - 0.001;
const SIDES: Record<ViewSide, [number, number]> = {
    front: [0, LEVEL],
    back: [Math.PI, LEVEL],
    right: [Math.PI / 2, LEVEL],
    left: [-Math.PI / 2, LEVEL],
    // Almost straight down, so the camera still knows which way is up.
    top: [0, 0.0001],
    bottom: [0, Math.PI - 0.0001],
};

// Turns the camera to look from one side, the short way round.
export function viewFrom(side: ViewSide) {
    withControls((c) => {
        const [azimuth, polar] = SIDES[side];
        const turns = Math.round((c.azimuthAngle - azimuth) / (Math.PI * 2));
        void c.rotateTo(azimuth + turns * Math.PI * 2, polar, true);
    });
}

// Turns the camera around what it's looking at, for dragging the view cube.
export function orbitBy(azimuth: number, polar: number) {
    if (!controls) return;
    void controls.rotate(azimuth, polar, false);
    redraw();
}

// A point given as a share of the window (as hand positions are) as a share
// of the 3D view instead.
export function windowToView(x: number, y: number): [number, number] {
    const rect = canvas?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return [x, y];
    return [(x * window.innerWidth - rect.left) / rect.width, (y * window.innerHeight - rect.top) / rect.height];
}

// Where a point on screen (0 to 1 across and down) meets the floor, if it does.
export function floorPointAt(x: number, y: number): [number, number] | null {
    if (!controls) return null;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(x * 2 - 1, -(y * 2 - 1)), controls.camera);
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    // Too far off toward the horizon isn't a useful place to put something.
    return hit && hit.length() < 40 ? [hit.x, hit.z] : null;
}

// Back to where a new scene starts.
export function resetView() {
    withControls((c) => void c.setLookAt(4, 3.5, 6, 0, 0, 0, true));
}
