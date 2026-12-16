import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { SCENE_COLORS } from "../settings/theme";
import { framedCamera, isHelper, setClipStarter, setSnapshotTaker, setViewportCanvas, type ClipStarter } from "./snapshot";

// Mounted inside the Canvas. Renders straight to the canvas and reads it back
// in the same task, so the browser never shows the extra frame.
export function SnapshotBridge() {
    const gl = useThree((s) => s.gl);
    const scene = useThree((s) => s.scene);
    const camera = useThree((s) => s.camera);
    const get = useThree((s) => s.get);

    useEffect(() => {
        setSnapshotTaker(({ view, targets, maxSize = 768, format = "jpeg", supersample = 1, clean = false }) => {
            const canvas = gl.domElement;
            const pixelRatio = gl.getPixelRatio();
            if (supersample > 1) gl.setPixelRatio(pixelRatio * supersample);
            const aspect = canvas.width / Math.max(1, canvas.height);
            const shot = view === "current" ? camera : framedCamera(scene, view, aspect, targets);
            const hidden: THREE.Object3D[] = [];
            scene.traverse((o) => {
                if (o.visible && (isHelper(o) || (clean && o.userData.grid === true))) {
                    o.visible = false;
                    hidden.push(o);
                }
            });
            try {
                gl.render(scene, shot);
                const scale = Math.min(1, maxSize / Math.max(canvas.width, canvas.height));
                const out = document.createElement("canvas");
                out.width = Math.round(canvas.width * scale);
                out.height = Math.round(canvas.height * scale);
                const ctx = out.getContext("2d");
                if (ctx) {
                    // The 3D view is see-through over its backdrop, and JPEG has no
                    // see-through, so it would come out black. Paint the backdrop first.
                    if (format !== "png") {
                        ctx.fillStyle = SCENE_COLORS[document.documentElement.dataset.theme === "dark" ? "dark" : "light"].background;
                        ctx.fillRect(0, 0, out.width, out.height);
                    }
                    ctx.imageSmoothingQuality = "high";
                    ctx.drawImage(canvas, 0, 0, out.width, out.height);
                }
                return { dataUrl: out.toDataURL(`image/${format}`, 0.9), width: out.width, height: out.height };
            } catch {
                return null;
            } finally {
                for (const o of hidden) o.visible = true;
                if (supersample > 1) gl.setPixelRatio(pixelRatio);
                gl.render(scene, camera);
            }
        });
        setViewportCanvas(gl.domElement);
        return () => {
            setSnapshotTaker(null);
            setViewportCanvas(null);
        };
    }, [gl, scene, camera]);

    useEffect(() => {
        // For the clip, the drawing area takes the clip's size for a while.
        // The canvas is hidden meanwhile, so the stretched picture never shows;
        // the editor's own camera is never moved.
        const start: ClipStarter = (width, height) => {
            const canvas = gl.domElement;
            const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 40;
            const shot = new THREE.PerspectiveCamera(fov, width / height, 0.05, 500);
            const fit = () => {
                if (canvas.width === width && canvas.height === height) return;
                gl.setPixelRatio(1);
                gl.setSize(width, height, false);
            };
            canvas.style.visibility = "hidden";
            fit();
            let stopped = false;
            return {
                fov,
                frame(position, target, paint) {
                    if (stopped) return;
                    // The window may have been resized, which sets the canvas back.
                    fit();
                    shot.position.set(...position);
                    shot.lookAt(...target);
                    shot.updateMatrixWorld();
                    const hidden: THREE.Object3D[] = [];
                    scene.traverse((o) => {
                        if (o.visible && (isHelper(o) || o.userData.grid === true)) {
                            o.visible = false;
                            hidden.push(o);
                        }
                    });
                    try {
                        gl.render(scene, shot);
                        paint(canvas);
                    } finally {
                        for (const o of hidden) o.visible = true;
                    }
                },
                stop() {
                    if (stopped) return;
                    stopped = true;
                    const { size, viewport, invalidate } = get();
                    gl.setPixelRatio(viewport.dpr);
                    gl.setSize(size.width, size.height, false);
                    canvas.style.visibility = "";
                    invalidate();
                },
            };
        };
        setClipStarter(start);
        return () => setClipStarter(null);
    }, [gl, scene, camera, get]);

    return null;
}
