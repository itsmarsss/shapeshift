import { useScene } from "./store";
import type { Template } from "./templates";
import { frameScene } from "../viewport/frame";
import { track } from "../telemetry";

/** Puts a template in place of the scene, as one undo step, and frames it. */
export function applyTemplate(template: Template) {
    track("template_used", template.id);
    // One undo step, so undo brings back whatever was there before.
    useScene.getState().run([{ type: "clear" }, ...template.commands], { select: false });
    frameScene();
}
