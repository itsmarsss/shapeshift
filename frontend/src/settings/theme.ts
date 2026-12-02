import { useEffect, useState } from "react";
import { useSettings } from "./store";
import { PALETTE } from "../ui/palette";

export type ResolvedTheme = "dark" | "light";

const query = () => window.matchMedia("(prefers-color-scheme: light)");

export function useResolvedTheme(): ResolvedTheme {
    const theme = useSettings((s) => s.theme);
    const [system, setSystem] = useState<ResolvedTheme>(() => (query().matches ? "light" : "dark"));
    useEffect(() => {
        const mq = query();
        const onChange = () => setSystem(mq.matches ? "light" : "dark");
        mq.addEventListener("change", onChange);
        return () => mq.removeEventListener("change", onChange);
    }, []);
    return theme === "system" ? system : theme;
}

// Palette colors for the current theme, for the 3D view.
export function usePalette() {
    return PALETTE[useResolvedTheme()];
}

export const SCENE_COLORS: Record<ResolvedTheme, { background: string; cell: string; section: string; ground: string; handle: string }> = {
    dark: { background: "#0d0e10", cell: "#24262b", section: "#34373e", ground: "#30333a", handle: "#c8ccd4" },
    light: { background: "#ececef", cell: "#d6d7db", section: "#b9bbc1", ground: "#b9bbc1", handle: "#ffffff" },
};

// The 3D view's backdrop: a soft gradient, lighter where the scene sits,
// so shapes read as standing in a space rather than on a flat sheet.
export const SCENE_BACKDROP: Record<ResolvedTheme, string> = {
    dark: "radial-gradient(ellipse 90% 70% at 50% 45%, #1a1b20 0%, #0d0e10 100%)",
    light: "radial-gradient(ellipse 90% 70% at 50% 45%, #f6f6f8 0%, #e3e4e8 100%)",
};
