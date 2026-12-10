/** 经纬度坐标对象，用命名属性代替数组下标，避免 [0] / [1] 的可读性问题 */
export interface LngLat {
  lng: number;
  lat: number;
}

/** 支持的几何类型 */
export type GeometryType = "point" | "polyline" | "polygon";

/** 各几何类型的最少顶点数：绘制、解析校验、面板提示共用这一份 */
export const MIN_POSITIONS: Record<GeometryType, number> = {
  point: 1,
  polyline: 2,
  polygon: 3,
};

/**
 * 绘制与渲染共用的要素结构。
 * 绘制产出和渲染输入保持同一份结构，数据可以直接来回传递。
 */
export interface MapFeature {
  type: GeometryType;
  /** 要素名称，显示在地图标签上 */
  name?: string;
  positions: LngLat[];
}

/** 底图类型 */
export type BasemapKind = "satellite" | "street";

/** 缩放方向 */
export type ZoomDirection = "in" | "out";
