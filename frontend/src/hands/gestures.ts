import { OneEuroFilter } from "./oneEuro";
import { handDistance } from "./depth";
import { Contact, handRatio, type ContactLimits } from "./contact";

export type Handedness = "Left" | "Right";
export type HandFrame = { handedness: Handedness; landmarks: number[]; world?: number[] };

export type HandState = {
    handedness: Handedness;
    pinching: boolean;
    x: number;
    y: number;
    pinchId: number;
    startX: number;
    startY: number;
    // Distance from the camera in meters, smoothed, or null if unknown.
    depth: number | null;
    // The distance when the current pinch started.
    startDepth: number | null;
    // The pinch began with the hand outside the camera margin, where the
    // cursor is pinned to the screen's edge and can't point at anything.
    offscreen: boolean;
};

// Thumb and index tips this close (as a share of the palm's length) are a
// pinch, and this far apart again let go of it.
export const PINCH_START = 0.2;
export const PINCH_END = 0.32;
// A quick close that stops just short of this still counts (see Contact).
export const PINCH_LOOSE = 0.3;
// How much past its tightest a pinch has to open to let go.
const RELEASE_GAP = 0.14;

export const tuning = { sensitivity: 1, smoothing: 0.5 };
const minCutoff = () => 3 - tuning.smoothing * 2.6;
const CONFIRM_FRAMES = 2;
// A hand not seen for this long has gone (a time, so a slow tracker doesn't
// hold on for half a second and a fast one doesn't give up in a blink).
const LOST_MS = 250;
// A hand's label (left or right) has to read the other way this many frames
// in a row before the track takes it: the tracker flips labels on one hand
// often, and a flip mustn't look like a new hand.
const RELABEL_FRAMES = 15;
// Between two frames, a wrist can't have moved further than this share of
// the picture; beyond it, it's a different hand.
const MATCH_RANGE = 0.3;
// How far in from each edge of the camera's view the screen's edge sits.
// Tracking gets shaky as a hand nears the edge of the picture, so the screen
// runs out well before the camera does.
export const MARGIN = 0.2;

const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_MCP = 5;
const INDEX_TIP = 8;

function point(l: number[], i: number) {
    return [l[i * 3], l[i * 3 + 1]] as const;
}

// How far apart the thumb and index tips are, as a share of the palm's length.
export const pinchRatio = (landmarks: number[], world?: number[]) => handRatio(landmarks, world, THUMB_TIP, INDEX_TIP);
export const PINCH: ContactLimits = { start: PINCH_START, loose: PINCH_LOOSE, end: PINCH_END, gap: RELEASE_GAP, confirm: CONFIRM_FRAMES };

const remap = (v: number) => Math.min(1, Math.max(0, (v - MARGIN) / (1 - MARGIN * 2)));
const onscreen = (v: number) => v >= MARGIN && v <= 1 - MARGIN;

// One hand, followed from frame to frame.
//
// The cursor sits where the thumb and index tips meet, but it's anchored on
// the index knuckle, which doesn't move when the fingers close: the knuckle
// plus an offset to the tips that is only updated while the hand is clearly
// open. Pinching and letting go then leave the cursor where it was, instead
// of hopping it 50-80 px and turning the release into a drag.
class HandTrack {
    label: Handedness = "Right";
    pinching = false;
    present = false;
    // The last pinch reading, for the diagnostics view.
    ratio = Infinity;
    // Where the wrist was last seen, in the picture, to recognize the hand next frame.
    wrist: readonly [number, number] = [0.5, 0.5];
    private lastSeen = -Infinity;
    private relabel = 0;
    flips = 0;
    private contact = new Contact(PINCH);
    private fx = new OneEuroFilter(1.2, 6);
    private fy = new OneEuroFilter(1.2, 6);
    private offset: [number, number] = [0, 0];
    private offsetKnown = false;
    x = 0.5;
    y = 0.5;
    pinchId = 0;
    startX = 0.5;
    startY = 0.5;
    offscreen = false;
    depth: number | null = null;
    startDepth: number | null = null;
    // Steadier than x and y: distance is the noisiest thing a webcam measures.
    // Still, a deliberate reach (around 0.3 m/s) opens the filter up enough
    // that pushing doesn't lag behind the hand.
    private fz = new OneEuroFilter(0.6, 1.5);

    update(frame: HandFrame | undefined, time: number, aspect = 16 / 9) {
        if (!frame) {
            if (this.present && time - this.lastSeen > LOST_MS) this.leave();
            return;
        }
        if (!this.present) {
            this.label = frame.handedness;
            this.relabel = 0;
            this.offsetKnown = false;
        } else if (frame.handedness !== this.label) {
            // The same hand, read the other way: only a steady reading, while
            // nothing is held, changes which hand this counts as.
            this.flips++;
            if (++this.relabel >= RELABEL_FRAMES && !this.pinching) {
                this.label = frame.handedness;
                this.relabel = 0;
            }
        } else this.relabel = 0;
        this.lastSeen = time;
        this.present = true;
        this.wrist = point(frame.landmarks, WRIST);

        const ratio = pinchRatio(frame.landmarks, frame.world);
        this.ratio = ratio;
        const thumb = point(frame.landmarks, THUMB_TIP);
        const index = point(frame.landmarks, INDEX_TIP);
        const knuckle = point(frame.landmarks, INDEX_MCP);
        const mid = [(thumb[0] + index[0]) / 2, (thumb[1] + index[1]) / 2];
        if (!this.pinching && (ratio > PINCH_END * tuning.sensitivity || !this.offsetKnown)) {
            this.offset = [mid[0] - knuckle[0], mid[1] - knuckle[1]];
            this.offsetKnown = true;
        }
        const rawX = 1 - (knuckle[0] + this.offset[0]);
        const rawY = knuckle[1] + this.offset[1];
        this.fx.minCutoff = this.fy.minCutoff = minCutoff();
        this.x = remap(this.fx.filter(rawX, time));
        this.y = remap(this.fy.filter(rawY, time));

        const distance = handDistance(frame.landmarks, frame.world, aspect);
        this.depth = distance === null ? null : this.fz.filter(distance, time);

        const was = this.pinching;
        this.pinching = this.contact.update(ratio, time, tuning.sensitivity);
        if (this.pinching && !was) {
            this.pinchId++;
            this.startX = this.x;
            this.startY = this.y;
            this.startDepth = this.depth;
            this.offscreen = !onscreen(rawX) || !onscreen(rawY);
        }
    }

    private leave() {
        this.present = false;
        this.pinching = false;
        this.contact.reset();
        this.fx.reset();
        this.fy.reset();
        this.fz.reset();
        this.depth = null;
        this.offsetKnown = false;
    }

    state(): HandState {
        return {
            handedness: this.label,
            pinching: this.pinching,
            x: this.x,
            y: this.y,
            pinchId: this.pinchId,
            startX: this.startX,
            startY: this.startY,
            depth: this.depth,
            startDepth: this.startDepth,
            offscreen: this.offscreen,
        };
    }
}

const dist = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Follows up to two hands. Each frame's hands are matched to the tracks by
// where their wrists are, nearest first, so a hand keeps its track (and its
// pinch) even when the tracker's left/right label flips or two hands get the
// same label. A hand with no track nearby starts on a free one.
export class GestureTracker {
    private tracks = [new HandTrack(), new HandTrack()];
    // Frames so far where a hand's label disagreed with its track.
    flips = 0;

    // The pinch reading of each hand on screen, for the diagnostics view.
    readings(): { label: Handedness; ratio: number; pinching: boolean }[] {
        return this.tracks.filter((t) => t.present).map((t) => ({ label: t.label, ratio: t.ratio, pinching: t.pinching }));
    }

    update(frames: HandFrame[], time: number, aspect?: number): HandState[] {
        const matched = new Map<HandTrack, HandFrame>();
        const taken = new Set<HandFrame>();
        const pairs: { track: HandTrack; frame: HandFrame; d: number }[] = [];
        for (const track of this.tracks)
            if (track.present) for (const frame of frames) pairs.push({ track, frame, d: dist(track.wrist, point(frame.landmarks, WRIST)) });
        pairs.sort((a, b) => a.d - b.d);
        for (const { track, frame, d } of pairs) {
            if (d > MATCH_RANGE || matched.has(track) || taken.has(frame)) continue;
            matched.set(track, frame);
            taken.add(frame);
        }
        // New hands take a free track, the one whose last label matches first.
        for (const frame of frames) {
            if (taken.has(frame)) continue;
            const free = this.tracks.filter((t) => !matched.has(t) && !t.present);
            const track = free.find((t) => t.label === frame.handedness) ?? free[0];
            if (!track) continue;
            matched.set(track, frame);
            taken.add(frame);
        }
        for (const track of this.tracks) track.update(matched.get(track), time, aspect);
        this.flips = this.tracks.reduce((n, t) => n + t.flips, 0);
        return this.tracks
            .filter((t) => t.present)
            .sort((a, b) => (a.label === b.label ? a.x - b.x : a.label < b.label ? -1 : 1))
            .map((t) => t.state());
    }
}
