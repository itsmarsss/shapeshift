import { useEffect, useMemo } from "react";
import type { SceneDoc } from "@shapeshift/shared/scene/schema";
import { useThumbnails } from "../scene/useThumbnails";
import { loadCsg, useCsg } from "../scene/csg";

// Things to print have holes, and a picture drawn before the library that
// cuts them has loaded shows them solid. Starts loading it, and says when
// it's in, so those pictures can wait for it.
export function useCsgReady(): boolean {
    const ready = useCsg((s) => s.ready);
    useEffect(() => void loadCsg(), []);
    return ready;
}

const PREFIX = "shapeshift-thumb-v2:";
// Ids already stored this visit, so each picture is written once rather than
// every time another one finishes.
const stored = new Set<string>();

function read(id: string) {
    try {
        return sessionStorage.getItem(PREFIX + id);
    } catch {
        return null;
    }
}

// Pictures of the fixed samples and templates, kept for the visit, so going
// back to a page shows them straight away instead of drawing each one again.
// Pass a memoized list; ids must be unique across pages.
export function useCachedThumbnails(items: readonly { id: string; doc: SceneDoc }[]): (string | null)[] {
    const cached = useMemo(() => items.map((it) => read(it.id)), [items]);
    const docs = useMemo(() => items.map((it, i) => (cached[i] ? null : it.doc)), [items, cached]);
    const drawn = useThumbnails(docs);
    useEffect(() => {
        drawn.forEach((image, i) => {
            const id = items[i]?.id;
            if (!image || cached[i] || !id || stored.has(id)) return;
            stored.add(id);
            try {
                sessionStorage.setItem(PREFIX + id, image);
            } catch {
                // Storage is full or off; they'll just be drawn again.
            }
        });
    }, [drawn, cached, items]);
    return items.map((_, i) => cached[i] ?? drawn[i] ?? null);
}
