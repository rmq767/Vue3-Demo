/**
 * 区块与地层定义（演示数据）
 *
 * 三维块体、剖切面、二维地层对比图全部读取同一套曲面函数，
 * 保证三处显示的层界完全一致。
 */

export interface StrataDef {
  id: string;
  /** 地层代号，用于对比图标注 */
  code: string;
  name: string;
  /** 参考点顶深（m，海平面以下相对地表） */
  baseDepth: number;
  color: string;
  /** 是否为目的层 */
  reservoir?: boolean;
}

export const BLOCK = {
  name: "川中须家河区块",
  shortName: "川中区块",
  wellCount: 6,
  /** 局部坐标范围（m），原点为区块中心 */
  extentX: 6400,
  extentZ: 4800,
  /** 参考地表海拔（m） */
  baseElevation: 480,
  maxDepth: 4100,
  center: { lon: 105.42, lat: 30.18 },
};

/** 12 套地层：第四系 → 二叠系，须家河组二段为目的层 */
export const STRATA: StrataDef[] = [
  { id: "Q", code: "Q", name: "第四系", baseDepth: 0, color: "#C9B79A" },
  { id: "K", code: "K", name: "白垩系", baseDepth: 120, color: "#BCA383" },
  { id: "J2s", code: "J₂s", name: "上沙溪庙组", baseDepth: 520, color: "#A98B68" },
  { id: "J2x", code: "J₂x", name: "下沙溪庙组", baseDepth: 980, color: "#98785A" },
  { id: "J1z", code: "J₁z", name: "自流井组", baseDepth: 1420, color: "#8A6B50" },
  { id: "T3x3", code: "T₃x³", name: "须家河组三段", baseDepth: 1780, color: "#7F7F62" },
  {
    id: "T3x2",
    code: "T₃x²",
    name: "须家河组二段",
    baseDepth: 2320,
    color: "#6E8E80",
    reservoir: true,
  },
  { id: "T3x1", code: "T₃x¹", name: "须家河组一段", baseDepth: 2760, color: "#5F7B72" },
  { id: "T2l", code: "T₂l", name: "雷口坡组", baseDepth: 3020, color: "#647989" },
  { id: "T1j", code: "T₁j", name: "嘉陵江组", baseDepth: 3300, color: "#566A7C" },
  { id: "T1f", code: "T₁f", name: "飞仙关组", baseDepth: 3520, color: "#4C5F71" },
  { id: "P", code: "P", name: "二叠系", baseDepth: 3680, color: "#3F5164" },
];

/** 地层底界参考深度：最后一个层用区块最大深度兜底 */
const BASE_BOTTOM = 3900;

/** 区域构造：缓褶皱 + 东倾，幅度约 ±200 m */
function fold(x: number, z: number): number {
  return (
    130 * Math.sin(x / 1500 + 0.35) * Math.cos(z / 1100 - 0.2) +
    45 * Math.sin(z / 620 + 1.1) -
    0.018 * x
  );
}

/** 地表海拔：起伏约 ±22 m，用于井口、地层顶面与对比图 */
export function groundElevAt(x: number, z: number): number {
  return (
    BLOCK.baseElevation +
    16 * Math.sin(x / 1700 + 0.4) -
    11 * Math.cos(z / 1300) +
    5 * Math.sin((x + z) / 900)
  );
}

/** 第 index 套地层的顶界埋深（m） */
export function strataTopDepthAt(index: number, x: number, z: number): number {
  const layer = STRATA[index];
  if (!layer) return BASE_BOTTOM;
  // 不同深度层的褶皱幅度略增，层厚变化控制在 ±15 m，不会穿插
  const factor = 0.35 + index * 0.05;
  return layer.baseDepth + fold(x, z) * factor;
}

/** 第 index 套地层的底界埋深（m），即下一层顶界 */
export function strataBottomDepthAt(index: number, x: number, z: number): number {
  if (index >= STRATA.length - 1) return BASE_BOTTOM + fold(x, z) * 0.9;
  return strataTopDepthAt(index + 1, x, z);
}

/** 地层顶界海拔（m），多井对比图按海拔对齐 */
export function strataTopElevationAt(index: number, x: number, z: number): number {
  return groundElevAt(x, z) - strataTopDepthAt(index, x, z);
}

/** 给定埋深落在哪一套地层 */
export function strataAtDepth(depth: number, x: number, z: number): StrataDef {
  for (let i = STRATA.length - 1; i >= 0; i -= 1) {
    if (depth >= strataTopDepthAt(i, x, z)) return STRATA[i];
  }
  return STRATA[0];
}
