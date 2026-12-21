import type { LabelKey, ViewPreset } from "./types";

export interface LabelOffset {
  /** 标签贴近引线一侧距锚点的水平像素偏移（side=right 为正方向） */
  dx: number;
  /** 标签中心相对锚点的垂直像素偏移 */
  dy: number;
  side: "left" | "right";
}

/** 三维视图各预设下的标注排布（像素偏移，随锚点投影实时移动） */
export const LABEL_OFFSETS_3D: Record<ViewPreset, Record<LabelKey, LabelOffset>> = {
  iso: {
    wellhead: { dx: 42, dy: -6, side: "right" },
    pump: { dx: -42, dy: -8, side: "left" },
    tubingBottom: { dx: -42, dy: 66, side: "left" },
    profileEnd: { dx: -18, dy: -72, side: "left" },
    wellBottom: { dx: 46, dy: -32, side: "right" },
    casingShoe: { dx: 46, dy: 62, side: "right" },
  },
  front: {
    wellhead: { dx: 42, dy: -8, side: "right" },
    pump: { dx: -42, dy: -6, side: "left" },
    tubingBottom: { dx: -42, dy: 66, side: "left" },
    profileEnd: { dx: -18, dy: -72, side: "left" },
    wellBottom: { dx: 46, dy: -46, side: "right" },
    casingShoe: { dx: -36, dy: 34, side: "left" },
  },
  side: {
    wellhead: { dx: 46, dy: -8, side: "right" },
    pump: { dx: -46, dy: -34, side: "left" },
    tubingBottom: { dx: -46, dy: 66, side: "left" },
    profileEnd: { dx: 40, dy: -66, side: "right" },
    wellBottom: { dx: 40, dy: 14, side: "right" },
    casingShoe: { dx: 40, dy: 74, side: "right" },
  },
  top: {
    wellhead: { dx: 4, dy: -96, side: "right" },
    pump: { dx: 14, dy: 80, side: "right" },
    tubingBottom: { dx: -14, dy: -40, side: "left" },
    profileEnd: { dx: -6, dy: -58, side: "right" },
    wellBottom: { dx: 12, dy: 54, side: "right" },
    casingShoe: { dx: -12, dy: 112, side: "right" },
  },
};

/** 二维平面视图的标注偏移（SVG 像素，viewBox 1140×600） */
export const LABEL_OFFSETS_2D: Record<LabelKey, LabelOffset> = {
  wellhead: { dx: 46, dy: -2, side: "right" },
  pump: { dx: -34, dy: -14, side: "left" },
  tubingBottom: { dx: -30, dy: 66, side: "left" },
  profileEnd: { dx: 14, dy: -64, side: "right" },
  wellBottom: { dx: 40, dy: -42, side: "right" },
  casingShoe: { dx: 40, dy: 46, side: "right" },
};
