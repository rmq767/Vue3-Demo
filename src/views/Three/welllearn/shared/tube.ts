/**
 * WL01 · 沿轨迹扫出圆管（核心 4：buildTubeGeometryData）
 *
 * ============ 一句话 ============
 * 把一条「没有粗细的轨迹线」变成「一根有半径的圆管」，让 Three.js 能把它画出来。
 *
 * ============ 人话思路：把吸管切成很多薄片 ============
 * 想象一根软吸管：
 *   1. 沿着吸管走，每隔一小段摆一个圆环（相当于把吸管切成很多薄片）；
 *   2. 相邻两个圆环之间，用三角形把两圈边缘一格格缝起来；
 *   3. 所有圆环连起来，就成了一张封闭的「管子表皮」。
 *
 * 所以整个函数只干三件事：
 *   在哪些位置放圆环 → 每个圆环上的顶点怎么算 → 怎么把相邻两圈缝成三角形。
 *
 * （为什么不直接用 THREE.TubeGeometry？它要固定 Curve，而且不方便按每个采样点
 *  单独写顶点色；自己扫一遍也更容易理解顶点、法线、颜色、索引这四套数据。）
 *
 * ============ 输入 ============
 *   buildTubeGeometryData(mdStart, mdEnd, options)
 *   - mdStart / mdEnd：管子从哪个测深开始、到哪个测深结束（m）
 *   - options.radius：圆管半径（场景单位）
 *   - options.radialSegments：一个圆环切成多少段，段数越多越圆（比如 8 或 20）
 *   - options.colorAt?(md)：可选，给某个测深返回 sRGB 颜色（温压着色用）
 *   - options.step?：每隔多少米放一个圆环，不传默认 8 m
 *
 * ============ 输出 ============
 * 返回 4 个纯数字数组（不直接创建 Three 对象，方便单测）：
 *   positions：顶点坐标，每 3 个数是一个点 (x, y, z)
 *   normals：  顶点法线，每 3 个数一个方向，告诉光照「这个点朝哪边」
 *   colors：   顶点颜色，每 3 个数一个线性光 RGB（0~1）；没传 colorAt 时返回 []
 *   indices：  三角形索引，每 3 个数是一组顶点编号，表示用哪 3 个点拼一个三角形
 *
 * ============ 分步做法 ============
 *
 * 【第 1 步】取采样点，换算成三维坐标
 *   samples = samplePath(mdStart, mdEnd, options.step ?? 8);  // 每隔 step 米取一个点（已给出）
 *   centers[i] = mdToWorld(samples[i].md);                    // 第 i 个测深对应的三维圆心（已给出）
 *   centers 里每个点就是一个圆环的圆心，一共有 samples.length 个圆环。
 *
 * 【第 2 步】给每个圆心算出「圆环所在的平面」
 *   圆环要垂直于井眼方向，所以需要两个互相垂直、而且都垂直于井眼方向的单位向量：
 *   - tangent（井眼方向）：用相邻圆心的坐标差，再归一化成长度 1。
 *       中间的点用 centers[i+1] - centers[i-1]；
 *       第一个圆环没有上一个点，就用 centers[1] - centers[0]；
 *       最后一个圆环没有下一个点，就用 centers[last] - centers[last-1]。
 *   - planeNormal：本课轨迹全在 XY 平面上，所以直接取 (0, 0, 1)，它正好垂直于屏幕。
 *   - binormal：tangent 和 planeNormal 做叉乘，再归一化成长度 1。
 *       如果叉乘结果是零向量（比如和 Z 轴平行），就退回 (1, 0, 0)。
 *
 *   有了这两个方向，圆环上任意一个方向都能用下面这个公式算出来：
 *       方向 = planeNormal * cos(angle) + binormal * sin(angle)
 *   angle 从 0 转到 2π，这个方向就绕着圆心转了一整圈。
 *
 * 【第 3 步】在每个圆环上放 radialSegments + 1 个顶点
 *   为什么要多放 1 个？因为绕一圈回到起点时，接缝处需要再放一个「和起点坐标相同」的顶点，
 *   这样最后一格才能和第一格接上，索引也更好写。
 *
 *   对第 i 个圆环、第 j 个顶点（j = 0 … radialSegments）：
 *     angle = (j / radialSegments) * 2π
 *     nx = planeNormal.x * cos(angle) + binormal.x * sin(angle)
 *     ny = planeNormal.y * cos(angle) + binormal.y * sin(angle)
 *     nz = planeNormal.z * cos(angle) + binormal.z * sin(angle)
 *     顶点坐标 = 圆心 + (nx, ny, nz) * radius
 *     顶点法线 = (nx, ny, nz)                // 单位向量，直接指向圆环外侧
 *     顶点颜色：如果传了 colorAt，就按 samples[i].md 取色，再用 rgbToLinear 转成线性光写入
 *
 *   顶点要按顺序一串写下去：先写第 0 圈的所有顶点，再写第 1 圈……
 *   每圈固定写 ring = radialSegments + 1 个顶点。
 *
 * 【第 4 步】把相邻两圈缝成三角形
 *   第 i 圈、第 j 个顶点的编号是：
 *     a = i * ring + j
 *     b = a + 1                  // 同一圈的下一个点（j < radialSegments）
 *     c = (i + 1) * ring + j     // 下一圈同一位置的点
 *     d = c + 1
 *   这四个点组成一个小格子（a-b-d-c），拆成两个三角形：
 *     (a, b, c) 和 (b, d, c)
 *   对每个圆环 i = 0 … samples.length - 2、每一段 j = 0 … radialSegments - 1 都缝一遍。
 *
 * ============ 容易踩的坑 ============
 *   - 每个圆环要写 radialSegments + 1 个顶点，只写 radialSegments 个接缝处会缺一块；
 *   - tangent 可能是零向量，直接归一化会得到 NaN，先判断长度再归一化；
 *   - 法线必须归一化成单位长度，否则光照忽明忽暗；
 *   - 顶点色要用 rgbToLinear 转成线性光，直接把 sRGB 的 0~255 除 255 塞进去颜色会发灰；
 *   - 三角形按 (a, b, c)、(b, d, c) 的顺序写，绕序反了会被背面剔除，从外面看不见管子；
 *   - 没传 colorAt 时 colors 返回空数组，不要返回一堆 0。
 *
 * ============ 验收 ============
 *   - buildTubeGeometryData(0, 100, { radius: 1, radialSegments: 8 })：
 *     顶点数 = 采样点数 × (8 + 1)，三角形索引数 = (采样点数 - 1) × 8 × 6；
 *   - 每个顶点到对应圆心的距离 ≈ radius，每条法线长度 ≈ 1；
 *   - 每圈第 0 个和第 radialSegments 个顶点位置重合（首尾闭合）；
 *   - 传 colorAt 时 colors 长度和 positions 一样，不传时 colors 为空数组。
 */

import { samplePath } from "./trajectory";
import { mdToWorld } from "./world";
import { rgbToLinear, type RgbColor } from "./profile";

export interface TubeGeometryData {
  positions: number[];
  normals: number[];
  colors: number[];
  indices: number[];
}

export interface TubeOptions {
  radius: number;
  radialSegments: number;
  colorAt?: (md: number) => RgbColor;
  step?: number;
}

export function buildTubeGeometryData(
  mdStart: number,
  mdEnd: number,
  options: TubeOptions,
): TubeGeometryData {
  const { radius, radialSegments, colorAt } = options;
  const samples = samplePath(mdStart, mdEnd, options.step ?? 8);
  const centers = samples.map((s) => mdToWorld(s.md));

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  // 每个圆环多放一个闭合点：j = radialSegments 和 j = 0 坐标重合，接缝才不会裂开
  const ring = radialSegments + 1;
  // 本课轨迹在 XY 平面内，Z 轴正好垂直于屏幕
  const planeNormal = { x: 0, y: 0, z: 1 };

  for (let i = 0; i < centers.length; i += 1) {
    const center = centers[i];
    // 首尾圆环没有完整的前后邻点，越界时就复用自己那一侧的点
    const prev = centers[Math.max(i - 1, 0)];
    const next = centers[Math.min(i + 1, centers.length - 1)];

    // 1. 井眼方向（切线）= 前后圆心之差，归一化
    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    let tz = next.z - prev.z;
    let tLen = Math.hypot(tx, ty, tz);
    if (tLen < 1e-8) {
      // 只有一个采样点或前后重合时先兜底，避免除以 0 得到 NaN
      tx = 0;
      ty = -1;
      tz = 0;
      tLen = 1;
    }
    tx /= tLen;
    ty /= tLen;
    tz /= tLen;

    // 2. binormal = tangent × planeNormal，再归一化；几乎平行时退回 (1, 0, 0)
    let bx = ty * planeNormal.z - tz * planeNormal.y;
    let by = tz * planeNormal.x - tx * planeNormal.z;
    let bz = tx * planeNormal.y - ty * planeNormal.x;
    let bLen = Math.hypot(bx, by, bz);
    if (bLen < 1e-8) {
      bx = 1;
      by = 0;
      bz = 0;
      bLen = 1;
    }
    bx /= bLen;
    by /= bLen;
    bz /= bLen;

    // 同一条圆环上的顶点颜色相同，先取一次
    const ringColor = colorAt ? rgbToLinear(colorAt(samples[i].md)) : null;

    // 3. 绕圆心均匀放 ring 个顶点
    for (let j = 0; j < ring; j += 1) {
      const angle = (j / radialSegments) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      // 圆环上的单位方向 = planeNormal * cos + binormal * sin
      const nx = planeNormal.x * cos + bx * sin;
      const ny = planeNormal.y * cos + by * sin;
      const nz = planeNormal.z * cos + bz * sin;

      positions.push(
        center.x + nx * radius,
        center.y + ny * radius,
        center.z + nz * radius,
      );
      normals.push(nx, ny, nz);

      if (ringColor) {
        colors.push(ringColor[0], ringColor[1], ringColor[2]);
      }
    }
  }

  // 4. 相邻两圈之间，每个小格子拆成两个三角形
  for (let i = 0; i < centers.length - 1; i += 1) {
    for (let j = 0; j < radialSegments; j += 1) {
      const a = i * ring + j;
      const b = a + 1;
      const c = (i + 1) * ring + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  return { positions, normals, colors, indices };
}

