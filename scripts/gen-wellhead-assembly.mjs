/**
 * 生成「井口采油树 + 撬装底座 + 地层岩芯」仿真资产（GLB）。
 *
 * 和示意模型的区别：
 *   · 几何是零件级的——法兰带整圈螺栓、阀门有阀盖阀杆手轮、栈桥有格栅与护栏；
 *   · 每个材质都带程序化的 albedo / normal / ORM 三张 PBR 贴图；
 *   · 岩芯是切开的，五个岩性层各自带层理、颗粒、裂隙。
 *
 * 手写 glTF 2.0：GLB = 12 字节文件头 + JSON 块 + BIN 块，
 * 几何走 bufferView/accessor，图片直接塞进同一个 BIN 块。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  concreteMaterial,
  paintMaterial,
  rockMaterial,
  steelMaterial,
} from "./lib/textures.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, "../public/models/wellhead-assembly.glb");

// ---------------------------------------------------------------------------
// 1. 尺寸参数（单位：米，Y 轴向上）
// ---------------------------------------------------------------------------

const CORE = { width: 14, depth: 11, height: 7 };
const PAD = { width: 9, depth: 7, thickness: 0.4 };
const PAD_TOP = PAD.thickness;
const GRATE_TOP = 0.9;

/** 岩性序列：深度是层底相对地表的埋深 */
const STRATA = [
  { kind: "soil", name: "第四系覆盖层", color: "#8E9268", bottom: 0.9 },
  { kind: "shale", name: "粘土质泥岩", color: "#7C766C", bottom: 1.7 },
  { kind: "sandstone", name: "含油砂岩", color: "#C8AE8A", bottom: 3.0 },
  { kind: "shale", name: "泥岩夹层", color: "#7C766C", bottom: 4.4 },
  { kind: "limestone", name: "灰岩储层", color: "#B8BAB2", bottom: 7.0 },
];

const UV = {
  steel: 1.4,
  rust: 1.8,
  paint: 1.0,
  concrete: 2.2,
  /** 剖面：沿走向 3.2 m 一次，竖向 2.2 m 一次 */
  sectionU: 3.2,
  sectionV: 2.2,
  /** 岩芯顶面 */
  plan: 3.0,
};

// ---------------------------------------------------------------------------
// 2. 数学工具
// ---------------------------------------------------------------------------

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

function srgbToLinear(hex) {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift) => {
    const v = ((value >> shift) & 0xff) / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return [channel(16), channel(8), channel(0)];
}

// ---------------------------------------------------------------------------
// 3. 几何构造：顶点 = 位置 + UV，法线最后统一算
// ---------------------------------------------------------------------------

const createGeom = () => ({ pos: [], idx: [], uv: [] });

function vertex(geom, p, u = 0, v = 0) {
  geom.pos.push(p[0], p[1], p[2]);
  geom.uv.push(u, v);
  return geom.pos.length / 3 - 1;
}

function faceVertex(geom, p) {
  return geom.pos.slice(p[0] * 3, p[0] * 3 + 3);
}

function pushTri(geom, a, b, c, outward) {
  const pa = faceVertex(geom, [a]);
  const pb = faceVertex(geom, [b]);
  const pc = faceVertex(geom, [c]);
  const n = cross(sub(pb, pa), sub(pc, pa));
  if (dot(n, outward) < 0) geom.idx.push(a, c, b);
  else geom.idx.push(a, b, c);
}

/** 旋转体（车削）：profile 是 [{r, y}]，每段单独成环以便形成硬边 */
function addLathe(geom, profile, { segments = 32, uvScale = UV.steel, center = [0, 0, 0], capBottom = true, capTop = true } = {}) {
  const [cx, , cz] = center;

  for (let s = 0; s + 1 < profile.length; s++) {
    const a = profile[s];
    const b = profile[s + 1];
    const segmentLength = Math.hypot(b.r - a.r, b.y - a.y) || 0.001;
    const ringA = [];
    const ringB = [];

    for (let k = 0; k <= segments; k++) {
      const t = k / segments;
      const angle = t * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      ringA.push(vertex(geom, [cx + cos * a.r, a.y, cz + sin * a.r], (t * Math.PI * 2 * Math.max(a.r, 0.25)) / uvScale, 0));
      ringB.push(vertex(geom, [cx + cos * b.r, b.y, cz + sin * b.r], (t * Math.PI * 2 * Math.max(b.r, 0.25)) / uvScale, segmentLength / uvScale));
    }

    // 该段的表面法线：在 (径向, 轴向) 平面里垂直于轮廓切线
    const dr = b.r - a.r;
    const dy = b.y - a.y;

    for (let k = 0; k < segments; k++) {
      const mid = ((k + 0.5) / segments) * Math.PI * 2;
      const outward = norm([Math.cos(mid) * dy, -dr, Math.sin(mid) * dy]);
      pushTri(geom, ringA[k], ringB[k], ringB[k + 1], outward);
      pushTri(geom, ringA[k], ringB[k + 1], ringA[k + 1], outward);
    }
  }

  const disc = (radius, y, upward) => {
    if (radius <= 0.001) return;
    const centerIndex = vertex(geom, [cx, y, cz], 0.5, 0.5);
    const ring = [];
    for (let k = 0; k <= segments; k++) {
      const t = k / segments;
      const angle = t * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      ring.push(vertex(geom, [cx + cos * radius, y, cz + sin * radius], cos * 0.5 * (radius / uvScale) + 0.5, sin * 0.5 * (radius / uvScale) + 0.5));
    }
    const outward = [0, upward ? 1 : -1, 0];
    for (let k = 0; k < segments; k++) {
      pushTri(geom, centerIndex, ring[k], ring[k + 1], outward);
    }
  };

  if (capBottom) disc(profile[0].r, profile[0].y, false);
  if (capTop) disc(profile[profile.length - 1].r, profile[profile.length - 1].y, true);
}

/** 圆柱（带可选锥度），本质是两点轮廓的车削 */
function addCylinder(geom, { r0, r1 = r0, y0, y1, segments = 24, center = [0, 0, 0], uvScale = UV.steel, capTop = true, capBottom = true }) {
  addLathe(geom, [{ r: r0, y: y0 }, { r: r1, y: y1 }], { segments, uvScale, center, capTop, capBottom });
}

/** 盒子：六个面各自独立顶点，UV 按真实尺寸展开 */
function addBox(geom, { center, size, uvScale = UV.steel, rotationY = 0 }) {
  const [cx, cy, cz] = center;
  const [sx, sy, sz] = size;
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);

  // 局部坐标 -> 世界
  const transform = (x, y, z) => [
    cx + x * cos + z * sin,
    cy + y,
    cz - x * sin + z * cos,
  ];

  const face = (points, outward, uvCorners) => {
    const ids = points.map((p, i) => vertex(geom, transform(...p), uvCorners[i][0], uvCorners[i][1]));
    const p0 = faceVertex(geom, [ids[0]]);
    const p1 = faceVertex(geom, [ids[1]]);
    const p2 = faceVertex(geom, [ids[2]]);
    const n = cross(sub(p1, p0), sub(p2, p0));
    const dir = transform(...add([0, 0, 0], outward));
    const worldOutward = sub(dir, [cx, cy, cz]);
    if (dot(n, worldOutward) < 0) {
      geom.idx.push(ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
    } else {
      geom.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    }
  };

  const u = (v) => v / uvScale;
  const wx = u(sx);
  const wy = u(sy);
  const wz = u(sz);

  face(
    [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]],
    [0, 0, 1],
    [[0, 0], [wx, 0], [wx, wy], [0, wy]]
  );
  face(
    [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]],
    [0, 0, -1],
    [[0, 0], [wx, 0], [wx, wy], [0, wy]]
  );
  face(
    [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]],
    [1, 0, 0],
    [[0, 0], [wz, 0], [wz, wy], [0, wy]]
  );
  face(
    [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]],
    [-1, 0, 0],
    [[0, 0], [wz, 0], [wz, wy], [0, wy]]
  );
  face(
    [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]],
    [0, 1, 0],
    [[0, 0], [wx, 0], [wx, wz], [0, wz]]
  );
  face(
    [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]],
    [0, -1, 0],
    [[0, 0], [wx, 0], [wx, wz], [0, wz]]
  );
}

/** 圆环：手轮的外圈 */
function addTorus(geom, center, R, r, { segU = 40, segV = 10, uvScale = UV.paint } = {}) {
  const grid = [];
  for (let i = 0; i <= segU; i++) {
    const u = (i / segU) * Math.PI * 2;
    const row = [];
    for (let j = 0; j <= segV; j++) {
      const v = (j / segV) * Math.PI * 2;
      const p = [
        center[0] + (R + r * Math.cos(v)) * Math.cos(u),
        center[1] + r * Math.sin(v),
        center[2] + (R + r * Math.cos(v)) * Math.sin(u),
      ];
      row.push(vertex(geom, p, (u * R) / uvScale, (v * r) / uvScale));
    }
    grid.push(row);
  }
  for (let i = 0; i < segU; i++) {
    for (let j = 0; j < segV; j++) {
      // 外方向要指向「环心圆上的最近点」的反方向：
      // 直接用径向会把圆环内半圈的方向算反，那一半就会翻面发黑
      const uMid = ((i + 0.5) / segU) * Math.PI * 2;
      const circle = [
        center[0] + Math.cos(uMid) * R,
        center[1],
        center[2] + Math.sin(uMid) * R,
      ];
      const a = grid[i][j];
      const b = grid[i][j + 1];
      const c = grid[i + 1][j + 1];
      const d = grid[i + 1][j];
      const midPoint = mul(
        add(add(faceVertex(geom, [a]), faceVertex(geom, [b])), add(faceVertex(geom, [c]), faceVertex(geom, [d]))),
        0.25
      );
      const outward = norm(sub(midPoint, circle));
      pushTri(geom, a, b, c, outward);
      pushTri(geom, a, c, d, outward);
    }
  }
}

/** 沿空间折线扫掠圆截面（管道、护栏、弯头都用它） */
function addTube(geom, points, radius, { radial = 16, uvScale = UV.steel, cap = true } = {}) {
  const last = points.length - 1;
  const tangents = points.map((_, i) => norm(sub(points[Math.min(i + 1, last)], points[Math.max(i - 1, 0)])));

  let normal = norm(cross(tangents[0], Math.abs(tangents[0][1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const rings = [];
  let arc = 0;

  for (let i = 0; i < points.length; i++) {
    if (i > 0) {
      arc += len(sub(points[i], points[i - 1]));
      const axisRaw = cross(tangents[i - 1], tangents[i]);
      const axisLen = len(axisRaw);
      if (axisLen > 1e-6) {
        const axis = mul(axisRaw, 1 / axisLen);
        const angle = Math.acos(Math.max(-1, Math.min(1, dot(tangents[i - 1], tangents[i]))));
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        normal = norm(add(add(mul(normal, c), mul(cross(axis, normal), s)), mul(axis, dot(axis, normal) * (1 - c))));
      }
    }
    const binormal = norm(cross(tangents[i], normal));
    const ring = [];
    for (let k = 0; k <= radial; k++) {
      const angle = (k / radial) * Math.PI * 2;
      const offset = add(mul(normal, Math.cos(angle) * radius), mul(binormal, Math.sin(angle) * radius));
      ring.push(vertex(geom, add(points[i], offset), (angle * radius) / uvScale, arc / uvScale));
    }
    rings.push(ring);
  }

  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < radial; k++) {
      const axisMid = mul(add(points[i], points[i + 1]), 0.5);
      const a = rings[i][k];
      const b = rings[i][k + 1];
      const c = rings[i + 1][k + 1];
      const d = rings[i + 1][k];
      const midPoint = mul(add(add(faceVertex(geom, [a]), faceVertex(geom, [b])), add(faceVertex(geom, [c]), faceVertex(geom, [d]))), 0.25);
      const outward = norm(sub(midPoint, axisMid));
      pushTri(geom, a, b, c, outward);
      pushTri(geom, a, c, d, outward);
    }
  }

  if (cap) {
    const capRing = (ring, center, outward) => {
      const c = vertex(geom, center, 0.5, 0.5);
      for (let k = 0; k < radial; k++) pushTri(geom, c, ring[k], ring[k + 1], outward);
    };
    capRing(rings[0], points[0], mul(tangents[0], -1));
    capRing(rings[rings.length - 1], points[last], tangents[last]);
  }
}

/** 折线倒圆：拐角处插一段二次贝塞尔，看起来就是成品弯头 */
function roundedPath(points, radius, steps = 8) {
  const out = [points[0]];
  for (let i = 1; i + 1 < points.length; i++) {
    const prev = points[i - 1];
    const current = points[i];
    const next = points[i + 1];
    const d1 = norm(sub(current, prev));
    const d2 = norm(sub(next, current));
    const start = add(current, mul(d1, -radius));
    const end = add(current, mul(d2, radius));
    out.push(start);
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const p = [
        (1 - t) * (1 - t) * start[0] + 2 * (1 - t) * t * current[0] + t * t * end[0],
        (1 - t) * (1 - t) * start[1] + 2 * (1 - t) * t * current[1] + t * t * end[1],
        (1 - t) * (1 - t) * start[2] + 2 * (1 - t) * t * current[2] + t * t * end[2],
      ];
      out.push(p);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** 直管：两点生成，方便护栏和支管 */
function addPipe(geom, from, to, radius, options) {
  addTube(geom, [from, to], radius, options);
}

/** 一圈螺栓：法兰的「工业感」基本靠它 */
function addBoltRing(geom, center, ringRadius, count, { boltRadius = 0.024, height = 0.055, uvScale = UV.rust, phase = 0 } = {}) {
  for (let i = 0; i < count; i++) {
    const angle = phase + (i / count) * Math.PI * 2;
    const [cx, cy, cz] = center;
    addCylinder(geom, {
      r0: boltRadius,
      r1: boltRadius * 0.86,
      y0: cy,
      y1: cy + height,
      segments: 6,
      center: [cx + Math.cos(angle) * ringRadius, 0, cz + Math.sin(angle) * ringRadius],
      uvScale,
    });
  }
}

/** 手轮：外圈 + 辐条 + 轮毂 */
function addHandwheel(geom, center, R, { tubeR = 0.032, spokes = 5, uvScale = UV.paint } = {}) {
  addTorus(geom, center, R, tubeR, { uvScale });
  addCylinder(geom, {
    r0: 0.085,
    r1: 0.075,
    y0: center[1] - 0.05,
    y1: center[1] + 0.05,
    segments: 18,
    center,
    uvScale,
  });
  for (let i = 0; i < spokes; i++) {
    const angle = (i / spokes) * Math.PI * 2;
    const from = [center[0] + Math.cos(angle) * 0.06, center[1], center[2] + Math.sin(angle) * 0.06];
    const to = [center[0] + Math.cos(angle) * (R - tubeR * 0.4), center[1], center[2] + Math.sin(angle) * (R - tubeR * 0.4)];
    addPipe(geom, from, to, tubeR * 0.55, { radial: 8, uvScale, cap: false });
  }
}

// ---------------------------------------------------------------------------
// 4. 岩芯块：五层切开的地层
// ---------------------------------------------------------------------------

/** 地表起伏：小幅波状，保证岩芯顶面不是一块平板 */
const groundY = (x, z) =>
  0.09 * Math.sin(x * 0.55 + 0.6) * Math.cos(z * 0.42) +
  0.05 * Math.sin((x + z) * 0.9 + 1.2) +
  0.03 * Math.cos(z * 1.7);

/** 层界面：越深的层，起伏越小（压实） */
const layerTop = (index, x, z) => {
  const depth = index === 0 ? 0 : STRATA[index - 1].bottom;
  const amplitude = 0.34 * Math.exp(-depth * 0.28);
  return groundY(x, z) - depth - amplitude * Math.sin(x * 0.8 + z * 0.35 + index) - amplitude * 0.6 * Math.sin(z * 1.1 + index * 2);
};

function buildStrataLayer(index) {
  const geom = createGeom();
  const NX = 72;
  const NZ = 56;
  const halfW = CORE.width / 2;
  const halfD = CORE.depth / 2;
  const top = (x, z) => layerTop(index, x, z);
  const bottom = (x, z) => layerTop(index + 1, x, z);

  const xs = Array.from({ length: NX + 1 }, (_, i) => -halfW + (CORE.width * i) / NX);
  const zs = Array.from({ length: NZ + 1 }, (_, j) => -halfD + (CORE.depth * j) / NZ);

  // 顶面 / 底面：UV 按平面坐标展开
  const topGrid = [];
  const bottomGrid = [];
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i <= NX; i++) {
      const x = xs[i];
      const z = zs[j];
      topGrid.push(vertex(geom, [x, top(x, z), z], x / UV.plan, z / UV.plan));
    }
  }
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i <= NX; i++) {
      const x = xs[i];
      const z = zs[j];
      bottomGrid.push(vertex(geom, [x, bottom(x, z), z], x / UV.plan, z / UV.plan));
    }
  }

  const stride = NX + 1;
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
      const a = topGrid[j * stride + i];
      const b = topGrid[j * stride + i + 1];
      const c = topGrid[(j + 1) * stride + i];
      const d = topGrid[(j + 1) * stride + i + 1];
      geom.idx.push(a, c, b, b, c, d);
      const a2 = bottomGrid[j * stride + i];
      const b2 = bottomGrid[j * stride + i + 1];
      const c2 = bottomGrid[(j + 1) * stride + i];
      const d2 = bottomGrid[(j + 1) * stride + i + 1];
      geom.idx.push(a2, b2, c2, b2, d2, c2);
    }
  }

  // 四壁：UV 的 v 跟随深度，层理才会是水平的
  const wall = (points, outward) => {
    const topRow = [];
    const bottomRow = [];
    let arc = 0;
    for (let k = 0; k < points.length; k++) {
      const [x, z] = points[k];
      if (k > 0) arc += Math.hypot(x - points[k - 1][0], z - points[k - 1][1]);
      topRow.push(vertex(geom, [x, top(x, z), z], arc / UV.sectionU, top(x, z) / UV.sectionV));
      bottomRow.push(vertex(geom, [x, bottom(x, z), z], arc / UV.sectionU, bottom(x, z) / UV.sectionV));
    }
    for (let k = 0; k + 1 < points.length; k++) {
      pushTri(geom, topRow[k], topRow[k + 1], bottomRow[k + 1], outward);
      pushTri(geom, topRow[k], bottomRow[k + 1], bottomRow[k], outward);
    }
  };

  wall(xs.map((x) => [x, -halfD]), [0, 0, -1]);
  wall(xs.map((x) => [x, halfD]), [0, 0, 1]);
  wall(zs.map((z) => [-halfW, z]), [-1, 0, 0]);
  wall(zs.map((z) => [halfW, z]), [1, 0, 0]);

  return geom;
}

// ---------------------------------------------------------------------------
// 5. 采油树与撬座
// ---------------------------------------------------------------------------

function buildCasingHead(geom, accent) {
  // 底部大法兰 + 整圈螺栓
  addCylinder(geom, { r0: 0.62, y0: GRATE_TOP, y1: GRATE_TOP + 0.09, segments: 36, uvScale: UV.rust });
  addBoltRing(geom, [0, GRATE_TOP + 0.09, 0], 0.555, 8);
  // 套管头本体：两级台阶
  addLathe(
    geom,
    [
      { r: 0.52, y: GRATE_TOP + 0.09 },
      { r: 0.52, y: GRATE_TOP + 0.2 },
      { r: 0.46, y: GRATE_TOP + 0.24 },
      { r: 0.46, y: GRATE_TOP + 0.56 },
      { r: 0.53, y: GRATE_TOP + 0.58 },
      { r: 0.53, y: GRATE_TOP + 0.66 },
    ],
    { segments: 32, uvScale: UV.rust }
  );
  // 套管阀：侧出口短节 + 阀体 + 手轮
  addSideCylinder(geom, { r: 0.075, z0: 0.42, z1: 0.66, y: GRATE_TOP + 0.42, uvScale: UV.steel });
  addCylinder(geom, {
    r0: 0.15,
    y0: GRATE_TOP + 0.3,
    y1: GRATE_TOP + 0.55,
    segments: 18,
    center: [0, 0, 0.7],
    uvScale: UV.paint,
  });
  addPipe(geom, [0, GRATE_TOP + 0.55, 0.7], [0, GRATE_TOP + 0.72, 0.7], 0.03, { radial: 10 });
  addHandwheel(accent, [0, GRATE_TOP + 0.76, 0.7], 0.16, { tubeR: 0.022, spokes: 4 });
}

function buildTubingHead(geom) {
  const base = GRATE_TOP + 0.66;
  // 油管头法兰
  addCylinder(geom, { r0: 0.6, y0: base, y1: base + 0.11, segments: 36, uvScale: UV.rust });
  addBoltRing(geom, [0, base + 0.11, 0], 0.52, 12);
  // 油管头本体
  addLathe(
    geom,
    [
      { r: 0.4, y: base + 0.11 },
      { r: 0.4, y: base + 0.24 },
      { r: 0.34, y: base + 0.28 },
      { r: 0.34, y: base + 0.46 },
      { r: 0.4, y: base + 0.5 },
    ],
    { segments: 32, uvScale: UV.rust }
  );
}

function buildWingValves(geom, accent) {
  const base = GRATE_TOP + 0.66;
  const y = base + 0.34;

  for (const side of [1, -1]) {
    // 短管
    addSideCylinder(geom, { r: 0.105, z0: side * 0.3, z1: side * 0.66, y, uvScale: UV.steel });
    // 阀体：中间鼓起的闸阀
    addSideCylinder(geom, { r: 0.175, z0: side * 0.66, z1: side * 0.98, y, segments: 12, uvScale: UV.paint });
    // 阀盖与阀杆朝上
    addCylinder(geom, {
      r0: 0.13,
      r1: 0.09,
      y0: y + 0.14,
      y1: y + 0.3,
      segments: 18,
      center: [0, 0, side * 0.82],
      uvScale: UV.paint,
    });
    addPipe(geom, [0, y + 0.3, side * 0.82], [0, y + 0.48, side * 0.82], 0.026, { radial: 10 });
    addHandwheel(accent, [0, y + 0.5, side * 0.82], 0.19, { tubeR: 0.024, spokes: 4 });
    // 端法兰 + 一圈螺栓
    addSideCylinder(geom, { r: 0.21, z0: side * 0.98, z1: side * 1.06, y, uvScale: UV.rust });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const boltY = y + Math.sin(a) * 0.16;
      addCylinder(geom, {
        r0: 0.02,
        r1: 0.018,
        y0: boltY,
        y1: boltY + 0.05,
        segments: 6,
        center: [Math.cos(a) * 0.16, 0, side * 1.07],
        uvScale: UV.rust,
      });
    }
  }
}

/** 沿 z 轴的横置圆柱（法兰、阀体侧向安装用） */
function addSideCylinder(geom, { r, z0, z1, y, segments = 20, uvScale = UV.steel }) {
  const rings = [];
  const steps = 2;
  for (let s = 0; s <= steps; s++) {
    const z = z0 + ((z1 - z0) * s) / steps;
    const ring = [];
    for (let k = 0; k <= segments; k++) {
      const t = k / segments;
      const a = t * Math.PI * 2;
      ring.push(
        vertex(
          geom,
          [Math.cos(a) * r, y + Math.sin(a) * r, z],
          (t * Math.PI * 2 * r) / uvScale,
          (Math.abs(z - z0) / uvScale)
        )
      );
    }
    rings.push(ring);
  }
  // 法线朝外：用轴心方向判断
  for (let s = 0; s < steps; s++) {
    for (let k = 0; k < segments; k++) {
      const midAngle = ((k + 0.5) / segments) * Math.PI * 2;
      const outward = norm([Math.cos(midAngle), Math.sin(midAngle), 0]);
      pushTri(geom, rings[s][k], rings[s][k + 1], rings[s + 1][k + 1], outward);
      pushTri(geom, rings[s][k], rings[s + 1][k + 1], rings[s + 1][k], outward);
    }
  }
  const cap = (ring, z, outward) => {
    const center = vertex(geom, [0, y, z], 0.5, 0.5);
    for (let k = 0; k < segments; k++) pushTri(geom, center, ring[k], ring[k + 1], outward);
  };
  cap(rings[0], z0, [0, 0, -1]);
  cap(rings[steps], z1, [0, 0, 1]);
}

function buildMasterValve(geom, accent) {
  const base = GRATE_TOP + 0.66 + 0.5;

  // 下法兰 + 螺栓
  addCylinder(geom, { r0: 0.55, y0: base, y1: base + 0.12, segments: 36, uvScale: UV.rust });
  addBoltRing(geom, [0, base + 0.12, 0], 0.44, 12);

  // 阀体：腰鼓形，上下收口；分段少一些，做出铸钢件的硬朗转折
  addLathe(
    geom,
    [
      { r: 0.3, y: base + 0.12 },
      { r: 0.385, y: base + 0.26 },
      { r: 0.385, y: base + 0.62 },
      { r: 0.3, y: base + 0.76 },
    ],
    { segments: 14, uvScale: UV.paint }
  );

  // 上法兰 + 螺栓
  addCylinder(geom, { r0: 0.55, y0: base + 0.76, y1: base + 0.88, segments: 36, uvScale: UV.rust });
  addBoltRing(geom, [0, base + 0.88, 0], 0.44, 12);

  // 阀盖：短颈 + 压盖法兰，做成铸件那种厚实比例
  addLathe(
    geom,
    [
      { r: 0.34, y: base + 0.88 },
      { r: 0.3, y: base + 0.96 },
      { r: 0.3, y: base + 1.28 },
      { r: 0.34, y: base + 1.3 },
      { r: 0.34, y: base + 1.38 },
      { r: 0.24, y: base + 1.38 },
      { r: 0.24, y: base + 1.44 },
    ],
    { segments: 24, uvScale: UV.paint }
  );

  // 阀杆 + 手轮
  addPipe(geom, [0, base + 1.44, 0], [0, base + 1.74, 0], 0.032, { radial: 12 });
  addHandwheel(accent, [0, base + 1.78, 0], 0.34, { tubeR: 0.03, spokes: 5 });

  // 压力表：小支管 + 表壳 + 表面
  addPipe(geom, [0.2, base + 1.18, 0], [0.36, base + 1.18, 0], 0.02, { radial: 8 });
  addCylinder(geom, { r0: 0.085, y0: base + 1.1, y1: base + 1.22, segments: 18, center: [0.44, 0, 0], uvScale: UV.rust });
  addCylinder(geom, { r0: 0.072, y0: base + 1.22, y1: base + 1.235, segments: 18, center: [0.44, 0, 0], uvScale: UV.steel });
}

function buildFlowline() {
  const geom = createGeom();
  const y = GRATE_TOP + 0.66 + 0.34;
  // 从 -z 翼阀端法兰出发，弯头向下，再沿 +x 走到平台边
  const path = roundedPath(
    [
      [0, y, -1.12],
      [0, y, -2.0],
      [0, PAD_TOP + 0.55, -2.0],
      [3.9, PAD_TOP + 0.55, -2.0],
    ],
    0.42,
    10
  );
  addTube(geom, path, 0.1, { radial: 16, uvScale: UV.steel });

  // 管道支墩
  addCylinder(geom, { r0: 0.1, y0: PAD_TOP, y1: PAD_TOP + 0.45, segments: 14, center: [2.2, 0, -2.0], uvScale: UV.rust });
  addBox(geom, { center: [2.2, PAD_TOP + 0.48, -2.0], size: [0.5, 0.08, 0.36], uvScale: UV.rust });
  return geom;
}

function buildSkid() {
  const geom = createGeom();
  // 两根主梁
  for (const z of [-1.35, 1.35]) {
    addBox(geom, {
      center: [0, PAD_TOP + 0.25, z],
      size: [7.6, 0.5, 0.32],
      uvScale: UV.rust,
    });
  }
  // 三道横梁
  for (const x of [-2.6, 0, 2.6]) {
    addBox(geom, { center: [x, PAD_TOP + 0.17, 0], size: [0.26, 0.34, 3.02], uvScale: UV.rust });
  }
  return geom;
}

/** 格栅踏板：一排扁条 + 边框，单独成一个网格好用不锈钢材质 */
function buildGrating() {
  const geom = createGeom();
  const grateY = GRATE_TOP - 0.03;
  for (let i = 0; i < 20; i++) {
    const z = -1.32 + (i * 2.64) / 19;
    addBox(geom, { center: [0, grateY, z], size: [3.0, 0.05, 0.05], uvScale: UV.steel });
  }
  for (const z of [-1.36, 1.36]) {
    addBox(geom, { center: [0, grateY, z], size: [3.1, 0.07, 0.06], uvScale: UV.steel });
  }
  return geom;
}

function buildRailing() {
  const geom = createGeom();
  const y0 = PAD_TOP;
  const top = y0 + 1.1;
  const halfW = PAD.width / 2 - 0.12;
  const halfD = PAD.depth / 2 - 0.12;

  const posts = [];
  for (let x = -halfW; x <= halfW + 0.01; x += 1.45) {
    posts.push([x, -halfD]);
    if (x < halfW - 0.5) posts.push([x, halfD]);
  }
  for (const z of [-halfD + 1.4, halfD - 1.4]) posts.push([-halfW, z]);

  for (const [x, z] of posts) {
    addPipe(geom, [x, y0, z], [x, top, z], 0.028, { radial: 10 });
  }
  // 横杆两道
  for (const y of [y0 + 0.55, top]) {
    addPipe(geom, [-halfW, y, -halfD], [halfW, y, -halfD], 0.022, { radial: 8 });
    addPipe(geom, [-halfW, y, halfD], [halfW, y, halfD], 0.022, { radial: 8 });
    addPipe(geom, [-halfW, y, -halfD], [-halfW, y, halfD], 0.022, { radial: 8 });
  }
  return geom;
}

// ---------------------------------------------------------------------------
// 6. glTF 容器
// ---------------------------------------------------------------------------

const chunks = [];
const bufferViews = [];
const accessors = [];
const images = [];
const textures = [];
const materials = [];
const meshes = [];
const nodes = [];
let binLength = 0;

const align4 = (n) => (n + 3) & ~3;

function addBufferView(data, target) {
  const padding = align4(binLength) - binLength;
  if (padding > 0) {
    chunks.push(Buffer.alloc(padding));
    binLength += padding;
  }
  const byteOffset = binLength;
  chunks.push(data);
  binLength += data.length;
  const view = { buffer: 0, byteOffset, byteLength: data.length };
  if (target) view.target = target;
  bufferViews.push(view);
  return bufferViews.length - 1;
}

function addAccessor(bufferView, componentType, count, type, bounds) {
  const accessor = { bufferView, byteOffset: 0, componentType, count, type };
  if (bounds) {
    accessor.min = bounds.min;
    accessor.max = bounds.max;
  }
  accessors.push(accessor);
  return accessors.length - 1;
}

const samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];

/** 同一套贴图被多个层共用时（比如两层泥岩），图片只存一份 */
const textureCache = new Map();

function addTexture(png, name, cacheKey = name) {
  if (textureCache.has(cacheKey)) return textureCache.get(cacheKey);
  images.push({ bufferView: addBufferView(png), mimeType: "image/png", name });
  textures.push({ sampler: 0, source: images.length - 1, name });
  const index = textures.length - 1;
  textureCache.set(cacheKey, index);
  return index;
}

const materialCache = new Map();
const setIds = new WeakMap();
let nextSetId = 0;
const idOf = (set) => {
  if (!setIds.has(set)) setIds.set(set, ++nextSetId);
  return setIds.get(set);
};

function addMaterial({
  name,
  set,
  baseColorFactor = [1, 1, 1, 1],
  metallicFactor = 1,
  roughnessFactor = 1,
  normalScale = 1,
  doubleSided = false,
}) {
  const key = `${name}|${baseColorFactor.join(",")}`;
  if (materialCache.has(key)) return materialCache.get(key);

  const setId = idOf(set);
  const albedo = addTexture(set.albedo, `${name}-base`, `${setId}-base`);
  const orm = addTexture(set.orm, `${name}-orm`, `${setId}-orm`);
  const normal = addTexture(set.normal, `${name}-normal`, `${setId}-normal`);

  materials.push({
    name,
    doubleSided,
    pbrMetallicRoughness: {
      baseColorTexture: { index: albedo },
      metallicRoughnessTexture: { index: orm },
      baseColorFactor,
      metallicFactor,
      roughnessFactor,
    },
    normalTexture: { index: normal, scale: normalScale },
    occlusionTexture: { index: orm, strength: 0.85 },
  });
  const index = materials.length - 1;
  materialCache.set(key, index);
  return index;
}

function computeNormals(geom) {
  const normals = new Float32Array(geom.pos.length);
  for (let i = 0; i < geom.idx.length; i += 3) {
    const a = geom.idx[i] * 3;
    const b = geom.idx[i + 1] * 3;
    const c = geom.idx[i + 2] * 3;
    const ux = geom.pos[b] - geom.pos[a];
    const uy = geom.pos[b + 1] - geom.pos[a + 1];
    const uz = geom.pos[b + 2] - geom.pos[a + 2];
    const vx = geom.pos[c] - geom.pos[a];
    const vy = geom.pos[c + 1] - geom.pos[a + 1];
    const vz = geom.pos[c + 2] - geom.pos[a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    normals[a] += nx;
    normals[a + 1] += ny;
    normals[a + 2] += nz;
    normals[b] += nx;
    normals[b + 1] += ny;
    normals[b + 2] += nz;
    normals[c] += nx;
    normals[c + 1] += ny;
    normals[c + 2] += nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= l;
    normals[i + 1] /= l;
    normals[i + 2] /= l;
  }
  return normals;
}

function addMesh(name, geom, materialIndex) {
  const positions = new Float32Array(geom.pos);
  const uvs = new Float32Array(geom.uv);
  const normals = computeNormals(geom);

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], positions[i + k]);
      max[k] = Math.max(max[k], positions[i + k]);
    }
  }

  const vertexCount = positions.length / 3;
  const useShort = vertexCount < 65536;
  const indices = useShort ? new Uint16Array(geom.idx) : new Uint32Array(geom.idx);

  const positionView = addBufferView(Buffer.from(positions.buffer), 34962);
  const normalView = addBufferView(Buffer.from(normals.buffer), 34962);
  const uvView = addBufferView(Buffer.from(uvs.buffer), 34962);
  const indexView = addBufferView(Buffer.from(indices.buffer), 34963);

  meshes.push({
    name,
    primitives: [
      {
        attributes: {
          POSITION: addAccessor(positionView, 5126, vertexCount, "VEC3", { min, max }),
          NORMAL: addAccessor(normalView, 5126, vertexCount, "VEC3"),
          TEXCOORD_0: addAccessor(uvView, 5126, vertexCount, "VEC2"),
        },
        indices: addAccessor(indexView, useShort ? 5123 : 5125, indices.length, "SCALAR"),
        material: materialIndex,
        mode: 4,
      },
    ],
  });
  return meshes.length - 1;
}

function addNode(name, meshIndex, extras) {
  const node = { name };
  if (meshIndex !== null) node.mesh = meshIndex;
  if (extras) node.extras = extras;
  nodes.push(node);
  return nodes.length - 1;
}

// ---------------------------------------------------------------------------
// 7. 组装
// ---------------------------------------------------------------------------

console.time("烘贴图");
// 追求体积可以加 --lite：贴图缩到 2/3 左右，肉眼差别不大，文件能小一半
const LITE = process.argv.includes("--lite");
const rockSize = LITE ? 256 : 384;
const steelSize = LITE ? 320 : 512;
const smallSize = LITE ? 160 : 256;

const rockSets = {
  soil: rockMaterial("soil", rockSize, 17),
  shale: rockMaterial("shale", rockSize, 11),
  sandstone: rockMaterial("sandstone", rockSize, 7),
  limestone: rockMaterial("limestone", rockSize, 13),
};
const steel = steelMaterial(steelSize, 53, false);
const rust = steelMaterial(steelSize, 59, true);
const paint = paintMaterial(smallSize, 71);
const concrete = concreteMaterial(smallSize, 31);
console.timeEnd("烘贴图");

const steelMat = addMaterial({ name: "钢", set: steel, roughnessFactor: 1, metallicFactor: 1, normalScale: 0.9 });
const rustMat = addMaterial({ name: "锈蚀钢", set: rust, roughnessFactor: 1, metallicFactor: 0.9, normalScale: 1 });
const redMat = addMaterial({
  name: "红色涂装",
  set: paint,
  baseColorFactor: [...srgbToLinear("#A03729"), 1],
  roughnessFactor: 1,
  metallicFactor: 0,
  normalScale: 0.6,
});
const yellowMat = addMaterial({
  name: "黄色涂装",
  set: paint,
  baseColorFactor: [...srgbToLinear("#D9A21B"), 1],
  roughnessFactor: 1,
  metallicFactor: 0,
  normalScale: 0.6,
});
const concreteMat = addMaterial({ name: "混凝土", set: concrete, roughnessFactor: 1, metallicFactor: 0, normalScale: 1.1 });

// ---- 岩芯：五层 ----
const formationChildren = [];
STRATA.forEach((stratum, index) => {
  const set = rockSets[stratum.kind];
  const material = addMaterial({
    name: `${stratum.name}-材质-${index}`,
    set,
    roughnessFactor: 1,
    metallicFactor: 0,
    normalScale: 1,
    doubleSided: true,
  });
  const mesh = addMesh(`strata-${String(index + 1).padStart(2, "0")}`, buildStrataLayer(index), material);
  formationChildren.push(
    addNode(`strata-${String(index + 1).padStart(2, "0")}`, mesh, {
      kind: "stratum",
      lithology: stratum.name,
      topDepth: index === 0 ? 0 : STRATA[index - 1].bottom,
      bottomDepth: stratum.bottom,
      color: stratum.color,
    })
  );
});

// ---- 混凝土平台 ----
const padMesh = addMesh("concrete-pad", (() => {
  const geom = createGeom();
  addBox(geom, {
    center: [0, PAD.thickness / 2 - 0.05, 0],
    size: [PAD.width, PAD.thickness, PAD.depth],
    uvScale: UV.concrete,
  });
  // 平台边缘的翻边
  addBox(geom, {
    center: [0, PAD.thickness + 0.06, 0],
    size: [PAD.width + 0.12, 0.12, PAD.depth + 0.12],
    uvScale: UV.concrete,
  });
  return geom;
})(), concreteMat);

// ---- 撬座 / 护栏 / 采油树 / 管线 ----
const skidMesh = addMesh("skid-frame", buildSkid(), steelMat);
const grateMesh = addMesh("skid-grating", buildGrating(), steelMat);

const railingMesh = addMesh("railing", buildRailing(), steelMat);

// 手轮统一收进一份几何：黄色涂装单独成一个网格，视觉上就有了「操作件」
const accentGeom = createGeom();

const casingGeom = createGeom();
buildCasingHead(casingGeom, accentGeom);
const casingMesh = addMesh("casing-head", casingGeom, rustMat);

const tubingGeom = createGeom();
buildTubingHead(tubingGeom);
const tubingMesh = addMesh("tubing-head", tubingGeom, rustMat);

const wingGeom = createGeom();
buildWingValves(wingGeom, accentGeom);
const wingMesh = addMesh("wing-valves", wingGeom, redMat);

const masterGeom = createGeom();
buildMasterValve(masterGeom, accentGeom);
const masterMesh = addMesh("master-valve", masterGeom, redMat);

const handwheelMesh = addMesh("valve-handwheels", accentGeom, yellowMat);
const flowlineMesh = addMesh("flowline", buildFlowline(), steelMat);
const casingStringMesh = addMesh("well-casing", (() => {
  const geom = createGeom();
  addCylinder(geom, { r0: 0.3, y0: -0.55, y1: GRATE_TOP + 0.02, segments: 28, uvScale: UV.rust });
  return geom;
})(), rustMat);

const equipmentChildren = [
  addNode("skid-frame", skidMesh, { kind: "equipment", label: "撬装底座" }),
  addNode("skid-grating", grateMesh, { kind: "equipment", label: "格栅平台" }),
  addNode("railing", railingMesh, { kind: "equipment", label: "护栏" }),
  addNode("casing-head", casingMesh, { kind: "equipment", label: "套管头" }),
  addNode("tubing-head", tubingMesh, { kind: "equipment", label: "油管头" }),
  addNode("wing-valves", wingMesh, { kind: "equipment", label: "翼阀" }),
  addNode("master-valve", masterMesh, { kind: "equipment", label: "主阀（采油树）" }),
  addNode("valve-handwheels", handwheelMesh, { kind: "equipment", label: "阀门手轮" }),
  addNode("flowline", flowlineMesh, { kind: "equipment", label: "出油管线" }),
  addNode("well-casing", casingStringMesh, { kind: "equipment", label: "表层套管" }),
];

const formationRoot = addNode("formation-core", null, { kind: "group", label: "地层岩芯" });
nodes[formationRoot].children = formationChildren;

const equipmentRoot = addNode("wellhead-assembly", null, { kind: "group", label: "井口装置" });
nodes[equipmentRoot].children = equipmentChildren;

const root = addNode("oilfield-wellhead-model", null, {
  kind: "root",
  label: "井口采油树与地层岩芯",
  unit: "m",
  bounds: {
    width: CORE.width,
    depth: CORE.depth,
    strataDepth: CORE.height,
    equipmentHeight: GRATE_TOP + 2.9,
  },
});
nodes[root].children = [formationRoot, addNode("concrete-pad", padMesh, { kind: "structure", label: "混凝土基础" }), equipmentRoot];

const bin = Buffer.concat(chunks);
const triangles = meshes.reduce((sum, mesh) => sum + accessors[mesh.primitives[0].indices].count / 3, 0);

const gltf = {
  asset: {
    version: "2.0",
    generator: "gen-wellhead-assembly.mjs（程序化几何 + 程序化 PBR 贴图）",
    extras: { unit: "meter", upAxis: "Y", note: "井口采油树与地层岩芯仿真资产" },
  },
  scene: 0,
  scenes: [{ name: "井口装置场景", nodes: [root] }],
  nodes,
  meshes,
  materials,
  accessors,
  bufferViews,
  buffers: [{ byteLength: bin.length }],
  images,
  textures,
  samplers,
};

const jsonChunk = Buffer.from(JSON.stringify(gltf), "utf8");
const jsonPad = (4 - (jsonChunk.length % 4)) % 4;
const jsonPadded = Buffer.concat([jsonChunk, Buffer.alloc(jsonPad, 0x20)]);
const binPad = (4 - (bin.length % 4)) % 4;
const binPadded = Buffer.concat([bin, Buffer.alloc(binPad, 0)]);
const total = 12 + 8 + jsonPadded.length + 8 + binPadded.length;

const glb = Buffer.alloc(total);
glb.writeUInt32LE(0x46546c67, 0);
glb.writeUInt32LE(2, 4);
glb.writeUInt32LE(total, 8);
glb.writeUInt32LE(jsonPadded.length, 12);
glb.writeUInt32LE(0x4e4f534a, 16);
jsonPadded.copy(glb, 20);
const binAt = 20 + jsonPadded.length;
glb.writeUInt32LE(binPadded.length, binAt);
glb.writeUInt32LE(0x004e4942, binAt + 4);
binPadded.copy(glb, binAt + 8);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, glb);

console.log(
  [
    `已生成 ${OUT}`,
    `文件 ${(glb.length / 1024 / 1024).toFixed(2)} MB（其中贴图 ${images.length} 张）`,
    `节点 ${nodes.length} · 网格 ${meshes.length} · 材质 ${materials.length} · 三角面 ${Math.round(triangles).toLocaleString()}`,
  ].join("\n")
);
