/**
 * 阶段 5 验收脚本：做完 performance.ts 的 3 个核心函数后，
 * 把下面的 describe.skip 改成 describe，运行：
 *   npx vitest run src/views/GisCapstone/shared/performance.test.ts
 */
import { describe, expect, it } from "vitest";
import {
  assignLodLevel,
  splitIntoChunks,
  summarizeFrameTimes,
} from "./performance";

describe.skip("performance 性能与规模化（实现后去掉 .skip 验收）", () => {
  it("按固定大小分块，最后一块可以不满", () => {
    expect(splitIntoChunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(splitIntoChunks([], 3)).toEqual([]);
    expect(splitIntoChunks(["a", "b"], 5)).toEqual([["a", "b"]]);
    expect(() => splitIntoChunks([1, 2], 0)).toThrow();
    expect(() => splitIntoChunks([1, 2], -3)).toThrow();
    expect(() => splitIntoChunks([1, 2], 1.5)).toThrow();
  });

  it("LOD 分级：边界值归到更精细的一级", () => {
    expect(assignLodLevel(0, 100, 500)).toBe(0);
    expect(assignLodLevel(100, 100, 500)).toBe(0);
    expect(assignLodLevel(101, 100, 500)).toBe(1);
    expect(assignLodLevel(500, 100, 500)).toBe(1);
    expect(assignLodLevel(501, 100, 500)).toBe(2);
    expect(assignLodLevel(-5, 100, 500)).toBe(0);
  });

  it("帧耗时统计：avg / p95 / max，且不修改原数组", () => {
    const input = [10, 10, 10, 10, 100];
    const copy = [...input];
    const stats = summarizeFrameTimes(input);
    expect(stats.avg).toBeCloseTo(28, 5);
    expect(stats.p95).toBe(100);
    expect(stats.max).toBe(100);
    expect(stats.samples).toBe(5);
    expect(input).toEqual(copy);
    expect(summarizeFrameTimes([])).toEqual({
      avg: 0,
      p95: 0,
      max: 0,
      samples: 0,
    });
  });

  it("都是同一帧耗时时 p95 等于该值", () => {
    const stats = summarizeFrameTimes([16, 16, 16, 16, 16]);
    expect(stats.avg).toBe(16);
    expect(stats.p95).toBe(16);
    expect(stats.max).toBe(16);
  });
});
