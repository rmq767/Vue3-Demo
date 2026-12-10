/**
 * 程序化 PBR 贴图。
 *
 * 一个材质 = 三张图：
 *   albedo  baseColor（颜色）
 *   normal  法线（把细小的凹凸、划痕烘进光照里，这是「仿真感」的主要来源）
 *   orm     R=环境光遮蔽 G=粗糙度 B=金属度（glTF 用它一张图带三件事）
 *
 * 所有噪声都是周期性的，贴图可以在模型表面反复平铺而不露接缝。
 */
import { encodePNG } from "./png.mjs";
import {
  clamp01,
  mixRGB,
  tileFbm,
  tileNoise,
  tileRidged,
} from "./noise.mjs";

/** 把「颜色函数 + 高度函数 + 材质参数」烘成三张 PNG */
export function bakeMaterial({
  size,
  seed = 1,
  albedo,
  height,
  roughness = 0.9,
  metallic = 0,
  ao = 0.92,
  normalStrength = 1,
}) {
  const count = size * size;
  const heights = new Float32Array(count);
  const albedoData = new Uint8Array(count * 4);
  const ormData = new Uint8Array(count * 4);

  const read = (value, u, v) =>
    typeof value === "function" ? value(u, v) : value;

  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const index = y * size + x;
      heights[index] = height(u, v);

      const color = albedo(u, v);
      albedoData[index * 4] = Math.max(0, Math.min(255, color[0]));
      albedoData[index * 4 + 1] = Math.max(0, Math.min(255, color[1]));
      albedoData[index * 4 + 2] = Math.max(0, Math.min(255, color[2]));
      albedoData[index * 4 + 3] = 255;

      ormData[index * 4] = clamp01(read(ao, u, v)) * 255;
      ormData[index * 4 + 1] = clamp01(read(roughness, u, v)) * 255;
      ormData[index * 4 + 2] = clamp01(read(metallic, u, v)) * 255;
      ormData[index * 4 + 3] = 255;
    }
  }

  // 法线：对高度场做中心差分，边界回绕保证平铺后仍然连续
  const normalData = new Uint8Array(count * 4);
  const heightAt = (x, y) =>
    heights[(((y % size) + size) % size) * size + (((x % size) + size) % size)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = y * size + x;
      const dx = (heightAt(x + 1, y) - heightAt(x - 1, y)) * normalStrength * 5;
      // PNG 的 y 轴朝下，法线的 G 方向跟着 +v 走
      const dy = (heightAt(x, y + 1) - heightAt(x, y - 1)) * normalStrength * 5;
      const length = Math.hypot(dx, dy, 1);
      normalData[index * 4] = ((-dx / length) * 0.5 + 0.5) * 255;
      normalData[index * 4 + 1] = ((-dy / length) * 0.5 + 0.5) * 255;
      normalData[index * 4 + 2] = ((1 / length) * 0.5 + 0.5) * 255;
      normalData[index * 4 + 3] = 255;
    }
  }

  return {
    albedo: encodePNG(size, size, albedoData),
    normal: encodePNG(size, size, normalData),
    orm: encodePNG(size, size, ormData),
    size,
  };
}

// ---------------------------------------------------------------------------
// 岩石：层理 + 颗粒 + 裂隙
// ---------------------------------------------------------------------------

/**
 * 不规则层理线。
 *
 * 单一频率的正弦会得到「条形码」，真实岩层是很多组厚度不同的层叠在一起。
 * 这里把几组互不整除的频率各自画一条暗线，取最大值，叠加后就得到疏密不均的层理。
 */
function beddingLines(u, v, seed, groups) {
  let dark = 0;
  for (const [freq, weight, width] of groups) {
    const warp = (tileFbm(u, v, 3, 3, seed + freq) - 0.5) * 1.6;
    const s = v * freq + warp;
    const frac = s - Math.floor(s);
    // 到最近层界面的距离，越近越黑
    const distance = Math.min(frac, 1 - frac);
    const line = Math.max(0, 1 - distance / width);
    dark = Math.max(dark, line * weight);
  }
  return dark;
}

const ROCK_KINDS = {
  /** 第四系覆盖层：草与干土混在一起，夹碎石 */
  soil: {
    base: [116, 118, 88],
    tintA: [92, 96, 74],
    tintB: [146, 132, 104],
    grain: 0.7,
    bedding: [],
    crack: 0.3,
    speckle: 0.7,
    roughness: [0.84, 0.98],
    normalStrength: 1.15,
  },
  /** 砂岩：斜层理 + 砂粒 + 氧化铁条带 */
  sandstone: {
    base: [200, 176, 138],
    tintA: [172, 140, 100],
    tintB: [224, 206, 170],
    grain: 0.95,
    bedding: [
      [6, 0.42, 0.1],
      [13, 0.26, 0.07],
      [29, 0.14, 0.05],
    ],
    crack: 0.2,
    speckle: 0.3,
    roughness: [0.72, 0.94],
    normalStrength: 0.95,
  },
  /** 泥岩：致密薄层理 + 干裂缝 */
  shale: {
    base: [122, 117, 108],
    tintA: [92, 88, 82],
    tintB: [160, 152, 141],
    grain: 0.5,
    bedding: [
      [22, 0.5, 0.08],
      [37, 0.34, 0.06],
      [61, 0.22, 0.04],
      [11, 0.3, 0.12],
    ],
    crack: 0.45,
    speckle: 0.18,
    roughness: [0.66, 0.9],
    normalStrength: 1.0,
  },
  /** 石灰岩：块状、结核、缝合线 */
  limestone: {
    base: [184, 186, 176],
    tintA: [146, 150, 142],
    tintB: [214, 216, 206],
    grain: 0.45,
    bedding: [
      [4, 0.16, 0.14],
      [9, 0.1, 0.08],
    ],
    crack: 0.35,
    speckle: 0.45,
    roughness: [0.56, 0.86],
    normalStrength: 0.9,
  },
  /** 结晶基底：矿物颗粒感强，夹杂暗色矿物 */
  granite: {
    base: [148, 138, 142],
    tintA: [100, 92, 100],
    tintB: [198, 188, 184],
    grain: 1.0,
    bedding: [],
    crack: 0.3,
    speckle: 0.95,
    roughness: [0.4, 0.72],
    normalStrength: 0.8,
  },
};

export function rockMaterial(kind, size = 384, seed = 7) {
  const config = ROCK_KINDS[kind] ?? ROCK_KINDS.sandstone;
  const [roughLow, roughHigh] = config.roughness;
  const bedding = config.bedding;
  const isBedded = bedding.length > 0;

  const albedo = (u, v) => {
    // 低频色块：整块岩石不是一个死板的纯色
    const patch = tileFbm(u, v, 3, 4, seed + 11);
    const patch2 = tileFbm(u, v, 7, 3, seed + 13);
    let color = mixRGB(config.tintA, config.tintB, patch * 0.7 + patch2 * 0.3);

    // 层理：多组厚度不同的暗线，叠出疏密不均的沉积构造
    if (isBedded) {
      const dark = beddingLines(u, v, seed + 23, bedding);
      const floor = 1 - dark * 0.55;
      color = [color[0] * floor, color[1] * floor, color[2] * floor];

      // 砂岩再叠一组倾斜纹层，模拟水流交错层理
      if (kind === "sandstone") {
        const cross = beddingLines(u, v + u * 0.4, seed + 37, [
          [17, 0.3, 0.06],
          [33, 0.18, 0.04],
        ]);
        color = mixRGB(color, [color[0] * 1.1, color[1] * 1.05, color[2] * 0.94], cross);
      }
      // 灰岩的缝合线：锯齿状的细暗线，比层理更不规则
      if (kind === "limestone") {
        const stylolite = tileRidged(u, v, 11, 3, seed + 41);
        if (stylolite > 0.88) {
          const t = (stylolite - 0.88) / 0.12;
          color = [color[0] * (1 - t * 0.45), color[1] * (1 - t * 0.45), color[2] * (1 - t * 0.45)];
        }
        // 结核：团块状亮斑
        const nodule = tileFbm(u, v, 6, 3, seed + 43);
        if (nodule > 0.6) {
          const t = (nodule - 0.6) / 0.4;
          color = mixRGB(color, [color[0] * 1.12, color[1] * 1.11, color[2] * 1.08], t * 0.8);
        }
      }
    }

    // 颗粒：高频细噪声，粗糙感的关键
    const grain = tileFbm(u, v, 128, 3, seed + 61) * 0.7 + tileNoise(u, v, 256, seed + 67) * 0.3;
    const grainShift = (grain - 0.5) * 46 * config.grain;
    color = [color[0] + grainShift, color[1] + grainShift, color[2] + grainShift];

    // 斑晶 / 砾石：阈值提亮，做出零星亮点
    if (config.speckle > 0) {
      const dots = tileFbm(u, v, 64, 2, seed + 83);
      const threshold = 0.8 - config.speckle * 0.1;
      if (dots > threshold) {
        const strength = (dots - threshold) * 150 * config.speckle;
        color = [color[0] + strength, color[1] + strength, color[2] + strength];
      }
    }

    // 裂隙：山脊噪声的谷线压暗
    const crack = tileRidged(u, v, 6, 4, seed + 101);
    if (crack > 0.86) {
      const depth = ((crack - 0.86) / 0.14) * config.crack;
      color = [color[0] * (1 - depth * 0.42), color[1] * (1 - depth * 0.42), color[2] * (1 - depth * 0.42)];
    }

    return [
      Math.min(255, Math.max(0, color[0])),
      Math.min(255, Math.max(0, color[1])),
      Math.min(255, Math.max(0, color[2])),
    ];
  };

  const height = (u, v) => {
    let h = tileFbm(u, v, 64, 4, seed + 131) * 0.3;
    h += tileNoise(u, v, 256, seed + 137) * 0.1;
    if (isBedded) h -= beddingLines(u, v, seed + 23, bedding) * 0.25;
    const crack = tileRidged(u, v, 6, 4, seed + 101);
    if (crack > 0.86) h -= ((crack - 0.86) / 0.14) * 0.16 * config.crack;
    return h;
  };

  return bakeMaterial({
    size,
    seed,
    albedo,
    height,
    roughness: (u, v) => {
      const n = tileFbm(u, v, 32, 3, seed + 151);
      return roughLow + (roughHigh - roughLow) * n;
    },
    metallic: 0,
    ao: (u, v) => 0.72 + tileFbm(u, v, 16, 3, seed + 163) * 0.28,
    normalStrength: config.normalStrength,
  });
}

// ---------------------------------------------------------------------------
// 混凝土、钢、锈蚀钢、涂装
// ---------------------------------------------------------------------------

export function concreteMaterial(size = 256, seed = 31) {
  const albedo = (u, v) => {
    let color = mixRGB([138, 137, 130], [176, 175, 166], tileFbm(u, v, 4, 4, seed));
    const aggregate = tileFbm(u, v, 96, 2, seed + 13);
    if (aggregate > 0.62) {
      const t = (aggregate - 0.62) / 0.38;
      color = mixRGB(color, [104, 102, 96], t * 0.8);
    }
    const stain = tileFbm(u, v, 8, 3, seed + 29);
    color = [
      color[0] * (0.86 + stain * 0.18),
      color[1] * (0.86 + stain * 0.16),
      color[2] * (0.86 + stain * 0.14),
    ];
    const crack = tileRidged(u, v, 5, 4, seed + 47);
    if (crack > 0.9) {
      const d = (crack - 0.9) / 0.1;
      color = [color[0] * (1 - d * 0.5), color[1] * (1 - d * 0.5), color[2] * (1 - d * 0.5)];
    }
    return color;
  };

  const height = (u, v) => {
    let h = tileFbm(u, v, 48, 4, seed + 53) * 0.4;
    const aggregate = tileFbm(u, v, 96, 2, seed + 13);
    h += aggregate > 0.6 ? (aggregate - 0.6) * 0.5 : 0;
    const crack = tileRidged(u, v, 5, 4, seed + 47);
    if (crack > 0.9) h -= ((crack - 0.9) / 0.1) * 0.35;
    return h;
  };

  return bakeMaterial({
    size,
    seed,
    albedo,
    height,
    roughness: (u, v) => 0.84 + tileFbm(u, v, 24, 3, seed + 71) * 0.12,
    metallic: 0,
    ao: (u, v) => 0.72 + tileFbm(u, v, 12, 3, seed + 79) * 0.28,
    normalStrength: 0.75,
  });
}

/** 钢材：拉丝纹 + 划痕 + 油污，金属度接近 1 */
export function steelMaterial(size = 512, seed = 53, weathered = false) {
  const base = weathered ? [118, 104, 90] : [142, 149, 158];
  const rust = [146, 88, 58];

  const albedo = (u, v) => {
    // 拉丝：沿 u 方向拉长的高频噪声
    const brushed = tileFbm(u, v, 96, 3, seed + 7);
    let color = [
      base[0] + (brushed - 0.5) * 30,
      base[1] + (brushed - 0.5) * 30,
      base[2] + (brushed - 0.5) * 32,
    ];

    // 划痕：细长的亮线
    const scratch = tileFbm(u * 0.06, v, 160, 2, seed + 19);
    if (scratch > 0.72) {
      const t = (scratch - 0.72) * 2.2;
      color = mixRGB(color, [base[0] + 42, base[1] + 42, base[2] + 44], t);
    }

    // 油污与灰尘
    const grime = tileFbm(u, v, 6, 4, seed + 31);
    color = [
      color[0] * (0.82 + grime * 0.26),
      color[1] * (0.82 + grime * 0.24),
      color[2] * (0.82 + grime * 0.2),
    ];

    if (weathered) {
      // 锈斑：低频团块 + 内部细颗粒，边缘用平滑过渡，才不会像撒了橙色胡椒
      const patch = tileFbm(u, v, 6, 5, seed + 43);
      const fleck = tileFbm(u, v, 96, 2, seed + 47);
      const t = clamp01((patch - 0.5) / 0.35);
      const smooth = t * t * (3 - 2 * t);
      const rustColor = [
        rust[0] * (0.9 + fleck * 0.14),
        rust[1] * (0.88 + fleck * 0.12),
        rust[2] * (0.84 + fleck * 0.1),
      ];
      color = mixRGB(color, rustColor, smooth * 0.86);
    }

    return color;
  };

  const height = (u, v) => {
    let h = tileFbm(u * 0.12, v, 128, 3, seed + 61) * 0.16;
    const scratch = tileFbm(u * 0.06, v, 160, 2, seed + 19);
    if (scratch > 0.72) h -= (scratch - 0.72) * 0.6;
    if (weathered) {
      const patch = tileFbm(u, v, 9, 4, seed + 43);
      if (patch > 0.52) h += (patch - 0.52) * 0.5;
    }
    return h;
  };

  return bakeMaterial({
    size,
    seed,
    albedo,
    height,
    roughness: (u, v) => {
      const n = tileFbm(u, v, 24, 3, seed + 71);
      if (weathered) {
        const patch = tileFbm(u, v, 6, 5, seed + 43);
        return 0.3 + n * 0.18 + clamp01((patch - 0.5) / 0.35) * 0.36;
      }
      return 0.26 + n * 0.24;
    },
    metallic: (u, v) => {
      if (!weathered) return 1;
      const patch = tileFbm(u, v, 6, 5, seed + 43);
      return 1 - clamp01((patch - 0.5) / 0.35) * 0.62;
    },
    ao: (u, v) => 0.78 + tileFbm(u, v, 16, 3, seed + 83) * 0.22,
    normalStrength: 0.8,
  });
}

/** 涂装面：接近白的中性底，靠材质的 baseColorFactor 染成红/黄 */
export function paintMaterial(size = 256, seed = 71) {
  const albedo = (u, v) => {
    let color = mixRGB([214, 210, 202], [246, 244, 238], tileFbm(u, v, 5, 3, seed));
    // 轻微流挂与污渍
    const drip = tileFbm(u * 0.2, v, 10, 3, seed + 17);
    color = [
      color[0] * (0.9 + drip * 0.12),
      color[1] * (0.9 + drip * 0.1),
      color[2] * (0.9 + drip * 0.1),
    ];
    const chip = tileFbm(u, v, 40, 3, seed + 23);
    if (chip > 0.82) {
      const t = (chip - 0.82) / 0.18;
      color = mixRGB(color, [120, 118, 112], t);
    }
    return color;
  };

  const height = (u, v) => {
    let h = tileNoise(u, v, 128, seed + 29) * 0.06;
    const chip = tileFbm(u, v, 40, 3, seed + 23);
    if (chip > 0.82) h -= (chip - 0.82) * 0.8;
    return h;
  };

  return bakeMaterial({
    size,
    seed,
    albedo,
    height,
    roughness: (u, v) => 0.34 + tileFbm(u, v, 20, 3, seed + 37) * 0.22,
    metallic: 0,
    ao: () => 0.95,
    normalStrength: 0.6,
  });
}
