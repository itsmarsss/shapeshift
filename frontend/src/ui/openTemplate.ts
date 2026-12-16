import { applyTemplate, type Template } from "../scene/templates";
import { useScene } from "../scene/store";
import { hideGuide, showGuide, useGuide } from "../components/guideStore";
import { frameScene } from "../viewport/frame";
import { track } from "../telemetry";
import { isCompact } from "./compact";
import { useUI } from "./store";

// Opens a template in the editor, from the Templates dialog or a link. A
// template with a part to change first (the keychain's name) opens with it
// picked, its details showing and a pointer at the field to type in.
export function openTemplate(template: Template) {
    track("template_used", template.id);
    const focus = applyTemplate(template);
    frameScene();
    if (!focus || !template.focus) return;
    // On a phone the details cover the view; the picked part shows its bar instead.
    if (isCompact()) return;
    useUI.getState().setShowInspector(true);
    const guide = { target: '[data-guide="shape-text"]', text: template.focus.hint };
    showGuide(guide);
    // The pointer is about that part, so it goes once something else is picked
    // (or undo takes the template away), rather than hanging in the middle.
    const stop = useScene.subscribe((s) => {
        if (useGuide.getState().guide !== guide) return stop();
        if (s.selectedIds.length !== 1 || s.selectedIds[0] !== focus) {
            hideGuide();
            stop();
        }
    });
}
