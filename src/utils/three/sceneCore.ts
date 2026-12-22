/**
 * Three.js 单引擎场景基座（与框架无关）。
 *
 * 只收敛所有 Three 页面真正相同的“引擎层”：
 *   renderer → scene → camera → OrbitControls → 尺寸自适应 → 渲染调度 → 释放
 * 业务几何、标注系统、Cesium 同步由页面在上层组合，不做进基座。
 *
 * 两种渲染驱动方式：
 * - "always"：每帧持续渲染，适合动画 / 教学演示页；
 * - "onDemand"：只在 requestRender()、控制器阻尼未收敛或 onFrame 请求时渲染，
 *   适合画面静态为主、交互偶发的页面，省 CPU / GPU。
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { disposeObject3D } from "./dispose";
import { projectToScreen, type ProjectedPoint } from "./project";

export type SceneRenderMode = "always" | "onDemand";
export type Vec3Tuple = [number, number, number];

export interface SceneCoreCameraOptions {
  fov?: number;
  near?: number;
  far?: number;
  position?: Vec3Tuple;
}

export interface SceneCoreControlsOptions {
  enabled?: boolean;
  enableDamping?: boolean;
  dampingFactor?: number;
  enablePan?: boolean;
  rotateSpeed?: number;
  zoomSpeed?: number;
  minDistance?: number;
  maxDistance?: number;
  target?: Vec3Tuple;
}

export interface SceneCoreSize {
  width: number;
  height: number;
}

export type SceneFrameCallback = (now: number, delta: number) => void;

export interface SceneCoreOptions {
  /** 渲染驱动方式，默认 "always" */
  render?: SceneRenderMode;
  /** 场景背景色；null 表示不设置（透明叠加或页面自铺底色时用） */
  background?: THREE.ColorRepresentation | null;
  /** 透明画布 */
  alpha?: boolean;
  antialias?: boolean;
  pixelRatioCap?: number;
  /** 导出截图需要设为 true，否则 toDataURL / html2canvas 可能取不到画面 */
  preserveDrawingBuffer?: boolean;
  /** 透传给 WebGLRenderer 的额外参数，如 powerPreference */
  renderer?: THREE.WebGLRendererParameters;
  camera?: SceneCoreCameraOptions;
  /** 传 false 表示不创建 OrbitControls */
  controls?: SceneCoreControlsOptions | false;
  /** 每次尺寸同步完成后的回调（尺寸已写入 renderer / camera） */
  onResize?: (size: SceneCoreSize) => void;
  /** 每帧渲染完成后的回调，用于同步 DOM 标注等叠加层 */
  onRender?: () => void;
}

export interface SceneCore {
  readonly host: HTMLElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls | null;
  /** 注册逐帧回调（在 controls.update 之前执行），返回取消函数 */
  onFrame(cb: SceneFrameCallback): () => void;
  /** 请求渲染：onDemand 模式下安排下一帧；always 模式下通常无副作用 */
  requestRender(): void;
  /** 立即渲染一帧（不受按需 / 暂停约束，用于截图） */
  render(): void;
  /** 手动触发一次尺寸同步；宿主尺寸变化已由内部 ResizeObserver 自动处理 */
  resize(): void;
  /** 页面是否激活；false 时停止渲染循环，true 时恢复并请求一帧 */
  setActive(active: boolean): void;
  /** 世界坐标 → 屏幕像素坐标 */
  project(world: THREE.Vector3): ProjectedPoint;
  getSize(): SceneCoreSize;
  /** 释放事件监听、rAF、ResizeObserver、控制器、GPU 资源与 canvas */
  dispose(): void;
}

export function createSceneCore(
  host: HTMLElement,
  options: SceneCoreOptions = {}
): SceneCore {
  const {
    render: renderMode = "always",
    background = null,
    alpha = false,
    antialias = true,
    pixelRatioCap = 2,
    preserveDrawingBuffer = false,
    renderer: rendererOptions,
    camera: cameraOptions = {},
    controls: controlsOptions,
    onResize,
    onRender,
  } = options;

  let width = host.clientWidth || 1;
  let height = host.clientHeight || 1;

  const renderer = new THREE.WebGLRenderer({
    antialias,
    alpha,
    preserveDrawingBuffer,
    ...rendererOptions,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));
  renderer.setSize(width, height);
  if (alpha) renderer.setClearColor(0x000000, 0);
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  if (background !== null) scene.background = new THREE.Color(background);

  const camera = new THREE.PerspectiveCamera(
    cameraOptions.fov ?? 45,
    width / Math.max(height, 1),
    cameraOptions.near ?? 0.1,
    cameraOptions.far ?? 5000
  );
  if (cameraOptions.position) camera.position.set(...cameraOptions.position);

  let controls: OrbitControls | null = null;
  if (controlsOptions !== false) {
    const c = controlsOptions ?? {};
    controls = new OrbitControls(camera, renderer.domElement);
    if (c.enabled !== undefined) controls.enabled = c.enabled;
    controls.enableDamping = c.enableDamping ?? true;
    controls.dampingFactor = c.dampingFactor ?? 0.08;
    if (c.enablePan !== undefined) controls.enablePan = c.enablePan;
    if (c.rotateSpeed !== undefined) controls.rotateSpeed = c.rotateSpeed;
    if (c.zoomSpeed !== undefined) controls.zoomSpeed = c.zoomSpeed;
    if (c.minDistance !== undefined) controls.minDistance = c.minDistance;
    if (c.maxDistance !== undefined) controls.maxDistance = c.maxDistance;
    if (c.target) controls.target.set(...c.target);
    controls.update();
  }

  const frameCallbacks = new Set<SceneFrameCallback>();
  let rafId = 0;
  let lastTime = 0;
  let active = true;
  let disposed = false;

  const renderFrame = () => {
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
    onRender?.();
  };

  const canRun = () => !disposed && active && !document.hidden;

  const schedule = () => {
    if (!canRun() || rafId) return;
    rafId = requestAnimationFrame(tick);
  };

  const requestRender = () => {
    // always 模式下循环本来就在跑，schedule 会因为 rafId 已有值而直接返回
    schedule();
  };

  function tick(now: number) {
    rafId = 0;
    if (disposed) return;

    const delta = lastTime ? (now - lastTime) / 1000 : 0;
    lastTime = now;

    frameCallbacks.forEach((cb) => cb(now, delta));

    // 阻尼未收敛时 update() 返回 true，需要继续逐帧推进直到静止；
    // 相机变化同时会触发 change 事件，onDemand 模式下由它再次 schedule
    const moving = controls?.update() ?? false;

    renderFrame();

    if (renderMode === "always" || moving) {
      schedule();
    } else {
      // 按需渲染下一帧触发时重新从 0 计 delta
      lastTime = 0;
    }
  }

  // onDemand 模式下控制器操作 / 阻尼变化都要安排新的一帧；
  // always 模式循环一直在跑，不需要额外监听
  if (renderMode === "onDemand") {
    controls?.addEventListener("change", requestRender);
  }

  const resize = () => {
    if (disposed) return;
    // 宿主被隐藏（display: none）时 clientWidth 为 0，保留上一次尺寸避免算出极端宽高比
    width = host.clientWidth || width;
    height = host.clientHeight || height;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));
    renderer.setSize(width, height);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    onResize?.({ width, height });
    requestRender();
  };

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(host);

  const render = () => {
    if (disposed) return;
    renderFrame();
  };

  const setActive = (value: boolean) => {
    if (active === value) return;
    active = value;
    if (!active) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastTime = 0;
      return;
    }
    requestRender();
  };

  const onVisibilityChange = () => {
    if (disposed) return;
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastTime = 0;
      return;
    }
    requestRender();
  };
  document.addEventListener("visibilitychange", onVisibilityChange);

  const onFrame = (cb: SceneFrameCallback) => {
    frameCallbacks.add(cb);
    return () => {
      frameCallbacks.delete(cb);
    };
  };

  const project = (world: THREE.Vector3): ProjectedPoint =>
    projectToScreen(camera, world, width, height);

  const getSize = (): SceneCoreSize => ({ width, height });

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    resizeObserver.disconnect();
    frameCallbacks.clear();
    controls?.removeEventListener("change", requestRender);
    controls?.dispose();
    disposeObject3D(scene);
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };

  // 初始化：立即安排第一帧，保证即使 onDemand 也能看到初始画面
  requestRender();

  return {
    host,
    renderer,
    scene,
    camera,
    controls,
    onFrame,
    requestRender,
    render,
    resize,
    setActive,
    project,
    getSize,
    dispose,
  };
}
