import { describe, expect, it } from "vitest";
import { buildLegend } from "./annotations";
import { createWellContext } from "./context";
import { DEMO_DATASET } from "./dataset";
import { GRAY, PRESSURE_STOPS, TEMP_STOPS, rampRgb } from "./palette";
import { colorAtMd, getDomain, sampleMetric } from "./profile";
import type { WellDataset } from "./types";

const ctx = createWellContext(DEMO_DATASET);
const emptyCtx = createWellContext({
  ...DEMO_DATASET,
  profile: [],
} as WellDataset);

describe("wellschematic · 温压剖面与色标", () => {
  it("泵出口 / 入口同 MD 取出口点", () => {
    expect(sampleMetric(ctx, "pressure", 1020)).toBeCloseTo(12.8, 5);
    expect(sampleMetric(ctx, "temperature", 1020)).toBeCloseTo(57.4, 5);
    const outlet = ctx.validPoints.temperatureC.find((p) => p.md === 1020);
    expect(outlet?.value).toBeCloseTo(57.4, 5);
    // 泵出口温度高于入口
    const pumpTemp = ctx.profile
      .filter((p) => p.md === 1020)
      .map((p) => p.temperatureC ?? Number.NaN);
    expect(pumpTemp).toHaveLength(2);
    expect(pumpTemp[0]).toBeGreaterThan(pumpTemp[1]);
  });

  it("线性插值正确，超出剖面范围返回 null（灰尾）", () => {
    expect(sampleMetric(ctx, "pressure", 100)).toBeCloseTo(3.1, 5);
    expect(sampleMetric(ctx, "pressure", 2900)).toBeNull();
    expect(sampleMetric(ctx, "temperature", 2900)).toBeNull();
    expect(sampleMetric(ctx, "structure", 0)).toBeNull();
  });

  it("getDomain：fixed 用配置域、auto 用数据范围、无有效点返回 null", () => {
    const fixed = getDomain(ctx, "pressure", "fixed");
    expect(fixed).toEqual({ metric: "pressureMPa", min: 2, max: 15, mode: "fixed" });

    const auto = getDomain(ctx, "pressure", "auto");
    expect(auto?.mode).toBe("auto");
    expect(auto?.min).toBeCloseTo(2, 5);
    expect(auto?.max).toBeCloseTo(14.5, 5);

    const tempAuto = getDomain(ctx, "temperature", "auto");
    expect(tempAuto?.min).toBeCloseTo(22.3, 5);
    expect(tempAuto?.max).toBeCloseTo(62.2, 5);

    expect(getDomain(ctx, "structure", "auto")).toBeNull();
    expect(getDomain(emptyCtx, "pressure", "fixed")).toBeNull();
  });

  it("colorAtMd：端点映射到色带两端，null 值返回灰", () => {
    const auto = getDomain(ctx, "pressure", "auto")!;
    expect(colorAtMd(ctx, "pressure", 0, auto).color).toEqual(rampRgb("pressureMPa", 0));
    expect(colorAtMd(ctx, "pressure", 2818.5, auto).color).toEqual(
      rampRgb("pressureMPa", 1)
    );
    expect(rampRgb("pressureMPa", 0)).toEqual({ r: 68, g: 1, b: 84 });
    expect(rampRgb("pressureMPa", 1)).toEqual({ r: 253, g: 231, b: 37 });

    const graySample = colorAtMd(ctx, "pressure", 3400, auto);
    expect(graySample.gray).toBe(true);
    expect(graySample.color).toEqual(GRAY);

    expect(colorAtMd(ctx, "pressure", 0, null).gray).toBe(true);
    expect(PRESSURE_STOPS.length).toBeGreaterThan(2);
    expect(TEMP_STOPS.length).toBeGreaterThan(2);
  });

  it("buildLegend：标题 / 单位 / 灰尾说明 / 空态", () => {
    const domain = getDomain(ctx, "pressure", "fixed");
    const info = buildLegend(ctx, "pressure", domain);
    expect(info.visible).toBe(true);
    expect(info.empty).toBe(false);
    expect(info.title).toBe("油管内压力");
    expect(info.unit).toBe("MPa");
    expect(info.minLabel).toBe("2.00");
    expect(info.maxLabel).toBe("15.00");
    expect(info.note).toContain("灰色尾段");
    expect(info.note).toContain("2,818.5");
    expect(info.note).toContain("固定色标");

    const autoInfo = buildLegend(ctx, "temperature", getDomain(ctx, "temperature", "auto"));
    expect(autoInfo.title).toBe("流体温度");
    expect(autoInfo.note).toContain("自适应色标");

    const emptyInfo = buildLegend(emptyCtx, "pressure", null);
    expect(emptyInfo.empty).toBe(true);
    expect(emptyInfo.note).toContain("暂无");

    const structureInfo = buildLegend(ctx, "structure", null);
    expect(structureInfo.visible).toBe(false);
  });
});
