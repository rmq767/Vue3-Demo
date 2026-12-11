/**
 * 油田仿真的图层与文案配置。
 *
 * 页面左栏的图层列表、要素列表的颜色和名称都从这里取，
 * 场景层只负责按这些配置把要素画出来。
 */

import type { GeometryType, MapFeature } from "@/components/GisStudio/types";
import type { SimLayer } from "./types";

/** 要素类型对应的主色，页面列表圆点与地图上的区块/管道保持同一套色板 */
export const FEATURE_TYPE_COLOR: Record<GeometryType, string> = {
  point: "#00e5ff",
  polyline: "#e05a4f",
  polygon: "#f0b429",
};

/** 要素类型在中英文界面里的短标签 */
export const FEATURE_TYPE_LABEL: Record<GeometryType, string> = {
  point: "井",
  polyline: "管道",
  polygon: "区块",
};

/** 左栏图层列表的展示配置 */
export const SIM_LAYERS: Array<{
  key: SimLayer;
  label: string;
  color: string;
  hint: string;
}> = [
  {
    key: "well",
    label: "井场",
    color: FEATURE_TYPE_COLOR.point,
    hint: "点要素 → 井场场坪 + 抽油机",
  },
  {
    key: "pipeline",
    label: "集输管道",
    color: FEATURE_TYPE_COLOR.polyline,
    hint: "线要素 → 连续集输管体",
  },
  {
    key: "block",
    label: "区块范围",
    color: FEATURE_TYPE_COLOR.polygon,
    hint: "面要素 → 3D 区块体块",
  },
];

/** 要素展示名：优先用绘制时填写的名称，没有名称时按类型和序号兜底 */
export function featureDisplayName(feature: MapFeature, index: number): string {
  const name = feature.name?.trim();
  if (name) {
    return name;
  }
  return `${FEATURE_TYPE_LABEL[feature.type]} ${String(index + 1).padStart(2, "0")}`;
}
