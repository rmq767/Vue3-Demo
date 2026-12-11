<template>
  <div ref="containerRef" class="gis-canvas">
    <!-- 初始化失败时用文字兜底，避免整块区域白屏、用户不知道发生了什么 -->
    <p v-if="initError" class="gis-canvas__error">
      地图初始化失败：{{ initError }}
    </p>
  </div>
</template>

<script lang="ts" setup>
/**
 * 地图容器组件。
 *
 * 只做一件事：把 Cesium 实例的生命周期和 Vue 组件对齐。
 * - mounted 时创建地图，通过 ready 事件把句柄交给父组件；
 * - unmounted 时销毁地图，释放 WebGL 上下文和所有监听。
 *
 * 它不包含任何业务逻辑，绘制/渲染都由父组件拿 handle 自行组织。
 */

import { onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import { createMapViewer, type MapHandle } from "./viewer";

defineOptions({ name: "GisCanvas" });

const emit = defineEmits<{
  /** 地图创建成功，父组件用它注册绘制或渲染 */
  (e: "ready", handle: MapHandle): void;
  /** 地图创建失败（WebGL 不可用、静态资源加载失败等） */
  (e: "error", error: Error): void;
}>();

const containerRef = ref<HTMLDivElement>();

/**
 * 用 shallowRef 而不是 ref：
 * Cesium 实例内部有大量循环引用和私有字段，深度响应式代理既没有意义，
 * 又会带来明显的性能损耗甚至运行时报错。
 */
const map = shallowRef<MapHandle>();

/** 初始化失败信息，为空表示正常 */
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
  // 父组件的 onBeforeUnmount 先执行，此时绘制会话已销毁，这里再销毁地图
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
