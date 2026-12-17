import { createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { SceneDoc } from "@shapeshift/shared/scene/schema";
import { useScene } from "../scene/store";
import { frameScene } from "../viewport/frame";
import { track } from "../telemetry";

export const REMIX_KEY = "shapeshift-remix";

// A scene picked with "Remix" on a share page opens in the editor as a normal
// edit, so undo brings back whatever was there before.
export function openPendingRemix() {
    try {
        const raw = localStorage.getItem(REMIX_KEY);
        if (!raw) return;
        localStorage.removeItem(REMIX_KEY);
        const stored: unknown = JSON.parse(raw);
        // { title, doc }, or just the doc from before titles were kept.
        const wrapped = typeof stored === "object" && stored !== null && "doc" in stored;
        const doc = SceneDoc.safeParse(wrapped ? (stored as { doc: unknown }).doc : stored);
        if (!doc.success) return;
        const title = wrapped ? String((stored as { title?: unknown }).title ?? "") : "";
        const before = useScene.getState().doc;
        const hadWork = before.objects.length > 0 || before.lights.length > 0;
        // A remix is a new scene, so it mustn't autosave over a linked cloud scene.
        localStorage.removeItem("shapeshift-cloud-scene");
        useScene.getState().replaceDoc(doc.data);
        // The same scene opened again changes nothing, and Undo would then
        // take back an older edit instead.
        const replaced = hadWork && useScene.getState().doc !== before;
        // Waits for the camera if the view hasn't loaded yet.
        frameScene();
        track("remix_opened");
        // Someone's own work was there: say where it went, with a way back.
        if (replaced) void import("./RemixNotice").then(({ default: RemixNotice }) => showNotice(RemixNotice, title));
    } catch {
        // Nothing to open.
    }
}

// Shown on its own, beside the editor rather than inside it.
function showNotice(Notice: (props: { title: string; close: () => void }) => ReactNode, title: string) {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let open = true;
    const close = () => {
        if (!open) return;
        open = false;
        // After the current update, since it can be called while the editor renders.
        setTimeout(() => {
            root.unmount();
            host.remove();
        });
    };
    root.render(createElement(Notice, { title, close }));
}
