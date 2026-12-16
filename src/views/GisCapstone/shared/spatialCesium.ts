/**
 * 阶段 4 · 空间分析：Cesium 屏幕交互 → 经纬度查询框
 *
 * 纯算法在 shared/spatial.ts（可用 vitest 验收）；
 * 本文件负责把「鼠标在 Cesium 画布上拖出的屏幕矩形」换算成经纬度 BBox，
 * 再交给你的 queryBBox 做空间索引查询。
 */
import * as Cesium from "cesium";
import type { BBox } from "./spatial";

/**
 * =====================================================================
 * TODO 核心 4-6：Cesium 屏幕矩形 → 经纬度 BBox
 * =====================================================================
 *
 * 输入：
 *   viewer —— 真实 Cesium.Viewer
 *   start  —— 拖拽起点（屏幕像素坐标 Cesium.Cartesian2）
 *   end    —— 拖拽终点
 * 返回：BBox | null（任一点打到了天空就返回 null）
 *
 * 步骤：
 *   1. 写一个局部小函数 pickLonLat(screenPos: Cesium.Cartesian2)：
 *        - 从相机穿过屏幕点发出一条射线：
 *            const ray = viewer.camera.getPickRay(screenPos);
 *            if (!ray) return null;
 *        - 求射线与地球表面的交点（能适配地形；无地形时也可用 ellipsoid）：
 *            const cartesian = viewer.scene.globe.pick(ray, viewer.scene);
 *            （或者：viewer.camera.pickEllipsoid(screenPos, viewer.scene.globe.ellipsoid)）
 *            if (!cartesian) return null;
 *        - 笛卡尔坐标 → 经纬度：
 *            const carto = Cesium.Cartographic.fromCartesian(cartesian);
 *            return {
 *              lon: Cesium.Math.toDegrees(carto.longitude),
 *              lat: Cesium.Math.toDegrees(carto.latitude),
 *            };
 *   2. 对 start、end 各调用一次 pickLonLat，任一返回 null 就整体返回 null；
 *   3. 把两个经纬度合成 BBox（拖拽方向任意，必须比较出 min/max）：
 *        minLon = Math.min(a.lon, b.lon)
 *        maxLon = Math.max(a.lon, b.lon)
 *        minLat = Math.min(a.lat, b.lat)
 *        maxLat = Math.max(a.lat, b.lat)
 *   4. 返回 { minLon, minLat, maxLon, maxLat }。
 *
 * 常见坑：
 *   - 屏幕坐标原点在左上角，y 向下；Cesium 已经按画布尺寸处理好了 NDC，不用手动翻转；
 *   - 拖到天空（地平线以上）时 pick 返回 undefined，不要硬算，直接返回 null；
 *   - 用户可能从右下往左上拖，所以不能用「start = min、end = max」想当然；
 *   - 这里得到的是地理坐标（度），后面的网格索引查询仍然用同一套经纬度。
 *
 * 页面验收：
 *   1. 实现后回到 C04 页面，在 Cesium 地球上按住鼠标拖一个矩形；
 *   2. 页面「查询范围」数值随拖拽更新，查询矩形与命中点同步刷新；
 *   3. 在天空区域拖拽时提示返回 null、保持原查询范围不变。
 * =====================================================================
 */
export function screenRectToBBox(
  viewer: Cesium.Viewer,
  start: Cesium.Cartesian2,
  end: Cesium.Cartesian2,
): BBox | null {
  // TODO: 按上面的步骤实现。现在先返回 null，拖拽框选会提示「待实现」。
  void viewer;
  void start;
  void end;
  return null;
}
