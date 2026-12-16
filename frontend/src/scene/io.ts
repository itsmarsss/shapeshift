import * as THREE from "three";
import { boundsIn, flipWinding } from "./geometry";
import { holeGroups, solidMeshes } from "./holes";
import { loadCsg } from "./csg";
import { animationClip } from "./clip";
import { SceneDoc } from "@shapeshift/shared/scene/schema";
import { track } from "../telemetry";
import { withoutHidden } from "./visibility";

export function download(data: BlobPart, filename: string, type: string) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.style.display = "none";
    // Firefox and Safari can drop a download from a link that isn't on the
    // page, or whose address is let go of straight away.
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// "Windmill farm!" -> "windmill-farm". Empty when nothing usable is left.
export function slugify(title: string) {
    return title
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60)
        .replace(/-+$/, "");
}

// A file name from the cloud scene's title, so downloads aren't all "scene".
// The account store is loaded by then; importing it here lazily keeps this
// file light for the places that only need the scene helpers.
export async function exportName(extension: string) {
    const { useAccount } = await import("../account/store");
    return `${slugify(useAccount.getState().cloudTitle) || "shapeshift-scene"}.${extension}`;
}

export async function saveSceneFile(doc: SceneDoc) {
    download(JSON.stringify(doc, null, 2), await exportName("shapeshift.json"), "application/json");
}

export function parseSceneFile(text: string): SceneDoc | null {
    try {
        const parsed = SceneDoc.safeParse(JSON.parse(text));
        return parsed.success ? parsed.data : null;
    } catch {
        return null;
    }
}

// Hidden objects are left out, here and in every export.
export function toThreeScene(full: SceneDoc): THREE.Scene {
    const doc = withoutHidden(full);
    const scene = new THREE.Scene();
    for (const { object: o, geometry } of solidMeshes(doc.objects)) {
        const mesh = new THREE.Mesh(
            geometry,
            new THREE.MeshPhysicalMaterial({
                color: o.material.color,
                metalness: o.material.metalness,
                roughness: o.material.roughness,
                opacity: o.material.opacity,
                transparent: o.material.opacity < 1,
                emissive: o.material.emissive ?? o.material.color,
                emissiveIntensity: o.material.emissiveIntensity ?? 0,
                transmission: o.material.transmission ?? 0,
            })
        );
        mesh.name = o.name;
        mesh.position.set(...o.position);
        mesh.rotation.set(...o.rotation);
        mesh.scale.set(...o.scale);
        scene.add(mesh);
    }
    for (const l of doc.lights) {
        const light =
            l.type === "point"
                ? new THREE.PointLight(l.color, l.intensity, l.distance)
                : l.type === "spot"
                  ? new THREE.SpotLight(l.color, l.intensity, l.distance, l.angle, 0.35)
                  : new THREE.DirectionalLight(l.color, l.intensity);
        light.name = l.name;
        light.position.set(...l.position);
        if (light instanceof THREE.SpotLight || light instanceof THREE.DirectionalLight) {
            // glTF lights shine down their local -Z axis, so point that at the aim.
            light.lookAt(new THREE.Vector3(...l.aim));
            light.target.position.set(...l.aim);
            scene.add(light.target);
        }
        scene.add(light);
    }
    return scene;
}

export async function glbBuffer(full: SceneDoc): Promise<ArrayBuffer> {
    const doc = withoutHidden(full);
    if (holeGroups(doc.objects).size) await loadCsg();
    const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
    const clip = animationClip(doc);
    return (await new GLTFExporter().parseAsync(toThreeScene(doc), { binary: true, ...(clip ? { animations: [clip] } : {}) })) as ArrayBuffer;
}

export async function exportGLB(doc: SceneDoc) {
    track("export", "glb");
    download(await glbBuffer(doc), await exportName("glb"), "model/gltf-binary");
}

// How the print dialog reads the scene: one unit prints as 10 cm, so a 1 unit
// box comes out 100 mm wide (its Medium size). Imported print files use the same
// scale the other way, so they print at the size they were made.
export const PRINT_MM_PER_UNIT = 100;

// The print size to start the dialog on: the size things are in the scene at
// that scale, unless that's too small to print well or bigger than the Large
// choice, when it's Medium.
export function defaultPrintSize(longest: number): number {
    const real = Math.round(longest * PRINT_MM_PER_UNIT * 10) / 10;
    return real >= 10 && real <= 150 ? real : 100;
}

export type PrintOptions = {
    // Length of the longest side of the print, in millimetres.
    size: number;
    // Only these objects, or everything when empty.
    ids?: string[];
};

// Objects to print with their real-world size in scene units (metres). Holes
// and hidden objects aren't printed.
export function printableBounds(doc: SceneDoc, ids: string[] = []) {
    const objects = (ids.length ? doc.objects.filter((o) => ids.includes(o.id)) : doc.objects).filter((o) => !o.hole && !o.hidden);
    return { objects, box: boundsIn(objects) };
}

// The size the print dialog starts at, in millimetres for the longest side. A
// scene made for printing (like the keychain template) says how big it is;
// anything else starts at a medium size.
export function startingPrintSize(longest: number | null, printScale?: number): number {
    if (!longest) return 100;
    // A print template knows its size; otherwise the object's own size when it
    // reads as a real print (an imported STL), else a sensible 100 mm.
    if (!printScale) return defaultPrintSize(longest);
    return Math.min(2000, Math.max(1, Math.round(longest * printScale)));
}

// Builds a binary STL scaled to the requested size. Slicers expect Z up and
// millimetres, and the model resting on the bed, so it's turned and moved to fit.
export async function stlBuffer(full: SceneDoc, { size, ids }: PrintOptions): Promise<DataView> {
    const doc = withoutHidden(full);
    const { STLExporter } = await import("three/examples/jsm/exporters/STLExporter.js");
    // Holes have to be cut out before the shape is written.
    if (holeGroups(doc.objects).size) await loadCsg();
    const { objects, box } = printableBounds(doc, ids);
    const chosen = new Set(objects.map((o) => o.id));
    const root = new THREE.Group();
    const inner = new THREE.Group();
    for (const { object: o, geometry } of solidMeshes(doc.objects)) {
        if (!chosen.has(o.id)) continue;
        const mirrored = o.scale[0] * o.scale[1] * o.scale[2] < 0;
        const mesh = new THREE.Mesh(mirrored ? flipWinding(geometry) : geometry);
        mesh.position.set(...o.position);
        mesh.rotation.set(...o.rotation);
        mesh.scale.set(...o.scale);
        inner.add(mesh);
    }
    const extent = box.getSize(new THREE.Vector3());
    const longest = Math.max(extent.x, extent.y, extent.z) || 1;
    const center = box.getCenter(new THREE.Vector3());
    // Centre on the bed with the lowest point at zero, then scale and turn Y-up into Z-up.
    inner.position.set(-center.x, -box.min.y, -center.z);
    root.add(inner);
    root.scale.setScalar(size / longest);
    root.rotation.x = Math.PI / 2;
    root.updateMatrixWorld(true);
    return new STLExporter().parse(root, { binary: true });
}

export async function exportSTL(doc: SceneDoc, options: PrintOptions) {
    track("export", "stl");
    const data = await stlBuffer(doc, options);
    download(data.buffer as ArrayBuffer, await exportName("stl"), "model/stl");
}
