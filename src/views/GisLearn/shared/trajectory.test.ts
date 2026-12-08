import { describe, expect, it } from "vitest";
import { buildTrajectory, type SurveyPoint } from "./trajectory";

const SURVEY: SurveyPoint[] = [
  { md: 0, inc: 0, azi: 30 },
  { md: 600, inc: 0, azi: 30 },
  { md: 1400, inc: 0, azi: 30 },
  { md: 1900, inc: 45, azi: 30 },
  { md: 2250, inc: 45, azi: 30 },
  { md: 2600, inc: 45, azi: 30 },
];

describe("buildTrajectory", () => {
  it("从井口起、到井底止，TVD 与水平位移符合预期", () => {
    const points = buildTrajectory(SURVEY);

    expect(points).toHaveLength(131);
    expect(points[0].toArray()).toEqual([0, 0, 0]);

    const last = points.at(-1)!;
    const tvd = Math.abs(last.y);
    const lateral = Math.hypot(last.x, last.z);

    // 课程验收口径：TVD ≈ 2345 m，水平位移 ≈ 681 m（±5%）
    expect(tvd).toBeGreaterThan(2345 * 0.95);
    expect(tvd).toBeLessThan(2345 * 1.05);
    expect(lateral).toBeGreaterThan(681 * 0.95);
    expect(lateral).toBeLessThan(681 * 1.05);
  });

  it("井深方向单调向下", () => {
    const points = buildTrajectory(SURVEY);

    for (let i = 1; i < points.length; i += 1) {
      expect(points[i].y).toBeLessThanOrEqual(points[i - 1].y + 1e-9);
    }
  });

  it("测点少于两个时返回空数组", () => {
    expect(buildTrajectory([])).toEqual([]);
    expect(buildTrajectory([{ md: 0, inc: 0, azi: 0 }])).toEqual([]);
  });
});
