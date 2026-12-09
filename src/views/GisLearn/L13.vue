<!-- prettier-ignore -->
/**
 * L13 · 地形、模型与 3D Tiles（脚手架）
 *
 * ============ 这一课到底在干什么（人话版） ============
 *
 * 前面 L09 已经让 Cesium 和 Three 看起来像同一个场景。
 * 这一课单独回到 Cesium，补三件「真实地理底座」必备的事：
 *
 *   1. 地形（Terrain）
 *      默认的 Cesium 地球是一个光滑椭球，没有山、没有沟。
 *      加载地形服务后，地表才有起伏，井位才能「贴地」。
 *
 *   2. 模型（glTF / glb）
 *      一个井场、一台设备、一架飞机，都可以是 glb 模型。
 *      本课用项目里已有的 public/models/Cesium_Air.glb 做演示。
 *
 *   3. 3D Tiles
 *      当模型/点云/倾斜摄影大到几个 GB 时，不能一次性下载。
 *      3D Tiles 会把数据切成小块，按视野流式加载。
 *      这是 Cesium 做城市级/油田级三维的看家本领。
 *
 * ============ 三个必须先搞懂的名词 ============
 *
 * 1) EllipsoidTerrainProvider
 *    最简单的「地形」：一个光滑椭球面。离线可用，不需要网络。
 *
 * 2) CesiumTerrainProvider
 *    真正的地形服务，通常是 quantized-mesh 格式，按经纬度/层级请求。
 *    需要一个地形服务地址（自托管或购买），不是随便填个网址就行。
 *
 * 3) Cesium3DTileset
 *    3D Tiles 数据集的入口。加载后 Cesium 会根据相机距离自动请求瓦片。
 *    常见格式：b3dm（建筑）、pnts（点云）、i3dm（实例化模型）、glTF。
 *
 * ============ 已给出 / 你要补 ============
 *
 * 已给出：
 *   - Cesium Viewer、Esri 影像、初始视角、井位 Entity
 *   - 本地 glb 模型加载（Cesium_Air.glb）
 *   - 地形切换按钮、3D Tiles 地址输入框、状态显示
 *   - 生命周期清理
 *
 * TODO 1：switchTerrain
 *   在「椭球面」和「真实地形服务」之间切换。
 *
 * TODO 2：loadTileset
 *   从输入框读取 tileset.json 地址，加载、替换、飞行定位。
 *
 * ============ 验收标准 ============
 *
 * - 点「椭球面」不报错，地球恢复光滑；
 * - 填了合法地形地址后，点「真实地形」能看到地表起伏；
 * - 填了合法 3D Tiles 地址后，能加载并飞行到数据集范围；
 * - 加载失败时状态栏给出可读错误，不是白屏；
 * - 反复切换/加载不叠加旧数据，卸载后 viewer 被销毁。
 */
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-side">
      <header class="lesson-card-head">
        <h1>L13 · 地形、模型与 3D Tiles</h1>
        <span>Cesium · 真实地理底座</span>
      </header>

      <div class="l13-badge-row">
        <span class="l13-badge">M5 地理底座</span>
        <span class="l13-badge l13-badge-warn">井位为演示数据</span>
      </div>

      <h2 class="l13-title">1. 地形</h2>
      <p class="l13-muted">
        椭球面离线可用；真实地形需要自备 quantized-mesh 服务地址。
      </p>
      <div class="l13-btn-row">
        <button
          class="lesson-btn"
          :class="{ 'is-active': terrainMode === 'ellipsoid' }"
          @click="switchTerrain('ellipsoid')"
        >
          椭球面
        </button>
        <button
          class="lesson-btn"
          :class="{ 'is-active': terrainMode === 'terrain' }"
          @click="switchTerrain('terrain')"
        >
          真实地形
        </button>
      </div>
      <div class="l13-status">
        <span>地形状态</span>
        <strong>{{ terrainStatus }}</strong>
      </div>

      <h2 class="l13-title l13-title-gap">2. 3D Tiles</h2>
      <p class="l13-muted">
        填一个 tileset.json 地址。没有现成数据就先跳过，不影响地形与模型学习。
      </p>
      <input
        v-model="tilesetUrl"
        class="l13-input"
        type="text"
        placeholder="https://example.com/xxx/tileset.json"
      />
      <button class="lesson-btn l13-load-btn" :disabled="loadingTileset" @click="loadTileset">
        {{ loadingTileset ? "加载中…" : "加载 3D Tiles" }}
      </button>
      <div class="l13-status">
        <span>瓦片状态</span>
        <strong>{{ tilesetStatus }}</strong>
      </div>

      <h2 class="l13-title l13-title-gap">3. 场景里的对象</h2>
      <ul class="l13-list">
        <li>Esri World Imagery：WGS84 影像底图</li>
        <li>3 口演示井：Entity 点 + 标签，贴地显示</li>
        <li>本地 glb：public/models/Cesium_Air.glb</li>
      </ul>

      <ul class="lesson-tasks">
        <li>TODO 1：switchTerrain 切换地形</li>
        <li>TODO 2：loadTileset 加载瓦片</li>
        <li>观察：真实地形下井位是否贴地</li>
        <li>观察：3D Tiles 加载后相机能否飞行定位</li>
      </ul>

      <p class="l13-hint">
        3D Tiles / 地形服务通常有跨域限制，需要服务端允许 CORS；
        Cesium ion 的资源还需要 access token。演示环境不要写死真实密钥。
      </p>
    </aside>

    <div class="lesson-tip">拖动地球旋转 · 滚轮缩放 · 切换地形观察地表起伏</div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import * as Cesium from "cesium";

/** 演示站点：四川盆地附近 */
const SITE = { lon: 105.42, lat: 30.18 };

/**
 * 真实地形服务地址（quantized-mesh）
 *
 * 留空表示没有配置。你可以填自托管地址，例如：
 *   https://your-domain.com/terrain/
 * 不要填一个普通网页地址，CesiumTerrainProvider 只认地形瓦片服务。
 */
const TERRAIN_URL = "";

interface WellSite {
  id: string;
  name: string;
  lon: number;
  lat: number;
}

/** 3 口演示井（WGS84 示意坐标） */
const WELLS: WellSite[] = [
  { id: "W-01", name: "CX-1", lon: 105.406, lat: 30.192 },
  { id: "W-02", name: "CX-2", lon: 105.437, lat: 30.171 },
  { id: "W-03", name: "CX-3", lon: 105.421, lat: 30.158 },
];

const hostRef = ref<HTMLDivElement>();
const terrainMode = ref<"ellipsoid" | "terrain">("ellipsoid");
const terrainStatus = ref("椭球面（离线兜底）");
const tilesetUrl = ref("");
const tilesetStatus = ref("未加载");
const loadingTileset = ref(false);

let viewer: Cesium.Viewer | null = null;
let tileset: Cesium.Cesium3DTileset | null = null;
let localModel: Cesium.Model | null = null;

/**
 * 已给出：加井位 Entity
 *
 * heightReference: CLAMP_TO_GROUND 让点自动贴在地形/椭球面上，
 * 否则地形一有起伏，井位就会悬空或埋进山里。
 */
function addWellEntities(): void {
  if (!viewer) return;

  WELLS.forEach((well) => {
    viewer?.entities.add({
      id: well.id,
      name: well.name,
      position: Cesium.Cartesian3.fromDegrees(well.lon, well.lat, 0),
      point: {
        pixelSize: 10,
        color: Cesium.Color.fromCssColorString("#33d6a6"),
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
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
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
  });
}

/**
 * 已给出：加载本地 glb 模型
 *
 * 模型放在 public/models/Cesium_Air.glb，Vite 会把它作为静态资源提供。
 * scale 是演示值，不同模型的实际尺寸差别很大，按需调整。
 */
async function loadLocalModel(): Promise<void> {
  if (!viewer) return;

  try {
    localModel = await Cesium.Model.fromGltfAsync({
      url: "/models/Cesium_Air.glb",
      modelMatrix: Cesium.Transforms.eastNorthUpToFixedFrame(
        Cesium.Cartesian3.fromDegrees(SITE.lon, SITE.lat, 60),
      ),
      scale: 80,
      minimumPixelSize: 64,
    });

    viewer.scene.primitives.add(localModel);
    viewer.scene.requestRender();
  } catch (error) {
    console.warn("[L13] 本地 glb 加载失败：", error);
  }
}

/**
 * =====================================================================
 * TODO 1：切换地形
 * =====================================================================
 *
 * 输入：mode = "ellipsoid" | "terrain"
 *
 * 你要做：
 *
 *   1. 椭球面分支（已给出思路）：
 *        viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
 *        viewer.scene.globe.depthTestAgainstTerrain = false;
 *        terrainMode.value = "ellipsoid";
 *        terrainStatus.value = "椭球面（离线兜底）";
 *        viewer.scene.requestRender();
 *
 *   2. 真实地形分支：
 *        - 先判断 TERRAIN_URL 是否为空；为空就把状态改成
 *          「未配置地形地址」并 return；
 *        - 用 await Cesium.CesiumTerrainProvider.fromUrl(TERRAIN_URL, {
 *            requestVertexNormals: true,
 *          }) 发请求；
 *        - 成功后赋给 viewer.terrainProvider，
 *          打开 viewer.scene.globe.depthTestAgainstTerrain = true；
 *        - terrainMode.value = "terrain"，状态写「真实地形已加载」；
 *        - viewer.scene.requestRender()。
 *
 *   3. 失败处理：
 *        catch 里把错误写进 terrainStatus，并回退到椭球面，
 *        不要让页面上留着一个「加载中」的状态。
 *
 * 注意：
 *   - 地形服务是异步的，函数要写成 async；
 *   - 切换后要 requestRender()，因为 viewer 开了按需渲染；
 *   - 不要每次切换都 new 一个 Viewer，只换 terrainProvider。
 *
 * 验收：
 *   - 点「椭球面」立即生效；
 *   - 没填地址时点「真实地形」，状态栏提示未配置，不报错；
 *   - 填了合法地址后，地球出现起伏，井位仍贴地。
 * =====================================================================
 */
async function switchTerrain(mode: "ellipsoid" | "terrain"): Promise<void> {
  if (!viewer) return;

  if (mode === "ellipsoid") {
    viewer.terrainProvider = new Cesium.EllipsoidTerrainProvider();
    viewer.scene.globe.depthTestAgainstTerrain = false;
    terrainMode.value = "ellipsoid";
    terrainStatus.value = "椭球面（离线兜底）";
    viewer.scene.requestRender();
    return;
  }

  // TODO: 实现真实地形分支（判断 TERRAIN_URL、await fromUrl、失败回退）
  terrainMode.value = "terrain";
  terrainStatus.value = TERRAIN_URL ? "TODO 1：还没实现" : "未配置地形地址";
}

/**
 * =====================================================================
 * TODO 2：加载 3D Tiles
 * =====================================================================
 *
 * 输入：tilesetUrl.value（用户在输入框里填的 tileset.json 地址）
 *
 * 你要做：
 *
 *   1. 取地址并 trim：
 *        const url = tilesetUrl.value.trim();
 *   2. 空地址直接提示「请先填写 3D Tiles 地址」并 return；
 *   3. 打开 loadingTileset，防止重复点击；
 *   4. 用 await Cesium.Cesium3DTileset.fromUrl(url, {
 *        maximumScreenSpaceError: 16,
 *      }) 加载；
 *   5. 如果已有旧 tileset，先从 viewer.scene.primitives 移除，
 *      再 add 新的，避免两套瓦片叠在一起；
 *   6. await viewer.zoomTo(next) 让相机飞到数据集范围；
 *   7. 状态写「已加载」；失败写「加载失败：xxx」；
 *   8. finally 里把 loadingTileset 关掉。
 *
 * 注意：
 *   - 3D Tiles 地址必须以 tileset.json 结尾（或服务端返回同样结构）；
 *   - 跨域失败时浏览器控制台会有 CORS 报错，状态栏只能显示一个概括；
 *   - 不要忘记 requestRender()；
 *   - 卸载时要把 tileset 从 primitives 移除（destroy viewer 也会处理，
 *     但显式移除更清楚）。
 *
 * 提示：
 *   const next = await Cesium.Cesium3DTileset.fromUrl(url, {
 *     maximumScreenSpaceError: 16,
 *   });
 *   if (tileset) viewer.scene.primitives.remove(tileset);
 *   tileset = next;
 *   viewer.scene.primitives.add(tileset);
 *   await viewer.zoomTo(tileset);
 *
 * 验收：
 *   - 填合法地址后能加载并定位；
 *   - 连续加载两个数据集不会叠在一起；
 *   - 填错地址时状态栏可读，页面不白屏。
 * =====================================================================
 */
async function loadTileset(): Promise<void> {
  // TODO: 按上面的步骤实现。现在只给出一个占位状态。
  tilesetStatus.value = "TODO 2：还没实现";
}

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

  // 隐藏 Cesium 版权容器（演示用；商用交付请遵守数据许可）
  const credit = viewer.cesiumWidget.creditContainer as HTMLElement;
  credit.style.display = "none";

  const scene = viewer.scene;
  scene.globe.baseColor = Cesium.Color.fromCssColorString("#0d1a22");
  scene.globe.enableLighting = false;
  scene.globe.depthTestAgainstTerrain = false;
  scene.backgroundColor = Cesium.Color.fromCssColorString("#0d1a22");

  // Esri World Imagery：WGS84 影像，和井位坐标同源
  viewer.imageryLayers.addImageryProvider(
    new Cesium.UrlTemplateImageryProvider({
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      maximumLevel: 19,
    }),
  );

  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(SITE.lon, SITE.lat - 0.12, 18000),
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-60),
      roll: 0,
    },
  });

  addWellEntities();
  void loadLocalModel();
});

onBeforeUnmount(() => {
  if (viewer && tileset) {
    viewer.scene.primitives.remove(tileset);
  }
  tileset = null;
  localModel = null;
  viewer?.destroy();
  viewer = null;
});
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

<style scoped lang="scss">
.l13-badge-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.l13-badge {
  padding: 3px 8px;
  border-radius: 999px;
  background: #e8f3f0;
  color: #2f6f5f;
  font-size: 10px;

  &-warn {
    background: #fff1db;
    color: #9a6414;
  }
}

.l13-title {
  margin: 12px 0 4px;
  font-size: 12px;
  color: #24343d;

  &-gap {
    margin-top: 16px;
  }
}

.l13-muted {
  margin: 0 0 8px;
  font-size: 10px;
  line-height: 1.7;
  color: #7d909b;
}

.l13-btn-row {
  display: flex;
  gap: 6px;
}

.l13-status {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  padding: 6px 8px;
  border-radius: 6px;
  background: #f8fbfc;
  border: 1px solid #e6eef2;
  font-size: 10px;

  span {
    color: #8a9ca7;
    flex: none;
  }

  strong {
    font-weight: 500;
    color: #33464f;
    text-align: right;
    word-break: break-all;
  }
}

.l13-input {
  width: 100%;
  box-sizing: border-box;
  padding: 7px 8px;
  border: 1px solid #d7e2e8;
  border-radius: 6px;
  font-size: 10px;
  color: #33464f;
  outline: none;

  &:focus {
    border-color: #7fb3a5;
    box-shadow: 0 0 0 2px rgba(47, 143, 120, 0.12);
  }
}

.l13-load-btn {
  width: 100%;
  margin-top: 6px;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.l13-list {
  margin: 0 0 4px;
  padding-left: 16px;
  font-size: 10px;
  line-height: 1.9;
  color: #5f7480;
}

.l13-hint {
  margin: 10px 0 0;
  padding-top: 8px;
  border-top: 1px dashed #e3ebef;
  font-size: 10px;
  line-height: 1.7;
  color: #8a9ca7;
}
</style>
