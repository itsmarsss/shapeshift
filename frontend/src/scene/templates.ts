import { produce } from "immer";
import { nanoid } from "nanoid";
import type { Command, Keyframe, SceneDoc, Vec3 } from "@shapeshift/shared/scene/schema";
import { applyCommand, findObject } from "./commands";
import { emptyDoc, useScene } from "./store";

export type Template = {
    id: string;
    name: string;
    blurb: string;
    commands: Command[];
    // The part to pick once it opens, with a pointer at what to change first.
    focus?: { object: string; hint: string };
};

// Points around a circle, as keyframes that loop smoothly.
function orbit(radius: number, height: number, seconds: number, offset = 0): Keyframe[] {
    const steps = 12;
    return Array.from({ length: steps + 1 }, (_, i) => {
        const a = offset + (i / steps) * Math.PI * 2;
        return { time: (i / steps) * seconds, value: [Math.cos(a) * radius, height, Math.sin(a) * radius] as Vec3, easing: "linear" as const };
    });
}

// A pine tree from a trunk and two cones, grouped.
function pine(name: string, x: number, z: number, size = 1): Command[] {
    return [
        { type: "add", primitive: "cylinder", name: `${name} trunk`, geometry: { type: "cylinder", radiusTop: 0.08 * size, radiusBottom: 0.11 * size, height: 0.5 * size }, position: [x, 0.25 * size, z], color: "#6b4a30" },
        { type: "add", primitive: "cone", name: `${name} lower`, geometry: { type: "cone", radius: 0.62 * size, height: 1.0 * size }, position: [x, 0.85 * size, z], color: "#2f7d4a" },
        { type: "add", primitive: "cone", name: `${name} upper`, geometry: { type: "cone", radius: 0.45 * size, height: 0.8 * size }, position: [x, 1.4 * size, z], color: "#3b9a5a" },
        { type: "group", name, targets: [`${name} trunk`, `${name} lower`, `${name} upper`] },
    ];
}

const snowman: Command[] = [
    { type: "add", primitive: "cylinder", name: "Snow", geometry: { type: "cylinder", radiusTop: 2.4, radiusBottom: 2.6, height: 0.3 }, position: [0, -0.15, 0], color: "#eef3fa" },
    { type: "add", primitive: "halfSphere", name: "Drift 1", geometry: { type: "halfSphere", radius: 0.55 }, position: [-1.4, 0, 0.6], scale: [1, 0.45, 0.8], color: "#f4f7fb" },
    { type: "add", primitive: "halfSphere", name: "Drift 2", geometry: { type: "halfSphere", radius: 0.45 }, position: [1.3, 0, -0.9], scale: [1, 0.5, 1], color: "#f4f7fb" },
    { type: "add", primitive: "sphere", name: "Bottom", geometry: { type: "sphere", radius: 0.8 }, position: [0, 0.75, 0], color: "#ffffff" },
    { type: "add", primitive: "sphere", name: "Middle", geometry: { type: "sphere", radius: 0.58 }, position: [0, 1.9, 0], color: "#ffffff" },
    { type: "add", primitive: "sphere", name: "Head", geometry: { type: "sphere", radius: 0.42 }, position: [0, 2.75, 0], color: "#ffffff" },
    { type: "add", primitive: "cone", name: "Carrot nose", geometry: { type: "cone", radius: 0.07, height: 0.4 }, position: [0, 2.75, 0.55], rotation: [Math.PI / 2, 0, 0], color: "#f28c28" },
    { type: "add", primitive: "sphere", name: "Left eye", geometry: { type: "sphere", radius: 0.05 }, position: [-0.15, 2.88, 0.37], color: "#1d1d1f" },
    { type: "add", primitive: "sphere", name: "Right eye", geometry: { type: "sphere", radius: 0.05 }, position: [0.15, 2.88, 0.37], color: "#1d1d1f" },
    // A smile of coal, curving up at the ends.
    ...[-2, -1, 0, 1, 2].map((i): Command => ({ type: "add", primitive: "sphere", name: `Smile ${i + 3}`, geometry: { type: "sphere", radius: 0.032 }, position: [i * 0.075, 2.6 + Math.abs(i) * 0.025, 0.39 - Math.abs(i) * 0.012], color: "#1d1d1f" })),
    ...[0, 1, 2].map((i): Command => ({ type: "add", primitive: "sphere", name: `Button ${i + 1}`, geometry: { type: "sphere", radius: 0.06 }, position: [0, 2.12 - i * 0.2, 0.55 - Math.abs(i - 1) * 0.03], color: "#1d1d1f" })),
    { type: "add", primitive: "cylinder", name: "Hat brim", geometry: { type: "cylinder", radiusTop: 0.5, radiusBottom: 0.5, height: 0.05 }, position: [0, 3.12, 0], color: "#26262b" },
    { type: "add", primitive: "cylinder", name: "Hat", geometry: { type: "cylinder", radiusTop: 0.3, radiusBottom: 0.3, height: 0.45 }, position: [0, 3.36, 0], color: "#26262b" },
    { type: "add", primitive: "cylinder", name: "Hat band", geometry: { type: "cylinder", radiusTop: 0.305, radiusBottom: 0.305, height: 0.09 }, position: [0, 3.2, 0], color: "#d64545" },
    { type: "add", primitive: "torus", name: "Scarf", geometry: { type: "torus", radius: 0.4, tube: 0.08 }, position: [0, 2.38, 0], rotation: [Math.PI / 2, 0, 0], color: "#d64545" },
    { type: "add", primitive: "box", name: "Scarf tail", geometry: { type: "box", width: 0.16, height: 0.5, depth: 0.06 }, position: [0.24, 2.13, 0.4], rotation: [0.2, 0, 0.18], color: "#d64545" },
    { type: "add", primitive: "cylinder", name: "Left arm", geometry: { type: "cylinder", radiusTop: 0.025, radiusBottom: 0.035, height: 0.9 }, position: [-0.85, 2.1, 0], rotation: [0, 0, 1.05], color: "#6b4a30" },
    { type: "add", primitive: "cylinder", name: "Right arm", geometry: { type: "cylinder", radiusTop: 0.025, radiusBottom: 0.035, height: 0.9 }, position: [0.85, 2.15, 0], rotation: [0, 0, -1.2], color: "#6b4a30" },
    { type: "group", name: "Snowman", targets: ["Bottom", "Middle", "Head", "Carrot nose", "Left eye", "Right eye", "Smile 1", "Smile 2", "Smile 3", "Smile 4", "Smile 5", "Button 1", "Button 2", "Button 3", "Hat brim", "Hat", "Hat band", "Scarf", "Scarf tail", "Left arm", "Right arm"] },
    ...pine("Pine", -1.6, -1.1, 0.9),
    { type: "environment", preset: "studio" },
];

const solarSystem: Command[] = [
    { type: "add", primitive: "sphere", name: "Sun", geometry: { type: "sphere", radius: 1 }, position: [0, 1.5, 0], color: "#ffb02e" },
    { type: "material", target: "Sun", emissive: "#ffa000", emissiveIntensity: 2.5 },
    { type: "add", primitive: "sphere", name: "Mercury", geometry: { type: "sphere", radius: 0.15 }, position: [1.8, 1.5, 0], color: "#a39e96" },
    { type: "add", primitive: "sphere", name: "Earth", geometry: { type: "sphere", radius: 0.3 }, position: [3, 1.5, 0], color: "#3b7dd8" },
    { type: "add", primitive: "sphere", name: "Mars", geometry: { type: "sphere", radius: 0.22 }, position: [4.2, 1.5, 0], color: "#c4532d" },
    { type: "add", primitive: "torus", name: "Earth's orbit", geometry: { type: "torus", radius: 3, tube: 0.01 }, position: [0, 1.5, 0], rotation: [Math.PI / 2, 0, 0], color: "#5a6070" },
    { type: "timeline", duration: 8, loop: true },
    { type: "animate", target: "Mercury", property: "position", keys: orbit(1.8, 1.5, 2) },
    { type: "animate", target: "Earth", property: "position", keys: orbit(3, 1.5, 8, 1) },
    { type: "animate", target: "Mars", property: "position", keys: orbit(4.2, 1.5, 8, 2.5) },
    { type: "environment", preset: "night" },
];

const house: Command[] = [
    { type: "add", primitive: "plane", name: "Lawn", geometry: { type: "plane", width: 10, height: 10 }, position: [0, 0, 0], color: "#6fae4f" },
    { type: "add", primitive: "box", name: "Walls", geometry: { type: "box", width: 2.4, height: 1.8, depth: 2 }, position: [0, 0.9, 0], color: "#f1e3c8" },
    // Sits on the walls, hanging a little past them on every side.
    { type: "add", primitive: "roof", name: "Roof", geometry: { type: "roof", width: 2.8, height: 1.1, depth: 2.3 }, position: [0, 2.35, 0], color: "#b5483a" },
    { type: "add", primitive: "box", name: "Door", geometry: { type: "box", width: 0.5, height: 0.9, depth: 0.05 }, position: [0, 0.45, 1.01], color: "#6b4226" },
    { type: "add", primitive: "box", name: "Window", geometry: { type: "box", width: 0.45, height: 0.45, depth: 0.05 }, position: [0.75, 1.1, 1.01], color: "#a8d8ff" },
    { type: "add", primitive: "box", name: "Chimney", geometry: { type: "box", width: 0.3, height: 0.8, depth: 0.3 }, position: [0.7, 2.6, -0.4], color: "#8a8f99" },
    { type: "add", primitive: "cylinder", name: "Trunk", geometry: { type: "cylinder", radiusTop: 0.12, radiusBottom: 0.15, height: 0.8 }, position: [-2.4, 0.4, 0.8], color: "#7a5230" },
    { type: "add", primitive: "cone", name: "Leaves", geometry: { type: "cone", radius: 0.7, height: 1.6 }, position: [-2.4, 1.6, 0.8], color: "#2f7d3a" },
    { type: "group", name: "House", targets: ["Walls", "Roof", "Door", "Window", "Chimney"] },
    { type: "group", name: "Tree", targets: ["Trunk", "Leaves"] },
    { type: "environment", preset: "sunset" },
];

// Water: an oxygen with two hydrogens 104.5 degrees apart.
const bond = (Math.PI * 104.5) / 180 / 2;
const water: Command[] = [
    { type: "add", primitive: "sphere", name: "Oxygen", geometry: { type: "sphere", radius: 0.6 }, position: [0, 1.5, 0], color: "#e0403a" },
    { type: "add", primitive: "sphere", name: "Hydrogen 1", geometry: { type: "sphere", radius: 0.35 }, position: [Math.sin(bond) * 1.4, 1.5 - Math.cos(bond) * 1.4, 0], color: "#f2f2f2" },
    { type: "add", primitive: "sphere", name: "Hydrogen 2", geometry: { type: "sphere", radius: 0.35 }, position: [-Math.sin(bond) * 1.4, 1.5 - Math.cos(bond) * 1.4, 0], color: "#f2f2f2" },
    { type: "add", primitive: "cylinder", name: "Bond 1", geometry: { type: "cylinder", radiusTop: 0.08, radiusBottom: 0.08, height: 1.4 }, position: [Math.sin(bond) * 0.7, 1.5 - Math.cos(bond) * 0.7, 0], rotation: [0, 0, bond], color: "#b8bcc6" },
    { type: "add", primitive: "cylinder", name: "Bond 2", geometry: { type: "cylinder", radiusTop: 0.08, radiusBottom: 0.08, height: 1.4 }, position: [-Math.sin(bond) * 0.7, 1.5 - Math.cos(bond) * 0.7, 0], rotation: [0, 0, -bond], color: "#b8bcc6" },
    { type: "group", name: "Water molecule", targets: ["Oxygen", "Hydrogen 1", "Hydrogen 2", "Bond 1", "Bond 2"] },
    { type: "environment", preset: "studio" },
];

const productShot: Command[] = [
    { type: "add", primitive: "cylinder", name: "Pedestal", geometry: { type: "cylinder", radiusTop: 1.1, radiusBottom: 1.1, height: 0.6 }, position: [0, 0.3, 0], color: "#ececef" },
    { type: "add", primitive: "torus", name: "Ring", geometry: { type: "torus", radius: 0.55, tube: 0.18 }, position: [0, 1.35, 0], color: "#d4af37" },
    { type: "material", target: "Ring", metalness: 1, roughness: 0.2 },
    { type: "addLight", light: "spot", name: "Key light", position: [2.5, 4, 2.5], aim: [0, 1, 0], intensity: 80, angle: 0.5 },
    { type: "timeline", duration: 6, loop: true },
    {
        type: "animate",
        target: "Ring",
        property: "rotation",
        keys: [
            { time: 0, value: [0, 0, 0], easing: "linear" },
            { time: 6, value: [0, Math.PI * 2, 0], easing: "linear" },
        ],
    },
    { type: "environment", preset: "studio" },
];


// A cabin by a lake, all from basic shapes: the landing page shows it off.
const cabin: Command[] = [
    { type: "add", primitive: "cylinder", name: "Island", geometry: { type: "cylinder", radiusTop: 4, radiusBottom: 3.7, height: 0.4 }, position: [0, -0.2, 0], color: "#7cb36a" },
    { type: "add", primitive: "cylinder", name: "Lake", geometry: { type: "cylinder", radiusTop: 1.3, radiusBottom: 1.3, height: 0.06 }, position: [2.2, 0.02, 1.2], color: "#5aa6d6" },
    { type: "material", target: "Lake", roughness: 0.15, metalness: 0.1 },
    { type: "add", primitive: "box", name: "Walls", geometry: { type: "box", width: 2.2, height: 1.4, depth: 1.8 }, position: [-0.5, 0.7, -0.5], color: "#c98b5b" },
    { type: "add", primitive: "roof", name: "Roof", geometry: { type: "roof", width: 2.7, height: 1.0, depth: 2.2 }, position: [-0.5, 1.9, -0.5], color: "#5b3a2a" },
    { type: "add", primitive: "box", name: "Door", geometry: { type: "box", width: 0.45, height: 0.8, depth: 0.06 }, position: [-0.5, 0.4, 0.42], color: "#3f2a1e" },
    { type: "add", primitive: "box", name: "Left window", geometry: { type: "box", width: 0.4, height: 0.4, depth: 0.06 }, position: [-1.15, 0.85, 0.42], color: "#ffd98a" },
    { type: "add", primitive: "box", name: "Right window", geometry: { type: "box", width: 0.4, height: 0.4, depth: 0.06 }, position: [0.15, 0.85, 0.42], color: "#ffd98a" },
    { type: "material", target: "Left window", emissive: "#ffb648", emissiveIntensity: 0.8 },
    { type: "material", target: "Right window", emissive: "#ffb648", emissiveIntensity: 0.8 },
    { type: "add", primitive: "box", name: "Chimney", geometry: { type: "box", width: 0.3, height: 0.9, depth: 0.3 }, position: [0.2, 2.25, -1.0], color: "#8d8f96" },
    { type: "add", primitive: "box", name: "Step", geometry: { type: "box", width: 0.9, height: 0.12, depth: 0.4 }, position: [-0.5, 0.06, 0.65], color: "#a0714b" },
    ...[
        [-1.6, 0.4],
        [0.6, 0.4],
        [-1.6, -1.4],
        [0.6, -1.4],
    ].map(([x, z], i): Command => ({ type: "add", primitive: "box", name: `Post ${i + 1}`, geometry: { type: "box", width: 0.16, height: 1.46, depth: 0.16 }, position: [x, 0.73, z], color: "#7a4f32" })),
    { type: "add", primitive: "box", name: "Left sill", geometry: { type: "box", width: 0.52, height: 0.07, depth: 0.12 }, position: [-1.15, 0.62, 0.45], color: "#7a4f32" },
    { type: "add", primitive: "box", name: "Right sill", geometry: { type: "box", width: 0.52, height: 0.07, depth: 0.12 }, position: [0.15, 0.62, 0.45], color: "#7a4f32" },
    { type: "group", name: "Cabin", targets: ["Walls", "Roof", "Door", "Left window", "Right window", "Chimney", "Step", "Post 1", "Post 2", "Post 3", "Post 4", "Left sill", "Right sill"] },
    { type: "add", primitive: "box", name: "Dock", geometry: { type: "box", width: 1.1, height: 0.06, depth: 0.36 }, position: [1.3, 0.08, 1.0], color: "#a0714b" },
    { type: "add", primitive: "cylinder", name: "Stone 1", geometry: { type: "cylinder", radiusTop: 0.2, radiusBottom: 0.22, height: 0.05 }, position: [-0.35, 0.02, 1.1], color: "#c9c5bd" },
    { type: "add", primitive: "cylinder", name: "Stone 2", geometry: { type: "cylinder", radiusTop: 0.18, radiusBottom: 0.2, height: 0.05 }, position: [-0.1, 0.02, 1.65], color: "#c9c5bd" },
    { type: "add", primitive: "cylinder", name: "Stone 3", geometry: { type: "cylinder", radiusTop: 0.2, radiusBottom: 0.22, height: 0.05 }, position: [0.25, 0.02, 2.2], color: "#c9c5bd" },
    { type: "add", primitive: "sphere", name: "Rock", geometry: { type: "sphere", radius: 0.26 }, position: [3.3, 0.12, 0.2], scale: [1, 0.7, 0.9], color: "#9a9ca3" },
    { type: "add", primitive: "sphere", name: "Bush", geometry: { type: "sphere", radius: 0.3 }, position: [-1.75, 0.22, 0.45], color: "#4fa35e" },
    { type: "add", primitive: "cylinder", name: "Lamp post", geometry: { type: "cylinder", radiusTop: 0.035, radiusBottom: 0.045, height: 1.1 }, position: [0.55, 0.55, 1.05], color: "#2d2f36" },
    { type: "add", primitive: "sphere", name: "Lamp", geometry: { type: "sphere", radius: 0.11 }, position: [0.55, 1.15, 1.05], color: "#ffe7a8" },
    { type: "material", target: "Lamp", emissive: "#ffcf6e", emissiveIntensity: 1.5 },
    ...pine("Pine 1", -2.6, -1.5, 1.2),
    ...pine("Pine 2", -2.9, 0.9),
    ...pine("Pine 3", 1.4, -2.3, 1.35),
    ...pine("Pine 4", 2.9, -1.2, 0.85),
    { type: "environment", preset: "sunset" },
];

export const TEMPLATES: Template[] = [
    { id: "cabin", name: "Lakeside cabin", blurb: "A cabin, pines and a lake, all from basic shapes", commands: cabin },
    { id: "snowman", name: "Snowman", blurb: "Stacked shapes, grouped together", commands: snowman },
    { id: "solar-system", name: "Solar system", blurb: "Planets orbiting on the timeline", commands: solarSystem },
    { id: "house", name: "House and tree", blurb: "A little scene to make your own", commands: house },
    { id: "water", name: "Water molecule", blurb: "H₂O with real bond angles", commands: water },
    { id: "product", name: "Product shot", blurb: "A spinning ring on a pedestal", commands: productShot },
];

// Things to 3D print, built at their real size: one unit prints as 100 mm,
// as everywhere, so the 0.52 unit keychain is a 52 mm keychain and the Details
// panel says so. Each marks its scene as made for printing, so sizes show in
// millimetres. Every part rests on the ground (the print bed), and raised
// parts sit right on top of their base.
const FOR_PRINT: Command = { type: "forPrint", on: true };

// A pill-shaped tag with a ring hole at one end and a raised name.
const keychain: Command[] = [
    FOR_PRINT,
    { type: "add", primitive: "box", name: "Tag", geometry: { type: "box", width: 0.52, height: 0.03, depth: 0.2, radius: 0.1 }, position: [0, 0.015, 0], color: "#4c8bf5" },
    // Taller than the tag, so it cuts clean through.
    { type: "add", primitive: "cylinder", name: "Ring hole", geometry: { type: "cylinder", radiusTop: 0.03, radiusBottom: 0.03, height: 0.06 }, position: [-0.16, 0.015, 0] },
    { type: "hole", target: "Ring hole", hole: true },
    { type: "add", primitive: "text", name: "Name", geometry: { type: "text", text: "Alex", size: 0.1, height: 0.02 }, position: [0.065, 0.04, 0], color: "#ffffff" },
    { type: "group", name: "Keychain", targets: ["Tag", "Ring hole", "Name"] },
    { type: "environment", preset: "studio" },
];

// A sign for a door, with a hole at each end for a string or a screw.
const doorSign: Command[] = [
    FOR_PRINT,
    { type: "add", primitive: "box", name: "Board", geometry: { type: "box", width: 1, height: 0.03, depth: 0.36, radius: 0.06 }, position: [0, 0.015, 0], color: "#f4f1ea" },
    { type: "add", primitive: "cylinder", name: "Left hole", geometry: { type: "cylinder", radiusTop: 0.02, radiusBottom: 0.02, height: 0.06 }, position: [-0.435, 0.015, 0] },
    { type: "add", primitive: "cylinder", name: "Right hole", geometry: { type: "cylinder", radiusTop: 0.02, radiusBottom: 0.02, height: 0.06 }, position: [0.435, 0.015, 0] },
    { type: "hole", target: "Left hole", hole: true },
    { type: "hole", target: "Right hole", hole: true },
    { type: "add", primitive: "text", name: "Words", geometry: { type: "text", text: "Welcome", size: 0.12, height: 0.02 }, position: [0, 0.04, 0], color: "#2f3b52" },
    { type: "group", name: "Door sign", targets: ["Board", "Left hole", "Right hole", "Words"] },
    { type: "environment", preset: "studio" },
];

// A rounded square with a raised ring and star on top.
const coaster: Command[] = [
    FOR_PRINT,
    { type: "add", primitive: "box", name: "Base", geometry: { type: "box", width: 0.9, height: 0.04, depth: 0.9, radius: 0.12 }, position: [0, 0.02, 0], color: "#e9d8bd" },
    { type: "add", primitive: "tube", name: "Ring", geometry: { type: "tube", radius: 0.34, thickness: 0.03, height: 0.015 }, position: [0, 0.0475, 0], color: "#c0533a" },
    { type: "add", primitive: "star", name: "Star", geometry: { type: "star", radius: 0.18, innerRadius: 0.08, points: 5, height: 0.015 }, position: [0, 0.0475, 0.02], color: "#c0533a" },
    { type: "group", name: "Coaster", targets: ["Base", "Ring", "Star"] },
    { type: "environment", preset: "studio" },
];

// A star with a loop on its top point. The loop overlaps the point enough to
// hold, and its hole starts right where the point ends.
const ornament: Command[] = [
    FOR_PRINT,
    { type: "add", primitive: "star", name: "Star", geometry: { type: "star", radius: 0.3, innerRadius: 0.14, points: 5, height: 0.04 }, position: [0, 0.02, 0], color: "#f2c14e" },
    { type: "add", primitive: "tube", name: "Loop", geometry: { type: "tube", radius: 0.06, thickness: 0.035, height: 0.04 }, position: [0, 0.02, -0.325], color: "#f2c14e" },
    { type: "group", name: "Ornament", targets: ["Star", "Loop"] },
    { type: "environment", preset: "studio" },
];

export const PRINT_TEMPLATES: Template[] = [
    {
        id: "keychain",
        name: "Name keychain",
        blurb: "Put a name on it and print it",
        commands: keychain,
        focus: { object: "Name", hint: "Type a name here. Make the tag wider for a long one." },
    },
    { id: "door-sign", name: "Door sign", blurb: "Your words, with holes to hang it", commands: doorSign, focus: { object: "Words", hint: "Type what the sign says here." } },
    { id: "coaster", name: "Coaster", blurb: "A rounded square for under a cup", commands: coaster },
    { id: "ornament", name: "Star ornament", blurb: "A star with a loop to hang it up", commands: ornament },
];

export const findTemplate = (id: string | null) => [...TEMPLATES, ...PRINT_TEMPLATES].find((t) => t.id === id);

// Replaces the scene with a template, as one undo step so undo brings back
// what was there. Selects the part to change first, if it has one, and
// returns its id.
export function applyTemplate(template: Template): string | null {
    const { run, select } = useScene.getState();
    run([{ type: "clear" }, ...template.commands], { select: false });
    const focus = template.focus ? findObject(useScene.getState().doc, template.focus.object) : undefined;
    if (!focus) return null;
    select(focus.id);
    return focus.id;
}

// The scene a template makes, for previews.
export function buildTemplate(template: Template): SceneDoc {
    return produce(emptyDoc(), (draft) => {
        for (const cmd of template.commands) applyCommand(draft, cmd, () => nanoid(8));
    });
}
