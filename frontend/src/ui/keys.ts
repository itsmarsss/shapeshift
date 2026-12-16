// Keyboard shortcuts as this computer writes them: ⇧⌘Z on a Mac,
// Ctrl+Shift+Z on Windows, Linux and Chromebooks.

export const MAC = typeof navigator !== "undefined" && /mac|iphone|ipad|ipod/i.test(navigator.platform ?? "");

export function shortcut(key: string, { shift = false, mac = MAC }: { shift?: boolean; mac?: boolean } = {}) {
    if (mac) return `${shift ? "⇧" : ""}⌘${key}`;
    return `Ctrl+${shift ? "Shift+" : ""}${key}`;
}
