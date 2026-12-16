import type { SceneDoc, SceneObject } from "@shapeshift/shared/scene/schema";
import { freeSpot } from "./commands";
import { useScene } from "./store";
import { ImportProblem, importModel, modelKind, modelName } from "./modelImport";
import { frameSelection } from "../viewport/frame";
import { toast } from "../ui/toast";
import { useCollab } from "../collab/session";
import { ROOM_LIMITS } from "@shapeshift/shared/collab/protocol";

// Moves objects that rest on the floor in the middle over to x, z.
export function placeAt(objects: SceneObject[], x: number, z: number): SceneObject[] {
    return objects.map((o) => ({ ...o, position: [o.position[0] + x, o.position[1], o.position[2] + z] }));
}

// The model files in a drop, or all of them when none are models, so the
// person hears why nothing was added.
export function filesToAdd(files: File[]): File[] {
    const models = files.filter((f) => modelKind(f.name));
    return models.length ? models : files.slice(0, 1);
}

// A group name not yet used by a group, object or light, so the parts don't
// join another group.
export function freeGroupName(doc: SceneDoc, name: string): string {
    const used = new Set([...doc.objects.flatMap((o) => [o.name, o.group ?? ""]), ...doc.lights.map((l) => l.name)]);
    if (!used.has(name)) return name;
    for (let i = 2; ; i++) if (!used.has(`${name} ${i}`)) return `${name} ${i}`;
}

// A live room sends each change as one message, and the room refuses ones
// over its limit. Adding and grouping a model sends all of it, plus a little
// for each part, so it has to fit with room to spare.
export function fitsInRoom(objects: SceneObject[]): boolean {
    const size = JSON.stringify(objects).length + objects.length * 200;
    return size <= ROOM_LIMITS.messageBytes - 20_000;
}

// Adds a model file to the scene in an empty spot, as one undo step, then
// selects it and shows it. Used by File > Add a 3D model and by dropping a
// file on the editor. Problems are told in a toast. A print file (STL, OBJ)
// marks the scene as made for printing.
export async function addModelFile(file: File) {
    if (!modelKind(file.name)) {
        toast("That isn't a 3D model. ShapeShift can add .stl, .obj, .glb and .gltf files.");
        return;
    }
    let objects: SceneObject[];
    try {
        objects = await importModel(file);
    } catch (err) {
        toast(err instanceof ImportProblem ? err.message : "Couldn't read that model. The file may be broken.");
        return;
    }
    if (!objects.length) {
        toast("That file has no shapes in it.");
        return;
    }
    if (useCollab.getState().roomId && !fitsInRoom(objects)) {
        toast("This model is too detailed to add in a live room. Try a simpler version of it.");
        return;
    }
    const { doc, run, endCoalesce, selectMany } = useScene.getState();
    const [x, z] = freeSpot(doc);
    const key = `import:${Date.now()}`;
    // STL and OBJ files are made for printing, so the scene reads in mm from
    // then on, at the size the model prints.
    if (modelKind(file.name) !== "gltf" && !doc.forPrint) run({ type: "forPrint", on: true }, { coalesce: key, select: false });
    const [inserted] = run({ type: "insert", objects: placeAt(objects, x, z) }, { coalesce: key, select: false });
    const ids = inserted?.ok ? inserted.created : [];
    if (!ids.length) return;
    // A model in parts moves as one.
    if (ids.length > 1) run({ type: "group", name: freeGroupName(useScene.getState().doc, modelName(file.name)), targets: ids }, { coalesce: key, select: false });
    endCoalesce();
    // The first part leads, as with the library.
    selectMany([...ids.slice(1), ids[0]]);
    frameSelection();
}
