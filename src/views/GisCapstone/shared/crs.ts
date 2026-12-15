/**
 * 坐标系工具（你要补：核心 1）
 *
 * 记住一句话：**数据只存一种坐标（WGS84），显示时再按底图转换**。
 * 如果每条数据各存各的坐标系，后面图层叠加、空间分析、三维建模会到处埋雷。
 *
 * ============ 已给出 ============
 *   - 依赖导入、地球半径 EARTH_RADIUS_M
 *   - isValidLonLat：经纬度范围校验
 *   - formatLonLat：格式化输出
 *
 * ============ 你要补 ============
 *   核心 1-1：toWgs84      外部坐标 → WGS84（入库前统一调用）
 *   核心 1-2：fromWgs84    WGS84 → 指定坐标系（显示 / 偏移对照用）
 *   核心 1-3：offsetMeters 两点球面距离（米），算「偏了几百米」
 *
 * ============ 验收标准 ============
 *   实现后把 crs.test.ts 里的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared
 *   全部用例通过即可：
 *   - 同一位置 WGS84 与 GCJ-02 往返误差 < 5 m；
 *   - BD-09 往返误差 < 10 m；
 *   - 103.93, 31.045 处 WGS84 与 GCJ-02 相距在几百米量级。
 */
import {
  bd09togcj02,
  gcj02tobd09,
  gcj02towgs84,
  wgs84togcj02,
} from "coordtransform";
import type { CrsCode, LonLat } from "./types";

const EARTH_RADIUS_M = 6371008.8;

/**
 * TODO 核心 1-1：外部坐标 → WGS84（入库前统一调用）
 *
 * 步骤：
 *   1. crs === "wgs84"：原样返回 { lon, lat }；
 *   2. crs === "gcj02"：调用 gcj02towgs84(lon, lat)，把返回的 [经度, 纬度] 组装成 LonLat；
 *   3. crs === "bd09"：coordtransform 没有「BD-09 直转 WGS84」的函数，要分两步：
 *      bd09togcj02(lon, lat) → 得到 GCJ-02 → 再调用 gcj02towgs84 → 得到 WGS84。
 *
 * 常见坑：
 *   - coordtransform 返回的是元组 [经度, 纬度]，不是对象，别把经纬度写反；
 *   - 不要直接在原对象上修改，统一返回新对象。
 */
export function toWgs84(lon: number, lat: number, crs: CrsCode): LonLat {
  // TODO: 按上面的步骤实现。现在先原样返回，页面不会报错，但纠偏不会生效。
  if (crs === "wgs84") return { lon, lat };
  if (crs === "gcj02")
    return { lon: gcj02towgs84(lon, lat)[0], lat: gcj02towgs84(lon, lat)[1] };
  if (crs === "bd09") {
    const gcj02 = bd09togcj02(lon, lat);
    const wgs84 = gcj02towgs84(gcj02[0], gcj02[1]);
    return { lon: wgs84[0], lat: wgs84[1] };
  }
  return { lon, lat };
}

/**
 * TODO 核心 1-2：WGS84 → 指定坐标系（显示 / 偏移对照用）
 *
 * 步骤：
 *   1. crs === "wgs84"：原样返回；
 *   2. crs === "gcj02"：调用 wgs84togcj02(lon, lat)；
 *   3. crs === "bd09"：先 wgs84togcj02 得到 GCJ-02，再 gcj02tobd09 转成 BD-09。
 *
 * 用途：
 *   阶段 1 的「GCJ-02 偏移对照」会把 WGS84 井位按 GCJ-02 再算一遍，
 *   用来示意「没纠偏就直接落图会偏几百米」。
 */
export function fromWgs84(lon: number, lat: number, crs: CrsCode): LonLat {
  // TODO: 按上面的步骤实现。现在先原样返回，偏移对照会重合。
  if (crs === "wgs84") {
    return { lon, lat };
  }
  if (crs === "gcj02") {
    return { lon: wgs84togcj02(lon, lat)[0], lat: wgs84togcj02(lon, lat)[1] };
  }
  if (crs === "bd09") {
    const gcj02 = wgs84togcj02(lon, lat);
    const bd09 = gcj02tobd09(gcj02[0], gcj02[1]);
    return { lon: bd09[0], lat: bd09[1] };
  }
  return { lon, lat };
}

function toRad(deg: number): number {
  return deg * (Math.PI / 180);
}

/**
 * TODO 核心 1-3：两点球面距离（米）
 *
 * 用 Haversine 公式（把地球近似成球体，足够算几百米的偏移）：
 *   dLat = toRad(b.lat - a.lat)
 *   dLon = toRad(b.lon - a.lon)
 *   lat1 = toRad(a.lat)，lat2 = toRad(b.lat)
 *   h = sin²(dLat/2) + cos(lat1) · cos(lat2) · sin²(dLon/2)
 *   distance = 2 · EARTH_RADIUS_M · asin(√h)   // asin 前先 Math.min(1, √h) 防浮点越界
 *
 * 常见坑：
 *   - 经纬度差是「度」，必须转弧度（° × Math.PI / 180）再进三角函数；
 *   - 纬度越高，相同经度差对应的地面距离越小，所以公式里要乘两个 cos(lat)；
 *   - 返回单位是米，检查器里再决定显示 m 还是 km。
 */
export function offsetMeters(a: LonLat, b: LonLat): number {
  // TODO: 按上面的步骤实现。现在返回 0，检查器会显示「0 m」。
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.pow(Math.sin(dLat / 2), 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.pow(Math.sin(dLon / 2), 2);
  const distance =
    2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
  return distance;
}

/** 已给出：经纬度是否在合法范围（同时挡住 NaN / 字符串等脏数据） */
export function isValidLonLat(lon: number, lat: number): boolean {
  return (
    Number.isFinite(lon) &&
    Number.isFinite(lat) &&
    lon >= -180 &&
    lon <= 180 &&
    lat >= -90 &&
    lat <= 90
  );
}

/** 已给出：格式化经纬度，供检查器与状态栏展示 */
export function formatLonLat(pos: LonLat, digits = 5): string {
  return `${pos.lon.toFixed(digits)}°E, ${pos.lat.toFixed(digits)}°N`;
}

