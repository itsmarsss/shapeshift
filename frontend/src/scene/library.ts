import { produce } from "immer";
import { nanoid } from "nanoid";
import type { Command, Primitive, SceneDoc, Vec3 } from "@shapeshift/shared/scene/schema";
import { applyCommand, freeSpot, PRINT_SHAPE_SCALE } from "./commands";
import { emptyDoc, useScene } from "./store";
import { frameSelection } from "../viewport/frame";

// Ready-made objects built from the app's own shapes, so they match its look,
// work offline and stay editable part by part. Each goes in as one group.

type Part = { primitive: Primitive; name: string; geometry: Record<string, number>; at: Vec3; rotation?: Vec3; scale?: Vec3; color: string };

export type LibraryItem = { id: string; name: string; parts: Part[] };

const WOOD = "#8b5a2b";
const LIGHT_WOOD = "#c49a6c";
const LEAF = "#46a758";
const PINE = "#2f7d3a";
const BARK = "#7a5230";
const STEEL = "#4b4f58";
const RED = "#e5484d";
const GLASS = "#a9dcf5";

const legs = (x: number, z: number, height: number, radius: number, color: string): Part[] =>
    [
        [x, z],
        [-x, z],
        [x, -z],
        [-x, -z],
    ].map(([px, pz], i) => ({ primitive: "cylinder", name: `Leg ${i + 1}`, geometry: { radiusTop: radius, radiusBottom: radius, height }, at: [px, height / 2, pz], color }));

export const LIBRARY: LibraryItem[] = [
    {
        id: "chair",
        name: "Chair",
        parts: [
            { primitive: "box", name: "Seat", geometry: { width: 0.5, height: 0.06, depth: 0.5 }, at: [0, 0.48, 0], color: WOOD },
            { primitive: "box", name: "Back", geometry: { width: 0.5, height: 0.5, depth: 0.05 }, at: [0, 0.76, -0.225], color: WOOD },
            ...legs(0.21, 0.21, 0.45, 0.03, WOOD),
        ],
    },
    {
        id: "table",
        name: "Table",
        parts: [{ primitive: "box", name: "Top", geometry: { width: 1.2, height: 0.06, depth: 0.7 }, at: [0, 0.75, 0], color: LIGHT_WOOD }, ...legs(0.53, 0.28, 0.72, 0.04, LIGHT_WOOD)],
    },
    {
        id: "tree",
        name: "Tree",
        parts: [
            { primitive: "cylinder", name: "Trunk", geometry: { radiusTop: 0.1, radiusBottom: 0.12, height: 0.8 }, at: [0, 0.4, 0], color: BARK },
            { primitive: "sphere", name: "Leaves", geometry: { radius: 0.45 }, at: [0, 1.15, 0], color: LEAF },
        ],
    },
    {
        id: "pine",
        name: "Pine tree",
        parts: [
            { primitive: "cylinder", name: "Trunk", geometry: { radiusTop: 0.08, radiusBottom: 0.1, height: 0.5 }, at: [0, 0.25, 0], color: BARK },
            { primitive: "cone", name: "Lower branches", geometry: { radius: 0.55, height: 0.8 }, at: [0, 0.8, 0], color: PINE },
            { primitive: "cone", name: "Middle branches", geometry: { radius: 0.42, height: 0.7 }, at: [0, 1.2, 0], color: PINE },
            { primitive: "cone", name: "Top branches", geometry: { radius: 0.28, height: 0.55 }, at: [0, 1.55, 0], color: PINE },
        ],
    },
    {
        id: "lamp",
        name: "Floor lamp",
        parts: [
            { primitive: "cylinder", name: "Base", geometry: { radiusTop: 0.18, radiusBottom: 0.2, height: 0.05 }, at: [0, 0.025, 0], color: STEEL },
            { primitive: "cylinder", name: "Pole", geometry: { radiusTop: 0.025, radiusBottom: 0.025, height: 1.2 }, at: [0, 0.65, 0], color: STEEL },
            { primitive: "sphere", name: "Bulb", geometry: { radius: 0.08 }, at: [0, 1.22, 0], color: "#fff6cc" },
            { primitive: "cone", name: "Shade", geometry: { radius: 0.25, height: 0.3 }, at: [0, 1.32, 0], color: "#f5c518" },
        ],
    },
    {
        id: "car",
        name: "Car",
        parts: [
            { primitive: "box", name: "Body", geometry: { width: 1.9, height: 0.34, depth: 0.9 }, at: [0, 0.4, 0], color: RED },
            { primitive: "box", name: "Cabin", geometry: { width: 1.0, height: 0.36, depth: 0.8 }, at: [-0.15, 0.74, 0], color: RED },
            // A band of glass round the cabin, a touch wider so it shows on every side.
            { primitive: "box", name: "Windows", geometry: { width: 0.86, height: 0.22, depth: 0.82 }, at: [-0.15, 0.76, 0], color: GLASS },
            { primitive: "box", name: "Windshield", geometry: { width: 0.05, height: 0.3, depth: 0.72 }, at: [0.37, 0.71, 0], rotation: [0, 0, -0.55], color: GLASS },
            { primitive: "box", name: "Stripe", geometry: { width: 1.92, height: 0.06, depth: 0.92 }, at: [0, 0.45, 0], color: "#ffffff" },
            ...[
                [0.6, 0.45],
                [-0.6, 0.45],
                [0.6, -0.45],
                [-0.6, -0.45],
            ].flatMap(([x, z], i): Part[] => [
                { primitive: "cylinder", name: `Wheel ${i + 1}`, geometry: { radiusTop: 0.22, radiusBottom: 0.22, height: 0.16 }, at: [x, 0.22, z], rotation: [Math.PI / 2, 0, 0], color: "#1d1d1f" },
                { primitive: "cylinder", name: `Hubcap ${i + 1}`, geometry: { radiusTop: 0.11, radiusBottom: 0.11, height: 0.17 }, at: [x, 0.22, z], rotation: [Math.PI / 2, 0, 0], color: "#c9ccd3" },
            ]),
            ...[0.28, -0.28].flatMap((z, i): Part[] => [
                { primitive: "sphere", name: `Headlight ${i + 1}`, geometry: { radius: 0.08 }, at: [0.95, 0.44, z], scale: [0.5, 1, 1], color: "#fff4c2" },
                { primitive: "box", name: `Tail light ${i + 1}`, geometry: { width: 0.04, height: 0.08, depth: 0.18 }, at: [-0.96, 0.46, z], color: "#ff6b5e" },
            ]),
            { primitive: "box", name: "Front bumper", geometry: { width: 0.1, height: 0.1, depth: 0.94 }, at: [0.97, 0.26, 0], color: STEEL },
            { primitive: "box", name: "Back bumper", geometry: { width: 0.1, height: 0.1, depth: 0.94 }, at: [-0.97, 0.26, 0], color: STEEL },
        ],
    },
    {
        id: "rocket",
        name: "Rocket",
        parts: [
            { primitive: "polygon", name: "Launch pad", geometry: { radius: 0.95, sides: 8, height: 0.12 }, at: [0, 0.06, 0], color: "#9aa0ab" },
            { primitive: "cylinder", name: "Nozzle", geometry: { radiusTop: 0.22, radiusBottom: 0.3, height: 0.22 }, at: [0, 0.23, 0], color: STEEL },
            { primitive: "cylinder", name: "Body", geometry: { radiusTop: 0.3, radiusBottom: 0.36, height: 1.6 }, at: [0, 1.14, 0], color: "#f4f5f7" },
            { primitive: "cone", name: "Nose", geometry: { radius: 0.3, height: 0.7 }, at: [0, 2.29, 0], color: RED },
            { primitive: "torus", name: "Top stripe", geometry: { radius: 0.31, tube: 0.035 }, at: [0, 1.8, 0], rotation: [Math.PI / 2, 0, 0], color: RED },
            { primitive: "torus", name: "Bottom stripe", geometry: { radius: 0.355, tube: 0.035 }, at: [0, 0.55, 0], rotation: [Math.PI / 2, 0, 0], color: RED },
            { primitive: "torus", name: "Window frame", geometry: { radius: 0.13, tube: 0.035 }, at: [0, 1.42, 0.32], rotation: [-0.06, 0, 0], color: STEEL },
            { primitive: "sphere", name: "Window", geometry: { radius: 0.12 }, at: [0, 1.42, 0.3], scale: [1, 1, 0.45], color: "#6cc4ff" },
            ...[0, (2 * Math.PI) / 3, (-2 * Math.PI) / 3].map(
                (a, i): Part => ({
                    // Wedges with the tall edge against the body, sweeping out and down.
                    primitive: "wedge",
                    name: `Fin ${i + 1}`,
                    geometry: { width: 0.45, height: 0.62, depth: 0.06 },
                    at: [Math.cos(a) * 0.58, 0.63, -Math.sin(a) * 0.58],
                    rotation: [0, a, 0],
                    color: RED,
                })
            ),
        ],
    },
    {
        id: "mug",
        name: "Mug",
        parts: [
            { primitive: "cylinder", name: "Cup", geometry: { radiusTop: 0.2, radiusBottom: 0.18, height: 0.35 }, at: [0, 0.175, 0], color: "#3e8ed0" },
            { primitive: "torus", name: "Handle", geometry: { radius: 0.1, tube: 0.03 }, at: [0.22, 0.18, 0], rotation: [0, 0, 0], color: "#3e8ed0" },
        ],
    },
    {
        id: "flower",
        name: "Flower",
        parts: [
            { primitive: "cylinder", name: "Pot", geometry: { radiusTop: 0.14, radiusBottom: 0.1, height: 0.2 }, at: [0, 0.1, 0], color: "#c4532d" },
            { primitive: "cylinder", name: "Stem", geometry: { radiusTop: 0.02, radiusBottom: 0.02, height: 0.6 }, at: [0, 0.4, 0], color: LEAF },
            { primitive: "sphere", name: "Middle", geometry: { radius: 0.08 }, at: [0, 0.72, 0], color: "#f5c518" },
            ...[0, 1, 2, 3, 4].map((i): Part => {
                const a = (i / 5) * Math.PI * 2;
                return { primitive: "sphere", name: `Petal ${i + 1}`, geometry: { radius: 0.07 }, at: [Math.cos(a) * 0.13, 0.72, Math.sin(a) * 0.13], scale: [1, 0.5, 1], color: "#ff8fa3" };
            }),
        ],
    },
];

const COUNTS = new Set(["sides", "points"]);

// The commands that build an item at (x, z), its sizes times `size`.
export function addCommands(item: LibraryItem, x: number, z: number, size = 1): Command[] {
    const sized = (geometry: Record<string, number>) => Object.fromEntries(Object.entries(geometry).map(([k, v]) => [k, COUNTS.has(k) ? v : v * size]));
    return item.parts.map(
        (p) =>
            ({
                type: "add",
                primitive: p.primitive,
                name: p.name,
                geometry: { type: p.primitive, ...sized(p.geometry) },
                position: [p.at[0] * size + x, p.at[1] * size, p.at[2] * size + z],
                ...(p.rotation ? { rotation: p.rotation } : {}),
                ...(p.scale ? { scale: p.scale } : {}),
                color: p.color,
            }) as Command
    );
}

function groupName(doc: SceneDoc, name: string) {
    const used = new Set(doc.objects.map((o) => o.group).filter(Boolean));
    if (!used.has(name)) return name;
    for (let i = 2; ; i++) if (!used.has(`${name} ${i}`)) return `${name} ${i}`;
}

// Puts an object in an empty spot on the floor, grouped and selected, as one
// undo step. In a scene made for printing it comes in at the size new shapes
// do there, so a chair is about 200 mm tall rather than a metre.
export function insertLibraryItem(item: LibraryItem) {
    const { doc, run, endCoalesce, selectMany } = useScene.getState();
    const [x, z] = freeSpot(doc);
    const key = `library:${item.id}:${Date.now()}`;
    const results = run(addCommands(item, x, z, doc.forPrint ? PRINT_SHAPE_SCALE : 1), { coalesce: key, select: false });
    const ids = results.flatMap((r) => (r.ok ? r.created : []));
    if (!ids.length) return;
    run({ type: "group", name: groupName(useScene.getState().doc, item.name), targets: ids }, { coalesce: key, select: false });
    endCoalesce();
    // The first part (a car's body, a chair's seat) leads the selection, so the
    // inspector names it rather than the last wheel or leg.
    selectMany([...ids.slice(1), ids[0]]);
    // It may land out of view, especially on a phone; show it.
    frameSelection();
}

// The object on its own, for its picture in the picker.
export function libraryPreview(item: LibraryItem): SceneDoc {
    return produce(emptyDoc(), (draft) => {
        for (const cmd of addCommands(item, 0, 0)) applyCommand(draft, cmd, () => nanoid(8));
    });
}
