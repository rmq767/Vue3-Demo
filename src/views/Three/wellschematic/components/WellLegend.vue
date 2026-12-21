<template>
  <div v-if="info.visible" class="legend">
    <div class="legend-row">
      <span class="legend-title">{{ info.title }}</span>
      <template v-if="!info.empty">
        <span class="legend-num">{{ info.minLabel }}</span>
        <span class="legend-bar" :style="{ background: info.gradient }"></span>
        <span class="legend-num">{{ info.maxLabel }}</span>
        <span class="legend-unit">{{ info.unit }}</span>
      </template>
      <span v-else class="legend-empty">暂无{{ info.title }}数据</span>
      <div class="legend-mode" role="group" aria-label="色标模式">
        <button
          type="button"
          :class="{ active: rangeMode === 'auto' }"
          :aria-pressed="rangeMode === 'auto'"
          title="按本次数据范围自动拉伸色标"
          @click="emit('update:rangeMode', 'auto')"
        >
          自适应
        </button>
        <button
          type="button"
          :class="{ active: rangeMode === 'fixed' }"
          :aria-pressed="rangeMode === 'fixed'"
          title="使用数据集配置的固定色标范围"
          @click="emit('update:rangeMode', 'fixed')"
        >
          固定
        </button>
      </div>
    </div>
    <div class="legend-note">{{ info.note }}</div>
  </div>
</template>

<script lang="ts">
export default { name: "WellLegend" };
</script>

<script lang="ts" setup>
import type { ColorScaleMode, LegendInfo } from "../core/types";

defineProps<{
  info: LegendInfo;
  rangeMode: ColorScaleMode;
}>();

const emit = defineEmits<{
  (event: "update:rangeMode", mode: ColorScaleMode): void;
}>();
</script>

<style lang="scss" scoped>
.legend {
  padding: 2px 4px 10px;
}

.legend-row {
  display: flex;
  align-items: center;
  gap: 0;
  min-height: 24px;
}

.legend-title {
  font-size: 13px;
  color: #4e647a;
  letter-spacing: 0.01em;
  margin-right: 14px;
  white-space: nowrap;
}

.legend-num {
  font-size: 14px;
  font-weight: 600;
  color: #1d3448;
  font-variant-numeric: tabular-nums;
  min-width: 24px;
  white-space: nowrap;
}

.legend-bar {
  flex: 1;
  max-width: 980px;
  height: 10px;
  margin: 0 10px;
  border-radius: 6px;
  box-shadow: inset 0 0 0 1px rgba(24, 48, 74, 0.06);
}

.legend-unit {
  font-size: 13px;
  color: #4e647a;
  margin-left: 8px;
  white-space: nowrap;
}

.legend-empty {
  font-size: 13px;
  color: #7b8ea0;
}

.legend-mode {
  display: inline-flex;
  gap: 2px;
  margin-left: auto;
  padding: 2px;
  background: #f2f6fa;
  border: 1px solid #e1e9f1;
  border-radius: 8px;
  flex-shrink: 0;
}

.legend-mode button {
  padding: 3px 10px;
  font-size: 12px;
  font-family: inherit;
  color: #51677c;
  background: transparent;
  border: 0;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
}

.legend-mode button:hover {
  color: #1a6fa8;
}

.legend-mode button.active {
  font-weight: 600;
  color: #1a6fa8;
  background: #ffffff;
  box-shadow: 0 1px 4px rgba(24, 48, 74, 0.13);
}

.legend-note {
  margin-top: 7px;
  font-size: 13px;
  color: #51677c;
  line-height: 1.5;
}
</style>
