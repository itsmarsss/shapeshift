import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styled from "styled-components";
import {
    ArrowCounterClockwise,
    ArrowsClockwise,
    ArrowsOut,
    ArrowsOutCardinal,
    CrosshairSimple,
    Magnet,
    Cube,
    DotsNine,
    Flashlight,
    GridFour,
    Lightbulb,
    Ruler,
    Sun,
} from "@phosphor-icons/react";
import { SHAPE_ICONS } from "./shapeIcons";
import { useScene, type TransformMode } from "../scene/store";
import { SHAPE_LABELS } from "../scene/commands";
import { addShape } from "../scene/selection";
import { insertLibraryItem, libraryPreview, LIBRARY } from "../scene/library";
import { useThumbnails } from "../scene/useThumbnails";
import { PRIMITIVES, type LightType, type Primitive } from "@shapeshift/shared/scene/schema";
import { dropFocusAfterPress, fadeEdges, IconButton } from "./ui";
import { useScrollEdges } from "../ui/hooks";
import { COMPACT } from "../ui/compact";
import { useTools, type Tool } from "../viewport/tools";

const Rail = styled.div`
    position: absolute;
    top: calc(var(--topbar) + var(--gap));
    left: var(--gap);
    display: flex;
    flex-direction: column;
    gap: 8px;
    z-index: 20;
    // Scrolls when the view is short (as with panels docked along the bottom).
    // The padding keeps the groups' shadows from being cut off.
    max-height: calc(100% - var(--topbar) - var(--bottom-offset, 0px));
    overflow-y: auto;
    scrollbar-width: none;
    padding: 12px;
    margin: -12px;
    // The padding is only there for the shadows: presses on it reach the view.
    && {
        pointer-events: none;
    }
    > * {
        pointer-events: auto;
    }

    @media ${COMPACT} {
        max-height: none;
        overflow-y: visible;
        padding: 0;
        margin: 0;
        top: auto;
        left: var(--gap);
        right: var(--gap);
        bottom: calc(var(--gap) + env(safe-area-inset-bottom, 0px) + var(--bottom-offset, 0px));
        flex-direction: row;
        justify-content: flex-start;
        overflow-x: auto;
        scrollbar-width: none;
        ${fadeEdges}

        > div {
            flex-direction: row;
            flex-shrink: 0;
        }
    }
`;

// A rail button: the icon with its name under it, so nobody has to guess
// what a picture means. Phones keep just the icons, in a row.
const RailButton = styled(IconButton).attrs({ onPointerUp: dropFocusAfterPress })`
    width: 54px;
    height: 46px;
    flex-direction: column;
    gap: 3px;

    span {
        font-size: 10px;
        line-height: 1;
        letter-spacing: 0.01em;
    }
    @media ${COMPACT} {
        width: 40px;
        height: 36px;
        span {
            display: none;
        }
    }
`;

const Group = styled.div`
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
`;

const Picker = styled.div`
    position: fixed;
    display: grid;
    grid-template-columns: repeat(3, 84px);
    gap: 2px;
    padding: 6px;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
    z-index: 70;
`;

// Shapes | Objects, across the top of the picker.
const Tabs = styled.div`
    grid-column: 1 / -1;
    display: flex;
    gap: 2px;
    padding: 2px;
    margin-bottom: 4px;
    border-radius: var(--radius);
    background: var(--bg);

    button {
        flex: 1;
        height: 26px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--text-muted);
        font-size: 12px;
        font-weight: 500;
    }
    button[aria-selected="true"] {
        background: var(--surface-raised);
        color: var(--text);
    }
`;

const Thumb = styled.img`
    width: 56px;
    height: 42px;
    object-fit: cover;
    border-radius: 6px;
    background: var(--surface-raised);
`;

const Tile = styled.button`
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 10px 4px 8px;
    border: 0;
    border-radius: var(--radius);
    background: transparent;
    color: var(--text-muted);
    font-size: 12px;

    &:hover {
        background: var(--surface-hover);
        color: var(--text);
    }

    kbd {
        position: absolute;
        top: 4px;
        right: 6px;
        font: inherit;
        font-size: 10px;
        color: var(--text-faint);
    }
`;


const PINNED: Primitive[] = ["box", "sphere", "cylinder"];

const LIGHTS: { light: LightType; label: string; name: string; Icon: typeof Cube }[] = [
    { light: "point", label: "Add point light", name: "Lamp", Icon: Lightbulb },
    { light: "spot", label: "Add spot light", name: "Spot", Icon: Flashlight },
    { light: "directional", label: "Add sunlight", name: "Sun", Icon: Sun },
];

// The precise arrows, for one axis at a time. Day to day the handles on the
// selection do it: drag it to move, the boxes to resize, the knob to turn and
// the arrow to lift.
const TOOLS: { mode: TransformMode; label: string; name: string; Icon: typeof Cube }[] = [
    { mode: "translate", label: "Move along one axis (W)", name: "Move", Icon: ArrowsOutCardinal },
    { mode: "rotate", label: "Turn around one axis (E)", name: "Turn", Icon: ArrowsClockwise },
    { mode: "scale", label: "Stretch along one axis (R)", name: "Stretch", Icon: ArrowsOut },
];

const VIEW_TOOLS: { tool: Tool; label: string; name: string; Icon: typeof Cube }[] = [
    { tool: "workplane", label: "Workplane: build on any face", name: "Plane", Icon: GridFour },
    { tool: "ruler", label: "Ruler: measure between two points", name: "Ruler", Icon: Ruler },
];

function ShapePicker({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
    const ref = useRef<HTMLDivElement>(null);
    const [tab, setTab] = useState<"shapes" | "objects">("shapes");
    // Drawn once, the first time the Objects tab opens.
    const previews = useMemo(() => (tab === "objects" ? LIBRARY.map(libraryPreview) : []), [tab]);
    const pictures = useThumbnails(previews, 112, 84);
    const rect = anchor.getBoundingClientRect();
    useEffect(() => {
        const away = (e: PointerEvent) => {
            if (!ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
        };
        // Caught on the way in, so Escape doesn't also clear the selection.
        const key = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            onClose();
        };
        window.addEventListener("pointerdown", away);
        window.addEventListener("keydown", key, true);
        return () => {
            window.removeEventListener("pointerdown", away);
            window.removeEventListener("keydown", key, true);
        };
    }, [anchor, onClose]);
    const compact = window.matchMedia(COMPACT).matches;
    const style = compact ? { left: 12, bottom: window.innerHeight - rect.top + 8 } : { left: rect.right + 8, top: Math.max(56, Math.min(rect.top - 4, window.innerHeight - 360)) };
    return createPortal(
        <Picker ref={ref} role="dialog" aria-label="Shapes" style={style}>
            <Tabs role="tablist">
                <button type="button" role="tab" aria-selected={tab === "shapes"} onClick={() => setTab("shapes")}>
                    Shapes
                </button>
                <button type="button" role="tab" aria-selected={tab === "objects"} onClick={() => setTab("objects")}>
                    Objects
                </button>
            </Tabs>
            {tab === "objects" &&
                LIBRARY.map((item, i) => (
                    <Tile
                        key={item.id}
                        title={`Add a ${item.name.toLowerCase()}`}
                        onClick={() => {
                            insertLibraryItem(item);
                            onClose();
                        }}
                    >
                        {pictures[i] ? <Thumb src={pictures[i]!} alt="" /> : <Thumb as="span" />}
                        {item.name}
                    </Tile>
                ))}
            {tab === "shapes" && PRIMITIVES.map((primitive, i) => {
                const Icon = SHAPE_ICONS[primitive];
                return (
                    <Tile
                        key={primitive}
                        title={`Add ${SHAPE_LABELS[primitive].toLowerCase()}`}
                        onClick={() => {
                            addShape(primitive);
                            onClose();
                        }}
                    >
                        <Icon size={22} />
                        {SHAPE_LABELS[primitive]}
                        {i < 6 && <kbd>{i + 1}</kbd>}
                    </Tile>
                );
            })}
        </Picker>,
        document.body
    );
}

export function Toolbar() {
    const snapOn = useScene((s) => s.snap.enabled);
    const run = useScene((s) => s.run);
    const mode = useScene((s) => s.mode);
    const transformMode = useScene((s) => s.transformMode);
    const setTransformMode = useScene((s) => s.setTransformMode);
    const tool = useTools((s) => s.tool);
    const setTool = useTools((s) => s.setTool);
    const workplane = useTools((s) => s.workplane);
    const setWorkplane = useTools((s) => s.setWorkplane);
    const [picker, setPicker] = useState<HTMLElement | null>(null);
    const rail = useRef<HTMLDivElement>(null);
    useScrollEdges(rail, mode);

    if (mode === "render") return null;

    return (
        <Rail ref={rail}>
            <Group>
                {PINNED.map((primitive) => {
                    const Icon = SHAPE_ICONS[primitive];
                    return (
                        <RailButton key={primitive} title={`Add ${primitive}`} onClick={() => addShape(primitive)}>
                            <Icon size={20} />
                            <span>{primitive[0].toUpperCase() + primitive.slice(1)}</span>
                        </RailButton>
                    );
                })}
                <RailButton $active={!!picker} title="All shapes" aria-expanded={!!picker} onClick={(e) => setPicker(picker ? null : e.currentTarget)}>
                    <DotsNine size={20} />
                    <span>More</span>
                </RailButton>
                {picker && <ShapePicker anchor={picker} onClose={() => setPicker(null)} />}
            </Group>
            <Group>
                {LIGHTS.map(({ light, label, name, Icon }) => (
                    <RailButton key={light} title={label} onClick={() => run({ type: "addLight", light })}>
                        <Icon size={20} />
                        <span>{name}</span>
                    </RailButton>
                ))}
            </Group>
            {mode === "object" && (
                <Group>
                    <RailButton
                        $active={!!transformMode}
                        aria-pressed={!!transformMode}
                        title={transformMode ? "Hide the precise arrows" : "Precise arrows: move, turn or stretch along one axis"}
                        onClick={() => {
                            setTool("select");
                            setTransformMode(transformMode ? null : "translate");
                        }}
                    >
                        <CrosshairSimple size={20} />
                        <span>Precise</span>
                    </RailButton>
                    {transformMode &&
                        TOOLS.map(({ mode: m, label, name, Icon }) => (
                            <RailButton
                                key={m}
                                $active={tool === "select" && transformMode === m}
                                aria-pressed={transformMode === m}
                                title={label}
                                onClick={() => {
                                    setTool("select");
                                    setTransformMode(m);
                                }}
                            >
                                <Icon size={20} />
                                <span>{name}</span>
                            </RailButton>
                        ))}
                    <RailButton
                        $active={snapOn}
                        aria-pressed={snapOn}
                        title={snapOn ? "Snapping on: moves in steps. Click to turn off" : "Snap to steps while moving"}
                        onClick={() => useScene.getState().setSnap({ enabled: !snapOn })}
                    >
                        <Magnet size={20} />
                        <span>Snap</span>
                    </RailButton>
                </Group>
            )}
            <Group>
                {VIEW_TOOLS.map(({ tool: t, label, name, Icon }) => (
                    <RailButton key={t} $active={tool === t} title={label} aria-pressed={tool === t} onClick={() => setTool(tool === t ? "select" : t)}>
                        <Icon size={20} />
                        <span>{name}</span>
                    </RailButton>
                ))}
                {workplane && (
                    <RailButton title="Reset workplane" onClick={() => setWorkplane(null)}>
                        <ArrowCounterClockwise size={20} />
                        <span>Reset</span>
                    </RailButton>
                )}
            </Group>
        </Rail>
    );
}

export default Toolbar;
