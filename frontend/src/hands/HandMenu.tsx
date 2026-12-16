import { useEffect, useRef, type ComponentType } from "react";
import styled, { keyframes } from "styled-components";
import { ArrowUUpLeft, Copy, CornersOut, Cube, Cylinder, Globe, Microphone, Selection, Trash, type Icon } from "@phosphor-icons/react";
import type { Primitive } from "@shapeshift/shared/scene/schema";
import { ConeIcon, TorusIcon } from "../components/icons";
import { useScene } from "../scene/store";
import { restingAt } from "../scene/commands";
import { duplicateSelection, nextShapeColor, removeSelection } from "../scene/selection";
import { floorPointAt, frameSelection, windowToView } from "../viewport/frame";
import { toggleVoice } from "../ui/voice";
import { PalmTracker } from "./palm";
import { useHandMenu } from "./menu";
import { live, useHands } from "./tracker";

type Item = { label: string; Icon: Icon | typeof ConeIcon | ComponentType<{ size?: number }>; act: (at: { x: number; y: number }) => void; needsSelection?: boolean };

function addShape(primitive: Primitive) {
    return ({ x, y }: { x: number; y: number }) => {
        const floor = floorPointAt(...windowToView(x, y));
        const { run, doc } = useScene.getState();
        run({ type: "add", primitive, color: nextShapeColor(), ...(floor ? { position: restingAt(doc, primitive, floor[0], floor[1]) } : {}) });
    };
}

const ITEMS: Item[] = [
    { label: "Box", Icon: Cube, act: addShape("box") },
    { label: "Sphere", Icon: Globe, act: addShape("sphere") },
    { label: "Cylinder", Icon: Cylinder, act: addShape("cylinder") },
    { label: "Cone", Icon: ConeIcon, act: addShape("cone") },
    { label: "Ring", Icon: TorusIcon, act: addShape("torus") },
    { label: "Duplicate", Icon: Copy, act: duplicateSelection, needsSelection: true },
    { label: "Delete", Icon: Trash, act: removeSelection, needsSelection: true },
    { label: "Undo", Icon: ArrowUUpLeft, act: () => useScene.getState().undo() },
    { label: "Fit view", Icon: CornersOut, act: frameSelection },
    { label: "Talk", Icon: Microphone, act: toggleVoice },
];

// A dot of colour, for the colour choices.
const swatch = (color: string) =>
    function Swatch({ size = 22 }: { size?: number }) {
        return <span style={{ width: size, height: size, borderRadius: "50%", background: color, border: "2px solid rgba(255, 255, 255, 0.8)", display: "block" }} />;
    };

const paint = (color: string) => () => {
    const s = useScene.getState();
    s.run(s.selectedIds.map((target) => ({ type: "material" as const, target, color })));
};

function toggleHole() {
    const s = useScene.getState();
    const hole = !s.doc.objects.find((o) => o.id === s.selectedId)?.hole;
    s.run(s.selectedIds.map((target) => ({ type: "hole" as const, target, hole })));
}

// The palm menu when the other hand is holding a shape: things to do to it.
const SHAPE_ITEMS: Item[] = [
    ...(
        [
            ["Red", "#e5484d"],
            ["Blue", "#4f7bff"],
            ["Green", "#22c55e"],
            ["Yellow", "#f5c542"],
            ["White", "#f4f5f7"],
        ] as const
    ).map(([label, color]): Item => ({ label, Icon: swatch(color), act: paint(color), needsSelection: true })),
    { label: "Duplicate", Icon: Copy, act: duplicateSelection, needsSelection: true },
    { label: "Hole", Icon: Selection, act: toggleHole, needsSelection: true },
    { label: "Delete", Icon: Trash, act: removeSelection, needsSelection: true },
];

// Wide enough that the choices around the ring sit well apart, so a shaky
// hand doesn't land on the one next to it. Ten at most on a ring. A small
// screen gets a smaller ring, so all of it fits.
const MAX_RADIUS = 156;
const MIN_RADIUS = 96;
const radiusFor = (width: number, height: number) => Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, (Math.min(width, height) - 120) / 2));
// Room kept between the ring's middle and an edge: the ring, half a choice and
// a little margin. A share of the window comes back.
const clampCenter = (at: number, size: number, radius: number) => {
    const room = radius + 44;
    return size <= room * 2 ? 0.5 : Math.min(Math.max(at * size, room), size - room) / size;
};
const HIT = 44;
// Moving the hand this far past the ring, losing it, or waiting closes the menu.
const LEAVE_PAST = 110;
const LOST_MS = 500;
const IDLE_MS = 6000;

const grow = keyframes`
    from { opacity: 0; transform: translate(-50%, -50%) scale(0.85); }
    to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
`;

const Ring = styled.div`
    position: absolute;
    transform: translate(-50%, -50%);
    pointer-events: none;
    z-index: 70;
    animation: ${grow} 0.16s ease-out;
`;

const Hint = styled.div`
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    padding: 6px 10px;
    border-radius: 999px;
    background: var(--surface);
    border: 1px solid var(--border);
    color: var(--text-muted);
    font-size: 11px;
    white-space: nowrap;
`;

const Option = styled.div<{ $hover: boolean; $off: boolean }>`
    position: absolute;
    width: 64px;
    height: 64px;
    margin: -32px 0 0 -32px;
    border-radius: 50%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    background: ${(p) => (p.$hover ? "var(--accent-fill)" : "var(--surface)")};
    color: ${(p) => (p.$hover ? "var(--accent-text)" : "var(--text)")};
    border: 1px solid ${(p) => (p.$hover ? "var(--accent-fill)" : "var(--border-strong)")};
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
    // Choices that need a selected shape fade until there is one.
    opacity: ${(p) => (p.$off ? 0.4 : 1)};
    transform: scale(${(p) => (p.$hover ? 1.12 : 1)});
    transition: transform 0.1s ease, background 0.1s ease;
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
`;

// The hand menu: hold an open palm and a ring of choices appears around the
// hand. Move to one and pinch to pick it; pinch on nothing, move away or wait
// to close it. New shapes land on the floor where the palm was.
export function HandMenu() {
    const status = useHands((s) => s.status);
    const open = useHandMenu((s) => s.open);
    const hover = useHandMenu((s) => s.hover);
    const hasSelection = useScene((s) => s.selectedIds.length > 0);
    const layer = useRef<HTMLDivElement>(null);
    // The layer covers the whole window, so the window's size is the layer's.
    const radius = radiusFor(window.innerWidth, window.innerHeight);

    useEffect(() => {
        if (status !== "running") return;
        const palms = new PalmTracker();
        let lastFrames = live.frames;
        let lostSince: number | null = null;
        let openedAt = 0;
        let raf = 0;
        const close = () => useHandMenu.setState({ open: null, hover: null });
        const tick = () => {
            raf = requestAnimationFrame(tick);
            if (live.frames === lastFrames) return;
            lastFrames = live.frames;
            const now = performance.now();
            const rect = layer.current?.getBoundingClientRect();
            if (!rect) return;
            const menu = useHandMenu.getState();
            const opened = palms.update(live.frames, now);

            if (!menu.open) {
                const hand = opened && live.hands.find((h) => h.handedness === opened);
                if (hand) {
                    openedAt = now;
                    lostSince = null;
                    // The other hand holding a shape makes it that shape's menu.
                    const forShape = live.hands.some((h) => h.handedness !== hand.handedness && h.pinching) && useScene.getState().selectedIds.length > 0;
                    // Near an edge the ring moves in so every choice stays on screen.
                    const radius = radiusFor(rect.width, rect.height);
                    const x = clampCenter(hand.x, rect.width, radius);
                    const y = clampCenter(hand.y, rect.height, radius);
                    useHandMenu.setState({ open: { handedness: hand.handedness, x, y, palm: { x: hand.x, y: hand.y }, pinchId: hand.pinchId, forShape }, hover: null });
                }
                return;
            }

            const hand = live.hands.find((h) => h.handedness === menu.open!.handedness);
            if (!hand) {
                lostSince ??= now;
                if (now - lostSince > LOST_MS) close();
                return;
            }
            lostSince = null;
            const dx = (hand.x - menu.open.x) * rect.width;
            const dy = (hand.y - menu.open.y) * rect.height;
            const radius = radiusFor(rect.width, rect.height);
            if (Math.hypot(dx, dy) > radius + LEAVE_PAST || now - openedAt > IDLE_MS) return close();

            const items = menu.open.forShape ? SHAPE_ITEMS : ITEMS;
            let near: number | null = null;
            items.forEach((_, i) => {
                const a = (i / items.length) * Math.PI * 2 - Math.PI / 2;
                if (Math.hypot(dx - Math.cos(a) * radius, dy - Math.sin(a) * radius) < HIT) near = i;
            });
            if (near !== menu.hover) useHandMenu.setState({ hover: near });

            // A new pinch picks what the hand is over, or closes the menu.
            if (hand.pinching && hand.pinchId !== menu.open.pinchId) {
                const item = near === null ? null : items[near];
                const at = menu.open.palm;
                close();
                useHandMenu.setState({ spent: { handedness: hand.handedness, pinchId: hand.pinchId } });
                if (item && !(item.needsSelection && !useScene.getState().selectedIds.length)) item.act(at);
            }
        };
        raf = requestAnimationFrame(tick);
        return () => {
            cancelAnimationFrame(raf);
            close();
        };
    }, [status]);

    return (
        // Over the whole window, like the hand cursors: hand positions are
        // shares of the window, not of the view between the docked panels.
        <div ref={layer} style={{ position: "fixed", inset: 0, pointerEvents: "none" }}>
            {open && (
                <Ring role="menu" aria-label="Hand menu" style={{ left: `${open.x * 100}%`, top: `${open.y * 100}%`, width: radius * 2 + 80, height: radius * 2 + 80 }}>
                    <Hint>{open.forShape ? "Pinch to change it" : "Pinch to choose"}</Hint>
                    {(open.forShape ? SHAPE_ITEMS : ITEMS).map((item, i, items) => {
                        const a = (i / items.length) * Math.PI * 2 - Math.PI / 2;
                        const off = Boolean(item.needsSelection && !hasSelection);
                        return (
                            <Option
                                key={item.label}
                                role="menuitem"
                                aria-disabled={off}
                                $hover={hover === i && !off}
                                $off={off}
                                style={{ left: `calc(50% + ${Math.cos(a) * radius}px)`, top: `calc(50% + ${Math.sin(a) * radius}px)` }}
                            >
                                <item.Icon size={22} />
                                {item.label}
                            </Option>
                        );
                    })}
                </Ring>
            )}
        </div>
    );
}
