<template>
  <GisWorkbench @ready="handleReady">
    <template #panel>
      <section class="panel-section">
        <h3 class="panel-title">绘制类型</h3>
        <el-radio-group v-model="state.mode" @change="restartSketch">
          <el-radio-button value="point">点</el-radio-button>
          <el-radio-button value="polyline">线</el-radio-button>
          <el-radio-button value="polygon">面</el-radio-button>
        </el-radio-group>
        <p class="panel-hint">{{ modeHint }}</p>
      </section>

      <section class="panel-section">
        <div class="panel-actions">
          <el-button
            v-if="state.mode !== 'point'"
            type="primary"
            :disabled="state.phase === 'editing' || !state.positions.length"
            @click="finishSketch"
          >
            完成绘制
          </el-button>
          <el-button :disabled="!state.canUndo" @click="undo">撤销</el-button>
          <el-button :disabled="!state.positions.length" @click="clear">
            清空
          </el-button>
          <el-button
            :disabled="state.positions.length < MIN_POSITIONS[state.mode]"
            @click="copyResult"
          >
            复制 JSON
          </el-button>
        </div>
        <p class="panel-hint">{{ phaseHint }}</p>
        <el-alert
          v-if="selfIntersect"
          type="warning"
          :closable="false"
          show-icon
          title="边线存在交叉，已暂时关闭填充"
        />
      </section>

      <section class="panel-section is-grow">
        <h3 class="panel-title">
          绘制结果
          <el-tag
            v-if="state.phase === 'editing'"
            size="small"
            type="success"
            effect="plain"
          >
            编辑中
          </el-tag>
        </h3>
        <pre class="panel-code">{{ resultJson }}</pre>
      </section>
    </template>

    <template #tools>
      <el-button-group>
        <el-button :icon="Plus" title="放大" @click="map?.zoom('in')" />
        <el-button :icon="Minus" title="缩小" @click="map?.zoom('out')" />
      </el-button-group>
      <el-button @click="map?.resetView()">复位</el-button>
      <el-button @click="toggleBasemap">{{ basemapLabel }}</el-button>
    </template>
  </GisWorkbench>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, reactive, shallowRef } from "vue";
import { ElMessage } from "element-plus";
import { Minus, Plus } from "@element-plus/icons-vue";
import GisWorkbench from "@/components/GisStudio/GisWorkbench.vue";
import { createSketch, toFeature } from "@/components/GisStudio/sketch";
import { hasSelfIntersection } from "@/components/GisStudio/geo";
import type { SketchPhase, SketchSession } from "@/components/GisStudio/sketch";
import type { MapHandle } from "@/components/GisStudio/viewer";
import { MIN_POSITIONS } from "@/components/GisStudio/types";
import type {
  BasemapKind,
  GeometryType,
  LngLat,
} from "@/components/GisStudio/types";

defineOptions({ name: "CesiumPaint" });

const MODE_HINT: Record<GeometryType, string> = {
  point: "点击地图放置点位，再次点击可移动，也可以直接拖动点位。",
  polyline: "依次点击添加顶点，至少 2 个点成线。",
  polygon: "依次点击添加顶点，至少 3 个点成面。",
};

const PHASE_HINT: Record<SketchPhase, string> = {
  drawing:
    "点击「完成绘制」或按 Enter 结束；Ctrl+Z 撤销上一步；拖动顶点可直接调整位置。",
  editing:
    "拖动顶点调整位置；点击线段中点插入顶点；Delete 或右键删除顶点；Esc 取消选中。",
};

const MIN_VERTEX_TEXT: Record<GeometryType, string> = {
  point: "请先在地图上放置一个点",
  polyline: "至少需要 2 个顶点才能成线",
  polygon: "至少需要 3 个顶点才能成面",
};

const state = reactive({
  mode: "point" as GeometryType,
  positions: [] as LngLat[],
  phase: "drawing" as SketchPhase,
  canUndo: false,
  basemap: "satellite" as BasemapKind,
});

const map = shallowRef<MapHandle>();
let sketch: SketchSession | undefined;

const modeHint = computed(() => MODE_HINT[state.mode]);
const phaseHint = computed(() =>
  state.mode === "point"
    ? "点击地图放置点位，拖动点位可调整位置；Ctrl+Z 撤销上一步。"
    : PHASE_HINT[state.phase]
);

/** 面自相交时 Cesium 的填充会出现空洞，这里提前提示 */
const selfIntersect = computed(
  () =>
    state.mode === "polygon" &&
    state.positions.length >= 4 &&
    hasSelfIntersection(state.positions)
);
const basemapLabel = computed(() =>
  state.basemap === "satellite" ? "切换矢量底图" : "切换卫星底图"
);

const resultJson = computed(() => {
  if (!state.positions.length) {
    return "// 点击地图开始绘制";
  }
  return JSON.stringify(toFeature(state.mode, state.positions), null, 2);
});

const syncState = (positions: LngLat[], phase: SketchPhase) => {
  state.positions = positions;
  state.phase = phase;
  state.canUndo = sketch?.canUndo() ?? false;
};

const handleReady = (handle: MapHandle) => {
  map.value = handle;
  restartSketch();
};

/** 切换类型时重建绘制会话，保证事件和实体都是干净的 */
const restartSketch = () => {
  sketch?.destroy();
  state.positions = [];
  state.phase = "drawing";
  state.canUndo = false;
  if (!map.value) {
    return;
  }
  sketch = createSketch({
    viewer: map.value.viewer,
    mode: state.mode,
    onChange: syncState,
    onFinish: (positions) => syncState(positions, "editing"),
  });
};

const finishSketch = () => {
  if (!sketch) {
    return;
  }
  if (!sketch.finish()) {
    ElMessage.warning(MIN_VERTEX_TEXT[state.mode]);
    return;
  }
  syncState(sketch.getPositions(), "editing");
};

const undo = () => {
  if (sketch?.undo()) {
    syncState(sketch.getPositions(), sketch.getPhase());
  }
};

const clear = () => {
  sketch?.clear();
  syncState([], "drawing");
};

const toggleBasemap = () => {
  state.basemap = state.basemap === "satellite" ? "street" : "satellite";
  map.value?.setBasemap(state.basemap);
};

const copyResult = async () => {
  try {
    await navigator.clipboard.writeText(resultJson.value);
    ElMessage.success("已复制到剪贴板");
  } catch {
    ElMessage.warning("当前环境不支持自动复制，请手动选中文本");
  }
};

onBeforeUnmount(() => {
  sketch?.destroy();
  sketch = undefined;
});
</script>

<style lang="scss" scoped>
@use "@/components/GisStudio/styles/panel.scss";
</style>
