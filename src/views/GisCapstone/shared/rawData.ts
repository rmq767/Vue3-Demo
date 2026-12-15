/**
 * 阶段 1 的原始测试数据
 *
 * 借用油气田样例（井位 / 站场 / 管网）作为数据载体，重点不是业务，
 * 而是模拟真实世界里「多个来源、多种坐标系、多种结构」的不规范输入：
 *   1. 井位点表：WGS84 经纬度，一条一行；
 *   2. 站场 POI：GCJ-02 坐标（和 WGS84 有几百米偏移）；
 *   3. 集输管网：只存起止点 id，不给坐标，需要关联端点才能生成几何；
 *   4. 行政区划：GeoJSON 面要素（在 dataset.ts 里读取省界文件）。
 *
 * 真实世界的数据比这乱得多，但「先统一、再入库」的技术思路完全一样。
 */

export type WellStatus = "normal" | "warning" | "offline";
export type StationStatus = "normal" | "maintenance";
export type PipelineStatus = "running" | "maintenance" | "stopped";
export type PipelineService = "rawGas" | "sweetGas" | "producedWater";

export interface RawPlatform {
  id: string;
  name: string;
  /** WGS84 */
  lon: number;
  lat: number;
  stationId: string;
  commissionedAt: string;
}

export interface RawWell {
  id: string;
  name: string;
  platformId: string;
  /** WGS84 */
  lon: number;
  lat: number;
  depth: number;
  lateral: number;
  /** 日产气，万 m³/d */
  dailyGas: number;
  status: WellStatus;
  h2s?: number;
  pressure?: number;
  temp?: number;
  water?: number;
}

export interface RawStation {
  id: string;
  name: string;
  /** 注意：原始值是 GCJ-02（模拟地图 POI 导出） */
  lon: number;
  lat: number;
  type: string;
  medium: string;
  capacity: number;
  pressure: number;
  status: StationStatus;
  commissionedAt: string;
}

export interface RawPipeline {
  id: string;
  name: string;
  fromId: string;
  toId: string;
  service: PipelineService;
  diameter: number;
  designPressure: number;
  lengthKm: number;
  status: PipelineStatus;
}

export const RAW_PLATFORMS: RawPlatform[] = [
  { id: "PF-03", name: "3#平台", lon: 103.86, lat: 31.06, stationId: "S-02", commissionedAt: "2022-03" },
  { id: "PF-04", name: "4#平台", lon: 103.895, lat: 31.09, stationId: "S-02", commissionedAt: "2022-03" },
  { id: "PF-05", name: "5#平台", lon: 103.825, lat: 30.995, stationId: "S-03", commissionedAt: "2023-06" },
  { id: "PF-06", name: "6#平台", lon: 103.955, lat: 31.06, stationId: "S-04", commissionedAt: "2024-03" },
  { id: "PF-07", name: "7#平台", lon: 103.975, lat: 31.025, stationId: "S-04", commissionedAt: "2025-12" },
  { id: "PF-08", name: "8#平台", lon: 103.905, lat: 31.12, stationId: "S-05", commissionedAt: "2025-12" },
];

/** 同一平台上的井口按小范围散开，避免 29 口井叠成一个点 */
const WELL_OFFSETS: [number, number][] = [
  [0, 0],
  [0.006, 0.003],
  [-0.005, 0.004],
  [0.002, -0.006],
  [-0.007, -0.002],
  [0.005, -0.004],
];

interface WellSeed {
  id: string;
  name: string;
  dailyGas: number;
  depth: number;
  lateral: number;
  status?: WellStatus;
  h2s?: number;
  pressure?: number;
  temp?: number;
  water?: number;
}

const WELL_SEEDS: Record<string, WellSeed[]> = {
  "PF-03": [
    { id: "W-301", name: "彭州3-1D", dailyGas: 18.2, depth: 6180, lateral: 980 },
    { id: "W-302", name: "彭州3-2D", dailyGas: 16.7, depth: 6250, lateral: 1050 },
    { id: "W-303", name: "彭州3-3D", dailyGas: 15.4, depth: 6120, lateral: 900 },
    { id: "W-304", name: "彭州3-4D", dailyGas: 14.8, depth: 6300, lateral: 1120 },
  ],
  "PF-04": [
    { id: "W-401", name: "彭州4-1D", dailyGas: 17.5, depth: 6320, lateral: 1000 },
    { id: "W-402", name: "彭州4-2D", dailyGas: 22.0, depth: 6380, lateral: 1100 },
    { id: "W-403", name: "彭州4-3D", dailyGas: 16.1, depth: 6280, lateral: 950 },
    { id: "W-404", name: "彭州4-4D", dailyGas: 15.2, depth: 6400, lateral: 1080 },
    { id: "W-405", name: "彭州4-5D", dailyGas: 13.3, depth: 6350, lateral: 1020 },
  ],
  "PF-05": [
    { id: "W-501", name: "彭州5-1D", dailyGas: 28.5, depth: 8208, lateral: 1200 },
    { id: "W-502", name: "彭州5-2D", dailyGas: 19.2, depth: 7900, lateral: 1150 },
    { id: "W-503", name: "彭州5-3D", dailyGas: 17.0, depth: 7760, lateral: 1080 },
    { id: "W-504", name: "彭州5-4D", dailyGas: 15.7, depth: 7680, lateral: 1020 },
    { id: "W-505", name: "彭州5-5D", dailyGas: 14.1, depth: 7520, lateral: 980 },
  ],
  "PF-06": [
    { id: "W-601", name: "彭州6-1D", dailyGas: 18.6, depth: 6420, lateral: 1040 },
    { id: "W-602", name: "彭州6-2D", dailyGas: 17.8, depth: 6380, lateral: 980 },
    { id: "W-603", name: "彭州6-3D", dailyGas: 16.9, depth: 6300, lateral: 920 },
    { id: "W-604", name: "彭州6-4D", dailyGas: 16.2, depth: 6260, lateral: 880 },
    { id: "W-605", name: "彭州6-5D", dailyGas: 15.1, depth: 6220, lateral: 850 },
    { id: "W-606", name: "彭州6-6D", dailyGas: 0, depth: 6100, lateral: 0, status: "offline" },
  ],
  "PF-07": [
    { id: "W-701", name: "彭州7-1D", dailyGas: 15.7, depth: 6050, lateral: 780 },
    { id: "W-702", name: "彭州7-2D", dailyGas: 14.9, depth: 6000, lateral: 740 },
    { id: "W-703", name: "彭州7-3D", dailyGas: 14.2, depth: 5960, lateral: 700 },
    { id: "W-704", name: "彭州7-4D", dailyGas: 13.5, depth: 5920, lateral: 680 },
  ],
  "PF-08": [
    { id: "W-801", name: "彭州8-1D", dailyGas: 16.8, depth: 6150, lateral: 900 },
    { id: "W-802", name: "彭州8-2D", dailyGas: 15.6, depth: 6120, lateral: 860 },
    { id: "W-803", name: "彭州8-3D", dailyGas: 14.7, depth: 6080, lateral: 820 },
    { id: "W-804", name: "彭州8-4D", dailyGas: 13.9, depth: 6040, lateral: 780 },
    {
      id: "W-805",
      name: "彭州8-5D",
      dailyGas: 12.4,
      depth: 6000,
      lateral: 760,
      status: "warning",
      h2s: 91.5,
      pressure: 54.8,
      temp: 70.1,
      water: 6.2,
    },
  ],
};

/** 展开成「一条井一行」的台账结构 */
export const RAW_WELLS: RawWell[] = RAW_PLATFORMS.flatMap((platform) =>
  (WELL_SEEDS[platform.id] ?? []).map((seed, index) => {
    const [dLon, dLat] = WELL_OFFSETS[index % WELL_OFFSETS.length];
    // 每口井加一点确定性的错位，保证井口散开在平台四周
    return {
      ...seed,
      platformId: platform.id,
      lon: Number((platform.lon + dLon).toFixed(6)),
      lat: Number((platform.lat + dLat).toFixed(6)),
      status: seed.status ?? "normal",
    };
  }),
);

/**
 * 站场 POI（原始坐标系 GCJ-02）。
 * 模拟从地图平台导出的 POI 表：直接和 WGS84 点叠在一起会整体偏移几百米，
 * 这正是阶段 1 坐标归一要解决的技术问题。
 */
export const RAW_STATIONS: RawStation[] = [
  { id: "S-01", name: "中心控制站", lon: 103.93, lat: 31.045, type: "中心控制站", medium: "none", capacity: 0, pressure: 0, status: "normal", commissionedAt: "2024-03" },
  { id: "S-02", name: "1#脱硫站", lon: 103.905, lat: 31.075, type: "脱硫站", medium: "rawGas", capacity: 150, pressure: 8.8, status: "normal", commissionedAt: "2024-03" },
  { id: "S-03", name: "2#脱硫站", lon: 103.835, lat: 31.005, type: "脱硫站", medium: "rawGas", capacity: 150, pressure: 8.5, status: "normal", commissionedAt: "2024-03" },
  { id: "S-04", name: "3#脱硫站", lon: 103.955, lat: 31.045, type: "脱硫站", medium: "rawGas", capacity: 150, pressure: 8.7, status: "normal", commissionedAt: "2024-03" },
  { id: "S-05", name: "4#脱硫站", lon: 103.905, lat: 31.105, type: "脱硫站", medium: "rawGas", capacity: 100, pressure: 8.4, status: "normal", commissionedAt: "2025-12" },
  { id: "S-06", name: "外输首站", lon: 103.945, lat: 31.025, type: "外输首站", medium: "sweetGas", capacity: 600, pressure: 6.8, status: "normal", commissionedAt: "2024-03" },
  { id: "S-07", name: "水处理站", lon: 103.965, lat: 30.995, type: "水处理站", medium: "water", capacity: 5000, pressure: 0.6, status: "maintenance", commissionedAt: "2023-04" },
  { id: "S-08", name: "应急救援站", lon: 103.915, lat: 31.025, type: "应急救援站", medium: "none", capacity: 0, pressure: 0, status: "normal", commissionedAt: "2024-03" },
];

/** 集输管网表：只有端点 id，不存坐标（考察「关系数据 → 几何」的关联补全） */
export const RAW_PIPELINES: RawPipeline[] = [
  { id: "P-01", name: "3#平台—1#脱硫站集气干线", fromId: "PF-03", toId: "S-02", service: "rawGas", diameter: 400, designPressure: 10, lengthKm: 8.2, status: "running" },
  { id: "P-02", name: "4#平台—1#脱硫站集气干线", fromId: "PF-04", toId: "S-02", service: "rawGas", diameter: 400, designPressure: 10, lengthKm: 7.4, status: "running" },
  { id: "P-03", name: "5#平台—2#脱硫站集气干线", fromId: "PF-05", toId: "S-03", service: "rawGas", diameter: 350, designPressure: 10, lengthKm: 6.8, status: "running" },
  { id: "P-04", name: "6#平台—3#脱硫站集气干线", fromId: "PF-06", toId: "S-04", service: "rawGas", diameter: 350, designPressure: 10, lengthKm: 5.9, status: "running" },
  { id: "P-05", name: "7#平台—3#脱硫站集气干线", fromId: "PF-07", toId: "S-04", service: "rawGas", diameter: 300, designPressure: 10, lengthKm: 4.7, status: "running" },
  { id: "P-06", name: "8#平台—4#脱硫站集气干线", fromId: "PF-08", toId: "S-05", service: "rawGas", diameter: 300, designPressure: 10, lengthKm: 4.1, status: "running" },
  { id: "P-07", name: "1#脱硫站—外输首站净化气干线", fromId: "S-02", toId: "S-06", service: "sweetGas", diameter: 450, designPressure: 6.3, lengthKm: 3.8, status: "running" },
  { id: "P-08", name: "2#脱硫站—外输首站净化气干线", fromId: "S-03", toId: "S-06", service: "sweetGas", diameter: 400, designPressure: 6.3, lengthKm: 3.2, status: "running" },
  { id: "P-09", name: "3#脱硫站—外输首站净化气干线", fromId: "S-04", toId: "S-06", service: "sweetGas", diameter: 400, designPressure: 6.3, lengthKm: 2.7, status: "running" },
  { id: "P-10", name: "4#脱硫站—外输首站净化气干线", fromId: "S-05", toId: "S-06", service: "sweetGas", diameter: 300, designPressure: 6.3, lengthKm: 2.3, status: "running" },
  { id: "P-11", name: "1#脱硫站—水处理站采出水线", fromId: "S-02", toId: "S-07", service: "producedWater", diameter: 150, designPressure: 4, lengthKm: 1.9, status: "maintenance" },
  { id: "P-12", name: "3#脱硫站—水处理站采出水线", fromId: "S-04", toId: "S-07", service: "producedWater", diameter: 150, designPressure: 4, lengthKm: 2.0, status: "running" },
];

/** 演示用导入文件：一块井场围栏 + 一条巡检路线（WGS84） */
export const DEMO_IMPORT_GEOJSON = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { id: "FENCE-01", name: "彭州3#井场围栏", type: "井场围栏", areaKm2: 0.42 },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [103.849, 31.052],
            [103.871, 31.052],
            [103.871, 31.068],
            [103.849, 31.068],
            [103.849, 31.052],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: { id: "ROUTE-01", name: "1#巡检路线", type: "巡检路线", lengthKm: 5.6 },
      geometry: {
        type: "LineString",
        coordinates: [
          [103.86, 31.06],
          [103.88, 31.072],
          [103.895, 31.09],
        ],
      },
    },
  ],
} as const;
