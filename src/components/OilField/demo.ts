/**
 * 油田仿真的示例数据。
 *
 * 结构与绘制页产出的 MapFeature 完全一致，
 * 所以「载入示例」之后可以继续在绘制页追加要素。
 * 坐标取成都东南方向的一小片区域，和 GisStudio 默认视角同一带。
 */

import type { MapFeature } from "@/components/GisStudio/types";

/** 生成一份包含区块、管道和 3 口井的演示数据 */
export function createDemoFeatures(): MapFeature[] {
  return [
    {
      type: "polygon",
      name: "示例区块",
      positions: [
        { lng: 103.92, lat: 30.52 },
        { lng: 104.18, lat: 30.55 },
        { lng: 104.16, lat: 30.78 },
        { lng: 103.95, lat: 30.75 },
      ],
    },
    {
      type: "polyline",
      name: "集输干线",
      positions: [
        { lng: 103.97, lat: 30.6 },
        { lng: 104.04, lat: 30.63 },
        { lng: 104.1, lat: 30.68 },
      ],
    },
    {
      type: "point",
      name: "示例井 01",
      positions: [{ lng: 103.97, lat: 30.6 }],
    },
    {
      type: "point",
      name: "示例井 02",
      positions: [{ lng: 104.04, lat: 30.63 }],
    },
    {
      type: "point",
      name: "示例井 03",
      positions: [{ lng: 104.1, lat: 30.68 }],
    },
  ];
}
