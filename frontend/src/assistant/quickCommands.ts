import type { EditorMode } from "../scene/store";
import type { Axis, Primitive } from "@shapeshift/shared/scene/schema";

// Short commands the editor does by itself, straight away and without using an
// assistant prompt, whether typed or spoken. Only a whole phrase counts: "add
// a box" is done here, "add a box on the table" goes to the assistant.

export type QuickCommand =
    | { type: "undo" }
    | { type: "redo" }
    | { type: "delete" }
    | { type: "duplicate" }
    | { type: "add"; primitive: Primitive }
    | { type: "color"; color: string; name: string }
    | { type: "mirror"; axis: Axis }
    | { type: "drop" }
    | { type: "resize"; factor: number }
    | { type: "rotate"; turn: number }
    | { type: "group" }
    | { type: "ungroup" }
    | { type: "fit" }
    | { type: "resetView" }
    | { type: "selectAll" }
    | { type: "deselect" }
    | { type: "mode"; mode: EditorMode }
    | { type: "closeAssistant" };

const SHAPES: Record<string, Primitive> = {
    box: "box",
    cube: "box",
    block: "box",
    sphere: "sphere",
    ball: "sphere",
    cylinder: "cylinder",
    cone: "cone",
    ring: "torus",
    torus: "torus",
    donut: "torus",
    doughnut: "torus",
    plane: "plane",
    floor: "plane",
    wedge: "wedge",
    ramp: "wedge",
    roof: "roof",
    pyramid: "pyramid",
    dome: "halfSphere",
    tube: "tube",
    star: "star",
};

// Plain color words and the color each one paints.
export const COLORS: Record<string, string> = {
    red: "#e5484d",
    orange: "#f28c28",
    yellow: "#f5c518",
    green: "#3fa34d",
    blue: "#3b7dd8",
    purple: "#8e4ec6",
    pink: "#e86fa8",
    white: "#ffffff",
    black: "#1d1d1f",
    gray: "#8a8f99",
    grey: "#8a8f99",
    brown: "#7a5230",
};

const MODES: Record<string, EditorMode> = { arrange: "object", reshape: "edit", "edit points": "edit", preview: "render" };

const SIZES: Record<string, number> = {
    bigger: 1.25,
    larger: 1.25,
    smaller: 0.8,
    "twice as big": 2,
    "twice as large": 2,
    "double the size": 2,
    "half the size": 0.5,
    "half as big": 0.5,
};

const it = "(?: (?:it|that|this|them|those|the selection))?";
const colorWords = Object.keys(COLORS).join("|");
const sizeWords = Object.keys(SIZES).join("|");
const ground = "(?:to|onto|on) the (?:ground|floor)";
const PHRASES: [RegExp, (m: RegExpMatchArray) => QuickCommand | null][] = [
    [/^(?:undo|undo that|go back|take that back)$/, () => ({ type: "undo" })],
    [/^redo(?: that)?$/, () => ({ type: "redo" })],
    [new RegExp(`^(?:delete|remove|erase|get rid of)${it}$`), () => ({ type: "delete" })],
    [new RegExp(`^(?:duplicate|copy|clone)${it}$`), () => ({ type: "duplicate" })],
    [/^(?:add|make|create|insert|new)(?: (?:a|an|another|one))? (\w+)$/, (m) => (SHAPES[m[1]] ? { type: "add", primitive: SHAPES[m[1]] } : null)],
    [new RegExp(`^(?:make|paint|color|colour|turn)${it} (${colorWords})$`), (m) => ({ type: "color", color: COLORS[m[1]], name: m[1] === "grey" ? "gray" : m[1] })],
    [new RegExp(`^(?:mirror|flip)${it}(?: (?:on|along|across|over)(?: the)? ([xyz])(?: axis)?)?$`), (m) => ({ type: "mirror", axis: (m[1] ?? "x") as Axis })],
    [new RegExp(`^(?:flip|turn)${it} upside down$`), () => ({ type: "mirror", axis: "y" })],
    [new RegExp(`^drop${it}(?: ${ground})?$`), () => ({ type: "drop" })],
    [new RegExp(`^(?:lower|put|move)${it} ${ground}$`), () => ({ type: "drop" })],
    [new RegExp(`^(?:make|scale)${it} (${sizeWords})$`), (m) => ({ type: "resize", factor: SIZES[m[1]] })],
    [/^(bigger|smaller)$/, (m) => ({ type: "resize", factor: SIZES[m[1]] })],
    [new RegExp(`^(?:rotate|turn)${it} (?:90 degrees|a quarter turn)$`), () => ({ type: "rotate", turn: Math.PI / 2 })],
    [new RegExp(`^rotate${it}$`), () => ({ type: "rotate", turn: Math.PI / 2 })],
    [new RegExp(`^(?:turn|spin)${it} around$`), () => ({ type: "rotate", turn: Math.PI })],
    [new RegExp(`^group${it}(?: together)?$`), () => ({ type: "group" })],
    [new RegExp(`^ungroup${it}$`), () => ({ type: "ungroup" })],
    [/^(?:fit(?: the)? view|zoom to fit|show (?:me )?everything|frame (?:it|that|everything))$/, () => ({ type: "fit" })],
    [/^reset(?: the)? (?:view|camera)$/, () => ({ type: "resetView" })],
    [/^select (?:all|everything)$/, () => ({ type: "selectAll" })],
    [/^(?:deselect|select nothing|clear(?: the)? selection)(?: all)?$/, () => ({ type: "deselect" })],
    [/^(?:switch to |go to )?(arrange|reshape|edit points|preview)(?: mode)?$/, (m) => ({ type: "mode", mode: MODES[m[1]] })],
    [/^(?:close|hide)(?: the)? assistant$/, () => ({ type: "closeAssistant" })],
];

// What was said, as a command the editor can do itself, if it is one.
export function parseQuickCommand(said: string): QuickCommand | null {
    const text = said
        .toLowerCase()
        .replace(/[^\w\s']/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^(?:please |ok |okay |now |can you |could you )+/, "")
        .replace(/(?: please| now| for me)+$/, "");
    for (const [pattern, make] of PHRASES) {
        const m = text.match(pattern);
        const command = m && make(m);
        if (command) return command;
    }
    return null;
}

const ON_SELECTION = new Set<QuickCommand["type"]>(["delete", "duplicate", "color", "mirror", "drop", "resize", "rotate", "group", "ungroup"]);

// Commands about "it", which mean nothing without a selection.
export const needsSelection = (command: QuickCommand) => ON_SELECTION.has(command.type);

/**
 * A message the editor can do itself with confidence, or null for the
 * assistant. "Make it red" with nothing selected goes to the assistant, which
 * knows from the conversation what "it" is.
 */
export function routeQuickCommand(message: string, selected: number): QuickCommand | null {
    const command = parseQuickCommand(message);
    if (!command) return null;
    if (needsSelection(command) && selected === 0) return null;
    if (command.type === "group" && selected < 2) return null;
    return command;
}

// Two quick commands to suggest, ones that work with what's selected now.
export const quickExamples = (selected: number): [string, string] => (selected > 0 ? ["make it red", "duplicate it"] : ["add a ball", "add a star"]);
