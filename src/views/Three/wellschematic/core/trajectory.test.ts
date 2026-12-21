import { describe, expect, it } from "vitest";
import { buildTrajectory, sampleTrajectory, trajectoryAt } from "./trajectory";

describe("wellschematic · 最小曲率法轨迹", () => {
  it("垂直井：TVD 等于 MD，水平位移为 0", () => {
    const traj = buildTrajectory([
      { md: 0, inc: 0, azi: 0 },
      { md: 500, inc: 0, azi: 0 },
    ]);
    const p = trajectoryAt(traj, 500);
    expect(p.tvd).toBeCloseTo(500, 3);
    expect(p.dis).toBeCloseTo(0, 3);
    expect(traj.maxMd).toBe(500);
  });

  it("恒曲率 90° 造斜（R=1000 m）：末端垂深与位移与解析解误差 < 1 m", () => {
    const R = 1000;
    const kickoff = 400;
    const buildEnd = kickoff + (Math.PI / 2) * R;
    const traj = buildTrajectory([
      { md: 0, inc: 0, azi: 0 },
      { md: kickoff, inc: 0, azi: 0 },
      { md: buildEnd, inc: 90, azi: 0 },
    ]);
    const p = trajectoryAt(traj, buildEnd);
    expect(Math.abs(p.tvd - (kickoff + R))).toBeLessThan(1);
    expect(Math.abs(p.dis - R)).toBeLessThan(1);
    expect(Math.abs(p.x - R)).toBeLessThan(1);
    expect(Math.abs(p.z)).toBeLessThan(1);
  });

  it("方位变化：水平段沿方位方向位移正确，垂深不再增加", () => {
    const traj = buildTrajectory([
      { md: 0, inc: 90, azi: 0 },
      { md: 500, inc: 90, azi: 0 },
      { md: 1000, inc: 90, azi: 90 },
    ]);
    const mid = trajectoryAt(traj, 500);
    expect(mid.x).toBeCloseTo(500, 1);
    expect(mid.z).toBeCloseTo(0, 1);
    expect(mid.tvd).toBeCloseTo(0, 1);

    const end = trajectoryAt(traj, 1000);
    expect(end.dis).toBeGreaterThan(500);
    expect(end.x).toBeGreaterThan(500);
    expect(end.z).toBeGreaterThan(0);
    expect(end.tvd).toBeCloseTo(0, 1);
  });

  it("trajectoryAt 越界夹取；sampleTrajectory 包含起止点", () => {
    const traj = buildTrajectory([
      { md: 0, inc: 0, azi: 0 },
      { md: 100, inc: 0, azi: 0 },
    ]);
    expect(trajectoryAt(traj, -50).md).toBe(0);
    expect(trajectoryAt(traj, 999).md).toBe(100);

    const pts = sampleTrajectory(traj, 10, 50, 10);
    expect(pts[0].md).toBeCloseTo(10, 5);
    expect(pts[pts.length - 1].md).toBeCloseTo(50, 5);
    expect(pts.length).toBeGreaterThanOrEqual(2);
  });
});
