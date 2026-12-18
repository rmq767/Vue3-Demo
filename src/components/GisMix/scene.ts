import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { pointInRing, type GeoPoint } from "./analysis";
import { localToLonLat } from "./geo";
import { createPerimeterFence } from "./fence";
import { createSiteFacilities } from "./facilities";
import {
  createInjectionStation,
  createPipelineProps,
  createSafetyProps,
  createTankfarmAux,
} from "./equipment";

/** 场区边界（局部米制：东、北），首尾自动闭合 */
export const RING_LOCAL: Array<[number, number]> = [
  [-230, -160],
  [40, -235],
  [225, -130],
  [235, 70],
  [140, 205],
  [-90, 230],
  [-230, 120],
  [-220, -60],
];

export const RING_WGS84: GeoPoint[] = RING_LOCAL.map(([east, north]) =>
  localToLonLat(east, north),
);

/** 集输管线走向（局部米制：东、北） */
export const PIPELINE_LOCAL: Array<[number, number]> = [
  [-95, -110], // W-103
  [-120, 85], // W-101
  [-52, 46],
  [-26, 17], // 罐区北侧绕行
  [26, 17],
  [34, -2],
  [60, -30], // 火炬塔
  [96, -44],
  [128, -46], // 从 W-104 注水井北侧绕行
  [133, 20],
  [125, 110], // W-102
];

export interface SceneMetric {
  label: string;
  value: string;
}

export type FeatureState = "normal" | "fault";

export interface SceneFeature {
  id: string;
  name: string;
  kind: "well" | "tankfarm" | "flare" | "gate";
  kindLabel: string;
  /** WGS84 数据坐标 */
  lon: number;
  lat: number;
  status: string;
  /** 状态灯颜色：normal 绿色，fault 红色 */
  state: FeatureState;
  desc: string;
  metrics: SceneMetric[];
}

type WellState = "running" | "fault";

interface WellSpec {
  id: string;
  name: string;
  east: number;
  north: number;
  yaw: number;
  state: WellState;
  status: string;
  depth: string;
  output: string;
  desc: string;
  /** injection = 注水井（注水橇 + 井口，不用抽油机模型） */
  station?: "injection";
}

const WELL_SPECS: WellSpec[] = [
  { id: "W-101", name: "W-101 采油井", east: -120, north: 85, yaw: -0.35, state: "running", status: "正常生产", depth: "2860 m", output: "12.4 t/d", desc: "抽油机正常运行中，采出液经集输管线汇入中心罐区。" },
  { id: "W-102", name: "W-102 采油井", east: 125, north: 110, yaw: 2.2, state: "running", status: "正常生产", depth: "3120 m", output: "9.8 t/d", desc: "抽油机正常运行中，采出液经集输管线汇入中心罐区。" },
  { id: "W-103", name: "W-103 采油井", east: -95, north: -110, yaw: 0.8, state: "fault", status: "故障停机", depth: "2740 m", output: "0 t/d", desc: "抽油机已停机，井口红色告警灯闪烁，等待检修。" },
  { id: "W-104", name: "W-104 注水井", east: 140, north: -70, yaw: -2.4, state: "running", status: "正常注水", depth: "2980 m", output: "注水 85 m³/d", desc: "配水间注水泵运行中，高压水经蓝色注水管线注入井口，维持地层压力。", station: "injection" },
];

function wellFeature(spec: WellSpec): SceneFeature {
  const geo = localToLonLat(spec.east, spec.north);
  const isInjection = spec.station === "injection";
  return {
    id: spec.id,
    name: spec.name,
    kind: "well",
    kindLabel: isInjection ? "注水设施" : "采油设施",
    lon: geo.lon,
    lat: geo.lat,
    status: spec.status,
    state: spec.state === "fault" ? "fault" : "normal",
    desc: spec.desc,
    metrics: [
      { label: "井深", value: spec.depth },
      { label: isInjection ? "日注水量" : "日产液", value: spec.output },
      { label: "局部坐标", value: `东 ${spec.east} m / 北 ${spec.north} m` },
    ],
  };
}

const TANKFARM_GEO = localToLonLat(0, 0);
const FLARE_GEO = localToLonLat(60, -30);
const GATE_LOCAL: [number, number] = [-95, -197];
const GATE_GEO = localToLonLat(GATE_LOCAL[0], GATE_LOCAL[1]);

export const FEATURES: SceneFeature[] = [
  ...WELL_SPECS.map(wellFeature),
  {
    id: "tankfarm",
    name: "中心罐区",
    kind: "tankfarm",
    kindLabel: "储运设施",
    lon: TANKFARM_GEO.lon,
    lat: TANKFARM_GEO.lat,
    status: "运行中",
    state: "normal",
    desc: "两座立式储罐 + 防火堤，接收各井来液并外输至处理站。",
    metrics: [
      { label: "储罐", value: "2 座" },
      { label: "单罐容量", value: "3000 m³" },
      { label: "防火堤", value: "高 0.9 m" },
    ],
  },
  {
    id: "flare",
    name: "火炬塔",
    kind: "flare",
    kindLabel: "安全设施",
    lon: FLARE_GEO.lon,
    lat: FLARE_GEO.lat,
    status: "待命",
    state: "normal",
    desc: "事故与检修工况下燃烧放空天然气，三向拉索固定。",
    metrics: [
      { label: "塔高", value: "34 m" },
      { label: "形式", value: "高架火炬" },
      { label: "局部坐标", value: "东 60 m / 北 -30 m" },
    ],
  },
];

/** 场区大门（Three 三维门体 + CSS2D 标签，点击门体拾取） */
export const GATE_FEATURE: SceneFeature = {
  id: "gate",
  name: "场区大门",
  kind: "gate",
  kindLabel: "场区设施",
  lon: GATE_GEO.lon,
  lat: GATE_GEO.lat,
  status: "值守中",
  state: "normal",
  desc: "场区南侧主出入口：双扇钢栅栏门与门楣标牌，门内设门卫室；点击门体查看详情。",
  metrics: [
    { label: "位置", value: "场区南侧边界" },
    { label: "门型", value: "双扇钢栅栏门" },
    { label: "门宽", value: "14 m" },
  ],
};

const MODEL_SCALE = {
  pumpjack: 1.8,
  tankfarm: 1.3,
  flare: 1.0,
} as const;

// ===== 抽油机运动学参数（模型局部坐标，由 pumpjack.glb 几何实测得到）=====
// 四连杆机构：曲柄绕减速箱输出轴旋转 → 连杆带动游梁绕支架轴摆动 → 驴头经悬绳器带动光杆上下往复
const PUMPJACK = {
  /** 游梁支点（支架轴心） */
  beamPivot: new THREE.Vector2(0.6, 7.93),
  /** 曲柄回转中心（减速箱输出轴心） */
  crankCenter: new THREE.Vector2(-1.4, 1.585),
  /** 曲柄销初始位置 */
  crankPin: new THREE.Vector2(-0.81, 1.765),
  /** 游梁尾部（连杆上端铰点）初始位置 */
  beamTail: new THREE.Vector2(-1.1, 7.88),
  /** 驴头悬挂点初始位置（悬绳器顶部） */
  hangerAttach: new THREE.Vector2(4.15, 6.8),
} as const;
const CRANK_RADIUS = PUMPJACK.crankPin.clone().sub(PUMPJACK.crankCenter).length();
const PITMAN_LENGTH = PUMPJACK.beamTail.clone().sub(PUMPJACK.crankPin).length();
const BEAM_TAIL_ARM = PUMPJACK.beamTail.clone().sub(PUMPJACK.beamPivot).length();
const CRANK_PHI0 = Math.atan2(
  PUMPJACK.crankPin.y - PUMPJACK.crankCenter.y,
  PUMPJACK.crankPin.x - PUMPJACK.crankCenter.x,
);
const BEAM_TAIL0_ANGLE = Math.atan2(
  PUMPJACK.beamTail.y - PUMPJACK.beamPivot.y,
  PUMPJACK.beamTail.x - PUMPJACK.beamPivot.x,
);
const PITMAN0_ANGLE = Math.atan2(
  PUMPJACK.beamTail.y - PUMPJACK.crankPin.y,
  PUMPJACK.beamTail.x - PUMPJACK.crankPin.x,
);

/** 抽油机运动相位（局部尺寸，单位 m / rad） */
interface PumpjackPose {
  /** 游梁绕支点转角：正值为驴头端上抬（上冲程） */
  theta: number;
  pinX: number;
  pinY: number;
  /** 连杆当前倾角 */
  pitmanAngle: number;
  /** 悬绳器 / 光杆的竖直位移 */
  hangerDy: number;
}

/** 由曲柄转角解算四连杆姿态：连杆长度守恒，游梁尾部铰点必然落在连杆顶端 */
function solvePumpjack(crankAngle: number): PumpjackPose {
  const phi = CRANK_PHI0 + crankAngle;
  const pinX = PUMPJACK.crankCenter.x + CRANK_RADIUS * Math.cos(phi);
  const pinY = PUMPJACK.crankCenter.y + CRANK_RADIUS * Math.sin(phi);

  const dx = pinX - PUMPJACK.beamPivot.x;
  const dy = pinY - PUMPJACK.beamPivot.y;
  const d = Math.hypot(dx, dy);
  const cosBeta = THREE.MathUtils.clamp(
    (BEAM_TAIL_ARM * BEAM_TAIL_ARM + d * d - PITMAN_LENGTH * PITMAN_LENGTH) /
      (2 * BEAM_TAIL_ARM * d),
    -1,
    1,
  );
  const beta = Math.acos(cosBeta);
  const tailAngle = Math.atan2(dy, dx) - beta;
  const theta = Math.atan2(
    Math.sin(tailAngle - BEAM_TAIL0_ANGLE),
    Math.cos(tailAngle - BEAM_TAIL0_ANGLE),
  );

  const tailX = PUMPJACK.beamPivot.x + BEAM_TAIL_ARM * Math.cos(tailAngle);
  const tailY = PUMPJACK.beamPivot.y + BEAM_TAIL_ARM * Math.sin(tailAngle);
  const pitmanAngle = Math.atan2(tailY - pinY, tailX - pinX);

  // 驴头圆弧面近似以支点为圆心，悬挂点绕支点旋转；悬绳器保持竖直，只取竖直位移
  const ax = PUMPJACK.hangerAttach.x - PUMPJACK.beamPivot.x;
  const ay = PUMPJACK.hangerAttach.y - PUMPJACK.beamPivot.y;
  const attachY =
    PUMPJACK.beamPivot.y + ax * Math.sin(theta) + ay * Math.cos(theta);

  return { theta, pinX, pinY, pitmanAngle, hangerDy: attachY - PUMPJACK.hangerAttach.y };
}

/** 业务经纬度 → Three 局部坐标（由页面注入 utils/gis/enuFrame 的 lonLatToThree） */
export type ToThree = (point: GeoPoint, height?: number) => THREE.Vector3;

interface WellAnimator {
  state: WellState;
  phase: number;
  /** 曲柄角速度（rad/s） */
  speed: number;
  crankPivot: THREE.Group;
  beamPivot: THREE.Group;
  pitmanPivot: THREE.Group;
  hangerNode: THREE.Object3D;
  beaconMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  labelEl: HTMLElement;
}

export interface FieldScene {
  group: THREE.Group;
  axes: THREE.AxesHelper;
  pickTargets: THREE.Object3D[];
  update(elapsed: number): void;
  dispose(): void;
}

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

const LABEL_BASE_STYLE = [
  "padding: 3px 8px",
  "border-radius: 4px",
  "background: rgba(6, 16, 28, 0.78)",
  "border: 1px solid rgba(94, 231, 255, 0.55)",
  "color: #d9f6ff",
  "font: 12px/1.2 'Microsoft YaHei', sans-serif",
  "white-space: nowrap",
  "pointer-events: none",
  "user-select: none",
  "text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8)",
].join(";");

function createLabel(
  text: string,
  x: number,
  y: number,
  z: number,
  state?: WellState,
): CSS2DObject {
  const el = document.createElement("div");
  el.textContent = text;
  el.style.cssText = LABEL_BASE_STYLE;
  if (state === "running") {
    el.style.borderColor = "rgba(99, 255, 217, 0.75)";
    el.style.color = "#d9fff4";
  } else if (state === "fault") {
    el.style.borderColor = "rgba(255, 92, 92, 0.9)";
    el.style.background = "rgba(46, 10, 14, 0.85)";
    el.style.color = "#ffe1e1";
  }
  const label = new CSS2DObject(el);
  label.position.set(x, y, z);
  return label;
}

/** 场区外围树林：InstancedMesh 一次画完 1800 棵同构针叶树（手册 3.4） */
function createForest(toThree: ToThree): THREE.InstancedMesh {
  const maxCount = 1800;
  const geometry = new THREE.ConeGeometry(2.6, 8, 6);
  geometry.translate(0, 4, 0); // 让底面落在 y=0
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, maxCount);

  const rand = createRng(20261218);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const palette = [0x2f6b4a, 0x3a7a52, 0x275a41, 0x44865c, 0x1f4d38];
  let placed = 0;

  for (let attempt = 0; attempt < maxCount * 8 && placed < maxCount; attempt++) {
    const east = (rand() * 2 - 1) * 360;
    const north = (rand() * 2 - 1) * 360;
    if (pointInRing(localToLonLat(east, north), RING_WGS84)) continue; // 场区内不种树

    const pos = toThree(localToLonLat(east, north), 0);
    const s = 0.75 + rand() * 0.75;
    dummy.position.set(pos.x, 0, pos.z);
    dummy.scale.set(s, 0.8 + rand() * 0.8, s);
    dummy.rotation.y = rand() * Math.PI * 2;
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);
    color.setHex(palette[Math.floor(rand() * palette.length)]);
    mesh.setColorAt(placed, color);
    placed++;
  }

  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** 把若干网格节点收进以 (px,py,pz) 为原点的 Group，便于整体绕该点旋转 */
function wrapPivot(
  model: THREE.Object3D,
  names: string[],
  px: number,
  py: number,
  pz: number,
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(px, py, pz);
  for (const name of names) {
    const node = model.getObjectByName(name);
    if (!node) continue;
    node.position.set(-px, -py, -pz);
    pivot.add(node);
  }
  model.add(pivot);
  return pivot;
}

/** 井口装置（采油树）+ 混凝土井台 + 补位光杆：模型本身缺少井口，补上后光杆往复更符合真实井场 */
function createWellheadKit(): THREE.Group {
  const kit = new THREE.Group();

  const concrete = new THREE.MeshStandardMaterial({
    color: 0x7b8388,
    roughness: 0.93,
    metalness: 0.02,
  });
  const steel = new THREE.MeshStandardMaterial({
    color: 0x44525d,
    roughness: 0.5,
    metalness: 0.72,
  });
  const red = new THREE.MeshStandardMaterial({
    color: 0xa9332d,
    roughness: 0.55,
    metalness: 0.32,
  });
  const chrome = new THREE.MeshStandardMaterial({
    color: 0xc9d1d6,
    roughness: 0.22,
    metalness: 0.92,
  });

  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const add = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
  ): void => {
    geometry.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)),
        new THREE.Vector3(1, 1, 1),
      ),
    );
    const list = buckets.get(material);
    if (list) list.push(geometry);
    else buckets.set(material, [geometry]);
  };

  // 混凝土井台 + 套管头
  add(new THREE.CylinderGeometry(1.35, 1.42, 0.1, 28), concrete, 0, 0.05, 0);
  add(new THREE.CylinderGeometry(0.36, 0.36, 0.1, 20), steel, 0, 0.15, 0);
  add(new THREE.CylinderGeometry(0.26, 0.3, 0.5, 20), steel, 0, 0.45, 0);
  add(new THREE.CylinderGeometry(0.33, 0.33, 0.08, 20), steel, 0, 0.74, 0);
  // 采油树主体 + 顶部盘根盒
  add(new THREE.CylinderGeometry(0.21, 0.24, 0.42, 18), steel, 0, 0.99, 0);
  add(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 20), steel, 0, 1.24, 0);
  add(new THREE.CylinderGeometry(0.12, 0.17, 0.26, 16), steel, 0, 1.41, 0);
  // 两侧生产闸门（沿 z 向伸出）+ 红色手轮
  add(new THREE.CylinderGeometry(0.105, 0.105, 0.88, 14), steel, 0, 0.98, 0, Math.PI / 2);
  for (const side of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16), steel, 0, 0.98, side * 0.46, Math.PI / 2);
    add(new THREE.CylinderGeometry(0.075, 0.075, 0.18, 12), steel, 0, 0.98, side * 0.57, Math.PI / 2);
    add(new THREE.TorusGeometry(0.17, 0.03, 8, 20), red, 0, 0.98, side * 0.68);
    add(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 10), red, 0, 0.98, side * 0.68, Math.PI / 2);
  }
  // 光杆：比模型自带杆略细并高出盘根盒，悬绳器上行露出的段落由它补位，下潜段落藏进模型中
  add(new THREE.CylinderGeometry(0.05, 0.05, 2.0, 10), chrome, 0, 1.2, 0);

  for (const [material, list] of buckets) {
    const merged = mergeGeometries(list, false);
    list.forEach((g) => g.dispose());
    if (merged) kit.add(new THREE.Mesh(merged, material));
  }
  return kit;
}

const FLAME_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uHeight;
  uniform vec2 uWind;
  varying vec2 vUv;
  varying float vH;
  varying float vFresnel;

  void main() {
    vUv = uv;
    float h = clamp(position.y / uHeight, 0.0, 1.0);
    vH = h;

    vec3 p = position;
    float ang = atan(p.z, p.x);
    float wobble = 1.0 + (sin(uTime * 7.3 + h * 11.0 + ang * 2.0) * 0.10
      + sin(uTime * 13.1 - h * 17.0 + ang * 3.0) * 0.06) * h;
    p.xz *= wobble;

    // 顶部随风摆动：高度越高偏移越大
    float bend = pow(h, 1.5);
    p.x += (uWind.x * uHeight * 0.45 * h + sin(uTime * 2.1 + h * 4.5) * 0.42
      + sin(uTime * 6.7 - h * 9.0) * 0.2) * bend;
    p.z += (uWind.y * uHeight * 0.45 * h + cos(uTime * 1.8 + h * 4.0) * 0.34
      + sin(uTime * 5.3 + h * 7.5) * 0.16) * bend;
    p.y *= 1.0 + 0.08 * sin(uTime * 5.1 + 0.6) + 0.04 * sin(uTime * 11.3);

    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vFresnel = abs(dot(n, normalize(-mvPosition.xyz)));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FLAME_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uCore;
  uniform vec3 uColBottom;
  uniform vec3 uColMid;
  uniform vec3 uColTop;
  varying vec2 vUv;
  varying float vH;
  varying float vFresnel;

  void main() {
    float h = vH;
    float around = vUv.x * 6.28318;
    float flowA = 0.5 + 0.5 * sin(around * 3.0 + uTime * 9.0 + h * 16.0);
    float flowB = 0.5 + 0.5 * sin(around * 5.0 - uTime * 7.0 - h * 12.0);
    float flow = mix(flowA, flowB, 0.5);

    vec3 col = mix(uColBottom, uColMid, smoothstep(0.02, 0.30, h));
    col = mix(col, uColTop, smoothstep(0.38, 0.95, h));

    // 视线越正对火焰法线越亮，边缘自然透明，形成柔和体积感
    float core = pow(vFresnel, mix(1.1, 2.2, uCore));
    float alpha = smoothstep(0.0, 0.07, h) * (1.0 - smoothstep(0.62, 1.0, h));
    alpha *= mix(0.12, 1.0, core);
    alpha *= uOpacity * (0.68 + 0.62 * flow);

    vec3 outColor = col * (0.65 + 0.85 * core) * (0.78 + 0.44 * flow);
    gl_FragColor = vec4(outColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, "rgba(255, 224, 160, 1)");
    grad.addColorStop(0.25, "rgba(255, 154, 62, 0.72)");
    grad.addColorStop(0.55, "rgba(255, 102, 30, 0.26)");
    grad.addColorStop(1, "rgba(255, 80, 20, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface FlareEffect {
  group: THREE.Group;
  update(elapsed: number): void;
}

/** 火炬火焰：双层着色器火舌 + 辉光 Sprite + 火星粒子 + 闪烁点光源 */
function createFlareEffect(): FlareEffect {
  const group = new THREE.Group();
  const FLAME_HEIGHT = 8.2;
  const WIND = new THREE.Vector2(0.4, -0.15);

  const profile = [
    [0.36, 0.0],
    [0.5, 0.35],
    [0.82, 1.0],
    [1.08, 2.0],
    [1.16, 3.1],
    [1.04, 4.2],
    [0.8, 5.3],
    [0.52, 6.4],
    [0.27, 7.4],
    [0.09, 8.0],
    [0.0, FLAME_HEIGHT],
  ].map(([radius, y]) => new THREE.Vector2(radius, y));
  const flameGeo = new THREE.LatheGeometry(profile, 24);

  const makeFlameMaterial = (
    palette: { bottom: number; mid: number; top: number },
    opacity: number,
    core: number,
  ): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uHeight: { value: FLAME_HEIGHT },
        uWind: { value: WIND.clone() },
        uOpacity: { value: opacity },
        uCore: { value: core },
        uColBottom: { value: new THREE.Color(palette.bottom) },
        uColMid: { value: new THREE.Color(palette.mid) },
        uColTop: { value: new THREE.Color(palette.top) },
      },
      vertexShader: FLAME_VERTEX_SHADER,
      fragmentShader: FLAME_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

  const outerMat = makeFlameMaterial({ bottom: 0xffa040, mid: 0xff6f1f, top: 0xb82c0a }, 0.9, 0);
  const outer = new THREE.Mesh(flameGeo, outerMat);
  group.add(outer);

  const innerMat = makeFlameMaterial({ bottom: 0x6f9dff, mid: 0xffd27a, top: 0xff7a2a }, 0.95, 0.35);
  const inner = new THREE.Mesh(flameGeo, innerMat);
  inner.scale.set(0.58, 0.62, 0.58);
  group.add(inner);

  const glowTex = createGlowTexture();
  const haloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xff9a4d,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0.5,
    toneMapped: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, 3.0, 0);
  halo.scale.set(11, 11, 1);
  group.add(halo);

  const coreMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffd58a,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
    toneMapped: false,
  });
  const coreGlow = new THREE.Sprite(coreMat);
  coreGlow.position.set(0, 1.3, 0);
  coreGlow.scale.set(4.2, 5.4, 1);
  group.add(coreGlow);

  // 火星：沿上升气流飘散并随高度衰减
  const SPARK_COUNT = 44;
  const rand = createRng(20261219);
  const sparkSeeds = Array.from({ length: SPARK_COUNT }, () => ({
    angle: rand() * Math.PI * 2,
    radius: rand(),
    speed: 0.35 + rand() * 0.45,
    offset: rand(),
    swirl: (rand() * 2 - 1) * 1.6,
    size: 0.6 + rand() * 0.8,
  }));
  const sparkPositions = new Float32Array(SPARK_COUNT * 3);
  const sparkAlphas = new Float32Array(SPARK_COUNT);
  const sparkSizes = new Float32Array(SPARK_COUNT);
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPositions, 3));
  sparkGeo.setAttribute("aAlpha", new THREE.BufferAttribute(sparkAlphas, 1));
  sparkGeo.setAttribute("aSize", new THREE.BufferAttribute(sparkSizes, 1));
  const sparkMat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      attribute float aSize;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * (520.0 / max(1.0, -mvPosition.z)), 1.0, 9.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = 1.0 - smoothstep(0.08, 0.5, length(c));
        if (d <= 0.001) discard;
        gl_FragColor = vec4(vec3(1.0, 0.62, 0.24) * 1.5, d * vAlpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  group.add(sparks);

  // 火焰暖光：让塔顶平台与风筒被火光映亮
  const light = new THREE.PointLight(0xff8a3a, 90, 60, 2);
  light.position.set(0, 3.2, 0);
  group.add(light);

  const update = (elapsed: number): void => {
    const flicker =
      0.82 + 0.12 * Math.sin(elapsed * 6.1) + 0.08 * Math.sin(elapsed * 13.7 + 1.3);
    outerMat.uniforms.uTime.value = elapsed;
    innerMat.uniforms.uTime.value = elapsed * 1.18 + 2.6;
    outerMat.uniforms.uOpacity.value = 0.9 * (0.86 + 0.14 * flicker);
    innerMat.uniforms.uOpacity.value = 0.95 * flicker;
    outer.scale.setScalar(0.98 + 0.04 * Math.sin(elapsed * 4.7));
    inner.scale.set(0.58, 0.62 * (0.96 + 0.09 * flicker), 0.58);

    haloMat.opacity = 0.42 + 0.18 * flicker;
    coreMat.opacity = 0.45 + 0.2 * flicker;
    light.intensity = 70 + 55 * flicker;

    for (let i = 0; i < SPARK_COUNT; i++) {
      const seed = sparkSeeds[i];
      const life = (elapsed * seed.speed + seed.offset) % 1;
      const swirl = seed.angle + elapsed * seed.swirl;
      const spread = (0.35 + seed.radius * 0.9) * life;
      const lift = 0.8 + life * (8.5 + seed.radius * 5.5);
      const windDrift = life * life * 7.0;
      sparkPositions[i * 3] = Math.cos(swirl) * spread + WIND.x * windDrift;
      sparkPositions[i * 3 + 1] = lift;
      sparkPositions[i * 3 + 2] = Math.sin(swirl) * spread + WIND.y * windDrift;
      const fadeIn = Math.min(1, life * 10);
      const fadeOut = Math.pow(1 - life, 1.4);
      sparkAlphas[i] = fadeIn * fadeOut;
      sparkSizes[i] = seed.size * (1.15 - life * 0.55);
    }
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.aAlpha.needsUpdate = true;
    sparkGeo.attributes.aSize.needsUpdate = true;
  };

  return { group, update };
}

function disposeObjectTree(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => materials.add(m));
    else if (mat) materials.add(mat);
  });
  materials.forEach((material) => {
    // 材质 dispose 不会自动释放关联纹理，需要手动遍历（手册 9.1）
    for (const key in material) {
      const value = (material as unknown as Record<string, unknown>)[key];
      if (value && (value as THREE.Texture).isTexture) {
        (value as THREE.Texture).dispose();
      }
    }
    material.dispose();
  });
  geometries.forEach((g) => g.dispose());
}

export function createFieldScene(
  scene: THREE.Scene,
  modelBase: string,
  toThree: ToThree,
): FieldScene {
  const group = new THREE.Group();
  group.name = "field";
  scene.add(group);

  const pickTargets: THREE.Object3D[] = [];
  const labels: CSS2DObject[] = [];
  const flowDots: THREE.Mesh[] = [];
  const wellAnimators: WellAnimator[] = [];
  let disposed = false;

  // === 1. 集输管线（TubeGeometry）+ 流动光点 ===
  const pipelinePoints = PIPELINE_LOCAL.map(([east, north]) =>
    toThree(localToLonLat(east, north), 1.6),
  );
  const pipelineCurve = new THREE.CatmullRomCurve3(pipelinePoints, false, "catmullrom", 0.3);
  const pipelineGeo = new THREE.TubeGeometry(pipelineCurve, 220, 0.55, 8, false);
  const pipelineMat = new THREE.MeshStandardMaterial({
    color: 0x4d7a8c,
    metalness: 0.55,
    roughness: 0.45,
  });
  group.add(new THREE.Mesh(pipelineGeo, pipelineMat));
  // 管线落地管墩 + 截断阀组 + 清管器收发筒
  group.add(createPipelineProps(pipelineCurve));

  const dotGeo = new THREE.SphereGeometry(0.85, 8, 8);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0x63ffd9, toneMapped: false });
  const DOT_COUNT = 16;
  for (let i = 0; i < DOT_COUNT; i++) {
    const dot = new THREE.Mesh(dotGeo, dotMat);
    group.add(dot);
    flowDots.push(dot);
  }

  // === 2. 场区外围树林（InstancedMesh）===
  const forest = createForest(toThree);
  group.add(forest);

  // === 3. CSS2D 标签 ===
  const addLabel = (
    text: string,
    x: number,
    y: number,
    z: number,
    state?: WellState,
  ): HTMLElement => {
    const label = createLabel(text, x, y, z, state);
    group.add(label);
    labels.push(label);
    return label.element;
  };
  const wellLabelEls: HTMLElement[] = WELL_SPECS.map((spec) => {
    const pos = toThree(localToLonLat(spec.east, spec.north), 0);
    const suffix = spec.state === "fault" ? " · 故障" : " · 运行中";
    // 注水井站较矮（约 4m），标签高度相应压低
    const labelY = spec.station === "injection" ? 10.5 : 19.5;
    return addLabel(`${spec.name}${suffix}`, pos.x, labelY, pos.z, spec.state);
  });
  addLabel("中心罐区", 0, 28, 0);
  const flarePos = toThree(FLARE_GEO, 0);
  addLabel("火炬塔", flarePos.x, 43.5, flarePos.z);

  // === 4. 火炬火焰（着色器火舌 + 辉光 + 火星 + 动态点光源）===
  const FLARE_TIP_Y = 33.0;
  const flareEffect = createFlareEffect();
  flareEffect.group.position.set(flarePos.x, FLARE_TIP_Y, flarePos.z);
  group.add(flareEffect.group);

  // === 5. ENU 坐标轴（默认隐藏，HUD 开关控制）===
  const axes = new THREE.AxesHelper(60);
  axes.position.set(0, 0.5, 0);
  axes.visible = false;
  group.add(axes);

  // === 5.5 周界围栏 + 大门 + 场区配套（道路 / 路灯 / 中控室 / 抢修车）===
  const perimeter = createPerimeterFence({
    ring: RING_LOCAL,
    gate: GATE_LOCAL,
    gateWidth: 14,
  });
  group.add(perimeter.group);
  // 大门标签用 CSS2D（DOM 层）绘制，避免像 Cesium 画布内标签那样被 Three 门体/道路遮挡
  addLabel(
    GATE_FEATURE.name,
    perimeter.gateGroup.position.x,
    6.6,
    perimeter.gateGroup.position.z,
  );

  const facilities = createSiteFacilities();
  group.add(facilities.group);

  // 罐区配套（外输泵棚 / 防火堤踏步 / 消防器材）与安全设施（标识牌 / 风向袋 / 摄像头）
  group.add(createTankfarmAux());
  const safetyProps = createSafetyProps();
  group.add(safetyProps.group);

  // === 6. 异步加载 GLB 模型（gltf-model-forge 生成）===
  const loader = new GLTFLoader();
  const setupPickable = (root: THREE.Object3D, featureId: string): void => {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.userData.featureId = featureId;
      pickTargets.push(mesh);
    });
  };

  // 大门门体（Three 侧拾取，featureId = gate）
  setupPickable(perimeter.gateGroup, "gate");

  // W-104 注水井站（注水橇 + 井口 + 蓝色注水管线，独立于抽油机模型）
  const injectionSpec = WELL_SPECS.find((spec) => spec.station === "injection");
  const injection = createInjectionStation();
  if (injectionSpec) {
    injection.group.position.copy(toThree(localToLonLat(injectionSpec.east, injectionSpec.north), 0));
    injection.group.rotation.y = injectionSpec.yaw;
    setupPickable(injection.group, injectionSpec.id);
  }
  group.add(injection.group);

  // 井口状态灯柱、地面光环、井口装置的共享资源
  const wellheadTemplate = createWellheadKit();
  const beaconGeo = new THREE.SphereGeometry(0.17, 14, 14);
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.07, 1.5, 8);
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x4a5560,
    roughness: 0.55,
    metalness: 0.65,
  });
  const ringGeo = new THREE.RingGeometry(3.0, 3.5, 40);
  ringGeo.rotateX(-Math.PI / 2);

  /** 故障井曲柄停转相位（约在驴头接近上死点处卡死） */
  const FAULT_CRANK_ANGLE = 4.15;

  const loadModel = async (name: keyof typeof MODEL_SCALE): Promise<THREE.Group> => {
    const gltf = await loader.loadAsync(`${modelBase}${name}.glb`);
    return gltf.scene;
  };

  const applyPumpjackPose = (animator: WellAnimator, crankAngle: number): void => {
    const pose = solvePumpjack(crankAngle);
    animator.crankPivot.rotation.z = crankAngle;
    animator.beamPivot.rotation.z = pose.theta;
    animator.pitmanPivot.position.set(pose.pinX, pose.pinY, 0);
    const pitmanRot = pose.pitmanAngle - PITMAN0_ANGLE;
    animator.pitmanPivot.rotation.z = Math.atan2(Math.sin(pitmanRot), Math.cos(pitmanRot));
    animator.hangerNode.position.y = pose.hangerDy;
  };

  void (async () => {
    try {
      const [pumpjack, tankfarm, flare] = await Promise.all([
        loadModel("pumpjack"),
        loadModel("tankfarm"),
        loadModel("flare"),
      ]);

      if (disposed) {
        disposeObjectTree(pumpjack);
        disposeObjectTree(tankfarm);
        disposeObjectTree(flare);
        return;
      }

      // 抽油机井场（W-101~W-103，共享同一份几何与材质；曲柄 / 游梁 / 连杆分别包枢轴组）
      WELL_SPECS.filter((spec) => spec.station !== "injection").forEach((spec, index) => {
        const model = pumpjack.clone(true);
        const pos = toThree(localToLonLat(spec.east, spec.north), 0);
        model.position.copy(pos);
        model.scale.setScalar(MODEL_SCALE.pumpjack);
        model.rotation.y = spec.yaw;

        const crankPivot = wrapPivot(
          model,
          ["crank", "crank_pin"],
          PUMPJACK.crankCenter.x,
          PUMPJACK.crankCenter.y,
          0,
        );
        const beamPivot = wrapPivot(
          model,
          ["beam", "horsehead"],
          PUMPJACK.beamPivot.x,
          PUMPJACK.beamPivot.y,
          0,
        );
        const pitmanPivot = wrapPivot(
          model,
          ["pitmans"],
          PUMPJACK.crankPin.x,
          PUMPJACK.crankPin.y,
          0,
        );
        const hangerNode = model.getObjectByName("hanger");
        if (!hangerNode) return;

        // 井口装置（采油树）+ 混凝土井台
        const wellhead = wellheadTemplate.clone(true);
        wellhead.position.set(PUMPJACK.hangerAttach.x, 0, 0);
        model.add(wellhead);

        // 状态灯：正常绿 / 故障红，装在井场灯柱上
        const isFault = spec.state === "fault";
        const beaconMat = new THREE.MeshBasicMaterial({
          color: isFault ? 0xff4d4d : 0x5dffc4,
          transparent: true,
          opacity: 0.95,
          toneMapped: false,
          depthWrite: false,
        });
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(-2.9, 0.87, 1.35);
        model.add(pole);
        const beacon = new THREE.Mesh(beaconGeo, beaconMat);
        beacon.position.set(-2.9, 1.76, 1.35);
        model.add(beacon);

        // 地面光环：运行匀速扩散，故障快速告警扩散
        const ringMat = new THREE.MeshBasicMaterial({
          color: isFault ? 0xff3b3b : 0x35f0c0,
          transparent: true,
          opacity: 0.5,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(0.6, 0.13, 0);
        model.add(ring);

        const animator: WellAnimator = {
          state: spec.state,
          phase: index * 1.7,
          // 约 10~12 冲次/分钟（一次冲程 = 曲柄一整圈），各井略有差异
          speed: 1.08 + index * 0.05,
          crankPivot,
          beamPivot,
          pitmanPivot,
          hangerNode,
          beaconMat,
          ring,
          ringMat,
          labelEl: wellLabelEls[WELL_SPECS.indexOf(spec)],
        };
        applyPumpjackPose(
          animator,
          spec.state === "fault" ? FAULT_CRANK_ANGLE : animator.phase,
        );

        setupPickable(model, spec.id);
        group.add(model);
        wellAnimators.push(animator);
      });

      // 中心罐区
      const tankModel = tankfarm.clone(true);
      tankModel.position.copy(toThree(TANKFARM_GEO, 0));
      tankModel.scale.setScalar(MODEL_SCALE.tankfarm);
      setupPickable(tankModel, "tankfarm");
      group.add(tankModel);

      // 火炬塔
      const flareModel = flare.clone(true);
      flareModel.position.copy(toThree(FLARE_GEO, 0));
      flareModel.scale.setScalar(MODEL_SCALE.flare);
      setupPickable(flareModel, "flare");
      group.add(flareModel);
    } catch (error) {
      console.warn("[GisMix] GLB 模型加载失败，仅显示管线与树林：", error);
    }
  })();

  const update = (elapsed: number): void => {
    // 管线流动：沿曲线按弧长取点
    for (let i = 0; i < flowDots.length; i++) {
      const t = (elapsed * 0.05 + i / flowDots.length) % 1;
      pipelineCurve.getPointAt(t, flowDots[i].position);
    }
    // 火炬火焰：火舌扰动 / 火星上升 / 火光闪烁
    flareEffect.update(elapsed);
    // 场区配套：抢修车警示灯等小动画
    facilities.update(elapsed);
    // 注水井站：蓝色注水光点 / 蓝色指示环 / 泵联轴器旋转
    injection.update(elapsed);
    // 安全设施：风向袋摆动 / 摄像头巡航
    safetyProps.update(elapsed);

    // 井：运行 = 四连杆整机往复（曲柄转 → 连杆摆 → 游梁摇 → 光杆上下）+ 状态灯慢呼吸；
    //     故障 = 曲柄卡死 + 红色告警灯快闪
    for (const a of wellAnimators) {
      if (a.state === "running") {
        applyPumpjackPose(a, elapsed * a.speed + a.phase);
        const breathe = 0.5 + Math.sin(elapsed * 3 + a.phase) * 0.5;
        a.beaconMat.opacity = 0.55 + breathe * 0.45;
        const pulse = (elapsed * 0.45 + a.phase * 0.2) % 1;
        a.ring.scale.setScalar(0.65 + pulse * 1.0);
        a.ringMat.opacity = (1 - pulse) * 0.32;
        if (a.labelEl) a.labelEl.style.opacity = "1";
      } else {
        applyPumpjackPose(a, FAULT_CRANK_ANGLE);
        const blink = Math.sin(elapsed * 12 + a.phase) > 0 ? 1 : 0.12;
        a.beaconMat.opacity = 0.25 + blink * 0.75;
        const pulse = (elapsed * 1.2 + a.phase * 0.15) % 1;
        a.ring.scale.setScalar(0.9 + pulse * 1.5);
        a.ringMat.opacity = (1 - pulse) * 0.8;
        if (a.labelEl) a.labelEl.style.opacity = String(0.55 + blink * 0.45);
      }
    }
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    scene.remove(group);
    disposeObjectTree(group);
    labels.forEach((label) => label.element.remove());
  };

  return { group, axes, pickTargets, update, dispose };
}
