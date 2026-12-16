import { beforeEach, describe, expect, it } from "vitest";
import { emptyDoc, useScene } from "../scene/store";
import { applyTemplate, findTemplate } from "../scene/templates";
import { checkScene } from "../scene/checks";
import { printableBounds, startingPrintSize } from "../scene/io";
import { formatLength, lengthUnit } from "./units";

const s = () => useScene.getState();

beforeEach(() => s().load(emptyDoc()));

describe("lengths", () => {
    it("read in the Settings units, one unit a metre, in other scenes", () => {
        expect(formatLength(1.5, lengthUnit("m"))).toBe("1.5 m");
        expect(formatLength(1.5, lengthUnit("cm"))).toBe("150 cm");
        expect(formatLength(1.5, lengthUnit("mm"))).toBe("1500 mm");
    });

    it("read in mm at the print scale in a scene made for printing", () => {
        expect(formatLength(1, lengthUnit("m", true))).toBe("100 mm");
        expect(formatLength(0.123, lengthUnit("cm", true))).toBe("12.3 mm");
    });

    it("typed in mm set the size that prints", () => {
        s().run([{ type: "forPrint", on: true }, { type: "add", primitive: "box", name: "Box", geometry: { type: "box", width: 0.2, height: 0.2, depth: 0.2 } }]);
        const box = s().doc.objects[0];
        const unit = lengthUnit("m", s().doc.forPrint);
        // What the Size fields do with a typed 35.
        s().run({ type: "geometry", target: box.id, geometry: { type: "box", width: 35 / unit.perUnit, height: 0.2, depth: 0.2 } });
        const width = (s().doc.objects[0].geometry as { width: number }).width;
        expect(width * unit.perUnit).toBeCloseTo(35, 9);
        expect(formatLength(width, unit)).toBe("35 mm");
        const { box: bounds } = printableBounds(s().doc);
        expect(startingPrintSize(bounds.max.x - bounds.min.x, s().doc.forPrint)).toBe(35);
    });
});

describe("new shapes in a scene made for printing", () => {
    it("start at 20 mm, resting on the bed", () => {
        s().run([{ type: "forPrint", on: true }, { type: "add", primitive: "box" }]);
        const box = s().doc.objects[0];
        expect(box.geometry).toMatchObject({ type: "box", width: 0.2, height: 0.2, depth: 0.2 });
        expect(box.position[1]).toBeCloseTo(0.1, 9);
    });

    it("keep their usual size elsewhere", () => {
        s().run({ type: "add", primitive: "box" });
        expect(s().doc.objects[0].geometry).toMatchObject({ width: 1, height: 1, depth: 1 });
    });

    it("land beside a print, not on it", () => {
        applyTemplate(findTemplate("coaster")!);
        for (const primitive of ["box", "sphere", "star"] as const) s().run({ type: "add", primitive });
        expect(checkScene(s().doc)).toEqual([]);
    });
});
