/**
 * WL01 · 温压剖面与色带（核心 2：sampleMetric / 核心 3：rampRgb）
 *
 * ============ 这一课在干什么（人话版） ============
 * 现场给的是一张「稀疏」的温压表：只在几个测深点有数值。
 * 要把整根井筒都染上颜色，需要先做两件事：
 *   1. 任意 MD 处能插值出数值（sampleMetric）；
 *   2. 把数值映射成 0~1 的色带位置，再插值出一条颜色（rampRgb）。
 *
 * 两条容易忽略的业务规则：
 *   - 泵出口和泵入口是同一个 MD 1,020 m 的两个相邻点，顺序是「出口在前、入口在后」；
 *     MD 恰好等于 1020 时取出口值；稍微往下走一点才进入入口值。不能合并、不能取平均。
 *   - 计算终点 MD 2,818.5 m 之后没有有效点 → 返回 null，三维/二维都置灰。
 *
 * ============ 核心 2：sampleMetric(tab, md) ============
 * 步骤：
 *   1. 用已给出的 validProfilePoints(tab) 拿到当前页签的有效点（按 MD 升序）；
 *   2. 没有点，或 md 落在 [首点.md, 末点.md] 之外 → 返回 null（灰色尾段/缺失段）；
 *   3. 遍历相邻两点 a、b：
 *      - 如果 md 落在 [a.md, b.md]：
 *        · 若 a.md === b.md（泵出口/入口同 MD）→ 返回 a.value（出口）；
 *        · 否则 t = (md - a.md) / (b.md - a.md)，返回 a.value + (b.value - a.value) * t。
 *   4. 都没命中时返回最后一个点的值。
 *
 * 常见坑：
 *   - 先判断 md 是否越界，否则会拿 2818.5 之后的 MD 算出外推值，灰尾就失效了；
 *   - 同 MD 两点若先判断 b.md === a.md 的顺序反了，或者用 find 直接拿第一个点，
 *     会得到「所有 1020 都返回出口、入口永远用不到」或相反的结果；
 *   - 线性插值公式 t 是 0~1 的比例，不要写成绝对值。
 *
 * 验收：
 *   - 温度：0 m → 22.3；1020 m → 56.8；1020.01 m → ≈51.3；1150 m → 52.0；2818.5 m → 61.9；
 *   - 压力：0 m → 2.0；1020 m → 5.8；2818.5 m → 5.2；
 *   - 温度/压力在 MD 2818.5 m 之后都返回 null。
 *
 * ============ 核心 3：rampRgb(t) ============
 * 色带停在 RAMP_STOPS 里（低 → 高：蓝 → 青 → 绿 → 黄 → 橙 → 红）。
 * 步骤：
 *   1. 把 t 夹到 [0, 1]；
 *   2. 找到 t 落在的相邻两个色标 a、b（a.t <= t <= b.t）；
 *   3. local = (t - a.t) / (b.t - a.t)，把 a、b 的 #RRGGBB 解析成 r/g/b；
 *   4. 三个通道分别做 sRGB 线性插值并四舍五入，返回 { r, g, b }。
 *
 * 常见坑：
 *   - 不要对三个通道分别取整两次（先取整再插值会偏色）；
 *   - t 越界要夹紧，t=0 必须正好是最小色标、t=1 正好是最大色标；
 *   - 这里插值的是 sRGB 颜色值（和 CSS 渐变、图例一致），不是线性光空间。
 *
 * 验收：
 *   - rampRgb(0) → { r: 42, g: 100, b: 212 }
 *   - rampRgb(0.18) → { r: 29, g: 155, b: 209 }
 *   - rampRgb(1) → { r: 216, g: 56, b: 42 }
 */

import {
  PUMP_MD,
  TUBING_BOTTOM_MD,
  BOTTOM_MD,
  KICKOFF_MD,
  BUILD_RADIUS,
  HORIZONTAL_TVD,
  BUILD_END_MD,
  type PathPoint,
} from "./trajectory";

export type TabKey = "pressure" | "temperature";
export type MetricKey = "pressureMPa" | "temperatureC";

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface ProfileSeedPoint {
  md: number;
  pressureMPa: number;
  temperatureC: number;
}

export interface ProfilePoint extends PathPoint {
  pressureMPa: number | null;
  temperatureC: number | null;
}

export {
  BOTTOM_MD,
  KICKOFF_MD,
  BUILD_RADIUS,
  HORIZONTAL_TVD,
  BUILD_END_MD,
  PUMP_MD,
  TUBING_BOTTOM_MD,
};

export const PROFILE_MAX_MD = 2818.5;
export const PUMP_OUTLET_IDX = 6;
export const PUMP_INLET_IDX = 7;

/** 已给出：演示剖面点（非真实工区），泵出口与泵入口是同一个 MD 的两个相邻点 */
const PROFILE_SEED: [md: number, pressureMPa: number, temperatureC: number][] =
  [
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

export const PROFILE_POINTS: ProfileSeedPoint[] = PROFILE_SEED.map(
  ([md, pressureMPa, temperatureC]) => ({ md, pressureMPa, temperatureC }),
);

export function metricOf(tab: TabKey): MetricKey {
  return tab === "pressure" ? "pressureMPa" : "temperatureC";
}

export interface ValuePoint {
  md: number;
  value: number;
}

/** 已给出：取当前页签的剖面有效点（保留泵出口 / 入口两个同 MD 相邻点） */
export function validProfilePoints(tab: TabKey): ValuePoint[] {
  const metric = metricOf(tab);
  const points: ValuePoint[] = [];
  PROFILE_SEED.forEach(([md, pressureMPa, temperatureC]) => {
    const value = metric === "pressureMPa" ? pressureMPa : temperatureC;
    points.push({ md, value });
  });
  return points;
}

/** 已给出：当前页签数值范围（色带量程取有效点真实最小/最大值） */
export function getMetricRange(
  tab: TabKey,
): { min: number; max: number } | null {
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

/**
 * 核心 2：按 MD 插值当前页签的温压值；无有效结果返回 null（置灰）。
 */
export function sampleMetric(tab: TabKey, md: number): number | null {
  // TODO 核心 2：按文件顶部的「步骤」实现插值、泵同 MD 两点顺序和灰色尾段。
  // 现在先全部返回 null，页面上的标注数值会显示「—」、井筒全灰。
  const points = validProfilePoints(tab);
  if (!points.length || md > points[points.length - 1].md || md < points[0].md)
    return null;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (md > b.md) {
      continue;
    }
    if (md >= a.md && md <= b.md) {
      if (a.md === b.md) {
        return a.value;
      } else {
        const t = (md - a.md) / (b.md - a.md);
        if (t >= 0 && t <= 1) {
          return a.value + (b.value - a.value) * t;
        }
      }
    } else {
      return b.value;
    }
  }
  return null;
}

/** 已给出：色带色标（低 → 高：蓝 → 青 → 绿 → 黄 → 橙 → 红） */
export const RAMP_STOPS: { t: number; hex: string }[] = [
  { t: 0.0, hex: "#2a64d4" },
  { t: 0.18, hex: "#1d9bd1" },
  { t: 0.36, hex: "#2fb27c" },
  { t: 0.52, hex: "#9ec84a" },
  { t: 0.68, hex: "#f2c23a" },
  { t: 0.83, hex: "#f18a2a" },
  { t: 1.0, hex: "#d8382a" },
];

/** 已给出：中性灰（灰色尾段 / 无有效数据） */
export const GRAY_TAIL: RgbColor = { r: 154, g: 164, b: 176 };

function parseHex(hex: string): RgbColor {
  const raw = hex.replace("#", "");
  return {
    r: parseInt(raw.slice(0, 2), 16),
    g: parseInt(raw.slice(2, 4), 16),
    b: parseInt(raw.slice(4, 6), 16),
  };
}

/**
 * 核心 3：把 0~1 的色带位置映射为 RGB（按 sRGB 通道线性插值）。
 */
export function rampRgb(t: number): RgbColor {
  // TODO 核心 3：按文件顶部的「步骤」实现 sRGB 色带插值。
  // 现在先返回中性灰，所以井筒（如果已插值出数值）也只会显示灰色。
  // 1. 把 t 夹到 [0, 1]
  t = Math.max(0, Math.min(1, t));
  // 2. 找到 t 落在的相邻两个色标 a、b（a.t <= t <= b.t）
  let a;
  let b;
  for (let i = 0; i < RAMP_STOPS.length - 1; i++) {
    a = RAMP_STOPS[i];
    b = RAMP_STOPS[i + 1];
    if (t >= a.t && t < b.t) {
      break;
    }
  }
  if (!a || !b) return GRAY_TAIL;
  // 3. local = (t - a.t) / (b.t - a.t)，把 a、b 的 #RRGGBB 解析成 r/g/b
  const local = (t - a.t) / (b.t - a.t);
  const aColor = parseHex(a.hex);
  const bColor = parseHex(b.hex);
  // 4. 按 sRGB 通道线性插值
  const rr = aColor.r + (bColor.r - aColor.r) * local;
  const gg = aColor.g + (bColor.g - aColor.g) * local;
  const bb = aColor.b + (bColor.b - aColor.b) * local;
  return { r: rr, g: gg, b: bb };
}

/** 已给出：sRGB 0~255 → 线性光 0~1，顶点色要按线性光写入 Three 材质（与 SRGBColorSpace 对齐） */
export function rgbToLinear(rgb: RgbColor): [number, number, number] {
  return [toLinear(rgb.r / 255), toLinear(rgb.g / 255), toLinear(rgb.b / 255)];
}

function toLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export interface SampleColor {
  gray: boolean;
  color: RgbColor;
}

/** 已给出：某 MD 处剖面着色；无有效值或超出计算终点时返回中性灰 */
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

export function rgbCss(color: RgbColor): string {
  return `rgb(${color.r}, ${color.g}, ${color.b})`;
}

export function rampGradientCss(): string {
  const stops = RAMP_STOPS.map((s) => `${s.hex} ${(s.t * 100).toFixed(0)}%`);
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

const mdFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
});

export function formatMd(md: number): string {
  return mdFormatter.format(md);
}

export function formatTemperature(value: number): string {
  return `${value.toFixed(1)} ℃`;
}

export function formatPressure(value: number): string {
  return `${value.toFixed(2)} MPa`;
}

