import type { Geometry, Vec3 } from "@shapeshift/shared/scene/schema";
import { useScene } from "../scene/store";
import { isAnimated } from "../scene/timeline";

// At the end of a resize: moves one shape's stretch into its sizes, as part
// of the same undo step (`coalesce` is the drag's). Animated shapes keep
// their scale, since their keyframes are in scale.
export function settleScale(id: string, coalesce: string) {
    const s = useScene.getState();
    const o = s.doc.objects.find((x) => x.id === id);
    if (!o || isAnimated(id)) return;
    const baked = bakeScale(o.geometry, o.scale);
    if (!baked) return;
    s.run(
        [
            { type: "geometry", target: id, geometry: baked.geometry },
            { type: "transform", target: id, scale: baked.scale },
        ],
        { coalesce, select: false },
    );
}

// After a size handle drag, the stretch goes into the shape's own sizes (its
// width, height, radius...) so the inspector shows the real size. Whatever
// a shape has no matching size for stays as scale. Null when nothing moves over.
export function bakeScale(geometry: Geometry, scale: Vec3): { geometry: Geometry; scale: Vec3 } | null {
    const [sx, sy, sz] = scale.map(Math.abs);
    const sign = scale.map((s) => (s < 0 ? -1 : 1)) as Vec3;
    const same = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, a, b);
    // Round shapes take one radius across, so only an even stretch moves over.
    const round = same(sx, sz);
    const even = round && same(sx, sy);
    const out: Vec3 = [...scale];
    const take = (i: 0 | 1 | 2) => {
        out[i] = sign[i];
        return [sx, sy, sz][i];
    };
    if ([sx, sy, sz].every((s) => same(s, 1))) return null;
    const g = { ...geometry } as Geometry;
    switch (g.type) {
        case "box":
        case "wedge":
        case "roof":
        case "pyramid":
            g.width *= take(0);
            g.height *= take(1);
            g.depth *= take(2);
            break;
        case "plane":
            g.width *= take(0);
            g.height *= take(1);
            break;
        case "cylinder":
            g.height *= take(1);
            if (round) {
                const s = take(0);
                take(2);
                g.radiusTop *= s;
                g.radiusBottom *= s;
            }
            break;
        case "cone":
        case "paraboloid":
        case "polygon":
        case "tube":
        case "star":
            g.height *= take(1);
            if (round) {
                const s = take(0);
                take(2);
                g.radius *= s;
                if (g.type === "tube") g.thickness *= s;
                if (g.type === "star") g.innerRadius *= s;
            }
            break;
        case "sphere":
        case "halfSphere":
        case "torus":
            if (!even) return null;
            g.radius *= take(0);
            take(1);
            take(2);
            if (g.type === "torus") g.tube *= sx;
            break;
        default:
            return null;
    }
    if (out.every((v, i) => v === scale[i])) return null;
    return { geometry: g, scale: out };
}
