/**
 * 地理坐标工具层。
 *
 * 这里只放「坐标换算」和「几何判断」两类纯逻辑，不持有任何状态，
 * 也不依赖绘制会话或地图实例的生命周期，方便单独测试和复用。
 *
 * 约定：所有对外输出的经纬度统一保留 6 位小数（约 0.1 米精度），
 * 既能避免浮点尾差污染 JSON，又足够满足业务精度。
 */

import * as Cesium from "cesium";
import type { LngLat } from "./types";

/** 经纬度保留的小数位数，6 位约等于 0.1 米 */
const PRECISION = 6;

/** 镜头适配时的最小包围半径（米），避免单点数据把镜头拉到贴地 */
const MIN_RADIUS = 500;

/**
 * 经纬度转 Cesium 笛卡尔坐标。
 *
 * @param position 经纬度
 * @param height   离地高度（米）。默认 0 表示贴地；绘制顶点会传一个小正值，
 *                 避免点标记和地表发生深度冲突而闪烁。
 */
export function toCartesian(position: LngLat, height = 0): Cesium.Cartesian3 {
  return Cesium.Cartesian3.fromDegrees(position.lng, position.lat, height);
}

/**
 * 笛卡尔坐标转经纬度。
 * 结果按 PRECISION 四舍五入，保证同一位置反复取点得到相同的数值。
 */
export function toLngLat(cartesian: Cesium.Cartesian3): LngLat {
  const cartographic = Cesium.Cartographic.fromCartesian(cartesian);
  const factor = 10 ** PRECISION;
  return {
    lng:
      Math.round(Cesium.Math.toDegrees(cartographic.longitude) * factor) /
      factor,
    lat:
      Math.round(Cesium.Math.toDegrees(cartographic.latitude) * factor) /
      factor,
  };
}

/**
 * 把屏幕坐标换算成地球表面的经纬度。
 *
 * 这里用椭球拾取而不是地形拾取：当前场景没有加载地形，
 * 用椭球即可；若后续开启地形，需要改成射线与地形求交。
 *
 * @returns 命中地球时返回经纬度；点到天空（地球之外）时返回 null，
 *          调用方据此跳过本次操作，避免拿到 NaN 坐标污染数据。
 */
export function pickLngLat(
  viewer: Cesium.Viewer,
  screen: Cesium.Cartesian2
): LngLat | null {
  const cartesian = viewer.camera.pickEllipsoid(
    screen,
    viewer.scene.globe.ellipsoid
  );
  return cartesian ? toLngLat(cartesian) : null;
}

/**
 * 判断一个未知值是否是合法的经纬度对象。
 * 用作类型守卫，解析外部 JSON 时用它过滤掉脏数据。
 */
export function isValidLngLat(value: unknown): value is LngLat {
  if (!value || typeof value !== "object") {
    return false;
  }
  const { lng, lat } = value as LngLat;
  return (
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    Math.abs(lng) <= 180 &&
    Math.abs(lat) <= 90
  );
}

/**
 * 计算一组坐标的中心点和包围半径，用于把镜头飞到合适的高度。
 *
 * 半径做了下限保护：单点或极近的几个点算出来的半径接近 0，
 * 直接用会让相机贴着地面，所以统一抬到 MIN_RADIUS。
 *
 * @returns 没有合法坐标时返回 null，调用方据此跳过镜头移动
 */
export function measure(
  positions: LngLat[]
): { center: LngLat; radius: number } | null {
  const valid = positions.filter(isValidLngLat);
  if (!valid.length) {
    return null;
  }
  const sphere = Cesium.BoundingSphere.fromPoints(
    valid.map((position) => toCartesian(position))
  );
  return {
    center: toLngLat(sphere.center),
    radius: Math.max(sphere.radius, MIN_RADIUS),
  };
}

/**
 * 二维叉积，判断点 c 在有向线段 ab 的左侧还是右侧。
 * 返回正负号即可判定方位，绝对值大小在这里没有意义。
 */
function cross(a: LngLat, b: LngLat, c: LngLat): number {
  return (b.lng - a.lng) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lng - a.lng);
}

/**
 * 判断两条线段是否真正交叉。
 *
 * 原理：若线段 ab 的两个端点分别位于线段 cd 的两侧，
 * 且 cd 的两个端点也分别位于 ab 的两侧，则两线段相交。
 * 这里用严格大于/小于，所以端点刚好相接（d 值为 0）不算交叉，
 * 这样可以天然排除多边形相邻边共享顶点的情况。
 */
function segmentsCross(
  a1: LngLat,
  a2: LngLat,
  b1: LngLat,
  b2: LngLat
): boolean {
  const d1 = cross(b1, b2, a1);
  const d2 = cross(b1, b2, a2);
  const d3 = cross(a1, a2, b1);
  const d4 = cross(a1, a2, b2);
  return (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  );
}

/**
 * 检测多边形是否存在自相交（任意两条不相邻的边交叉）。
 *
 * 为什么要做这个判断：Cesium 把多边形三角化时无法处理自相交形状，
 * 结果是填充出现空洞、只剩部分区域可见。检测出来后调用方可以关闭填充、
 * 只保留轮廓，并提示用户去调整顶点，而不是展示一个残缺的面。
 *
 * 复杂度 O(n²)，顶点数量很小，不存在性能问题。
 *
 * @returns 存在交叉返回 true；少于 4 个顶点时不可能自相交，直接返回 false
 */
export function hasSelfIntersection(positions: LngLat[]): boolean {
  const count = positions.length;
  if (count < 4) {
    return false;
  }
  for (let i = 0; i < count; i += 1) {
    const a1 = positions[i];
    const a2 = positions[(i + 1) % count];
    for (let j = i + 1; j < count; j += 1) {
      // 相邻的边共享一个端点，跳过；j 从 i + 1 开始，因此只需判断两种情况
      if (j === i + 1 || (j + 1) % count === i) {
        continue;
      }
      if (segmentsCross(a1, a2, positions[j], positions[(j + 1) % count])) {
        return true;
      }
    }
  }
  return false;
}
