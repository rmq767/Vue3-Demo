/**
 * Cesium 视图工厂（与框架无关）
 *
 * 收敛 L02 / L09 里重复的初始化配置：
 *   Viewer 十连关闭 → 隐藏版权条 → 地球配色 → 底图 → 初始机位 → postRender → destroy
 *
 * 使用方式：
 *
 *   const ctx = createCesiumViewer(host, {
 *     basemap: "arcgis-imagery",
 *     view: { lon: 105.42, lat: 30.18, height: 20000, pitch: -60 },
 *   });
 *   ctx.onTick(() => { ... });   // 每渲染一帧回调
 *   ctx.destroy();               // 卸载
 *
 * 注意：
 * - 高德底图是 GCJ-02 坐标系，用来做 WGS84 精度验证时会带几百米偏移；
 *   需要严格对齐时请用 "arcgis-imagery"（WGS84）。
 * - 默认开启 requestRenderMode（按需渲染）：改了实体 / 相机之后
 *   必须调用 requestRender()，否则画面会停在旧状态。
 */
import * as Cesium from "cesium";

export type BasemapKind =
  | "amap-satellite"
  | "amap-vector"
  | "arcgis-imagery"
  | "grid"
  | "none";

export interface CesiumViewSpec {
  lon: number;
  lat: number;
  /** 相机高度（米），默认 2000 */
  height?: number;
  /** 朝向（度），默认 0 = 正北 */
  heading?: number;
  /** 俯角（度），默认 -45 */
  pitch?: number;
  /** 相机向南偏移的纬度，用于把目标点放到画面合适位置 */
  southOffset?: number;
}

export interface CesiumViewerOptions {
  /** 地球与场景背景色 */
  baseColor?: string;
  /** 底图，默认高德卫星 */
  basemap?: BasemapKind;
  view?: CesiumViewSpec;
  /** 按需渲染；默认 true，改完场景要手动 requestRender() */
  requestRender?: boolean;
  hideCredit?: boolean;
  globeLighting?: boolean;
  depthTestAgainstTerrain?: boolean;
}

export interface CesiumViewerContext {
  host: HTMLElement;
  viewer: Cesium.Viewer;
  /** 按需渲染模式下请求一帧 */
  requestRender(): void;
  setBasemap(kind: BasemapKind): void;
  setView(spec: CesiumViewSpec): void;
  /** 每次 Cesium 渲染完一帧后触发，返回取消函数 */
  onTick(cb: () => void): () => void;
  /** 屏幕坐标反算经纬度（点天空返回 null） */
  pickLonLat(position: Cesium.Cartesian2): { lon: number; lat: number } | null;
  /** 屏幕坐标拾取 Cesium 实体 */
  pickEntity(position: Cesium.Cartesian2): Cesium.Entity | null;
  destroy(): void;
}

const BASEMAPS: Record<
  Exclude<BasemapKind, "none" | "grid">,
  { url: string; maximumLevel: number }
> = {
  "amap-satellite": {
    // GCJ-02：国内显示效果好，但和 WGS84 有偏移
    url: "https://webst02.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}",
    maximumLevel: 18,
  },
  "amap-vector": {
    url: "https://webrd02.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
    maximumLevel: 18,
  },
  "arcgis-imagery": {
    // WGS84：做坐标/相机对齐验证时用这套
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    maximumLevel: 18,
  },
};

export function createCesiumViewer(
  host: HTMLElement,
  options: CesiumViewerOptions = {},
): CesiumViewerContext {
  const {
    baseColor = "#0d1a22",
    basemap = "amap-satellite",
    view,
    requestRender: requestRenderMode = true,
    hideCredit = true,
    globeLighting = false,
    depthTestAgainstTerrain = false,
  } = options;

  /*
    初始化参数说明：
    - 把 geocoder / homeButton / 时间轴等默认控件全部关掉：
      业务大屏通常有自己的 HUD，默认控件既风格不统一，也会挡住画面；
    - baseLayer: false：先不加载 Cesium 自带影像，底图统一由 setBasemap 管理，
      避免“默认底图 + 业务底图”两份网络请求叠在一起；
    - sceneMode 固定 SCENE3D：2D / 哥伦布模式会让相机模型、相交计算都对不上；
    - requestRenderMode：没变化就不渲染，省电省 GPU；
      maximumRenderTimeChange 设 Infinity，避免时间推进本身触发重绘。
  */
  const viewer = new Cesium.Viewer(host, {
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
    sceneMode: Cesium.SceneMode.SCENE3D,
    requestRenderMode,
    maximumRenderTimeChange: requestRenderMode ? Infinity : undefined,
  });

  // 右下角的版权信息条会挡住大屏内容，通常直接隐藏
  if (hideCredit) {
    const credit = viewer.cesiumWidget.creditContainer as HTMLElement;
    credit.style.display = "none";
  }

  /*
    地球外观：
    - baseColor 是“没有影像覆盖或影像未加载完”时的底色，
      设成和页面一致的深色，避免出现刺眼的空白；
    - enableLighting 默认关闭：光照会让地球昼夜分明，观测数据时颜色不稳定；
    - depthTestAgainstTerrain 默认关闭：叠加 Three 层或贴地标注时，
      地形深度测试容易把本该可见的物体挡住。
  */
  const scene = viewer.scene;
  scene.globe.baseColor = Cesium.Color.fromCssColorString(baseColor);
  scene.globe.enableLighting = globeLighting;
  scene.globe.depthTestAgainstTerrain = depthTestAgainstTerrain;
  scene.backgroundColor = Cesium.Color.fromCssColorString(baseColor);

  /** 按需渲染模式下请求一帧；非按需模式调用也是安全的 */
  function requestRender(): void {
    viewer.scene.requestRender();
  }

  /**
   * 切换底图。这个工厂假定底图完全由它管理，所以先 removeAll 再添加，
   * 这样切换时不会出现“新旧两张影像叠在一起”的半透明效果。
   * 传 "none" 表示只要一个纯色地球，不再请求任何瓦片。
   */
  function setBasemap(kind: BasemapKind): void {
    viewer.imageryLayers.removeAll();
    if (kind === "none") {
      requestRender();
      return;
    }
    // 离线网格：不依赖网络瓦片，影像加载失败时的兜底底图
    if (kind === "grid") {
      viewer.imageryLayers.addImageryProvider(
        new Cesium.GridImageryProvider({
          cells: 8,
          color: Cesium.Color.fromCssColorString("#1b2c44").withAlpha(0.6),
          glowColor: Cesium.Color.fromCssColorString("#0e1a2b").withAlpha(0.3),
          backgroundColor: Cesium.Color.fromCssColorString("#07101d"),
        }),
      );
      requestRender();
      return;
    }
    const config = BASEMAPS[kind];
    viewer.imageryLayers.addImageryProvider(
      new Cesium.UrlTemplateImageryProvider({
        url: config.url,
        maximumLevel: config.maximumLevel,
      }),
    );
    // 影像瓦片是异步加载的，但仍要主动请求一帧，否则按需渲染模式下不会开始加载
    requestRender();
  }

  /**
   * 设置初始机位。
   *
   * southOffset 是“相机相对目标点向南偏移的纬度”，用来把目标点放到
   * 画面中央偏上的位置：相机放在目标南侧并向北看，目标才会落在视口内。
   * 如果只把相机放在目标正上方，或者距离不够，目标很容易掉出画面下边缘。
   *
   * pitch 为俯角（负值表示向下看），height 是相机海拔（米）。
   */
  function setView(spec: CesiumViewSpec): void {
    const {
      lon,
      lat,
      height = 2000,
      heading = 0,
      pitch = -45,
      southOffset = 0,
    } = spec;
    viewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(lon, lat - southOffset, height),
      orientation: {
        heading: Cesium.Math.toRadians(heading),
        pitch: Cesium.Math.toRadians(pitch),
        roll: 0,
      },
    });
  }

  /*
    为什么用 postRender 而不是自己开 rAF？
    requestRenderMode 下 Cesium 只在“需要时”渲染，跟着它的渲染节奏走，
    才能保证业务回调与 Cesium 画面严格同一帧，也不会空转烧 GPU。
    postRender 在场景绘制完成后触发，此时相机矩阵已是本帧最终值。
  */
  const tickCallbacks = new Set<() => void>();
  const onPostRender = () => tickCallbacks.forEach((cb) => cb());
  viewer.scene.postRender.addEventListener(onPostRender);

  /** 注册“每帧”回调，返回取消函数；destroy 时会统一清空 */
  function onTick(cb: () => void): () => void {
    tickCallbacks.add(cb);
    return () => tickCallbacks.delete(cb);
  }

  /**
   * 屏幕坐标 → 经纬度。
   *
   * pickEllipsoid 只和椭球面求交，不依赖地形/模型，
   * 因此“点到实体”和“点到空白地面”都能拿到经纬度；
   * 点到天空时返回 null（射线与椭球无交点）。
   *
   * 如果需要贴合地形高度，改用 scene.globe.pick(ray) 再转 Cartographic，
   * 但那要等地形瓦片加载完成，首帧可能拿不到结果。
   */
  function pickLonLat(
    position: Cesium.Cartesian2,
  ): { lon: number; lat: number } | null {
    const cartesian = viewer.camera.pickEllipsoid(
      position,
      viewer.scene.globe.ellipsoid,
    );
    if (!cartesian) return null; // 点到天空
    const cartographic = Cesium.Cartographic.fromCartesian(cartesian);
    return {
      lon: Cesium.Math.toDegrees(cartographic.longitude),
      lat: Cesium.Math.toDegrees(cartographic.latitude),
    };
  }

  /**
   * 拾取 Cesium 实体。
   *
   * scene.pick 返回的是 Cesium 内部的 picked 对象，
   * 实体拾取时 picked.id 就是 Entity；点到底图/天空时 id 可能是 ImageryLayer 等，
   * 所以这里用 instanceof 收窄，避免把非实体对象当成业务数据。
   */
  function pickEntity(position: Cesium.Cartesian2): Cesium.Entity | null {
    const picked = viewer.scene.pick(position) as { id?: unknown } | undefined;
    return picked?.id instanceof Cesium.Entity ? picked.id : null;
  }

  /**
   * 销毁：先摘掉 postRender 监听，再 destroy viewer。
   *
   * Viewer.destroy() 会释放 Cesium 内部的 WebGL 上下文和 DOM，
   * 但不负责业务自己挂的监听，所以先 removeEventListener，
   * 否则回调里可能继续访问已经销毁的 viewer。
   */
  function destroy(): void {
    tickCallbacks.clear();
    viewer.scene.postRender.removeEventListener(onPostRender);
    viewer.destroy();
  }

  if (basemap !== "none") setBasemap(basemap);
  if (view) setView(view);

  return {
    host,
    viewer,
    requestRender,
    setBasemap,
    setView,
    onTick,
    pickLonLat,
    pickEntity,
    destroy,
  };
}
