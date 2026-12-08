import { describe, expect, it } from "vitest";
import { computeCost } from "./cost";

describe("computeCost", () => {
  it("算出 CX-1 的累计投资与综合单价", () => {
    const result = computeCost({ type: "vertical", td: 3120 });

    expect(result.total).toBeCloseTo(1549.2, 5);
    expect(result.perMeter).toBeCloseTo(4965.38, 1);
    expect(result.points[0]).toEqual({ depth: 0, cost: 370 });
    expect(result.points.at(-1)?.depth).toBe(3120);
    expect(result.points.at(-1)?.cost).toBeCloseTo(result.total, 6);
  });

  it("完钻井深不是 20 的倍数时，末端点仍落在井底", () => {
    const result = computeCost({ type: "vertical", td: 3125 });
    const last = result.points.at(-1);

    expect(last?.depth).toBe(3125);
    expect(last?.cost).toBeCloseTo(1551.5, 5);
  });

  it("定向井/水平井因井型系数与试油费用更贵", () => {
    const vertical = computeCost({ type: "vertical", td: 3480 });
    const directional = computeCost({ type: "directional", td: 3480 });

    expect(directional.total).toBeGreaterThan(vertical.total);
  });

  it("累计投资随井深单调不减", () => {
    const result = computeCost({ type: "horizontal", td: 3860 });

    for (let i = 1; i < result.points.length; i += 1) {
      expect(result.points[i].cost).toBeGreaterThanOrEqual(
        result.points[i - 1].cost,
      );
    }
  });
});
