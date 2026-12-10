<template>
  <div class="ws" :style="cssVars()">
    <div class="ws-stage" ref="host"></div>

    <aside class="ws-panel">
      <h2 class="ws-title">井筒 · 采油树</h2>
      <p class="ws-sub">{{ WELL_NAME }} · 完钻 {{ WELL_DEPTH }} m · 剖切展示</p>

      <h3 class="ws-group">视角</h3>
      <div class="ws-views">
        <el-button size="small" @click="viewAll">全井</el-button>
        <el-button size="small" @click="viewTree">采油树</el-button>
        <el-button size="small" @click="viewCasing">井身结构</el-button>
        <el-button size="small" @click="viewReservoir">储层段</el-button>
      </div>

      <h3 class="ws-group">显示</h3>
      <div class="ws-row">
        <span>地层剖面</span>
        <el-switch v-model="showFormation" size="small" @change="onFormation" />
      </div>
      <div class="ws-row">
        <span>套管程序</span>
        <el-switch v-model="showCasing" size="small" @change="onCasing" />
      </div>
      <div class="ws-row">
        <span>水泥环</span>
        <el-switch v-model="showCement" size="small" @change="onCement" />
      </div>
      <div class="ws-row">
        <span>生产油管</span>
        <el-switch v-model="showTubing" size="small" @change="onTubing" />
      </div>
      <div class="ws-row">
        <span>采油树</span>
        <el-switch v-model="showTree" size="small" @change="onTree" />
      </div>
      <div class="ws-row">
        <span>部件标注</span>
        <el-switch v-model="showLabels" size="small" @change="onLabels" />
      </div>

      <h3 class="ws-group">井身结构</h3>
      <ul class="ws-structure">
        <li v-for="item in CASINGS" :key="item.key">
          <i :style="{ background: item.color }"></i>
          <span>{{ item.name }}</span>
          <em>{{ item.size }} · {{ item.shoeDepth }} m</em>
        </li>
      </ul>

      <p class="ws-note">地层从三面裹住井筒，正前方开窄槽露出套管层次。</p>
    </aside>

    <footer class="ws-status">
      <span>拖动旋转 · 滚轮缩放</span>
      <span class="ws-metrics"
        >{{ metrics.fps.toFixed(0) }} fps · {{ metrics.drawCalls }} draw</span
      >
      <span class="ws-tag">程序化生成 · 零外部资源</span>
    </footer>
  </div>
</template>

<script lang="ts">
export default { name: "ThreeWellsim" };
</script>
<script lang="ts" setup>
import * as THREE from "three";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { createStage, type Stage } from "./wellsim/core/stage";
import { CASINGS, cssVars, WELL_DEPTH, WELL_NAME } from "./wellsim/core/tokens";
import { createFlow, type FlowParts } from "./wellsim/scene/flow";
import { createFormation, type Formation } from "./wellsim/scene/formation";
import { createTree, type TreeParts } from "./wellsim/scene/tree";
import { createWell, type WellParts } from "./wellsim/scene/well";

const host = ref<HTMLElement>();
// 引擎对象用普通引用持有，避免 Vue 深度遍历整个场景图
let stage: Stage | null = null;
let formation: Formation | null = null;
let well: WellParts | null = null;
let tree: TreeParts | null = null;
let flow: FlowParts | null = null;
let frameOff: (() => void) | null = null;
let metricsTimer = 0;

const showFormation = ref(true);
const showCasing = ref(true);
const showCement = ref(true);
const showTubing = ref(true);
const showTree = ref(true);
const showLabels = ref(true);
const metrics = ref({ fps: 0, drawCalls: 0 });

const onFormation = () => {
  formation?.setVisible(showFormation.value);
  stage?.invalidate();
  layoutLabels();
};
const onCasing = () => {
  well?.setCasingVisible(showCasing.value);
  stage?.invalidate();
  layoutLabels();
};
const onCement = () => {
  well?.setCementVisible(showCement.value);
  stage?.invalidate();
  layoutLabels();
};
const onTubing = () => {
  well?.setTubingVisible(showTubing.value);
  stage?.invalidate();
  layoutLabels();
};
const onTree = () => {
  tree?.setVisible(showTree.value);
  stage?.invalidate();
  layoutLabels();
};
const onLabels = () => {
  formation?.setLabelsVisible(showLabels.value);
  well?.setLabelsVisible(showLabels.value);
  tree?.setLabelsVisible(showLabels.value);
  stage?.invalidate();
  layoutLabels();
};

const viewAll = () =>
  stage?.flyTo(new THREE.Vector3(60, 54, 118), new THREE.Vector3(0, -38, -5));
const viewTree = () =>
  stage?.flyTo(new THREE.Vector3(26, 22, 46), new THREE.Vector3(0, 8, -5));
const viewCasing = () =>
  stage?.flyTo(new THREE.Vector3(38, -18, 74), new THREE.Vector3(0, -46, -5));
const viewReservoir = () =>
  stage?.flyTo(new THREE.Vector3(30, -70, 52), new THREE.Vector3(0, -88, -5));

const allLabels = () =>
  [
    ...(formation?.labels ?? []),
    ...(well?.labels ?? []),
    ...(tree?.labels ?? []),
  ] as THREE.Object3D[];

const labelScratch = new THREE.Vector3();
/** 层名、套管、阀门标注同屏会撞在一起，按屏幕距离逐个隐藏，先到先得 */
const layoutLabels = () => {
  if (!stage) return;
  const current = stage;
  const width = current.renderer.domElement.clientWidth;
  const height = current.renderer.domElement.clientHeight;
  current.camera.updateMatrixWorld();
  const viewDistance = current.camera.position.distanceTo(current.controls.target);
  const kept: { x: number; y: number }[] = [];
  allLabels().forEach((label) => {
    const element = (label as unknown as { element: HTMLElement }).element;
    if (!label.visible || !showLabels.value) {
      element.style.visibility = "hidden";
      return;
    }
    label.getWorldPosition(labelScratch);
    // 全井视角下采油树只有指甲盖大，树上的标注一律让位，拉近再显示
    if (viewDistance > 95 && labelScratch.y > 2.5) {
      element.style.visibility = "hidden";
      return;
    }
    labelScratch.project(current.camera);
    const x = ((labelScratch.x + 1) / 2) * width;
    const y = ((1 - labelScratch.y) / 2) * height;
    const narrow = width < 1100 ? 64 : 96;
    if (
      labelScratch.z > 1 ||
      kept.some(
        (used) => Math.abs(used.x - x) < narrow && Math.abs(used.y - y) < 16
      )
    ) {
      element.style.visibility = "hidden";
      return;
    }
    kept.push({ x, y });
    element.style.visibility = "visible";
  });
};

onMounted(() => {
  const element = host.value!;
  stage = createStage(element);
  formation = createFormation();
  well = createWell();
  tree = createTree();
  flow = createFlow();

  stage.scene.add(formation.group, well.group, tree.group, flow.mesh);
  tree.setGauges(8.6, 2.7);

  frameOff = stage.onFrame((dt) => {
    flow?.update(dt, 68, true);
    stage?.invalidate();
  });

  stage.controls.addEventListener("change", layoutLabels);
  layoutLabels();

  metricsTimer = window.setInterval(() => {
    if (!stage) return;
    const stats = stage.stats();
    metrics.value = { fps: stats.fps, drawCalls: stats.drawCalls };
  }, 500);
});

onBeforeUnmount(() => {
  window.clearInterval(metricsTimer);
  if (stage) {
    stage.controls.removeEventListener("change", layoutLabels);
  }
  frameOff?.();
  frameOff = null;
  stage?.dispose();
  stage = null;
  formation = null;
  well = null;
  tree = null;
  flow = null;
});
</script>

<style lang="scss" scoped>
.ws {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--ws-canvas);
  color: var(--ws-ink);
  font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
}

.ws-stage {
  position: absolute;
  inset: 0;
}

.ws-panel {
  position: absolute;
  top: 16px;
  left: 16px;
  width: 244px;
  padding: 12px 14px;
  background: var(--ws-panel);
  border: 1px solid var(--ws-hairline);
  border-radius: 2px;
  backdrop-filter: blur(10px);
  box-shadow: 0 10px 26px rgba(20, 40, 60, 0.08);
}

.ws-title {
  margin: 0;
  font: 600 17px/1.2 Bahnschrift, "DIN Alternate", sans-serif;
  letter-spacing: 0.04em;
}

.ws-sub {
  margin: 4px 0 12px;
  font-size: 11px;
  color: var(--ws-ink-soft);
}

.ws-group {
  margin: 10px 0 6px;
  padding-left: 8px;
  border-left: 3px solid var(--ws-accent);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.ws-views {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;

  :deep(.el-button) {
    margin: 0;
    width: 100%;
  }
}

.ws-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 0;
  font-size: 12px;
  color: var(--ws-ink-soft);
}

.ws-structure {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 11px;

  li {
    display: flex;
    align-items: center;
    gap: 7px;
  }

  i {
    width: 10px;
    height: 10px;
    border-radius: 2px;
    flex: none;
  }

  span {
    flex: 1;
    white-space: nowrap;
  }

  em {
    font-style: normal;
    color: var(--ws-ink-soft);
    font-variant-numeric: tabular-nums;
  }
}

.ws-note {
  margin: 12px 0 0;
  padding-top: 8px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--ws-ink-soft);
  border-top: 1px solid var(--ws-hairline);
}

.ws-status {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  gap: 16px;
  align-items: center;
  height: 28px;
  padding: 0 16px;
  font-size: 11px;
  color: var(--ws-ink-soft);
  background: var(--ws-panel);
  border-top: 1px solid var(--ws-hairline);
  font-variant-numeric: tabular-nums;
}

.ws-metrics {
  margin-left: auto;
}

.ws-tag {
  color: var(--ws-accent);
}

@media (max-width: 1280px) {
  .ws-panel {
    width: 216px;
  }
}
</style>
