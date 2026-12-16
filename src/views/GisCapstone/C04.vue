<!-- prettier-ignore -->
/**
 * GisCapstone · 阶段 4：空间分析与几何算法（模板，由你来补核心函数）
 *
 * ============ 这一阶段在干什么（人话版） ============
 * 地图能画出来只是第一步，接下来要让图形「可计算」：
 *   - 点在不在多边形里？（射线法）
 *   - 这条线多长、这块面多大？（米制量算）
 *   - 上万个点里，怎么快速找到某个矩形范围内的点？（网格空间索引）
 *   - 鼠标在 Cesium 地球上拖出的矩形，怎么换算成经纬度查询框？（Cesium 屏幕拾取）
 *
 * 本页在真实 Cesium.Viewer 上完成这些事：
 *   - 多边形、点位、查询框都是 Cesium Entity；镜头由 Cesium 相机控制；
 *   - 点位颜色 / 高亮由你的 pointInRing、queryBBox 结果驱动；
 *   - 单击点位用 ctx.pickEntity 拾取；在地球上拖拽框选调用你的 screenRectToBBox；
 *   - 周长、面积、面内数量、索引命中数全部来自你的函数。
 *
 * ============ 已给出（不用改） ============
 *   - 页面布局与样式、Cesium 视口、Entity 创建与样式同步、拾取与拖拽事件
 *   - shared/spatial.ts 里的示例数据、bboxOf、pointInBBox、bruteForceInBBox
 *
 * ============ 你要补（5 个纯函数 + 1 个 Cesium 接入函数） ============
 *   核心 4-1：pointInRing         点是否在多边形内（射线法）       shared/spatial.ts
 *   核心 4-2：measureLineMeters   折线长度（米）                   shared/spatial.ts
 *   核心 4-3：measureRingAreaKm2  多边形面积（平方公里）           shared/spatial.ts
 *   核心 4-4：createGridIndex     创建网格空间索引                 shared/spatial.ts
 *   核心 4-5：queryBBox           按矩形范围查询索引               shared/spatial.ts
 *   核心 4-6：screenRectToBBox    Cesium 屏幕矩形 → 经纬度 BBox   shared/spatialCesium.ts
 *
 * ============ 验收 ============
 *   1. 纯函数验收：把 shared/spatial.test.ts 的 describe.skip 改成 describe，运行：
 *        npx vitest run src/views/GisCapstone/shared/spatial.test.ts
 *   2. 页面验收：
 *      - 点位按面内（绿）/ 面外（灰）着色，P-01 在面内；
 *      - 周长约 27~29 km，面积约 30~40 km²（非 0 即可）；
 *      - 网格索引查询结果与暴力扫描的 id 集合一致；
 *      - 在 Cesium 地球上拖拽矩形，查询范围 / 命中点随你的 screenRectToBBox 更新；
 *      - 单击点位能选中并在下方显示它的面内 / 查询命中状态。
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
            在真实 Cesium 地球上做点面判断、量算、网格空间索引与拖拽框选。
            几何算法是纯函数（可单测），最后再通过 Cesium 的屏幕拾取把交互接回经纬度。
          </p>
        </div>
        <div class="c04-head-tags">
          <span class="cs-tag is-warning">模板待实现</span>
          <span class="cs-tag is-primary">Cesium.Viewer</span>
          <span class="cs-tag">Entity + 拾取</span>
          <span class="cs-tag">网格空间索引</span>
        </div>
      </section>

      <div class="c04-grid">
        <!-- 左列：Cesium 视口 + 量算 -->
        <div class="c04-col">
          <section class="cs-card c04-card">
            <div class="cs-section-head">
              <div>
                <h2>Cesium 分析视口</h2>
                <p>多边形 / 点位 / 查询矩形都是 Cesium Entity；单击点位查看属性，在地球上拖拽可框选查询。</p>
              </div>
              <em>核心 4-1 / 4-4 / 4-5 / 4-6</em>
            </div>

            <div class="c04-stage-wrap">
              <div ref="viewerHostRef" class="c04-cesium-host" />
              <span class="c04-stage-tag">Cesium.Viewer · Entity 渲染 + 拾取 / 拖拽框选</span>
              <div class="c04-stage-actions">
                <button type="button" @click="toggleImagery">
                  {{ showImagery ? "底图：ArcGIS 影像" : "底图：无" }}
                </button>
                <button type="button" @click="resetQueryBox">重置查询框</button>
              </div>
            </div>

            <div class="c04-legend">
              <span><i class="is-in" />面内点</span>
              <span><i class="is-out" />面外点</span>
              <span><i class="is-hit" />查询命中 / 选中</span>
              <span><i class="is-bbox" />查询矩形（Cesium polyline）</span>
            </div>

            <p class="c04-hint">
              拖拽松手后会调用 <code>screenRectToBBox(viewer, start, end)</code> 把屏幕矩形换算成经纬度；
              未实现时提示「待实现 screenRectToBBox」，查询框保持原值。
            </p>

            <p v-if="selectedInfo" class="c04-selected">
              已选中 <strong>{{ selectedInfo.id }}</strong>（{{ selectedInfo.name }}）：
              <span :class="selectedInfo.inside ? 'is-in' : 'is-out'">
                {{ selectedInfo.inside ? "位于多边形内" : "位于多边形外" }}
              </span>
              · {{ selectedInfo.inQuery ? "在当前查询框内" : "不在当前查询框内" }}
            </p>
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
                <p>每个点都会调用一次 pointInRing(point, SAMPLE_POLYGON)。点一行可定位到 Cesium 点位。</p>
              </div>
              <em>{{ insidePoints.length }} 个在面内</em>
            </div>
            <ul class="c04-points">
              <li
                v-for="item in insideFlags"
                :key="item.id"
                :class="{ 'is-selected': selectedPointId === item.id }"
                @click="focusPoint(item.id)"
              >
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
                <p>查询范围可在 Cesium 地球上拖拽更新；索引结果会与暴力扫描对照。</p>
              </div>
              <em>核心 4-4 / 4-5 / 4-6</em>
            </div>

            <div class="c04-bbox-line">
              <span>当前查询范围（经纬度）</span>
              <strong>{{ queryBBoxText }}</strong>
            </div>
            <p class="c04-drag-msg">{{ queryMessage }}</p>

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
                <p>前 5 个在 shared/spatial.ts（可单测），第 6 个在 shared/spatialCesium.ts（浏览器实测）。</p>
              </div>
              <em>6 个</em>
            </div>
            <ul class="c04-todos">
              <li><code>pointInRing(point, ring)</code><span>射线法点面判断</span></li>
              <li><code>measureLineMeters(positions)</code><span>折线长度（米）</span></li>
              <li><code>measureRingAreaKm2(ring)</code><span>多边形面积（km²）</span></li>
              <li><code>createGridIndex(points, size)</code><span>建网格索引</span></li>
              <li><code>queryBBox(index, bbox)</code><span>按矩形查索引</span></li>
              <li><code>screenRectToBBox(viewer, p1, p2)</code><span>Cesium 屏幕框 → 经纬度</span></li>
            </ul>
            <p class="c04-test-cmd">
              单测：<code>npx vitest run src/views/GisCapstone/shared/spatial.test.ts</code><br />
              引擎验收：在 Cesium 地球上拖拽框选，查询范围与命中点同步刷新。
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
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRouter } from "vue-router";
import * as Cesium from "cesium";
import { useCesiumViewer } from "@/hooks/gis/useCesiumViewer";
import {
  SAMPLE_POINTS,
  SAMPLE_POLYGON,
  bruteForceInBBox,
  createGridIndex,
  measureLineMeters,
  measureRingAreaKm2,
  pointInRing,
  queryBBox as queryGridBBox,
  type BBox,
} from "./shared/spatial";
import { screenRectToBBox } from "./shared/spatialCesium";

const router = useRouter();

/** 默认查询矩形：与示例数据同一片区域，便于先看到查询结果 */
const DEFAULT_QUERY_BBOX: BBox = {
  minLon: 103.85,
  minLat: 31.03,
  maxLon: 103.9,
  maxLat: 31.07,
};

const queryBBox = ref<BBox>({ ...DEFAULT_QUERY_BBOX });
const cellSize = ref(0.05);
const selectedPointId = ref<string | null>(null);
const queryMessage = ref("在地球上按住鼠标拖拽一个矩形，松手后会调用你的 screenRectToBBox 更新查询范围。");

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
const queryResult = computed(() => queryGridBBox(gridIndex.value, queryBBox.value));
const bruteResult = computed(() => bruteForceInBBox(SAMPLE_POINTS, queryBBox.value));

const queryIds = computed(() => new Set(queryResult.value.map((p) => p.id)));
const queryIdsText = computed(
  () => queryResult.value.map((p) => p.id).join("、") || "无",
);
const bruteIdsText = computed(
  () => bruteResult.value.map((p) => p.id).join("、") || "无",
);
const queryMatches = computed(() => {
  const a = queryResult.value.map((p) => p.id).sort().join(",");
  const b = bruteResult.value.map((p) => p.id).sort().join(",");
  return a === b;
});

const queryBBoxText = computed(() => {
  const b = queryBBox.value;
  return `${b.minLon.toFixed(4)}, ${b.minLat.toFixed(4)} → ${b.maxLon.toFixed(4)}, ${b.maxLat.toFixed(4)}`;
});

const selectedInfo = computed(() => {
  const id = selectedPointId.value;
  if (!id) return null;
  const point = insideFlags.value.find((p) => p.id === id);
  if (!point) return null;
  return { ...point, inQuery: queryIds.value.has(id) };
});

/* —— 已给出：真实 Cesium 视口 + Entity 渲染 + 拾取 / 拖拽框选 —— */
const viewerHostRef = ref<HTMLDivElement>();
const showImagery = ref(false);
const viewerCtx = useCesiumViewer(viewerHostRef, {
  basemap: "none",
  baseColor: "#0d1a22",
  requestRender: true,
  view: { lon: 103.885, lat: 31.052, height: 36000, pitch: -72, southOffset: 0.095 },
});

let handler: Cesium.ScreenSpaceEventHandler | null = null;

/** 把当前分析状态同步到 Cesium Entity（已给出，不需要修改） */
function renderEntities(): void {
  const ctx = viewerCtx.value;
  if (!ctx) return;
  const viewer = ctx.viewer;
  viewer.entities.removeAll();

  // 1) 示例多边形（面填充 + 轮廓）
  const polygonPositions = SAMPLE_POLYGON.map((p) =>
    Cesium.Cartesian3.fromDegrees(p.lon, p.lat, 20),
  );
  viewer.entities.add({
    id: "analysis:polygon",
    name: "SAMPLE_POLYGON",
    polygon: {
      hierarchy: new Cesium.PolygonHierarchy(polygonPositions),
      perPositionHeight: true,
      material: Cesium.Color.fromCssColorString("#0b6e99").withAlpha(0.18),
      outline: true,
      outlineColor: Cesium.Color.fromCssColorString("#5fa8c9"),
    },
  });

  // 2) 查询矩形：用带虚线的 polyline 画在地球上方，避免被面遮挡
  const q = queryBBox.value;
  const rectPositions = Cesium.Cartesian3.fromDegreesArrayHeights([
    q.minLon, q.minLat, 60,
    q.maxLon, q.minLat, 60,
    q.maxLon, q.maxLat, 60,
    q.minLon, q.maxLat, 60,
    q.minLon, q.minLat, 60,
  ]);
  viewer.entities.add({
    id: "analysis:query-bbox",
    polyline: {
      positions: rectPositions,
      width: 2.4,
      arcType: Cesium.ArcType.NONE,
      material: new Cesium.PolylineDashMaterialProperty({
        color: Cesium.Color.fromCssColorString("#ffd166"),
        dashLength: 14,
      }),
    },
  });

  // 3) 点位：颜色 / 描边由你的 pointInRing 与 queryBBox 结果决定
  const insideMap = new Map(insideFlags.value.map((p) => [p.id, p.inside]));
  for (const point of SAMPLE_POINTS) {
    const inside = insideMap.get(point.id) ?? false;
    const hit = queryIds.value.has(point.id);
    const selected = selectedPointId.value === point.id;
    viewer.entities.add({
      id: `pt:${point.id}`,
      name: point.name,
      position: Cesium.Cartesian3.fromDegrees(point.lon, point.lat, 30),
      point: {
        pixelSize: selected ? 14 : hit ? 11 : 8,
        color: Cesium.Color.fromCssColorString(inside ? "#2e7d32" : "#8a9aa3"),
        outlineColor: Cesium.Color.fromCssColorString(
          selected || hit ? "#ffd166" : "#0b1216",
        ),
        outlineWidth: selected ? 3.5 : hit ? 2.5 : 1.5,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        text: point.id,
        font: "11px 'Microsoft YaHei', sans-serif",
        fillColor: Cesium.Color.fromCssColorString("#e6eef2"),
        outlineColor: Cesium.Color.fromCssColorString("#08141b"),
        outlineWidth: 3,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cesium.Cartesian2(0, -16),
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
  }
  ctx.requestRender();
}

/** 等 Cesium 就绪后绑定鼠标交互（已给出）：单击选点、拖拽框选 */
watch(viewerCtx, (ctx) => {
  if (!ctx) return;
  handler?.destroy();
  const viewer = ctx.viewer;
  let dragStart: Cesium.Cartesian2 | null = null;

  handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

  handler.setInputAction((down: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    dragStart = Cesium.Cartesian2.clone(down.position);
  }, Cesium.ScreenSpaceEventType.LEFT_DOWN);

  handler.setInputAction((up: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    const start = dragStart;
    dragStart = null;
    if (!start) return;
    const end = Cesium.Cartesian2.clone(up.position);
    const moved = Cesium.Cartesian2.distance(start, end);

    if (moved < 8) {
      // 位移很小 → 视为单击：用 Cesium pickEntity 拾取点位
      const entity = ctx.pickEntity(up.position);
      const rawId = typeof entity?.id === "string" ? entity.id : "";
      selectedPointId.value = rawId.startsWith("pt:") ? rawId.slice(3) : null;
      return;
    }

    // 拖拽 → 调用你的 screenRectToBBox 把屏幕矩形换成经纬度 BBox
    const bbox = screenRectToBBox(viewer, start, end);
    if (bbox) {
      queryBBox.value = bbox;
      queryMessage.value = `拖拽框选生效：${queryBBoxText.value}`;
    } else {
      queryMessage.value =
        "拖拽框选返回 null：请先实现 screenRectToBBox（或框选到了天空区域）";
    }
  }, Cesium.ScreenSpaceEventType.LEFT_UP);

  renderEntities();
});

/** 点击右侧列表项：选中并让 Cesium 相机飞到该点 */
function focusPoint(id: string): void {
  selectedPointId.value = id;
  const point = SAMPLE_POINTS.find((p) => p.id === id);
  const ctx = viewerCtx.value;
  if (!point || !ctx) return;
  ctx.viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(point.lon, point.lat - 0.012, 14000),
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-68),
      roll: 0,
    },
    // 注意：Cesium 的 duration 单位是秒
    duration: 0.8,
  });
}

function toggleImagery(): void {
  const ctx = viewerCtx.value;
  if (!ctx) return;
  showImagery.value = !showImagery.value;
  ctx.setBasemap(showImagery.value ? "arcgis-imagery" : "none");
}

function resetQueryBox(): void {
  queryBBox.value = { ...DEFAULT_QUERY_BBOX };
  queryMessage.value = "已重置为默认查询范围。";
}

/** 分析结果变化 → 同步 Entity 样式 */
watch(
  [insideFlags, queryResult, selectedPointId],
  () => renderEntities(),
  { deep: true },
);

onBeforeUnmount(() => {
  handler?.destroy();
  handler = null;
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

.c04-stage-wrap {
  position: relative;
  height: 430px;
  border-radius: 8px;
  border: 1px solid #263a45;
  overflow: hidden;
  background: #0d1a22;
}

.c04-cesium-host {
  position: absolute;
  inset: 0;
}

.c04-cesium-host :deep(.cesium-viewer-bottom) {
  display: none;
}

.c04-stage-tag {
  position: absolute;
  z-index: 2;
  left: 10px;
  top: 10px;
  padding: 3px 8px;
  border-radius: 4px;
  background: rgba(10, 26, 34, 0.82);
  border: 1px solid rgba(95, 168, 201, 0.32);
  color: #8fd0ec;
  font-size: 10px;
  pointer-events: none;
}

.c04-stage-actions {
  position: absolute;
  z-index: 3;
  right: 10px;
  top: 10px;
  display: flex;
  gap: 6px;

  button {
    padding: 5px 9px;
    border-radius: 5px;
    border: 1px solid rgba(95, 168, 201, 0.35);
    background: rgba(10, 26, 34, 0.82);
    color: #a7b7c0;
    font-size: 10px;
    cursor: pointer;

    &:hover {
      color: #e6eef2;
      border-color: rgba(95, 168, 201, 0.65);
    }
  }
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
      border: 2px solid #ffd166;
    }

    &.is-bbox {
      width: 14px;
      height: 9px;
      border: 1.5px dashed #ffd166;
    }
  }
}

.c04-hint {
  margin: 8px 0 0;
  font-size: 10px;
  line-height: 1.7;
  color: var(--muted);

  code {
    color: var(--primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
}

.c04-selected {
  margin: 8px 0 0;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid rgba(11, 110, 153, 0.3);
  background: rgba(11, 110, 153, 0.05);
  font-size: 10px;
  line-height: 1.6;
  color: var(--text-2);

  strong {
    color: var(--primary);
  }

  .is-in {
    color: var(--success);
    font-weight: 600;
  }

  .is-out {
    color: var(--muted);
    font-weight: 600;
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
    cursor: pointer;
    transition: border-color 0.16s ease, background 0.16s ease;

    &:hover,
    &.is-selected {
      border-color: var(--primary);
      background: rgba(11, 110, 153, 0.05);
    }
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

.c04-bbox-line {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-alt);
  margin-bottom: 6px;

  span {
    font-size: 9px;
    color: var(--muted);
  }

  strong {
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

.c04-drag-msg {
  margin: 0 0 10px;
  font-size: 10px;
  line-height: 1.6;
  color: var(--text-2);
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
  line-height: 1.7;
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
