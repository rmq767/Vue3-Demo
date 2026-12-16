/**
 * 阶段 4 验收脚本：做完 spatial.ts 的 5 个核心函数后，
 * 把下面的 describe.skip 改成 describe，运行：
 *   npx vitest run src/views/GisCapstone/shared/spatial.test.ts
 */
import { describe, expect, it } from "vitest";
import {
  bruteForceInBBox,
  createGridIndex,
  measureLineMeters,
  measureRingAreaKm2,
  pointInRing,
  queryBBox,
  SAMPLE_POINTS,
  type SpatialPoint,
} from "./spatial";

describe("spatial 空间分析与几何算法（实现后去掉 .skip 验收）", () => {
  it("点在多边形内：中心在内，外部点在外", () => {
    const square = [
      { lon: 0, lat: 0 },
      { lon: 2, lat: 0 },
      { lon: 2, lat: 2 },
      { lon: 0, lat: 2 },
    ];
    expect(pointInRing({ lon: 1, lat: 1 }, square)).toBe(true);
    expect(pointInRing({ lon: 3, lat: 1 }, square)).toBe(false);
    expect(pointInRing({ lon: -1, lat: 1 }, square)).toBe(false);
    expect(pointInRing({ lon: 1, lat: 3 }, square)).toBe(false);
  });

  it("首尾重复的环也能正确判断", () => {
    const closed = [
      { lon: 0, lat: 0 },
      { lon: 2, lat: 0 },
      { lon: 2, lat: 2 },
      { lon: 0, lat: 2 },
      { lon: 0, lat: 0 },
    ];
    expect(pointInRing({ lon: 1, lat: 1 }, closed)).toBe(true);
    expect(pointInRing({ lon: 2.5, lat: 1 }, closed)).toBe(false);
  });

  it("折线长度：0.001° 纬度约 111 米", () => {
    const length = measureLineMeters([
      { lon: 103.93, lat: 31.045 },
      { lon: 103.93, lat: 31.046 },
    ]);
    expect(length).toBeGreaterThan(105);
    expect(length).toBeLessThan(118);
    expect(measureLineMeters([])).toBe(0);
    expect(measureLineMeters([{ lon: 103.93, lat: 31.045 }])).toBe(0);
  });

  it("多边形面积：0.01° 见方的区域约 1 平方公里", () => {
    const area = measureRingAreaKm2([
      { lon: 103.9, lat: 31.04 },
      { lon: 103.91, lat: 31.04 },
      { lon: 103.91, lat: 31.05 },
      { lon: 103.9, lat: 31.05 },
    ]);
    expect(area).toBeGreaterThan(0.9);
    expect(area).toBeLessThan(1.2);
    expect(
      measureRingAreaKm2([
        { lon: 103.9, lat: 31.04 },
        { lon: 103.91, lat: 31.04 },
      ]),
    ).toBe(0);
  });

  it("网格索引查询结果与暴力扫描完全一致", () => {
    const index = createGridIndex(SAMPLE_POINTS, 0.05);
    expect(index.cells.size).toBeGreaterThan(0);

    const bbox = {
      minLon: 103.84,
      minLat: 31.02,
      maxLon: 103.9,
      maxLat: 31.06,
    };
    const fromIndex = queryBBox(index, bbox);
    const brute = bruteForceInBBox(SAMPLE_POINTS, bbox);

    const idsOf = (list: SpatialPoint[]) => list.map((p) => p.id).sort();
    expect(idsOf(fromIndex)).toEqual(idsOf(brute));
    expect(idsOf(fromIndex).length).toBeGreaterThan(0);
  });

  it("网格查询：范围很小或范围外也能正确过滤", () => {
    const points: SpatialPoint[] = [
      { id: "A", name: "A", lon: 103.84, lat: 31.02 },
      { id: "B", name: "B", lon: 103.88, lat: 31.05 },
      { id: "C", name: "C", lon: 103.95, lat: 31.09 },
    ];
    const index = createGridIndex(points, 0.05);
    const tiny = {
      minLon: 103.839,
      minLat: 31.019,
      maxLon: 103.841,
      maxLat: 31.021,
    };
    expect(queryBBox(index, tiny).map((p) => p.id)).toEqual(["A"]);
    const outside = { minLon: 100, minLat: 20, maxLon: 101, maxLat: 21 };
    expect(queryBBox(index, outside)).toEqual([]);
  });
});

