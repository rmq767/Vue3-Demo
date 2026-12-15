<template>
  <aside class="cap-panel cap-right">
    <template v-if="feature">
      <header class="cap-panel-head">
        <div>
          <span class="cap-kind" :class="`is-${feature.kind}`">
            {{ KIND_LABELS[feature.kind] }}
          </span>
          <h2>{{ feature.name }}</h2>
          <p>{{ feature.id }} · {{ geometryText }}</p>
        </div>
        <button
          type="button"
          class="cap-icon-btn"
          aria-label="取消选中"
          @click="emit('close')"
        >
          ✕
        </button>
      </header>

      <section class="cap-section">
        <div class="cap-section-title">
          <span>数据血缘</span>
          <em>从哪来、怎么转</em>
        </div>
        <div class="cap-kv">
          <div>
            <span>数据来源</span>
            <strong>{{ feature.sourceName }}</strong>
          </div>
          <div>
            <span>来源标识</span>
            <strong>{{ feature.sourceId }}</strong>
          </div>
          <div>
            <span>原始坐标系</span>
            <strong>
              <i class="cap-crs" :class="{ 'is-warn': feature.sourceCrs !== 'wgs84' }">
                {{ CRS_LABELS[feature.sourceCrs] }}
              </i>
            </strong>
          </div>
          <div v-if="rawCoordText">
            <span>原始坐标</span>
            <strong>{{ rawCoordText }}</strong>
          </div>
          <div>
            <span>入库坐标（WGS84）</span>
            <strong>{{ wgsCoordText }}</strong>
          </div>
          <div v-if="offsetText">
            <span>纠偏位移</span>
            <strong class="is-accent">{{ offsetText }}</strong>
          </div>
        </div>
      </section>

      <section class="cap-section">
        <div class="cap-section-title">
          <span>要素属性</span>
          <em>{{ attributeEntries.length }} 个字段</em>
        </div>
        <div v-if="attributeEntries.length" class="cap-attr-table">
          <div v-for="[key, value] in attributeEntries" :key="key">
            <span>{{ key }}</span>
            <strong>{{ displayValue(value) }}</strong>
          </div>
        </div>
        <p v-else class="cap-ok">这条要素没有属性字段。</p>
      </section>

      <div class="cap-inspector-actions">
        <button type="button" class="cap-primary-btn" @click="emit('focus')">
          定位到该要素
        </button>
        <button type="button" class="cap-ghost-btn" @click="emit('close')">
          取消选中
        </button>
      </div>
    </template>

    <template v-else>
      <header class="cap-panel-head">
        <div>
          <h2>要素检查器</h2>
          <p>点选地图上的要素，查看它的数据血缘</p>
        </div>
      </header>

      <div class="cap-empty">
        <div class="cap-empty-ring" />
        <strong>还没有选中要素</strong>
        <p>
          当前是模板状态：先实现 shared/crs.ts 与 shared/dataset.ts 里的 4 个核心函数，
          地图上就会出现井位、站场、管线和省界。
        </p>
        <p>
          实现后：点击地图上的井位（圆点）、站场（方块）或集输管线查看数据血缘，
          也可以导入一份自己的 GeoJSON。
        </p>
      </div>

      <section class="cap-section">
        <div class="cap-section-title">
          <span>本阶段选型</span>
          <em>纯 Cesium</em>
        </div>
        <div class="cap-engine-note">
          <strong>为什么阶段 1 不用 Three？</strong>
          <p>
            本阶段的数据都是 WGS84 经纬度，需要地球底图、拾取与相机飞行，纯 Cesium 一个引擎闭环就能搞定。
            Three 没有经纬度与地形，更适合阶段 3 里不需要地理配准的设备、地层等局部精细场景。
          </p>
        </div>
      </section>

      <section class="cap-section">
        <div class="cap-section-title">
          <span>数据管道</span>
          <em>每个要素都走这五步</em>
        </div>
        <ol class="cap-flow">
          <li v-for="(step, index) in FLOW_STEPS" :key="step.title">
            <i>{{ index + 1 }}</i>
            <div>
              <strong>{{ step.title }}</strong>
              <span>{{ step.desc }}</span>
            </div>
          </li>
        </ol>
      </section>
    </template>
  </aside>
</template>

<script setup lang="ts">
/**
 * FeatureInspector.vue：阶段 1 的右侧「要素检查器」
 *
 * 选中的要素是 null 时，展示空态和「数据管道五步」说明；
 * 选中要素后，按「来源 → 原始坐标 → WGS84 坐标 → 纠偏位移 → 要素属性」
 * 的顺序展示它的数据血缘，避免只有一堆看不懂的字段。
 */
import { computed } from "vue";
import { formatLonLat, offsetMeters } from "@/views/GisCapstone/shared/crs";
import {
  CRS_LABELS,
  KIND_LABELS,
  type AttributeValue,
  type MapFeature,
} from "@/views/GisCapstone/shared/types";

const props = defineProps<{
  feature: MapFeature | null;
}>();

const emit = defineEmits<{
  focus: [];
  close: [];
}>();

/** 空态里展示的数据管道：让学习者知道每个要素进图之前经历了什么 */
const FLOW_STEPS = [
  { title: "原始数据接入", desc: "台账 / POI / GeoJSON，保留原始坐标系" },
  { title: "结构与范围校验", desc: "空几何、非法坐标、重复 id 进入质量报告" },
  { title: "坐标归一化", desc: "GCJ-02 / BD-09 统一纠偏到 WGS84" },
  { title: "关联补全", desc: "管网按端点 id 补出几何，形成统一要素" },
  { title: "图层渲染", desc: "按图层显隐、按语义着色，支持拾取与追溯" },
];

/** 几何摘要：告诉用户这是点、线还是面，有多少个顶点 */
const geometryText = computed(() => {
  const feature = props.feature;
  if (!feature) return "";
  if (feature.geometry.type === "point") return "点要素";
  if (feature.geometry.type === "polyline") {
    return `线要素 · ${feature.geometry.positions.length} 个顶点`;
  }
  return `面要素 · ${feature.geometry.rings[0]?.length ?? 0} 个顶点`;
});

/** 原始坐标（只有点要素保留了 rawLonLat，线 / 面不强行展示原始坐标） */
const rawCoordText = computed(() => {
  const raw = props.feature?.rawLonLat;
  return raw ? formatLonLat(raw) : "";
});

/** 入库后的 WGS84 坐标：点取自身，线 / 面取代表点 */
const wgsCoordText = computed(() => {
  const feature = props.feature;
  if (!feature) return "";
  if (feature.geometry.type === "point") {
    return formatLonLat(feature.geometry.position);
  }
  return formatLonLat({ lon: feature.lon, lat: feature.lat });
});

/**
 * 纠偏位移：只对「原始坐标系不是 WGS84、且是点要素」的数据展示。
 * 例：站场原始坐标是 GCJ-02，入库时被转到 WGS84，两个位置差了几百米。
 */
const offsetText = computed(() => {
  const feature = props.feature;
  if (!feature?.rawLonLat || feature.geometry.type !== "point") return "";
  if (feature.sourceCrs === "wgs84") return "";
  const meters = offsetMeters(feature.rawLonLat, feature.geometry.position);
  return `${meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`}（已纠偏）`;
});

const attributeEntries = computed(() =>
  props.feature ? Object.entries(props.feature.attributes) : [],
);

function displayValue(value: AttributeValue): string {
  if (value === null || value === "") return "—";
  return String(value);
}
</script>
