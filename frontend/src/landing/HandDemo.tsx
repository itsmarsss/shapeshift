import { lazy, Suspense, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { spin } from "../ui/keyframes";
import { touchOnly } from "../ui/touch";
import styled from "styled-components";
import { ArrowRight, ArrowsIn, ArrowsOut, Camera, CameraSlash, CircleNotch, ShieldCheck } from "@phosphor-icons/react";
import { live, useHands, warmUpHands } from "../hands/tracker";
import type { DemoStatus } from "./HandDemoScene";
import { useReducedMotion } from "./motion";

const HandDemoScene = lazy(() => import("./HandDemoScene"));

const LABEL: Record<DemoStatus["state"], string> = {
    none: "Hold a hand up to the camera",
    idle: "Point the ring at a shape",
    near: "Pinch to grab it",
    holding: "Move it, reach in or pull back · open your fingers to drop",
    orbit: "Turning the view",
    zoom: "Spread to zoom · twist to turn",
};

const GESTURES = [
    ["Pinch a shape", "grab it"],
    ["Reach toward the screen", "push it away"],
    ["Pinch empty space", "turn the view"],
    ["Pinch with both hands", "spread to zoom, twist to turn"],
];

// MediaPipe's hand: which landmarks the lines in the camera preview join.
const BONES: [number, number][] = [
    [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

const Section = styled.section`
    width: min(1120px, 100%);
    margin: 0 auto;
    padding: 96px 24px;
    display: grid;
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
    gap: 48px;
    align-items: center;

    @media (max-width: 860px) {
        grid-template-columns: 1fr;
        padding: 56px 16px;
        gap: 28px;
    }
`;

const Copy = styled.div`
    h2 {
        margin: 0 0 14px;
        font-size: clamp(30px, 4vw, 46px);
        line-height: 1.05;
        letter-spacing: -0.035em;
    }
    p {
        margin: 0 0 20px;
        color: var(--text-muted);
        font-size: 17px;
        line-height: 1.55;
    }
    small {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 14px;
        color: var(--text-muted);
        font-size: 13px;
    }
`;

// Plain rows split by a line, so they read as a list rather than as boxes to type in.
const Guide = styled.ul`
    margin: 0 0 24px;
    padding: 0;
    list-style: none;

    li {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 0;
        border-bottom: 1px solid var(--border);
        font-weight: 600;
    }
    li:first-child {
        border-top: 1px solid var(--border);
    }
    li span {
        color: var(--text-muted);
        font-weight: 400;
    }
`;

const Button = styled.button`
    display: inline-flex;
    align-items: center;
    gap: 10px;
    height: 48px;
    padding: 0 22px;
    border-radius: 12px;
    border: 1px solid var(--accent-fill);
    background: var(--accent-fill);
    color: var(--accent-text);
    font-size: 15px;
    font-weight: 700;

    &[data-on] {
        background: transparent;
        color: var(--text);
        border-color: var(--border-strong);
    }
    .spin {
        animation: ${spin} 1s linear infinite;
    }
`;

// The playground. Full screen covers the whole window, even where the
// browser has no full-screen mode (iPhones).
const Box = styled.div`
    position: relative;
    aspect-ratio: 16 / 10;
    border-radius: 16px;
    border: 1px solid var(--border);
    background: var(--surface-raised);
    overflow: hidden;

    &[data-full] {
        position: fixed;
        inset: 0;
        z-index: 2000;
        aspect-ratio: auto;
        border-radius: 0;
        border: 0;
        background: var(--bg);
    }
`;

const Bar = styled.div`
    position: absolute;
    top: 14px;
    left: 14px;
    right: calc(min(26%, 220px) + 28px);
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    z-index: 1;

    a,
    button {
        height: 36px;
        padding: 0 12px;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        border-radius: 10px;
        border: 1px solid var(--border-strong);
        background: color-mix(in srgb, var(--surface) 88%, transparent);
        backdrop-filter: blur(8px);
        color: var(--text);
        font-weight: 600;
        font-size: 13px;
        text-decoration: none;
        white-space: nowrap;
    }
    a {
        background: var(--accent-fill);
        border-color: var(--accent-fill);
        color: var(--accent-text);
    }
`;

const Status = styled.div`
    position: absolute;
    left: 50%;
    bottom: 16px;
    translate: -50% 0;
    max-width: calc(100% - 32px);
    padding: 8px 14px;
    border-radius: 10px;
    background: var(--surface);
    border: 1px solid var(--border);
    font-weight: 500;
    font-size: 13px;
    text-align: center;
`;

// What the camera sees, mirrored like a mirror, with the tracked hand on top.
const Preview = styled.div`
    position: absolute;
    top: 14px;
    right: 14px;
    width: min(26%, 220px);
    aspect-ratio: 16 / 9;
    border-radius: 12px;
    border: 1px solid var(--border-strong);
    overflow: hidden;
    background: #000;
    transform: scaleX(-1);

    video,
    canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
`;

// Draws the hand the tracker sees over the camera picture.
function useSkeleton(canvas: RefObject<HTMLCanvasElement | null>, on: boolean) {
    useEffect(() => {
        if (!on) return;
        let raf = 0;
        const draw = () => {
            raf = requestAnimationFrame(draw);
            const c = canvas.current;
            const ctx = c?.getContext("2d");
            if (!c || !ctx) return;
            const w = (c.width = c.clientWidth * 2);
            const h = (c.height = c.clientHeight * 2);
            ctx.clearRect(0, 0, w, h);
            ctx.lineWidth = 3;
            ctx.strokeStyle = "rgba(160, 185, 255, 0.95)";
            ctx.fillStyle = "#ffffff";
            for (const { landmarks: l } of live.frames) {
                ctx.beginPath();
                for (const [a, b] of BONES) {
                    ctx.moveTo(l[a * 3] * w, l[a * 3 + 1] * h);
                    ctx.lineTo(l[b * 3] * w, l[b * 3 + 1] * h);
                }
                ctx.stroke();
                for (let i = 0; i < 21; i++) {
                    ctx.beginPath();
                    ctx.arc(l[i * 3] * w, l[i * 3 + 1] * h, 3.5, 0, Math.PI * 2);
                    ctx.fill();
                }
            }
        };
        raf = requestAnimationFrame(draw);
        return () => cancelAnimationFrame(raf);
    }, [canvas, on]);
}

// Whether the element is on screen or close to it. The demo's shapes only
// load once it's near, and stop drawing once it's scrolled away.
function useNear(el: RefObject<HTMLElement | null>) {
    const [near, setNear] = useState(false);
    const [seen, setSeen] = useState(false);
    useEffect(() => {
        const node = el.current;
        const show = (on: boolean) => {
            setNear(on);
            if (on) setSeen(true);
        };
        if (!node || typeof IntersectionObserver === "undefined") return void show(true);
        const watch = new IntersectionObserver(([entry]) => show(entry.isIntersecting), { rootMargin: "300px 0px" });
        watch.observe(node);
        return () => watch.disconnect();
    }, [el]);
    return { near, seen };
}

// Try hand control on the landing page itself: a small ShapeShift with a few
// shapes, which can go full screen.
export function HandDemo() {
    const status = useHands((s) => s.status);
    const error = useHands((s) => s.error);
    const stage = useHands((s) => s.stage);
    const progress = useHands((s) => s.progress);
    const [asked, setAsked] = useState(false);
    const [full, setFull] = useState(false);
    const shapeStatus = useRef<DemoStatus>({ state: "none" });
    const box = useRef<HTMLDivElement>(null);
    const label = useRef<HTMLDivElement>(null);
    const video = useRef<HTMLVideoElement>(null);
    const bones = useRef<HTMLCanvasElement>(null);
    const running = status === "running";
    const still = useReducedMotion();
    const touch = useMemo(touchOnly, []);
    const { near, seen } = useNear(box);
    useSkeleton(bones, running);

    // Turned off again on the way out, since only this section uses it here.
    useEffect(() => () => void (useHands.getState().status !== "off" && useHands.getState().setEnabled(false)), []);

    useEffect(() => {
        if (!running) return;
        if (video.current && live.video) video.current.srcObject = live.video.srcObject;
        let raf = 0;
        const tick = () => {
            raf = requestAnimationFrame(tick);
            const text = LABEL[shapeStatus.current.state];
            if (label.current && label.current.textContent !== text) label.current.textContent = text;
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [running]);

    // Escape, or leaving the browser's full screen, closes it here too.
    useEffect(() => {
        if (!full) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFull(false);
        const onChange = () => !document.fullscreenElement && setFull(false);
        window.addEventListener("keydown", onKey);
        document.addEventListener("fullscreenchange", onChange);
        return () => {
            window.removeEventListener("keydown", onKey);
            document.removeEventListener("fullscreenchange", onChange);
        };
    }, [full]);

    const toggleFull = () => {
        const next = !full;
        setFull(next);
        if (next) box.current?.requestFullscreen?.().catch(() => {});
        else if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };

    const toggle = () => {
        setAsked(true);
        void useHands.getState().setEnabled(!running && status !== "starting");
    };

    return (
        <Section aria-label="Try hand tracking">
            <Copy>
                <h2>Your camera is the controller</h2>
                <p>
                    Turn on your camera and play with these shapes, right here. It's the same tracking the editor uses.
                    {touch && " It works best with your phone propped up, or on a laptop."}
                </p>
                <Guide>
                    {GESTURES.map(([gesture, result]) => (
                        <li key={gesture}>
                            {gesture}
                            <span>{result}</span>
                        </li>
                    ))}
                </Guide>
                <Button onClick={toggle} data-on={running || undefined} onPointerEnter={() => void warmUpHands()} onFocus={() => void warmUpHands()}>
                    {status === "starting" ? (
                        <CircleNotch size={20} className="spin" />
                    ) : running ? (
                        <CameraSlash size={20} weight="bold" />
                    ) : (
                        <Camera size={20} weight="bold" />
                    )}
                    {status === "starting" ? (stage === "loading" ? `Loading hand tracking${progress !== null && progress < 1 ? ` · ${Math.round(progress * 100)}%` : "…"}` : "Starting the camera…") : running ? "Turn the camera off" : "Turn on the camera"}
                </Button>
                <small>
                    <ShieldCheck size={16} />
                    Video never leaves your device. Tracking runs in your browser.
                </small>
            </Copy>
            <Box ref={box} data-full={full || undefined}>
                {/* The shapes are there from the start, turning slowly, so
                    there's something to see before the camera is on. */}
                {(seen || running) && (
                    <Suspense fallback={null}>
                        <HandDemoScene status={shapeStatus} still={still} paused={!near && !running} />
                    </Suspense>
                )}
                {running ? (
                    <>
                        <Bar>
                            <button onClick={toggleFull} title={full ? "Leave full screen (Esc)" : "Full screen"}>
                                {full ? <ArrowsIn size={16} weight="bold" /> : <ArrowsOut size={16} weight="bold" />}
                                {full ? "Exit" : "Full screen"}
                            </button>
                            {/* Hand control stays on: the editor starts it again by itself. */}
                            <a href="/edit?new=1">
                                Keep going in the editor
                                <ArrowRight size={14} weight="bold" />
                            </a>
                        </Bar>
                        <Preview aria-hidden>
                            <video ref={video} autoPlay muted playsInline />
                            <canvas ref={bones} />
                        </Preview>
                        <Status ref={label} role="status">
                            {LABEL.none}
                        </Status>
                    </>
                ) : (
                    <Status role={asked && status === "error" ? "alert" : undefined}>
                        {asked && status === "error" ? error : "Turn on the camera to grab these shapes"}
                    </Status>
                )}
            </Box>
        </Section>
    );
}
