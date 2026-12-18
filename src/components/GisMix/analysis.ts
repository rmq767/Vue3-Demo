/**
 * 空间分析纯函数（对应手册第七章 7.1 / 7.2 / 7.3）
 */

export interface GeoPoint {
  lon: number;
  lat: number;
}

const EARTH_RADIUS = 6371008.8;

/** 球面两点距离（Haversine，米） */
export function haversine(a: GeoPoint, b: GeoPoint): number {
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLon = (b.lon - a.lon) * toRad;
  const lat1 = a.lat * toRad;
  const lat2 = b.lat * toRad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(h));
}

/** 射线法：判断点是否在多边形环内 */
export function pointInRing(point: GeoPoint, ring: GeoPoint[]): boolean {
  if (ring.length < 3) return false;
  let count = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    // 射线从 point 向 +X（正东）方向，a、b 分居射线上下两侧才可能相交
    if (a.lat > point.lat !== b.lat > point.lat) {
      const xIntersect =
        a.lon + ((point.lat - a.lat) / (b.lat - a.lat)) * (b.lon - a.lon);
      if (xIntersect > point.lon) count++;
    }
  }
  return count % 2 === 1;
}

/** 折线长度（球面，米） */
export function measureLineMeters(positions: GeoPoint[]): number {
  if (positions.length < 2) return 0;
  let length = 0;
  for (let i = 0; i < positions.length - 1; i++) {
    length += haversine(positions[i], positions[i + 1]);
  }
  return length;
}

/** 多边形面积（鞋带公式，平方公里） */
export function measureRingAreaKm2(ring: GeoPoint[]): number {
  if (ring.length < 3) return 0;

  // 1. 求平均纬度，做等距圆柱投影到局部米制平面
  const meanLat = ring.reduce((sum, p) => sum + p.lat, 0) / ring.length;
  const cosMeanLat = Math.cos((meanLat * Math.PI) / 180);

  // 2. 经纬度 → 局部米制平面
  const x = ring.map((p) => p.lon * 111320 * cosMeanLat);
  const y = ring.map((p) => p.lat * 111320);

  // 3. 鞋带公式
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const next = (i + 1) % ring.length;
    sum += x[i] * y[next] - x[next] * y[i];
  }

  return Math.abs(sum / 2) / 1_000_000;
}
