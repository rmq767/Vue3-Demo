<!-- prettier-ignore -->
/**
 * GisCapstone · 阶段 3：三维渲染管线（模板，由你来补核心函数）
 *
 * ============ 这一阶段在干什么（人话版） ============
 * 本页是真正的「Cesium + Three 双引擎」：Cesium 地球铺底，Three 透明画布叠在上面。
 *   - Cesium 负责：地球、影像、相机、经纬度；
 *   - Three 负责：局部 ENU 场景（网格 1 格 = 1 米）、设备模型、目标点标记；
 *   - useEngineSync 负责：把 Cesium 相机同步给 Three（或反过来）。
 *
 * 你要补的 ENU 换算函数直接决定「Three 里的目标标记」和「Cesium 上的目标点」能不能对齐：
 *   经纬度 → ECEF（wgs84ToEcef）→ 以原点为 0,0,0 的 ENU（ecefToEnu）→ Three 坐标 (east, up, -north)
 * 如果两个标记重合，说明坐标换算 + 双引擎同步都对了。
 *
 * ============ 已给出（不用改） ============
 *   - 双引擎视口：useCesiumViewer + useThreeScene + useEngineSync 的创建 / 销毁 / 相机同步
 *   - Three 场景内容：灯光、600m 网格、过程化设备模型、目标标记 + Cesium 上的原点 / 目标 Entity
 *   - 左侧「Cesium 主导 / Three 主导」相机切换
 *   - shared/enu.ts 里的椭球常量与 wgs84ToEnu 便捷函数
 *
 * ============ 你要补（3 个核心函数，都在 shared/enu.ts） ============
 *   核心 3-1：wgs84ToEcef        经纬度 + 高程 → ECEF 地心直角坐标
 *   核心 3-2：ecefToEnu          ECEF → 以 origin 为原点的 ENU 偏移（米）
 *   核心 3-3：fitCameraDistance  按球半径与视场角算相机距离（模型取景参考）
 *
 * ============ 验收 ============
 *   实现后把 shared/enu.test.ts 的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared/enu.test.ts
 *   页面验收：
 *   1. 修改目标点经纬高，右侧 ENU 数值变化，Three 里的橙色标记同步移动；
 *   2. 切换「Cesium 主导 / Three 主导」相机，两边视角保持一致；
 *   3. 橙色 Three 标记与 Cesium 上的「目标点」在地球上重合（若 ENU 没实现会停在原点）。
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
            真实双引擎：Cesium 地球 + Three 透明叠加层，同一套相机同步。
            你实现的 ECEF / ENU 换算决定 Three 标记能不能和 Cesium 目标点精准重合。
          </p>
        </div>
        <div class="c03-head-tags">
          <span class="cs-tag is-warning">模板待实现</span>
          <span class="cs-tag is-primary">Cesium + Three</span>
          <span class="cs-tag">ECEF / ENU</span>
          <span class="cs-tag">相机同步</span>
        </div>
      </section>

      <div class="c03-grid">
        <!-- 左列：真实双引擎视口 + 技术要点 -->
        <div class="c03-col">
          <section class="cs-card c03-card">
            <div class="cs-section-head">
              <div>
                <h2>Cesium × Three 双引擎视口</h2>
                <p>Cesium 渲染地球与影像，Three 透明画布叠加局部 ENU 场景，相机由 useEngineSync 同步。</p>
              </div>
              <em>核心 3-1 / 3-2</em>
            </div>

            <div class="c03-engine-stage">
              <div ref="cesiumHostRef" class="c03-cesium-host" />
              <div ref="threeHostRef" class="c03-three-host" />

              <div class="c03-mode-switch">
                <button
                  type="button"
                  :class="{ 'is-active': mode === 'cesium' }"
                  @click="setMode('cesium')"
                >
                  Cesium 主导相机
                </button>
                <button
                  type="button"
                  :class="{ 'is-active': mode === 'three' }"
                  @click="setMode('three')"
                >
                  Three 主导相机
                </button>
              </div>

              <span class="c03-stage-tag">
                {{ mode === "cesium" ? "拖拽地球旋转 / 缩放" : "拖拽 Three 局部场景旋转" }}
              </span>
            </div>

            <div class="c03-engine-legend">
              <span><i class="is-origin" />ENU 原点（cyan）</span>
              <span><i class="is-target" />目标点：Three 橙色块 vs Cesium 橙色点</span>
            </div>
            <p class="c03-hint">
              Three 里的目标标记位置 = <code>(east, up, -north)</code>，来自你的
              <code>wgs84ToEnu(origin, target)</code>；ENU 未实现时标记会停在原点，
              实现后应与 Cesium 目标点在地球上重合。
            </p>
          </section>

          <section class="cs-card c03-card">
            <div class="cs-section-head">
              <div>
                <h2>双引擎分工与技术要点</h2>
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
                <span>把经纬度转成相对原点的 ENU（东-北-天，米）；Three 里 1 单位 = 1 米，轴映射为 (east, up, -north)。</span>
              </li>
              <li>
                <strong>适配层隔离引擎 API</strong>
                <span>本项目把相机同步收敛在 <code>useEngineSync</code>，事件只在一层监听；页面不直接操作对方引擎。</span>
              </li>
              <li>
                <strong>Entity vs Primitive</strong>
                <span>少量交互用 Entity 方便；大量静态物体用 Primitive / 3D Tiles 合批，减少 draw call。</span>
              </li>
            </ul>
          </section>
        </div>

        <!-- 右列：坐标换算 + 核心函数 -->
        <div class="c03-col">
          <section class="cs-card c03-card">
            <div class="cs-section-head">
              <div>
                <h2>坐标换算面板</h2>
                <p>改一改目标点经纬高，观察 ECEF、ENU 与 Three 标记位置的变化。</p>
              </div>
              <em>核心 3-1 / 3-2 / 3-3</em>
            </div>

            <div class="c03-point-block">
              <h3>原点 origin（ENU 的 0,0,0）</h3>
              <div class="c03-origin-fixed">
                lon {{ SITE.lon }} · lat {{ SITE.lat }} · 高 {{ SITE.height }} m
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
              <p class="c03-three-pos">
                Three 标记坐标：<code>({{ targetEnu.east.toFixed(2) }}, {{ targetEnu.up.toFixed(2) }}, {{ (-targetEnu.north).toFixed(2) }})</code>
              </p>
            </div>

            <div class="c03-camera-box">
              <div>
                <span>取景公式参考</span>
                <strong>fitCameraDistance(2, 45, 1.25) = {{ cameraDistance.toFixed(2) }} m</strong>
              </div>
              <p>球半径 2 m，垂直视场角 45°，留白 1.25 倍；Cesium 侧的自动取景可参考工具函数 fitCesiumCameraToSphere。</p>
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
              验收：<code>npx vitest run src/views/GisCapstone/shared/enu.test.ts</code><br />
              引擎验收：Three 橙色标记与 Cesium 目标点重合，两种相机主导模式都能正常切换。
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
import { computed, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import * as THREE from "three";
import * as Cesium from "cesium";
import { useCesiumViewer } from "@/hooks/gis/useCesiumViewer";
import { useThreeScene } from "@/hooks/gis/useThreeScene";
import { useEngineSync, type SyncMode } from "@/hooks/gis/useEngineSync";
import {
  ecefToEnu,
  fitCameraDistance,
  wgs84ToEcef,
  wgs84ToEnu,
  type EnuOffset,
} from "./shared/enu";

const router = useRouter();

/** 局部坐标系原点（ENU 的 0,0,0），与 useEngineSync 的 site 一致 */
const SITE = { lon: 103.93, lat: 31.045, height: 0 };

/** 目标点：默认在原点东北方向约 145 米处，便于观察 ENU 分量 */
const target = reactive({ lon: 103.931, lat: 31.046, height: 20 });

/** 原点 ECEF（核心 3-1） */
const originEcef = computed(() =>
  wgs84ToEcef(SITE.lon, SITE.lat, SITE.height),
);

/** 目标点相对原点的 ENU 偏移（核心 3-1 + 3-2 的便捷组合） */
const targetEnu = computed<EnuOffset>(() => wgs84ToEnu(SITE, { ...target }));

/** 取景距离参考（核心 3-3） */
const cameraDistance = computed(() => fitCameraDistance(2, 45, 1.25));

/* —— 已给出：真实 Cesium 视口 + Three 叠加视口 + 相机同步 —— */
const cesiumHostRef = ref<HTMLDivElement>();
const threeHostRef = ref<HTMLDivElement>();

const cesiumCtx = useCesiumViewer(cesiumHostRef, {
  // 用 WGS84 的 ArcGIS 影像做底图，经纬度与 Three ENU 对齐关系最直观
  basemap: "arcgis-imagery",
  baseColor: "#08141b",
  requestRender: true,
  // southOffset 按「高度 / tan(俯角)」估算，保证原点与目标点落在画面中心附近
  view: { lon: 103.9305, lat: 31.0456, height: 900, pitch: -52, southOffset: 0.0065 },
});

const threeCtx = useThreeScene(threeHostRef, {
  // alpha + background=null：透明画布叠在 Cesium 上面（L09 双引擎方案）
  alpha: true,
  background: null,
  antialias: true,
  pixelRatioCap: 2,
  camera: { fov: 45, near: 0.5, far: 5000, position: [200, 160, 240] },
  controls: { target: [0, 0, 0], damping: 0.08, enabled: false },
});

/** 谁主导相机：cesium = 地球镜头为主，three = 局部场景 OrbitControls 为主 */
const { mode } = useEngineSync(threeCtx, cesiumCtx, SITE, {
  initialMode: "cesium",
});

function setMode(next: SyncMode): void {
  mode.value = next;
}

/* —— 已给出：Three 场景内容 + Cesium 标记 —— */
let targetMarker: THREE.Group | null = null;

/** ENU 偏移 → Three 局部坐标：x = east，y = up，z = -north（见 enuFrame.ts 轴映射说明） */
function enuToThreePosition(offset: EnuOffset): [number, number, number] {
  return [offset.east, offset.up, -offset.north];
}

/** 用基础几何体拼一个米制尺度的通用设备模型（高约 36m，放在 ENU 原点） */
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
    color: 0x5fa8c9,
    roughness: 0.4,
    metalness: 0.3,
    emissive: 0x123a4a,
  });

  // 为了让 650m 高度的 Cesium 相机能看清模型，这里以「米」为单位放大
  const base = new THREE.Mesh(new THREE.CylinderGeometry(22, 24, 5, 32), dark);
  base.position.y = 2.5;
  group.add(base);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(10, 12, 24, 28), metal);
  body.position.y = 17;
  group.add(body);

  const top = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 16), accent);
  top.position.y = 32;
  group.add(top);

  for (const dir of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 20, 16), metal);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(dir * 13, 17, 0);
    group.add(pipe);
  }
  return group;
}

/** 构建橙色目标标记（顶部略尖的方柱，带自发光） */
function buildTargetMarker(): THREE.Group {
  const group = new THREE.Group();
  group.name = "enu-target-marker";
  const mat = new THREE.MeshStandardMaterial({
    color: 0xd6a24c,
    roughness: 0.35,
    metalness: 0.2,
    emissive: 0x6b4a12,
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(18, 30, 18), mat);
  box.position.y = 15;
  group.add(box);
  // 顶部小环，方便在影像背景上辨认
  const ring = new THREE.Mesh(new THREE.TorusGeometry(14, 2.2, 8, 24), mat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 34;
  group.add(ring);
  return group;
}

/** 把 Three 目标标记放到由你的 ENU 结果算出的位置 */
function updateTargetMarker(): void {
  if (!targetMarker) return;
  const [x, y, z] = enuToThreePosition(targetEnu.value);
  targetMarker.position.set(x, y, z);
}

/** 把 Cesium 目标 Entity 移到 target 的经纬高，并刷新画面 */
function updateCesiumMarker(): void {
  const ctx = cesiumCtx.value;
  if (!ctx) return;
  const entity = ctx.viewer.entities.getById("c03-target");
  if (entity) {
    entity.position = new Cesium.ConstantPositionProperty(
      Cesium.Cartesian3.fromDegrees(target.lon, target.lat, target.height),
    );
  }
  ctx.requestRender();
}

// Three 上下文挂载后，往场景里放灯光、网格、设备模型与目标标记
watch(
  threeCtx,
  (ctx) => {
    if (!ctx) return;
    ctx.scene.add(new THREE.HemisphereLight(0xdbeef5, 0x162730, 1.3));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(260, 420, 300);
    ctx.scene.add(sun);

    // 600m × 600m 网格：每格 50m，直观体现「Three 里 1 单位 = 1 米」
    const grid = new THREE.GridHelper(600, 12, 0x3c6577, 0x1f3a46);
    ctx.scene.add(grid);

    ctx.scene.add(buildDeviceModel());

    targetMarker = buildTargetMarker();
    ctx.scene.add(targetMarker);
    updateTargetMarker();
  },
  { immediate: true },
);

// Cesium 上下文挂载后，放「ENU 原点」和「目标点」两个 Entity
watch(
  cesiumCtx,
  (ctx) => {
    if (!ctx) return;
    const viewer = ctx.viewer;
    viewer.entities.add({
      id: "c03-origin",
      name: "ENU 原点",
      position: Cesium.Cartesian3.fromDegrees(SITE.lon, SITE.lat, SITE.height),
      point: {
        pixelSize: 8,
        color: Cesium.Color.fromCssColorString("#5fa8c9"),
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        text: "ENU 原点",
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
    viewer.entities.add({
      id: "c03-target",
      name: "目标点",
      position: Cesium.Cartesian3.fromDegrees(target.lon, target.lat, target.height),
      point: {
        pixelSize: 10,
        color: Cesium.Color.fromCssColorString("#ff9f43"),
        outlineColor: Cesium.Color.fromCssColorString("#08141b"),
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        text: "目标点（Cesium）",
        font: "11px 'Microsoft YaHei', sans-serif",
        fillColor: Cesium.Color.fromCssColorString("#ffd166"),
        outlineColor: Cesium.Color.fromCssColorString("#08141b"),
        outlineWidth: 3,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cesium.Cartesian2(0, -16),
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    updateCesiumMarker();
  },
  { immediate: true },
);

// 目标点经纬高变化 → 同时更新 Three 标记与 Cesium Entity
watch(
  target,
  () => {
    updateTargetMarker();
    updateCesiumMarker();
  },
  { deep: true },
);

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

/* —— 双引擎叠加舞台：Cesium 铺底，Three 透明叠在上面 —— */
.c03-engine-stage {
  position: relative;
  height: 440px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid #263a45;
  background: #08141b;
}

.c03-cesium-host,
.c03-three-host {
  position: absolute;
  inset: 0;
}

.c03-three-host {
  /* 指针事件由 useEngineSync 控制：Cesium 主导时 canvas 为 none，Three 主导时为 auto */
  z-index: 2;
}

.c03-cesium-host :deep(.cesium-viewer-bottom) {
  display: none;
}

.c03-mode-switch {
  position: absolute;
  z-index: 4;
  left: 10px;
  top: 10px;
  display: flex;
  gap: 6px;
  padding: 4px;
  border-radius: 8px;
  background: rgba(10, 26, 34, 0.82);
  border: 1px solid rgba(95, 168, 201, 0.32);

  button {
    padding: 5px 10px;
    border-radius: 5px;
    border: 1px solid transparent;
    background: transparent;
    color: #a7b7c0;
    font-size: 10px;
    cursor: pointer;

    &:hover {
      color: #e6eef2;
    }

    &.is-active {
      background: rgba(95, 168, 201, 0.2);
      border-color: rgba(95, 168, 201, 0.5);
      color: #8fd0ec;
      font-weight: 600;
    }
  }
}

.c03-stage-tag {
  position: absolute;
  z-index: 4;
  right: 10px;
  bottom: 10px;
  padding: 4px 8px;
  border-radius: 4px;
  background: rgba(10, 26, 34, 0.78);
  border: 1px solid rgba(95, 168, 201, 0.26);
  color: #8fd0ec;
  font-size: 10px;
  pointer-events: none;
}

.c03-engine-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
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
    width: 9px;
    height: 9px;
    border-radius: 50%;

    &.is-origin {
      background: #5fa8c9;
    }

    &.is-target {
      background: #ff9f43;
    }
  }
}

.c03-hint {
  margin: 8px 0 0;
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

  code {
    font-size: 10px;
    color: var(--primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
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

.c03-origin-fixed {
  margin-bottom: 8px;
  padding: 7px 9px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--surface-alt);
  font-size: 10px;
  color: var(--text-2);
  font-variant-numeric: tabular-nums;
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

.c03-three-pos {
  margin: 8px 0 0;
  font-size: 10px;
  line-height: 1.6;
  color: var(--text-2);

  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    color: var(--primary);
    font-size: 10px;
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
  line-height: 1.7;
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
