/**
 * 阶段 3 验收脚本：做完 enu.ts 的 3 个核心函数后，
 * 把下面的 describe.skip 改成 describe，运行：
 *   npx vitest run src/views/GisCapstone/shared/enu.test.ts
 */
import { describe, expect, it } from "vitest";
import { ecefToEnu, fitCameraDistance, wgs84ToEcef, wgs84ToEnu } from "./enu";

describe("enu 坐标转换与相机取景（实现后去掉 .skip 验收）", () => {
  it("赤道经度 0° 的 ECEF 在 X 轴正方向，长度等于长半轴", () => {
    const p = wgs84ToEcef(0, 0, 0);
    expect(p.x).toBeCloseTo(6378137, 1);
    expect(p.y).toBeCloseTo(0, 1);
    expect(p.z).toBeCloseTo(0, 1);
  });

  it("北极点的 ECEF z 等于短半轴 b = a(1-f)", () => {
    const p = wgs84ToEcef(0, 90, 0);
    expect(p.z).toBeCloseTo(6356752.314, 0);
    expect(p.x).toBeCloseTo(0, 3);
    expect(p.y).toBeCloseTo(0, 3);
  });

  it("同一点相对原点的 ENU 偏移为 0", () => {
    const origin = { lon: 103.93, lat: 31.045, height: 0 };
    const ecef = wgs84ToEcef(origin.lon, origin.lat, origin.height);
    const enu = ecefToEnu(origin, ecef);
    expect(enu.east).toBeCloseTo(0, 6);
    expect(enu.north).toBeCloseTo(0, 6);
    expect(enu.up).toBeCloseTo(0, 6);
  });

  it("纬度 +0.001° 约向北 111 米，经度 +0.001° 约向东 95 米", () => {
    const origin = { lon: 103.93, lat: 31.045, height: 0 };
    const northEnu = wgs84ToEnu(origin, {
      lon: 103.93,
      lat: 31.046,
      height: 0,
    });
    expect(northEnu.north).toBeGreaterThan(105);
    expect(northEnu.north).toBeLessThan(118);
    expect(Math.abs(northEnu.east)).toBeLessThan(1);

    const eastEnu = wgs84ToEnu(origin, {
      lon: 103.931,
      lat: 31.045,
      height: 0,
    });
    expect(eastEnu.east).toBeGreaterThan(90);
    expect(eastEnu.east).toBeLessThan(101);
    expect(Math.abs(eastEnu.north)).toBeLessThan(1);
  });

  it("相机取景距离按球半径与视场角计算", () => {
    expect(fitCameraDistance(2, 45, 1.25)).toBeCloseTo(6.53, 1);
    expect(fitCameraDistance(2, 45, 1)).toBeCloseTo(5.23, 1);
    expect(fitCameraDistance(4, 45, 1.25)).toBeGreaterThan(
      fitCameraDistance(2, 45, 1.25),
    );
  });
});

