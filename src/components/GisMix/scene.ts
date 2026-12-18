import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { pointInRing, type GeoPoint } from "./analysis";
import { localToLonLat } from "./geo";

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
  [140, -70], // W-104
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
}

const WELL_SPECS: WellSpec[] = [
  { id: "W-101", name: "W-101 采油井", east: -120, north: 85, yaw: -0.35, state: "running", status: "正常生产", depth: "2860 m", output: "12.4 t/d", desc: "抽油机正常运行中，采出液经集输管线汇入中心罐区。" },
  { id: "W-102", name: "W-102 采油井", east: 125, north: 110, yaw: 2.2, state: "running", status: "正常生产", depth: "3120 m", output: "9.8 t/d", desc: "抽油机正常运行中，采出液经集输管线汇入中心罐区。" },
  { id: "W-103", name: "W-103 采油井", east: -95, north: -110, yaw: 0.8, state: "fault", status: "故障停机", depth: "2740 m", output: "0 t/d", desc: "抽油机已停机，井口红色告警灯闪烁，等待检修。" },
  { id: "W-104", name: "W-104 注水井", east: 140, north: -70, yaw: -2.4, state: "running", status: "正常注水", depth: "2980 m", output: "注水 85 m³/d", desc: "注水设备运行中，维持地层压力。" },
];

function wellFeature(spec: WellSpec): SceneFeature {
  const geo = localToLonLat(spec.east, spec.north);
  return {
    id: spec.id,
    name: spec.name,
    kind: "well",
    kindLabel: "采油设施",
    lon: geo.lon,
    lat: geo.lat,
    status: spec.status,
    state: spec.state === "fault" ? "fault" : "normal",
    desc: spec.desc,
    metrics: [
      { label: "井深", value: spec.depth },
      { label: "日产液", value: spec.output },
      { label: "局部坐标", value: `东 ${spec.east} m / 北 ${spec.north} m` },
    ],
  };
}

const TANKFARM_GEO = localToLonLat(0, 0);
const FLARE_GEO = localToLonLat(60, -30);
const GATE_GEO = localToLonLat(-95, -197);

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

/** 场区大门（Cesium Entity 展示，用于演示 Cesium 侧拾取） */
export const GATE_FEATURE: SceneFeature = {
  id: "gate",
  name: "场区大门",
  kind: "gate",
  kindLabel: "场区设施",
  lon: GATE_GEO.lon,
  lat: GATE_GEO.lat,
  status: "值守中",
  state: "normal",
  desc: "由 Cesium Entity 绘制，点击时走 Cesium drillPick 分支，不经过 Three。",
  metrics: [{ label: "位置", value: "场区南侧边界" }],
};

const MODEL_SCALE = {
  pumpjack: 1.8,
  tankfarm: 1.3,
  flare: 1.0,
} as const;

/** 抽油机模型空间内的游梁支点（与 gltf-model-forge pumpjack 预设的 h=9.5 对应） */
const BEAM_PIVOT = { x: 0.6, y: 7.41, z: 0 };

/** 业务经纬度 → Three 局部坐标（由页面注入 utils/gis/enuFrame 的 lonLatToThree） */
export type ToThree = (point: GeoPoint, height?: number) => THREE.Vector3;

interface WellAnimator {
  state: WellState;
  phase: number;
  pivot: THREE.Group;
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

/** 把游梁 / 驴头 / 悬绳器收进一个以支点为原点的 Group，绕 Z 轴摇摆 */
function wrapBeamPivot(model: THREE.Object3D): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(BEAM_PIVOT.x, BEAM_PIVOT.y, BEAM_PIVOT.z);
  for (const name of ["beam", "horsehead", "hanger"]) {
    const node = model.getObjectByName(name);
    if (!node) continue;
    node.position.set(-BEAM_PIVOT.x, -BEAM_PIVOT.y, -BEAM_PIVOT.z);
    pivot.add(node);
  }
  model.add(pivot);
  return pivot;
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
    return addLabel(`${spec.name}${suffix}`, pos.x, 19.5, pos.z, spec.state);
  });
  addLabel("中心罐区", 0, 28, 0);
  addLabel("火炬塔", 60, 38, 30);

  // === 4. 火炬火焰（自发光 + 呼吸缩放）===
  const flameGeo = new THREE.ConeGeometry(1.6, 5, 10);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xffb347,
    transparent: true,
    opacity: 0.9,
    toneMapped: false,
  });
  const flame = new THREE.Mesh(flameGeo, flameMat);
  flame.position.set(60, 37, 30);
  group.add(flame);

  // === 5. ENU 坐标轴（默认隐藏，HUD 开关控制）===
  const axes = new THREE.AxesHelper(60);
  axes.position.set(0, 0.5, 0);
  axes.visible = false;
  group.add(axes);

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

  // 井口状态灯与地面光环的共享几何
  const beaconGeo = new THREE.SphereGeometry(0.42, 12, 12);
  const ringGeo = new THREE.RingGeometry(3.0, 3.5, 40);
  ringGeo.rotateX(-Math.PI / 2);

  const loadModel = async (name: keyof typeof MODEL_SCALE): Promise<THREE.Group> => {
    const gltf = await loader.loadAsync(`${modelBase}${name}.glb`);
    return gltf.scene;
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

      // 抽油机井场（4 座，共享同一份几何与材质；游梁节点单独包一层可独立摇摆）
      WELL_SPECS.forEach((spec, index) => {
        const model = pumpjack.clone(true);
        const pos = toThree(localToLonLat(spec.east, spec.north), 0);
        model.position.copy(pos);
        model.scale.setScalar(MODEL_SCALE.pumpjack);
        model.rotation.y = spec.yaw;

        const pivot = wrapBeamPivot(model);

        // 状态灯：正常绿 / 故障红
        const isFault = spec.state === "fault";
        const beaconMat = new THREE.MeshBasicMaterial({
          color: isFault ? 0xff4d4d : 0x5dffc4,
          transparent: true,
          opacity: 0.95,
          toneMapped: false,
          depthWrite: false,
        });
        const beacon = new THREE.Mesh(beaconGeo, beaconMat);
        beacon.position.set(BEAM_PIVOT.x, 10.3, 0);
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
        ring.position.set(BEAM_PIVOT.x, 0.35, 0);
        model.add(ring);

        setupPickable(model, spec.id);
        group.add(model);
        wellAnimators.push({
          state: spec.state,
          phase: index * 1.7,
          pivot,
          beaconMat,
          ring,
          ringMat,
          labelEl: wellLabelEls[index],
        });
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
    // 火炬火焰呼吸
    flame.scale.setScalar(1 + Math.sin(elapsed * 7) * 0.12);
    flame.rotation.y = elapsed * 0.6;
    flameMat.opacity = 0.82 + Math.sin(elapsed * 11) * 0.12;

    // 井：运行 = 游梁摇摆 + 绿色信标慢呼吸；故障 = 游梁卡死 + 红灯快闪
    for (const a of wellAnimators) {
      if (a.state === "running") {
        a.pivot.rotation.z = Math.sin(elapsed * 2.4 + a.phase) * 0.085;
        const breathe = 0.5 + Math.sin(elapsed * 3 + a.phase) * 0.5;
        a.beaconMat.opacity = 0.55 + breathe * 0.45;
        const pulse = (elapsed * 0.45 + a.phase * 0.2) % 1;
        a.ring.scale.setScalar(0.65 + pulse * 1.0);
        a.ringMat.opacity = (1 - pulse) * 0.5;
        if (a.labelEl) a.labelEl.style.opacity = "1";
      } else {
        a.pivot.rotation.z = 0.085; // 停在死点，不再往复
        const blink = Math.sin(elapsed * 12 + a.phase) > 0 ? 1 : 0.12;
        a.beaconMat.opacity = 0.25 + blink * 0.75;
        const pulse = (elapsed * 1.2 + a.phase * 0.15) % 1;
        a.ring.scale.setScalar(0.9 + pulse * 1.5);
        a.ringMat.opacity = (1 - pulse) * 0.85;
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
