<script lang="ts">
export default { name: "GisMix" };
</script>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import * as Cesium from "cesium";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useCesiumViewer } from "@/hooks/gis/useCesiumViewer";
import { useThreeScene } from "@/hooks/gis/useThreeScene";
import { useEngineSync } from "@/hooks/gis/useEngineSync";
import {
  createEnuFrame,
  fitCesiumCameraToSphere,
  lonLatToThree,
  syncThreeCameraFromCesium,
} from "@/utils/gis/enuFrame";
import {
  measureLineMeters,
  measureRingAreaKm2,
  pointInRing,
  type GeoPoint,
} from "@/components/GisMix/analysis";
import { ORIGIN_WGS84, displayLonLat, localToLonLat } from "@/components/GisMix/geo";
import {
  createFieldScene,
  FEATURES,
  GATE_FEATURE,
  PIPELINE_LOCAL,
  RING_WGS84,
  type FieldScene,
  type SceneFeature,
  type ToThree,
} from "@/components/GisMix/scene";

type BaseMapMode = "satellite" | "grid";

interface StageStats {
  fps: number;
  calls: number;
  triangles: number;
  distanceKm: number;
}

const BOUNDARY_ID = "field-boundary";
/** Three 只渲染局部：相机离场区原点超过 40km 就整层隐藏（手册 6.7 落地红线） */
const LOCAL_RENDER_LIMIT = 40_000;

const cesiumHostRef = ref<HTMLDivElement>();
const threeHostRef = ref<HTMLDivElement>();

const selected = ref<SceneFeature | null>(null);
const baseMap = ref<BaseMapMode>("satellite");
const threeVisible = ref(true);
const axesVisible = ref(false);
const coord = ref<GeoPoint | null>(null);
const stats = ref<StageStats>({ fps: 0, calls: 0, triangles: 0, distanceKm: 0 });

// ==================== 1. ENU 原点（业务数据 WGS84 → 显示坐标 GCJ-02）====================
const [originLon, originLat] = displayLonLat(ORIGIN_WGS84);
const SITE = { lon: originLon, lat: originLat, height: 0 };
const siteFrame = createEnuFrame(SITE);

/** 数据坐标（WGS84）→ Three 局部坐标：统一走 utils/gis/enuFrame 的 lonLatToThree */
const toThree: ToThree = (point, height = 0) => {
  const [lon, lat] = displayLonLat(point);
  return lonLatToThree(siteFrame, lon, lat, height);
};

// ==================== 2. Cesium + Three + 相机同步（复用 hooks/gis）====================
const cesiumCtx = useCesiumViewer(cesiumHostRef, {
  basemap: "amap-satellite",
  baseColor: "#050b14",
  // 管线、井口、火炬每帧都在动，直接持续渲染；按需渲染需要每帧主动 requestRender
  requestRender: false,
});

const threeCtx = useThreeScene(threeHostRef, {
  // alpha + background=null：透明画布叠在 Cesium 上面
  alpha: true,
  background: null,
  pixelRatioCap: 1.25,
  camera: { fov: 45, near: 0.5, far: 60000 },
  // 相机由 Cesium 主导，不需要 Three 的 OrbitControls
  controls: false,
  labels: true,
});

useEngineSync(threeCtx, cesiumCtx, SITE, { initialMode: "cesium" });

// ==================== 3. Three 场景内容 ====================
let field: FieldScene | null = null;
let envTarget: THREE.WebGLRenderTarget | null = null;
let offFrame: (() => void) | null = null;
let unmounted = false;
let fpsFrames = 0;
let fpsWindowStart = performance.now();

watch(
  threeCtx,
  (ctx) => {
    if (!ctx) return;
    ctx.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    ctx.renderer.toneMappingExposure = 1.05;
    ctx.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // 环境贴图：金属件才有反射层次
    const pmrem = new THREE.PMREMGenerator(ctx.renderer);
    envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    ctx.scene.environment = envTarget.texture;
    pmrem.dispose();

    ctx.scene.add(new THREE.HemisphereLight(0xd6e6ff, 0x1a2434, 1.1));
    const sun = new THREE.DirectionalLight(0xfff0dc, 2.2);
    sun.position.set(180, 420, 260);
    ctx.scene.add(sun);
    const fill = new THREE.DirectionalLight(0x8fb6ff, 0.5);
    fill.position.set(-260, 180, -200);
    ctx.scene.add(fill);

    const modelBase = new URL("models/gismix/", document.baseURI).href;
    field = createFieldScene(ctx.scene, modelBase, toThree);

    offFrame = ctx.onFrame((_delta, elapsed) => {
      if (unmounted || !field) return;
      field.axes.visible = axesVisible.value;
      field.update(elapsed);

      const viewer = cesiumCtx.value?.viewer;
      if (viewer) {
        const distance = Cesium.Cartesian3.distance(viewer.camera.positionWC, siteFrame.origin);
        // 远处隐藏 Three 场景，避免局部 ENU 近似在超远视距下漂移
        field.group.visible = threeVisible.value && distance < LOCAL_RENDER_LIMIT;
      }

      // 每 500ms 汇报一次性能指标
      fpsFrames++;
      const now = performance.now();
      if (now - fpsWindowStart >= 500) {
        stats.value = {
          fps: (fpsFrames * 1000) / (now - fpsWindowStart),
          calls: ctx.renderer.info.render.calls,
          triangles: ctx.renderer.info.render.triangles,
          distanceKm: viewer
            ? Cesium.Cartesian3.distance(viewer.camera.positionWC, siteFrame.origin) / 1000
            : 0,
        };
        fpsFrames = 0;
        fpsWindowStart = now;
      }
    });
  },
  { immediate: true },
);

// ==================== 4. Cesium 侧实体 + 取景 + 拾取 ====================
let clickHandler: Cesium.ScreenSpaceEventHandler | null = null;

const allFeatures: SceneFeature[] = [...FEATURES, GATE_FEATURE];

/** 高德影像瓦片全部加载失败时降级到离线网格底图 */
function attachImageryFallback(viewer: Cesium.Viewer): void {
  const provider = viewer.imageryLayers.get(0)?.imageryProvider;
  if (!(provider instanceof Cesium.UrlTemplateImageryProvider)) return;
  let failed = false;
  provider.errorEvent.addEventListener(() => {
    if (failed || unmounted) return;
    failed = true;
    baseMap.value = "grid";
    cesiumCtx.value?.setBasemap("grid");
  });
}

function flyToFeature(id: string): void {
  const viewer = cesiumCtx.value?.viewer;
  const feature = allFeatures.find((item) => item.id === id);
  if (!viewer || !feature) return;
  const [lon, lat] = displayLonLat(feature);
  // 相机落在目标南侧、朝北俯视，保证目标居中（pitch -32° 时水平/垂直分量约为 0.85 / 0.53）
  const range = feature.kind === "tankfarm" ? 280 : 160;
  const target = Cesium.Cartesian3.fromDegrees(lon, lat, 0);
  const frame = Cesium.Transforms.eastNorthUpToFixedFrame(target);
  const offset = new Cesium.Cartesian3(
    0,
    -range * Math.cos(Cesium.Math.toRadians(32)),
    range * Math.sin(Cesium.Math.toRadians(32)),
  );
  viewer.camera.flyTo({
    destination: Cesium.Matrix4.multiplyByPoint(frame, offset, new Cesium.Cartesian3()),
    orientation: {
      heading: Cesium.Math.toRadians(0),
      pitch: Cesium.Math.toRadians(-32),
      roll: 0,
    },
    duration: 1.1,
  });
}

function handleClick(click: Cesium.ScreenSpaceEventHandler.PositionedEvent): void {
  if (unmounted) return;
  const viewer = cesiumCtx.value?.viewer;
  if (!viewer) return;
  const pos = click.position;

  // 1) Cesium 先 drillPick Entity（场区大门走这里；边界多边形本身不参与拾取）
  const cesiumHits = viewer.scene.drillPick(pos, 8);
  for (const hit of cesiumHits) {
    const entity = hit.id instanceof Cesium.Entity ? hit.id : null;
    if (!entity || entity.id === BOUNDARY_ID) continue;
    const feature = allFeatures.find((item) => item.id === entity.id);
    if (feature) {
      coord.value = null;
      selected.value = feature;
      flyToFeature(feature.id);
      return;
    }
  }

  // 2) 没命中 Cesium 实体 → 交给 Three 的 pick 做射线拾取
  const three = threeCtx.value;
  if (three && field) {
    // 飞行中途相机可能还没同步到最新帧，拾取前先对齐一次
    syncThreeCameraFromCesium(siteFrame, viewer, three.camera);
    const rect = viewer.canvas.getBoundingClientRect();
    const hits = three.pick(
      { clientX: rect.left + pos.x, clientY: rect.top + pos.y },
      field.pickTargets,
    );
    const featureId = hits[0]?.object.userData.featureId as string | undefined;
    if (featureId) {
      const feature = allFeatures.find((item) => item.id === featureId);
      if (feature) {
        coord.value = null;
        selected.value = feature;
        flyToFeature(feature.id);
        return;
      }
    }
  }

  // 3) 空白处：椭球拾取，把经纬度显示到 HUD
  coord.value = cesiumCtx.value?.pickLonLat(pos) ?? null;
  selected.value = null;
}

watch(
  cesiumCtx,
  (ctx) => {
    if (!ctx) return;
    const viewer = ctx.viewer;
    const scene = viewer.scene;

    // 暗色外观：关掉天空盒 / 日月 / 大气，避免和暗色 HUD 打架
    if (scene.skyBox) scene.skyBox.show = false;
    if (scene.sun) scene.sun.show = false;
    if (scene.moon) scene.moon.show = false;
    scene.fog.enabled = false;
    if (scene.skyAtmosphere) scene.skyAtmosphere.show = false;

    // 场区边界
    viewer.entities.add({
      id: BOUNDARY_ID,
      name: "场区边界",
      polygon: {
        hierarchy: new Cesium.PolygonHierarchy(
          RING_WGS84.map((point) => {
            const [lon, lat] = displayLonLat(point);
            return Cesium.Cartesian3.fromDegrees(lon, lat, 0);
          }),
        ),
        material: Cesium.Color.fromCssColorString("#38d6ff").withAlpha(0.1),
        outline: true,
        outlineColor: Cesium.Color.fromCssColorString("#5ee7ff"),
      },
    });

    // 场区大门（Cesium Entity）
    const [gateLon, gateLat] = displayLonLat(GATE_FEATURE);
    viewer.entities.add({
      id: GATE_FEATURE.id,
      name: GATE_FEATURE.name,
      position: Cesium.Cartesian3.fromDegrees(gateLon, gateLat, 4),
      point: {
        pixelSize: 11,
        color: Cesium.Color.fromCssColorString("#ffb547"),
        outlineColor: Cesium.Color.fromCssColorString("#1a1204"),
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        text: GATE_FEATURE.name,
        font: "13px 'Microsoft YaHei', sans-serif",
        fillColor: Cesium.Color.fromCssColorString("#ffe0a8"),
        outlineColor: Cesium.Color.fromCssColorString("#050b14"),
        outlineWidth: 3,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cesium.Cartesian2(0, -24),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });

    attachImageryFallback(viewer);

    // 初始取景：按场区包围球自动算机位，不用手调 height
    fitCesiumCameraToSphere(
      siteFrame,
      viewer,
      new THREE.Sphere(new THREE.Vector3(0, 0, 0), 300),
      { heading: -12, pitch: -36, padding: 1.4 },
    );

    clickHandler = new Cesium.ScreenSpaceEventHandler(viewer.canvas);
    clickHandler.setInputAction(handleClick, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  },
  { immediate: true },
);

// ==================== 5. HUD 交互与统计 ====================
/** 一次算好场区静态统计：面积、边界内井数、管线长度（手册第七章） */
const fieldStats = computed(() => {
  const areaKm2 = measureRingAreaKm2(RING_WGS84);
  const wellsInside = FEATURES.filter(
    (item) => item.kind === "well" && pointInRing({ lon: item.lon, lat: item.lat }, RING_WGS84),
  ).length;
  const pipelineMeters = measureLineMeters(
    PIPELINE_LOCAL.map(([east, north]) => localToLonLat(east, north)),
  );
  return { areaKm2, wellsInside, pipelineMeters };
});

const coordText = computed(() => {
  if (!coord.value) return "";
  const lon = coord.value.lon.toFixed(6);
  const lat = coord.value.lat.toFixed(6);
  return `${lat}°N, ${lon}°E`;
});

function toggleBaseMap(): void {
  const next: BaseMapMode = baseMap.value === "satellite" ? "grid" : "satellite";
  const ctx = cesiumCtx.value;
  baseMap.value = next;
  if (!ctx) return;
  ctx.setBasemap(next === "satellite" ? "amap-satellite" : "grid");
  attachImageryFallback(ctx.viewer);
}

function toggleThree(): void {
  threeVisible.value = !threeVisible.value;
}

function toggleAxes(): void {
  axesVisible.value = !axesVisible.value;
}

function closeCard(): void {
  selected.value = null;
}

onBeforeUnmount(() => {
  unmounted = true;
  offFrame?.();
  offFrame = null;
  clickHandler?.destroy();
  clickHandler = null;
  field?.dispose();
  field = null;
  envTarget?.dispose();
  envTarget = null;
});
</script>

<template>
  <div class="gismix-page">
    <div class="gismix-stage">
      <div ref="cesiumHostRef" class="gismix-cesium"></div>
      <div ref="threeHostRef" class="gismix-three"></div>
    </div>

    <header class="gismix-header">
      <div class="gismix-eyebrow">CESIUM + THREE MIXED RENDER</div>
      <h1>数字井场</h1>
      <p>Cesium 管地球与相机 · Three 管局部场景 · 拖拽旋转 / 滚轮缩放 / 点击设施查看详情</p>
    </header>

    <aside class="gismix-controls">
      <button
        class="gis-btn"
        :class="{ 'is-on': baseMap === 'satellite' }"
        type="button"
        @click="toggleBaseMap"
      >
        <span class="gis-btn__dot"></span>
        底图：{{ baseMap === "satellite" ? "卫星影像" : "暗色网格" }}
      </button>
      <button class="gis-btn" :class="{ 'is-on': threeVisible }" type="button" @click="toggleThree">
        <span class="gis-btn__dot"></span>
        Three 图层：{{ threeVisible ? "开" : "关" }}
      </button>
      <button class="gis-btn" :class="{ 'is-on': axesVisible }" type="button" @click="toggleAxes">
        <span class="gis-btn__dot"></span>
        ENU 坐标轴：{{ axesVisible ? "开" : "关" }}
      </button>
      <div class="gismix-origin">
        WGS84 原点 {{ ORIGIN_WGS84.lon }}, {{ ORIGIN_WGS84.lat }}
      </div>
    </aside>

    <transition name="gismix-fade">
      <section v-if="selected" class="gismix-card">
        <button class="gismix-card__close" type="button" aria-label="关闭" @click="closeCard">
          ×
        </button>
        <div class="gismix-card__meta">
          <span class="gismix-card__kind">{{ selected.kindLabel }}</span>
          <span
            class="gismix-card__status"
            :class="{ 'is-fault': selected.state === 'fault' }"
          >
            {{ selected.status }}
          </span>
        </div>
        <h2>{{ selected.name }}</h2>
        <p>{{ selected.desc }}</p>
        <dl class="gismix-card__metrics">
          <div v-for="item in selected.metrics" :key="item.label" class="gismix-card__metric">
            <dt>{{ item.label }}</dt>
            <dd>{{ item.value }}</dd>
          </div>
        </dl>
      </section>
    </transition>

    <footer class="gismix-hud">
      <div class="gismix-hud__item">
        <span>场区面积</span>
        <strong>{{ fieldStats.areaKm2.toFixed(2) }} km²</strong>
      </div>
      <div class="gismix-hud__item">
        <span>边界内井数</span>
        <strong>{{ fieldStats.wellsInside }} 口</strong>
      </div>
      <div class="gismix-hud__item">
        <span>管线长度</span>
        <strong>{{ fieldStats.pipelineMeters.toFixed(0) }} m</strong>
      </div>
      <div class="gismix-hud__item">
        <span>相机视距</span>
        <strong>{{ stats.distanceKm.toFixed(2) }} km</strong>
      </div>
      <div class="gismix-hud__item gismix-hud__item--perf">
        <span>FPS</span>
        <strong>{{ stats.fps > 0 ? stats.fps.toFixed(0) : "--" }}</strong>
      </div>
      <div class="gismix-hud__item gismix-hud__item--perf">
        <span>Draw Calls</span>
        <strong>{{ stats.calls }}</strong>
      </div>
      <div class="gismix-hud__item gismix-hud__item--perf">
        <span>Triangles</span>
        <strong>{{ stats.triangles.toLocaleString() }}</strong>
      </div>
    </footer>

    <div v-if="coordText" class="gismix-coord">椭球拾取：{{ coordText }}</div>
  </div>
</template>

<style lang="scss" scoped>
.gismix-page {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #050b14;
  color: #d9f6ff;
  font-family: "Microsoft YaHei", "PingFang SC", sans-serif;

  &::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 4;
    pointer-events: none;
    background: radial-gradient(
      ellipse at center,
      transparent 55%,
      rgba(3, 8, 16, 0.55) 100%
    );
  }
}

.gismix-stage {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.gismix-cesium {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.gismix-three {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}

.gismix-header,
.gismix-controls,
.gismix-hud,
.gismix-coord,
.gismix-card {
  position: absolute;
  z-index: 6;
}

.gismix-header {
  top: 24px;
  left: 28px;
  max-width: 520px;
  pointer-events: none;

  h1 {
    margin: 6px 0 8px;
    font-size: 30px;
    font-weight: 600;
    letter-spacing: 2px;
    color: #f0fbff;
    text-shadow: 0 2px 12px rgba(0, 0, 0, 0.65);
  }

  p {
    margin: 0;
    font-size: 13px;
    line-height: 1.6;
    color: rgba(196, 226, 240, 0.82);
    text-shadow: 0 1px 6px rgba(0, 0, 0, 0.8);
  }
}

.gismix-eyebrow {
  display: inline-block;
  padding: 3px 10px;
  border: 1px solid rgba(94, 231, 255, 0.45);
  border-radius: 999px;
  font-size: 11px;
  letter-spacing: 1.5px;
  color: #7fe9ff;
  background: rgba(8, 22, 36, 0.66);
}

.gismix-controls {
  top: 24px;
  right: 28px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 208px;
  padding: 14px;
  border: 1px solid rgba(94, 231, 255, 0.24);
  border-radius: 12px;
  background: rgba(7, 17, 29, 0.78);
  backdrop-filter: blur(8px);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
}

.gis-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 9px 12px;
  border: 1px solid rgba(107, 153, 178, 0.35);
  border-radius: 8px;
  background: rgba(12, 28, 44, 0.7);
  color: rgba(204, 232, 244, 0.8);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.2s, background 0.2s, color 0.2s;

  &:hover {
    border-color: rgba(94, 231, 255, 0.6);
    color: #eafcff;
  }

  &.is-on {
    border-color: rgba(94, 231, 255, 0.7);
    background: rgba(18, 52, 72, 0.85);
    color: #eafcff;

    .gis-btn__dot {
      background: #63ffd9;
      box-shadow: 0 0 8px rgba(99, 255, 217, 0.9);
    }
  }
}

.gis-btn__dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: rgba(140, 170, 190, 0.55);
}

.gismix-origin {
  margin-top: 2px;
  font-size: 11px;
  line-height: 1.5;
  color: rgba(160, 196, 214, 0.7);
}

.gismix-card {
  top: 232px;
  right: 28px;
  width: 272px;
  padding: 16px 18px 18px;
  border: 1px solid rgba(94, 231, 255, 0.32);
  border-radius: 12px;
  background: rgba(6, 15, 26, 0.86);
  backdrop-filter: blur(10px);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45);

  h2 {
    margin: 8px 0 6px;
    font-size: 20px;
    font-weight: 600;
    color: #f0fbff;
  }

  p {
    margin: 0 0 14px;
    font-size: 12.5px;
    line-height: 1.7;
    color: rgba(196, 226, 240, 0.82);
  }
}

.gismix-card__close {
  position: absolute;
  top: 8px;
  right: 10px;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: rgba(160, 200, 220, 0.8);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;

  &:hover {
    background: rgba(94, 231, 255, 0.14);
    color: #fff;
  }
}

.gismix-card__meta {
  display: flex;
  align-items: center;
  gap: 8px;
}

.gismix-card__kind,
.gismix-card__status {
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11px;
}

.gismix-card__kind {
  color: #7fe9ff;
  background: rgba(56, 214, 255, 0.12);
  border: 1px solid rgba(56, 214, 255, 0.32);
}

.gismix-card__status {
  color: #8dffd9;
  background: rgba(99, 255, 217, 0.1);
  border: 1px solid rgba(99, 255, 217, 0.3);

  &.is-fault {
    color: #ffb4b4;
    background: rgba(255, 77, 77, 0.14);
    border-color: rgba(255, 92, 92, 0.5);
  }
}

.gismix-card__metrics {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding-top: 12px;
  border-top: 1px solid rgba(94, 231, 255, 0.16);
}

.gismix-card__metric {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;

  dt {
    color: rgba(160, 196, 214, 0.8);
  }

  dd {
    margin: 0;
    color: #eafcff;
    text-align: right;
  }
}

.gismix-hud {
  left: 28px;
  bottom: 24px;
  display: flex;
  flex-wrap: wrap;
  gap: 0;
  border: 1px solid rgba(94, 231, 255, 0.22);
  border-radius: 10px;
  background: rgba(7, 17, 29, 0.78);
  backdrop-filter: blur(8px);
  overflow: hidden;
}

.gismix-hud__item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px 16px;
  border-right: 1px solid rgba(94, 231, 255, 0.12);

  &:last-child {
    border-right: none;
  }

  span {
    font-size: 11px;
    color: rgba(154, 190, 208, 0.78);
  }

  strong {
    font-size: 14px;
    font-weight: 600;
    color: #eafcff;
    font-variant-numeric: tabular-nums;
  }

  &--perf strong {
    color: #7fe9ff;
  }
}

.gismix-coord {
  left: 50%;
  bottom: 24px;
  transform: translateX(-50%);
  padding: 7px 14px;
  border: 1px solid rgba(94, 231, 255, 0.28);
  border-radius: 999px;
  background: rgba(7, 17, 29, 0.82);
  font-size: 12px;
  color: #b8ecff;
  white-space: nowrap;
}

.gismix-fade-enter-active,
.gismix-fade-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.gismix-fade-enter-from,
.gismix-fade-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 900px) {
  .gismix-controls,
  .gismix-card {
    right: 14px;
  }

  .gismix-header {
    left: 16px;
    top: 16px;

    h1 {
      font-size: 24px;
    }

    p {
      display: none;
    }
  }

  .gismix-hud {
    left: 14px;
    right: 14px;
    bottom: 14px;
  }

  .gismix-coord {
    bottom: 92px;
  }
}
</style>
