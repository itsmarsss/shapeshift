import { useEffect, useRef, useState } from "react";
import styled from "styled-components";
import { DownloadSimple, Flag, Play } from "@phosphor-icons/react";
import { IconButton } from "../components/ui";
import { diagnostics, KEEP_MS, markMiss, saveDiagnostics } from "./diagnostics";
import { PINCH, tuning } from "./gestures";
import { replay, type Recording } from "./tracker";

// Under the camera preview: how the pinch is being read, live. A strip of
// the last few seconds of the thumb-to-index reading for each hand, with
// the lines it has to cross to count as a pinch and to let go, shaded while
// it counts; the tracker's speed; and a way to save the last 15 s with the
// moments that felt wrong marked (press M). Landmarks only, never video.

const SHOW_MS = 6000;
const TOP = 0.8;

const Panel = styled.div`
    margin-top: 6px;
    padding: 6px 4px 2px;
    border-top: 1px solid var(--border);
    font-size: 11px;
    color: var(--text-muted);

    canvas {
        display: block;
        width: 100%;
        height: 96px;
        border-radius: var(--radius);
        background: var(--bg);
    }
    .row {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 4px;
    }
    .row b {
        font-weight: 500;
        color: var(--text);
        font-variant-numeric: tabular-nums;
    }
    .row .grow {
        flex: 1;
    }
    .problem {
        margin: 4px 0 0;
        color: var(--danger);
    }
`;

const COLORS: Record<string, string> = { Right: "#4f7bff", Left: "#e5484d" };

// The frames from a saved file (a list, or `{ frames }` as it's saved), or
// null when it isn't one.
function readRecording(data: unknown): Recording | null {
    const frames = Array.isArray(data) ? data : data && typeof data === "object" && "frames" in data ? (data as { frames: unknown }).frames : null;
    if (!Array.isArray(frames) || !frames.length) return null;
    const ok = frames.every((f) => f && typeof f === "object" && typeof (f as { time?: unknown }).time === "number" && Array.isArray((f as { hands?: unknown }).hands));
    return ok ? (frames as Recording) : null;
}

export function HandDiagnostics() {
    const canvas = useRef<HTMLCanvasElement>(null);
    const stats = useRef<HTMLSpanElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const [problem, setProblem] = useState<string | null>(null);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const el = e.target as HTMLElement | null;
            if (e.key.toLowerCase() === "m" && !e.metaKey && !e.ctrlKey && !(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable))) markMiss();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    useEffect(() => {
        let raf = 0;
        const draw = () => {
            raf = requestAnimationFrame(draw);
            const c = canvas.current;
            const ctx = c?.getContext("2d");
            if (!c || !ctx) return;
            const w = (c.width = 416);
            const h = (c.height = 96);
            ctx.clearRect(0, 0, w, h);
            const d = diagnostics;
            const now = d.lastTime;
            const x = (t: number) => w - ((now - t) / SHOW_MS) * w;
            const y = (r: number) => h - (Math.min(TOP, r) / TOP) * h;
            const s = tuning.sensitivity;
            // Shaded while a hand counts as pinching.
            for (const label of ["Right", "Left"]) {
                ctx.fillStyle = COLORS[label] + "26";
                let from: number | null = null;
                for (const r of d.readings) {
                    if (r.label !== label) continue;
                    if (r.pinching && from === null) from = r.time;
                    if (!r.pinching && from !== null) {
                        ctx.fillRect(x(from), 0, Math.max(1, x(r.time) - x(from)), h);
                        from = null;
                    }
                }
                if (from !== null) ctx.fillRect(x(from), 0, w - x(from), h);
            }
            // The lines a reading has to cross.
            ctx.font = "9px ui-monospace, monospace";
            for (const [name, v] of [["start", PINCH.start * s], ["loose", PINCH.loose * s], ["let go", PINCH.end * s]] as const) {
                ctx.strokeStyle = "rgba(128,128,128,0.45)";
                ctx.setLineDash(name === "loose" ? [3, 3] : []);
                ctx.beginPath();
                ctx.moveTo(0, y(v));
                ctx.lineTo(w, y(v));
                ctx.stroke();
                ctx.setLineDash([]);
                // Labels alternate sides so the close-together lines stay readable.
                ctx.fillStyle = "rgba(128,128,128,0.8)";
                const text = `${name} ${v.toFixed(2)}`;
                ctx.fillText(text, name === "loose" ? w - ctx.measureText(text).width - 3 : 3, y(v) - 2);
            }
            // The readings.
            for (const label of ["Right", "Left"]) {
                ctx.strokeStyle = COLORS[label];
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                let last: number | null = null;
                for (const r of d.readings) {
                    if (r.label !== label) continue;
                    const px = x(r.time);
                    const py = y(Number.isFinite(r.ratio) ? r.ratio : TOP);
                    if (last === null || r.time - last > 200) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                    last = r.time;
                }
                ctx.stroke();
            }
            // Marked misses.
            ctx.strokeStyle = "#f5a623";
            ctx.lineWidth = 2;
            for (const m of d.markers) {
                ctx.beginPath();
                ctx.moveTo(x(m.time), 0);
                ctx.lineTo(x(m.time), h);
                ctx.stroke();
            }
            if (stats.current) {
                const text = `${Math.round(d.fps)} fps · ${d.delegate ?? "…"} · ${d.flips} label flips · ${d.markers.length} marked`;
                if (stats.current.textContent !== text) stats.current.textContent = text;
            }
        };
        raf = requestAnimationFrame(draw);
        return () => cancelAnimationFrame(raf);
    }, []);

    return (
        <Panel>
            <canvas ref={canvas} title="Thumb-to-index reading over the last 6 s. Blue: right hand, red: left. Shaded while it counts as a pinch." />
            <div className="row">
                <span className="grow">
                    <b ref={stats} />
                </span>
                <IconButton $size={24} title="Mark the last moment as wrong (M)" onClick={markMiss}>
                    <Flag size={14} />
                </IconButton>
                <IconButton $size={24} title={`Save the last ${KEEP_MS / 1000} s (hand points only, no video)`} onClick={saveDiagnostics}>
                    <DownloadSimple size={14} />
                </IconButton>
                <IconButton $size={24} title="Replay a saved file" onClick={() => fileRef.current?.click()}>
                    <Play size={14} />
                </IconButton>
                <input
                    ref={fileRef}
                    type="file"
                    accept=".json"
                    hidden
                    onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        setProblem(null);
                        try {
                            const frames = readRecording(JSON.parse(await file.text()));
                            if (!frames) throw new Error("Not a recording");
                            replay(frames);
                        } catch {
                            setProblem("That file isn't a saved hand recording.");
                        }
                    }}
                />
            </div>
            {problem && (
                <p className="problem" role="alert">
                    {problem}
                </p>
            )}
        </Panel>
    );
}
