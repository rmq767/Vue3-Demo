/**
 * 绘制页与仿真页共用的油田要素仓库。
 *
 * 数据仍然沿用 MapFeature 结构，所以绘制页产出的点 / 线 / 面
 * 不需要任何转换就能直接给 GLB 仿真页使用。
 * localStorage 负责跨页面、跨刷新的持久化，模块级 ref 负责同标签页的实时联动。
 */

import { ref } from "vue";
import { parseFeatures } from "./parse";
import type { MapFeature } from "./types";

const STORAGE_KEY = "gis-studio:features";

/** 从 localStorage 读取并做一次完整校验，坏数据直接当空处理 */
function readFromStorage(): MapFeature[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const text = window.localStorage.getItem(STORAGE_KEY);
    return text ? parseFeatures(text) : [];
  } catch {
    return [];
  }
}

/** 当前油田要素，绘制页写入后仿真页能立即读到 */
export const storedFeatures = ref<MapFeature[]>(readFromStorage());

/** 覆盖写入并同步到 localStorage */
export function replaceFeatures(features: MapFeature[]) {
  storedFeatures.value = features;
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(features));
  } catch {
    // 隐私模式下写入失败时仍保留内存态，不影响当前页面使用
  }
}

/** 追加一个要素 */
export function addFeature(feature: MapFeature) {
  replaceFeatures([...storedFeatures.value, feature]);
}

/** 清空油田数据 */
export function clearFeatures() {
  replaceFeatures([]);
}

/** 重新从 localStorage 读取，用于跨标签页或手动刷新 */
export function reloadFeatures() {
  storedFeatures.value = readFromStorage();
}

// 另一个标签页修改数据时同步过来
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY) {
      storedFeatures.value = readFromStorage();
    }
  });
}
