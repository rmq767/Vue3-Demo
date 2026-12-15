/**
 * GisCapstone 阶段 1（空间数据接入）的统一数据模型
 *
 * 生产项目里最怕「每接一个数据源就长出一套自己的字段」。
 * 所以所有数据进来之后，都先统一成下面这一个 MapFeature：
 *   - 几何统一成经纬度（WGS84）；
 *   - 属性统一成扁平键值；
 *   - 再带上数据血缘（sourceId / sourceCrs），方便追溯。
 */

/** 支持的坐标系（项目里最常见三种） */
export type CrsCode = "wgs84" | "gcj02" | "bd09";

/** 图层键：一个图层 = 一组同一语义的要素 */
export type LayerKey = "boundary" | "wells" | "stations" | "pipelines" | "imported";

/** 要素类型：决定渲染符号与检查器里的标签 */
export type FeatureKind =
  | "well"
  | "station"
  | "pipeline"
  | "boundary"
  | "imported";

export interface LonLat {
  lon: number;
  lat: number;
}

export interface GeometryPoint {
  type: "point";
  position: LonLat;
}

export interface GeometryPolyline {
  type: "polyline";
  positions: LonLat[];
}

export interface GeometryPolygon {
  type: "polygon";
  /** rings[0] 是外环，其余是洞；每个环首尾点可重复 */
  rings: LonLat[][];
}

export type FeatureGeometry =
  | GeometryPoint
  | GeometryPolyline
  | GeometryPolygon;

export type AttributeValue = string | number | boolean | null;

/** 统一后的要素（所有几何坐标已是 WGS84） */
export interface MapFeature {
  id: string;
  kind: FeatureKind;
  layer: LayerKey;
  name: string;
  geometry: FeatureGeometry;
  /** 数据来源标识，用于数据血缘追溯 */
  sourceId: string;
  sourceName: string;
  /** 入库前该数据使用的坐标系 */
  sourceCrs: CrsCode;
  /** 代表点（WGS84）：点位本身 / 线首点 / 面外环首点，用于定位与检查器 */
  lon: number;
  lat: number;
  /** 入库前的原始坐标（仅点要素保留），用于对比 offset */
  rawLonLat?: LonLat;
  /** 要素属性（扁平键值，展示顺序按插入顺序） */
  attributes: Record<string, AttributeValue>;
}

/** 数据质量问题（校验不通过、无法解析等） */
export interface DataIssue {
  sourceId: string;
  level: "error" | "warning";
  code:
    | "INVALID_COORDINATE"
    | "UNSUPPORTED_GEOMETRY"
    | "DUPLICATE_ID"
    | "EMPTY_FEATURE"
    | "INVALID_JSON";
  message: string;
  /** 原始要素的定位信息（id / 序号） */
  ref?: string;
}

/** 数据源摘要，展示在「数据接入」列表里 */
export interface SourceSummary {
  id: string;
  name: string;
  /** 比如「结构化点表」「GeoJSON 文件」 */
  format: string;
  crs: CrsCode;
  layer: LayerKey;
  /** 原始记录条数（拆分多面后会大于要素数） */
  rawCount: number;
  /** 归一化后的要素条数 */
  count: number;
}

/** 质量报告：左面板顶部与导入结果共用 */
export interface QualityReport {
  /** 原始记录总数 */
  total: number;
  /** 通过校验并生成要素的数量 */
  valid: number;
  /** 按要素类型统计 */
  byKind: Record<FeatureKind, number>;
  errors: number;
  warnings: number;
  issues: DataIssue[];
}

export const EMPTY_BY_KIND: Record<FeatureKind, number> = {
  well: 0,
  station: 0,
  pipeline: 0,
  boundary: 0,
  imported: 0,
};

export const KIND_LABELS: Record<FeatureKind, string> = {
  well: "井位",
  station: "站场",
  pipeline: "管线",
  boundary: "行政区划",
  imported: "导入要素",
};

export const CRS_LABELS: Record<CrsCode, string> = {
  wgs84: "WGS84 / CGCS2000",
  gcj02: "GCJ-02（高德）",
  bd09: "BD-09（百度）",
};

export const CRS_SHORT_LABELS: Record<CrsCode, string> = {
  wgs84: "WGS84",
  gcj02: "GCJ-02",
  bd09: "BD-09",
};

/** 图层元信息：渲染顺序、标题、配色与说明 */
export interface LayerMeta {
  key: LayerKey;
  label: string;
  hint: string;
  color: string;
}

/** 导入结果提示（左面板用） */
export interface ImportMessage {
  tone: "ok" | "error" | "warn";
  text: string;
}

export const LAYER_METAS: LayerMeta[] = [
  {
    key: "boundary",
    label: "行政区划",
    hint: "GeoJSON · 面要素",
    color: "#5FA8C9",
  },
  {
    key: "wells",
    label: "井位",
    hint: "结构化点表 · WGS84",
    color: "#63B98A",
  },
  {
    key: "stations",
    label: "站场",
    hint: "POI · GCJ-02 纠偏",
    color: "#D6A24C",
  },
  {
    key: "pipelines",
    label: "集输管网",
    hint: "端点关联 · 折线",
    color: "#7FA6C8",
  },
  {
    key: "imported",
    label: "导入图层",
    hint: "GeoJSON 文件",
    color: "#C4B5FD",
  },
];
