<!--
  仿真资产查看页。

  模型不是运行时拼的几何，而是 scripts/gen-wellhead-assembly.mjs 生成的 GLB：
  井口采油树 + 撬装底座 + 切开的地层岩芯，全部带 PBR 贴图（albedo / normal / ORM）。
  页面负责加载、取景、部件显隐和读数展示。
-->
<template>
  <div class="glb" :style="THEME">
    <div ref="host" class="glb-stage"></div>

    <aside class="glb-panel glb-left">
      <h2 class="glb-title">井口采油树</h2>
      <p class="glb-sub">
        仿真资产 · {{ formatBytes(model?.bytes ?? 0) }} ·
        {{ model?.imageCount ?? 0 }} 张贴图 · {{ model?.nodeCount ?? 0 }} 节点
      </p>

      <div class="glb-actions">
        <el-button size="small" @click="resetView">整体视角</el-button>
        <el-button size="small" type="primary" @click="focusEquipment"
          >聚焦井口</el-button
        >
      </div>
      <div class="glb-row glb-rotate">
        <span>自动旋转</span>
        <el-switch v-model="autoRotate" @change="applyAutoRotate" />
      </div>

      <h3 class="glb-group">井口装备（{{ equipment.length }}）</h3>
      <ul class="glb-items">
        <li v-for="item in equipment" :key="item.id">
          <button
            class="glb-item"
            :class="{ 'is-off': !item.visible }"
            @click="toggle(item)"
          >
            <i class="dot"></i>
            <span class="nm">{{ item.label }}</span>
            <span class="tag">件</span>
          </button>
        </li>
      </ul>

      <h3 class="glb-group">地层岩芯（{{ layers.length }}）</h3>
      <ul class="glb-items">
        <li v-for="layer in layers" :key="layer.id">
          <button
            class="glb-item"
            :class="{ 'is-off': !layer.visible }"
            @click="toggle(layer)"
          >
            <i class="sw" :style="{ background: layer.color }"></i>
            <span class="nm">{{ layer.lithology }}</span>
            <span class="tag">{{ layer.topDepth }}–{{ layer.bottomDepth }} m</span>
          </button>
        </li>
      </ul>
    </aside>

    <aside class="glb-panel glb-right">
      <h3 class="glb-group">资产信息</h3>
      <dl class="glb-kpi">
        <div>
          <dt>文件体积</dt>
          <dd>{{ formatBytes(model?.bytes ?? 0) }}</dd>
        </div>
        <div>
          <dt>解析耗时</dt>
          <dd>{{ (model?.loadMs ?? 0).toFixed(0) }} <i>ms</i></dd>
        </div>
        <div>
          <dt>三角面</dt>
          <dd>{{ (model?.triangles ?? 0).toLocaleString() }}</dd>
        </div>
        <div>
          <dt>绘制批次</dt>
          <dd>{{ stats.drawCalls }}</dd>
        </div>
        <div>
          <dt>贴图 / 帧率</dt>
          <dd>{{ stats.textures }} / {{ stats.fps.toFixed(0) }}<i> fps</i></dd>
        </div>
      </dl>

      <h3 class="glb-group">点选信息</h3>
      <div v-if="picked" class="glb-picked">
        <p class="glb-picked-title">{{ picked.title }}</p>
        <p class="glb-picked-sub">{{ picked.subtitle }}</p>
        <dl class="glb-kpi">
          <div v-for="row in picked.rows" :key="row.label">
            <dt>{{ row.label }}</dt>
            <dd>{{ row.value }}</dd>
          </div>
        </dl>
      </div>
      <p v-else class="glb-empty">点击岩层或设备查看读数</p>
    </aside>

    <footer class="glb-status">
      <span>拖动旋转 · 滚轮缩放 · 点击拾取</span>
      <span class="glb-tag">GLTFLoader · PBR · 环境反射 + ACES</span>
    </footer>

    <div v-if="error" class="glb-overlay">
      <p class="glb-overlay-title">模型加载失败</p>
      <p class="glb-overlay-text">{{ error }}</p>
    </div>
    <div v-else-if="!model" class="glb-overlay">
      <p class="glb-overlay-title">正在加载 GLB…</p>
      <p class="glb-overlay-text">{{ GLB_URL }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import {
  createViewer,
  type EquipmentInfo,
  type LayerInfo,
  type ModelInfo,
  type PickInfo,
  type Viewer,
  type ViewerStats,
} from "./gltf/core/viewer";

/** 页面配色集中在这里，模板和样式只引用变量 */
const THEME: Record<string, string> = {
  "--glb-canvas": "#E9EEF2",
  "--glb-ink": "#22303B",
  "--glb-ink-soft": "#63768A",
  "--glb-hairline": "#CFD8E0",
  "--glb-panel": "rgba(255, 255, 255, 0.9)",
  "--glb-accent": "#2B7FD4",
  "--glb-select": "#D4582B",
};

/** public/models 下的静态资源；base 是相对路径，用 document.baseURI 拼才对打包后依然有效 */
const GLB_URL = new URL("models/wellhead-assembly.glb", document.baseURI).href;

const host = ref<HTMLElement>();
// 查看器是普通对象，塞进 ref 会让 Vue 深度遍历整棵场景图
let viewer: Viewer | null = null;

const model = ref<ModelInfo | null>(null);
const layers = ref<LayerInfo[]>([]);
const equipment = ref<EquipmentInfo[]>([]);
const error = ref("");
const picked = ref<PickInfo | null>(null);
const autoRotate = ref(false);
const stats = ref<ViewerStats>({ fps: 0, drawCalls: 0, triangles: 0, textures: 0 });

let statsTimer = 0;

const formatBytes = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(2)} MB`
    : `${(bytes / 1024).toFixed(1)} KB`;

const applyAutoRotate = () => viewer?.setAutoRotate(autoRotate.value);
const resetView = () => viewer?.resetView();
const focusEquipment = () => viewer?.focusEquipment();

const toggle = (item: LayerInfo | EquipmentInfo) => {
  item.visible = !item.visible;
  viewer?.setVisible(item.id, item.visible);
};

onMounted(async () => {
  viewer = createViewer(host.value!);
  viewer.onPick((info) => (picked.value = info));

  try {
    const info = await viewer.load(GLB_URL);
    model.value = info;
    // 面板要能就地改显隐，复制一份再交给响应式
    layers.value = info.layers.map((layer) => ({ ...layer }));
    equipment.value = info.equipment.map((item) => ({ ...item }));
  } catch (reason) {
    error.value = String((reason as Error)?.message ?? reason);
  }

  statsTimer = window.setInterval(() => {
    if (viewer) stats.value = viewer.stats();
  }, 500);
});

onBeforeUnmount(() => {
  window.clearInterval(statsTimer);
  viewer?.dispose();
  viewer = null;
});
</script>

<style lang="scss" scoped>
.glb {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--glb-canvas);
  color: var(--glb-ink);
  font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
}

.glb-stage {
  position: absolute;
  inset: 0;
}

.glb-panel {
  position: absolute;
  padding: 12px 14px;
  background: var(--glb-panel);
  border: 1px solid var(--glb-hairline);
  border-radius: 2px;
  backdrop-filter: blur(12px);
  box-shadow: 0 10px 30px rgba(20, 40, 60, 0.1);
}

.glb-left {
  top: 16px;
  left: 16px;
  width: 268px;
  max-height: calc(100% - 60px);
  overflow-y: auto;
  scrollbar-width: thin;
}

.glb-right {
  top: 16px;
  right: 16px;
  width: 236px;
}

.glb-title {
  margin: 0;
  font: 600 17px/1.2 Bahnschrift, "DIN Alternate", sans-serif;
  letter-spacing: 0.04em;
}

.glb-sub {
  margin: 4px 0 10px;
  font-size: 11px;
  color: var(--glb-ink-soft);
}

.glb-actions {
  display: flex;
  gap: 8px;
  margin-bottom: 6px;

  :deep(.el-button) {
    flex: 1;
  }
}

.glb-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 0;
  font-size: 12px;
  color: var(--glb-ink-soft);
}

.glb-rotate {
  margin-top: 4px;
}

.glb-group {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px 0 6px;
  padding-left: 8px;
  border-left: 3px solid var(--glb-accent);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.glb-items {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.glb-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 3px 6px;
  font: 400 12px/1.5 inherit;
  color: var(--glb-ink);
  text-align: left;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 2px;
  cursor: pointer;

  .sw {
    flex: none;
    width: 12px;
    height: 12px;
    border-radius: 2px;
  }

  .dot {
    flex: none;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--glb-accent);
  }

  .nm {
    flex: 1;
    white-space: nowrap;
  }

  .tag {
    font: 500 11px/1 Bahnschrift, sans-serif;
    color: var(--glb-ink-soft);
    font-variant-numeric: tabular-nums;
  }

  &:hover {
    border-color: var(--glb-accent);
  }

  &.is-off {
    opacity: 0.4;
  }
}

.glb-kpi {
  display: grid;
  gap: 2px;
  margin: 0;

  > div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: 2px 0;
  }

  dt {
    font-size: 11px;
    color: var(--glb-ink-soft);
  }

  dd {
    margin: 0;
    font: 500 13px/1.2 Bahnschrift, "DIN Alternate", sans-serif;
    font-variant-numeric: tabular-nums;

    i {
      font-size: 10px;
      font-style: normal;
      color: var(--glb-ink-soft);
    }
  }
}

.glb-picked-title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--glb-select);
}

.glb-picked-sub {
  margin: 2px 0 6px;
  font-size: 11px;
  color: var(--glb-ink-soft);
}

.glb-empty {
  margin: 0;
  font-size: 11px;
  color: var(--glb-ink-soft);
}

.glb-status {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  gap: 16px;
  align-items: center;
  height: 28px;
  padding: 0 16px;
  font-size: 11px;
  color: var(--glb-ink-soft);
  background: var(--glb-panel);
  border-top: 1px solid var(--glb-hairline);
}

.glb-tag {
  margin-left: auto;
  color: var(--glb-accent);
}

.glb-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--glb-canvas) 82%, transparent);
  pointer-events: none;
}

.glb-overlay-title {
  margin: 0;
  font: 600 15px/1.3 Bahnschrift, "DIN Alternate", sans-serif;
  color: var(--glb-ink);
}

.glb-overlay-text {
  max-width: 640px;
  margin: 0;
  font-size: 11px;
  color: var(--glb-ink-soft);
  word-break: break-all;
}
</style>
