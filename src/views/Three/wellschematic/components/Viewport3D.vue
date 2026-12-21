<template>
  <div
    ref="host"
    class="viewport"
    @dblclick="onDoubleClick"
    @pointermove="onPointerMove"
    @pointerleave="onPointerLeave"
    @pointerdown="onPointerDown"
  >
    <div class="tick-layer" aria-hidden="true">
      <div
        v-for="tick in gridTicks"
        :key="tick.label"
        :ref="(el) => setTickRef(tick.label, el)"
        class="tick-label"
      >
        {{ tick.label }}
      </div>
      <div ref="unitEl" class="tick-unit">TVD / m</div>
    </div>

    <svg class="leader-layer" aria-hidden="true">
      <g v-for="a in annotations" :key="a.key">
        <path
          :ref="(el) => setLineRef(a.key, el)"
          class="leader-line"
          :stroke="a.accent"
          fill="none"
        />
        <path
          :ref="(el) => setArrowRef(a.key, el)"
          class="leader-arrow"
          :fill="a.accent"
        />
      </g>
      <circle
        v-if="hover"
        class="hover-dot"
        :cx="hover.x"
        :cy="hover.y"
        r="4.5"
      />
    </svg>

    <div class="label-layer">
      <div
        v-for="a in annotations"
        :key="a.key"
        :ref="(el) => setLabelRef(a.key, el)"
        class="anno"
      >
        <div class="anno-title">{{ a.title }}</div>
        <div v-for="(row, index) in a.rows" :key="index" class="anno-row">
          <span v-if="row.label" class="anno-key">{{ row.label }}</span>
          <span class="anno-val">{{ row.value }}</span>
        </div>
      </div>
    </div>

    <WellReadoutTip
      v-if="hover && readout"
      :x="hover.x"
      :y="hover.y"
      :readout="readout"
      :width="stageSize.width"
      :height="stageSize.height"
    />

    <div v-if="failed" class="viewport-fallback">
      当前环境不支持 WebGL，请使用二维视图
    </div>
  </div>
</template>

<script lang="ts">
export default { name: "WellViewport3D" };
</script>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { ComponentPublicInstance } from "vue";
import WellReadoutTip from "./WellReadoutTip.vue";
import { LABEL_OFFSETS_3D } from "../core/layout";
import { buildReadout, findNearestSample, type ReadoutSample } from "../core/readout";
import { resolveLabelPositions, type LabelRect } from "../core/labelLayout";
import {
  GRID_TICK_WORLDS,
  GRID_UNIT_WORLD,
  annotationAnchorWorld,
  createWellScene,
  mdToWorld,
  type WellSceneController,
} from "../core/scene";
import { sampleTrajectory } from "../core/trajectory";
import type {
  Annotation,
  LabelKey,
  MetricDomain,
  TabKey,
  ViewPreset,
  WellContext,
} from "../core/types";

const props = defineProps<{
  ctx: WellContext;
  tab: TabKey;
  view: ViewPreset;
  annotations: Annotation[];
  domain: MetricDomain | null;
  active: boolean;
}>();

const emit = defineEmits<{
  (event: "update:view", view: ViewPreset): void;
  (event: "webgl-error"): void;
}>();

type RefElement = Element | ComponentPublicInstance | null;

const host = ref<HTMLElement>();
const unitEl = ref<HTMLElement>();
const failed = ref(false);
const hover = ref<{ md: number; x: number; y: number } | null>(null);
const stageSize = ref({ width: 0, height: 0 });

const gridTicks = GRID_TICK_WORLDS.map((tick) => ({ label: tick.label }));

let scene: WellSceneController | null = null;
let resizeObserver: ResizeObserver | null = null;

const labelEls = new Map<LabelKey, HTMLElement>();
const lineEls = new Map<LabelKey, SVGPathElement>();
const arrowEls = new Map<LabelKey, SVGPathElement>();
const tickEls = new Map<string, HTMLElement>();
const labelSizes = new Map<LabelKey, { w: number; h: number }>();

/** 增量写入缓存：值未变不写 DOM */
const labelLast = new Map<LabelKey, string>();
const lineLast = new Map<LabelKey, string>();
const arrowLast = new Map<LabelKey, string>();
const tickLast = new Map<string, string>();
let unitLast = "";

/** 悬停读数用的屏幕投影采样点 */
let readoutSamples: ReadoutSample[] = [];

const readout = computed(() =>
  hover.value
    ? buildReadout(props.ctx, props.tab, hover.value.md, props.domain)
    : null
);

const setLabelRef = (key: LabelKey, el: RefElement) => {
  if (el instanceof HTMLElement) labelEls.set(key, el);
};
const setLineRef = (key: LabelKey, el: RefElement) => {
  if (el instanceof SVGPathElement) lineEls.set(key, el);
};
const setArrowRef = (key: LabelKey, el: RefElement) => {
  if (el instanceof SVGPathElement) arrowEls.set(key, el);
};
const setTickRef = (label: string, el: RefElement) => {
  if (el instanceof HTMLElement) tickEls.set(label, el);
};

const measureLabels = () => {
  props.annotations.forEach((a) => {
    const el = labelEls.get(a.key);
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w > 0 && h > 0) {
      labelSizes.set(a.key, { w, h });
    }
  });
};

const writeLabel = (
  key: LabelKey,
  el: HTMLElement,
  transform: string,
  visible: boolean
) => {
  const signature = `${visible ? "1" : "0"}|${transform}`;
  if (labelLast.get(key) === signature) return;
  labelLast.set(key, signature);
  el.style.visibility = visible ? "visible" : "hidden";
  el.style.transform = transform;
};
const writeLine = (key: LabelKey, el: SVGPathElement | undefined, d: string) => {
  if (!el || lineLast.get(key) === d) return;
  lineLast.set(key, d);
  el.setAttribute("d", d);
};
const writeArrow = (key: LabelKey, el: SVGPathElement | undefined, d: string) => {
  if (!el || arrowLast.get(key) === d) return;
  arrowLast.set(key, d);
  el.setAttribute("d", d);
};
const writeTick = (label: string, el: HTMLElement, signature: string, visible: boolean) => {
  if (tickLast.get(label) === signature) return;
  tickLast.set(label, signature);
  el.style.visibility = visible ? "visible" : "hidden";
  el.style.left = signature.split(",")[0] + "px";
  el.style.top = signature.split(",")[1] + "px";
};

const updateOverlay = () => {
  const api = scene;
  const container = host.value;
  if (!api || !container) return;
  const { width, height } = api.getSize();
  stageSize.value = { width, height };

  const offsets = LABEL_OFFSETS_3D[props.view] ?? LABEL_OFFSETS_3D.iso;

  // 计算期望左上角矩形 → 统一避让与裁剪
  const candidates: LabelRect[] = [];
  const anchors = new Map<LabelKey, { x: number; y: number; visible: boolean }>();

  props.annotations.forEach((a) => {
    const world = annotationAnchorWorld(props.ctx, a.md, a.key);
    const projected = api.project(world);
    const offset = offsets[a.key];
    const size = labelSizes.get(a.key) ?? { w: 120, h: 46 };
    const lx = projected.x + offset.dx;
    const ly = projected.y + offset.dy;
    const rectX = offset.side === "left" ? lx - size.w : lx;
    const rectY = ly - size.h / 2;
    const visible =
      projected.visible &&
      projected.x > -120 &&
      projected.x < width + 120 &&
      projected.y > -120 &&
      projected.y < height + 120;
    anchors.set(a.key, { x: projected.x, y: projected.y, visible });
    candidates.push({
      key: a.key,
      x: rectX,
      y: rectY,
      w: size.w,
      h: size.h,
    });
  });

  const resolved = resolveLabelPositions(candidates, {
    minX: 8,
    minY: 8,
    maxX: width - 8,
    maxY: height - 8,
  });

  candidates.forEach((item) => {
    const a = props.annotations.find((anno) => anno.key === item.key);
    const el = labelEls.get(item.key);
    const line = lineEls.get(item.key);
    const arrow = arrowEls.get(item.key);
    const anchor = anchors.get(item.key);
    if (!a || !el || !anchor) return;

    const pos = resolved.get(item.key) ?? { x: item.x, y: item.y };
    const visible = anchor.visible;
    writeLabel(
      item.key,
      el,
      `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0)`,
      visible
    );

    if (!visible) {
      line?.style.setProperty("visibility", "hidden");
      arrow?.style.setProperty("visibility", "hidden");
      return;
    }
    line?.style.setProperty("visibility", "visible");
    arrow?.style.setProperty("visibility", "visible");

    // 引线起点：标签靠锚点一侧的边中点
    const labelCenterX = pos.x + item.w / 2;
    const edgeX = labelCenterX < anchor.x ? pos.x + item.w : pos.x;
    const edgeY = pos.y + item.h / 2;

    const vx = anchor.x - edgeX;
    const vy = anchor.y - edgeY;
    const len = Math.hypot(vx, vy) || 1;
    const ux = vx / len;
    const uy = vy / len;
    const head = 8.5;
    const half = 3.3;
    const baseX = anchor.x - ux * head;
    const baseY = anchor.y - uy * head;
    const perpX = -uy;
    const perpY = ux;

    writeLine(
      item.key,
      line,
      `M ${edgeX.toFixed(1)} ${edgeY.toFixed(1)} L ${baseX.toFixed(1)} ${baseY.toFixed(1)}`
    );
    writeArrow(
      item.key,
      arrow,
      `M ${anchor.x.toFixed(1)} ${anchor.y.toFixed(1)} L ${(baseX + perpX * half).toFixed(
        1
      )} ${(baseY + perpY * half).toFixed(1)} L ${(baseX - perpX * half).toFixed(
        1
      )} ${(baseY - perpY * half).toFixed(1)} Z`
    );
  });

  // 俯视时垂深轴压缩成一点、侧视时刻度列会压在井筒与标注上，这两种视角隐藏刻度文字
  const hideTicks = props.view === "top" || props.view === "side";
  GRID_TICK_WORLDS.forEach((tick) => {
    const el = tickEls.get(tick.label);
    if (!el) return;
    const projected = api.project(tick.world);
    const visible = !hideTicks && projected.visible;
    writeTick(
      tick.label,
      el,
      `${projected.x.toFixed(1)},${projected.y.toFixed(1)}`,
      visible
    );
  });

  if (unitEl.value) {
    const projected = api.project(GRID_UNIT_WORLD);
    const visible = !hideTicks && projected.visible;
    const signature = `${visible ? "1" : "0"},${projected.x.toFixed(1)},${projected.y.toFixed(1)}`;
    if (unitLast !== signature) {
      unitLast = signature;
      unitEl.value.style.visibility = visible ? "visible" : "hidden";
      if (visible) {
        unitEl.value.style.left = `${projected.x.toFixed(1)}px`;
        unitEl.value.style.top = `${projected.y.toFixed(1)}px`;
      }
    }
  }

  // 缓存读数采样点（MD 每 10 m 一点，仅保留可见点）
  const samples = sampleTrajectory(props.ctx.traj, 0, props.ctx.bottomMd, 10);
  const projectedSamples: ReadoutSample[] = [];
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    const p = api.project(mdToWorld(props.ctx, s.md));
    if (p.visible) {
      projectedSamples.push({ md: s.md, x: p.x, y: p.y, visible: true });
    }
  }
  readoutSamples = projectedSamples;
};

const onPointerMove = (event: PointerEvent) => {
  if (event.buttons !== 0) {
    hover.value = null;
    return;
  }
  const container = host.value;
  if (!container || !scene) return;
  const rect = container.getBoundingClientRect();
  const px = event.clientX - rect.left;
  const py = event.clientY - rect.top;
  const sample = findNearestSample(readoutSamples, px, py, 22);
  hover.value = sample ? { md: sample.md, x: sample.x, y: sample.y } : null;
};

const onPointerLeave = () => {
  hover.value = null;
};

const onPointerDown = () => {
  hover.value = null;
};

const resetToIso = () => {
  scene?.applyView("iso");
  emit("update:view", "iso");
};

const onDoubleClick = () => {
  resetToIso();
};

const refresh = () => {
  measureLabels();
  updateOverlay();
  scene?.requestRender();
};

const prepareCapture = () => {
  scene?.prepareCapture();
};

const onWindowResize = () => {
  if (!scene) return;
  scene.resize();
  updateOverlay();
};

let canvasEl: HTMLCanvasElement | null = null;
const onContextLost = (event: Event) => {
  event.preventDefault();
  if (!failed.value) {
    failed.value = true;
    emit("webgl-error");
  }
};
const onContextRestored = () => {
  teardownScene();
  initScene();
};

const teardownScene = () => {
  if (canvasEl) {
    canvasEl.removeEventListener("webglcontextlost", onContextLost);
    canvasEl.removeEventListener("webglcontextrestored", onContextRestored);
    canvasEl = null;
  }
  scene?.dispose();
  scene = null;
  labelLast.clear();
  lineLast.clear();
  arrowLast.clear();
  tickLast.clear();
  unitLast = "";
};

const initScene = () => {
  const container = host.value;
  if (!container) return;
  try {
    const api = createWellScene(container, props.ctx, {
      onRender: updateOverlay,
    });
    scene = api;
    const canvas = container.querySelector("canvas");
    if (canvas) {
      canvasEl = canvas;
      canvas.addEventListener("webglcontextlost", onContextLost);
      canvas.addEventListener("webglcontextrestored", onContextRestored);
    }
    failed.value = false;
    api.applyView(props.view, true);
    api.setTab(props.tab, props.domain);
    api.setActive(props.active);
    nextTick(() => refresh());
  } catch (error) {
    scene = null;
    failed.value = true;
    emit("webgl-error");
  }
};

watch(
  () => props.ctx,
  () => {
    teardownScene();
    hover.value = null;
    nextTick(() => initScene());
  }
);

watch(
  () => [props.tab, props.domain] as const,
  () => {
    scene?.setTab(props.tab, props.domain);
    nextTick(() => {
      measureLabels();
      scene?.requestRender();
    });
  }
);

watch(
  () => props.annotations,
  () => {
    nextTick(() => {
      measureLabels();
      scene?.requestRender();
    });
  }
);

watch(
  () => props.view,
  (view) => {
    scene?.applyView(view);
  }
);

watch(
  () => props.active,
  (active) => {
    scene?.setActive(active);
    if (active) {
      nextTick(() => refresh());
    } else {
      hover.value = null;
    }
  }
);

onMounted(() => {
  const container = host.value!;
  scene = null;
  initScene();
  resizeObserver = new ResizeObserver(() => {
    scene?.resize();
    updateOverlay();
  });
  resizeObserver.observe(container);
  window.addEventListener("resize", onWindowResize);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
  window.removeEventListener("resize", onWindowResize);
  teardownScene();
  hover.value = null;
});

defineExpose({ resetView: resetToIso, refresh, prepareCapture });
</script>

<style lang="scss" scoped>
.viewport {
  position: absolute;
  inset: 0;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}

.viewport:active {
  cursor: grabbing;
}

.tick-layer,
.leader-layer,
.label-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.leader-layer {
  width: 100%;
  height: 100%;
  overflow: visible;
}

.leader-line {
  stroke-width: 1.25;
  stroke-linecap: round;
  opacity: 0.82;
}

.leader-arrow {
  opacity: 0.9;
}

.hover-dot {
  fill: #1a6fa8;
  stroke: #ffffff;
  stroke-width: 2;
  opacity: 0.95;
}

.tick-label {
  position: absolute;
  transform: translate(0, -50%);
  font-family: "Cascadia Code", Consolas, "Courier New", monospace;
  font-size: 12px;
  color: #6d8195;
  white-space: nowrap;
}

.tick-unit {
  position: absolute;
  transform: translate(0, -50%);
  font-size: 11px;
  color: #8093a6;
  white-space: nowrap;
}

.anno {
  position: absolute;
  left: 0;
  top: 0;
  white-space: nowrap;
  text-shadow: 0 0 5px rgba(255, 255, 255, 0.96), 0 0 2px rgba(255, 255, 255, 0.96);
  will-change: transform;
}

.anno-title {
  font-size: 15px;
  font-weight: 700;
  line-height: 1.42;
  color: #1c3348;
  letter-spacing: 0.01em;
}

.anno-row {
  font-size: 13px;
  line-height: 1.46;
  color: #2f4458;
}

.anno-key {
  color: #5f7387;
  margin-right: 4px;
}

.anno-val {
  font-variant-numeric: tabular-nums;
}

.viewport-fallback {
  position: absolute;
  inset: 0;
  z-index: 7;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  color: #6a7e92;
  background: #f7fafc;
}
</style>
