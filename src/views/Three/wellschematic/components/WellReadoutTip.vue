<template>
  <div class="readout-tip" :style="tipStyle" role="status" aria-live="off">
    <div class="readout-title">{{ readout.title }}</div>
    <div v-for="(row, index) in readout.rows" :key="index" class="readout-row">
      <span class="readout-key">{{ row.label }}</span>
      <span class="readout-val">{{ row.value }}</span>
    </div>
  </div>
</template>

<script lang="ts">
export default { name: "WellReadoutTip" };
</script>

<script lang="ts" setup>
import { computed } from "vue";
import type { Readout } from "../core/readout";

const props = defineProps<{
  x: number;
  y: number;
  readout: Readout;
  width: number;
  height: number;
}>();

const tipStyle = computed(() => {
  const flipX = props.x > props.width / 2;
  const clampedY = Math.min(Math.max(props.y, 86), Math.max(86, props.height - 86));
  const clampedX = Math.min(Math.max(props.x, 8), Math.max(8, props.width - 8));
  return {
    left: `${clampedX.toFixed(1)}px`,
    top: `${clampedY.toFixed(1)}px`,
    transform: flipX
      ? "translate(calc(-100% - 16px), -50%)"
      : "translate(16px, -50%)",
  };
});
</script>

<style lang="scss" scoped>
.readout-tip {
  position: absolute;
  z-index: 6;
  min-width: 148px;
  padding: 8px 11px;
  font-size: 12px;
  line-height: 1.55;
  color: #2f4458;
  white-space: nowrap;
  pointer-events: none;
  background: rgba(255, 255, 255, 0.96);
  border: 1px solid #dbe5ee;
  border-radius: 8px;
  box-shadow: 0 6px 18px rgba(24, 48, 74, 0.14);
}

.readout-title {
  margin-bottom: 3px;
  font-size: 12.5px;
  font-weight: 700;
  color: #17344f;
  font-variant-numeric: tabular-nums;
}

.readout-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 14px;
}

.readout-key {
  color: #6a7e92;
}

.readout-val {
  font-variant-numeric: tabular-nums;
  color: #1d3448;
}
</style>
