/**
 * 油田仿真场景。
 *
 * 负责把 GisStudio 的 MapFeature 数据变成三维油田：
 * - point    → 井场场坪（wellpad.glb）+ 抽油机（pumpjack.glb）
 * - polyline → 连续集输管体（PolylineVolume，自动圆滑弯道）
 * - polygon  → 3D 区块体块 + 边线
 *
 * 与页面完全解耦：页面只传入 Viewer、模型目录和要素数据，
 * 再通过返回的句柄控制图层、镜头和销毁。
 */

import * as Cesium from "cesium";
import type { LngLat, MapFeature } from "@/components/GisStudio/types";
import { FEATURE_TYPE_COLOR, featureDisplayName } from "./layout";
import type {
  FeatureSimulationHandle,
  FeatureSimulationOptions,
  FeatureSimulationStats,
  SimLayer,
} from "./types";

/** public/models/oilfield 下实际用到的模型文件 */
const MODEL_FILES = {
  wellpad: "wellpad.glb",
  pumpjack: "pumpjack.glb",
} as const;

/** 井场场坪高度，抽油机需要抬高到场坪顶面 */
const WELLPAD_HEIGHT = 1.2;
/** 区块体块高度 */
const BLOCK_HEIGHT = 30;
/** 管道半径与离地高度 */
const PIPELINE_RADIUS = 0.9;
const PIPELINE_HEIGHT = 1.4;

/** 每个图层各自持有的模型、实体和标注，方便整体显隐 */
interface LayerBucket {
  models: Cesium.Model[];
  entities: Cesium.Entity[];
  labels: Cesium.Entity[];
}

/** 把经纬度转成指定高度的世界坐标 */
function toCartesian(position: LngLat, height = 0): Cesium.Cartesian3 {
  return Cesium.Cartesian3.fromDegrees(position.lng, position.lat, height);
}

/** 管道的圆截面 */
function pipelineShape(radius: number): Cesium.Cartesian2[] {
  const segments = 16;
  const shape: Cesium.Cartesian2[] = [];
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * Cesium.Math.TWO_PI;
    shape.push(
      new Cesium.Cartesian2(
        Math.cos(angle) * radius,
        Math.sin(angle) * radius
      )
    );
  }
  return shape;
}

/** 多边形顶点平均值，用作区块标注的位置 */
function centroid(positions: LngLat[]): LngLat {
  const sum = positions.reduce(
    (acc, item) => ({ lng: acc.lng + item.lng, lat: acc.lat + item.lat }),
    { lng: 0, lat: 0 }
  );
  return { lng: sum.lng / positions.length, lat: sum.lat / positions.length };
}

/**
 * 取折线最长一段的中点，作为管道标注的位置。
 * 管道顶点通常就是井位，直接把标注放在顶点上会和井标签重叠，
 * 放到最长线段中间可以天然错开。
 */
function longestSegmentMidpoint(
  positions: LngLat[],
  height: number
): Cesium.Cartesian3 | null {
  if (positions.length < 2) {
    return null;
  }
  let longest = -1;
  let start = positions[0];
  let end = positions[1];
  for (let i = 0; i < positions.length - 1; i += 1) {
    const distance = Cesium.Cartesian3.distance(
      toCartesian(positions[i], 0),
      toCartesian(positions[i + 1], 0)
    );
    if (distance > longest) {
      longest = distance;
      start = positions[i];
      end = positions[i + 1];
    }
  }
  return Cesium.Cartesian3.midpoint(
    toCartesian(start, height),
    toCartesian(end, height),
    new Cesium.Cartesian3()
  );
}

function createBuckets(): Record<SimLayer, LayerBucket> {
  return {
    well: { models: [], entities: [], labels: [] },
    pipeline: { models: [], entities: [], labels: [] },
    block: { models: [], entities: [], labels: [] },
  };
}

/**
 * 创建油田仿真场景。
 * 调用方必须在使用完毕后调用 handle.destroy()。
 */
export function createFeatureSimulation(
  options: FeatureSimulationOptions
): FeatureSimulationHandle {
  const { viewer, baseUrl, features, onProgress, onComplete } = options;
  const scene = viewer.scene;

  const buckets = createBuckets();
  const visible: Record<SimLayer, boolean> = {
    well: true,
    pipeline: true,
    block: true,
  };

  let labelsVisible = true;
  let destroyed = false;
  let completed = false;

  const stats: FeatureSimulationStats = {
    wells: features.filter((item) => item.type === "point").length,
    pipelines: features.filter((item) => item.type === "polyline").length,
    blocks: features.filter((item) => item.type === "polygon").length,
    instances: 0,
    loaded: 0,
    failed: 0,
  };

  /** 每口井两个模型：场坪 + 抽油机 */
  const totalModels = stats.wells * 2;

  const isAlive = () => !destroyed && !scene.isDestroyed();

  /** 单个模型加载结束（成功或失败）后推进进度 */
  const settleModel = (failed: boolean) => {
    if (destroyed) {
      return;
    }
    if (failed) {
      stats.failed += 1;
    }
    stats.loaded += 1;
    onProgress?.(stats.loaded, totalModels);
    if (!completed && stats.loaded >= totalModels) {
      completed = true;
      onComplete?.({ ...stats });
    }
  };

  /** 按文件地址加载一个 GLB 模型并挂到场景里 */
  const loadModel = (
    file: string,
    matrix: Cesium.Matrix4,
    layer: SimLayer
  ) => {
    const url = new URL(file, baseUrl).href;
    Cesium.Model.fromGltfAsync({
      url,
      modelMatrix: matrix,
      allowPicking: false,
      minimumPixelSize: 18,
    })
      .then((model) => {
        if (!isAlive()) {
          return;
        }
        scene.primitives.add(model);
        model.show = visible[layer];
        buckets[layer].models.push(model);
        stats.instances += 1;
        settleModel(false);
      })
      .catch((error: unknown) => {
        console.error(`[OilField] 模型加载失败：${url}`, error);
        settleModel(true);
      });
  };

  /** 添加设施标注，显隐跟随所在图层与「设施标注」开关 */
  const addLabel = (
    feature: MapFeature,
    index: number,
    layer: SimLayer,
    position: Cesium.Cartesian3
  ) => {
    const label = viewer.entities.add({
      position,
      label: {
        text: featureDisplayName(feature, index),
        font: "13px 'Microsoft YaHei', sans-serif",
        fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.fromCssColorString("#0b1c2c"),
        outlineWidth: 3,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        pixelOffset: new Cesium.Cartesian2(0, -6),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString(
          "rgba(8, 20, 32, 0.72)"
        ),
        backgroundPadding: new Cesium.Cartesian2(8, 5),
        show: labelsVisible && visible[layer],
      },
    });
    buckets[layer].labels.push(label);
  };

  /** 点要素 → 井场场坪 + 抽油机 */
  const addWell = (feature: MapFeature, index: number) => {
    const point = feature.positions[0];
    if (!point) {
      return;
    }
    // 用黄金角错开抽油机朝向，避免所有井整齐划一
    const heading = (index * 2.399963) % Cesium.Math.TWO_PI;
    const hpr = new Cesium.HeadingPitchRoll(heading, 0, 0);

    loadModel(
      MODEL_FILES.wellpad,
      Cesium.Transforms.headingPitchRollToFixedFrame(
        toCartesian(point, 0),
        hpr
      ),
      "well"
    );
    loadModel(
      MODEL_FILES.pumpjack,
      Cesium.Transforms.headingPitchRollToFixedFrame(
        toCartesian(point, WELLPAD_HEIGHT),
        hpr
      ),
      "well"
    );

    addLabel(feature, index, "well", toCartesian(point, 10));
  };

  /** 线要素 → 连续集输管体 */
  const addPipeline = (feature: MapFeature, index: number) => {
    if (feature.positions.length < 2) {
      return;
    }
    const positions = feature.positions.map((item) =>
      toCartesian(item, PIPELINE_HEIGHT)
    );
    const entity = viewer.entities.add({
      polylineVolume: {
        positions,
        shape: pipelineShape(PIPELINE_RADIUS),
        cornerType: Cesium.CornerType.ROUNDED,
        material: Cesium.Color.fromCssColorString(
          FEATURE_TYPE_COLOR.polyline
        ),
      },
    });
    buckets.pipeline.entities.push(entity);

    const middle = longestSegmentMidpoint(feature.positions, 6);
    if (middle) {
      addLabel(feature, index, "pipeline", middle);
    }
  };

  /** 面要素 → 3D 区块体块与边线 */
  const addBlock = (feature: MapFeature, index: number) => {
    if (feature.positions.length < 3) {
      return;
    }
    const color = Cesium.Color.fromCssColorString(FEATURE_TYPE_COLOR.polygon);

    const block = viewer.entities.add({
      polygon: {
        hierarchy: new Cesium.PolygonHierarchy(
          feature.positions.map((item) => toCartesian(item, 0))
        ),
        height: 0,
        extrudedHeight: BLOCK_HEIGHT,
        material: color.withAlpha(0.16),
      },
    });
    buckets.block.entities.push(block);

    const outline = viewer.entities.add({
      polyline: {
        positions: [...feature.positions, feature.positions[0]].map((item) =>
          toCartesian(item, 0.6)
        ),
        width: 2,
        material: color.withAlpha(0.9),
      },
    });
    buckets.block.entities.push(outline);

    addLabel(
      feature,
      index,
      "block",
      toCartesian(centroid(feature.positions), BLOCK_HEIGHT + 6)
    );
  };

  features.forEach((feature, index) => {
    if (feature.type === "point") {
      addWell(feature, index);
    } else if (feature.type === "polyline") {
      addPipeline(feature, index);
    } else {
      addBlock(feature, index);
    }
  });

  // 没有井时不会有模型加载，直接给出完成状态
  if (totalModels === 0 && !completed) {
    completed = true;
    onComplete?.({ ...stats });
  }

  /** 取若干要素坐标，用于计算镜头包围球 */
  const collectPositions = (list: MapFeature[], height: number) =>
    list.flatMap((feature) =>
      feature.positions.map((item) => toCartesian(item, height))
    );

  const fit = (duration = 1) => {
    if (!isAlive()) {
      return;
    }
    const points = collectPositions(features, 10);
    if (!points.length) {
      return;
    }
    const sphere = Cesium.BoundingSphere.fromPoints(points);
    viewer.camera.flyToBoundingSphere(sphere, {
      offset: new Cesium.HeadingPitchRange(
        0,
        Cesium.Math.toRadians(-50),
        Math.max(sphere.radius * 2.8, 800)
      ),
      duration,
    });
  };

  const focusFeature = (index: number) => {
    if (!isAlive()) {
      return;
    }
    const feature = features[index];
    if (!feature || !feature.positions.length) {
      return;
    }
    const sphere = Cesium.BoundingSphere.fromPoints(
      collectPositions([feature], 10)
    );
    viewer.camera.flyToBoundingSphere(sphere, {
      offset: new Cesium.HeadingPitchRange(
        0,
        Cesium.Math.toRadians(-45),
        Math.max(sphere.radius * 5, 260)
      ),
      duration: 1,
    });
  };

  const setLayerVisible = (layer: SimLayer, value: boolean) => {
    visible[layer] = value;
    const bucket = buckets[layer];
    bucket.entities.forEach((entity) => {
      entity.show = value;
    });
    bucket.labels.forEach((entity) => {
      entity.show = value && labelsVisible;
    });
    bucket.models.forEach((model) => {
      model.show = value;
    });
  };

  const setLabelsVisible = (value: boolean) => {
    labelsVisible = value;
    (Object.keys(buckets) as SimLayer[]).forEach((layer) => {
      buckets[layer].labels.forEach((entity) => {
        entity.show = value && visible[layer];
      });
    });
  };

  const destroy = () => {
    if (destroyed) {
      return;
    }
    destroyed = true;
    const entitiesAlive = !viewer.isDestroyed();
    const sceneAlive = !scene.isDestroyed();

    (Object.keys(buckets) as SimLayer[]).forEach((layer) => {
      const bucket = buckets[layer];
      if (sceneAlive) {
        bucket.models.forEach((model) => scene.primitives.remove(model));
      }
      if (entitiesAlive) {
        bucket.entities.forEach((entity) => viewer.entities.remove(entity));
        bucket.labels.forEach((entity) => viewer.entities.remove(entity));
      }
      bucket.models = [];
      bucket.entities = [];
      bucket.labels = [];
    });
  };

  return {
    stats,
    setLayerVisible,
    setLabelsVisible,
    fit,
    focusFeature,
    destroy,
  };
}
