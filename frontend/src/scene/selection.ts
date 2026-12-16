import * as THREE from "three";
import { freeSpot, groupMembers, groupNames, newShapeGeometry, restingAt, restingPose } from "./commands";
import type { Axis, Command, Primitive, Vec3 } from "@shapeshift/shared/scene/schema";
import { boundsIn, hullPoints } from "./geometry";
import { useScene } from "./store";
import { useTools, workplaneQuaternion } from "../viewport/tools";
import { cameraControls, showIfOffscreen } from "../viewport/frame";
import { canPick } from "./visibility";
import { toast } from "../ui/toast";

// Editor actions on the whole selection, shared by shortcuts and the inspector.

const selectedObjects = () => {
    const s = useScene.getState();
    return s.doc.objects.filter((o) => s.selectedIds.includes(o.id));
};

// What to say when something locked was left alone.
export function lockedNote(count: number) {
    return count > 1 ? "Some are locked. Unlock them in the list to change them." : "It's locked. Unlock it in the list to change it.";
}

// Says so when anything selected is locked, and tells the caller to stop.
// Locked things can still be picked from the list, so keys mustn't change them.
export function stopIfLocked(): boolean {
    const locked = selectedObjects().filter((o) => o.locked).length;
    if (locked) toast(lockedNote(locked));
    return locked > 0;
}

// Deletes what's selected, leaving out (and saying so about) anything locked.
// Returns how many things were deleted.
export function removeSelection(): number {
    const s = useScene.getState();
    if (!s.selectedIds.length) return 0;
    const locked = new Set(selectedObjects().flatMap((o) => (o.locked ? [o.id] : [])));
    const ids = s.selectedIds.filter((id) => !locked.has(id));
    if (ids.length) s.run(ids.map((id): Command => ({ type: "remove", target: id })));
    if (locked.size) toast(lockedNote(locked.size));
    return ids.length;
}

// Copies the selection. A group that's wholly selected is copied as one new
// group, so the copy doesn't join the original.
export function duplicateSelection() {
    const s = useScene.getState();
    if (!s.selectedIds.length) return;
    const lights = s.doc.lights.filter((l) => s.selectedIds.includes(l.id)).map((l) => l.id);
    const results = s.run(
        [...selectionTargets(), ...lights].map((target): Command => ({ type: "duplicate", target })),
        { select: false }
    );
    s.selectMany(results.flatMap((r) => (r.ok ? r.created : [])));
}

// The group the selection is, when it's exactly one whole group.
export function selectedGroup(): string | null {
    const s = useScene.getState();
    const objects = selectedObjects();
    const group = objects[0]?.group;
    if (!group || objects.length < 2 || objects.some((o) => o.group !== group)) return null;
    return groupMembers(s.doc, group).every((m) => s.selectedIds.includes(m.id)) ? group : null;
}

export function groupSelection(name?: string) {
    const objects = selectedObjects();
    if (objects.length < 2) return;
    const s = useScene.getState();
    const current = selectedGroup();
    const base = name?.trim() || "Group";
    // Already that one group: grouping it again changes nothing.
    if (current && (!name?.trim() || current === base)) return;
    const taken = new Set([...groupNames(s.doc), ...s.doc.objects.map((o) => o.name), ...s.doc.lights.map((l) => l.name)]);
    if (current) taken.delete(current);
    let group = base;
    for (let i = 2; taken.has(group); i++) group = `${base} ${i}`;
    s.run({ type: "group", name: group, targets: objects.map((o) => o.id) });
}

export function ungroupSelection() {
    const s = useScene.getState();
    const groups = new Set(selectedObjects().flatMap((o) => (o.group ? [o.group] : [])));
    if (groups.size) s.run([...groups].map((g): Command => ({ type: "ungroup", target: g })));
}

// Hidden and locked things are left out, like a press in the view would.
export function selectAll() {
    const s = useScene.getState();
    s.selectMany(s.doc.objects.filter(canPick).map((o) => o.id));
}

// The selection as command targets: a group that's wholly selected is named
// once so it moves as one piece.
export function selectionTargets(): string[] {
    const s = useScene.getState();
    const objects = selectedObjects();
    const targets: string[] = [];
    const done = new Set<string>();
    for (const o of objects) {
        if (done.has(o.id)) continue;
        const members = o.group ? groupMembers(s.doc, o.group) : [];
        if (members.length > 1 && members.every((m) => s.selectedIds.includes(m.id))) {
            targets.push(o.group!);
            for (const m of members) done.add(m.id);
        } else {
            targets.push(o.id);
            done.add(o.id);
        }
    }
    return targets;
}

// Returns whether it ran: a locked selection stays put, with a note.
export function dropSelection(): boolean {
    const targets = selectionTargets();
    if (!targets.length || stopIfLocked()) return false;
    const wp = useTools.getState().workplane;
    useScene.getState().run({ type: "drop", targets, ...(wp ? { origin: wp.origin, normal: wp.normal } : {}) }, { select: false });
    return true;
}

// Lowers each piece straight down until its lowest point rests on the floor,
// as Drop does with no workplane, but each piece moves as one even when its
// parts aren't grouped. Holes that cut a piece (holes in a group whose solid
// parts all move) go with it, so the cut stays in place. One undo step for all.
// Returns whether anything moved.
export function dropToFloor(pieces: string[][]): boolean {
    const s = useScene.getState();
    // A piece with anything locked in it stays where it is.
    const lockedIds = new Set(s.doc.objects.flatMap((o) => (o.locked ? [o.id] : [])));
    const free = pieces.filter((ids) => !ids.some((id) => lockedIds.has(id)));
    if (free.length < pieces.length) toast(lockedNote(pieces.length - free.length));
    const commands = free.flatMap((ids): Command[] => {
        const objects = s.doc.objects.filter((o) => ids.includes(o.id));
        const low = boundsIn(objects.filter((o) => !o.hole)).min.y;
        if (!objects.length || !Number.isFinite(low) || Math.abs(low) < 1e-9) return [];
        const groups = new Set(objects.flatMap((o) => (o.group ? [o.group] : [])));
        const holes = s.doc.objects.filter(
            (o) => o.hole && o.group && groups.has(o.group) && !ids.includes(o.id) && groupMembers(s.doc, o.group).every((m) => m.hole || m.geometry.type === "plane" || ids.includes(m.id))
        );
        return [...objects, ...holes].map((o) => ({ type: "transform", target: o.id, position: [0, -low, 0], relative: true }));
    });
    if (commands.length) s.run(commands, { select: false });
    return commands.length > 0;
}

export function alignSelection(axis: Axis, to: "min" | "center" | "max") {
    const targets = selectionTargets();
    if (targets.length > 1) useScene.getState().run({ type: "align", targets, axis, to }, { select: false });
}

export function mirrorSelection(axis: Axis) {
    const targets = selectionTargets();
    if (targets.length) useScene.getState().run({ type: "mirror", targets, axis }, { select: false });
}

export function setSelectionHole(hole: boolean) {
    const s = useScene.getState();
    if (s.selectedIds.length) s.run(selectedObjects().map((o): Command => ({ type: "hole", target: o.id, hole })), { select: false });
}

const SPOTS: [number, number][] = [];
for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) SPOTS.push([x * 1.5, z * 1.5]);
SPOTS.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

// Soft colors that new shapes take in turn, so a few added shapes don't make
// a wall of identical grey. Muted enough to sit well on either theme.
export const SHAPE_COLORS = ["#7fa7d9", "#e09f7d", "#8fc29a", "#d8bf6f", "#a996d6", "#d98fa6"];

// The next color in turn: the one used least so far, earliest first.
export function nextShapeColor(): string {
    const used = useScene.getState().doc.objects.map((o) => o.material.color);
    const count = (c: string) => used.filter((u) => u === c).length;
    return SHAPE_COLORS.reduce((best, c) => (count(c) < count(best) ? c : best));
}

// Adds a shape sitting on the workplane (or on the floor near where the camera
// looks), in the nearest free spot, and brings it into view if it landed
// off-screen. A shape already in view leaves the camera alone.
export function addShape(primitive: Primitive) {
    const results = placeShape(primitive);
    const created = results.flatMap((r) => (r.ok ? r.created : []));
    if (created.length && cameraControls()) showIfOffscreen(created);
    return results;
}

function placeShape(primitive: Primitive) {
    const s = useScene.getState();
    const color = nextShapeColor();
    const wp = useTools.getState().workplane;
    if (!wp) {
        const target = cameraControls()?.getTarget(new THREE.Vector3());
        if (!target) return s.run({ type: "add", primitive, color });
        const [x, z] = freeSpot(s.doc, [target.x, target.z]);
        return s.run({ type: "add", primitive, color, position: restingAt(s.doc, primitive, x, z) });
    }
    const geometry = newShapeGeometry(s.doc, primitive);
    const turn = workplaneQuaternion(wp);
    const rotation = turn.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...restingPose(geometry, 1).rotation)));
    const normal = new THREE.Vector3(...wp.normal).normalize();
    const points = hullPoints(geometry);
    const v = new THREE.Vector3();
    let low = Infinity;
    for (let i = 0; i < points.length; i += 3) low = Math.min(low, v.set(points[i], points[i + 1], points[i + 2]).applyQuaternion(rotation).dot(normal));
    const origin = new THREE.Vector3(...wp.origin);
    const spots = SPOTS.map(([x, z]) => new THREE.Vector3(x, 0, z).applyQuaternion(turn).add(origin).addScaledVector(normal, -low));
    const spot = spots.find((p) => s.doc.objects.every((o) => p.distanceTo(new THREE.Vector3(...o.position)) >= 0.5)) ?? spots[0];
    const euler = new THREE.Euler().setFromQuaternion(rotation);
    return s.run({
        type: "add",
        primitive,
        color,
        position: spot.toArray() as Vec3,
        rotation: [euler.x, euler.y, euler.z],
    });
}

// Hides or shows things, by id or group name. Hidden things leave the
// selection, since there would be nothing to see of them.
export function setHidden(targets: string[], hidden: boolean) {
    if (!targets.length) return;
    const s = useScene.getState();
    s.run({ type: "hide", targets, hidden }, { select: false });
    if (!hidden) return;
    const after = useScene.getState();
    const gone = new Set(after.doc.objects.filter((o) => o.hidden).map((o) => o.id));
    if (after.selectedIds.some((id) => gone.has(id))) after.selectMany(after.selectedIds.filter((id) => !gone.has(id)));
}

export function setLocked(targets: string[], locked: boolean) {
    if (targets.length) useScene.getState().run({ type: "lock", targets, locked }, { select: false });
}

export function showAll() {
    const ids = useScene.getState().doc.objects.flatMap((o) => (o.hidden ? [o.id] : []));
    setHidden(ids, false);
}
