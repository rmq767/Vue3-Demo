import * as Cesium from "cesium";
import type { LngLat } from "./types";

/** 经纬度保留的小数位 */
const PRECISION = 6;

/** 镜头适配时的最小半径，避免单点数据把镜头拉到贴地 */
const MIN_RADIUS = 500;

/** 经纬度转 Cesium 笛卡尔坐标 */
export function toCartesian(position: LngLat, height = 0): Cesium.Cartesian3 {
  return Cesium.Cartesian3.fromDegrees(position.lng, position.lat, height);
}

/** 笛卡尔坐标转经纬度，统一保留 6 位小数 */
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
 * 点在海面以外的天空时返回 null，调用方据此跳过本次操作。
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

/** 判断坐标是否在合法经纬度范围内 */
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

/** 计算一组坐标的中心点和包围半径，用于镜头适配 */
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

/** 叉积：判断点 c 在有向线段 ab 的哪一侧 */
function cross(a: LngLat, b: LngLat, c: LngLat): number {
  return (b.lng - a.lng) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lng - a.lng);
}

/** 两条线段是否真正交叉（端点相接不算） */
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
 * 检测多边形是否存在自相交。
 * 自相交多边形在 Cesium 里三角化会失败，表现为填充出现空洞，
 * 调用方据此关闭填充、只保留轮廓。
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
      // 相邻的边共享端点，不算相交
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
