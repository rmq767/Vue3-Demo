<template>
  <GisWorkbench @ready="handleReady">
    <!-- ── 左侧面板：绘制类型 + 操作按钮 + 结果预览 ── -->
    <template #panel>
      <section class="panel-section">
        <h3 class="panel-title">绘制类型</h3>
        <!-- 切换类型会重建绘制会话，所以已有数据会被清掉 -->
        <el-radio-group v-model="state.mode" @change="restartSketch">
          <el-radio-button value="point">点</el-radio-button>
          <el-radio-button value="polyline">线</el-radio-button>
          <el-radio-button value="polygon">面</el-radio-button>
        </el-radio-group>
        <p class="panel-hint">{{ modeHint }}</p>
      </section>

      <section class="panel-section">
        <div class="panel-actions">
          <!--
            点模式没有「绘制完成」的概念（只有一个位置），所以隐藏该按钮；
            线与面在编辑态下按钮置灰，避免重复点击
          -->
          <el-button
            v-if="state.mode !== 'point'"
            type="primary"
            :disabled="state.phase === 'editing' || !state.positions.length"
            @click="finishSketch"
          >
            完成绘制
          </el-button>
          <!-- 撤销依赖会话内部历史栈，栈空时禁用 -->
          <el-button :disabled="!state.canUndo" @click="undo">撤销</el-button>
          <el-button :disabled="!state.positions.length" @click="clear">
            清空
          </el-button>
          <!-- 顶点数不够时不给出可复制的数据 -->
          <el-button
            :disabled="state.positions.length < MIN_POSITIONS[state.mode]"
            @click="copyResult"
          >
            复制 JSON
          </el-button>
        </div>
        <p class="panel-hint">{{ phaseHint }}</p>
        <!-- 自相交时 Cesium 的面填充会出现空洞，这里提前告知并已关闭填充 -->
        <el-alert
          v-if="selfIntersect"
          type="warning"
          :closable="false"
          show-icon
          title="边线存在交叉，已暂时关闭填充"
        />
      </section>

      <section class="panel-section">
        <h3 class="panel-title">
          油田数据
          <el-tag size="small" effect="plain">{{ savedCount }} 个要素</el-tag>
        </h3>
        <p class="panel-hint">
          点 → 井、线 → 管道、面 → 区块。加入后会自动保存，可在 GLB 油田仿真页查看。
        </p>
        <div class="panel-actions">
          <el-button
            type="success"
            :disabled="state.positions.length < MIN_POSITIONS[state.mode]"
            @click="saveToField"
          >
            加入油田
          </el-button>
          <el-button @click="openField">查看 GLB 油田</el-button>
          <el-button v-if="savedCount" @click="clearField">
            清空油田
          </el-button>
        </div>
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

    <!-- ── 右下角浮动地图工具 ── -->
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
/**
 * 标点绘制页。
 *
 * 页面只做三件事，业务逻辑都在 GisStudio 里：
 * 1. 把地图句柄交给绘制会话（createSketch）；
 * 2. 把会话回调的状态同步到面板（JSON、阶段、按钮可用性）；
 * 3. 把面板操作转发给会话（finish / undo / clear）。
 */

import { computed, onBeforeUnmount, reactive, shallowRef, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage, ElMessageBox } from "element-plus";
import { Minus, Plus } from "@element-plus/icons-vue";
import GisWorkbench from "@/components/GisStudio/GisWorkbench.vue";
import { createSketch, toFeature } from "@/components/GisStudio/sketch";
import { hasSelfIntersection } from "@/components/GisStudio/geo";
import { renderFeatures } from "@/components/GisStudio/renderer";
import type { RenderHandle } from "@/components/GisStudio/renderer";
import {
  addFeature,
  clearFeatures,
  storedFeatures,
} from "@/components/GisStudio/featureStore";
import type { SketchPhase, SketchSession } from "@/components/GisStudio/sketch";
import type { MapHandle } from "@/components/GisStudio/viewer";
import { MIN_POSITIONS } from "@/components/GisStudio/types";
import type {
  BasemapKind,
  GeometryType,
  LngLat,
} from "@/components/GisStudio/types";

defineOptions({ name: "GisStudioPaint" });

const router = useRouter();

/** 各模式的操作说明 */
const MODE_HINT: Record<GeometryType, string> = {
  point: "点击地图放置点位，再次点击可移动，也可以直接拖动点位。",
  polyline: "依次点击添加顶点，至少 2 个点成线。",
  polygon: "依次点击添加顶点，至少 3 个点成面。",
};

/** 线与面在不同阶段的快捷键 / 操作提示 */
const PHASE_HINT: Record<SketchPhase, string> = {
  drawing:
    "点击「完成绘制」或按 Enter 结束；Ctrl+Z 撤销上一步；拖动顶点可直接调整位置。",
  editing:
    "拖动顶点调整位置；点击线段中点插入顶点；Delete 或右键删除顶点；Esc 取消选中。",
};

/** 顶点不足时的提示文案，只在 finish 失败时弹出 */
const MIN_VERTEX_TEXT: Record<GeometryType, string> = {
  point: "请先在地图上放置一个点",
  polyline: "至少需要 2 个顶点才能成线",
  polygon: "至少需要 3 个顶点才能成面",
};

/** 保存到油田时使用的名称前缀 */
const FEATURE_PREFIX: Record<GeometryType, string> = {
  point: "油井",
  polyline: "集输管道",
  polygon: "开发区块",
};

/**
 * 面板状态。
 * 这些字段是绘制会话的「镜像」：会话内部变化 → onChange 回调 → 写回这里。
 * 会话本身不是响应式对象，所以不能直接绑定到模板。
 */
const state = reactive({
  mode: "point" as GeometryType,
  positions: [] as LngLat[],
  phase: "drawing" as SketchPhase,
  canUndo: false,
  basemap: "satellite" as BasemapKind,
});

/** 地图句柄，shallowRef 避免 Cesium 实例被深度代理 */
const map = shallowRef<MapHandle>();
/** 绘制会话不是响应式的，用普通变量持有即可 */
let sketch: SketchSession | undefined;
/** 已保存油田要素的只读参照层，方便在已有区块/井位旁边继续画 */
let savedRenderer: RenderHandle | undefined;

/** 已保存到油田的要素数量 */
const savedCount = computed(() => storedFeatures.value.length);

const modeHint = computed(() => MODE_HINT[state.mode]);

const phaseHint = computed(() =>
  state.mode === "point"
    ? "点击地图放置点位，拖动点位可调整位置；Ctrl+Z 撤销上一步。"
    : PHASE_HINT[state.phase]
);

/** 面自相交时 Cesium 的填充会出现空洞，这里提前提示（绘制会话内部也据此关闭填充） */
const selfIntersect = computed(
  () =>
    state.mode === "polygon" &&
    state.positions.length >= 4 &&
    hasSelfIntersection(state.positions)
);

const basemapLabel = computed(() =>
  state.basemap === "satellite" ? "切换矢量底图" : "切换卫星底图"
);

/** 面板展示的 JSON，直接复用渲染页同款 MapFeature 结构 */
const resultJson = computed(() => {
  if (!state.positions.length) {
    return "// 点击地图开始绘制";
  }
  return JSON.stringify(toFeature(state.mode, state.positions), null, 2);
});

/** 会话状态回调：同步到面板 */
const syncState = (positions: LngLat[], phase: SketchPhase) => {
  state.positions = positions;
  state.phase = phase;
  // canUndo 只能主动查询，会话变化时顺带刷新
  state.canUndo = sketch?.canUndo() ?? false;
};

/** 只读显示已保存的油田要素，作为继续绘制的位置参照 */
const syncSavedOverlay = () => {
  savedRenderer?.destroy();
  savedRenderer = undefined;
  if (
    !map.value ||
    map.value.viewer.isDestroyed() ||
    !storedFeatures.value.length
  ) {
    return;
  }
  savedRenderer = renderFeatures(map.value.viewer, storedFeatures.value);
};

/** 地图就绪：保存句柄并开启首次绘制会话 */
const handleReady = (handle: MapHandle) => {
  map.value = handle;
  restartSketch();
  syncSavedOverlay();

  // 有已保存的油田数据时先把镜头带过去，让新画的点线面和已有数据在同一片区域
  const savedPositions = storedFeatures.value.flatMap((item) => item.positions);
  if (savedPositions.length) {
    handle.flyTo(savedPositions);
  }
};

// 绘制页保存新要素或另一个标签页清空数据时，参照层跟着刷新
watch(storedFeatures, () => syncSavedOverlay(), { deep: true });

/**
 * 切换类型时重建绘制会话。
 * 必须销毁旧会话：否则两套事件同时注册，点击会被处理两次，
 * 而且旧会话的实体还留在地图上。
 */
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

/** 点击「完成绘制」：顶点不足时给出提示，不改变状态 */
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

/** 撤销：面板随会话状态一起刷新 */
const undo = () => {
  if (sketch?.undo()) {
    syncState(sketch.getPositions(), sketch.getPhase());
  }
};

/** 清空：会话会重绘空状态并回到绘制态 */
const clear = () => {
  sketch?.clear();
  syncState([], "drawing");
};

/** 切换底图 */
const toggleBasemap = () => {
  state.basemap = state.basemap === "satellite" ? "street" : "satellite";
  map.value?.setBasemap(state.basemap);
};

/** 复制结果 JSON。非安全上下文（http）下剪贴板可能不可用，需要降级提示 */
const copyResult = async () => {
  try {
    await navigator.clipboard.writeText(resultJson.value);
    ElMessage.success("已复制到剪贴板");
  } catch {
    ElMessage.warning("当前环境不支持自动复制，请手动选中文本");
  }
};

/** 把当前绘制结果追加到共享油田数据，并清空画布继续画下一个 */
const saveToField = () => {
  if (state.positions.length < MIN_POSITIONS[state.mode]) {
    return;
  }
  const sameType = storedFeatures.value.filter(
    (item) => item.type === state.mode
  ).length;
  const name = `${FEATURE_PREFIX[state.mode]} ${String(sameType + 1).padStart(
    2,
    "0"
  )}`;
  addFeature(toFeature(state.mode, state.positions, name));
  ElMessage.success(`已加入油田：${name}`);
  sketch?.clear();
  syncState([], "drawing");
};

/** 跳转到 GLB 油田仿真页 */
const openField = () => {
  void router.push("/GisStudio/glbPreview");
};

/** 清空全部已保存要素 */
const clearField = async () => {
  try {
    await ElMessageBox.confirm("清空已保存的全部油田要素？", "清空油田", {
      type: "warning",
      confirmButtonText: "清空",
      cancelButtonText: "取消",
    });
    clearFeatures();
    ElMessage.success("已清空油田数据");
  } catch {
    // 用户取消
  }
};

onBeforeUnmount(() => {
  // 先销毁绘制会话和参照层（注销事件、移除数据源），再由子组件销毁地图
  sketch?.destroy();
  sketch = undefined;
  savedRenderer?.destroy();
  savedRenderer = undefined;
  map.value = undefined;
});
</script>

<style lang="scss" scoped>
@use "@/components/GisStudio/styles/panel.scss";
</style>
