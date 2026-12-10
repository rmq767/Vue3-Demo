import * as Cesium from "cesium";
import { measure, toCartesian } from "./geo";
import type { BasemapKind, LngLat, ZoomDirection } from "./types";

/** 地图句柄：组件外部只通过这个接口操作地图 */
export interface MapHandle {
  viewer: Cesium.Viewer;
  /** 把镜头飞到指定坐标范围 */
  flyTo(positions: LngLat[]): void;
  /** 切换底图 */
  setBasemap(kind: BasemapKind): void;
  /** 按当前高度比例缩放 */
  zoom(direction: ZoomDirection): void;
  /** 回到初始视角 */
  resetView(): void;
  destroy(): void;
}

const HOME = { lng: 104.06, lat: 30.57, height: 800_000 };
const MIN_ZOOM = 100;
const MAX_ZOOM = 10_000_000;

/** 高德瓦片：6 为卫星影像，7 为矢量路网 */
const BASEMAP_STYLE: Record<BasemapKind, number> = {
  satellite: 6,
  street: 7,
};

/**
 * 瓦片地址模板，默认走高德；内网或离线部署时可用
 * VITE_BASEMAP_TILE_URL 覆盖，保留 {style} / {x} / {y} / {z} 占位符。
 */
const TILE_URL_TEMPLATE =
  (import.meta.env.VITE_BASEMAP_TILE_URL as string | undefined) ??
  "https://webst02.is.autonavi.com/appmaptile?style={style}&x={x}&y={y}&z={z}";

function tileUrl(style: number): string {
  return TILE_URL_TEMPLATE.replace("{style}", String(style));
}

/**
 * 创建地图实例，并把生命周期内的副作用（resize 监听、图层）都收在这里。
 * 调用方只需在使用完毕后调用 destroy()。
 */
export function createMapViewer(container: HTMLElement): MapHandle {
  const viewer = new Cesium.Viewer(container, {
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
    scene3DOnly: true,
    // 不使用 requestRenderMode：编辑场景需要实体增删后立即出画面，
    // 按需渲染会让新实体等到下一次交互才显示
    sceneMode: Cesium.SceneMode.SCENE3D,
    baseLayer: false,
  });

  const scene = viewer.scene;
  scene.screenSpaceCameraController.minimumZoomDistance = MIN_ZOOM;
  scene.screenSpaceCameraController.maximumZoomDistance = MAX_ZOOM;
  scene.postProcessStages.fxaa.enabled = true;
  viewer.resolutionScale = Math.min(window.devicePixelRatio || 1, 1.5);

  // 双击缩放会和绘制时的单击加点相互干扰，直接禁用
  viewer.screenSpaceEventHandler.removeInputAction(
    Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK
  );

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
      pitch: Cesium.Math.toRadians(-70),
      roll: 0,
    },
  });
  applyBasemap("satellite");

  // 容器尺寸变化（例如窗口缩放、右侧面板收起）后同步画布尺寸
  const resizeObserver = new ResizeObserver(() => {
    if (!viewer.isDestroyed()) {
      viewer.resize();
    }
  });
  resizeObserver.observe(container);
  requestAnimationFrame(() => {
    if (!viewer.isDestroyed()) {
      viewer.resize();
      scene.requestRender();
    }
  });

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
          Cesium.Math.toRadians(-70),
          Math.max(bounds.radius * 2.6, 1200)
        ),
        duration: 1,
      }
    );
  };

  const zoom = (direction: ZoomDirection) => {
    const { camera } = viewer;
    const position = camera.positionCartographic;
    const step = Math.max(position.height / 5, 5);
    // 保持经纬度与俯仰角不变，只调高度，并限制在可见区间内，
    // 避免连续点击把镜头推到地面以下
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

  const resetView = () => {
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(
        HOME.lng,
        HOME.lat,
        HOME.height
      ),
      orientation: {
        heading: 0,
        pitch: Cesium.Math.toRadians(-70),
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
      resizeObserver.disconnect();
      if (!viewer.isDestroyed()) {
        viewer.destroy();
      }
    },
  };
}
