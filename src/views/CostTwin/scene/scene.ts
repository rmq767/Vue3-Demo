/**
 * 造价三维舞台
 *
 * 负责渲染器 / 相机 / 轨道控制 / 灯光 / 拾取 / 相机飞行，
 * 以及地层与井筒两个内容层的装配。
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { BLOCK, groundElevAt } from "../data/strata";
import type { WellRuntime } from "../data/wells";
import { createStrata, type StrataVisual, type ViewMode } from "./strata";
import { createWells, type WellsVisual } from "./wells";

export interface CostSceneOptions {
  onSelect?: (id: string | null) => void;
}

export interface CostScene {
  setMode(mode: ViewMode): void;
  setSection(z: number): void;
  select(id: string | null): void;
  focus(id: string): void;
  resetView(): void;
  setStrataVisible(visible: boolean): void;
  setWellsVisible(visible: boolean): void;
  setLabelsVisible(visible: boolean): void;
  dispose(): void;
}

const HOME_POSITION = new THREE.Vector3(8600, 6000, 10600);
const HOME_TARGET = new THREE.Vector3(0, -1750, 0);

interface Flight {
  from: THREE.Vector3;
  to: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  startedAt: number;
  duration: number;
}

export function createCostScene(
  host: HTMLElement,
  wells: WellRuntime[],
  options: CostSceneOptions = {},
): CostScene {
  const width = host.clientWidth || 1;
  const height = host.clientHeight || 1;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(width, height);
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = "ct-canvas";
  host.appendChild(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(width, height);
  Object.assign(labelRenderer.domElement.style, {
    position: "absolute",
    inset: "0",
    pointerEvents: "none",
    zIndex: "2",
  });
  host.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(40, width / height, 20, 40000);
  camera.position.copy(HOME_POSITION);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(HOME_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 1600;
  controls.maxDistance = 28000;
  controls.maxPolarAngle = Math.PI * 0.5;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x59666e, 0.9));

  const key = new THREE.DirectionalLight(0xfff4e4, 1.35);
  key.position.set(4200, 7000, 3600);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xd8e8f4, 0.42);
  fill.position.set(-5000, 2200, -4000);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffffff, 0.24);
  rim.position.set(0, -3000, -6000);
  scene.add(rim);

  const strata: StrataVisual = createStrata();
  scene.add(strata.group);

  const wellsVisual: WellsVisual = createWells(wells);
  scene.add(wellsVisual.group);

  const titleElement = document.createElement("div");
  titleElement.className = "ct-scene-title";
  titleElement.innerHTML = `<strong>${BLOCK.name}</strong><span>${BLOCK.wellCount} 口井 · 三维地层与井筒</span>`;
  const titleLabel = new CSS2DObject(titleElement);
  titleLabel.position.set(-BLOCK.extentX / 2, groundElevAt(-BLOCK.extentX / 2, -BLOCK.extentZ / 2) + 620, -BLOCK.extentZ / 2);
  titleLabel.center.set(0, 1);
  scene.add(titleLabel);

  const labelObjects: CSS2DObject[] = [...strata.labels, titleLabel];
  let labelsVisible = true;
  let wellsVisible = true;
  let currentMode: ViewMode = "solid";
  let currentSection = 0;

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  let downAt = 0;
  let flight: Flight | null = null;

  const setPointerFromEvent = (event: PointerEvent) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
  };

  const hitWell = (): string | null => {
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(wellsVisual.picks, false);
    const first = hits[0];
    return first ? (first.object.userData.wellId as string) : null;
  };

  const onPointerDown = (event: PointerEvent) => {
    downX = event.clientX;
    downY = event.clientY;
    downAt = performance.now();
  };

  const onPointerUp = (event: PointerEvent) => {
    const moved = Math.hypot(event.clientX - downX, event.clientY - downY);
    if (moved > 6 || performance.now() - downAt > 600) return;
    setPointerFromEvent(event);
    const id = hitWell();
    options.onSelect?.(id);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!wellsVisible) return;
    setPointerFromEvent(event);
    renderer.domElement.style.cursor = hitWell() ? "pointer" : "grab";
  };

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointermove", onPointerMove);

  const stepFlight = () => {
    if (!flight) return;
    const t = Math.min(1, (performance.now() - flight.startedAt) / flight.duration);
    const eased = 1 - Math.pow(1 - t, 3);
    camera.position.lerpVectors(flight.from, flight.to, eased);
    controls.target.lerpVectors(flight.fromTarget, flight.toTarget, eased);
    if (t >= 1) flight = null;
  };

  const flyTo = (to: THREE.Vector3, toTarget: THREE.Vector3) => {
    flight = {
      from: camera.position.clone(),
      to,
      fromTarget: controls.target.clone(),
      toTarget,
      startedAt: performance.now(),
      duration: 720,
    };
  };

  let rafId = 0;
  let disposed = false;
  const loop = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    stepFlight();
    controls.update();
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  };
  loop();

  const resize = () => {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    labelRenderer.setSize(w, h);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  return {
    setMode: (mode: ViewMode) => {
      currentMode = mode;
      strata.setMode(mode);
      wellsVisual.setProjection(mode === "section" ? currentSection : null);
    },
    setSection: (z: number) => {
      currentSection = z;
      strata.setSection(z);
      if (currentMode === "section") wellsVisual.setProjection(z);
    },
    select: (id: string | null) => {
      wellsVisual.setSelected(id);
    },
    focus: (id: string) => {
      const well = wells.find((item) => item.id === id);
      if (!well) return;
      const mid = well.path[Math.floor(well.path.length * 0.55)];
      const target = new THREE.Vector3(mid.x, mid.y, mid.z);
      const offset = new THREE.Vector3(2800, 2400, 3600);
      flyTo(target.clone().add(offset), target);
    },
    resetView: () => {
      flyTo(HOME_POSITION.clone(), HOME_TARGET.clone());
    },
    setStrataVisible: (visible: boolean) => {
      strata.group.visible = visible;
    },
    setWellsVisible: (visible: boolean) => {
      wellsVisible = visible;
      wellsVisual.group.visible = visible;
      wellsVisual.setLabelsVisible(visible);
    },
    setLabelsVisible: (visible: boolean) => {
      labelsVisible = visible;
      labelObjects.forEach((label) => {
        label.visible = visible;
      });
      wellsVisual.setLabelsVisible(visible && wellsVisible);
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      controls.dispose();
      strata.dispose();
      wellsVisual.dispose();
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material?.dispose();
        const label = node as CSS2DObject;
        if (label.element) label.element.remove();
      });
      scene.clear();
      renderer.dispose();
      renderer.domElement.remove();
      labelRenderer.domElement.remove();
      void labelsVisible;
    },
  };
}
