<template>
  <!-- 已给出：用 Canvas 2D 画出当前瓦片周围的 3×3 瓦片网格，帮助理解瓦片金字塔 -->
  <div ref="hostRef" class="tile-grid-view">
    <canvas ref="canvasRef" />
  </div>
</template>

<script setup lang="ts">
/**
 * TileGridView.vue（已给出，不需要修改）
 *
 * 只做一件事：把「当前瓦片 + 周围 3×3 邻居」画成平面网格。
 * 绘制依赖你实现的 tileBounds(x, y, z)：
 *   - 瓦片包围盒 → 用 mercatorX / mercatorY 投到 Web Mercator 平面
 *   - 再把平面坐标线性映射到画布像素
 * 如果 tileBounds 还没实现（返回全 0），这里会显示提示而不是乱画。
 */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  mercatorX,
  mercatorY,
  tileBounds,
  type TileBounds,
} from "@/views/GisCapstone/shared/tiles";

const props = defineProps<{
  x: number;
  y: number;
  z: number;
}>();

const hostRef = ref<HTMLDivElement>();
const canvasRef = ref<HTMLCanvasElement>();
let resizeObserver: ResizeObserver | null = null;

/** 用瓦片包围盒的经纬度，换算成 Web Mercator 平面坐标（米） */
function boundsToMercator(b: TileBounds) {
  // Web Mercator 的 y 轴向上（北为正），而画布 y 轴向下，这里先保留数学坐标，画时再翻转
  const minX = mercatorX(b.west);
  const maxX = mercatorX(b.east);
  const minY = mercatorY(b.south);
  const maxY = mercatorY(b.north);
  return { minX, maxX, minY, maxY };
}

function draw(): void {
  const canvas = canvasRef.value;
  const host = hostRef.value;
  if (!canvas || !host) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = host.clientWidth || 1;
  const height = host.clientHeight || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 深色底：与阶段 1 地图工作台的视觉语言保持一致
  ctx.fillStyle = "#0b1a22";
  ctx.fillRect(0, 0, width, height);

  const center = tileBounds(props.x, props.y, props.z);
  const ready = center.east > center.west && center.north > center.south;
  if (!ready) {
    ctx.fillStyle = "#7c93a0";
    ctx.font = "12px 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("实现 tileBounds() 后，这里会画出 3×3 瓦片网格", width / 2, height / 2);
    return;
  }

  // 取 3×3 邻域的总外框，作为画布坐标系的映射范围
  const cornerA = tileBounds(props.x - 1, props.y - 1, props.z);
  const cornerB = tileBounds(props.x + 1, props.y + 1, props.z);
  const mA = boundsToMercator(cornerA);
  const mB = boundsToMercator(cornerB);
  const spanX = mB.maxX - mA.minX || 1;
  const spanY = mB.maxY - mA.minY || 1;

  const pad = 22;
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const drawW = spanX * scale;
  const drawH = spanY * scale;
  const offsetX = (width - drawW) / 2;
  const offsetY = (height - drawH) / 2;

  /** Mercator 平面坐标 → 画布像素（y 轴翻转：北在上） */
  function toPixel(mx: number, my: number): [number, number] {
    return [offsetX + (mx - mA.minX) * scale, offsetY + drawH - (my - mA.minY) * scale];
  }

  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const tx = props.x + dx;
      const ty = props.y + dy;
      const b = tileBounds(tx, ty, props.z);
      const m = boundsToMercator(b);
      const [x1, y1] = toPixel(m.minX, m.maxY);
      const [x2, y2] = toPixel(m.maxX, m.minY);
      const isCenter = dx === 0 && dy === 0;

      ctx.fillStyle = isCenter ? "rgba(95, 168, 201, 0.28)" : "rgba(30, 52, 64, 0.72)";
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
      ctx.strokeStyle = isCenter ? "#8fd0ec" : "rgba(124, 147, 160, 0.55)";
      ctx.lineWidth = isCenter ? 1.5 : 1;
      ctx.strokeRect(x1 + 0.5, y1 + 0.5, x2 - x1 - 1, y2 - y1 - 1);

      ctx.fillStyle = isCenter ? "#e6f4fa" : "#a7b7c0";
      ctx.font = isCenter
        ? "600 11px 'Microsoft YaHei', sans-serif"
        : "10px 'Microsoft YaHei', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${tx} / ${ty}`, (x1 + x2) / 2, (y1 + y2) / 2);
    }
  }

  ctx.fillStyle = "#7c93a0";
  ctx.font = "10px 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(`z = ${props.z} · 3×3 瓦片邻域`, 10, 8);
}

watch(
  () => [props.x, props.y, props.z],
  () => draw(),
);

onMounted(() => {
  draw();
  // 容器宽度变化（比如窗口缩放）时重绘，否则画布会拉伸变形
  resizeObserver = new ResizeObserver(() => draw());
  if (hostRef.value) resizeObserver.observe(hostRef.value);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
});
</script>

<style scoped lang="scss">
.tile-grid-view {
  position: relative;
  width: 100%;
  height: 300px;
  border-radius: 8px;
  border: 1px solid #263a45;
  background: #0b1a22;
  overflow: hidden;
}

canvas {
  display: block;
}
</style>
