<!-- prettier-ignore -->
/**
 * GisCapstone · 阶段 4：空间分析与几何算法（模板，由你来补核心函数）
 *
 * ============ 这一阶段在干什么（人话版） ============
 * 地图能画出来只是第一步，接下来要让图形「可计算」：
 *   - 点在不在多边形里？（射线法）
 *   - 这条线多长、这块面多大？（米制量算）
 *   - 上万个点里，怎么快速找到某个矩形范围内的点？（网格空间索引）
 *
 * 本页把示例多边形与点画在 Canvas 2D 上，结果全部由你实现的纯函数驱动：
 *   - 画布与列表里的「面内 / 面外」来自 pointInRing；
 *   - 周长 / 面积来自 measureLineMeters / measureRingAreaKm2；
 *   - 网格格子数、查询结果来自 createGridIndex / queryBBox。
 *
 * ============ 已给出（不用改） ============
 *   - 页面布局与样式、Canvas 绘制与交互
 *   - shared/spatial.ts 里的示例数据、bboxOf、pointInBBox、bruteForceInBBox
 *
 * ============ 你要补（5 个核心函数，都在 shared/spatial.ts） ============
 *   核心 4-1：pointInRing         点是否在多边形内（射线法）
 *   核心 4-2：measureLineMeters   折线长度（米）
 *   核心 4-3：measureRingAreaKm2  多边形面积（平方公里）
 *   核心 4-4：createGridIndex     创建网格空间索引
 *   核心 4-5：queryBBox           按矩形范围查询索引
 *
 * ============ 验收 ============
 *   实现后把 shared/spatial.test.ts 的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared/spatial.test.ts
 *   页面验收：
 *   1. 点被分成面内（绿）与面外（灰），P-01 在面内；
 *   2. 周长约 27~29 km，面积约 30~40 km²（以实际坐标为准，非 0 即可）；
 *   3. 网格索引查询结果与暴力扫描的 id 集合一致；
 *   4. 修改网格边长，格子数会跟着变化。
 */
<template>
  <div class="cs-page c04">
    <header class="cs-topbar">
      <a class="cs-brand" href="#/GisCapstone" @click.prevent="go('/GisCapstone')">
        <i />
        GisCapstone
      </a>
      <div class="cs-crumb">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <span>/</span>
        <span>阶段 4 · 空间分析与几何算法</span>
      </div>
      <nav class="cs-nav">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <button type="button" @click="go('/GisCapstone/C03')">阶段 3 · 渲染管线</button>
        <button type="button" class="is-active">阶段 4 · 空间分析</button>
      </nav>
    </header>

    <main class="c04-main">
      <section class="c04-head">
        <div>
          <span class="c04-kicker">STAGE 04 · 模板</span>
          <h1>空间分析与几何算法</h1>
          <p>
            点面关系、长度面积量算、网格空间索引——全部是纯函数，不依赖引擎。
            画布与列表已经接好，等你实现 shared/spatial.ts 里的 5 个核心函数。
          </p>
        </div>
        <div class="c04-head-tags">
          <span class="cs-tag is-warning">模板待实现</span>
          <span class="cs-tag">射线法</span>
          <span class="cs-tag">米制量算</span>
          <span class="cs-tag">网格空间索引</span>
        </div>
      </section>

      <div class="c04-grid">
        <!-- 左列：画布 + 量算 -->
        <div class="c04-col">
          <section class="cs-card c04-card">
            <div class="cs-section-head">
              <div>
                <h2>点面关系与查询范围</h2>
                <p>绿色 = 面内，灰色 = 面外；橙色虚框是查询矩形，带金环的点 = 网格索引命中。</p>
              </div>
              <em>核心 4-1 / 4-4 / 4-5</em>
            </div>

            <div ref="canvasHost" class="c04-canvas-host">
              <canvas ref="canvasRef" />
            </div>

            <div class="c04-legend">
              <span><i class="is-in" />面内点</span>
              <span><i class="is-out" />面外点</span>
              <span><i class="is-hit" />查询命中</span>
              <span><i class="is-bbox" />查询矩形</span>
              <span><i class="is-grid" />索引网格</span>
            </div>
          </section>

          <section class="cs-card c04-card">
            <div class="cs-section-head">
              <div>
                <h2>量算结果</h2>
                <p>长度与面积都基于经纬度换算到米制，结果随函数实现自动更新。</p>
              </div>
              <em>核心 4-2 / 4-3</em>
            </div>

            <div class="c04-stats">
              <div>
                <span>面内点数</span>
                <strong>{{ insidePoints.length }}<small> / {{ SAMPLE_POINTS.length }}</small></strong>
              </div>
              <div>
                <span>多边形周长</span>
                <strong>{{ (perimeterMeters / 1000).toFixed(2) }}<small> km</small></strong>
              </div>
              <div>
                <span>多边形面积</span>
                <strong>{{ areaKm2.toFixed(2) }}<small> km²</small></strong>
              </div>
            </div>
          </section>
        </div>

        <!-- 右列：列表 + 索引 + 核心函数 -->
        <div class="c04-col">
          <section class="cs-card c04-card">
            <div class="cs-section-head">
              <div>
                <h2>点面关系列表</h2>
                <p>每个点都会调用一次 pointInRing(point, SAMPLE_POLYGON)。</p>
              </div>
              <em>{{ insidePoints.length }} 个在面内</em>
            </div>
            <ul class="c04-points">
              <li v-for="item in insideFlags" :key="item.id">
                <div>
                  <strong>{{ item.id }}</strong>
                  <small>{{ item.name }} · {{ item.lon.toFixed(3) }}, {{ item.lat.toFixed(3) }}</small>
                </div>
                <span class="cs-tag" :class="item.inside ? 'is-success' : ''">
                  {{ item.inside ? "面内" : "面外" }}
                </span>
              </li>
            </ul>
          </section>

          <section class="cs-card c04-card">
            <div class="cs-section-head">
              <div>
                <h2>网格索引查询</h2>
                <p>示例查询矩形：经度 103.85 ~ 103.90，纬度 31.03 ~ 31.07。</p>
              </div>
              <em>核心 4-4 / 4-5</em>
            </div>

            <div class="c04-cell-row">
              <label>
                网格边长 cellSize（度）
                <input v-model.number="cellSize" type="number" min="0.01" max="0.2" step="0.01" />
              </label>
              <div>
                <span>占用格子数</span>
                <strong>{{ gridIndex.cells.size }}</strong>
              </div>
            </div>

            <div class="c04-query-result">
              <div>
                <span>网格索引命中</span>
                <strong>{{ queryResult.length }} 个</strong>
                <small>{{ queryIdsText }}</small>
              </div>
              <div>
                <span>暴力扫描对照</span>
                <strong>{{ bruteResult.length }} 个</strong>
                <small>{{ bruteIdsText }}</small>
              </div>
            </div>

            <p class="c04-query-status" :class="queryMatches ? 'is-ok' : 'is-warn'">
              {{ queryMatches ? "索引结果与暴力扫描一致 ✓" : "结果还不一致：检查 queryBBox 的格子范围与二次过滤" }}
            </p>
          </section>

          <section class="cs-card c04-card">
            <div class="cs-section-head">
              <div>
                <h2>你要补的核心函数</h2>
                <p>全部在 shared/spatial.ts，每个 TODO 上方都有步骤与验收。</p>
              </div>
              <em>5 个</em>
            </div>
            <ul class="c04-todos">
              <li><code>pointInRing(point, ring)</code><span>射线法点面判断</span></li>
              <li><code>measureLineMeters(positions)</code><span>折线长度（米）</span></li>
              <li><code>measureRingAreaKm2(ring)</code><span>多边形面积（km²）</span></li>
              <li><code>createGridIndex(points, size)</code><span>建网格索引</span></li>
              <li><code>queryBBox(index, bbox)</code><span>按矩形查索引</span></li>
            </ul>
            <p class="c04-test-cmd">
              验收：<code>npx vitest run src/views/GisCapstone/shared/spatial.test.ts</code>
            </p>
          </section>
        </div>
      </div>
    </main>

    <footer class="c04-footer">
      <span>GisCapstone · 阶段 4 / 7</span>
      <span>示例数据仅用于验证技术链路</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import {
  SAMPLE_POINTS,
  SAMPLE_POLYGON,
  bboxOf,
  bruteForceInBBox,
  createGridIndex,
  measureLineMeters,
  measureRingAreaKm2,
  pointInRing,
  queryBBox,
  type BBox,
} from "./shared/spatial";

const router = useRouter();

/** 查询矩形（固定示例值，便于观察索引结果与暴力扫描对照） */
const QUERY_BBOX: BBox = {
  minLon: 103.85,
  minLat: 31.03,
  maxLon: 103.9,
  maxLat: 31.07,
};

/** 网格边长（度），用户可调，观察占用格子数变化 */
const cellSize = ref(0.05);

/** 每个点是否在示例多边形内（核心 4-1） */
const insideFlags = computed(() =>
  SAMPLE_POINTS.map((point) => ({
    ...point,
    inside: pointInRing(point, SAMPLE_POLYGON),
  })),
);
const insidePoints = computed(() => insideFlags.value.filter((p) => p.inside));

/** 多边形周长：首尾闭合后交给 measureLineMeters（核心 4-2） */
const perimeterMeters = computed(() =>
  measureLineMeters([...SAMPLE_POLYGON, SAMPLE_POLYGON[0]]),
);

/** 多边形面积（核心 4-3） */
const areaKm2 = computed(() => measureRingAreaKm2(SAMPLE_POLYGON));

/** 网格索引与查询结果（核心 4-4 / 4-5） */
const gridIndex = computed(() => createGridIndex(SAMPLE_POINTS, cellSize.value));
const queryResult = computed(() => queryBBox(gridIndex.value, QUERY_BBOX));
const bruteResult = bruteForceInBBox(SAMPLE_POINTS, QUERY_BBOX);

const queryIdsText = computed(
  () => queryResult.value.map((p) => p.id).join("、") || "无",
);
const bruteIdsText = computed(
  () => bruteResult.map((p) => p.id).join("、") || "无",
);
const queryMatches = computed(() => {
  const a = queryResult.value.map((p) => p.id).sort().join(",");
  const b = bruteResult.map((p) => p.id).sort().join(",");
  return a === b;
});

/* —— Canvas 2D 绘制（已给出，不需要修改） —— */
const canvasRef = ref<HTMLCanvasElement>();
const canvasHost = ref<HTMLDivElement>();
let resizeObserver: ResizeObserver | null = null;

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

  ctx.fillStyle = "#f7fafb";
  ctx.fillRect(0, 0, width, height);

  // 坐标范围：多边形 + 点 + 查询框，留出边距
  const box = bboxOf([...SAMPLE_POLYGON, ...SAMPLE_POINTS]);
  const minLon = Math.min(box.minLon, QUERY_BBOX.minLon);
  const maxLon = Math.max(box.maxLon, QUERY_BBOX.maxLon);
  const minLat = Math.min(box.minLat, QUERY_BBOX.minLat);
  const maxLat = Math.max(box.maxLat, QUERY_BBOX.maxLat);
  const padLon = (maxLon - minLon) * 0.12;
  const padLat = (maxLat - minLat) * 0.16;
  const lon0 = minLon - padLon;
  const lon1 = maxLon + padLon;
  const lat0 = minLat - padLat;
  const lat1 = maxLat + padLat;

  /** 经纬度 → 画布像素（y 轴翻转，北在上） */
  const px = (lon: number, lat: number): [number, number] => [
    ((lon - lon0) / (lon1 - lon0)) * width,
    height - ((lat - lat0) / (lat1 - lat0)) * height,
  ];

  // 1) 索引网格（浅灰细线）
  const size = cellSize.value;
  if (size > 0 && Number.isFinite(size)) {
    ctx.strokeStyle = "#e4ecef";
    ctx.lineWidth = 1;
    const startLon = Math.floor(lon0 / size) * size;
    for (let lon = startLon; lon <= lon1; lon += size) {
      const [x] = px(lon, lat0);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    const startLat = Math.floor(lat0 / size) * size;
    for (let lat = startLat; lat <= lat1; lat += size) {
      const [, y] = px(lon0, lat);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  // 2) 查询矩形（橙色虚线）
  const [bx1, by1] = px(QUERY_BBOX.minLon, QUERY_BBOX.maxLat);
  const [bx2, by2] = px(QUERY_BBOX.maxLon, QUERY_BBOX.minLat);
  ctx.save();
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = "#a96500";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(bx1, by1, bx2 - bx1, by2 - by1);
  ctx.restore();

  // 3) 示例多边形
  ctx.beginPath();
  SAMPLE_POLYGON.forEach((p, index) => {
    const [x, y] = px(p.lon, p.lat);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fillStyle = "rgba(11, 110, 153, 0.12)";
  ctx.fill();
  ctx.strokeStyle = "#0b6e99";
  ctx.lineWidth = 2;
  ctx.stroke();

  // 4) 点位：面内绿色 / 面外灰色；查询命中加金色圆环
  const insideMap = new Map(insideFlags.value.map((p) => [p.id, p.inside]));
  const hitSet = new Set(queryResult.value.map((p) => p.id));
  for (const point of SAMPLE_POINTS) {
    const [x, y] = px(point.lon, point.lat);
    const isInside = insideMap.get(point.id) ?? false;
    const hit = hitSet.has(point.id);

    ctx.beginPath();
    ctx.arc(x, y, hit ? 6.5 : 5.5, 0, Math.PI * 2);
    ctx.fillStyle = isInside ? "#2e7d32" : "#8a9aa3";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (hit) {
      ctx.beginPath();
      ctx.arc(x, y, 10.5, 0, Math.PI * 2);
      ctx.strokeStyle = "#a96500";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.fillStyle = "#4e606b";
    ctx.font = "9px 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(point.id, x + 12, y);
  }

  ctx.fillStyle = "#788a94";
  ctx.font = "10px 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(
    `SAMPLE_POLYGON · ${SAMPLE_POLYGON.length} 个顶点 · 网格 ${size}°`,
    10,
    8,
  );
}

watch(
  [
    () => insideFlags.value.map((p) => `${p.id}:${p.inside}`).join("|"),
    () => queryResult.value.map((p) => p.id).join(","),
    cellSize,
  ],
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
.c04-main {
  max-width: 1240px;
  margin: 0 auto;
  padding: 26px 28px 40px;
}

.c04-head {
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

.c04-kicker {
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

.c04-head-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.c04-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 16px;
  align-items: start;
}

.c04-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.c04-card {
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

.c04-canvas-host {
  width: 100%;
  height: 380px;
  border-radius: 8px;
  border: 1px solid var(--border);
  overflow: hidden;
  background: #f7fafb;
}

.c04-legend {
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

    &.is-in,
    &.is-out {
      width: 9px;
      height: 9px;
      border-radius: 50%;
    }

    &.is-in {
      background: #2e7d32;
    }

    &.is-out {
      background: #8a9aa3;
    }

    &.is-hit {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      border: 1.5px solid #a96500;
    }

    &.is-bbox {
      width: 14px;
      height: 9px;
      border: 1.5px dashed #a96500;
    }

    &.is-grid {
      width: 14px;
      height: 9px;
      border: 1px solid #cfdde3;
      background: #f7fafb;
    }
  }
}

.c04-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;

  div {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 11px 12px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface-alt);
  }

  span {
    font-size: 10px;
    color: var(--muted);
  }

  strong {
    font-size: 22px;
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

.c04-points {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 7px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
  }

  div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  strong {
    font-size: 11px;
    font-weight: 600;
  }

  small {
    font-size: 9px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }

  .cs-tag {
    font-size: 9px;
    padding: 1px 6px;
  }
}

.c04-cell-row {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  margin-bottom: 12px;

  label {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 10px;
    color: var(--muted);
  }

  input {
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

  > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface-alt);

    span {
      font-size: 9px;
      color: var(--muted);
    }

    strong {
      font-size: 14px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
  }
}

.c04-query-result {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 10px;

  div {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 9px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
  }

  span {
    font-size: 9px;
    color: var(--muted);
  }

  strong {
    font-size: 14px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  small {
    font-size: 9px;
    line-height: 1.5;
    color: var(--text-2);
    word-break: break-all;
  }
}

.c04-query-status {
  margin: 0;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 10px;
  line-height: 1.5;

  &.is-ok {
    border: 1px solid rgba(46, 125, 50, 0.3);
    background: rgba(46, 125, 50, 0.06);
    color: var(--success);
  }

  &.is-warn {
    border: 1px dashed rgba(169, 101, 0, 0.4);
    background: rgba(169, 101, 0, 0.06);
    color: var(--warning);
  }
}

.c04-todos {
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

.c04-test-cmd {
  margin: 0;
  font-size: 10px;
  line-height: 1.6;
  color: var(--muted);

  code {
    color: var(--primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
}

.c04-footer {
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
  .c04-head {
    flex-direction: column;
    align-items: flex-start;
  }

  .c04-head-tags {
    justify-content: flex-start;
  }

  .c04-grid {
    grid-template-columns: 1fr;
  }
}
</style>
