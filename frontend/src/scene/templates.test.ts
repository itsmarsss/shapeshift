import { beforeEach, describe, expect, it } from "vitest";
import { SceneDoc } from "@shapeshift/shared/scene/schema";
import { emptyDoc, useScene } from "./store";
import { PRINT_TEMPLATES, TEMPLATES, applyTemplate, findTemplate } from "./templates";
import { checkScene } from "./checks";
import { loadCsg } from "./csg";
import { cutGeometries } from "./holes";
import { printableBounds, startingPrintSize } from "./io";

const s = () => useScene.getState();
const named = (name: string) => s().doc.objects.find((o) => o.name === name)!;

beforeEach(() => s().load(emptyDoc()));

describe("templates", () => {
    it.each([...TEMPLATES, ...PRINT_TEMPLATES].map((t) => [t.name, t] as const))("%s builds a valid scene", (_, template) => {
        const results = s().run([{ type: "clear" }, ...template.commands]);
        expect(results.filter((r) => !r.ok)).toEqual([]);
        expect(SceneDoc.safeParse(s().doc).success).toBe(true);
        expect(s().doc.objects.length).toBeGreaterThan(0);
    });

    it("finds templates by id for links, printable ones too", () => {
        expect(findTemplate("snowman")?.name).toBe("Snowman");
        expect(findTemplate("keychain")?.name).toBe("Name keychain");
        expect(findTemplate("nope")).toBeUndefined();
        expect(findTemplate(null)).toBeUndefined();
        const ids = [...TEMPLATES, ...PRINT_TEMPLATES].map((t) => t.id);
        expect(new Set(ids).size).toBe(ids.length);
    });
});

describe("things to print", () => {
    it.each(PRINT_TEMPLATES.map((t) => [t.name, t] as const))("%s rests on the bed with nothing floating, sunken or colliding", (_, template) => {
        applyTemplate(template);
        expect(checkScene(s().doc)).toEqual([]);
        // Flat on the bed: the lowest solid point is the ground.
        const { box } = printableBounds(s().doc);
        expect(box.min.y).toBeCloseTo(0, 5);
    });

    it.each(PRINT_TEMPLATES.map((t) => [t.name, t] as const))("%s starts the print dialog at a size that fits in a hand", (_, template) => {
        applyTemplate(template);
        const { box } = printableBounds(s().doc);
        const size = box.getSize(box.min.clone());
        const mm = startingPrintSize(Math.max(size.x, size.y, size.z), s().doc.printScale);
        expect(mm).toBeGreaterThanOrEqual(40);
        expect(mm).toBeLessThanOrEqual(120);
    });

    it("opens the keychain with its name picked, ready to type over", () => {
        const id = applyTemplate(findTemplate("keychain")!);
        const name = named("Name");
        expect(id).toBe(name.id);
        expect(s().selectedIds).toEqual([name.id]);
        expect(name.geometry.type).toBe("text");
        // A 52 mm tag.
        expect(startingPrintSize(5.2, s().doc.printScale)).toBe(52);
    });

    it("would notice a name lifted off the keychain", () => {
        applyTemplate(findTemplate("keychain")!);
        s().run({ type: "transform", target: "Name", position: [0, 0.3, 0], relative: true });
        expect(checkScene(s().doc).map((i) => i.kind)).toEqual(["floating"]);
    });

    it("opens a scene template with nothing picked", () => {
        expect(applyTemplate(findTemplate("snowman")!)).toBeNull();
        expect(s().selectedIds).toEqual([]);
    });

    it("cuts the keychain's ring hole out of its rounded tag", async () => {
        await loadCsg();
        applyTemplate(findTemplate("keychain")!);
        const tag = named("Tag");
        expect(tag.geometry).toMatchObject({ type: "box", radius: 1 });
        const cut = cutGeometries(s().doc.objects).get(tag.id);
        expect(cut?.getAttribute("position").count).toBeGreaterThan(0);
    });

    it("forgets the print size when the scene is cleared or another template opens, and undo brings it back", () => {
        applyTemplate(findTemplate("coaster")!);
        expect(s().doc.printScale).toBe(10);
        applyTemplate(findTemplate("snowman")!);
        expect(s().doc.printScale).toBeUndefined();
        s().undo();
        expect(s().doc.printScale).toBe(10);
        s().redo();
        expect(s().doc.printScale).toBeUndefined();
        s().undo();
        s().run({ type: "clear" });
        expect(s().doc.printScale).toBeUndefined();
    });
});
