import { describe, expect, it } from "vitest";
import { buildAnnotations, casingShoeMd } from "./annotations";
import { createWellContext } from "./context";
import { DEMO_DATASET, normalizeDataset } from "./dataset";
import type { WellDataset } from "./types";

describe("wellschematic · 数据集清洗与校验", () => {
  it("演示数据集无 issue", () => {
    const ctx = createWellContext(DEMO_DATASET);
    expect(ctx.issues).toEqual([]);
    expect(ctx.dataset.casings).toHaveLength(4);
    expect(ctx.bottomMd).toBe(3588);
    expect(ctx.dataset.survey).toHaveLength(15);
  });

  it("乱序 / 重复 / 非法测斜被整理并产生提示", () => {
    const dirty: WellDataset = {
      ...DEMO_DATASET,
      survey: [
        { md: 1000, inc: 30, azi: 400 },
        { md: 0, inc: 0, azi: 0 },
        { md: 1000, inc: 10, azi: 10 },
        { md: 500, inc: Number.NaN, azi: 0 },
      ],
      totalDepthMd: 1000,
    };
    const { dataset, issues } = normalizeDataset(dirty);
    expect(dataset.survey.map((p) => p.md)).toEqual([0, 1000]);
    expect(dataset.survey[1].azi).toBeCloseTo(40, 5);
    expect(issues.some((i) => i.field === "survey" && i.level === "warn")).toBe(
      true
    );
  });

  it("套管鞋超井深、泵深超油管底被夹取并提示", () => {
    const dirty: WellDataset = {
      ...DEMO_DATASET,
      totalDepthMd: 3588,
      casings: DEMO_DATASET.casings.map((c, index) =>
        index === 3 ? { ...c, shoeMd: 9999 } : c
      ),
      pump: { ...DEMO_DATASET.pump, md: 3000 },
    };
    const { dataset, issues } = normalizeDataset(dirty);
    const lastCasing = dataset.casings[dataset.casings.length - 1];
    expect(lastCasing.shoeMd).toBe(3588);
    expect(dataset.pump.md).toBe(dataset.tubing.bottomMd);
    expect(issues.some((i) => i.field === "casings")).toBe(true);
    expect(issues.some((i) => i.field === "pump")).toBe(true);
  });

  it("剖面越界与非法值被过滤，不抛异常", () => {
    const dirty: WellDataset = {
      ...DEMO_DATASET,
      profile: [
        { md: 0, pressureMPa: 2.0, temperatureC: 22.3 },
        { md: 9999, pressureMPa: 1.0, temperatureC: 20.0 },
        { md: 500, pressureMPa: Number.NaN, temperatureC: 30.0 },
        { md: 600, pressureMPa: null, temperatureC: null },
      ],
    };
    const ctx = createWellContext(dirty);
    expect(ctx.profile.map((p) => p.md)).toEqual([0, 500]);
    expect(ctx.profile[1].pressureMPa).toBeNull();
    expect(ctx.issues.some((i) => i.field === "profile")).toBe(true);
  });

  it("套管鞋与人工井底深度不同，标注不重复", () => {
    const ctx = createWellContext(DEMO_DATASET);
    const annotations = buildAnnotations(ctx, "structure");
    const shoe = annotations.find((a) => a.key === "casingShoe");
    const bottom = annotations.find((a) => a.key === "wellBottom");
    expect(casingShoeMd(ctx)).toBe(3575);
    expect(shoe?.md).toBe(3575);
    expect(shoe?.title).toBe("生产套管鞋");
    expect(bottom?.md).toBe(3588);
    expect(bottom?.title).toBe("人工井底");
    expect(shoe?.md).not.toBe(bottom?.md);
  });

  it("开次参数合理：钻头直径大于套管外径，造斜点位于表层套管鞋之下", () => {
    const ctx = createWellContext(DEMO_DATASET);
    const casings = ctx.dataset.casings;
    expect(casings).toHaveLength(4);
    casings.forEach((c) => {
      expect(c.bitMm).toBeGreaterThan(c.odMm);
    });
    const surface = casings.find((c) => c.name === "表层套管")!;
    expect(surface.shoeMd).toBeLessThan(400); // 造斜点 MD 400 m
    const lastShoe = casings[casings.length - 1].shoeMd;
    expect(ctx.bottomMd - lastShoe).toBeGreaterThan(0);
    expect(ctx.bottomMd - lastShoe).toBeLessThanOrEqual(20);
    expect(ctx.dataset.tubing.screenTopMd).toBeGreaterThan(ctx.dataset.pump.md);
  });
});
