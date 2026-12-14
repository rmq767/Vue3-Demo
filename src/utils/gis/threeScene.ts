/**
 * Three.js 场景工厂（与框架无关）
 *
 * 把 GisLearn 里每节 Three 课都会重复的骨架收敛到一处：
 *   renderer → scene → camera → controls → (CSS2DRenderer) → resize → rAF → dispose
 *
 * 这个顺序不能随意调整，原因：
 * - OrbitControls 需要 camera 和 renderer.domElement 都已存在；
 * - CSS2DRenderer 需要宿主容器尺寸确定后才能算对投影；
 * - buildScene 依赖 scene，事件绑定依赖 renderer；
 * - rAF 循环依赖以上全部就绪。
 *
 * 使用方式（业务代码只需要关心“场景里放什么”）：
 *
 *   const ctx = createThreeScene(host, {
 *     background: "#E9F1F4",
 *     camera: { position: [250, 185, 300], far: 5000 },
 *     controls: { target: [0, 25, 0] },
 *     labels: true,
 *   });
 *   ctx.scene.add(mesh);
 *   ctx.onClick((event) => select(ctx.pick(event, [mesh])[0]));
 *   // 卸载时
 *   ctx.dispose();
 *
 * 使用原则：
 * - 这里不依赖 Vue，生命周期交给 hooks/gis/useThreeScene.ts
 * - 返回的 ctx 是普通对象，不要塞进 deep ref：Three 内部大量使用 === 比较
 *   与私有字段，被 Proxy 包一层后容易出现极难排查的行为异常
 *   （hooks 里用的是 shallowRef，只代理最外层引用，不会碰 Three 对象本身）
 * - 一个页面尽量只建少量 WebGLRenderer：每个 renderer 都占一个 WebGL 上下文，
 *   浏览器同时能存活的上下文数量有限，反复进出页面必须 dispose
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";

export type Vec3Tuple = [number, number, number];

export interface ThreeControlsOptions {
  /** 相机围绕旋转的目标点 */
  target?: Vec3Tuple;
  /** 阻尼系数，0 表示关闭阻尼 */
  damping?: number;
  enabled?: boolean;
}

export interface ThreeSceneOptions {
  /** 背景色；传 null 表示不设置（透明叠加场景里用） */
  background?: THREE.ColorRepresentation | null;
  /** 透明画布，叠加在 Cesium 之上时用 */
  alpha?: boolean;
  antialias?: boolean;
  /** 设备像素比上限，默认 2；高分屏下 3 倍像素量收益很低 */
  pixelRatioCap?: number;
  /** 是否自动启动 rAF 循环；false 时由业务自己调 render() */
  autoRender?: boolean;
  camera?: {
    fov?: number;
    near?: number;
    far?: number;
    position?: Vec3Tuple;
    lookAt?: Vec3Tuple;
  };
  /** 传 false 表示不创建 OrbitControls */
  controls?: ThreeControlsOptions | false;
  /** 是否额外叠加 CSS2D 标注层 */
  labels?: boolean;
}

export type FrameCallback = (delta: number, elapsed: number) => void;

export interface FlyToOptions {
  /** 相机到目标的距离，默认 260 */
  distance?: number;
  /** 俯角（度），默认 38 */
  elevation?: number;
  /** 动画时长（毫秒），默认 760 */
  duration?: number;
  /** 直接指定终点机位，给定时忽略 distance / elevation */
  position?: Vec3Tuple;
}

export interface ClickOptions {
  /** 允许的最大位移（像素），超过视为拖拽 */
  maxMove?: number;
  /** 允许的最长按压时间（毫秒），超过视为长按 */
  maxDuration?: number;
}

export interface ThreeSceneContext {
  host: HTMLElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls | null;
  labelRenderer: CSS2DRenderer | null;
  raycaster: THREE.Raycaster;
  /** 注册逐帧回调（在 controls.update 之前执行），返回取消函数 */
  onFrame(cb: FrameCallback): () => void;
  start(): void;
  stop(): void;
  render(): void;
  resize(): void;
  /** 屏幕坐标 → NDC → 射线，返回由近到远的交点 */
  pick(
    event: { clientX: number; clientY: number },
    targets: THREE.Object3D[],
    recursive?: boolean,
  ): THREE.Intersection[];
  /** 单击回调，已内置“拖拽 / 长按不误选”的判定 */
  onClick(
    handler: (event: PointerEvent) => void,
    options?: ClickOptions,
  ): () => void;
  /** 相机平滑飞行到目标点；用户一按下鼠标就会中断飞行 */
  flyTo(target: THREE.Vector3, options?: FlyToOptions): void;
  dispose(): void;
}

interface Flight {
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  startedAt: number;
  duration: number;
  useTarget: boolean;
}

/** 逐个释放材质上的贴图，避免只 dispose 材质而漏掉 GPU 纹理 */
function disposeMaterial(material: THREE.Material): void {
  const record = material as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const value = record[key] as { isTexture?: boolean; dispose?: () => void } | null;
    if (value?.isTexture) value.dispose?.();
  }
  material.dispose();
}

export function createThreeScene(
  host: HTMLElement,
  options: ThreeSceneOptions = {},
): ThreeSceneContext {
  const {
    background = "#E9F1F4",
    alpha = false,
    antialias = true,
    pixelRatioCap = 2,
    autoRender = true,
    camera: cameraOptions = {},
    controls: controlsOptions,
    labels = false,
  } = options;

  const width = () => host.clientWidth || 1;
  const height = () => host.clientHeight || 1;

  /*
    —— 渲染器 ——
    - antialias：MSAA 抗锯齿，斜线和模型边缘不毛糙；代价是显存/带宽略增。
    - setPixelRatio 上限 2：高分屏 3 倍像素量的渲染开销约为 2 倍的 2.25 倍，
      而肉眼几乎看不出差别，所以统一压到 2。
    - alpha + setClearColor(0,0)：把画布背景做成完全透明，
      这样叠加在 Cesium 画布上时，底图能从下面透上来（L09 的双引擎方案）。
  */
  const renderer = new THREE.WebGLRenderer({ antialias, alpha });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));
  renderer.setSize(width(), height());
  if (alpha) renderer.setClearColor(0x000000, 0);
  host.appendChild(renderer.domElement);

  /*
    —— 场景 & 相机 ——
    - background 传 null 时不设置背景，保留透明；
    - aspect 必须用“宿主容器尺寸”而不是 window 尺寸，
      否则面板/侧边栏布局变化时画面会被拉伸；
    - near 太小会损失深度精度（远处物体闪烁），far 太大同理。
      取值应与场景尺度匹配：米级 GIS 场景常用 near 0.1~1、far 5000~20000。
  */
  const scene = new THREE.Scene();
  if (background !== null) scene.background = new THREE.Color(background);

  const camera = new THREE.PerspectiveCamera(
    cameraOptions.fov ?? 45,
    width() / height(),
    cameraOptions.near ?? 0.1,
    cameraOptions.far ?? 5000,
  );
  if (cameraOptions.position) camera.position.set(...cameraOptions.position);
  if (cameraOptions.lookAt) camera.lookAt(new THREE.Vector3(...cameraOptions.lookAt));

  /*
    —— 轨道控制 ——
    - target 是“相机看向的点”，旋转/缩放都围绕它进行；
      只改 camera.position 不改 target，下一帧 update() 会把视角拉回旧目标。
    - enableDamping 让松手后有惯性缓停，手感更顺，但必须每帧调用 update()，
      否则阻尼不会衰减（这也是 tick() 里那行 controls.update() 的原因）。
    - dampingFactor 越小越“黏”，0.05~0.1 是比较自然的区间。
  */
  let controls: OrbitControls | null = null;
  if (controlsOptions !== false) {
    const { target, damping = 0.08, enabled = true } = controlsOptions ?? {};
    controls = new OrbitControls(camera, renderer.domElement);
    if (target) controls.target.set(...target);
    controls.enableDamping = damping > 0;
    controls.dampingFactor = damping || 0.08;
    controls.enabled = enabled;
    controls.update();
  }

  /*
    —— CSS2D 标注层 ——
    CSS2DRenderer 不画 WebGL，它只是把 3D 坐标投影成屏幕像素，
    再修改对应 DOM 的 translate。相比 Sprite 标注，DOM 文字更清晰、
    可以直接用 CSS 控制样式；缺点是数量多时性能差，适合几十个以内的标签。

    两个关键点：
    1. 这一层必须 pointerEvents: none，否则会盖住下面 canvas 的鼠标事件，
       拾取、拖拽旋转会全部失效；
    2. 它绝对定位在 host 上，所以 host 必须是定位元素（position 非 static），
       这里只在必要时补一次 relative，不覆盖业务已有的定位方式。
  */
  let labelRenderer: CSS2DRenderer | null = null;
  if (labels) {
    labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(width(), height());
    Object.assign(labelRenderer.domElement.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "none",
    });
    if (getComputedStyle(host).position === "static") {
      host.style.position = "relative";
    }
    host.appendChild(labelRenderer.domElement);
  }

  /*
    raycaster 复用一个实例，避免每次点击都 new 一个：
    点击频率虽低，但拾取可能在 hover / 每帧里调用，复用能减少 GC 压力，
    也是 Three 官方推荐做法。
  */
  const raycaster = new THREE.Raycaster();
  const frameCallbacks = new Set<FrameCallback>();
  const cleanups = new Set<() => void>();

  let rafId = 0;
  let running = false;
  let flight: Flight | null = null;
  const clock = new THREE.Clock();

  function cancelFlight(): void {
    flight = null;
  }

  function render(): void {
    renderer.render(scene, camera);
    labelRenderer?.render(scene, camera);
  }

  /**
   * 每帧固定四步，顺序不能乱：
   *   1. 续帧（先 requestAnimationFrame，再干活）
   *   2. 推进相机飞行
   *   3. 执行业务逐帧回调
   *   4. controls.update() 处理阻尼惯性 → 渲染
   *
   * 为什么先续帧：即使本帧某个回调抛错，下一帧也已经排上了，
   * 不会因为一次异常让整个循环停摆。
   *
   * 为什么业务回调放在 controls.update() 之前：
   * 飞行/动画通常同时改 camera.position 与 controls.target，
   * 先改状态再 update，才能让阻尼和相机朝向在同一帧内收敛到新状态。
   *
   * clock.getDelta() 返回距上一帧的秒数，getElapsedTime 是总时长；
   * 用 delta 做“按时间推进”的动画，才能不受帧率影响。
   */
  function tick(): void {
    rafId = requestAnimationFrame(tick);
    const delta = clock.getDelta();

    // 1) 推进相机飞行（固定起点插值，不用 lerp 原地修改起点）
    if (flight) {
      // raw 是线性时间进度 0~1，duration 是真实毫秒数，动画时长与帧率无关
      const raw = Math.min(
        (performance.now() - flight.startedAt) / flight.duration,
        1,
      );
      // easeOutCubic：起步快、收尾慢，符合“镜头飞过去然后稳稳停住”的直觉
      const t = 1 - Math.pow(1 - raw, 3);
      camera.position.lerpVectors(flight.fromPos, flight.toPos, t);
      if (flight.useTarget && controls) {
        controls.target.lerpVectors(flight.fromTarget, flight.toTarget, t);
      } else {
        camera.lookAt(flight.toTarget);
      }
      if (raw >= 1) flight = null; // 动画结束，控制权交还 OrbitControls
    }

    // 2) 业务回调（更新场景 / 相机状态）
    frameCallbacks.forEach((cb) => cb(delta, clock.elapsedTime));

    // 3) 阻尼需要每帧 update 才会衰减，因此这一行必须在循环里
    controls?.update();

    // 4) 渲染 + 标注投影：先渲染 3D 再投影 DOM，
    //    保证 CSS2D 使用的是同一帧的相机矩阵，标注不会“慢半拍”
    render();
  }

  function start(): void {
    if (running) return;
    running = true;
    clock.start();
    tick();
  }

  function stop(): void {
    running = false;
    cancelAnimationFrame(rafId);
    rafId = 0;
  }

  /**
   * 尺寸自适应四步，缺一不可：
   *   1. 更新 camera.aspect
   *   2. updateProjectionMatrix()，否则新 aspect 不生效
   *   3. renderer.setSize() 重设画布像素尺寸
   *   4. labelRenderer.setSize() 同步 CSS2D 投影矩阵，否则标注错位
   *
   * 用 ResizeObserver 而不是 window.onresize：
   * 容器被侧边栏、栅格布局挤压时窗口尺寸并没有变，window.resize 不会触发。
   */
  function resize(): void {
    const w = width();
    const h = height();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    labelRenderer?.setSize(w, h);
  }

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(host);

  /**
   * 拾取核心管线：屏幕像素 → NDC → 射线 → 求交。
   *
   * Raycaster 不认识像素，只认标准化设备坐标（NDC）：
   *   x：左 -1 → 右 +1
   *   y：下 -1 → 上 +1（注意与 CSS 屏幕坐标的 y 轴相反，所以要取反）
   * 相机内部用逆投影矩阵，从 NDC 反推出世界空间的一条射线。
   *
   * 用 getBoundingClientRect 而不是 offsetX/offsetY：
   * offsetX 相对事件目标，遇到 CSS 缩放、子元素、transform 时容易算错；
   * clientX - rect.left 才是与画布像素严格对应的偏移。
   *
   * recursive = false 只检测传入列表里的对象本身，
   * 不深入子节点，性能更好且结果可控（不会误命中内部零件）。
   */
  function pick(
    event: { clientX: number; clientY: number },
    targets: THREE.Object3D[],
    recursive = false,
  ): THREE.Intersection[] {
    const rect = renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return []; // 容器被隐藏时避免除零
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObjects(targets, recursive);
  }

  /**
   * 单击判定：区分“单击选中”和“拖拽旋转”。
   *
   * 只监听 pointerup 是不够的：用户拖动旋转视角后松手，也会触发一次点击。
   * 所以 pointerdown 记录起点与时间，pointerup 时同时判断：
   * - 位移 > maxMove（默认 6px）   → 视为拖拽，不选中
   * - 按住 > maxDuration（600ms）  → 视为长按/慢操作，也不选中
   * 两个条件缺一不可，否则仍会偶发误选。
   *
   * 只响应左键（button === 0），右键菜单、中键平移不会触发业务回调。
   */
  function onClick(
    handler: (event: PointerEvent) => void,
    { maxMove = 6, maxDuration = 600 }: ClickOptions = {},
  ): () => void {
    const canvas = renderer.domElement;
    let downX = 0;
    let downY = 0;
    let downAt = 0;
    let active = false;

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      active = true;
      downX = event.clientX;
      downY = event.clientY;
      downAt = performance.now();
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!active || event.button !== 0) return;
      active = false;
      const moved = Math.hypot(event.clientX - downX, event.clientY - downY);
      // 位移过大 = 拖拽旋转；按得太久 = 长按，都不算单击
      if (moved > maxMove || performance.now() - downAt > maxDuration) return;
      handler(event);
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointerup", onPointerUp);
    const off = () => {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointerup", onPointerUp);
    };
    cleanups.add(off);
    return () => {
      off();
      cleanups.delete(off);
    };
  }

  /**
   * 相机平滑飞行到目标点。
   *
   * OrbitControls 的本质是把相机表示成“围绕 target 的球坐标(r, theta, phi)”，
   * 每帧 update() 时根据 target + 球坐标重算 camera.position。
   * 因此只改 position 不改 target，下一帧就会被拉回旧目标，
   * 看起来像“相机没动”或“一直锁在某个物体上”。
   * 这里的做法是 position 与 target 一起插值，让“看的目标”平滑迁移。
   *
   * 终点机位的算法：保留当前水平朝向，固定俯角（默认 38°）与距离（默认 260）。
   * 为什么不沿“目标 - 当前目标”方向直接外推？
   * 因为相机接近正上方时方向会退化成 (0,1,0)，水平分量归一化会产生 NaN；
   * 另外用户可能一直贴地低角度，外推会得到穿地机位。
   *
   * 用户一按下鼠标（pointerdown）就会调用 cancelFlight()，
   * 把控制权立即交还 OrbitControls，避免飞行和手动操作互相打架。
   */
  function flyTo(target: THREE.Vector3, flyOptions: FlyToOptions = {}): void {
    const { distance = 260, elevation = 38, duration = 760, position } = flyOptions;
    const currentTarget = controls?.target ?? new THREE.Vector3();

    let toPos: THREE.Vector3;
    if (position) {
      toPos = new THREE.Vector3(...position);
    } else {
      // 保留当前水平朝向，用固定俯角 + 距离构造终点机位
      const flat = camera.position.clone().sub(currentTarget);
      flat.y = 0;
      if (flat.lengthSq() < 1e-6) flat.set(1, 0, 1); // 接近正上方时的退化保护
      flat.normalize();
      const rad = THREE.MathUtils.degToRad(elevation);
      toPos = flat.multiplyScalar(Math.cos(rad) * distance);
      toPos.y = Math.sin(rad) * distance;
      toPos.add(target);
    }

    flight = {
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: currentTarget.clone(),
      toTarget: target.clone(),
      startedAt: performance.now(),
      duration,
      useTarget: Boolean(controls),
    };
  }

  // 用户一按下鼠标就中断飞行，把控制权交还给 OrbitControls
  const onPointerDownCancel = () => cancelFlight();
  renderer.domElement.addEventListener("pointerdown", onPointerDownCancel);
  cleanups.add(() =>
    renderer.domElement.removeEventListener("pointerdown", onPointerDownCancel),
  );

  /**
   * 卸载清理：顺序基本是“后创建的先销毁”。
   *
   * 1. 先停驱动源（rAF / ResizeObserver / 事件监听），
   *    否则循环还会继续跑，并引用已经销毁的对象；
   * 2. OrbitControls 自己也有事件监听，必须 dispose；
   * 3. 遍历场景树释放 geometry / material / texture。
   *    这些是 GPU 资源，不会随 JS 对象被 GC 而自动释放，
   *    不 dispose 的话反复进出页面会持续占用显存，最终导致上下文丢失；
   * 4. renderer.dispose() + forceContextLoss() 主动归还 WebGL 上下文；
   * 5. 移除 canvas 与 CSS2D 容器 DOM，避免重复挂载时叠出多块画布。
   */
  function dispose(): void {
    stop();
    flight = null;
    resizeObserver.disconnect();
    cleanups.forEach((fn) => fn());
    cleanups.clear();
    frameCallbacks.clear();

    controls?.dispose();
    controls = null;

    scene.traverse((object) => {
      const mesh = object as Partial<THREE.Mesh> & { material?: unknown };
      mesh.geometry?.dispose();
      const material = (object as THREE.Mesh).material;
      if (Array.isArray(material)) material.forEach(disposeMaterial);
      else if (material) disposeMaterial(material);
    });
    scene.clear();

    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    labelRenderer?.domElement.remove();
    labelRenderer = null;
  }

  if (autoRender) start();

  return {
    host,
    renderer,
    scene,
    camera,
    controls,
    labelRenderer,
    raycaster,
    onFrame: (cb) => {
      frameCallbacks.add(cb);
      return () => frameCallbacks.delete(cb);
    },
    start,
    stop,
    render,
    resize,
    pick,
    onClick,
    flyTo,
    dispose,
  };
}
