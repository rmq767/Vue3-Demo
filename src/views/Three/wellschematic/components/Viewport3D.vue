<template>
  <div ref="host" class="viewport" @dblclick="onDoubleClick">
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
  </div>
</template>

<script lang="ts">
export default { name: "WellViewport3D" };
</script>

<script lang="ts" setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { ComponentPublicInstance } from "vue";
import type { Annotation, LabelKey, TabKey, ViewPreset } from "../core/data";
import { LABEL_OFFSETS_3D } from "../core/layout";
import {
  GRID_TICK_WORLDS,
  GRID_UNIT_WORLD,
  annotationAnchorWorld,
  createWellScene,
  type WellSceneController,
} from "../core/scene";

const props = defineProps<{
  tab: TabKey;
  view: ViewPreset;
  annotations: Annotation[];
}>();

const emit = defineEmits<{
  (event: "update:view", view: ViewPreset): void;
}>();

type RefElement = Element | ComponentPublicInstance | null;

const host = ref<HTMLElement>();
const unitEl = ref<HTMLElement>();

const gridTicks = GRID_TICK_WORLDS.map((tick) => ({ label: tick.label }));

let scene: WellSceneController | null = null;
let resizeObserver: ResizeObserver | null = null;

const labelEls = new Map<LabelKey, HTMLElement>();
const lineEls = new Map<LabelKey, SVGPathElement>();
const arrowEls = new Map<LabelKey, SVGPathElement>();
const tickEls = new Map<string, HTMLElement>();
const labelSizes = new Map<LabelKey, { w: number; h: number }>();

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

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

const measureLabels = () => {
  props.annotations.forEach((a) => {
    const el = labelEls.get(a.key);
    if (!el) return;
    labelSizes.set(a.key, {
      w: el.offsetWidth || 120,
      h: el.offsetHeight || 44,
    });
  });
};

const updateOverlay = () => {
  const api = scene;
  const container = host.value;
  if (!api || !container) return;
  const { width, height } = api.getSize();
  const offsets = LABEL_OFFSETS_3D[props.view] ?? LABEL_OFFSETS_3D.iso;

  props.annotations.forEach((a) => {
    const el = labelEls.get(a.key);
    const line = lineEls.get(a.key);
    const arrow = arrowEls.get(a.key);
    if (!el) return;

    const world = annotationAnchorWorld(a.md, a.key);
    const projected = api.project(world);
    const offset = offsets[a.key];
    const size = labelSizes.get(a.key) ?? { w: 120, h: 46 };

    let lx = projected.x + offset.dx;
    let ly = projected.y + offset.dy;

    if (offset.side === "right") {
      lx = clamp(lx, 8, width - size.w - 8);
    } else {
      lx = clamp(lx, size.w + 8, width - 8);
    }
    ly = clamp(ly, size.h / 2 + 8, height - size.h / 2 - 8);

    const visible =
      projected.visible &&
      projected.x > -120 &&
      projected.x < width + 120 &&
      projected.y > -120 &&
      projected.y < height + 120;

    el.style.visibility = visible ? "visible" : "hidden";
    el.style.left = `${lx.toFixed(1)}px`;
    el.style.top = `${ly.toFixed(1)}px`;
    el.style.transform = `translate(${
      offset.side === "left" ? "-100%" : "0"
    }, -50%)`;

    if (line) line.style.visibility = visible ? "visible" : "hidden";
    if (arrow) arrow.style.visibility = visible ? "visible" : "hidden";

    if (visible && line && arrow) {
      const ax = projected.x;
      const ay = projected.y;
      const vx = ax - lx;
      const vy = ay - ly;
      const len = Math.hypot(vx, vy) || 1;
      const ux = vx / len;
      const uy = vy / len;
      const head = 8.5;
      const half = 3.3;
      const baseX = ax - ux * head;
      const baseY = ay - uy * head;
      const perpX = -uy;
      const perpY = ux;

      line.setAttribute(
        "d",
        `M ${lx.toFixed(1)} ${ly.toFixed(1)} L ${baseX.toFixed(1)} ${baseY.toFixed(
          1
        )}`
      );
      arrow.setAttribute(
        "d",
        `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${(baseX + perpX * half).toFixed(
          1
        )} ${(baseY + perpY * half).toFixed(1)} L ${(
          baseX -
          perpX * half
        ).toFixed(1)} ${(baseY - perpY * half).toFixed(1)} Z`
      );
    }
  });

  // 俯视时垂深轴压缩成一点、侧视时刻度列会压在井筒与标注上，这两种视角隐藏刻度文字
  const hideTicks = props.view === "top" || props.view === "side";
  GRID_TICK_WORLDS.forEach((tick) => {
    const el = tickEls.get(tick.label);
    if (!el) return;
    const projected = api.project(tick.world);
    const visible = !hideTicks && projected.visible;
    el.style.visibility = visible ? "visible" : "hidden";
    if (!visible) return;
    el.style.left = `${projected.x.toFixed(1)}px`;
    el.style.top = `${projected.y.toFixed(1)}px`;
  });

  if (unitEl.value) {
    const projected = api.project(GRID_UNIT_WORLD);
    const visible = !hideTicks && projected.visible;
    unitEl.value.style.visibility = visible ? "visible" : "hidden";
    if (visible) {
      unitEl.value.style.left = `${projected.x.toFixed(1)}px`;
      unitEl.value.style.top = `${projected.y.toFixed(1)}px`;
    }
  }
};

const resetToIso = () => {
  scene?.applyView("iso");
  emit("update:view", "iso");
};

const onDoubleClick = () => {
  resetToIso();
};

watch(
  () => props.tab,
  (tab) => {
    scene?.setTab(tab);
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

onMounted(() => {
  const container = host.value!;
  scene = createWellScene(container, {
    onRender: updateOverlay,
  });
  scene.applyView(props.view, true);
  scene.setTab(props.tab);

  resizeObserver = new ResizeObserver(() => {
    scene?.resize();
    updateOverlay();
  });
  resizeObserver.observe(container);

  nextTick(() => {
    measureLabels();
    scene?.requestRender();
  });
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
  scene?.dispose();
  scene = null;
});

defineExpose({ resetView: resetToIso });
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
  will-change: transform, left, top;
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
</style>
