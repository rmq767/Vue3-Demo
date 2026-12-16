<!-- prettier-ignore -->
/**
 * GisCapstone · 综合实战大课总览
 *
 * 定位：把 GisLearn L01–L14 的单点技术能力，按工程依赖顺序组织成 7 个技术阶段。
 * 本页是整门课的地图：课程关系、技术路线图、引擎选型、教学示例与工程要求的差异、入口链接。
 * 说明：示例数据借用油气田场景，只作为「不规范的输入样本」，课程主线是 GIS 技术本身。
 * 路由：/GisCapstone（页面按 src/views 自动生成）
 */
<template>
  <div class="cs-page cap-home">
    <header class="cs-topbar">
      <a class="cs-brand" href="#/GisCapstone" @click.prevent="go('/GisCapstone')">
        <i />
        GisCapstone
      </a>
      <nav class="cs-nav">
        <button type="button" class="is-active">总览</button>
        <button type="button" @click="go('/GisCapstone/C00')">阶段 0</button>
        <button type="button" @click="go('/GisCapstone/C01')">阶段 1 · 数据接入</button>
        <button type="button" @click="go('/GisLearn/L01')">基础课 L01</button>
      </nav>
    </header>

    <main class="cap-main">
      <!-- Hero -->
      <section class="cs-card cap-hero">
        <div class="cap-hero-copy">
          <span class="cap-kicker">GISCAPSTONE · 综合实战大课</span>
          <h1>
            GIS 空间数据与三维渲染实战
            <span>从 14 节基础课，到一条完整技术链路</span>
          </h1>
          <p>
            前面 L01–L14 练的是单项技术：坐标、渲染、拾取、剖切、图表、性能。
            这门大课把它们按工程依赖重新串起来：
            坐标与数据怎么归一、底图瓦片怎么接、三维渲染管线怎么分层、
            空间分析怎么算、性能怎么量化，最后怎么封装成可交付的工程。
          </p>
          <div class="cap-hero-actions">
            <button type="button" class="cs-btn cs-btn-primary" @click="go('/GisCapstone/C00')">
              从阶段 0 开始
            </button>
            <button type="button" class="cs-btn" @click="go('/GisCapstone/C01')">
              查看阶段 1 模板
            </button>
            <button type="button" class="cs-btn" @click="go('/GisLearn/L01')">
              复习基础课
            </button>
          </div>
        </div>
        <div class="cap-hero-stats">
          <div>
            <span>技术阶段</span>
            <strong>7<small>阶段 0–6</small></strong>
          </div>
          <div>
            <span>基础零件</span>
            <strong>14<small>节 L01–L14</small></strong>
          </div>
          <div>
            <span>练习数据源</span>
            <strong>4<small>类 + 任意导入</small></strong>
          </div>
          <div>
            <span>页面模板</span>
            <strong>7<small>阶段 0–6</small></strong>
          </div>
        </div>
      </section>

      <!-- 课程组织方式 -->
      <section>
        <div class="cs-section-head">
          <div>
            <h2>这门课怎么组织</h2>
            <p>不是再学一遍 API，而是把学过的能力按「数据 → 底图瓦片 → 渲染 → 分析 → 性能 → 工程化」串成技术链。</p>
          </div>
          <em>零件库 → 数据管线 → 渲染管线 → 工程化</em>
        </div>

        <div class="cap-pipeline">
          <div class="cs-card cap-pipeline-col">
            <h3>零件库 · GisLearn L01–L14</h3>
            <p>每一项都是独立可运行的教学页，忘了哪一块就点开复习关键实现。</p>
            <div class="cap-lesson-grid">
              <button
                v-for="lesson in LESSONS"
                :key="lesson.id"
                type="button"
                class="cap-lesson-chip"
                @click="go(`/GisLearn/${lesson.id}`)"
              >
                <strong>{{ lesson.id }}</strong>
                <span>{{ lesson.name }}</span>
              </button>
            </div>
          </div>

          <div class="cap-pipeline-arrow">→</div>

          <div class="cs-card cap-pipeline-col is-accent">
            <h3>整机 · GisCapstone 阶段 0–6</h3>
            <p>
              按技术依赖顺序推进：技术选型 → 数据接入 → 底图瓦片 → 三维渲染 → 空间分析 → 性能规模化 → 工程化。
            </p>
            <ul class="cap-principles">
              <li>
                <strong>每阶段都有可验证产物</strong>
                <span>不是练习题，而是能打开、能调试、能量化验收的页面与模块。</span>
              </li>
              <li>
                <strong>数据与渲染分离</strong>
                <span>纯逻辑进 shared/ 并可单测，Cesium / Three 只负责画。</span>
              </li>
              <li>
                <strong>按工程约束做取舍</strong>
                <span>坐标系、质量报告、离线降级、数据血缘、性能预算，都是上线前的硬约束。</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <!-- 路线图 -->
      <section>
        <div class="cs-section-head">
          <div>
            <h2>7 个阶段技术路线图</h2>
            <p>从引擎选型到工程化，每个阶段解决一个具体的 GIS 技术问题。</p>
          </div>
          <em>0 → 6 技术依赖顺序</em>
        </div>

        <div class="cap-stage-grid">
          <article
            v-for="stage in STAGES"
            :key="stage.no"
            class="cs-card cap-stage"
            :class="`is-${stage.status}`"
          >
            <header>
              <span class="cap-stage-no">STAGE {{ stage.no }}</span>
              <span class="cs-tag" :class="stage.statusTag">{{ stage.statusLabel }}</span>
            </header>
            <h3>{{ stage.title }}</h3>
            <p class="cap-stage-engine">引擎：{{ stage.engine }}</p>
            <p class="cap-stage-summary">{{ stage.summary }}</p>
            <ul class="cap-stage-deliverables">
              <li v-for="item in stage.deliverables" :key="item">{{ item }}</li>
            </ul>
            <footer>
              <div class="cap-stage-lessons">
                <span>融合旧课</span>
                <template v-if="stage.lessons.length">
                  <i v-for="lesson in stage.lessons" :key="lesson">{{ lesson }}</i>
                </template>
                <i v-else>—</i>
              </div>
              <button
                v-if="stage.route"
                type="button"
                class="cs-btn cs-btn-primary"
                @click="go(stage.route)"
              >
                {{ stage.status === "done" ? "进入阶段" : "查看模板" }}
              </button>
              <span v-else class="cap-stage-pending">规划中</span>
            </footer>
          </article>
        </div>
      </section>

      <!-- 引擎选型 -->
      <section>
        <div class="cs-section-head">
          <div>
            <h2>先选引擎，再写页面</h2>
            <p>
              默认纯 Cesium 起步：双引擎是成本递增，不是能力升级。
              只有硬指标成立才引入 Three，并且必须按红线约束。
            </p>
          </div>
          <em>依据：docs/GIS引擎选型决策.md</em>
        </div>

        <div class="cap-engine-rule">
          <span>经纬度 + 地形 + 拾取 + 飞行</span> → 纯 Cesium
          <i>·</i>
          <span>十万级实例 + 每实例动画 / 着色</span> → Cesium 相机 + Three 局部场景
          <i>·</i>
          <span>没有地理配准</span> → 纯 Three
        </div>

        <div class="cap-engine-grid">
          <article
            v-for="engine in ENGINES"
            :key="engine.name"
            class="cs-card cap-engine"
            :class="`is-${engine.tone}`"
          >
            <header>
              <h3>{{ engine.name }}</h3>
              <span class="cs-tag" :class="engine.tagClass">{{ engine.badge }}</span>
            </header>
            <p class="cap-engine-when">{{ engine.when }}</p>
            <ul>
              <li v-for="point in engine.points" :key="point">{{ point }}</li>
            </ul>
            <footer>{{ engine.usage }}</footer>
          </article>
        </div>
      </section>

      <!-- 教学示例 vs 工程要求 -->
      <section>
        <div class="cs-section-head">
          <div>
            <h2>为什么这么改：教学示例 vs 工程要求</h2>
            <p>基础课解决“这个功能怎么写”，大课解决“这个功能放进工程里还成立吗”。</p>
          </div>
          <em>同一条技术链路，两种视角</em>
        </div>

        <div class="cs-card cap-compare">
          <table>
            <thead>
              <tr>
                <th>环节</th>
                <th>基础课里的样子</th>
                <th>工程环境里的要求</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in COMPARES" :key="row.topic">
                <td>{{ row.topic }}</td>
                <td>{{ row.classroom }}</td>
                <td>{{ row.production }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </main>

    <footer class="cap-footer">
      <span>GisCapstone · GIS 技术综合实战</span>
      <span>示例数据仅用于验证技术链路，不代表生产数据。</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from "vue-router";

const router = useRouter();

interface LessonItem {
  id: string;
  name: string;
}

const LESSONS: LessonItem[] = [
  { id: "L01", name: "渲染闭环 + 拾取" },
  { id: "L02", name: "坐标与底图对齐" },
  { id: "L03", name: "井轨迹" },
  { id: "L04", name: "地层体建模" },
  { id: "L05", name: "剖切与封口" },
  { id: "L06", name: "标注与相机" },
  { id: "L07", name: "造价语义联动" },
  { id: "L08", name: "工程化与性能" },
  { id: "L09", name: "双引擎视角同步" },
  { id: "L10", name: "三维拾取与图表联动" },
  { id: "L11", name: "任意剖切线与剖面" },
  { id: "L12", name: "井身结构与完井段" },
  { id: "L13", name: "glTF 模型加载与适配" },
  { id: "L14", name: "模型部件拾取与高亮" },
];

interface StageItem {
  no: string;
  title: string;
  /** 该阶段默认使用的渲染引擎（依据 GIS引擎选型决策.md） */
  engine: string;
  summary: string;
  deliverables: string[];
  lessons: string[];
  status: "done" | "next" | "planned";
  statusLabel: string;
  statusTag: string;
  route: string | null;
}

const STAGES: StageItem[] = [
  {
    no: "00",
    title: "技术选型与工程基线",
    engine: "先决策，后开工",
    summary:
      "先把技术边界定清楚：引擎决策树、坐标系基准、数据模型与渲染层接口、质量门槛。",
    deliverables: ["引擎选型决策树", "坐标系与数据基准", "渲染层适配接口", "质量门槛（类型 / 单测 / 实测）"],
    lessons: [],
    status: "done",
    statusLabel: "已给出",
    statusTag: "is-success",
    route: "/GisCapstone/C00",
  },
  {
    no: "01",
    title: "空间数据接入与坐标归一",
    engine: "纯 Cesium",
    summary:
      "模板已给出：页面、地图、示例数据就绪，4 个核心函数（CRS 转换、数据归一、GeoJSON 解析、质量报告）留给你实现。",
    deliverables: [
      "CRS 转换与偏移计算",
      "GeoJSON 解析与校验",
      "统一要素模型 MapFeature",
      "质量报告与数据血缘",
    ],
    lessons: ["L02"],
    status: "next",
    statusLabel: "模板待实现",
    statusTag: "is-warning",
    route: "/GisCapstone/C01",
  },
  {
    no: "02",
    title: "底图与瓦片服务",
    engine: "纯 Cesium（ImageryProvider）",
    summary:
      "模板已给出：真实 Cesium 地球 + 瓦片网格、XYZ / WMTS / WMS 请求拼装、主备源降级链；5 个核心函数（含 Cesium 影像图层挂载）由你实现。",
    deliverables: ["瓦片行列号与包围盒", "XYZ / WMTS / WMS URL 拼装", "底图源降级选择", "Cesium ImageryProvider 挂载"],
    lessons: ["L02"],
    status: "next",
    statusLabel: "模板待实现",
    statusTag: "is-warning",
    route: "/GisCapstone/C02",
  },
  {
    no: "03",
    title: "三维渲染管线",
    engine: "Cesium + Three（局部）",
    summary:
      "模板已给出：真实 Cesium × Three 双引擎叠加视口（相机同步 + 透明叠加层）+ 坐标换算面板；3 个核心函数（ECEF / ENU / 相机取景）由你实现。",
    deliverables: [
      "ECEF / ENU 坐标换算",
      "Three 标记与 Cesium 点位对齐",
      "Cesium × Three 相机同步",
      "Entity vs Primitive 与适配层",
    ],
    lessons: ["L01", "L03", "L04", "L05", "L09", "L10", "L13", "L14"],
    status: "next",
    statusLabel: "模板待实现",
    statusTag: "is-warning",
    route: "/GisCapstone/C03",
  },
  {
    no: "04",
    title: "空间分析与几何算法",
    engine: "纯 Cesium（Entity + 拾取）",
    summary:
      "模板已给出：真实 Cesium 地图（Entity 渲染 + 点位拾取 + 拖拽框选）；6 个核心函数（点面判断、量算、网格索引、屏幕框转经纬度）由你实现。",
    deliverables: ["射线法点面判断", "折线长度 / 多边形面积", "网格空间索引", "Cesium 屏幕框选 → 经纬度 BBox"],
    lessons: ["L07", "L10", "L11", "L12"],
    status: "next",
    statusLabel: "模板待实现",
    statusTag: "is-warning",
    route: "/GisCapstone/C04",
  },
  {
    no: "05",
    title: "性能与规模化",
    engine: "纯 Cesium（Entity vs Primitive）",
    summary:
      "模板已给出：真实 Cesium 视口对比 Entity 与 PointPrimitiveCollection + rAF 帧采样；4 个核心函数（分块、LOD、帧统计、批量点渲染）由你实现。",
    deliverables: ["分块处理", "LOD 分级", "真实帧耗时 avg / p95 / max", "Cesium 批量点 PointPrimitiveCollection"],
    lessons: ["L08"],
    status: "next",
    statusLabel: "模板待实现",
    statusTag: "is-warning",
    route: "/GisCapstone/C05",
  },
  {
    no: "06",
    title: "工程化交付",
    engine: "纯 Cesium（降级执行）",
    summary:
      "模板已给出：真实 Cesium 降级效果 + 降级策略模拟器 + 质量门禁看板；4 个核心函数（错误归一、降级计划、门禁、Cesium 降级执行）由你实现。",
    deliverables: ["渲染错误归一", "降级计划", "质量门禁", "Cesium 影像 / 分辨率 / 动画降级执行"],
    lessons: ["全部"],
    status: "next",
    statusLabel: "模板待实现",
    statusTag: "is-warning",
    route: "/GisCapstone/C06",
  },
];

interface EngineItem {
  name: string;
  badge: string;
  tone: "cesium" | "hybrid" | "three";
  tagClass: string;
  when: string;
  points: string[];
  usage: string;
}

/** 三套引擎的取舍标准，浓缩自 docs/GIS引擎选型决策.md */
const ENGINES: EngineItem[] = [
  {
    name: "纯 Cesium",
    badge: "默认起点",
    tone: "cesium",
    tagClass: "is-primary",
    when: "有真实经纬度、底图、地形、拾取、相机飞行等 GIS 需求时优先选它。",
    points: [
      "一个引擎闭环：坐标、地形、影像、拾取、飞行全原生",
      "适合区域级 GIS：井、管线、设备、站点、监控大屏",
      "物体量大但静态时，走 Primitive 合批或 3D Tiles",
    ],
    usage: "本课：阶段 1 空间数据接入、阶段 2 底图与瓦片服务",
  },
  {
    name: "Cesium + Three",
    badge: "双引擎有代价",
    tone: "hybrid",
    tagClass: "is-gas",
    when: "只有「强风格化特效」或「十万级同构物体 + 每实例动态属性」成为硬指标才引入。",
    points: [
      "Cesium 管地球与相机，Three 只画局部 ENU 精细场景",
      "红线：单一相机主导、事件只在接收层监听、渲染层适配隔离",
      "双引擎 = 两套坐标 / 相机 / 事件 / WebGL 上下文，先 PoC 再上",
    ],
    usage: "本课：阶段 3 局部精细场景、阶段 4/5 的按需计算与实例化",
  },
  {
    name: "纯 Three",
    badge: "无地理配准",
    tone: "three",
    tagClass: "is-warning",
    when: "设备专题、工艺流程、地质体剖切等不需要地球与底图的场景。",
    points: [
      "没有地形、影像、经纬度，场景自己定义米制坐标系",
      "图形能力自由：后处理、自定义 shader、实例化",
      "一旦需要真实经纬度 / 底图 / 贴地，就不适合纯 Three",
    ],
    usage: "本课：GisLearn L01、L03–L08 等单点专题课",
  },
];

const COMPARES = [
  {
    topic: "数据来源",
    classroom: "代码里写死的演示数组",
    production: "多源接入（点表 / POI / GeoJSON），保留来源与原始坐标",
  },
  {
    topic: "坐标系",
    classroom: "只在需要对照时转一次",
    production: "入库统一 WGS84，展示按底图转换，纠偏位移可追溯",
  },
  {
    topic: "数据质量",
    classroom: "默认数据都是干净的",
    production: "非法坐标、重复 id、空几何进质量报告，不污染图层",
  },
  {
    topic: "架构边界",
    classroom: "一个 .vue 里从数据写到渲染",
    production: "纯逻辑进 shared/ 可单测，Cesium / Three 只负责画",
  },
  {
    topic: "底图依赖",
    classroom: "默认有网、默认有底图",
    production: "无底图仍能读数据，高清影像可切换、可降级",
  },
];

function go(path: string): void {
  router.push(path);
}
</script>

<style lang="scss" src="./GisCapstone/shared/capstone.scss"></style>

<style scoped lang="scss">
.cap-main {
  max-width: 1240px;
  margin: 0 auto;
  padding: 28px 28px 48px;
  display: flex;
  flex-direction: column;
  gap: 40px;
}

/* —— Hero —— */
.cap-hero {
  display: flex;
  gap: 28px;
  padding: 32px;
  background:
    radial-gradient(90% 120% at 100% 0%, rgba(11, 110, 153, 0.1), transparent 55%),
    #ffffff;
}

.cap-hero-copy {
  flex: 1;
  min-width: 0;
}

.cap-kicker {
  display: inline-block;
  margin-bottom: 12px;
  padding: 4px 9px;
  border-radius: 4px;
  background: rgba(11, 110, 153, 0.1);
  border: 1px solid rgba(11, 110, 153, 0.24);
  color: var(--primary);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.cap-hero h1 {
  margin: 0;
  font-size: 32px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: 0.01em;

  span {
    display: block;
    margin-top: 6px;
    font-size: 20px;
    font-weight: 500;
    color: var(--text-2);
  }
}

.cap-hero p {
  max-width: 720px;
  margin: 14px 0 0;
  font-size: 13px;
  line-height: 1.8;
  color: var(--text-2);
}

.cap-hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 22px;
}

.cap-hero-stats {
  flex: none;
  display: grid;
  grid-template-columns: repeat(2, 132px);
  gap: 10px;
  align-content: center;

  div {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 14px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--surface-alt);
  }

  span {
    font-size: 10px;
    color: var(--muted);
  }

  strong {
    font-size: 26px;
    font-weight: 500;
    line-height: 1;
    letter-spacing: 0.01em;
    font-variant-numeric: tabular-nums;

    small {
      display: block;
      margin-top: 4px;
      font-size: 9px;
      font-weight: 400;
      color: var(--muted);
    }
  }
}

/* —— 课程组织 —— */
.cap-pipeline {
  display: flex;
  align-items: stretch;
  gap: 14px;
}

.cap-pipeline-col {
  flex: 1;
  min-width: 0;
  padding: 20px;

  h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  > p {
    margin: 6px 0 14px;
    font-size: 11px;
    line-height: 1.7;
    color: var(--muted);
  }

  &.is-accent {
    background: linear-gradient(180deg, #ffffff 0%, #f4fafc 100%);
    border-color: rgba(11, 110, 153, 0.28);
  }
}

.cap-pipeline-arrow {
  align-self: center;
  font-size: 22px;
  color: var(--border-strong);
}

.cap-lesson-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.cap-lesson-chip {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 7px 8px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  text-align: left;
  cursor: pointer;
  transition: all 0.16s ease;

  strong {
    flex: none;
    font-size: 10px;
    font-weight: 600;
    color: var(--primary);
    font-variant-numeric: tabular-nums;
  }

  span {
    font-size: 10px;
    color: var(--text-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &:hover {
    border-color: var(--primary);
    background: rgba(11, 110, 153, 0.05);
  }
}

.cap-principles {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 10px 12px;
    border-radius: 6px;
    border: 1px solid rgba(11, 110, 153, 0.16);
    background: rgba(255, 255, 255, 0.86);
  }

  strong {
    font-size: 11px;
    font-weight: 600;
  }

  span {
    font-size: 10px;
    line-height: 1.65;
    color: var(--text-2);
  }
}

/* —— 路线图 —— */
.cap-stage-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.cap-stage {
  display: flex;
  flex-direction: column;
  padding: 18px;
  transition: transform 0.16s ease, box-shadow 0.16s ease;

  &.is-done {
    border-color: rgba(46, 125, 50, 0.32);
  }

  &.is-next {
    border-color: rgba(11, 110, 153, 0.36);
  }

  &.is-done:hover,
  &.is-next:hover {
    transform: translateY(-2px);
    box-shadow: 0 12px 26px rgba(24, 37, 45, 0.09);
  }

  > header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  h3 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
  }
}

.cap-stage-no {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.cap-stage-engine {
  margin: 5px 0 0;
  font-size: 10px;
  color: var(--primary);
  font-variant-numeric: tabular-nums;
}

.cap-stage-summary {
  margin: 7px 0 12px;
  font-size: 11px;
  line-height: 1.75;
  color: var(--text-2);
}

.cap-stage-deliverables {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 0 0 14px;
  padding: 0;
  list-style: none;

  li {
    position: relative;
    padding-left: 12px;
    font-size: 10px;
    line-height: 1.5;
    color: var(--text-2);

    &::before {
      content: "";
      position: absolute;
      top: 6px;
      left: 0;
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: var(--border-strong);
    }
  }
}

.cap-stage > footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px dashed var(--border);

  .cs-btn {
    height: 30px;
    padding: 0 12px;
    font-size: 11px;
  }
}

.cap-stage-lessons {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 9px;
  color: var(--muted);

  i {
    padding: 1px 5px;
    border-radius: 3px;
    background: var(--surface-alt);
    border: 1px solid var(--border);
    font-style: normal;
    font-size: 9px;
    color: var(--text-2);
  }
}

.cap-stage-pending {
  font-size: 10px;
  color: var(--muted);
}

/* —— 引擎选型 —— */
.cap-engine-rule {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  font-size: 11px;
  line-height: 1.7;
  color: var(--text-2);

  span {
    padding: 2px 8px;
    border-radius: 4px;
    background: var(--surface-alt);
    border: 1px solid var(--border);
    color: var(--text);
    font-weight: 500;
  }

  i {
    font-style: normal;
    color: var(--border-strong);
  }
}

.cap-engine-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
}

.cap-engine {
  display: flex;
  flex-direction: column;
  padding: 18px;
  border-top: 3px solid var(--border-strong);

  &.is-cesium {
    border-top-color: var(--primary);
  }

  &.is-hybrid {
    border-top-color: var(--gas);
  }

  &.is-three {
    border-top-color: var(--sulfur);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
  }

  h3 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0 0 14px;
    padding: 0;
    list-style: none;

    li {
      position: relative;
      padding-left: 12px;
      font-size: 10px;
      line-height: 1.65;
      color: var(--text-2);

      &::before {
        content: "";
        position: absolute;
        top: 6px;
        left: 0;
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: var(--border-strong);
      }
    }
  }

  footer {
    margin-top: auto;
    padding-top: 10px;
    border-top: 1px dashed var(--border);
    font-size: 10px;
    line-height: 1.6;
    color: var(--primary);
  }
}

.cap-engine-when {
  margin: 0 0 12px;
  font-size: 11px;
  line-height: 1.75;
  color: var(--text);
}

/* —— 对照表 —— */
.cap-compare {
  overflow: hidden;

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11px;
  }

  th,
  td {
    padding: 11px 16px;
    text-align: left;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
    line-height: 1.65;
  }

  th {
    background: var(--surface-alt);
    font-weight: 600;
    color: var(--text-2);
    font-size: 10px;
    letter-spacing: 0.04em;
  }

  td:first-child {
    width: 110px;
    font-weight: 600;
    white-space: nowrap;
  }

  td:nth-child(2) {
    color: var(--muted);
  }

  tbody tr:last-child td {
    border-bottom: none;
  }
}

.cap-footer {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  max-width: 1240px;
  margin: 0 auto;
  padding: 18px 28px 28px;
  border-top: 1px solid var(--border);
  font-size: 10px;
  color: var(--muted);
}

@media (max-width: 1080px) {
  .cap-hero {
    flex-direction: column;
  }

  .cap-hero-stats {
    grid-template-columns: repeat(4, 1fr);
  }

  .cap-pipeline {
    flex-direction: column;
  }

  .cap-pipeline-arrow {
    transform: rotate(90deg);
    align-self: center;
  }

  .cap-stage-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .cap-engine-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .cap-stage-grid {
    grid-template-columns: 1fr;
  }

  .cap-hero-stats {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
