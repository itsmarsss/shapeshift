import { create } from "zustand";
import { download } from "./io";
import { pickType, useRecording } from "./record";
import { useScene } from "./store";
import { cameraControls, sceneBounds, useCameraAngles } from "../viewport/frame";
import { startClipSession } from "../viewport/snapshot";
import { badgeLayout, clipProgress, CLIP_SECONDS, CLIP_SIZES, orbitAround, orbitPosition, type ClipShape, type Vec3 } from "../viewport/orbit";
import { SCENE_BACKDROP_COLORS } from "../settings/theme";
import { track } from "../telemetry";

// "Make a spinning clip": the camera circles the scene once in 5 seconds and
// the browser records it as a square or tall video, with a small
// tryshapeshift.com label in the corner. The editor's camera never moves, and
// Preview, the selection and helpers all go back the way they were.

type Phase = "choose" | "recording" | "done";

type SpinClipState = {
    open: boolean;
    phase: Phase;
    shape: ClipShape;
    // From 0 to 1 while recording.
    progress: number;
    // The canvas being recorded, shown small in the dialog while it records.
    preview: HTMLCanvasElement | null;
    // What happened last: saved (as MP4 or WebM) or why it couldn't start.
    saved: "mp4" | "webm" | null;
    problem: string | null;
};

export const useSpinClip = create<SpinClipState>()(() => ({
    open: false,
    phase: "choose",
    shape: "square",
    progress: 0,
    preview: null,
    saved: null,
    problem: null,
}));

export const BADGE_TEXT = "tryshapeshift.com";

let cancelled = false;

export function openSpinClip() {
    useSpinClip.setState({ open: true, phase: "choose", progress: 0, preview: null, saved: null, problem: null });
}

export function setClipShape(shape: ClipShape) {
    useSpinClip.setState({ shape });
}

// Stops a recording without saving it and goes back to the choice.
export function cancelSpinClip() {
    if (useSpinClip.getState().phase === "recording") cancelled = true;
}

export function closeSpinClip() {
    cancelSpinClip();
    useSpinClip.setState({ open: false });
}

const frameAfter = () => new Promise<number>((r) => requestAnimationFrame(r));

function paintBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number) {
    // The same reading of the theme as Save image's backdrop.
    const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const [middle, edge] = SCENE_BACKDROP_COLORS[theme];
    const glow = ctx.createRadialGradient(width / 2, height * 0.45, 0, width / 2, height * 0.45, Math.max(width, height) * 0.6);
    glow.addColorStop(0, middle);
    glow.addColorStop(1, edge);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
}

function paintBadge(ctx: CanvasRenderingContext2D, width: number, height: number, font: string) {
    const size = badgeLayout(width, height, 0).font;
    ctx.font = `600 ${size}px ${font}`;
    const b = badgeLayout(width, height, ctx.measureText(BADGE_TEXT).width);
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(b.x, b.y, b.width, b.height, b.radius);
    else ctx.rect(b.x, b.y, b.width, b.height);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(BADGE_TEXT, b.textX, b.textY);
}

function fail(problem: string) {
    useSpinClip.setState({ phase: "choose", progress: 0, preview: null, problem });
}

export async function recordSpinClip() {
    if (useSpinClip.getState().phase === "recording" || useRecording.getState().recording) return;
    const type = pickType();
    const probe = typeof document === "undefined" ? null : document.createElement("canvas");
    if (!type || !probe || typeof probe.captureStream !== "function") return fail("This browser can't record video. Try Chrome, Edge or Safari.");
    const box = sceneBounds();
    if (!box) return fail("Add a shape first, then make a clip of it.");

    const { shape } = useSpinClip.getState();
    const { width, height } = CLIP_SIZES[shape];
    const out = probe;
    out.width = width;
    out.height = height;
    const ctx = out.getContext("2d");
    const session = ctx && startClipSession(width, height);
    if (!ctx || !session) return fail("The 3D view isn't ready yet. Try again in a moment.");

    // Start from where the camera is looking now.
    const controls = cameraControls();
    const angles = controls ? { azimuth: controls.azimuthAngle, polar: controls.polarAngle } : useCameraAngles.getState();
    const orbit = orbitAround({ min: box.min.toArray() as Vec3, max: box.max.toArray() as Vec3 }, session.fov, width / height, angles.azimuth, angles.polar);
    const font = getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
    const draw = (progress: number) => {
        paintBackdrop(ctx, width, height);
        session.frame(orbitPosition(orbit, progress), orbit.center, (picture) => ctx.drawImage(picture, 0, 0, width, height));
        paintBadge(ctx, width, height, font);
    };

    // Preview mode hides the editing helpers; the selection goes so no
    // outline shows. Both come back afterwards.
    const scene = useScene.getState();
    const before = { mode: scene.mode, selection: scene.selectedIds };
    cancelled = false;
    useRecording.setState({ recording: true, note: null });
    useSpinClip.setState({ phase: "recording", progress: 0, preview: out, saved: null, problem: null });
    scene.endCoalesce();
    scene.setMode("render");
    scene.select(null);

    let stream: MediaStream | null = null;
    const chunks: Blob[] = [];
    try {
        // Let Preview draw before the first frame.
        await frameAfter();
        await frameAfter();
        draw(0);
        stream = out.captureStream(30);
        const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: shape === "tall" ? 12_000_000 : 8_000_000 });
        recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        const stopped = new Promise<void>((r) => (recorder.onstop = () => r()));
        recorder.start();
        const started = performance.now();
        // The turn follows the clock, not the frame count, so a slow computer
        // drops frames but the speed stays the same.
        for (;;) {
            const now = await frameAfter();
            if (cancelled) break;
            const progress = clipProgress(now - started, CLIP_SECONDS);
            if (progress >= 1) break;
            draw(progress);
            useSpinClip.setState({ progress });
        }
        recorder.stop();
        await stopped;
    } catch {
        cancelled = false;
        return fail("Something went wrong while recording. Try again.");
    } finally {
        stream?.getTracks().forEach((t) => t.stop());
        session.stop();
        const s = useScene.getState();
        // Selection first, so going back to editing points finds its shape.
        // Someone in a live room may have deleted a shape meanwhile, so only
        // shapes and lights that are still there come back.
        const { objects, lights } = s.doc;
        const still = before.selection.filter((id) => objects.some((o) => o.id === id) || lights.some((l) => l.id === id));
        s.selectMany(still);
        s.setMode(before.mode === "edit" && still.length === 0 ? "object" : before.mode);
        useRecording.setState({ recording: false });
    }

    if (cancelled) {
        cancelled = false;
        useSpinClip.setState({ phase: "choose", progress: 0, preview: null });
        return;
    }
    const mp4 = type.startsWith("video/mp4");
    download(new Blob(chunks, { type }), `shapeshift-spin.${mp4 ? "mp4" : "webm"}`, type);
    track("export", mp4 ? "spin-mp4" : "spin-webm", CLIP_SECONDS);
    useSpinClip.setState({ phase: "done", progress: 1, preview: null, saved: mp4 ? "mp4" : "webm" });
}
