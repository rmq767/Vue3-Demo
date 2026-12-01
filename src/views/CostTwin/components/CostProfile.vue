<template>
  <div class="ct-cost">
    <div class="ct-cost-head">
      <div class="ct-cost-title">
        <strong>{{ well.name }}</strong>
        <em>{{ WELL_TYPE_LABEL[well.type] }}</em>
        <span>{{ well.spudDate }} 开钻 · {{ well.cycleDays }} d</span>
      </div>
      <div class="ct-cost-kpi">
        <div>
          <span>单井投资</span>
          <strong>{{ Math.round(cost.total) }}<small>万元</small></strong>
        </div>
        <div>
          <span>综合单价</span>
          <strong>{{ Math.round(cost.perMeter) }}<small>元/m</small></strong>
        </div>
        <div>
          <span>垂深 / 位移</span>
          <strong>{{ Math.round(well.tvd) }}<small>m</small></strong>
        </div>
      </div>
    </div>

    <div class="ct-cost-chart-title">
      <span>累计投资 — 井深剖面</span>
      <i>目的层 {{ well.reservoir }}</i>
    </div>
    <div ref="chartRef" class="ct-cost-chart"></div>

    <div class="ct-cost-block">
      <div class="ct-block-title">投资构成</div>
      <div class="ct-comp" v-for="item in cost.components" :key="item.key">
        <span class="ct-comp-label">{{ item.label }}</span>
        <span class="ct-comp-bar">
          <i :style="{ width: `${(item.value / cost.total) * 100}%`, background: item.color }"></i>
        </span>
        <span class="ct-comp-value">{{ Math.round(item.value) }}</span>
      </div>
    </div>

    <div class="ct-cost-block">
      <div class="ct-block-title">井身结构</div>
      <div class="ct-casing" v-for="item in well.casing" :key="item.name">
        <span>{{ item.name }}</span>
        <em>{{ item.size }}</em>
        <span>{{ item.from }} – {{ Math.round(item.to) }} m</span>
      </div>
    </div>

    <p class="ct-note">
      测算口径：综合单价含钻井作业、钻井液、固井与套管、测井录井，另计钻前、搬安、设计与试油压裂。演示数据，不用于结算。
    </p>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as echarts from "echarts";
import type { WellRuntime } from "../data/wells";
import { WELL_TYPE_LABEL } from "../data/wells";
import type { CostResult } from "../data/cost";

const props = defineProps<{ well: WellRuntime; cost: CostResult }>();

const chartRef = ref<HTMLDivElement>();
let chart: echarts.ECharts | null = null;
let observer: ResizeObserver | null = null;

function buildOption(): echarts.EChartsOption {
  const maxDepth = Math.ceil(props.well.td / 500) * 500;
  const marks = [
    { value: props.well.casing[1]?.to ?? 0, name: "表层套管" },
    { value: props.well.reservoirTop, name: "目的层顶" },
  ].filter((item) => item.value > 0 && item.value < props.well.td);

  return {
    animationDuration: 520,
    grid: { left: 58, right: 24, top: 30, bottom: 56 },
    tooltip: {
      trigger: "axis",
      backgroundColor: "rgba(23, 38, 46, 0.92)",
      borderWidth: 0,
      textStyle: { color: "#eaf2f6", fontSize: 11 },
      formatter: (params: unknown) => {
        const list = params as { value: [number, number] }[];
        const point = list[0];
        if (!point) return "";
        return `井深 ${Math.round(point.value[1])} m<br/>累计投资 ${Math.round(point.value[0])} 万元`;
      },
    },
    xAxis: {
      type: "value",
      name: "累计投资 / 万元",
      nameLocation: "middle",
      nameGap: 34,
      nameTextStyle: { color: "#7d909b", fontSize: 10 },
      axisLabel: { color: "#7d909b", fontSize: 10 },
      axisLine: { lineStyle: { color: "#cfdde4" } },
      splitLine: { lineStyle: { color: "#edf2f5" } },
    },
    yAxis: {
      type: "value",
      inverse: true,
      min: 0,
      max: maxDepth,
      interval: 500,
      name: "井深 / m",
      nameGap: 18,
      nameLocation: "start",
      nameTextStyle: { color: "#7d909b", fontSize: 10 },
      axisLabel: { color: "#7d909b", fontSize: 10 },
      axisLine: { lineStyle: { color: "#cfdde4" } },
      splitLine: { lineStyle: { color: "#edf2f5" } },
    },
    series: [
      {
        type: "line",
        smooth: true,
        symbol: "none",
        data: props.cost.cumulative.map((point) => [point.cost, point.depth]),
        lineStyle: { width: 2, color: "#0B6E99" },
        areaStyle: {
          color: new echarts.graphic.LinearGradient(0, 0, 1, 0, [
            { offset: 0, color: "rgba(11, 110, 153, 0.03)" },
            { offset: 1, color: "rgba(11, 110, 153, 0.26)" },
          ]),
        },
        markLine: {
          silent: true,
          symbol: "none",
          lineStyle: { type: "dashed", color: "#b6c8d2", width: 1 },
          label: {
            position: "insideStartTop",
            fontSize: 9,
            color: "#8a9ca7",
            formatter: (params: unknown) => {
              const item = params as { name: string; value: number };
              return `${item.name} ${Math.round(item.value)} m`;
            },
          },
          data: marks.map((mark) => ({ yAxis: mark.value, name: mark.name })),
        },
      },
    ],
  };
}

function render(): void {
  chart?.setOption(buildOption(), true);
}

onMounted(() => {
  if (!chartRef.value) return;
  chart = echarts.init(chartRef.value);
  render();
  observer = new ResizeObserver(() => chart?.resize());
  observer.observe(chartRef.value);
});

watch(() => props.cost, render);

onBeforeUnmount(() => {
  observer?.disconnect();
  chart?.dispose();
  chart = null;
});
</script>

<style scoped lang="scss">
.ct-cost {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ct-cost-head {
  padding: 10px 12px;
  border: 1px solid #e1eaee;
  border-radius: 8px;
  background: #f8fbfc;
}

.ct-cost-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;

  strong {
    font-size: 16px;
    color: #17262e;
  }

  em {
    font-style: normal;
    font-size: 10px;
    padding: 1px 6px;
    border-radius: 3px;
    background: #e6f1f6;
    color: #0b6e99;
  }

  span {
    font-size: 10px;
    color: #8a9ca7;
  }
}

.ct-cost-kpi {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-top: 8px;

  div {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  span {
    font-size: 10px;
    color: #8a9ca7;
  }

  strong {
    font-size: 17px;
    font-weight: 600;
    color: #17262e;
    font-variant-numeric: tabular-nums;

    small {
      font-size: 9px;
      font-weight: 400;
      color: #7d909b;
      margin-left: 2px;
    }
  }
}

.ct-cost-chart-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
  color: #34464f;

  i {
    font-style: normal;
    font-size: 10px;
    font-weight: 400;
    color: #8a9ca7;
  }
}

.ct-cost-chart {
  width: 100%;
  height: 252px;
  margin-top: -6px;
}

.ct-cost-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px dashed #e3ebef;
}

.ct-block-title {
  font-size: 12px;
  font-weight: 600;
  color: #34464f;
}

.ct-comp {
  display: grid;
  grid-template-columns: 76px 1fr 54px;
  align-items: center;
  gap: 8px;
  font-size: 10px;
  color: #5c707c;
}

.ct-comp-bar {
  height: 7px;
  border-radius: 2px;
  background: #eef3f5;
  overflow: hidden;

  i {
    display: block;
    height: 100%;
    border-radius: 2px;
    opacity: 0.85;
  }
}

.ct-comp-value {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: #34464f;
}

.ct-casing {
  display: grid;
  grid-template-columns: 72px 44px 1fr;
  gap: 8px;
  font-size: 10px;
  color: #5c707c;
  padding: 3px 0;
  border-bottom: 1px dotted #edf2f5;

  em {
    font-style: normal;
    color: #8a9ca7;
  }
}

.ct-note {
  margin: 0;
  font-size: 10px;
  line-height: 1.6;
  color: #93a4ae;
}
</style>
