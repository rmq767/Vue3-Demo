<template>
  <!-- Cesium 宿主容器；场景在 onMounted 里创建，卸载时销毁 -->
  <div
    ref="hostRef"
    class="cap-data-map"
    role="application"
    aria-label="井场数据地图"
  ></div>
</template>

<script setup lang="ts">
/**
 * DataMap.vue：Cesium 地图的 Vue 外壳
 *
 * 为什么单独拆成一个组件？
 *   1. 页面（C01）只关心业务状态（选中谁、图层开没开、导入是否成功）；
 *   2. Cesium 的创建 / 销毁 / 命令式调用都收在这里，页面不用碰 Viewer；
 *   3. 卸载时统一调用 destroy()，避免 WebGL 上下文和事件监听泄漏。
 *
 * 对外通信：
 *   - emit("ready")：场景已创建，父组件可以开始灌图层数据；
 *   - emit("select")：点击地图要素（或空白处传 null）；
 *   - emit("cursor")：鼠标移动时的经纬度与视高；
 *   - defineExpose：父组件通过 ref 调用的图层 / 视角方法。
 */
import { onBeforeUnmount, onMounted, ref } from "vue";
import type { BasemapKind } from "@/utils/gis/cesiumViewer";
import type { LayerKey, MapFeature } from "@/views/GisCapstone/shared/types";
import {
  createStageMap,
  type MapCursor,
  type StageMapContext,
} from "./mapScene";

const emit = defineEmits<{
  ready: [];
  select: [featureId: string | null];
  cursor: [cursor: MapCursor | null];
}>();

const hostRef = ref<HTMLDivElement>();
/**
 * 普通变量而不是 ref：Cesium 对象内部关系复杂，被 Vue 深度代理会很慢，
 * 而且它们本来也不需要触发视图更新（只有父组件的状态才需要响应式）。
 */
let ctx: StageMapContext | null = null;

onMounted(() => {
  const host = hostRef.value;
  if (!host) return; // 极端情况下容器还没挂上，直接跳过，避免空指针
  ctx = createStageMap(host, {
    onSelect: (featureId) => emit("select", featureId),
    onCursor: (cursor) => emit("cursor", cursor),
  });
  // 通知父组件：场景就绪，可以把内置要素和图层显隐灌进来了
  emit("ready");
});

onBeforeUnmount(() => {
  // 必须显式销毁：Cesium 的 WebGL 上下文、事件监听、Entity 不会自动回收
  ctx?.destroy();
  ctx = null;
});

/** 暴露给父组件的方法：都做了空值保护，场景未就绪时调用不会报错 */
defineExpose({
  setLayer(layer: LayerKey, features: MapFeature[]) {
    ctx?.setLayer(layer, features);
  },
  setLayerVisible(layer: LayerKey, visible: boolean) {
    ctx?.setLayerVisible(layer, visible);
  },
  select(featureId: string | null) {
    ctx?.select(featureId);
  },
  setOffsetComparison(features: MapFeature[], visible: boolean) {
    ctx?.setOffsetComparison(features, visible);
  },
  setBasemap(kind: BasemapKind) {
    ctx?.setBasemap(kind);
  },
  flyToFeature(feature: MapFeature) {
    ctx?.flyToFeature(feature);
  },
  flyToRegion(region: "province" | "field") {
    ctx?.flyToRegion(region);
  },
});
</script>

<style scoped>
.cap-data-map {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

/* Cesium 默认把 canvas 撑在容器里，去掉焦点边框和右下角 logo 干扰 */
.cap-data-map :deep(.cesium-viewer),
.cap-data-map :deep(.cesium-widget),
.cap-data-map :deep(canvas) {
  width: 100%;
  height: 100%;
}

.cap-data-map :deep(.cesium-viewer-bottom) {
  display: none;
}
</style>
