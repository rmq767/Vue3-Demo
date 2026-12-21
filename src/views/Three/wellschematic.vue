<template>
  <div class="ws-page">
    <div class="ws-card">
      <header class="ws-head">
        <div class="ws-head-main">
          <h1 class="ws-title">井身结构示意</h1>
          <span v-if="meta.isDemo" class="ws-badge">演示数据（非真实工区）</span>
        </div>
        <div class="ws-mode" role="group" aria-label="显示模式">
          <button
            v-for="item in modes"
            :key="item.key"
            type="button"
            :class="{ active: mode === item.key }"
            :aria-pressed="mode === item.key"
            :disabled="item.key === '3d' && webglFailed"
            @click="onModeClick(item.key)"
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
        <div class="ws-tools">
          <button
            class="ws-icon-btn"
            type="button"
            title="导出 PNG"
            aria-label="导出 PNG"
            :disabled="captureBusy"
            @click="capturePng"
          >
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path
                d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.2l1.1-1.6h6.4L16.3 7h2.2A1.5 1.5 0 0 1 20 8.5v8A1.5 1.5 0 0 1 18.5 18h-13A1.5 1.5 0 0 1 4 16.5zM12 15.6a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linejoin="round"
              />
            </svg>
          </button>
          <button
            class="ws-icon-btn"
            type="button"
            :title="isFullscreen ? '退出全屏' : '全屏'"
            :aria-label="isFullscreen ? '退出全屏' : '全屏'"
            :aria-pressed="isFullscreen"
            @click="toggleFullscreen"
          >
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path
                v-if="!isFullscreen"
                d="M5 9V5h4M15 5h4v4M19 15v4h-4M9 19H5v-4"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
              <path
                v-else
                d="M9 5v4H5M19 9h-4V5M15 19v-4h4M5 15h4v4"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>
          <button
            class="ws-icon-btn"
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
      </div>

      <div class="ws-meta">
        <span><i>井号</i>{{ meta.wellName }}</span>
        <span><i>工况</i>{{ meta.condition }}</span>
        <span><i>深度基准</i>{{ meta.depthDatum }}</span>
        <span><i>数据来源</i>{{ meta.source }}</span>
        <span><i>更新时间</i>{{ meta.updatedAt }}</span>
        <span><i>模型版本</i>{{ meta.modelVersion }}</span>
        <span
          v-if="meta.notes.length"
          class="meta-chip"
          :title="meta.notes.join('\n')"
        >
          数据说明
        </span>
        <span
          v-if="ctx.issues.length"
          class="meta-chip meta-chip-warn"
          :title="issueText"
        >
          数据校验 {{ ctx.issues.length }} 项提示
        </span>
      </div>

      <div v-if="webglFailed" class="ws-notice" role="alert">
        当前环境不支持 WebGL，已切换为二维视图
      </div>

      <div class="ws-legend-slot">
        <WellLegend
          :info="legend"
          :range-mode="rangeMode"
          @update:range-mode="rangeMode = $event"
        />
        <div v-if="activeTab === 'structure'" class="struct-panel">
          <table class="struct-table">
            <thead>
              <tr>
                <th>开次</th>
                <th>钻头 (mm)</th>
                <th>套管 (mm)</th>
                <th>下深 (m)</th>
                <th>水泥返高 (m)</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in casingRows" :key="row.key">
                <td>{{ row.section }}</td>
                <td>Φ{{ row.bitMm }}</td>
                <td>
                  <i :style="{ background: row.color }"></i>Φ{{ row.odMm }}
                  {{ row.name }}
                </td>
                <td>{{ row.shoe }}</td>
                <td>{{ row.cement }}</td>
              </tr>
            </tbody>
          </table>
          <div class="struct-extra">
            <span>
              <i :style="{ background: ctx.dataset.tubing.color }"></i>油管
              Φ{{ ctx.dataset.tubing.odMm }}（0–{{ formatMd(pumpMd) }} m）
            </span>
            <span>
              <i :style="{ background: STRUCT_COLORS.tailpipe }"></i>尾管
              Φ{{ ctx.dataset.tubing.odMm }}（{{ formatMd(pumpMd) }}–{{
                formatMd(tubingBottomMd)
              }}
              m）· 筛管 {{ formatMd(screenTopMd) }}–{{
                formatMd(tubingBottomMd)
              }}
              m
            </span>
            <span>
              <i :style="{ background: ctx.dataset.pump.color }"></i>{{
                ctx.dataset.pump.name
              }}（MD {{ formatMd(pumpMd) }} m）
            </span>
            <span>
              <i :style="{ background: STRUCT_COLORS.rod }"></i>抽油杆（Φ25 mm）
            </span>
            <span>
              <i :style="{ background: STRUCT_COLORS.cement }"></i>水泥环
            </span>
            <span>
              人工井底 MD {{ formatMd(ctx.bottomMd) }} m · 套管鞋下口袋
              {{ formatMd(ratHole) }} m
            </span>
            <em>轨迹三向等比例 · 井径为示意放大</em>
          </div>
        </div>
      </div>

      <div ref="stageRef" class="ws-stage">
        <WellSchematic2D
          v-if="mode === '2d'"
          :ctx="ctx"
          :tab="activeTab"
          :annotations="annotations"
          :domain="domain"
        />
        <Viewport3D
          v-show="mode === '3d'"
          ref="viewportRef"
          :ctx="ctx"
          :tab="activeTab"
          :view="activeView"
          :annotations="annotations"
          :domain="domain"
          :active="mode === '3d'"
          @update:view="activeView = $event"
          @webgl-error="onWebglError"
        />

        <div class="ws-hint">
          {{
            mode === "3d"
              ? "拖拽旋转 · 滚轮缩放 · 双击复位 · 悬停读数"
              : "平面正视图 · 水平位移 – 垂深（等比例）· 悬停读数"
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
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import html2canvas from "html2canvas";
import Viewport3D from "./wellschematic/components/Viewport3D.vue";
import WellLegend from "./wellschematic/components/WellLegend.vue";
import WellSchematic2D from "./wellschematic/components/WellSchematic2D.vue";
import { TABS, VIEW_PRESETS, buildAnnotations, buildLegend } from "./wellschematic/core/annotations";
import { createWellContext } from "./wellschematic/core/context";
import { DEMO_DATASET } from "./wellschematic/core/dataset";
import { STRUCT_COLORS } from "./wellschematic/core/palette";
import { formatMd, getDomain } from "./wellschematic/core/profile";
import type {
  ColorScaleMode,
  TabKey,
  ViewPreset,
  WellDataset,
} from "./wellschematic/core/types";

const props = defineProps<{
  dataset?: WellDataset;
}>();

const modes: { key: "2d" | "3d"; label: string }[] = [
  { key: "2d", label: "二维" },
  { key: "3d", label: "三维" },
];

const dataset = computed(() => props.dataset ?? DEMO_DATASET);
const ctx = computed(() => createWellContext(dataset.value));
const meta = computed(() => ctx.value.dataset.meta);

const activeTab = ref<TabKey>("temperature");
const mode = ref<"2d" | "3d">("3d");
const activeView = ref<ViewPreset>("iso");
const viewportRef = ref<InstanceType<typeof Viewport3D> | null>(null);
const stageRef = ref<HTMLElement>();
const rangeMode = ref<ColorScaleMode>(ctx.value.dataset.colorScale.mode);
const webglFailed = ref(false);
const captureBusy = ref(false);
const isFullscreen = ref(false);

watch(ctx, (next) => {
  rangeMode.value = next.dataset.colorScale.mode;
});

const domain = computed(() =>
  getDomain(ctx.value, activeTab.value, rangeMode.value)
);
const annotations = computed(() => buildAnnotations(ctx.value, activeTab.value));
const legend = computed(() =>
  buildLegend(ctx.value, activeTab.value, domain.value)
);
const issueText = computed(() =>
  ctx.value.issues.map((issue) => issue.message).join("\n")
);

const CN_SECTIONS = ["一开", "二开", "三开", "四开", "五开", "六开"];
const casingRows = computed(() =>
  ctx.value.dataset.casings.map((casing, index) => ({
    key: `${index}`,
    section: CN_SECTIONS[index] ?? `${index + 1}开`,
    bitMm: casing.bitMm,
    odMm: casing.odMm,
    name: casing.name,
    shoe: formatMd(casing.shoeMd),
    cement: casing.cementTopMd <= 0.5 ? "地面" : formatMd(casing.cementTopMd),
    color: casing.color,
  }))
);
const pumpMd = computed(() => ctx.value.dataset.pump.md);
const tubingBottomMd = computed(() => ctx.value.dataset.tubing.bottomMd);
const screenTopMd = computed(() => ctx.value.dataset.tubing.screenTopMd);
const ratHole = computed(() => {
  const casings = ctx.value.dataset.casings;
  const shoe = casings.length ? casings[casings.length - 1].shoeMd : 0;
  return Math.max(ctx.value.bottomMd - shoe, 0);
});

const onReset = () => {
  if (mode.value !== "3d") return;
  viewportRef.value?.resetView();
};

const onModeClick = (next: "2d" | "3d") => {
  if (next === "3d" && webglFailed.value) return;
  if (mode.value === next) return;
  mode.value = next;
  if (next === "3d") {
    nextTick(() => viewportRef.value?.refresh());
  }
};

const onWebglError = () => {
  webglFailed.value = true;
  mode.value = "2d";
};

const capturePng = async () => {
  const stage = stageRef.value;
  if (!stage || captureBusy.value) return;
  captureBusy.value = true;
  try {
    if (mode.value === "3d") {
      await nextTick();
      viewportRef.value?.prepareCapture();
    }
    const canvas = await html2canvas(stage, {
      backgroundColor: "#f7fafc",
      scale: 2,
      useCORS: true,
      logging: false,
    });
    const link = document.createElement("a");
    link.download = `井身结构-${activeTab.value}-${mode.value}-${Date.now()}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  } catch {
    // 截图失败不影响页面使用
  } finally {
    captureBusy.value = false;
  }
};

const onFullscreenChange = () => {
  const stage = stageRef.value;
  isFullscreen.value = Boolean(stage && document.fullscreenElement === stage);
  nextTick(() => {
    if (mode.value === "3d") viewportRef.value?.refresh();
  });
};

const toggleFullscreen = async () => {
  const stage = stageRef.value;
  if (!stage) return;
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (stage.requestFullscreen) {
      await stage.requestFullscreen();
    }
  } catch {
    // 浏览器不支持或被拒绝时忽略
  }
};

onMounted(() => {
  document.addEventListener("fullscreenchange", onFullscreenChange);
});

onBeforeUnmount(() => {
  document.removeEventListener("fullscreenchange", onFullscreenChange);
});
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

.ws-mode button:hover:not(:disabled) {
  color: #1a6fa8;
}

.ws-mode button.active {
  font-weight: 600;
  color: #1a6fa8;
  background: #ffffff;
  box-shadow: 0 1px 4px rgba(24, 48, 74, 0.13);
}

.ws-mode button:disabled {
  opacity: 0.35;
  cursor: not-allowed;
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

.ws-tools {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.ws-icon-btn {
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

.ws-icon-btn:hover:not(:disabled) {
  color: #1a6fa8;
  background: #f2f7fb;
  border-color: #e1eaf2;
}

.ws-icon-btn:disabled {
  opacity: 0.32;
  cursor: default;
}

.ws-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 16px;
  flex: 0 0 auto;
  padding: 7px 2px 0;
  font-size: 12px;
  line-height: 1.6;
  color: #4e647a;
}

.ws-meta span {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.ws-meta i {
  font-style: normal;
  color: #8a9bad;
}

.ws-meta .meta-chip {
  padding: 0 8px;
  font-size: 11.5px;
  color: #4e647a;
  cursor: help;
  background: #f5f8fa;
  border: 1px solid #e6edf3;
  border-radius: 999px;
  text-decoration: underline dotted #9fb2c4;
  text-underline-offset: 2px;
}

.ws-meta .meta-chip-warn {
  color: #b45309;
  background: #fff8ee;
  border-color: #f6e2c4;
  text-decoration-color: #d9a05b;
}

.ws-notice {
  flex: 0 0 auto;
  margin-top: 8px;
  padding: 6px 12px;
  font-size: 12.5px;
  color: #b45309;
  background: #fff8ee;
  border: 1px solid #f6e2c4;
  border-radius: 8px;
}

.ws-legend-slot {
  flex: 0 0 auto;
  min-height: 62px;
  box-sizing: border-box;
}

.struct-panel {
  padding: 6px 4px 10px;
}

.struct-table {
  border-collapse: collapse;
  font-size: 12px;
  color: #2f4458;
  font-variant-numeric: tabular-nums;
}

.struct-table th {
  padding: 3px 16px 3px 0;
  font-weight: 600;
  color: #6a7e92;
  text-align: left;
  white-space: nowrap;
  border-bottom: 1px solid #e6edf3;
}

.struct-table td {
  padding: 3px 16px 3px 0;
  white-space: nowrap;
  border-bottom: 1px solid #f1f5f9;
}

.struct-table td i,
.struct-extra i {
  display: inline-block;
  width: 9px;
  height: 9px;
  margin-right: 5px;
  border-radius: 50%;
  vertical-align: baseline;
}

.struct-extra {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 18px;
  margin-top: 6px;
  font-size: 12px;
  color: #4e647a;
}

.struct-extra span {
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
}

.struct-extra em {
  font-style: normal;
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

.ws-stage:fullscreen {
  background: #f7fafc;
  border: 0;
  border-radius: 0;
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

  .ws-meta {
    display: none;
  }
}
</style>
