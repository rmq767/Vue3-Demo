import { normalizeDataset } from "./dataset";
import { buildTrajectory, trajectoryAt } from "./trajectory";
import type {
  MetricKey,
  ProfilePoint,
  ValuePoint,
  WellContext,
  WellDataset,
} from "./types";

const METRICS: MetricKey[] = ["pressureMPa", "temperatureC"];

/** 由原始数据集构建派生上下文：清洗 → 轨迹 → 剖面 → 有效点与范围 */
export function createWellContext(raw: WellDataset): WellContext {
  const { dataset, issues } = normalizeDataset(raw);
  const traj = buildTrajectory(dataset.survey);
  const bottomMd = Math.min(dataset.totalDepthMd, traj.maxMd);

  const profile: ProfilePoint[] = dataset.profile.map((p) => ({
    ...trajectoryAt(traj, p.md),
    md: p.md,
    pressureMPa: p.pressureMPa,
    temperatureC: p.temperatureC,
  }));

  const validPoints: Record<MetricKey, ValuePoint[]> = {
    pressureMPa: [],
    temperatureC: [],
  };
  const ranges: Record<MetricKey, { min: number; max: number } | null> = {
    pressureMPa: null,
    temperatureC: null,
  };

  METRICS.forEach((metric) => {
    let min = Infinity;
    let max = -Infinity;
    profile.forEach((p) => {
      const value = p[metric];
      if (value == null) return;
      validPoints[metric].push({ md: p.md, value });
      if (value < min) min = value;
      if (value > max) max = value;
    });
    ranges[metric] = validPoints[metric].length ? { min, max } : null;
  });

  return {
    dataset,
    issues,
    traj,
    bottomMd,
    profile,
    validPoints,
    ranges,
  };
}
