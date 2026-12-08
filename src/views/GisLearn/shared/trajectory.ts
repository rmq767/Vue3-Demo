/**
 * 井轨迹的纯函数：测斜数据 → 三维坐标
 *
 * dTVD = cos(inc) · dMD   这一小步贡献的垂深
 * dS   = sin(inc) · dMD   这一小步贡献的水平位移
 *
 * 水平位移再按方位角分解到水平面（azi 以 +x 为 0°）：
 *   dx = dS · cos(azi)
 *   dz = dS · sin(azi)
 *   dy = -dTVD              场景里 y 向下为负
 */

import * as THREE from "three";

export interface SurveyPoint {
  /** 测深（m） */
  md: number;
  /** 井斜角（°） */
  inc: number;
  /** 方位角（°，以 +x 为 0） */
  azi: number;
}

export function buildTrajectory(survey: SurveyPoint[]): THREE.Vector3[] {
  // 步长越小越接近真实积分；20 m 在精度和点数之间比较平衡
  const STEP = 20;
  if (survey.length < 2) return [];

  const endMd = survey[survey.length - 1].md;

  /**
   * 在任意测深 md 处插值出井斜 / 方位角（返回弧度）。
   * 测点之间 inc / azi 视为线性变化：
   *   1. 找到 md 落在的区间 [prev, next]
   *   2. 比例 t = (md - prev.md) / (next.md - prev.md)
   *   3. 线性插值，再把“度”转成“弧度”（三角函数只认弧度）
   */
  const sampleAt = (md: number) => {
    let i = 0;
    while (i < survey.length - 2 && md > survey[i + 1].md) i += 1;

    const prev = survey[i];
    const next = survey[i + 1];
    const t = THREE.MathUtils.clamp((md - prev.md) / (next.md - prev.md), 0, 1);

    return {
      inc: THREE.MathUtils.degToRad(prev.inc + (next.inc - prev.inc) * t),
      azi: THREE.MathUtils.degToRad(prev.azi + (next.azi - prev.azi) * t),
    };
  };

  // points[i] 保存“走到第 i 步之后”的位置，首点固定在井口
  const points: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
  let md = 0;

  while (md < endMd) {
    // 正常一步 20 m；接近井底时最后一步不足 20 m，用 endMd 收口
    const nextMd = Math.min(md + STEP, endMd);
    const dMd = nextMd - md;

    // 取区间中点角：inc 在区间内线性变化，中点角比端点角更接近真实积分
    const { inc, azi } = sampleAt((md + nextMd) / 2);

    // 这一小步拆成两个分量：垂深、水平位移
    const dTvd = Math.cos(inc) * dMd;
    const dHoriz = Math.sin(inc) * dMd;
    const last = points[points.length - 1];

    // 水平位移按方位角拆到 x / z，并在上一点的基础上累加
    points.push(
      new THREE.Vector3(
        last.x + dHoriz * Math.cos(azi),
        last.y - dTvd,
        last.z + dHoriz * Math.sin(azi),
      ),
    );

    md = nextMd;
  }

  return points;
}
