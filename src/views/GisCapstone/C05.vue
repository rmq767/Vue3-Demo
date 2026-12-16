<!-- prettier-ignore -->
/**
 * GisCapstone · 阶段 5：性能与规模化（模板，由你来补核心函数）
 *
 * ============ 这一阶段在干什么（人话版） ============
 * 数据一多，页面就开始卡。本页用真实 Cesium.Viewer 对比两种点渲染方式：
 *   - Entity：每个点一条 Entity，写法直观，但几千个点后 CPU 更新开销明显；
 *   - PointPrimitiveCollection：底层批量点图元，draw call 与更新开销低得多（你来实现）。
 *
 * 同时用真实 rAF 帧间隔采样验证：
 *   - 分块（splitIntoChunks）：大批量数据的分批处理；
 *   - LOD（assignLodLevel）：按距离分 0 / 1 / 2 级，决定点的大小与颜色；
 *   - 帧耗时统计（summarizeFrameTimes）：用 avg / p95 / max 说话，不靠感觉。
 *
 * ============ 已给出（不用改） ============
 *   - 页面布局与样式、真实 Cesium 视口（requestRenderMode=false，持续渲染测帧）
 *   - Entity 渲染模式 renderPointsWithEntities、经纬度映射 normalizedToLonLat
 *   - rAF 帧间隔采样与指标面板
 *   - shared/performance.ts 里的 mulberry32 / generatePoints / sampleFrameTimes
 *
 * ============ 你要补（3 个纯函数 + 1 个 Cesium 接入函数） ============
 *   核心 5-1：splitIntoChunks        按固定大小分块             shared/performance.ts
 *   核心 5-2：assignLodLevel         按距离分 0 / 1 / 2 级 LOD    shared/performance.ts
 *   核心 5-3：summarizeFrameTimes    从样本算 avg / p95 / max    shared/performance.ts
 *   核心 5-4：renderPointsWithPrimitives  用 Cesium.PointPrimitiveCollection 批量渲染
 *                                                               shared/performanceCesium.ts
 *
 * ============ 验收 ============
 *   1. 纯函数验收：把 shared/performance.test.ts 的 describe.skip 改成 describe，运行：
 *        npx vitest run src/views/GisCapstone/shared/performance.test.ts
 *   2. 页面验收：
 *      - Entity 模式下切换 300 / 1500 / 3000 点，能看到真实帧耗时变化；
 *      - 实现 renderPointsWithPrimitives 后切到 PointPrimitiveCollection，点云按 LOD 着色；
 *      - 调小 nearThreshold，蓝色（LOD0）点变少、金色 / 暗色点变多；
 *      - 分块数 = ceil(点数 / chunkSize)；平均值 / P95 / 最大值 / FPS 都有合理数值。
 */
<template>
  <div class="cs-page c05">
    <header class="cs-topbar">
      <a
        class="cs-brand"
        href="#/GisCapstone"
        @click.prevent="go('/GisCapstone')"
      >
        <i />
        GisCapstone
      </a>
      <div class="cs-crumb">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <span>/</span>
        <span>阶段 5 · 性能与规模化</span>
      </div>
      <nav class="cs-nav">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <button type="button" @click="go('/GisCapstone/C04')">
          阶段 4 · 空间分析
        </button>
        <button type="button" class="is-active">阶段 5 · 性能规模化</button>
      </nav>
    </header>

    <main class="c05-main">
      <section class="c05-head">
        <div>
          <span class="c05-kicker">STAGE 05 · 模板</span>
          <h1>性能与规模化</h1>
          <p>
            在真实 Cesium 地球上对比 Entity 与 PointPrimitiveCollection
            两种点渲染方式， 用真实 rAF
            帧间隔做性能验收；分块、LOD、帧统计由你的函数计算。
          </p>
        </div>
        <div class="c05-head-tags">
          <span class="cs-tag is-warning">模板待实现</span>
          <span class="cs-tag is-primary">Cesium.Viewer</span>
          <span class="cs-tag">Entity vs PointPrimitive</span>
          <span class="cs-tag">P95 帧耗时</span>
        </div>
      </section>

      <div class="c05-grid">
        <!-- 左列：真实 Cesium 性能视口 -->
        <div class="c05-col">
          <section class="cs-card c05-card">
            <div class="cs-section-head">
              <div>
                <h2>Cesium 点云性能视口</h2>
                <p>
                  同一批合成点集，两种渲染方式；帧耗时由浏览器 rAF 真实采样。
                </p>
              </div>
              <em>核心 5-2 / 5-4</em>
            </div>

            <div class="c05-controls">
              <div class="c05-seg">
                <button
                  v-for="n in COUNT_OPTIONS"
                  :key="n"
                  type="button"
                  :class="{ 'is-active': count === n }"
                  @click="count = n"
                >
                  {{ n }} 点
                </button>
              </div>
              <div class="c05-seg">
                <button
                  type="button"
                  :class="{ 'is-active': mode === 'entity' }"
                  @click="mode = 'entity'"
                >
                  Entity
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': mode === 'primitive' }"
                  @click="mode = 'primitive'"
                >
                  PointPrimitiveCollection
                </button>
              </div>
            </div>

            <div class="c05-controls c05-controls-second">
              <label>
                chunkSize
                <input
                  v-model.number="chunkSize"
                  type="number"
                  min="10"
                  max="5000"
                  step="10"
                />
              </label>
              <label>
                近阈值
                <input
                  v-model.number="nearThreshold"
                  type="number"
                  min="0.05"
                  max="0.35"
                  step="0.01"
                />
              </label>
              <label>
                远阈值
                <input
                  v-model.number="farThreshold"
                  type="number"
                  min="0.15"
                  max="0.55"
                  step="0.01"
                />
              </label>
              <span class="c05-sampling" :class="{ 'is-on': sampling }">
                {{ sampling ? "帧采样中…" : "采样完成" }}
              </span>
            </div>

            <div class="c05-stage-wrap">
              <div ref="viewerHostRef" class="c05-cesium-host" />
              <span class="c05-stage-tag"
                >Cesium.Viewer · requestRenderMode=false（持续渲染测帧）</span
              >
              <span class="c05-stage-mode">{{
                mode === "entity" ? "Entity 模式" : "PointPrimitive 模式"
              }}</span>
            </div>

            <p
              class="c05-scene-status"
              :class="{ 'is-warn': sceneStatus.includes('待实现') }"
            >
              {{ sceneStatus }}
            </p>

            <div class="c05-legend">
              <span><i style="background: #5fa8c9" />LOD0 近（≤ 近阈值）</span>
              <span><i style="background: #d6a24c" />LOD1 中（≤ 远阈值）</span>
              <span><i style="background: #4a6270" />LOD2 远</span>
              <span class="c05-legend-note"
                >Entity 模式统一蓝色，LOD 着色只在 PointPrimitive 模式生效</span
              >
            </div>
          </section>
        </div>

        <!-- 右列：真实性能指标 + 技术要点 + 核心函数 -->
        <div class="c05-col">
          <section class="cs-card c05-card">
            <div class="cs-section-head">
              <div>
                <h2>真实帧耗时指标</h2>
                <p>
                  样本来自浏览器 rAF 帧间隔（连续采样 36 帧），统计口径由你的
                  summarizeFrameTimes 实现。
                </p>
              </div>
              <em>核心 5-1 / 5-3</em>
            </div>

            <div class="c05-stats">
              <div>
                <span>平均帧间隔 avg</span>
                <strong>{{ stats.avg.toFixed(2) }}<small> ms</small></strong>
              </div>
              <div>
                <span>P95 帧间隔</span>
                <strong>{{ stats.p95.toFixed(2) }}<small> ms</small></strong>
              </div>
              <div>
                <span>最大帧间隔 max</span>
                <strong>{{ stats.max.toFixed(2) }}<small> ms</small></strong>
              </div>
            </div>

            <div class="c05-meta-grid">
              <div>
                <span>估算 FPS</span>
                <strong>{{ fpsText }}</strong>
              </div>
              <div>
                <span>样本数量</span>
                <strong>{{ stats.samples }}</strong>
              </div>
              <div>
                <span>分块数</span>
                <strong>{{ chunkCount }}</strong>
              </div>
              <div>
                <span>每块最多</span>
                <strong>{{ maxChunkLength }}</strong>
              </div>
            </div>

            <div class="c05-lod-row">
              <div>
                <span class="is-near">LOD0 近</span>
                <strong>{{ lodCounts[0] }}</strong>
              </div>
              <div>
                <span class="is-mid">LOD1 中</span>
                <strong>{{ lodCounts[1] }}</strong>
              </div>
              <div>
                <span class="is-far">LOD2 远</span>
                <strong>{{ lodCounts[2] }}</strong>
              </div>
            </div>

            <p class="c05-meta-note">
              说明：浏览器后台标签页会暂停 rAF，测量时请保持页面在前台；FPS
              还受显示器刷新率上限约束（常见 60Hz）。
            </p>
          </section>

          <section class="cs-card c05-card">
            <div class="cs-section-head">
              <div>
                <h2>引擎层规模化手段</h2>
                <p>规模化不是“调个参数”，而是几类手段配合使用。</p>
              </div>
            </div>
            <ul class="c05-notes">
              <li>
                <strong>Cesium：Entity → Primitive</strong>
                <span
                  >大量静态点用 <code>PointPrimitiveCollection</code>；大量面 /
                  模型用 <code>Primitive</code> 合批或 3D Tiles。</span
                >
              </li>
              <li>
                <strong>Three：InstancedMesh</strong>
                <span
                  >局部 Three 场景里同构物体用
                  <code>InstancedMesh</code>，每个实例可带位置 / 颜色 /
                  缩放属性。</span
                >
              </li>
              <li>
                <strong>LOD + 视锥裁剪</strong>
                <span
                  >远处的物体降级成更小的点 /
                  低模，视锥外直接不画；阈值要按场景尺度标定。</span
                >
              </li>
              <li>
                <strong>重计算交给 Web Worker</strong>
                <span
                  >GeoJSON 解析、索引构建、坐标转换放
                  Worker，主线程只做渲染，避免长任务卡顿。</span
                >
              </li>
              <li>
                <strong>用 P95 而不是只看平均值</strong>
                <span
                  >偶尔一次 100ms
                  的长帧，用户感受就是“卡了一下”；统计口径里要包含 p95 /
                  max。</span
                >
              </li>
            </ul>
          </section>

          <section class="cs-card c05-card">
            <div class="cs-section-head">
              <div>
                <h2>你要补的核心函数</h2>
                <p>
                  前 3 个在 shared/performance.ts（可单测），第 4 个在
                  shared/performanceCesium.ts（浏览器实测）。
                </p>
              </div>
              <em>4 个</em>
            </div>
            <ul class="c05-todos">
              <li>
                <code>splitIntoChunks(items, chunkSize)</code
                ><span>按大小分块</span>
              </li>
              <li>
                <code>assignLodLevel(distance, near, far)</code
                ><span>距离 → LOD 级别</span>
              </li>
              <li>
                <code>summarizeFrameTimes(samples)</code
                ><span>avg / p95 / max</span>
              </li>
              <li>
                <code>renderPointsWithPrimitives(viewer, ...)</code
                ><span>Cesium 批量点渲染</span>
              </li>
            </ul>
            <p class="c05-test-cmd">
              单测：<code
                >npx vitest run
                src/views/GisCapstone/shared/performance.test.ts</code
              ><br />
              引擎验收：PointPrimitive 模式正常出点并按 LOD 着色，与 Entity
              模式对比帧耗时。
            </p>
          </section>
        </div>
      </div>
    </main>

    <footer class="c05-footer">
      <span>GisCapstone · 阶段 5 / 7</span>
      <span>示例数据仅用于验证技术链路</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRouter } from "vue-router";
import type * as Cesium from "cesium";
import { useCesiumViewer } from "@/hooks/gis/useCesiumViewer";
import {
  assignLodLevel,
  generatePoints,
  sampleFrameTimes,
  splitIntoChunks,
  summarizeFrameTimes,
} from "./shared/performance";
import {
  renderPointsWithEntities,
  renderPointsWithPrimitives,
} from "./shared/performanceCesium";

const router = useRouter();

const COUNT_OPTIONS = [3000, 15000, 30000];

const count = ref(3000);
const mode = ref<"entity" | "primitive">("entity");
const chunkSize = ref(200);
const nearThreshold = ref(0.18);
const farThreshold = ref(0.35);

/** 已给出的确定性合成点集（固定 seed，每次刷新点位置一致） */
const points = computed(() => generatePoints(count.value));

/** 核心 5-1：分块；chunkSize 非法时捕获异常，页面照常显示 */
const chunks = computed(() => {
  try {
    return splitIntoChunks(points.value, chunkSize.value);
  } catch {
    return [];
  }
});
const chunkCount = computed(() => chunks.value.length);
const maxChunkLength = computed(() =>
  chunks.value.reduce((max, chunk) => Math.max(max, chunk.length), 0),
);

/** 核心 5-2：按到中心点的距离统计三种 LOD 级别的点数 */
const lodCounts = computed<[number, number, number]>(() => {
  const counts: [number, number, number] = [0, 0, 0];
  for (const p of points.value) {
    const distance = Math.hypot(p.x - 0.5, p.y - 0.5);
    const level = assignLodLevel(
      distance,
      nearThreshold.value,
      farThreshold.value,
    );
    counts[level] += 1;
  }
  return counts;
});

/* —— 已给出：真实 Cesium 视口（requestRenderMode=false 持续渲染，用于真实帧采样） —— */
const viewerHostRef = ref<HTMLDivElement>();
const viewerCtx = useCesiumViewer(viewerHostRef, {
  basemap: "none",
  baseColor: "#08141b",
  // 关闭按需渲染：Cesium 每帧都渲染，我们才能通过 rAF 量到真实渲染开销
  requestRender: false,
  view: { lon: 103.9, lat: 31.05, height: 56000, pitch: -82 },
});

let primitiveCollection: Cesium.PointPrimitiveCollection | null = null;
const sceneStatus = ref("正在初始化 Cesium 场景…");

/* —— 已给出：rAF 真实帧间隔采样 —— */
const frameSamples = ref<number[]>([]);
const sampling = ref(false);
let rafId = 0;

function startSampling(): void {
  cancelAnimationFrame(rafId);
  frameSamples.value = [];
  sampling.value = true;
  let last = 0;
  let collected = 0;
  const tick = (now: number) => {
    if (last > 0) {
      const delta = now - last;
      if (delta > 0) {
        frameSamples.value.push(delta);
        collected += 1;
      }
    }
    last = now;
    if (collected >= 36) {
      sampling.value = false;
      return;
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

/** 核心 5-3：把真实帧间隔样本交给你的统计函数 */
const stats = computed(() => summarizeFrameTimes(frameSamples.value));
const fpsText = computed(() =>
  stats.value.avg > 0 ? (1000 / stats.value.avg).toFixed(1) : "—",
);

/**
 * 已给出：按当前模式重建 Cesium 场景
 *   - Entity 模式：调用已给出的 renderPointsWithEntities；
 *   - PointPrimitive 模式：调用你的 renderPointsWithPrimitives（未实现会返回 null）。
 */
function rebuildScene(): void {
  const ctx = viewerCtx.value;
  if (!ctx) return;
  const viewer = ctx.viewer;

  // 清理旧内容，避免叠加残留
  viewer.entities.removeAll();
  if (primitiveCollection) {
    viewer.scene.primitives.remove(primitiveCollection);
    primitiveCollection = null;
  }

  if (mode.value === "entity") {
    const n = renderPointsWithEntities(viewer, points.value);
    sceneStatus.value = `Entity 模式：${n} 个点 = ${n} 个 Entity（CPU 逐实体更新，量大时更慢）`;
  } else {
    const collection = renderPointsWithPrimitives(
      viewer,
      points.value,
      nearThreshold.value,
      farThreshold.value,
    );
    if (collection) {
      primitiveCollection = collection;
      sceneStatus.value = `PointPrimitiveCollection 模式：${collection.length} 个点，由你的 renderPointsWithPrimitives 创建`;
    } else {
      sceneStatus.value =
        "PointPrimitiveCollection 模式待实现：请补 performanceCesium.ts 的 renderPointsWithPrimitives（现在返回 null）";
    }
  }

  viewer.scene.requestRender();
  // 场景重建后重新采样 36 帧真实帧间隔
  startSampling();
}

watch([viewerCtx, points, mode, nearThreshold, farThreshold], () =>
  rebuildScene(),
);

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId);
  primitiveCollection = null;
});

function go(path: string): void {
  router.push(path);
}
</script>

<style lang="scss" src="./shared/capstone.scss"></style>

<style scoped lang="scss">
.c05-main {
  max-width: 1240px;
  margin: 0 auto;
  padding: 26px 28px 40px;
}

.c05-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 22px;

  h1 {
    margin: 6px 0 0;
    font-size: 28px;
    font-weight: 600;
  }

  p {
    max-width: 760px;
    margin: 8px 0 0;
    font-size: 12px;
    line-height: 1.8;
    color: var(--text-2);
  }
}

.c05-kicker {
  display: inline-block;
  padding: 4px 9px;
  border-radius: 4px;
  background: rgba(11, 110, 153, 0.1);
  border: 1px solid rgba(11, 110, 153, 0.24);
  color: var(--primary);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.c05-head-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.c05-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 16px;
  align-items: start;
}

.c05-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.c05-card {
  padding: 20px;

  .cs-section-head {
    margin-bottom: 14px;

    h2 {
      font-size: 15px;
    }

    p {
      font-size: 11px;
    }
  }
}

.c05-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 10px;
  margin-bottom: 10px;

  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 10px;
    color: var(--muted);
  }

  input {
    width: 90px;
    height: 30px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    font-size: 11px;
    outline: none;
    font-variant-numeric: tabular-nums;

    &:focus {
      border-color: var(--primary);
    }
  }
}

.c05-controls-second {
  margin-bottom: 12px;
}

.c05-seg {
  display: inline-flex;
  border-radius: 6px;
  border: 1px solid var(--border);
  overflow: hidden;

  button {
    height: 30px;
    padding: 0 11px;
    border: none;
    border-right: 1px solid var(--border);
    background: var(--surface);
    color: var(--text-2);
    font-size: 11px;
    cursor: pointer;

    &:last-child {
      border-right: none;
    }

    &.is-active {
      background: rgba(11, 110, 153, 0.12);
      color: var(--primary);
      font-weight: 600;
    }
  }
}

.c05-sampling {
  margin-left: auto;
  padding: 4px 8px;
  border-radius: 4px;
  border: 1px solid var(--border);
  background: var(--surface-alt);
  font-size: 10px;
  color: var(--muted);

  &.is-on {
    border-color: rgba(11, 110, 153, 0.35);
    color: var(--primary);
  }
}

.c05-stage-wrap {
  position: relative;
  height: 430px;
  border-radius: 8px;
  border: 1px solid #263a45;
  overflow: hidden;
  background: #08141b;
}

.c05-cesium-host {
  position: absolute;
  inset: 0;
}

.c05-cesium-host :deep(.cesium-viewer-bottom) {
  display: none;
}

.c05-stage-tag,
.c05-stage-mode {
  position: absolute;
  z-index: 2;
  padding: 3px 8px;
  border-radius: 4px;
  background: rgba(10, 26, 34, 0.82);
  border: 1px solid rgba(95, 168, 201, 0.32);
  color: #8fd0ec;
  font-size: 10px;
  pointer-events: none;
}

.c05-stage-tag {
  left: 10px;
  top: 10px;
}

.c05-stage-mode {
  right: 10px;
  top: 10px;
  color: #a7b7c0;
}

.c05-scene-status {
  margin: 10px 0 0;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid rgba(46, 125, 50, 0.28);
  background: rgba(46, 125, 50, 0.05);
  font-size: 10px;
  line-height: 1.6;
  color: var(--success);

  &.is-warn {
    border-color: rgba(169, 101, 0, 0.4);
    border-style: dashed;
    background: rgba(169, 101, 0, 0.05);
    color: var(--warning);
  }
}

.c05-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 10px;
  font-size: 10px;
  color: var(--text-2);

  span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  i {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 2px;
  }

  .c05-legend-note {
    color: var(--muted);
  }
}

.c05-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 8px;

  div {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 9px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface-alt);
  }

  span {
    font-size: 9px;
    color: var(--muted);
  }

  strong {
    font-size: 20px;
    font-weight: 600;
    line-height: 1.1;
    color: var(--primary);
    font-variant-numeric: tabular-nums;

    small {
      font-size: 10px;
      font-weight: 400;
      color: var(--muted);
    }
  }
}

.c05-meta-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 8px;

  div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 7px 9px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
  }

  span {
    font-size: 9px;
    color: var(--muted);
  }

  strong {
    font-size: 13px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

.c05-lod-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;

  div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 7px 9px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
  }

  span {
    font-size: 9px;
    color: var(--text-2);

    &.is-near {
      color: #2f7f9c;
    }

    &.is-mid {
      color: var(--warning);
    }

    &.is-far {
      color: var(--muted);
    }
  }

  strong {
    font-size: 13px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

.c05-meta-note {
  margin: 10px 0 0;
  font-size: 10px;
  line-height: 1.6;
  color: var(--muted);
}

.c05-notes {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 9px 11px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
  }

  strong {
    font-size: 11px;
    font-weight: 600;
  }

  span {
    font-size: 10px;
    line-height: 1.7;
    color: var(--text-2);
  }

  code {
    font-size: 10px;
    color: var(--primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
}

.c05-todos {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 0 12px;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    padding: 7px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
  }

  code {
    font-size: 10px;
    color: var(--primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  span {
    font-size: 10px;
    color: var(--text-2);
    white-space: nowrap;
  }
}

.c05-test-cmd {
  margin: 0;
  font-size: 10px;
  line-height: 1.7;
  color: var(--muted);

  code {
    color: var(--primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
}

.c05-footer {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  max-width: 1240px;
  margin: 0 auto;
  padding: 16px 28px 26px;
  border-top: 1px solid var(--border);
  font-size: 10px;
  color: var(--muted);
}

@media (max-width: 1080px) {
  .c05-head {
    flex-direction: column;
    align-items: flex-start;
  }

  .c05-head-tags {
    justify-content: flex-start;
  }

  .c05-grid {
    grid-template-columns: 1fr;
  }
}
</style>

