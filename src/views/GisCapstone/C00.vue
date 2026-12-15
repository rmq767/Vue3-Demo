<!-- prettier-ignore -->
/**
 * GisCapstone · 阶段 0：技术选型与工程基线（已给出）
 *
 * 课程意图：
 *   动手之前先把技术基线定清楚，避免后面反复返工：
 *     - 数据走什么模型、坐标怎么统一（入库统一 WGS84）；
 *     - 引擎怎么选（默认纯 Cesium，何时 Cesium + Three，何时纯 Three）；
 *     - 渲染层与业务怎么隔离（MapFeature + 适配层，不把引擎 API 散落各处）；
 *     - 质量门槛怎么量化（类型检查、单测、浏览器实测、卸载无残留）。
 *   本页把这些内容做成可勾选的技术基线检查表，确认后进入阶段 1。
 *   引擎选型依据 docs/GIS引擎选型决策.md；样例坐标漂移是用 shared/crs.ts 实时算的。
 */
<template>
  <div class="cs-page cap0">
    <header class="cs-topbar">
      <a class="cs-brand" href="#/GisCapstone" @click.prevent="go('/GisCapstone')">
        <i />
        GisCapstone
      </a>
      <div class="cs-crumb">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <span>/</span>
        <span>阶段 0 · 技术选型与工程基线</span>
      </div>
      <nav class="cs-nav">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <button type="button" class="is-active">阶段 0</button>
        <button type="button" @click="go('/GisCapstone/C01')">阶段 1 · 数据接入</button>
      </nav>
    </header>

    <main class="cap0-main">
      <section class="cap0-head">
        <div>
          <span class="cap0-kicker">STAGE 00 · 技术基线</span>
          <h1>技术选型与工程基线</h1>
          <p>
            动手写代码之前，先把技术边界定清楚：坐标与数据模型怎么统一、
            引擎按什么标准选、渲染层怎么隔离、质量门槛怎么量化。
            这一步偷懒，后面会在坐标错位、脏数据、引擎耦合上成倍还回来。
          </p>
        </div>
        <div class="cap0-head-tags">
          <span class="cs-tag is-success">已给出</span>
          <span class="cs-tag">引擎决策树</span>
          <span class="cs-tag">坐标系基准</span>
          <span class="cs-tag">渲染层边界</span>
          <span class="cs-tag">质量门槛</span>
        </div>
      </section>

      <div class="cap0-grid">
        <!-- 左列 -->
        <div class="cap0-col">
          <section class="cs-card cap0-card">
            <div class="cs-section-head">
              <div>
                <h2>技术目标</h2>
                <p>把「做一个 GIS 页面」拆成可验证的技术约束。</p>
              </div>
            </div>
            <blockquote class="cap0-quote">
              “数据可归一、可校验、可追溯；渲染层可替换；引擎按决策树选择，不靠拍脑袋。”
            </blockquote>
            <div class="cap0-req-list">
              <article v-for="item in REQUIREMENTS" :key="item.no" class="cap0-req">
                <i>{{ item.no }}</i>
                <div>
                  <strong>{{ item.title }}</strong>
                  <p>{{ item.desc }}</p>
                </div>
              </article>
            </div>
          </section>

          <section class="cs-card cap0-card">
            <div class="cs-section-head">
              <div>
                <h2>技术基线检查</h2>
                <p>五项基线全部确认后再进入阶段 1；点一下即可勾选。</p>
              </div>
              <em>{{ doneCount }} / {{ checks.length }} 已确认</em>
            </div>

            <div class="cap0-progress">
              <i :style="{ width: `${(doneCount / checks.length) * 100}%` }" />
            </div>

            <ul class="cap0-checks">
              <li v-for="(item, index) in checks" :key="item.id">
                <button
                  type="button"
                  class="cap0-check"
                  :class="{ 'is-done': item.done }"
                  @click="toggleCheck(index)"
                >
                  <span class="cap0-check-box">{{ item.done ? "✓" : "" }}</span>
                  <span class="cap0-check-text">
                    <strong>{{ item.title }}</strong>
                    <small>{{ item.desc }}</small>
                  </span>
                </button>
              </li>
            </ul>

            <div class="cap0-actions">
              <button
                type="button"
                class="cs-btn"
                :class="{ 'cs-btn-primary': allDone }"
                @click="go('/GisCapstone/C01')"
              >
                {{ allDone ? "基线通过，进入阶段 1 · 数据接入 →" : "直接进入阶段 1 →" }}
              </button>
              <button type="button" class="cs-btn" @click="go('/GisCapstone')">
                返回总览
              </button>
            </div>
          </section>
        </div>

        <!-- 右列 -->
        <div class="cap0-col">
          <section class="cs-card cap0-card">
            <div class="cs-section-head">
              <div>
                <h2>样例数据清单</h2>
                <p>阶段 1 用这 4 类数据模拟真实世界的不规范输入：格式、坐标系、结构各不相同。</p>
              </div>
              <em>4 类样例数据</em>
            </div>
            <div class="cap0-table-wrap">
              <table class="cap0-table">
                <thead>
                  <tr>
                    <th>数据</th>
                    <th>格式</th>
                    <th>坐标系</th>
                    <th>条数</th>
                    <th>归一化处理</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in DATA_LEDGER" :key="row.name">
                    <td>
                      <strong>{{ row.name }}</strong>
                      <small>{{ row.source }}</small>
                    </td>
                    <td>{{ row.format }}</td>
                    <td>
                      <span class="cs-tag" :class="row.warn ? 'is-warning' : ''">
                        {{ row.crs }}
                      </span>
                    </td>
                    <td class="cap0-num">{{ row.count }}</td>
                    <td>{{ row.handle }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="cs-card cap0-card">
            <div class="cs-section-head">
              <div>
                <h2>坐标系基准</h2>
                <p>数据只存一种坐标：WGS84 / CGCS2000；显示时再按底图转换。</p>
              </div>
              <em>实时计算</em>
            </div>
            <div class="cap0-crs-demo">
              <div class="cap0-crs-row">
                <span>样例点 S-02</span>
                <strong>{{ sampleCrs }}</strong>
              </div>
              <div class="cap0-crs-row is-move">
                <span>原始坐标（GCJ-02）</span>
                <strong>{{ rawText }}</strong>
              </div>
              <div class="cap0-crs-row is-target">
                <span>入库坐标（WGS84）</span>
                <strong>{{ wgsText }}</strong>
              </div>
              <div class="cap0-crs-offset">
                <span>两者相距</span>
                <strong>{{ sampleOffset }} m</strong>
                <small>
                  如果不纠偏就直接叠到 WGS84 点位上，点位会「漂」出去几百米。
                </small>
              </div>
            </div>
          </section>

          <section class="cs-card cap0-card">
            <div class="cs-section-head">
              <div>
                <h2>引擎选型</h2>
                <p>依据 docs/GIS引擎选型决策.md：默认纯 Cesium 起步，双引擎是成本递增。</p>
              </div>
              <span class="cs-tag is-primary">阶段 1：纯 Cesium</span>
            </div>
            <ul class="cap0-engine-rules">
              <li>
                <strong>纯 Cesium</strong>
                <span>经纬度 + 地形 + 拾取 + 飞行 → 默认选择；阶段 1 数据都是 WGS84 坐标，直接用 Cesium。</span>
              </li>
              <li>
                <strong>Cesium + Three</strong>
                <span>只有强风格化特效，或十万级同构物体 + 每实例动态属性才引入；Three 只画局部，相机由 Cesium 主导。</span>
              </li>
              <li>
                <strong>纯 Three</strong>
                <span>没有地理配准的专题：单设备、工艺流程、地质体剖切。</span>
              </li>
            </ul>
          </section>

          <section class="cs-card cap0-card">
            <div class="cs-section-head">
              <div>
                <h2>工程风险与兜底</h2>
                <p>提前把技术坑写下来，比上线后救火便宜得多。</p>
              </div>
            </div>
            <ul class="cap0-risks">
              <li v-for="item in RISKS" :key="item.risk">
                <strong>{{ item.risk }}</strong>
                <span>{{ item.action }}</span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </main>

    <footer class="cap0-footer">
      <span>GisCapstone · 阶段 0 / 7</span>
      <span>示例数据仅用于验证技术链路</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive } from "vue";
import { useRouter } from "vue-router";
import { formatLonLat, offsetMeters, toWgs84 } from "./shared/crs";
import { RAW_STATIONS } from "./shared/rawData";

const router = useRouter();

const REQUIREMENTS = [
  {
    no: "01",
    title: "坐标基准统一",
    desc: "入库只存 WGS84；显示按底图 / 场景转换；任何纠偏位移都能被计算和验证。",
  },
  {
    no: "02",
    title: "数据管线可验证",
    desc: "结构校验 → 坐标归一 → 统一要素 → 质量报告，每一步可单测、可追溯。",
  },
  {
    no: "03",
    title: "数据与渲染分离",
    desc: "业务只依赖 MapFeature 与渲染适配层，数据层纯逻辑进 shared/。",
  },
  {
    no: "04",
    title: "引擎边界清晰",
    desc: "默认纯 Cesium；只有达到特效或实例规模阈值才引入 Three，且只画局部。",
  },
  {
    no: "05",
    title: "性能与降级可度量",
    desc: "按需渲染、LOD / 合批、底图可切换可离线、卸载无 WebGL 残留。",
  },
];

interface LedgerRow {
  name: string;
  format: string;
  crs: string;
  source: string;
  count: string;
  handle: string;
  warn?: boolean;
}

const DATA_LEDGER: LedgerRow[] = [
  {
    name: "井位",
    format: "结构化点表",
    crs: "WGS84",
    source: "已经是 WGS84 点坐标",
    count: "29 条",
    handle: "校验后直接入库",
  },
  {
    name: "站场",
    format: "POI 导出",
    crs: "GCJ-02",
    source: "坐标带偏移，不能直接叠图",
    count: "8 条",
    handle: "纠偏到 WGS84 再入库",
    warn: true,
  },
  {
    name: "集输管网",
    format: "端点关联表",
    crs: "WGS84",
    source: "只有起止点 id，没有坐标",
    count: "12 条",
    handle: "按端点 ID 关联折线",
  },
  {
    name: "四川省界",
    format: "GeoJSON",
    crs: "WGS84",
    source: "MultiPolygon 面要素",
    count: "1 文件 / 4 面",
    handle: "拆分后逐面入库",
  },
];

const RISKS = [
  { risk: "坐标系混杂", action: "入库统一 WGS84，保留原始坐标；转换函数配单测" },
  { risk: "底图不可用", action: "无底图仍可读数据，影像可切换，失败不阻塞数据层" },
  { risk: "脏数据", action: "质量报告拦截，非法坐标 / 重复 id / 空几何不进图层" },
  { risk: "双引擎成本", action: "默认单引擎；引入 Three 前先 PoC，并隔离渲染层" },
];

interface CheckItem {
  id: string;
  title: string;
  desc: string;
  done: boolean;
}

const checks = reactive<CheckItem[]>([
  {
    id: "crs",
    title: "坐标系基线",
    desc: "入库统一 WGS84；显示时按底图 / 场景需要转换，偏移可计算。",
    done: false,
  },
  {
    id: "engine",
    title: "引擎选型记录",
    desc: "阶段 1 用纯 Cesium；只有强特效或十万级实例动态才引入 Three，且只画局部。",
    done: false,
  },
  {
    id: "render",
    title: "渲染层边界",
    desc: "业务只依赖 MapFeature 与渲染适配接口，不把引擎 API 散落在页面里。",
    done: false,
  },
  {
    id: "quality",
    title: "数据质量标准",
    desc: "非法坐标、空几何、重复 id 必须进入质量报告，问题要素不进图层。",
    done: false,
  },
  {
    id: "acceptance",
    title: "验收门槛",
    desc: "vue-tsc 通过、核心函数单测通过、浏览器实测无报错、卸载无残留。",
    done: false,
  },
]);

const doneCount = computed(() => checks.filter((item) => item.done).length);
const allDone = computed(() => doneCount.value === checks.length);

function toggleCheck(index: number): void {
  checks[index].done = !checks[index].done;
}

/* 实时用真实的坐标转换函数算一遍，让「偏移几百米」不是一句空话 */
const sample = RAW_STATIONS[1];
const sampleWgs = toWgs84(sample.lon, sample.lat, "gcj02");
const sampleOffset = Math.round(
  offsetMeters({ lon: sample.lon, lat: sample.lat }, sampleWgs),
);
const sampleCrs = "GCJ-02 → WGS84（入库）";
const rawText = formatLonLat({ lon: sample.lon, lat: sample.lat });
const wgsText = formatLonLat(sampleWgs);

function go(path: string): void {
  router.push(path);
}
</script>

<style lang="scss" src="./shared/capstone.scss"></style>

<style scoped lang="scss">
.cap0-main {
  max-width: 1240px;
  margin: 0 auto;
  padding: 26px 28px 40px;
}

.cap0-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 22px;

  h1 {
    margin: 6px 0 0;
    font-size: 28px;
    font-weight: 600;
    letter-spacing: 0.01em;
  }

  p {
    max-width: 720px;
    margin: 8px 0 0;
    font-size: 12px;
    line-height: 1.8;
    color: var(--text-2);
  }
}

.cap0-kicker {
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

.cap0-head-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.cap0-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 0.92fr);
  gap: 16px;
  align-items: start;
}

.cap0-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.cap0-card {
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

/* —— 需求拆解 —— */
.cap0-quote {
  margin: 0 0 14px;
  padding: 12px 14px;
  border-left: 3px solid var(--primary);
  border-radius: 0 6px 6px 0;
  background: var(--surface-alt);
  font-size: 12px;
  line-height: 1.75;
  color: var(--text-2);
}

.cap0-req-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cap0-req {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);

  i {
    flex: none;
    width: 22px;
    height: 22px;
    border-radius: 5px;
    background: rgba(11, 110, 153, 0.1);
    color: var(--primary);
    font-style: normal;
    font-size: 10px;
    font-weight: 600;
    line-height: 22px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  strong {
    display: block;
    font-size: 12px;
    font-weight: 600;
  }

  p {
    margin: 3px 0 0;
    font-size: 11px;
    line-height: 1.65;
    color: var(--text-2);
  }
}

/* —— 技术基线检查清单 —— */
.cap0-progress {
  height: 5px;
  margin-bottom: 12px;
  border-radius: 999px;
  background: var(--surface-alt);
  overflow: hidden;

  i {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: var(--primary);
    transition: width 0.24s ease;
  }
}

.cap0-checks {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cap0-check {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 9px 11px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  text-align: left;
  cursor: pointer;
  transition: all 0.16s ease;

  &:hover {
    border-color: var(--border-strong);
  }

  &.is-done {
    border-color: rgba(46, 125, 50, 0.34);
    background: rgba(46, 125, 50, 0.045);
  }
}

.cap0-check-box {
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 1px;
  border-radius: 4px;
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: #ffffff;
  font-size: 10px;
  line-height: 14px;
  text-align: center;
  transition: all 0.16s ease;

  .cap0-check.is-done & {
    border-color: var(--success);
    background: var(--success);
  }
}

.cap0-check-text {
  display: flex;
  flex-direction: column;
  gap: 2px;

  strong {
    font-size: 11px;
    font-weight: 600;
  }

  small {
    font-size: 10px;
    line-height: 1.6;
    color: var(--text-2);
  }
}

.cap0-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px dashed var(--border);
}

/* —— 数据台账 —— */
.cap0-table-wrap {
  overflow-x: auto;
}

.cap0-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 10px;

  th,
  td {
    padding: 9px 8px;
    text-align: left;
    border-bottom: 1px solid var(--border);
    vertical-align: middle;
    line-height: 1.55;
  }

  th {
    font-size: 9px;
    font-weight: 600;
    color: var(--muted);
    background: var(--surface-alt);
    white-space: nowrap;
  }

  tbody tr:last-child td {
    border-bottom: none;
  }

  td strong {
    display: block;
    font-size: 11px;
    font-weight: 600;
  }

  td small {
    display: block;
    margin-top: 1px;
    font-size: 9px;
    color: var(--muted);
  }

  .cap0-num {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    color: var(--text-2);
  }

  .cs-tag {
    font-size: 9px;
    padding: 1px 5px;
  }
}

/* —— 坐标系演示 —— */
.cap0-crs-demo {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.cap0-crs-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);

  span {
    font-size: 10px;
    color: var(--muted);
  }

  strong {
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  &.is-move strong {
    color: var(--warning);
  }

  &.is-target {
    border-color: rgba(46, 125, 50, 0.3);

    strong {
      color: var(--success);
    }
  }
}

.cap0-crs-offset {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px 10px;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px dashed rgba(169, 101, 0, 0.4);
  background: rgba(169, 101, 0, 0.05);

  span {
    font-size: 10px;
    color: var(--muted);
  }

  strong {
    font-size: 18px;
    font-weight: 600;
    color: var(--warning);
    font-variant-numeric: tabular-nums;
  }

  small {
    flex-basis: 100%;
    font-size: 10px;
    line-height: 1.65;
    color: var(--text-2);
  }
}

/* —— 引擎选型 —— */
.cap0-engine-rules {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
    font-size: 10px;
    line-height: 1.65;
  }

  strong {
    flex: none;
    width: 92px;
    font-size: 10px;
    font-weight: 600;
    color: var(--primary);
  }

  span {
    color: var(--text-2);
  }
}

/* —— 风险 —— */
.cap0-risks {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
    font-size: 10px;
    line-height: 1.6;
  }

  strong {
    flex: none;
    padding: 1px 6px;
    border-radius: 4px;
    background: rgba(179, 38, 30, 0.08);
    color: #b3261e;
    font-size: 10px;
    font-weight: 500;
    white-space: nowrap;
  }

  span {
    color: var(--text-2);
  }
}

.cap0-footer {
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
  .cap0-grid {
    grid-template-columns: 1fr;
  }

  .cap0-head {
    flex-direction: column;
    align-items: flex-start;
  }

  .cap0-head-tags {
    justify-content: flex-start;
  }
}
</style>
