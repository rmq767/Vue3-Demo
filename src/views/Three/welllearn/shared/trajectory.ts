/**
 * WL01 · 井轨迹纯函数（核心 1：trajectoryAt）
 *
 * ============ 这一课在干什么（人话版） ============
 * 现场给的原始数据是「测斜表」：每个测点记录测深 MD、井斜角 inc、方位角 azi。
 *   - 测深 MD：沿着井眼量出来的长度；
 *   - 井斜角 inc：井眼偏离垂直向下的角度（0° = 垂直向下，90° = 水平）；
 *   - 方位角 azi：水平投影的方向（以 +x 为 0°）。
 * 画图需要的是「垂深 TVD + 水平位移 dis」，所以第一步永远是把测斜表积分成轨迹：
 *   dTVD = cos(inc) · dMD                     这一小步贡献的垂深
 *   dS   = sin(inc) · dMD                     这一小步贡献的水平位移
 *   dx = dS · cos(azi)，dz = dS · sin(azi)    水平位移按方位角分解
 *   dis = √(dx² + dz²)                        水平面闭合距
 * 这和 GisLearn/shared/trajectory.ts 的 buildTrajectory 是同一套算法。
 *
 * 本课的演示测斜表 SURVEY（非真实工区，方位角恒为 0°，井眼在垂直平面内）：
 *   MD 0        inc 0°     直井段
 *   MD 400      inc 0°     造斜点（KOP），以下开始造斜
 *   MD 1970.8   inc 90°    造斜结束，进入水平段（造斜率恒定：曲率半径 1000 m）
 *   MD 3588     inc 90°    完钻井深
 * 测点之间井斜角 / 方位角按 MD 线性变化。恒曲率造斜段积分出来正好是 90° 圆弧：
 * 圆心 (dis = 1000, tvd = 400)，半径 1000 m，所以能用圆弧公式核对结果。
 *
 * ============ 你要实现（核心 1） ============
 *   trajectoryAt(md) —— 给定测深，返回 { md, tvd, dis }
 *
 * 步骤：
 *   0. 先把 md 夹到 [0, BOTTOM_MD] 范围里；
 *   1. 在测斜表 SURVEY 里找到 md 所在区间，对 inc / azi 做线性插值，得到该处角度（度 → 弧度）；
 *   2. 从 MD 0 积分到 md：把区间切成小步（例如 2 m），每步用步中点角度算
 *      dTVD = cos(inc) · dmd、dS = sin(inc) · dmd，再按方位角累加到 dx / dz；
 *   3. 返回 { md: 夹紧后的值, tvd, dis: √(dx² + dz²) }。
 *   （推荐在模块加载时把整张测斜表积分成一条累计轨迹表，trajectoryAt 只按 MD 查表插值，
 *    这样 samplePath 反复调用不会每次都从头积分。）
 *
 * 常见坑：
 *   - 三角函数只认弧度，不要直接拿「度」去算；
 *   - 测点之间要做插值，不能只按测点取值，否则造斜段会变成折线；
 *   - 方位角恒为 0° 时 dis 就等于累计水平位移，但还是要按 dx/dz 分解，换个方位角也能算对；
 *   - 返回值里的 md 也用夹紧后的值，避免越界采样得到怪坐标。
 *
 * 验收（页面右下自检 + 单测都会检查）：
 *   - trajectoryAt(0)      → tvd 0,     dis 0
 *   - trajectoryAt(400)    → tvd 400,   dis 0
 *   - trajectoryAt(1970.8) → tvd≈1400,  dis≈1000
 *   - trajectoryAt(3588)   → tvd 1400,  dis≈2617.2
 */

export interface PathPoint {
  /** 测深（m） */
  md: number;
  /** 垂深（m，向下为正） */
  tvd: number;
  /** 水平位移（m） */
  dis: number;
}

/** 测斜点（现场原始数据：测深 + 井斜角 + 方位角） */
export interface SurveyPoint {
  /** 测深（m） */
  md: number;
  /** 井斜角（°，0 = 垂直向下，90 = 水平） */
  inc: number;
  /** 方位角（°，以 +x 为 0） */
  azi: number;
}

/** 完钻井深（m） */
export const BOTTOM_MD = 3588;
/** 造斜点测深（m） */
export const KICKOFF_MD = 400;
/** 造斜段曲率半径（m） */
export const BUILD_RADIUS = 1000;
/** 水平段垂深（m） */
export const HORIZONTAL_TVD = 1400;
/** 造斜结束、进入水平段的测深（m）≈ 1970.8 */
export const BUILD_END_MD = KICKOFF_MD + (Math.PI / 2) * BUILD_RADIUS;
export const PUMP_MD = 1020;
export const TUBING_BOTTOM_MD = 1150;

/**
 * 已给出：演示测斜表（非真实工区）
 * 直井 → 恒曲率 90° 造斜（R = 1000 m）→ 水平段，方位角恒为 0°。
 */
export const SURVEY: SurveyPoint[] = [
  { md: 0, inc: 0, azi: 0 },
  { md: KICKOFF_MD, inc: 0, azi: 0 },
  { md: BUILD_END_MD, inc: 90, azi: 0 },
  { md: BOTTOM_MD, inc: 90, azi: 0 },
];

/** 积分步长（m）：每 2 m 切一小段，用这一段的中点角度近似方向 */
const STEP = 2;
/** 角度 → 弧度（三角函数只认弧度） */
const DEG_TO_RAD = Math.PI / 180;

/**
 * 在测斜表 SURVEY 中按测深做线性插值，返回该处的井斜角 / 方位角（弧度）。
 * 测点之间默认井斜角、方位角随测深均匀变化。
 */
function surveyAt(md: number): { inc: number; azi: number } {
  // 1. 找到 md 落在的区间 [a, b]（最后一段兜底，避免越界）
  let i = 0;
  while (i < SURVEY.length - 2 && md > SURVEY[i + 1].md) i += 1;
  const a = SURVEY[i];
  const b = SURVEY[i + 1];

  // 2. 算出 md 在区间里的比例：0 = 刚好在 a 点，1 = 刚好在 b 点
  const t = Math.min(Math.max((md - a.md) / (b.md - a.md), 0), 1);

  // 3. 线性插值后把「度」转成「弧度」
  return {
    inc: (a.inc + (b.inc - a.inc) * t) * DEG_TO_RAD,
    azi: (a.azi + (b.azi - a.azi) * t) * DEG_TO_RAD,
  };
}

/**
 * 核心 1：把测斜表从井口积分到指定测深，返回 { md, tvd, dis }。
 *   dTVD = cos(inc) · dMD
 *   dS   = sin(inc) · dMD（再按方位角分解到水平面 x / z）
 */
export function trajectoryAt(md: number): PathPoint {
  // 先把测深夹到合法范围 [0, BOTTOM_MD]
  const m = Math.min(Math.max(md, 0), BOTTOM_MD);

  let tvd = 0; // 累计垂深
  let x = 0; // 水平面 x 方向累计位移
  let z = 0; // 水平面 z 方向累计位移

  // 从井口 (MD = 0) 一小步一小步积分到 md
  for (let d = 0; d < m; d += STEP) {
    const next = Math.min(d + STEP, m); // 最后一步不足 STEP 时收口到 m
    const dmd = next - d; // 这一小步的测深长度

    // 取这一步中点处的角度：比用端点角度更接近真实弧线
    const { inc, azi } = surveyAt((d + next) / 2);

    // 这一小步贡献的垂深和水平位移
    const dTvd = Math.cos(inc) * dmd;
    const dS = Math.sin(inc) * dmd;

    // 水平位移按方位角分解到 x / z，累加到总位移上
    tvd += dTvd;
    x += dS * Math.cos(azi);
    z += dS * Math.sin(azi);
  }

  // 水平位移取水平面闭合距；方位角恒为 0° 时就是累计水平位移
  return { md: m, tvd, dis: Math.hypot(x, z) };
}

/**
 * 已给出：按测深步长采样轨迹（包含起止点），供圆管扫掠和二维折线使用。
 * 注意：它依赖你实现的 trajectoryAt，所以 trajectoryAt 没写好时采样结果也会不对。
 */
export function samplePath(
  mdStart: number,
  mdEnd: number,
  step = 8,
): PathPoint[] {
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

