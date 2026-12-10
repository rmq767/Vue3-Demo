import * as THREE from "three";

/**
 * 一张 256×256 的灰阶颗粒纹理，作为地层/地表的 map 与材质颜色相乘。
 * 只负责把纯色块打碎成有颗粒感的岩面，不引入任何外部图片。
 */
let grainCanvas: HTMLCanvasElement | null = null;

function getGrainCanvas(): HTMLCanvasElement {
  if (grainCanvas) return grainCanvas;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#c6c6c6";
  ctx.fillRect(0, 0, size, size);

  let seed = 20261209;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // 颗粒：明暗点交错，避免整体亮度偏移
  for (let i = 0; i < 5200; i++) {
    const x = random() * size;
    const y = random() * size;
    const radius = 0.5 + random() * 1.8;
    const tone = random() > 0.5 ? 255 : 12;
    ctx.fillStyle = `rgba(${tone},${tone},${tone},${0.03 + random() * 0.07})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 层理细纹
  for (let i = 0; i < 26; i++) {
    const y = random() * size;
    ctx.strokeStyle = `rgba(0,0,0,${0.03 + random() * 0.05})`;
    ctx.lineWidth = 0.6 + random() * 1.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      size * 0.3,
      y + (random() - 0.5) * 7,
      size * 0.7,
      y + (random() - 0.5) * 7,
      size,
      y
    );
    ctx.stroke();
  }

  grainCanvas = canvas;
  return canvas;
}

export function createGrainTexture(
  repeatX = 6,
  repeatY = 3
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(getGrainCanvas());
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
