<!-- prettier-ignore -->
/**
 * GisCapstone · 阶段 3：三维渲染管线（模板，由你来补核心函数）
 *
 * ============ 这一阶段在干什么（人话版） ============
 * 同一个页面里为什么既有 Cesium 又有 Three？
 *   - Cesium 懂「地球」：经纬度、相机、地形、影像、3D Tiles；
 *   - Three 擅长「局部精细渲染」：后处理、材质、实例化；
 *   - 两边要对接，就必须做坐标换算：经纬度 → ECEF → 以某个原点为 0,0,0 的 ENU。
 *     换算完，Three 场景里的 1 单位 = 1 米，模型就贴在 Cesium 对应的位置旁边。
 *
 * 本页给出一个 Three 局部视口与坐标计算面板：
 *   - 你在 shared/enu.ts 里补 3 个核心函数；
 *   - 页面会实时显示 ECEF、ENU 偏移，并用算出的相机距离给模型取景。
 *
 * ============ 已给出（不用改） ============
 *   - Three 场景的创建 / 光照 / 网格 / 过程化模型 / 轨道控制 / 释放（threeScene.ts + 本页）
 *   - 页面布局与样式
 *   - shared/enu.ts 里的椭球常量与 wgs84ToEnu 便捷函数
 *
 * ============ 你要补（3 个核心函数，都在 shared/enu.ts） ============
 *   核心 3-1：wgs84ToEcef        经纬度 + 高程 → ECEF 地心直角坐标
 *   核心 3-2：ecefToEnu          ECEF → 以 origin 为原点的 ENU 偏移（米）
 *   核心 3-3：fitCameraDistance  按球半径与视场角算相机距离
 *
 * ============ 验收 ============
 *   实现后把 shared/enu.test.ts 的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared/enu.test.ts
 *   页面验收：
 *   1. 修改目标点经纬度，ENU 面板的 east / north 数值跟着变化；
 *   2. 目标点与原点重合时三者都接近 0；
 *   3. 相机距离显示约 6.53（radius=2, fov=45, margin=1.25），点「重新取景」模型完整入画。
 */
<template>
  <div class="cs-page c03">
    <header class="cs-topbar">
      <a class="cs-brand" href="#/GisCapstone" @click.prevent="go('/GisCapstone')">
        <i />
        GisCapstone
      </a>
      <div class="cs-crumb">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <span>/</span>
        <span>阶段 3 · 三维渲染管线</span>
      </div>
      <nav class="cs-nav">
        <button type="button" @click="go('/GisCapstone')">总览</button>
        <button type="button" @click="go('/GisCapstone/C02')">阶段 2 · 瓦片服务</button>
        <button type="button" class="is-active">阶段 3 · 渲染管线</button>
      </nav>
    </header>

    <main class="c03-main">
      <section class="c03-head">
        <div>
          <span class="c03-kicker">STAGE 03 · 模板</span>
          <h1>三维渲染管线</h1>
          <p>
            用 Three 搭一个「局部 ENU 视口」，再把经纬度换算成 ECEF / ENU 喂给它。
            重点是搞清 Cesium 与 Three 的边界、相机取景的数学，以及适配层该隔离什么。
          </p>
        </div>
        <div class="c03-head-tags">
          <span class="cs-tag is-warning">模板待实现</span>
          <span class="cs-tag">ECEF / ENU</span>
          <span class="cs-tag">相机与取景</span>
          <span class="cs-tag">Cesium × Three</span>
        </div>
      </section>

      <div class="c03-grid">
        <!-- 左列：Three 视口 + 分工说明 -->
        <div class="c03-col">
          <section class="cs-card c03-card">
            <div class="cs-section-head">
              <div>
                <h2>局部 ENU 三维视口</h2>
                <p>Three 只画局部场景：网格 1 格 = 1 米，模型原点位于 ENU 的 (0,0,0)。</p>
              </div>
              <em>核心 3-3</em>
            </div>

            <div class="c03-viewport">
              <div ref="hostRef" class="c03-canvas-host" />
              <div class="c03-viewport-bar">
                <span>相机距离：<strong>{{ cameraDistance.toFixed(2) }}</strong> m</span>
                <button type="button" class="cs-btn" @click="refitCamera">重新取景</button>
              </div>
            </div>
            <p class="c03-hint">
              场景与轨道控制已给出；相机距离由你的 <code>fitCameraDistance()</code> 计算。
              未实现时先用占位值，模型也能看到。
            </p>
          </section>

          <section class="cs-card c03-card">
            <div class="cs-section-head">
              <div>
                <h2>引擎分工与技术要点</h2>
                <p>默认纯 Cesium；只有局部精细场景才引入 Three，且必须守住这几条边界。</p>
              </div>
            </div>
            <ul class="c03-notes">
              <li>
                <strong>Cesium 主导相机与地球</strong>
                <span>经纬度、底图 / 地形、拾取、3D Tiles、相机飞行都在 Cesium；双引擎时相机只跟 Cesium 走。</span>
              </li>
              <li>
                <strong>Three 只画局部 ENU 场景</strong>
                <span>把经纬度转成相对原点的 ENU（东-北-天，米），Three 场景里 1 单位 = 1 米，不用再关心地球曲率。</span>
              </li>
              <li>
                <strong>适配层隔离引擎 API</strong>
                <span>页面只依赖 MapFeature / 相机状态等统一接口；换引擎只改适配层，事件只在一层监听。</span>
              </li>
              <li>
                <strong>Entity vs Primitive</strong>
                <span>少量交互用 Entity 方便；大量静态物体用 Primitive / 3D Tiles 合批，减少 draw call。</span>
              </li>
            </ul>
          </section>
        </div>

        <!-- 右列：坐标计算 + 核心函数 -->
        <div class="c03-col">
          <section class="cs-card c03-card">
            <div class="cs-section-head">
              <div>
                <h2>坐标换算与取景</h2>
                <p>改一改经纬度，观察 ECEF、ENU 与相机距离的变化。</p>
              </div>
              <em>核心 3-1 / 3-2 / 3-3</em>
            </div>

            <div class="c03-point-block">
              <h3>原点 origin（ENU 的 0,0,0）</h3>
              <div class="c03-input-row">
                <label>lon<input v-model.number="origin.lon" type="number" step="0.001" /></label>
                <label>lat<input v-model.number="origin.lat" type="number" step="0.001" /></label>
                <label>高<input v-model.number="origin.height" type="number" step="1" /></label>
              </div>
              <div class="c03-ecef">
                <div><span>X</span><strong>{{ originEcef.x.toFixed(2) }}</strong></div>
                <div><span>Y</span><strong>{{ originEcef.y.toFixed(2) }}</strong></div>
                <div><span>Z</span><strong>{{ originEcef.z.toFixed(2) }}</strong></div>
              </div>
            </div>

            <div class="c03-point-block">
              <h3>目标点 target（相对原点的 ENU）</h3>
              <div class="c03-input-row">
                <label>lon<input v-model.number="target.lon" type="number" step="0.0001" /></label>
                <label>lat<input v-model.number="target.lat" type="number" step="0.0001" /></label>
                <label>高<input v-model.number="target.height" type="number" step="1" /></label>
              </div>
              <div class="c03-enu">
                <div><span>east 东</span><strong>{{ targetEnu.east.toFixed(2) }}</strong><em>m</em></div>
                <div><span>north 北</span><strong>{{ targetEnu.north.toFixed(2) }}</strong><em>m</em></div>
                <div><span>up 天</span><strong>{{ targetEnu.up.toFixed(2) }}</strong><em>m</em></div>
              </div>
            </div>

            <div class="c03-camera-box">
              <div>
                <span>取景计算</span>
                <strong>fitCameraDistance(2, 45, 1.25) = {{ cameraDistance.toFixed(2) }} m</strong>
              </div>
              <p>球半径 2 m，垂直视场角 45°，留白 1.25 倍；模型刚好完整落在视锥里。</p>
            </div>
          </section>

          <section class="cs-card c03-card">
            <div class="cs-section-head">
              <div>
                <h2>你要补的核心函数</h2>
                <p>全部在 shared/enu.ts，每个 TODO 上方都有公式、步骤和验收。</p>
              </div>
              <em>3 个</em>
            </div>
            <ul class="c03-todos">
              <li><code>wgs84ToEcef(lon, lat, h)</code><span>经纬度 + 高程 → ECEF</span></li>
              <li><code>ecefToEnu(origin, target)</code><span>ECEF → 东-北-天偏移</span></li>
              <li><code>fitCameraDistance(r, fov, margin)</code><span>按球半径算取景距离</span></li>
            </ul>
            <p class="c03-test-cmd">
              验收：<code>npx vitest run src/views/GisCapstone/shared/enu.test.ts</code>
            </p>
          </section>
        </div>
      </div>
    </main>

    <footer class="c03-footer">
      <span>GisCapstone · 阶段 3 / 7</span>
      <span>示例数据仅用于验证技术链路</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { useRouter } from "vue-router";
import * as THREE from "three";
import { createThreeScene, type ThreeSceneContext } from "@/utils/gis/threeScene";
import {
  ecefToEnu,
  fitCameraDistance,
  wgs84ToEcef,
} from "./shared/enu";
import type { LonLat } from "./shared/types";

const router = useRouter();

/* —— 示例原点与目标点（成都附近，偏移约一百米，方便观察 ENU 数值） —— */
const origin = reactive({ lon: 103.93, lat: 31.045, height: 0 });
const target = reactive({ lon: 103.9308, lat: 31.0458, height: 25 });

/** 原点 ECEF（核心 3-1） */
const originEcef = computed(() =>
  wgs84ToEcef(origin.lon, origin.lat, origin.height),
);

/**
 * 目标点相对原点的 ENU 偏移（核心 3-2）：
 * 先把目标经纬度转成 ECEF，再交给 ecefToEnu 投影到东-北-天。
 */
const targetEnu = computed(() =>
  ecefToEnu(origin, wgs84ToEcef(target.lon, target.lat, target.height)),
);

/** 相机取景距离（核心 3-3）：半径 2 米、垂直视场角 45°、留白 1.25 */
const cameraDistance = computed(() => fitCameraDistance(2, 45, 1.25));

/* —— Three 局部视口（已给出） —— */
const hostRef = ref<HTMLDivElement>();
let threeCtx: ThreeSceneContext | null = null;

/** 用基础几何体拼一个通用设备模型（不依赖任何外部模型文件） */
function buildDeviceModel(): THREE.Group {
  const group = new THREE.Group();
  group.name = "device-model";

  const metal = new THREE.MeshStandardMaterial({
    color: 0xb8cbd4,
    roughness: 0.42,
    metalness: 0.35,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x3a505c,
    roughness: 0.6,
    metalness: 0.2,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: 0xd6a24c,
    roughness: 0.4,
    metalness: 0.3,
  });

  // 底座
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.6, 0.3, 32), dark);
  base.position.y = 0.15;
  group.add(base);

  // 主体
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 1.5, 28), metal);
  body.position.y = 1.05;
  group.add(body);

  // 顶部阀体（金黄色点缀）
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 16), accent);
  top.position.y = 2.05;
  group.add(top);

  // 两侧支管
  for (const dir of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.4, 16), metal);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(dir * 0.95, 1.05, 0);
    group.add(pipe);
  }

  // 侧面控制箱
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.3), dark);
  box.position.set(0, 0.95, 0.85);
  group.add(box);
  return group;
}

/** 按你的 fitCameraDistance 把相机放到合适距离；未实现时用安全占位值 */
function refitCamera(): void {
  if (!threeCtx) return;
  const distance = cameraDistance.value;
  const safe = Number.isFinite(distance) && distance > 0.5 ? distance : 8;
  threeCtx.camera.position.set(safe * 0.62, safe * 0.5, safe * 0.72);
  threeCtx.camera.lookAt(0, 1, 0);
  threeCtx.controls?.target.set(0, 1, 0);
  threeCtx.controls?.update();
}

onMounted(() => {
  const host = hostRef.value;
  if (!host) return;

  threeCtx = createThreeScene(host, {
    background: "#0a1a22",
    camera: { fov: 45, near: 0.1, far: 200 },
    controls: { target: [0, 1, 0], damping: 0.08 },
    pixelRatioCap: 2,
  });

  // 灯光：半球光给环境底色，平行光给模型明暗关系
  threeCtx.scene.add(new THREE.HemisphereLight(0xdbeef5, 0x162730, 1.15));
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.position.set(6, 10, 8);
  threeCtx.scene.add(sun);

  // 地面网格：1 格 = 1 米，帮助理解 ENU 场景是「米制局部坐标」
  const grid = new THREE.GridHelper(12, 12, 0x3c6577, 0x1f3a46);
  threeCtx.scene.add(grid);

  const model = buildDeviceModel();
  threeCtx.scene.add(model);

  // 让模型缓慢自转，方便观察；卸载时由 threeScene.dispose 统一清理
  threeCtx.onFrame((delta) => {
    model.rotation.y += delta * 0.22;
  });

  refitCamera();
});

onBeforeUnmount(() => {
  // 必须销毁：释放几何体 / 材质 / WebGL 上下文，否则反复进出会泄漏显存
  threeCtx?.dispose();
  threeCtx = null;
});

function go(path: string): void {
  router.push(path);
}
</script>

<style lang="scss" src="./shared/capstone.scss"></style>

<style scoped lang="scss">
.c03-main {
  max-width: 1240px;
  margin: 0 auto;
  padding: 26px 28px 40px;
}

.c03-head {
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

.c03-kicker {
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

.c03-head-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
}

.c03-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 16px;
  align-items: start;
}

.c03-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.c03-card {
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

.c03-viewport {
  overflow: hidden;
  border-radius: 8px;
  border: 1px solid #263a45;
  background: #0a1a22;
}

.c03-canvas-host {
  position: relative;
  width: 100%;
  height: 380px;
  overflow: hidden;
}

.c03-viewport-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-top: 1px solid #263a45;
  background: #13242d;
  color: #a7b7c0;
  font-size: 11px;

  strong {
    color: #8fd0ec;
    font-variant-numeric: tabular-nums;
  }

  .cs-btn {
    height: 28px;
    padding: 0 10px;
    font-size: 10px;
  }
}

.c03-hint {
  margin: 10px 0 0;
  font-size: 10px;
  line-height: 1.7;
  color: var(--muted);

  code {
    color: var(--primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
}

.c03-notes {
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

.c03-point-block {
  margin-bottom: 14px;

  h3 {
    margin: 0 0 8px;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-2);
  }
}

.c03-input-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 8px;

  label {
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
}

.c03-ecef,
.c03-enu {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;

  div {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 7px 9px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--surface-alt);
  }

  span {
    font-size: 9px;
    color: var(--muted);
    white-space: nowrap;
  }

  strong {
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    word-break: break-all;
  }
}

.c03-enu {
  div {
    border-color: rgba(11, 110, 153, 0.3);
    background: rgba(11, 110, 153, 0.05);
    flex-wrap: wrap;
  }

  strong {
    color: var(--primary);
  }

  em {
    font-style: normal;
    font-size: 9px;
    color: var(--muted);
  }
}

.c03-camera-box {
  margin-top: 4px;
  padding: 10px 12px;
  border-radius: 6px;
  border: 1px dashed rgba(11, 110, 153, 0.35);
  background: #f4fafc;

  div {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  span {
    font-size: 10px;
    color: var(--muted);
  }

  strong {
    font-size: 12px;
    font-weight: 600;
    color: var(--primary);
    font-variant-numeric: tabular-nums;
  }

  p {
    margin: 6px 0 0;
    font-size: 10px;
    line-height: 1.6;
    color: var(--text-2);
  }
}

.c03-todos {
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

.c03-test-cmd {
  margin: 0;
  font-size: 10px;
  line-height: 1.6;
  color: var(--muted);

  code {
    color: var(--primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
}

.c03-footer {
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
  .c03-head {
    flex-direction: column;
    align-items: flex-start;
  }

  .c03-head-tags {
    justify-content: flex-start;
  }

  .c03-grid {
    grid-template-columns: 1fr;
  }
}
</style>
