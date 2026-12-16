import * as THREE from "three";
import type { SceneObject } from "@shapeshift/shared/scene/schema";
import { boundsIn, toMeshGeometry } from "./geometry";
import { DEFAULT_MATERIAL } from "./commands";
import { PRINT_MM_PER_UNIT } from "./io";

// Turning a model file into scene objects. STL and OBJ come in as one object
// each; a glTF keeps its parts. Whatever comes in sits on the floor in the
// middle, so the caller only has to move it to a free spot.

export type ModelKind = "stl" | "obj" | "gltf";

const KINDS: Record<string, ModelKind> = { stl: "stl", obj: "obj", glb: "gltf", gltf: "gltf" };

// For the file picker's accept list.
export const MODEL_ACCEPT = Object.keys(KINDS)
    .map((ext) => `.${ext}`)
    .join(",");

// More than this and cutting holes gets slow and a live room's updates get
// too big to send, so the model is turned away.
export const MAX_TRIANGLES = 200_000;

// OBJ files have no units. Ones made for printing are in millimetres and
// usually tens of them across; ones from games and Blender are in metres and a
// few across. Anything longer than this is taken to be in millimetres.
const OBJ_MM_ABOVE = 10;

// What went wrong, in words to show the person as is.
export class ImportProblem extends Error {}

export function modelKind(fileName: string): ModelKind | null {
    const ext = /\.([^.]+)$/.exec(fileName)?.[1]?.toLowerCase();
    return (ext && KINDS[ext]) || null;
}

// "my_cool-keychain v2.stl" → "my cool keychain v2"
export function modelName(fileName: string): string {
    const base = fileName
        .replace(/^.*[\\/]/, "")
        .replace(/\.[^.]+$/, "")
        .replace(/[_\s]+/g, " ")
        .replace(/(?<=\S)-(?=\S)/g, " ")
        .trim();
    return base.slice(0, 40).trim() || "Model";
}

export function triangleCount(geometry: THREE.BufferGeometry): number {
    const count = geometry.index ? geometry.index.count : (geometry.getAttribute("position")?.count ?? 0);
    return Math.floor(count / 3);
}

export function checkTriangles(count: number) {
    if (count <= MAX_TRIANGLES) return;
    const n = (v: number) => v.toLocaleString("en-US");
    throw new ImportProblem(
        `This model is too detailed to add. It has ${n(count)} triangles and the limit is ${n(MAX_TRIANGLES)}. Try a simpler version of it.`
    );
}

// A binary STL says how many triangles it has in its header, so a huge one
// can be turned away before it's read. Null for text STLs.
export function binaryStlTriangles(data: ArrayBuffer): number | null {
    if (data.byteLength < 84) return null;
    const count = new DataView(data).getUint32(80, true);
    return 84 + count * 50 === data.byteLength ? count : null;
}

// From a file's millimetres, Z up (how slicers and printing sites store
// models) to scene units, Y up. The scale matches how the print dialog sizes
// things, so a 50 mm keychain prints at 50 mm again.
export function fromPrintFile(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
    const s = 1 / PRINT_MM_PER_UNIT;
    return geometry.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2).premultiply(new THREE.Matrix4().makeScale(s, s, s)));
}

// Puts the geometry's middle at its own origin, like the built-in shapes.
function centred(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
    geometry.computeBoundingBox();
    const middle = geometry.boundingBox!.getCenter(new THREE.Vector3());
    return geometry.translate(-middle.x, -middle.y, -middle.z);
}

function longestSide(geometry: THREE.BufferGeometry): number {
    geometry.computeBoundingBox();
    const size = geometry.boundingBox!.getSize(new THREE.Vector3());
    return Math.max(size.x, size.y, size.z);
}

// Moves the objects together so their combined bounds are centred on x and z
// and rest on the floor.
export function restOnFloor(objects: SceneObject[]): SceneObject[] {
    const box = boundsIn(objects);
    if (box.isEmpty()) return objects;
    const middle = box.getCenter(new THREE.Vector3());
    const shift: [number, number, number] = [-middle.x, -box.min.y, -middle.z];
    const round = (v: number) => Math.round(v * 1e5) / 1e5;
    return objects.map((o) => ({ ...o, position: [round(o.position[0] + shift[0]), round(o.position[1] + shift[1]), round(o.position[2] + shift[2])] }));
}

function oneObject(name: string, geometry: THREE.BufferGeometry): SceneObject {
    return {
        id: "",
        name,
        geometry: toMeshGeometry(centred(geometry)),
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        material: { ...DEFAULT_MATERIAL },
    };
}

// Every mesh's triangles, in the group's space, as one position-only geometry.
function merged(root: THREE.Object3D): THREE.BufferGeometry {
    root.updateMatrixWorld(true);
    const parts: Float32Array[] = [];
    root.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const source = node.geometry as THREE.BufferGeometry;
        const g = source.index ? source.toNonIndexed() : source.clone();
        g.applyMatrix4(node.matrixWorld);
        parts.push(g.getAttribute("position").array as Float32Array);
    });
    const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        all.set(p, at);
        at += p.length;
    }
    return new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(all, 3));
}

async function fromStl(data: ArrayBuffer, name: string): Promise<SceneObject[]> {
    const known = binaryStlTriangles(data);
    if (known !== null) checkTriangles(known);
    const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
    const raw = new STLLoader().parse(data);
    checkTriangles(triangleCount(raw));
    if (!triangleCount(raw)) return [];
    // Normals and colours aren't kept: the editor works them out itself.
    const geometry = new THREE.BufferGeometry().setAttribute("position", raw.getAttribute("position"));
    return [oneObject(name, fromPrintFile(geometry))];
}

async function fromObj(data: ArrayBuffer, name: string): Promise<SceneObject[]> {
    const { OBJLoader } = await import("three/examples/jsm/loaders/OBJLoader.js");
    const group = new OBJLoader().parse(new TextDecoder().decode(data));
    const geometry = merged(group);
    checkTriangles(triangleCount(geometry));
    if (!triangleCount(geometry)) return [];
    if (longestSide(geometry) > OBJ_MM_ABOVE) {
        const s = 1 / PRINT_MM_PER_UNIT;
        geometry.scale(s, s, s);
    }
    return [oneObject(name, geometry)];
}

async function fromGltf(data: ArrayBuffer, name: string): Promise<SceneObject[]> {
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    const gltf = await new GLTFLoader().parseAsync(data, "");
    gltf.scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    gltf.scene.traverse((node) => {
        if (node instanceof THREE.Mesh) meshes.push(node);
    });
    checkTriangles(meshes.reduce((n, m) => n + triangleCount(m.geometry as THREE.BufferGeometry), 0));
    // One part is named after the file (its own name is often "Object_2");
    // several keep theirs and go in a group named after the file.
    return meshes.map((node, i) => {
        const position = new THREE.Vector3();
        const quaternion = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        node.matrixWorld.decompose(position, quaternion, scale);
        const rotation = new THREE.Euler().setFromQuaternion(quaternion);
        const material = Array.isArray(node.material) ? node.material[0] : node.material;
        const color = material && "color" in material ? `#${(material.color as THREE.Color).getHexString()}` : DEFAULT_MATERIAL.color;
        return {
            id: "",
            name: meshes.length === 1 ? name : node.name || `Part ${i + 1}`,
            geometry: toMeshGeometry(node.geometry as THREE.BufferGeometry),
            position: position.toArray(),
            rotation: [rotation.x, rotation.y, rotation.z],
            scale: scale.toArray(),
            material: { ...DEFAULT_MATERIAL, color },
        };
    });
}

const READERS: Record<ModelKind, (data: ArrayBuffer, name: string) => Promise<SceneObject[]>> = { stl: fromStl, obj: fromObj, gltf: fromGltf };

// Reads a model file's bytes. Throws ImportProblem with a message to show, or
// any other error when the file is broken.
export async function parseModel(fileName: string, data: ArrayBuffer): Promise<SceneObject[]> {
    const kind = modelKind(fileName);
    if (!kind) throw new ImportProblem("ShapeShift can add .stl, .obj, .glb and .gltf models.");
    return restOnFloor(await READERS[kind](data, modelName(fileName)));
}

export async function importModel(file: File): Promise<SceneObject[]> {
    return parseModel(file.name, await file.arrayBuffer());
}
