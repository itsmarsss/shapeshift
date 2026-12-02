import type { HandFrame, Handedness } from "./gestures";
import { PINCH, tuning } from "./gestures";
import { download } from "../scene/io";

// What the camera preview's Diagnostics view shows, and what "Save" writes
// out: the last stretch of hand landmarks (never video) with the pinch
// readings and the moments the person marked as wrong. The thresholds were
// tuned on synthetic hands, so these recordings are how they get tuned on
// real ones (dev/hands-fixes.md).

export const KEEP_MS = 15_000;

export type Reading = { time: number; label: Handedness; ratio: number; pinching: boolean };
export type Marker = { time: number };

export const diagnostics = {
    // Frames a second coming back from the tracker, smoothed.
    fps: 0,
    delegate: null as "GPU" | "CPU" | null,
    // How many frames the tracker's left/right label disagreed with a hand's track.
    flips: 0,
    frames: [] as { time: number; hands: HandFrame[] }[],
    readings: [] as Reading[],
    markers: [] as Marker[],
    lastTime: 0,
};

let lastFrameAt = 0;

export function recordFrame(time: number, hands: HandFrame[], readings: Omit<Reading, "time">[]) {
    const d = diagnostics;
    if (lastFrameAt) {
        const fps = 1000 / Math.max(1, time - lastFrameAt);
        d.fps = d.fps ? d.fps * 0.9 + fps * 0.1 : fps;
    }
    lastFrameAt = time;
    d.lastTime = time;
    d.frames.push({ time, hands });
    for (const r of readings) d.readings.push({ time, ...r });
    const cutoff = time - KEEP_MS;
    while (d.frames.length && d.frames[0].time < cutoff) d.frames.shift();
    while (d.readings.length && d.readings[0].time < cutoff) d.readings.shift();
    while (d.markers.length && d.markers[0].time < cutoff) d.markers.shift();
}

export function markMiss() {
    diagnostics.markers.push({ time: diagnostics.lastTime });
}

export function resetDiagnostics() {
    diagnostics.fps = 0;
    diagnostics.flips = 0;
    diagnostics.frames = [];
    diagnostics.readings = [];
    diagnostics.markers = [];
    lastFrameAt = 0;
}

// The last stretch, as a file: landmarks, readings, markers and the settings
// they were read with, so a miss can be replayed and the thresholds retuned.
export function saveDiagnostics() {
    const d = diagnostics;
    const body = {
        version: 1,
        saved: new Date().toISOString(),
        delegate: d.delegate,
        fps: Math.round(d.fps),
        flips: d.flips,
        sensitivity: tuning.sensitivity,
        thresholds: PINCH,
        markers: d.markers,
        readings: d.readings,
        frames: d.frames,
    };
    download(JSON.stringify(body), `hand-diagnostics-${Date.now().toString(36)}.json`, "application/json");
}
