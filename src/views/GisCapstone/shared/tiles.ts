/**
 * 阶段 2 · 底图与瓦片服务：瓦片数学与请求拼装（你要补 4 个核心函数）
 *
 * 底图服务的核心其实就三件事：
 *   1. 经纬度 ↔ 瓦片行列号（Web Mercator 瓦片金字塔）
 *   2. 按服务类型（XYZ / WMTS / WMS）拼出正确的请求地址
 *   3. 主源挂了怎么办（按优先级 / 延迟选一个可用源，都挂则无底图降级）
 *
 * ============ 已给出 ============
 *   - 常量：WEB_MERCATOR_HALF_WORLD、TILE_SIZE、MAX_MERCATOR_LAT
 *   - clampMercatorLat：把纬度限制在 Web Mercator 有效范围内
 *   - mercatorX / mercatorY：经纬度 → Web Mercator 平面坐标（画瓦片网格用）
 *   - 类型：TileCoord / TileBounds / TileRequestConfig / TileSourceCandidate
 *
 * ============ 你要补 ============
 *   核心 2-1：lngLatToTile     经纬度 → 瓦片行列号 (x, y, z)
 *   核心 2-2：tileBounds       瓦片行列号 → 经纬度包围盒
 *   核心 2-3：buildTileRequest 按 XYZ / WMTS / WMS 拼请求 URL
 *   核心 2-4：pickTileSource   主备源降级：选一个当前可用的底图源
 *
 * ============ 验收 ============
 *   实现后把 tiles.test.ts 里的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared/tiles.test.ts
 */
import type { LonLat } from "./types";

/** Web Mercator 投影的世界半宽（米）：赤道周长的一半 */
export const WEB_MERCATOR_HALF_WORLD = 20037508.342789244;

/** 单张瓦片边长（像素），行业约定 256 */
export const TILE_SIZE = 256;

/** Web Mercator 能表示的最大纬度（再往极地会被拉成无穷大） */
export const MAX_MERCATOR_LAT = 85.05112878;

export interface TileCoord {
  x: number;
  y: number;
  z: number;
}

export interface TileBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export type TileServiceType = "xyz" | "wmts" | "wms";

export interface TileRequestConfig {
  type: TileServiceType;
  /** XYZ 传带 {x}/{y}/{z} 的模板；WMTS / WMS 传不带查询串的服务地址 */
  url: string;
  x: number;
  y: number;
  z: number;
  /** WMTS / WMS 的图层名 */
  layer?: string;
  /** WMTS 样式，默认 default */
  style?: string;
  /** WMTS 矩阵集，默认 WebMercatorQuad */
  tileMatrixSet?: string;
  /** 鉴权 key，有值时拼到 URL 末尾 */
  token?: string;
}

export interface TileSourceCandidate {
  id: string;
  name: string;
  /** 数值越小越优先（比如 1 = 本地离线包，2 = 主服务，3 = 备用服务） */
  priority: number;
  online: boolean;
  latencyMs: number;
}

/** 已给出：把纬度夹到 Web Mercator 有效区间，避免 tan(90°) 变成无穷大 */
export function clampMercatorLat(lat: number): number {
  return Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
}

/** 已给出：经度 → Web Mercator X（米），画网格时用 */
export function mercatorX(lon: number): number {
  return (lon * WEB_MERCATOR_HALF_WORLD) / 180;
}

/** 已给出：纬度 → Web Mercator Y（米，北为正），画网格时用 */
export function mercatorY(lat: number): number {
  const clamped = clampMercatorLat(lat);
  const rad = (clamped * Math.PI) / 180;
  return (
    (Math.log(Math.tan(Math.PI / 4 + rad / 2)) * WEB_MERCATOR_HALF_WORLD) /
    Math.PI
  );
}

/**
 * TODO 核心 2-1：经纬度 → 瓦片行列号（Slippy Map 约定）
 *
 * 公式（n = 2^z 是第 z 级的瓦片总数，每边 n 张）：
 *   x = floor((lon + 180) / 360 * n)
 *   latRad = lat * Math.PI / 180
 *   y = floor((1 - ln(tan(latRad) + 1 / cos(latRad)) / Math.PI) / 2 * n)
 *
 * 步骤：
 *   1. 先 clampMercatorLat(lat)，防止极地纬度把 y 算成负数或越界；
 *   2. 按上面公式算出 x、y 后向下取整；
 *   3. 把 x / y 夹在 [0, n - 1]（边界的 180° 或恰好落在最外侧时会得到 n）；
 *   4. 返回 { x, y, z }。
 *
 * 常见坑：
 *   - 瓦片 y 轴是「从北往南」增长的（左上角是 0,0），别按数学坐标从下往上算；
 *   - 用 Math.log(tan + 1/cos) 或 Math.asinh(tan) 都可以，二者等价；
 *   - 返回整数（Math.floor），不要保留小数。
 *
 * 验收例子：
 *   lngLatToTile(116.391, 39.907, 10) → { x: 843, y: 388, z: 10 }
 */
export function lngLatToTile(lon: number, lat: number, z: number): TileCoord {
  // TODO: 按上面的步骤实现。现在先返回 0,0，页面上的行列号会一直是 0。
  lat = clampMercatorLat(lat);
  const n = 2 ** z;
  let x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  let y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  x = Math.max(0, Math.min(n - 1, x));
  y = Math.max(0, Math.min(n - 1, y));
  return { x, y, z };
}

/**
 * TODO 核心 2-2：瓦片行列号 → 经纬度包围盒
 *
 * 这是上面公式的逆运算（Web Mercator 反算）：
 *   n = 2^z
 *   west  = x / n * 360 - 180
 *   east  = (x + 1) / n * 360 - 180
 *   north = atan(sinh(π * (1 - 2 * y / n))) * 180 / π
 *   south = atan(sinh(π * (1 - 2 * (y + 1) / n))) * 180 / π
 *
 * 步骤：
 *   1. 计算 n = 2^z；
 *   2. 按公式分别求 west / east（用经度线性反算）与 north / south（用 Mercator 反算）；
 *   3. 返回 { west, south, east, north }（单位：度）。
 *
 * 常见坑：
 *   - north 一定大于 south；y 越大（越靠南）纬度越低；
 *   - sinh / atan 是 JS 原生 Math.sinh / Math.atan；
 *   - 这个包围盒是画瓦片网格、算 WMS BBOX、判断点落在哪张瓦片的基础。
 *
 * 验收例子：
 *   tileBounds(843, 388, 10) 的 west ≈ 116.3672、east ≈ 116.7188、
 *   south ≈ 39.6395、north ≈ 39.9097，并且 (116.391, 39.907) 落在其中。
 */
export function tileBounds(x: number, y: number, z: number): TileBounds {
  // TODO: 按上面的步骤实现。现在先返回全 0，瓦片网格画不出来（页面会提示待实现）。
  const n = 2 ** z;
  const west = (x / n) * 360 - 180;
  const east = ((x + 1) / n) * 360 - 180;
  const north =
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const south =
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI;
  return { west, south, east, north };
}

/** 小工具（已给出）：有 token 时按 URL 里是否已有 ? 选择拼接符 */
function withToken(url: string, token?: string): string {
  if (!token) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}key=${encodeURIComponent(token)}`;
}

/**
 * TODO 核心 2-3：按服务类型拼瓦片请求 URL
 *
 * 三种常见服务协议的差异：
 *
 *   1. XYZ（切片模板）
 *      - 直接替换模板里的 {x}、{y}、{z}；
 *      - 模板里可能本身带查询参数，有 token 时在末尾追加 &key=...（已有 ? 用 &，否则用 ?）。
 *
 *   2. WMTS（OGC 标准，KVP 绑定）
 *      - 基础地址（不带查询串）+ 固定参数：
 *        SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0
 *        &LAYER={layer}&STYLE={style 默认 default}
 *        &FORMAT=image/png&TILEMATRIXSET={tileMatrixSet 默认 WebMercatorQuad}
 *        &TILEMATRIX={z}&TILEROW={y}&TILECOL={x}
 *      - 注意：WMTS 里「行 = y、列 = x」，别写反。
 *
 *   3. WMS（OGC 标准，GetMap）
 *      - 需要把当前瓦片换算成 Web Mercator 平面坐标的 BBOX（minX,minY,maxX,maxY）：
 *          world = 2 * WEB_MERCATOR_HALF_WORLD
 *          span  = world / 2^z
 *          minX  = -WEB_MERCATOR_HALF_WORLD + x * span
 *          maxY  =  WEB_MERCATOR_HALF_WORLD - y * span
 *          maxX  = minX + span
 *          minY  = maxY - span
 *      - 基础地址 + 参数：
 *        SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.0&LAYERS={layer}&STYLES=
 *        &FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857
 *        &WIDTH=256&HEIGHT=256&BBOX={minX},{minY},{maxX},{maxY}
 *      - BBOX 顺序是 minX,minY,maxX,maxY，不是左上右下；
 *        每个分量用 toFixed(2) 保留两位小数（验收用例按两位小数比对）。
 *
 * 公共要求：
 *   - layer / style / tileMatrixSet 等参数用 encodeURIComponent 编码；
 *   - 有 token 统一走已给出的 withToken(url, token)（追加 key=...）；
 *   - WMTS / WMS 的 url 先去掉末尾多余的 ? 或 & 再拼参数。
 *
 * 验收：
 *   - XYZ 模板的 {x}/{y}/{z} 被正确替换，token 拼接正确；
 *   - WMTS 结果包含 TILEMATRIX / TILEROW / TILECOL 且行列不反；
 *   - WMS 结果包含 BBOX，z=0 时约为 -20037508.34,-20037508.34,20037508.34,20037508.34。
 */
export function buildTileRequest(config: TileRequestConfig): string {
  if (config.type === "xyz") {
    const url = config.url
      .replace(/\{x\}/g, String(config.x))
      .replace(/\{y\}/g, String(config.y))
      .replace(/\{z\}/g, String(config.z));
    return withToken(url, config.token);
  }
  const base = config.url.replace(/[?&]+$/, "");
  const layer = encodeURIComponent(config.layer ?? "");
  if (config.type === "wmts") {
    const url =
      `${base}?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0` +
      `&LAYER=${layer}&STYLE=${encodeURIComponent(config.style || "default")}` +
      `&FORMAT=image/png&TILEMATRIXSET=${encodeURIComponent(config.tileMatrixSet || "WebMercatorQuad")}` +
      `&TILEMATRIX=${config.z}&TILEROW=${config.y}&TILECOL=${config.x}`;
    return withToken(url, config.token);
  }
  if (config.type === "wms") {
    const world = 2 * WEB_MERCATOR_HALF_WORLD;
    const span = world / 2 ** config.z;
    const minX = -WEB_MERCATOR_HALF_WORLD + config.x * span;
    const maxY = WEB_MERCATOR_HALF_WORLD - config.y * span;
    const maxX = minX + span;
    const minY = maxY - span;
    const url =
      `${base}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.0&LAYERS=${layer}&STYLES=` +
      `&FORMAT=image/png&TRANSPARENT=true&SRS=EPSG:3857&WIDTH=${TILE_SIZE}&HEIGHT=${TILE_SIZE}` +
      `&BBOX=${minX.toFixed(2)},${minY.toFixed(2)},${maxX.toFixed(2)},${maxY.toFixed(2)}`;
    return withToken(url, config.token);
  }
  return "";
}

/**
 * TODO 核心 2-4：底图源降级选择
 *
 * 场景：线上有本地离线包、主瓦片服务、备用服务多个候选，
 * 需要在当前可用（online === true 且延迟不超过阈值）的候选里挑一个最优的。
 *
 * 规则：
 *   1. 过滤掉 online === false 的，以及 latencyMs > maxLatencyMs 的（太慢视为不可用）；
 *   2. 在剩下的里面排序：priority 数值小的优先；priority 相同则 latencyMs 小的优先；
 *   3. 返回排在最前面的那个；一个可用源都没有就返回 null
 *      （页面显示「自动降级为无底图，数据层不受影响」）。
 *
 * 常见坑：
 *   - 不要原地修改传入数组（用 [...candidates].filter(...).sort(...)）；
 *   - 优先级是「数值越小越优先」，不要按数值降序排；
 *   - 没有可用源不是抛错，而是返回 null，让调用方走降级分支。
 *
 * 验收：
 *   - 离线 / 慢源被跳过；
 *   - 多个在线源里返回 priority 最小的；
 *   - 全部不可用时返回 null。
 */
export function pickTileSource(
  candidates: TileSourceCandidate[],
  maxLatencyMs = 3000,
): TileSourceCandidate | null {
  // TODO: 按上面的规则实现。现在先返回 null，页面会显示「无可用源」。
  const available = candidates.filter(
    (item) => item.online && item.latencyMs <= maxLatencyMs,
  );
  if (available.length === 0) {
    return null;
  }
  available.sort(
    (a, b) => a.priority - b.priority || a.latencyMs - b.latencyMs,
  );
  return available[0];
}

/** 小工具（已给出）：瓦片中心点的经纬度，方便在页面上展示当前瓦片位置 */
export function tileCenter(bounds: TileBounds): LonLat {
  return {
    lon: (bounds.west + bounds.east) / 2,
    lat: (bounds.south + bounds.north) / 2,
  };
}

