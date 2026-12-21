import type { MetricKey, RgbColor } from "./types";

/** 灰色尾段 / 缺失段的中性灰 */
export const GRAY: RgbColor = { r: 154, g: 164, b: 176 };

interface RampStop {
  t: number;
  hex: string;
}

/** 压力色带（viridis 风格，感知均匀，低 → 高） */
export const PRESSURE_STOPS: RampStop[] = [
  { t: 0.0, hex: "#440154" },
  { t: 0.2, hex: "#414487" },
  { t: 0.4, hex: "#2a788e" },
  { t: 0.6, hex: "#22a884" },
  { t: 0.78, hex: "#7ad151" },
  { t: 1.0, hex: "#fde725" },
];

/** 温度色带（inferno 风格，低 → 高） */
export const TEMP_STOPS: RampStop[] = [
  { t: 0.0, hex: "#1b0c41" },
  { t: 0.25, hex: "#5a0e6c" },
  { t: 0.5, hex: "#a52c60" },
  { t: 0.7, hex: "#ed6925" },
  { t: 0.85, hex: "#fb9b06" },
  { t: 1.0, hex: "#fcffa4" },
];

export function stopsOf(metric: MetricKey): RampStop[] {
  return metric === "pressureMPa" ? PRESSURE_STOPS : TEMP_STOPS;
}

function hexToRgb(hex: string): RgbColor {
  const raw = hex.replace("#", "");
  return {
    r: parseInt(raw.slice(0, 2), 16),
    g: parseInt(raw.slice(2, 4), 16),
    b: parseInt(raw.slice(4, 6), 16),
  };
}

/** 在 sRGB 空间按色标线性插值，保证图例、二维视图与三维管体颜色一致 */
export function rampRgb(metric: MetricKey, t: number): RgbColor {
  const stops = stopsOf(metric);
  const clamped = Math.min(Math.max(t, 0), 1);
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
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
  return hexToRgb(stops[stops.length - 1].hex);
}

export function rgbCss(color: RgbColor): string {
  return `rgb(${color.r}, ${color.g}, ${color.b})`;
}

export function rampGradientCss(metric: MetricKey): string {
  const stops = stopsOf(metric).map(
    (s) => `${s.hex} ${(s.t * 100).toFixed(0)}%`
  );
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

/** 结构视图通用辅助色（套管 / 油管 / 泵色由数据集提供） */
export const STRUCT_COLORS = {
  cement: "#d3dbe3",
  rod: "#3b5066",
  halo: "#c2ccd6",
  shoe: "#48627c",
  innerLining: "#c5d2df",
  holeWall: "#a9b8c6",
  holeFill: "#f9fbfd",
  tailpipe: "#6b8fa8",
  screen: "#4e728c",
};
