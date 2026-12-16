<!-- prettier-ignore -->
/**
 * GisCapstone · 阶段 6：工程化交付（模板，由你来补核心函数）
 *
 * ============ 这一阶段在干什么（人话版） ============
 * 功能能跑只是及格线，能交付还要回答三个问题：
 *   1. 出错怎么归类？WebGL 不可用、上下文丢失、底图挂了、模型挂了，处理方式完全不同；
 *   2. 出问题怎么降级？不是白屏，而是按优先级关掉非核心能力，让数据仍然可读；
 *   3. 什么时候算“可以交付”？把检查项收成一道确定性的质量门禁（必选项阻塞、可选项警告）。
 *
 * 本页是工程化看板 + 真实 Cesium 场景：
 *   - 左侧「真实 Cesium 降级效果」：你的 applyDegradePlan 会把影像 / 分辨率 / 动画 / 地球显隐
 *     真正作用在 Cesium.Viewer 上，开关切换立刻肉眼可见；
 *   - 降级模拟器：切开关，看你的 resolveDegradePlan 给出什么方案；
 *   - 错误归类列表：调 classifyRenderError 把异常文本归到五类之一；
 *   - 右侧质量门禁：勾选检查项，看 buildQualityGate 如何汇总阻塞项与警告项。
 *
 * ============ 已给出（不用改） ============
 *   - 页面布局与样式、真实 Cesium 视口（ArcGIS 影像）、模拟器交互、样例异常与检查项数据
 *
 * ============ 你要补（3 个纯函数 + 1 个 Cesium 接入函数） ============
 *   核心 6-1：classifyRenderError  异常文本 → 五类渲染错误之一        shared/engineering.ts
 *   核心 6-2：resolveDegradePlan   运行环境 → 降级计划               shared/engineering.ts
 *   核心 6-3：buildQualityGate     检查项 → 阻塞项 / 警告项 / 是否通过 shared/engineering.ts
 *   核心 6-4：applyDegradePlan     把计划作用到 Cesium.Viewer        shared/engineeringCesium.ts
 *
 * ============ 验收 ============
 *   1. 纯函数验收：把 shared/engineering.test.ts 的 describe.skip 改成 describe，运行：
 *        npx vitest run src/views/GisCapstone/shared/engineering.test.ts
 *   2. 页面验收：
 *      - 取消「WebGL2 支持」→ fallback，Cesium 地球隐藏并出现静态降级蒙层；
 *      - 取消「底图可达」→ degraded，影像图层隐藏但仍可读；
 *      - 勾选「内存压力高」→ resolutionScale 变 1.5（画面略糊）、动画关闭；
 *      - 异常列表能正确识别 CONTEXT_LOST / WEBGL_UNAVAILABLE / IMAGERY_FAILED / MODEL_FAILED；
 *      - 取消任一必选项 → 门禁不通过并列出阻塞项；只取消可选项 → 仍通过但有警告。
 */
<template>
  <div class="cs-page c06">
    <header class="cs-topbar">
      <a class="cs-brand" href="#/GisCapstone" @click.prevent="go('/GisCapstone')">
        <i />
        GisCapstone
      </a>
      <div class="cs-crumb">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <span>/</span>
        <span>阶段 6 · 工程化交付</span>
      </div>
      <nav class="cs-nav">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <button type="button" @click="go('/GisCapstone/C05')">阶段 5 · 性能规模化</button>
        <button type="button" class="is-active">阶段 6 · 工程化</button>
      </nav>
    </header>

    <main class="c06-main">
      <section class="c06-head">
        <div>
          <span class="c06-kicker">STAGE 06 · 模板</span>
          <h1>工程化交付</h1>
          <p>
            错误归一、降级策略、质量门禁——把「能跑」变成「能稳定交付」。
            策略函数是纯函数（可单测），最后再把降级计划真正作用到真实 Cesium.Viewer 上。
          </p>
        </div>
        <div class="c06-head-tags">
          <span class="cs-tag is-warning">模板待实现</span>
          <span class="cs-tag is-primary">Cesium.Viewer</span>
          <span class="cs-tag">错误归一</span>
          <span class="cs-tag">降级策略</span>
          <span class="cs-tag">质量门禁</span>
        </div>
      </section>

      <div class="c06-grid">
        <!-- 左列：真实 Cesium 降级效果 + 降级模拟器 + 错误归类 -->
        <div class="c06-col">
          <section class="cs-card c06-card">
            <div class="cs-section-head">
              <div>
                <h2>真实 Cesium 降级效果</h2>
                <p>下方开关变化会调用你的 applyDegradePlan，真正控制 Cesium 的影像、分辨率、动画与地球显隐。</p>
              </div>
              <em>核心 6-4</em>
            </div>

            <div class="c06-stage-wrap">
              <div ref="viewerHostRef" class="c06-cesium-host" />
              <span class="c06-stage-tag">Cesium.Viewer · ArcGIS 影像底图</span>
              <span class="c06-stage-mode" :class="`is-${plan.mode}`">{{ modeLabel }}</span>
              <div v-if="plan.mode === 'fallback'" class="c06-fallback-mask">
                <strong>静态降级视图</strong>
                <span>WebGL2 不可用：隐藏 Cesium 地球，保留数据层与静态展示</span>
              </div>
            </div>

            <p class="c06-stage-note">
              当前计划：影像 {{ plan.useImagery ? "启用" : "关闭" }} ·
              resolutionScale = {{ plan.pixelRatioCap >= 2 ? 1 : 1.5 }} ·
              动画 {{ plan.enableAnimation ? "启用" : "关闭" }} ·
              地球 {{ plan.mode === "fallback" ? "隐藏" : "显示" }}
            </p>
          </section>

          <section class="cs-card c06-card">
            <div class="cs-section-head">
              <div>
                <h2>降级策略模拟器</h2>
                <p>切换运行环境条件，观察 resolveDegradePlan 给出的模式与能力开关。</p>
              </div>
              <em>核心 6-2</em>
            </div>

            <div class="c06-switches">
              <label class="c06-switch">
                <input v-model="webgl2" type="checkbox" />
                <span>支持 WebGL2</span>
              </label>
              <label class="c06-switch">
                <input v-model="imagery" type="checkbox" />
                <span>底图服务可达</span>
              </label>
              <label class="c06-switch">
                <input v-model="memoryHigh" type="checkbox" />
                <span>内存压力高</span>
              </label>
              <label class="c06-switch">
                <input v-model="reducedMotion" type="checkbox" />
                <span>系统偏好减少动效</span>
              </label>
            </div>

            <div class="c06-plan-head">
              <span>当前降级模式</span>
              <strong :class="`is-${plan.mode}`">{{ modeLabel }}</strong>
            </div>

            <div class="c06-plan-rows">
              <div v-for="row in planRows" :key="row.label">
                <span>{{ row.label }}</span>
                <strong>{{ row.value }}</strong>
              </div>
            </div>

            <div class="c06-notes">
              <span>降级说明（notes）</span>
              <ul v-if="plan.notes.length">
                <li v-for="note in plan.notes" :key="note">{{ note }}</li>
              </ul>
              <p v-else>没有触发降级，保持全功能运行。</p>
            </div>
          </section>

          <section class="cs-card c06-card">
            <div class="cs-section-head">
              <div>
                <h2>错误归类演示</h2>
                <p>同样的异常文本，先归一成固定枚举，UI 与降级逻辑再按枚举处理。</p>
              </div>
              <em>核心 6-1</em>
            </div>

            <ul class="c06-errors">
              <li v-for="item in errorRows" :key="item.label">
                <div>
                  <strong>{{ item.label }}</strong>
                  <small>{{ item.error.message }}</small>
                </div>
                <span class="cs-tag" :class="item.code === 'UNKNOWN' ? '' : 'is-primary'">
                  {{ ERROR_LABELS[item.code] }}
                </span>
              </li>
            </ul>
          </section>
        </div>

        <!-- 右列：质量门禁 + 架构分层 + 核心函数 -->
        <div class="c06-col">
          <section class="cs-card c06-card">
            <div class="cs-section-head">
              <div>
                <h2>质量门禁</h2>
                <p>必选项失败会阻塞交付；可选项失败只记警告。取消勾选试试。</p>
              </div>
              <em>核心 6-3</em>
            </div>

            <ul class="c06-checks">
              <li v-for="check in gateChecks" :key="check.id">
                <label>
                  <input v-model="check.passed" type="checkbox" />
                  <span>{{ check.label }}</span>
                </label>
                <span class="cs-tag" :class="check.required ? 'is-primary' : ''">
                  {{ check.required ? "必需" : "可选" }}
                </span>
              </li>
            </ul>

            <div class="c06-gate-result" :class="gate.passed ? 'is-ok' : 'is-blocked'">
              <strong>{{ gate.passed ? "门禁通过，可以交付" : `门禁未通过：${gate.blockers.length} 个阻塞项` }}</strong>
              <div v-if="gate.blockers.length">
                <span>阻塞项：</span>{{ gate.blockers.join("、") }}
              </div>
              <div v-if="gate.warnings.length">
                <span>警告：</span>{{ gate.warnings.join("、") }}
              </div>
            </div>
          </section>

          <section class="cs-card c06-card">
            <div class="cs-section-head">
              <div>
                <h2>架构分层与适配接口</h2>
                <p>工程化不是多写配置文件，而是让依赖方向和资源生命周期可控。</p>
              </div>
            </div>

            <div class="c06-layers">
              <span>views（页面）</span>
              <i>→</i>
              <span>shared（纯逻辑，可单测）</span>
              <i>→</i>
              <span>components/GisCapstone（场景 / 适配）</span>
              <i>→</i>
              <span>Cesium / Three（引擎）</span>
            </div>

            <ul class="c06-notes-list">
              <li>
                <strong>SceneAdapter 统一接口</strong>
                <span>图层增删、相机、拾取、销毁都由适配层暴露统一方法，页面不直接碰引擎 API。</span>
              </li>
              <li>
                <strong>事件只在一层监听</strong>
                <span>双引擎时拾取 / 相机事件只在一个「接收层」监听，再转成业务语义分发。</span>
              </li>
              <li>
                <strong>卸载释放 WebGL 资源</strong>
                <span>geometry / material / texture / renderer 都要 dispose，否则反复进出页面会显存泄漏。</span>
              </li>
              <li>
                <strong>质量命令固定下来</strong>
                <span><code>npm run type-check</code>、<code>npm test</code>、<code>npm run build</code> 全部通过才算可交付。</span>
              </li>
            </ul>
          </section>

          <section class="cs-card c06-card">
            <div class="cs-section-head">
              <div>
                <h2>你要补的核心函数</h2>
                <p>前 3 个在 shared/engineering.ts（可单测），第 4 个在 shared/engineeringCesium.ts（浏览器实测）。</p>
              </div>
              <em>4 个</em>
            </div>
            <ul class="c06-todos">
              <li><code>classifyRenderError(error)</code><span>异常 → 错误枚举</span></li>
              <li><code>resolveDegradePlan(context)</code><span>环境 → 降级计划</span></li>
              <li><code>buildQualityGate(checks)</code><span>检查项 → 门禁结果</span></li>
              <li><code>applyDegradePlan(ctx, plan)</code><span>计划 → 作用于 Cesium</span></li>
            </ul>
            <p class="c06-test-cmd">
              单测：<code>npx vitest run src/views/GisCapstone/shared/engineering.test.ts</code><br />
              引擎验收：切换开关，Cesium 影像 / 分辨率 / 地球显隐应真实变化。
            </p>
          </section>
        </div>
      </div>
    </main>

    <footer class="c06-footer">
      <span>GisCapstone · 阶段 6 / 7</span>
      <span>示例数据仅用于验证技术链路</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { useCesiumViewer } from "@/hooks/gis/useCesiumViewer";
import {
  buildQualityGate,
  classifyRenderError,
  resolveDegradePlan,
  type DegradeContext,
  type ErrorLike,
  type QualityGateCheck,
  type RenderErrorCode,
} from "./shared/engineering";
import { applyDegradePlan } from "./shared/engineeringCesium";

const router = useRouter();

/* —— 降级策略模拟器（核心 6-2） —— */
const webgl2 = ref(true);
const imagery = ref(true);
const memoryHigh = ref(false);
const reducedMotion = ref(false);

const degradeContext = computed<DegradeContext>(() => ({
  webgl2Supported: webgl2.value,
  imageryReachable: imagery.value,
  memoryPressure: memoryHigh.value ? "high" : "low",
  prefersReducedMotion: reducedMotion.value,
}));

const plan = computed(() => resolveDegradePlan(degradeContext.value));

const modeLabel = computed(() => {
  const labels = {
    full: "full · 全功能",
    degraded: "degraded · 降级运行",
    fallback: "fallback · 静态兜底",
  };
  return labels[plan.value.mode];
});

const planRows = computed(() => [
  {
    label: "底图影像",
    value: plan.value.useImagery ? "启用" : "关闭（无底图仍可读）",
  },
  {
    label: "设备像素比上限",
    value: `pixelRatioCap = ${plan.value.pixelRatioCap}`,
  },
  {
    label: "相机飞行 / 循环动画",
    value: plan.value.enableAnimation ? "启用" : "关闭",
  },
]);

/* —— 错误归类演示（核心 6-1） —— */
const SAMPLE_ERRORS: { label: string; error: ErrorLike }[] = [
  { label: "WebGL2 初始化失败", error: { message: "Failed to create WebGL2 context: gpu unavailable" } },
  { label: "上下文丢失", error: { message: "WebGL context lost" } },
  { label: "瓦片服务 502", error: { message: "WMTS tile request failed with 502" } },
  { label: "模型解析失败", error: { message: "GLTFLoader: failed to parse glb" } },
  { label: "未知异常", error: { message: "Unexpected token in response" } },
];

const ERROR_LABELS: Record<RenderErrorCode, string> = {
  WEBGL_UNAVAILABLE: "WEBGL_UNAVAILABLE",
  CONTEXT_LOST: "CONTEXT_LOST",
  IMAGERY_FAILED: "IMAGERY_FAILED",
  MODEL_FAILED: "MODEL_FAILED",
  UNKNOWN: "UNKNOWN",
};

const errorRows = computed(() =>
  SAMPLE_ERRORS.map((item) => ({
    ...item,
    code: classifyRenderError(item.error),
  })),
);

/* —— 质量门禁（核心 6-3） —— */
const gateChecks = reactive<QualityGateCheck[]>([
  { id: "typecheck", label: "vue-tsc 类型检查", required: true, passed: true },
  { id: "unit", label: "核心函数单测全过", required: true, passed: false },
  { id: "browser", label: "浏览器实测无报错", required: true, passed: false },
  { id: "perf", label: "性能预算（P95 达标）", required: false, passed: false },
  { id: "docs", label: "注释与说明完整", required: false, passed: true },
]);

const gate = computed(() => buildQualityGate(gateChecks));

/* —— 已给出：真实 Cesium 视口，用来验证 applyDegradePlan 的效果 —— */
const viewerHostRef = ref<HTMLDivElement>();
const viewerCtx = useCesiumViewer(viewerHostRef, {
  basemap: "arcgis-imagery",
  baseColor: "#08141b",
  requestRender: true,
  view: { lon: 103.905, lat: 31.045, height: 36000, pitch: -68, southOffset: 0.125 },
});

// 环境条件 → 你的 resolveDegradePlan 产出计划 → 你的 applyDegradePlan 作用到 Cesium
watch([viewerCtx, plan], () => {
  const ctx = viewerCtx.value;
  if (!ctx) return;
  applyDegradePlan(ctx, plan.value);
});

function go(path: string): void {
  router.push(path);
}
</script>

<style lang="scss" src="./shared/capstone.scss"></style>

<style scoped lang="scss">
.c06-main {
  max-width: 1240px;
  margin: 0 auto;
  padding: 26px 28px 40px;
}

.c06-head {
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

.c06-kicker {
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

.c06-head-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.c06-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.c06-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.c06-card {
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

.c06-stage-wrap {
  position: relative;
  height: 360px;
  border-radius: 8px;
  border: 1px solid #263a45;
  overflow: hidden;
  background: #08141b;
}

.c06-cesium-host {
  position: absolute;
  inset: 0;
}

.c06-cesium-host :deep(.cesium-viewer-bottom) {
  display: none;
}

.c06-stage-tag,
.c06-stage-mode {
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

.c06-stage-tag {
  left: 10px;
  top: 10px;
}

.c06-stage-mode {
  right: 10px;
  top: 10px;
  font-weight: 600;

  &.is-full {
    color: #63b98a;
    border-color: rgba(99, 185, 138, 0.4);
  }

  &.is-degraded {
    color: #ffd166;
    border-color: rgba(255, 209, 102, 0.4);
  }

  &.is-fallback {
    color: #ff9f43;
    border-color: rgba(255, 159, 67, 0.45);
  }
}

.c06-fallback-mask {
  position: absolute;
  z-index: 3;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 20px;
  background: rgba(8, 20, 27, 0.92);
  text-align: center;

  strong {
    font-size: 14px;
    font-weight: 600;
    color: #ffd166;
  }

  span {
    max-width: 360px;
    font-size: 10px;
    line-height: 1.7;
    color: #a7b7c0;
  }
}

.c06-stage-note {
  margin: 10px 0 0;
  font-size: 10px;
  line-height: 1.6;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
}

.c06-switches {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}

.c06-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  font-size: 11px;
  color: var(--text-2);
  cursor: pointer;

  input {
    accent-color: var(--primary);
  }
}

.c06-plan-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-alt);
  margin-bottom: 8px;

  span {
    font-size: 10px;
    color: var(--muted);
  }

  strong {
    font-size: 12px;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 4px;

    &.is-full {
      background: rgba(46, 125, 50, 0.1);
      color: var(--success);
    }

    &.is-degraded {
      background: rgba(169, 101, 0, 0.1);
      color: var(--warning);
    }

    &.is-fallback {
      background: rgba(179, 38, 30, 0.1);
      color: #b3261e;
    }
  }
}

.c06-plan-rows {
  display: flex;
  flex-direction: column;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface);
  overflow: hidden;
  margin-bottom: 10px;

  div {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);

    &:last-child {
      border-bottom: none;
    }
  }

  span {
    font-size: 10px;
    color: var(--muted);
  }

  strong {
    font-size: 11px;
    font-weight: 500;
    text-align: right;
  }
}

.c06-notes {
  padding: 9px 11px;
  border-radius: 6px;
  border: 1px dashed rgba(11, 110, 153, 0.35);
  background: #f4fafc;

  > span {
    display: block;
    margin-bottom: 4px;
    font-size: 10px;
    color: var(--muted);
  }

  ul {
    margin: 0;
    padding-left: 16px;
    font-size: 10px;
    line-height: 1.8;
    color: var(--text-2);
  }

  p {
    margin: 0;
    font-size: 10px;
    color: var(--text-2);
  }
}

.c06-errors {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 10px;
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
    word-break: break-all;
  }

  .cs-tag {
    flex: none;
    font-size: 9px;
    padding: 2px 6px;
  }
}

.c06-checks {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 0 12px;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface);
  }

  label {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 11px;
    color: var(--text);
    cursor: pointer;
  }

  input {
    accent-color: var(--primary);
  }

  .cs-tag {
    font-size: 9px;
    padding: 1px 6px;
  }
}

.c06-gate-result {
  padding: 10px 12px;
  border-radius: 6px;
  font-size: 11px;
  line-height: 1.7;

  strong {
    display: block;
    font-size: 12px;
    font-weight: 600;
    margin-bottom: 2px;
  }

  div {
    color: inherit;
    opacity: 0.85;

    span {
      font-weight: 600;
    }
  }

  &.is-ok {
    border: 1px solid rgba(46, 125, 50, 0.3);
    background: rgba(46, 125, 50, 0.06);
    color: var(--success);
  }

  &.is-blocked {
    border: 1px solid rgba(179, 38, 30, 0.3);
    background: rgba(179, 38, 30, 0.05);
    color: #b3261e;
  }
}

.c06-layers {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
  padding: 9px 10px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-alt);

  span {
    padding: 3px 8px;
    border-radius: 4px;
    border: 1px solid var(--border);
    background: var(--surface);
    font-size: 10px;
    color: var(--text-2);
  }

  i {
    font-style: normal;
    color: var(--border-strong);
  }
}

.c06-notes-list {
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

.c06-todos {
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

.c06-test-cmd {
  margin: 0;
  font-size: 10px;
  line-height: 1.6;
  color: var(--muted);

  code {
    color: var(--primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
}

.c06-footer {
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
  .c06-head {
    flex-direction: column;
    align-items: flex-start;
  }

  .c06-head-tags {
    justify-content: flex-start;
  }

  .c06-grid {
    grid-template-columns: 1fr;
  }
}
</style>
