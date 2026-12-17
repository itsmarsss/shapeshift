import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { COMPACT, useCompact } from "../ui/compact";
import { pulse } from "../ui/keyframes";
import { useTools, type Tool } from "../viewport/tools";
import { lightSpot } from "../viewport/frame";
import { useRailPopup } from "../ui/railPopup";
import { useSettings } from "../settings/store";
import { formatLength } from "../ui/units";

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

    // Still being drawn: a slow fade, so it reads as loading, not broken.
    &:is(span) {
        @media (prefers-reduced-motion: no-preference) {
            animation: ${pulse} 1.2s ease-in-out infinite;
        }
    }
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

    @media (hover: hover) {
        &:hover {
            background: var(--surface-hover);
            color: var(--text);
        }
    }
`;


const PINNED: Primitive[] = ["box", "sphere", "cylinder"];

// What an add button's tip says, with its key when it has one (1 to 6).
function addTip(primitive: Primitive) {
    const key = PRIMITIVES.indexOf(primitive);
    return `Puts this shape in the middle of the floor. Drag it to move it.${key >= 0 && key < 6 ? ` Or press ${key + 1}.` : ""}`;
}

const LIGHTS: { light: LightType; label: string; name: string; tip: string; Icon: typeof Cube }[] = [
    { light: "point", label: "Add a bulb", name: "Bulb", tip: "A bulb that lights everything around it", Icon: Lightbulb },
    { light: "spot", label: "Add a spotlight", name: "Spotlight", tip: "A beam that lights one area, like a torch", Icon: Flashlight },
    { light: "directional", label: "Add a sun", name: "Sun", tip: "Even light from far away, with sharp shadows", Icon: Sun },
];

// The precise arrows, for one axis at a time. Day to day the handles on the
// selection do it: drag it to move, the boxes to resize, the knob to turn and
// the arrow to lift.
const TOOLS: { mode: TransformMode; label: string; name: string; Icon: typeof Cube }[] = [
    { mode: "translate", label: "Move along one axis (W)", name: "Move", Icon: ArrowsOutCardinal },
    { mode: "rotate", label: "Turn around one axis (E)", name: "Turn", Icon: ArrowsClockwise },
    { mode: "scale", label: "Stretch along one axis (R)", name: "Stretch", Icon: ArrowsOut },
];

const VIEW_TOOLS: { tool: Tool; label: string; name: string; tip: string; Icon: typeof Cube }[] = [
    { tool: "workplane", label: "Workplane: build on any face", name: "Workplane", tip: "Click a face, and new shapes and drags follow that surface", Icon: GridFour },
    { tool: "ruler", label: "Ruler: measure between two points", name: "Ruler", tip: "Click two points to measure the distance between them", Icon: Ruler },
];

// A card of choices beside the button that opened it (above it on phones).
// Opened from the keyboard, focus goes to the first choice; closed from the
// keyboard, it goes back to the button.
function RailPopup({ anchor, label, onClose, children }: { anchor: HTMLElement; label: string; onClose: () => void; children: React.ReactNode }) {
    const ref = useRef<HTMLDivElement>(null);
    const close = useRef(onClose);
    useEffect(() => {
        close.current = onClose;
    });
    const rect = anchor.getBoundingClientRect();
    useEffect(() => {
        const box = ref.current;
        const onClose = () => close.current();
        // A button pressed with the keyboard was left focused, and a click with
        // the mouse wasn't (the rail lets go of it).
        if (document.activeElement === anchor) box?.querySelector<HTMLElement>("[data-choice]")?.focus();
        // Before closing from the keyboard, focus goes back to the button.
        const back = () => {
            const focus = document.activeElement;
            if (focus instanceof HTMLElement && box?.contains(focus) && focus.matches(":focus-visible")) anchor.focus();
        };
        const away = (e: PointerEvent) => {
            if (!box?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
        };
        // Caught on the way in, so Escape doesn't also clear the selection.
        const key = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            back();
            onClose();
        };
        const chose = (e: MouseEvent) => {
            if ((e.target as Element).closest("[data-choice]")) back();
        };
        window.addEventListener("pointerdown", away);
        window.addEventListener("keydown", key, true);
        box?.addEventListener("click", chose, true);
        return () => {
            window.removeEventListener("pointerdown", away);
            window.removeEventListener("keydown", key, true);
            box?.removeEventListener("click", chose, true);
        };
    }, [anchor]);
    const compact = window.matchMedia(COMPACT).matches;
    const style = compact ? { left: 12, bottom: window.innerHeight - rect.top + 8 } : { left: rect.right + 8, top: Math.max(56, Math.min(rect.top - 4, window.innerHeight - 360)) };
    return createPortal(
        <Picker ref={ref} role="dialog" aria-label={label} data-popover style={style}>
            {children}
        </Picker>,
        document.body
    );
}

// A new light lands in view, above the scene, rather than at a fixed spot
// that may be off-screen.
function addLight(light: LightType) {
    useScene.getState().run({ type: "addLight", light, ...lightSpot() });
}

function LightPicker({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
    return (
        <RailPopup anchor={anchor} label="Lights" onClose={onClose}>
            {LIGHTS.map(({ light, label, name, tip, Icon }) => (
                <Tile
                    key={light}
                    data-choice
                    title={label}
                    data-tip={tip}
                    onClick={() => {
                        addLight(light);
                        onClose();
                    }}
                >
                    <Icon size={22} />
                    {name}
                </Tile>
            ))}
        </RailPopup>
    );
}

function ShapePicker({ anchor, onClose }: { anchor: HTMLElement; onClose: () => void }) {
    const [tab, setTab] = useState<"shapes" | "objects">("shapes");
    // Drawn once, the first time the Objects tab opens.
    const previews = useMemo(() => (tab === "objects" ? LIBRARY.map(libraryPreview) : []), [tab]);
    const pictures = useThumbnails(previews, 112, 84);
    return (
        <RailPopup anchor={anchor} label="Shapes" onClose={onClose}>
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
                        data-choice
                        title={`Add a ${item.name.toLowerCase()}`}
                        data-tip="Puts this ready-made object in the scene, as one group you can move"
                        onClick={() => {
                            insertLibraryItem(item);
                            onClose();
                        }}
                    >
                        {pictures[i] ? <Thumb src={pictures[i]!} alt="" /> : <Thumb as="span" />}
                        {item.name}
                    </Tile>
                ))}
            {/* The keys for the first six are in each one's tip, not on the tile. */}
            {tab === "shapes" &&
                PRIMITIVES.map((primitive) => {
                    const Icon = SHAPE_ICONS[primitive];
                    return (
                        <Tile
                            key={primitive}
                            data-choice
                            title={`Add ${SHAPE_LABELS[primitive].toLowerCase()}`}
                            data-tip={addTip(primitive)}
                            onClick={() => {
                                addShape(primitive);
                                onClose();
                            }}
                        >
                            <Icon size={22} />
                            {SHAPE_LABELS[primitive]}
                        </Tile>
                    );
                })}
        </RailPopup>
    );
}

export function Toolbar() {
    const snapOn = useScene((s) => s.snap.enabled);
    const snapStep = useScene((s) => s.snap.translate);
    const units = useSettings((s) => s.units);
    const mode = useScene((s) => s.mode);
    const transformMode = useScene((s) => s.transformMode);
    const setTransformMode = useScene((s) => s.setTransformMode);
    const tool = useTools((s) => s.tool);
    const setTool = useTools((s) => s.setTool);
    const workplane = useTools((s) => s.workplane);
    const setWorkplane = useTools((s) => s.setWorkplane);
    const [picker, setPicker] = useState<HTMLElement | null>(null);
    const [lights, setLights] = useState<HTMLElement | null>(null);
    const closePicker = useCallback(() => setPicker(null), []);
    const closeLights = useCallback(() => setLights(null), []);
    const compact = useCompact();
    // The start card steps aside while one of these is open (the light
    // picker only exists on phones, and nothing shows in Preview).
    const popupOpen = mode !== "render" && (!!picker || (compact && !!lights));
    useEffect(() => {
        useRailPopup.setState({ open: popupOpen });
    }, [popupOpen]);
    useEffect(() => () => useRailPopup.setState({ open: false }), []);
    const rail = useRef<HTMLDivElement>(null);
    useScrollEdges(rail, `${mode}-${compact}`);

    if (mode === "render") return null;

    return (
        // Tips go to the right of the rail down the left edge, so they don't
        // cover the next button. On phones the rail is a row along the bottom.
        <Rail ref={rail} data-tip-side={compact ? undefined : "right"}>
            <Group>
                {PINNED.map((primitive) => {
                    const Icon = SHAPE_ICONS[primitive];
                    return (
                        <RailButton key={primitive} title={`Add ${primitive}`} data-tip={addTip(primitive)} onClick={() => addShape(primitive)}>
                            <Icon size={20} />
                            <span>{primitive[0].toUpperCase() + primitive.slice(1)}</span>
                        </RailButton>
                    );
                })}
                <RailButton $active={!!picker} title="All shapes" aria-expanded={!!picker} onClick={(e) => setPicker(picker ? null : e.currentTarget)}>
                    <DotsNine size={20} />
                    <span>More</span>
                </RailButton>
                {picker && <ShapePicker anchor={picker} onClose={closePicker} />}
            </Group>
            <Group>
                {/* On phones the three lights share one button, to leave room
                    for Snap and the Ruler. */}
                {compact ? (
                    <>
                        <RailButton $active={!!lights} title="Add a light" aria-expanded={!!lights} onClick={(e) => setLights(lights ? null : e.currentTarget)}>
                            <Lightbulb size={20} />
                            <span>Light</span>
                        </RailButton>
                        {lights && <LightPicker anchor={lights} onClose={closeLights} />}
                    </>
                ) : (
                    LIGHTS.map(({ light, label, name, tip, Icon }) => (
                        <RailButton key={light} title={label} data-tip={tip} onClick={() => addLight(light)}>
                            <Icon size={20} />
                            <span>{name}</span>
                        </RailButton>
                    ))
                )}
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
                        title={snapOn ? `Snapping on: moves in ${formatLength(snapStep, units)} steps. Click to turn off` : "Snap to steps while moving"}
                        data-tip="Moves, turns and resizes in even steps, so things line up"
                        onClick={() => useScene.getState().setSnap({ enabled: !snapOn })}
                    >
                        <Magnet size={20} />
                        <span>Snap</span>
                    </RailButton>
                </Group>
            )}
            <Group>
                {VIEW_TOOLS.map(({ tool: t, label, name, tip, Icon }) => (
                    <RailButton key={t} $active={tool === t} title={label} data-tip={tip} aria-pressed={tool === t} onClick={() => setTool(tool === t ? "select" : t)}>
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
