<template>
  <div
    ref="wrapRef"
    class="planar"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
  >
    <svg
      ref="svgRef"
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
          <!-- 井眼：按开次阶梯（外轮廓 + 空白井眼） -->
          <template v-for="h in holeSections" :key="`hole${h.key}`">
            <path
              :d="h.d"
              fill="none"
              :stroke="STRUCT_COLORS.holeWall"
              :stroke-width="h.width"
              stroke-linecap="butt"
              stroke-linejoin="round"
            />
            <path
              :d="h.d"
              fill="none"
              :stroke="STRUCT_COLORS.holeFill"
              :stroke-width="Math.max(h.width - 2.4, 1)"
              stroke-linecap="butt"
              stroke-linejoin="round"
            />
          </template>
          <!-- 水泥环：各开次裸眼段环空 -->
          <path
            v-for="c in cementPaths"
            :key="`cm${c.key}`"
            :d="c.d"
            fill="none"
            :stroke="STRUCT_COLORS.cement"
            :stroke-width="c.width"
            stroke-linecap="butt"
            stroke-linejoin="round"
          />
          <!-- 各层套管：外 → 内，双线管壁 -->
          <template v-for="c in casingViews" :key="`cs${c.key}`">
            <path
              :d="c.d"
              fill="none"
              :stroke="c.color"
              :stroke-width="c.width"
              stroke-linecap="butt"
              stroke-linejoin="round"
            />
            <path
              :d="c.d"
              fill="none"
              stroke="#f4f7fa"
              :stroke-width="c.innerWidth"
              stroke-linecap="butt"
              stroke-linejoin="round"
            />
          </template>
          <!-- 油管（井口 → 泵顶） -->
          <path
            :d="tubingPathD"
            fill="none"
            :stroke="ctx.dataset.tubing.color"
            stroke-width="3.6"
            stroke-linecap="butt"
            stroke-linejoin="round"
          />
          <path
            :d="tubingPathD"
            fill="none"
            stroke="#eaf2fa"
            stroke-width="1.3"
            stroke-linecap="butt"
            stroke-linejoin="round"
          />
          <!-- 尾管（泵下 → 管柱底）与筛管段 -->
          <template v-if="tailpipeD">
            <path
              :d="tailpipeD"
              fill="none"
              :stroke="STRUCT_COLORS.tailpipe"
              stroke-width="3.2"
              stroke-linecap="butt"
              stroke-linejoin="round"
            />
            <path
              :d="tailpipeD"
              fill="none"
              stroke="#eef3f7"
              stroke-width="1.1"
              stroke-linecap="butt"
              stroke-linejoin="round"
            />
          </template>
          <path
            v-if="screenD"
            :d="screenD"
            fill="none"
            :stroke="STRUCT_COLORS.screen"
            stroke-width="3.2"
            stroke-dasharray="1.6 2.2"
            stroke-linecap="butt"
            stroke-linejoin="round"
          />
          <!-- 抽油杆（井口 → 泵顶） -->
          <path
            :d="rodPathD"
            fill="none"
            :stroke="STRUCT_COLORS.rod"
            stroke-width="1.5"
            stroke-linecap="butt"
            stroke-linejoin="round"
          />
          <!-- 丝堵 -->
          <circle
            v-if="plugPos"
            :cx="plugPos.x.toFixed(1)"
            :cy="plugPos.y.toFixed(1)"
            r="2.4"
            :fill="STRUCT_COLORS.rod"
            stroke="#ffffff"
            stroke-width="1"
          />
          <!-- 各层套管鞋 -->
          <circle
            v-for="c in casingViews"
            :key="`shoe${c.key}`"
            :cx="c.shoe.x.toFixed(1)"
            :cy="c.shoe.y.toFixed(1)"
            r="2.6"
            :fill="c.color"
            stroke="#ffffff"
            stroke-width="1.1"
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

        <!-- 螺杆泵：胶囊符号盖在管上 -->
        <g
          :transform="`translate(${pumpSvg.x.toFixed(1)} ${pumpSvg.y.toFixed(
            1
          )}) rotate(${pumpSvg.angle.toFixed(1)})`"
        >
          <rect
            x="-6.5"
            y="-4"
            width="13"
            height="8"
            rx="4"
            :fill="ctx.dataset.pump.color"
            stroke="#ffffff"
            stroke-width="1.4"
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

        <!-- 人工井底 -->
        <g :transform="`translate(${endSvg.x.toFixed(1)} ${endSvg.y.toFixed(1)})`">
          <circle r="5.5" :fill="STRUCT_COLORS.shoe" stroke="#ffffff" stroke-width="1.8" />
          <circle cx="-1.6" cy="-1.6" r="1.6" fill="#ffffff" fill-opacity="0.38" />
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
            :x="view.tx"
            :y="view.firstY"
            :text-anchor="view.textAnchor"
            class="anno-text anno-title"
          >
            {{ view.title }}
          </text>
          <text
            v-for="(row, index) in view.rows"
            :key="index"
            :x="view.tx"
            :y="view.firstY + (index + 1) * view.lineHeight"
            :text-anchor="view.textAnchor"
            class="anno-text anno-row"
          >
            <tspan v-if="row.label" class="anno-key">{{ row.label }} </tspan>
            <tspan>{{ row.value }}</tspan>
          </text>
        </g>
      </g>

      <circle
        v-if="hover"
        class="hover-dot"
        :cx="hover.sx.toFixed(1)"
        :cy="hover.sy.toFixed(1)"
        r="5"
      />
    </svg>

    <WellReadoutTip
      v-if="hover && tipPos && readout"
      :x="tipPos.x"
      :y="tipPos.y"
      :readout="readout"
      :width="tipPos.width"
      :height="tipPos.height"
    />
  </div>
</template>

<script lang="ts">
export default { name: "WellSchematic2D" };
</script>

<script lang="ts" setup>
import { computed, ref } from "vue";
import WellReadoutTip from "./WellReadoutTip.vue";
import { LABEL_OFFSETS_2D } from "../core/layout";
import { resolveLabelPositions, type LabelRect } from "../core/labelLayout";
import { STRUCT_COLORS } from "../core/palette";
import { colorAtMd } from "../core/profile";
import { buildReadout, findNearestSample, type ReadoutSample } from "../core/readout";
import { sampleTrajectory, trajectoryAt } from "../core/trajectory";
import type {
  Annotation,
  LabelKey,
  MetricDomain,
  TabKey,
  WellContext,
} from "../core/types";

const props = defineProps<{
  ctx: WellContext;
  tab: TabKey;
  annotations: Annotation[];
  domain: MetricDomain | null;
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
  const point = trajectoryAt(props.ctx.traj, md);
  return {
    x: X0 + point.dis * SCALE,
    y: Y0 + point.tvd * SCALE,
  };
};

const pathString = (mdStart: number, mdEnd: number) => {
  const points = sampleTrajectory(props.ctx.traj, mdStart, mdEnd, 8).map((p) => {
    const svg = svgPoint(p.md);
    return `${svg.x.toFixed(1)} ${svg.y.toFixed(1)}`;
  });
  return `M ${points.join(" L ")}`;
};

const fullPathD = computed(() => pathString(0, props.ctx.bottomMd));

/** 套管外径（mm）→ SVG 像素宽度：按真实外径比例放大，保证各层可分辨 */
const casingWidthPx = (odMm: number) => {
  const t = Math.min(Math.max((odMm - 177.8) / (508 - 177.8), 0), 1);
  return 9.5 + 16.5 * Math.pow(t, 0.8);
};

/** 井眼宽度 = 套管宽度 × (钻头直径 / 套管外径) */
const holeWidthPx = (casing: { odMm: number; bitMm: number }) => {
  const ratio = Math.min(Math.max(casing.bitMm / casing.odMm, 1.05), 1.6);
  return casingWidthPx(casing.odMm) * ratio;
};

const pumpMd = computed(() => props.ctx.dataset.pump.md);
const tubingBottomMd = computed(() => props.ctx.dataset.tubing.bottomMd);

// 油管下至泵顶；泵下为尾管 / 筛管至管柱底
const tubingPathD = computed(() => pathString(0, pumpMd.value));
const rodPathD = computed(() => pathString(0, pumpMd.value));
const tailpipeD = computed(() =>
  tubingBottomMd.value > pumpMd.value + 0.5
    ? pathString(pumpMd.value, tubingBottomMd.value)
    : ""
);
const screenD = computed(() => {
  const from = Math.max(props.ctx.dataset.tubing.screenTopMd, pumpMd.value);
  return tubingBottomMd.value > from + 0.5
    ? pathString(from, tubingBottomMd.value)
    : "";
});
const plugPos = computed(() => svgPoint(tubingBottomMd.value));

const endSvg = computed(() => svgPoint(props.ctx.bottomMd));

const pumpSvg = computed(() => {
  const md = props.ctx.dataset.pump.md;
  const center = svgPoint(md);
  const before = svgPoint(Math.max(md - 8, 0));
  const after = svgPoint(Math.min(md + 8, props.ctx.traj.maxMd));
  const angle =
    (Math.atan2(after.y - before.y, after.x - before.x) * 180) / Math.PI;
  return { x: center.x, y: center.y, angle };
});

interface HoleSection {
  key: string;
  d: string;
  width: number;
}

/** 井眼轮廓：按开次阶梯（上一开套管鞋 → 本开套管鞋），最内层鞋下为口袋裸眼 */
const holeSections = computed<HoleSection[]>(() => {
  const casings = props.ctx.dataset.casings;
  if (!casings.length) {
    return [{ key: "all", d: pathString(0, props.ctx.bottomMd), width: 12 }];
  }
  const list: HoleSection[] = [];
  let prevShoe = 0;
  casings.forEach((casing, index) => {
    const start = Math.min(prevShoe, casing.shoeMd);
    if (casing.shoeMd > start + 0.5) {
      list.push({
        key: `h${index}`,
        d: pathString(start, casing.shoeMd),
        width: holeWidthPx(casing),
      });
    }
    prevShoe = casing.shoeMd;
  });
  const last = casings[casings.length - 1];
  if (props.ctx.bottomMd > last.shoeMd + 0.5) {
    list.push({
      key: "rat",
      d: pathString(last.shoeMd, props.ctx.bottomMd),
      width: holeWidthPx(last),
    });
  }
  return list;
});

interface CementPath {
  key: string;
  d: string;
  width: number;
}

/** 水泥环：各开次裸眼段环空（封固段的上界取水泥返高与该开裸眼顶的较大值） */
const cementPaths = computed<CementPath[]>(() => {
  const list: CementPath[] = [];
  let prevShoe = 0;
  props.ctx.dataset.casings.forEach((casing, index) => {
    const from = Math.max(casing.cementTopMd, prevShoe);
    if (casing.shoeMd > from + 0.5) {
      list.push({
        key: `cm${index}`,
        d: pathString(from, casing.shoeMd),
        width: Math.max(holeWidthPx(casing) - 2.4, 1),
      });
    }
    prevShoe = casing.shoeMd;
  });
  return list;
});

interface CasingView {
  key: string;
  d: string;
  width: number;
  innerWidth: number;
  color: string;
  shoe: { x: number; y: number };
}

const casingViews = computed<CasingView[]>(() =>
  props.ctx.dataset.casings.map((casing, index) => {
    const width = casingWidthPx(casing.odMm);
    return {
      key: `${index}`,
      d: pathString(0, casing.shoeMd),
      width,
      innerWidth: Math.max(width - 3, 1.2),
      color: casing.color,
      shoe: svgPoint(casing.shoeMd),
    };
  })
);

interface ColorSegment {
  x1: string;
  y1: string;
  x2: string;
  y2: string;
  stroke: string;
}

const colorSegments = computed<ColorSegment[]>(() => {
  if (props.tab === "structure") return [];
  const points = sampleTrajectory(props.ctx.traj, 0, props.ctx.bottomMd, 10);
  const segments: ColorSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const sa = svgPoint(a.md);
    const sb = svgPoint(b.md);
    const midMd = (a.md + b.md) / 2;
    const color = colorAtMd(props.ctx, props.tab, midMd, props.domain);
    segments.push({
      x1: sa.x.toFixed(1),
      y1: sa.y.toFixed(1),
      x2: sb.x.toFixed(1),
      y2: sb.y.toFixed(1),
      stroke: `rgb(${color.color.r}, ${color.color.g}, ${color.color.b})`,
    });
  }
  return segments;
});

function isWideChar(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  return code > 0x2e80;
}

function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    width += isWideChar(ch) ? fontSize : fontSize * 0.56;
  }
  return width;
}

interface AnnotationView extends Annotation {
  tx: number;
  firstY: number;
  lineHeight: number;
  textAnchor: "start" | "end";
  linePath: string;
  arrowPath: string;
}

const annotationViews = computed<AnnotationView[]>(() => {
  const LINE_HEIGHT = 20;
  const TITLE_SIZE = 15;
  const ROW_SIZE = 13;

  const candidates: (LabelRect & { anchorX: number; anchorY: number })[] = [];

  props.annotations.forEach((a) => {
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
      const p = svgPoint(a.md);
      ax = p.x + 3;
      ay = p.y + 4;
    } else {
      const p = svgPoint(a.md);
      ax = p.x;
      ay = p.y;
    }

    let w = estimateTextWidth(a.title, TITLE_SIZE);
    a.rows.forEach((row) => {
      const text = `${row.label ? `${row.label} ` : ""}${row.value}`;
      w = Math.max(w, estimateTextWidth(text, ROW_SIZE));
    });
    const h = LINE_HEIGHT * (1 + a.rows.length);

    const lx = ax + offset.dx;
    const ly = ay + offset.dy;
    const x = offset.side === "left" ? lx - w : lx;
    const y = ly - h / 2;

    candidates.push({
      key: a.key,
      x,
      y,
      w,
      h,
      anchorX: ax,
      anchorY: ay,
    });
  });

  const resolved = resolveLabelPositions(candidates, {
    minX: 12,
    minY: 12,
    maxX: VB_W - 12,
    maxY: VB_H - 12,
  });

  return props.annotations.map((a) => {
    const offset = LABEL_OFFSETS_2D[a.key];
    const item = candidates.find((c) => c.key === a.key)!;
    const pos = resolved.get(a.key) ?? { x: item.x, y: item.y };
    const ax = item.anchorX;
    const ay = item.anchorY;
    const w = item.w;
    const h = item.h;

    const textAnchor: "start" | "end" =
      offset.side === "left" ? "end" : "start";
    const tx = textAnchor === "end" ? pos.x + w : pos.x;
    const firstY = pos.y + 14;

    // 引线起点：标签靠锚点一侧的边中点
    const labelCenterX = pos.x + w / 2;
    const edgeX = labelCenterX < ax ? pos.x + w : pos.x;
    const edgeY = pos.y + h / 2;

    const vx = ax - edgeX;
    const vy = ay - edgeY;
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
      tx,
      firstY,
      lineHeight: LINE_HEIGHT,
      textAnchor,
      linePath: `M ${edgeX.toFixed(1)} ${edgeY.toFixed(1)} L ${lineEndX.toFixed(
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

// ---- 悬停读数 ----
const wrapRef = ref<HTMLElement>();
const svgRef = ref<SVGSVGElement>();
const hover = ref<{ md: number; sx: number; sy: number } | null>(null);

const readoutSamples = computed<ReadoutSample[]>(() => {
  const points = sampleTrajectory(props.ctx.traj, 0, props.ctx.bottomMd, 10);
  return points.map((p) => {
    const svg = svgPoint(p.md);
    return { md: p.md, x: svg.x, y: svg.y, visible: true };
  });
});

const readout = computed(() =>
  hover.value
    ? buildReadout(props.ctx, props.tab, hover.value.md, props.domain)
    : null
);

const tipPos = computed(() => {
  const svg = svgRef.value;
  const wrap = wrapRef.value;
  if (!hover.value || !svg || !wrap) return null;
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const point = svg.createSVGPoint();
  point.x = hover.value.sx;
  point.y = hover.value.sy;
  const screen = point.matrixTransform(ctm);
  const rect = wrap.getBoundingClientRect();
  return {
    x: screen.x - rect.left,
    y: screen.y - rect.top,
    width: wrap.clientWidth,
    height: wrap.clientHeight,
  };
});

const onPointerMove = (event: PointerEvent) => {
  const svg = svgRef.value;
  if (!svg) return;
  const ctm = svg.getScreenCTM();
  if (!ctm) return;
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  const svgPointCoord = point.matrixTransform(ctm.inverse());
  const sample = findNearestSample(
    readoutSamples.value,
    svgPointCoord.x,
    svgPointCoord.y,
    18
  );
  hover.value = sample
    ? { md: sample.md, sx: sample.x, sy: sample.y }
    : null;
};

const onPointerLeave = () => {
  hover.value = null;
};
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

.hover-dot {
  fill: #1a6fa8;
  stroke: #ffffff;
  stroke-width: 2;
  opacity: 0.95;
  pointer-events: none;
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
