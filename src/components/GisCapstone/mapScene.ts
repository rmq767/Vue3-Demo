/**
 * 阶段 1 · 空间数据接入的 Cesium 场景管理器（与 Vue 解耦）
 *
 * ============ 本文件已给出，不需要修改 ============
 * 它是阶段 1 的「渲染基础设施」：
 *   - 把统一后的 MapFeature 画到地球上（井位圆点 / 站场方块 / 管线 / 省界 / 导入面）；
 *   - 处理拾取、选中高亮、视角飞行、底图切换、GCJ-02 偏移对照；
 *   - 卸载时销毁 Cesium 与事件监听。
 *
 * 你要实现的是 shared/crs.ts 与 shared/dataset.ts 里的 4 个核心函数；
 * 数据一旦能归一化成 MapFeature，这个场景就会自动把要素画出来。
 * （如果地图上什么都没显示，先检查 buildCapstoneDataset 是否返回了要素。）
 *
 * 职责边界：
 *   - 只管「画和交互」；
 *   - 不管数据从哪来、坐标系怎么转（那是 shared/dataset.ts 的事）。
 *
 * 图层实现用 Entity 列表而不是 CustomDataSource：
 * 数据量在百级，Entity 列表切换显隐最简单，也避免异步 dataSources 的时序问题。
 */
import * as Cesium from "cesium";
import {
  createCesiumViewer,
  type BasemapKind,
  type CesiumViewerContext,
} from "@/utils/gis/cesiumViewer";
import { fromWgs84 } from "@/views/GisCapstone/shared/crs";
import type {
  LayerKey,
  LonLat,
  MapFeature,
} from "@/views/GisCapstone/shared/types";

export interface MapCursor {
  lon: number;
  lat: number;
  cameraHeight: number;
}

export interface MapSceneCallbacks {
  /** 点中要素（id）或点空白处（null） */
  onSelect: (featureId: string | null) => void;
  /** 鼠标移到地球上时的经纬度；移出地球时为 null */
  onCursor: (cursor: MapCursor | null) => void;
}

export interface StageMapContext {
  setLayer(layer: LayerKey, features: MapFeature[]): void;
  setLayerVisible(layer: LayerKey, visible: boolean): void;
  /** 仅更新高亮，不触发 onSelect */
  select(featureId: string | null): void;
  /** 显示「未纠偏直接落图」的对照点（GCJ-02 偏移示意） */
  setOffsetComparison(features: MapFeature[], visible: boolean): void;
  setBasemap(kind: BasemapKind): void;
  flyToFeature(feature: MapFeature): void;
  flyToRegion(region: "province" | "field"): void;
  requestRender(): void;
  destroy(): void;
}

/** Entity id 前缀，避免和用户导入数据的 id 冲突 */
const ENTITY_PREFIX = "fc:";

const COLOR = {
  well: "#63B98A",
  wellWarning: "#D6A24C",
  wellOffline: "#7C8E98",
  station: "#D6A24C",
  boundary: "#5FA8C9",
  imported: "#C4B5FD",
  pipelineRaw: "#2DD4BF",
  pipelineSweet: "#63B98A",
  pipelineWater: "#60A5FA",
  pipelineStopped: "#7C8E98",
  selection: "#FFD166",
  offsetGhost: "#FF9F43",
  label: "#E6EEF2",
  labelStroke: "#0B1216",
};

const FONT = "500 12px 'Microsoft YaHei', 'PingFang SC', sans-serif";

function toCartesian(pos: LonLat, height = 20): Cesium.Cartesian3 {
  return Cesium.Cartesian3.fromDegrees(pos.lon, pos.lat, height);
}

/** 生成一个小方块 SVG 图标（站场用「方」和井位的「圆」区分形状） */
function stationIconUrl(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22">
    <rect x="4" y="4" width="14" height="14" rx="2.5" fill="${COLOR.station}" stroke="#0B1216" stroke-width="2"/>
    <rect x="8" y="8" width="6" height="6" rx="1" fill="#0B1216" fill-opacity="0.35"/>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const STATION_ICON = stationIconUrl();

function wellColor(feature: MapFeature): Cesium.Color {
  const status = feature.attributes["运行状态"];
  if (status === "参数预警") return Cesium.Color.fromCssColorString(COLOR.wellWarning);
  if (status === "停产") return Cesium.Color.fromCssColorString(COLOR.wellOffline);
  return Cesium.Color.fromCssColorString(COLOR.well);
}

function pipelineColor(feature: MapFeature): Cesium.Color {
  const status = feature.attributes["运行状态"];
  if (status === "停输") return Cesium.Color.fromCssColorString(COLOR.pipelineStopped);
  const medium = feature.attributes["输送介质"];
  if (medium === "采出水") return Cesium.Color.fromCssColorString(COLOR.pipelineWater);
  if (medium === "净化气") return Cesium.Color.fromCssColorString(COLOR.pipelineSweet);
  return Cesium.Color.fromCssColorString(COLOR.pipelineRaw);
}

function labelStyle(text: string, maxDistance: number) {
  return {
    text,
    font: FONT,
    fillColor: Cesium.Color.fromCssColorString(COLOR.label),
    outlineColor: Cesium.Color.fromCssColorString(COLOR.labelStroke),
    outlineWidth: 3,
    style: Cesium.LabelStyle.FILL_AND_OUTLINE,
    verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
    pixelOffset: new Cesium.Cartesian2(0, -14),
    distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, maxDistance),
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  };
}

function closedRing(ring: LonLat[], height: number): Cesium.Cartesian3[] {
  const positions = ring.map((pos) => toCartesian(pos, height));
  if (positions.length) positions.push(positions[0]);
  return positions;
}

export function createStageMap(
  host: HTMLElement,
  callbacks: MapSceneCallbacks,
): StageMapContext {
  const viewerContext: CesiumViewerContext = createCesiumViewer(host, {
    baseColor: "#08141b",
    basemap: "none",
    // 按需渲染：没变化就不重绘；相机飞行时 Cesium 会自动检测到相机变化并补一帧
    requestRender: true,
    view: {
      lon: 103.905,
      lat: 31.05,
      height: 36000,
      pitch: -68,
      southOffset: 0.125,
    },
  });
  const viewer = viewerContext.viewer;

  const layerFeatures = new Map<LayerKey, MapFeature[]>();
  const layerEntities = new Map<LayerKey, Cesium.Entity[]>();
  const layerVisibility = new Map<LayerKey, boolean>();

  /** 选中高亮：用独立实体，避免反复改原要素的材质 */
  const selectionPoint = viewer.entities.add({
    id: "selection-point",
    show: false,
    point: {
      pixelSize: 20,
      color: Cesium.Color.TRANSPARENT,
      outlineColor: Cesium.Color.fromCssColorString(COLOR.selection),
      outlineWidth: 3,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
  });
  const selectionLine = viewer.entities.add({
    id: "selection-line",
    show: false,
    polyline: {
      positions: [],
      width: 6,
      arcType: Cesium.ArcType.NONE,
      material: Cesium.Color.fromCssColorString(COLOR.selection).withAlpha(0.85),
    },
  });
  let selectedId: string | null = null;

  let offsetEntities: Cesium.Entity[] = [];

  function findFeature(id: string): MapFeature | null {
    for (const features of layerFeatures.values()) {
      const hit = features.find((item) => item.id === id);
      if (hit) return hit;
    }
    return null;
  }

  function buildEntity(feature: MapFeature): Cesium.Entity {
    const common = { id: `${ENTITY_PREFIX}${feature.id}`, name: feature.name };

    if (feature.kind === "boundary" && feature.geometry.type === "polygon") {
      // 省界只画轮廓线：不会挡住内部拾取，视觉上也更干净
      const ring = feature.geometry.rings[0] ?? [];
      return viewer.entities.add({
        ...common,
        polyline: {
          positions: closedRing(ring, 260),
          width: 1.6,
          arcType: Cesium.ArcType.NONE,
          material: Cesium.Color.fromCssColorString(COLOR.boundary).withAlpha(0.82),
        },
      });
    }

    if (feature.geometry.type === "point") {
      const position = toCartesian(feature.geometry.position, 15);
      if (feature.kind === "station") {
        return viewer.entities.add({
          ...common,
          position,
          billboard: {
            image: STATION_ICON,
            width: 20,
            height: 20,
            verticalOrigin: Cesium.VerticalOrigin.CENTER,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          label: labelStyle(feature.name, 26000),
        });
      }
      if (feature.kind === "well") {
        return viewer.entities.add({
          ...common,
          position,
          point: {
            pixelSize: 9,
            color: wellColor(feature),
            outlineColor: Cesium.Color.fromCssColorString(COLOR.labelStroke),
            outlineWidth: 1.5,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          label: labelStyle(feature.name, 18000),
        });
      }
      return viewer.entities.add({
        ...common,
        position,
        point: {
          pixelSize: 9,
          color: Cesium.Color.fromCssColorString(COLOR.imported),
          outlineColor: Cesium.Color.fromCssColorString(COLOR.labelStroke),
          outlineWidth: 1.5,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        label: labelStyle(feature.name, 20000),
      });
    }

    if (feature.geometry.type === "polyline") {
      const positions = feature.geometry.positions.map((pos) => toCartesian(pos, 24));
      if (feature.kind === "pipeline") {
        const status = feature.attributes["运行状态"];
        const color = pipelineColor(feature);
        return viewer.entities.add({
          ...common,
          polyline: {
            positions,
            width: 3.4,
            arcType: Cesium.ArcType.NONE,
            material:
              status === "检修"
                ? new Cesium.PolylineDashMaterialProperty({
                    color: color.withAlpha(0.85),
                    dashLength: 14,
                  })
                : color.withAlpha(0.92),
          },
        });
      }
      return viewer.entities.add({
        ...common,
        polyline: {
          positions,
          width: 3,
          arcType: Cesium.ArcType.NONE,
          material: Cesium.Color.fromCssColorString(COLOR.imported).withAlpha(0.9),
        },
      });
    }

    // 面要素（导入的 GeoJSON 多边形）：半透明填充 + 轮廓线
    const rings = feature.geometry.rings;
    const outer = rings[0] ?? [];
    const holes = rings.slice(1).map(
      (ring) => new Cesium.PolygonHierarchy(ring.map((pos) => toCartesian(pos, 20))),
    );
    return viewer.entities.add({
      ...common,
      polygon: {
        hierarchy: new Cesium.PolygonHierarchy(
          outer.map((pos) => toCartesian(pos, 20)),
          holes,
        ),
        height: 20,
        material: Cesium.Color.fromCssColorString(COLOR.imported).withAlpha(0.22),
        outline: true,
        outlineColor: Cesium.Color.fromCssColorString(COLOR.imported),
      },
    });
  }

  function setLayer(layer: LayerKey, features: MapFeature[]): void {
    // 先清掉旧实体，再按新数据重建（导入图层可能多次导入）
    const old = layerEntities.get(layer) ?? [];
    for (const entity of old) viewer.entities.remove(entity);

    layerFeatures.set(layer, features);
    const entities = features.map((feature) => buildEntity(feature));
    layerEntities.set(layer, entities);

    const visible = layerVisibility.get(layer) ?? true;
    for (const entity of entities) entity.show = visible;
    if (selectedId) applySelection(selectedId);
    viewer.scene.requestRender();
  }

  function setLayerVisible(layer: LayerKey, visible: boolean): void {
    layerVisibility.set(layer, visible);
    for (const entity of layerEntities.get(layer) ?? []) entity.show = visible;
    // 选中的要素被隐藏时，高亮也一起收起
    if (!visible && selectedId) {
      const feature = findFeature(selectedId);
      if (feature?.layer === layer) applySelection(null);
    } else if (visible && selectedId) {
      applySelection(selectedId);
    }
    viewer.scene.requestRender();
  }

  function applySelection(featureId: string | null): void {
    selectedId = featureId;
    selectionPoint.show = false;
    selectionLine.show = false;
    if (!featureId) {
      viewer.scene.requestRender();
      return;
    }
    const feature = findFeature(featureId);
    if (!feature) {
      viewer.scene.requestRender();
      return;
    }
    const layerVisible = layerVisibility.get(feature.layer) ?? true;
    if (!layerVisible) {
      viewer.scene.requestRender();
      return;
    }

    if (feature.geometry.type === "point") {
      selectionPoint.position = new Cesium.ConstantPositionProperty(
        toCartesian(feature.geometry.position, 18),
      );
      selectionPoint.show = true;
    } else if (feature.geometry.type === "polyline") {
      selectionLine.polyline!.positions = new Cesium.ConstantProperty(
        feature.geometry.positions.map((pos) => toCartesian(pos, 28)),
      );
      selectionLine.show = true;
    } else {
      const ring = feature.geometry.rings[0] ?? [];
      selectionLine.polyline!.positions = new Cesium.ConstantProperty(
        closedRing(ring, 280),
      );
      selectionLine.show = true;
    }
    viewer.scene.requestRender();
  }

  function select(featureId: string | null): void {
    applySelection(featureId);
  }

  function clearOffsetEntities(): void {
    for (const entity of offsetEntities) viewer.entities.remove(entity);
    offsetEntities = [];
  }

  function setOffsetComparison(features: MapFeature[], visible: boolean): void {
    clearOffsetEntities();
    if (!visible) {
      viewer.scene.requestRender();
      return;
    }
    for (const feature of features) {
      if (feature.geometry.type !== "point") continue;
      const truePos = feature.geometry.position;
      // 井位本身是 WGS84：假设没纠偏、直接按 GCJ-02 底图落点，位置会偏几百米
      const ghost =
        feature.sourceCrs === "wgs84"
          ? fromWgs84(truePos.lon, truePos.lat, "gcj02")
          : (feature.rawLonLat ?? truePos);
      offsetEntities.push(
        viewer.entities.add({
          position: toCartesian(ghost, 12),
          point: {
            pixelSize: 7,
            color: Cesium.Color.fromCssColorString(COLOR.offsetGhost).withAlpha(0.95),
            outlineColor: Cesium.Color.fromCssColorString(COLOR.labelStroke),
            outlineWidth: 1,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        }),
        viewer.entities.add({
          polyline: {
            positions: [toCartesian(truePos, 8), toCartesian(ghost, 8)],
            width: 1.6,
            arcType: Cesium.ArcType.NONE,
            material: Cesium.Color.fromCssColorString(COLOR.offsetGhost).withAlpha(0.65),
          },
        }),
      );
    }
    viewer.scene.requestRender();
  }

  function flyToFeature(feature: MapFeature): void {
    let positions: Cesium.Cartesian3[] = [];
    if (feature.geometry.type === "point") {
      positions = [toCartesian(feature.geometry.position, 10)];
    } else if (feature.geometry.type === "polyline") {
      positions = feature.geometry.positions.map((pos) => toCartesian(pos, 10));
    } else {
      positions = (feature.geometry.rings[0] ?? []).map((pos) => toCartesian(pos, 10));
    }
    if (!positions.length) return;

    const sphere = Cesium.BoundingSphere.fromPoints(positions);
    const range = Math.max(sphere.radius * 3.2, 5200);
    viewer.camera.flyToBoundingSphere(sphere, {
      offset: new Cesium.HeadingPitchRange(
        0,
        Cesium.Math.toRadians(-62),
        range,
      ),
      // 注意：Cesium 的 duration 单位是「秒」，不是毫秒！
      // 写成 900 会变成 15 分钟的慢动作飞行，看起来像相机没动。
      duration: 0.9,
    });
  }

  function flyToRegion(region: "province" | "field"): void {
    if (region === "province") {
      viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(102.95, 29.95, 780000),
        orientation: {
          heading: 0,
          pitch: Cesium.Math.toRadians(-78),
          roll: 0,
        },
        // 单位是秒
        duration: 1,
      });
      return;
    }
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(103.905, 31.05 - 0.125, 36000),
      orientation: {
        heading: 0,
        pitch: Cesium.Math.toRadians(-68),
        roll: 0,
      },
      duration: 1,
    });
  }

  function setBasemap(kind: BasemapKind): void {
    viewerContext.setBasemap(kind);
  }

  // —— 交互：拾取 + 坐标读数 ——
  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

  handler.setInputAction((movement: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    const entity = viewerContext.pickEntity(movement.position);
    const rawId = typeof entity?.id === "string" ? entity.id : "";
    const featureId = rawId.startsWith(ENTITY_PREFIX)
      ? rawId.slice(ENTITY_PREFIX.length)
      : null;
    if (featureId) {
      applySelection(featureId);
      callbacks.onSelect(featureId);
    } else {
      applySelection(null);
      callbacks.onSelect(null);
    }
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  handler.setInputAction((movement: Cesium.ScreenSpaceEventHandler.MotionEvent) => {
    const position = movement.endPosition;
    const lonLat = viewerContext.pickLonLat(position);
    if (!lonLat) {
      callbacks.onCursor(null);
      return;
    }
    callbacks.onCursor({
      lon: lonLat.lon,
      lat: lonLat.lat,
      cameraHeight: viewer.camera.positionCartographic.height,
    });
  }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

  const onMouseLeave = () => callbacks.onCursor(null);
  viewer.scene.canvas.addEventListener("mouseleave", onMouseLeave);

  function destroy(): void {
    viewer.scene.canvas.removeEventListener("mouseleave", onMouseLeave);
    handler.destroy();
    clearOffsetEntities();
    layerEntities.clear();
    layerFeatures.clear();
    layerVisibility.clear();
    viewerContext.destroy();
  }

  return {
    setLayer,
    setLayerVisible,
    select,
    setOffsetComparison,
    setBasemap,
    flyToFeature,
    flyToRegion,
    requestRender: viewerContext.requestRender,
    destroy,
  };
}
