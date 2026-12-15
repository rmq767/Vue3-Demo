<!-- prettier-ignore -->
/**
 * GisCapstone · 阶段 5：性能与规模化（模板，由你来补核心函数）
 *
 * ============ 这一阶段在干什么（人话版） ============
 * 数据一多，页面就开始卡：几万个点一次塞进渲染会掉帧，远处的小点还在画。
 * 规模化解决思路：
 *   1. 分块（splitIntoChunks）：一批批处理，必要时交给 Web Worker；
 *   2. LOD（assignLodLevel）：近的精细、远的简化；
 *   3. 量化指标（summarizeFrameTimes）：用 avg / p95 / max 说话，不靠感觉。
 *
 * 本页是一个轻量实验台：
 *   - 左侧 Canvas 2D 画出合成点集，按你的 LOD 结果着色；
 *   - 右侧显示分块数量、LOD 分布、帧耗时统计（全部来自你的函数）。
 *
 * ============ 已给出（不用改） ============
 *   - 页面布局、样式、Canvas 2D 绘制
 *   - shared/performance.ts 里的 mulberry32 / generatePoints / sampleFrameTimes
 *
 * ============ 你要补（3 个核心函数，都在 shared/performance.ts） ============
 *   核心 5-1：splitIntoChunks      按固定大小分块
 *   核心 5-2：assignLodLevel       按距离分 0 / 1 / 2 级 LOD
 *   核心 5-3：summarizeFrameTimes  从样本算 avg / p95 / max
 *
 * ============ 验收 ============
 *   实现后把 shared/performance.test.ts 的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared/performance.test.ts
 *   页面验收：
 *   1. 切到 20000 个点，画布能正常着色不卡死；
 *   2. 分块数 = ceil(点数 / chunkSize)，修改 chunkSize 会变化；
 *   3. 调小 nearThreshold，蓝色（LOD0）点变少、金色/暗色点变多；
 *   4. 平均 / P95 / 最大帧耗时都有合理数值（非 0），FPS 正常换算。
 */
<template>
  <div class="cs-page c05">
    <header class="cs-topbar">
      <a class="cs-brand" href="#/GisCapstone" @click.prevent="go('/GisCapstone')">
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
        <button type="button" @click="go('/GisCapstone/C04')">阶段 4 · 空间分析</button>
        <button type="button" class="is-active">阶段 5 · 性能规模化</button>
      </nav>
    </header>

    <main class="c05-main">
      <section class="c05-head">
        <div>
          <span class="c05-kicker">STAGE 05 · 模板</span>
          <h1>性能与规模化</h1>
          <p>
            分块、LOD、帧耗时统计——三个最常用的规模化手段。
            实验台里的统计值全部由你的函数计算，改参数即可观察变化。
          </p>
        </div>
        <div class="c05-head-tags">
          <span class="cs-tag is-warning">模板待实现</span>
          <span class="cs-tag">分块处理</span>
          <span class="cs-tag">LOD 分级</span>
          <span class="cs-tag">P95 帧耗时</span>
        </div>
      </section>

      <div class="c05-grid">
        <!-- 左列：合成点集视口 -->
        <div class="c05-col">
          <section class="cs-card c05-card">
            <div class="cs-section-head">
              <div>
                <h2>合成点集视口</h2>
                <p>坐标在 [0,1)² 内随机分布；点颜色表示距离中心 (0.5,0.5) 对应的 LOD 级别。</p>
              </div>
              <em>核心 5-2</em>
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
                  {{ n >= 1000 ? `${n / 1000}k` : n }} 点
                </button>
              </div>
              <label>
                chunkSize
                <input v-model.number="chunkSize" type="number" min="10" max="5000" step="10" />
              </label>
              <label>
                近阈值
                <input v-model.number="nearThreshold" type="number" min="0.05" max="0.35" step="0.01" />
              </label>
              <label>
                远阈值
                <input v-model.number="farThreshold" type="number" min="0.15" max="0.55" step="0.01" />
              </label>
            </div>

            <div ref="canvasHost" class="c05-canvas-host">
              <canvas ref="canvasRef" />
            </div>

            <div class="c05-legend">
              <span><i style="background: #5fa8c9" />LOD0 近（≤ 近阈值）</span>
              <span><i style="background: #d6a24c" />LOD1 中（≤ 远阈值）</span>
              <span><i style="background: #4a6270" />LOD2 远</span>
            </div>
          </section>
        </div>

        <!-- 右列：指标 + 技术要点 + 核心函数 -->
        <div class="c05-col">
          <section class="cs-card c05-card">
            <div class="cs-section-head">
              <div>
                <h2>性能指标</h2>
                <p>帧耗时来自已给出的 sampleFrameTimes（模拟 JS 处理耗时），统计口径由你实现。</p>
              </div>
              <em>核心 5-1 / 5-3</em>
            </div>

            <div class="c05-stats">
              <div>
                <span>平均帧耗时 avg</span>
                <strong>{{ stats.avg.toFixed(2) }}<small> ms</small></strong>
              </div>
              <div>
                <span>P95 帧耗时</span>
                <strong>{{ stats.p95.toFixed(2) }}<small> ms</small></strong>
              </div>
              <div>
                <span>最大帧耗时 max</span>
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
          </section>

          <section class="cs-card c05-card">
            <div class="cs-section-head">
              <div>
                <h2>技术要点</h2>
                <p>规模化不是“调个参数”，而是几类手段配合使用。</p>
              </div>
            </div>
            <ul class="c05-notes">
              <li>
                <strong>减少 draw call 比优化单次绘制更有效</strong>
                <span>Cesium 用 Primitive 合批 / 3D Tiles；Three 用 InstancedMesh 或合并几何体。</span>
              </li>
              <li>
                <strong>LOD + 视锥裁剪</strong>
                <span>远处的物体降级成低模或点，视锥外直接不画；阈值要按场景尺度标定。</span>
              </li>
              <li>
                <strong>重计算交给 Web Worker</strong>
                <span>GeoJSON 解析、索引构建、坐标转换放 Worker，主线程只做渲染，避免长任务卡顿。</span>
              </li>
              <li>
                <strong>按需渲染（requestRenderMode）</strong>
                <span>画面没变化就不重绘；但相机飞行、动画期间要保证持续出帧。</span>
              </li>
              <li>
                <strong>用 P95 而不是只看平均值</strong>
                <span>偶尔一次 100ms 的长帧，用户感受就是“卡了一下”；统计口径里要包含 p95 / max。</span>
              </li>
            </ul>
          </section>

          <section class="cs-card c05-card">
            <div class="cs-section-head">
              <div>
                <h2>你要补的核心函数</h2>
                <p>全部在 shared/performance.ts，每个 TODO 上方都有步骤与验收。</p>
              </div>
              <em>3 个</em>
            </div>
            <ul class="c05-todos">
              <li><code>splitIntoChunks(items, chunkSize)</code><span>按大小分块</span></li>
              <li><code>assignLodLevel(distance, near, far)</code><span>距离 → LOD 级别</span></li>
              <li><code>summarizeFrameTimes(samples)</code><span>avg / p95 / max</span></li>
            </ul>
            <p class="c05-test-cmd">
              验收：<code>npx vitest run src/views/GisCapstone/shared/performance.test.ts</code>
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
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import {
  assignLodLevel,
  generatePoints,
  sampleFrameTimes,
  splitIntoChunks,
  summarizeFrameTimes,
  type LodLevel,
} from "./shared/performance";

const router = useRouter();

const COUNT_OPTIONS = [1000, 5000, 20000];

const count = ref(5000);
const chunkSize = ref(500);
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
    const level = assignLodLevel(distance, nearThreshold.value, farThreshold.value);
    counts[level] += 1;
  }
  return counts;
});

/** 已给出的帧耗时采样 → 核心 5-3 统计 */
const samples = computed(() => sampleFrameTimes(count.value, 32));
const stats = computed(() => summarizeFrameTimes(samples.value));
const fpsText = computed(() =>
  stats.value.avg > 0 ? (1000 / stats.value.avg).toFixed(1) : "—",
);

/* —— Canvas 2D 绘制（已给出，不需要修改） —— */
const canvasRef = ref<HTMLCanvasElement>();
const canvasHost = ref<HTMLDivElement>();
let resizeObserver: ResizeObserver | null = null;

const LOD_COLORS: Record<LodLevel, string> = {
  0: "#5fa8c9",
  1: "#d6a24c",
  2: "#4a6270",
};
const LOD_SIZES: Record<LodLevel, number> = { 0: 2.6, 1: 2, 2: 1.3 };

function draw(): void {
  const canvas = canvasRef.value;
  const host = canvasHost.value;
  if (!canvas || !host) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = host.clientWidth || 1;
  const height = host.clientHeight || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = "#0a1a22";
  ctx.fillRect(0, 0, width, height);

  const pad = 16;
  const drawW = width - pad * 2;
  const drawH = height - pad * 2;

  // 中心参考十字
  ctx.strokeStyle = "rgba(95, 168, 201, 0.22)";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(width / 2, 0);
  ctx.lineTo(width / 2, height);
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  for (const p of points.value) {
    const distance = Math.hypot(p.x - 0.5, p.y - 0.5);
    const level = assignLodLevel(distance, nearThreshold.value, farThreshold.value);
    const px = pad + p.x * drawW;
    const py = pad + p.y * drawH;
    const size = LOD_SIZES[level];
    ctx.fillStyle = LOD_COLORS[level];
    ctx.fillRect(px, py, size, size);
  }

  ctx.fillStyle = "#7c93a0";
  ctx.font = "10px 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(`${points.value.length} 个合成点 · 颜色 = LOD 级别`, 10, 8);
}

watch(
  [count, nearThreshold, farThreshold],
  () => draw(),
);

onMounted(() => {
  draw();
  resizeObserver = new ResizeObserver(() => draw());
  if (canvasHost.value) resizeObserver.observe(canvasHost.value);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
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
  margin-bottom: 12px;

  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 10px;
    color: var(--muted);
  }

  input {
    width: 92px;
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

.c05-canvas-host {
  width: 100%;
  height: 380px;
  border-radius: 8px;
  border: 1px solid #263a45;
  overflow: hidden;
  background: #0a1a22;
}

.c05-legend {
  display: flex;
  flex-wrap: wrap;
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
  line-height: 1.6;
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
