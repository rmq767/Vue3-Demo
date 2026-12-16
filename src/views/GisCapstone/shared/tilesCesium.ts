/**
 * 阶段 2 · 底图与瓦片服务：Cesium 接入层
 *
 * 这里做两件事：
 *   1. 已给出：在 Cesium 地球上画出当前瓦片周围的 3×3 瓦片网格（用 Entity 画线）
 *   2. 你要补：applyImageryConfig —— 按 XYZ / WMTS / WMS 创建并挂载 Cesium 影像图层
 *
 * 说明：
 *   - 纯数学 / URL 拼装在 shared/tiles.ts，可用 vitest 验收；
 *   - 本文件依赖真实 Cesium Viewer，只能通过浏览器页面验收。
 */
import * as Cesium from "cesium";
import { tileBounds, type TileCoord, type TileRequestConfig } from "./tiles";

const GRID_PREFIX = "cap-tile-grid:";

/**
 * 已给出：在 Cesium 地球上画 3×3 瓦片网格
 *
 * 用你的 tileBounds(x, y, z) 算出每张瓦片覆盖的经纬度矩形，
 * 再用 Cesium 的 polyline 画在地球表面上方一点（避免和地球 z-fighting）。
 * 返回实际画出的瓦片数；如果 tileBounds 还没实现（返回全 0），返回 0。
 */
export function renderTileGrid(viewer: Cesium.Viewer, tile: TileCoord): number {
  // 先清掉上一次画的网格
  for (const entity of [...viewer.entities.values]) {
    if (typeof entity.id === "string" && entity.id.startsWith(GRID_PREFIX)) {
      viewer.entities.remove(entity);
    }
  }

  const center = tileBounds(tile.x, tile.y, tile.z);
  if (center.east <= center.west || center.north <= center.south) {
    viewer.scene.requestRender();
    return 0;
  }

  let added = 0;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const tx = tile.x + dx;
      const ty = tile.y + dy;
      const b = tileBounds(tx, ty, tile.z);
      if (b.east <= b.west || b.north <= b.south) continue;

      const isCenter = dx === 0 && dy === 0;
      const height = 180;
      const positions = Cesium.Cartesian3.fromDegreesArrayHeights([
        b.west,
        b.south,
        height,
        b.east,
        b.south,
        height,
        b.east,
        b.north,
        height,
        b.west,
        b.north,
        height,
        b.west,
        b.south,
        height,
      ]);

      viewer.entities.add({
        id: `${GRID_PREFIX}${tx}:${ty}`,
        polyline: {
          positions,
          width: isCenter ? 3 : 1.5,
          arcType: Cesium.ArcType.NONE,
          material: Cesium.Color.fromCssColorString(
            isCenter ? "#ffd166" : "#5fa8c9",
          ).withAlpha(isCenter ? 0.95 : 0.55),
        },
      });
      added += 1;
    }
  }
  viewer.scene.requestRender();
  return added;
}

/**
 * =====================================================================
 * TODO 核心 2-5：把服务配置真正挂到 Cesium 的底图上
 * =====================================================================
 *
 * 输入：
 *   viewer —— createCesiumViewer 创建的真实 Cesium.Viewer
 *   config —— 服务配置（type / url / layer / style / tileMatrixSet / token）
 * 返回：{ ok: boolean; message: string }
 *
 * 步骤：
 *   1. 先清掉旧影像图层：viewer.imageryLayers.removeAll()
 *      （createCesiumViewer 用了 baseLayer: false，没有默认底图，放心清）
 *   2. 按 config.type 创建对应的 Cesium Provider 并挂载：
 *
 *      a) xyz → Cesium.UrlTemplateImageryProvider
 *           const provider = new Cesium.UrlTemplateImageryProvider({
 *             url: config.url,          // 必须是带 {z}/{x}/{y} 的模板，不要替换成单张瓦片地址！
 *             maximumLevel: 18,
 *           });
 *           viewer.imageryLayers.addImageryProvider(provider);
 *
 *      b) wmts → Cesium.WebMapTileServiceImageryProvider
 *           const provider = new Cesium.WebMapTileServiceImageryProvider({
 *             url: config.url,                              // 不带查询串的服务地址
 *             layer: config.layer ?? "",
 *             style: config.style ?? "default",
 *             format: "image/png",
 *             tileMatrixSetID: config.tileMatrixSet ?? "WebMercatorQuad",
 *           });
 *           viewer.imageryLayers.addImageryProvider(provider);
 *
 *      c) wms → Cesium.WebMapServiceImageryProvider
 *           const provider = new Cesium.WebMapServiceImageryProvider({
 *             url: config.url,
 *             layers: config.layer ?? "",
 *             parameters: { transparent: true, format: "image/png" },
 *           });
 *           viewer.imageryLayers.addImageryProvider(provider);
 *
 *   3. 如果 config.token 有值：XYZ 可以在 url 模板后追加 ?key=token（注意已有 ? 用 &）；
 *      WMTS / WMS 可把 token 放进对应服务的 parameters（简化起见，能拼到 url 上也行）。
 *   4. 成功后 viewer.scene.requestRender()，返回 { ok: true, message: "..." }；
 *      如果创建过程抛异常，catch 住并返回 { ok: false, message: 错误信息 }（页面会显示出来）。
 *
 * 关键区别（一定要搞清楚）：
 *   - 页面看到的「请求 URL 预览」是单张瓦片的地址（buildTileRequest 的成果）；
 *   - ImageryProvider 需要的是「模板 / 服务配置」，瓦片请求由 Cesium 内部调度，
 *     所以这里不要把 {x}/{y}/{z} 提前替换成具体数字。
 *
 * 常见坑：
 *   - TODO 未实现时返回占位结果，页面会提示「待实现 applyImageryConfig」；
 *   - WMS 的 layers 字段是复数（layers），WMTS 是单数（layer），别写混；
 *   - removeAll() 之后记得 requestRender()，否则按需渲染模式下看不到变化。
 *
 * 页面验收：
 *   1. 实现后保持默认 XYZ 地址（ArcGIS 公开影像），点击「应用到 Cesium 底图」；
 *   2. 地球应加载出真实卫星影像，拖拽/缩放由 Cesium 相机控制；
 *   3. 勾选缩放级别，地球上的 3×3 瓦片网格应跟随 tileBounds 正确贴合。
 * =====================================================================
 */
export function applyImageryConfig(
  viewer: Cesium.Viewer,
  config: TileRequestConfig,
): { ok: boolean; message: string } {
  // TODO: 按上面的步骤实现。现在先返回未实现提示，地球保持无底图深色状态。
  // 清理旧影像图层
  viewer.imageryLayers.removeAll();
  // 按 config.type 创建对应的 Cesium Provider 并挂载
  if (config.type === "xyz") {
    const provider = new Cesium.UrlTemplateImageryProvider({
      url: config.url,
      maximumLevel: 18,
    });
    viewer.imageryLayers.addImageryProvider(provider);
    viewer.scene.requestRender();
    return { ok: true, message: "已应用到 Cesium 底图" };
  } else if (config.type === "wmts") {
    const provider = new Cesium.WebMapTileServiceImageryProvider({
      url: config.url, // 不带查询串的服务地址
      layer: config.layer ?? "",
      style: config.style ?? "default",
      format: "image/png",
      tileMatrixSetID: config.tileMatrixSet ?? "WebMercatorQuad",
    });
    viewer.imageryLayers.addImageryProvider(provider);
    viewer.scene.requestRender();
    return { ok: true, message: "已应用到 Cesium 底图" };
  } else {
    const provider = new Cesium.WebMapServiceImageryProvider({
      url: config.url,
      layers: config.layer ?? "",
      parameters: { transparent: true, format: "image/png" },
    });
    viewer.imageryLayers.addImageryProvider(provider);
    viewer.scene.requestRender();
    return { ok: true, message: "已应用到 Cesium 底图" };
  }
}

