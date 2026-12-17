import { useCallback, useMemo } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { Grid } from "@react-three/drei";
import * as THREE from "three";
import { SCENE_COLORS, useResolvedTheme } from "../settings/theme";
import { gridStepFor, useTools, workplaneQuaternion } from "./tools";

const target = new THREE.Vector3();

// Drawn just in front of the face, so its lines don't flicker against it.
function inFront(mesh: THREE.Mesh | null) {
    const material = mesh?.material as THREE.Material | undefined;
    if (!material) return;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -4;
}

export function WorkplaneGrid() {
    const workplane = useTools((s) => s.workplane);
    const step = useTools((s) => s.gridStep);
    const colors = SCENE_COLORS[useResolvedTheme()];
    const quaternion = useMemo(() => workplaneQuaternion(workplane), [workplane]);
    const origin = workplane?.origin ?? [0, 0, 0];
    const offset = useCallback(inFront, []);

    useFrame(({ camera }) => {
        const next = gridStepFor(camera.position.distanceTo(target.set(...origin)));
        if (next !== useTools.getState().gridStep) useTools.getState().setGridStep(next);
    });

    const floor = (
        <Grid
            userData={{ grid: true }}
            infiniteGrid
            fadeDistance={step * 450}
            cellSize={step}
            sectionSize={step * 10}
            cellThickness={0.6}
            sectionThickness={1}
            // With a face picked, the floor stays as a faint guide.
            cellColor={workplane ? colors.background : colors.cell}
            sectionColor={workplane ? colors.cell : colors.section}
        />
    );
    if (!workplane) return floor;

    // A patch around the picked face that fades out at its edges, rather
    // than a wall across the whole view.
    const size = Math.max(1, (workplane.size ?? 2) * 2);
    return (
        <>
            {floor}
            <group position={origin} quaternion={quaternion}>
                <Grid
                    ref={offset}
                    userData={{ grid: true }}
                    position={[0, 0.001, 0]}
                    args={[size * 2, size * 2]}
                    fadeFrom={0}
                    fadeDistance={size}
                    fadeStrength={2}
                    cellSize={step}
                    sectionSize={step * 10}
                    cellThickness={0.6}
                    sectionThickness={1}
                    cellColor={colors.cell}
                    sectionColor={colors.section}
                    side={THREE.DoubleSide}
                />
            </group>
        </>
    );
}

// An invisible floor that the workplane and ruler tools can click.
export function ToolFloor({ onClick }: { onClick: (e: ThreeEvent<MouseEvent>) => void }) {
    return (
        <mesh rotation={[-Math.PI / 2, 0, 0]} userData={{ look: "floor" }} onClick={onClick}>
            <planeGeometry args={[1000, 1000]} />
            <meshBasicMaterial visible={false} side={THREE.DoubleSide} />
        </mesh>
    );
}
