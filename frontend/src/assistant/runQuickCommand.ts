import type { QuickCommand } from "./quickCommands";
import type { Command } from "@shapeshift/shared/scene/schema";
import { startEditPoints, stopEditPoints } from "../scene/editPoints";
import { startLook, stopLook } from "../scene/look";
import { useScene } from "../scene/store";
import { groupMembers } from "../scene/commands";
import { worldBounds } from "./assistant";
import { dropSelection, duplicateSelection, groupSelection, mirrorSelection, removeSelection, selectAll, selectionTargets, ungroupSelection } from "../scene/selection";
import { frameSelection, resetView } from "../viewport/frame";
import { useUI } from "../ui/store";

const MODE_NAME = { object: "Arrange", edit: "Editing points", render: "Preview" } as const;

// What a quick command did: `done` is false when it couldn't (nothing to
// undo, nothing picked), and `text` says what happened or why not.
export type QuickResult = { text: string; done: boolean };

const done = (text: string): QuickResult => ({ text, done: true });
const skipped = (text: string): QuickResult => ({ text, done: false });

// Resting on the ground: its lowest point within a couple of centimeters of it.
function onGround(target: string) {
    const doc = useScene.getState().doc;
    const one = doc.objects.find((o) => o.id === target);
    const parts = one ? [one] : groupMembers(doc, target);
    if (!parts.length) return false;
    const low = Math.min(...parts.map((o) => worldBounds(o).min[1]));
    return Math.abs(low) < 0.02;
}

// Scales what's selected about its middle, and keeps whatever sat on the
// ground sitting on it, all as one undo step.
function resize(factor: number) {
    const targets = selectionTargets();
    const grounded = targets.filter(onGround);
    const commands: Command[] = targets.map((target) => ({ type: "transform", target, scale: [factor, factor, factor], relative: true }));
    if (grounded.length) commands.push({ type: "drop", targets: grounded });
    useScene.getState().run(commands, { select: false });
}

/** Does a quick command and says what happened. */
export function runQuickCommand(command: QuickCommand): QuickResult {
    const scene = useScene.getState();
    const count = scene.selectedIds.length;
    const selected = count > 0;
    const it = count > 1 ? "them" : "it";
    switch (command.type) {
        case "undo":
            if (!scene.past.length) return skipped("Nothing to undo");
            scene.undo();
            return done("Undone");
        case "redo":
            if (!scene.future.length) return skipped("Nothing to redo");
            scene.redo();
            return done("Redone");
        case "delete":
            if (!selected) return skipped("Pick something to delete first");
            if (!removeSelection()) return skipped("It's locked. Unlock it in the list first");
            return done("Deleted");
        case "duplicate":
            if (!selected) return skipped("Pick something to duplicate first");
            duplicateSelection();
            return done("Duplicated");
        case "add":
            scene.run({ type: "add", primitive: command.primitive });
            return done("Added");
        case "color": {
            const ids = scene.doc.objects.filter((o) => scene.selectedIds.includes(o.id)).map((o) => o.id);
            if (!ids.length) return skipped("Pick a shape to color first");
            scene.run(
                ids.map((target): Command => ({ type: "material", target, color: command.color })),
                { select: false },
            );
            return done(`Made ${it} ${command.name}`);
        }
        case "mirror":
            if (!selected) return skipped("Pick something to mirror first");
            mirrorSelection(command.axis);
            return done(command.axis === "y" ? "Flipped upside down" : "Mirrored");
        case "drop":
            if (!selected) return skipped("Pick something to drop first");
            if (!dropSelection()) return skipped("It's locked. Unlock it in the list first");
            return done("Dropped to the ground");
        case "resize":
            if (!selected) return skipped("Pick something to resize first");
            resize(command.factor);
            return done(`Made ${it} ${command.factor > 1 ? "bigger" : "smaller"}`);
        case "rotate": {
            const targets = selectionTargets();
            if (!targets.length) return skipped("Pick something to turn first");
            scene.run(
                targets.map((target): Command => ({ type: "transform", target, rotation: [0, command.turn, 0], relative: true })),
                { select: false },
            );
            return done(`Turned ${it}`);
        }
        case "group":
            if (count < 2) return skipped("Pick two or more things to group");
            groupSelection();
            return done("Grouped");
        case "ungroup":
            if (!scene.doc.objects.some((o) => scene.selectedIds.includes(o.id) && o.group)) return skipped("Nothing picked is in a group");
            ungroupSelection();
            return done("Ungrouped");
        case "fit":
            frameSelection();
            return done("Fitted in view");
        case "resetView":
            resetView();
            return done("View reset");
        case "selectAll":
            selectAll();
            return done("Selected everything");
        case "deselect":
            scene.select(null);
            return done("Nothing selected");
        case "mode":
            if (command.mode === "edit") {
                startEditPoints();
                return useScene.getState().mode === "edit" ? done("Editing points") : skipped("Select one shape first");
            }
            if (command.mode === "render") startLook();
            else stopLook();
            if (command.mode === "object") stopEditPoints();
            return done(`${MODE_NAME[command.mode]} mode`);
        case "closeAssistant":
            useUI.getState().setShowChat(false);
            return done("");
    }
}
