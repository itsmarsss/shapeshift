// The print check in the Export for 3D printing dialog: the scene checks and a
// few size checks, turned into at most three plain rows, most important first.
import type { SceneDoc, SceneObject } from "@shapeshift/shared/scene/schema";
import { checkScene } from "./checks";
import { boundsIn } from "./geometry";

export type PrintProblemKind = "unsupported" | "floating" | "tiny";

export type PrintProblem = {
    kind: PrintProblemKind;
    title: string;
    detail: string;
    // What "Show me" selects.
    ids: string[];
    // When "Drop to floor" fixes it: the pieces to lower, each moving as one.
    drop?: string[][];
};

// Parts thinner than this, as printed, are likely to break or not print.
export const TINY_MM = 5;
// Lower than this counts as resting on the floor (scene units, as in checks.ts).
const ON_FLOOR = 0.02;
const MAX_ROWS = 3;

// "Lid", "Lid and Box", "Lid, Box and Cup", "Lid, Box, Cup and 2 more".
export function nameList(names: string[]) {
    if (names.length <= 1) return names[0] ?? "";
    if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

// A piece's name: its group's when it's the whole group, else its parts'.
function pieceName(objects: SceneObject[], all: SceneObject[]) {
    const group = objects[0]?.group;
    if (group && objects.every((o) => o.group === group) && all.filter((o) => o.group === group).length === objects.length) return group;
    return nameList(objects.map((o) => o.name));
}

/**
 * What would go wrong printing `objects` (the solid parts being printed) with
 * the longest side `sizeMm` millimetres long.
 */
export function printCheck(doc: SceneDoc, objects: SceneObject[], sizeMm: number): PrintProblem[] {
    // Flat planes have no thickness and don't print; the dialog says so itself.
    const solid = objects.filter((o) => !o.hole && o.geometry.type !== "plane");
    if (!solid.length) return [];
    const byId = new Map(solid.map((o) => [o.id, o]));
    const problems: PrintProblem[] = [];

    const box = boundsIn(objects.filter((o) => !o.hole));
    const extent = box.getSize(box.min.clone());
    const scale = sizeMm / (Math.max(extent.x, extent.y, extent.z) || 1);
    const all = boundsIn(solid);

    if (all.min.y > ON_FLOOR) {
        // Everything floats, so that's the one thing to fix first; what still
        // floats after dropping shows up then.
        problems.push({
            kind: "unsupported",
            title: "Nothing sits on the bed",
            detail: "Your model is up in the air. Drop it so it rests on the floor.",
            ids: solid.map((o) => o.id),
            drop: [solid.map((o) => o.id)],
        });
    } else {
        const floating = checkScene({ ...doc, objects: solid }).filter((i) => i.kind === "floating" || i.kind === "gap");
        if (floating.length) {
            const pieces = floating.map((i) => i.ids.map((id) => byId.get(id)!).filter(Boolean));
            const names = pieces.map((p) => pieceName(p, solid));
            const over = floating.length === 1 && floating[0].below ? byId.get(floating[0].below)?.name : undefined;
            // Dropping only helps what has nothing under it; anything over
            // another part would sink into it.
            const droppable = floating.every((i) => i.kind === "floating" && !i.below);
            problems.push({
                kind: "floating",
                title: floating.length === 1 ? "This part floats and will fall" : "Some parts float and will fall",
                detail:
                    floating.length === 1
                        ? floating[0].kind === "gap"
                            ? `${names[0]} doesn't quite touch the rest. Move it so it touches.`
                            : `${names[0]} is in the air${over ? ` above ${over}` : ""}. Rest it on something.`
                        : `${nameList(names)} are in the air. Rest them on something.`,
                ids: floating.flatMap((i) => i.ids),
                ...(droppable ? { drop: floating.map((i) => i.ids) } : {}),
            });
        }
    }

    const tiny = solid
        .map((o) => {
            const size = boundsIn([o]).getSize(box.min.clone());
            return { o, mm: Math.min(size.x, size.y, size.z) * scale };
        })
        .filter((p) => p.mm < TINY_MM);
    if (tiny.length) {
        const one = tiny.length === 1;
        problems.push({
            kind: "tiny",
            title: one ? `This prints tinier than ${TINY_MM} mm` : `Some parts print tinier than ${TINY_MM} mm`,
            detail: one
                ? `${tiny[0].o.name} comes out about ${Math.max(0.1, Math.round(tiny[0].mm * 10) / 10)} mm thin and may break. Make it thicker or print bigger.`
                : `${nameList(tiny.map((p) => p.o.name))} may break. Make them thicker or print bigger.`,
            ids: tiny.map((p) => p.o.id),
        });
    }
    return problems.slice(0, MAX_ROWS);
}
