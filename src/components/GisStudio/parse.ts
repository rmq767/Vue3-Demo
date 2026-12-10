import { isValidLngLat } from "./geo";
import { MIN_POSITIONS } from "./types";
import type { GeometryType, MapFeature } from "./types";

const TYPES: GeometryType[] = ["point", "polyline", "polygon"];

/**
 * 把 JSON 文本解析成要素数组。
 * 校验失败时抛出带中文说明的错误，页面直接展示给用户。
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
    throw new Error("根节点必须是数组，例如 [{ \"type\": \"point\", ... }]");
  }

  return raw.map((item, index) => {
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

    const positions = feature.positions.filter(isValidLngLat);
    if (positions.length !== feature.positions.length) {
      throw new Error(`${label}的 positions 中存在非法的 lng / lat`);
    }
    if (positions.length < MIN_POSITIONS[feature.type]) {
      throw new Error(
        `${label}（${feature.type}）至少需要 ${MIN_POSITIONS[feature.type]} 个坐标`
      );
    }

    return {
      type: feature.type,
      name: typeof feature.name === "string" ? feature.name : undefined,
      positions,
    };
  });
}
