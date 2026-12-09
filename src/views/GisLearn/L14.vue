<!-- prettier-ignore -->
/**
 * L14 · 二维 / 三维联动（脚手架）
 *
 * ============ 这一课到底在干什么（人话版） ============
 *
 * 同一口井，在二维地图上是一个圆点，在三维地球上是一个带标签的点。
 * 它们看起来是两个东西，但业务上必须是「同一个对象」：
 *
 *   - 在二维点一下 CX-1，三维也要亮 CX-1；
 *   - 在三维点一下 CX-2，二维也要亮 CX-2；
 *   - 双击任意一边，两个视图一起飞过去；
 *   - 关掉「管线」图层，两边都消失。
 *
 * 做到这件事的关键不是「画两次」，而是：
 * **两边共享同一份 id、同一份坐标、同一份选中状态。**
 *
 * 本课用 Leaflet（二维）+ Cesium（三维）各画一遍，然后把你写的联动接起来。
 *
 * ============ 已给出 / 你要补 ============
 *
 * 已给出：
 *   - 左右双视图：Leaflet 地图 + Cesium 地球
 *   - 井位 / 管线演示数据（WGS84 经纬度）
 *   - 二维圆点、折线；三维 Entity 点、折线
 *   - 图层开关、详情卡、点击 / 双击入口
 *   - 两个引擎的初始化与销毁
 *
 * TODO 1：syncSelection
 *   把「当前选中的 id」同步到二维样式、三维样式和详情卡。
 *
 * TODO 2：flyToFeature
 *   让二维地图和三维地球一起飞到指定井位 / 管线。
 *
 * TODO 3：setLayerVisible
 *   同时控制二维图层组和三维 Entity 的显隐。
 *
 * ============ 验收标准 ============
 *
 * - 二维点井，三维同 id 的井变亮；三维点井，二维同步；
 * - 双击井位，两边一起飞行定位；
 * - 关闭「管线」后，二维折线和三维管线同时消失；
 * - 清除选择后，所有样式回到默认；
 * - 反复进出页面，地图和 viewer 都被正确销毁。
 */
<template>
  <div class="l14-page">
    <header class="l14-bar">
      <div>
        <h1>L14 · 二维 / 三维联动</h1>
        <p>Leaflet + Cesium · 同一份 id · 同一份选中状态</p>
      </div>

      <div class="l14-tools">
        <label class="l14-check">
          <input v-model="layerVisible.wells" type="checkbox" />
          <span>井位</span>
        </label>
        <label class="l14-check">
          <input v-model="layerVisible.pipelines" type="checkbox" />
          <span>管线</span>
        </label>
        <button class="l14-btn" @click="syncSelection(null)">清除选择</button>
      </div>
    </header>

    <div class="l14-body">
      <section class="l14-pane">
        <span class="l14-pane-label">2D · Leaflet</span>
        <div ref="map2dRef" class="l14-map"></div>
      </section>

      <section class="l14-pane">
        <span class="l14-pane-label">3D · Cesium</span>
        <div ref="map3dRef" class="l14-map"></div>
      </section>

      <aside class="l14-info">
        <h2>{{ selectedTitle }}</h2>
        <p v-if="selectedWell">
          井口：{{ selectedWell.lon.toFixed(5) }}, {{ selectedWell.lat.toFixed(5) }}<br />
          预期日产：{{ selectedWell.output }} 吨/日<br />
          类型：{{ selectedWell.kind }}
        </p>
        <p v-else-if="selectedPipeline">
          管线：{{ selectedPipeline.name }}<br />
          节点数：{{ selectedPipeline.path.length }}
        </p>
        <p v-else class="l14-muted">
          在任意一侧点击井位 / 管线；双击可飞行定位。
        </p>

        <div class="l14-quick">
          <button
            v-for="well in WELLS"
            :key="well.id"
            class="l14-chip"
            :class="{ 'is-active': well.id === selectedId }"
            @click="syncSelection(well.id)"
          >
            {{ well.name }}
          </button>
        </div>

        <ul class="l14-tasks">
          <li>TODO 1：syncSelection 双向同步</li>
          <li>TODO 2：flyToFeature 双视图飞行</li>
          <li>TODO 3：setLayerVisible 图层开关</li>
        </ul>
      </aside>
    </div>

    <div class="l14-tip">
      单击选中 · 双击飞行 · 右上角图层开关
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import * as L from "leaflet";
import * as Cesium from "cesium";

/** 演示站点中心 */
const SITE = { lon: 105.42, lat: 30.18 };

/** Esri World Imagery：二维和三维共用同一套 WGS84 影像，避免坐标偏移 */
const ESRI_TILE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

interface WellSite {
  id: string;
  name: string;
  lon: number;
  lat: number;
  output: number;
  kind: string;
}

interface PipelineDef {
  id: string;
  name: string;
  /** 经纬度节点：[lon, lat] */
  path: Array<[number, number]>;
}

/** 4 口演示井 */
const WELLS: WellSite[] = [
  { id: "CX-1", name: "CX-1", lon: 105.406, lat: 30.192, output: 8.5, kind: "直井" },
  { id: "CX-2", name: "CX-2", lon: 105.437, lat: 30.171, output: 12.4, kind: "定向井" },
  { id: "CX-3", name: "CX-3", lon: 105.421, lat: 30.158, output: 21.8, kind: "水平井" },
  { id: "CX-4", name: "CX-4", lon: 105.392, lat: 30.176, output: 6.2, kind: "直井" },
];

/** 2 条演示管线 */
const PIPELINES: PipelineDef[] = [
  {
    id: "P-1",
    name: "集气干线 1",
    path: [
      [105.406, 30.192],
      [105.418, 30.183],
      [105.437, 30.171],
    ],
  },
  {
    id: "P-2",
    name: "集气干线 2",
    path: [
      [105.437, 30.171],
      [105.429, 30.164],
      [105.421, 30.158],
    ],
  },
];

const map2dRef = ref<HTMLDivElement>();
const map3dRef = ref<HTMLDivElement>();
const selectedId = ref<string | null>(null);
const layerVisible = reactive({ wells: true, pipelines: true });

const selectedWell = computed(
  () => WELLS.find((well) => well.id === selectedId.value) ?? null,
);
const selectedPipeline = computed(
  () => PIPELINES.find((item) => item.id === selectedId.value) ?? null,
);
const selectedTitle = computed(() => {
  if (selectedWell.value) return selectedWell.value.name;
  if (selectedPipeline.value) return selectedPipeline.value.name;
  return "未选择";
});

let map2d: L.Map | null = null;
let wellLayer2d: L.LayerGroup | null = null;
let pipelineLayer2d: L.LayerGroup | null = null;
const markers2d = new Map<string, L.CircleMarker>();
const pipelines2d = new Map<string, L.Polyline>();

let viewer: Cesium.Viewer | null = null;
let handler: Cesium.ScreenSpaceEventHandler | null = null;
let resizeObserver: ResizeObserver | null = null;
const entities3d = new Map<string, Cesium.Entity>();
const pipelines3d = new Map<string, Cesium.Entity>();

/** 默认样式集中放这里，恢复默认时不用到处抄颜色 */
const STYLE_2D = {
  well: { radius: 7, color: "#2f8f78", weight: 2, fillColor: "#33d6a6", fillOpacity: 0.85 },
  wellActive: { radius: 10, color: "#17262e", weight: 3, fillColor: "#ffd166", fillOpacity: 1 },
  pipeline: { color: "#e0a458", weight: 3, opacity: 0.85 },
  pipelineActive: { color: "#ffd166", weight: 6, opacity: 1 },
};

const COLOR_WELL = Cesium.Color.fromCssColorString("#33d6a6");
const COLOR_WELL_ACTIVE = Cesium.Color.fromCssColorString("#ffd166");
const COLOR_PIPE = Cesium.Color.fromCssColorString("#e0a458");
const COLOR_PIPE_ACTIVE = Cesium.Color.fromCssColorString("#ffd166");

/**
 * =====================================================================
 * TODO 1：同步选中状态
 * =====================================================================
 *
 * 输入：id —— 被选中的井 / 管线 id；传 null 表示清除选择
 *
 * 这个函数是整课的「总开关」，要做四件事：
 *
 *   1. 记住当前选中：selectedId.value = id;
 *
 *   2. 二维井位：
 *        markers2d.forEach((marker, wellId) => {
 *          marker.setStyle(wellId === id ? STYLE_2D.wellActive : STYLE_2D.well);
 *        });
 *
 *   3. 二维管线：
 *        pipelines2d.forEach((line, pipeId) => {
 *          line.setStyle(pipeId === id ? STYLE_2D.pipelineActive : STYLE_2D.pipeline);
 *        });
 *
 *   4. 三维井位：
 *        entities3d.forEach((entity, wellId) => {
 *          const active = wellId === id;
 *          if (entity.point) {
 *            entity.point.color = new Cesium.ConstantProperty(
 *              active ? COLOR_WELL_ACTIVE : COLOR_WELL,
 *            );
 *            entity.point.pixelSize = new Cesium.ConstantProperty(active ? 16 : 10);
 *          }
 *          if (entity.label) {
 *            entity.label.fillColor = new Cesium.ConstantProperty(
 *              active ? COLOR_WELL_ACTIVE : Cesium.Color.WHITE,
 *            );
 *          }
 *        });
 *
 *   5. 三维管线：
 *        pipelines3d.forEach((entity, pipeId) => {
 *          const active = pipeId === id;
 *          if (entity.polyline) {
 *            entity.polyline.material = new Cesium.ColorMaterialProperty(
 *              active ? COLOR_PIPE_ACTIVE : COLOR_PIPE,
 *            );
 *            entity.polyline.width = new Cesium.ConstantProperty(active ? 8 : 4);
 *          }
 *        });
 *
 *   6. 改了 Cesium 实体样式后，记得 viewer.scene.requestRender()，
 *      因为 Viewer 开了按需渲染，不主动请求就不会刷新。
 *
 * 注意：
 *   - 不要重新创建实体，只改属性；否则拾取 id 会变，联动会断；
 *   - 两边共享的是 id，不是对象引用；
 *   - 传 null 时，所有对象都会走「默认样式」分支。
 *
 * 验收：
 *   - 二维点 CX-1，二维圆点变大变黄，三维 CX-1 同步变大变黄；
 *   - 三维点 CX-2，二维 CX-2 同步；
 *   - 点「清除选择」所有样式复原。
 * =====================================================================
 */
function syncSelection(id: string | null): void {
  selectedId.value = id;

  // TODO 1: 在这里同步二维样式、三维样式，并请求渲染。
}

/**
 * =====================================================================
 * TODO 2：双视图飞行定位
 * =====================================================================
 *
 * 输入：id —— 井位或管线 id
 *
 * 你要做：
 *
 *   1. 先找对象：
 *        const well = WELLS.find((item) => item.id === id);
 *        const pipeline = PIPELINES.find((item) => item.id === id);
 *
 *   2. 如果是井位：
 *        - 二维：map2d?.flyTo([well.lat, well.lon], 13, { duration: 1.2 });
 *        - 三维：
 *            viewer?.camera.flyTo({
 *              destination: Cesium.Cartesian3.fromDegrees(well.lon, well.lat, 6000),
 *              orientation: {
 *                heading: 0,
 *                pitch: Cesium.Math.toRadians(-55),
 *                roll: 0,
 *              },
 *              duration: 1.4,
 *            });
 *
 *   3. 如果是管线：
 *        - 算经纬度包围盒；
 *        - 二维用 map2d.flyToBounds(L.latLngBounds(...), { padding: [40, 40] });
 *        - 三维用 Cesium.Rectangle.fromDegrees(minLon, minLat, maxLon, maxLat)
 *          作为 camera.flyTo 的 destination。
 *
 *   4. 飞行前可以先 syncSelection(id)，让目标先亮起来。
 *
 * 注意：
 *   - Cesium 的 fromDegrees 参数顺序是 (经度, 纬度, 高度)，别写反；
 *   - Leaflet 的 LatLng 顺序是 (纬度, 经度)，也别写反；
 *   - 相机高度 6000 m 是演示值，太近会穿模，太远看不清。
 *
 * 验收：
 *   - 双击 CX-3，两边都飞到 CX-3 附近；
 *   - 双击管线，二维框住整条线，三维看全整条线；
 *   - 飞行过程中不报错、不黑屏。
 * =====================================================================
 */
function flyToFeature(id: string): void {
  // TODO 2: 找到对象并让两个视图一起飞行。
  void id;
}

/**
 * =====================================================================
 * TODO 3：控制图层显隐
 * =====================================================================
 *
 * 输入：
 *   key     —— "wells" | "pipelines"
 *   visible —— true 显示 / false 隐藏
 *
 * 你要做：
 *
 *   1. 二维：
 *        const layer = key === "wells" ? wellLayer2d : pipelineLayer2d;
 *        if (!map2d || !layer) return;
 *        if (visible) {
 *          if (!map2d.hasLayer(layer)) map2d.addLayer(layer);
 *        } else {
 *          map2d.removeLayer(layer);
 *        }
 *
 *   2. 三维：
 *        const entities = key === "wells" ? entities3d : pipelines3d;
 *        entities.forEach((entity) => { entity.show = visible; });
 *
 *   3. viewer?.scene.requestRender();
 *
 * 注意：
 *   - 二维用 LayerGroup 整体加/减，比逐个 marker 加/减更省事；
 *   - 三维用 entity.show 控制，不要 destroy 实体，否则 id 会丢；
 *   - addLayer 前先 hasLayer，避免重复添加。
 *
 * 验收：
 *   - 关闭井位，二维圆点和三维点同时消失；
 *   - 再打开，两边同时回来；
 *   - 管线开关互不影响。
 * =====================================================================
 */
function setLayerVisible(key: "wells" | "pipelines", visible: boolean): void {
  // TODO 3: 同时控制二维图层组和三维实体显隐。
  void key;
  void visible;
}

/** 已给出：初始化二维 Leaflet */
function init2D(): void {
  if (!map2dRef.value) return;

  map2d = L.map(map2dRef.value, {
    zoomControl: true,
    attributionControl: false,
  }).setView([SITE.lat, SITE.lon], 11);

  L.tileLayer(ESRI_TILE, { maxZoom: 19 }).addTo(map2d);

  pipelineLayer2d = L.layerGroup().addTo(map2d);
  wellLayer2d = L.layerGroup().addTo(map2d);

  PIPELINES.forEach((pipeline) => {
    const latLngs: L.LatLngExpression[] = pipeline.path.map(([lon, lat]) => [
      lat,
      lon,
    ]);
    const line = L.polyline(latLngs, STYLE_2D.pipeline).addTo(pipelineLayer2d!);
    line.on("click", () => syncSelection(pipeline.id));
    line.on("dblclick", () => flyToFeature(pipeline.id));
    pipelines2d.set(pipeline.id, line);
  });

  WELLS.forEach((well) => {
    const marker = L.circleMarker([well.lat, well.lon], STYLE_2D.well).addTo(
      wellLayer2d!,
    );
    marker.on("click", () => syncSelection(well.id));
    marker.on("dblclick", () => flyToFeature(well.id));
    markers2d.set(well.id, marker);
  });
}

/** 已给出：初始化三维 Cesium */
function init3D(): void {
  if (!map3dRef.value) return;

  viewer = new Cesium.Viewer(map3dRef.value, {
    baseLayer: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    baseLayerPicker: false,
    navigationHelpButton: false,
    animation: false,
    timeline: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
  });

  const credit = viewer.cesiumWidget.creditContainer as HTMLElement;
  credit.style.display = "none";

  viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString("#0d1a22");
  viewer.scene.globe.enableLighting = false;
  viewer.scene.backgroundColor = Cesium.Color.fromCssColorString("#0d1a22");

  viewer.imageryLayers.addImageryProvider(
    new Cesium.UrlTemplateImageryProvider({
      url: ESRI_TILE,
      maximumLevel: 19,
    }),
  );

  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(SITE.lon, SITE.lat - 0.1, 16000),
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-60),
      roll: 0,
    },
  });

  PIPELINES.forEach((pipeline) => {
    const positions = Cesium.Cartesian3.fromDegreesArrayHeights(
      pipeline.path.flatMap(([lon, lat]) => [lon, lat, 30]),
    );

    const entity = viewer!.entities.add({
      id: pipeline.id,
      name: pipeline.name,
      polyline: {
        positions,
        width: 4,
        material: COLOR_PIPE,
      },
    });

    pipelines3d.set(pipeline.id, entity);
  });

  WELLS.forEach((well) => {
    const entity = viewer!.entities.add({
      id: well.id,
      name: well.name,
      position: Cesium.Cartesian3.fromDegrees(well.lon, well.lat, 30),
      point: {
        pixelSize: 10,
        color: COLOR_WELL,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        text: well.name,
        font: "600 13px 'Microsoft YaHei', sans-serif",
        fillColor: Cesium.Color.WHITE,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString("rgba(0,0,0,0.6)"),
        backgroundPadding: new Cesium.Cartesian2(6, 3),
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        pixelOffset: new Cesium.Cartesian2(0, -14),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });

    entities3d.set(well.id, entity);
  });

  handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  handler.setInputAction(
    (movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      const picked = viewer?.scene.pick(movement.position);
      if (picked?.id instanceof Cesium.Entity) {
        syncSelection(picked.id.id);
      }
    },
    Cesium.ScreenSpaceEventType.LEFT_CLICK,
  );
  handler.setInputAction(
    (movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      const picked = viewer?.scene.pick(movement.position);
      if (picked?.id instanceof Cesium.Entity) {
        flyToFeature(picked.id.id);
      }
    },
    Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK,
  );

  viewer.scene.requestRender();
}

// 图层开关：checkbox 变化后调用 TODO 3
watch(
  () => layerVisible.wells,
  (visible) => setLayerVisible("wells", visible),
);
watch(
  () => layerVisible.pipelines,
  (visible) => setLayerVisible("pipelines", visible),
);

onMounted(() => {
  init2D();
  init3D();

  // Leaflet 在隐藏/布局变化后需要重新量尺寸
  setTimeout(() => map2d?.invalidateSize(), 0);

  if (map2dRef.value) {
    resizeObserver = new ResizeObserver(() => map2d?.invalidateSize());
    resizeObserver.observe(map2dRef.value);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;

  handler?.destroy();
  handler = null;

  map2d?.remove();
  map2d = null;

  viewer?.destroy();
  viewer = null;

  markers2d.clear();
  pipelines2d.clear();
  entities3d.clear();
  pipelines3d.clear();
});
</script>

<style scoped lang="scss">
.l14-page {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
  background: #0d1a22;
  color: #e8eef2;
  font-family: "PingFang SC", "Microsoft YaHei", sans-serif;
}

.l14-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 18px;
  background: rgba(13, 26, 34, 0.96);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);

  h1 {
    margin: 0;
    font-size: 17px;
    letter-spacing: 0.02em;
  }

  p {
    margin: 4px 0 0;
    font-size: 11px;
    color: #8fa6b2;
  }
}

.l14-tools {
  display: flex;
  align-items: center;
  gap: 14px;
  font-size: 11px;
}

.l14-check {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #b9cbd4;
  cursor: pointer;
}

.l14-btn {
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.06);
  color: #dbe7ec;
  font-size: 11px;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.12);
  }
}

.l14-body {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  background: rgba(255, 255, 255, 0.08);
}

.l14-pane {
  position: relative;
  min-width: 0;
  min-height: 0;
  background: #0d1a22;
}

.l14-pane-label {
  position: absolute;
  top: 10px;
  left: 12px;
  z-index: 3;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(13, 26, 34, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #b9cbd4;
  font-size: 10px;
  pointer-events: none;
}

.l14-map {
  width: 100%;
  height: 100%;
}

.l14-info {
  position: absolute;
  right: 16px;
  bottom: 16px;
  z-index: 5;
  width: 262px;
  padding: 12px;
  border-radius: 10px;
  background: rgba(13, 26, 34, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
  backdrop-filter: blur(8px);

  h2 {
    margin: 0 0 6px;
    font-size: 13px;
    color: #ffd166;
  }

  p {
    margin: 0;
    font-size: 10px;
    line-height: 1.8;
    color: #b9cbd4;
  }
}

.l14-muted {
  color: #7f96a2 !important;
}

.l14-quick {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 9px;
}

.l14-chip {
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.05);
  color: #c6d5dc;
  font-size: 10px;
  cursor: pointer;

  &.is-active {
    background: #ffd166;
    border-color: #ffd166;
    color: #17262e;
    font-weight: 600;
  }
}

.l14-tasks {
  margin: 10px 0 0;
  padding: 8px 0 0 15px;
  border-top: 1px dashed rgba(255, 255, 255, 0.12);
  font-size: 9px;
  line-height: 1.8;
  color: #7f96a2;
}

.l14-tip {
  position: absolute;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  padding: 4px 11px;
  border-radius: 999px;
  background: rgba(13, 26, 34, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: #8fa6b2;
  font-size: 10px;
  pointer-events: none;
}

@media (max-width: 900px) {
  .l14-body {
    grid-template-columns: 1fr;
  }
}
</style>
