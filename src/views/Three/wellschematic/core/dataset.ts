import type {
  CasingSection,
  ColorScale,
  ColorScaleMode,
  DatasetIssue,
  DatasetMeta,
  ProfilePointInput,
  SurveyPoint,
  WellDataset,
} from "./types";

/**
 * 演示数据集（非真实工区）
 * - 测斜：直井 0–400 m → R≈1000 m 恒曲率 90° 造斜 → 水平段，方位 0° 温和转到 20°
 * - 井身：导管 / 表层 / 技术 / 油层四层套管 + 水泥环 + 油管 + 抽油杆 + 螺杆泵
 * - 温压：压力按静液柱（0.0098 MPa/m TVD）+ 上段摩擦 + 泵增压 2.9 MPa，
 *   温度泵出口比入口高 3.0 ℃；MD 2,818.5 m 之后未计算（灰尾）
 */
export const DEMO_DATASET: WellDataset = {
  meta: {
    wellName: "演示井 A-1H",
    block: "演示区块",
    condition: "生产（螺杆泵举升）",
    depthDatum: "转盘补心（KB）",
    source: "演示数据（非真实工区）",
    updatedAt: "2026-12-21 10:00",
    modelVersion: "井筒温压模拟 v1.0",
    isDemo: true,
    notes: [
      "压力为油管内流压与泵入口压力（静液柱 + 摩擦压降），非实测。",
      "温度为产出液温度，泵出口高于泵入口，非实测。",
      "轨迹三向等比例；井径、工具尺寸为示意放大。",
    ],
  },
  survey: [
    { md: 0, inc: 0, azi: 0 },
    { md: 400, inc: 0, azi: 0 },
    { md: 557.1, inc: 9, azi: 1.5 },
    { md: 714.2, inc: 18, azi: 3 },
    { md: 871.2, inc: 27, azi: 4.5 },
    { md: 1028.3, inc: 36, azi: 6 },
    { md: 1185.4, inc: 45, azi: 7.5 },
    { md: 1342.5, inc: 54, azi: 9 },
    { md: 1499.6, inc: 63, azi: 10.5 },
    { md: 1656.6, inc: 72, azi: 12 },
    { md: 1813.7, inc: 81, azi: 13.5 },
    { md: 1970.8, inc: 90, azi: 15 },
    { md: 2500, inc: 90, azi: 16.5 },
    { md: 3050, inc: 90, azi: 18 },
    { md: 3588, inc: 90, azi: 20 },
  ],
  totalDepthMd: 3588,
  // 开次按现场钻井设计口径：钻头直径 > 套管外径；造斜点 400 m 位于表层套管鞋（360 m）之下
  casings: [
    { name: "导管", bitMm: 660.4, odMm: 508, shoeMd: 120, cementTopMd: 0, color: "#8e9fb1" },
    { name: "表层套管", bitMm: 444.5, odMm: 339.7, shoeMd: 360, cementTopMd: 0, color: "#5f83a8" },
    { name: "技术套管", bitMm: 311.1, odMm: 244.5, shoeMd: 1970.8, cementTopMd: 900, color: "#3e8f93" },
    { name: "油层套管", bitMm: 215.9, odMm: 177.8, shoeMd: 3575, cementTopMd: 2300, color: "#b0793c" },
  ],
  // 油管下至泵顶 1,020 m，泵下为尾管 + 筛管至 1,150 m（筛管段 1,080–1,150 m）
  tubing: { odMm: 88.9, bottomMd: 1150, screenTopMd: 1080, color: "#2f74bd" },
  pump: { name: "螺杆泵", md: 1020, color: "#f28c28" },
  profile: [
    { md: 0, pressureMPa: 2.0, temperatureC: 22.3 },
    { md: 200, pressureMPa: 4.2, temperatureC: 29.0 },
    { md: 400, pressureMPa: 6.4, temperatureC: 35.5 },
    { md: 600, pressureMPa: 8.6, temperatureC: 42.0 },
    { md: 800, pressureMPa: 10.7, temperatureC: 48.0 },
    { md: 1000, pressureMPa: 12.65, temperatureC: 54.0 },
    { md: 1020, pressureMPa: 12.8, temperatureC: 57.4 },
    { md: 1020, pressureMPa: 9.9, temperatureC: 54.4 },
    { md: 1050, pressureMPa: 10.2, temperatureC: 54.6 },
    { md: 1150, pressureMPa: 10.9, temperatureC: 55.4 },
    { md: 1400, pressureMPa: 12.5, temperatureC: 57.5 },
    { md: 1800, pressureMPa: 14.0, temperatureC: 59.6 },
    { md: 2200, pressureMPa: 14.3, temperatureC: 60.8 },
    { md: 2500, pressureMPa: 14.4, temperatureC: 61.5 },
    { md: 2818.5, pressureMPa: 14.5, temperatureC: 62.2 },
  ],
  colorScale: {
    mode: "fixed",
    pressureMPa: [2, 15],
    temperatureC: [20, 65],
  },
};

const PLACEHOLDER = "—";

function isFiniteNum(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function sanitizeMeta(meta: DatasetMeta): DatasetMeta {
  const text = (value: unknown): string => {
    if (typeof value !== "string") return PLACEHOLDER;
    const trimmed = value.trim();
    return trimmed ? trimmed : PLACEHOLDER;
  };
  return {
    wellName: text(meta.wellName),
    block: text(meta.block),
    condition: text(meta.condition),
    depthDatum: text(meta.depthDatum),
    source: text(meta.source),
    updatedAt: text(meta.updatedAt),
    modelVersion: text(meta.modelVersion),
    isDemo: Boolean(meta.isDemo),
    notes: Array.isArray(meta.notes)
      ? meta.notes.filter((n): n is string => typeof n === "string" && n.trim().length > 0)
      : [],
  };
}

function sanitizeSurvey(
  raw: SurveyPoint[],
  issues: DatasetIssue[]
): SurveyPoint[] {
  const list = Array.isArray(raw) ? raw : [];
  let invalid = 0;
  const cleaned: SurveyPoint[] = [];
  list.forEach((p) => {
    if (
      !p ||
      !isFiniteNum(p.md) ||
      !isFiniteNum(p.inc) ||
      !isFiniteNum(p.azi) ||
      p.md < 0
    ) {
      invalid += 1;
      return;
    }
    cleaned.push({
      md: p.md,
      inc: clamp(p.inc, 0, 180),
      azi: ((p.azi % 360) + 360) % 360,
    });
  });
  cleaned.sort((a, b) => a.md - b.md);
  const deduped: SurveyPoint[] = [];
  let duplicates = 0;
  cleaned.forEach((p) => {
    const last = deduped[deduped.length - 1];
    if (last && Math.abs(last.md - p.md) < 1e-6) {
      duplicates += 1;
      return;
    }
    deduped.push(p);
  });
  if (invalid > 0) {
    issues.push({
      level: "warn",
      field: "survey",
      message: `测斜表有 ${invalid} 个非法测点已忽略`,
    });
  }
  if (duplicates > 0) {
    issues.push({
      level: "warn",
      field: "survey",
      message: `测斜表有 ${duplicates} 个重复测深点，已保留首条`,
    });
  }
  if (deduped.length < 2) {
    issues.push({
      level: "error",
      field: "survey",
      message: "测斜有效测点不足 2 个，轨迹按兜底处理",
    });
    if (!deduped.length) {
      deduped.push({ md: 0, inc: 0, azi: 0 });
    }
  }
  return deduped;
}

function sanitizeCasings(
  raw: CasingSection[],
  totalDepthMd: number,
  issues: DatasetIssue[]
): CasingSection[] {
  const list = Array.isArray(raw) ? raw : [];
  let invalid = 0;
  let clamped = 0;
  const cleaned: CasingSection[] = [];
  list.forEach((c) => {
    if (
      !c ||
      !isFiniteNum(c.odMm) ||
      c.odMm <= 0 ||
      !isFiniteNum(c.shoeMd) ||
      c.shoeMd <= 0
    ) {
      invalid += 1;
      return;
    }
    let shoeMd = c.shoeMd;
    if (shoeMd > totalDepthMd) {
      shoeMd = totalDepthMd;
      clamped += 1;
    }
    let cementTopMd = isFiniteNum(c.cementTopMd) ? c.cementTopMd : 0;
    cementTopMd = clamp(cementTopMd, 0, shoeMd);
    // 钻头直径必须大于套管外径，缺失或异常时按 1.3 倍套管外径兜底
    const bitMm =
      isFiniteNum(c.bitMm) && c.bitMm > c.odMm ? c.bitMm : c.odMm * 1.3;
    cleaned.push({
      name: typeof c.name === "string" && c.name.trim() ? c.name : "套管",
      bitMm,
      odMm: c.odMm,
      shoeMd,
      cementTopMd,
      color: typeof c.color === "string" && c.color ? c.color : "#5c7a98",
    });
  });
  cleaned.sort((a, b) => a.shoeMd - b.shoeMd);
  if (invalid > 0) {
    issues.push({
      level: "warn",
      field: "casings",
      message: `套管表有 ${invalid} 条非法记录已忽略`,
    });
  }
  if (clamped > 0) {
    issues.push({
      level: "warn",
      field: "casings",
      message: `有 ${clamped} 层套管鞋深超过人工井底，已夹取到井底`,
    });
  }
  if (!cleaned.length) {
    issues.push({
      level: "error",
      field: "casings",
      message: "缺少有效套管数据，结构图仅显示油管",
    });
  }
  return cleaned;
}

function sanitizeColorScale(raw: ColorScale, issues: DatasetIssue[]): ColorScale {
  const sanitizePair = (
    pair: [number, number] | undefined,
    fallback: [number, number],
    label: string
  ): [number, number] => {
    if (
      !Array.isArray(pair) ||
      pair.length < 2 ||
      !isFiniteNum(pair[0]) ||
      !isFiniteNum(pair[1]) ||
      pair[0] >= pair[1]
    ) {
      issues.push({
        level: "warn",
        field: "colorScale",
        message: `${label}固定色标范围无效，已使用默认范围`,
      });
      return fallback;
    }
    return [pair[0], pair[1]];
  };
  const mode: ColorScaleMode = raw?.mode === "auto" ? "auto" : "fixed";
  return {
    mode,
    pressureMPa: sanitizePair(raw?.pressureMPa, [2, 15], "压力"),
    temperatureC: sanitizePair(raw?.temperatureC, [20, 65], "温度"),
  };
}

export interface NormalizeResult {
  dataset: WellDataset;
  issues: DatasetIssue[];
}

/** 数据集清洗与校验：任何脏数据不抛异常，只产生 issues */
export function normalizeDataset(raw: WellDataset): NormalizeResult {
  const issues: DatasetIssue[] = [];

  const meta = sanitizeMeta(raw?.meta ?? ({} as DatasetMeta));
  const survey = sanitizeSurvey(raw?.survey ?? [], issues);
  const surveyMaxMd = survey[survey.length - 1].md;

  let totalDepthMd = raw?.totalDepthMd;
  if (!isFiniteNum(totalDepthMd) || totalDepthMd <= 0) {
    issues.push({
      level: "error",
      field: "totalDepthMd",
      message: "人工井底 MD 无效，已按测斜末端处理",
    });
    totalDepthMd = surveyMaxMd;
  }
  if (Math.abs(totalDepthMd - surveyMaxMd) > 1e-6) {
    issues.push({
      level: "warn",
      field: "totalDepthMd",
      message: `人工井底 MD ${totalDepthMd} m 与测斜末端 MD ${surveyMaxMd} m 不一致，按较小值处理`,
    });
  }
  const bottomMd = Math.min(totalDepthMd, surveyMaxMd);

  const casings = sanitizeCasings(raw?.casings ?? [], totalDepthMd, issues);

  const rawTubing = raw?.tubing;
  let tubingBottom = isFiniteNum(rawTubing?.bottomMd)
    ? rawTubing.bottomMd
    : totalDepthMd;
  const clampedTubingBottom = clamp(tubingBottom, 0, totalDepthMd);
  if (clampedTubingBottom !== tubingBottom) {
    issues.push({
      level: "warn",
      field: "tubing",
      message: "油管底深超出井深范围，已夹取",
    });
  }
  tubingBottom = clampedTubingBottom;
  const tubing = {
    odMm:
      isFiniteNum(rawTubing?.odMm) && rawTubing.odMm > 0
        ? rawTubing.odMm
        : 88.9,
    bottomMd: tubingBottom,
    screenTopMd: clamp(
      isFiniteNum(rawTubing?.screenTopMd)
        ? rawTubing.screenTopMd
        : tubingBottom - 70,
      0,
      tubingBottom
    ),
    color:
      typeof rawTubing?.color === "string" && rawTubing.color
        ? rawTubing.color
        : "#2f74bd",
  };

  const rawPump = raw?.pump;
  let pumpMd = isFiniteNum(rawPump?.md) ? rawPump.md : 0;
  const clampedPumpMd = clamp(pumpMd, 0, tubing.bottomMd);
  if (clampedPumpMd !== pumpMd) {
    issues.push({
      level: "warn",
      field: "pump",
      message: "泵深超出油管底深范围，已夹取",
    });
  }
  pumpMd = clampedPumpMd;
  const pump = {
    name:
      typeof rawPump?.name === "string" && rawPump.name.trim()
        ? rawPump.name
        : "螺杆泵",
    md: pumpMd,
    color:
      typeof rawPump?.color === "string" && rawPump.color
        ? rawPump.color
        : "#f28c28",
  };

  const rawProfile = Array.isArray(raw?.profile) ? raw.profile : [];
  const profile: ProfilePointInput[] = [];
  let profileDropped = 0;
  let profileFixed = 0;
  rawProfile.forEach((p) => {
    if (!p || !isFiniteNum(p.md) || p.md < 0 || p.md > bottomMd) {
      profileDropped += 1;
      return;
    }
    const pressure = isFiniteNum(p.pressureMPa) ? p.pressureMPa : null;
    const temperature = isFiniteNum(p.temperatureC) ? p.temperatureC : null;
    if (pressure === null && temperature === null) {
      profileDropped += 1;
      return;
    }
    if (
      (p.pressureMPa != null && pressure === null) ||
      (p.temperatureC != null && temperature === null)
    ) {
      profileFixed += 1;
    }
    profile.push({ md: p.md, pressureMPa: pressure, temperatureC: temperature });
  });
  if (profileDropped > 0) {
    issues.push({
      level: "warn",
      field: "profile",
      message: `温压剖面有 ${profileDropped} 个无效点已忽略`,
    });
  }
  if (profileFixed > 0) {
    issues.push({
      level: "warn",
      field: "profile",
      message: `温压剖面有 ${profileFixed} 个异常数值已置空`,
    });
  }

  const colorScale = sanitizeColorScale(raw?.colorScale, issues);

  return {
    dataset: {
      meta,
      survey,
      totalDepthMd,
      casings,
      tubing,
      pump,
      profile,
      colorScale,
    },
    issues,
  };
}
