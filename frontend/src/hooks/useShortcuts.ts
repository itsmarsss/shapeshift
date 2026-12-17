import { useEffect } from "react";
import { startEditPoints, stopEditPoints } from "../scene/editPoints";
import { startLook, stopLook, toggleLook } from "../scene/look";
import { useScene } from "../scene/store";
import { PRIMITIVES } from "@shapeshift/shared/scene/schema";
import { addShape, dropSelection, duplicateSelection, groupSelection, removeSelection, selectAll, stopIfLocked, ungroupSelection } from "../scene/selection";
import { useTools } from "../viewport/tools";
import { useUI } from "../ui/store";
import { frameSelection, useCameraAngles } from "../viewport/frame";
import { nudgeDirection, nudgeSelection, type Arrow } from "../scene/nudge";

const TRANSFORM_KEYS = { w: "translate", e: "rotate", r: "scale" } as const;

// A focused button or tab, which Enter and Space press themselves.
function onControl(target: EventTarget | null) {
    return !!(target as HTMLElement | null)?.closest?.("button, a, [role='button'], [role='tab'], summary");
}

// A dialog is open over the editor (every Modal is aria-modal). Its keys are
// its own: number keys mustn't add shapes behind it, nor Delete remove them.
function dialogOpen() {
    return !!document.querySelector("[role='dialog'][aria-modal='true']");
}

function isTyping(target: EventTarget | null) {
    const el = target as HTMLElement | null;
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

export function useShortcuts() {
    useEffect(() => {
        // Whether Space is being held to peek at the preview.
        let peeking = false;
        function onKeyDown(e: KeyboardEvent) {
            const s = useScene.getState();
            const ui = useUI.getState();
            const mod = e.metaKey || e.ctrlKey;
            const key = e.key.toLowerCase();

            if (mod && key === ",") {
                e.preventDefault();
                ui.setShowSettings(true);
                return;
            }
            if (isTyping(e.target) || ui.showSettings || ui.showOnboarding || dialogOpen()) return;

            // "?" lists the keyboard shortcuts.
            if (e.key === "?" && !mod) {
                e.preventDefault();
                ui.openSettings("shortcuts");
                return;
            }

            // Arrow keys nudge the selection along the floor, one snap step
            // (or a tenth of a metre), ten times that with Shift. With Alt, up
            // and down raise and lower it instead. Nothing moves while
            // anything selected is locked.
            if (e.key.startsWith("Arrow") && !mod && s.selectedIds.length && s.mode === "object") {
                if (stopIfLocked()) {
                    e.preventDefault();
                    return;
                }
                const step = (s.snap.enabled ? s.snap.translate : 0.1) * (e.shiftKey ? 10 : 1);
                const arrow = e.key as Arrow;
                let offset: [number, number, number];
                if (e.altKey && (arrow === "ArrowUp" || arrow === "ArrowDown")) offset = [0, arrow === "ArrowUp" ? step : -step, 0];
                else {
                    const [x, z] = nudgeDirection(arrow, useCameraAngles.getState().azimuth);
                    offset = [x * step, 0, z * step];
                }
                if (nudgeSelection(offset)) e.preventDefault();
                return;
            }

            if (mod && key === "z") {
                e.preventDefault();
                if (e.shiftKey) s.redo();
                else s.undo();
            } else if (mod && key === "y") {
                e.preventDefault();
                s.redo();
            } else if (mod && key === "d" && s.selectedId) {
                e.preventDefault();
                duplicateSelection();
            } else if (mod && key === "g") {
                e.preventDefault();
                if (e.shiftKey) ungroupSelection();
                else groupSelection();
            } else if (mod && key === "a") {
                e.preventDefault();
                selectAll();
            } else if ((key === "delete" || key === "backspace") && s.selectedId) {
                e.preventDefault();
                removeSelection();
            } else if (mod && key === "l") {
                e.preventDefault();
                ui.setShowChat(true);
                setTimeout(() => document.querySelector<HTMLTextAreaElement>("[data-chat-input]")?.focus(), 50);
            } else if (!mod && /^[1-6]$/.test(key) && s.mode !== "render") {
                addShape(PRIMITIVES[Number(key) - 1]);
            } else if (!mod && key === "d" && s.selectedIds.length && s.mode === "object") {
                if (!stopIfLocked()) dropSelection();
            } else if (key === "escape") {
                if (useTools.getState().tool !== "select") useTools.getState().setTool("select");
                else if (s.mode === "render") stopLook();
                else if (s.mode === "edit") stopEditPoints();
                else s.select(null);
            } else if (key === "enter" && !mod && s.mode === "object" && s.selectedIds.length === 1 && !onControl(e.target)) {
                startEditPoints();
            } else if (!mod && key === "p") {
                toggleLook();
            } else if (key === " " && !mod && !e.repeat && s.mode !== "render" && !onControl(e.target)) {
                // Held, Space peeks at the preview until it's let go.
                e.preventDefault();
                peeking = true;
                startLook();
            } else if (!mod && key === "f") {
                frameSelection();
            } else if (!mod && key in TRANSFORM_KEYS) {
                // The same key again puts the precise arrows away.
                const next = TRANSFORM_KEYS[key as keyof typeof TRANSFORM_KEYS];
                s.setTransformMode(s.transformMode === next ? null : next);
            }
        }
        const onKeyUp = (e: KeyboardEvent) => {
            if (e.key.startsWith("Arrow")) useScene.getState().endCoalesce();
            if (e.key === " " && peeking) {
                peeking = false;
                stopLook();
            }
        };
        // Space let go while the window was in the background never arrives.
        const onBlur = () => {
            if (!peeking) return;
            peeking = false;
            stopLook();
        };
        window.addEventListener("keydown", onKeyDown);
        window.addEventListener("keyup", onKeyUp);
        window.addEventListener("blur", onBlur);
        return () => {
            window.removeEventListener("blur", onBlur);
            window.removeEventListener("keydown", onKeyDown);
            window.removeEventListener("keyup", onKeyUp);
        };
    }, []);
}
