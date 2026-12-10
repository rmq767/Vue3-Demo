import { PALETTE } from "./tokens";

const BASE = [
  "font:500 11px/1.45 Bahnschrift,'DIN Alternate','Microsoft YaHei',sans-serif",
  `color:${PALETTE.ink}`,
  `background:${PALETTE.panel}`,
  `border:1px solid ${PALETTE.hairline}`,
  "padding:2px 7px",
  "border-radius:2px",
  "white-space:nowrap",
  "pointer-events:none",
  "letter-spacing:.03em",
  "box-shadow:0 2px 8px rgba(20,40,60,.07)",
].join(";");

/** 场景内的 CSS2D 文字牌 */
export function makeLabel(text: string): HTMLDivElement {
  const el = document.createElement("div");
  el.textContent = text;
  el.style.cssText = BASE;
  return el;
}

/** 带色块的文字牌，用于地层与套管区分颜色 */
export function makeChipLabel(text: string, color: string): HTMLDivElement {
  const el = document.createElement("div");
  el.style.cssText = `${BASE};display:flex;align-items:center;gap:6px`;
  const dot = document.createElement("i");
  dot.style.cssText = `width:8px;height:8px;border-radius:1px;flex:none;background:${color}`;
  const span = document.createElement("span");
  span.textContent = text;
  el.append(dot, span);
  return el;
}
