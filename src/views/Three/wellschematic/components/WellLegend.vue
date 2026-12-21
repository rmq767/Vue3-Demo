<template>
  <div v-if="info.visible" class="legend">
    <div class="legend-row">
      <span class="legend-axis">{{ info.axisLabel }}</span>
      <template v-if="!info.empty">
        <span class="legend-num">{{ info.minLabel }}</span>
        <span class="legend-bar" :style="{ background: info.gradient }"></span>
        <span class="legend-num">{{ info.maxLabel }}</span>
        <span class="legend-unit">{{ info.unit }}</span>
      </template>
      <span v-else class="legend-empty">暂无{{ info.unit }}剖面数据</span>
    </div>
    <div class="legend-note">{{ info.note }}</div>
  </div>
</template>

<script lang="ts">
export default { name: "WellLegend" };
</script>

<script lang="ts" setup>
import type { LegendInfo } from "../core/data";

defineProps<{
  info: LegendInfo;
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

.legend-axis {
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

.legend-note {
  margin-top: 7px;
  font-size: 13px;
  color: #51677c;
  line-height: 1.5;
}
</style>
