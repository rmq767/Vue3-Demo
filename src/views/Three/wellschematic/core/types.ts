/**
 * 井身结构示意 · 数据类型定义
 */

export type TabKey = "structure" | "pressure" | "temperature";
export type ViewPreset = "iso" | "front" | "side" | "top";
export type MetricKey = "pressureMPa" | "temperatureC";
export type LabelKey =
  | "wellhead"
  | "pump"
  | "tubingBottom"
  | "profileEnd"
  | "wellBottom"
  | "casingShoe";
export type ColorScaleMode = "fixed" | "auto";

export interface DatasetMeta {
  wellName: string;
  block: string;
  condition: string;
  depthDatum: string;
  source: string;
  updatedAt: string;
  modelVersion: string;
  isDemo: boolean;
  notes: string[];
}

/** 测斜点：inc 0 = 垂直向下，azi 0 = +x 方向 */
export interface SurveyPoint {
  md: number;
  inc: number;
  azi: number;
}

export interface CasingSection {
  name: string;
  /** 本开次钻头直径（mm），用于绘制井眼轮廓 */
  bitMm: number;
  odMm: number;
  shoeMd: number;
  cementTopMd: number;
  color: string;
}

export interface TubingSpec {
  odMm: number;
  bottomMd: number;
  /** 筛管顶深（筛管段 screenTopMd → bottomMd，位于泵下尾管底部） */
  screenTopMd: number;
  color: string;
}

export interface PumpSpec {
  name: string;
  md: number;
  color: string;
}

export interface ProfilePointInput {
  md: number;
  pressureMPa: number | null;
  temperatureC: number | null;
}

export interface ColorScale {
  mode: ColorScaleMode;
  pressureMPa: [number, number];
  temperatureC: [number, number];
}

export interface WellDataset {
  meta: DatasetMeta;
  survey: SurveyPoint[];
  /** 人工井底 MD */
  totalDepthMd: number;
  /** 外层 → 内层 */
  casings: CasingSection[];
  tubing: TubingSpec;
  pump: PumpSpec;
  /** 按 MD 升序；泵出口 / 入口为同 MD 相邻两条（出口在前） */
  profile: ProfilePointInput[];
  colorScale: ColorScale;
}

export interface TrajectoryPoint {
  md: number;
  tvd: number;
  x: number;
  z: number;
  dis: number;
}

export interface Trajectory {
  points: TrajectoryPoint[];
  step: number;
  maxMd: number;
}

export interface ProfilePoint extends TrajectoryPoint {
  pressureMPa: number | null;
  temperatureC: number | null;
}

export interface ValuePoint {
  md: number;
  value: number;
}

export interface DatasetIssue {
  level: "warn" | "error";
  field: string;
  message: string;
}

export interface WellContext {
  dataset: WellDataset;
  issues: DatasetIssue[];
  traj: Trajectory;
  /** 有效井底 = min(totalDepthMd, 轨迹 maxMd) */
  bottomMd: number;
  profile: ProfilePoint[];
  validPoints: Record<MetricKey, ValuePoint[]>;
  ranges: Record<MetricKey, { min: number; max: number } | null>;
}

export interface MetricDomain {
  metric: MetricKey;
  min: number;
  max: number;
  mode: ColorScaleMode;
}

export interface AnnotationRow {
  label?: string;
  value: string;
}

export interface Annotation {
  key: LabelKey;
  title: string;
  rows: AnnotationRow[];
  /** 引线指向的测深 MD */
  md: number;
  accent: string;
}

export interface LegendInfo {
  visible: boolean;
  empty: boolean;
  title: string;
  minLabel: string;
  maxLabel: string;
  unit: string;
  gradient: string;
  note: string;
  scaleMode: ColorScaleMode;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}
