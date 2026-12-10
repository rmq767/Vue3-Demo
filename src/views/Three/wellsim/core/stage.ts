import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";

/** 高 DPI 屏像素比封顶，再高只是把 fill-rate 烧在看不见的细节上 */
const MAX_DPR = 1.5;

const HOME = {
  position: new THREE.Vector3(60, 54, 118),
  target: new THREE.Vector3(0, -38, -5),
};

export interface StageStats {
  fps: number;
  renderHz: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  dpr: number;
}

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  invalidate(): void;
  /** 每帧回调（不依赖是否出图），返回取消函数；流动粒子与表针靠它推进 */
  onFrame(callback: (dt: number, elapsed: number) => void): () => void;
  setPostProcessing(on: boolean): void;
  setOnDemand(on: boolean): void;
  setAutoRotate(on: boolean): void;
  setShadows(on: boolean): void;
  flyTo(position: THREE.Vector3, target: THREE.Vector3): void;
  resetView(): void;
  stats(): StageStats;
  dispose(): void;
}

interface Flight {
  from: THREE.Vector3;
  to: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  startedAt: number;
  duration: number;
}

function disposeObject(object: THREE.Object3D) {
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = (mesh as THREE.Mesh).material;
    if (!material) return;
    const list = Array.isArray(material) ? material : [material];
    list.forEach((item) => {
      const withMaps = item as THREE.MeshStandardMaterial;
      if (withMaps.map) withMaps.map.dispose();
      item.dispose();
    });
  });
}

export function createStage(host: HTMLElement): Stage {
  const getSize = () => ({
    width: host.clientWidth || 1,
    height: host.clientHeight || 1,
  });
  const { width, height } = getSize();

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
    stencil: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // 后处理一帧内会多次调用 render，自动复位会把统计读成最后一个 pass
  renderer.info.autoReset = false;
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.appendChild(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(width, height);
  Object.assign(labelRenderer.domElement.style, {
    position: "absolute",
    top: "0",
    left: "0",
    pointerEvents: "none",
  });
  host.appendChild(labelRenderer.domElement);

  const scene = new THREE.Scene();
  // 竖向渐变天光，比单色底更像室外照片
  const skyCanvas = document.createElement("canvas");
  skyCanvas.width = 2;
  skyCanvas.height = 256;
  const skyContext = skyCanvas.getContext("2d")!;
  const skyGradient = skyContext.createLinearGradient(0, 0, 0, 256);
  skyGradient.addColorStop(0, "#F8FBFC");
  skyGradient.addColorStop(0.55, "#EDF2F5");
  skyGradient.addColorStop(1, "#D9E3EA");
  skyContext.fillStyle = skyGradient;
  skyContext.fillRect(0, 0, 2, 256);
  const skyTexture = new THREE.CanvasTexture(skyCanvas);
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTexture;

  // 室内环境贴图只给金属件提供反射，不额外打灯
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = environment;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(46, width / height, 0.2, 2000);
  camera.position.copy(HOME.position);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(HOME.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 14;
  controls.maxDistance = 320;
  controls.maxPolarAngle = Math.PI * 0.95;
  controls.autoRotateSpeed = 0.6;
  // 原生滚轮一格一跳，改为下方 stepZoom 自己缓动
  controls.enableZoom = false;
  controls.update();

  const hemi = new THREE.HemisphereLight(0xffffff, 0xb6c0c8, 0.6);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff6e8, 1.9);
  key.position.set(80, 140, 100);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -90;
  key.shadow.camera.right = 90;
  key.shadow.camera.top = 90;
  key.shadow.camera.bottom = -90;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 400;
  key.shadow.bias = -0.0008;
  key.shadow.normalBias = 0.4;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xdce9ff, 0.35);
  fill.position.set(-100, 40, -80);
  scene.add(fill);

  let composer: EffectComposer | null = null;
  const buildComposer = () => {
    const built = new EffectComposer(renderer);
    built.addPass(new RenderPass(scene, camera));
    built.addPass(new SMAAPass(width, height));
    built.addPass(new OutputPass());
    const { width: w, height: h } = getSize();
    built.setSize(w, h);
    return built;
  };

  let postProcessing = false;
  let onDemand = true;
  let needsRender = true;
  let rafId = 0;
  let disposed = false;
  let flight: Flight | null = null;
  const frameHooks = new Set<(dt: number, elapsed: number) => void>();

  let frames = 0;
  let renders = 0;
  let windowStart = performance.now();
  let fps = 0;
  let renderHz = 0;
  let frameMs = 0;

  const invalidate = () => {
    needsRender = true;
  };

  controls.addEventListener("change", invalidate);

  // ---- 自管缩放：以光标下的世界点为锚位，逐帧缓动半径与 target ----
  const ZOOM_SPEED = 1;
  const ZOOM_EASE = 0.22;
  const zoomRay = new THREE.Raycaster();
  const zoomNdc = new THREE.Vector2();
  const anchorPoint = new THREE.Vector3();
  const viewDir = new THREE.Vector3();
  const idealTarget = new THREE.Vector3().copy(controls.target);
  let idealRadius = camera.position.distanceTo(controls.target);

  const normalizeWheel = (event: WheelEvent): number => {
    if (event.deltaMode === 1) return event.deltaY * 16;
    if (event.deltaMode === 2) return event.deltaY * 100;
    return event.deltaY;
  };

  const onWheel = (event: WheelEvent) => {
    const delta = normalizeWheel(event);
    if (delta === 0) return;
    event.preventDefault();

    const rect = renderer.domElement.getBoundingClientRect();
    zoomNdc.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    zoomRay.setFromCamera(zoomNdc, camera);

    const current = camera.position.distanceTo(controls.target);
    const factor = Math.pow(0.95, ZOOM_SPEED * Math.abs(delta * 0.01));
    const next = THREE.MathUtils.clamp(
      delta < 0 ? current * factor : current / factor,
      controls.minDistance,
      controls.maxDistance
    );
    zoomRay.ray.at(current, anchorPoint);
    idealRadius = next;
    idealTarget
      .copy(controls.target)
      .sub(anchorPoint)
      .multiplyScalar(next / current)
      .add(anchorPoint);
    invalidate();
  };

  const stepZoom = (dt: number) => {
    if (flight) return;
    const current = camera.position.distanceTo(controls.target);
    const radiusGap = idealRadius - current;
    if (
      Math.abs(radiusGap) < 0.05 &&
      idealTarget.distanceTo(controls.target) < 0.05
    ) {
      return;
    }
    const t = 1 - Math.pow(1 - ZOOM_EASE, dt * 60);
    viewDir.subVectors(camera.position, controls.target).normalize();
    controls.target.lerp(idealTarget, t);
    camera.position
      .copy(controls.target)
      .addScaledVector(viewDir, current + radiusGap * t);
    invalidate();
  };

  const stepFlight = () => {
    if (!flight) return;
    const t = (performance.now() - flight.startedAt) / flight.duration;
    if (t >= 1) {
      camera.position.copy(flight.to);
      controls.target.copy(flight.toTarget);
      flight = null;
      idealRadius = camera.position.distanceTo(controls.target);
      idealTarget.copy(controls.target);
    } else {
      const eased = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(flight.from, flight.to, eased);
      controls.target.lerpVectors(flight.fromTarget, flight.toTarget, eased);
    }
    invalidate();
  };

  const sampleStats = () => {
    const elapsed = performance.now() - windowStart;
    if (elapsed < 500) return;
    fps = (frames * 1000) / elapsed;
    renderHz = (renders * 1000) / elapsed;
    frames = 0;
    renders = 0;
    windowStart = performance.now();
  };

  let lastFrameAt = performance.now();

  const loop = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    const now = performance.now();
    const dt = Math.min((now - lastFrameAt) / 1000, 0.1);
    lastFrameAt = now;
    frames++;

    if (controls.update()) invalidate();
    stepFlight();
    stepZoom(dt);
    frameHooks.forEach((hook) => hook(dt, now));

    if (onDemand && !needsRender) {
      sampleStats();
      return;
    }
    needsRender = false;

    const startedAt = performance.now();
    renderer.info.reset();
    if (postProcessing && composer) composer.render();
    else renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
    frameMs = performance.now() - startedAt;
    renders++;
    sampleStats();
  };

  const resize = () => {
    const { width: w, height: h } = getSize();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    labelRenderer.setSize(w, h);
    composer?.setSize(w, h);
    invalidate();
  };

  const observer = new ResizeObserver(resize);
  observer.observe(host);
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false });

  const setShadows = (on: boolean) => {
    renderer.shadowMap.enabled = on;
    // 开关阴影会改变着色器定义，不重建程序材质会停在旧阴影状态
    scene.traverse((node) => {
      const material = (node as THREE.Mesh).material;
      if (!material) return;
      (Array.isArray(material) ? material : [material]).forEach(
        (item) => (item.needsUpdate = true)
      );
    });
    invalidate();
  };

  const setPostProcessing = (on: boolean) => {
    postProcessing = on;
    if (on && !composer) composer = buildComposer();
    invalidate();
  };

  const setOnDemand = (on: boolean) => {
    onDemand = on;
    if (!on) needsRender = true;
    invalidate();
  };

  const setAutoRotate = (on: boolean) => {
    controls.autoRotate = on;
    invalidate();
  };

  const flyTo = (position: THREE.Vector3, target: THREE.Vector3) => {
    flight = {
      from: camera.position.clone(),
      to: position.clone(),
      fromTarget: controls.target.clone(),
      toTarget: target.clone(),
      startedAt: performance.now(),
      duration: 700,
    };
    invalidate();
  };

  const resetView = () => flyTo(HOME.position, HOME.target);

  const stats = (): StageStats => ({
    fps,
    renderHz,
    frameMs,
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    dpr: renderer.getPixelRatio(),
  });

  const onFrame = (callback: (dt: number, elapsed: number) => void) => {
    frameHooks.add(callback);
    return () => frameHooks.delete(callback);
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    observer.disconnect();
    renderer.domElement.removeEventListener("wheel", onWheel);
    controls.removeEventListener("change", invalidate);
    controls.dispose();
    frameHooks.clear();
    disposeObject(scene);
    skyTexture.dispose();
    environment.dispose();
    composer?.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    labelRenderer.domElement.remove();
  };

  invalidate();
  loop();

  return {
    scene,
    camera,
    renderer,
    controls,
    invalidate,
    onFrame,
    setPostProcessing,
    setOnDemand,
    setAutoRotate,
    setShadows,
    flyTo,
    resetView,
    stats,
    dispose,
  };
}
