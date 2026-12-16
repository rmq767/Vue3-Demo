/**
 * 阶段 5 · 性能与规模化（你要补 3 个核心函数）
 *
 * 规模化渲染的常见手段，本质上都围绕三个问题：
 *   1. 数据怎么分批处理？（分块，避免一次卡死主线程）
 *   2. 远处的东西要不要画那么细？（LOD 分级）
 *   3. 性能到底变好了没有？（用帧耗时统计说话，而不是“感觉快了”）
 *
 * ============ 已给出 ============
 *   - 类型：ScopePoint / LodLevel / FrameStats
 *   - mulberry32：确定性伪随机数（保证每次刷新数据一致）
 *   - generatePoints：生成 count 个归一化平面点（x, y ∈ [0,1)）
 *   - sampleFrameTimes：模拟若干帧的 JS 处理耗时样本（不依赖 GPU，可复现）
 *
 * ============ 你要补 ============
 *   核心 5-1：splitIntoChunks       把数组按固定大小分块
 *   核心 5-2：assignLodLevel        按距离把物体分到 0 / 1 / 2 级 LOD
 *   核心 5-3：summarizeFrameTimes   从帧耗时样本算 avg / p95 / max
 *
 * ============ 验收 ============
 *   实现后把 performance.test.ts 里的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared/performance.test.ts
 */

/** LOD 级别：0 = 最近（最精细），1 = 中等，2 = 最远（最简 / 可剔除） */
export type LodLevel = 0 | 1 | 2;

export interface ScopePoint {
  id: number;
  /** 归一化平面坐标，范围 [0, 1) */
  x: number;
  y: number;
}

export interface FrameStats {
  /** 平均帧耗时（毫秒） */
  avg: number;
  /** 95 分位帧耗时（毫秒）：比平均值更能反映卡顿 */
  p95: number;
  /** 最大帧耗时（毫秒） */
  max: number;
  /** 样本数量 */
  samples: number;
}

/** 已给出：确定性伪随机数生成器（mulberry32） */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 已给出：生成 count 个归一化平面点（固定 seed → 每次结果一致） */
export function generatePoints(count: number, seed = 20260101): ScopePoint[] {
  const rand = mulberry32(seed);
  const points: ScopePoint[] = new Array(count);
  for (let i = 0; i < count; i += 1) {
    points[i] = { id: i, x: rand(), y: rand() };
  }
  return points;
}

/**
 * 已给出：模拟若干帧的「JS 处理耗时」（毫秒）。
 * 它不测 GPU，只测类似「遍历 / 过滤 / 排序点集」的 CPU 开销，
 * 用来演示「用数据说话」和统计口径（avg 会被个别慢帧拉高，p95 更抗噪）。
 */
export function sampleFrameTimes(count: number, frames = 32): number[] {
  const samples: number[] = [];
  const work = Math.min(Math.max(count, 200), 80000);
  for (let f = 0; f < frames; f += 1) {
    const startedAt = performance.now();
    let acc = 0;
    for (let i = 0; i < work; i += 1) {
      acc += Math.sqrt(i * (f + 1));
    }
    // 加一点固定的基底与抖动：避免极快机器上样本接近 0，无法体现分位数差异
    const cost = performance.now() - startedAt;
    samples.push(Math.max(1, cost + 2 + ((f * 37) % 5)));
    void acc;
  }
  return samples;
}

/**
 * TODO 核心 5-1：把数组按固定大小分块
 *
 * 用途：大批量数据（几万条要素）一次塞进渲染或传给 Worker 容易卡顿，
 * 常见做法是按 chunkSize 分块，逐块处理 / 分帧处理。
 *
 * 步骤：
 *   1. 如果 chunkSize <= 0 或不是整数，直接 throw new Error("chunkSize must be a positive integer")；
 *   2. 从下标 0 开始，每次取 [i, i + chunkSize) 组成一个子数组，push 到结果；
 *   3. 返回结果数组（空数组输入返回 []）。
 *
 * 验收：
 *   splitIntoChunks([1,2,3,4,5], 2) → [[1,2],[3,4],[5]]
 *   splitIntoChunks([], 3) → []
 *   chunkSize = 0 → 抛错
 */
export function splitIntoChunks<T>(items: T[], chunkSize: number): T[][] {
  // TODO: 按上面的步骤实现。现在先返回空数组，页面上的「分块数」会一直是 0。
  if (chunkSize <= 0 || !Number.isInteger(chunkSize))
    throw new Error("chunkSize must be a positive integer");
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * TODO 核心 5-2：按距离分配 LOD 级别
 *
 * 规则：
 *   - distance <= nearThreshold → 0（最近、最精细）
 *   - nearThreshold < distance <= farThreshold → 1（中等）
 *   - distance > farThreshold → 2（最远、最简）
 *
 * 步骤：
 *   1. 负数距离按 0 处理（或先取绝对值，按你的约定写清注释即可）；
 *   2. 用上面两个阈值比较，返回 0 / 1 / 2。
 *
 * 常见坑：
 *   - 边界值归到更精细的一级：等于 nearThreshold 是 0，等于 farThreshold 是 1；
 *   - 阈值通常应满足 nearThreshold <= farThreshold（不必在这里校验，页面已约束）。
 *
 * 验收：assignLodLevel(100, 100, 500) → 0；assignLodLevel(300, 100, 500) → 1；
 *       assignLodLevel(501, 100, 500) → 2。
 */
export function assignLodLevel(
  distance: number,
  nearThreshold: number,
  farThreshold: number,
): LodLevel {
  // TODO: 按上面的步骤实现。现在先固定返回 0，所有点都会显示成最近级别。
  if (distance <= 0) return 0;
  if (distance <= nearThreshold) return 0;
  if (distance <= farThreshold) return 1;
  return 2;
}

/**
 * TODO 核心 5-3：从帧耗时样本算统计指标
 *
 * 为什么要 p95 而不是只看平均值？
 *   平均值会被零星的长帧拉平；用户感受到的「卡一下」往往由最慢的那几帧造成，
 *   所以性能验收通常同时看 avg、p95、max。
 *
 * 步骤：
 *   1. 样本为空时返回 { avg: 0, p95: 0, max: 0, samples: 0 }；
 *   2. avg = 样本总和 / 样本数量；
 *   3. 复制一份样本并升序排序（不要改原数组）；
 *   4. p95：排序后取第 ceil(0.95 * n) 个（1 起始），换算成下标要 -1，
 *      并夹在 [0, n - 1] 内：
 *        const index = Math.min(n - 1, Math.max(0, Math.ceil(0.95 * n) - 1))
 *        p95 = sorted[index]
 *   5. max = sorted[n - 1]；
 *   6. 返回 { avg, p95, max, samples: n }。
 *
 * 验收：
 *   summarizeFrameTimes([10,10,10,10,100]) → avg 28, p95 100, max 100, samples 5；
 *   summarizeFrameTimes([]) → 全 0；
 *   不要修改传入的 samples 数组顺序。
 */
export function summarizeFrameTimes(samples: number[]): FrameStats {
  // TODO: 按上面的步骤实现。现在先返回全 0，页面的指标卡会显示 0。
  const n = samples.length;
  if (n === 0) return { avg: 0, p95: 0, max: 0, samples: 0 };
  const sorted = [...samples].sort((a, b) => a - b);
  const avg = sorted.reduce((acc, cur) => acc + cur, 0) / n;
  const index = Math.min(n - 1, Math.max(0, Math.ceil(0.95 * n) - 1));
  const p95 = sorted[index];
  const max = sorted[n - 1];
  return { avg, p95, max, samples: n };
}

