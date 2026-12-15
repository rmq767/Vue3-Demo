/**
 * 阶段 6 验收脚本：做完 engineering.ts 的 3 个核心函数后，
 * 把下面的 describe.skip 改成 describe，运行：
 *   npx vitest run src/views/GisCapstone/shared/engineering.test.ts
 */
import { describe, expect, it } from "vitest";
import {
  buildQualityGate,
  classifyRenderError,
  resolveDegradePlan,
  type DegradeContext,
  type QualityGateCheck,
} from "./engineering";

const NORMAL: DegradeContext = {
  webgl2Supported: true,
  imageryReachable: true,
  memoryPressure: "low",
  prefersReducedMotion: false,
};

describe.skip("engineering 工程化交付（实现后去掉 .skip 验收）", () => {
  it("渲染错误归类：上下文丢失优先于 WebGL 不可用", () => {
    expect(classifyRenderError({ message: "WebGL context lost" })).toBe(
      "CONTEXT_LOST",
    );
    expect(classifyRenderError({ code: "CONTEXT_LOST" })).toBe("CONTEXT_LOST");
    expect(
      classifyRenderError({ message: "Failed to create WebGL2 context" }),
    ).toBe("WEBGL_UNAVAILABLE");
    expect(classifyRenderError({ message: "WMTS tile request 502" })).toBe(
      "IMAGERY_FAILED",
    );
    expect(classifyRenderError({ message: "GLTFLoader: failed to parse glb" })).toBe(
      "MODEL_FAILED",
    );
    expect(classifyRenderError({ message: "something odd happened" })).toBe(
      "UNKNOWN",
    );
    expect(classifyRenderError({})).toBe("UNKNOWN");
  });

  it("降级计划：正常环境保持全功能", () => {
    const plan = resolveDegradePlan(NORMAL);
    expect(plan.mode).toBe("full");
    expect(plan.useImagery).toBe(true);
    expect(plan.pixelRatioCap).toBe(2);
    expect(plan.enableAnimation).toBe(true);
    expect(plan.notes).toEqual([]);
  });

  it("降级计划：无 WebGL2 直接走静态兜底", () => {
    const plan = resolveDegradePlan({ ...NORMAL, webgl2Supported: false });
    expect(plan.mode).toBe("fallback");
    expect(plan.useImagery).toBe(false);
    expect(plan.pixelRatioCap).toBe(1);
    expect(plan.enableAnimation).toBe(false);
    expect(plan.notes.length).toBeGreaterThanOrEqual(2);
  });

  it("降级计划：底图不可用 / 内存高压 / 减少动效", () => {
    const noImagery = resolveDegradePlan({ ...NORMAL, imageryReachable: false });
    expect(noImagery.mode).toBe("degraded");
    expect(noImagery.useImagery).toBe(false);
    expect(noImagery.enableAnimation).toBe(true);
    expect(noImagery.notes.join(" ")).toContain("底图");

    const highMemory = resolveDegradePlan({ ...NORMAL, memoryPressure: "high" });
    expect(highMemory.mode).toBe("degraded");
    expect(highMemory.pixelRatioCap).toBe(1);
    expect(highMemory.enableAnimation).toBe(false);
    expect(highMemory.notes.join(" ")).toContain("内存");

    const reduced = resolveDegradePlan({ ...NORMAL, prefersReducedMotion: true });
    expect(reduced.mode).toBe("full");
    expect(reduced.enableAnimation).toBe(false);
    expect(reduced.notes.join(" ")).toContain("动效");
  });

  it("质量门禁：必选项失败阻塞，可选项失败只警告", () => {
    const checks: QualityGateCheck[] = [
      { id: "tsc", label: "类型检查", required: true, passed: true },
      { id: "unit", label: "核心单测", required: true, passed: false },
      { id: "perf", label: "性能预算", required: false, passed: false },
      { id: "docs", label: "注释完整", required: false, passed: true },
    ];
    const report = buildQualityGate(checks);
    expect(report.passed).toBe(false);
    expect(report.blockers).toEqual(["核心单测"]);
    expect(report.warnings).toEqual(["性能预算"]);

    const allRequiredPassed = buildQualityGate(
      checks.map((c) => (c.required ? { ...c, passed: true } : c)),
    );
    expect(allRequiredPassed.passed).toBe(true);
    expect(allRequiredPassed.blockers).toEqual([]);
    expect(allRequiredPassed.warnings).toEqual(["性能预算"]);
    expect(buildQualityGate([])).toEqual({
      passed: true,
      blockers: [],
      warnings: [],
    });
  });
});
