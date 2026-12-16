/**
 * 阶段 3 · 三维渲染管线：地理坐标 ↔ 局部 ENU 坐标 ↔ 相机取景
 *
 * 为什么需要这一层？
 *   Cesium 用地球坐标系（经纬度 / ECEF），Three 用局部右手坐标系（米）。
 *   双引擎同步的本质就是：
 *     经纬度 → ECEF（地心直角坐标）→ ENU（东-北-天局部坐标，以某个原点为 0,0,0）
 *   Three 只画 ENU 局部场景，Cesium 负责地球与相机，两者通过这个换算对齐。
 *
 * ============ 已给出 ============
 *   - WGS84 椭球常量（长半轴、扁率、第一偏心率平方）
 *   - 类型：EcefPoint / EnuOffset / GeoPoint
 *   - wgs84ToEnu：把「原点 + 目标经纬度」串起来的便捷函数（内部调用你要补的两个核心）
 *
 * ============ 你要补 ============
 *   核心 3-1：wgs84ToEcef       经纬度 + 高程 → ECEF（地心直角坐标，米）
 *   核心 3-2：ecefToEnu         ECEF → 以 origin 为原点的 ENU 偏移（米）
 *   核心 3-3：fitCameraDistance 按球半径与视场角算相机距离（模型取景）
 *
 * ============ 验收 ============
 *   实现后把 enu.test.ts 里的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared/enu.test.ts
 */
import type { LonLat } from "./types";

/** WGS84 椭球长半轴（米） */
export const WGS84_A = 6378137;
/** WGS84 扁率 */
export const WGS84_F = 1 / 298.257223563;
/** 第一偏心率平方 e² = f(2 - f)，算卯酉圈曲率半径时用 */
export const WGS84_E2 = WGS84_F * (2 - WGS84_F);

export interface EcefPoint {
  x: number;
  y: number;
  z: number;
}

export interface EnuOffset {
  /** 东向，米 */
  east: number;
  /** 北向，米 */
  north: number;
  /** 天向（向上），米 */
  up: number;
}

export interface GeoPoint extends LonLat {
  /** 高程，米，默认 0 */
  height?: number;
}

const DEG2RAD = Math.PI / 180;

/**
 * TODO 核心 3-1：经纬度 + 高程 → ECEF 地心直角坐标（米）
 *
 * 公式（φ = 纬度弧度，λ = 经度弧度，h = 高程米）：
 *   N = WGS84_A / sqrt(1 - WGS84_E2 * sin²φ)     // 卯酉圈曲率半径
 *   x = (N + h) * cosφ * cosλ
 *   y = (N + h) * cosφ * sinλ
 *   z = (N * (1 - WGS84_E2) + h) * sinφ
 *
 * 步骤：
 *   1. 先把经纬度从「度」转「弧度」（乘 DEG2RAD）；
 *   2. 算 sinφ / cosφ / sinλ / cosλ 与 N；
 *   3. 按公式返回 { x, y, z }（单位米，地心为原点）。
 *
 * 常见坑：
 *   - JS 的 Math.sin/cos 只认弧度，直接传 31.045 会得到完全错误的结果；
 *   - 高程为 0 时也不能省略 N 项，否则赤道与极点会有几公里误差；
 *   - 验收：wgs84ToEcef(0, 0, 0) ≈ (6378137, 0, 0)；
 *     wgs84ToEcef(0, 90, 0) 的 z ≈ 6356752（即短半轴 b = a(1 - f)）。
 */
export function wgs84ToEcef(lon: number, lat: number, height = 0): EcefPoint {
  // TODO: 按上面的步骤实现。现在先返回 (0,0,0)，页面上的 ECEF 与 ENU 都会是 0。
  const φ = lat * DEG2RAD;
  const λ = lon * DEG2RAD;
  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * Math.sin(φ) ** 2);
  const x = (N + height) * Math.cos(φ) * Math.cos(λ);
  const y = (N + height) * Math.cos(φ) * Math.sin(λ);
  const z = (N * (1 - WGS84_E2) + height) * Math.sin(φ);
  return { x, y, z };
}

/**
 * TODO 核心 3-2：ECEF → 以 origin 为原点的 ENU 局部坐标（东-北-天，米）
 *
 * 思路分两步：
 *   1. 把原点经纬度用 wgs84ToEcef 转成 ECEF（原点高程取 origin.height ?? 0）；
 *   2. 先求差值（目标 - 原点），再乘旋转矩阵投影到东/北/天三个方向：
 *
 *      dx = target.x - originEcef.x
 *      dy = target.y - originEcef.y
 *      dz = target.z - originEcef.z
 *
 *      east  = -sinλ * dx + cosλ * dy
 *      north = -sinφ * cosλ * dx - sinφ * sinλ * dy + cosφ * dz
 *      up    =  cosφ * cosλ * dx + cosφ * sinλ * dy + sinφ * dz
 *
 *   （φ、λ 都是「原点」的纬度和经度，弧度）
 *
 * 常见坑：
 *   - sin/cos 用的是原点的纬度、经度，不是目标的；
 *   - East 分量不含 dz（东西方向与高度轴无关）；
 *   - 验收：同一个点相对自己是 (0,0,0)；
 *     纬度 +0.001° 的点 north 约 111 米、east 约 0；
 *     经度 +0.001° 的点 east 约 95 米（纬度 31° 附近要乘 cosφ）。
 */
export function ecefToEnu(origin: GeoPoint, target: EcefPoint): EnuOffset {
  // TODO: 按上面的步骤实现。现在先返回 0，说明相对原点的偏移还没算出来。
  void origin;
  void target;
  const φ = origin.lat * DEG2RAD;
  const λ = origin.lon * DEG2RAD;
  const originEcef = wgs84ToEcef(origin.lon, origin.lat, origin.height ?? 0);
  const dx = target.x - originEcef.x;
  const dy = target.y - originEcef.y;
  const dz = target.z - originEcef.z;
  const east = -Math.sin(λ) * dx + Math.cos(λ) * dy;
  const north =
    -Math.sin(φ) * Math.cos(λ) * dx -
    Math.sin(φ) * Math.sin(λ) * dy +
    Math.cos(φ) * dz;
  const up =
    Math.cos(φ) * Math.cos(λ) * dx +
    Math.cos(φ) * Math.sin(λ) * dy +
    Math.sin(φ) * dz;
  return { east, north, up };
}

/** 已给出：经纬度 + 高程 → 以 origin 为原点的 ENU 偏移（内部调用核心 3-1 / 3-2） */
export function wgs84ToEnu(origin: GeoPoint, target: GeoPoint): EnuOffset {
  const targetEcef = wgs84ToEcef(target.lon, target.lat, target.height ?? 0);
  return ecefToEnu(origin, targetEcef);
}

/**
 * TODO 核心 3-3：按球半径与视场角计算相机距离（模型一键取景）
 *
 * 当相机看向一个半径 radius 的球，希望球刚好装进视锥里时：
 *   视场角 fovDeg 是「垂直视场角」，半角 θ = fovDeg / 2
 *   相机到球心的最小距离 d = radius / sin(θ)
 *   再乘一个留白系数 margin（默认 1.25，避免球贴边）
 *
 * 步骤：
 *   1. 把 fovDeg 转弧度并取一半；
 *   2. 算出 d = radius / sin(半角)；
 *   3. 返回 d * margin。
 *
 * 常见坑：
 *   - 是除以 sin，不是 tan：tan 算的是「平面上的半宽」，而取景要对准球体边缘切线；
 *   - fov 是角度（如 45°），要先转弧度；
 *   - 验收：radius=2、fovDeg=45、margin=1.25 时结果约 6.53；
 *     margin 越大距离越远；radius 越大距离越远。
 */
export function fitCameraDistance(
  radius: number,
  fovDeg: number,
  margin = 1.25,
): number {
  // TODO: 按上面的步骤实现。现在返回占位值 radius * 4，页面上的三维视口仍可操作。
  const θ = (fovDeg * DEG2RAD) / 2;
  const d = radius / Math.sin(θ);
  return d * margin;
}

