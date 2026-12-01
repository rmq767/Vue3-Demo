/**
 * 井数据与井眼轨迹（演示数据）
 *
 * 轨迹采用简化 build & hold 模型：垂直段 → 造斜段 → 稳斜段。
 * TVD、水平位移由轨迹积分推导，避免手填数据与三维图形对不上。
 */
import { groundElevAt } from "./strata";

export type WellType = "vertical" | "directional" | "horizontal";

export interface WellDef {
  id: string;
  name: string;
  type: WellType;
  /** 井口局部坐标（m） */
  x: number;
  z: number;
  /** 完钻井深（MD，m） */
  td: number;
  /** 造斜点井深（m），直井为 0 */
  kop: number;
  /** 造斜段长度（m） */
  buildLength: number;
  /** 目标井斜角（°，直井 0） */
  incTarget: number;
  /** 方位角（°，以 +x 为 0，逆时针） */
  azimuth: number;
  /** 目的层 */
  reservoir: string;
  /** 钻井周期（d） */
  cycleDays: number;
  /** 开钻日期 */
  spudDate: string;
  /** 邻井井距（m），用于方案对比占位 */
  offset?: string;
}

export interface TrajectoryPoint {
  md: number;
  /** 场景坐标：y 向下为负 */
  x: number;
  y: number;
  z: number;
  inc: number;
}

export interface CasingString {
  name: string;
  size: string;
  from: number;
  to: number;
}

export interface WellRuntime extends WellDef {
  groundElev: number;
  path: TrajectoryPoint[];
  /** 垂深（m） */
  tvd: number;
  /** 水平位移（m） */
  lateral: number;
  /** 井身结构（演示） */
  casing: CasingString[];
  /** 目的层顶深（m） */
  reservoirTop: number;
}

export const WELL_DEFS: WellDef[] = [
  {
    id: "CX-1",
    name: "CX-1",
    type: "vertical",
    x: -2200,
    z: -800,
    td: 3120,
    kop: 0,
    buildLength: 0,
    incTarget: 0,
    azimuth: 0,
    reservoir: "T3x2",
    cycleDays: 58,
    spudDate: "2025-03-12",
    offset: "距 CX-2 井 1.6 km",
  },
  {
    id: "CX-2",
    name: "CX-2",
    type: "directional",
    x: -1500,
    z: 700,
    td: 3480,
    kop: 1250,
    buildLength: 620,
    incTarget: 38,
    azimuth: 18,
    reservoir: "T3x2",
    cycleDays: 76,
    spudDate: "2025-04-02",
    offset: "距 CX-1 井 1.6 km",
  },
  {
    id: "CX-3",
    name: "CX-3",
    type: "horizontal",
    x: -300,
    z: -1400,
    td: 3860,
    kop: 2350,
    buildLength: 520,
    incTarget: 86,
    azimuth: 40,
    reservoir: "T3x2",
    cycleDays: 108,
    spudDate: "2025-05-18",
    offset: "距 CX-2 井 2.4 km",
  },
  {
    id: "CX-4",
    name: "CX-4",
    type: "directional",
    x: 800,
    z: 600,
    td: 3320,
    kop: 1100,
    buildLength: 560,
    incTarget: 32,
    azimuth: 150,
    reservoir: "T3x2",
    cycleDays: 71,
    spudDate: "2025-06-09",
    offset: "距 CX-3 井 2.1 km",
  },
  {
    id: "CX-5",
    name: "CX-5",
    type: "vertical",
    x: 1700,
    z: -900,
    td: 2980,
    kop: 0,
    buildLength: 0,
    incTarget: 0,
    azimuth: 0,
    reservoir: "T3x2",
    cycleDays: 55,
    spudDate: "2025-07-01",
    offset: "距 CX-4 井 1.8 km",
  },
  {
    id: "CX-6",
    name: "CX-6",
    type: "directional",
    x: 2350,
    z: 1000,
    td: 3560,
    kop: 1500,
    buildLength: 680,
    incTarget: 45,
    azimuth: 200,
    reservoir: "T3x2",
    cycleDays: 82,
    spudDate: "2025-08-14",
    offset: "距 CX-5 井 2.0 km",
  },
];

export const WELL_TYPE_LABEL: Record<WellType, string> = {
  vertical: "直井",
  directional: "定向井",
  horizontal: "水平井",
};

/** 井斜角随井深变化，单位：度 */
function inclinationAt(def: WellDef, md: number): number {
  if (def.type === "vertical" || md <= def.kop) return 0;
  const t = Math.min(1, (md - def.kop) / Math.max(1, def.buildLength));
  return def.incTarget * t;
}

function buildTrajectory(def: WellDef, groundElev: number): TrajectoryPoint[] {
  const step = 20;
  const points: TrajectoryPoint[] = [];
  let x = def.x;
  let z = def.z;
  let depth = 0;
  for (let md = 0; md <= def.td; md += step) {
    const inc = inclinationAt(def, md);
    const rad = (inc * Math.PI) / 180;
    const azi = (def.azimuth * Math.PI) / 180;
    points.push({ md, x, y: groundElev - depth, z, inc });
    const ds = Math.min(step, def.td - md);
    x += Math.sin(rad) * Math.cos(azi) * ds;
    z += Math.sin(rad) * Math.sin(azi) * ds;
    depth += Math.cos(rad) * ds;
  }
  return points;
}

function casingProgram(def: WellDef, tvd: number): CasingString[] {
  const surface = def.type === "vertical" ? 600 : 720;
  const technical = def.type === "horizontal" ? def.kop + 180 : 2100;
  const list: CasingString[] = [
    { name: "导管", size: '24"', from: 0, to: 80 },
    { name: "表层套管", size: '13⅜"', from: 0, to: surface },
  ];
  if (technical > surface) {
    list.push({ name: "技术套管", size: '9⅝"', from: 0, to: Math.min(technical, def.td) });
  }
  list.push({ name: "生产套管", size: '5½"', from: 0, to: Math.round(def.td / 10) * 10 });
  if (def.type === "horizontal") {
    list.push({ name: "裸眼/筛管", size: '4½"', from: Math.round(def.kop + 200), to: def.td });
  }
  // tvd 仅用于避免未使用参数告警的语义占位
  void tvd;
  return list;
}

export function buildWells(defs: WellDef[] = WELL_DEFS): WellRuntime[] {
  return defs.map((def) => {
    const groundElev = groundElevAt(def.x, def.z);
    const path = buildTrajectory(def, groundElev);
    const last = path[path.length - 1];
    const tvd = groundElev - last.y;
    const lateral = Math.hypot(last.x - def.x, last.z - def.z);
    return {
      ...def,
      groundElev,
      path,
      tvd,
      lateral,
      casing: casingProgram(def, tvd),
      reservoirTop: 2320,
    };
  });
}
