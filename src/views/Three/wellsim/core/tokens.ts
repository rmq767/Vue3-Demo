/**
 * 井筒 · 套管 · 地层 · 采油树仿真模型的尺度、层序与井身结构参数。
 * 本页所有 hex 只允许出现在这里，`.vue` 通过 cssVars() 注入的变量取色。
 */

/**
 * 垂向比例：1 米地层折算 0.05 个场景单位（约 1:20）。
 * 径向另有夸张，否则 7" 套管在剖面里细得看不见。
 */
export const DEPTH_SCALE = 0.05;

/** 埋深（米）→ 场景 y 坐标 */
export const depthY = (depth: number): number => -depth * DEPTH_SCALE;

export interface Stratum {
  name: string;
  color: string;
  /** 层厚，米 */
  thickness: number;
  /** 含油储层：加一点自发光并单独标注 */
  reservoir?: boolean;
}

/** 自上而下的地层层序，总厚 1780 m，与完钻井深对齐 */
export const STRATA: Stratum[] = [
  { name: "第四系松散层", color: "#CDBB9B", thickness: 30 },
  { name: "新近系砂岩", color: "#C0A783", thickness: 120 },
  { name: "古近系泥岩", color: "#A98D6C", thickness: 210 },
  { name: "白垩系砂泥岩", color: "#A79A85", thickness: 310 },
  { name: "侏罗系页岩", color: "#8E8C82", thickness: 300 },
  { name: "三叠系灰岩", color: "#B3AA98", thickness: 240 },
  { name: "石炭系煤系", color: "#7E7A70", thickness: 180 },
  { name: "奥陶系灰岩", color: "#A9B1A9", thickness: 250 },
  { name: "志留系泥岩盖层", color: "#8B8578", thickness: 60 },
  { name: "含油砂岩储层", color: "#C08B3E", thickness: 80, reservoir: true },
  { name: "前寒武系变质岩", color: "#6B6862", thickness: 220 },
];

/** 前寒武系只是为了把井底包进岩体，完钻井深仍是 1780 m */
export const TOTAL_DEPTH = STRATA.reduce((sum, s) => sum + s.thickness, 0);
export const WELL_DEPTH = 1780;

/** 地层块段尺寸，单位：场景单位（1 单位 ≈ 20 m 垂深） */
export const SCENE = {
  width: 92,
  blockDepth: 54,
  /** 正前方剖切槽：贴着井筒开一条窄槽，地层从三面裹住井 */
  notchWidth: 16.5,
  notchDepth: 10.5,
  /** 地表覆土厚度 */
  surface: 0.8,
};

/** 井口位置：嵌在剖切槽里 */
export const WELL = { x: 0, z: -5.2 };

export interface CasingSpec {
  key: string;
  name: string;
  /** 英寸规格 */
  size: string;
  diameter: string;
  grade: string;
  wall: string;
  /** 下深，米 */
  shoeDepth: number;
  /** 场景半径，已做径向夸张 */
  radius: number;
  /** 出地面高度 */
  comeOut: number;
  /** 水泥返深，米；0 表示返至地面 */
  cementTop: number;
  color: string;
}

/** 四开井身结构 */
export const CASINGS: CasingSpec[] = [
  {
    key: "conductor",
    name: "导管",
    size: '30"',
    diameter: "φ762.0 mm",
    grade: "Q235B",
    wall: "12.7 mm",
    shoeDepth: 30,
    radius: 4.3,
    comeOut: 0.7,
    cementTop: 0,
    color: "#7F8C95",
  },
  {
    key: "surface",
    name: "表层套管",
    size: '13-3/8"',
    diameter: "φ339.7 mm",
    grade: "J55",
    wall: "9.65 mm",
    shoeDepth: 160,
    radius: 3.7,
    comeOut: 0.9,
    cementTop: 0,
    color: "#98A6AF",
  },
  {
    key: "intermediate",
    name: "技术套管",
    size: '9-5/8"',
    diameter: "φ244.5 mm",
    grade: "N80",
    wall: "10.03 mm",
    shoeDepth: 1000,
    radius: 3.1,
    comeOut: 1.1,
    cementTop: 780,
    color: "#B4C0C7",
  },
  {
    key: "production",
    name: "油层套管",
    size: '7"',
    diameter: "φ177.8 mm",
    grade: "P110",
    wall: "10.36 mm",
    shoeDepth: 1778,
    radius: 2.5,
    comeOut: 1.3,
    cementTop: 1200,
    color: "#D3DCE1",
  },
];

export const TUBING = {
  name: "生产油管",
  size: '3-1/2"',
  diameter: "φ88.9 mm",
  grade: "N80",
  wall: "6.45 mm",
  bottom: 1720,
  radius: 0.95,
  color: "#E1E8EC",
};

/** 封隔器坐封深度，米 */
export const PACKER_DEPTH = 1700;
/** 尾管喇叭口深度，米 */
export const TAIL_BOTTOM = 1765;
/** 射孔段，米 */
export const PERF_TOP = 1712;
export const PERF_BOTTOM = 1750;
/** 储层顶，米 */
export const RESERVOIR_TOP = 1700;

export const WELL_NAME = "川中-07 井";

export const PALETTE = {
  canvas: "#EDF1F4",
  ink: "#22303B",
  inkSoft: "#63768A",
  hairline: "#CFD8E0",
  panel: "rgba(255, 255, 255, 0.9)",
  accent: "#2B7FD4",
  onAccent: "#FFFFFF",
  /** 命中/选中：唯一允许高亮的语义色 */
  select: "#D4582B",
  steel: "#7C8B96",
  steelDark: "#46545F",
  tree: "#B23A2E",
  wheel: "#26323C",
  cement: "#C4C0B6",
  tubing: "#D6DDE1",
  oil: "#E8A33D",
  ground: "#95A57F",
  pad: "#C9CED1",
  wallRing: "#3F4C57",
};

/** 注入页面根元素的 CSS 变量 */
export function cssVars(): Record<string, string> {
  return {
    "--ws-canvas": PALETTE.canvas,
    "--ws-ink": PALETTE.ink,
    "--ws-ink-soft": PALETTE.inkSoft,
    "--ws-hairline": PALETTE.hairline,
    "--ws-panel": PALETTE.panel,
    "--ws-accent": PALETTE.accent,
    "--ws-on-accent": PALETTE.onAccent,
    "--ws-select": PALETTE.select,
    "--ws-tree": PALETTE.tree,
    "--ws-oil": PALETTE.oil,
  };
}
