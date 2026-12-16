/**
 * 阶段 5 · 性能与规模化：Cesium 点云渲染接入层
 *
 * 纯算法在 shared/performance.ts（分块 / LOD / 帧统计，可单测）；
 * 本文件负责把点集真正画到 Cesium 地球上，对比两种渲染方式：
 *   - Entity：每个点一条 Entity，开发方便但量大时 CPU 更新开销高（已给出）；
 *   - PointPrimitiveCollection：底层批量点图元，draw call 与更新开销都低（你来补）。
 */
import * as Cesium from "cesium";
import { assignLodLevel, type ScopePoint } from "./performance";

/** 合成点集的经纬度范围（以成都附近 0.16° × 0.12° 的矩形展示） */
export const PERF_ORIGIN = { lon: 103.82, lat: 30.99 };
export const PERF_SPAN = { lon: 0.16, lat: 0.12 };

/** 已给出：把归一化坐标 (x,y ∈ [0,1)) 映射到真实经纬度 */
export function normalizedToLonLat(point: ScopePoint): {
  lon: number;
  lat: number;
} {
  return {
    lon: PERF_ORIGIN.lon + point.x * PERF_SPAN.lon,
    lat: PERF_ORIGIN.lat + point.y * PERF_SPAN.lat,
  };
}

/**
 * 已给出：用 Entity 渲染全部点（"慢"对照组）
 * 每个点调用一次 viewer.entities.add，点数量大时构造与渲染开销都很高。
 */
export function renderPointsWithEntities(
  viewer: Cesium.Viewer,
  points: ScopePoint[],
): number {
  viewer.entities.removeAll();
  for (const point of points) {
    const { lon, lat } = normalizedToLonLat(point);
    viewer.entities.add({
      id: `perf-entity:${point.id}`,
      position: Cesium.Cartesian3.fromDegrees(lon, lat, 40),
      point: {
        pixelSize: 4,
        color: Cesium.Color.fromCssColorString("#5fa8c9").withAlpha(0.85),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
  }
  return points.length;
}

/**
 * =====================================================================
 * TODO 核心 5-4：用 Cesium.PointPrimitiveCollection 批量渲染点集
 * =====================================================================
 *
 * 输入：
 *   viewer —— 真实 Cesium.Viewer
 *   points —— 归一化点集（ScopePoint[]）
 *   nearThreshold / farThreshold —— 传给 assignLodLevel 的 LOD 阈值
 * 返回：创建好的 Cesium.PointPrimitiveCollection；未实现时返回 null
 *
 * 步骤：
 *   1. 创建批量集合：
 *        const collection = new Cesium.PointPrimitiveCollection();
 *   2. 遍历 points：
 *        - 用已给出的 normalizedToLonLat(point) 得到 lon/lat；
 *        - position = Cesium.Cartesian3.fromDegrees(lon, lat, 40)
 *          （高度 40m，避免和地球表面 z-fighting）；
 *        - 到中心的距离 distance = Math.hypot(point.x - 0.5, point.y - 0.5)；
 *        - 调用你自己在 performance.ts 里实现的 assignLodLevel(distance, nearThreshold, farThreshold)
 *          得到 level（0 最近 / 1 中 / 2 最远）；
 *        - 按 level 选样式（这是本页的颜色约定）：
 *            level 0 → pixelSize 6.5，颜色 #5fa8c9
 *            level 1 → pixelSize 4.0，颜色 #d6a24c
 *            level 2 → pixelSize 2.4，颜色 #4a6270
 *        - collection.add(new Cesium.PointPrimitive({
 *            position,
 *            pixelSize,
 *            color: Cesium.Color.fromCssColorString(colorHex).withAlpha(0.92),
 *            disableDepthTestDistance: Number.POSITIVE_INFINITY,
 *          }));
 *   3. 把集合挂进场景（注意是 scene.primitives，不是 entities）：
 *        viewer.scene.primitives.add(collection);
 *   4. viewer.scene.requestRender();  然后 return collection。
 *
 * 常见坑：
 *   - PointPrimitive 必须加到 viewer.scene.primitives（PrimitiveCollection），
 *     viewer.entities 里放不了它；
 *   - 不要重复 add 同一个 collection（页面负责在重建前 remove 旧集合）；
 *   - 若 assignLodLevel 还是占位实现（全返回 0），所有点都会是最近级蓝色，
 *     实现 5-2 后才会出现金 / 暗两档；
 *   - 返回 null 时页面会显示「待实现」提示并保持空场景，不会报错。
 *
 * 页面验收：
 *   1. 实现后切到「PointPrimitiveCollection」模式，选择 3000 点；
 *   2. 地球上出现按 LOD 着色的点云，颜色随近 / 远阈值变化；
 *   3. 与 Entity 模式对比，看一下右上角真实帧耗时与估算 FPS 的差异；
 *   4. 切换点数 / 模式时旧集合被正确清理，无闪烁残留。
 * =====================================================================
 */
export function renderPointsWithPrimitives(
  viewer: Cesium.Viewer,
  points: ScopePoint[],
  nearThreshold: number,
  farThreshold: number,
): Cesium.PointPrimitiveCollection | null {
  const collection = new Cesium.PointPrimitiveCollection();
  for (const point of points) {
    const { lon, lat } = normalizedToLonLat(point);
    const position = Cesium.Cartesian3.fromDegrees(lon, lat, 40);
    const distance = Math.hypot(point.x - 0.5, point.y - 0.5);
    const level = assignLodLevel(distance, nearThreshold, farThreshold);
    const pixelSize = level === 0 ? 6.5 : level === 1 ? 4.0 : 2.4;
    const colorHex =
      level === 0 ? "#5fa8c9" : level === 1 ? "#d6a24c" : "#4a6270";
    collection.add({
      position,
      pixelSize,
      color: Cesium.Color.fromCssColorString(colorHex).withAlpha(0.92),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    });
  }
  viewer.scene.primitives.add(collection);
  viewer.scene.requestRender();
  return collection;
}

