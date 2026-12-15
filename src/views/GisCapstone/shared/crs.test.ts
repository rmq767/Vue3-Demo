/**
 * 验收脚本：不是让你改测试，而是让你做完核心 1 后自己验证。
 * 用法：把下面的 describe.skip 改成 describe，然后运行
 *   npx vitest run src/views/GisCapstone/shared
 */
import { describe, expect, it } from "vitest";
import { fromWgs84, isValidLonLat, offsetMeters, toWgs84 } from "./crs";

describe("crs 坐标工具（实现后去掉 .skip 验收）", () => {
  const wgs = { lon: 103.93, lat: 31.045 };

  it("GCJ-02 与 WGS84 往返误差很小（米级）", () => {
    const gcj = fromWgs84(wgs.lon, wgs.lat, "gcj02");
    const back = toWgs84(gcj.lon, gcj.lat, "gcj02");
    expect(offsetMeters(wgs, back)).toBeLessThan(5);
  });

  it("BD-09 与 WGS84 往返误差很小（米级）", () => {
    const bd = fromWgs84(wgs.lon, wgs.lat, "bd09");
    const back = toWgs84(bd.lon, bd.lat, "bd09");
    expect(offsetMeters(wgs, back)).toBeLessThan(10);
  });

  it("同一位置 WGS84 与 GCJ-02 偏移在几百米量级", () => {
    const gcj = fromWgs84(wgs.lon, wgs.lat, "gcj02");
    const distance = offsetMeters(wgs, gcj);
    expect(distance).toBeGreaterThan(300);
    expect(distance).toBeLessThan(1000);
  });

  it("wgs84 转换是恒等变换", () => {
    expect(toWgs84(wgs.lon, wgs.lat, "wgs84")).toEqual(wgs);
    expect(fromWgs84(wgs.lon, wgs.lat, "wgs84")).toEqual(wgs);
  });

  it("过滤非法经纬度", () => {
    expect(isValidLonLat(103.9, 31.0)).toBe(true);
    expect(isValidLonLat(200, 31)).toBe(false);
    expect(isValidLonLat(103, 91)).toBe(false);
    expect(isValidLonLat(Number.NaN, 31)).toBe(false);
  });
});

