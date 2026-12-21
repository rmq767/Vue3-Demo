import {
  formatMd,
  formatMetric,
  metricOf,
  sampleMetric,
} from "./profile";
import { surveyAngleAt, trajectoryAt } from "./trajectory";
import type { MetricDomain, TabKey, WellContext } from "./types";

export interface ReadoutSample {
  md: number;
  x: number;
  y: number;
  visible?: boolean;
}

export interface ReadoutRow {
  label: string;
  value: string;
}

export interface Readout {
  title: string;
  rows: ReadoutRow[];
}

/** 屏幕空间最近采样点查找，超出阈值返回 null */
export function findNearestSample<T extends ReadoutSample>(
  samples: T[],
  px: number,
  py: number,
  maxDist: number
): T | null {
  let best: T | null = null;
  let bestDist = maxDist;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    if (s.visible === false) continue;
    const d = Math.hypot(s.x - px, s.y - py);
    if (d <= bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best;
}

/** 某 MD 处的完整读数内容 */
export function buildReadout(
  ctx: WellContext,
  tab: TabKey,
  md: number,
  _domain: MetricDomain | null
): Readout {
  const m = Math.min(Math.max(md, 0), ctx.bottomMd);
  const trajPoint = trajectoryAt(ctx.traj, m);
  const angle = surveyAngleAt(ctx.dataset.survey, m);
  const rows: ReadoutRow[] = [
    { label: "垂深 TVD", value: `${trajPoint.tvd.toFixed(1)} m` },
    { label: "水平位移", value: `${trajPoint.dis.toFixed(1)} m` },
    { label: "井斜角", value: `${angle.inc.toFixed(1)}°` },
  ];

  if (tab === "structure") {
    const { casings, tubing, pump } = ctx.dataset;
    let casingName = "—";
    for (let i = casings.length - 1; i >= 0; i -= 1) {
      if (m <= casings[i].shoeMd) {
        casingName = casings[i].name;
        break;
      }
    }
    let pipe: string;
    if (m <= tubing.bottomMd && Math.abs(m - pump.md) <= 15) {
      pipe = pump.name;
    } else if (m <= pump.md) {
      pipe = "油管内";
    } else if (m <= tubing.bottomMd) {
      pipe = m >= tubing.screenTopMd ? "筛管内" : "尾管内";
    } else {
      pipe = "套管内";
    }
    rows.push({ label: "所在套管", value: casingName });
    rows.push({ label: "管柱", value: pipe });
  } else {
    const metric = metricOf(tab);
    if (metric) {
      const pressure = sampleMetric(ctx, "pressure", m);
      const temperature = sampleMetric(ctx, "temperature", m);
      const order: { label: string; key: "pressure" | "temperature"; value: number | null }[] =
        tab === "pressure"
          ? [
              { label: "压力", key: "pressure", value: pressure },
              { label: "温度", key: "temperature", value: temperature },
            ]
          : [
              { label: "温度", key: "temperature", value: temperature },
              { label: "压力", key: "pressure", value: pressure },
            ];
      order.forEach((item) => {
        if (item.value == null) {
          rows.push({ label: item.label, value: "未计算（灰色段）" });
        } else {
          const value =
            item.key === "pressure"
              ? formatMetric("pressureMPa", item.value)
              : formatMetric("temperatureC", item.value);
          rows.push({ label: item.label, value });
        }
      });
    }
  }

  return { title: `MD ${formatMd(m)} m`, rows };
}
