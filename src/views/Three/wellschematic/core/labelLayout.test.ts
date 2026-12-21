import { describe, expect, it } from "vitest";
import { resolveLabelPositions, type LabelRect } from "./labelLayout";
import type { LabelKey } from "./types";

function overlaps(a: LabelRect, b: LabelRect): boolean {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

describe("wellschematic · 标注避让与裁剪", () => {
  it("重叠标签被纵向错开且不越界", () => {
    const items: LabelRect[] = [
      { key: "wellhead" as LabelKey, x: 100, y: 100, w: 120, h: 40 },
      { key: "pump" as LabelKey, x: 100, y: 110, w: 120, h: 40 },
      { key: "wellBottom" as LabelKey, x: 100, y: 120, w: 120, h: 40 },
    ];
    const bounds = { minX: 8, minY: 8, maxX: 400, maxY: 300 };
    const resolved = resolveLabelPositions(items, bounds);

    const rects = items.map((item) => ({
      ...item,
      ...resolved.get(item.key)!,
    }));

    rects.forEach((rect) => {
      expect(rect.x).toBeGreaterThanOrEqual(bounds.minX);
      expect(rect.y).toBeGreaterThanOrEqual(bounds.minY);
      expect(rect.x + rect.w).toBeLessThanOrEqual(bounds.maxX);
      expect(rect.y + rect.h).toBeLessThanOrEqual(bounds.maxY);
    });

    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        expect(overlaps(rects[i], rects[j])).toBe(false);
      }
    }
  });

  it("越界标签被裁剪进边界", () => {
    const items: LabelRect[] = [
      { key: "wellhead" as LabelKey, x: -50, y: -30, w: 120, h: 40 },
    ];
    const resolved = resolveLabelPositions(items, {
      minX: 8,
      minY: 8,
      maxX: 400,
      maxY: 300,
    });
    const pos = resolved.get("wellhead")!;
    expect(pos.x).toBe(8);
    expect(pos.y).toBe(8);
  });

  it("分布不重叠时保持原位", () => {
    const items: LabelRect[] = [
      { key: "wellhead" as LabelKey, x: 20, y: 20, w: 100, h: 40 },
      { key: "pump" as LabelKey, x: 20, y: 200, w: 100, h: 40 },
    ];
    const resolved = resolveLabelPositions(items, {
      minX: 8,
      minY: 8,
      maxX: 400,
      maxY: 300,
    });
    expect(resolved.get("wellhead")).toEqual({ x: 20, y: 20 });
    expect(resolved.get("pump")).toEqual({ x: 20, y: 200 });
  });
});
