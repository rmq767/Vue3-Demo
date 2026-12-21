import { rampGradientCss } from "./palette";
import {
  formatMd,
  formatMetric,
  metricOf,
  sampleMetric,
} from "./profile";
import type {
  Annotation,
  LabelKey,
  LegendInfo,
  MetricDomain,
  TabKey,
  ViewPreset,
  WellContext,
} from "./types";

export const TABS: { key: TabKey; label: string }[] = [
  { key: "structure", label: "结构" },
  { key: "pressure", label: "流体压力" },
  { key: "temperature", label: "流体温度" },
];

export const VIEW_PRESETS: { key: ViewPreset; label: string }[] = [
  { key: "iso", label: "轴测" },
  { key: "front", label: "正视" },
  { key: "side", label: "侧视" },
  { key: "top", label: "俯视" },
];

const ACCENTS = {
  wellhead: "#3c6e9e",
  pump: "#e07f1a",
  slate: "#4a6784",
  end: "#c0392b",
};

/** 最内层套管鞋 MD（无套管时退回井底） */
export function casingShoeMd(ctx: WellContext): number {
  const { casings } = ctx.dataset;
  if (!casings.length) return ctx.bottomMd;
  return casings[casings.length - 1].shoeMd;
}

/** 各页签的关键点标注 */
export function buildAnnotations(ctx: WellContext, tab: TabKey): Annotation[] {
  const { dataset, profile, bottomMd } = ctx;
  const shoeMd = casingShoeMd(ctx);

  const bottomAnnots: Annotation[] = [
    {
      key: "casingShoe",
      title: "生产套管鞋",
      rows: [
        {
          value: dataset.casings.length
            ? `MD ${formatMd(shoeMd)} m`
            : "—",
        },
      ],
      md: shoeMd,
      accent: ACCENTS.slate,
    },
    {
      key: "wellBottom",
      title: "人工井底",
      rows: [{ value: `MD ${formatMd(bottomMd)} m` }],
      md: bottomMd,
      accent: ACCENTS.slate,
    },
  ];

  if (tab === "structure") {
    return [
      {
        key: "wellhead",
        title: "井口",
        rows: [{ value: `MD ${formatMd(0)} m` }],
        md: 0,
        accent: ACCENTS.wellhead,
      },
      {
        key: "pump",
        title: dataset.pump.name,
        rows: [{ value: `MD ${formatMd(dataset.pump.md)} m` }],
        md: dataset.pump.md,
        accent: ACCENTS.pump,
      },
      {
        key: "tubingBottom",
        title: "油管底",
        rows: [{ value: `MD ${formatMd(dataset.tubing.bottomMd)} m` }],
        md: dataset.tubing.bottomMd,
        accent: ACCENTS.slate,
      },
      ...bottomAnnots,
    ];
  }

  const metric = metricOf(tab)!;
  const noun = tab === "pressure" ? "压力" : "流体温度";
  const fmt = (v: number) => formatMetric(metric, v);

  const surfaceValue = sampleMetric(ctx, tab, 0);
  const tubingValue = sampleMetric(ctx, tab, dataset.tubing.bottomMd);
  const pumpRows = profile.filter((p) => Math.abs(p.md - dataset.pump.md) < 1e-6);
  const outletValue = pumpRows[0]?.[metric] ?? null;
  const inletValue = pumpRows[1]?.[metric] ?? null;

  const annotations: Annotation[] = [
    {
      key: "wellhead",
      title: "井口",
      rows: [
        {
          value:
            surfaceValue != null
              ? fmt(surfaceValue)
              : `MD ${formatMd(0)} m`,
        },
      ],
      md: 0,
      accent: ACCENTS.wellhead,
    },
    {
      key: "pump",
      title: dataset.pump.name,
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
      md: dataset.pump.md,
      accent: ACCENTS.pump,
    },
    {
      key: "tubingBottom",
      title: "油管底",
      rows: [
        {
          value:
            tubingValue != null
              ? fmt(tubingValue)
              : `MD ${formatMd(dataset.tubing.bottomMd)} m`,
        },
      ],
      md: dataset.tubing.bottomMd,
      accent: ACCENTS.slate,
    },
  ];

  const valid = ctx.validPoints[metric];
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
      accent: ACCENTS.end,
    });
  }

  annotations.push(...bottomAnnots);
  return annotations;
}

/** 图例信息：标题、端点（与渲染色共用同一 domain）、色带与说明 */
export function buildLegend(
  ctx: WellContext,
  tab: TabKey,
  domain: MetricDomain | null
): LegendInfo {
  const mode = domain?.mode ?? ctx.dataset.colorScale.mode;
  if (tab === "structure") {
    return {
      visible: false,
      empty: false,
      title: "",
      minLabel: "",
      maxLabel: "",
      unit: "",
      gradient: "",
      note: "",
      scaleMode: mode,
    };
  }

  const metric = metricOf(tab)!;
  const unit = tab === "pressure" ? "MPa" : "℃";
  const title = tab === "pressure" ? "油管内压力" : "流体温度";
  const noun = tab === "pressure" ? "压力" : "流体温度";
  const gradient = rampGradientCss(metric);

  const valid = ctx.validPoints[metric];
  if (!valid.length || !domain) {
    return {
      visible: true,
      empty: true,
      title,
      minLabel: "—",
      maxLabel: "—",
      unit,
      gradient,
      note: `暂无${title}计算结果，井筒按灰色显示`,
      scaleMode: mode,
    };
  }

  const digits = metric === "pressureMPa" ? 2 : 1;
  const last = valid[valid.length - 1];

  return {
    visible: true,
    empty: false,
    title,
    minLabel: domain.min.toFixed(digits),
    maxLabel: domain.max.toFixed(digits),
    unit,
    gradient,
    note: `灰色尾段：MD ${formatMd(last.md)} m 之后未计算${noun} · ${
      domain.mode === "fixed" ? "固定色标" : "自适应色标"
    }`,
    scaleMode: domain.mode,
  };
}
