import type { SceneDoc, SceneObject } from "@shapeshift/shared/scene/schema";

// Hiding and locking, set from the object list.
//
// Hidden objects aren't drawn, exported, pictured or checked. Locked ones are
// drawn but can't be pressed, dragged, hand-grabbed or swept up in a select
// all; they can still be picked from the list, so they can be unlocked.

export const isShown = (o: SceneObject) => !o.hidden;

// Whether pressing it in the view (mouse, finger or hand) may pick it.
export const canPick = (o: SceneObject) => !o.hidden && !o.locked;

export function shownObjects(objects: SceneObject[]): SceneObject[] {
    return objects.some((o) => o.hidden) ? objects.filter(isShown) : objects;
}

export function pickableIds(objects: SceneObject[]): Set<string> {
    return new Set(objects.filter(canPick).map((o) => o.id));
}

// The scene as it should leave the editor: hidden objects and their animation
// left out. Returns the same doc when nothing is hidden.
export function withoutHidden(doc: SceneDoc): SceneDoc {
    if (!doc.objects.some((o) => o.hidden)) return doc;
    const objects = doc.objects.filter(isShown);
    const kept = new Set([...objects.map((o) => o.id), ...doc.lights.map((l) => l.id)]);
    return { ...doc, objects, animation: { ...doc.animation, tracks: doc.animation.tracks.filter((t) => kept.has(t.target)) } };
}

// What pressing a group's eye or padlock sets: on for all of them unless all
// of them already have it, then off for all.
export function nextFlag(objects: SceneObject[], key: "hidden" | "locked"): boolean {
    return !objects.every((o) => o[key]);
}

export function hiddenCount(objects: SceneObject[]): number {
    return objects.reduce((n, o) => n + (o.hidden ? 1 : 0), 0);
}
