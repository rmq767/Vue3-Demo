<!-- prettier-ignore -->
/**
 * GisCapstone · 阶段 1：空间数据接入与坐标归一（模板，由你来补核心函数）
 *
 * ============ 这一阶段在干什么（人话版） ============
 *
 * 前面 L01–L14 学的是「单个零件」怎么画、怎么点、怎么动。
 * 工程里第一步不是画图，而是让数据能「干干净净地进来」——这就是空间数据接入管线：
 *
 *   井位台账（WGS84）
 *   站场标注（高德 GCJ-02）  →  校验 → 坐标归一 → 统一要素 → 图层渲染
 *   管网台账（只有端点 ID）  ↗
 *   省界 GeoJSON（面）       ↗
 *
 * 本页把整条数据管道做成看得见、点得着、导得进的一体化工作台：
 *   - 4 类数据源、5 个图层、1 套统一 MapFeature 模型；
 *   - 点任意要素，右侧看它的数据来源、原始坐标、纠偏位移与要素属性；
 *   - 可切换「GCJ-02 偏移对照」，亲眼看到不纠偏会偏几百米；
 *   - 可导入自己的 GeoJSON（选择坐标系），自动校验并生成质量报告；
 *   - 底图可切换 / 可离线（无底图时数据仍可读）。
 *
 * ============ 已给出（不用改） ============
 *   - 页面布局、暗色 HUD 样式（本页 + LayerPanel / FeatureInspector）
 *   - Cesium 场景与图层渲染 / 拾取 / 视角 / 底图切换（DataMap.vue + mapScene.ts）
 *   - 原始台账数据（shared/rawData.ts）与统一类型（shared/types.ts）
 *   - 坐标转换的调用链、GeoJSON 导入交互、质量报告展示、选中与定位联动
 *   - 几何转换辅助：convertGeometry / normalizePosition / normalizeRing
 *   - 中文要素属性格式化：wellAttributes / stationAttributes / pipelineAttributes
 *
 * ============ 你要补（4 个核心函数，都在 shared/ 里） ============
 *   核心 1：shared/crs.ts
 *     toWgs84 / fromWgs84 / offsetMeters
 *     （坐标归一化 + 偏移距离计算；文件里有公式和步骤）
 *   核心 2：shared/dataset.ts
 *     buildCapstoneDataset
 *     （井位校验入库、站场 GCJ-02 纠偏、管网按端点 id 关联、省界解析、sources 摘要）
 *   核心 3：shared/dataset.ts
 *     parseGeoJson
 *     （任意 GeoJSON 的解析、坐标归一、Multi 拆分、重复 id 处理、问题记录）
 *   核心 4：shared/dataset.ts
 *     buildQualityReport
 *     （按类型统计要素数 + 统计 errors / warnings）
 *
 * 每个 TODO 上方都有「步骤 / 常见坑 / 验收」，照着做即可；
 * 做完后把 shared/*.test.ts 里的 describe.skip 改成 describe 跑单测验收。
 *
 * ============ 验收标准 ============
 *   1. 页面出现 53 个要素：省界 4 + 井位 29 + 站场 8 + 管网 12，质量报告 0 问题；
 *   2. 单击井位或点「定位到该要素」能飞到井位，右侧显示数据来源、原始坐标、纠偏位移与属性；
 *   3. 打开「GCJ-02 偏移对照」，井位旁出现橙色偏移点，偏移量在几百米；
 *   4. 点「加载示例」导入 2 条要素，质量报告显示 52 原始条目 / 55 统一要素；
 *   5. 导入非法坐标或非 GeoJSON 文件时，质量报告 / 提示能给出具体问题；
 *   6. 卸载页面无报错、无 WebGL 内存持续增长。
 *
 * ============ 引擎选型 ============
 * 本页选「纯 Cesium」：数据本身是 WGS84 经纬度，需要地球、底图、拾取与相机飞行，
 * 一个引擎闭环就够；Three 没有地理配准与地形，留给阶段 3 不需要经纬度的局部精细场景。
 * 判断依据见 docs/GIS引擎选型决策.md：默认纯 Cesium 起步，双引擎是成本递增。
 *
 * ============ 代码阅读顺序 ============
 *   1. shared/types.ts       先看统一数据模型 MapFeature 长什么样
 *   2. shared/rawData.ts     看原始数据有多「乱」：坐标系不同、管网只有端点 id
 *   3. shared/crs.ts         核心 1：坐标怎么转、偏移怎么算
 *   4. shared/dataset.ts     核心 2/3/4：数据怎么归一化成 MapFeature
 *   5. components/GisCapstone/mapScene.ts   图层怎么画、怎么拾取（已给出）
 *   6. views/GisCapstone/C01.vue            页面怎么把状态和交互串起来
 */
<template>
  <div class="cap1-page">
    <DataMap
      ref="mapRef"
      @ready="onMapReady"
      @select="onSelect"
      @cursor="onCursor"
    />

    <!-- 顶部栏 -->
    <header class="cap1-topbar">
      <div class="cap1-brand">
        <button type="button" class="cap1-back" @click="goOverview">
          GisCapstone
        </button>
        <span class="cap1-sep">/</span>
        <div class="cap1-title">
          <h1>阶段 1 · 数据接入与坐标归一</h1>
          <p>多源数据 → 结构校验 → CRS 归一（WGS84） → 统一要素图层</p>
        </div>
        <span class="cap1-badge">示例数据</span>
        <span class="cap1-badge is-engine">纯 Cesium</span>
      </div>

      <div class="cap1-stats">
        <div>
          <span>统一要素</span>
          <strong>{{ quality.valid }}</strong>
        </div>
        <div>
          <span>数据源</span>
          <strong>{{ sources.length }}</strong>
        </div>
        <div :class="{ 'is-bad': quality.errors > 0 }">
          <span>质量报告</span>
          <strong>{{ quality.errors + quality.warnings }}</strong>
        </div>
        <div>
          <span>基准坐标系</span>
          <strong class="is-small">WGS84</strong>
        </div>
      </div>

      <div class="cap1-basemap" role="group" aria-label="底图切换">
        <span>底图</span>
        <button
          v-for="item in BASEMAPS"
          :key="item.value"
          type="button"
          :class="{ 'is-active': basemap === item.value }"
          @click="changeBasemap(item.value)"
        >
          {{ item.label }}
        </button>
      </div>
    </header>

    <!-- 左侧：数据接入 / 图层 / 导入 / 质量报告 -->
    <LayerPanel
      v-model:import-crs="importCrs"
      :sources="sources"
      :quality="quality"
      :visibility="visibility"
      :layer-counts="layerCounts"
      :offset-enabled="offsetEnabled"
      :import-message="importMessage"
      @toggle-layer="toggleLayer"
      @toggle-offset="toggleOffset"
      @import-file="handleImportFile"
      @import-demo="importDemo"
    />

    <!-- 右侧：要素检查器 -->
    <FeatureInspector
      :feature="selectedFeature"
      @focus="focusSelected"
      @close="clearSelection"
    />

    <!-- 地图上的快捷视角与图例 -->
    <div class="cap1-map-tools">
      <div class="cap1-view-btns">
        <button type="button" @click="flyToRegion('province')">全省</button>
        <button type="button" @click="flyToRegion('field')">示例区域</button>
      </div>
      <div class="cap1-legend">
        <span><i class="is-dot" style="background: #63b98a" />井位·正常</span>
        <span><i class="is-dot" style="background: #d6a24c" />井位·预警</span>
        <span><i class="is-dot" style="background: #7c8e98" />井位·停产</span>
        <span><i class="is-square" style="background: #d6a24c" />站场</span>
        <span><i class="is-line" style="background: #2dd4bf" />原料气</span>
        <span><i class="is-line" style="background: #60a5fa" />采出水</span>
      </div>
    </div>

    <!-- 底部状态栏 -->
    <footer class="cap1-statusbar">
      <span>鼠标：{{ cursorText }}</span>
      <span>视高：{{ cameraHeightText }}</span>
      <span>底图：{{ basemapLabel }}</span>
      <span class="cap1-status-right">
        WGS84 / CGCS2000 基准 · 示例数据仅用于验证技术链路
      </span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, shallowRef } from "vue";
import { useRouter } from "vue-router";
import DataMap from "@/components/GisCapstone/DataMap.vue";
import FeatureInspector from "@/components/GisCapstone/FeatureInspector.vue";
import LayerPanel from "@/components/GisCapstone/LayerPanel.vue";
import type { MapCursor } from "@/components/GisCapstone/mapScene";
import type { BasemapKind } from "@/utils/gis/cesiumViewer";
import { formatLonLat } from "./shared/crs";
import {
  buildCapstoneDataset,
  buildQualityReport,
  parseGeoJson,
} from "./shared/dataset";
import { DEMO_IMPORT_GEOJSON } from "./shared/rawData";
import {
  CRS_SHORT_LABELS,
  type CrsCode,
  type DataIssue,
  type ImportMessage,
  type LayerKey,
  type MapFeature,
  type SourceSummary,
} from "./shared/types";

const router = useRouter();

const BASEMAPS: { value: BasemapKind; label: string }[] = [
  { value: "none", label: "无底图" },
  { value: "arcgis-imagery", label: "卫星影像" },
];

const mapRef = ref<InstanceType<typeof DataMap> | null>(null);

/** 内置示例数据集：挂载一次即可，纯计算，不依赖网络 */
const dataset = buildCapstoneDataset();

/** 内置要素（省界 / 井位 / 站场 / 管网），用 shallowRef 避免深度代理大数组 */
const baseFeatures = shallowRef<MapFeature[]>(dataset.features);
const importedFeatures = shallowRef<MapFeature[]>([]);
const importedIssues = shallowRef<DataIssue[]>([]);
const importSources = shallowRef<SourceSummary[]>([]);

const importCrs = ref<CrsCode>("wgs84");
const importMessage = ref<ImportMessage | null>(null);

const visibility = reactive<Record<LayerKey, boolean>>({
  boundary: true,
  wells: true,
  stations: true,
  pipelines: true,
  imported: true,
});

const offsetEnabled = ref(false);
const basemap = ref<BasemapKind>("none");
const selectedId = ref<string | null>(null);
const cursor = ref<MapCursor | null>(null);
const cameraHeight = ref(0);

const allFeatures = computed<MapFeature[]>(() => [
  ...baseFeatures.value,
  ...importedFeatures.value,
]);

const selectedFeature = computed(
  () => allFeatures.value.find((item) => item.id === selectedId.value) ?? null,
);

const sources = computed<SourceSummary[]>(() => [
  ...dataset.sources,
  ...importSources.value,
]);

const quality = computed(() => {
  const importedRaw = importSources.value.reduce(
    (sum, source) => sum + source.rawCount,
    0,
  );
  return buildQualityReport(
    allFeatures.value,
    [...dataset.issues, ...importedIssues.value],
    dataset.totalRaw + importedRaw,
  );
});

const layerCounts = computed<Record<LayerKey, number>>(() => {
  const counts: Record<LayerKey, number> = {
    boundary: 0,
    wells: 0,
    stations: 0,
    pipelines: 0,
    imported: importedFeatures.value.length,
  };
  for (const feature of baseFeatures.value) {
    counts[feature.layer] += 1;
  }
  return counts;
});

const cursorText = computed(() =>
  cursor.value ? formatLonLat(cursor.value) : "移动鼠标读取经纬度",
);

const cameraHeightText = computed(() => {
  const height = cameraHeight.value;
  if (!height) return "—";
  return height >= 1000
    ? `${(height / 1000).toFixed(1)} km`
    : `${Math.round(height)} m`;
});

const basemapLabel = computed(() =>
  basemap.value === "none" ? "无底图（离线可读）" : "ArcGIS 卫星（WGS84）",
);

function baseLayer(layer: LayerKey): MapFeature[] {
  return baseFeatures.value.filter((feature) => feature.layer === layer);
}

/** 场景建好后把四类内置图层一次性灌进去 */
function onMapReady(): void {
  const map = mapRef.value;
  if (!map) return;
  map.setLayer("boundary", baseLayer("boundary"));
  map.setLayer("wells", baseLayer("wells"));
  map.setLayer("stations", baseLayer("stations"));
  map.setLayer("pipelines", baseLayer("pipelines"));
  map.setLayer("imported", importedFeatures.value);
  (Object.keys(visibility) as LayerKey[]).forEach((key) => {
    map.setLayerVisible(key, visibility[key]);
  });
  map.setOffsetComparison(baseLayer("wells"), offsetEnabled.value);
}

function onSelect(featureId: string | null): void {
  selectedId.value = featureId;
}

function onCursor(next: MapCursor | null): void {
  cursor.value = next;
  if (next) cameraHeight.value = next.cameraHeight;
}

function toggleLayer(layer: LayerKey): void {
  visibility[layer] = !visibility[layer];
  mapRef.value?.setLayerVisible(layer, visibility[layer]);
  // 图层被关掉时，检查器里也不该继续显示该图层的要素
  if (!visibility[layer] && selectedFeature.value?.layer === layer) {
    selectedId.value = null;
  }
}

function toggleOffset(): void {
  offsetEnabled.value = !offsetEnabled.value;
  mapRef.value?.setOffsetComparison(baseLayer("wells"), offsetEnabled.value);
}

function changeBasemap(kind: BasemapKind): void {
  basemap.value = kind;
  mapRef.value?.setBasemap(kind);
}

function flyToRegion(region: "province" | "field"): void {
  mapRef.value?.flyToRegion(region);
}

function focusFeature(feature: MapFeature): void {
  selectedId.value = feature.id;
  mapRef.value?.select(feature.id);
  mapRef.value?.flyToFeature(feature);
}

function focusSelected(): void {
  const feature = selectedFeature.value;
  if (feature) focusFeature(feature);
}

function clearSelection(): void {
  selectedId.value = null;
  mapRef.value?.select(null);
}

/** 导入要素 id 可能与已有要素冲突，统一补后缀（Cesium Entity id 不允许重复） */
function ensureUniqueIds(
  features: MapFeature[],
  taken: Set<string>,
): MapFeature[] {
  return features.map((feature) => {
    let id = feature.id;
    let suffix = 2;
    while (taken.has(id)) {
      id = `${feature.id}-${suffix}`;
      suffix += 1;
    }
    taken.add(id);
    return id === feature.id ? feature : { ...feature, id };
  });
}

function applyImport(parsed: unknown, label: string, crs: CrsCode): void {
  const sourceId = `import-${importSources.value.length + 1}`;
  const result = parseGeoJson(parsed, {
    sourceId,
    sourceName: `导入：${label}`,
    crs,
  });

  if (!result.features.length) {
    importedIssues.value = [...importedIssues.value, ...result.issues];
    importMessage.value = {
      tone: "error",
      text: `导入失败：${result.issues[0]?.message ?? "没有可用要素"}`,
    };
    return;
  }

  const taken = new Set(allFeatures.value.map((feature) => feature.id));
  const merged = ensureUniqueIds(result.features, taken);
  importedFeatures.value = [...importedFeatures.value, ...merged];
  importedIssues.value = [...importedIssues.value, ...result.issues];
  importSources.value = [
    ...importSources.value,
    {
      id: sourceId,
      name: `导入：${label}`,
      format: "GeoJSON 文件",
      crs,
      layer: "imported",
      rawCount: result.rawCount,
      count: merged.length,
    },
  ];

  visibility.imported = true;
  mapRef.value?.setLayer("imported", importedFeatures.value);
  mapRef.value?.setLayerVisible("imported", true);

  const problems = result.issues.length;
  importMessage.value = problems
    ? {
        tone: "warn",
        text: `已导入 ${merged.length} 条要素，另有 ${problems} 条问题已记入质量报告。`,
      }
    : {
        tone: "ok",
        text: `已导入 ${merged.length} 条要素，坐标已按 ${CRS_SHORT_LABELS[crs]} → WGS84 归一。`,
      };

  // 导入后自动定位到第一条，避免「导进来了却找不到」
  focusFeature(merged[0]);
}

async function handleImportFile(file: File): Promise<void> {
  try {
    const text = await file.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      importMessage.value = {
        tone: "error",
        text: `JSON 解析失败：${(error as Error).message}`,
      };
      return;
    }
    applyImport(parsed, file.name, importCrs.value);
  } catch (error) {
    importMessage.value = {
      tone: "error",
      text: `读取文件失败：${(error as Error).message}`,
    };
  }
}

function importDemo(): void {
  applyImport(DEMO_IMPORT_GEOJSON, "示例：井场围栏 + 巡检路线", "wgs84");
}

function goOverview(): void {
  router.push("/GisCapstone");
}
</script>

<style lang="scss" src="@/components/GisCapstone/panel.scss"></style>

<style scoped lang="scss">
.cap1-page {
  --bg: #08141b;
  --panel: rgba(18, 30, 37, 0.9);
  --panel-solid: #14222b;
  --border: #263a45;
  --border-strong: #33505e;
  --text: #e6eef2;
  --text-2: #a7b7c0;
  --muted: #7c8e98;
  --primary: #5fa8c9;
  --success: #63b98a;
  --warning: #d6a24c;
  --danger: #d97a70;

  position: relative;
  height: 100vh;
  overflow: hidden;
  background: var(--bg);
  color: var(--text);
  font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;

  /* 地图铺满整屏，面板浮在上面 */
  :deep(.cap-data-map) {
    position: absolute;
    inset: 0;
  }
}

.cap1-topbar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 20px;
  height: 68px;
  padding: 0 20px;
  background: linear-gradient(
    180deg,
    rgba(8, 20, 27, 0.96),
    rgba(8, 20, 27, 0.72)
  );
  border-bottom: 1px solid rgba(38, 58, 69, 0.7);
  backdrop-filter: blur(8px);
}

.cap1-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.cap1-back {
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: rgba(30, 43, 50, 0.7);
  color: var(--primary);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    color 0.16s ease;

  &:hover {
    border-color: var(--primary);
  }
}

.cap1-sep {
  color: var(--muted);
  font-size: 12px;
}

.cap1-title {
  min-width: 0;

  h1 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: 0.02em;
    white-space: nowrap;
  }

  p {
    margin: 2px 0 0;
    font-size: 10px;
    color: var(--muted);
    white-space: nowrap;
  }
}

.cap1-badge {
  flex: none;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(214, 162, 76, 0.14);
  border: 1px solid rgba(214, 162, 76, 0.35);
  color: var(--warning);
  font-size: 10px;

  &.is-engine {
    background: rgba(95, 168, 201, 0.14);
    border-color: rgba(95, 168, 201, 0.4);
    color: var(--primary);
  }
}

.cap1-stats {
  display: flex;
  align-items: stretch;
  gap: 10px;

  div {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 12px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: rgba(20, 34, 43, 0.72);
  }

  span {
    font-size: 9px;
    color: var(--muted);
    letter-spacing: 0.04em;
  }

  strong {
    font-size: 18px;
    font-weight: 600;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;

    &.is-small {
      font-size: 12px;
      padding-top: 4px;
    }
  }

  .is-bad strong {
    color: var(--danger);
  }
}

.cap1-basemap {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px 4px 10px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: rgba(20, 34, 43, 0.72);

  span {
    font-size: 10px;
    color: var(--muted);
  }

  button {
    padding: 5px 9px;
    border-radius: 5px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--text-2);
    font-size: 11px;
    cursor: pointer;
    transition: all 0.16s ease;

    &:hover {
      color: var(--text);
    }

    &.is-active {
      background: rgba(95, 168, 201, 0.18);
      border-color: rgba(95, 168, 201, 0.45);
      color: var(--primary);
    }
  }
}

.cap1-map-tools {
  position: absolute;
  left: 352px;
  right: 368px;
  bottom: 40px;
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  pointer-events: none;
}

.cap1-view-btns {
  display: flex;
  gap: 6px;
  pointer-events: auto;

  button {
    padding: 6px 12px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--panel);
    color: var(--text-2);
    font-size: 11px;
    cursor: pointer;
    backdrop-filter: blur(8px);
    transition: all 0.16s ease;

    &:hover {
      border-color: var(--primary);
      color: var(--primary);
    }
  }
}

.cap1-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--panel);
  backdrop-filter: blur(8px);
  font-size: 10px;
  color: var(--text-2);
  pointer-events: auto;

  span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }

  i {
    display: inline-block;

    &.is-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      box-shadow: 0 0 0 1.5px #0b1216;
    }

    &.is-square {
      width: 9px;
      height: 9px;
      border-radius: 2px;
      box-shadow: 0 0 0 1.5px #0b1216;
    }

    &.is-line {
      width: 14px;
      height: 2.5px;
      border-radius: 2px;
    }
  }
}

.cap1-statusbar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 18px;
  height: 28px;
  padding: 0 16px;
  background: rgba(8, 20, 27, 0.94);
  border-top: 1px solid rgba(38, 58, 69, 0.7);
  font-size: 10px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;

  .cap1-status-right {
    margin-left: auto;
  }
}

@media (max-width: 1440px) {
  .cap1-stats {
    display: none;
  }
}

@media (max-width: 1180px) {
  .cap1-map-tools {
    left: 16px;
    right: 16px;
  }

  .cap1-legend {
    display: none;
  }
}

@media (max-width: 1100px) {
  .cap1-page {
    display: flex;
    flex-direction: column;
    height: auto;
    min-height: 100vh;
    padding: 56px 0 28px;
    overflow-y: auto;

    :deep(.cap-data-map) {
      position: relative;
      inset: auto;
      order: 1;
      flex: none;
      height: 52vh;
      min-height: 340px;
    }

    :deep(.cap-left) {
      order: 2;
    }

    :deep(.cap-right) {
      order: 3;
    }
  }

  .cap1-topbar {
    position: fixed;
    height: 56px;
    padding: 0 12px;
    gap: 10px;
  }

  .cap1-title p {
    display: none;
  }

  .cap1-basemap {
    margin-left: auto;
  }

  .cap1-map-tools {
    position: absolute;
    top: 68px;
    left: 12px;
    right: 12px;
    bottom: auto;
    z-index: 5;
    display: flex;
  }

  .cap1-statusbar {
    position: static;
    order: 4;
    height: auto;
    min-height: 28px;
    margin-top: 12px;
    padding: 7px 12px;
    flex-wrap: wrap;
    gap: 6px 12px;

    .cap1-status-right {
      margin-left: 0;
    }
  }
}

@media (max-width: 760px) {
  .cap1-badge,
  .cap1-sep {
    display: none;
  }

  .cap1-title h1 {
    font-size: 13px;
  }

  .cap1-basemap > span {
    display: none;
  }
}
</style>

