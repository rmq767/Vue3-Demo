import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  BOTTOM_MD,
  PUMP_MD,
  TUBING_BOTTOM_MD,
  colorAtMd,
  samplePath,
  trajectoryAt,
  type LabelKey,
  type RgbColor,
  type TabKey,
  type ViewPreset,
} from "./data";

/** 场景比例：水平位移与垂深使用同一比例，1 m → 0.013 场景单位，三向等比例、不做垂向夸张 */
export const WORLD_SCALE = { x: 0.013, y: 0.013 };

/** 三维深度网格范围（场景单位） */
export const GRID_BOUNDS = {
  xMin: -2.6,
  xMax: 37.0,
  zMin: -5.5,
  zMax: 5.5,
  yTop: 1.8,
  yBottom: -21.0,
};

export const GRID_TICKS = [0, 500, 1000, 1500];

export function mdToWorld(md: number, target = new THREE.Vector3()): THREE.Vector3 {
  const p = trajectoryAt(md);
  return target.set(p.dis * WORLD_SCALE.x, -p.tvd * WORLD_SCALE.y, 0);
}

export function annotationAnchorWorld(md: number, key: LabelKey): THREE.Vector3 {
  if (key === "wellhead") return new THREE.Vector3(0, 0.62, 0);
  if (key === "casingShoe") {
    const p = mdToWorld(md);
    return p.add(new THREE.Vector3(0.32, -0.34, 0.38));
  }
  if (key === "wellBottom") {
    const p = mdToWorld(md);
    return p.add(new THREE.Vector3(0.3, -0.18, 0.25));
  }
  return mdToWorld(md);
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
  setTab(tab: TabKey): void;
  applyView(view: ViewPreset, instant?: boolean): void;
  resize(): void;
  requestRender(): void;
  project(world: THREE.Vector3): ProjectedPoint;
  getSize(): { width: number; height: number };
  dispose(): void;
}

const SCENE_COLORS = {
  halo: 0xc2ccd6,
  structureCasing: 0x89a3bc,
  structureTubing: 0x2f74bd,
  pump: 0xf28c28,
  wellheadDark: 0x3a4f66,
  wellheadMid: 0x4c637b,
  wellheadLight: 0x5d768f,
  shoe: 0x6f8ca6,
  grid: 0xd5e0ea,
  gridOutline: 0xbccfe0,
};

const CAMERA_FOV = 30;
const CAMERA_TARGET = new THREE.Vector3(17.0, -9.4, 0);
const FIT_RADIUS = 19.6;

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

function buildTubeGeometry(
  mdStart: number,
  mdEnd: number,
  radius: number,
  radialSegments: number,
  colorAt?: (md: number) => RgbColor
): THREE.BufferGeometry {
  const samples = samplePath(mdStart, mdEnd, 8);
  const centers = samples.map((s) => mdToWorld(s.md));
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
  options: WellSceneOptions = {}
): WellSceneController {
  let width = host.clientWidth || 800;
  let height = host.clientHeight || 560;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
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

  // ---- 静态部件：井口、螺杆泵、井底 / 套管鞋 ----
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

  const pumpPosition = mdToWorld(PUMP_MD);
  const pumpTangent = new THREE.Vector3()
    .subVectors(mdToWorld(PUMP_MD + 10), mdToWorld(PUMP_MD - 10))
    .normalize();
  const pump = new THREE.Group();
  pump.position.copy(pumpPosition);
  pump.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    pumpTangent
  );
  const pumpRim = new THREE.Mesh(
    new THREE.CapsuleGeometry(1.08, 0.24, 8, 22),
    new THREE.MeshPhongMaterial({
      color: 0xfff8ee,
      shininess: 20,
      specular: 0xffffff,
      side: THREE.BackSide,
    })
  );
  const pumpBody = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.9, 0.6, 8, 22),
    new THREE.MeshPhongMaterial({
      color: SCENE_COLORS.pump,
      shininess: 60,
      specular: 0xffe0b5,
      emissive: 0x2b1300,
    })
  );
  pump.add(pumpRim, pumpBody);
  scene.add(pump);

  const shoe = new THREE.Mesh(
    new THREE.SphereGeometry(0.86, 28, 18),
    new THREE.MeshPhongMaterial({
      color: SCENE_COLORS.shoe,
      shininess: 55,
      specular: 0xe4eef8,
    })
  );
  shoe.position.copy(mdToWorld(BOTTOM_MD));
  scene.add(shoe);

  // ---- 随页签重建的井筒管体 ----
  const tubeGroup = new THREE.Group();
  scene.add(tubeGroup);

  const haloMaterial = new THREE.MeshPhongMaterial({
    color: SCENE_COLORS.halo,
    shininess: 6,
    specular: 0x1a1a1a,
    side: THREE.BackSide,
  });

  const rebuildTubes = (tab: TabKey) => {
    disposeChildren(tubeGroup);

    if (tab === "structure") {
      // 套管：灰蓝，用背面渲染露出内腔，油管蓝管从中穿过，层次清晰
      const casing = new THREE.Mesh(
        buildTubeGeometry(0, BOTTOM_MD, 0.88, 22),
        new THREE.MeshPhongMaterial({
          color: SCENE_COLORS.structureCasing,
          shininess: 14,
          specular: 0x4a5c6e,
          side: THREE.BackSide,
        })
      );
      tubeGroup.add(casing);

      const tubing = new THREE.Mesh(
        buildTubeGeometry(0, TUBING_BOTTOM_MD, 0.37, 16),
        new THREE.MeshPhongMaterial({
          color: SCENE_COLORS.structureTubing,
          shininess: 42,
          specular: 0xb7d4f0,
        })
      );
      tubeGroup.add(tubing);
      return;
    }

    // 外圈灰色管套（只画背面，形成环绕彩色管芯的灰边）
    const halo = new THREE.Mesh(
      buildTubeGeometry(0, BOTTOM_MD, 0.88, 22),
      haloMaterial
    );
    tubeGroup.add(halo);

    // 彩色管芯：按剖面着色，无有效结果的井段取中性灰
    const coreGeometry = buildTubeGeometry(
      0,
      BOTTOM_MD,
      0.63,
      20,
      (md) => colorAtMd(tab, md).color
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

  // ---- 相机预设与过渡 ----
  let activeView: ViewPreset = "iso";
  let baseDistance = 92;
  let needsRender = true;
  let disposed = false;
  let userMoved = false;
  let rafId = 0;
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

  const requestRender = () => {
    needsRender = true;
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

  const project = (world: THREE.Vector3): ProjectedPoint => {
    const viewSpace = world.clone().applyMatrix4(camera.matrixWorldInverse);
    const ndc = world.clone().project(camera);
    return {
      x: (ndc.x * 0.5 + 0.5) * width,
      y: (-ndc.y * 0.5 + 0.5) * height,
      visible: viewSpace.z < -0.05 && ndc.z < 1,
    };
  };

  const resize = () => {
    width = host.clientWidth || width;
    height = host.clientHeight || height;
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

  const setTab = (tab: TabKey) => {
    rebuildTubes(tab);
    requestRender();
  };

  const tick = (now: number) => {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);

    if (tween) {
      const raw = Math.min((now - tween.start) / tween.duration, 1);
      const t = easeInOutCubic(raw);
      camera.position.lerpVectors(tween.fromPos, tween.toPos, t);
      controls.target.copy(CAMERA_TARGET);
      if (raw >= 1) tween = null;
      requestRender();
    }

    controls.update();

    if (!needsRender) return;
    needsRender = false;
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
    options.onRender?.();
  };

  // 初始化
  computeBaseDistance();
  applyView("iso", true);
  rafId = requestAnimationFrame(tick);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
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
    resize,
    requestRender,
    project,
    getSize: () => ({ width, height }),
    dispose,
  };
}
