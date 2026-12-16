import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { SceneDoc } from "@shapeshift/shared/scene/schema";
import { emptyDoc, useScene } from "./store";
import { canPick, hiddenCount, nextFlag, pickableIds, shownObjects, withoutHidden } from "./visibility";
import { selectAll, setHidden, setLocked, showAll } from "./selection";
import { printableBounds, stlBuffer, toThreeScene } from "./io";
import { checkScene } from "./checks";
import { describeCommand, describeObject } from "../assistant/assistant";
import { ClientMessage } from "@shapeshift/shared/collab/protocol";
import { diffDocs } from "./diff";
import { diffToOps } from "../collab/ops";

const s = () => useScene.getState();
const get = (name: string) => s().doc.objects.find((o) => o.name === name)!;

beforeEach(() => {
    s().load(emptyDoc());
    s().run([
        { type: "add", primitive: "box", name: "Table", position: [0, 0.5, 0] },
        { type: "add", primitive: "sphere", name: "Ball", position: [4, 0.5, 0] },
        { type: "add", primitive: "box", name: "Leg", position: [-4, 0.5, 0], group: "Chair" },
        { type: "add", primitive: "box", name: "Seat", position: [-4, 1.5, 0], group: "Chair" },
    ]);
    s().select(null);
});

describe("hide and lock commands", () => {
    it("sets and clears the flags, leaving no key behind when off", () => {
        s().run({ type: "hide", targets: ["Ball"], hidden: true });
        s().run({ type: "lock", targets: [get("Table").id], locked: true });
        expect(get("Ball").hidden).toBe(true);
        expect(get("Table").locked).toBe(true);
        s().run({ type: "hide", targets: ["Ball"], hidden: false });
        s().run({ type: "lock", targets: ["Table"], locked: false });
        expect("hidden" in get("Ball")).toBe(false);
        expect("locked" in get("Table")).toBe(false);
    });

    it("sets every member of a group named as a target", () => {
        s().run({ type: "hide", targets: ["Chair"], hidden: true });
        expect(get("Leg").hidden).toBe(true);
        expect(get("Seat").hidden).toBe(true);
        expect(get("Table").hidden).toBeUndefined();
    });

    it("is one undo step, and redo puts it back", () => {
        const before = s().past.length;
        s().run({ type: "lock", targets: ["Table", "Chair"], locked: true });
        expect(s().past.length).toBe(before + 1);
        s().undo();
        expect(get("Table").locked).toBeUndefined();
        expect(get("Seat").locked).toBeUndefined();
        s().redo();
        expect(get("Seat").locked).toBe(true);
    });

    it("adds no history when nothing changes", () => {
        s().run({ type: "hide", targets: ["Ball"], hidden: true });
        const before = s().past.length;
        s().run({ type: "hide", targets: ["Ball"], hidden: true });
        s().run({ type: "lock", targets: ["Ball"], locked: false });
        expect(s().past.length).toBe(before);
    });

    it("fails for a name that isn't there", () => {
        const [result] = s().run({ type: "hide", targets: ["Nope"], hidden: true });
        expect(result.ok).toBe(false);
    });

    it("gives copies a fresh start: shown and unlocked", () => {
        s().run({ type: "lock", targets: ["Table"], locked: true });
        s().run({ type: "hide", targets: ["Table", "Chair"], hidden: true });
        s().run({ type: "duplicate", target: "Table" });
        s().run({ type: "duplicate", target: "Chair" });
        s().run({ type: "array", target: "Ball", count: 2, layout: "row" });
        const copies = s().doc.objects.slice(4);
        expect(copies).toHaveLength(4);
        for (const o of copies) {
            expect(o.hidden).toBeUndefined();
            expect(o.locked).toBeUndefined();
        }
    });

    it("keeps saved scenes from before working, and keeps the flags in new ones", () => {
        const old = { version: 2, objects: [{ ...get("Ball") }] };
        expect(SceneDoc.parse(old).objects[0]).not.toHaveProperty("hidden");
        s().run({ type: "hide", targets: ["Ball"], hidden: true });
        s().run({ type: "lock", targets: ["Ball"], locked: true });
        const parsed = SceneDoc.parse(JSON.parse(JSON.stringify(s().doc)));
        expect(parsed.objects.find((o) => o.name === "Ball")).toMatchObject({ hidden: true, locked: true });
    });

    it("syncs to a live room, turning off as well as on", () => {
        const sent = (before: SceneDoc) => {
            const ops = diffToOps(diffDocs(before, s().doc));
            // The room checks every message against the shared schema.
            const parsed = ClientMessage.parse({ type: "ops", id: "1", ops });
            if (parsed.type !== "ops") throw new Error("not ops");
            return parsed.ops.objects.upsert.map((u) => u.entity);
        };
        let before = s().doc;
        s().run({ type: "hide", targets: ["Ball"], hidden: true });
        s().run({ type: "lock", targets: ["Ball"], locked: true });
        expect(sent(before)).toMatchObject([{ name: "Ball", hidden: true, locked: true }]);
        before = s().doc;
        s().run({ type: "hide", targets: ["Ball"], hidden: false });
        const [ball] = sent(before);
        expect(ball).not.toHaveProperty("hidden");
        expect(ball.locked).toBe(true);
    });

    it("reads well in the activity list and tells the assistant", () => {
        expect(describeCommand({ type: "hide", targets: [get("Ball").id], hidden: true }, s().doc)).toBe("Hid Ball");
        expect(describeCommand({ type: "hide", targets: ["Ball", "Table"], hidden: false }, s().doc)).toBe("Showed 2 items");
        expect(describeCommand({ type: "lock", targets: ["Table"], locked: true }, s().doc)).toBe("Locked Table");
        expect(describeCommand({ type: "lock", targets: ["Table"], locked: false }, s().doc)).toBe("Unlocked Table");
        s().run({ type: "hide", targets: ["Ball"], hidden: true });
        expect(describeObject(get("Ball"))).toContain("hidden by the user");
    });
});

describe("list actions", () => {
    it("hiding drops things from the selection", () => {
        s().selectMany([get("Ball").id, get("Table").id]);
        setHidden([get("Ball").id], true);
        expect(s().selectedIds).toEqual([get("Table").id]);
    });

    it("locking keeps the selection, so it can be unlocked", () => {
        s().select(get("Table").id);
        setLocked([get("Table").id], true);
        expect(s().selectedIds).toEqual([get("Table").id]);
    });

    it("show all shows everything in one undo step", () => {
        setHidden([get("Ball").id, get("Leg").id], true);
        expect(hiddenCount(s().doc.objects)).toBe(2);
        const before = s().past.length;
        showAll();
        expect(hiddenCount(s().doc.objects)).toBe(0);
        expect(s().past.length).toBe(before + 1);
    });

    it("a group's toggle turns all on unless all are on already", () => {
        const chair = () => s().doc.objects.filter((o) => o.group === "Chair");
        expect(nextFlag(chair(), "hidden")).toBe(true);
        setHidden([get("Leg").id], true);
        // Partly hidden: pressing hides the rest.
        expect(nextFlag(chair(), "hidden")).toBe(true);
        setHidden(chair().map((o) => o.id), true);
        expect(nextFlag(chair(), "hidden")).toBe(false);
    });
});

describe("picking rules", () => {
    it("only shown, unlocked objects can be picked in the view", () => {
        setHidden([get("Ball").id], true);
        setLocked([get("Table").id], true);
        expect(canPick(get("Ball"))).toBe(false);
        expect(canPick(get("Table"))).toBe(false);
        expect(canPick(get("Leg"))).toBe(true);
        expect([...pickableIds(s().doc.objects)].sort()).toEqual([get("Leg").id, get("Seat").id].sort());
    });

    it("select all leaves hidden and locked things out", () => {
        setHidden([get("Ball").id], true);
        setLocked([get("Table").id], true);
        selectAll();
        expect(s().selectedIds.sort()).toEqual([get("Leg").id, get("Seat").id].sort());
    });

    it("locked objects are still drawn; hidden ones aren't", () => {
        setHidden([get("Ball").id], true);
        setLocked([get("Table").id], true);
        expect(shownObjects(s().doc.objects).map((o) => o.name)).toEqual(["Table", "Leg", "Seat"]);
    });
});

describe("exports leave hidden things out", () => {
    beforeEach(() => {
        s().run({ type: "animate", target: "Ball", property: "position", keys: [{ time: 0, value: [4, 0.5, 0] }, { time: 1, value: [4, 2, 0] }] });
        setHidden([get("Ball").id], true);
    });

    it("drops hidden objects and their animation, and leaves the doc alone when none are hidden", () => {
        const out = withoutHidden(s().doc);
        expect(out.objects.map((o) => o.name)).toEqual(["Table", "Leg", "Seat"]);
        expect(out.animation.tracks).toHaveLength(0);
        expect(s().doc.objects).toHaveLength(4);
        showAll();
        expect(withoutHidden(s().doc)).toBe(s().doc);
    });

    it("GLB scenes and pictures skip them", () => {
        const names: string[] = [];
        toThreeScene(s().doc).traverse((o) => (o as THREE.Mesh).isMesh && names.push(o.name));
        expect(names).toEqual(["Table", "Leg", "Seat"]);
    });

    it("STL prints skip them, even when picked", async () => {
        expect(printableBounds(s().doc, [get("Ball").id]).objects).toHaveLength(0);
        const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
        const stl = await stlBuffer(s().doc, { size: 100 });
        const geometry = new STLLoader().parse(stl.buffer as ArrayBuffer);
        geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        // Chair at x -4.5 to Table at x 0.5: 5 wide is the longest side, so
        // the hidden Ball at x 4 isn't stretching the print.
        expect(box.max.x - box.min.x).toBeCloseTo(100, 3);
        expect(box.max.z - box.min.z).toBeCloseTo(40, 3);
    });

    it("build checks don't count them", () => {
        s().run({ type: "transform", target: "Ball", position: [4, 3, 0] });
        expect(checkScene(s().doc).some((i) => i.ids.includes(get("Ball").id))).toBe(false);
        showAll();
        expect(checkScene(s().doc).some((i) => i.ids.includes(get("Ball").id))).toBe(true);
    });
});
