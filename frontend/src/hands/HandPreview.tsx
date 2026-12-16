import { COMPACT } from "../ui/compact";
import { Fragment, useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { live, useHands } from "./tracker";
import { TextButton } from "../components/ui";
import { HandDiagnostics } from "./HandDiagnostics";
import { MARGIN } from "./gestures";
import { useDraggable } from "../ui/hooks";
import { useSettings } from "../settings/store";

// Small, beside the toolbar, and it stays put when panels open; drag it
// anywhere by the picture.
const Box = styled.div`
    position: absolute;
    bottom: calc(var(--gap) + 28px + var(--bottom-offset, 0px));
    left: calc(70px + var(--gap));
    width: 176px;
    padding: 4px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    // Above docked and floating panels, so it can't end up hidden behind one
    // after it's dragged.
    z-index: 65;

    @media ${COMPACT} {
        top: calc(var(--topbar) + var(--gap));
        bottom: auto;
        width: 150px;
    }
`;

const Frame = styled.div`
    position: relative;
    aspect-ratio: 16 / 9;
    border-radius: var(--radius);
    overflow: hidden;
    background: var(--bg);

    canvas {
        width: 100%;
        height: 100%;
        display: block;
    }
`;

const Bar = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
    padding: 4px 4px 0;
    font-size: 12px;
    color: var(--text-muted);
    white-space: nowrap;

    .live {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .buttons {
        display: inline-flex;
        gap: 8px;
        flex-shrink: 0;
    }
    .live i {
        flex-shrink: 0;
        width: 6px;
        height: 6px;
        border-radius: 50%;
        background: var(--text-faint);
    }
    .live[data-found="true"] i {
        background: var(--success);
    }
`;

// Opens beside the preview, wide enough to read in a line each.
const Legend = styled.div`
    position: absolute;
    left: calc(100% + 8px);
    bottom: 0;
    // As wide as the longest row, so phrases don't break; narrow screens wrap.
    width: max-content;
    max-width: calc(100vw - 24px);
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 12px;
    padding: 10px 12px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
    @media ${COMPACT} {
        left: 0;
        bottom: auto;
        top: calc(100% + 8px);
    }
    color: var(--text-muted);
    font-size: 12px;

    h3 {
        grid-column: 1 / -1;
        margin: 6px 0 0;
        font-size: 12px;
        font-weight: 600;
        color: var(--text);
    }
    h3:first-child {
        margin-top: 0;
    }
    b {
        color: var(--text);
        font-weight: 500;
    }
`;

// The gestures, grouped, a few words each. Settings has the full guide.
const GESTURES: [string, [string, string][]][] = [
    [
        "One hand",
        [
            ["Pinch empty space", "Look around"],
            ["Pinch a shape", "Move it"],
            ["Pinch and reach", "Push or pull it"],
            ["Pinch a button", "Press it"],
            ["Open palm, held", "Open the menu"],
        ],
    ],
    [
        "Two hands",
        [
            ["Pinch both", "Zoom, pan, turn"],
            ["Hold, pinch other", "Resize or turn it"],
            ["Hold, tap empty space", "Leave a copy"],
            ["Hold, open other palm", "Shape menu"],
        ],
    ],
    [
        "Quick poses",
        [
            ["Thumb to middle", "Talk to the assistant"],
            ["Thumb to ring", "Preview and back"],
            ["Thumb to pinky", "Undo"],
        ],
    ],
];

// Readings is a tool for tuning the tracker, so it only shows with ?debug in
// the address (the editor keeps other parameters when it tidies the address).
const DEBUG = typeof location !== "undefined" && new URLSearchParams(location.search).has("debug");

// What the camera sees right now, so it's clear why nothing responds.
const handsText = (count: number) => (count === 0 ? "Show a hand" : count === 1 ? "Hand found" : "Both hands found");

const BONES = [
    [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

export function HandPreview() {
    const status = useHands((s) => s.status);
    const canvas = useRef<HTMLCanvasElement>(null);
    const found = useRef<HTMLSpanElement>(null);
    const showPreview = useSettings((s) => s.showHandPreview);
    const [showGestures, setShowGestures] = useState(false);
    const [showDiagnostics, setShowDiagnostics] = useState(false);
    const drag = useDraggable<HTMLDivElement>("hand-preview");

    useEffect(() => {
        let raf = 0;
        const tick = () => {
            raf = requestAnimationFrame(tick);
            // Written straight to the page, so it doesn't re-render every frame.
            const label = found.current;
            const text = label?.querySelector("span");
            if (label && text) {
                const next = handsText(live.hands.length);
                if (text.textContent !== next) {
                    text.textContent = next;
                    label.dataset.found = String(live.hands.length > 0);
                }
            }
            const c = canvas.current;
            const ctx = c?.getContext("2d");
            if (!c || !ctx) return;
            c.width = 424;
            c.height = 238;
            ctx.save();
            ctx.translate(c.width, 0);
            ctx.scale(-1, 1);
            if (live.video) ctx.drawImage(live.video, 0, 0, c.width, c.height);
            ctx.strokeStyle = "rgba(236, 236, 238, 0.7)";
            ctx.lineWidth = 2;
            for (const hand of useSettings.getState().showSkeleton ? live.frames : []) {
                const l = hand.landmarks;
                ctx.beginPath();
                for (const [a, b] of BONES) {
                    ctx.moveTo(l[a * 3] * c.width, l[a * 3 + 1] * c.height);
                    ctx.lineTo(l[b * 3] * c.width, l[b * 3 + 1] * c.height);
                }
                ctx.stroke();
            }
            // Where the cursor is read from: a ring on the cursor's spot, a dot
            // on the fingertips. They part while pinching, on purpose: the
            // cursor is anchored on the knuckle so closing the fingers doesn't move it.
            for (const h of live.hands) {
                const cx = (1 - (h.x * (1 - 2 * MARGIN) + MARGIN)) * c.width;
                const cy = (h.y * (1 - 2 * MARGIN) + MARGIN) * c.height;
                ctx.strokeStyle = h.pinching ? "#4f7bff" : "rgba(255,255,255,0.9)";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(cx, cy, 7, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.restore();
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, []);

    // Starting and errors show on the startup card instead. With the camera
    // picture turned off in Settings the bar stays, so the gestures can still
    // be opened and it still says whether a hand is seen.
    if (status !== "running") return null;

    return (
        <Box ref={drag.ref} style={{ ...drag.style, ...(DEBUG && showDiagnostics ? { width: 340 } : {}) }}>
            {showPreview && (
                <Frame {...drag.handle} title="Drag to move">
                    <canvas ref={canvas} />
                </Frame>
            )}
            <Bar>
                <span className="live" ref={found} data-found="false">
                    <i />
                    <span>{handsText(0)}</span>
                </span>
                <span className="buttons">
                    {DEBUG && (
                        <TextButton aria-expanded={showDiagnostics} onClick={() => setShowDiagnostics(!showDiagnostics)}>
                            Readings
                        </TextButton>
                    )}
                    <TextButton aria-expanded={showGestures} onClick={() => setShowGestures(!showGestures)}>
                        Gestures
                    </TextButton>
                </span>
            </Bar>
            {DEBUG && showDiagnostics && <HandDiagnostics />}
            {showGestures && (
                <Legend>
                    {GESTURES.map(([group, rows]) => (
                        <Fragment key={group}>
                            <h3>{group}</h3>
                            {rows.map(([gesture, does]) => (
                                <Fragment key={gesture}>
                                    <b>{gesture}</b>
                                    <span>{does}</span>
                                </Fragment>
                            ))}
                        </Fragment>
                    ))}
                </Legend>
            )}
        </Box>
    );
}
