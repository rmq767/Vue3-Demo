<template>
  <div class="field-page">
    <GisWorkbench :panel-width="390" @ready="handleReady">
      <template #panel>
        <section class="panel-section">
          <div class="field-heading">
            <div>
              <h2 class="field-title">GLB 油田仿真</h2>
              <p class="field-sub">点 → 井 · 线 → 管道 · 面 → 区块</p>
            </div>
            <el-tag size="small" effect="dark" type="success">GLB</el-tag>
          </div>
          <p class="panel-hint">
            读取绘制页保存的要素：点变成井场和抽油机，线变成连续集输管道，面变成
            3D 区块范围。和 preview.vue 是同一份 MapFeature 数据，只是换成了
            glTF 仿真渲染。
          </p>
          <div class="field-metrics">
            <div v-for="item in metrics" :key="item.label">
              <span>{{ item.label }}</span>
              <strong>{{ item.value }}</strong>
            </div>
          </div>
        </section>

        <section class="panel-section">
          <h3 class="panel-title">数据</h3>
          <div class="panel-actions">
            <el-button type="primary" @click="openPaint">去绘制页</el-button>
            <el-button @click="reloadData">刷新数据</el-button>
            <el-button @click="loadDemo">载入示例</el-button>
            <el-button v-if="hasFeatures" @click="clearAll">清空</el-button>
          </div>
          <p class="panel-hint">
            绘制页点「加入油田」后会自动保存，这里刷新或直接切换页面即可看到。
          </p>
        </section>

        <section class="panel-section">
          <h3 class="panel-title">图层显隐</h3>
          <div class="layer-list">
            <div
              v-for="layer in SIM_LAYERS"
              :key="layer.key"
              class="layer-row"
            >
              <span class="layer-text">
                <span class="layer-name">
                  <i class="layer-dot" :style="{ background: layer.color }"></i>
                  {{ layer.label }}
                </span>
                <span class="layer-hint">{{ layer.hint }}</span>
              </span>
              <el-switch
                v-model="visibility[layer.key]"
                :disabled="!scene"
                @change="(value) => toggleLayer(layer.key, value)"
              />
            </div>
            <div class="layer-row">
              <span class="layer-text">
                <span class="layer-name">设施标注</span>
                <span class="layer-hint">要素名称跟随图层显隐</span>
              </span>
              <el-switch
                v-model="labelsVisible"
                :disabled="!scene"
                @change="toggleLabels"
              />
            </div>
          </div>
        </section>

        <section class="panel-section is-grow">
          <h3 class="panel-title">
            油田要素
            <el-tag size="small" effect="plain">{{ features.length }}</el-tag>
          </h3>
          <p v-if="!features.length" class="panel-hint">
            还没有数据。去绘制页画一个点、一条线或一个面，保存后会出现在这里。
          </p>
          <ul v-else class="feature-list">
            <li
              v-for="(feature, index) in features"
              :key="index"
              @click="focusFeature(index)"
            >
              <span
                class="feature-dot"
                :style="{ background: FEATURE_TYPE_COLOR[feature.type] }"
              ></span>
              <span class="feature-name">
                {{ featureDisplayName(feature, index) }}
              </span>
              <span class="feature-kind">
                {{ FEATURE_TYPE_LABEL[feature.type] }}
              </span>
            </li>
          </ul>
        </section>
      </template>

      <template #tools>
        <el-button-group>
          <el-button :icon="Plus" title="放大" @click="map?.zoom('in')" />
          <el-button :icon="Minus" title="缩小" @click="map?.zoom('out')" />
        </el-button-group>
        <el-button @click="fitAll">全览</el-button>
        <el-button @click="toggleBasemap">{{ basemapLabel }}</el-button>
      </template>
    </GisWorkbench>

    <div v-if="loading" class="field-loading">
      <div class="field-loading-card">
        <span class="spinner"></span>
        <p class="loading-title">正在把要素建成油田</p>
        <div class="progress">
          <i :style="{ width: `${percent}%` }"></i>
        </div>
        <small>{{ progress.loaded }} / {{ progress.total }} 个模型</small>
      </div>
    </div>

    <div v-if="!hasFeatures && !loading" class="field-empty">
      <div class="empty-card">
        <p class="empty-kicker">还没有油田数据</p>
        <h3>先去画一个点、一条线或一个面</h3>
        <p>
          点会变成井场和抽油机，线会变成连续集输管道，面会变成 3D
          区块范围。绘制页保存后，这里会自动同步。
        </p>
        <div class="empty-actions">
          <el-button type="primary" @click="openPaint">
            去绘制页画一口井
          </el-button>
          <el-button @click="loadDemo">载入示例数据</el-button>
        </div>
      </div>
    </div>

    <div v-if="error" class="field-error">
      <p class="loading-title">油田场景初始化失败</p>
      <p class="error-text">{{ error }}</p>
    </div>
  </div>
</template>

<script lang="ts" setup>
/**
 * GLB 油田仿真页。
 *
 * 数据来自绘制页（featureStore），不是一份独立的硬编码场景：
 * point → 抽油机井，polyline → 集输管道，polygon → 3D 区块。
 * 渲染层只关心 MapFeature，布局、模型加载和镜头适配都在 OilField/scene.ts。
 */

import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { Minus, Plus } from "@element-plus/icons-vue";
import GisWorkbench from "@/components/GisStudio/GisWorkbench.vue";
import type { MapHandle } from "@/components/GisStudio/viewer";
import type { BasemapKind } from "@/components/GisStudio/types";
import {
  clearFeatures,
  reloadFeatures,
  replaceFeatures,
  storedFeatures,
} from "@/components/GisStudio/featureStore";
import {
  FEATURE_TYPE_COLOR,
  FEATURE_TYPE_LABEL,
  SIM_LAYERS,
  featureDisplayName,
} from "@/components/OilField/layout";
import { createDemoFeatures } from "@/components/OilField/demo";
import { createFeatureSimulation } from "@/components/OilField/scene";
import type {
  FeatureSimulationHandle,
  FeatureSimulationStats,
  SimLayer,
} from "@/components/OilField/types";

defineOptions({ name: "GisStudioGlbPreview" });

/** public/models/oilfield 下的静态资源；base 为相对路径，用 document.baseURI 拼保证打包后有效 */
const MODEL_BASE_URL = new URL("models/oilfield/", document.baseURI).href;

const router = useRouter();

const map = shallowRef<MapHandle>();
const scene = shallowRef<FeatureSimulationHandle>();

/** 绘制页和本页共用的要素数据 */
const features = computed(() => storedFeatures.value);
const hasFeatures = computed(() => features.value.length > 0);

const loading = ref(false);
const error = ref("");
const labelsVisible = ref(true);
const basemap = ref<BasemapKind>("satellite");

const stats = reactive<FeatureSimulationStats>({
  wells: 0,
  pipelines: 0,
  blocks: 0,
  instances: 0,
  loaded: 0,
  failed: 0,
});

const progress = reactive({
  loaded: 0,
  total: 0,
});

const visibility = reactive<Record<SimLayer, boolean>>({
  well: true,
  pipeline: true,
  block: true,
});

const metrics = computed(() => [
  { label: "井", value: `${stats.wells} 个` },
  { label: "管道", value: `${stats.pipelines} 条` },
  { label: "区块", value: `${stats.blocks} 个` },
  { label: "模型实例", value: `${stats.instances} 个` },
]);

const basemapLabel = computed(() =>
  basemap.value === "satellite" ? "切换矢量底图" : "切换卫星底图"
);

const percent = computed(() =>
  progress.total
    ? Math.min(100, Math.round((progress.loaded / progress.total) * 100))
    : 0
);

let alive = true;
/** 是否已经做过开局镜头适配，避免后续数据刷新时反复抢镜头 */
let hasFit = false;

/** 按当前绘制数据重建仿真场景 */
const recreateScene = () => {
  if (!alive || !map.value) {
    return;
  }

  scene.value?.destroy();
  scene.value = undefined;

  const wells = features.value.filter((item) => item.type === "point").length;
  const pipelines = features.value.filter(
    (item) => item.type === "polyline"
  ).length;
  const blocks = features.value.filter(
    (item) => item.type === "polygon"
  ).length;

  Object.assign(stats, {
    wells,
    pipelines,
    blocks,
    instances: 0,
    loaded: 0,
    failed: 0,
  });
  progress.loaded = 0;
  progress.total = 0;
  error.value = "";

  if (!features.value.length) {
    loading.value = false;
    return;
  }

  loading.value = true;
  try {
    scene.value = createFeatureSimulation({
      viewer: map.value.viewer,
      baseUrl: MODEL_BASE_URL,
      features: features.value,
      onProgress: (loaded, total) => {
        progress.loaded = loaded;
        progress.total = total;
        stats.loaded = loaded;
      },
      onComplete: (result) => {
        loading.value = false;
        Object.assign(stats, result);
        if (result.failed) {
          ElMessage.warning(
            `${result.failed} 个模型加载失败，请检查 public/models/oilfield 资源`
          );
        }
      },
    });
    Object.assign(stats, scene.value.stats);
    if (scene.value.stats.instances === 0) {
      loading.value = false;
    }
  } catch (reason) {
    loading.value = false;
    error.value = reason instanceof Error ? reason.message : String(reason);
    console.error("[glbPreview] 场景创建失败", reason);
  }
};

/** 地图就绪后按当前数据建场景，并做一次开局镜头聚焦 */
const handleReady = (handle: MapHandle) => {
  map.value = handle;
  recreateScene();
  fitOnFirstData();
};

/** 有数据时飞行到能装下全部要素的位置，只在首次生效；清空数据后允许下次重新聚焦 */
const fitOnFirstData = () => {
  if (!features.value.length) {
    hasFit = false;
    return;
  }
  if (hasFit) {
    return;
  }
  hasFit = true;
  scene.value?.fit(1);
};

// 绘制页追加或刷新数据时自动重建
watch(
  features,
  () => {
    recreateScene();
    fitOnFirstData();
  },
  { deep: true }
);

const toggleLayer = (layer: SimLayer, value: string | number | boolean) => {
  scene.value?.setLayerVisible(layer, Boolean(value));
};

const toggleLabels = (value: string | number | boolean) => {
  scene.value?.setLabelsVisible(Boolean(value));
};

const fitAll = () => {
  if (scene.value) {
    scene.value.fit(1);
  }
};

const focusFeature = (index: number) => {
  scene.value?.focusFeature(index);
};

const openPaint = () => {
  void router.push("/GisStudio/paint");
};

const reloadData = () => {
  reloadFeatures();
  ElMessage.success("已从绘制页同步最新数据");
};

const loadDemo = () => {
  replaceFeatures(createDemoFeatures());
  ElMessage.success("已载入示例数据，可继续在绘制页追加");
};

const clearAll = async () => {
  try {
    await ElMessageBox.confirm(
      "清空绘制页保存的全部油田要素？",
      "清空油田",
      {
        type: "warning",
        confirmButtonText: "清空",
        cancelButtonText: "取消",
      }
    );
    clearFeatures();
    ElMessage.success("已清空油田数据");
  } catch {
    // 用户取消
  }
};

const toggleBasemap = () => {
  basemap.value = basemap.value === "satellite" ? "street" : "satellite";
  map.value?.setBasemap(basemap.value);
};

onBeforeUnmount(() => {
  alive = false;
  scene.value?.destroy();
  scene.value = undefined;
});
</script>

<style lang="scss" scoped>
@use "@/components/GisStudio/styles/panel.scss";

.field-page {
  position: relative;
  width: 100%;
  height: 100vh;
  overflow: hidden;
}

.field-heading {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  justify-content: space-between;
}

.field-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: #1f2d3d;
}

.field-sub {
  margin: 3px 0 0;
  font-size: 11px;
  letter-spacing: 0.04em;
  color: #7d8da1;
}

.field-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;

  > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 9px 10px;
    background: linear-gradient(135deg, #f4f8fb, #eef3f8);
    border: 1px solid #e2eaf2;
    border-radius: 6px;
  }

  span {
    font-size: 11px;
    color: #7d8da1;
  }

  strong {
    font-size: 16px;
    font-weight: 600;
    color: #1f6fb2;
    font-variant-numeric: tabular-nums;
  }
}

.layer-list {
  display: flex;
  flex-direction: column;
}

.layer-row {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 9px 0;
  border-bottom: 1px dashed #e8edf3;

  &:last-child {
    border-bottom: none;
  }
}

.layer-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.layer-name {
  display: flex;
  gap: 6px;
  align-items: center;
  font-size: 12px;
  color: #303133;
}

.layer-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.layer-hint {
  font-size: 11px;
  line-height: 1.5;
  color: #98a4b3;
}

.feature-list {
  flex: 1;
  min-height: 0;
  padding: 0;
  margin: 0;
  overflow: auto;
  list-style: none;

  li {
    display: flex;
    gap: 8px;
    align-items: center;
    padding: 7px 6px;
    font-size: 12px;
    color: #505b6b;
    cursor: pointer;
    border-bottom: 1px dashed #eef2f6;
    border-radius: 4px;

    &:hover {
      background: #f4f8fb;
    }
  }
}

.feature-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.feature-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.feature-kind {
  flex: none;
  font-size: 11px;
  color: #98a4b3;
}

.field-loading {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(6, 14, 22, 0.42);
  backdrop-filter: blur(2px);
  pointer-events: none;
}

.field-loading-card {
  width: 300px;
  padding: 24px 26px;
  color: #eaf2f8;
  text-align: center;
  background: rgba(10, 24, 38, 0.9);
  border: 1px solid rgba(120, 180, 220, 0.32);
  border-radius: 10px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.35);
}

.spinner {
  display: inline-block;
  width: 30px;
  height: 30px;
  border: 2px solid rgba(120, 190, 240, 0.25);
  border-top-color: #4db6ff;
  border-radius: 50%;
  animation: spin 0.9s linear infinite;
}

.loading-title {
  margin: 12px 0 10px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.progress {
  height: 4px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.14);
  border-radius: 2px;

  i {
    display: block;
    height: 100%;
    background: linear-gradient(90deg, #2b7fd4, #4dd6ff);
    border-radius: 2px;
    transition: width 0.25s ease;
  }
}

.field-loading-card small {
  display: block;
  margin-top: 10px;
  font-size: 11px;
  color: #9db8cc;
  font-variant-numeric: tabular-nums;
}

.field-empty {
  position: absolute;
  inset: 0;
  z-index: 15;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.empty-card {
  width: 390px;
  padding: 24px 26px;
  color: #eaf2f8;
  background: rgba(10, 24, 38, 0.9);
  border: 1px solid rgba(120, 180, 220, 0.32);
  border-radius: 10px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.35);
  pointer-events: auto;

  h3 {
    margin: 4px 0 8px;
    font-size: 16px;
  }

  p {
    margin: 0 0 8px;
    font-size: 12px;
    line-height: 1.7;
    color: #a9c1d4;
  }
}

.empty-kicker {
  font-size: 11px !important;
  letter-spacing: 0.08em;
  color: #4db6ff !important;
}

.empty-actions {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}

.field-error {
  position: absolute;
  right: 24px;
  bottom: 24px;
  z-index: 21;
  max-width: 420px;
  padding: 14px 18px;
  color: #ffe9e6;
  background: rgba(92, 24, 18, 0.92);
  border: 1px solid rgba(255, 140, 120, 0.4);
  border-radius: 8px;
}

.error-text {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  word-break: break-all;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
