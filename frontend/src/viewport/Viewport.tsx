import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type MutableRefObject } from "react";
import { useTimeline } from "../scene/timeline";
import { transformCommand } from "../scene/autokey";
import type { Pose } from "../scene/animation";
import type { Environment, Light, SceneObject, Vec3 } from "@shapeshift/shared/scene/schema";
import { useShallow } from "zustand/react/shallow";
import { useCollab } from "../collab/session";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { CameraControls, ContactShadows, Line, TransformControls } from "@react-three/drei";
import * as THREE from "three";
import { useScene } from "../scene/store";
import { SceneMesh, type MeshLook } from "./SceneMesh";
import { cutGeometries } from "../scene/holes";
import { useCsg } from "../scene/csg";
import { ToolFloor, WorkplaneGrid } from "./Workplane";
import { Ruler } from "./Ruler";
import { ToolHint } from "./ToolHint";
import { settleScale } from "./bakeScale";
import { SizeHandles } from "./SizeHandles";
import { snapOnWorkplane, useTools, workplaneQuaternion } from "./tools";
import { SceneLight } from "./SceneLight";
import { MultiTransform } from "./MultiTransform";
import { PeerCursors } from "./PeerCursors";
import { SceneEnvironment } from "./SceneEnvironment";
import { EditOverlay } from "./EditOverlay";
import { SnapshotBridge } from "./SnapshotBridge";
import { CameraBridge } from "./CameraBridge";
import { useObjectDrag } from "./useObjectDrag";
import { shownObjects } from "../scene/visibility";
import { useGizmoColors } from "./GizmoTheme";
import { useGizmoHands } from "./gizmoHands";
import { startEditPoints, stopEditPoints } from "../scene/editPoints";
import { cameraControls } from "./frame";
import { worldBounds } from "../assistant/assistant";
import { useRichLighting } from "./gpu";
import { useHands } from "../hands/tracker";
import { useHandHover } from "../hands/tracker";
import { DPR, useSettings } from "../settings/store";
import { SCENE_COLORS, usePalette, useResolvedTheme } from "../settings/theme";

function CameraSettings() {
    const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
    const setDpr = useThree((s) => s.setDpr);
    const fov = useSettings((s) => s.fov);
    const quality = useSettings((s) => s.quality);
    useEffect(() => {
        camera.fov = fov;
        camera.updateProjectionMatrix();
    }, [camera, fov]);
    useEffect(() => {
        const [min, max] = DPR[quality];
        setDpr(Math.min(max, Math.max(min, window.devicePixelRatio)));
    }, [setDpr, quality]);
    return null;
}

function Axes() {
    const palette = usePalette();
    return (
        <group userData={{ grid: true }}>
            <Line points={[[-500, 0.002, 0], [500, 0.002, 0]]} color={palette.axisX} lineWidth={1.5} />
            <Line points={[[0, 0.002, -500], [0, 0.002, 500]]} color={palette.axisZ} lineWidth={1.5} />
        </group>
    );
}

const HandControls = lazy(() => import("../hands/HandControls").then((m) => ({ default: m.HandControls })));

function withPoses(objects: SceneObject[], poses: Map<string, Pose>): SceneObject[] {
    if (!poses.size) return objects;
    return objects.map((o) => {
        const p = poses.get(o.id);
        if (!p) return o;
        return {
            ...o,
            position: p.position ?? o.position,
            rotation: p.rotation ?? o.rotation,
            scale: p.scale ?? o.scale,
            material: p.color ? { ...o.material, color: p.color } : o.material,
        };
    });
}

function withLightPoses(lights: Light[], poses: Map<string, Pose>): Light[] {
    if (!poses.size) return lights;
    return lights.map((l) => {
        const p = poses.get(l.id);
        return p ? { ...l, position: p.position ?? l.position, color: p.color ?? l.color, intensity: p.intensity ?? l.intensity } : l;
    });
}

type ItemsProps = {
    objects: SceneObject[];
    lights: Light[];
    selectedIds: string[];
    selectedId: string | null;
    hoveredId: string | null;
    peerColors: Map<string, string>;
    editing: boolean;
    pick: (id: string, event: ThreeEvent<MouseEvent>) => void;
    busy: MutableRefObject<boolean>;
    setSelectedMesh: (mesh: THREE.Mesh | null) => void;
    cuts: Map<string, MeshProps["cut"]>;
    looks: Map<string, MeshProps["look"]>;
};

type MeshProps = ComponentProps<typeof SceneMesh>;

// The soft shadow under everything. Just under the ground: drei's blur pass
// draws a quad at the world origin from a camera at this spot looking up, so
// from above the ground the pass would see nothing.
function GroundShadow({ ground, quality, dark }: { ground: ReturnType<typeof groundFor>; quality: string; dark: boolean }) {
    if (!useRichLighting(quality)) return null;
    return <ContactShadows position={[ground.x, -0.01, ground.z]} scale={ground.size} far={ground.height} resolution={512} blur={2.2} opacity={dark ? 0.6 : 0.4} />;
}

// The lighting environment, with the faint surround for "none" only where
// the view can afford it.
function Surround({ preset, quality }: { preset: Environment; quality: string }) {
    const rich = useRichLighting(quality);
    if (preset === "none" && !rich) return null;
    return <SceneEnvironment preset={preset} />;
}

// Where the soft ground shadow is drawn: under everything, with a little
// room around it, and reaching as high as the tallest thing.
function groundFor(objects: SceneObject[]) {
    if (!objects.length) return { x: 0, z: 0, size: 10, height: 4 };
    const box = new THREE.Box3();
    for (const o of objects) {
        const b = worldBounds(o);
        box.expandByPoint(new THREE.Vector3(...b.min)).expandByPoint(new THREE.Vector3(...b.max));
    }
    const c = box.getCenter(new THREE.Vector3());
    const s = box.getSize(new THREE.Vector3());
    return { x: c.x, z: c.z, size: Math.min(80, Math.max(8, Math.max(s.x, s.z) * 1.8)), height: Math.max(2, box.max.y + 0.5) };
}

// The scene's objects and light markers. Lives inside the canvas so pressing
// one can start a drag; see useObjectDrag.
function SceneItems({ objects, lights, selectedIds, selectedId, hoveredId, peerColors, editing, pick, busy, setSelectedMesh, cuts, looks }: ItemsProps) {
    const mode = useScene((s) => s.mode);
    const select = useScene((s) => s.select);
    const drawn = useRef(new Map<string, Vec3>());
    // What a drag may move: locked objects stay put even when selected.
    drawn.current = new Map([...objects.flatMap((o) => (o.locked ? [] : [[o.id, o.position] as const])), ...lights.map((l) => [l.id, l.position] as const)]);
    const positions = useCallback(() => drawn.current, []);
    // A tool like the workplane or ruler takes the press instead of a drag.
    const canDrag = useCallback(() => useTools.getState().tool === "select", []);
    const surface = useCallback(() => workplaneQuaternion(useTools.getState().workplane), []);
    const { onPointerDown, onHover: dragHover } = useObjectDrag({ positions, pick, busy, canDrag, surface });
    // The shape under the mouse gets a light outline, so it's clear which one
    // a click will pick. Not mid-drag, and not while a tool takes the clicks.
    const [pointerHover, setPointerHover] = useState<string | null>(null);
    const onHover = useCallback(
        (over: boolean, id?: string) => {
            const tools = useTools.getState();
            if (tools.tool !== "select") return;
            dragHover(over);
            if (id === undefined) return;
            if (!over) setPointerHover((h) => (h === id ? null : h));
            else if (!busy.current && !tools.handleBusy) setPointerHover(id);
        },
        [dragHover, busy],
    );
    // A crosshair while the workplane or ruler tool waits for a click.
    const gl = useThree((s) => s.gl);
    const tool = useTools((s) => s.tool);
    const hovered = hoveredId ?? (mode === "object" && tool === "select" ? pointerHover : null);
    useEffect(() => {
        gl.domElement.style.cursor = tool === "select" ? "" : "crosshair";
    }, [gl, tool]);
    // In object mode a press selects (and may drag); clicks only select in the other modes.
    const click = mode === "object" ? noop : pick;
    const clickLight = mode === "object" ? noop : (id: string) => select(id);
    // A locked object takes no presses, so they reach whatever is behind it
    // (or empty space, which clears the selection). Tools like the ruler and
    // the workplane still work on it.
    const lockedClick = tool === "select" ? undefined : pick;
    // Double-clicking a shape edits its points; double-clicking another while
    // editing moves on to that one.
    const editPoints = useCallback((id: string, e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (useScene.getState().mode !== "render") startEditPoints(id);
    }, []);
    return (
        <>
            {lights.map((l) => (
                <SceneLight
                    key={l.id}
                    light={l}
                    selected={l.id === selectedId}
                    showMarker={editing}
                    onSelect={clickLight}
                    onPress={onPointerDown}
                    onHover={onHover}
                    markerRef={l.id === selectedId ? setSelectedMesh : undefined}
                />
            ))}
            {objects.map((o) => (
                <SceneMesh
                    key={o.id}
                    object={o}
                    selected={selectedIds.includes(o.id)}
                    hovered={o.id === hovered}
                    peerColor={peerColors.get(o.id)}
                    showSelection={mode === "object"}
                    onSelect={o.locked ? lockedClick : click}
                    onPress={o.locked ? undefined : onPointerDown}
                    onDoubleClick={o.locked ? undefined : editPoints}
                    onHover={o.locked ? undefined : onHover}
                    meshRef={o.id === selectedId ? setSelectedMesh : undefined}
                    cut={cuts.get(o.id)}
                    look={looks.get(o.id)}
                />
            ))}
        </>
    );
}

const noop = () => {};

export function Viewport() {
    const gizmoColors = useGizmoColors();
    const gizmoHands = useGizmoHands();
    const gizmoRef = useCallback(
        (controls: THREE.Object3D | null) => {
            gizmoColors(controls);
            return gizmoHands(controls);
        },
        [gizmoColors, gizmoHands],
    );
    const baseObjects = useScene((s) => s.doc.objects);
    const baseLights = useScene((s) => s.doc.lights);
    const poses = useTimeline((s) => s.poses);
    // Animated objects show where the timeline puts them. Hidden ones aren't drawn at all.
    const objects = useMemo(() => withPoses(shownObjects(baseObjects), poses), [baseObjects, poses]);
    const lights = useMemo(() => withLightPoses(baseLights, poses), [baseLights, poses]);
    const environment = useScene((s) => s.doc.environment);
    const selectedId = useScene((s) => s.selectedId);
    const handsOn = useHands((s) => s.status !== "off");
    const selectedIds = useScene(useShallow((s) => s.selectedIds));
    const peers = useCollab((s) => s.peers);
    const peerColors = new Map<string, string>();
    for (const p of Object.values(peers)) for (const id of p.presence.selection) peerColors.set(id, p.color);
    const selectMany = useScene((s) => s.selectMany);
    const mode = useScene((s) => s.mode);
    const transformMode = useScene((s) => s.transformMode);
    const snap = useScene((s) => s.snap);
    const select = useScene((s) => s.select);
    const run = useScene((s) => s.run);
    const endCoalesce = useScene((s) => s.endCoalesce);
    const hoveredId = useHandHover((s) => s.hoveredId);
    const [selectedMesh, setSelectedMesh] = useState<THREE.Mesh | null>(null);
    const gizmoBusy = useRef(false);
    // A handle that goes away mid-drag (Preview, the precise arrows put away,
    // the selection changing) never sees its drag end, so whatever it paused
    // comes back here: clicks on empty space, and turning the camera.
    useEffect(
        () => () => {
            gizmoBusy.current = false;
            const camera = cameraControls();
            if (camera) camera.enabled = true;
            useTools.getState().setHandleBusy(false);
        },
        [mode, transformMode, selectedId],
    );

    const tool = useTools((s) => s.tool);
    const workplane = useTools((s) => s.workplane);
    // Redone once the cutting library arrives, if holes were drawn uncut.
    const csgReady = useCsg((s) => s.ready);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const cuts = useMemo(() => cutGeometries(objects), [objects, csgReady]);
    const looks = useMemo(() => {
        const map = new Map<string, MeshLook>();
        for (const o of objects) {
            if (!o.hole) continue;
            const cutting = o.group && objects.some((m) => m.group === o.group && !m.hole);
            const members = cutting ? objects.filter((m) => m.group === o.group) : [];
            const partly = selectedIds.includes(o.id) && !members.every((m) => selectedIds.includes(m.id));
            map.set(o.id, cutting && !partly ? "hidden" : "hole");
        }
        return map;
    }, [objects, selectedIds]);

    const settings = useSettings();
    const colors = SCENE_COLORS[useResolvedTheme()];
    // Crisp directional shadows are for Preview; a soft shadow under each
    // thing (ContactShadows) is always there, so shapes look grounded while
    // building too.
    const shadows = mode === "render" && settings.shadows;
    const editing = mode !== "render";
    const ground = useMemo(() => groundFor(objects), [objects]);
    const selectedObject = objects.find((o) => o.id === selectedId);
    const selectedLight = lights.find((l) => l.id === selectedId);
    // Locked objects can be selected from the list, but get no handles.
    const selectedObjects = objects.filter((o) => selectedIds.includes(o.id) && !o.locked);

    // Shift-click adds or removes one object. Clicking a grouped object picks
    // its whole group; Alt-click picks just that part.
    function pick(id: string, e: ThreeEvent<MouseEvent>) {
        if (useTools.getState().tool !== "select") return applyTool(e);
        e.stopPropagation();
        const event = e.nativeEvent;
        // Editing points: a click on the shape is about its points, and one on
        // another shape moves the editing to just that shape, group or not.
        if (useScene.getState().mode === "edit") {
            if (id !== useScene.getState().selectedId) select(id);
            return;
        }
        const pressed = objects.find((o) => o.id === id);
        if (pressed?.locked) return;
        if (event.shiftKey) return select(id, { toggle: true });
        const group = pressed?.group;
        if (group && !event.altKey) {
            // Locked parts of the group stay out, so a drag leaves them where they are.
            const members = objects.filter((o) => o.group === group && o.id !== id && !o.locked).map((o) => o.id);
            return selectMany([...members, id]);
        }
        select(id);
    }
    function applyTool(e: ThreeEvent<MouseEvent>) {
        if (e.object.userData.look === "hidden") return;
        e.stopPropagation();
        const tools = useTools.getState();
        const point = e.point.toArray() as Vec3;
        if (tools.tool === "ruler") return tools.addRulerPoint(point);
        if (e.object.userData.look === "floor" || !e.face) tools.setWorkplane(null);
        else {
            const normal = e.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(e.object.matrixWorld)).normalize();
            const size = new THREE.Box3().setFromObject(e.object).getSize(new THREE.Vector3());
            tools.setWorkplane({ origin: point, normal: normal.toArray() as Vec3, size: Math.max(size.x, size.y, size.z) });
        }
        tools.setTool("select");
    }

    function snapMove(object: THREE.Object3D) {
        if (!workplane || !snap.enabled || transformMode !== "translate") return;
        object.position.copy(snapOnWorkplane(object.position, snap.translate, workplane));
    }

    // The built-in key light is full strength until the scene has lights of
    // its own, then stays on softly, so a new lamp adds to the look instead
    // of replacing it. Only the full one casts shadows.
    const studio = lights.length === 0;

    return (
        <>
        <Canvas
            // Draw only when something changes. Hand control polls the
            // tracker every frame, so it needs the loop running.
            frameloop={handsOn ? "always" : "demand"}
            shadows
            dpr={DPR[settings.quality]}
            camera={{ position: [4, 3.5, 6], fov: settings.fov, near: 0.05, far: 500 }}
            raycaster={{ params: { Points: { threshold: 0.08 } } as THREE.RaycasterParameters }}
            onPointerMissed={() => {
                if (gizmoBusy.current || useTools.getState().tool !== "select") return;
                // Clicking off the shape finishes editing its points, keeping it selected.
                if (useScene.getState().mode === "edit") stopEditPoints();
                else select(null);
            }}
            // Transparent, over the backdrop gradient the Stage draws.
            gl={{ alpha: true }}
            style={{ position: "absolute", inset: 0 }}
        >
            <fog attach="fog" args={[colors.background, 25, 90]} />
            <hemisphereLight args={["#ffffff", colors.ground, studio ? 0.7 : 0.5]} />
            <directionalLight
                position={[-5, 10, 3]}
                intensity={studio ? 1.8 : 0.7}
                castShadow={shadows && studio}
                shadow-mapSize={[2048, 2048]}
                shadow-camera-left={-12}
                shadow-camera-right={12}
                shadow-camera-top={12}
                shadow-camera-bottom={-12}
                shadow-bias={-0.0005}
                shadow-normalBias={0.02}
            />
            <CameraControls
                makeDefault
                azimuthRotateSpeed={settings.orbitSpeed}
                polarRotateSpeed={settings.orbitSpeed}
                dollySpeed={settings.zoomSpeed}
                dollyToCursor={settings.zoomToCursor}
            />
            <CameraSettings />
            <Surround preset={environment} quality={settings.quality} />
            <SnapshotBridge />
            <CameraBridge />
            <PeerCursors />
            {handsOn && (
                <Suspense fallback={null}>
                    <HandControls />
                </Suspense>
            )}

            <SceneItems
                objects={objects}
                lights={lights}
                selectedIds={selectedIds}
                selectedId={selectedId}
                hoveredId={hoveredId}
                peerColors={peerColors}
                editing={editing}
                pick={pick}
                busy={gizmoBusy}
                setSelectedMesh={setSelectedMesh}
                cuts={cuts}
                looks={looks}
            />
            {editing && tool !== "select" && <ToolFloor onClick={applyTool} />}
            {editing && <Ruler />}

            {editing && settings.showGrid && <WorkplaneGrid />}
            {editing && settings.showAxes && <Axes />}
            {shadows && (
                <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
                    <planeGeometry args={[200, 200]} />
                    <shadowMaterial opacity={0.35} />
                </mesh>
            )}
            {settings.shadows && objects.length > 0 && <GroundShadow ground={ground} quality={settings.quality} dark={colors === SCENE_COLORS.dark} />}

            {mode === "edit" && selectedObject && <EditOverlay object={selectedObject} gizmoBusy={gizmoBusy} />}

            {mode === "object" && transformMode && selectedObjects.length > 1 && <MultiTransform objects={selectedObjects} gizmoBusy={gizmoBusy} />}

            {/* Precise swaps the handles for its own arrows, so only one set shows at a time. */}
            {mode === "object" && tool === "select" && !transformMode && selectedObjects.length > 0 && <SizeHandles objects={selectedObjects} gizmoBusy={gizmoBusy} />}

            {/* Lights have no size handles, so they always get the move arrows. */}
            {mode === "object" && (transformMode || selectedLight) && selectedObjects.length <= 1 && selectedId && selectedMesh && !selectedObject?.locked && (
                <TransformControls
                    ref={gizmoRef}
                    object={selectedMesh}
                    mode={selectedLight ? "translate" : (transformMode ?? "translate")}
                    translationSnap={snap.enabled && !workplane ? snap.translate : null}
                    rotationSnap={snap.enabled ? snap.rotate : null}
                    scaleSnap={snap.enabled ? snap.scale : null}
                    onMouseDown={() => {
                        gizmoBusy.current = true;
                    }}
                    onMouseUp={() => {
                        // A stretch lands in the shape's own sizes, as with the size handles.
                        if (transformMode === "scale" && selectedObject) settleScale(selectedObject.id, `gizmo:${selectedId}`);
                        endCoalesce();
                        setTimeout(() => {
                            gizmoBusy.current = false;
                        });
                    }}
                    onObjectChange={() => {
                        const m = selectedMesh;
                        snapMove(m);
                        if (selectedLight) {
                            run(transformCommand(selectedId, { position: [m.position.x, m.position.y, m.position.z] }), { coalesce: `gizmo:${selectedId}` });
                            return;
                        }
                        run(
                            transformCommand(selectedId, {
                                position: [m.position.x, m.position.y, m.position.z],
                                rotation: [m.rotation.x, m.rotation.y, m.rotation.z],
                                scale: [m.scale.x, m.scale.y, m.scale.z],
                            }),
                            { coalesce: `gizmo:${selectedId}` }
                        );
                    }}
                />
            )}
        </Canvas>
        <ToolHint />
        </>
    );
}

export default Viewport;
