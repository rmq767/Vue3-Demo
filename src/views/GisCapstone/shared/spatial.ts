/**
 * 阶段 4 · 空间分析与几何算法（你要补 5 个核心函数）
 *
 * 这个阶段不依赖任何 UI 框架，全部是「纯计算」：
 *   - 点与面的关系（射线法）
 *   - 线长度 / 面面积（米制量算）
 *   - 网格空间索引（把 O(n) 的全量扫描降到只查邻近格子）
 *
 * ============ 已给出 ============
 *   - 类型：SpatialPoint / BBox / GridIndex
 *   - 示例数据：SAMPLE_POLYGON、SAMPLE_POINTS（模拟一片区域里的点位）
 *   - bboxOf：求一组点的外接矩形
 *   - bruteForceInBBox：暴力扫描（给网格索引做对照验算用）
 *
 * ============ 你要补 ============
 *   核心 4-1：pointInRing       点是否在多边形内（射线法）
 *   核心 4-2：measureLineMeters 折线长度（米）
 *   核心 4-3：measureRingAreaKm2 多边形面积（平方公里）
 *   核心 4-4：createGridIndex   创建网格空间索引
 *   核心 4-5：queryBBox         按矩形范围查索引
 *
 * ============ 验收 ============
 *   实现后把 spatial.test.ts 里的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared/spatial.test.ts
 */
import type { LonLat } from "./types";
import { offsetMeters } from "./crs";

export interface SpatialPoint extends LonLat {
  id: string;
  name: string;
}

export interface BBox {
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
}

export interface GridIndex {
  /** 网格边长（度） */
  cellSize: number;
  /** key = "cx:cy"（格子的行列号），value = 落在该格子里的点 */
  cells: Map<string, SpatialPoint[]>;
}

/** 已给出：示例多边形（成都附近的一块不规则区域） */
export const SAMPLE_POLYGON: LonLat[] = [
  { lon: 103.84, lat: 31.02 },
  { lon: 103.92, lat: 31.02 },
  { lon: 103.93, lat: 31.06 },
  { lon: 103.9, lat: 31.085 },
  { lon: 103.84, lat: 31.07 },
];

/** 已给出：示例点位（有落在面内的，也有落在面外的） */
export const SAMPLE_POINTS: SpatialPoint[] = [
  { id: "P-01", name: "点 01", lon: 103.86, lat: 31.04 },
  { id: "P-02", name: "点 02", lon: 103.88, lat: 31.05 },
  { id: "P-03", name: "点 03", lon: 103.9, lat: 31.06 },
  { id: "P-04", name: "点 04", lon: 103.87, lat: 31.03 },
  { id: "P-05", name: "点 05", lon: 103.83, lat: 31.03 },
  { id: "P-06", name: "点 06", lon: 103.95, lat: 31.05 },
  { id: "P-07", name: "点 07", lon: 103.88, lat: 31.1 },
  { id: "P-08", name: "点 08", lon: 103.89, lat: 31.06 },
  { id: "P-09", name: "点 09", lon: 103.88, lat: 31.0 },
  { id: "P-10", name: "点 10", lon: 103.91, lat: 31.045 },
];

/** 已给出：求一组点的外接矩形 */
export function bboxOf(points: LonLat[]): BBox {
  if (!points.length) return { minLon: 0, minLat: 0, maxLon: 0, maxLat: 0 };
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const p of points) {
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
  }
  return { minLon, minLat, maxLon, maxLat };
}

/** 已给出：判断点是否落在矩形内（边界算在内） */
export function pointInBBox(point: LonLat, bbox: BBox): boolean {
  return (
    point.lon >= bbox.minLon &&
    point.lon <= bbox.maxLon &&
    point.lat >= bbox.minLat &&
    point.lat <= bbox.maxLat
  );
}

/** 已给出：暴力扫描矩形内的点（用来对照你的网格索引查得对不对） */
export function bruteForceInBBox(
  points: SpatialPoint[],
  bbox: BBox,
): SpatialPoint[] {
  return points.filter((p) => pointInBBox(p, bbox));
}

/**
 * TODO 核心 4-1：点是否在多边形内（射线法 / 奇偶规则）
 *
 * 思路：从待测点向 +X 方向发一条水平射线，数它穿过多边形边界的次数：
 *   奇数次 → 在内部；偶数次 → 在外部。
 *
 * 对每一条边 (a → b)：
 *   - 只有当 a、b 分居射线上下两侧时才可能相交：
 *       (a.lat > p.lat) !== (b.lat > p.lat)
 *   - 交点的 x 坐标：
 *       xIntersect = a.lon + (p.lat - a.lat) / (b.lat - a.lat) * (b.lon - a.lon)
 *   - 如果 xIntersect > p.lon，说明交点在射线右侧，计数 +1；
 *   - 遍历完所有边后，计数为奇数返回 true。
 *
 * 注意：
 *   - ring 的首尾点可能重复（GeoJSON 约定），也可能不重复；
 *     用「j = (i + 1) % ring.length」遍历闭合边即可，两种输入都兼容；
 *   - ring 少于 3 个点直接返回 false；
 *   - 射线正好穿过顶点时，上面的严格大于判断能自然避免重复计数。
 *
 * 验收：正方形 [[0,0],[2,0],[2,2],[0,2]] 内 (1,1) → true；
 *       (3,1)、(-1,1) → false。
 */
export function pointInRing(point: LonLat, ring: LonLat[]): boolean {
  // TODO: 按上面的步骤实现。现在先返回 false，画布上的点都会显示成「面外」。
  if (ring.length < 3) return false;
  let count = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (a.lat > point.lat !== b.lat > point.lat) {
      const xIntersect =
        a.lon + ((point.lat - a.lat) / (b.lat - a.lat)) * (b.lon - a.lon);
      if (xIntersect > point.lon) count++;
    }
  }
  return count % 2 === 1;
}

/**
 * TODO 核心 4-2：折线长度（米）
 *
 * 步骤：
 *   1. 点数 < 2 时返回 0；
 *   2. 依次对相邻两点调用已给出的 offsetMeters(a, b)（球面距离，单位米）；
 *   3. 累加所有线段长度并返回。
 *
 * 验收：[{103.93,31.045}, {103.93,31.046}] 的结果约 111 米（105~118 m 即可）。
 */
export function measureLineMeters(positions: LonLat[]): number {
  // TODO: 按上面的步骤实现。现在先返回 0。
  if (positions.length < 2) return 0;
  let length = 0;
  for (let i = 0; i < positions.length - 1; i++) {
    length += offsetMeters(positions[i], positions[i + 1]);
  }
  return length;
}

/**
 * TODO 核心 4-3：多边形面积（平方公里）
 *
 * 思路：把经纬度近似投影到「以多边形平均纬度为基准的局部米制平面」，
 * 再用鞋带公式（Shoelace）算面积——对几十公里的区域精度足够。
 *
 * 步骤：
 *   1. 点数 < 3 返回 0；
 *   2. 求平均纬度 meanLat（取所有点的 lat 平均，转弧度）；
 *   3. 投影成局部平面坐标（米）：
 *        x = lon * 111320 * cos(meanLat)
 *        y = lat * 111320
 *   4. 鞋带公式：
 *        sum = Σ ( x_i * y_{i+1} - x_{i+1} * y_i )   // i+1 取模，自动闭合
 *        signedArea = sum / 2
 *   5. 面积取绝对值并换算成平方公里：Math.abs(signedArea) / 1_000_000。
 *
 * 常见坑：
 *   - 结果可能为负（顺/逆时针方向不同），一定要取绝对值；
 *   - 最后一个点要连回第一个点（用取模）；
 *   - 换算 1 km² = 1,000,000 m²。
 *
 * 验收：纬度 31.04~31.05、经度 103.9~103.91 的正方形，
 *       面积约 1.06 km²（0.9 ~ 1.2 都算对）。
 */
export function measureRingAreaKm2(ring: LonLat[]): number {
  // TODO: 按上面的步骤实现。现在先返回 0。
  if (ring.length < 3) return 0;
  const meanLat = ring.reduce((acc, cur) => acc + cur.lat, 0) / ring.length;
  const meanLatRad = (meanLat * Math.PI) / 180;
  const cosMeanLat = Math.cos(meanLatRad);
  const x = ring.map((p) => p.lon * 111320 * cosMeanLat);
  const y = ring.map((p) => p.lat * 111320);
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    sum += x[i] * y[(i + 1) % ring.length] - x[(i + 1) % ring.length] * y[i];
  }
  return Math.abs(sum / 2) / 1_000_000;
}

/**
 * TODO 核心 4-4：创建网格空间索引
 *
 * 思路：把经纬度平面切成 cellSize（度）× cellSize（度）的方格，
 * 每个点按 floor(lon / cellSize) 与 floor(lat / cellSize) 放进对应格子。
 * 查询时只需要看矩形覆盖到的几个格子，不必全量扫描。
 *
 * 步骤：
 *   1. 创建空 Map：cells = new Map<string, SpatialPoint[]>()；
 *   2. 遍历 points：
 *        cx = Math.floor(point.lon / cellSize)
 *        cy = Math.floor(point.lat / cellSize)
 *        key = `${cx}:${cy}`
 *        取该格子的数组（没有就 new 一个塞进 Map），把点 push 进去；
 *   3. 返回 { cellSize, cells }。
 *
 * 常见坑：
 *   - 必须用 Math.floor（向西/向南的负坐标也能正确落到负格子）；
 *   - cellSize 必须是正数，<= 0 时可以直接返回空索引或抛错；
 *   - key 用 cx:cy 字符串，别用对象当 key（对象引用不相等）。
 */
export function createGridIndex(
  points: SpatialPoint[],
  cellSize: number,
): GridIndex {
  if (cellSize <= 0) return { cellSize, cells: new Map() };
  const cells = new Map<string, SpatialPoint[]>();
  for (const point of points) {
    const cx = Math.floor(point.lon / cellSize);
    const cy = Math.floor(point.lat / cellSize);
    const key = `${cx}:${cy}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(point);
  }
  return { cellSize, cells };
}

/**
 * TODO 核心 4-5：按矩形范围查询网格索引
 *
 * 步骤：
 *   1. 如果 index.cellSize <= 0，直接返回 []；
 *   2. 计算 bbox 覆盖的格子范围（注意 floor 边界）：
 *        minCx = Math.floor(bbox.minLon / cellSize)
 *        maxCx = Math.floor(bbox.maxLon / cellSize)
 *        minCy = Math.floor(bbox.minLat / cellSize)
 *        maxCy = Math.floor(bbox.maxLat / cellSize)
 *   3. 双重循环 cx / cy，从 index.cells 里取对应格子的点；
 *   4. 格子里可能有落在格子角落、但不在 bbox 内的点，所以还要用
 *      pointInBBox(point, bbox) 再过滤一遍；
 *   5. 用 Map/Set 按 point.id 去重后返回数组（一个点只会属于一个格子，这里主要是防御）。
 *
 * 验收：查询结果与 bruteForceInBBox 的点 id 集合完全一致。
 */
export function queryBBox(index: GridIndex, bbox: BBox): SpatialPoint[] {
  // TODO: 按上面的步骤实现。现在先返回空数组，页面上的查询结果为空。
  if (index.cellSize <= 0) return [];
  const minCx = Math.floor(bbox.minLon / index.cellSize);
  const maxCx = Math.floor(bbox.maxLon / index.cellSize);
  const minCy = Math.floor(bbox.minLat / index.cellSize);
  const maxCy = Math.floor(bbox.maxLat / index.cellSize);
  const points = new Set<SpatialPoint>();
  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cy = minCy; cy <= maxCy; cy++) {
      const key = `${cx}:${cy}`;
      if (index.cells.has(key)) {
        for (const point of index.cells.get(key)!) {
          if (pointInBBox(point, bbox)) points.add(point);
        }
      }
    }
  }
  return [...points];
}

