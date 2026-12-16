import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html, Line } from "@react-three/drei";
import * as THREE from "three";
import { X } from "@phosphor-icons/react";
import { useSettings } from "../settings/store";
import { usePalette } from "../settings/theme";
import { formatLength } from "../ui/units";
import { useTools } from "./tools";

const label: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "3px 4px 3px 8px",
    background: "var(--surface)",
    border: "1px solid var(--border-strong)",
    borderRadius: 8,
    color: "var(--text)",
    font: "inherit",
    fontSize: 12,
    lineHeight: 1.3,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
    transform: "translateY(-24px)",
};

const clear: React.CSSProperties = {
    display: "inline-flex",
    padding: 2,
    border: 0,
    borderRadius: 4,
    background: "transparent",
    color: "var(--text-muted)",
};

// A round dot with a white ring, the same size on screen at any distance.
function Dot({ at, color }: { at: THREE.Vector3; color: string }) {
    const ref = useRef<THREE.Group>(null);
    useFrame(({ camera }) => {
        const g = ref.current;
        if (g) g.scale.setScalar(g.position.distanceTo(camera.position) * 0.006);
    });
    return (
        <group ref={ref} position={at} renderOrder={3}>
            <mesh raycast={() => null} renderOrder={3}>
                <sphereGeometry args={[1, 16, 12]} />
                <meshBasicMaterial color="#ffffff" depthTest={false} transparent />
            </mesh>
            <mesh raycast={() => null} renderOrder={4} scale={0.65}>
                <sphereGeometry args={[1, 16, 12]} />
                <meshBasicMaterial color={color} depthTest={false} transparent />
            </mesh>
        </group>
    );
}

// Where the pointer is over a shape or the floor while the second point is
// still to come, for a preview line.
function usePointerSpot(active: boolean) {
    const gl = useThree((s) => s.gl);
    const camera = useThree((s) => s.camera);
    const scene = useThree((s) => s.scene);
    const [spot, setSpot] = useState<THREE.Vector3 | null>(null);
    useEffect(() => {
        if (!active) return;
        const ray = new THREE.Raycaster();
        const ndc = new THREE.Vector2();
        const move = (e: PointerEvent) => {
            const rect = gl.domElement.getBoundingClientRect();
            ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
            ray.setFromCamera(ndc, camera);
            // Shapes and the tool floor, which is what a click would measure to.
            const hit = ray.intersectObject(scene, true).find((h) => {
                const look = h.object.userData.look;
                return look !== undefined && look !== "hidden";
            });
            setSpot(hit ? hit.point.clone() : null);
        };
        const leave = () => setSpot(null);
        gl.domElement.addEventListener("pointermove", move);
        gl.domElement.addEventListener("pointerleave", leave);
        return () => {
            gl.domElement.removeEventListener("pointermove", move);
            gl.domElement.removeEventListener("pointerleave", leave);
            setSpot(null);
        };
    }, [active, gl, camera, scene]);
    return active ? spot : null;
}

export function Ruler() {
    const points = useTools((s) => s.ruler);
    const measuring = useTools((s) => s.tool === "ruler");
    const units = useSettings((s) => s.units);
    const palette = usePalette();
    const ends = useMemo(() => points.map((p) => new THREE.Vector3(...p)), [points]);
    const spot = usePointerSpot(measuring && points.length === 1);

    if (!ends.length) return null;
    const [a, b] = ends;
    const mid = b ? a.clone().add(b).multiplyScalar(0.5) : a;
    const across = b ? (["x", "y", "z"] as const).map((axis) => `${axis.toUpperCase()} ${formatLength(Math.abs(b[axis] - a[axis]), units)}`).join(", ") : "";

    return (
        <group userData={{ helper: true }}>
            {ends.map((p, i) => (
                <Dot key={i} at={p} color={palette.accent} />
            ))}
            {!b && spot && <Line points={[a, spot]} color={palette.accent} lineWidth={1.5} dashed dashSize={0.05} gapSize={0.04} transparent opacity={0.7} depthTest={false} renderOrder={3} raycast={() => null} />}
            {b && <Line points={[a, b]} color={palette.accent} lineWidth={2} depthTest={false} renderOrder={3} raycast={() => null} />}
            {b && (
                <Html position={mid} center zIndexRange={[15, 0]}>
                    <div style={label} data-ruler title={across}>
                        <span>{formatLength(a.distanceTo(b), units)}</span>
                        <button style={clear} title="Clear measurement" onClick={() => useTools.getState().clearRuler()}>
                            <X size={12} />
                        </button>
                    </div>
                </Html>
            )}
        </group>
    );
}
