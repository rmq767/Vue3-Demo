<template>
  <div class="lesson-page wl-page">
    <div class="wl-canvas">
      <Stage3D v-show="mode === '3d'" ref="stageRef" :tab="tab" />
      <PlanarPreview v-if="mode === '2d'" :tab="tab" />
    </div>

    <div class="wl-toolbar">
      <div class="wl-seg">
        <button
          type="button"
          :class="{ active: mode === '3d' }"
          @click="mode = '3d'"
        >
          三维
        </button>
        <button
          type="button"
          :class="{ active: mode === '2d' }"
          @click="mode = '2d'"
        >
          二维平面
        </button>
      </div>
      <div class="wl-seg">
        <button
          v-for="item in tabOptions"
          :key="item.key"
          type="button"
          :class="{ active: tab === item.key }"
          @click="tab = item.key"
        >
          {{ item.label }}
        </button>
      </div>
      <button
        v-if="mode === '3d'"
        type="button"
        class="wl-reset"
        @click="stageRef?.resetView()"
      >
        复位视角
      </button>
    </div>

    <div class="lesson-tip wl-tip">
      {{
        mode === "3d"
          ? "拖拽旋转 · 滚轮缩放 · 双击复位 · 标注由 projectToScreen 驱动"
          : "平面正视图 · 水平位移 – 垂深（等比例）"
      }}
    </div>

    <aside class="lesson-side wl-side">
      <header class="lesson-card-head">
        <h1>WL01 · 井身结构示意（教学版）</h1>
        <span>轨迹 · 剖面插值 · 色带 · 扫掠圆管 · 屏幕投影</span>
      </header>

      <p class="wl-intro">
        这一课练的不是页面样式，而是把「井眼数据」变成「可交互三维图」的 4 个核心环节：
        先把数据算对，再把圆管扫出来，最后把三维点准确投到屏幕上。
        按顺序补完 5 个函数，下面 5 个自检变绿即可。
      </p>

      <div class="wl-metrics">
        <div>
          <span>井底 TVD</span>
          <strong>{{ bottomTvdText }}</strong>
        </div>
        <div>
          <span>水平位移</span>
          <strong>{{ bottomDisText }}</strong>
        </div>
        <div>
          <span>{{ tab === "pressure" ? "油管底压力" : "油管底温度" }}</span>
          <strong>{{ tubingValueText }}</strong>
        </div>
        <div>
          <span>计算终点</span>
          <strong>{{ endValueText }}</strong>
        </div>
      </div>

      <div class="wl-legend">
        <span class="wl-legend-axis">TVD / m</span>
        <b>{{ legendMin }}</b>
        <i :style="{ background: rampGradientCss() }"></i>
        <b>{{ legendMax }}</b>
        <span class="wl-legend-unit">{{ tab === "pressure" ? "MPa" : "℃" }}</span>
      </div>
      <div class="wl-legend-note">
        灰色尾段：MD 2,818.5 m 之后未计算{{
          tab === "pressure" ? "压力" : "流体温度"
        }}
      </div>

      <section class="wl-section">
        <div class="wl-section-head">
          <span>实现进度</span>
          <strong>{{ passedCount }} / {{ checks.length }}</strong>
        </div>
        <ul class="wl-checks">
          <li v-for="c in checks" :key="c.id" :class="{ pass: c.passed }">
            <span class="wl-no">{{ c.passed ? "✓" : c.no }}</span>
            <div class="wl-check-body">
              <div class="wl-check-top">
                <strong>{{ c.title }}</strong>
                <em>{{ c.passed ? "通过" : "待实现" }}</em>
              </div>
              <code>{{ c.file }}</code>
              <p>{{ c.task }}</p>
              <small v-if="c.detail">{{ c.detail }}</small>
            </div>
          </li>
        </ul>
        <button class="lesson-btn wl-refresh" type="button" @click="refreshChecks">
          重新自检
        </button>
      </section>

      <ul class="lesson-tasks">
        <li>1. trajectory.ts：trajectoryAt —— 测斜表积分（MD / 井斜角 / 方位角）与等比例坐标</li>
        <li>2. profile.ts：sampleMetric —— 插值、泵同 MD 两点、灰尾</li>
        <li>3. profile.ts：rampRgb —— sRGB 色带插值</li>
        <li>4. tube.ts：buildTubeGeometryData —— 圆环、法线、索引、顶点色</li>
        <li>5. projection.ts：projectToScreen —— NDC → 屏幕像素与可见性</li>
        <li>观察：二维模式验证轨迹与色带，再回三维看圆管与引线</li>
      </ul>

      <p class="wl-hint">
        每个函数上方都有「步骤 / 常见坑 / 验收」，照着注释实现即可；保存后页面自动热更新，
        改完点「重新自检」。单元测试：把
        <code>shared/welllearn.test.ts</code> 顶部 <code>describe.skip</code> 改成
        <code>describe</code>，运行
        <code>npx vitest run src/views/Three/welllearn/shared/welllearn.test.ts</code>。
        <br />
        完整参考实现位于 <code>src/views/Three/wellschematic/</code>，建议全部自检通过后再对照阅读。
      </p>
    </aside>
  </div>
</template>

<script lang="ts">
export default { name: "ThreeWellLearn" };
</script>

<script lang="ts" setup>
import { computed, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import Stage3D from "./welllearn/components/Stage3D.vue";
import PlanarPreview from "./welllearn/components/PlanarPreview.vue";
import {
  BOTTOM_MD,
  BUILD_END_MD,
  PUMP_MD,
  TUBING_BOTTOM_MD,
  samplePath,
  trajectoryAt,
} from "./welllearn/shared/trajectory";
import {
  PROFILE_MAX_MD,
  colorAtMd,
  formatPressure,
  formatTemperature,
  getMetricRange,
  rampGradientCss,
  rampRgb,
  rgbToLinear,
  sampleMetric,
  type RgbColor,
  type TabKey,
} from "./welllearn/shared/profile";
import { buildTubeGeometryData } from "./welllearn/shared/tube";
import { projectToScreen } from "./welllearn/shared/projection";

const tabOptions: { key: TabKey; label: string }[] = [
  { key: "temperature", label: "流体温度" },
  { key: "pressure", label: "压力" },
];

const mode = ref<"3d" | "2d">("3d");
const tab = ref<TabKey>("temperature");
const stageRef = ref<InstanceType<typeof Stage3D> | null>(null);

const near = (value: number, target: number, tolerance: number) =>
  Number.isFinite(value) && Math.abs(value - target) <= tolerance;

const rgbNear = (c: RgbColor, r: number, g: number, b: number, tolerance = 2) =>
  !!c &&
  near(c.r, r, tolerance) &&
  near(c.g, g, tolerance) &&
  near(c.b, b, tolerance);

const errorText = (error: unknown) =>
  `运行抛错：${error instanceof Error ? error.message : String(error)}`;

/* ------------------------------ 实时指标 ------------------------------ */

const bottomPoint = computed(() => {
  try {
    return trajectoryAt(BOTTOM_MD);
  } catch {
    return null;
  }
});

const bottomTvdText = computed(() => {
  const v = bottomPoint.value?.tvd;
  return Number.isFinite(v) ? `${(v as number).toFixed(0)} m` : "—";
});

const bottomDisText = computed(() => {
  const v = bottomPoint.value?.dis;
  return Number.isFinite(v) ? `${(v as number).toFixed(0)} m` : "—";
});

const formatMetric = (md: number) => {
  try {
    const value = sampleMetric(tab.value, md);
    if (value == null) return "—";
    return tab.value === "pressure"
      ? formatPressure(value)
      : formatTemperature(value);
  } catch {
    return "—";
  }
};

const tubingValueText = computed(() => formatMetric(TUBING_BOTTOM_MD));
const endValueText = computed(() => formatMetric(PROFILE_MAX_MD));

const legendRange = computed(() => getMetricRange(tab.value));
const legendMin = computed(() => {
  const min = legendRange.value?.min;
  if (min == null) return "—";
  return tab.value === "pressure" ? min.toFixed(1) : String(Math.round(min));
});
const legendMax = computed(() => {
  const max = legendRange.value?.max;
  if (max == null) return "—";
  return tab.value === "pressure" ? max.toFixed(1) : String(Math.round(max));
});

/* ------------------------------ 自检 ------------------------------ */

interface SelfCheck {
  id: string;
  no: number;
  title: string;
  file: string;
  task: string;
  passed: boolean;
  detail: string;
}

const checks = ref<SelfCheck[]>([]);
const passedCount = computed(() => checks.value.filter((c) => c.passed).length);

function checkTrajectory(): { passed: boolean; detail: string } {
  try {
    const start = trajectoryAt(0);
    const kick = trajectoryAt(400);
    const buildEnd = trajectoryAt(BUILD_END_MD);
    const end = trajectoryAt(BOTTOM_MD);
    const passed =
      near(start.tvd, 0, 1e-6) &&
      near(start.dis, 0, 1e-6) &&
      near(kick.tvd, 400, 1e-6) &&
      near(kick.dis, 0, 1e-6) &&
      near(buildEnd.tvd, 1400, 1.5) &&
      near(buildEnd.dis, 1000, 1.5) &&
      near(end.tvd, 1400, 1) &&
      near(end.dis, 2617.2, 2);
    return {
      passed,
      detail: `井底 TVD ${end.tvd.toFixed(0)} m / 位移 ${end.dis.toFixed(0)} m`,
    };
  } catch (error) {
    return { passed: false, detail: errorText(error) };
  }
}

function checkInterpolation(): { passed: boolean; detail: string } {
  try {
    const t0 = sampleMetric("temperature", 0);
    const tPump = sampleMetric("temperature", PUMP_MD);
    const tAfter = sampleMetric("temperature", PUMP_MD + 0.01);
    const tTubing = sampleMetric("temperature", TUBING_BOTTOM_MD);
    const tEnd = sampleMetric("temperature", PROFILE_MAX_MD);
    const tTail = sampleMetric("temperature", PROFILE_MAX_MD + 1);
    const pPump = sampleMetric("pressure", PUMP_MD);
    const pEnd = sampleMetric("pressure", PROFILE_MAX_MD);
    const passed =
      t0 != null &&
      near(t0, 22.3, 0.01) &&
      tPump != null &&
      near(tPump, 56.8, 0.01) &&
      tAfter != null &&
      near(tAfter, 51.3, 0.05) &&
      tTubing != null &&
      near(tTubing, 52.0, 0.01) &&
      tEnd != null &&
      near(tEnd, 61.9, 0.01) &&
      tTail === null &&
      pPump != null &&
      near(pPump, 5.8, 0.01) &&
      pEnd != null &&
      near(pEnd, 5.2, 0.01);
    return {
      passed,
      detail: `泵出口 ${tPump == null ? "—" : tPump.toFixed(1)} ℃ / 计算终点 ${
        tEnd == null ? "—" : tEnd.toFixed(1)
      } ℃`,
    };
  } catch (error) {
    return { passed: false, detail: errorText(error) };
  }
}

function checkRamp(): { passed: boolean; detail: string } {
  try {
    const c0 = rampRgb(0);
    const cMid = rampRgb(0.18);
    const c1 = rampRgb(1);
    const cLow = rampRgb(-1);
    const cHigh = rampRgb(2);
    const passed =
      rgbNear(c0, 42, 100, 212) &&
      rgbNear(cMid, 29, 155, 209) &&
      rgbNear(c1, 216, 56, 42) &&
      rgbNear(cLow, 42, 100, 212) &&
      rgbNear(cHigh, 216, 56, 42);
    return {
      passed,
      detail: `t=0 → rgb(${c0.r}, ${c0.g}, ${c0.b}) · t=1 → rgb(${c1.r}, ${c1.g}, ${c1.b})`,
    };
  } catch (error) {
    return { passed: false, detail: errorText(error) };
  }
}

function checkTube(): { passed: boolean; detail: string } {
  try {
    const radialSegments = 8;
    const radius = 0.63;
    const data = buildTubeGeometryData(0, BOTTOM_MD, {
      radius,
      radialSegments,
      colorAt: () => ({ r: 255, g: 0, b: 0 }),
    });
    const samples = samplePath(0, BOTTOM_MD, 8).length;
    const ring = radialSegments + 1;
    const expectedVertices = samples * ring;
    const expectedIndices = (samples - 1) * radialSegments * 6;
    const vertexCount = data.positions.length / 3;

    let finite = true;
    for (let i = 0; i < data.positions.length; i++) {
      if (!Number.isFinite(data.positions[i])) {
        finite = false;
        break;
      }
    }

    let normalsOk = data.normals.length === data.positions.length;
    if (normalsOk) {
      for (let i = 0; i < vertexCount; i += Math.max(1, Math.floor(ring / 2))) {
        const nx = data.normals[i * 3];
        const ny = data.normals[i * 3 + 1];
        const nz = data.normals[i * 3 + 2];
        if (!near(Math.hypot(nx, ny, nz), 1, 0.05)) {
          normalsOk = false;
          break;
        }
      }
    }

    let indicesOk = data.indices.length === expectedIndices;
    if (indicesOk) {
      for (let i = 0; i < data.indices.length; i++) {
        const idx = data.indices[i];
        if (!Number.isInteger(idx) || idx < 0 || idx >= vertexCount) {
          indicesOk = false;
          break;
        }
      }
    }

    let seamOk = vertexCount >= ring;
    if (seamOk) {
      const seamIndex = radialSegments;
      for (let axis = 0; axis < 3; axis++) {
        const a = data.positions[axis];
        const b = data.positions[seamIndex * 3 + axis];
        if (!near(a, b, 1e-4)) seamOk = false;
      }
    }

    const linearRed = rgbToLinear({ r: 255, g: 0, b: 0 });
    const colorsOk =
      data.colors.length === data.positions.length &&
      near(data.colors[0], linearRed[0], 1e-3) &&
      near(data.colors[1], linearRed[1], 1e-3) &&
      near(data.colors[2], linearRed[2], 1e-3);

    const passed =
      finite &&
      normalsOk &&
      indicesOk &&
      seamOk &&
      colorsOk &&
      vertexCount === expectedVertices;
    return {
      passed,
      detail: `顶点 ${vertexCount}（期望 ${expectedVertices}） · 三角形 ${
        data.indices.length / 3
      }（期望 ${expectedIndices / 3}）`,
    };
  } catch (error) {
    return { passed: false, detail: errorText(error) };
  }
}

function checkProjection(): { passed: boolean; detail: string } {
  try {
    const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.1, 100);
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();

    const input = new THREE.Vector3(0, 0, 0);
    const center = projectToScreen(input, camera, 800, 600);
    const right = projectToScreen(new THREE.Vector3(1, 0, 0), camera, 800, 600);
    const up = projectToScreen(new THREE.Vector3(0, 1, 0), camera, 800, 600);
    const behind = projectToScreen(
      new THREE.Vector3(0, 0, 10),
      camera,
      800,
      600
    );
    const passed =
      center.visible &&
      near(center.x, 400, 0.5) &&
      near(center.y, 300, 0.5) &&
      right.visible &&
      right.x > center.x &&
      up.visible &&
      up.y < center.y &&
      !behind.visible &&
      input.x === 0 &&
      input.y === 0 &&
      input.z === 0;
    return {
      passed,
      detail: `原点 → (${center.x.toFixed(0)}, ${center.y.toFixed(
        0
      )}) · visible=${center.visible}`,
    };
  } catch (error) {
    return { passed: false, detail: errorText(error) };
  }
}

function refreshChecks() {
  const results = [
    {
      id: "trajectory",
      no: 1,
      title: "轨迹推导 trajectoryAt",
      file: "shared/trajectory.ts",
      task: "按测斜表积分：MD + 井斜角 + 方位角 → TVD / 水平位移",
      ...checkTrajectory(),
    },
    {
      id: "metric",
      no: 2,
      title: "剖面插值 sampleMetric",
      file: "shared/profile.ts",
      task: "线性插值、泵出口/入口同 MD 顺序、计算终点后返回 null",
      ...checkInterpolation(),
    },
    {
      id: "ramp",
      no: 3,
      title: "色带映射 rampRgb",
      file: "shared/profile.ts",
      task: "t 夹紧到 [0,1]，按 sRGB 通道在色标间线性插值",
      ...checkRamp(),
    },
    {
      id: "tube",
      no: 4,
      title: "扫掠圆管 buildTubeGeometryData",
      file: "shared/tube.ts",
      task: "沿轨迹生成圆环顶点、径向法线、三角形索引和线性光顶点色",
      ...checkTube(),
    },
    {
      id: "projection",
      no: 5,
      title: "屏幕投影 projectToScreen",
      file: "shared/projection.ts",
      task: "NDC 转像素、翻转 y、判断点是否在相机前方且可见",
      ...checkProjection(),
    },
  ];
  checks.value = results;
}

onMounted(refreshChecks);
watch(tab, refreshChecks);
</script>

<style lang="scss" src="../GisLearn/shared/lesson.scss"></style>

<style scoped lang="scss">
.wl-page {
  background: #f4f8fb;
}

.wl-canvas {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  right: 424px;
  overflow: hidden;
  background: radial-gradient(
    120% 90% at 45% 0%,
    #fbfdfe 0%,
    #e9f1f4 48%,
    #dbe7ed 100%
  );
}

.wl-toolbar {
  position: absolute;
  top: 16px;
  left: 16px;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.wl-seg {
  display: inline-flex;
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid #dce6ee;
  box-shadow: 0 6px 18px rgba(23, 38, 46, 0.07);
  backdrop-filter: blur(8px);

  button {
    padding: 5px 11px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    font-family: inherit;
    font-size: 11px;
    color: #5f7387;
    cursor: pointer;
    transition: all 0.16s ease;

    &:hover {
      color: #1a6fa8;
    }

    &.active {
      color: #1a6fa8;
      font-weight: 600;
      background: #e9f3fc;
    }
  }
}

.wl-reset {
  padding: 6px 11px;
  border-radius: 8px;
  border: 1px solid #dce6ee;
  background: rgba(255, 255, 255, 0.9);
  font-family: inherit;
  font-size: 11px;
  color: #5f7387;
  cursor: pointer;
  box-shadow: 0 6px 18px rgba(23, 38, 46, 0.07);

  &:hover {
    color: #1a6fa8;
  }
}

.wl-side {
  z-index: 6;
  width: 396px;
  right: 16px;
}

.wl-tip {
  left: 16px;
  transform: none;
}

.wl-intro {
  margin: 0;
  font-size: 11px;
  line-height: 1.75;
  color: #5c707d;
}

.wl-metrics {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;

  > div {
    padding: 8px 10px;
    border-radius: 8px;
    background: #f5f9fa;
    border: 1px solid #e6eef2;
  }

  span {
    display: block;
    font-size: 10px;
    color: #8a9ca7;
  }

  strong {
    display: block;
    margin-top: 3px;
    font-size: 13px;
    font-weight: 600;
    color: #17344f;
    font-variant-numeric: tabular-nums;
  }
}

.wl-legend {
  display: flex;
  align-items: center;
  gap: 0;
  padding: 4px 2px 0;

  b {
    font-size: 11px;
    font-weight: 600;
    color: #1d3448;
    font-variant-numeric: tabular-nums;
    min-width: 22px;
  }

  i {
    flex: 1;
    height: 8px;
    margin: 0 8px;
    border-radius: 5px;
    box-shadow: inset 0 0 0 1px rgba(24, 48, 74, 0.06);
  }
}

.wl-legend-axis {
  font-size: 11px;
  color: #5f7387;
  margin-right: 10px;
  white-space: nowrap;
}

.wl-legend-unit {
  margin-left: 7px;
  font-size: 11px;
  color: #5f7387;
}

.wl-legend-note {
  font-size: 10px;
  color: #7d909b;
  margin-top: 4px;
}

.wl-section {
  padding-top: 10px;
  border-top: 1px dashed #e3ebef;
}

.wl-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;

  span {
    font-size: 11px;
    font-weight: 600;
    color: #2f4458;
  }

  strong {
    font-size: 11px;
    color: #1a6fa8;
    font-variant-numeric: tabular-nums;
  }
}

.wl-checks {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 7px;

  li {
    display: flex;
    gap: 9px;
    padding: 8px 9px;
    border-radius: 7px;
    background: #fbf6f4;
    border: 1px solid #f3e2dc;

    &.pass {
      background: #f2faf6;
      border-color: #d5eedf;

      .wl-no {
        background: #2e9e68;
        color: #ffffff;
        border-color: #2e9e68;
      }

      .wl-check-top em {
        color: #2e9e68;
      }
    }
  }
}

.wl-no {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  margin-top: 1px;
  border-radius: 50%;
  border: 1px solid #ddb3a7;
  background: #ffffff;
  font-size: 10px;
  font-weight: 700;
  color: #b8604a;
}

.wl-check-body {
  min-width: 0;
  flex: 1;

  code {
    display: inline-block;
    margin: 2px 0 0;
    padding: 0 4px;
    border-radius: 3px;
    background: #eef3f6;
    font-family: Consolas, "Courier New", monospace;
    font-size: 10px;
    color: #5c707d;
  }

  p {
    margin: 4px 0 0;
    font-size: 10px;
    line-height: 1.6;
    color: #5c707d;
  }

  small {
    display: block;
    margin-top: 3px;
    font-size: 10px;
    line-height: 1.5;
    color: #8a9ca7;
    word-break: break-word;
  }
}

.wl-check-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;

  strong {
    font-size: 11px;
    font-weight: 600;
    color: #223a4c;
  }

  em {
    flex: 0 0 auto;
    font-style: normal;
    font-size: 10px;
    color: #b8604a;
  }
}

.wl-refresh {
  margin-top: 9px;
  width: 100%;
}

.wl-hint {
  margin: 0;
  font-size: 10px;
  line-height: 1.75;
  color: #7d909b;

  code {
    padding: 0 3px;
    border-radius: 3px;
    background: #eef3f6;
    font-family: Consolas, "Courier New", monospace;
    font-size: 10px;
    color: #4e606b;
    word-break: break-all;
  }
}

@media (max-width: 1200px) {
  .wl-canvas {
    right: 368px;
  }

  .wl-side {
    width: 340px;
  }
}
</style>
