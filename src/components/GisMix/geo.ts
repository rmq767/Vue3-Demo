import coordtransform from "coordtransform";
import type { GeoPoint } from "./analysis";

/** 场区中心（业务数据存 WGS84，显示到高德底图时再转 GCJ-02） */
export const ORIGIN_WGS84: GeoPoint = { lon: 103.9, lat: 31.05 };

const ORIGIN_LAT_RAD = (ORIGIN_WGS84.lat * Math.PI) / 180;
const M_PER_DEG_LON = 111320 * Math.cos(ORIGIN_LAT_RAD);
const M_PER_DEG_LAT = 110540;

/** 场区局部米制坐标（东、北，米）→ WGS84 经纬度 */
export function localToLonLat(east: number, north: number): GeoPoint {
  return {
    lon: ORIGIN_WGS84.lon + east / M_PER_DEG_LON,
    lat: ORIGIN_WGS84.lat + north / M_PER_DEG_LAT,
  };
}

/**
 * WGS84 数据坐标 → GCJ-02 显示坐标（对应手册 4.4）。
 * 高德底图是 GCJ-02，所有落到 Cesium / ENU 坐标系前的坐标都要先过这里。
 */
export function displayLonLat(point: GeoPoint): [number, number] {
  return coordtransform.wgs84togcj02(point.lon, point.lat);
}
