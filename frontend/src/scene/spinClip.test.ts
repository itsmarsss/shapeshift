import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const downloads = vi.hoisted(() => [] as string[]);
vi.mock("./io", () => ({ download: (_: unknown, name: string) => downloads.push(name) }));

import { emptyDoc, useScene } from "./store";
import { useRecording } from "./record";
import { cancelSpinClip, closeSpinClip, openSpinClip, recordSpinClip, setClipShape, useSpinClip } from "./spinClip";
import { setClipStarter, type ClipSession } from "../viewport/snapshot";

const s = () => useScene.getState();

// Just enough of a browser to record: a canvas that draws nothing, a
// recorder that hands back one chunk, and frames 100 ms apart.
function fakeBrowser(onFrame?: (n: number) => void) {
    const ctx = new Proxy({}, { get: (_, key) => (key === "measureText" ? () => ({ width: 200 }) : key === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}) });
    const canvas = { width: 0, height: 0, getContext: () => ctx, captureStream: () => ({ getTracks: () => [] }), remove() {} };
    let now = 0;
    let frames = 0;
    vi.stubGlobal("document", { createElement: () => canvas, body: {}, documentElement: { dataset: { theme: "dark" } } });
    vi.stubGlobal("getComputedStyle", () => ({ fontFamily: "Inter" }));
    vi.stubGlobal("performance", { now: () => now });
    vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
        setTimeout(() => {
            now += 100;
            onFrame?.(frames++);
            cb(now);
        });
        return 0;
    });
    vi.stubGlobal(
        "MediaRecorder",
        class {
            static isTypeSupported = (t: string) => t.startsWith("video/webm");
            ondataavailable: ((e: { data: Blob }) => void) | null = null;
            onstop: (() => void) | null = null;
            start() {}
            stop() {
                this.ondataavailable?.({ data: new Blob(["x"]) });
                this.onstop?.();
            }
        },
    );
}

function fakeSession() {
    const session = { fov: 40, frames: 0, stopped: false, sizes: [] as [number, number][] };
    setClipStarter((width, height) => {
        session.sizes.push([width, height]);
        const clip: ClipSession = {
            fov: 40,
            frame: (_p, _t, paint) => {
                session.frames++;
                paint({} as CanvasImageSource);
            },
            stop: () => (session.stopped = true),
        };
        return clip;
    });
    return session;
}

describe("spinning clip", () => {
    beforeEach(() => {
        downloads.length = 0;
        useScene.setState({ doc: emptyDoc(), selectedIds: [], selectedId: null, past: [], future: [], mode: "object" });
        useRecording.setState({ recording: false, note: null });
        openSpinClip();
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        setClipStarter(null);
    });

    it("says when the browser can't record", async () => {
        s().run({ type: "add", primitive: "box", name: "Box", position: [0, 0.5, 0] });
        await recordSpinClip();
        expect(useSpinClip.getState()).toMatchObject({ phase: "choose", problem: expect.stringContaining("can't record") });
        expect(s().mode).toBe("object");
    });

    it("asks for a shape when the scene is empty", async () => {
        fakeBrowser();
        fakeSession();
        await recordSpinClip();
        expect(useSpinClip.getState().problem).toMatch(/Add a shape first/);
        expect(downloads).toEqual([]);
    });

    it("records a tall clip, saves it and puts the editor back", async () => {
        fakeBrowser();
        const session = fakeSession();
        s().run({ type: "add", primitive: "box", name: "Box", position: [0, 0.5, 0] });
        const selected = s().selectedIds;
        expect(selected.length).toBe(1);
        setClipShape("tall");
        const done = recordSpinClip();
        expect(useSpinClip.getState().phase).toBe("recording");
        expect(s().mode).toBe("render");
        expect(s().selectedIds).toEqual([]);
        expect(useRecording.getState().recording).toBe(true);
        await done;
        expect(session.sizes).toEqual([[1080, 1920]]);
        // 5 seconds at 100 ms a frame, plus the first.
        expect(session.frames).toBeGreaterThanOrEqual(45);
        expect(session.stopped).toBe(true);
        expect(downloads).toEqual(["shapeshift-spin.webm"]);
        expect(useSpinClip.getState()).toMatchObject({ phase: "done", saved: "webm" });
        expect(s().mode).toBe("object");
        expect(s().selectedIds).toEqual(selected);
        expect(useRecording.getState().recording).toBe(false);
    });

    it("leaves out a shape that was deleted during the clip", async () => {
        fakeSession();
        s().run({ type: "add", primitive: "box", name: "Box", position: [0, 0.5, 0] });
        const id = s().selectedIds[0];
        useScene.setState({ mode: "edit" });
        // Someone else in the room deletes it partway through.
        fakeBrowser((n) => n === 5 && s().run({ type: "remove", target: id }));
        await recordSpinClip();
        expect(s().doc.objects).toEqual([]);
        expect(s().selectedIds).toEqual([]);
        expect(s().selectedId).toBeNull();
        // Editing points needs a shape, so it goes back to arranging.
        expect(s().mode).toBe("object");
    });

    it("cancels without saving", async () => {
        fakeBrowser((n) => n === 5 && cancelSpinClip());
        const session = fakeSession();
        s().run({ type: "add", primitive: "box", name: "Box", position: [0, 0.5, 0] });
        await recordSpinClip();
        expect(downloads).toEqual([]);
        expect(session.stopped).toBe(true);
        expect(useSpinClip.getState()).toMatchObject({ phase: "choose", open: true });
        expect(s().mode).toBe("object");
    });

    it("closing the dialog while recording cancels it", async () => {
        fakeBrowser((n) => n === 5 && closeSpinClip());
        fakeSession();
        s().run({ type: "add", primitive: "box", name: "Box", position: [0, 0.5, 0] });
        await recordSpinClip();
        expect(downloads).toEqual([]);
        expect(useSpinClip.getState().open).toBe(false);
        expect(useRecording.getState().recording).toBe(false);
    });
});
