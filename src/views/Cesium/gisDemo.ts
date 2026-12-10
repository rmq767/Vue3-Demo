import type { MapFeature } from "@/components/GisStudio";

/** 渲染页面的示例数据，与绘制页产出的结构一致 */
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
