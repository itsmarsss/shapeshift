import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import { TransformControls } from "@react-three/drei";
import { useGizmoColors } from "./GizmoTheme";
import * as THREE from "three";
import { editableMesh } from "../scene/geometry";
import type { SceneObject } from "@shapeshift/shared/scene/schema";
import { useScene } from "../scene/store";
import { useEditSelection } from "./editSelection";
import { usePalette } from "../settings/theme";

const HANDLE = new THREE.Color("#ffffff");
// Point sizes on screen, in pixels: the accent ring, the dot inside it, and
// the bigger ring under the pointer.
const RING = 12;
const DOT = 8;
const HOVER_RING = 17;

// A round sprite, so points draw as dots rather than squares.
function roundSprite() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(32, 32, 30, 0, Math.PI * 2);
        ctx.fill();
    }
    return new THREE.CanvasTexture(canvas);
}

type DragStart = {
    pivot: THREE.Vector3;
    positions: number[];
    inverse: THREE.Matrix4;
};

export function EditOverlay({ object, gizmoBusy }: { object: SceneObject; gizmoBusy: RefObject<boolean> }) {
    const gizmoColors = useGizmoColors();
    const run = useScene((s) => s.run);
    const endCoalesce = useScene((s) => s.endCoalesce);
    const snap = useScene((s) => s.snap);
    const mesh = editableMesh(object.geometry);
    const count = mesh.positions.length / 3;
    const selected = useEditSelection((s) => s.vertices);
    const setSelected = useEditSelection((s) => s.setVertices);
    const handHover = useEditSelection((s) => s.hoverVertex);
    // The point under the mouse, or under a hand.
    const [mouseHover, setMouseHover] = useState<number | null>(null);
    const hoverVertex = mouseHover ?? handHover;
    const palette = usePalette();
    const [sprite] = useState(roundSprite);
    useEffect(() => () => sprite.dispose(), [sprite]);
    const [pivot] = useState(() => new THREE.Object3D());
    const groupRef = useRef<THREE.Group>(null);
    const drag = useRef<DragStart | null>(null);

    useEffect(() => setSelected([]), [object.id, setSelected]);
    const active = useMemo(() => selected.filter((i) => i < count), [selected, count]);

    const pointsGeometry = useMemo(() => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(mesh.positions, 3));
        const colors = new Float32Array(count * 3);
        const chosen = new THREE.Color(palette.accent);
        const hovered = new THREE.Color(palette.hover);
        for (let i = 0; i < count; i++) (active.includes(i) ? chosen : i === hoverVertex ? hovered : HANDLE).toArray(colors, i * 3);
        g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        return g;
    }, [mesh.positions, count, active, hoverVertex, palette]);
    useEffect(() => () => pointsGeometry.dispose(), [pointsGeometry]);

    // Only the shape's real edges, not the diagonals across each flat side.
    const wireGeometry = useMemo(() => {
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(mesh.positions, 3));
        g.setIndex(mesh.indices);
        const edges = new THREE.EdgesGeometry(g, 20);
        g.dispose();
        return edges;
    }, [mesh.positions, mesh.indices]);
    useEffect(() => () => wireGeometry.dispose(), [wireGeometry]);

    const hoverGeometry = useMemo(() => {
        if (hoverVertex === null || hoverVertex >= count) return null;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(mesh.positions.slice(hoverVertex * 3, hoverVertex * 3 + 3), 3));
        return g;
    }, [mesh.positions, hoverVertex, count]);
    useEffect(() => () => hoverGeometry?.dispose(), [hoverGeometry]);

    function placePivot(indices: number[]) {
        const group = groupRef.current;
        if (!group || !indices.length) return;
        group.updateMatrixWorld();
        const c = new THREE.Vector3();
        for (const i of indices) c.add(new THREE.Vector3().fromArray(mesh.positions, i * 3));
        c.divideScalar(indices.length).applyMatrix4(group.matrixWorld);
        pivot.position.copy(c);
        pivot.updateMatrixWorld();
    }

    useEffect(() => {
        if (!drag.current) placePivot(active);
    });

    function onPick(e: ThreeEvent<MouseEvent>) {
        e.stopPropagation();
        if (e.index === undefined) return;
        const i = e.index;
        const prev = useEditSelection.getState().vertices;
        setSelected(e.shiftKey ? (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]) : [i]);
    }

    return (
        <>
            <group ref={groupRef} position={object.position} rotation={object.rotation} scale={object.scale}>
                <lineSegments geometry={wireGeometry} raycast={() => null}>
                    <lineBasicMaterial color={palette.accent} transparent opacity={0.5} depthTest={false} />
                </lineSegments>
                {/* Each point is a round dot in an accent ring; the one under the pointer grows. */}
                {hoverGeometry && (
                    <points geometry={hoverGeometry} renderOrder={2} raycast={() => null}>
                        <pointsMaterial size={HOVER_RING} sizeAttenuation={false} color={palette.accent} map={sprite} alphaTest={0.5} transparent depthTest={false} />
                    </points>
                )}
                <points geometry={pointsGeometry} renderOrder={3} raycast={() => null}>
                    <pointsMaterial size={RING} sizeAttenuation={false} color={palette.accent} map={sprite} alphaTest={0.5} transparent depthTest={false} />
                </points>
                <points
                    geometry={pointsGeometry}
                    onClick={onPick}
                    onPointerMove={(e) => e.index !== undefined && e.index !== mouseHover && setMouseHover(e.index)}
                    onPointerOut={() => setMouseHover(null)}
                    renderOrder={4}
                >
                    <pointsMaterial size={DOT} sizeAttenuation={false} vertexColors map={sprite} alphaTest={0.5} transparent depthTest={false} />
                </points>
            </group>
            <primitive object={pivot} />
            {active.length > 0 && (
                <TransformControls
                    ref={gizmoColors}
                    object={pivot}
                    mode="translate"
                    size={1.1}
                    translationSnap={snap.enabled ? snap.translate : null}
                    onMouseDown={() => {
                        gizmoBusy.current = true;
                        const group = groupRef.current!;
                        group.updateMatrixWorld();
                        drag.current = {
                            pivot: pivot.position.clone(),
                            positions: mesh.positions.slice(),
                            inverse: group.matrixWorld.clone().invert(),
                        };
                    }}
                    onMouseUp={() => {
                        drag.current = null;
                        endCoalesce();
                        setTimeout(() => {
                            gizmoBusy.current = false;
                        });
                    }}
                    onObjectChange={() => {
                        const start = drag.current;
                        if (!start) return;
                        const from = start.pivot.clone().applyMatrix4(start.inverse);
                        const to = pivot.position.clone().applyMatrix4(start.inverse);
                        const delta = to.sub(from);
                        const positions = start.positions.slice();
                        for (const i of active) {
                            positions[i * 3] += delta.x;
                            positions[i * 3 + 1] += delta.y;
                            positions[i * 3 + 2] += delta.z;
                        }
                        run(
                            { type: "geometry", target: object.id, geometry: { type: "mesh", positions, indices: mesh.indices } },
                            { coalesce: `vertex:${object.id}` }
                        );
                    }}
                />
            )}
        </>
    );
}
