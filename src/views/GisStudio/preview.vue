<template>
  <GisWorkbench :panel-width="400" @ready="handleReady">
    <!-- ── 左侧面板：JSON 输入 + 渲染操作 ── -->
    <template #panel>
      <section class="panel-section">
        <h3 class="panel-title">
          绘制数据
          <el-tag size="small" effect="plain">{{ storedCount }} 个要素</el-tag>
        </h3>
        <p class="panel-hint">
          读取绘制页保存的要素，绘制页点「加入油田」后这里会自动同步渲染。
        </p>
        <div class="panel-actions">
          <el-button @click="loadStored">载入绘制数据</el-button>
          <el-button @click="openPaint">去绘制页</el-button>
        </div>
      </section>

      <section class="panel-section">
        <h3 class="panel-title">要素数据</h3>
        <p class="panel-hint">
          支持 point / polyline / polygon，坐标格式为 { lng, lat }。
        </p>
        <el-input v-model="state.text" type="textarea" :rows="14" />
      </section>

      <section class="panel-section">
        <div class="panel-actions">
          <el-button type="primary" @click="render">渲染</el-button>
          <el-button @click="clear">清除</el-button>
          <el-button @click="resetText">恢复示例</el-button>
        </div>
      </section>
    </template>

    <!-- ── 右下角浮动地图工具 ── -->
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
/**
 * 数据渲染页。
 *
 * 数据来源有两个：
 * 1. 绘制页保存的要素（featureStore），进入页面自动渲染，绘制页再次保存时同步刷新；
 * 2. 面板里的 JSON 文本，手动渲染时可临时覆盖。
 *
 * 流程：取数 → parseFeatures 校验 → renderFeatures 渲染 → fitFeatures 适配镜头。
 * 与绘制页共用 MapFeature 结构，所以两边数据不需要任何转换。
 *
 * 渲染层不注册任何交互事件，本页是纯只读的。
 */

import { computed, onBeforeUnmount, reactive, shallowRef, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { Minus, Plus } from "@element-plus/icons-vue";
import GisWorkbench from "@/components/GisStudio/GisWorkbench.vue";
import { fitFeatures, renderFeatures } from "@/components/GisStudio/renderer";
import type { RenderHandle } from "@/components/GisStudio/renderer";
import { parseFeatures } from "@/components/GisStudio/parse";
import { storedFeatures } from "@/components/GisStudio/featureStore";
import type { MapHandle } from "@/components/GisStudio/viewer";
import type { BasemapKind, MapFeature } from "@/components/GisStudio/types";
import { DEMO_FEATURES } from "./gisDemo";

defineOptions({ name: "GisStudioPreview" });

const router = useRouter();

const state = reactive({
  /** 输入框内容，默认填充示例数据，方便直接点渲染看效果 */
  text: JSON.stringify(DEMO_FEATURES, null, 2),
  basemap: "satellite" as BasemapKind,
});

/** 地图句柄，shallowRef 避免 Cesium 实例被深度代理 */
const map = shallowRef<MapHandle>();

/** 当前渲染句柄，用于清除上一批实体 */
let renderer: RenderHandle | undefined;
/** 最近一次成功渲染的要素，供「全览」按钮复用 */
let rendered: MapFeature[] = [];

const basemapLabel = computed(() =>
  state.basemap === "satellite" ? "切换矢量底图" : "切换卫星底图"
);

/** 绘制页已保存的要素数量 */
const storedCount = computed(() => storedFeatures.value.length);

/** 跳转到绘制页 */
const openPaint = () => {
  void router.push("/GisStudio/paint");
};

/** 解析并渲染输入框里的 JSON */
const render = () => {
  if (!map.value) {
    return;
  }

  // 先解析校验，失败时只弹提示，不动地图上已有的内容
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

  // 每次渲染前清掉上一批实体，避免重复点击后要素层层叠加
  renderer?.destroy();
  rendered = features;
  renderer = renderFeatures(map.value.viewer, features);
  fitFeatures(map.value.viewer, features);
  ElMessage.success(`已渲染 ${features.length} 个要素`);
};

/** 把绘制页保存的要素写入输入框并渲染 */
const loadStored = () => {
  if (!storedFeatures.value.length) {
    ElMessage.warning("绘制页还没有保存要素，请先去画一个点、线或面");
    return;
  }
  state.text = JSON.stringify(storedFeatures.value, null, 2);
  render();
};

/** 地图就绪后，若绘制页已有保存数据则直接渲染 */
const handleReady = (handle: MapHandle) => {
  map.value = handle;
  if (storedFeatures.value.length) {
    loadStored();
  }
};

// 绘制页保存新要素时自动同步渲染
watch(
  storedFeatures,
  () => {
    if (storedFeatures.value.length && map.value) {
      loadStored();
    }
  },
  { deep: true }
);

/** 清除地图上的要素，但保留输入框内容，方便微调后再次渲染 */
const clear = () => {
  renderer?.destroy();
  renderer = undefined;
  rendered = [];
};

/** 镜头重新适配当前已渲染要素的范围 */
const fitAll = () => {
  if (map.value && rendered.length) {
    fitFeatures(map.value.viewer, rendered);
  }
};

/** 把输入框恢复成示例数据 */
const resetText = () => {
  state.text = JSON.stringify(DEMO_FEATURES, null, 2);
};

/** 切换底图 */
const toggleBasemap = () => {
  state.basemap = state.basemap === "satellite" ? "street" : "satellite";
  map.value?.setBasemap(state.basemap);
};

onBeforeUnmount(() => {
  // 先清渲染实体，再由子组件销毁地图
  renderer?.destroy();
  renderer = undefined;
});
</script>

<style lang="scss" scoped>
@use "@/components/GisStudio/styles/panel.scss";
</style>
