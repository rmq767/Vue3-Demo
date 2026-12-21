import type { LabelKey } from "./types";

/**
 * 标注布局 · 贪心避让 + 边界裁剪
 * 输入输出均为标签矩形左上角坐标（像素或 SVG 单位，由调用方统一）。
 */

export interface LabelRect {
  key: LabelKey;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface LabelPosition {
  x: number;
  y: number;
}

const GAP = 4;
const MAX_TRIES = 12;

function overlaps(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  b: LabelRect
): boolean {
  return (
    ax < b.x + b.w + GAP &&
    ax + aw + GAP > b.x &&
    ay < b.y + b.h + GAP &&
    ay + ah + GAP > b.y
  );
}

export function resolveLabelPositions(
  items: LabelRect[],
  bounds: LayoutBounds
): Map<LabelKey, LabelPosition> {
  const result = new Map<LabelKey, LabelPosition>();
  const placed: LabelRect[] = [];

  const clampX = (x: number, w: number) =>
    Math.min(Math.max(x, bounds.minX), Math.max(bounds.minX, bounds.maxX - w));
  const clampY = (y: number, h: number) =>
    Math.min(Math.max(y, bounds.minY), Math.max(bounds.minY, bounds.maxY - h));

  items.forEach((item) => {
    const baseX = clampX(item.x, item.w);
    const baseY = clampY(item.y, item.h);
    let finalX = baseX;
    let finalY = baseY;

    if (placed.some((p) => overlaps(baseX, baseY, item.w, item.h, p))) {
      const step = item.h + GAP;
      for (let k = 1; k <= MAX_TRIES; k += 1) {
        const offsets = [k * step, -k * step];
        let found = false;
        for (const offset of offsets) {
          const candidateY = baseY + offset;
          if (candidateY < bounds.minY || candidateY + item.h > bounds.maxY) {
            continue;
          }
          if (!placed.some((p) => overlaps(baseX, candidateY, item.w, item.h, p))) {
            finalY = candidateY;
            found = true;
            break;
          }
        }
        if (found) break;
      }
    }

    placed.push({ key: item.key, x: finalX, y: finalY, w: item.w, h: item.h });
    result.set(item.key, { x: finalX, y: finalY });
  });

  return result;
}
