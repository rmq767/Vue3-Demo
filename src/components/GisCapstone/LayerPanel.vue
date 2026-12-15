<template>
  <aside class="cap-panel cap-left">
    <header class="cap-panel-head">
      <div>
        <h2>数据接入管线</h2>
        <p>原始数据 → 结构校验 → CRS 归一 → 统一要素</p>
      </div>
      <span class="cap-chip cap-chip-live">LIVE</span>
    </header>

    <!-- 数据接入 -->
    <section class="cap-section">
      <div class="cap-section-title">
        <span>数据接入</span>
        <em>{{ sources.length }} 个来源</em>
      </div>
      <ul class="cap-sources">
        <li v-for="source in sources" :key="source.id" class="cap-source">
          <div class="cap-source-main">
            <strong>{{ source.name }}</strong>
            <span>{{ source.format }}</span>
          </div>
          <div class="cap-source-side">
            <span
              class="cap-crs"
              :class="{ 'is-warn': source.crs !== 'wgs84' }"
              :title="CRS_LABELS[source.crs]"
            >
              {{ CRS_SHORT_LABELS[source.crs] }}
            </span>
            <span class="cap-count">{{ source.count }} 条</span>
          </div>
        </li>
      </ul>
    </section>

    <!-- 图层控制 -->
    <section class="cap-section">
      <div class="cap-section-title">
        <span>图层控制</span>
        <em>统一 WGS84</em>
      </div>
      <ul class="cap-layers">
        <li v-for="layer in LAYER_METAS" :key="layer.key">
          <button
            type="button"
            class="cap-layer"
            :class="{ 'is-off': !visibility[layer.key] }"
            @click="emit('toggle-layer', layer.key)"
          >
            <i class="cap-dot" :style="{ background: layer.color }" />
            <span class="cap-layer-text">
              <strong>{{ layer.label }}</strong>
              <small>{{ layer.hint }}</small>
            </span>
            <span class="cap-count">{{ layerCounts[layer.key] ?? 0 }}</span>
            <span
              class="cap-switch"
              :class="{ 'is-on': visibility[layer.key] }"
              role="presentation"
            />
          </button>
        </li>
      </ul>

      <button
        type="button"
        class="cap-layer cap-layer-sub"
        :class="{ 'is-off': !offsetEnabled }"
        @click="emit('toggle-offset')"
      >
        <i class="cap-dot" style="background: #ff9f43" />
        <span class="cap-layer-text">
          <strong>GCJ-02 偏移对照</strong>
          <small>黄点 = 未纠偏直接落图的位置</small>
        </span>
        <span
          class="cap-switch"
          :class="{ 'is-on': offsetEnabled }"
          role="presentation"
        />
      </button>
    </section>

    <!-- 导入 GeoJSON -->
    <section class="cap-section">
      <div class="cap-section-title">
        <span>导入 GeoJSON</span>
        <em>在浏览器内完成解析</em>
      </div>

      <div class="cap-import-row">
        <label for="cap-import-crs">数据坐标系</label>
        <select
          id="cap-import-crs"
          :value="importCrs"
          @change="onCrsChange"
        >
          <option v-for="(label, code) in CRS_LABELS" :key="code" :value="code">
            {{ label }}
          </option>
        </select>
      </div>

      <input
        ref="fileInput"
        type="file"
        accept=".geojson,.json,application/geo+json,application/json"
        hidden
        @change="onFileChange"
      />
      <div
        class="cap-drop"
        role="button"
        tabindex="0"
        @click="fileInput?.click()"
        @keydown.enter="fileInput?.click()"
        @dragover.prevent
        @drop.prevent="onDrop"
      >
        <strong>点击选择或拖入文件</strong>
        <span>支持 .geojson / .json（点、线、面及 Multi 类型）</span>
      </div>
      <button
        type="button"
        class="cap-ghost-btn"
        @click="emit('import-demo')"
      >
        加载示例：井场围栏 + 巡检路线
      </button>

      <p
        v-if="importMessage"
        class="cap-import-msg"
        :class="`is-${importMessage.tone}`"
      >
        {{ importMessage.text }}
      </p>
    </section>

    <!-- 质量报告 -->
    <section class="cap-section">
      <div class="cap-section-title">
        <span>质量报告</span>
        <em>校验后入库</em>
      </div>
      <div class="cap-quality">
        <div title="MultiPolygon 拆分后，要素数可能大于原始条目">
          <span>原始条目</span>
          <strong>{{ quality.total }}</strong>
        </div>
        <div>
          <span>统一要素</span>
          <strong>{{ quality.valid }}</strong>
        </div>
        <div :class="{ 'is-bad': quality.errors > 0 }">
          <span>问题</span>
          <strong>{{ quality.errors + quality.warnings }}</strong>
        </div>
      </div>

      <ul v-if="quality.issues.length" class="cap-issues">
        <li
          v-for="(item, index) in quality.issues.slice(0, 5)"
          :key="`${item.code}-${index}`"
          :class="`is-${item.level}`"
        >
          <span>{{ item.ref ?? "全局" }}</span>
          {{ item.message }}
        </li>
      </ul>
      <p v-else-if="quality.valid === 0" class="cap-empty-note">
        还没有要素：实现核心函数后，数据会自动流入图层与这里。
      </p>
      <p v-else class="cap-ok">全部数据通过结构与坐标校验。</p>
    </section>

    <!-- 模板提示：把「你要补什么」直接写在页面上，和 GisLearn L13/L14 的任务清单一致 -->
    <div class="cap-template-box">
      <strong>本课是模板，由你来补 4 个核心函数</strong>
      <ul class="cap-tasks">
        <li>核心 1 · shared/crs.ts：toWgs84 / fromWgs84 / offsetMeters</li>
        <li>核心 2 · shared/dataset.ts：buildCapstoneDataset</li>
        <li>核心 3 · shared/dataset.ts：parseGeoJson</li>
        <li>核心 4 · shared/dataset.ts：buildQualityReport</li>
      </ul>
      <p>每个 TODO 上方都有步骤、常见坑和验收标准。</p>
    </div>
  </aside>
</template>

<script setup lang="ts">
/**
 * LayerPanel.vue：阶段 1（空间数据接入）的左侧工作面板
 *
 * 只负责「展示 + 把用户操作抛给父组件」，不自己改数据：
 *   - 数据接入：展示每个数据源的名字、格式、原始坐标系、要素条数；
 *   - 图层控制：每一行点击后 emit("toggle-layer", key)，由父组件改 visibility；
 *   - 偏移对照：单独一个开关，演示 GCJ-02 不纠偏会偏多少；
 *   - 导入 GeoJSON：选文件 / 拖拽文件 → emit("import-file", file)；
 *     选中的坐标系通过 v-model:import-crs 双向同步给父组件；
 *   - 质量报告：直接展示父组件算好的 QualityReport。
 */
import { ref } from "vue";
import {
  CRS_LABELS,
  CRS_SHORT_LABELS,
  LAYER_METAS,
  type CrsCode,
  type ImportMessage,
  type LayerKey,
  type QualityReport,
  type SourceSummary,
} from "@/views/GisCapstone/shared/types";

// 这些 props 全部由 C01 传入：面板本身不持有业务数据，方便复用到别的项目
defineProps<{
  sources: SourceSummary[];
  quality: QualityReport;
  visibility: Record<LayerKey, boolean>;
  layerCounts: Record<LayerKey, number>;
  offsetEnabled: boolean;
  importCrs: CrsCode;
  importMessage: ImportMessage | null;
}>();

const emit = defineEmits<{
  "toggle-layer": [layer: LayerKey];
  "toggle-offset": [];
  "update:importCrs": [crs: CrsCode];
  "import-file": [file: File];
  "import-demo": [];
}>();

const fileInput = ref<HTMLInputElement | null>(null);

/** 下拉框切换导入坐标系：通过 v-model:import-crs 回传给父组件 */
function onCrsChange(event: Event): void {
  emit("update:importCrs", (event.target as HTMLSelectElement).value as CrsCode);
}

/** 选择文件后只负责把 File 抛给父组件，读取和解析都在父组件完成 */
function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) emit("import-file", file);
  // 清空 value，否则再次选择同一个文件不会触发 change 事件
  input.value = "";
}

/** 拖拽导入：取第一个文件，处理逻辑与选择文件相同 */
function onDrop(event: DragEvent): void {
  const file = event.dataTransfer?.files?.[0];
  if (file) emit("import-file", file);
}
</script>
