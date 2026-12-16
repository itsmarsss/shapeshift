import * as THREE from "three";
import type { SceneDoc } from "@shapeshift/shared/scene/schema";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { toThreeScene } from "./io";
import { withoutHidden } from "./visibility";

let renderer: THREE.WebGLRenderer | null = null;
let environment: THREE.Texture | null = null;

// Renders a small picture of a scene from a three-quarter view, framed to fit.
// One renderer is shared across calls, since browsers limit WebGL contexts.
export function renderThumbnail(full: SceneDoc, width = 320, height = 240): string | null {
    const doc = withoutHidden(full);
    try {
        renderer ??= new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
    } catch {
        return null;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Soft studio reflections, so metal doesn't render black.
    environment ??= new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    const scene = toThreeScene(doc);
    scene.environment = environment;
    scene.add(new THREE.HemisphereLight("#ffffff", "#6b7080", 0.8));
    const sun = new THREE.DirectionalLight("#ffffff", 2);
    sun.position.set(4, 8, 6);
    scene.add(sun);

    // Frame the subject, not the ground it stands on. A ground plane much
    // bigger than the subject (a lawn under a house) is left out of the
    // picture, so the subject stays readable; a smaller one is framed with it.
    const flat = new Set(doc.objects.filter((o) => o.geometry.type === "plane").map((o) => o.name));
    const meshes: THREE.Mesh[] = [];
    scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    const grounds = doc.objects.length > flat.size ? meshes.filter((m) => flat.has(m.name)) : [];
    const box = new THREE.Box3();
    for (const m of meshes) if (!grounds.includes(m)) box.expandByObject(m);
    const subject = box.isEmpty() ? new THREE.Sphere(new THREE.Vector3(), 2) : box.getBoundingSphere(new THREE.Sphere());
    for (const m of grounds) {
        const ground = new THREE.Box3().setFromObject(m);
        if (ground.getBoundingSphere(new THREE.Sphere()).radius > subject.radius * 2) m.visible = false;
        else box.union(ground);
    }
    const sphere = box.isEmpty() ? subject : box.getBoundingSphere(new THREE.Sphere());
    // The same margin around every scene, whatever its size.
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 500);
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const fit = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * camera.aspect));
    const distance = (sphere.radius / Math.sin(fit / 2)) * 1.15;
    camera.position.copy(sphere.center).add(new THREE.Vector3(0.6, 0.45, 1).normalize().multiplyScalar(distance));
    camera.lookAt(sphere.center);

    renderer.render(scene, camera);
    const url = renderer.domElement.toDataURL("image/png");
    scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
    });
    return url;
}
