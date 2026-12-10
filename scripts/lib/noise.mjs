/**
 * 可无缝平铺的噪声。
 *
 * 贴图要在网格表面反复平铺，所以噪声必须「周期化」：
 * 采样坐标取 u、v ∈ [0,1)，乘上整数频率后落在格点上，
 * 格点索引对频率取模，边界自然接得上，不会出现明显的接缝线。
 */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 格点哈希：同一个 (ix, iy) 永远得到同一个 0..1 的值 */
function hash2(ix, iy, seed) {
  let h =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(seed, 69069);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** 周期 value noise：freq 必须是正整数 */
export function tileNoise(u, v, freq, seed) {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);

  const wrap = (n) => ((n % freq) + freq) % freq;
  const xa = wrap(x0);
  const xb = wrap(x0 + 1);
  const ya = wrap(y0);
  const yb = wrap(y0 + 1);

  const v00 = hash2(xa, ya, seed);
  const v10 = hash2(xb, ya, seed);
  const v01 = hash2(xa, yb, seed);
  const v11 = hash2(xb, yb, seed);

  const top = v00 + (v10 - v00) * fx;
  const bottom = v01 + (v11 - v01) * fx;
  return top + (bottom - top) * fy;
}

/** 多阶 fBm，频率逐阶翻倍（2 的幂，仍然保持平铺） */
export function tileFbm(u, v, freq, octaves, seed, gain = 0.5) {
  let sum = 0;
  let amplitude = 1;
  let norm = 0;
  let f = freq;
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * tileNoise(u, v, f, seed + i * 131);
    norm += amplitude;
    amplitude *= gain;
    f *= 2;
  }
  return sum / norm;
}

/** 山脊状噪声：|2n-1| 取反，做出棱角分明的脊线（裂缝、岩脊都用它） */
export function tileRidged(u, v, freq, octaves, seed) {
  let sum = 0;
  let amplitude = 1;
  let norm = 0;
  let f = freq;
  for (let i = 0; i < octaves; i++) {
    const n = tileNoise(u, v, f, seed + i * 257);
    sum += amplitude * (1 - Math.abs(n * 2 - 1));
    norm += amplitude;
    amplitude *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

/** 周期性的正弦条纹，用来做层理 */
export function tileStripe(u, v, freq, seed, wobble = 0.6) {
  const warp = tileFbm(u, v, freq >> 2 || 1, 3, seed) * wobble;
  return (Math.sin((v * freq + warp) * Math.PI * 2) + 1) / 2;
}

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const mixRGB = (a, b, t) => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
