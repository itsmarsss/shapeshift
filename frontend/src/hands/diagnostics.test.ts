import { beforeEach, describe, expect, it } from "vitest";
import { diagnostics, KEEP_MS, markMiss, recordFrame, resetDiagnostics } from "./diagnostics";

beforeEach(resetDiagnostics);

describe("hand diagnostics", () => {
    it("keeps only the last stretch of frames, readings and marks", () => {
        for (let t = 0; t <= KEEP_MS + 2000; t += 40) {
            recordFrame(t, [], [{ label: "Right", ratio: 0.4, pinching: false }]);
            if (t === 1000 || t === KEEP_MS + 1000) markMiss();
        }
        expect(diagnostics.frames[0].time).toBeGreaterThanOrEqual(2000);
        expect(diagnostics.frames.at(-1)!.time).toBe(KEEP_MS + 2000);
        expect(diagnostics.readings.length).toBe(diagnostics.frames.length);
        expect(diagnostics.markers.map((m) => m.time)).toEqual([KEEP_MS + 1000]);
    });

    it("measures the tracker's frame rate", () => {
        for (let t = 0; t < 2000; t += 50) recordFrame(t, [], []);
        expect(diagnostics.fps).toBeGreaterThan(18);
        expect(diagnostics.fps).toBeLessThan(22);
    });
});
