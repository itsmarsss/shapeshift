import { useEffect, useMemo } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { SceneDoc, SceneObject } from "@shapeshift/shared/scene/schema";
import { clayGeometry, clayMaterial } from "./clay";
import { Studio } from "./Studio";
import { useReducedMotion } from "./motion";

// Where the camera looks from, before it's pulled back to fit.
const VIEW = new THREE.Vector3(5, 3.5, 6).normalize();
// Room around the scene, and the closest the camera comes, so one small
// shape sits in the frame instead of filling it.
const PADDING = 1.15;
const MIN_DISTANCE = 4;

// Frames the scene whenever it or the window changes. It fits the scene's
// bounding sphere, so it stays in frame from every side as it turns.
function Fit({ radius }: { radius: number }) {
    const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
    const width = useThree((s) => s.size.width);
    const height = useThree((s) => s.size.height);
    useEffect(() => {
        if (!width || !height) return;
        const vertical = THREE.MathUtils.degToRad(camera.fov) / 2;
        const horizontal = Math.atan(Math.tan(vertical) * (width / height));
        const distance = Math.max(MIN_DISTANCE, (radius * PADDING) / Math.sin(Math.min(vertical, horizontal)));
        camera.position.copy(VIEW).multiplyScalar(distance);
        camera.near = distance / 100;
        camera.far = distance * 10;
        camera.updateProjectionMatrix();
        camera.lookAt(0, 0, 0);
    }, [camera, radius, width, height]);
    return null;
}

type Part = { o: SceneObject; geometry: THREE.BufferGeometry; material: THREE.Material };

function Model({ parts }: { parts: Part[] }) {
    return (
        <group>
            {parts.map(({ o, geometry, material }) => (
                <mesh key={o.id} geometry={geometry} material={material} position={o.position} rotation={o.rotation} scale={o.scale} castShadow receiveShadow />
            ))}
        </group>
    );
}

// A live, slowly turning scene. Drag to look around, unless it's only for
// show. It holds still for visitors who asked for less motion.
export default function HeroScene({ doc, interactive = true }: { doc: SceneDoc; interactive?: boolean }) {
    const still = useReducedMotion();
    // Holes are left out: there's no cutting library on these pages.
    const parts = useMemo(() => doc.objects.filter((o) => !o.hole && !o.hidden).map((o) => ({ o, geometry: clayGeometry(o), material: clayMaterial(o) })), [doc]);
    // The scene is moved so its middle sits where the camera turns, so
    // dragging spins it in place; the shadow goes under its lowest point.
    const { center, floor, radius } = useMemo(() => {
        const box = new THREE.Box3();
        for (const { o, geometry } of parts) {
            const mesh = new THREE.Mesh(geometry);
            mesh.position.set(...o.position);
            mesh.rotation.set(...o.rotation);
            mesh.scale.set(...o.scale);
            mesh.updateMatrixWorld();
            box.expandByObject(mesh);
        }
        if (box.isEmpty()) return { center: new THREE.Vector3(), floor: 0, radius: 1 };
        const center = box.getCenter(new THREE.Vector3());
        return { center, floor: box.min.y - center.y, radius: box.getBoundingSphere(new THREE.Sphere()).radius };
    }, [parts]);
    return (
        <Canvas shadows dpr={[1, 2]} camera={{ position: [5, 3.5, 6], fov: 35 }} gl={{ alpha: true, antialias: true }}>
            <Studio />
            <group position={[-center.x, -center.y, -center.z]}>
                <Model parts={parts} />
            </group>
            <Fit radius={radius} />
            <ContactShadows position={[0, floor - 0.01, 0]} opacity={0.3} scale={Math.max(16, radius * 4)} blur={2.8} far={Math.max(6, radius * 2)} />
            <OrbitControls
                makeDefault
                autoRotate={!still}
                autoRotateSpeed={0.9}
                enableRotate={interactive}
                enablePan={false}
                enableZoom={false}
                minPolarAngle={0.5}
                maxPolarAngle={1.4}
            />
        </Canvas>
    );
}
