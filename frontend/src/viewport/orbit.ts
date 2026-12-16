// The camera path for a spinning clip: one full turn around the scene at a
// steady speed, ending exactly where it started so the video loops.

export type Vec3 = [number, number, number];

export type ClipShape = "square" | "tall";

export const CLIP_SIZES: Record<ClipShape, { width: number; height: number }> = {
    square: { width: 1080, height: 1080 },
    tall: { width: 1080, height: 1920 },
};

export const CLIP_SECONDS = 5;

export type Orbit = {
    // What the camera looks at and circles around.
    center: Vec3;
    distance: number;
    // Where the turn starts, around the up axis (the same angle the camera
    // controls call azimuth: 0 looks from the front, +z).
    azimuth: number;
    // Angle down from straight up; stays the same for the whole turn.
    polar: number;
};

// The camera's tilt is kept between these, so the clip never looks straight
// down or skims the floor.
const HIGHEST = 0.9;
const LOWEST = 1.35;

// How far back the camera sits so a ball of this radius fits in a frame of
// this shape, whichever way the camera faces. `fov` is the vertical field of
// view in degrees.
export function orbitDistance(radius: number, fov: number, aspect: number) {
    const vertical = (fov * Math.PI) / 180;
    const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspect);
    const fit = Math.min(vertical, horizontal);
    // A little room around the edges.
    return (Math.max(radius, 0.25) / Math.sin(fit / 2)) * 1.1;
}

// A turn around a box (the scene's bounds), starting from the camera's
// current angles so the clip begins from the view people were looking at.
export function orbitAround(box: { min: Vec3; max: Vec3 }, fov: number, aspect: number, azimuth: number, polar: number): Orbit {
    const center: Vec3 = [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2];
    const radius = Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]) / 2;
    return {
        center,
        distance: orbitDistance(radius, fov, aspect),
        azimuth: Number.isFinite(azimuth) ? azimuth : 0,
        polar: Math.min(LOWEST, Math.max(HIGHEST, Number.isFinite(polar) ? polar : 1.1)),
    };
}

// How far through the clip a moment is, from 0 to 1.
export function clipProgress(elapsedMs: number, seconds = CLIP_SECONDS) {
    return Math.min(1, Math.max(0, elapsedMs / (seconds * 1000)));
}

// The turn angle at a point in the clip (0 to 1): a straight line from the
// start to one full turn later, so the speed never changes.
export function orbitAngle(orbit: Orbit, progress: number) {
    return orbit.azimuth + Math.min(1, Math.max(0, progress)) * Math.PI * 2;
}

// Where the camera is at a point in the clip.
export function orbitPosition(orbit: Orbit, progress: number): Vec3 {
    const angle = orbitAngle(orbit, progress);
    const across = orbit.distance * Math.sin(orbit.polar);
    return [orbit.center[0] + across * Math.sin(angle), orbit.center[1] + orbit.distance * Math.cos(orbit.polar), orbit.center[2] + across * Math.cos(angle)];
}

// The small "tryshapeshift.com" label in the clip's bottom-right corner,
// sized from the frame's width so square and tall clips match.
export function badgeLayout(width: number, height: number, textWidth: number) {
    const unit = width / 1080;
    const font = Math.round(28 * unit);
    const padX = Math.round(14 * unit);
    const padY = Math.round(9 * unit);
    const margin = Math.round(36 * unit);
    const w = Math.ceil(textWidth) + padX * 2;
    const h = font + padY * 2;
    return { font, radius: Math.round(8 * unit), x: width - margin - w, y: height - margin - h, width: w, height: h, textX: width - margin - padX, textY: height - margin - h / 2 };
}
