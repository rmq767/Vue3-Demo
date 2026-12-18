import * as THREE from "three";
import { MeshBatch, createChainLinkTexture, createSignTexture } from "./batch";

type EnuPoint = [number, number];

interface FenceOptions {
  /** 场区边界（局部米制：东、北），首尾自动闭合 */
  ring: EnuPoint[];
  /** 大门中心（局部米制：东、北），需落在边界某条边上 */
  gate: EnuPoint;
  /** 门洞宽度（米） */
  gateWidth?: number;
}

interface SubSegment {
  a: EnuPoint;
  b: EnuPoint;
}

/** 局部 ENU 方向 → Three 中绕 Y 轴的偏航角（让局部 +X 对准该方向） */
function yawFromEnuDelta(dEast: number, dNorth: number): number {
  // Three: x = east, z = -north；rotation.y = yaw 时局部 +X 指向 (cos yaw, 0, -sin yaw)
  return Math.atan2(dNorth, dEast);
}

/** 判断点落在哪条边上，返回边索引与沿边距离 */
function locateOnRing(ring: EnuPoint[], point: EnuPoint): { edge: number; along: number; length: number } {
  let best = { edge: 0, along: 0, length: 1, dist: Infinity };
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const t = THREE.MathUtils.clamp(((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (len * len), 0, 1);
    const projX = a[0] + dx * t;
    const projY = a[1] + dy * t;
    const dist = Math.hypot(point[0] - projX, point[1] - projY);
    if (dist < best.dist) best = { edge: i, along: t * len, length: len, dist };
  }
  return best;
}

/** 沿围栏走向生成铁丝网片（竖直四边形带，uv 沿长度平铺） */
function buildMeshPanel(a: EnuPoint, b: EnuPoint, yBottom: number, yTop: number, tile = 2.4): THREE.BufferGeometry {
  const ax = a[0];
  const az = -a[1];
  const bx = b[0];
  const bz = -b[1];
  const length = Math.hypot(bx - ax, bz - az);
  const u = length / tile;
  const v = (yTop - yBottom) / tile;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [ax, yBottom, az, ax, yTop, az, bx, yBottom, bz, bx, yTop, bz],
      3,
    ),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 0, v, u, 0, u, v], 2));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * 场区周界围栏 + 大门 + 门卫室
 * - 围栏：混凝土矮墙 + 钢立柱 + 上下横杆 + 菱形铁丝网，沿 RING_LOCAL 闭合一圈，大门处留门洞
 * - 大门：双扇钢栅栏门 + 门柱 + 门楣标牌 + 柱顶灯
 * - 门卫室：白色装配式板房，带暖光窗带
 */
export function createPerimeterFence(options: FenceOptions): {
  group: THREE.Group;
  gateGroup: THREE.Group;
} {
  const { ring, gate, gateWidth = 14 } = options;
  const group = new THREE.Group();
  group.name = "perimeter-fence";

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x7d858a,
    roughness: 0.92,
    metalness: 0.04,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x404b54,
    roughness: 0.55,
    metalness: 0.62,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x4f5c66,
    roughness: 0.5,
    metalness: 0.65,
  });
  const fenceTex = createChainLinkTexture();
  const meshMat = new THREE.MeshStandardMaterial({
    map: fenceTex,
    color: 0xd0dbe0,
    roughness: 0.5,
    metalness: 0.45,
    side: THREE.DoubleSide,
    alphaTest: 0.18,
  });

  // —— 1. 计算围栏分段，把大门所在边拆成两段，留出门洞 ——
  const gateSpot = locateOnRing(ring, gate);
  const edgeA = ring[gateSpot.edge];
  const edgeB = ring[(gateSpot.edge + 1) % ring.length];
  const edgeLen = Math.hypot(edgeB[0] - edgeA[0], edgeB[1] - edgeA[1]);
  const dirE = (edgeB[0] - edgeA[0]) / edgeLen;
  const dirN = (edgeB[1] - edgeA[1]) / edgeLen;
  // 门洞中心取大门在边上的投影点，保证与围栏缺口完全对齐
  const gateCenter: EnuPoint = [
    edgeA[0] + dirE * gateSpot.along,
    edgeA[1] + dirN * gateSpot.along,
  ];

  const segments: SubSegment[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (i !== gateSpot.edge) {
      segments.push({ a, b });
      continue;
    }
    const cutStart = gateSpot.along - gateWidth / 2;
    const cutEnd = gateSpot.along + gateWidth / 2;
    if (cutStart > 0.5) {
      segments.push({
        a,
        b: [a[0] + dirE * cutStart, a[1] + dirN * cutStart],
      });
    }
    if (edgeLen - cutEnd > 0.5) {
      segments.push({
        a: [a[0] + dirE * cutEnd, a[1] + dirN * cutEnd],
        b,
      });
    }
  }

  // —— 2. 围栏本体：矮墙 / 立柱 / 横杆用 MeshBatch 合批，网片单独一个 Mesh ——
  const batch = new MeshBatch();
  const FENCE_BOTTOM = 0.32;
  const FENCE_TOP = 2.42;
  const POST_SPACING = 6;

  for (const { a, b } of segments) {
    const dx = b[0] - a[0];
    const dn = b[1] - a[1];
    const len = Math.hypot(dx, dn);
    if (len < 0.4) continue;
    const yaw = yawFromEnuDelta(dx, dn);
    const midE = (a[0] + b[0]) / 2;
    const midN = (a[1] + b[1]) / 2;
    const midX = midE;
    const midZ = -midN;

    // 混凝土矮墙
    batch.addBox([len + 0.18, 0.3, 0.24], concreteMat, [midX, 0.15, midZ], [0, yaw, 0]);
    // 上下横杆
    batch.addBox([len, 0.075, 0.075], railMat, [midX, FENCE_TOP, midZ], [0, yaw, 0]);
    batch.addBox([len, 0.06, 0.06], railMat, [midX, FENCE_BOTTOM, midZ], [0, yaw, 0]);

    // 立柱：按间距均分，两端各补一根（转角处重叠无妨）
    const postCount = Math.max(1, Math.round(len / POST_SPACING));
    for (let i = 0; i <= postCount; i++) {
      const t = i / postCount;
      const px = a[0] + dx * t;
      const pz = -(a[1] + dn * t);
      batch.addBox([0.13, 2.48, 0.13], steelMat, [px, 1.24, pz], [0, yaw, 0]);
      batch.addBox([0.19, 0.06, 0.19], steelMat, [px, 2.51, pz], [0, yaw, 0]);
    }

    // 菱形铁丝网
    const panel = buildMeshPanel(a, b, FENCE_BOTTOM, FENCE_TOP);
    const panelMesh = new THREE.Mesh(panel, meshMat);
    group.add(panelMesh);
  }
  group.add(batch.build());

  // —— 3. 大门（局部坐标系：+X 沿围栏，+Z 朝场外，-Z 朝场内）——
  const gateGroup = new THREE.Group();
  gateGroup.name = "gate";
  gateGroup.position.set(gateCenter[0], 0, -gateCenter[1]);
  gateGroup.rotation.y = yawFromEnuDelta(dirE, dirN);

  const gateSteel = new THREE.MeshStandardMaterial({
    color: 0x4a5b66,
    roughness: 0.46,
    metalness: 0.68,
  });
  const gateYellow = new THREE.MeshStandardMaterial({
    color: 0xd3ad3a,
    roughness: 0.55,
    metalness: 0.25,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    color: 0x8b9398,
    roughness: 0.88,
    metalness: 0.05,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x39434b,
    roughness: 0.7,
    metalness: 0.3,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xb6bdc1,
    roughness: 0.82,
    metalness: 0.08,
  });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe2ac, toneMapped: false });
  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffd28a, toneMapped: false });
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x2f3a42,
    roughness: 0.6,
    metalness: 0.4,
  });

  const signTex = createSignTexture("第一采油井区", "安全生产 · 绿色开发", 12);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: 0xffffff,
    emissiveMap: signTex,
    emissiveIntensity: 0.28,
    roughness: 0.65,
    metalness: 0.1,
  });

  const gateBatch = new MeshBatch();

  // 门前混凝土硬化
  gateBatch.addBox([18, 0.08, 14], concreteMat, [0, 0.04, 0.6]);

  // 门柱 + 柱顶灯
  const pillarX = gateWidth / 2 + 0.4;
  for (const side of [-1, 1]) {
    const px = side * pillarX;
    gateBatch.addBox([1.18, 0.32, 1.18], concreteMat, [px, 0.16, 0]);
    gateBatch.addBox([0.92, 3.55, 0.92], pillarMat, [px, 1.9, 0]);
    gateBatch.addBox([1.06, 0.16, 1.06], roofMat, [px, 3.75, 0]);
    gateBatch.addBox([0.96, 0.26, 0.96], gateYellow, [px, 2.92, 0]);
    gateBatch.addBox([0.3, 0.14, 0.3], lampMat, [px, 3.92, 0]);
  }

  // 门楣横梁 + 标牌（正反两面）
  gateBatch.addBox([pillarX * 2 + 0.8, 0.24, 0.36], gateSteel, [0, 3.86, 0]);
  gateBatch.addBox([12.9, 1.12, 0.16], gateSteel, [0, 4.52, 0]);
  const signGeoFront = new THREE.PlaneGeometry(12.5, 1.04);
  gateBatch.add(signGeoFront, signMat, [0, 4.52, 0.085]);
  const signGeoBack = new THREE.PlaneGeometry(12.5, 1.04);
  gateBatch.add(signGeoBack, signMat, [0, 4.52, -0.085], [0, Math.PI, 0]);

  // 双扇钢栅栏门（关闭状态）
  const leafInner = 0.08;
  const leafOuter = pillarX - 0.52;
  const leafWidth = leafOuter - leafInner;
  for (const side of [-1, 1]) {
    const cx = side * (leafInner + leafWidth / 2);
    const x0 = side * leafInner;
    const x1 = side * leafOuter;
    // 上下横杆（上横杆刷警示黄）
    gateBatch.addBox([leafWidth, 0.1, 0.09], gateYellow, [cx, 2.38, 0.04]);
    gateBatch.addBox([leafWidth, 0.09, 0.09], gateSteel, [cx, 0.3, 0.04]);
    gateBatch.addBox([leafWidth, 0.08, 0.08], gateSteel, [cx, 1.32, 0.04]);
    // 两侧竖框
    gateBatch.addBox([0.1, 2.18, 0.09], gateSteel, [x0, 1.34, 0.04]);
    gateBatch.addBox([0.1, 2.18, 0.09], gateSteel, [x1, 1.34, 0.04]);
    // 竖向栅条
    const barCount = Math.round(leafWidth / 0.32);
    for (let i = 1; i < barCount; i++) {
      const bx = x0 + ((x1 - x0) * i) / barCount;
      gateBatch.addBox([0.055, 2.02, 0.055], gateSteel, [bx, 1.34, 0.04]);
    }
    // 中缝锁盒
    gateBatch.addBox([0.24, 0.34, 0.15], gateSteel, [side * 0.14, 1.32, 0.05]);
  }

  // 门卫室（场内一侧，东边）
  const houseX = 10.6;
  const houseZ = -4.6;
  gateBatch.addBox([5.8, 0.18, 4.3], concreteMat, [houseX, 0.09, houseZ]);
  gateBatch.addBox([4.8, 0.34, 3.4], roofMat, [houseX, 0.4, houseZ]);
  gateBatch.addBox([4.8, 2.7, 3.4], wallMat, [houseX, 1.92, houseZ]);
  gateBatch.addBox([5.5, 0.22, 4.1], roofMat, [houseX, 3.38, houseZ]);
  gateBatch.addBox([5.1, 0.12, 3.7], wallMat, [houseX, 3.52, houseZ]);
  // 朝场外一面（+Z）的窗带
  gateBatch.addBox([1.35, 0.95, 0.06], windowMat, [houseX - 1.1, 2.05, houseZ + 1.71]);
  gateBatch.addBox([1.35, 0.95, 0.06], windowMat, [houseX + 1.1, 2.05, houseZ + 1.71]);
  gateBatch.addBox([3.2, 0.08, 0.1], roofMat, [houseX, 1.54, houseZ + 1.73]);
  // 朝大门一面（-X）的门与窗
  gateBatch.addBox([0.07, 2.0, 0.95], doorMat, [houseX - 2.42, 1.45, houseZ + 0.75]);
  gateBatch.addBox([0.07, 0.95, 1.15], windowMat, [houseX - 2.42, 2.05, houseZ - 0.75]);
  gateBatch.addBox([0.08, 2.1, 0.1], roofMat, [houseX - 2.44, 1.5, houseZ + 0.22]);
  gateBatch.addBox([0.95, 0.12, 1.05], concreteMat, [houseX - 2.75, 0.06, houseZ + 0.75]);
  // 屋顶空调外机
  gateBatch.addBox([1.15, 0.55, 0.8], roofMat, [houseX + 1.35, 3.86, houseZ - 0.5]);

  gateGroup.add(gateBatch.build());
  group.add(gateGroup);

  return { group, gateGroup };
}
