import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { makeLabel } from "../core/label";
import { PALETTE, WELL } from "../core/tokens";
import type { PartInfo } from "../core/types";

export interface TreeParts {
  group: THREE.Group;
  pickables: THREE.Object3D[];
  labels: CSS2DObject[];
  setVisible(visible: boolean): void;
  setLabelsVisible(visible: boolean): void;
  /** 油压、套压（MPa），驱动两块表针 */
  setGauges(oilPressure: number, casingPressure: number): void;
}

/** 出油管线中心线，流动粒子沿它走 */
export const FLOWLINE_POINTS: THREE.Vector3[] = [
  new THREE.Vector3(WELL.x + 12.9, 8.85, WELL.z),
  new THREE.Vector3(WELL.x + 14.3, 8.85, WELL.z),
  new THREE.Vector3(WELL.x + 15.5, 8.0, WELL.z),
  new THREE.Vector3(WELL.x + 15.8, 6.5, WELL.z),
  new THREE.Vector3(WELL.x + 15.8, 3.3, WELL.z),
  new THREE.Vector3(WELL.x + 16.7, 2.35, WELL.z),
  new THREE.Vector3(WELL.x + 19.5, 2.3, WELL.z),
  new THREE.Vector3(WELL.x + 32, 2.3, WELL.z),
];

const BASE_X = WELL.x;
const BASE_Z = WELL.z;
const OIL_GAUGE_MAX = 16;
const CASING_GAUGE_MAX = 12;

interface Gauge {
  group: THREE.Group;
  needle: THREE.Mesh;
}

function cylinder(
  radius: number,
  height: number,
  material: THREE.Material,
  radial = 28
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, height, radial),
    material
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function horizontal(
  radius: number,
  length: number,
  material: THREE.Material,
  radial = 24
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, length, radial),
    material
  );
  mesh.rotation.z = Math.PI / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function pipeBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  material: THREE.Material
): THREE.Mesh {
  const direction = new THREE.Vector3().subVectors(b, a);
  const length = direction.length();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, length, 10),
    material
  );
  mesh.position.copy(a).addScaledVector(direction, 0.5);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize()
  );
  mesh.castShadow = true;
  return mesh;
}

export function createTree(): TreeParts {
  const group = new THREE.Group();
  group.name = "christmas-tree";

  const pickables: THREE.Object3D[] = [];
  const labels: CSS2DObject[] = [];

  const steelMaterial = new THREE.MeshStandardMaterial({
    color: PALETTE.steel,
    metalness: 0.72,
    roughness: 0.3,
  });
  const steelDarkMaterial = new THREE.MeshStandardMaterial({
    color: PALETTE.steelDark,
    metalness: 0.65,
    roughness: 0.36,
  });
  const treeMaterial = new THREE.MeshStandardMaterial({
    color: PALETTE.tree,
    metalness: 0.4,
    roughness: 0.42,
  });
  const wheelMaterial = new THREE.MeshStandardMaterial({
    color: PALETTE.wheel,
    metalness: 0.5,
    roughness: 0.46,
  });
  const leverMaterial = new THREE.MeshStandardMaterial({
    color: "#D8A62B",
    metalness: 0.3,
    roughness: 0.55,
  });

  const addPick = (mesh: THREE.Mesh, info: PartInfo) => {
    mesh.userData.kind = "tree";
    mesh.userData.info = info;
    pickables.push(mesh);
  };

  const addLabel = (text: string, x: number, y: number, z = BASE_Z) => {
    const label = new CSS2DObject(makeLabel(text));
    label.position.set(x, y, z);
    label.center.set(0, 0.5);
    group.add(label);
    labels.push(label);
    return label;
  };

  const flange = (radius: number, y: number, height = 0.3) => {
    const mesh = cylinder(radius, height, steelDarkMaterial, 32);
    mesh.position.set(BASE_X, y, BASE_Z);
    group.add(mesh);
    return mesh;
  };

  const boltRing = (radius: number, y: number, count = 12) => {
    const geometry = new THREE.CylinderGeometry(0.11, 0.11, 0.42, 6);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const bolt = new THREE.Mesh(geometry, steelDarkMaterial);
      bolt.position.set(
        BASE_X + Math.cos(angle) * radius,
        y,
        BASE_Z + Math.sin(angle) * radius
      );
      bolt.castShadow = true;
      group.add(bolt);
    }
  };

  const handwheel = (radius: number) => {
    const wheel = new THREE.Group();
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.15, 8, 30),
      wheelMaterial
    );
    wheel.add(rim);
    for (let i = 0; i < 3; i++) {
      const spoke = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, radius * 2, 6),
        wheelMaterial
      );
      spoke.rotation.z = (i / 3) * Math.PI;
      wheel.add(spoke);
    }
    const hub = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 12, 8),
      steelDarkMaterial
    );
    wheel.add(hub);
    wheel.traverse((node) => {
      node.castShadow = true;
    });
    return wheel;
  };

  const gateValve = (
    y: number,
    info: PartInfo,
    wheelSide: 1 | -1
  ) => {
    const body = cylinder(2.9, 1.8, treeMaterial, 32);
    body.position.set(BASE_X, y, BASE_Z);
    addPick(body, info);
    group.add(body);

    flange(3.15, y - 0.98, 0.26);
    flange(3.15, y + 0.98, 0.26);

    const stem = horizontal(
      0.2,
      1.6,
      steelDarkMaterial,
      10
    );
    stem.position.set(BASE_X + wheelSide * 3.7, y, BASE_Z);
    group.add(stem);

    const wheel = handwheel(1.42);
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(BASE_X + wheelSide * 4.7, y, BASE_Z);
    group.add(wheel);
  };

  const wingValve = (side: 1 | -1, info: PartInfo) => {
    const x = BASE_X + side * 6.9;
    const body = horizontal(1.45, 2.0, treeMaterial, 28);
    body.position.set(x, 8.85, BASE_Z);
    addPick(body, info);
    group.add(body);

    [5.95, 7.85].forEach((offset) => {
      const rim = horizontal(1.65, 0.24, steelDarkMaterial, 28);
      rim.position.set(BASE_X + side * offset, 8.85, BASE_Z);
      group.add(rim);
    });

    const bonnet = cylinder(1.0, 1.0, steelDarkMaterial, 24);
    bonnet.position.set(x, 10.3, BASE_Z);
    group.add(bonnet);

    const stem = cylinder(0.18, 0.7, steelDarkMaterial, 10);
    stem.position.set(x, 11.15, BASE_Z);
    group.add(stem);

    const wheel = handwheel(1.35);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(x, 11.6, BASE_Z);
    group.add(wheel);
  };

  const makeGauge = (
    max: number,
    info: PartInfo
  ): Gauge => {
    const gauge = new THREE.Group();

    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 32),
      new THREE.MeshStandardMaterial({
        color: "#F1F4F5",
        roughness: 0.55,
        metalness: 0.05,
      })
    );
    face.position.z = 0.05;
    face.userData.kind = "tree";
    face.userData.info = info;
    pickables.push(face);
    gauge.add(face);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.65, 0.09, 8, 30),
      steelDarkMaterial
    );
    ring.position.z = 0.08;
    gauge.add(ring);

    const tickPositions: number[] = [];
    for (let i = 0; i <= 8; i++) {
      const angle = THREE.MathUtils.degToRad(135 - (i / 8) * 270);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      tickPositions.push(cos * 0.44, sin * 0.44, 0.1);
      tickPositions.push(cos * 0.56, sin * 0.56, 0.1);
    }
    const tickGeometry = new THREE.BufferGeometry();
    tickGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(tickPositions, 3)
    );
    const ticks = new THREE.LineSegments(
      tickGeometry,
      new THREE.LineBasicMaterial({ color: "#4A5865" })
    );
    gauge.add(ticks);

    const needleGeometry = new THREE.BoxGeometry(0.05, 0.5, 0.02);
    needleGeometry.translate(0, 0.25, 0);
    const needle = new THREE.Mesh(
      needleGeometry,
      new THREE.MeshBasicMaterial({ color: "#C0392B" })
    );
    needle.position.z = 0.12;
    gauge.add(needle);

    const hub = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 10, 8),
      steelDarkMaterial
    );
    hub.position.z = 0.13;
    gauge.add(hub);

    gauge.userData.max = max;
    return { group: gauge, needle };
  };

  const setNeedle = (gauge: Gauge, value: number, max: number) => {
    const ratio = THREE.MathUtils.clamp(value / max, 0, 1);
    const angle = THREE.MathUtils.degToRad(135 - ratio * 270);
    gauge.needle.rotation.z = angle - Math.PI / 2;
  };

  // ---- 套管头 / 油管头 / 采油树底法兰 ----
  const casingHeadInfo: PartInfo = {
    title: "套管头",
    tag: "井口装置",
    rows: [
      { label: "规格", value: '30" × 13-3/8"' },
      { label: "工作压力", value: "35 MPa" },
      { label: "作用", value: "悬挂表层套管、密封各层环空" },
    ],
  };
  const casingHead = cylinder(4.4, 1.5, treeMaterial, 36);
  casingHead.position.set(BASE_X, 1.25, BASE_Z);
  addPick(casingHead, casingHeadInfo);
  group.add(casingHead);
  flange(4.75, 0.45, 0.34);
  flange(4.75, 1.9, 0.3);
  boltRing(4.12, 2.08, 12);

  const tubingHeadInfo: PartInfo = {
    title: "油管头",
    tag: "井口装置",
    rows: [
      { label: "规格", value: '13-3/8" × 7"' },
      { label: "工作压力", value: "70 MPa" },
      { label: "作用", value: "悬挂油管、密封油套环空" },
    ],
  };
  const tubingHead = cylinder(3.9, 1.4, treeMaterial, 36);
  tubingHead.position.set(BASE_X, 2.7, BASE_Z);
  addPick(tubingHead, tubingHeadInfo);
  group.add(tubingHead);
  flange(4.2, 2.1, 0.28);
  flange(4.2, 3.3, 0.28);

  const spoolInfo: PartInfo = {
    title: "油管头四通",
    tag: "井口装置",
    rows: [
      { label: "通径", value: "φ65 mm" },
      { label: "工作压力", value: "70 MPa" },
      { label: "侧出口", value: "2 × 2-1/16″（套压、压井）" },
    ],
  };
  const spool = cylinder(3.4, 1.0, treeMaterial, 32);
  spool.position.set(BASE_X, 3.9, BASE_Z);
  addPick(spool, spoolInfo);
  group.add(spool);
  flange(3.65, 4.38, 0.26);

  // 侧出口
  [1, -1].forEach((side) => {
    const outlet = horizontal(0.62, 1.0, steelDarkMaterial, 16);
    outlet.position.set(BASE_X, 3.9, BASE_Z + side * 3.7);
    outlet.rotation.z = 0;
    outlet.rotation.x = Math.PI / 2;
    group.add(outlet);
  });

  // ---- 主阀 ----
  const masterInfo: PartInfo = {
    title: "主阀",
    tag: "采油树",
    rows: [
      { label: "型号", value: "PFFA65-70" },
      { label: "通径", value: "φ65 mm" },
      { label: "压力等级", value: "70 MPa" },
      { label: "当前状态", value: "全开" },
    ],
  };
  gateValve(5.3, masterInfo, 1);
  gateValve(7.15, masterInfo, -1);

  // ---- 四通与两翼 ----
  const crossInfo: PartInfo = {
    title: "采油树四通",
    tag: "采油树",
    rows: [
      { label: "通径", value: "φ65 mm" },
      { label: "压力等级", value: "70 MPa" },
      { label: "连接", value: "上接下主阀、左右接翼阀" },
    ],
  };
  const cross = cylinder(2.9, 1.5, treeMaterial, 32);
  cross.position.set(BASE_X, 8.85, BASE_Z);
  addPick(cross, crossInfo);
  group.add(cross);
  flange(3.15, 8.16, 0.26);
  flange(3.15, 9.54, 0.26);

  [1, -1].forEach((side) => {
    const outlet = horizontal(0.95, 2.8, steelMaterial, 22);
    outlet.position.set(BASE_X + side * 4.3, 8.85, BASE_Z);
    group.add(outlet);
  });

  wingValve(1, {
    title: "右翼阀",
    tag: "采油树",
    rows: [
      { label: "型号", value: "PFFA65-70" },
      { label: "通径", value: "φ65 mm" },
      { label: "连接", value: "接节流阀与出油管线" },
      { label: "当前状态", value: "全开" },
    ],
  });
  wingValve(-1, {
    title: "左翼阀",
    tag: "采油树",
    rows: [
      { label: "型号", value: "PFFA65-70" },
      { label: "通径", value: "φ65 mm" },
      { label: "连接", value: "接盲板法兰（备用翼）" },
      { label: "当前状态", value: "关闭" },
    ],
  });

  // 左翼短节与盲板
  const leftNipple = horizontal(0.8, 1.2, steelMaterial, 20);
  leftNipple.position.set(BASE_X - 8.5, 8.85, BASE_Z);
  group.add(leftNipple);

  const blind = horizontal(0.9, 0.3, steelDarkMaterial, 20);
  blind.position.set(BASE_X - 9.25, 8.85, BASE_Z);
  group.add(blind);

  // 右翼短节 + 节流阀
  const nipple = horizontal(0.8, 2.6, steelMaterial, 20);
  nipple.position.set(BASE_X + 9.2, 8.85, BASE_Z);
  group.add(nipple);

  const chokeInfo: PartInfo = {
    title: "可调节流阀",
    tag: "采油树",
    rows: [
      { label: "型号", value: "JLK65-70" },
      { label: "开度", value: "32 %" },
      { label: "节流压差", value: "1.4 MPa" },
      { label: "作用", value: "控制产量、稳定井口回压" },
    ],
  };
  const chokeBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 2.4, 2.2),
    treeMaterial
  );
  chokeBody.position.set(BASE_X + 11.7, 8.85, BASE_Z);
  chokeBody.castShadow = true;
  chokeBody.receiveShadow = true;
  addPick(chokeBody, chokeInfo);
  group.add(chokeBody);

  const chokeBonnet = cylinder(0.85, 1.0, steelDarkMaterial, 20);
  chokeBonnet.position.set(BASE_X + 11.7, 10.4, BASE_Z);
  group.add(chokeBonnet);

  const lever = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.16, 0.16),
    leverMaterial
  );
  lever.position.set(BASE_X + 11.9, 11.0, BASE_Z);
  lever.rotation.z = -0.28;
  lever.castShadow = true;
  group.add(lever);

  // ---- 顶阀 ----
  const crownInfo: PartInfo = {
    title: "顶阀",
    tag: "采油树",
    rows: [
      { label: "型号", value: "PFFA65-70" },
      { label: "通径", value: "φ65 mm" },
      { label: "压力等级", value: "70 MPa" },
      { label: "当前状态", value: "关闭（备用）" },
    ],
  };
  const crown = cylinder(2.3, 1.6, treeMaterial, 30);
  crown.position.set(BASE_X, 10.4, BASE_Z);
  addPick(crown, crownInfo);
  group.add(crown);
  flange(2.55, 9.62, 0.24);

  const crownBonnet = cylinder(0.95, 0.9, steelDarkMaterial, 20);
  crownBonnet.position.set(BASE_X, 11.65, BASE_Z);
  group.add(crownBonnet);

  const crownStem = cylinder(0.18, 0.6, steelDarkMaterial, 10);
  crownStem.position.set(BASE_X, 12.3, BASE_Z);
  group.add(crownStem);

  const crownWheel = handwheel(1.3);
  crownWheel.rotation.x = Math.PI / 2;
  crownWheel.position.set(BASE_X, 12.66, BASE_Z);
  group.add(crownWheel);

  // ---- 压力表 ----
  const oilGauge = makeGauge(OIL_GAUGE_MAX, {
    title: "油压表",
    tag: "仪表",
    rows: [
      { label: "量程", value: "0–16 MPa" },
      { label: "精度", value: "1.0 级" },
      { label: "监测对象", value: "油管压力" },
    ],
  });
  oilGauge.group.position.set(BASE_X + 2.35, 13.1, BASE_Z + 0.65);
  group.add(oilGauge.group);
  group.add(
    pipeBetween(
      new THREE.Vector3(BASE_X + 0.95, 11.95, BASE_Z),
      new THREE.Vector3(BASE_X + 2.35, 12.85, BASE_Z + 0.55),
      0.08,
      steelDarkMaterial
    )
  );

  const casingGauge = makeGauge(CASING_GAUGE_MAX, {
    title: "套压表",
    tag: "仪表",
    rows: [
      { label: "量程", value: "0–12 MPa" },
      { label: "精度", value: "1.0 级" },
      { label: "监测对象", value: "油套环空压力" },
    ],
  });
  casingGauge.group.position.set(BASE_X - 5.5, 4.95, BASE_Z + 0.7);
  group.add(casingGauge.group);
  group.add(
    pipeBetween(
      new THREE.Vector3(BASE_X - 3.4, 3.9, BASE_Z),
      new THREE.Vector3(BASE_X - 5.4, 4.75, BASE_Z),
      0.08,
      steelDarkMaterial
    )
  );
  group.add(
    pipeBetween(
      new THREE.Vector3(BASE_X - 5.4, 4.75, BASE_Z),
      new THREE.Vector3(BASE_X - 5.5, 4.95, BASE_Z + 0.65),
      0.08,
      steelDarkMaterial
    )
  );

  // ---- 出油管线 ----
  const flowlineMaterial = new THREE.MeshStandardMaterial({
    color: PALETTE.steel,
    metalness: 0.7,
    roughness: 0.34,
  });
  const flowlineCurve = new THREE.CatmullRomCurve3(
    FLOWLINE_POINTS,
    false,
    "centripetal"
  );
  const flowline = new THREE.Mesh(
    new THREE.TubeGeometry(flowlineCurve, 120, 0.55, 12, false),
    flowlineMaterial
  );
  flowline.castShadow = true;
  flowline.receiveShadow = true;
  flowline.userData.kind = "flowline";
  flowline.userData.info = {
    title: "出油管线",
    tag: "地面集输",
    rows: [
      { label: "规格", value: "φ114 × 6 mm" },
      { label: "材质", value: "20# 无缝钢管" },
      { label: "去向", value: "计量站 · 汇管" },
      { label: "设计压力", value: "6.4 MPa" },
    ],
  } satisfies PartInfo;
  group.add(flowline);
  pickables.push(flowline);

  [20, 27].forEach((offset) => {
    const support = pipeBetween(
      new THREE.Vector3(BASE_X + offset, 0.05, BASE_Z),
      new THREE.Vector3(BASE_X + offset, 2.02, BASE_Z),
      0.28,
      steelDarkMaterial
    );
    support.raycast = () => {};
    group.add(support);

    const saddle = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.18, 1.1),
      steelDarkMaterial
    );
    saddle.position.set(BASE_X + offset, 2.0, BASE_Z);
    saddle.raycast = () => {};
    group.add(saddle);
  });

  const endFlange = horizontal(0.72, 0.24, steelDarkMaterial, 20);
  endFlange.position.set(BASE_X + 32.05, 2.3, BASE_Z);
  group.add(endFlange);

  // ---- 文字标注 ----
  addLabel("采油树", BASE_X + 4.4, 12.5);
  addLabel("主阀", BASE_X + 5.2, 7.2);
  addLabel("翼阀", BASE_X + 7.0, 12.1);
  addLabel("节流阀", BASE_X + 11.7, 11.5);
  addLabel("油压表", BASE_X + 3.3, 13.7);
  addLabel("套压表", BASE_X - 7.2, 6.0);
  addLabel("出油管线 · 至计量站", BASE_X + 25, 3.6);

  let treeOn = true;
  let labelsOn = true;
  const sync = () => {
    group.visible = treeOn;
    labels.forEach((label) => {
      label.visible = labelsOn && treeOn;
    });
  };
  sync();

  return {
    group,
    pickables,
    labels,
    setVisible(visible: boolean) {
      treeOn = visible;
      sync();
    },
    setLabelsVisible(visible: boolean) {
      labelsOn = visible;
      sync();
    },
    setGauges(oilPressure: number, casingPressure: number) {
      setNeedle(oilGauge, oilPressure, OIL_GAUGE_MAX);
      setNeedle(casingGauge, casingPressure, CASING_GAUGE_MAX);
    },
  };
}
