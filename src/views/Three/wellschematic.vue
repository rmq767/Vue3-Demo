<template>
  <div class="ws-page">
    <div class="ws-card">
      <header class="ws-head">
        <div class="ws-head-main">
          <h1 class="ws-title">井身结构示意</h1>
          <span class="ws-badge">演示数据（非真实工区）</span>
        </div>
        <div class="ws-mode" role="group" aria-label="显示模式">
          <button
            v-for="item in modes"
            :key="item.key"
            type="button"
            :class="{ active: mode === item.key }"
            :aria-pressed="mode === item.key"
            @click="mode = item.key"
          >
            {{ item.label }}
          </button>
        </div>
      </header>

      <div class="ws-tabs-row">
        <div class="ws-tabs" role="tablist" aria-label="数据类型">
          <button
            v-for="tab in TABS"
            :key="tab.key"
            type="button"
            role="tab"
            :aria-selected="activeTab === tab.key"
            :class="{ active: activeTab === tab.key }"
            @click="activeTab = tab.key"
          >
            {{ tab.label }}
          </button>
        </div>
        <button
          class="ws-reset"
          type="button"
          title="复位视角（也可双击画布）"
          aria-label="复位视角"
          :disabled="mode === '2d'"
          @click="onReset"
        >
          <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
            <path
              d="M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </div>

      <div class="ws-legend-slot">
        <WellLegend :info="legend" />
        <div v-if="activeTab === 'structure'" class="struct-legend">
          <span><i style="background: #9ab2c8"></i>套管</span>
          <span><i style="background: #2f74bd"></i>油管</span>
          <span><i style="background: #f28c28"></i>螺杆泵</span>
          <span><i style="background: #4c637b"></i>井口装置</span>
          <em>简化示意 · 平面轨迹（等比例）</em>
        </div>
      </div>

      <div class="ws-stage">
        <WellSchematic2D
          v-if="mode === '2d'"
          :tab="activeTab"
          :annotations="annotations"
        />
        <Viewport3D
          v-else
          ref="viewportRef"
          :tab="activeTab"
          :view="activeView"
          :annotations="annotations"
          @update:view="activeView = $event"
        />

        <div class="ws-hint">
          {{
            mode === "3d"
              ? "拖拽旋转 · 滚轮缩放 · 双击复位"
              : "平面正视图 · 水平位移 – 垂深"
          }}
        </div>

        <div
          v-if="mode === '3d'"
          class="ws-views"
          role="group"
          aria-label="视角"
        >
          <button
            v-for="preset in VIEW_PRESETS"
            :key="preset.key"
            type="button"
            :class="{ active: activeView === preset.key }"
            :aria-pressed="activeView === preset.key"
            @click="activeView = preset.key"
          >
            {{ preset.label }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
export default { name: "ThreeWellschematic" };
</script>

<script lang="ts" setup>
import { computed, ref } from "vue";
import Viewport3D from "./wellschematic/components/Viewport3D.vue";
import WellLegend from "./wellschematic/components/WellLegend.vue";
import WellSchematic2D from "./wellschematic/components/WellSchematic2D.vue";
import {
  TABS,
  VIEW_PRESETS,
  buildAnnotations,
  buildLegend,
  type TabKey,
  type ViewPreset,
} from "./wellschematic/core/data";

const modes: { key: "2d" | "3d"; label: string }[] = [
  { key: "2d", label: "二维" },
  { key: "3d", label: "三维" },
];

const activeTab = ref<TabKey>("temperature");
const mode = ref<"2d" | "3d">("3d");
const activeView = ref<ViewPreset>("iso");
const viewportRef = ref<InstanceType<typeof Viewport3D> | null>(null);

const annotations = computed(() => buildAnnotations(activeTab.value));
const legend = computed(() => buildLegend(activeTab.value));

const onReset = () => {
  if (mode.value !== "3d") return;
  viewportRef.value?.resetView();
};
</script>

<style lang="scss" scoped>
.ws-page {
  width: 100%;
  height: 100vh;
  box-sizing: border-box;
  overflow: hidden;
  background: #ffffff;
  color: #1d3448;
  font-family: "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Segoe UI",
    system-ui, sans-serif;
  -webkit-font-smoothing: antialiased;
}

.ws-card {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  box-sizing: border-box;
  padding: 14px 24px 16px;
  background: #ffffff;
}

.ws-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex: 0 0 auto;
}

.ws-head-main {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  min-width: 0;
}

.ws-title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: #17344f;
  white-space: nowrap;
}

.ws-badge {
  padding: 2px 9px;
  font-size: 11.5px;
  line-height: 1.6;
  color: #7b8ea0;
  background: #f5f8fa;
  border: 1px solid #e6edf3;
  border-radius: 999px;
  white-space: nowrap;
}

.ws-mode {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  background: #f2f6fa;
  border: 1px solid #e1e9f1;
  border-radius: 9px;
  flex-shrink: 0;
}

.ws-mode button {
  padding: 5px 14px;
  font-size: 13px;
  font-family: inherit;
  color: #51677c;
  background: transparent;
  border: 0;
  border-radius: 7px;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
}

.ws-mode button:hover {
  color: #1a6fa8;
}

.ws-mode button.active {
  font-weight: 600;
  color: #1a6fa8;
  background: #ffffff;
  box-shadow: 0 1px 4px rgba(24, 48, 74, 0.13);
}

.ws-tabs-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex: 0 0 auto;
  margin-top: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid #edf2f6;
}

.ws-tabs {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.ws-tabs button {
  padding: 6px 14px;
  font-size: 14px;
  font-family: inherit;
  color: #4a5f73;
  background: transparent;
  border: 0;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease;
}

.ws-tabs button:hover {
  color: #1d4a70;
  background: #f4f8fb;
}

.ws-tabs button.active {
  font-weight: 600;
  color: #1a6fa8;
  background: #e9f3fc;
}

.ws-reset {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  color: #5b7186;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.ws-reset:hover:not(:disabled) {
  color: #1a6fa8;
  background: #f2f7fb;
  border-color: #e1eaf2;
}

.ws-reset:disabled {
  opacity: 0.32;
  cursor: default;
}

.ws-legend-slot {
  flex: 0 0 auto;
  min-height: 62px;
  box-sizing: border-box;
}

.struct-legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 20px;
  padding: 8px 4px 12px;
  font-size: 13px;
  color: #4e647a;
}

.struct-legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.struct-legend i {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.struct-legend em {
  margin-left: 4px;
  font-style: normal;
  font-size: 12px;
  color: #8a9bad;
}

.ws-stage {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  background: linear-gradient(180deg, #fbfdff 0%, #f5f9fc 100%);
  border: 1px solid #edf2f7;
  border-radius: 12px;
}

.ws-hint {
  position: absolute;
  left: 16px;
  bottom: 15px;
  z-index: 4;
  font-size: 12px;
  color: #8a9bad;
  pointer-events: none;
  user-select: none;
}

.ws-views {
  position: absolute;
  left: 50%;
  bottom: 13px;
  z-index: 5;
  display: flex;
  gap: 2px;
  padding: 3px;
  transform: translateX(-50%);
  background: rgba(255, 255, 255, 0.86);
  border: 1px solid #e4ecf3;
  border-radius: 10px;
  box-shadow: 0 4px 14px rgba(24, 48, 74, 0.07);
  backdrop-filter: blur(6px);
}

.ws-views button {
  padding: 5px 14px;
  font-size: 13px;
  font-family: inherit;
  color: #4f657a;
  background: transparent;
  border: 0;
  border-radius: 7px;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease;
}

.ws-views button:hover {
  color: #1a6fa8;
}

.ws-views button.active {
  font-weight: 600;
  color: #1a6fa8;
  background: #e8f2fb;
}

@media (max-width: 720px) {
  .ws-card {
    padding: 10px 10px 12px;
  }

  .ws-title {
    font-size: 18px;
  }

  .ws-hint {
    display: none;
  }
}
</style>
