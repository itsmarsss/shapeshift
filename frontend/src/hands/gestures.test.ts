import { describe, expect, it } from "vitest";
import recording from "./fixtures/two-open-hands.json";
import { GestureTracker, PINCH_END, PINCH_LOOSE, PINCH_START, pinchRatio, type HandFrame } from "./gestures";

type Recorded = { time: number; hands: HandFrame[] };
const frames = recording as Recorded[];
const openHand = frames[0].hands.find((h) => h.handedness === "Right")!.landmarks;

function rng(seed: number) {
    return () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296 - 0.5;
    };
}

function withPinch(base: number[], amount: number): number[] {
    const l = base.slice();
    for (const i of [3, 4]) {
        l[i * 3] += (base[8 * 3] - base[i * 3]) * amount * (i === 4 ? 1 : 0.6);
        l[i * 3 + 1] += (base[8 * 3 + 1] - base[i * 3 + 1]) * amount * (i === 4 ? 1 : 0.6);
    }
    return l;
}

function shift(l: number[], dx: number, dy: number, jitter = 0, rand = rng(1)) {
    return l.map((v, i) => v + (i % 3 === 0 ? dx : i % 3 === 1 ? dy : 0) + rand() * jitter);
}

function amountForRatio(target: number) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (pinchRatio(withPinch(openHand, mid)) > target) lo = mid;
        else hi = mid;
    }
    return (lo + hi) / 2;
}

function replay(seq: (number[] | null)[]) {
    const tracker = new GestureTracker();
    return seq.map((l, i) => tracker.update(l ? [{ handedness: "Right", landmarks: l }] : [], i * 33)[0] ?? null);
}

describe("recorded stream", () => {
    it("labels hands from the subject's point of view", () => {
        const right = frames[0].hands.find((h) => h.handedness === "Right")!.landmarks;
        const left = frames[0].hands.find((h) => h.handedness === "Left")!.landmarks;
        expect(right[1]).toBeLessThan(left[1]);
    });

    it("never pinches with two open hands", () => {
        const tracker = new GestureTracker();
        for (const f of frames) {
            const states = tracker.update(f.hands, f.time);
            expect(states.every((s) => !s.pinching)).toBe(true);
        }
    });
});

describe("pinch state machine", () => {
    const rand = rng(7);

    it("ignores a resting hand with tracking noise", () => {
        const seq = Array.from({ length: 120 }, () => shift(openHand, 0, 0, 0.004, rand));
        expect(replay(seq).some((s) => s?.pinching)).toBe(false);
    });

    it("pinches once, drags, and releases once", () => {
        const pinched = withPinch(openHand, 1);
        const seq = [
            ...Array.from({ length: 10 }, () => shift(openHand, 0, 0, 0.002, rand)),
            ...Array.from({ length: 6 }, (_, i) => withPinch(openHand, (i + 1) / 6)),
            ...Array.from({ length: 20 }, (_, i) => shift(pinched, i * 0.01, 0, 0.002, rand)),
            ...Array.from({ length: 6 }, (_, i) => shift(withPinch(openHand, 1 - (i + 1) / 6), 0.2, 0)),
            ...Array.from({ length: 10 }, () => shift(openHand, 0.2, 0, 0.002, rand)),
        ];
        const states = replay(seq);
        const flips = states.filter((s, i) => i > 0 && s?.pinching !== states[i - 1]?.pinching);
        expect(flips).toHaveLength(2);
        const during = states.filter((s) => s?.pinching).map((s) => s!.x);
        expect(during[during.length - 1]).toBeLessThan(during[0]);
    });

    it("does not flicker between the start and end thresholds", () => {
        const low = amountForRatio(PINCH_START + 0.02);
        const high = amountForRatio(PINCH_END - 0.02);
        const seq = Array.from({ length: 60 }, (_, i) => withPinch(openHand, i % 2 ? low : high));
        expect(replay(seq).some((s) => s?.pinching)).toBe(false);
    });

    it("takes a clear-cut pinch at once, and a marginal one after two frames", () => {
        const tight = withPinch(openHand, 1);
        expect(replay([openHand, tight]).map((s) => s?.pinching)).toEqual([false, true]);
        const marginal = withPinch(openHand, amountForRatio(PINCH_START - 0.02));
        const states = replay([openHand, marginal, openHand, marginal, marginal]);
        expect(states.map((s) => s?.pinching)).toEqual([false, false, false, false, true]);
    });

    it("rides out brief tracking dropouts but releases when the hand is gone for a quarter second", () => {
        const pinched = withPinch(openHand, 1);
        const states = replay([pinched, pinched, null, null, null, pinched, ...Array(10).fill(null)]);
        expect(states[5]?.pinching).toBe(true);
        expect(states[8]?.pinching).toBe(true);
        expect(states[states.length - 1]).toBeNull();
    });

    it("keeps the cursor still while the fingers close and open", () => {
        const pinched = withPinch(openHand, 1);
        const states = replay([...Array(6).fill(openHand), pinched, pinched, pinched, openHand, openHand, openHand]);
        const at = states.map((s) => [s!.x, s!.y]);
        for (let i = 6; i < at.length; i++) {
            expect(Math.abs(at[i][0] - at[5][0])).toBeLessThan(0.004);
            expect(Math.abs(at[i][1] - at[5][1])).toBeLessThan(0.004);
        }
        // The tips themselves moved a good deal more than that.
        const tips = (l: number[]) => (l[4 * 3] + l[8 * 3]) / 2;
        expect(Math.abs(tips(pinched) - tips(openHand))).toBeGreaterThan(0.01);
    });

    it("follows a hand whose label flips, keeping its pinch", () => {
        const tracker = new GestureTracker();
        const pinched = withPinch(openHand, 1);
        const run = (label: "Left" | "Right", l: number[], i: number) => tracker.update([{ handedness: label, landmarks: l }], i * 33)[0];
        run("Right", openHand, 0);
        run("Right", pinched, 1);
        const held = run("Right", pinched, 2);
        expect(held.pinching).toBe(true);
        // Mislabelled for a few frames: same hand, same pinch.
        for (let i = 3; i < 8; i++) {
            const s = run("Left", shift(pinched, 0.01 * (i - 2), 0), i);
            expect(s.handedness).toBe("Right");
            expect(s.pinchId).toBe(held.pinchId);
            expect(s.pinching).toBe(true);
        }
    });

    it("tells two hands apart by where they are, whatever they're labelled", () => {
        const tracker = new GestureTracker();
        const far = shift(openHand, 0.4, 0);
        const first = tracker.update([{ handedness: "Right", landmarks: openHand }, { handedness: "Right", landmarks: far }], 0);
        expect(first).toHaveLength(2);
        const again = tracker.update([{ handedness: "Left", landmarks: far }, { handedness: "Right", landmarks: openHand }], 33);
        expect(again.map((s) => s.handedness).sort()).toEqual(["Right", "Right"]);
    });

    it("marks a pinch that starts off the edge of the screen", () => {
        const pinched = withPinch(openHand, 1);
        const away = (l: number[]) => shift(l, 0.45, 0);
        const states = replay([away(openHand), away(pinched), away(pinched)]);
        expect(states[2]?.pinching).toBe(true);
        expect(states[2]?.offscreen).toBe(true);
        expect(replay([openHand, pinched, pinched])[2]?.offscreen).toBe(false);
    });
});

describe("looser pinches", () => {
    const just = () => withPinch(openHand, amountForRatio((PINCH_START + PINCH_LOOSE) / 2));

    it("counts fingers that snap shut and stop just short of touching", () => {
        const states = replay([...Array(6).fill(openHand), just(), just(), just()]);
        expect(states[states.length - 1]?.pinching).toBe(true);
    });

    it("but not a hand that just rests that way", () => {
        expect(replay(Array.from({ length: 60 }, just)).some((s) => s?.pinching)).toBe(false);
    });

    it("holds a loose pinch through a wobble and lets go when the hand opens", () => {
        const wobble = withPinch(openHand, amountForRatio(PINCH_END + 0.03));
        const states = replay([...Array(6).fill(openHand), just(), just(), wobble, wobble, just(), wobble, wobble, openHand, openHand]);
        expect(states.slice(7, -2).every((s) => s?.pinching)).toBe(true);
        expect(states[states.length - 1]?.pinching).toBe(false);
    });
});

describe("world landmarks", () => {
    // The picture and real space disagree when the hand is turned: tips that
    // look apart can be touching, and ones that look together can be apart.
    const pinched = withPinch(openHand, 1);
    const run = (landmarks: number[], world: number[]) => {
        const tracker = new GestureTracker();
        return Array.from({ length: 4 }, (_, i) => tracker.update([{ handedness: "Right", landmarks, world }], i * 33)[0]!.pinching);
    };

    it("go by how far apart the fingers really are", () => {
        expect(run(openHand, pinched).at(-1)).toBe(true);
        expect(run(pinched, openHand).at(-1)).toBe(false);
    });
});

describe("thresholds", () => {
    it("keep a relaxed hand well clear of the release threshold", () => {
        for (const h of frames[0].hands) expect(pinchRatio(h.landmarks)).toBeGreaterThan(PINCH_END + 0.05);
    });
});

describe("pinch start position", () => {
    it("remembers where each pinch began, even after the hand moves", () => {
        const pinched = withPinch(openHand, 1);
        const states = replay([openHand, pinched, pinched, shift(pinched, 0.1, 0), shift(pinched, 0.2, 0)]);
        const last = states[states.length - 1]!;
        expect(last.pinchId).toBe(1);
        expect(last.startX).toBeCloseTo(states[2]!.x, 5);
        expect(last.x).toBeLessThan(last.startX);
    });
});
