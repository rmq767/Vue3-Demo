/** * L02 · 坐标与底图对齐 * * 学习目标：WGS84 / GCJ-02 / 屏幕坐标，Cesium
实体与拾取 * 已给出：Cesium
Viewer、高德卫星底图、初始视角、相机高度刷新、销毁骨架 * * 实现要点： * 1.
井位用 fromDegrees 落到地表（point + label） * 2. 坐标读取走
pickEllipsoid，不依赖是否点中实体 * 3. GCJ-02 偏移点：单例实体 + 深色底标签 +
偏移连线 * 4. 卸载时销毁 viewer 与事件处理器 * * 关键认知：高德底图是
GCJ-02，WGS84 坐标直接放上去会偏移几百米。 *
验收：点不漂移（同源坐标）、点击读数正确、开关能看出偏移、无控制台报错。 */
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-card">
      <header class="lesson-card-head">
        <h1>L02 · 坐标与底图对齐</h1>
        <span>Cesium · WGS84 / GCJ-02</span>
      </header>

      <div class="lesson-field">
        <span>点击经度</span>
        <strong>{{ lonText }}</strong>
      </div>
      <div class="lesson-field">
        <span>点击纬度</span>
        <strong>{{ latText }}</strong>
      </div>
      <div class="lesson-field">
        <span>相机高度</span>
        <strong>{{ Math.round(cameraHeight) }} m</strong>
      </div>

      <label class="lesson-toggle">
        <input v-model="showOffset" type="checkbox" />
        <span>显示 GCJ-02 偏移点</span>
      </label>

      <ul class="lesson-tasks">
        <li>井位用 fromDegrees 落到地表</li>
        <li>单击取经纬度并显示</li>
        <li>对比 WGS84 与 GCJ-02 偏移</li>
        <li>卸载销毁 viewer / handler</li>
      </ul>
    </aside>

    <div class="lesson-tip">单击地球取经纬度 · 拖动旋转 · 滚轮缩放</div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from "vue";
import * as Cesium from "cesium";
import coordtransform from "coordtransform";

interface WellSite {
  id: string;
  name: string;
  lon: number;
  lat: number;
}

/** 井位使用 WGS84 经纬度（示意） */
const SITE = { lon: 105.42, lat: 30.18 };
const WELLS: WellSite[] = [
  { id: "W-01", name: "CX-1", lon: 105.406, lat: 30.192 },
  { id: "W-02", name: "CX-2", lon: 105.437, lat: 30.171 },
  { id: "W-03", name: "CX-3", lon: 105.421, lat: 30.158 },
];

const hostRef = ref<HTMLDivElement>();
const clicked = ref<{ lon: number; lat: number } | null>(null);
const cameraHeight = ref(0);
const showOffset = ref(false);
const offsetEntity = shallowRef<Cesium.Entity | null>(null);
const pickEntity = shallowRef<Cesium.Entity | null>(null);

const lonText = computed(() =>
  clicked.value ? clicked.value.lon.toFixed(5) : "—",
);
const latText = computed(() =>
  clicked.value ? clicked.value.lat.toFixed(5) : "—",
);

let viewer: Cesium.Viewer | null = null;
let handler: Cesium.ScreenSpaceEventHandler | null = null;

/** 颜色只创建一次，避免每帧/每次点击 new 常量属性 */
const WELL_POINT_COLOR = Cesium.Color.fromCssColorString("#33d6a6");
const WELL_LABEL_COLOR = Cesium.Color.fromCssColorString("#ffffff");
const ACTIVE_COLOR = Cesium.Color.fromCssColorString("#ff0000");

const onPostRender = () => {
  if (viewer) cameraHeight.value = viewer.camera.positionCartographic.height;
};

/**
 * 偏移实体只在挂载时创建一次，后续切换井位只改位置 / 文本 / 显示状态。
 * 这样既避免重复代码，也不会在 requestRenderMode 下反复创建实体。
 */
function createOffsetEntity(): void {
  if (!viewer) return;
  // 单例：只创建一次，后续用 show 控制显隐；固定 id 便于拾取时识别
  offsetEntity.value = viewer.entities.add({
    id: "offset",
    name: "GCJ-02 偏移点",
    show: false,
    position: Cesium.Cartesian3.fromDegrees(0, 0, 0),
    point: {
      pixelSize: 10,
      // 琥珀色与井位的绿色区分，避免两个点糊在一起
      color: Cesium.Color.fromCssColorString("#FFB703"),
    },
    // 深色底 + 白字：纯色小字压在卫星影像上会"消失"
    label: {
      text: "偏 0 m",
      font: "600 13px 'Microsoft YaHei', 'PingFang SC', sans-serif",
      fillColor: Cesium.Color.WHITE,
      showBackground: true,
      backgroundColor: Cesium.Color.fromCssColorString("rgba(0,0,0,0.62)"),
      backgroundPadding: new Cesium.Cartesian2(6, 3),
      // 标签放到点的右侧，避开正上方的井名
      horizontalOrigin: Cesium.HorizontalOrigin.LEFT,
      verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      pixelOffset: new Cesium.Cartesian2(24, -8),
      // 近距离也不被地表深度遮挡
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    // 连线直观表达"偏移方向 + 距离"，比两个孤立的点更好读
    // 注意：不要用 clampToGround。贴地折线是异步建几何，配合 requestRenderMode
    // 时首帧常常还没准备好，会出现"有时显示、有时不显示"的闪烁。
    polyline: {
      positions: [],
      width: 2,
      // 两点之间直接连直线，不做大地线细分
      arcType: Cesium.ArcType.NONE,
      material: Cesium.Color.fromCssColorString("#FFD166"),
    },
  });
}

/** 根据当前选中井位与开关状态，同步偏移点 */
function syncOffset(): void {
  if (!viewer || !offsetEntity.value) return;

  // 没选井位时默认用第一口，避免勾选开关后毫无反馈
  const well =
    WELLS.find((item) => item.id === pickEntity.value?.id) ?? WELLS[0];

  if (!showOffset.value) {
    offsetEntity.value.show = false;
    viewer.scene.requestRender();
    return;
  }

  // 抬高 5 m：普通折线贴在地表高度会与椭球面深度冲突，抬高后始终可见
  const LINE_LIFT = 5;
  const wgs84 = Cesium.Cartesian3.fromDegrees(well.lon, well.lat, LINE_LIFT);
  const [gcjLon, gcjLat] = coordtransform.wgs84togcj02(well.lon, well.lat);
  const gcj = Cesium.Cartesian3.fromDegrees(gcjLon, gcjLat, LINE_LIFT);
  // 两套坐标下的同名点位相距几百米，这个值直接写进标签
  const distance = Cesium.Cartesian3.distance(wgs84, gcj);

  offsetEntity.value.show = true;
  // 图形属性必须是 Property，更新时统一包一层 ConstantProperty
  offsetEntity.value.position = new Cesium.ConstantPositionProperty(gcj);
  offsetEntity.value.label!.text = new Cesium.ConstantProperty(
    `偏 ${Math.round(distance)} m`,
  );
  offsetEntity.value.polyline!.positions = new Cesium.ConstantProperty([
    wgs84,
    gcj,
  ]);
  viewer.scene.requestRender();
}

// 开关只负责触发同步，创建/更新逻辑都收敛在 syncOffset 里
watch(showOffset, syncOffset);

onMounted(() => {
  const host = hostRef.value;
  if (!host) return;

  viewer = new Cesium.Viewer(host, {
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

  const scene = viewer.scene;
  scene.globe.baseColor = Cesium.Color.fromCssColorString("#0d1a22");
  scene.globe.enableLighting = false;
  scene.globe.depthTestAgainstTerrain = false;
  scene.backgroundColor = Cesium.Color.fromCssColorString("#0d1a22");

  // 高德卫星底图：注意它是 GCJ-02 坐标系
  viewer.imageryLayers.addImageryProvider(
    new Cesium.UrlTemplateImageryProvider({
      url: "https://webst02.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}",
      maximumLevel: 18,
    }),
  );

  viewer.camera.setView({
    // 相机放在井位南侧，否则目标点会落在视口下方
    destination: Cesium.Cartesian3.fromDegrees(
      SITE.lon,
      SITE.lat - 0.135,
      20000,
    ),
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-60),
      roll: 0,
    },
  });

  viewer.scene.postRender.addEventListener(onPostRender);

  // TODO 1：把 WELLS 加进 viewer.entities
  // 提示：position: Cesium.Cartesian3.fromDegrees(lon, lat, 0)
  // 提示：point + label，label 的 verticalOrigin 用 CENTER，pixelOffset 往上抬
  const wellEntities = WELLS.map(
    (well) =>
      new Cesium.Entity({
        id: well.id,
        name: well.name,
        position: Cesium.Cartesian3.fromDegrees(well.lon, well.lat, 0),
        point: {
          pixelSize: 10,
          color: Cesium.Color.fromCssColorString("#33d6a6"),
        },
        label: {
          text: well.name,
          font: "13px sans-serif",
          verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
          pixelOffset: new Cesium.Cartesian2(0, -14),
          fillColor: Cesium.Color.fromCssColorString("#ffffff"),
        },
      }),
  );

  // EntityCollection.add 一次只接收一个 Entity / 构造参数，数组需逐个添加
  for (const well of wellEntities) {
    viewer.entities.add(well);
  }

  // 挂载时就建好偏移实体（默认隐藏），避免首次勾选时动态创建
  createOffsetEntity();

  // TODO 2：单击拾取
  // 提示：new Cesium.ScreenSpaceEventHandler(scene.canvas)
  // 提示：LEFT_CLICK -> scene.pick(event.position) -> picked?.id
  // 提示：用 scene.camera.pickEllipsoid(event.position) 反算经纬度
  // 提示：Cesium.Cartographic.fromCartesian(cartesian) 再 Math.toDegrees
  handler = new Cesium.ScreenSpaceEventHandler(scene.canvas);
  handler.setInputAction(
    (event: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
      // 经纬度只依赖椭球面，和"是否点中实体"无关
      // 获取点击位置笛卡尔坐标
      const cartesian = viewer?.camera.pickEllipsoid(
        event.position,
        viewer?.scene.globe.ellipsoid,
      );
      if (!cartesian) return; // 点到天空，直接忽略
      // 获取点击位置的经纬度坐标
      const cartographic = Cesium.Cartographic.fromCartesian(cartesian!);
      const longitude = Number(
        Cesium.Math.toDegrees(cartographic.longitude).toFixed(6),
      );
      const latitude = Number(
        Cesium.Math.toDegrees(cartographic.latitude).toFixed(6),
      );
      clicked.value = { lon: longitude, lat: latitude };

      const picked = viewer?.scene.pick(event.position)?.id as
        | Cesium.Entity
        | undefined;
      if (!picked || picked === offsetEntity.value) return;
      const point = picked.point;
      if (!point) return;

      // 先统一复位，再点亮当前井位，避免出现多个红点
      viewer?.entities.values.forEach((entity) => {
        if (entity === offsetEntity.value) return;
        if (entity.point) {
          entity.point.color = new Cesium.ConstantProperty(WELL_POINT_COLOR);
        }
        if (entity.label) {
          entity.label.fillColor = new Cesium.ConstantProperty(
            WELL_LABEL_COLOR,
          );
        }
      });

      pickEntity.value = picked;
      point.color = new Cesium.ConstantProperty(ACTIVE_COLOR);
      if (picked.label) {
        picked.label.fillColor = new Cesium.ConstantProperty(ACTIVE_COLOR);
      }

      // 选中变化后同步偏移点；开关关闭时 syncOffset 内部会自动隐藏
      syncOffset();

      // requestRenderMode 下场景按需渲染，数据改了必须手动请求一帧
      viewer?.scene.requestRender();
    },
    Cesium.ScreenSpaceEventType.LEFT_CLICK,
  );
});

onBeforeUnmount(() => {
  viewer?.scene.postRender.removeEventListener(onPostRender);
  handler?.destroy();
  handler = null;
  viewer?.destroy();
  viewer = null;
});
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

