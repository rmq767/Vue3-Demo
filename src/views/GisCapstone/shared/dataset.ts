/**
 * 空间数据接入：把「多源、多坐标系、多种结构」的原始数据
 * 归一化成统一的 MapFeature，并产出数据质量问题清单。
 *
 * 完整流程：
 *   原始数据 → 结构校验 → 坐标归一化到 WGS84 → 关联补全（管网端点）
 *   → 统一要素 → 质量报告
 *
 * ============ 已给出 ============
 *   - 类型与结果结构（DatasetBuildResult / GeoJsonParseOptions / GeoJsonParseResult）
 *   - issue / flattenProperties：问题记录与属性扁平化
 *   - normalizePosition / normalizeRing / convertGeometry：几何转换辅助（已调用 toWgs84）
 *   - representativeOf：取代表点
 *   - wellAttributes / stationAttributes / pipelineAttributes：中文要素属性格式化
 *   - rawData.ts 里的原始台账、@/assets/geo/sichuan.json 省界 GeoJSON
 *
 * ============ 你要补（3 个核心函数） ============
 *   核心 2：buildCapstoneDataset  多源数据归一化（井位 / 站场 / 管网 / 省界 + 数据源摘要）
 *   核心 3：parseGeoJson          通用 GeoJSON 解析（FeatureCollection / Feature / 裸几何）
 *   核心 4：buildQualityReport    质量报告汇总（按类型计数 + 错误 / 警告计数）
 *
 * ============ 验收标准 ============
 *   实现后把 dataset.test.ts 里的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared
 *   - 内置数据集共 53 个要素：省界 4 + 井位 29 + 站场 8 + 管网 12，issues 为空；
 *   - 站场原始坐标是 GCJ-02，入库后变成 WGS84，并保留 rawLonLat；
 *   - 管网按端点 id 关联出两点折线，终点与纠偏后的站场重合；
 *   - GeoJSON 能解析点 / 线 / 面，非法坐标、未知几何、重复 id 都能记入 issues。
 */
import sichuanGeoJson from "@/assets/geo/sichuan.json";
import { isValidLonLat, toWgs84 } from "./crs";
import {
  RAW_PIPELINES,
  RAW_PLATFORMS,
  RAW_STATIONS,
  RAW_WELLS,
  type PipelineService,
  type PipelineStatus,
  type StationStatus,
  type WellStatus,
} from "./rawData";
import {
  EMPTY_BY_KIND,
  type AttributeValue,
  type CrsCode,
  type DataIssue,
  type FeatureGeometry,
  type FeatureKind,
  type LayerKey,
  type LonLat,
  type MapFeature,
  type QualityReport,
  type SourceSummary,
} from "./types";

export interface DatasetBuildResult {
  features: MapFeature[];
  sources: SourceSummary[];
  issues: DataIssue[];
  /** 原始记录总条数 */
  totalRaw: number;
}

export interface GeoJsonParseOptions {
  sourceId: string;
  sourceName?: string;
  crs: CrsCode;
  /** 默认 imported */
  kind?: FeatureKind;
  /** 默认 imported */
  layer?: LayerKey;
}

export interface GeoJsonParseResult {
  features: MapFeature[];
  issues: DataIssue[];
  /** 原始 Feature 数量（MultiPolygon 拆分前） */
  rawCount: number;
}

const WELL_STATUS_LABELS: Record<WellStatus, string> = {
  normal: "正常",
  warning: "参数预警",
  offline: "停产",
};

const STATION_STATUS_LABELS: Record<StationStatus, string> = {
  normal: "运行",
  maintenance: "检修",
};

const PIPELINE_STATUS_LABELS: Record<PipelineStatus, string> = {
  running: "运行中",
  maintenance: "检修",
  stopped: "停输",
};

const SERVICE_LABELS: Record<PipelineService, string> = {
  rawGas: "原料气",
  sweetGas: "净化气",
  producedWater: "采出水",
};

const STATION_MEDIUM_LABELS: Record<string, string> = {
  rawGas: "原料气",
  sweetGas: "净化气",
  water: "采出水",
  none: "—",
};

/** 已给出：统一构造数据质量问题，避免各处手写字段漏项 */
function issue(
  sourceId: string,
  level: DataIssue["level"],
  code: DataIssue["code"],
  message: string,
  ref?: string,
): DataIssue {
  return { sourceId, level, code, message, ref };
}

/** 已给出：把 GeoJSON properties 压平成一层键值，嵌套对象转成字符串 */
function flattenProperties(
  properties: unknown,
): Record<string, AttributeValue> {
  if (!properties || typeof properties !== "object") return {};
  const result: Record<string, AttributeValue> = {};
  for (const [key, value] of Object.entries(
    properties as Record<string, unknown>,
  )) {
    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      result[key] = value;
    } else if (typeof value !== "undefined") {
      // 嵌套对象 / 数组收敛成一行字符串，保证检查器里只展示扁平键值
      result[key] = JSON.stringify(value);
    }
  }
  return result;
}

/** 已给出：单个坐标点 → 校验范围 → 按 crs 归一成 WGS84 */
function normalizePosition(value: unknown, crs: CrsCode): LonLat | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const lon = Number(value[0]);
  const lat = Number(value[1]);
  if (!isValidLonLat(lon, lat)) return null;
  return toWgs84(lon, lat, crs);
}

/** 已给出：多边形一个环（外环或洞）→ 归一化后的经纬度数组 */
function normalizeRing(ring: unknown, crs: CrsCode): LonLat[] | null {
  if (!Array.isArray(ring) || ring.length < 3) return null;
  const positions: LonLat[] = [];
  for (const item of ring) {
    const pos = normalizePosition(item, crs);
    if (!pos) return null;
    positions.push(pos);
  }
  return positions;
}

/** 已给出：单个几何对象 → 统一几何（Multi 类型会拆成多个 piece） */
interface GeometryPiece {
  geometry: FeatureGeometry;
  rawLonLat?: LonLat;
}

function convertGeometry(
  geometry: unknown,
  crs: CrsCode,
):
  | { pieces: GeometryPiece[] }
  | { error: "INVALID_COORDINATE" | "UNSUPPORTED_GEOMETRY" } {
  if (!geometry || typeof geometry !== "object") {
    return { error: "UNSUPPORTED_GEOMETRY" };
  }
  const { type, coordinates } = geometry as {
    type?: string;
    coordinates?: unknown;
  };

  if (type === "Point") {
    const raw = Array.isArray(coordinates) ? coordinates : null;
    if (!raw) return { error: "INVALID_COORDINATE" };
    const lon = Number(raw[0]);
    const lat = Number(raw[1]);
    if (!isValidLonLat(lon, lat)) return { error: "INVALID_COORDINATE" };
    const position = toWgs84(lon, lat, crs);
    return {
      pieces: [
        {
          geometry: { type: "point", position },
          rawLonLat: { lon, lat },
        },
      ],
    };
  }

  if (type === "MultiPoint") {
    if (!Array.isArray(coordinates)) return { error: "INVALID_COORDINATE" };
    const pieces: GeometryPiece[] = [];
    for (const item of coordinates) {
      const pos = normalizePosition(item, crs);
      if (!pos) return { error: "INVALID_COORDINATE" };
      const rawLon = Number((item as unknown[])[0]);
      const rawLat = Number((item as unknown[])[1]);
      pieces.push({
        geometry: { type: "point", position: pos },
        rawLonLat: { lon: rawLon, lat: rawLat },
      });
    }
    if (!pieces.length) return { error: "INVALID_COORDINATE" };
    return { pieces };
  }

  if (type === "LineString" || type === "MultiLineString") {
    const lines =
      type === "LineString"
        ? [coordinates]
        : Array.isArray(coordinates)
          ? coordinates
          : [];
    if (!Array.isArray(lines) || !lines.length) {
      return { error: "INVALID_COORDINATE" };
    }
    const pieces: GeometryPiece[] = [];
    for (const line of lines) {
      if (!Array.isArray(line)) return { error: "INVALID_COORDINATE" };
      const positions: LonLat[] = [];
      for (const item of line) {
        const pos = normalizePosition(item, crs);
        if (!pos) return { error: "INVALID_COORDINATE" };
        positions.push(pos);
      }
      if (positions.length < 2) return { error: "INVALID_COORDINATE" };
      pieces.push({ geometry: { type: "polyline", positions } });
    }
    return { pieces };
  }

  if (type === "Polygon" || type === "MultiPolygon") {
    const polygons =
      type === "Polygon"
        ? [coordinates]
        : Array.isArray(coordinates)
          ? coordinates
          : [];
    if (!Array.isArray(polygons) || !polygons.length) {
      return { error: "INVALID_COORDINATE" };
    }
    const pieces: GeometryPiece[] = [];
    for (const polygon of polygons) {
      if (!Array.isArray(polygon) || !polygon.length) {
        return { error: "INVALID_COORDINATE" };
      }
      const rings: LonLat[][] = [];
      for (const ring of polygon) {
        const normalized = normalizeRing(ring, crs);
        if (!normalized) return { error: "INVALID_COORDINATE" };
        rings.push(normalized);
      }
      pieces.push({ geometry: { type: "polygon", rings } });
    }
    return { pieces };
  }

  return { error: "UNSUPPORTED_GEOMETRY" };
}

/** 已给出：取代表点（点 = 自身，线 = 首点，面 = 外环首点） */
function representativeOf(geometry: FeatureGeometry): LonLat {
  if (geometry.type === "point") return geometry.position;
  if (geometry.type === "polyline") {
    return geometry.positions[0] ?? { lon: 0, lat: 0 };
  }
  return geometry.rings[0]?.[0] ?? { lon: 0, lat: 0 };
}

/** 已给出：井位要素属性 → 中文展示字段 */
function wellAttributes(
  well: (typeof RAW_WELLS)[number],
  platformName: string,
) {
  return {
    所属平台: platformName,
    运行状态: WELL_STATUS_LABELS[well.status],
    日产气: `${well.dailyGas} 万m³/d`,
    完钻井深: `${well.depth} m`,
    水平段长: `${well.lateral} m`,
    硫化氢: well.h2s != null ? `${well.h2s} g/m³` : "—",
    井口压力: well.pressure != null ? `${well.pressure} MPa` : "—",
    井口温度: well.temp != null ? `${well.temp} ℃` : "—",
  } satisfies Record<string, AttributeValue>;
}

/** 已给出：站场要素属性 → 中文展示字段 */
function stationAttributes(station: (typeof RAW_STATIONS)[number]) {
  const isWater = station.medium === "water";
  return {
    类型: station.type,
    输送介质: STATION_MEDIUM_LABELS[station.medium] ?? station.medium,
    处理能力:
      station.capacity > 0
        ? `${station.capacity} ${isWater ? "m³/d" : "万m³/d"}`
        : "—",
    运行压力: station.pressure > 0 ? `${station.pressure} MPa` : "—",
    运行状态: STATION_STATUS_LABELS[station.status],
    投产时间: station.commissionedAt,
  } satisfies Record<string, AttributeValue>;
}

/** 已给出：管网要素属性 → 中文展示字段 */
function pipelineAttributes(
  pipeline: (typeof RAW_PIPELINES)[number],
  fromName: string,
  toName: string,
) {
  return {
    起点: fromName,
    终点: toName,
    输送介质: SERVICE_LABELS[pipeline.service],
    管径: `DN${pipeline.diameter}`,
    设计压力: `${pipeline.designPressure} MPa`,
    管线长度: `${pipeline.lengthKm} km`,
    运行状态: PIPELINE_STATUS_LABELS[pipeline.status],
  } satisfies Record<string, AttributeValue>;
}

/**
 * =====================================================================
 * TODO 核心 3：解析任意 GeoJSON
 * =====================================================================
 *
 * 输入：input —— FeatureCollection / 单个 Feature / 裸几何对象（未知类型，要防御）
 *       options —— 来源 id、来源名、原始坐标系 crs、默认 kind / layer
 * 输出：{ features, issues, rawCount }
 *
 * 步骤：
 *   1. 清空结果：features = []，issues = []，usedIds = new Set<string>()；
 *   2. 识别输入形态：
 *        - type === "FeatureCollection" 且 features 是数组 → 取 features；
 *        - type === "Feature" → 包装成 [input]；
 *        - 有 type 字符串且带 coordinates → 当成一个无属性 Feature；
 *        - 都不是 → 记一条 INVALID_JSON 错误并直接返回 rawCount = 0；
 *   3. 遍历每个原始 Feature（记录 ref = "#序号"）：
 *        - 不是对象 → EMPTY_FEATURE；
 *        - 属性用 flattenProperties 压平；
 *        - 生成 baseId：feature.id → properties.id / ID / adcode / code / name；
 *          都没有就用 `${sourceId}-${序号}`；
 *        - 生成 baseName：properties.name / NAME / title，缺省用 baseId；
 *        - 调用已给出的 convertGeometry(geometry, crs)：
 *            · 返回 error → 记一条 error（不支持的几何 UNSUPPORTED_GEOMETRY / 坐标非法 INVALID_COORDINATE），跳过该要素；
 *            · 返回 pieces → 每个 piece 生成一个 MapFeature；
 *   4. 处理 Multi 拆分与 id 去重（pieces.length > 1 时 id 后缀 -1 / -2 ...）：
 *        - 用 usedIds 判断重复；重复时自动改名 `${id}-2`、`${id}-3`…，
 *          并记一条 warning（code: DUPLICATE_ID，ref 指向原始要素）；
 *   5. 组装 MapFeature（字段很多，抄一遍就记住）：
 *        id, kind, layer, name,
 *        geometry, sourceId, sourceName: sourceName ?? sourceId, sourceCrs: crs,
 *        lon/lat: representativeOf(geometry) 的经纬度,
 *        rawLonLat: piece.rawLonLat（只有点要素有）,
 *        attributes: 压平后的属性；
 *   6. 返回 { features, issues, rawCount: 原始 features 数组长度 }。
 *
 * 常见坑：
 *   - MultiPolygon 拆成多条要素后，name 加「（1）」后缀方便检查器区分；
 *   - 坐标非法时要把整个要素跳过并记录问题，不能悄悄丢数据；
 *   - 重复 id 只警告不丢数据（自动改名），保证 Cesium Entity id 不冲突；
 *   - rawCount 是「拆分前」的 Feature 数量，不是最终要素数。
 *
 * 验收：
 *   - 点 / 线 / 面都能解析，GCJ-02 输入会被转成 WGS84；
 *   - 非法坐标记录 INVALID_COORDINATE 并跳过；
 *   - GeometryCollection 记录 UNSUPPORTED_GEOMETRY；
 *   - 重复 id 生成 A、A-2，并给出 DUPLICATE_ID warning；
 *   - 非 GeoJSON 输入返回 INVALID_JSON。
 * =====================================================================
 */
export function parseGeoJson(
  input: unknown,
  options: GeoJsonParseOptions,
): GeoJsonParseResult {
  const features: MapFeature[] = [];
  const issues: DataIssue[] = [];
  const usedIds = new Set<string>();

  const kind = options.kind ?? "imported";
  const layer = options.layer ?? "imported";
  const sourceName = options.sourceName ?? options.sourceId;

  if (!input || typeof input !== "object") {
    issues.push(
      issue(
        options.sourceId,
        "error",
        "INVALID_JSON",
        "输入不是有效的 GeoJSON 对象",
      ),
    );
    return { features, issues, rawCount: 0 };
  }

  const root = input as Record<string, unknown>;
  let rawFeatures: unknown[];
  if (root.type === "FeatureCollection" && Array.isArray(root.features)) {
    rawFeatures = root.features;
  } else if (root.type === "Feature") {
    rawFeatures = [input];
  } else if (typeof root.type === "string" && "coordinates" in root) {
    rawFeatures = [{ type: "Feature", properties: {}, geometry: root }];
  } else {
    issues.push(
      issue(
        options.sourceId,
        "error",
        "INVALID_JSON",
        "无法识别的 GeoJSON 结构",
      ),
    );
    return { features, issues, rawCount: 0 };
  }

  rawFeatures.forEach((rawFeature, index) => {
    const ref = `#${index + 1}`;
    if (!rawFeature || typeof rawFeature !== "object") {
      issues.push(
        issue(
          options.sourceId,
          "error",
          "EMPTY_FEATURE",
          "要素不是有效对象",
          ref,
        ),
      );
      return;
    }

    const feature = rawFeature as Record<string, unknown>;
    const attributes = flattenProperties(feature.properties);

    const idCandidate = [
      feature.id,
      attributes.id,
      attributes.ID,
      attributes.adcode,
      attributes.code,
      attributes.name,
    ].find((value) => value !== undefined && value !== null && value !== "");
    const baseId =
      idCandidate !== undefined && idCandidate !== null
        ? String(idCandidate)
        : `${options.sourceId}-${index + 1}`;

    const nameCandidate = [
      attributes.name,
      attributes.NAME,
      attributes.title,
    ].find((value) => value !== undefined && value !== null && value !== "");
    const baseName =
      nameCandidate !== undefined && nameCandidate !== null
        ? String(nameCandidate)
        : baseId;

    const converted = convertGeometry(feature.geometry, options.crs);
    if ("error" in converted) {
      issues.push(
        issue(
          options.sourceId,
          "error",
          converted.error,
          converted.error === "INVALID_COORDINATE"
            ? "坐标非法，已跳过该要素"
            : "不支持的几何类型，已跳过该要素",
          ref,
        ),
      );
      return;
    }

    const isMulti = converted.pieces.length > 1;
    converted.pieces.forEach((piece, pieceIndex) => {
      let id = isMulti ? `${baseId}-${pieceIndex + 1}` : baseId;
      if (usedIds.has(id)) {
        const originalId = id;
        let suffix = 2;
        while (usedIds.has(`${originalId}-${suffix}`)) suffix += 1;
        id = `${originalId}-${suffix}`;
        issues.push(
          issue(
            options.sourceId,
            "warning",
            "DUPLICATE_ID",
            `要素 id "${originalId}" 重复，已自动改名为 "${id}"`,
            ref,
          ),
        );
      }
      usedIds.add(id);

      const representative = representativeOf(piece.geometry);
      features.push({
        id,
        kind,
        layer,
        name: isMulti ? `${baseName}（${pieceIndex + 1}）` : baseName,
        geometry: piece.geometry,
        sourceId: options.sourceId,
        sourceName,
        sourceCrs: options.crs,
        lon: representative.lon,
        lat: representative.lat,
        ...(piece.rawLonLat ? { rawLonLat: piece.rawLonLat } : {}),
        attributes: { ...attributes },
      });
    });
  });

  return { features, issues, rawCount: rawFeatures.length };
}
/**
 * =====================================================================
 * TODO 核心 2：构建阶段 1 的完整数据集
 * =====================================================================
 *
 * 输入：provinceGeoJson —— 省界 GeoJSON（默认就是已导入的四川省界）
 * 输出：{ features, sources, issues, totalRaw }
 *
 * 步骤（也是四类数据源的处理顺序）：
 *
 *   ① 井位台账（原始就是 WGS84，校验后直接入库）
 *        - 遍历 RAW_WELLS，用 isValidLonLat 校验，非法记 error 并跳过；
 *        - 平台名：platformMap.get(well.platformId)?.name ?? well.platformId；
 *        - 组装 MapFeature：kind "well"、layer "wells"、geometry 点、
 *          sourceId "well-ledger"、sourceName "井位台账"、sourceCrs "wgs84"、
 *          rawLonLat 与坐标相同、attributes: wellAttributes(well, platformName)；
 *
 *   ② 站场标注（原始是 GCJ-02，需要纠偏）
 *        - 遍历 RAW_STATIONS，校验原始坐标；
 *        - normalized = toWgs84(station.lon, station.lat, "gcj02")；
 *        - 把 normalized 按 station.id 存进 stationPositions（后面管网要用）；
 *        - 几何用纠偏后的坐标；sourceCrs 写 "gcj02"；
 *          rawLonLat 保留原始 { lon, lat }（检查器靠它算纠偏位移）；
 *          attributes: stationAttributes(station)；
 *
 *   ③ 集输管网（台账只有端点 id，要关联出几何）
 *        - 遍历 RAW_PIPELINES，用 fromId 去查：
 *            · 先查平台 platformMap（坐标就是 WGS84 { lon, lat }）；
 *            · 查不到再查 stationPositions（纠偏后的 WGS84）；
 *          toId 去 stationPositions 查；
 *        - 两端任一找不到 → 记一条 error（EMPTY_FEATURE，ref 用管线 id）并跳过；
 *        - 找到后几何是两点折线 [from, to]（顺序：起点 → 终点）；
 *        - 起点名：平台名或 RAW_STATIONS 里的站名；终点名同理由 RAW_STATIONS 查；
 *        - attributes: pipelineAttributes(pipeline, fromName, toName)；
 *
 *   ④ 行政区划（调用你自己写的核心 3）
 *        - parseGeoJson(provinceGeoJson, {
 *            sourceId: "sichuan-geo",
 *            sourceName: "四川省界（GeoJSON）",
 *            crs: "wgs84",
 *            kind: "boundary",
 *            layer: "boundary",
 *          })
 *        - 把返回的 issues 合并进来，features 也并入总数组；
 *
 *   ⑤ 数据源摘要 sources（顺序参考页面展示：省界、井位、站场、管网）
 *        每项结构：{ id, name, format, crs, layer, rawCount, count }
 *          - 省界：id "sichuan-geo"、format "GeoJSON 文件"、rawCount / count 来自 ④；
 *          - 井位：id "well-ledger"、format "结构化点表"、crs "wgs84"、layer "wells"；
 *          - 站场：id "station-amap"、format "POI 导出（GCJ-02）"、crs "gcj02"、layer "stations"；
 *          - 管网：id "pipeline-ledger"、format "端点关联表"、crs "wgs84"、layer "pipelines"；
 *
 *   ⑥ totalRaw = 省界 rawCount + RAW_WELLS.length + RAW_STATIONS.length + RAW_PIPELINES.length
 *      返回 { features（省界 + 井位 + 站场 + 管网）, sources, issues, totalRaw }。
 *
 * 期待结果（做对了应该正好是这样）：
 *   - 53 个要素：省界 4（MultiPolygon 拆成 4 条）+ 井位 29 + 站场 8 + 管网 12；
 *   - issues 为空；
 *   - 管网 P-01 的起点是 (103.86, 31.06)，终点与 S-02 纠偏后的坐标完全相等。
 *
 * 常见坑：
 *   - 站场的原始 GCJ-02 坐标不要直接入几何，必须先 toWgs84；
 *   - rawLonLat 只有点要素保留，线 / 面不要硬造；
 *   - 管网端点必须用「纠偏后的站场坐标」，否则管线一头会接偏几百米。
 * =====================================================================
 */
export function buildCapstoneDataset(
  provinceGeoJson: unknown = sichuanGeoJson,
): DatasetBuildResult {
  const wellFeatures: MapFeature[] = [];
  const stationFeatures: MapFeature[] = [];
  const pipelineFeatures: MapFeature[] = [];
  const issues: DataIssue[] = [];

  const platformMap = new Map(
    RAW_PLATFORMS.map((platform) => [platform.id, platform]),
  );
  const stationMap = new Map(
    RAW_STATIONS.map((station) => [station.id, station]),
  );
  const stationPositions = new Map<string, LonLat>();

  // ① 井位台账：原始 WGS84，校验后直接入库
  for (const well of RAW_WELLS) {
    if (!isValidLonLat(well.lon, well.lat)) {
      issues.push(
        issue(
          "well-ledger",
          "error",
          "INVALID_COORDINATE",
          `井位 ${well.id} 坐标非法`,
          well.id,
        ),
      );
      continue;
    }
    const platformName =
      platformMap.get(well.platformId)?.name ?? well.platformId;
    const position: LonLat = { lon: well.lon, lat: well.lat };
    wellFeatures.push({
      id: well.id,
      kind: "well",
      layer: "wells",
      name: well.name,
      geometry: { type: "point", position },
      sourceId: "well-ledger",
      sourceName: "井位台账",
      sourceCrs: "wgs84",
      lon: well.lon,
      lat: well.lat,
      rawLonLat: { lon: well.lon, lat: well.lat },
      attributes: wellAttributes(well, platformName),
    });
  }

  // ② 站场标注：原始 GCJ-02，先纠偏到 WGS84 再入库
  for (const station of RAW_STATIONS) {
    if (!isValidLonLat(station.lon, station.lat)) {
      issues.push(
        issue(
          "station-amap",
          "error",
          "INVALID_COORDINATE",
          `站场 ${station.id} 坐标非法`,
          station.id,
        ),
      );
      continue;
    }
    const normalized = toWgs84(station.lon, station.lat, "gcj02");
    stationPositions.set(station.id, normalized);
    stationFeatures.push({
      id: station.id,
      kind: "station",
      layer: "stations",
      name: station.name,
      geometry: { type: "point", position: normalized },
      sourceId: "station-amap",
      sourceName: "站场标注",
      sourceCrs: "gcj02",
      lon: normalized.lon,
      lat: normalized.lat,
      rawLonLat: { lon: station.lon, lat: station.lat },
      attributes: stationAttributes(station),
    });
  }

  // ③ 集输管网：台账只有端点 id，用平台表 / 纠偏后的站场坐标关联出折线
  for (const pipeline of RAW_PIPELINES) {
    const platform = platformMap.get(pipeline.fromId);
    const fromPosition: LonLat | undefined = platform
      ? { lon: platform.lon, lat: platform.lat }
      : stationPositions.get(pipeline.fromId);
    const toPosition = stationPositions.get(pipeline.toId);

    if (!fromPosition || !toPosition) {
      issues.push(
        issue(
          "pipeline-ledger",
          "error",
          "EMPTY_FEATURE",
          `管线 ${pipeline.id} 端点无法关联`,
          pipeline.id,
        ),
      );
      continue;
    }

    const fromName =
      platform?.name ??
      stationMap.get(pipeline.fromId)?.name ??
      pipeline.fromId;
    const toName = stationMap.get(pipeline.toId)?.name ?? pipeline.toId;

    pipelineFeatures.push({
      id: pipeline.id,
      kind: "pipeline",
      layer: "pipelines",
      name: pipeline.name,
      geometry: { type: "polyline", positions: [fromPosition, toPosition] },
      sourceId: "pipeline-ledger",
      sourceName: "集输管网台账",
      sourceCrs: "wgs84",
      lon: fromPosition.lon,
      lat: fromPosition.lat,
      attributes: pipelineAttributes(pipeline, fromName, toName),
    });
  }

  // ④ 行政区划：交给通用 GeoJSON 解析器
  const boundary = parseGeoJson(provinceGeoJson, {
    sourceId: "sichuan-geo",
    sourceName: "四川省界（GeoJSON）",
    crs: "wgs84",
    kind: "boundary",
    layer: "boundary",
  });
  issues.push(...boundary.issues);

  const features = [
    ...boundary.features,
    ...wellFeatures,
    ...stationFeatures,
    ...pipelineFeatures,
  ];

  // ⑤ 数据源摘要
  const sources: SourceSummary[] = [
    {
      id: "sichuan-geo",
      name: "四川省界（GeoJSON）",
      format: "GeoJSON 文件",
      crs: "wgs84",
      layer: "boundary",
      rawCount: boundary.rawCount,
      count: boundary.features.length,
    },
    {
      id: "well-ledger",
      name: "井位台账",
      format: "结构化点表",
      crs: "wgs84",
      layer: "wells",
      rawCount: RAW_WELLS.length,
      count: wellFeatures.length,
    },
    {
      id: "station-amap",
      name: "站场标注",
      format: "POI 导出（GCJ-02）",
      crs: "gcj02",
      layer: "stations",
      rawCount: RAW_STATIONS.length,
      count: stationFeatures.length,
    },
    {
      id: "pipeline-ledger",
      name: "集输管网台账",
      format: "端点关联表",
      crs: "wgs84",
      layer: "pipelines",
      rawCount: RAW_PIPELINES.length,
      count: pipelineFeatures.length,
    },
  ];

  // ⑥ 原始记录总数
  const totalRaw =
    boundary.rawCount +
    RAW_WELLS.length +
    RAW_STATIONS.length +
    RAW_PIPELINES.length;

  return { features, sources, issues, totalRaw };
}

/**
 * =====================================================================
 * TODO 核心 4：汇总质量报告
 * =====================================================================
 *
 * 输入：features（统一后的要素）、issues（问题列表）、totalRaw（原始条目数，默认 features.length）
 * 输出：QualityReport
 *
 * 步骤：
 *   1. 复制一份空统计：const byKind = { ...EMPTY_BY_KIND }；
 *   2. 遍历 features，按 feature.kind 累加 byKind[feature.kind] += 1；
 *   3. 遍历 issues：
 *        level === "error" → errors += 1；
 *        其他（warning）→ warnings += 1；
 *   4. 返回 { total: totalRaw, valid: features.length, byKind, errors, warnings, issues }。
 *
 * 小提示：
 *   total 是「原始条目数」，valid 是「入库要素数」；
 *   省界 MultiPolygon 会被拆成 4 条，所以 valid 可能大于 total，这是正常的。
 * =====================================================================
 */
export function buildQualityReport(
  features: MapFeature[],
  issues: DataIssue[],
  totalRaw = features.length,
): QualityReport {
  const byKind = { ...EMPTY_BY_KIND };
  for (const feature of features) {
    byKind[feature.kind] += 1;
  }

  let errors = 0;
  let warnings = 0;
  for (const item of issues) {
    if (item.level === "error") {
      errors += 1;
    } else {
      warnings += 1;
    }
  }

  return {
    total: totalRaw,
    valid: features.length,
    byKind,
    errors,
    warnings,
    issues,
  };
}

