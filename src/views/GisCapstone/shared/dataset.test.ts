/**
 * 验收脚本：不是让你改测试，而是让你做完核心 2 / 3 / 4 后自己验证。
 * 用法：把下面两个 describe.skip 改成 describe，然后运行
 *   npx vitest run src/views/GisCapstone/shared
 */
import { describe, expect, it } from "vitest";
import { toWgs84 } from "./crs";
import {
  buildCapstoneDataset,
  buildQualityReport,
  parseGeoJson,
} from "./dataset";

describe("buildCapstoneDataset 空间数据接入（实现后去掉 .skip 验收）", () => {
  const dataset = buildCapstoneDataset();

  it("四类数据源归一化后共 53 个要素，无质量问题", () => {
    expect(dataset.features).toHaveLength(53);
    expect(dataset.issues).toEqual([]);
    expect(dataset.totalRaw).toBe(50);

    const report = buildQualityReport(
      dataset.features,
      dataset.issues,
      dataset.totalRaw,
    );
    expect(report.byKind).toEqual({
      boundary: 4,
      well: 29,
      station: 8,
      pipeline: 12,
      imported: 0,
    });
  });

  it("站场原始坐标为 GCJ-02，入库后纠偏到 WGS84 并保留原始坐标", () => {
    const station = dataset.features.find((item) => item.id === "S-02");
    expect(station).toBeDefined();
    expect(station!.sourceCrs).toBe("gcj02");
    expect(station!.rawLonLat).toEqual({ lon: 103.905, lat: 31.075 });

    const expected = toWgs84(103.905, 31.075, "gcj02");
    expect(station!.geometry.type).toBe("point");
    if (station!.geometry.type === "point") {
      expect(station!.geometry.position.lon).toBeCloseTo(expected.lon, 8);
      expect(station!.geometry.position.lat).toBeCloseTo(expected.lat, 8);
      expect(Math.abs(station!.geometry.position.lon - 103.905)).toBeGreaterThan(0.001);
    }
  });

  it("管网通过端点 ID 关联出几何，终点与纠偏后的站场重合", () => {
    const pipeline = dataset.features.find((item) => item.id === "P-01");
    const station = dataset.features.find((item) => item.id === "S-02");
    expect(pipeline?.geometry.type).toBe("polyline");
    if (pipeline?.geometry.type === "polyline" && station?.geometry.type === "point") {
      expect(pipeline.geometry.positions).toHaveLength(2);
      expect(pipeline.geometry.positions[0]).toEqual({ lon: 103.86, lat: 31.06 });
      expect(pipeline.geometry.positions[1]).toEqual(station.geometry.position);
    }
    expect(pipeline?.attributes["输送介质"]).toBe("原料气");
  });

  it("要素保留数据血缘与中文要素属性", () => {
    const well = dataset.features.find((item) => item.id === "W-805");
    expect(well?.sourceId).toBe("well-ledger");
    expect(well?.sourceName).toContain("井位台账");
    expect(well?.attributes["运行状态"]).toBe("参数预警");
    expect(well?.attributes["硫化氢"]).toBe("91.5 g/m³");
  });

  it("数据源摘要数量与要素数一致", () => {
    const counts = Object.fromEntries(
      dataset.sources.map((source) => [source.layer, source.count]),
    );
    expect(counts).toEqual({
      boundary: 4,
      wells: 29,
      stations: 8,
      pipelines: 12,
    });
  });
});

describe("parseGeoJson 通用解析（实现后去掉 .skip 验收）", () => {
  it("解析点 / 线 / 面，并把 GCJ-02 坐标归一化到 WGS84", () => {
    const result = parseGeoJson(
      {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { id: "P1", name: "测试点" },
            geometry: { type: "Point", coordinates: [103.93, 31.045] },
          },
          {
            type: "Feature",
            properties: { name: "测试线" },
            geometry: {
              type: "LineString",
              coordinates: [
                [103.9, 31.0],
                [103.91, 31.01],
              ],
            },
          },
          {
            type: "Feature",
            properties: { name: "测试面" },
            geometry: {
              type: "Polygon",
              coordinates: [
                [
                  [103.9, 31.0],
                  [103.91, 31.0],
                  [103.91, 31.01],
                  [103.9, 31.0],
                ],
              ],
            },
          },
        ],
      },
      { sourceId: "upload", sourceName: "上传文件", crs: "gcj02" },
    );

    expect(result.rawCount).toBe(3);
    expect(result.features).toHaveLength(3);
    expect(result.issues).toEqual([]);

    const point = result.features[0];
    expect(point.kind).toBe("imported");
    expect(point.layer).toBe("imported");
    expect(point.sourceCrs).toBe("gcj02");
    expect(point.rawLonLat).toEqual({ lon: 103.93, lat: 31.045 });
    if (point.geometry.type === "point") {
      expect(point.geometry.position.lon).not.toBe(103.93);
    }
    expect(result.features[1].geometry.type).toBe("polyline");
    expect(result.features[2].geometry.type).toBe("polygon");
  });

  it("非法坐标被跳过并记录 INVALID_COORDINATE", () => {
    const result = parseGeoJson(
      {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { id: "BAD", name: "坏点" },
            geometry: { type: "Point", coordinates: [999, 31] },
          },
          {
            type: "Feature",
            properties: { id: "OK", name: "好点" },
            geometry: { type: "Point", coordinates: [103.9, 31.0] },
          },
        ],
      },
      { sourceId: "upload", crs: "wgs84" },
    );

    expect(result.features).toHaveLength(1);
    expect(result.features[0].id).toBe("OK");
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].code).toBe("INVALID_COORDINATE");
    expect(result.issues[0].level).toBe("error");
  });

  it("不支持的几何类型记录 UNSUPPORTED_GEOMETRY", () => {
    const result = parseGeoJson(
      {
        type: "Feature",
        properties: { name: "几何集合" },
        geometry: { type: "GeometryCollection", geometries: [] },
      },
      { sourceId: "upload", crs: "wgs84" },
    );
    expect(result.features).toHaveLength(0);
    expect(result.issues[0].code).toBe("UNSUPPORTED_GEOMETRY");
  });

  it("重复 id 自动改名并给出 warning", () => {
    const result = parseGeoJson(
      {
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { id: "A", name: "要素一" },
            geometry: { type: "Point", coordinates: [103.9, 31.0] },
          },
          {
            type: "Feature",
            properties: { id: "A", name: "要素二" },
            geometry: { type: "Point", coordinates: [103.91, 31.0] },
          },
        ],
      },
      { sourceId: "upload", crs: "wgs84" },
    );
    expect(result.features.map((item) => item.id)).toEqual(["A", "A-2"]);
    expect(result.issues[0].code).toBe("DUPLICATE_ID");
    expect(result.issues[0].level).toBe("warning");
  });

  it("不是 GeoJSON 时返回 INVALID_JSON", () => {
    const result = parseGeoJson({ hello: "world" }, { sourceId: "upload", crs: "wgs84" });
    expect(result.features).toHaveLength(0);
    expect(result.issues[0].code).toBe("INVALID_JSON");
    expect(result.rawCount).toBe(0);
  });
});
