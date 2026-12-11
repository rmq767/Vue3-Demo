<template>
  <div class="gis-workbench">
    <!-- 左侧操作面板：内容由页面通过 panel 插槽提供 -->
    <aside class="panel" :style="{ width: `${panelWidth}px` }">
      <slot name="panel" />
    </aside>

    <main class="map">
      <GisCanvas @ready="(handle) => emit('ready', handle)" />
      <!-- 右下角浮动工具条：只有页面提供了 tools 插槽才渲染 -->
      <div v-if="$slots.tools" class="tools">
        <slot name="tools" />
      </div>
    </main>
  </div>
</template>

<script lang="ts" setup>
/**
 * 工作台布局组件。
 *
 * 把「左面板 + 右地图 + 右下浮动工具」这套版式抽出来，
 * 绘制页和渲染页只需关心各自面板内容和工具按钮，不必重复写布局样式。
 *
 * 地图实例仍由内部的 GisCanvas 创建，通过 ready 事件向上透传句柄，
 * 父页面拿到句柄后自己去挂绘制会话或渲染数据。
 */

import GisCanvas from "./GisCanvas.vue";
import type { MapHandle } from "./viewer";

defineOptions({ name: "GisWorkbench" });

/** 左侧面板宽度（含内边距），默认 360，渲染页因为要放 JSON 文本域会传 400 */
withDefaults(defineProps<{ panelWidth?: number }>(), { panelWidth: 360 });

const emit = defineEmits<{
  /** 地图就绪，向上透传句柄 */
  (e: "ready", handle: MapHandle): void;
}>();
</script>

<style lang="scss" scoped>
.gis-workbench {
  display: flex;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background-color: #f5f7fa;
}

.panel {
  // 纵向 flex，让 panel-section.is-grow 能撑满剩余高度
  display: flex;
  flex-direction: column;
  flex: none;
  // panelWidth 语义是含 padding 的总宽度
  box-sizing: border-box;
  padding: 16px;
  overflow: auto;
  background-color: #fff;
  border-right: 1px solid #e4e7ed;
}

.map {
  position: relative;
  // 占据剩余宽度；min-width: 0 防止子内容撑破 flex 布局
  flex: 1;
  min-width: 0;
}

.tools {
  position: absolute;
  right: 16px;
  bottom: 16px;
  display: flex;
  gap: 8px;
  align-items: center;
}
</style>
