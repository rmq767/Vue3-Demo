/**
 * 渲染数据的解析与校验。
 *
 * 渲染页的数据来自用户手动粘贴，必须假定输入不可信：
 * 非法 JSON、缺字段、坐标越界、顶点数不够……都要拦下来，
 * 并给出能定位到具体要素的中文错误，而不是让页面直接抛异常白屏。
 */

import { isValidLngLat } from "./geo";
import { MIN_POSITIONS } from "./types";
import type { GeometryType, MapFeature } from "./types";

/** 允许出现的几何类型白名单，用于校验输入里的 type 字段 */
const TYPES: GeometryType[] = ["point", "polyline", "polygon"];

/**
 * 把 JSON 文本解析成要素数组。
 *
 * 校验顺序：JSON 语法 → 根节点类型 → 逐条要素（type / positions / 坐标合法性 / 顶点数）。
 * 任何一步失败都抛出带中文说明的 Error，页面直接展示 message 即可。
 *
 * @param text 用户输入的 JSON 文本
 * @throws {Error} 校验失败，message 为面向用户的中文提示
 */
export function parseFeatures(text: string): MapFeature[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : "无法解析";
    throw new Error(`JSON 格式错误：${message}`);
  }

  if (!Array.isArray(raw)) {
    throw new Error('根节点必须是数组，例如 [{ "type": "point", ... }]');
  }

  return raw.map((item, index) => {
    // 错误信息统一带序号，用户能直接定位到是第几条数据有问题
    const label = `第 ${index + 1} 个要素`;
    if (!item || typeof item !== "object") {
      throw new Error(`${label}不是对象`);
    }

    const feature = item as Partial<MapFeature>;
    if (!feature.type || !TYPES.includes(feature.type)) {
      throw new Error(`${label}的 type 只能是 point / polyline / polygon`);
    }
    if (!Array.isArray(feature.positions)) {
      throw new Error(`${label}缺少 positions 数组`);
    }

    /**
     * 逐个校验坐标。
     * 这里不做「静默丢弃非法点」而是直接报错：渲染页是数据入口，
     * 悄悄丢掉坐标会让用户以为数据没问题，反而更难排查。
     */
    const positions = feature.positions.filter(isValidLngLat);
    if (positions.length !== feature.positions.length) {
      throw new Error(`${label}的 positions 中存在非法的 lng / lat`);
    }
    if (positions.length < MIN_POSITIONS[feature.type]) {
      throw new Error(
        `${label}（${feature.type}）至少需要 ${MIN_POSITIONS[feature.type]} 个坐标`
      );
    }

    // 只保留需要的字段，避免把用户输入里的其它内容带进渲染层
    return {
      type: feature.type,
      name: typeof feature.name === "string" ? feature.name : undefined,
      positions,
    };
  });
}
