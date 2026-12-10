<template>
  <div ref="containerRef" class="gis-canvas">
    <p v-if="initError" class="gis-canvas__error">
      地图初始化失败：{{ initError }}
    </p>
  </div>
</template>

<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import { createMapViewer, type MapHandle } from "./viewer";

defineOptions({ name: "GisCanvas" });

const emit = defineEmits<{
  (e: "ready", handle: MapHandle): void;
  (e: "error", error: Error): void;
}>();

const containerRef = ref<HTMLDivElement>();
const map = shallowRef<MapHandle>();
const initError = ref("");

onMounted(() => {
  if (!containerRef.value) {
    return;
  }
  try {
    const handle = createMapViewer(containerRef.value);
    map.value = handle;
    emit("ready", handle);
  } catch (error) {
    // WebGL 不可用、Cesium 资源加载失败等情况：给出页面提示，避免整块画布白屏
    console.error("[GisCanvas] 地图初始化失败", error);
    initError.value = error instanceof Error ? error.message : String(error);
    emit("error", error instanceof Error ? error : new Error(String(error)));
  }
});

onBeforeUnmount(() => {
  map.value?.destroy();
  map.value = undefined;
});

defineExpose({ map });
</script>

<style lang="scss" scoped>
.gis-canvas {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.gis-canvas__error {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: #909399;
  text-align: center;
  background-color: #f5f7fa;
}
</style>
