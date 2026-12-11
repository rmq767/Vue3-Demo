/**
 * 地图实例层。
 *
 * 职责边界：只负责 Cesium.Viewer 的创建、销毁，以及「底图 / 缩放 / 飞行」
 * 这类纯地图操作。它不知道点线面业务，也不注册任何绘制事件，
 * 这样绘制逻辑可以整体替换而不影响地图本身。
 *
 * 所有副作用（imagery 图层、ResizeObserver、rAF）都在 createMapViewer
 * 内部创建、由返回的 destroy 统一回收，调用方不需要关心清理顺序。
 */

import * as Cesium from "cesium";
import { measure, toCartesian } from "./geo";
import type { BasemapKind, LngLat, ZoomDirection } from "./types";

/**
 * 地图句柄。
 * 组件外部（页面、绘制会话）只通过这个接口操作地图，
 * 不直接触碰 Cesium 内部字段，便于以后替换地图内核。
 */
export interface MapHandle {
  /** 原始 Viewer，绘制会话需要它来注册交互事件和挂数据源 */
  viewer: Cesium.Viewer;
  /**
   * 把镜头飞到能装下这组坐标的位置。
   * 传空数组或全是非法坐标时不做任何移动。
   */
  flyTo(positions: LngLat[]): void;
  /** 切换底图：卫星影像 / 矢量路网 */
  setBasemap(kind: BasemapKind): void;
  /** 按当前高度的比例缩放，in 放大，out 缩小 */
  zoom(direction: ZoomDirection): void;
  /** 回到初始视角（成都上空） */
  resetView(): void;
  /** 销毁地图并释放所有监听，可重复调用 */
  destroy(): void;
}

/** 初始视角：成都上空，高度 800 公里，足以看到整个四川盆地 */
const HOME = { lng: 104.06, lat: 30.57, height: 800_000 };

/** 相机高度区间（米）：太近会穿进地面，太远会飞出地球 */
const MIN_ZOOM = 100;
const MAX_ZOOM = 10_000_000;

/**
 * 飞行时的俯仰角。
 * -70° 介于纯俯视（-90°）和斜视之间，既能看清平面位置又有立体感。
 */
const FLY_PITCH = Cesium.Math.toRadians(-70);

/**
 * 高德瓦片样式编号：
 * 6 = 卫星影像，7 = 矢量路网。
 * 两个图层都创建好，切换时只改 show，避免反复创建销毁瓦片请求。
 */
const BASEMAP_STYLE: Record<BasemapKind, number> = {
  satellite: 6,
  street: 7,
};

/**
 * 瓦片地址模板，默认走高德。
 * 内网或离线部署时可用 VITE_BASEMAP_TILE_URL 覆盖，
 * 自定义地址需保留 {style} / {x} / {y} / {z} 占位符。
 */
const TILE_URL_TEMPLATE =
  (import.meta.env.VITE_BASEMAP_TILE_URL as string | undefined) ??
  "https://webst02.is.autonavi.com/appmaptile?style={style}&x={x}&y={y}&z={z}";

/** 把样式编号填进瓦片模板 */
function tileUrl(style: number): string {
  return TILE_URL_TEMPLATE.replace("{style}", String(style));
}

/**
 * 创建地图实例。
 *
 * 内部会完成这些事：
 * 1. 创建 Viewer，关闭所有用不到的默认控件（减少 DOM 和无谓请求）；
 * 2. 限制相机高度区间、开启抗锯齿、按设备像素比渲染；
 * 3. 移除 Cesium 默认的左键双击处理器——否则双击会和绘制交互打架；
 * 4. 预建卫星和矢量两个底图图层；
 * 5. 绑定 ResizeObserver，容器尺寸变化时同步画布尺寸；
 * 6. 把初始视角定位到 HOME。
 *
 * @param container 地图挂载的 DOM 容器，需有确定的宽高
 * @returns 地图句柄，使用完毕后必须调用 destroy()
 */
export function createMapViewer(container: HTMLElement): MapHandle {
  const viewer = new Cesium.Viewer(container, {
    // 以下控件全部关闭：本项目的交互都在自有面板里完成
    geocoder: false,
    sceneModePicker: false,
    baseLayerPicker: false,
    navigationHelpButton: false,
    homeButton: false,
    animation: false,
    timeline: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    // 只保留三维模式，省掉二维/哥伦布视图的切换开销
    scene3DOnly: true,
    /**
     * 刻意不使用 requestRenderMode（按需渲染）。
     * 绘制场景会频繁增删实体，按需渲染会让新实体一直等到下一次交互
     * 才出现在画面上，表现为「点已经画了但看不见，要拖一下地图才出来」。
     */
    sceneMode: Cesium.SceneMode.SCENE3D,
    // 底图手动添加，先不挂默认影像
    baseLayer: false,
  });

  const scene = viewer.scene;
  scene.screenSpaceCameraController.minimumZoomDistance = MIN_ZOOM;
  scene.screenSpaceCameraController.maximumZoomDistance = MAX_ZOOM;
  // 快速抗锯齿，绘制线条时边缘更干净
  scene.postProcessStages.fxaa.enabled = true;
  // 按设备像素比渲染，但设上限 1.5，避免 3x 屏上像素量翻几倍拖慢帧率
  viewer.resolutionScale = Math.min(window.devicePixelRatio || 1, 1.5);

  // Cesium 默认的左键双击会拾取实体并飞行，和绘制时的连续点击冲突，直接移除
  viewer.screenSpaceEventHandler.removeInputAction(
    Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK
  );

  // 两个底图图层一次性建好，切换只改 show，避免重复下载瓦片
  const layers = {
    satellite: viewer.imageryLayers.addImageryProvider(
      new Cesium.UrlTemplateImageryProvider({
        url: tileUrl(BASEMAP_STYLE.satellite),
        maximumLevel: 18,
      })
    ),
    street: viewer.imageryLayers.addImageryProvider(
      new Cesium.UrlTemplateImageryProvider({
        url: tileUrl(BASEMAP_STYLE.street),
        maximumLevel: 18,
      })
    ),
  };

  /** 底图互斥显示：同一时刻只有一个图层可见 */
  const applyBasemap = (kind: BasemapKind) => {
    layers.satellite.show = kind === "satellite";
    layers.street.show = kind === "street";
    scene.requestRender();
  };

  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(
      HOME.lng,
      HOME.lat,
      HOME.height
    ),
    orientation: {
      heading: 0,
      pitch: FLY_PITCH,
      roll: 0,
    },
  });
  applyBasemap("satellite");

  /**
   * 监听容器尺寸。
   * 弹窗打开动画、窗口缩放、侧边面板折叠都会改变容器尺寸，
   * 不通知 Cesium 的话画布会停留在旧的像素尺寸，地图只占一小块。
   */
  const resizeObserver = new ResizeObserver(() => {
    if (!viewer.isDestroyed()) {
      viewer.resize();
    }
  });
  resizeObserver.observe(container);
  // 首帧布局完成后主动校正一次，避免初始尺寸为 0
  requestAnimationFrame(() => {
    if (!viewer.isDestroyed()) {
      viewer.resize();
      scene.requestRender();
    }
  });

  /**
   * 飞行到能装下这组坐标的位置。
   * 距离按包围半径放大 2.6 倍并设 1200 米下限，保证边缘留白且不会贴地。
   */
  const flyTo = (positions: LngLat[]) => {
    const bounds = measure(positions);
    if (!bounds) {
      return;
    }
    viewer.camera.flyToBoundingSphere(
      new Cesium.BoundingSphere(toCartesian(bounds.center), bounds.radius),
      {
        offset: new Cesium.HeadingPitchRange(
          0,
          FLY_PITCH,
          Math.max(bounds.radius * 2.6, 1200)
        ),
        duration: 1,
      }
    );
  };

  /**
   * 缩放。
   *
   * 不用 camera.zoomIn/zoomOut：那两个方法在高俯仰角下会同时改变朝向，
   * 连续点击容易把镜头推歪。这里保持经纬度和姿态不变，只调整高度，
   * 并 clamp 到合法区间，行为更可预期。
   */
  const zoom = (direction: ZoomDirection) => {
    const { camera } = viewer;
    const position = camera.positionCartographic;
    const step = Math.max(position.height / 5, 5);
    const height = Cesium.Math.clamp(
      direction === "in" ? position.height - step : position.height + step,
      MIN_ZOOM,
      MAX_ZOOM
    );
    camera.setView({
      destination: Cesium.Cartesian3.fromRadians(
        position.longitude,
        position.latitude,
        height
      ),
      orientation: {
        heading: camera.heading,
        pitch: camera.pitch,
        roll: camera.roll,
      },
    });
    scene.requestRender();
  };

  /** 飞回初始视角 */
  const resetView = () => {
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(
        HOME.lng,
        HOME.lat,
        HOME.height
      ),
      orientation: {
        heading: 0,
        pitch: FLY_PITCH,
        roll: 0,
      },
      duration: 1,
    });
  };

  return {
    viewer,
    flyTo,
    setBasemap: applyBasemap,
    zoom,
    resetView,
    destroy: () => {
      // 先断开尺寸监听，再销毁 viewer，避免回调里访问已销毁的对象
      resizeObserver.disconnect();
      if (!viewer.isDestroyed()) {
        viewer.destroy();
      }
    },
  };
}
