/**
 * 井身结构示意 · 演示数据与派生逻辑
 * 数据全部为演示用假数据（非真实工区）。
 * 轨迹按现场测斜表（测深 MD + 井斜角 + 方位角）积分得到：
 * 造斜点 MD 400 m，恒曲率 90° 造斜到水平段，水平段垂深 1,400 m。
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

export interface PathPoint {
  md: number;
  tvd: number;
  dis: number;
}

export interface ProfilePoint extends PathPoint {
  pressureMPa: number | null;
  temperatureC: number | null;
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
  axisLabel: string;
  minLabel: string;
  maxLabel: string;
  unit: string;
  gradient: string;
  note: string;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export const TABS: { key: TabKey; label: string }[] = [
  { key: "structure", label: "结构" },
  { key: "pressure", label: "压力" },
  { key: "temperature", label: "流体温度" },
];

export const VIEW_PRESETS: { key: ViewPreset; label: string }[] = [
  { key: "iso", label: "三维" },
  { key: "front", label: "正视" },
  { key: "side", label: "侧视" },
  { key: "top", label: "俯视" },
];

/** 完钻井深 / 套管鞋 MD */
export const BOTTOM_MD = 3588;
export const WELLHEAD_MD = 0;
/** 造斜点 MD */
export const KICKOFF_MD = 400;
/** 造斜段曲率半径（m），从此处起 90° 造斜到水平段 */
export const BUILD_RADIUS = 1000;
/** 水平段垂深（m） */
export const HORIZONTAL_TVD = 1400;
/** 造斜段结束（进入水平段）的 MD */
export const BUILD_END_MD = KICKOFF_MD + (Math.PI / 2) * BUILD_RADIUS;
export const PUMP_MD = 1020;
export const TUBING_BOTTOM_MD = 1150;
export const PROFILE_MAX_MD = 2818.5;

/** 测斜点（现场原始数据：测深 + 井斜角 + 方位角） */
export interface SurveyPoint {
  /** 测深（m） */
  md: number;
  /** 井斜角（°，0 = 垂直向下，90 = 水平） */
  inc: number;
  /** 方位角（°，以 +x 为 0） */
  azi: number;
}

/**
 * 演示测斜表（非真实工区）：直井 → 恒曲率 90° 造斜（R = 1000 m）→ 水平段。
 * 测点之间井斜角 / 方位角按测深线性变化；方位角恒为 0°，井眼落在 XY 垂直平面内。
 */
export const SURVEY: SurveyPoint[] = [
  { md: 0, inc: 0, azi: 0 },
  { md: KICKOFF_MD, inc: 0, azi: 0 },
  { md: BUILD_END_MD, inc: 90, azi: 0 },
  { md: BOTTOM_MD, inc: 90, azi: 0 },
];

const DEG = Math.PI / 180;

/** 测斜表线性插值：给定测深返回该处的井斜角 / 方位角（弧度） */
function surveyAt(md: number): { inc: number; azi: number } {
  let i = 0;
  while (i < SURVEY.length - 2 && md > SURVEY[i + 1].md) i += 1;
  const a = SURVEY[i];
  const b = SURVEY[i + 1];
  const t = Math.min(Math.max((md - a.md) / (b.md - a.md), 0), 1);
  return {
    inc: (a.inc + (b.inc - a.inc) * t) * DEG,
    azi: (a.azi + (b.azi - a.azi) * t) * DEG,
  };
}

const TRACE_STEP = 2;

interface TracePoint {
  md: number;
  tvd: number;
  dis: number;
}

/** 把整张测斜表按 2 m 步长积分成累计轨迹表（每步取中点角度） */
const TRACE: TracePoint[] = (() => {
  const points: TracePoint[] = [{ md: 0, tvd: 0, dis: 0 }];
  let tvd = 0;
  let x = 0;
  let z = 0;
  const steps = Math.ceil(BOTTOM_MD / TRACE_STEP);
  for (let i = 0; i < steps; i += 1) {
    const md = i * TRACE_STEP;
    const nextMd = Math.min(md + TRACE_STEP, BOTTOM_MD);
    const dMd = nextMd - md;
    const { inc, azi } = surveyAt((md + nextMd) / 2);
    const dHoriz = Math.sin(inc) * dMd;
    tvd += Math.cos(inc) * dMd;
    x += dHoriz * Math.cos(azi);
    z += dHoriz * Math.sin(azi);
    points.push({ md: nextMd, tvd, dis: Math.hypot(x, z) });
  }
  return points;
})();

/** 给定测深 MD，返回轨迹上的 TVD 与水平位移（测斜积分 + 查表插值） */
export function trajectoryAt(md: number): PathPoint {
  const m = Math.min(Math.max(md, 0), BOTTOM_MD);
  const index = Math.min(Math.floor(m / TRACE_STEP), TRACE.length - 2);
  const a = TRACE[index];
  const b = TRACE[index + 1];
  const t = b.md === a.md ? 0 : Math.min(Math.max((m - a.md) / (b.md - a.md), 0), 1);
  return {
    md: m,
    tvd: a.tvd + (b.tvd - a.tvd) * t,
    dis: a.dis + (b.dis - a.dis) * t,
  };
}

/** 按步长采样轨迹（包含起止点），用于绘制管线与二维折线 */
export function samplePath(mdStart: number, mdEnd: number, step = 8): PathPoint[] {
  const start = Math.min(Math.max(mdStart, 0), BOTTOM_MD);
  const end = Math.min(Math.max(mdEnd, 0), BOTTOM_MD);
  const points: PathPoint[] = [];
  if (end <= start) return [{ ...trajectoryAt(start) }];
  for (let md = start; md < end; md += step) {
    points.push({ ...trajectoryAt(md) });
  }
  points.push({ ...trajectoryAt(end) });
  return points;
}

/**
 * 温压剖面点（演示数据）
 * 泵出口与泵入口是同一个 MD 1,020 m 的两个相邻剖面点：
 * 沿井深顺序出口（上方、返出）在前，入口（下方、吸入）在后，不合并、不平均。
 */
const PROFILE_SEED: [md: number, pressureMPa: number, temperatureC: number][] = [
  [0, 2.0, 22.3],
  [200, 2.12, 28.5],
  [400, 2.23, 34.0],
  [600, 2.35, 41.5],
  [800, 2.46, 48.0],
  [1000, 2.57, 55.2],
  [PUMP_MD, 5.8, 56.8],
  [PUMP_MD, 2.6, 51.3],
  [1050, 2.62, 51.4],
  [TUBING_BOTTOM_MD, 2.7, 52.0],
  [1400, 2.86, 53.6],
  [1800, 3.37, 56.3],
  [2200, 3.92, 58.4],
  [2500, 4.4, 60.1],
  [PROFILE_MAX_MD, 5.2, 61.9],
];

export const PROFILE: ProfilePoint[] = PROFILE_SEED.map(
  ([md, pressureMPa, temperatureC]) => ({
    ...trajectoryAt(md),
    pressureMPa,
    temperatureC,
  })
);

export const PUMP_OUTLET_IDX = 6;
export const PUMP_INLET_IDX = 7;

export function metricOf(tab: TabKey): MetricKey | null {
  if (tab === "pressure") return "pressureMPa";
  if (tab === "temperature") return "temperatureC";
  return null;
}

export interface ValuePoint {
  md: number;
  value: number;
}

/** 取某页签下的有效剖面点（按 MD 升序，保留泵出口 / 入口两个同 MD 相邻点） */
export function validProfilePoints(tab: TabKey): ValuePoint[] {
  const metric = metricOf(tab);
  if (!metric) return [];
  const points: ValuePoint[] = [];
  PROFILE.forEach((p) => {
    const value = p[metric];
    if (value != null) points.push({ md: p.md, value });
  });
  return points;
}

export function getMetricRange(tab: TabKey): { min: number; max: number } | null {
  const points = validProfilePoints(tab);
  if (!points.length) return null;
  let min = Infinity;
  let max = -Infinity;
  points.forEach((p) => {
    if (p.value < min) min = p.value;
    if (p.value > max) max = p.value;
  });
  return { min, max };
}

/** 按 MD 线性插值取值；超出有效剖面范围返回 null（置灰） */
export function sampleMetric(tab: TabKey, md: number): number | null {
  const points = validProfilePoints(tab);
  if (!points.length) return null;
  const first = points[0];
  const last = points[points.length - 1];
  if (md < first.md || md > last.md) return null;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (md >= a.md && md <= b.md) {
      // 泵出口 / 入口同 MD 的相邻点：MD 相等时取靠前的出口点
      if (b.md === a.md) return a.value;
      const t = (md - a.md) / (b.md - a.md);
      return a.value + (b.value - a.value) * t;
    }
  }
  return last.value;
}

/** 色带：低 → 高：蓝 → 青 → 绿 → 黄 → 橙 → 红 */
export const RAMP_STOPS: { t: number; hex: string }[] = [
  { t: 0.0, hex: "#2a64d4" },
  { t: 0.18, hex: "#1d9bd1" },
  { t: 0.36, hex: "#2fb27c" },
  { t: 0.52, hex: "#9ec84a" },
  { t: 0.68, hex: "#f2c23a" },
  { t: 0.83, hex: "#f18a2a" },
  { t: 1.0, hex: "#d8382a" },
];

function hexToRgb(hex: string): RgbColor {
  const raw = hex.replace("#", "");
  return {
    r: parseInt(raw.slice(0, 2), 16),
    g: parseInt(raw.slice(2, 4), 16),
    b: parseInt(raw.slice(4, 6), 16),
  };
}

/** 在 sRGB 空间按色标线性插值，保证图例、二维视图与三维管体颜色一致 */
export function rampRgb(t: number): RgbColor {
  const clamped = Math.min(Math.max(t, 0), 1);
  for (let i = 0; i < RAMP_STOPS.length - 1; i++) {
    const a = RAMP_STOPS[i];
    const b = RAMP_STOPS[i + 1];
    if (clamped >= a.t && clamped <= b.t) {
      const local = b.t === a.t ? 0 : (clamped - a.t) / (b.t - a.t);
      const ca = hexToRgb(a.hex);
      const cb = hexToRgb(b.hex);
      return {
        r: Math.round(ca.r + (cb.r - ca.r) * local),
        g: Math.round(ca.g + (cb.g - ca.g) * local),
        b: Math.round(ca.b + (cb.b - ca.b) * local),
      };
    }
  }
  return hexToRgb(RAMP_STOPS[RAMP_STOPS.length - 1].hex);
}

export function rgbCss(color: RgbColor): string {
  return `rgb(${color.r}, ${color.g}, ${color.b})`;
}

export function rampGradientCss(): string {
  const stops = RAMP_STOPS.map((s) => `${s.hex} ${(s.t * 100).toFixed(0)}%`);
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

/** 灰色尾段 / 缺失段的中性灰（与截图里的灰管一致） */
export const GRAY_TAIL: RgbColor = { r: 154, g: 164, b: 176 };

export interface SampleColor {
  gray: boolean;
  color: RgbColor;
}

/** 某 MD 处剖面着色；无有效结果或落在灰色尾段 / 头部缺失区时返回中性灰 */
export function colorAtMd(tab: TabKey, md: number): SampleColor {
  const value = sampleMetric(tab, md);
  const range = getMetricRange(tab);
  if (value == null || !range) {
    return { gray: true, color: GRAY_TAIL };
  }
  const span = range.max - range.min;
  const t = span === 0 ? 0 : (value - range.min) / span;
  return { gray: false, color: rampRgb(t) };
}

const mdFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export function formatMd(md: number): string {
  return mdFormatter.format(md);
}

export function formatTemp(value: number): string {
  return `${value.toFixed(1)} ℃`;
}

export function formatPressure(value: number): string {
  return `${value.toFixed(2)} MPa`;
}

/** 各页签的关键点标注（结构与温压的数值口径不同，见需求 04） */
export function buildAnnotations(tab: TabKey): Annotation[] {
  const wellheadAccent = "#3c6e9e";
  const pumpAccent = "#e07f1a";
  const slateAccent = "#4a6784";
  const endAccent = "#c0392b";

  const bottomAnnots: Annotation[] = [
    {
      key: "wellBottom",
      title: "井底",
      rows: [{ value: `MD ${formatMd(BOTTOM_MD)} m` }],
      md: BOTTOM_MD,
      accent: slateAccent,
    },
    {
      key: "casingShoe",
      title: "套管鞋",
      rows: [{ value: `MD ${formatMd(BOTTOM_MD)} m` }],
      md: BOTTOM_MD,
      accent: slateAccent,
    },
  ];

  if (tab === "structure") {
    return [
      {
        key: "wellhead",
        title: "井口",
        rows: [{ value: `MD ${formatMd(WELLHEAD_MD)} m` }],
        md: WELLHEAD_MD,
        accent: wellheadAccent,
      },
      {
        key: "pump",
        title: "螺杆泵",
        rows: [{ value: `MD ${formatMd(PUMP_MD)} m` }],
        md: PUMP_MD,
        accent: pumpAccent,
      },
      {
        key: "tubingBottom",
        title: "油管底",
        rows: [{ value: `MD ${formatMd(TUBING_BOTTOM_MD)} m` }],
        md: TUBING_BOTTOM_MD,
        accent: slateAccent,
      },
      ...bottomAnnots,
    ];
  }

  const metric = metricOf(tab)!;
  const fmt = tab === "pressure" ? formatPressure : formatTemp;
  const noun = tab === "pressure" ? "压力" : "温度";
  const valid = validProfilePoints(tab);
  const surfaceValue = sampleMetric(tab, WELLHEAD_MD);
  const outletValue = PROFILE[PUMP_OUTLET_IDX][metric];
  const inletValue = PROFILE[PUMP_INLET_IDX][metric];
  const tubingValue = sampleMetric(tab, TUBING_BOTTOM_MD);

  const annotations: Annotation[] = [
    {
      key: "wellhead",
      title: "井口",
      rows: [
        {
          value:
            surfaceValue != null
              ? fmt(surfaceValue)
              : `MD ${formatMd(WELLHEAD_MD)} m`,
        },
      ],
      md: WELLHEAD_MD,
      accent: wellheadAccent,
    },
    {
      key: "pump",
      title: "螺杆泵",
      rows: [
        {
          label: "出口",
          value: outletValue != null ? fmt(outletValue) : "—",
        },
        {
          label: "入口",
          value: inletValue != null ? fmt(inletValue) : "—",
        },
      ],
      md: PUMP_MD,
      accent: pumpAccent,
    },
    {
      key: "tubingBottom",
      title: "油管底",
      rows: [
        {
          value:
            tubingValue != null
              ? fmt(tubingValue)
              : `MD ${formatMd(TUBING_BOTTOM_MD)} m`,
        },
      ],
      md: TUBING_BOTTOM_MD,
      accent: slateAccent,
    },
  ];

  if (valid.length) {
    const last = valid[valid.length - 1];
    annotations.push({
      key: "profileEnd",
      title: `${noun}计算终点`,
      rows: [
        { value: `MD ${formatMd(last.md)} m` },
        { value: fmt(last.value) },
      ],
      md: last.md,
      accent: endAccent,
    });
  }

  annotations.push(...bottomAnnots);
  return annotations;
}

export function buildLegend(tab: TabKey): LegendInfo {
  const axisLabel = "TVD / m";
  if (tab === "structure") {
    return {
      visible: false,
      empty: false,
      axisLabel,
      minLabel: "",
      maxLabel: "",
      unit: "",
      gradient: rampGradientCss(),
      note: "",
    };
  }

  const unit = tab === "pressure" ? "MPa" : "℃";
  const noun = tab === "pressure" ? "压力" : "流体温度";
  const valid = validProfilePoints(tab);
  const range = getMetricRange(tab);

  if (!valid.length || !range) {
    return {
      visible: true,
      empty: true,
      axisLabel,
      minLabel: "—",
      maxLabel: "—",
      unit,
      gradient: rampGradientCss(),
      note: `暂无${noun}计算结果，井筒按灰色显示`,
    };
  }

  const minLabel =
    tab === "pressure" ? range.min.toFixed(1) : String(Math.round(range.min));
  const maxLabel =
    tab === "pressure" ? range.max.toFixed(1) : String(Math.round(range.max));
  const lastMd = valid[valid.length - 1].md;

  return {
    visible: true,
    empty: false,
    axisLabel,
    minLabel,
    maxLabel,
    unit,
    gradient: rampGradientCss(),
    note: `灰色尾段：MD ${formatMd(lastMd)} m 之后未计算${noun}`,
  };
}
