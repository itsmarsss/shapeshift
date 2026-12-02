import { useMemo } from "react";
import { useThree } from "@react-three/fiber";

// Whether the view can afford its extras: soft contact shadows and the faint
// reflective surround. Not on a software renderer (no graphics card, as in a
// headless browser or a remote desktop), where drawing the scene twice a
// frame makes everything crawl, and not on the Fast quality setting.
export function useRichLighting(quality: string): boolean {
    const gl = useThree((s) => s.gl);
    const software = useMemo(() => {
        try {
            const ctx = gl.getContext();
            const ext = ctx.getExtension("WEBGL_debug_renderer_info");
            const name = String(ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER));
            return /swiftshader|llvmpipe|software|mesa offscreen|microsoft basic render/i.test(name);
        } catch {
            return false;
        }
    }, [gl]);
    return !software && quality !== "performance";
}
