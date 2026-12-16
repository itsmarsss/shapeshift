import { describe, expect, it } from "vitest";
import { badgeLayout, clipProgress, orbitAngle, orbitAround, orbitDistance, orbitPosition, CLIP_SIZES, type Orbit, type Vec3 } from "./orbit";

const orbit: Orbit = { center: [1, 0.5, -2], distance: 6, azimuth: 0.7, polar: 1.1 };

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// The angle between two camera spots, seen from above the center.
function turnBetween(a: Vec3, b: Vec3, center: Vec3) {
    const ax = a[0] - center[0];
    const az = a[2] - center[2];
    const bx = b[0] - center[0];
    const bz = b[2] - center[2];
    return Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
}

describe("orbit path", () => {
    it("ends exactly where it starts", () => {
        const start = orbitPosition(orbit, 0);
        const end = orbitPosition(orbit, 1);
        for (let i = 0; i < 3; i++) expect(end[i]).toBeCloseTo(start[i], 9);
        expect(orbitAngle(orbit, 1) - orbitAngle(orbit, 0)).toBeCloseTo(Math.PI * 2, 12);
    });

    it("turns at a steady speed", () => {
        const steps = 150;
        const turns: number[] = [];
        for (let i = 0; i < steps; i++) turns.push(turnBetween(orbitPosition(orbit, i / steps), orbitPosition(orbit, (i + 1) / steps), orbit.center));
        for (const t of turns) expect(Math.abs(t)).toBeCloseTo((Math.PI * 2) / steps, 9);
        // All the same way round.
        expect(new Set(turns.map(Math.sign)).size).toBe(1);
        // Angle grows in a straight line with time.
        for (const p of [0.1, 0.25, 0.5, 0.9]) expect(orbitAngle(orbit, p) - orbit.azimuth).toBeCloseTo(p * Math.PI * 2, 12);
    });

    it("keeps the same distance and height the whole way", () => {
        const start = orbitPosition(orbit, 0);
        for (let p = 0; p <= 1; p += 0.05) {
            const at = orbitPosition(orbit, p);
            expect(dist(at, orbit.center)).toBeCloseTo(orbit.distance, 9);
            expect(at[1]).toBeCloseTo(start[1], 9);
        }
    });

    it("starts from the given angle, like the camera controls", () => {
        const front = orbitPosition({ center: [0, 0, 0], distance: 5, azimuth: 0, polar: Math.PI / 2 }, 0);
        expect(front[0]).toBeCloseTo(0, 9);
        expect(front[1]).toBeCloseTo(0, 9);
        expect(front[2]).toBeCloseTo(5, 9);
        const right = orbitPosition({ center: [0, 0, 0], distance: 5, azimuth: Math.PI / 2, polar: Math.PI / 2 }, 0);
        expect(right[0]).toBeCloseTo(5, 9);
    });

    it("stays put outside the clip's time", () => {
        expect(orbitPosition(orbit, -1)).toEqual(orbitPosition(orbit, 0));
        expect(orbitPosition(orbit, 2)).toEqual(orbitPosition(orbit, 1));
    });
});

describe("clipProgress", () => {
    it("runs from 0 to 1 over the clip", () => {
        expect(clipProgress(0, 5)).toBe(0);
        expect(clipProgress(2500, 5)).toBe(0.5);
        expect(clipProgress(5000, 5)).toBe(1);
        expect(clipProgress(9000, 5)).toBe(1);
        expect(clipProgress(-10, 5)).toBe(0);
    });
});

describe("orbitAround", () => {
    const box = { min: [-1, 0, -1] as Vec3, max: [1, 2, 1] as Vec3 };

    it("circles the middle of the box", () => {
        const o = orbitAround(box, 40, 1, 0.3, 1.1);
        expect(o.center).toEqual([0, 1, 0]);
        expect(o.azimuth).toBe(0.3);
    });

    it("keeps the tilt between a high and a low view", () => {
        expect(orbitAround(box, 40, 1, 0, 0.01).polar).toBeGreaterThan(0.5);
        expect(orbitAround(box, 40, 1, 0, Math.PI - 0.01).polar).toBeLessThan(Math.PI / 2);
        expect(orbitAround(box, 40, 1, Number.NaN, Number.NaN).azimuth).toBe(0);
    });

    it("backs off further for a tall frame, which is narrower", () => {
        const square = orbitAround(box, 40, 1, 0, 1.1).distance;
        const { width, height } = CLIP_SIZES.tall;
        const tall = orbitAround(box, 40, width / height, 0, 1.1).distance;
        expect(tall).toBeGreaterThan(square);
    });

    it("fits the whole box in view", () => {
        const radius = Math.hypot(2, 2, 2) / 2;
        const d = orbitDistance(radius, 40, 1);
        // The ball's edge is inside half the field of view.
        expect(Math.asin(radius / d)).toBeLessThan((20 * Math.PI) / 180);
    });
});

describe("badgeLayout", () => {
    it("sits inside the bottom-right corner", () => {
        for (const { width, height } of Object.values(CLIP_SIZES)) {
            const b = badgeLayout(width, height, 240);
            expect(b.x).toBeGreaterThan(width / 2);
            expect(b.y).toBeGreaterThan(height / 2);
            expect(b.x + b.width).toBeLessThan(width);
            expect(b.y + b.height).toBeLessThan(height);
            expect(b.textX).toBeLessThan(b.x + b.width);
        }
    });
});
