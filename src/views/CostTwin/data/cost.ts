/**
 * 钻井投资测算（演示模型）
 *
 * 口径：综合单价含钻井作业、钻井液、固井与套管、测井录井；
 * 另计钻前工程、设备搬安、设计与监督、试油压裂。
 * 单价随井深递增，体现深部地层机械钻速下降、复杂情况增多。
 * 数值为演示估算，不可直接用于结算。
 */
import type { WellRuntime, WellType } from "./wells";

export interface CostBand {
  from: number;
  to: number;
  rate: number;
  label: string;
}

export const COST_BANDS: CostBand[] = [
  { from: 0, to: 600, rate: 2600, label: "表层段" },
  { from: 600, to: 1500, rate: 3200, label: "中浅段" },
  { from: 1500, to: 2500, rate: 3900, label: "中深段" },
  { from: 2500, to: 3200, rate: 4600, label: "深段" },
  { from: 3200, to: 4200, rate: 5400, label: "超深段" },
];

const TYPE_FACTOR: Record<WellType, number> = {
  vertical: 1,
  directional: 1.06,
  horizontal: 1.15,
};

const FIXED_ITEMS = [
  { key: "pre", label: "钻前工程", value: 220, note: "征地、道路、井场、水电" },
  { key: "move", label: "设备搬安", value: 90, note: "钻机拆搬安、基础" },
  { key: "design", label: "设计与监督", value: 60, note: "地质设计、工程监督" },
];

const STIMULATION: Record<WellType, number> = {
  vertical: 60,
  directional: 80,
  horizontal: 420,
};

export interface CostComponent {
  key: string;
  label: string;
  value: number;
  note: string;
  color: string;
}

export interface CostSegment {
  from: number;
  to: number;
  meters: number;
  rate: number;
  cost: number;
}

export interface CostPoint {
  /** 井深（m） */
  depth: number;
  /** 累计投资（万元） */
  cost: number;
}

export interface CostResult {
  /** 总投资（万元） */
  total: number;
  /** 综合单价（元/m） */
  perMeter: number;
  /** 随井深变动的费用（万元） */
  variable: number;
  /** 固定费用（万元） */
  fixed: number;
  /** 试油压裂（万元） */
  stimulation: number;
  components: CostComponent[];
  segments: CostSegment[];
  cumulative: CostPoint[];
}

function rateAt(depth: number): number {
  const band = COST_BANDS.find((item) => depth >= item.from && depth < item.to);
  return band ? band.rate : COST_BANDS[COST_BANDS.length - 1].rate;
}

const STEP = 20;

export function computeWellCost(well: WellRuntime): CostResult {
  const factor = TYPE_FACTOR[well.type];
  const segments: CostSegment[] = [];
  const cumulative: CostPoint[] = [{ depth: 0, cost: 0 }];
  let variable = 0;

  for (let md = 0; md < well.td; md += STEP) {
    const to = Math.min(well.td, md + STEP);
    const rate = rateAt((md + to) / 2);
    const meters = to - md;
    const cost = (meters * rate * factor) / 10000;
    variable += cost;
    segments.push({ from: md, to, meters, rate: Math.round(rate * factor), cost });
    cumulative.push({ depth: to, cost: variable });
  }

  const fixed = FIXED_ITEMS.reduce((sum, item) => sum + item.value, 0);
  const stimulation = STIMULATION[well.type];
  const total = variable + fixed + stimulation;

  const components: CostComponent[] = [
    {
      key: "drilling",
      label: "钻井作业",
      value: variable * 0.58,
      note: "钻机日费、钻头、定向、录井",
      color: "#0B6E99",
    },
    {
      key: "cement",
      label: "固井与套管",
      value: variable * 0.2,
      note: "各层套管、水泥浆、附件",
      color: "#2F7A5E",
    },
    {
      key: "mud",
      label: "钻井液",
      value: variable * 0.12,
      note: "泥浆材料、不落地处理",
      color: "#7A8F52",
    },
    {
      key: "log",
      label: "测井录井",
      value: variable * 0.1,
      note: "综合录井、完井测井",
      color: "#8C6F4A",
    },
    {
      key: "stim",
      label: "试油压裂",
      value: stimulation,
      note: well.type === "horizontal" ? "分段压裂、试气" : "试油、产能测试",
      color: "#C2622A",
    },
    ...FIXED_ITEMS.map((item) => ({
      key: item.key,
      label: item.label,
      value: item.value,
      note: item.note,
      color: "#6B7F8A",
    })),
  ];

  return {
    total,
    perMeter: (total * 10000) / well.td,
    variable,
    fixed,
    stimulation,
    components,
    segments,
    cumulative: cumulative.map((point) => ({
      depth: point.depth,
      cost: point.cost + fixed + stimulation,
    })),
  };
}

export function formatWan(value: number): string {
  return value >= 10000 ? `${(value / 10000).toFixed(2)} 亿元` : `${Math.round(value)} 万元`;
}

export function formatInt(value: number): string {
  return value.toLocaleString("zh-CN", { maximumFractionDigits: 0 });
}
