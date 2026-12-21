/**
 * 已给出：教学版三维场景脚手架
 *
 * 这里把「不属于本课核心」的部分先搭好了：
 *   - WebGLRenderer / 相机 / OrbitControls / 灯光 / 深度网格
 *   - 井口装置（圆柱组合）、螺杆泵（橙色胶囊 + 浅色外圈）、井底球
 *   - 视角预设与缓动、resize、请求渲染、dispose
 *
 * 它会调用你实现的 4 个函数：
 *   trajectoryAt / mdToWorld  → 井眼轨迹与标注锚点
 *   buildTubeGeometryData     → 彩色管芯与灰色外圈
 *   colorAtMd                 → 每个测深的温压颜色
 *   projectToScreen           → 把三维锚点投到屏幕像素，驱动 HTML 标注
 *
 * 所以：你只需要改 shared/ 下的 5 个核心函数，不用改这个文件。
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { BOTTOM_MD, PUMP_MD } from "./trajectory";
import { colorAtMd, type TabKey } from "./profile";
import { SCENE_SCALE, mdToWorld } from "./world";
import {
  buildTubeGeometryData,
  type TubeGeometryData,
} from "./tube";
import { projectToScreen } from "./projection";
import type { LabelKey, ViewPreset } from "./labels";

export const GRID_BOUNDS = {
  xMin: -2.6,
  xMax: 37.0,
  zMin: -5.5,
  zMax: 5.5,
  yTop: 1.8,
  yBottom: -21.0,
};

export const GRID_TICKS = [0, 500, 1000, 1500];

export interface GridTickWorld {
  label: string;
  world: THREE.Vector3;
}

export const GRID_TICK_WORLDS: GridTickWorld[] = GRID_TICKS.map((tvd) => ({
  label: String(tvd),
  world: new THREE.Vector3(
    GRID_BOUNDS.xMax + 1.25,
    -tvd * SCENE_SCALE,
    GRID_BOUNDS.zMax
  ),
}));

export const GRID_UNIT_WORLD = new THREE.Vector3(
  GRID_BOUNDS.xMax + 1.25,
  GRID_BOUNDS.yTop + 1.55,
  GRID_BOUNDS.zMax
);

export function annotationAnchorWorld(md: number, key: LabelKey): THREE.Vector3 {
  if (key === "wellhead") return new THREE.Vector3(0, 0.62, 0);
  if (key === "casingShoe") {
    return mdToWorld(md).add(new THREE.Vector3(0.32, -0.34, 0.38));
  }
  if (key === "wellBottom") {
    return mdToWorld(md).add(new THREE.Vector3(0.3, -0.18, 0.25));
  }
  return mdToWorld(md);
}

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
  const tickYs = GRID_TICKS.map((tvd) => -tvd * SCENE_SCALE);
  const xGridValues = [0, 500, 1000, 1500, 2000, 2500].map(
    (dis) => dis * SCENE_SCALE
  );

  const gridLines: number[] = [];
  const outlineLines: number[] = [];

  tickYs.forEach((y) => pushSegment(gridLines, xMin, y, zMin, xMax, y, zMin));
  [xMin, ...xGridValues, xMax].forEach((x) =>
    pushSegment(gridLines, x, yTop, zMin, x, yBottom, zMin)
  );

  tickYs.forEach((y) => {
    pushSegment(gridLines, xMin, y, zMin, xMin, y, zMax);
    pushSegment(gridLines, xMax, y, zMin, xMax, y, zMax);
  });
  [zMin, 0, zMax].forEach((z) => {
    pushSegment(gridLines, xMin, yTop, z, xMin, yBottom, z);
    pushSegment(gridLines, xMax, yTop, z, xMax, yBottom, z);
  });

  [zMin, 0, zMax].forEach((z) => {
    pushSegment(gridLines, xMin, yBottom, z, xMax, yBottom, z);
  });
  [xMin, ...xGridValues, xMax].forEach((x) => {
    pushSegment(gridLines, x, yBottom, zMin, x, yBottom, zMax);
  });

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
  tickYs.forEach((y) => {
    pushSegment(outlineLines, xMax, y, zMax, xMax + 0.85, y, zMax);
  });

  const makeLines = (positions: number[], color: number, opacity: number) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3)
    );
    return new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ color, transparent: true, opacity })
    );
  };

  group.add(makeLines(gridLines, 0xd5e0ea, 0.78));
  group.add(makeLines(outlineLines, 0xbccfe0, 0.85));
  return group;
}

function disposeChildren(group: THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const mat = mesh.material;
    if (Array.isArray(mat)) mat.forEach((m) => materials.add(m));
    else if (mat) materials.add(mat);
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  group.clear();
}

function geometryFromTubeData(data: TubeGeometryData): THREE.BufferGeometry | null {
  if (
    !data ||
    !Array.isArray(data.positions) ||
    !Array.isArray(data.indices) ||
    data.positions.length === 0 ||
    data.indices.length === 0
  ) {
    return null;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(data.positions, 3)
  );
  if (data.normals && data.normals.length === data.positions.length) {
    geometry.setAttribute(
      "normal",
      new THREE.Float32BufferAttribute(data.normals, 3)
    );
  } else {
    geometry.computeVertexNormals();
  }
  if (data.colors && data.colors.length === data.positions.length) {
    geometry.setAttribute(
      "color",
      new THREE.Float32BufferAttribute(data.colors, 3)
    );
  }
  geometry.setIndex(data.indices);
  return geometry;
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

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd6dfe8, 2.1));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.35);
  keyLight.position.set(16, 28, 44);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xeaf2ff, 0.85);
  fillLight.position.set(-24, 6, 22);
  scene.add(fillLight);

  scene.add(buildGrid());

  // 井口装置（简化符号）
  const wellhead = new THREE.Group();
  const wellheadParts: [number, number, number, number][] = [
    [1.15, 0.34, 0.17, 0x4c637b],
    [0.86, 0.55, 0.59, 0x3a4f66],
    [0.62, 0.3, 0.99, 0x5d768f],
  ];
  wellheadParts.forEach(([radius, cylHeight, y, color]) => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, cylHeight, 28),
      new THREE.MeshPhongMaterial({ color, shininess: 46, specular: 0xaebfd0 })
    );
    mesh.position.y = y;
    wellhead.add(mesh);
  });
  scene.add(wellhead);

  // 螺杆泵（橙色胶囊 + 浅色外圈，盖在管上）
  let pump: THREE.Group | null = null;
  let shoe: THREE.Mesh | null = null;
  try {
    const pumpPosition = mdToWorld(PUMP_MD);
    const pumpTangent = new THREE.Vector3()
      .subVectors(mdToWorld(PUMP_MD + 10), mdToWorld(PUMP_MD - 10))
      .normalize();
    pump = new THREE.Group();
    pump.position.copy(pumpPosition);
    pump.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pumpTangent);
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
        color: 0xf28c28,
        shininess: 60,
        specular: 0xffe0b5,
        emissive: 0x2b1300,
      })
    );
    pump.add(pumpRim, pumpBody);
    scene.add(pump);

    shoe = new THREE.Mesh(
      new THREE.SphereGeometry(0.86, 28, 18),
      new THREE.MeshPhongMaterial({
        color: 0x6f8ca6,
        shininess: 55,
        specular: 0xe4eef8,
      })
    );
    shoe.position.copy(mdToWorld(BOTTOM_MD));
    scene.add(shoe);
  } catch (error) {
    console.warn("[welllearn] 初始化轨迹相关部件失败：", error);
  }

  // 随页签重建的井筒管体
  const tubeGroup = new THREE.Group();
  scene.add(tubeGroup);
  const haloMaterial = new THREE.MeshPhongMaterial({
    color: 0xc2ccd6,
    shininess: 6,
    specular: 0x1a1a1a,
    side: THREE.BackSide,
  });

  const rebuildTubes = (tab: TabKey) => {
    disposeChildren(tubeGroup);
    try {
      const haloData = buildTubeGeometryData(0, BOTTOM_MD, {
        radius: 0.88,
        radialSegments: 22,
      });
      const haloGeometry = geometryFromTubeData(haloData);
      if (haloGeometry) {
        tubeGroup.add(new THREE.Mesh(haloGeometry, haloMaterial));
      }
    } catch (error) {
      console.warn("[welllearn] buildTubeGeometryData（灰色外圈）抛错：", error);
    }

    try {
      const coreData = buildTubeGeometryData(0, BOTTOM_MD, {
        radius: 0.63,
        radialSegments: 20,
        colorAt: (md) => colorAtMd(tab, md).color,
      });
      const coreGeometry = geometryFromTubeData(coreData);
      if (coreGeometry) {
        const hasColor =
          coreData.colors && coreData.colors.length === coreData.positions.length;
        tubeGroup.add(
          new THREE.Mesh(
            coreGeometry,
            new THREE.MeshPhongMaterial(
              hasColor
                ? {
                    vertexColors: true,
                    shininess: 26,
                    specular: 0x3a3a3a,
                  }
                : { color: 0x9aa4b0, shininess: 26, specular: 0x3a3a3a }
            )
          )
        );
      }
    } catch (error) {
      console.warn("[welllearn] buildTubeGeometryData（彩色管芯）抛错：", error);
    }
  };

  let activeView: ViewPreset = "iso";
  let baseDistance = 78;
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
      start: performance.now(),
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
    try {
      return projectToScreen(world, camera, width, height);
    } catch (error) {
      return { x: 0, y: 0, visible: false };
    }
  };

  const resize = () => {
    width = host.clientWidth || width;
    height = host.clientHeight || height;
    renderer.setSize(width, height);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    computeBaseDistance();
    if (!userMoved && !tween) {
      camera.position.copy(presetPosition(activeView));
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

  computeBaseDistance();
  applyView("iso", true);
  rafId = requestAnimationFrame(tick);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    controls.dispose();
    disposeChildren(scene as unknown as THREE.Group);
    haloMaterial.dispose();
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
