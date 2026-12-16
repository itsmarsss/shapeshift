import { applyTemplate, type Template } from "../scene/templates";
import { showGuide } from "../components/guideStore";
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
    showGuide({ target: '[data-guide="shape-text"]', text: template.focus.hint });
}
