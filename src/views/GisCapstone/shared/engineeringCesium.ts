/**
 * 阶段 6 · 工程化交付：把降级计划应用到真实 Cesium 场景
 *
 * 纯策略在 shared/engineering.ts（可单测）；
 * 本文件负责把 DegradePlan 翻译成 Cesium 的真实操作，让页面能肉眼看到降级效果。
 */
import type { CesiumViewerContext } from "@/utils/gis/cesiumViewer";
import type { DegradePlan } from "./engineering";

/**
 * =====================================================================
 * TODO 核心 6-4：把降级计划作用到 Cesium Viewer 上
 * =====================================================================
 *
 * 输入：
 *   ctx  —— useCesiumViewer / createCesiumViewer 返回的上下文（ctx.viewer 是 Viewer）
 *   plan —— 你在 resolveDegradePlan 里产出的降级计划
 *
 * 步骤（按顺序做，最后统一请求重绘）：
 *   1. 影像图层显隐：
 *        const viewer = ctx.viewer;
 *        const showImagery = plan.useImagery && plan.mode !== "fallback";
 *        for (let i = 0; i < viewer.imageryLayers.length; i += 1) {
 *          viewer.imageryLayers.get(i).show = showImagery;
 *        }
 *      （把影像图层的 show 设为 false，不删除图层，恢复时还能再打开）
 *
 *   2. 渲染分辨率（对应 pixelRatioCap）：
 *        viewer.resolutionScale = plan.pixelRatioCap >= 2 ? 1 : 1.5;
 *      说明：Cesium 的 resolutionScale > 1 表示以更低分辨率渲染再拉伸，
 *      像素量更少、速度更快、画面略糊——这是内存高压时的典型降级手段。
 *
 *   3. 动画开关：
 *        viewer.clock.shouldAnimate = plan.enableAnimation;
 *      （在真实项目中还应该暂停相机循环飞行 / 自转动画，这里先把时钟开关接上）
 *
 *   4. fallback 静态兜底：
 *        viewer.scene.globe.show = plan.mode !== "fallback";
 *      （无 WebGL2 时不显示地球，页面会叠一层静态提示卡片）
 *
 *   5. 请求重绘：
 *        ctx.requestRender();
 *
 * 常见坑：
 *   - imageryLayers.get(i) 是方法不是下标访问，别写 viewer.imageryLayers[i]；
 *   - 改完引擎属性后按需渲染模式下必须 ctx.requestRender()，否则画面不更新；
 *   - 不要在这里 destroy Viewer —— 降级只是能力开关，卸载销毁归 useCesiumViewer 管。
 *
 * 页面验收（C06）：
 *   1. 保持默认（全开关打开）→ 卫星影像可见、分辨率正常、动画开启；
 *   2. 取消「底图服务可达」→ 影像消失但仍是无底图可读状态；
 *   3. 勾选「内存压力高」→ 画面略变糊（resolutionScale=1.5）且动画关闭；
 *   4. 取消「支持 WebGL2」→ 地球隐藏，出现静态降级蒙层。
 * =====================================================================
 */
export function applyDegradePlan(
  ctx: CesiumViewerContext,
  plan: DegradePlan,
): void {
  const viewer = ctx.viewer;

  // 1. 影像图层显隐
  const showImagery = plan.useImagery && plan.mode !== "fallback";
  for (let i = 0; i < viewer.imageryLayers.length; i += 1) {
    viewer.imageryLayers.get(i).show = showImagery;
  }

  // 2. 渲染分辨率
  viewer.resolutionScale = plan.pixelRatioCap >= 2 ? 1 : 1.5;

  // 3. 动画开关
  viewer.clock.shouldAnimate = plan.enableAnimation;

  // 4. fallback 静态兜底
  viewer.scene.globe.show = plan.mode !== "fallback";

  // 5. 请求重绘
  ctx.requestRender();
}
