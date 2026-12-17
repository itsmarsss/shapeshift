import type { Primitive, SceneObject } from "@shapeshift/shared/scene/schema";
import { SHAPE_LABELS } from "../../scene/commands";
import { useScene } from "../../scene/store";
import { useShallow } from "zustand/react/shallow";

// How the assistant talks about the selection: "the selected box" for a
// shape that still has its default name, the person's own name for one they
// named, and "3 objects" for several.

const MAX_NAME = 24;

const short = (name: string) => (name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 1).trimEnd()}…` : name);

// The shape's kind in lower case ("box", "half sphere") when its name is just
// that kind, maybe with numbers after it ("Box", "Box 2", "Box 10 2").
function defaultKind(o: SceneObject): string | null {
    const label = SHAPE_LABELS[o.geometry.type as Primitive];
    if (!label) return null;
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`^${escaped}( \\d+)*$`).test(o.name) ? label.toLowerCase() : null;
}

export type SelectionWords = {
    count: number;
    // For the chip: the name, or "3 objects".
    chip: string;
    // For the message box: "Change the selected box…".
    placeholder: string;
};

export function useSelectionWords(): SelectionWords | null {
    const selected = useScene(useShallow((s) => s.doc.objects.filter((o) => s.selectedIds.includes(o.id))));
    if (!selected.length) return null;
    if (selected.length > 1) {
        const chip = `${selected.length} objects`;
        return { count: selected.length, chip, placeholder: `Change the ${chip}…` };
    }
    const one = selected[0]!;
    const kind = defaultKind(one);
    return { count: 1, chip: one.name, placeholder: kind ? `Change the selected ${kind}…` : `Change ${short(one.name)}…` };
}
