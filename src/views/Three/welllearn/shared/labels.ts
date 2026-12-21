/**
 * 已给出：教学版的关键点标注与排布偏移
 *
 * 标注数值尽量走你实现的 sampleMetric / PROFILE_POINTS：
 *   - 井口、油管底、计算终点 → sampleMetric(tab, md)
 *   - 螺杆泵出口 / 入口 → 演示数据里的两个同 MD 相邻点
 * 这样你在页面上切换页签，标注会跟着你实现的函数一起更新。
 */
import {
  BOTTOM_MD,
  PUMP_MD,
  TUBING_BOTTOM_MD,
} from "./trajectory";
import {
  PROFILE_MAX_MD,
  PUMP_INLET_IDX,
  PUMP_OUTLET_IDX,
  PROFILE_POINTS,
  formatMd,
  formatPressure,
  formatTemperature,
  sampleMetric,
  type TabKey,
} from "./profile";

export type LabelKey =
  | "wellhead"
  | "pump"
  | "tubingBottom"
  | "profileEnd"
  | "wellBottom"
  | "casingShoe";

export type ViewPreset = "iso" | "front" | "side" | "top";

export interface LabelRow {
  label?: string;
  value: string;
}

export interface LearnLabel {
  key: LabelKey;
  title: string;
  rows: LabelRow[];
  md: number;
  accent: string;
}

export interface LabelOffset {
  dx: number;
  dy: number;
  side: "left" | "right";
}

export const VIEW_PRESETS: { key: ViewPreset; label: string }[] = [
  { key: "iso", label: "三维" },
  { key: "front", label: "正视" },
  { key: "side", label: "侧视" },
  { key: "top", label: "俯视" },
];

export const LABEL_OFFSETS_3D: Record<
  ViewPreset,
  Record<LabelKey, LabelOffset>
> = {
  iso: {
    wellhead: { dx: 42, dy: -6, side: "right" },
    pump: { dx: -42, dy: -8, side: "left" },
    tubingBottom: { dx: -42, dy: 66, side: "left" },
    profileEnd: { dx: -18, dy: -72, side: "left" },
    wellBottom: { dx: 46, dy: -32, side: "right" },
    casingShoe: { dx: 46, dy: 62, side: "right" },
  },
  front: {
    wellhead: { dx: 42, dy: -8, side: "right" },
    pump: { dx: -42, dy: -6, side: "left" },
    tubingBottom: { dx: -42, dy: 66, side: "left" },
    profileEnd: { dx: -18, dy: -72, side: "left" },
    wellBottom: { dx: 46, dy: -46, side: "right" },
    casingShoe: { dx: -36, dy: 34, side: "left" },
  },
  side: {
    wellhead: { dx: 46, dy: -8, side: "right" },
    pump: { dx: -46, dy: -34, side: "left" },
    tubingBottom: { dx: -46, dy: 66, side: "left" },
    profileEnd: { dx: 40, dy: -66, side: "right" },
    wellBottom: { dx: 40, dy: 14, side: "right" },
    casingShoe: { dx: 40, dy: 74, side: "right" },
  },
  top: {
    wellhead: { dx: 4, dy: -96, side: "right" },
    pump: { dx: 14, dy: 80, side: "right" },
    tubingBottom: { dx: -14, dy: -40, side: "left" },
    profileEnd: { dx: -6, dy: -58, side: "right" },
    wellBottom: { dx: 12, dy: 54, side: "right" },
    casingShoe: { dx: -12, dy: 112, side: "right" },
  },
};

export const LABEL_OFFSETS_2D: Record<LabelKey, LabelOffset> = {
  wellhead: { dx: 46, dy: -2, side: "right" },
  pump: { dx: -34, dy: -14, side: "left" },
  tubingBottom: { dx: -30, dy: 66, side: "left" },
  profileEnd: { dx: 14, dy: -64, side: "right" },
  wellBottom: { dx: 40, dy: -42, side: "right" },
  casingShoe: { dx: 40, dy: 46, side: "right" },
};

export function buildLearnLabels(tab: TabKey): LearnLabel[] {
  const fmt = tab === "pressure" ? formatPressure : formatTemperature;
  const valueText = (md: number): string => {
    const value = sampleMetric(tab, md);
    return value == null ? "—" : fmt(value);
  };
  const pumpKey = tab === "pressure" ? "pressureMPa" : "temperatureC";
  const outlet = fmt(PROFILE_POINTS[PUMP_OUTLET_IDX][pumpKey]);
  const inlet = fmt(PROFILE_POINTS[PUMP_INLET_IDX][pumpKey]);
  const endTitle = tab === "pressure" ? "压力计算终点" : "温度计算终点";

  return [
    {
      key: "wellhead",
      title: "井口",
      rows: [{ value: valueText(0) }],
      md: 0,
      accent: "#3c6e9e",
    },
    {
      key: "pump",
      title: "螺杆泵",
      rows: [
        { label: "出口", value: outlet },
        { label: "入口", value: inlet },
      ],
      md: PUMP_MD,
      accent: "#e07f1a",
    },
    {
      key: "tubingBottom",
      title: "油管底",
      rows: [{ value: valueText(TUBING_BOTTOM_MD) }],
      md: TUBING_BOTTOM_MD,
      accent: "#4a6784",
    },
    {
      key: "profileEnd",
      title: endTitle,
      rows: [
        { value: `MD ${formatMd(PROFILE_MAX_MD)} m` },
        { value: valueText(PROFILE_MAX_MD) },
      ],
      md: PROFILE_MAX_MD,
      accent: "#c0392b",
    },
    {
      key: "wellBottom",
      title: "井底",
      rows: [{ value: `MD ${formatMd(BOTTOM_MD)} m` }],
      md: BOTTOM_MD,
      accent: "#4a6784",
    },
    {
      key: "casingShoe",
      title: "套管鞋",
      rows: [{ value: `MD ${formatMd(BOTTOM_MD)} m` }],
      md: BOTTOM_MD,
      accent: "#4a6784",
    },
  ];
}
