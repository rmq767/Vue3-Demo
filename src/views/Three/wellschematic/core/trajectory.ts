import type { SurveyPoint, Trajectory, TrajectoryPoint } from "./types";

/**
 * 井眼轨迹 · 最小曲率法
 * 约定：inc 0 = 垂直向下，90 = 水平；azi 0 = +x 方向，x 为主位移方向、z 为侧向。
 * 测点间井斜角 / 方位角按 MD 线性插值，再以 2 m 子步做最小曲率法积分。
 */

const DEG = Math.PI / 180;
const MD_STEP = 2;

export interface SurveyAngle {
  /** 井斜角（°，0 = 垂直向下） */
  inc: number;
  /** 方位角（°，0 = +x 方向） */
  azi: number;
}

/** 测斜表线性插值：给定测深返回该处井斜角 / 方位角（度） */
export function surveyAngleAt(survey: SurveyPoint[], md: number): SurveyAngle {
  if (!survey.length) return { inc: 0, azi: 0 };
  if (survey.length === 1) {
    return { inc: survey[0].inc, azi: survey[0].azi };
  }
  const m = Math.min(Math.max(md, survey[0].md), survey[survey.length - 1].md);
  let i = 0;
  while (i < survey.length - 2 && m > survey[i + 1].md) i += 1;
  const a = survey[i];
  const b = survey[i + 1];
  const span = b.md - a.md;
  const t = span <= 0 ? 0 : Math.min(Math.max((m - a.md) / span, 0), 1);
  return {
    inc: a.inc + (b.inc - a.inc) * t,
    azi: a.azi + (b.azi - a.azi) * t,
  };
}

function minimumCurvatureFactor(
  i1: number,
  i2: number,
  a1: number,
  a2: number
): number {
  const cosBeta =
    Math.cos(i1) * Math.cos(i2) +
    Math.sin(i1) * Math.sin(i2) * Math.cos(a2 - a1);
  const beta = Math.acos(Math.min(Math.max(cosBeta, -1), 1));
  if (beta < 1e-9) return 1;
  return (2 / beta) * Math.tan(beta / 2);
}

/** 把测斜表按 2 m 子步做最小曲率法积分，生成累计轨迹表 */
export function buildTrajectory(survey: SurveyPoint[]): Trajectory {
  const maxMd = survey.length ? survey[survey.length - 1].md : 0;
  const points: TrajectoryPoint[] = [{ md: 0, tvd: 0, x: 0, z: 0, dis: 0 }];
  if (maxMd <= 0) {
    return { points, step: MD_STEP, maxMd: 0 };
  }

  let tvd = 0;
  let x = 0;
  let z = 0;
  const steps = Math.ceil(maxMd / MD_STEP);
  for (let i = 0; i < steps; i += 1) {
    const md = i * MD_STEP;
    const nextMd = Math.min(md + MD_STEP, maxMd);
    const dm = nextMd - md;
    const s1 = surveyAngleAt(survey, md);
    const s2 = surveyAngleAt(survey, nextMd);
    const i1 = s1.inc * DEG;
    const i2 = s2.inc * DEG;
    const a1 = s1.azi * DEG;
    const a2 = s2.azi * DEG;
    const rf = minimumCurvatureFactor(i1, i2, a1, a2);
    tvd += ((dm / 2) * (Math.cos(i1) + Math.cos(i2)) * rf);
    x +=
      ((dm / 2) * (Math.sin(i1) * Math.cos(a1) + Math.sin(i2) * Math.cos(a2)) * rf);
    z +=
      ((dm / 2) * (Math.sin(i1) * Math.sin(a1) + Math.sin(i2) * Math.sin(a2)) * rf);
    points.push({ md: nextMd, tvd, x, z, dis: Math.hypot(x, z) });
  }
  return { points, step: MD_STEP, maxMd };
}

/** 给定测深 MD，返回轨迹上的 TVD / 坐标 / 水平位移（越界夹取） */
export function trajectoryAt(traj: Trajectory, md: number): TrajectoryPoint {
  const m = Math.min(Math.max(md, 0), traj.maxMd);
  const { points, step } = traj;
  if (points.length < 2) return { ...points[0] };
  const index = Math.min(Math.floor(m / step), points.length - 2);
  const a = points[index];
  const b = points[index + 1];
  const t =
    b.md === a.md ? 0 : Math.min(Math.max((m - a.md) / (b.md - a.md), 0), 1);
  return {
    md: m,
    tvd: a.tvd + (b.tvd - a.tvd) * t,
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    dis: a.dis + (b.dis - a.dis) * t,
  };
}

/** 按步长采样轨迹（包含起止点），用于绘制管线与二维折线 */
export function sampleTrajectory(
  traj: Trajectory,
  mdStart: number,
  mdEnd: number,
  step = 8
): TrajectoryPoint[] {
  const start = Math.min(Math.max(mdStart, 0), traj.maxMd);
  const end = Math.min(Math.max(mdEnd, 0), traj.maxMd);
  const points: TrajectoryPoint[] = [];
  if (end <= start) return [trajectoryAt(traj, start)];
  for (let md = start; md < end; md += step) {
    points.push(trajectoryAt(traj, md));
  }
  points.push(trajectoryAt(traj, end));
  return points;
}
