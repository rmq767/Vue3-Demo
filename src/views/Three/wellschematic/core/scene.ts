import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STRUCT_COLORS } from "./palette";
import { colorAtMd } from "./profile";
import { sampleTrajectory, trajectoryAt } from "./trajectory";
import type {
  LabelKey,
  MetricDomain,
  RgbColor,
  TabKey,
  ViewPreset,
  WellContext,
} from "./types";

/** 场景比例：水平位移与垂深使用同一比例，1 m → 0.013 场景单位，三向等比例、不做垂向夸张 */
export const WORLD_SCALE = { x: 0.013, y: 0.013, z: 0.013 };

/** 三维深度网格范围（场景单位），适配带方位变化的轨迹 */
export const GRID_BOUNDS = {
  xMin: -2.6,
  xMax: 35.5,
  zMin: -5.5,
  zMax: 10.5,
  yTop: 1.8,
  yBottom: -21.0,
};

export const GRID_TICKS = [0, 500, 1000, 1500];

export function mdToWorld(
  ctx: WellContext,
  md: number,
  target = new THREE.Vector3()
): THREE.Vector3 {
  const p = trajectoryAt(ctx.traj, md);
  return target.set(
    p.x * WORLD_SCALE.x,
    -p.tvd * WORLD_SCALE.y,
    p.z * WORLD_SCALE.z
  );
}

export function annotationAnchorWorld(
  ctx: WellContext,
  md: number,
  key: LabelKey
): THREE.Vector3 {
  if (key === "wellhead") return new THREE.Vector3(0, 0.62, 0);
  if (key === "casingShoe") {
    const p = mdToWorld(ctx, md);
    return p.add(new THREE.Vector3(0.32, -0.34, 0.38));
  }
  if (key === "wellBottom") {
    const p = mdToWorld(ctx, md);
    return p.add(new THREE.Vector3(0.3, -0.18, 0.25));
  }
  return mdToWorld(ctx, md);
}

export interface GridTickWorld {
  label: string;
  tvd: number;
  world: THREE.Vector3;
}

export const GRID_TICK_WORLDS: GridTickWorld[] = GRID_TICKS.map((tvd) => ({
  label: String(tvd),
  tvd,
  world: new THREE.Vector3(
    GRID_BOUNDS.xMax + 1.25,
    -tvd * WORLD_SCALE.y,
    GRID_BOUNDS.zMax
  ),
}));

export const GRID_UNIT_WORLD = new THREE.Vector3(
  GRID_BOUNDS.xMax + 1.25,
  GRID_BOUNDS.yTop + 1.55,
  GRID_BOUNDS.zMax
);

export interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
}

export interface WellSceneOptions {
  onRender?: () => void;
}

export interface WellSceneController {
  setTab(tab: TabKey, domain: MetricDomain | null): void;
  applyView(view: ViewPreset, instant?: boolean): void;
  setActive(active: boolean): void;
  prepareCapture(): void;
  resize(): void;
  requestRender(): void;
  project(world: THREE.Vector3): ProjectedPoint;
  getSize(): { width: number; height: number };
  dispose(): void;
}

const SCENE_COLORS = {
  wellheadDark: 0x3a4f66,
  wellheadMid: 0x4c637b,
  wellheadLight: 0x5d768f,
  grid: 0xd5e0ea,
  gridOutline: 0xbccfe0,
};

const CAMERA_FOV = 30;
const CAMERA_TARGET = new THREE.Vector3(16.5, -9.4, 2.5);
const FIT_RADIUS = 21.5;

const VIEW_PRESETS: Record<
  ViewPreset,
  { az: number; el: number; dist: number }
> = {
  iso: { az: -0.54, el: 0.29, dist: 1.0 },
  front: { az: 0, el: 0.0, dist: 0.97 },
  side: { az: -Math.PI / 2, el: 0.0, dist: 1.02 },
  top: { az: 0, el: 1.562, dist: 0.86 },
};

function rgbToLinearColor(rgb: RgbColor): THREE.Color {
  return new THREE.Color().setRGB(
    rgb.r / 255,
    rgb.g / 255,
    rgb.b / 255,
    THREE.SRGBColorSpace
  );
}

/** 套管外径（mm）→ 世界半径：线性映射，最内层 0.58、最外层 0.95，保证层次清晰且小于网格 */
function casingRadius(odMm: number): number {
  const t = Math.min(Math.max((odMm - 177.8) / (508 - 177.8), 0), 1);
  return 0.58 + t * (0.95 - 0.58);
}

function buildTubeGeometry(
  ctx: WellContext,
  mdStart: number,
  mdEnd: number,
  radius: number,
  radialSegments: number,
  colorAt?: (md: number) => RgbColor
): THREE.BufferGeometry {
  const samples = sampleTrajectory(ctx.traj, mdStart, mdEnd, 8);
  const centers = samples.map((s) => mdToWorld(ctx, s.md));
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const planeNormal = new THREE.Vector3(0, 0, 1);
  const tangent = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const fallback = new THREE.Vector3(1, 0, 0);
  const linear = new THREE.Color();

  for (let i = 0; i < samples.length; i++) {
    const center = centers[i];
    const prev = centers[Math.max(0, i - 1)];
    const next = centers[Math.min(centers.length - 1, i + 1)];
    tangent.subVectors(next, prev);
    if (tangent.lengthSq() < 1e-8) tangent.set(0, -1, 0);
    tangent.normalize();
    binormal.crossVectors(tangent, planeNormal);
    if (binormal.lengthSq() < 1e-6) binormal.copy(fallback);
    binormal.normalize();

    if (colorAt) {
      linear.copy(rgbToLinearColor(colorAt(samples[i].md)));
    }

    for (let j = 0; j <= radialSegments; j++) {
      const angle = (j / radialSegments) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const nx = planeNormal.x * cos + binormal.x * sin;
      const ny = planeNormal.y * cos + binormal.y * sin;
      const nz = planeNormal.z * cos + binormal.z * sin;
      positions.push(
        center.x + nx * radius,
        center.y + ny * radius,
        center.z + nz * radius
      );
      normals.push(nx, ny, nz);
      if (colorAt) colors.push(linear.r, linear.g, linear.b);
    }
  }

  const ring = radialSegments + 1;
  for (let i = 0; i < samples.length - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ring + j;
      const b = a + 1;
      const c = (i + 1) * ring + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  if (colorAt) {
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  }
  geometry.setIndex(indices);
  return geometry;
}

function pushSegment(
  list: number[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
) {
  list.push(ax, ay, az, bx, by, bz);
}

function buildGrid(): THREE.Group {
  const group = new THREE.Group();
  const { xMin, xMax, zMin, zMax, yTop, yBottom } = GRID_BOUNDS;
  const tickYs = GRID_TICKS.map((tvd) => -tvd * WORLD_SCALE.y);
  // 位移方向网格：0 / 500 / 1000 / 1500 / 2000 / 2500 m 与两侧边界
  const xGridValues = [0, 500, 1000, 1500, 2000, 2500].map(
    (dis) => dis * WORLD_SCALE.x
  );

  const gridLines: number[] = [];
  const outlineLines: number[] = [];

  // 背板（z = zMin）：横向 TVD 线 + 纵向位移线
  tickYs.forEach((y) => pushSegment(gridLines, xMin, y, zMin, xMax, y, zMin));
  [xMin, ...xGridValues, xMax].forEach((x) =>
    pushSegment(gridLines, x, yTop, zMin, x, yBottom, zMin)
  );

  // 左侧板（x = xMin）与右侧板（x = xMax）
  tickYs.forEach((y) => {
    pushSegment(gridLines, xMin, y, zMin, xMin, y, zMax);
    pushSegment(gridLines, xMax, y, zMin, xMax, y, zMax);
  });
  [zMin, 0, zMax].forEach((z) => {
    pushSegment(gridLines, xMin, yTop, z, xMin, yBottom, z);
    pushSegment(gridLines, xMax, yTop, z, xMax, yBottom, z);
  });

  // 底板（y = yBottom）
  [zMin, 0, zMax].forEach((z) => {
    pushSegment(gridLines, xMin, yBottom, z, xMax, yBottom, z);
  });
  [xMin, ...xGridValues, xMax].forEach((x) => {
    pushSegment(gridLines, x, yBottom, zMin, x, yBottom, zMax);
  });

  // 外框：上下矩形 + 四根立柱
  const corners: [number, number][] = [
    [xMin, zMin],
    [xMax, zMin],
    [xMax, zMax],
    [xMin, zMax],
  ];
  for (let i = 0; i < corners.length; i++) {
    const [x1, z1] = corners[i];
    const [x2, z2] = corners[(i + 1) % corners.length];
    pushSegment(outlineLines, x1, yTop, z1, x2, yTop, z2);
    pushSegment(outlineLines, x1, yBottom, z1, x2, yBottom, z2);
    pushSegment(outlineLines, x1, yTop, z1, x1, yBottom, z1);
  }

  // 刻度短线（右侧前沿立柱）
  tickYs.forEach((y) => {
    pushSegment(outlineLines, xMax, y, zMax, xMax + 0.85, y, zMax);
  });

  const makeLines = (positions: number[], color: number, opacity: number) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3)
    );
    const material = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity,
    });
    return new THREE.LineSegments(geometry, material);
  };

  group.add(makeLines(gridLines, SCENE_COLORS.grid, 0.78));
  group.add(makeLines(outlineLines, SCENE_COLORS.gridOutline, 0.85));
  return group;
}

function disposeChildren(group: THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const mat = (mesh as THREE.Mesh).material;
    if (Array.isArray(mat)) mat.forEach((m) => materials.add(m));
    else if (mat) materials.add(mat);
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  group.clear();
}

export function createWellScene(
  host: HTMLElement,
  ctx: WellContext,
  options: WellSceneOptions = {}
): WellSceneController {
  let width = host.clientWidth || 800;
  let height = host.clientHeight || 560;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.setAttribute("aria-hidden", "true");
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    CAMERA_FOV,
    width / Math.max(height, 1),
    0.1,
    600
  );

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.enablePan = false;
  controls.rotateSpeed = 0.62;
  controls.zoomSpeed = 0.72;
  controls.target.copy(CAMERA_TARGET);

  // 光照：柔和天光 + 主光 + 补光，保证管体颜色接近色带原色
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd6dfe8, 2.1);
  scene.add(hemi);
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.35);
  keyLight.position.set(16, 28, 44);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xeaf2ff, 0.85);
  fillLight.position.set(-24, 6, 22);
  scene.add(fillLight);

  scene.add(buildGrid());

  // ---- 静态部件：井口、抽油杆、螺杆泵、套管鞋环、人工井底 ----
  const wellhead = new THREE.Group();
  const wellheadParts: [number, number, number, number][] = [
    [1.15, 0.34, 0.17, SCENE_COLORS.wellheadMid],
    [0.86, 0.55, 0.59, SCENE_COLORS.wellheadDark],
    [0.62, 0.3, 0.99, SCENE_COLORS.wellheadLight],
  ];
  wellheadParts.forEach(([radius, cylHeight, y, color]) => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, cylHeight, 28),
      new THREE.MeshPhongMaterial({
        color,
        shininess: 46,
        specular: 0xaebfd0,
      })
    );
    mesh.position.y = y;
    wellhead.add(mesh);
  });
  scene.add(wellhead);

  const tangentAt = (md: number): THREE.Vector3 => {
    const a = Math.max(md - 10, 0);
    const b = Math.min(md + 10, ctx.traj.maxMd);
    return new THREE.Vector3()
      .subVectors(mdToWorld(ctx, b), mdToWorld(ctx, a))
      .normalize();
  };

  const pump = new THREE.Group();
  pump.position.copy(mdToWorld(ctx, ctx.dataset.pump.md));
  pump.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    tangentAt(ctx.dataset.pump.md)
  );
  const pumpRim = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.34, 0.24, 8, 22),
    new THREE.MeshPhongMaterial({
      color: 0xfff8ee,
      shininess: 20,
      specular: 0xffffff,
      side: THREE.BackSide,
    })
  );
  const pumpBody = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.29, 0.34, 8, 22),
    new THREE.MeshPhongMaterial({
      color: new THREE.Color(ctx.dataset.pump.color),
      shininess: 60,
      specular: 0xffe0b5,
      emissive: 0x2b1300,
    })
  );
  pump.add(pumpRim, pumpBody);
  scene.add(pump);

  const shoeRings = new THREE.Group();
  const shoeMaterial = new THREE.MeshPhongMaterial({
    color: STRUCT_COLORS.shoe,
    shininess: 40,
    specular: 0xdbe6f2,
  });
  ctx.dataset.casings.forEach((casing) => {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(casingRadius(casing.odMm) + 0.02, 0.03, 8, 28),
      shoeMaterial
    );
    ring.position.copy(mdToWorld(ctx, casing.shoeMd));
    ring.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      tangentAt(casing.shoeMd)
    );
    shoeRings.add(ring);
  });
  scene.add(shoeRings);

  const bottomMarker = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 22, 16),
    new THREE.MeshPhongMaterial({
      color: STRUCT_COLORS.shoe,
      shininess: 55,
      specular: 0xe4eef8,
    })
  );
  bottomMarker.position.copy(mdToWorld(ctx, ctx.bottomMd));
  scene.add(bottomMarker);

  // ---- 随页签 / 色标重建的井筒管体 ----
  const tubeGroup = new THREE.Group();
  scene.add(tubeGroup);

  const rebuildTubes = (tab: TabKey, domain: MetricDomain | null) => {
    disposeChildren(tubeGroup);
    const structureMode = tab === "structure";
    shoeRings.visible = structureMode;
    // 泵体半径（0.34）小于各页签的管体半径，始终置顶绘制以便看清泵位置
    pump.traverse((node) => {
      const mesh = node as THREE.Mesh;
      const material = mesh.material as THREE.MeshPhongMaterial | undefined;
      if (!material) return;
      material.depthTest = false;
      mesh.renderOrder = 10;
    });

    if (tab === "structure") {
      // 井身结构按开次阶梯绘制：每层套管只画裸露井段（上一开套管鞋 → 本开套管鞋），
      // 与二维结构图一致；纯色不透明，各层颜色连续、不混色
      let prevShoe = 0;
      ctx.dataset.casings.forEach((casing) => {
        const start = Math.min(prevShoe, casing.shoeMd);
        if (casing.shoeMd > start + 0.5) {
          const casingMesh = new THREE.Mesh(
            buildTubeGeometry(
              ctx,
              start,
              casing.shoeMd,
              casingRadius(casing.odMm),
              22
            ),
            new THREE.MeshPhongMaterial({
              color: new THREE.Color(casing.color),
              shininess: 28,
              specular: 0x8ea3b8,
              side: THREE.DoubleSide,
            })
          );
          tubeGroup.add(casingMesh);
        }
        prevShoe = casing.shoeMd;
      });
      return;
    }

    // 外圈灰色管套（只画背面，形成环绕彩色管芯的灰边）
    const halo = new THREE.Mesh(
      buildTubeGeometry(ctx, 0, ctx.bottomMd, 0.88, 22),
      new THREE.MeshPhongMaterial({
        color: STRUCT_COLORS.halo,
        shininess: 6,
        specular: 0x1a1a1a,
        side: THREE.BackSide,
      })
    );
    tubeGroup.add(halo);

    // 彩色管芯：按剖面着色，无有效结果的井段取中性灰
    const coreGeometry = buildTubeGeometry(
      ctx,
      0,
      ctx.bottomMd,
      0.63,
      20,
      (md) => colorAtMd(ctx, tab, md, domain).color
    );
    const core = new THREE.Mesh(
      coreGeometry,
      new THREE.MeshPhongMaterial({
        vertexColors: true,
        shininess: 26,
        specular: 0x3a3a3a,
      })
    );
    tubeGroup.add(core);
  };

  // ---- 相机预设与按需渲染 ----
  let activeView: ViewPreset = "iso";
  let baseDistance = 92;
  let needsRender = true;
  let disposed = false;
  let userMoved = false;
  let rafId = 0;
  let active = true;
  let tween: {
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
    start: number;
    duration: number;
  } | null = null;

  const easeInOutCubic = (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  const computeBaseDistance = () => {
    const aspect = width / Math.max(height, 1);
    const halfV = THREE.MathUtils.degToRad(CAMERA_FOV / 2);
    const halfH = Math.atan(Math.tan(halfV) * Math.max(aspect, 0.35));
    baseDistance = (FIT_RADIUS / Math.sin(Math.min(halfV, halfH))) * 1.03;
    controls.minDistance = baseDistance * 0.42;
    controls.maxDistance = baseDistance * 1.9;
  };

  const presetPosition = (view: ViewPreset): THREE.Vector3 => {
    const preset = VIEW_PRESETS[view];
    const dist = baseDistance * preset.dist;
    return new THREE.Vector3(
      CAMERA_TARGET.x + dist * Math.sin(preset.az) * Math.cos(preset.el),
      CAMERA_TARGET.y + dist * Math.sin(preset.el),
      CAMERA_TARGET.z + dist * Math.cos(preset.az) * Math.cos(preset.el)
    );
  };

  const schedule = () => {
    if (disposed || rafId || !active || document.hidden) return;
    rafId = requestAnimationFrame(tick);
  };

  const requestRender = () => {
    needsRender = true;
    schedule();
  };

  const renderNow = () => {
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
    options.onRender?.();
  };

  const applyView = (view: ViewPreset, instant = false) => {
    activeView = view;
    const targetPos = presetPosition(view);
    const now = performance.now();
    if (instant) {
      tween = null;
      camera.position.copy(targetPos);
      controls.target.copy(CAMERA_TARGET);
      controls.update();
      userMoved = false;
      requestRender();
      return;
    }
    tween = {
      fromPos: camera.position.clone(),
      toPos: targetPos,
      start: now,
      duration: 620,
    };
    userMoved = false;
    requestRender();
  };

  controls.addEventListener("start", () => {
    tween = null;
    userMoved = true;
  });
  controls.addEventListener("change", requestRender);

  const tmpView = new THREE.Vector3();
  const tmpProj = new THREE.Vector3();

  const project = (world: THREE.Vector3): ProjectedPoint => {
    tmpView.copy(world).applyMatrix4(camera.matrixWorldInverse);
    tmpProj.copy(world).project(camera);
    return {
      x: (tmpProj.x * 0.5 + 0.5) * width,
      y: (-tmpProj.y * 0.5 + 0.5) * height,
      visible: tmpView.z < -0.05 && tmpProj.z < 1,
    };
  };

  const resize = () => {
    width = host.clientWidth || width;
    height = host.clientHeight || height;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    computeBaseDistance();
    if (!userMoved && !tween) {
      const pos = presetPosition(activeView);
      camera.position.copy(pos);
      controls.target.copy(CAMERA_TARGET);
      controls.update();
    }
    requestRender();
  };

  const setTab = (tab: TabKey, domain: MetricDomain | null) => {
    rebuildTubes(tab, domain);
    requestRender();
  };

  const setActive = (value: boolean) => {
    if (active === value) return;
    active = value;
    if (!active) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      return;
    }
    requestRender();
  };

  const prepareCapture = () => {
    if (disposed) return;
    renderNow();
  };

  function tick(now: number) {
    rafId = 0;
    if (disposed) return;
    let more = false;

    if (tween) {
      const raw = Math.min((now - tween.start) / tween.duration, 1);
      const t = easeInOutCubic(raw);
      camera.position.lerpVectors(tween.fromPos, tween.toPos, t);
      controls.target.copy(CAMERA_TARGET);
      if (raw >= 1) tween = null;
      needsRender = true;
      more = true;
    }

    // 阻尼未收敛时 update() 返回 true，需要继续逐帧推进直到静止
    if (controls.update()) {
      needsRender = true;
      more = true;
    }

    if (needsRender) {
      needsRender = false;
      renderNow();
    }

    if (more) schedule();
  }

  const onVisibilityChange = () => {
    if (disposed) return;
    if (document.hidden) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      return;
    }
    requestRender();
  };

  document.addEventListener("visibilitychange", onVisibilityChange);

  // 初始化
  computeBaseDistance();
  applyView("iso", true);
  rebuildTubes("structure", null);
  schedule();

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    document.removeEventListener("visibilitychange", onVisibilityChange);
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    controls.dispose();
    disposeChildren(scene as unknown as THREE.Group);
    renderer.dispose();
    if (renderer.domElement.parentElement === host) {
      host.removeChild(renderer.domElement);
    }
  };

  return {
    setTab,
    applyView,
    setActive,
    prepareCapture,
    resize,
    requestRender,
    project,
    getSize: () => ({ width, height }),
    dispose,
  };
}
