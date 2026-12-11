/**
 * 只读渲染层。
 *
 * 与绘制会话（sketch.ts）的分工：
 * - sketch 负责「编辑并产出数据」；
 * - renderer 只负责「给数据就画」，不注册任何交互事件。
 *
 * 因此渲染页不需要担心误操作，也不会和绘制事件互相覆盖。
 */

import * as Cesium from "cesium";
import { isValidLngLat, measure, toCartesian } from "./geo";
import type { MapFeature } from "./types";

/** 渲染参数 */
export interface RenderOptions {
  /** 是否显示要素名称标签，默认 true；关闭后只画几何，适合大数据量场景 */
  showLabel?: boolean;
}

/** 渲染句柄，用于清除本次渲染产生的所有实体 */
export interface RenderHandle {
  destroy(): void;
}

/**
 * 三种几何的配色。
 * 用 CAD 常见语义：红点、蓝线、黄面，互相之间对比明显。
 */
const STYLE: Record<MapFeature["type"], Cesium.Color> = {
  point: Cesium.Color.fromCssColorString("#ff4d4f"),
  polyline: Cesium.Color.fromCssColorString("#1677ff"),
  polygon: Cesium.Color.fromCssColorString("#faad14"),
};

/**
 * 把一组要素渲染到地图上。
 *
 * 所有实体统一放进 `gis-render` 数据源，destroy 时整体移除，
 * 所以反复点击「渲染」不会出现多份要素叠加。
 *
 * @param viewer   目标地图
 * @param features 要素数组，坐标会自动过滤非法值
 * @param options  渲染选项
 */
export function renderFeatures(
  viewer: Cesium.Viewer,
  features: MapFeature[],
  options: RenderOptions = {}
): RenderHandle {
  const showLabel = options.showLabel ?? true;
  const dataSource = new Cesium.CustomDataSource("gis-render");
  viewer.dataSources.add(dataSource);

  /** 统一入口，方便以后在这里集中埋点或加公共属性 */
  const addEntity = (entity: Cesium.Entity) => {
    dataSource.entities.add(entity);
    return entity;
  };

  /**
   * 标签统一样式：白字 + 半透明有色底，保证在卫星影像上也看得清。
   * disableDepthTestDistance 设为无穷大，标签永远画在最上层不被地形遮挡。
   */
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

  /** 点标记统一样式 */
  const pointStyle = (
    color: Cesium.Color
  ): Cesium.PointGraphics.ConstructorOptions => ({
    pixelSize: 12,
    color,
    outlineColor: Cesium.Color.WHITE,
    outlineWidth: 2,
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  });

  /** 点要素：只取第一个坐标，多余坐标忽略 */
  const drawPoint = (feature: MapFeature) => {
    const [position] = feature.positions;
    if (!position) {
      return;
    }
    const color = STYLE.point;
    addEntity(
      new Cesium.Entity({
        position: toCartesian(position),
        // properties 里存原始信息，后续做拾取弹窗时可以直接取用
        properties: { name: feature.name, type: feature.type },
        point: pointStyle(color),
        label:
          showLabel && feature.name
            ? labelStyle(feature.name, color)
            : undefined,
      })
    );
  };

  /** 折线要素：主线 + 每个顶点一个小标记，便于看清走向 */
  const drawPolyline = (feature: MapFeature) => {
    if (feature.positions.length < 2) {
      return;
    }
    const cartesians = feature.positions.map((position) =>
      toCartesian(position)
    );
    const color = STYLE.polyline;
    // 标签挂在第一段的中点，避免压在某个端点上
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

    // 顶点用小白点标出，方便看清折线的拐点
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

  /** 多边形要素：半透明填充 + 独立描边 + 中心标签 */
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
        // 无位置时标签无处挂载，Cesium 允许 position 为 undefined
        position: bounds ? toCartesian(bounds.center) : undefined,
        properties: { name: feature.name, type: feature.type },
        polygon: {
          hierarchy: new Cesium.PolygonHierarchy(cartesians),
          material: color.withAlpha(0.3),
        },
        /**
         * 边线单独用 polyline 绘制，不用 polygon.outline：
         * Cesium 在多平台上不支持大于 1 像素的 polygon.outlineWidth，
         * 单独画线才能得到想要的粗细。
         */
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

  // 逐要素分派；先过滤非法坐标，避免一个坏点毁掉整条要素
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
      // 第二个参数 true 表示同时销毁实体，避免内存泄漏
      viewer.dataSources.remove(dataSource, true);
      viewer.scene.requestRender();
    },
  };
}

/**
 * 让镜头适配一组要素的整体范围。
 * 距离按包围半径放大 2.6 倍并设 1200 米下限，
 * 与 viewer.flyTo 采用同一套参数，保证两处飞行观感一致。
 */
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
