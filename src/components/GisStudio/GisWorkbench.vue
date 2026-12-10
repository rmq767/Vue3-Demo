<template>
  <div class="gis-workbench">
    <aside class="panel" :style="{ width: `${panelWidth}px` }">
      <slot name="panel" />
    </aside>

    <main class="map">
      <GisCanvas @ready="(handle) => emit('ready', handle)" />
      <div v-if="$slots.tools" class="tools">
        <slot name="tools" />
      </div>
    </main>
  </div>
</template>

<script lang="ts" setup>
import GisCanvas from "./GisCanvas.vue";
import type { MapHandle } from "./viewer";

defineOptions({ name: "GisWorkbench" });

withDefaults(defineProps<{ panelWidth?: number }>(), { panelWidth: 360 });

const emit = defineEmits<{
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
