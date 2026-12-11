import type { MapFeature } from "@/components/GisStudio";

/**
 * 渲染页的示例数据。
 *
 * 结构与绘制页产出的 JSON 完全一致（MapFeature），
 * 所以可以直接把绘制页「复制 JSON」的结果替换到这里来渲染。
 * 坐标取自成都周边，与地图初始视角同一区域。
 */
export const DEMO_FEATURES: MapFeature[] = [
  {
    type: "polygon",
    name: "示例面",
    positions: [
      { lng: 103.49, lat: 31.24 },
      { lng: 103.15, lat: 30.48 },
      { lng: 103.9, lat: 30.33 },
      { lng: 104.17, lat: 30.75 },
    ],
  },
  {
    type: "polyline",
    name: "示例线",
    positions: [
      { lng: 103.53, lat: 31.02 },
      { lng: 103.57, lat: 31.03 },
      { lng: 103.61, lat: 31.0 },
      { lng: 103.64, lat: 30.95 },
    ],
  },
  {
    type: "point",
    name: "示例点",
    positions: [{ lng: 104.07, lat: 30.63 }],
  },
];
