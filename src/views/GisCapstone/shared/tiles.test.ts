/**
 * 阶段 2 验收脚本：做完 tiles.ts 的 4 个核心函数后，
 * 把下面的 describe.skip 改成 describe，运行：
 *   npx vitest run src/views/GisCapstone/shared/tiles.test.ts
 */
import { describe, expect, it } from "vitest";
import {
  buildTileRequest,
  lngLatToTile,
  pickTileSource,
  tileBounds,
  type TileSourceCandidate,
} from "./tiles";

describe("tiles 瓦片数学与服务请求（实现后去掉 .skip 验收）", () => {
  it("经纬度 → 瓦片行列号（北京 z=10）", () => {
    expect(lngLatToTile(116.391, 39.907, 10)).toEqual({
      x: 843,
      y: 388,
      z: 10,
    });
    expect(lngLatToTile(0, 0, 0)).toEqual({ x: 0, y: 0, z: 0 });
    expect(lngLatToTile(103.93, 31.045, 12)).toEqual({
      x: 3230,
      y: 1676,
      z: 12,
    });
  });

  it("瓦片包围盒与经纬度坐标互相包含", () => {
    const bounds = tileBounds(843, 388, 10);
    expect(bounds.west).toBeCloseTo(116.3671875, 6);
    expect(bounds.east).toBeCloseTo(116.71875, 6);
    expect(bounds.north).toBeCloseTo(39.9097, 3);
    expect(bounds.south).toBeCloseTo(39.6395, 3);
    // 北京点落在这张瓦片里
    expect(116.391 >= bounds.west && 116.391 <= bounds.east).toBe(true);
    expect(39.907 >= bounds.south && 39.907 <= bounds.north).toBe(true);

    const world = tileBounds(0, 0, 0);
    expect(world.west).toBe(-180);
    expect(world.east).toBe(180);
  });

  it("XYZ 模板替换 {x}/{y}/{z} 并追加 token", () => {
    const url = buildTileRequest({
      type: "xyz",
      url: "https://tile.example.com/{z}/{x}/{y}.png",
      x: 3230,
      y: 1676,
      z: 12,
    });
    expect(url).toBe("https://tile.example.com/12/3230/1676.png");

    const authUrl = buildTileRequest({
      type: "xyz",
      url: "https://tile.example.com/{z}/{x}/{y}.png?v=1",
      x: 1,
      y: 2,
      z: 3,
      token: "abc 123",
    });
    expect(authUrl).toBe(
      "https://tile.example.com/3/1/2.png?v=1&key=abc%20123",
    );
  });

  it("WMTS 请求注意行列对应：TILEROW=y、TILECOL=x", () => {
    const url = buildTileRequest({
      type: "wmts",
      url: "https://gis.example.com/wmts?",
      x: 3230,
      y: 1676,
      z: 12,
      layer: "base-map",
      token: "tk",
    });
    expect(url).toContain("SERVICE=WMTS");
    expect(url).toContain("REQUEST=GetTile");
    expect(url).toContain("LAYER=base-map");
    expect(url).toContain("TILEMATRIX=12");
    expect(url).toContain("TILEROW=1676");
    expect(url).toContain("TILECOL=3230");
    expect(url).toContain("TILEMATRIXSET=WebMercatorQuad");
    expect(url).toContain("key=tk");
    expect(url).not.toContain("??");
  });

  it("WMS GetMap 计算 Web Mercator BBOX", () => {
    const world = buildTileRequest({
      type: "wms",
      url: "https://gis.example.com/wms",
      x: 0,
      y: 0,
      z: 0,
      layer: "base map",
      token: "tk",
    });
    expect(world).toContain("SERVICE=WMS");
    expect(world).toContain("REQUEST=GetMap");
    expect(world).toContain("LAYERS=base%20map");
    expect(world).toContain("SRS=EPSG:3857");
    expect(world).toContain(
      "BBOX=-20037508.34,-20037508.34,20037508.34,20037508.34",
    );
    expect(world).toContain("WIDTH=256");
    expect(world).toContain("HEIGHT=256");
    expect(world).toContain("key=tk");
  });

  it("底图源降级：跳过离线/慢源，按 priority 再按延迟排序", () => {
    const candidates: TileSourceCandidate[] = [
      {
        id: "local",
        name: "本地离线包",
        priority: 1,
        online: false,
        latencyMs: 5,
      },
      {
        id: "backup",
        name: "备用服务",
        priority: 2,
        online: true,
        latencyMs: 400,
      },
      { id: "main", name: "主服务", priority: 2, online: true, latencyMs: 120 },
      { id: "slow", name: "慢源", priority: 0, online: true, latencyMs: 5000 },
    ];
    expect(pickTileSource(candidates, 3000)?.id).toBe("main");
    expect(pickTileSource([])).toBeNull();
    expect(
      pickTileSource([
        { id: "a", name: "A", priority: 1, online: false, latencyMs: 10 },
      ]),
    ).toBeNull();
  });
});

