import { onBeforeUnmount, onMounted, shallowRef, type Ref } from "vue";
import {
  createCesiumViewer,
  type CesiumViewerContext,
  type CesiumViewerOptions,
} from "@/utils/gis/cesiumViewer";

/**
 * Cesium Viewer 的 Vue 生命周期封装。
 *
 * 设计点与 useThreeScene 一致：
 * - 用 shallowRef：Viewer 内部对象庞大且依赖引用比较，不能深度代理；
 * - 在 onMounted 创建：Viewer 需要真实的 DOM 容器；
 * - 卸载时 destroy()：释放 WebGL 上下文、影像请求与内部 DOM。
 *
 * 注意 options 只在挂载时读取，运行期切换底图请调用 ctx.value.setBasemap()。
 *
 * 用法：
 *   const hostRef = ref<HTMLDivElement>();
 *   const ctx = useCesiumViewer(hostRef, {
 *     view: { lon: 105.42, lat: 30.18, height: 20000, pitch: -60 },
 *   });
 */
export function useCesiumViewer(
  hostRef: Ref<HTMLElement | null | undefined>,
  options: CesiumViewerOptions = {},
) {
  const ctx = shallowRef<CesiumViewerContext | null>(null);

  onMounted(() => {
    const host = hostRef.value;
    if (!host) return;
    ctx.value = createCesiumViewer(host, options);
  });

  onBeforeUnmount(() => {
    ctx.value?.destroy();
    ctx.value = null;
  });

  return ctx;
}
