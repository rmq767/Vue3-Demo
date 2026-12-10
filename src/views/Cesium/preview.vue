<template>
  <GisWorkbench :panel-width="400" @ready="handleReady">
    <template #panel>
      <section class="panel-section">
        <h3 class="panel-title">要素数据</h3>
        <p class="panel-hint">
          支持 point / polyline / polygon，坐标格式为 { lng, lat }。
        </p>
        <el-input v-model="state.text" type="textarea" :rows="18" />
      </section>

      <section class="panel-section">
        <div class="panel-actions">
          <el-button type="primary" @click="render">渲染</el-button>
          <el-button @click="clear">清除</el-button>
          <el-button @click="resetText">恢复示例</el-button>
        </div>
      </section>
    </template>

    <template #tools>
      <el-button-group>
        <el-button :icon="Plus" title="放大" @click="map?.zoom('in')" />
        <el-button :icon="Minus" title="缩小" @click="map?.zoom('out')" />
      </el-button-group>
      <el-button @click="fitAll">全览</el-button>
      <el-button @click="map?.resetView()">复位</el-button>
      <el-button @click="toggleBasemap">{{ basemapLabel }}</el-button>
    </template>
  </GisWorkbench>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, reactive, shallowRef } from "vue";
import { ElMessage } from "element-plus";
import { Minus, Plus } from "@element-plus/icons-vue";
import GisWorkbench from "@/components/GisStudio/GisWorkbench.vue";
import { fitFeatures, renderFeatures } from "@/components/GisStudio/renderer";
import type { RenderHandle } from "@/components/GisStudio/renderer";
import { parseFeatures } from "@/components/GisStudio/parse";
import type { MapHandle } from "@/components/GisStudio/viewer";
import type { BasemapKind, MapFeature } from "@/components/GisStudio/types";
import { DEMO_FEATURES } from "./gisDemo";

defineOptions({ name: "CesiumPreview" });

const state = reactive({
  text: JSON.stringify(DEMO_FEATURES, null, 2),
  basemap: "satellite" as BasemapKind,
});

const map = shallowRef<MapHandle>();
let renderer: RenderHandle | undefined;
let rendered: MapFeature[] = [];

const basemapLabel = computed(() =>
  state.basemap === "satellite" ? "切换矢量底图" : "切换卫星底图"
);

const handleReady = (handle: MapHandle) => {
  map.value = handle;
};

const render = () => {
  if (!map.value) {
    return;
  }
  let features: MapFeature[];
  try {
    features = parseFeatures(state.text);
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : "数据格式错误");
    return;
  }
  if (!features.length) {
    ElMessage.warning("没有可渲染的要素");
    return;
  }

  // 每次渲染前清掉上一批实体，避免重复叠加
  renderer?.destroy();
  rendered = features;
  renderer = renderFeatures(map.value.viewer, features);
  fitFeatures(map.value.viewer, features);
  ElMessage.success(`已渲染 ${features.length} 个要素`);
};

const clear = () => {
  renderer?.destroy();
  renderer = undefined;
  rendered = [];
};

const fitAll = () => {
  if (map.value && rendered.length) {
    fitFeatures(map.value.viewer, rendered);
  }
};

const resetText = () => {
  state.text = JSON.stringify(DEMO_FEATURES, null, 2);
};

const toggleBasemap = () => {
  state.basemap = state.basemap === "satellite" ? "street" : "satellite";
  map.value?.setBasemap(state.basemap);
};

onBeforeUnmount(() => {
  renderer?.destroy();
  renderer = undefined;
});
</script>

<style lang="scss" scoped>
@use "@/components/GisStudio/styles/panel.scss";
</style>
