<template>
  <div class="ct-well-list">
    <button
      v-for="well in wells"
      :key="well.id"
      class="ct-well-row"
      :class="{ 'is-active': well.id === selectedId }"
      title="单击选中，双击在三维中定位"
      @click="emit('select', well.id)"
      @dblclick="emit('locate', well.id)"
    >
      <i class="ct-well-dot" :style="{ background: colorOf(well.type) }"></i>
      <span class="ct-well-main">
        <span class="ct-well-name">
          {{ well.name }}
          <em :class="`is-${well.type}`">{{ WELL_TYPE_LABEL[well.type] }}</em>
        </span>
        <span class="ct-well-meta">
          MD {{ Math.round(well.td) }} · TVD {{ Math.round(well.tvd) }} · 位移
          {{ Math.round(well.lateral) }} m
        </span>
        <span class="ct-well-bar">
          <i
            :style="{
              width: `${percentOf(well.id)}%`,
              background: colorOf(well.type),
            }"
          ></i>
        </span>
      </span>
      <span class="ct-well-cost">
        {{ Math.round(costs[well.id]?.total ?? 0) }}
        <small>万元</small>
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { WellRuntime, WellType } from "../data/wells";
import { WELL_TYPE_LABEL } from "../data/wells";

const props = defineProps<{
  wells: WellRuntime[];
  costs: Record<string, { total: number; perMeter: number }>;
  selectedId: string | null;
}>();

const emit = defineEmits<{
  (event: "select", id: string): void;
  (event: "locate", id: string): void;
}>();

const colors: Record<WellType, string> = {
  vertical: "#0B6E99",
  directional: "#2F7A5E",
  horizontal: "#C2622A",
};

const maxTotal = computed(() =>
  Math.max(...props.wells.map((well) => props.costs[well.id]?.total ?? 0), 1),
);

function colorOf(type: WellType): string {
  return colors[type];
}

function percentOf(id: string): number {
  const total = props.costs[id]?.total ?? 0;
  return Math.max(12, (total / maxTotal.value) * 100);
}
</script>

<style scoped lang="scss">
.ct-well-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ct-well-row {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 9px 10px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background 0.16s ease, border-color 0.16s ease;

  &:hover {
    background: #f3f7f9;
    border-color: #e1eaee;
  }

  &.is-active {
    background: #eaf3f8;
    border-color: #bfd9e6;
    box-shadow: inset 3px 0 0 0 #0b6e99;
  }
}

.ct-well-dot {
  width: 8px;
  height: 8px;
  margin-top: 5px;
  border-radius: 50%;
  flex: 0 0 auto;
}

.ct-well-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1;
}

.ct-well-name {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: #17262e;

  em {
    font-style: normal;
    font-size: 10px;
    font-weight: 500;
    padding: 1px 5px;
    border-radius: 3px;
    background: #edf2f5;
    color: #5c707c;

    &.is-vertical {
      background: #e6f1f6;
      color: #0b6e99;
    }

    &.is-directional {
      background: #e6f2ec;
      color: #2f7a5e;
    }

    &.is-horizontal {
      background: #fbeee6;
      color: #b4541f;
    }
  }
}

.ct-well-meta {
  font-size: 10px;
  color: #7d909b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ct-well-bar {
  display: block;
  height: 3px;
  margin-top: 2px;
  border-radius: 2px;
  background: #edf2f5;

  i {
    display: block;
    height: 100%;
    border-radius: 2px;
    opacity: 0.65;
  }
}

.ct-well-cost {
  font-size: 13px;
  font-weight: 600;
  color: #17262e;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;

  small {
    font-size: 9px;
    font-weight: 400;
    color: #7d909b;
    margin-left: 2px;
  }
}
</style>
