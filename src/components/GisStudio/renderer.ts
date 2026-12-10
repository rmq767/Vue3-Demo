import * as Cesium from "cesium";
import { isValidLngLat, measure, toCartesian } from "./geo";
import type { MapFeature } from "./types";

export interface RenderOptions {
  /** 是否显示顶点的名称标签，默认 true */
  showLabel?: boolean;
}

export interface RenderHandle {
  destroy(): void;
}

const STYLE: Record<MapFeature["type"], Cesium.Color> = {
  point: Cesium.Color.fromCssColorString("#ff4d4f"),
  polyline: Cesium.Color.fromCssColorString("#1677ff"),
  polygon: Cesium.Color.fromCssColorString("#faad14"),
};

/**
 * 把要素数组渲染到地图上。
 * 所有实体放进同一个数据源，调用 destroy 时整体移除，不留残余。
 */
export function renderFeatures(
  viewer: Cesium.Viewer,
  features: MapFeature[],
  options: RenderOptions = {}
): RenderHandle {
  const showLabel = options.showLabel ?? true;
  const dataSource = new Cesium.CustomDataSource("gis-render");
  viewer.dataSources.add(dataSource);

  const addEntity = (entity: Cesium.Entity) => {
    dataSource.entities.add(entity);
    return entity;
  };

  const labelStyle = (
    text: string,
    color: Cesium.Color
  ): Cesium.LabelGraphics.ConstructorOptions => ({
    text,
    font: "13px sans-serif",
    fillColor: Cesium.Color.WHITE,
    showBackground: true,
    backgroundColor: color.withAlpha(0.75),
    pixelOffset: new Cesium.Cartesian2(0, -18),
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  });

  const pointStyle = (color: Cesium.Color): Cesium.PointGraphics.ConstructorOptions => ({
    pixelSize: 12,
    color,
    outlineColor: Cesium.Color.WHITE,
    outlineWidth: 2,
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  });

  const drawPoint = (feature: MapFeature) => {
    const [position] = feature.positions;
    if (!position) {
      return;
    }
    const color = STYLE.point;
    addEntity(
      new Cesium.Entity({
        position: toCartesian(position),
        properties: { name: feature.name, type: feature.type },
        point: pointStyle(color),
        label:
          showLabel && feature.name
            ? labelStyle(feature.name, color)
            : undefined,
      })
    );
  };

  const drawPolyline = (feature: MapFeature) => {
    if (feature.positions.length < 2) {
      return;
    }
    const cartesians = feature.positions.map((position) =>
      toCartesian(position)
    );
    const color = STYLE.polyline;
    const mid = Cesium.Cartesian3.midpoint(
      cartesians[0],
      cartesians[1],
      new Cesium.Cartesian3()
    );

    addEntity(
      new Cesium.Entity({
        position: mid,
        properties: { name: feature.name, type: feature.type },
        polyline: {
          positions: cartesians,
          width: 5,
          material: color,
        },
        label:
          showLabel && feature.name
            ? labelStyle(feature.name, color)
            : undefined,
      })
    );

    // 顶点用小白点标出来，方便看清走向
    feature.positions.forEach((position) => {
      addEntity(
        new Cesium.Entity({
          position: toCartesian(position),
          point: {
            ...pointStyle(color),
            pixelSize: 7,
          },
        })
      );
    });
  };

  const drawPolygon = (feature: MapFeature) => {
    if (feature.positions.length < 3) {
      return;
    }
    const cartesians = feature.positions.map((position) =>
      toCartesian(position)
    );
    const color = STYLE.polygon;
    const bounds = measure(feature.positions);

    addEntity(
      new Cesium.Entity({
        position: bounds ? toCartesian(bounds.center) : undefined,
        properties: { name: feature.name, type: feature.type },
        polygon: {
          hierarchy: new Cesium.PolygonHierarchy(cartesians),
          material: color.withAlpha(0.3),
        },
        // 边线单独用 polyline 绘制：polygon.outline 在部分场景不生效
        polyline: {
          positions: [...cartesians, cartesians[0]],
          width: 2,
          material: color,
        },
        label:
          showLabel && feature.name
            ? labelStyle(feature.name, color)
            : undefined,
      })
    );
  };

  features.forEach((feature) => {
    const positions = feature.positions.filter(isValidLngLat);
    if (!positions.length) {
      return;
    }
    const valid: MapFeature = { ...feature, positions };
    switch (valid.type) {
      case "point":
        drawPoint(valid);
        break;
      case "polyline":
        drawPolyline(valid);
        break;
      case "polygon":
        drawPolygon(valid);
        break;
    }
  });

  viewer.scene.requestRender();

  return {
    destroy: () => {
      if (viewer.isDestroyed()) {
        return;
      }
      viewer.dataSources.remove(dataSource, true);
      viewer.scene.requestRender();
    },
  };
}

/** 让镜头适配一组要素的范围 */
export function fitFeatures(viewer: Cesium.Viewer, features: MapFeature[]) {
  const positions = features.flatMap((feature) => feature.positions);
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
}
