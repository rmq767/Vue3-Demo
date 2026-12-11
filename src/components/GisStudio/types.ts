/**
 * GisStudio 的公共类型定义。
 *
 * 这些类型同时被「绘制」「渲染」「解析」三个环节引用，
 * 是模块之间唯一的数据契约，改动会同时影响数据的产出方和消费方。
 * 因此这里只放纯数据结构，不依赖 Cesium，保证可以在任何环境下被引用。
 */

/**
 * 经纬度坐标对象。
 * 用命名属性代替数组下标，避免出现 position[0] / position[1] 这种
 * 看不出含义的写法——绘制、渲染、解析三处都要读坐标，可读性很重要。
 */
export interface LngLat {
  /** 经度，单位度，范围 [-180, 180] */
  lng: number;
  /** 纬度，单位度，范围 [-90, 90] */
  lat: number;
}

/**
 * 支持的几何类型。
 *
 * - `point`    ：单点，只需要 1 个坐标
 * - `polyline` ：折线，至少 2 个坐标，按顺序首尾相连
 * - `polygon`  ：多边形，至少 3 个坐标，渲染时自动把最后一个点连回第一个点
 */
export type GeometryType = "point" | "polyline" | "polygon";

/**
 * 各几何类型的最少坐标数。
 *
 * 这份常量被三个地方复用，避免三处各写一份数字导致校验口径不一致：
 * 1. 绘制会话判断「能否结束绘制」；
 * 2. JSON 解析校验「这个要素是否合法」；
 * 3. 页面按钮的禁用状态与错误提示文案。
 */
export const MIN_POSITIONS: Record<GeometryType, number> = {
  point: 1,
  polyline: 2,
  polygon: 3,
};

/**
 * 绘制与渲染共用的要素结构。
 *
 * 设计要点：绘制页产出的 JSON 和渲染页接受的 JSON 是同一份结构，
 * 所以「画完复制 JSON → 粘贴到渲染页」不需要做任何字段转换。
 */
export interface MapFeature {
  /** 几何类型，渲染时按此分派到对应的绘制函数 */
  type: GeometryType;
  /** 要素名称，会显示在地图标签上；不传或为空字符串时不显示标签 */
  name?: string;
  /** 顶点坐标集合，数组顺序即绘制顺序，决定折线走向和多边形顶点环绕方向 */
  positions: LngLat[];
}

/** 底图类型：卫星影像，或矢量路网 */
export type BasemapKind = "satellite" | "street";

/** 缩放方向：in 放大，out 缩小 */
export type ZoomDirection = "in" | "out";
