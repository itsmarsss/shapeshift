import { parseSceneFile } from "./io";
import { useScene } from "./store";
import { useSettings } from "../settings/store";
import { toast } from "../ui/toast";

const KEY = "shapeshift-scene";
// A saved scene that could not be read is kept here, not thrown away, so it
// can still be recovered by hand.
const BACKUP_KEY = "shapeshift-scene-backup";

export function startAutosave() {
    let saved: string | null = null;
    let readable = true;
    try {
        saved = localStorage.getItem(KEY);
        const doc = saved ? parseSceneFile(saved) : null;
        if (doc) useScene.getState().load(doc);
        else if (saved) readable = false;
    } catch {
        readable = false;
    }
    if (!readable && saved) {
        // Removed first so the copy has room even when storage is nearly full.
        try {
            localStorage.removeItem(KEY);
            localStorage.setItem(BACKUP_KEY, saved);
        } catch {
            // Storage is unavailable; nothing more to do.
        }
    }

    // Say once when saving fails (full storage, a big import), so nobody
    // thinks the work is kept. The next save that works resets it.
    let warned = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    return useScene.subscribe((state, prev) => {
        if (state.doc === prev.doc || !useSettings.getState().autosave) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
            try {
                localStorage.setItem(KEY, JSON.stringify(state.doc));
                warned = false;
            } catch (error) {
                console.warn("Autosave failed", error);
                if (!warned) {
                    warned = true;
                    toast("Couldn't save this scene in the browser. Download the scene file or sign in to keep it.", undefined, 15000);
                }
            }
        }, 300);
    });
}
