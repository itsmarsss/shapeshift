// Problems in what an assistant reply built that one press can fix, shown as
// chips under the reply. Found by the same checks the assistant gets
// (scene/checks.ts), and never fixed on their own: planets and balloons float
// on purpose, so fixing is always the person's choice.
import type { Command, SceneDoc, Vec3 } from "@shapeshift/shared/scene/schema";
import { checkScene, type Issue } from "../scene/checks";

export type FixKind = "floating" | "gap" | "sunken";
export const FIX_KINDS: readonly FixKind[] = ["floating", "gap", "sunken"];

export type FixChip = { kind: FixKind; count: number; label: string; tip: string };

const LABELS: Record<FixKind, [string, string]> = {
    floating: ["1 floating part", "floating parts"],
    gap: ["1 small gap", "small gaps"],
    sunken: ["1 part under the ground", "parts under the ground"],
};

const TIPS: Record<FixKind, string> = {
    floating: "Lower it onto what's under it, or onto the ground. Skip this if it's meant to float",
    gap: "Move it to meet the part next to it",
    sunken: "Lift it up to sit on the ground",
};

export const fixLabel = (kind: FixKind, count: number) => (count === 1 ? LABELS[kind][0] : `${count} ${LABELS[kind][1]}`);

const fixable = (issue: Issue): issue is Issue & { kind: FixKind; move: Vec3 } => (FIX_KINDS as readonly string[]).includes(issue.kind) && !!issue.move;

/** One chip per kind of fixable problem involving `touched`, in a steady order. */
export function fixChips(doc: SceneDoc, touched: Iterable<string>): FixChip[] {
    const ids = [...touched];
    if (!ids.length) return [];
    const counts = new Map<FixKind, number>();
    for (const issue of checkScene(doc, { only: ids })) if (fixable(issue)) counts.set(issue.kind, (counts.get(issue.kind) ?? 0) + 1);
    return FIX_KINDS.filter((k) => counts.has(k)).map((kind) => ({ kind, count: counts.get(kind)!, label: fixLabel(kind, counts.get(kind)!), tip: TIPS[kind] }));
}

// Fixing one problem can show another of the same kind (a floating lid
// dropped onto a floating box), so this settles a few rounds on a copy.
const ROUNDS = 4;

/**
 * The moves that fix every `kind` problem involving `touched`, as commands to
 * run together (one undo step). Empty when there's nothing to fix.
 */
export function fixCommands(doc: SceneDoc, touched: Iterable<string>, kind: FixKind): Command[] {
    const only = [...touched];
    const scratch: SceneDoc = { ...doc, objects: doc.objects.map((o) => ({ ...o, position: [...o.position] as Vec3 })) };
    const byId = new Map(scratch.objects.map((o) => [o.id, o]));
    const moved = new Map<string, Vec3>();
    for (let round = 0; round < ROUNDS; round++) {
        const issues = checkScene(scratch, { only }).filter((i): i is Issue & { kind: FixKind; move: Vec3 } => fixable(i) && i.kind === kind);
        if (!issues.length) break;
        let any = false;
        // A part in two problems moves once a round.
        const done = new Set<string>();
        for (const issue of issues) {
            if (Math.hypot(...issue.move) < 1e-6) continue;
            for (const id of issue.ids) {
                const o = byId.get(id);
                if (!o || done.has(id)) continue;
                done.add(id);
                any = true;
                o.position = [o.position[0] + issue.move[0], o.position[1] + issue.move[1], o.position[2] + issue.move[2]];
                const sum = moved.get(id) ?? [0, 0, 0];
                moved.set(id, [sum[0] + issue.move[0], sum[1] + issue.move[1], sum[2] + issue.move[2]]);
            }
        }
        if (!any) break;
    }
    const round = (v: number) => Math.round(v * 1e6) / 1e6;
    return [...moved].map(([id, by]): Command => ({ type: "transform", target: id, position: [round(by[0]), round(by[1]), round(by[2])], relative: true }));
}
