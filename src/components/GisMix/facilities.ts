import * as THREE from "three";
import { MeshBatch, createSignTexture } from "./batch";

type EnuPoint = [number, number];

interface RoadSpec {
  /** 道路中线（局部米制：东、北） */
  points: EnuPoint[];
  width?: number;
}

const ROAD_SPECS: RoadSpec[] = [
  {
    // 进场主路：大门 → 从 W-103 井场东侧绕行 → 罐区南侧三岔口
    points: [
      [-95, -197.5],
      [-95, -168],
      [-91, -150],
      [-84, -131],
      [-77, -112],
      [-69, -88],
      [-52, -62],
      [-28, -40],
      [-4, -27],
    ],
  },
  {
    // 西南支线：通往 W-101
    points: [[-4, -27], [-30, -28], [-42, -10], [-52, 25], [-72, 45], [-98, 60], [-110, 76]],
  },
  {
    // 东侧环路：绕罐区东侧通往 W-102
    points: [[-4, -27], [18, -32], [34, -28], [39, -2], [43, 32], [62, 58], [92, 82], [112, 98], [117, 102]],
  },
  {
    // 东南支线：通往火炬塔 / W-104
    points: [[-52, -62], [-30, -56], [4, -52], [40, -46], [60, -50], [72, -54], [108, -62], [126, -66]],
  },
  {
    // 火炬塔支路（止于拉索锚点以外）
    points: [[60, -50], [60, -43]],
    width: 4,
  },
];

/** 路灯锚点：跟随道路曲线自动定位到路肩外侧，灯臂朝向路面中心，不会压到路上 */
interface LampAnchor {
  /** 道路序号（对应 ROAD_SPECS 下标） */
  road: number;
  /** 沿曲线进度 0~1 */
  t: number;
  /** 位于行进方向左侧(+1)还是右侧(-1) */
  side: 1 | -1;
}

const LAMP_ANCHORS: LampAnchor[] = [
  { road: 0, t: 0.12, side: 1 },
  { road: 0, t: 0.3, side: -1 },
  { road: 0, t: 0.48, side: 1 },
  { road: 0, t: 0.62, side: -1 },
  { road: 1, t: 0.35, side: 1 },
  { road: 1, t: 0.68, side: -1 },
  { road: 2, t: 0.1, side: -1 },
  { road: 2, t: 0.4, side: 1 },
  { road: 2, t: 0.66, side: -1 },
  { road: 2, t: 0.84, side: 1 },
  { road: 3, t: 0.13, side: 1 },
  { road: 3, t: 0.42, side: 1 },
  { road: 3, t: 0.65, side: -1 },
  { road: 3, t: 0.9, side: 1 },
];

/** 生成一条贴着地面的道路飘带（CatmullRom 平滑 + 等距采样 + 法向偏移） */
function buildRoadGeometry(points: EnuPoint[], width: number): {
  geometry: THREE.BufferGeometry;
  curve: THREE.CatmullRomCurve3;
} {
  const vecs = points.map(([east, north]) => new THREE.Vector3(east, 0, -north));
  const curve = new THREE.CatmullRomCurve3(vecs, false, "centripetal");
  const total = curve.getLength();
  const divisions = Math.max(10, Math.ceil(total / 3));
  const samples = curve.getSpacedPoints(divisions);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const half = width / 2;

  for (let i = 0; i <= divisions; i++) {
    const p = samples[i];
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(divisions, i + 1)];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    // XZ 平面内的左侧法向
    const nx = -tz / len;
    const nz = tx / len;
    positions.push(p.x + nx * half, 0.06, p.z + nz * half);
    positions.push(p.x - nx * half, 0.06, p.z - nz * half);
    normals.push(0, 1, 0, 0, 1, 0);
    const v = (i / divisions) * (total / 4);
    uvs.push(0, v, 1, v);
    if (i < divisions) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return { geometry, curve };
}

interface RoadCurveInfo {
  curve: THREE.CatmullRomCurve3;
  width: number;
}

function createRoads(): { group: THREE.Group; roads: RoadCurveInfo[] } {
  const group = new THREE.Group();
  group.name = "site-roads";
  const roads: RoadCurveInfo[] = [];

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x30343a,
    roughness: 0.95,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const shoulderMat = new THREE.MeshStandardMaterial({
    color: 0x6b6a62,
    roughness: 0.98,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xd9d0a0, toneMapped: false });

  const dashBatch = new MeshBatch();
  const shoulderBatch = new MeshBatch();

  for (const spec of ROAD_SPECS) {
    const width = spec.width ?? 5.2;
    const { geometry, curve } = buildRoadGeometry(spec.points, width);
    const mesh = new THREE.Mesh(geometry, asphaltMat);
    group.add(mesh);
    roads.push({ curve, width });

    // 路肩：沿同一中线再做一条略宽的浅色带垫在下面
    const { geometry: shoulderGeo } = buildRoadGeometry(spec.points, width + 1.6);
    shoulderBatch.add(shoulderGeo, shoulderMat, [0, -0.025, 0]);

    // 中央虚线
    const total = curve.getLength();
    const step = 7;
    const count = Math.floor(total / step);
    for (let i = 0; i < count; i++) {
      const dist = i * step + 3.5;
      const t = dist / total;
      const point = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      const yaw = Math.atan2(-tangent.z, tangent.x);
      dashBatch.addBox([2.2, 0.015, 0.14], lineMat, [point.x, 0.072, point.z], [0, yaw, 0]);
    }
  }

  group.add(shoulderBatch.build());
  group.add(dashBatch.build());
  return { group, roads };
}

function createLampPosts(roads: RoadCurveInfo[]): THREE.Group {
  const group = new THREE.Group();
  group.name = "street-lamps";

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x404a52,
    roughness: 0.55,
    metalness: 0.62,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffe2ac, toneMapped: false });
  const batch = new MeshBatch();

  for (const anchor of LAMP_ANCHORS) {
    const road = roads[anchor.road];
    if (!road) continue;
    const { curve, width } = road;
    const point = curve.getPointAt(anchor.t);
    const tangent = curve.getTangentAt(anchor.t);
    const len = Math.hypot(tangent.x, tangent.z) || 1;
    const tx = tangent.x / len;
    const tz = tangent.z / len;
    // XZ 平面内的左侧法向
    const leftX = -tz;
    const leftZ = tx;
    // 灯杆落在路肩外侧（沥青半宽 + 1.6m 余量）
    const offset = width / 2 + 1.6;
    const x = point.x + leftX * offset * anchor.side;
    const z = point.z + leftZ * offset * anchor.side;
    // 灯臂指向路面中心
    const armX = -leftX * anchor.side;
    const armZ = -leftZ * anchor.side;
    const yaw = Math.atan2(-armZ, armX);

    batch.addCylinder(0.17, 0.22, 0.42, steelMat, [x, 0.21, z], [0, 0, 0], 10);
    batch.addCylinder(0.075, 0.11, 6.8, steelMat, [x, 3.8, z], [0, 0, 0], 10);
    batch.addBox([1.5, 0.085, 0.085], steelMat, [x + armX * 0.68, 7.16, z + armZ * 0.68], [0, yaw, 0]);
    batch.addBox([0.62, 0.12, 0.26], steelMat, [x + armX * 1.38, 7.08, z + armZ * 1.38], [0, yaw, 0]);
    batch.addBox([0.5, 0.03, 0.18], glowMat, [x + armX * 1.38, 7.01, z + armZ * 1.38], [0, yaw, 0]);
  }

  group.add(batch.build());
  return group;
}

/** 中控室 / 值班楼：装配式单层建筑 + 暖光窗带 + 铭牌 + 屋顶机组与避雷针 */
function createControlBuilding(): THREE.Group {
  const group = new THREE.Group();
  group.name = "control-building";
  group.position.set(24, 0, 39.5);
  group.rotation.y = 0.165;

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x7b8388, roughness: 0.92, metalness: 0.04 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xc2c8cb, roughness: 0.82, metalness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x3b454d, roughness: 0.68, metalness: 0.32 });
  const glassMat = new THREE.MeshBasicMaterial({ color: 0xffd28a, toneMapped: false });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x2f3a42, roughness: 0.6, metalness: 0.4 });
  const redLampMat = new THREE.MeshBasicMaterial({ color: 0xff5a4a, toneMapped: false });

  const signTex = createSignTexture("中控室", "CENTRAL CONTROL ROOM", 6);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: 0xffffff,
    emissiveMap: signTex,
    emissiveIntensity: 0.28,
    roughness: 0.6,
    metalness: 0.1,
  });

  const batch = new MeshBatch();

  // 混凝土场坪
  batch.addBox([17, 0.12, 12.5], concreteMat, [0, 0.06, 0.4]);
  // 建筑主体
  batch.addBox([13.1, 0.4, 7.1], trimMat, [0, 0.3, 0]);
  batch.addBox([13, 3.5, 7], wallMat, [0, 1.85, 0]);
  batch.addBox([13.8, 0.24, 7.8], trimMat, [0, 3.72, 0]);
  batch.addBox([13.2, 0.12, 7.2], wallMat, [0, 3.9, 0]);
  // 南立面（+Z 朝道路）：窗带 + 门 + 雨棚
  for (const wx of [-1.6, 1.5, 4.5]) {
    batch.addBox([2.5, 1.32, 0.06], trimMat, [wx, 2.15, 3.5]);
    batch.addBox([2.3, 1.14, 0.07], glassMat, [wx, 2.15, 3.53]);
  }
  batch.addBox([1.15, 2.25, 0.08], trimMat, [-5.2, 1.4, 3.5]);
  batch.addBox([0.98, 2.08, 0.09], doorMat, [-5.2, 1.38, 3.53]);
  batch.addBox([2.2, 0.1, 1.4], trimMat, [-5.2, 2.72, 3.98]);
  batch.addBox([1.5, 0.12, 1.0], concreteMat, [-5.2, 0.06, 4.02]);
  // 东西山墙窗
  for (const side of [-1, 1]) {
    batch.addBox([0.06, 1.1, 2.1], trimMat, [side * 6.5, 2.15, 0.4]);
    batch.addBox([0.07, 0.94, 1.9], glassMat, [side * 6.53, 2.15, 0.4]);
  }
  // 屋顶机组 + 避雷针
  batch.addBox([1.7, 0.72, 1.15], trimMat, [2.4, 4.32, -1.7]);
  batch.addBox([1.3, 0.6, 0.95], trimMat, [4.6, 4.26, -1.9]);
  batch.addBox([0.55, 0.7, 0.55], trimMat, [5.6, 4.3, 2.1]);
  batch.addCylinder(0.04, 0.045, 2.5, trimMat, [5.6, 5.9, 2.1], [0, 0, 0], 8);
  batch.add(new THREE.SphereGeometry(0.11, 10, 10), redLampMat, [5.6, 7.2, 2.1]);
  // 建筑铭牌
  batch.add(new THREE.PlaneGeometry(4.2, 0.7), signMat, [-4.6, 3.28, 3.54]);

  group.add(batch.build());
  return group;
}

/** 工程抢修车：停在 W-103 故障井旁，车顶黄色警示灯闪烁 */
function createServiceTruck(): { group: THREE.Group; beaconMat: THREE.MeshBasicMaterial } {
  const group = new THREE.Group();
  group.name = "service-truck";

  const chassisMat = new THREE.MeshStandardMaterial({ color: 0x343d44, roughness: 0.6, metalness: 0.55 });
  const cabMat = new THREE.MeshStandardMaterial({ color: 0xd7dce0, roughness: 0.6, metalness: 0.25 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xc2622a, roughness: 0.62, metalness: 0.2 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1d2a33, roughness: 0.2, metalness: 0.7 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x15181b, roughness: 0.95, metalness: 0.05 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x8b949a, roughness: 0.4, metalness: 0.7 });
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0xffa62b,
    transparent: true,
    opacity: 0.95,
    toneMapped: false,
  });

  const batch = new MeshBatch();
  // 底盘
  batch.addBox([5.5, 0.34, 1.95], chassisMat, [0, 0.72, 0]);
  batch.addBox([0.16, 0.3, 2.05], chassisMat, [2.88, 0.62, 0]);
  batch.addBox([0.16, 0.3, 2.05], chassisMat, [-2.78, 0.62, 0]);
  // 驾驶室
  batch.addBox([1.9, 1.5, 2.02], cabMat, [1.82, 1.68, 0]);
  batch.addBox([0.07, 0.64, 1.76], glassMat, [2.79, 2.0, 0]);
  batch.addBox([0.98, 0.56, 0.06], glassMat, [1.86, 2.0, 1.03]);
  batch.addBox([0.98, 0.56, 0.06], glassMat, [1.86, 2.0, -1.03]);
  // 工程车厢
  batch.addBox([3.3, 1.5, 2.06], bodyMat, [-0.98, 1.68, 0]);
  batch.addBox([2.7, 0.08, 0.14], hubMat, [-0.98, 2.5, 0.72]);
  batch.addBox([2.7, 0.08, 0.14], hubMat, [-0.98, 2.5, -0.72]);
  batch.addBox([3.32, 0.1, 2.08], chassisMat, [-0.98, 2.47, 0]);
  // 车轮
  for (const ax of [1.85, -1.35]) {
    for (const side of [-1, 1]) {
      const z = side * 0.94;
      batch.add(new THREE.CylinderGeometry(0.5, 0.5, 0.34, 16), tireMat, [ax, 0.5, z], [Math.PI / 2, 0, 0]);
      batch.add(new THREE.CylinderGeometry(0.22, 0.22, 0.36, 12), hubMat, [ax, 0.5, z], [Math.PI / 2, 0, 0]);
    }
  }

  group.add(batch.build());
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 12), beaconMat);
  beacon.position.set(1.82, 2.58, 0);
  group.add(beacon);
  group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.1, 10), chassisMat).translateX(1.82).translateY(2.52));

  return { group, beaconMat };
}

export interface SiteFacilities {
  group: THREE.Group;
  update(elapsed: number): void;
}

/** 场区环境配套：道路网 + 路灯 + 中控室 + 抢修车（W-103 旁） */
export function createSiteFacilities(): SiteFacilities {
  const group = new THREE.Group();
  group.name = "site-facilities";

  const roadNetwork = createRoads();
  group.add(roadNetwork.group);
  group.add(createLampPosts(roadNetwork.roads));
  group.add(createControlBuilding());

  // 抢修车停在 W-103 故障井东侧、主路西侧路肩的碎石停车带上
  const truck = createServiceTruck();
  const truckYaw = Math.atan2(19, 7); // 与主路该路段走向一致
  truck.group.position.set(-81.7, 0.05, 110.3);
  truck.group.rotation.y = truckYaw;
  const gravelMat = new THREE.MeshStandardMaterial({ color: 0x5f5c54, roughness: 0.98, metalness: 0 });
  const pullOff = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.05, 9.4), gravelMat);
  pullOff.position.set(-81.5, 0.02, 110.5);
  pullOff.rotation.y = truckYaw;
  group.add(pullOff);
  group.add(truck.group);

  const update = (elapsed: number): void => {
    // 抢修车顶黄色警示灯快闪
    const blink = Math.sin(elapsed * 8.5) > 0.15 ? 1 : 0.15;
    truck.beaconMat.opacity = 0.2 + blink * 0.8;
  };

  return { group, update };
}
