/**
 * 造价测算的纯函数
 *
 * 口径：综合单价随井深递增，乘井型系数，另加钻前/搬安/设计与试油压裂。
 * 单位：单价 元/m，费用 万元。
 */

export type WellType = "vertical" | "directional" | "horizontal";

export interface CostBand {
  from: number;
  to: number;
  rate: number;
}

export interface CostPoint {
  depth: number;
  cost: number;
}

export interface CostResult {
  total: number;
  perMeter: number;
  points: CostPoint[];
}

export interface WellCostInput {
  type: WellType;
  td: number;
}

export const COST_BANDS: CostBand[] = [
  { from: 0, to: 600, rate: 2600 },
  { from: 600, to: 1500, rate: 3200 },
  { from: 1500, to: 2500, rate: 3900 },
  { from: 2500, to: 3200, rate: 4600 },
  { from: 3200, to: 4200, rate: 5400 },
];

export const TYPE_FACTOR: Record<WellType, number> = {
  vertical: 1,
  directional: 1.06,
  horizontal: 1.15,
};

/** 钻前 + 搬安 + 设计（万元） */
export const FIXED_COST = 370;

/** 试油压裂（万元） */
export const STIM_COST: Record<WellType, number> = {
  vertical: 60,
  directional: 80,
  horizontal: 420,
};

export function rateAt(depth: number): number {
  const band = COST_BANDS.find((item) => depth >= item.from && depth < item.to);
  return band ? band.rate : 5400;
}

/** 按 20 m 步长分带积分，输出累计投资曲线 */
export function computeCost(well: WellCostInput): CostResult {
  const step = 20;
  const points: CostPoint[] = [];

  // 起点：钻前 + 搬安 + 设计
  let cost = FIXED_COST;
  points.push({ depth: 0, cost });

  // 从 0 走到井底，最后一段可能不足 20 m
  for (let from = 0; from < well.td; from += step) {
    const to = Math.min(from + step, well.td);
    const meters = to - from;
    const mid = (from + to) / 2;
    cost += (meters * rateAt(mid) * TYPE_FACTOR[well.type]) / 10000;
    points.push({ depth: to, cost });
  }

  // 终点：再加试油压裂，使曲线末端 = 单井投资
  cost += STIM_COST[well.type];
  points[points.length - 1].cost = cost;

  return {
    total: cost,
    perMeter: (cost * 10000) / well.td,
    points,
  };
}
