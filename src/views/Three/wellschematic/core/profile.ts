import { GRAY, rampRgb } from "./palette";
import type {
  ColorScaleMode,
  MetricDomain,
  MetricKey,
  RgbColor,
  TabKey,
  WellContext,
} from "./types";

export function metricOf(tab: TabKey): MetricKey | null {
  if (tab === "pressure") return "pressureMPa";
  if (tab === "temperature") return "temperatureC";
  return null;
}

const mdFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export function formatMd(md: number): string {
  return mdFormatter.format(md);
}

export function formatPressure(value: number): string {
  return `${value.toFixed(2)} MPa`;
}

export function formatTemperature(value: number): string {
  return `${value.toFixed(1)} ℃`;
}

export function formatMetric(metric: MetricKey, value: number): string {
  return metric === "pressureMPa"
    ? formatPressure(value)
    : formatTemperature(value);
}

/**
 * 按 MD 线性插值取值；超出有效剖面范围返回 null（置灰）。
 * 泵出口 / 入口同 MD 的相邻点：MD 相等时取靠前的出口点。
 */
export function sampleMetric(
  ctx: WellContext,
  tab: TabKey,
  md: number
): number | null {
  const metric = metricOf(tab);
  if (!metric) return null;
  const points = ctx.validPoints[metric];
  if (!points.length) return null;
  const first = points[0];
  const last = points[points.length - 1];
  if (md < first.md || md > last.md) return null;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (md >= a.md && md <= b.md) {
      if (b.md === a.md) return a.value;
      const t = (md - a.md) / (b.md - a.md);
      return a.value + (b.value - a.value) * t;
    }
  }
  return last.value;
}

/** 计算当前色标域：fixed 用数据集配置，auto 用本次数据范围；无有效点返回 null（全灰） */
export function getDomain(
  ctx: WellContext,
  tab: TabKey,
  mode: ColorScaleMode
): MetricDomain | null {
  const metric = metricOf(tab);
  if (!metric) return null;
  const range = ctx.ranges[metric];
  if (!range) return null;
  if (mode === "fixed") {
    const pair = ctx.dataset.colorScale[metric];
    if (
      Array.isArray(pair) &&
      Number.isFinite(pair[0]) &&
      Number.isFinite(pair[1]) &&
      pair[0] < pair[1]
    ) {
      return { metric, min: pair[0], max: pair[1], mode: "fixed" };
    }
  }
  return { metric, min: range.min, max: range.max, mode: "auto" };
}

export interface SampleColor {
  gray: boolean;
  color: RgbColor;
}

/** 某 MD 处剖面着色；无有效结果或落在灰色尾段时返回中性灰 */
export function colorAtMd(
  ctx: WellContext,
  tab: TabKey,
  md: number,
  domain: MetricDomain | null
): SampleColor {
  const metric = metricOf(tab);
  if (!metric || !domain) return { gray: true, color: GRAY };
  const value = sampleMetric(ctx, tab, md);
  if (value == null) return { gray: true, color: GRAY };
  const span = domain.max - domain.min;
  const t = span <= 0 ? 0 : (value - domain.min) / span;
  return { gray: false, color: rampRgb(metric, t) };
}
