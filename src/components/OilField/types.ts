/**
 * 油田仿真的公共类型定义。
 *
 * 这里只放「页面 ↔ 仿真场景」之间的数据契约，
 * 不引入 Vue，也不依赖具体渲染实现，方便场景层替换。
 */

import type { Viewer } from "cesium";
import type { MapFeature } from "@/components/GisStudio/types";

/** 仿真图层：井场、集输管道、区块范围 */
export type SimLayer = "well" | "pipeline" | "block";

/** 场景统计，页面直接展示这几个数字 */
export interface FeatureSimulationStats {
  /** 井数量（点要素数） */
  wells: number;
  /** 管道数量（线要素数） */
  pipelines: number;
  /** 区块数量（面要素数） */
  blocks: number;
  /** 实际生成的模型实例数（每口井包含井场 + 抽油机） */
  instances: number;
  /** 已经结束加载的模型数（成功与失败都计入，便于进度条走满） */
  loaded: number;
  /** 加载失败的模型数 */
  failed: number;
}

/** 创建仿真场景所需的参数 */
export interface FeatureSimulationOptions {
  /** 地图实例，由 GisStudio 的 MapHandle 提供 */
  viewer: Viewer;
  /** 模型目录的绝对地址，例如 https://host/models/oilfield/ */
  baseUrl: string;
  /** 绘制页保存的要素列表 */
  features: MapFeature[];
  /** 单个模型加载结束时的进度回调 */
  onProgress?: (loaded: number, total: number) => void;
  /** 全部模型加载结束后的完成回调 */
  onComplete?: (stats: FeatureSimulationStats) => void;
}

/** 场景句柄，页面通过它控制图层、镜头与销毁 */
export interface FeatureSimulationHandle {
  /** 场景统计（与内部对象同引用，加载过程中会持续更新） */
  stats: FeatureSimulationStats;
  /** 图层显隐 */
  setLayerVisible(layer: SimLayer, visible: boolean): void;
  /** 设施标注显隐 */
  setLabelsVisible(visible: boolean): void;
  /** 镜头飞到能装下全部要素的位置 */
  fit(duration?: number): void;
  /** 镜头聚焦到指定要素 */
  focusFeature(index: number): void;
  /** 销毁场景，移除所有实体与模型 */
  destroy(): void;
}
