<template>
  <div class="planar">
    <svg
      class="planar-svg"
      :viewBox="`0 0 ${VB_W} ${VB_H}`"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="井身结构二维平面示意图（水平位移 - 垂深）"
    >
      <!-- 网格与坐标轴 -->
      <g class="grid">
        <line
          v-for="tick in hTicks"
          :key="`h${tick.tvd}`"
          :x1="AXIS_X"
          :x2="GRID_X_END"
          :y1="tick.y"
          :y2="tick.y"
          stroke="#e4ecf3"
          stroke-width="1"
        />
        <line
          v-for="tick in dTicks"
          :key="`v${tick.dis}`"
          :x1="tick.x"
          :x2="tick.x"
          :y1="GRID_TOP"
          :y2="AXIS_Y"
          stroke="#e9f0f6"
          stroke-width="1"
        />
        <line
          :x1="AXIS_X"
          :x2="AXIS_X"
          :y1="GRID_TOP - 6"
          :y2="AXIS_Y"
          stroke="#c4d2df"
          stroke-width="1"
        />
        <line
          :x1="AXIS_X"
          :x2="GRID_X_END + 10"
          :y1="AXIS_Y"
          :y2="AXIS_Y"
          stroke="#c4d2df"
          stroke-width="1"
        />
        <g
          v-for="tick in hTicks"
          :key="`ht${tick.tvd}`"
          font-family="Consolas, 'Courier New', monospace"
          font-size="12"
          fill="#6d8195"
        >
          <line
            :x1="AXIS_X - 5"
            :x2="AXIS_X"
            :y1="tick.y"
            :y2="tick.y"
            stroke="#a9bccd"
          />
          <text :x="AXIS_X - 12" :y="tick.y + 4" text-anchor="end">
            {{ tick.label }}
          </text>
        </g>
        <g
          v-for="tick in dTicks"
          :key="`dt${tick.dis}`"
          font-family="Consolas, 'Courier New', monospace"
          font-size="12"
          fill="#6d8195"
        >
          <line
            :x1="tick.x"
            :x2="tick.x"
            :y1="AXIS_Y"
            :y2="AXIS_Y + 6"
            stroke="#a9bccd"
          />
          <text :x="tick.x" :y="AXIS_Y + 22" text-anchor="middle">
            {{ tick.label }}
          </text>
        </g>
        <text
          :x="AXIS_X - 10"
          :y="GRID_TOP - 14"
          font-size="12"
          fill="#7b8ea0"
          text-anchor="end"
        >
          TVD / m
        </text>
        <text
          :x="GRID_X_END"
          :y="AXIS_Y + 44"
          font-size="12"
          fill="#7b8ea0"
          text-anchor="end"
        >
          水平位移 / m
        </text>
      </g>

      <!-- 井筒 -->
      <g class="well">
        <template v-if="tab === 'structure'">
          <path
            :d="fullPathD"
            fill="none"
            stroke="#8ba4bc"
            stroke-width="15"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path
            :d="fullPathD"
            fill="none"
            stroke="#c5d2df"
            stroke-width="9.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path
            :d="tubingPathD"
            fill="none"
            stroke="#1f5d9c"
            stroke-width="8.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path
            :d="tubingPathD"
            fill="none"
            stroke="#3d8ddb"
            stroke-width="4.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </template>
        <template v-else>
          <path
            :d="fullPathD"
            fill="none"
            stroke="#c7d1db"
            stroke-width="17"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <line
            v-for="(seg, index) in colorSegments"
            :key="`seg${index}`"
            :x1="seg.x1"
            :y1="seg.y1"
            :x2="seg.x2"
            :y2="seg.y2"
            :stroke="seg.stroke"
            stroke-width="9"
            stroke-linecap="round"
          />
        </template>

        <!-- 螺杆泵：橙色胶囊符号盖在管上 -->
        <g
          :transform="`translate(${pumpSvg.x.toFixed(1)} ${pumpSvg.y.toFixed(
            1
          )}) rotate(${pumpSvg.angle.toFixed(1)})`"
        >
          <rect
            x="-19"
            y="-10"
            width="38"
            height="20"
            rx="10"
            fill="#f28c28"
            stroke="#ffffff"
            stroke-width="2.4"
          />
        </g>

        <!-- 井口装置（简化符号） -->
        <g :transform="`translate(${X0} ${Y0})`">
          <rect
            x="-16"
            y="-15"
            width="32"
            height="11"
            rx="3"
            fill="#4c637b"
            stroke="#31465c"
            stroke-width="1.2"
          />
          <rect
            x="-9"
            y="-33"
            width="18"
            height="20"
            rx="3"
            fill="#3b5066"
            stroke="#2b3e52"
            stroke-width="1.2"
          />
          <rect
            x="-13"
            y="-40"
            width="26"
            height="8"
            rx="2.5"
            fill="#5d768f"
            stroke="#31465c"
            stroke-width="1.2"
          />
        </g>

        <!-- 井底 / 套管鞋 -->
        <g :transform="`translate(${endSvg.x.toFixed(1)} ${endSvg.y.toFixed(1)})`">
          <circle r="9.5" fill="#6f8ca6" stroke="#ffffff" stroke-width="2.2" />
          <circle cx="-2.6" cy="-2.6" r="2.6" fill="#ffffff" fill-opacity="0.38" />
        </g>
      </g>

      <!-- 关键点标注 -->
      <g class="annotation-layer">
        <g v-for="view in annotationViews" :key="view.key">
          <path
            :d="view.linePath"
            :stroke="view.accent"
            stroke-width="1.25"
            stroke-linecap="round"
            fill="none"
            opacity="0.82"
          />
          <path :d="view.arrowPath" :fill="view.accent" opacity="0.9" />
          <text
            :x="view.lx"
            :y="view.firstY"
            :text-anchor="view.textAnchor"
            class="anno-text anno-title"
          >
            {{ view.title }}
          </text>
          <text
            v-for="(row, index) in view.rows"
            :key="index"
            :x="view.lx"
            :y="view.firstY + (index + 1) * view.lineHeight"
            :text-anchor="view.textAnchor"
            class="anno-text anno-row"
          >
            <tspan v-if="row.label" class="anno-key">{{ row.label }} </tspan>
            <tspan>{{ row.value }}</tspan>
          </text>
        </g>
      </g>
    </svg>
  </div>
</template>

<script lang="ts">
export default { name: "WellSchematic2D" };
</script>

<script lang="ts" setup>
import { computed } from "vue";
import {
  BOTTOM_MD,
  PUMP_MD,
  TUBING_BOTTOM_MD,
  colorAtMd,
  rgbCss,
  samplePath,
  trajectoryAt,
  type Annotation,
  type TabKey,
} from "../core/data";
import { LABEL_OFFSETS_2D } from "../core/layout";

const props = defineProps<{
  tab: TabKey;
  annotations: Annotation[];
}>();

const VB_W = 1140;
const VB_H = 600;
const X0 = 300;
const Y0 = 92;
const SCALE = 0.25;
const AXIS_X = 170;
const GRID_TOP = 76;
const AXIS_Y = 518;
const GRID_X_END = 1010;

const hTicks = [0, 500, 1000, 1500].map((tvd) => ({
  tvd,
  label: String(tvd),
  y: Y0 + tvd * SCALE,
}));

const dTicks = [0, 500, 1000, 1500, 2000, 2500].map((dis) => ({
  dis,
  label: String(dis),
  x: X0 + dis * SCALE,
}));

const svgPoint = (md: number) => {
  const point = trajectoryAt(md);
  return {
    x: X0 + point.dis * SCALE,
    y: Y0 + point.tvd * SCALE,
  };
};

const pathString = (mdStart: number, mdEnd: number) => {
  const points = samplePath(mdStart, mdEnd, 8).map((p) => {
    const svg = svgPoint(p.md);
    return `${svg.x.toFixed(1)} ${svg.y.toFixed(1)}`;
  });
  return `M ${points.join(" L ")}`;
};

const fullPathD = computed(() => pathString(0, BOTTOM_MD));
const tubingPathD = computed(() => pathString(0, TUBING_BOTTOM_MD));

const endSvg = computed(() => svgPoint(BOTTOM_MD));

const pumpSvg = computed(() => {
  const center = svgPoint(PUMP_MD);
  const before = svgPoint(PUMP_MD - 8);
  const after = svgPoint(PUMP_MD + 8);
  const angle =
    (Math.atan2(after.y - before.y, after.x - before.x) * 180) / Math.PI;
  return { x: center.x, y: center.y, angle };
});

interface ColorSegment {
  x1: string;
  y1: string;
  x2: string;
  y2: string;
  stroke: string;
}

const colorSegments = computed<ColorSegment[]>(() => {
  if (props.tab === "structure") return [];
  const points = samplePath(0, BOTTOM_MD, 10);
  const segments: ColorSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const sa = svgPoint(a.md);
    const sb = svgPoint(b.md);
    const midMd = (a.md + b.md) / 2;
    const color = colorAtMd(props.tab, midMd);
    segments.push({
      x1: sa.x.toFixed(1),
      y1: sa.y.toFixed(1),
      x2: sb.x.toFixed(1),
      y2: sb.y.toFixed(1),
      stroke: rgbCss(color.color),
    });
  }
  return segments;
});

interface AnnotationView extends Annotation {
  lx: number;
  ly: number;
  textAnchor: "start" | "end";
  firstY: number;
  lineHeight: number;
  linePath: string;
  arrowPath: string;
}

const annotationViews = computed<AnnotationView[]>(() => {
  return props.annotations.map((a) => {
    const offset = LABEL_OFFSETS_2D[a.key];
    let ax: number;
    let ay: number;
    if (a.key === "wellhead") {
      ax = X0 + 4;
      ay = Y0 - 22;
    } else if (a.key === "wellBottom") {
      ax = endSvg.value.x - 3;
      ay = endSvg.value.y - 4;
    } else if (a.key === "casingShoe") {
      ax = endSvg.value.x + 3;
      ay = endSvg.value.y + 4;
    } else {
      const p = svgPoint(a.md);
      ax = p.x;
      ay = p.y;
    }
    const lx = ax + offset.dx;
    const ly = ay + offset.dy;
    const textAnchor: "start" | "end" =
      offset.side === "left" ? "end" : "start";
    const lineHeight = 20;
    const lineCount = 1 + a.rows.length;
    const firstY = ly - ((lineCount - 1) * lineHeight) / 2 + 5;

    const vx = ax - lx;
    const vy = ay - ly;
    const len = Math.hypot(vx, vy) || 1;
    const ux = vx / len;
    const uy = vy / len;
    const head = 9;
    const half = 3.4;
    const baseX = ax - ux * head;
    const baseY = ay - uy * head;
    const perpX = -uy;
    const perpY = ux;
    const lineEndX = baseX + ux * 2;
    const lineEndY = baseY + uy * 2;

    return {
      ...a,
      lx,
      ly,
      textAnchor,
      firstY,
      lineHeight,
      linePath: `M ${lx.toFixed(1)} ${ly.toFixed(1)} L ${lineEndX.toFixed(
        1
      )} ${lineEndY.toFixed(1)}`,
      arrowPath: `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${(
        baseX +
        perpX * half
      ).toFixed(1)} ${(baseY + perpY * half).toFixed(1)} L ${(
        baseX -
        perpX * half
      ).toFixed(1)} ${(baseY - perpY * half).toFixed(1)} Z`,
    };
  });
});
</script>

<style lang="scss" scoped>
.planar {
  position: absolute;
  inset: 0;
  padding: 6px 14px 4px;
  box-sizing: border-box;
  user-select: none;
  -webkit-user-select: none;
}

.planar-svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.anno-text {
  paint-order: stroke;
  stroke: #f9fbfd;
  stroke-width: 4px;
  stroke-linejoin: round;
}

.anno-title {
  font-size: 15px;
  font-weight: 700;
  fill: #1c3348;
}

.anno-row {
  font-size: 13px;
  fill: #2f4458;
  font-variant-numeric: tabular-nums;
}

.anno-key {
  fill: #5f7387;
}
</style>
