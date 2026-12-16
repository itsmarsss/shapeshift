import { useEffect, useMemo } from "react";
import type { SceneDoc } from "@shapeshift/shared/scene/schema";
import { useThumbnails } from "../scene/useThumbnails";

const PREFIX = "shapeshift-thumb-v1:";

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
            if (!image || cached[i] || !items[i]) return;
            try {
                sessionStorage.setItem(PREFIX + items[i].id, image);
            } catch {
                // Storage is full or off; they'll just be drawn again.
            }
        });
    }, [drawn, cached, items]);
    return items.map((_, i) => cached[i] ?? drawn[i] ?? null);
}
