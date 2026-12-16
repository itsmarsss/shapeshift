import { useEffect, useState } from "react";
import { DockToggle } from "./Dock";
import { useDockPanel } from "../ui/useDockLayout";
import { NumberInput, TextField } from "./NumberInput";
import { ArrangeSection, HoleToggle, ShapeSection } from "./ModelingSections";
import styled, { css } from "styled-components";
import { AnimatePresence } from "motion/react";
import { slide } from "../ui/motion";
import { CaretLeft, CaretRight, Copy, Intersect, Polygon, SelectionPlus, SelectionSlash, Subtract, Trash, Unite, X } from "@phosphor-icons/react";
import { useShallow } from "zustand/react/shallow";
import { COMPACT, useCompact } from "../ui/compact";
import { useTimeline } from "../scene/timeline";
import { touchOnly } from "../ui/touch";
import { ObjectList } from "./ObjectList";
import { startEditPoints, stopEditPoints } from "../scene/editPoints";
import { transformCommand } from "../scene/autokey";
import { selectSelected, selectSelectedLight, selectSelectedObjects, useScene } from "../scene/store";
import { groupNames, SHAPE_LABELS } from "../scene/commands";
import { duplicateSelection, groupSelection, removeSelection, selectedGroup, selectionTargets, ungroupSelection } from "../scene/selection";
import { ENVIRONMENTS, type Command, type Environment, type Light, type Material, type SceneDoc, type SceneObject, type Vec3 } from "@shapeshift/shared/scene/schema";
import { toggleInspector, useInspectorVisible } from "../ui/inspector";
import { useDock } from "../ui/dock";
import { useUI } from "../ui/store";
import { loadCsg } from "../scene/csg";
import { UNIT_SCALE, useSettings } from "../settings/store";
import { ColorPicker } from "./ColorPicker";
import { Button, FieldLabel, IconButton, Panel, PanelHeader, PanelTitle, Segment, Segmented, Select, TextButton } from "./ui";

// Popping the panel out (or into a top or bottom row) with nothing selected
// would hide it, since a floating panel only shows what's selected. Keep the
// scene view open instead, so pop out never looks like close.
const inColumn = (s: ReturnType<typeof useDock.getState>) => s.columns.left.some((x) => x.tabs.includes("inspector")) || s.columns.right.some((x) => x.tabs.includes("inspector"));
useDock.subscribe((state, prev) => {
    if (inColumn(prev) && !inColumn(state) && !useScene.getState().selectedIds.length && useUI.getState().showInspector) useUI.setState({ sceneOpen: true });
});

const Root = styled(Panel)`
    top: calc(var(--topbar) + var(--gap));
    left: calc(var(--gap) * 2 + 62px);
    width: 272px;
    max-height: calc(100% - var(--topbar) - var(--gap) * 2 - var(--bottom-offset, 0px));
    z-index: 30;

    @media ${COMPACT} {
        top: auto;
        left: 0;
        right: 0;
        bottom: 0;
        width: auto;
        border-radius: 16px 16px 0 0;
        border-bottom: 0;
        padding-bottom: env(safe-area-inset-bottom, 0px);
        box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.4);
        z-index: 60;
        max-height: 55vh;
    }
`;

const Body = styled.div`
    overflow: auto;
    padding: 12px 14px 14px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    scrollbar-width: thin;
`;

const Grid = styled.div<{ $cols?: number }>`
    display: grid;
    grid-template-columns: repeat(${(p) => p.$cols ?? 3}, 1fr);
    gap: 6px;
`;

const Sub = styled.label`
    display: flex;
    flex-direction: column;
    gap: 4px;
    color: var(--text-muted);
    font-size: 11px;
`;

// A heading for each part of the scene view: Objects, Lighting, Snapping.
const SectionTitle = styled.h3`
    margin: 0 0 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
`;

// A heading with its switch beside it.
const HeadRow = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;

    h3 {
        margin: 0;
    }
`;

// Back to the scene list on the left, what's selected on the right.
const PickRow = styled.div`
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    min-height: 20px;

    > span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--text-muted);
        font-size: 12px;
    }
`;

const NameRow = styled.div`
    display: flex;
    gap: 6px;
    align-items: center;

    > input {
        flex: 1;
    }
`;

const Muted = styled.div`
    color: var(--text-muted);
`;

// A refused name, under its field.
const Problem = styled.div`
    margin-top: 6px;
    color: var(--danger);
    font-size: 12px;
`;

// A row of labelled actions: an icon over a short word, so they read on touch
// too, where there are no tooltips.
const Actions = styled.div<{ $cols?: number }>`
    display: ${(p) => (p.$cols ? "grid" : "flex")};
    ${(p) => p.$cols && `grid-template-columns: repeat(${p.$cols}, 1fr);`}
    gap: 4px;
    align-items: stretch;
`;

const Sep = styled.span`
    width: 1px;
    margin: 8px 2px;
    background: var(--border);
`;

const Action = styled.button<{ $danger?: boolean; $active?: boolean }>`
    flex: 1;
    min-width: 0;
    height: 48px;
    padding: 0 4px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    border: 1px solid ${(p) => (p.$active ? "var(--accent)" : "var(--border)")};
    border-radius: var(--radius);
    background: ${(p) => (p.$active ? "var(--accent-soft)" : "transparent")};
    color: ${(p) => (p.$active ? "var(--text)" : "var(--text-muted)")};
    font-size: 11px;
    white-space: nowrap;
    transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;

    &:hover {
        background: var(--surface-hover);
        border-color: var(--border-strong);
        color: var(--text);
    }
    // Delete stays quiet until it's pointed at.
    ${(p) =>
        p.$danger &&
        css`
            &:hover,
            &:focus-visible {
                color: var(--danger);
            }
        `}
`;

// Edit points (shapes only), Duplicate, then Delete on its own: the same row,
// in the same place, for a shape, a light or several things.
function ObjectActions({ onDuplicate, onDelete, editing }: { onDuplicate: () => void; onDelete: () => void; editing?: { on: boolean; toggle: () => void } }) {
    return (
        <Actions role="group" aria-label="Actions">
            {editing && (
                <Action type="button" aria-pressed={editing.on} $active={editing.on} title={editing.on ? "Done editing points" : "Move the corners and edges of this shape"} onClick={editing.toggle}>
                    <Polygon size={16} />
                    Edit points
                </Action>
            )}
            <Action type="button" title={`Make a copy (${shortcut("D")})`} onClick={onDuplicate}>
                <Copy size={16} />
                Duplicate
            </Action>
            <Sep />
            <Action type="button" $danger title="Delete (Backspace)" onClick={onDelete}>
                <Trash size={16} />
                Delete
            </Action>
        </Actions>
    );
}

// Keyboard shortcuts as this computer writes them: ⌘G on a Mac, Ctrl+G elsewhere.
const MAC = typeof navigator !== "undefined" && /mac/i.test(navigator.platform);
function shortcut(key: string, shift = false) {
    if (MAC) return `${shift ? "⇧" : ""}⌘${key}`;
    return `Ctrl+${shift ? "Shift+" : ""}${key}`;
}

const DEG = 180 / Math.PI;
const AXES = ["x", "y", "z"] as const;

const round = (n: number) => Math.round(n * 1000) / 1000;

function VectorField({
    label,
    value,
    step,
    scale = 1,
    onChange,
    onCommit,
}: {
    label: string;
    value: Vec3;
    step: number;
    scale?: number;
    onChange: (v: Vec3) => void;
    onCommit: () => void;
}) {
    return (
        <Grid>
            {AXES.map((axis, i) => (
                <NumberInput
                    key={axis}
                    label={`${label} ${axis.toUpperCase()}`}
                    prefix={axis.toUpperCase()}
                    prefixColor={`var(--axis-${axis})`}
                    value={value[i] * scale}
                    step={step}
                    onCommit={onCommit}
                    onChange={(n) => {
                        const next: Vec3 = [...value];
                        next[i] = n / scale;
                        onChange(next);
                    }}
                />
            ))}
        </Grid>
    );
}

// One word per kind of light, the same words the toolbar uses.
const LIGHT_KIND: Record<Light["type"], string> = { point: "Bulb", spot: "Spotlight", directional: "Sun" };

const kindOf = (o: SceneObject) => (o.geometry.type === "mesh" ? "Model" : SHAPE_LABELS[o.geometry.type]);

// Whether another object, light or group already has this name. Names pick
// things out for the assistant, so two of the same would be ambiguous.
function nameProblem(doc: SceneDoc, id: string, name: string) {
    const n = name.trim().toLowerCase();
    const taken = [...doc.objects, ...doc.lights].some((x) => x.id !== id && x.name.trim().toLowerCase() === n) || groupNames(doc).some((g) => g.toLowerCase() === n);
    return taken ? `Another object is already called ${name.trim()}.` : null;
}

// A field for an object's or light's name. A name that's taken isn't used,
// and the old one comes back when the field is left.
function NameField({ id, name, children }: { id: string; name: string; children?: React.ReactNode }) {
    const run = useScene((s) => s.run);
    const endCoalesce = useScene((s) => s.endCoalesce);
    const [problem, setProblem] = useState<string | null>(null);
    return (
        <div>
            <NameRow>
                <TextField
                    aria-label="Name"
                    value={name}
                    problem={(v) => nameProblem(useScene.getState().doc, id, v)}
                    onProblem={setProblem}
                    onChange={(v) => run({ type: "rename", target: id, name: v }, { coalesce: `rename:${id}` })}
                    onCommit={endCoalesce}
                />
                {children}
            </NameRow>
            {problem && <Problem role="status">{problem}</Problem>}
        </div>
    );
}

// A collapsible group of settings, like Blender's panels: a header to open
// or close it, remembered per group between objects and visits.
const SectionHead = styled(TextButton)`
    display: flex;
    width: 100%;
    height: 32px;
    margin-top: 2px;
    border-top: 1px solid var(--border);
    font-size: 12px;

    svg {
        transition: transform 0.15s ease;
    }
    &[aria-expanded="true"] svg {
        transform: rotate(90deg);
    }
    &:hover {
        color: var(--text);
    }
`;

const openKey = (id: string) => `shapeshift-inspector-${id}`;

function readOpen(id: string) {
    try {
        return localStorage.getItem(openKey(id)) === "1";
    } catch {
        return false;
    }
}

function More({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
    const [open, setOpen] = useState(() => readOpen(id));
    return (
        <>
            <SectionHead
                type="button"
                aria-expanded={open}
                onClick={() => {
                    setOpen(!open);
                    try {
                        localStorage.setItem(openKey(id), open ? "0" : "1");
                    } catch {
                        // Optional.
                    }
                }}
            >
                <CaretRight size={12} weight="bold" />
                {title}
            </SectionHead>
            {open && children}
        </>
    );
}

// A 0 to 1 (or so) setting as a slider with its value beside it, one per row.
const SliderRow = styled.label`
    display: grid;
    grid-template-columns: 76px 1fr 40px;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    color: var(--text-muted);
    font-size: 12px;

    input {
        width: 100%;
        margin: 0;
        accent-color: var(--accent);
    }
    output {
        text-align: right;
        font-variant-numeric: tabular-nums;
    }
`;

const percent = (v: number) => `${Math.round(v * 100)}%`;

function Slider({
    label,
    title,
    value,
    min = 0,
    max = 1,
    step = 0.05,
    format = percent,
    onChange,
    onCommit,
}: {
    label: string;
    title?: string;
    value: number;
    min?: number;
    max?: number;
    step?: number;
    format?: (v: number) => string;
    onChange: (v: number) => void;
    onCommit: () => void;
}) {
    return (
        <SliderRow title={title}>
            {label}
            <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={value}
                onChange={(e) => onChange(Number(e.target.value))}
                onPointerUp={onCommit}
                onKeyUp={onCommit}
                onBlur={onCommit}
            />
            <output>{format(value)}</output>
        </SliderRow>
    );
}

function LightSection({ light }: { light: Light }) {
    const run = useScene((s) => s.run);
    const endCoalesce = useScene((s) => s.endCoalesce);
    const snap = useScene((s) => s.snap);
    const edit = (key: string, cmd: Command) => run(cmd, { coalesce: `${key}:${light.id}` });
    const update = (key: string, fields: Omit<Extract<Command, { type: "updateLight" }>, "type" | "target">) =>
        edit(key, { type: "updateLight", target: light.id, ...fields });

    return (
        <>
            <NameField id={light.id} name={light.name} />
            <ObjectActions onDuplicate={() => run({ type: "duplicate", target: light.id })} onDelete={() => run({ type: "remove", target: light.id })} />
            <Grid $cols={2}>
                <Sub>
                    Color
                    <ColorPicker label="Light color" value={light.color} onChange={(color) => update("color", { color })} onCommit={endCoalesce} />
                </Sub>
                <Sub>
                    Brightness
                    <NumberInput
                        value={light.intensity}
                        step={light.type === "directional" ? 0.1 : 1}
                        min={0}
                        max={1000}
                        onCommit={endCoalesce}
                        onChange={(intensity) => update("intensity", { intensity })}
                    />
                </Sub>
            </Grid>
            <More id="light-transform" title="Position and aim">
                <div>
                    <FieldLabel>Position</FieldLabel>
                    <VectorField
                        label="Position"
                        value={light.position}
                        step={snap.enabled ? snap.translate : 0.1}
                        onCommit={endCoalesce}
                        onChange={(position) => update("position", { position })}
                    />
                </div>
                {light.type !== "point" && (
                    <div>
                        <FieldLabel>Aim at</FieldLabel>
                        <VectorField label="Aim at" value={light.aim} step={0.1} onCommit={endCoalesce} onChange={(aim) => update("aim", { aim })} />
                    </div>
                )}
                {light.type !== "directional" && (
                    <Grid $cols={2}>
                        <Sub>
                            Range (0 = ∞)
                            <NumberInput value={light.distance} step={0.5} min={0} onCommit={endCoalesce} onChange={(distance) => update("distance", { distance })} />
                        </Sub>
                        {light.type === "spot" && (
                            <Sub>
                                Cone (°)
                                <NumberInput
                                    value={light.angle * DEG}
                                    step={1}
                                    min={1}
                                    max={90}
                                    onCommit={endCoalesce}
                                    onChange={(deg) => update("angle", { angle: deg / DEG })}
                                />
                            </Sub>
                        )}
                    </Grid>
                )}
            </More>
        </>
    );
}

const COMBINE = [
    { op: "union", label: "Join", Icon: Unite, hint: (a: string, b: string) => `Merge ${a} and ${b} into one shape` },
    { op: "subtract", label: "Cut out", Icon: Subtract, hint: (a: string, b: string) => `Cut ${b} out of ${a}` },
    { op: "intersect", label: "Keep overlap", Icon: Intersect, hint: (a: string, b: string) => `Keep only where ${a} and ${b} overlap` },
] as const;

// With exactly two objects selected, they can be merged into one shape. The
// one picked last is kept; the other is used up.
function CombineSection() {
    const run = useScene((s) => s.run);
    const [primary, other] = useScene(
        useShallow((s) => {
            const a = s.doc.objects.find((o) => o.id === s.selectedId);
            const b = s.doc.objects.find((o) => o.id !== s.selectedId && s.selectedIds.includes(o.id));
            return [a, b];
        })
    );
    const [error, setError] = useState<string | null>(null);
    // Two shapes selected: fetch the cutting library before a button is pressed.
    useEffect(() => void loadCsg(), []);
    if (!primary || !other) return null;
    return (
        <div>
            <FieldLabel>Make one shape</FieldLabel>
            <Actions $cols={3}>
                {COMBINE.map(({ op, label, Icon, hint }) => (
                    <Action
                        key={op}
                        type="button"
                        title={hint(primary.name, other.name)}
                        onClick={() => {
                            const [result] = run({ type: "boolean", operation: op, target: primary.id, tool: other.id });
                            setError(result && !result.ok ? result.error : null);
                        }}
                    >
                        <Icon size={18} />
                        {label}
                    </Action>
                ))}
            </Actions>
            <Muted style={{ marginTop: 8, fontSize: 12 }}>
                {error ?? `Bakes ${primary.name} and ${other.name} into one shape for good. For a hole you can still move, set a shape to Hole and group them.`}
            </Muted>
        </div>
    );
}

// The group row: a Group button, or the group's name and Ungroup once the
// selection is one whole group.
function GroupRow({ groups }: { groups: string[] }) {
    const run = useScene((s) => s.run);
    const group = useScene(() => selectedGroup());
    const [problem, setProblem] = useState<string | null>(null);
    const groupButton = (
        <Button $variant="outline" onClick={() => groupSelection()} title={`Keep these together as one piece (${shortcut("G")})`}>
            <SelectionPlus size={16} />
            Group
        </Button>
    );
    const ungroupButton = (
        <Button $variant="outline" onClick={ungroupSelection} title={`Let the parts go (${shortcut("G", true)})`}>
            <SelectionSlash size={16} />
            Ungroup
        </Button>
    );
    return (
        <div>
            <FieldLabel>Group</FieldLabel>
            {group ? (
                <>
                    <Grid $cols={2}>
                        <TextField
                            aria-label="Group name"
                            value={group}
                            live={false}
                            problem={(v) => {
                                const doc = useScene.getState().doc;
                                const n = v.trim().toLowerCase();
                                if (n === group.toLowerCase()) return null;
                                const taken = [...doc.objects, ...doc.lights].some((x) => x.name.toLowerCase() === n) || groupNames(doc).some((g) => g.toLowerCase() === n);
                                return taken ? `Something is already called ${v.trim()}.` : null;
                            }}
                            onProblem={setProblem}
                            onChange={(name) => run({ type: "rename", target: group, name: name.trim() })}
                        />
                        {ungroupButton}
                    </Grid>
                    {problem && <Problem role="status">{problem}</Problem>}
                </>
            ) : groups.length ? (
                <Grid $cols={2}>
                    {groupButton}
                    {ungroupButton}
                </Grid>
            ) : (
                <Grid $cols={1}>{groupButton}</Grid>
            )}
        </div>
    );
}

function SelectionSection({ objects, groups }: { objects: SceneObject[]; groups: string[] }) {
    const count = objects.length;
    const units = useScene(() => selectionTargets().length);
    const run = useScene((s) => s.run);
    const endCoalesce = useScene((s) => s.endCoalesce);
    const ids = useScene(useShallow((s) => s.selectedIds));
    const color = useScene((s) => s.doc.objects.find((o) => o.id === s.selectedId)?.material.color ?? "#ffffff");

    return (
        <>
            <Muted>
                {count} selected.{touchOnly() ? "" : " Shift-click to add or remove."}
            </Muted>
            <ObjectActions onDuplicate={duplicateSelection} onDelete={removeSelection} />
            <div>
                <FieldLabel>Color for all</FieldLabel>
                <ColorPicker
                    label="Color for all"
                    value={color}
                    onChange={(c) => run(ids.map((id): Command => ({ type: "material", target: id, color: c })), { coalesce: "color:selection" })}
                    onCommit={endCoalesce}
                />
            </div>
            <GroupRow groups={groups} />
            <HoleToggle objects={objects} />
            {count === 2 && <CombineSection />}
            <More id="arrange" title="Arrange and align">
                <ArrangeSection canAlign={units > 1} label={false} />
            </More>
        </>
    );
}

// One material per tile: a flat ball and its name under it.
const Tiles = styled.div`
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 4px;
    margin-top: 8px;
`;

const Tile = styled.button<{ $swatch: string }>`
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    min-width: 0;
    padding: 4px 0;
    border: 1px solid transparent;
    border-radius: var(--radius);
    background: transparent;
    color: var(--text-muted);
    font-size: 11px;
    white-space: nowrap;

    span {
        width: 24px;
        height: 24px;
        border-radius: 50%;
        background: ${(p) => p.$swatch};
        box-shadow: inset 0 0 0 1px var(--border-strong);
    }
    &:hover {
        color: var(--text);
        background: var(--surface-hover);
    }
    &[aria-pressed="true"] {
        color: var(--text);
        border-color: var(--accent);
        background: var(--accent-soft);
    }
`;

type MaterialFields = Omit<Extract<Command, { type: "material" }>, "type" | "target">;

// `swatch` null: the preset keeps the object's color, so the tile shows it.
// Plastic is the look every new shape starts with.
const MATERIAL_PRESETS: { name: string; swatch: string | null; material: MaterialFields }[] = [
    { name: "Plastic", swatch: null, material: { metalness: 0, roughness: 0.6, transmission: 0, emissiveIntensity: 0, opacity: 1 } },
    { name: "Matte", swatch: null, material: { metalness: 0, roughness: 0.95, transmission: 0, emissiveIntensity: 0, opacity: 1 } },
    { name: "Gold", swatch: "#d4a017", material: { color: "#d4a017", metalness: 1, roughness: 0.25, transmission: 0, emissiveIntensity: 0, opacity: 1 } },
    { name: "Chrome", swatch: "#d9dce1", material: { color: "#d9dce1", metalness: 1, roughness: 0.05, transmission: 0, emissiveIntensity: 0, opacity: 1 } },
    { name: "Glass", swatch: "#cfe6ff", material: { color: "#ffffff", metalness: 0, roughness: 0.05, transmission: 1, emissiveIntensity: 0, opacity: 1 } },
    { name: "Neon", swatch: "#ff4fd8", material: { color: "#ff4fd8", emissive: "#ff4fd8", emissiveIntensity: 3, metalness: 0, roughness: 0.4, transmission: 0, opacity: 1 } },
];

// Whether a material is close enough to a preset to count as it. Color only
// matters for presets that set one.
function looksLike(material: Material, preset: MaterialFields) {
    const near = (a = 0, b = 0) => Math.abs(a - b) < 0.02;
    return (
        near(material.metalness, preset.metalness) &&
        near(material.roughness, preset.roughness) &&
        near(material.transmission, preset.transmission) &&
        near(material.emissiveIntensity, preset.emissiveIntensity) &&
        (preset.color === undefined || material.color.toLowerCase() === preset.color)
    );
}

const ENVIRONMENT_LABELS: Record<Environment, string> = {
    none: "Plain",
    studio: "Studio",
    sunset: "Sunset",
    city: "City",
    night: "Night",
};

function SceneSection() {
    const objects = useScene((s) => s.doc.objects);
    const lights = useScene((s) => s.doc.lights);
    const environment = useScene((s) => s.doc.environment);
    const run = useScene((s) => s.run);
    const snap = useScene((s) => s.snap);
    const setSnap = useScene((s) => s.setSnap);
    const units = useSettings((s) => s.units);
    const unit = UNIT_SCALE[units];
    return (
        <>
            <div>
                <SectionTitle>Objects</SectionTitle>
                {objects.length + lights.length > 0 ? (
                    <ObjectList onKeyboardPick={() => (focusBack.current = true)} />
                ) : (
                    <Muted>Nothing here yet. Add a shape from the toolbar, or ask the assistant.</Muted>
                )}
            </div>
            <div>
                <SectionTitle id="scene-lighting">Lighting</SectionTitle>
                <Select
                    aria-labelledby="scene-lighting"
                    value={environment}
                    onChange={(e) => run({ type: "environment", preset: e.target.value as Environment })}
                    title="The surroundings that shiny surfaces and glass reflect"
                >
                    {ENVIRONMENTS.map((env) => (
                        <option key={env} value={env}>
                            {ENVIRONMENT_LABELS[env]}
                        </option>
                    ))}
                </Select>
            </div>
            <div>
                <HeadRow>
                    <SectionTitle id="scene-snapping">Snapping</SectionTitle>
                    <Segmented role="radiogroup" aria-labelledby="scene-snapping">
                        <Segment type="button" role="radio" aria-checked={!snap.enabled} $active={!snap.enabled} onClick={() => setSnap({ enabled: false })}>
                            Off
                        </Segment>
                        <Segment type="button" role="radio" aria-checked={snap.enabled} $active={snap.enabled} onClick={() => setSnap({ enabled: true })}>
                            On
                        </Segment>
                    </Segmented>
                </HeadRow>
                {snap.enabled && (
                    <Grid>
                        <Sub>
                            Move ({units})
                            <NumberInput value={snap.translate * unit} step={0.1 * unit} min={0.001 * unit} onChange={(v) => setSnap({ translate: v / unit })} />
                        </Sub>
                        <Sub>
                            Rotate (°)
                            <NumberInput value={snap.rotate * DEG} step={1} min={1} onChange={(v) => setSnap({ rotate: v / DEG })} />
                        </Sub>
                        <Sub>
                            Stretch
                            <NumberInput value={snap.scale} step={0.05} min={0.01} onChange={(scale) => setSnap({ scale })} />
                        </Sub>
                    </Grid>
                )}
            </div>
        </>
    );
}

function ShapeDetails({ selected }: { selected: SceneObject }) {
    const pose = useTimeline((s) => s.poses.get(selected.id));
    const time = useTimeline((s) => s.time);
    const environment = useScene((s) => s.doc.environment);
    const run = useScene((s) => s.run);
    const endCoalesce = useScene((s) => s.endCoalesce);
    const snap = useScene((s) => s.snap);
    const mode = useScene((s) => s.mode);
    const units = useSettings((s) => s.units);
    const angleUnit = useSettings((s) => s.angleUnit);
    const unit = UNIT_SCALE[units];
    const angle = angleUnit === "deg" ? DEG : 1;
    const m = selected.material;
    const glow = m.emissiveIntensity ?? 0;

    const edit = (key: string, cmd: Command) => run(cmd, { coalesce: `${key}:${selected.id}` });
    const material = (key: string, fields: MaterialFields) => edit(key, { type: "material", target: selected.id, ...fields });

    return (
        <>
            <div>
                <NameField id={selected.id} name={selected.name}>
                    <HoleToggle objects={[selected]} />
                </NameField>
                {selected.group && <Muted style={{ marginTop: 6 }}>In group “{selected.group}”.{touchOnly() ? "" : " Alt-click picks one part."}</Muted>}
                {pose && <Muted style={{ marginTop: 6 }}>Animated. Moving it adds a keyframe at {time.toFixed(1)}s.</Muted>}
            </div>
            <ObjectActions
                editing={{ on: mode === "edit", toggle: () => (mode === "edit" ? stopEditPoints() : startEditPoints(selected.id)) }}
                onDuplicate={() => run({ type: "duplicate", target: selected.id })}
                onDelete={() => run({ type: "remove", target: selected.id })}
            />
            {mode === "edit" && <Muted>{touchOnly() ? "Tap a point to move it." : "Click a point to move it. Shift-click to select more."}</Muted>}
            <ShapeSection object={selected} />
            <div>
                <FieldLabel>Color and material</FieldLabel>
                <ColorPicker value={m.color} onChange={(color) => material("color", { color })} onCommit={endCoalesce} />
                <Tiles>
                    {MATERIAL_PRESETS.map((p) => (
                        <Tile
                            key={p.name}
                            type="button"
                            aria-label={p.name}
                            aria-pressed={looksLike(m, p.material)}
                            $swatch={p.swatch ?? m.color}
                            onClick={() =>
                                run([
                                    { type: "material", target: selected.id, ...p.material },
                                    // Metal mirrors its surroundings, and plain lights leave
                                    // nothing to mirror, so it would render black.
                                    ...(p.material.metalness && environment === "none" ? [{ type: "environment", preset: "studio" } as const] : []),
                                ])
                            }
                        >
                            <span />
                            {p.name}
                        </Tile>
                    ))}
                </Tiles>
            </div>
            <More id="transform" title="Position and rotation">
                <ArrangeSection canAlign={false} />
                <div>
                    <FieldLabel>Position ({units})</FieldLabel>
                    <VectorField
                        label="Position"
                        value={pose?.position ?? selected.position}
                        scale={unit}
                        step={(snap.enabled ? snap.translate : 0.1) * unit}
                        onCommit={endCoalesce}
                        onChange={(position) => edit("position", transformCommand(selected.id, { position }))}
                    />
                </div>
                <div>
                    <FieldLabel>Rotation ({angleUnit === "deg" ? "degrees" : "radians"})</FieldLabel>
                    <VectorField
                        label="Rotation"
                        value={pose?.rotation ?? selected.rotation}
                        scale={angle}
                        step={snap.enabled ? round(snap.rotate * angle) : angleUnit === "deg" ? 1 : 0.05}
                        onCommit={endCoalesce}
                        onChange={(rotation) => edit("rotation", transformCommand(selected.id, { rotation }))}
                    />
                </div>
                <div>
                    <FieldLabel>Stretch</FieldLabel>
                    <VectorField
                        label="Stretch"
                        value={pose?.scale ?? selected.scale}
                        step={snap.enabled ? snap.scale : 0.1}
                        onCommit={endCoalesce}
                        onChange={(scale) => edit("scale", transformCommand(selected.id, { scale }))}
                    />
                </div>
            </More>
            <More id="material" title="Material details">
                <div>
                    <Slider
                        label="See-through"
                        value={round(1 - m.opacity)}
                        onCommit={endCoalesce}
                        onChange={(v) => material("opacity", { opacity: round(1 - v) })}
                    />
                    <Slider label="Metal" value={m.metalness} onCommit={endCoalesce} onChange={(metalness) => material("metalness", { metalness })} />
                    <Slider
                        label="Matte"
                        title="Low is shiny, high is matte"
                        value={m.roughness}
                        onCommit={endCoalesce}
                        onChange={(roughness) => material("roughness", { roughness })}
                    />
                    <Slider
                        label="Glass"
                        value={m.transmission ?? 0}
                        onCommit={endCoalesce}
                        onChange={(transmission) => material("glass", { transmission })}
                    />
                    <Slider
                        label="Glow"
                        value={glow}
                        max={10}
                        step={0.25}
                        format={(v) => v.toFixed(1)}
                        onCommit={endCoalesce}
                        onChange={(emissiveIntensity) => material("glow", { emissiveIntensity })}
                    />
                </div>
                {glow > 0 && (
                    <div>
                        <FieldLabel>Glow color</FieldLabel>
                        <ColorPicker label="Glow color" value={m.emissive ?? m.color} onChange={(emissive) => material("emissive", { emissive })} onCommit={endCoalesce} />
                    </div>
                )}
            </More>
        </>
    );
}

// Set when a row of the object list is chosen with the keyboard: the list goes
// away, so focus moves to the back link instead of getting lost.
const focusBack = { current: false };

export function Inspector() {
    const show = useInspectorVisible();
    const compact = useCompact();
    const place = useDockPanel<HTMLDivElement>("inspector");
    const selected = useScene(selectSelected);
    const selectedLight = useScene(selectSelectedLight);
    const selectedObjects = useScene(useShallow(selectSelectedObjects));
    const multi = selectedObjects.length > 1;
    const groups = [...new Set(selectedObjects.flatMap((o) => (o.group ? [o.group] : [])))];
    const select = useScene((s) => s.select);
    const picked = selected || selectedLight || multi;
    const kind = multi ? null : selected ? kindOf(selected) : selectedLight ? LIGHT_KIND[selectedLight.type] : null;

    return (
        <AnimatePresence>
            {show && (
                <Root key="panel" ref={place.ref} style={place.style} {...place.panel} {...slide(compact ? "bottom" : "left")}>
                    <PanelHeader {...place.handle}>
                        <PanelTitle>Details</PanelTitle>
                        <DockToggle id="inspector" />
                        <IconButton title="Close" onClick={toggleInspector}>
                            <X size={16} />
                        </IconButton>
                    </PanelHeader>
                    <Body>
                        {picked && (
                            <PickRow>
                                <TextButton
                                    type="button"
                                    ref={(el) => {
                                        if (el && focusBack.current) {
                                            focusBack.current = false;
                                            el.focus();
                                        }
                                    }}
                                    onClick={() => select(null)}
                                    title="Back to the list of everything in the scene"
                                >
                                    <CaretLeft size={14} weight="bold" />
                                    All objects
                                </TextButton>
                                {kind && <span>{kind}</span>}
                            </PickRow>
                        )}

                        {!picked && <SceneSection />}

                        {selectedLight && <LightSection light={selectedLight} />}

                        {multi && <SelectionSection objects={selectedObjects} groups={groups} />}

                        {selected && !multi && <ShapeDetails selected={selected} />}
                    </Body>
                </Root>
            )}
        </AnimatePresence>
    );
}

export default Inspector;
