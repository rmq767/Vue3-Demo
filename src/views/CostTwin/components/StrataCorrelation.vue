<template>
  <div class="ct-corr">
    <div class="ct-corr-head">
      <span>多井地层对比 · 海拔对齐</span>
      <i>点击井列联动三维</i>
    </div>

    <svg
      class="ct-corr-svg"
      :viewBox="`0 0 ${W} ${H}`"
      role="img"
      aria-label="多井地层对比图"
    >
      <g class="ct-corr-axis">
        <line :x1="M.left" :y1="M.top - 8" :x2="M.left" :y2="H - M.bottom" />
        <g v-for="tick in ticks" :key="tick.elev">
          <line :x1="M.left - 5" :y1="tick.y" :x2="M.left" :y2="tick.y" />
          <text :x="M.left - 9" :y="tick.y + 3" text-anchor="end">{{ tick.elev }}</text>
        </g>
        <text class="ct-corr-axis-name" :x="M.left - 40" :y="M.top - 26">海拔 / m</text>
      </g>

      <path
        v-for="band in bands"
        :key="band.key"
        :d="band.d"
        :fill="band.color"
        :fill-opacity="band.reservoir ? 0.18 : 0.07"
      />

      <polyline
        v-for="line in boundaries"
        :key="line.key"
        :points="line.points"
        :stroke="line.color"
        :stroke-opacity="line.reservoir ? 0.9 : 0.5"
        :stroke-width="line.reservoir ? 1.6 : 1"
        fill="none"
      />

      <g
        v-for="col in columns"
        :key="col.well.id"
        class="ct-corr-col"
        :class="{ 'is-active': col.well.id === selectedId }"
        @click="emit('select', col.well.id)"
      >
        <rect
          class="ct-corr-halo"
          :x="col.x - 18"
          :y="col.top - 36"
          width="36"
          :height="col.bottom - col.top + 58"
          rx="4"
        />
        <rect
          v-for="rect in col.rects"
          :key="rect.key"
          :x="col.x - 12"
          :y="rect.y"
          width="24"
          :height="rect.h"
          :fill="rect.color"
          stroke="#ffffff"
          stroke-width="0.7"
        />
        <line
          :x1="col.x"
          :y1="col.top"
          :x2="col.x"
          :y2="col.bottom"
          :stroke="col.color"
          stroke-width="1.6"
        />
        <text class="ct-corr-name" :x="col.x" :y="col.top - 18" text-anchor="middle">
          {{ col.well.name }}
        </text>
        <text class="ct-corr-td" :x="col.x" :y="col.bottom + 15" text-anchor="middle">
          {{ Math.round(col.well.td) }} m
        </text>
        <text
          v-if="col.well.id === selectedId"
          class="ct-corr-res"
          :x="col.x"
          :y="col.reservoirY + 3"
          text-anchor="middle"
        >
          {{ col.reservoirCode }}
        </text>
      </g>
    </svg>

    <div class="ct-corr-legend">
      <span v-for="layer in STRATA" :key="layer.id" :title="layer.name">
        <i :style="{ background: layer.color }"></i>{{ layer.code }}
      </span>
    </div>

    <p class="ct-corr-note">
      对比图与三维块体共用同一套地层曲面函数；井深为完钻井深，海拔按井口地表计算。
    </p>

    <div class="ct-corr-summary">
      <div v-for="item in summary" :key="item.label">
        <span>{{ item.label }}</span>
        <strong>{{ item.value }}<small>{{ item.unit }}</small></strong>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import {
  STRATA,
  strataBottomDepthAt,
  strataTopDepthAt,
} from "../data/strata";
import type { WellRuntime, WellType } from "../data/wells";

const props = defineProps<{
  wells: WellRuntime[];
  selectedId: string | null;
}>();

const emit = defineEmits<{ (event: "select", id: string): void }>();

const W = 420;
const H = 560;
const M = { left: 48, right: 18, top: 52, bottom: 36 };
const plotW = W - M.left - M.right;
const plotH = H - M.top - M.bottom;

const colors: Record<WellType, string> = {
  vertical: "#0B6E99",
  directional: "#2F7A5E",
  horizontal: "#C2622A",
};

const ordered = computed(() => [...props.wells].sort((a, b) => a.x - b.x));
const maxElev = computed(() =>
  Math.max(...ordered.value.map((well) => well.groundElev), 0) + 70,
);
const minElev = computed(() =>
  Math.min(...ordered.value.map((well) => well.groundElev), 0) - 4060,
);

function yOf(elevation: number): number {
  const span = maxElev.value - minElev.value || 1;
  return M.top + ((maxElev.value - elevation) / span) * plotH;
}

function xOf(index: number, count: number): number {
  return M.left + (plotW * (index + 0.5)) / Math.max(1, count);
}

const ticks = computed(() => {
  const list: { elev: number; y: number }[] = [];
  for (let elev = 500; elev >= -3500; elev -= 500) {
    list.push({ elev, y: yOf(elev) });
  }
  return list;
});

const columns = computed(() =>
  ordered.value.map((well, index) => {
    const x = xOf(index, ordered.value.length);
    const rects = STRATA.map((layer, layerIndex) => {
      const top = strataTopDepthAt(layerIndex, well.x, well.z);
      const bottom = strataBottomDepthAt(layerIndex, well.x, well.z);
      const y = yOf(well.groundElev - top);
      const h = Math.max(1.2, yOf(well.groundElev - bottom) - y);
      return { key: layer.id, y, h, color: layer.color };
    });
    const reservoirIndex = STRATA.findIndex((layer) => layer.reservoir);
    const reservoirTop = strataTopDepthAt(reservoirIndex, well.x, well.z);
    const reservoirBottom = strataBottomDepthAt(reservoirIndex, well.x, well.z);
    return {
      well,
      x,
      rects,
      color: colors[well.type],
      top: yOf(well.groundElev) - 2,
      bottom: yOf(well.groundElev - well.td),
      reservoirY: yOf(well.groundElev - (reservoirTop + reservoirBottom) / 2),
      reservoirCode: STRATA[reservoirIndex]?.code ?? "",
    };
  }),
);

const bands = computed(() => {
  const list: { key: string; d: string; color: string; reservoir: boolean }[] = [];
  const count = ordered.value.length;
  for (let i = 0; i < count - 1; i += 1) {
    const left = ordered.value[i];
    const right = ordered.value[i + 1];
    const x1 = xOf(i, count);
    const x2 = xOf(i + 1, count);
    STRATA.forEach((layer, layerIndex) => {
      const t1 = yOf(left.groundElev - strataTopDepthAt(layerIndex, left.x, left.z));
      const b1 = yOf(left.groundElev - strataBottomDepthAt(layerIndex, left.x, left.z));
      const t2 = yOf(right.groundElev - strataTopDepthAt(layerIndex, right.x, right.z));
      const b2 = yOf(right.groundElev - strataBottomDepthAt(layerIndex, right.x, right.z));
      list.push({
        key: `${i}-${layer.id}`,
        d: `M${x1},${t1} L${x2},${t2} L${x2},${b2} L${x1},${b1} Z`,
        color: layer.color,
        reservoir: Boolean(layer.reservoir),
      });
    });
  }
  return list;
});

const boundaries = computed(() =>
  STRATA.map((layer, layerIndex) => ({
    key: layer.id,
    color: layer.color,
    reservoir: Boolean(layer.reservoir),
    points: ordered.value
      .map((well, index) => {
        const y = yOf(well.groundElev - strataTopDepthAt(layerIndex, well.x, well.z));
        return `${xOf(index, ordered.value.length)},${y}`;
      })
      .join(" "),
  })),
);

const summary = computed(() => {
  const reservoirIndex = STRATA.findIndex((layer) => layer.reservoir);
  const tops = ordered.value.map(
    (well) => well.groundElev - strataTopDepthAt(reservoirIndex, well.x, well.z),
  );
  const minTop = Math.min(...tops);
  const maxTop = Math.max(...tops);
  const depths = ordered.value.map((well) => well.td);
  return [
    {
      label: "目的层顶界海拔",
      value: `${Math.round(minTop)} ~ ${Math.round(maxTop)}`,
      unit: "m",
    },
    { label: "东西向高差", value: `${Math.round(maxTop - minTop)}`, unit: "m" },
    {
      label: "完钻井深",
      value: `${Math.round(Math.min(...depths))} ~ ${Math.round(Math.max(...depths))}`,
      unit: "m",
    },
  ];
});
</script>

<style scoped lang="scss">
.ct-corr {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ct-corr-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
  color: #34464f;

  i {
    font-style: normal;
    font-size: 10px;
    font-weight: 400;
    color: #8a9ca7;
  }
}

.ct-corr-svg {
  width: 100%;
  height: auto;
  overflow: visible;
}

.ct-corr-axis {
  line {
    stroke: #cfdde4;
    stroke-width: 1;
  }

  text {
    font-size: 9px;
    fill: #8a9ca7;
    font-variant-numeric: tabular-nums;
  }

  .ct-corr-axis-name {
    font-size: 9px;
    fill: #93a4ae;
    letter-spacing: 0.04em;
  }
}

.ct-corr-col {
  cursor: pointer;

  .ct-corr-halo {
    fill: transparent;
    stroke: transparent;
    transition: fill 0.16s ease, stroke 0.16s ease;
  }

  &:hover .ct-corr-halo {
    fill: rgba(11, 110, 153, 0.06);
  }

  &.is-active .ct-corr-halo {
    fill: rgba(11, 110, 153, 0.09);
    stroke: #8fbfd4;
    stroke-dasharray: 3 3;
  }
}

.ct-corr-name {
  font-size: 11px;
  font-weight: 600;
  fill: #17262e;
}

.ct-corr-td {
  font-size: 9px;
  fill: #8a9ca7;
  font-variant-numeric: tabular-nums;
}

.ct-corr-res {
  font-size: 9px;
  font-weight: 600;
  fill: #ffffff;
  paint-order: stroke;
  stroke: #2f5f50;
  stroke-width: 2.4px;
}

.ct-corr-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  padding-top: 4px;
  border-top: 1px dashed #e3ebef;

  span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 9px;
    color: #5c707c;
  }

  i {
    width: 7px;
    height: 7px;
    border-radius: 2px;
  }
}

.ct-corr-note {
  margin: 0;
  font-size: 10px;
  line-height: 1.6;
  color: #93a4ae;
}

.ct-corr-summary {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  padding-top: 10px;
  border-top: 1px dashed #e3ebef;

  div {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  span {
    font-size: 9px;
    color: #8a9ca7;
  }

  strong {
    font-size: 13px;
    font-weight: 600;
    color: #17262e;
    font-variant-numeric: tabular-nums;

    small {
      font-size: 9px;
      font-weight: 400;
      color: #8a9ca7;
      margin-left: 2px;
    }
  }
}
</style>
