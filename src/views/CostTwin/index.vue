<template>
  <div class="ct-page">
    <header class="ct-header">
      <div class="ct-brand">
        <span class="ct-logo">KR</span>
        <div class="ct-brand-text">
          <strong>钻井投资三维推演</strong>
          <span>井深 — 地层 — 造价 耦合分析 · 川中须家河区块</span>
        </div>
      </div>

      <div class="ct-modes">
        <button
          v-for="item in MODES"
          :key="item.key"
          class="ct-mode"
          :class="{ 'is-active': mode === item.key }"
          :title="item.hint"
          @click="mode = item.key"
        >
          {{ item.label }}
        </button>
      </div>

      <div class="ct-header-right">
        <span class="ct-badge">演示测算</span>
        <button class="ct-ghost-btn" @click="scene?.resetView()">
          复位视角
        </button>
      </div>
    </header>

    <main class="ct-main">
      <aside class="ct-panel ct-left">
        <div class="ct-kpis">
          <div v-for="item in kpis" :key="item.label" class="ct-kpi">
            <span>{{ item.label }}</span>
            <strong
              >{{ item.value }}<small>{{ item.unit }}</small></strong
            >
          </div>
        </div>

        <div class="ct-block">
          <div class="ct-side-title">区块概况</div>
          <div class="ct-info">
            <div><span>目的层</span><b>T₃x² 须家河组二段</b></div>
            <div>
              <span>平均井深</span><b>{{ formatInt(avgDepth) }} m</b>
            </div>
            <div>
              <span>平均单井投资</span><b>{{ formatInt(avgCost) }} 万元</b>
            </div>
            <div>
              <span>平均钻井周期</span><b>{{ Math.round(avgCycle) }} d</b>
            </div>
          </div>
        </div>

        <div class="ct-block ct-block-grow">
          <div class="ct-side-head">
            <span class="ct-side-title">井位与投资</span>
            <i>{{ wells.length }} 口</i>
          </div>
          <WellList
            :wells="wells"
            :costs="costRows"
            :selected-id="selectedId"
            @select="selectWell"
            @locate="locateWell"
          />
        </div>

        <div class="ct-block">
          <div class="ct-side-title">图例</div>
          <div class="ct-legend-list">
            <span v-for="layer in STRATA" :key="layer.id" :title="layer.name">
              <i :style="{ background: layer.color }"></i>{{ layer.code }}
            </span>
          </div>
        </div>
      </aside>

      <section class="ct-stage">
        <div ref="hostRef" class="ct-host"></div>

        <div class="ct-stage-meta">
          <span>范围 6.4 × 4.8 km</span>
          <span>12 套地层</span>
          <span>最大井深 3 860 m</span>
        </div>

        <div class="ct-stage-toggles">
          <button
            v-for="item in TOGGLES"
            :key="item.key"
            class="ct-toggle"
            :class="{ 'is-on': layers[item.key] }"
            @click="layers[item.key] = !layers[item.key]"
          >
            <i></i>{{ item.label }}
          </button>
        </div>

        <div v-if="mode === 'section'" class="ct-section">
          <div class="ct-section-head">
            <span>剖切位置（东西向）</span>
            <b>{{ (sectionZ / 1000).toFixed(1) }} km</b>
          </div>
          <input
            v-model.number="sectionZ"
            type="range"
            min="-1500"
            max="2000"
            step="50"
          />
          <p>剖切只作用于地层，井筒保持完整，便于观察井眼与层界的空间关系。</p>
        </div>

        <div class="ct-hint">单击选中 · 双击井名定位 · 拖拽旋转 · 滚轮缩放</div>
      </section>

      <aside class="ct-panel ct-right">
        <div class="ct-tabs">
          <button
            :class="{ 'is-active': tab === 'cost' }"
            @click="tab = 'cost'"
          >
            单井成本剖面
          </button>
          <button
            :class="{ 'is-active': tab === 'correlation' }"
            @click="tab = 'correlation'"
          >
            地层对比
          </button>
        </div>
        <div class="ct-right-body">
          <CostProfile
            v-if="tab === 'cost'"
            :well="selectedWell"
            :cost="selectedCost"
          />
          <StrataCorrelation
            v-else
            :wells="wells"
            :selected-id="selectedId"
            @select="selectWell"
          />
        </div>
      </aside>
    </main>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";
import { STRATA } from "./data/strata";
import { buildWells } from "./data/wells";
import { computeWellCost, formatInt } from "./data/cost";
import { createCostScene, type CostScene } from "./scene/scene";
import type { ViewMode } from "./scene/strata";
import WellList from "./components/WellList.vue";
import CostProfile from "./components/CostProfile.vue";
import StrataCorrelation from "./components/StrataCorrelation.vue";

const MODES: { key: ViewMode; label: string; hint: string }[] = [
  { key: "solid", label: "地层实体", hint: "完整地层块体与井筒" },
  { key: "xray", label: "井筒透视", hint: "地层半透明，观察井眼空间形态" },
  { key: "section", label: "剖切分析", hint: "沿东西向剖切地层，井筒保留" },
];

const TOGGLES: { key: "strata" | "wells" | "labels"; label: string }[] = [
  { key: "strata", label: "地层" },
  { key: "wells", label: "井筒" },
  { key: "labels", label: "标注" },
];

const wells = buildWells();
const costs = new Map(wells.map((well) => [well.id, computeWellCost(well)]));
const costRows = Object.fromEntries(
  wells.map((well) => {
    const cost = costs.get(well.id);
    return [
      well.id,
      { total: cost?.total ?? 0, perMeter: cost?.perMeter ?? 0 },
    ];
  }),
);

const selectedId = ref(wells[2]?.id ?? wells[0].id);
const mode = ref<ViewMode>("section");
const sectionZ = ref(0);
const tab = ref<"cost" | "correlation">("cost");
const layers = ref({ strata: true, wells: true, labels: true });

const selectedWell = computed(
  () => wells.find((well) => well.id === selectedId.value) ?? wells[0],
);
const selectedCost = computed(
  () => costs.get(selectedWell.value.id) ?? computeWellCost(wells[0]),
);

const totalMeters = wells.reduce((sum, well) => sum + well.td, 0);
const totalInvest = computed(() =>
  wells.reduce((sum, well) => sum + (costs.get(well.id)?.total ?? 0), 0),
);
const avgDepth = totalMeters / wells.length;
const avgCost = computed(() => totalInvest.value / wells.length);
const avgCycle =
  wells.reduce((sum, well) => sum + well.cycleDays, 0) / wells.length;

const kpis = computed(() => {
  const invest =
    totalInvest.value >= 10000
      ? { value: (totalInvest.value / 10000).toFixed(2), unit: "亿元" }
      : { value: formatInt(totalInvest.value), unit: "万元" };
  return [
    { label: "完钻井数", value: String(wells.length), unit: "口" },
    { label: "总进尺", value: formatInt(totalMeters), unit: "m" },
    { label: "总投资", value: invest.value, unit: invest.unit },
    {
      label: "综合单价",
      value: formatInt((totalInvest.value * 10000) / totalMeters),
      unit: "元/m",
    },
  ];
});

const hostRef = ref<HTMLDivElement>();
let scene: CostScene | null = null;

function selectWell(id: string): void {
  selectedId.value = id;
  scene?.select(id);
}

function locateWell(id: string): void {
  selectWell(id);
  scene?.focus(id);
}

onMounted(async () => {
  await nextTick();
  if (!hostRef.value) return;
  scene = createCostScene(hostRef.value, wells, {
    onSelect: (id) => {
      if (id) selectWell(id);
    },
  });
  scene.select(selectedId.value);
  scene.setMode(mode.value);
});

watch(mode, (value) => {
  scene?.setMode(value);
});

watch(sectionZ, (value) => {
  scene?.setSection(value);
});

watch(
  layers,
  (value) => {
    scene?.setStrataVisible(value.strata);
    scene?.setWellsVisible(value.wells);
    scene?.setLabelsVisible(value.labels);
  },
  { deep: true },
);

onBeforeUnmount(() => {
  scene?.dispose();
  scene = null;
});
</script>

<style lang="scss">
.ct-page {
  --ct-ink: #17262e;
  --ct-muted: #7d909b;
  --ct-line: #dfe8ec;
  --ct-accent: #0b6e99;
  height: 100vh;
  min-width: 1200px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: #e9eff2;
  color: var(--ct-ink);
  font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  -webkit-font-smoothing: antialiased;
}

.ct-header {
  flex: 0 0 auto;
  height: 64px;
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 0 20px;
  background: #ffffff;
  border-bottom: 1px solid var(--ct-line);
}

.ct-brand {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 300px;
}

.ct-logo {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: linear-gradient(140deg, #0b6e99, #09455f);
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  box-shadow: 0 4px 10px rgba(9, 69, 95, 0.22);
}

.ct-brand-text {
  display: flex;
  flex-direction: column;
  gap: 2px;

  strong {
    font-size: 15px;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  span {
    font-size: 10px;
    color: var(--ct-muted);
    letter-spacing: 0.02em;
  }
}

.ct-modes {
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: 8px;
  background: #eef3f5;
}

.ct-mode {
  border: 0;
  background: transparent;
  padding: 6px 14px;
  border-radius: 6px;
  font-size: 12px;
  color: #5c707c;
  cursor: pointer;
  transition: all 0.16s ease;

  &:hover {
    color: #17262e;
  }

  &.is-active {
    background: #ffffff;
    color: var(--ct-accent);
    font-weight: 600;
    box-shadow: 0 1px 3px rgba(23, 38, 46, 0.12);
  }
}

.ct-header-right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 10px;
}

.ct-badge {
  font-size: 10px;
  padding: 3px 8px;
  border-radius: 999px;
  color: #b4541f;
  background: #fbeee6;
  border: 1px solid #f0d8c8;
}

.ct-ghost-btn {
  border: 1px solid var(--ct-line);
  background: #ffffff;
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 11px;
  color: #4e606b;
  cursor: pointer;
  transition: all 0.16s ease;

  &:hover {
    border-color: #b9cbd4;
    color: var(--ct-accent);
  }
}

.ct-main {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 304px minmax(0, 1fr) 396px;
  gap: 12px;
  padding: 12px;
}

.ct-panel {
  background: #ffffff;
  border: 1px solid var(--ct-line);
  border-radius: 10px;
  min-height: 0;
}

.ct-left {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px;
  overflow-y: auto;
}

.ct-kpis {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.ct-kpi {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid #e6eef2;
  background: linear-gradient(180deg, #f9fcfd, #f2f7f9);

  span {
    font-size: 10px;
    color: var(--ct-muted);
  }

  strong {
    font-size: 19px;
    font-weight: 600;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.01em;

    small {
      font-size: 9px;
      font-weight: 400;
      color: var(--ct-muted);
      margin-left: 3px;
      letter-spacing: 0;
    }
  }
}

.ct-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ct-block-grow {
  flex: 1;
  min-height: 0;
}

.ct-side-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;

  i {
    font-style: normal;
    font-size: 10px;
    color: var(--ct-muted);
  }
}

.ct-side-title {
  font-size: 11px;
  font-weight: 600;
  color: #5c707c;
  letter-spacing: 0.06em;
}

.ct-info {
  display: flex;
  flex-direction: column;
  gap: 5px;

  div {
    display: grid;
    grid-template-columns: 82px 1fr;
    gap: 8px;
    font-size: 10px;
    line-height: 1.5;
  }

  span {
    color: var(--ct-muted);
  }

  b {
    font-weight: 500;
    color: #34464f;
  }
}

.ct-legend-list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;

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

.ct-stage {
  position: relative;
  min-width: 0;
  border-radius: 10px;
  border: 1px solid var(--ct-line);
  overflow: hidden;
  background: #e3ecf0;
}

.ct-host {
  position: absolute;
  inset: 0;
  background: radial-gradient(
    120% 90% at 50% 0%,
    #fbfdfe 0%,
    #e9f1f4 45%,
    #d8e4e9 100%
  );

  &::before {
    content: "";
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(23, 38, 46, 0.035) 1px, transparent 1px),
      linear-gradient(90deg, rgba(23, 38, 46, 0.035) 1px, transparent 1px);
    background-size: 64px 64px;
    mask-image: radial-gradient(80% 70% at 50% 45%, #000 30%, transparent 100%);
  }
}

.ct-canvas {
  position: absolute;
  inset: 0;
  display: block;
  z-index: 1;
}

.ct-stage-meta {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 3;
  display: flex;
  gap: 6px;
  pointer-events: none;

  span {
    font-size: 10px;
    color: #5c707c;
    background: rgba(255, 255, 255, 0.82);
    border: 1px solid rgba(223, 232, 236, 0.9);
    border-radius: 4px;
    padding: 3px 7px;
    backdrop-filter: blur(6px);
  }
}

.ct-stage-toggles {
  position: absolute;
  top: 12px;
  right: 12px;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.86);
  border: 1px solid rgba(223, 232, 236, 0.9);
  backdrop-filter: blur(8px);
}

.ct-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: transparent;
  font-size: 10px;
  color: #9aa9b2;
  padding: 3px 4px;
  cursor: pointer;
  transition: color 0.16s ease;

  i {
    width: 14px;
    height: 8px;
    border-radius: 999px;
    background: #d7e2e7;
    position: relative;
    transition: background 0.16s ease;

    &::after {
      content: "";
      position: absolute;
      top: 1px;
      left: 1px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #ffffff;
      transition: transform 0.16s ease;
    }
  }

  &.is-on {
    color: #34464f;

    i {
      background: #0b6e99;

      &::after {
        transform: translateX(6px);
      }
    }
  }
}

.ct-section {
  position: absolute;
  left: 50%;
  bottom: 52px;
  transform: translateX(-50%);
  z-index: 3;
  width: 330px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid var(--ct-line);
  box-shadow: 0 8px 24px rgba(23, 38, 46, 0.1);
  backdrop-filter: blur(8px);

  input[type="range"] {
    width: 100%;
    accent-color: #0b6e99;
    margin: 6px 0 2px;
  }

  p {
    margin: 2px 0 0;
    font-size: 9px;
    line-height: 1.5;
    color: #93a4ae;
  }
}

.ct-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 10px;
  color: #5c707c;

  b {
    font-size: 12px;
    color: #0b6e99;
    font-variant-numeric: tabular-nums;
  }
}

.ct-hint {
  position: absolute;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  z-index: 3;
  font-size: 10px;
  color: #6b7f8a;
  background: rgba(255, 255, 255, 0.78);
  border-radius: 999px;
  padding: 4px 12px;
  white-space: nowrap;
  pointer-events: none;
}

.ct-right {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.ct-tabs {
  flex: 0 0 auto;
  display: flex;
  gap: 4px;
  padding: 0 12px;
  border-bottom: 1px solid var(--ct-line);

  button {
    border: 0;
    background: transparent;
    padding: 11px 10px 9px;
    font-size: 12px;
    color: #7d909b;
    cursor: pointer;
    border-bottom: 2px solid transparent;
    transition: all 0.16s ease;

    &.is-active {
      color: #0b6e99;
      font-weight: 600;
      border-bottom-color: #0b6e99;
    }
  }
}

.ct-right-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 12px;
}

/* ---- Three.js CSS2D 标注（全局，供场景动态创建的元素使用） ---- */
.ct-well-label {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px 4px 7px;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.93);
  border: 1px solid rgba(23, 38, 46, 0.12);
  box-shadow: 0 4px 12px rgba(23, 38, 46, 0.08);
  white-space: nowrap;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease;

  i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex: 0 0 auto;
  }

  strong {
    display: block;
    font-size: 11px;
    line-height: 1.2;
    color: #17262e;
  }

  span {
    display: block;
    font-size: 9px;
    line-height: 1.2;
    color: #7d909b;
  }

  &.is-active {
    border-color: #e0532f;
    box-shadow: 0 6px 18px rgba(224, 83, 47, 0.22);
  }

  &.is-compact {
    padding: 3px 7px 3px 6px;

    span {
      display: none;
    }
  }
}

.ct-layer-label {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.78);
  font-size: 10px;
  color: #3c4e58;
  white-space: nowrap;

  i {
    width: 7px;
    height: 7px;
    border-radius: 2px;
  }

  b {
    font-weight: 600;
    color: #17262e;
  }

  span {
    color: #7d909b;
  }

  em {
    font-style: normal;
    font-size: 9px;
    color: #93a4ae;
    font-variant-numeric: tabular-nums;
  }

  &.is-reservoir {
    background: rgba(232, 244, 238, 0.94);
    border: 1px solid #bcd8cc;
  }
}

.ct-ruler-label {
  font-size: 9px;
  color: #7d909b;
  font-variant-numeric: tabular-nums;
}

.ct-ruler-caption {
  font-size: 9px;
  letter-spacing: 0.08em;
  color: #93a4ae;
}

.ct-scene-title {
  strong {
    display: block;
    font-size: 13px;
    font-weight: 600;
    color: #1c3a47;
    letter-spacing: 0.02em;
  }

  span {
    display: block;
    margin-top: 2px;
    font-size: 10px;
    color: #7d909b;
  }
}
</style>

