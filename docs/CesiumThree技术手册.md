# CesiumJS & Three.js 技术手册

> 版本：2026-12-17 v2（扩展版）
> 技术栈：CesiumJS ^1.132.0 · Three.js ^0.161.0 · Vue 3 · TypeScript
> 适用：三维 GIS、数字孪生、地质可视化、二三维融合
> 内容：15 章节 + 3 附录（含 130+ 代码示例、9 类参考资源表）

---

## 目录

- [第一章 技术栈总览](#第一章-技术栈总览)
- [第二章 CesiumJS 核心](#第二章-cesiumjs-核心)
- [第三章 Three.js 核心](#第三章-threejs-核心)
- [第四章 坐标系统](#第四章-坐标系统)
- [第五章 瓦片与底图](#第五章-瓦片与底图)
- [第六章 Cesium + Three 混合渲染](#第六章-cesium--three-混合渲染)
- [第七章 空间分析](#第七章-空间分析)
- [第八章 性能优化](#第八章-性能优化)
- [第九章 生命周期与资源管理](#第九章-生命周期与资源管理)
- [第十章 常见问题速查](#第十章-常见问题速查)
- [第十一章 Cesium 材质系统（Fabric）](#第十一章-cesium-材质系统fabric)
- [第十二章 Cesium CustomShader & 高级着色](#第十二章-cesium-customshader--高级着色)
- [第十三章 Three.js ShaderMaterial & 后期处理](#第十三章-threejs-shadermaterial--后期处理)
- [第十四章 Cesium Model & 时间系统](#第十四章-cesium-model--时间系统)
- [第十五章 Three.js WebGPU 支持](#第十五章-threejs-webgpu-支持)
- [附录 A: 关键 API 速查](#附录-a-关键-api-速查)
- [附录 B: 推荐学习路线](#附录-b-推荐学习路线)
- [附录 C: 参考资源汇总](#附录-c-参考资源汇总)

---

## 第一章 技术栈总览

### 1.1 版本对照

| 库 | 当前版本 | 许可证 | 定位 |
|---|---|---|---|
| CesiumJS | ^1.132.0 | Apache-2.0 | 三维地球 GIS 引擎 |
| Three.js | ^0.161.0 | MIT | 通用 WebGL 图形库 |
| coordtransform | - | MIT | WGS84/GCJ02/BD09 转换 |
| Turf.js | - | MIT | 地理空间计算 |
| GSAP | 3.13 | 商用免费 | 动画（非严格 OSI，可换 anime.js） |

### 1.2 架构分层

```text
┌──────────────────────────────────────────────────────┐
│                    表现层 (Vue 3)                      │
│  HUD 面板 · 图表(ECharts) · CSS 主题变量 · 响应式 Store │
├──────────────────────────────────────────────────────┤
│                    适配层 (SceneAdapter)               │
│  onSelect · onCamera · addObjects · updateStatus      │
├──────────┬──────────────────┬────────────────────────┤
│ CesiumJS │ Three.js         │ Cesium + Three         │
│ 地理底座  │ 精细场景/标签     │ 双引擎混合              │
├──────────┴──────────────────┴────────────────────────┤
│                    坐标层 (CRS)                        │
│  WGS84 · GCJ02 · ENU · 屏幕坐标                       │
├──────────────────────────────────────────────────────┤
│                    数据层                              │
│  GeoJSON · 3D Tiles · 本地 Mock · 实时数据             │
└──────────────────────────────────────────────────────┘
```

### 1.3 选型速记

```
需要真实经纬度/地形/底图？
├─ 否 → 纯 Three（地质专题 / 设备 / 剖切）
└─ 是
   ├─ 需要描边发光/扫描/流光/粒子？
   │   ├─ 先试 Cesium CustomShader → 不够再引入 Three
   │   └─ 确认需要 → Cesium + Three
   └─ 不需要 → 纯 Cesium
```

---

## 第二章 CesiumJS 核心

### 2.1 Viewer 初始化（生产级）

```ts
import * as Cesium from "cesium";

// 必须配置 baseUrl 让 Cesium 能找到 Assets/Workers/ThirdParty
// Vite 项目一般用 vite-plugin-cesium 自动处理
window.CESIUM_BASE_URL = "/cesium/";

const viewer = new Cesium.Viewer("cesium-container", {
  // === 关闭全部默认控件 ===
  baseLayer: false,           // 底图自建，不用 Cesium 默认
  geocoder: false,
  homeButton: false,
  sceneModePicker: false,
  baseLayerPicker: false,
  navigationHelpButton: false,
  animation: false,
  timeline: false,
  fullscreenButton: false,
  infoBox: false,
  selectionIndicator: false,

  // === 渲染设置 ===
  requestRenderMode: true,          // 按需渲染：无变化不渲染
  maximumRenderTimeChange: Infinity,
  scene3DOnly: false,               // 3D-only 可提升一点性能
  shouldAnimate: false,             // 时间轴不自动推进
  resolutionScale: Math.min(1.5, window.devicePixelRatio || 1),
  // 注意：resolutionScale 只影响 Cesium，Three 侧要单独设
});

// === 场景外观 ===
viewer.scene.globe.enableLighting = false;   // 关闭光照（暗色模式常用）
viewer.scene.skyBox.show = false;            // 关天空盒
viewer.scene.sun.show = false;               // 关太阳
viewer.scene.moon.show = false;               // 关月亮
viewer.scene.fog.enabled = false;             // 关雾
viewer.scene.backgroundColor = Cesium.Color.BLACK;
viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString("#0a0f1a");
viewer.scene.skyAtmosphere.show = true;       // 保留大气层
viewer.scene.skyAtmosphere.hueShift = 0.0;
viewer.scene.skyAtmosphere.saturationShift = -0.3;
viewer.scene.skyAtmosphere.brightnessShift = -0.5;

// === 相机初始定位 ===
viewer.camera.setView({
  destination: Cesium.Cartesian3.fromDegrees(103.9, 31.05, 50000),
  orientation: {
    heading: Cesium.Math.toRadians(0),
    pitch: Cesium.Math.toRadians(-45),
    roll: 0,
  },
});

// === 移除默认双击行为 ===
viewer.screenSpaceEventHandler.removeInputAction(
  Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK,
);
```

### 2.2 底图加载

```ts
// XYZ 瓦片（高德/OSM/Esri 通用）
viewer.imageryLayers.addImageryProvider(
  new Cesium.UrlTemplateImageryProvider({
    url: "https://webst02.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}",
    maximumLevel: 18,
    credit: "© 高德地图",
  }),
);

// 多图层叠加（暗色底图 + 注记分离）
const darkBase = viewer.imageryLayers.addImageryProvider(
  new Cesium.UrlTemplateImageryProvider({
    url: "...暗色色块...",
    credit: "",
  }),
);
darkBase.show = true;

// 卫星影像（GCJ-02 底图注意坐标偏移！）
const satellite = viewer.imageryLayers.addImageryProvider(
  new Cesium.UrlTemplateImageryProvider({
    url: "https://webst02.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}",
  }),
);
satellite.alpha = 1.0;

// 切换底图（只切显隐，不要每次重建）
function setMapStyle(style: "dark" | "satellite") {
  darkBase.show = style === "dark";
  satellite.show = style === "satellite";
}
```

### 2.3 Entity（实体）系统

Entity 是 Cesium 最常用的"高层"API，自动处理时间、动画、属性追踪。

```ts
// === 添加实体 ===
const entity = viewer.entities.add({
  id: "well-W001",
  name: "CX-1",

  // 位置（Cartesian3）
  position: Cesium.Cartesian3.fromDegrees(103.91, 31.05, 0),

  // 点符号
  point: {
    pixelSize: 12,
    color: Cesium.Color.fromCssColorString("#00e5a0"),
    outlineColor: Cesium.Color.WHITE,
    outlineWidth: 2,
    // 高度（不要用 clampToGround，按需渲染下容易闪烁）
    heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
  },

  // Billboard（图片图标）
  billboard: {
    image: "/icon-well.png",
    width: 32,
    height: 32,
    verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
    pixelOffset: new Cesium.Cartesian2(0, -16),
    // 禁用深度测试 → 远处也能看见
    disableDepthTestDistance: Number.POSITIVE_INFINITY,
  },

  // 标签
  label: {
    text: "CX-1",
    font: "14px sans-serif",
    fillColor: Cesium.Color.WHITE,
    outlineColor: Cesium.Color.BLACK,
    outlineWidth: 2,
    style: Cesium.LabelStyle.FILL_AND_OUTLINE,
    verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
    pixelOffset: new Cesium.Cartesian2(0, -40),
    showBackground: true,
    backgroundColor: Cesium.Color.fromCssColorString("rgba(0,0,0,0.6)"),
    heightReference: Cesium.HeightReference.RELATIVE_TO_GROUND,
    // 距离相机多少米内显示，拉远自动隐藏
    distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 15000),
  },

  // 多边形（区块）
  polygon: {
    hierarchy: new Cesium.PolygonHierarchy(
      Cesium.Cartesian3.fromDegreesArray([
        103.90, 31.04,
        103.92, 31.04,
        103.92, 31.06,
        103.90, 31.06,
      ]),
    ),
    material: Cesium.Color.fromCssColorString("rgba(0, 229, 160, 0.15)"),
    outline: true,
    outlineColor: Cesium.Color.fromCssColorString("#00e5a0"),
    outlineWidth: 2,
    heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
  },

  // 管线
  polylineVolume: {
    positions: Cesium.Cartesian3.fromDegreesArrayHeights([
      103.90, 31.04, 0,
      103.91, 31.05, 0,
      103.92, 31.06, 0,
    ]),
    radius: 20,
    material: Cesium.Color.fromCssColorString("#ff6b35"),
    outline: true,
    outlineColor: Cesium.Color.WHITE,
  },

  // 圆柱（平台/站库）
  cylinder: {
    length: 40,
    topRadius: 60,
    bottomRadius: 60,
    material: Cesium.Color.fromCssColorString("#4a90d9"),
    outline: true,
    outlineColor: Cesium.Color.WHITE,
    heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
  },
});

// === 修改已创建实体的属性 ===
// Entity 属性是 Property 类型，修改时要包 ConstantProperty
entity.point.pixelSize = new Cesium.ConstantProperty(16);
entity.point.color = new Cesium.ConstantProperty(
  Cesium.Color.fromCssColorString("#ff3366"),
);

// === 删除 ===
viewer.entities.remove(entity);
// 或按 id
viewer.entities.removeById("well-W001");
```

### 2.4 Primitive（图元）系统

Entity 底层用 Primitive 实现，当要素数量大（万级以上）或需要极致性能时，直接用 Primitive。

```ts
// 合批：多个 GeometryInstance 共用一个 Appearance，一次 draw call
const primitives = viewer.scene.primitives;

// 批量点
const pointCollection = new Cesium.PointPrimitiveCollection();
for (const well of wells) {
  pointCollection.add({
    position: Cesium.Cartesian3.fromDegrees(well.lon, well.lat, 0),
    color: Cesium.Color.fromCssColorString(well.color),
    pixelSize: 12,
    id: well.id, // 拾取时用
  });
}
primitives.add(pointCollection);

// 批量几何体合批
const instances = geometries.map((geo) => {
  return new Cesium.GeometryInstance({
    geometry: new Cesium.BoxGeometry({
      dimensions: new Cesium.Cartesian3(w, h, d),
      vertexColors: Cesium.ColorGeometryInstanceAttribute.fromColor(color),
    }),
    modelMatrix: Cesium.Transforms.eastNorthUpToFixedFrame(
      Cesium.Cartesian3.fromDegrees(lon, lat, 0),
    ).multiply(Cesium.Matrix4.fromTranslation(new Cesium.Cartesian3(0, h/2, 0))),
    id: well.id,
    attributes: {
      color: Cesium.ColorGeometryInstanceAttribute.fromColor(color),
    },
  });
});

primitives.add(new Cesium.Primitive({
  geometryInstances: instances,
  appearance: new Cesium.PerInstanceColorAppearance({
    faceForward: true,
    translucent: false,
  }),
  asynchronous: false, // 同步加载，方便立即拾取
}));
```

**Entity vs Primitive 选择：**

| 场景 | 推荐 |
|---|---|
| 几百个要素，频繁改属性（颜色/状态） | Entity + ConstantProperty |
| 万级以上简单几何，静态 | Primitive + GeometryInstance |
| 每实例动态属性（实时改颜色） | 用 `PerInstanceColorAppearance` + `getGeometryInstanceAttributes` |
| 模型（glTF/GLB） | Entity.model 或 Model.fromGltfAsync |
| 3D Tiles | Cesium3DTileset |

### 2.5 3D Tiles

```ts
const tileset = await Cesium.Cesium3DTileset.fromUrl(
  "https://tiles.cesium.com/osm-buildings/v2/tileset.json",
  {
    maximumScreenSpaceError: 16, // 越小越精细，但数据量更大
    skipLevelOfDetail: true,
    baseScreenSpaceError: 1024,
  },
);

viewer.scene.primitives.add(tileset);
await viewer.zoomTo(tileset);

// 样式化
tileset.style = new Cesium.Cesium3DTileStyle({
  color: {
    conditions: [
      ["${height} > 50", "color('yellow')"],
      ["${height} > 20", "color('orange')"],
      ["true", "color('gray')"],
    ],
  },
});
```

### 2.6 拾取（Pick）

**区分三种 pick：**

```ts
// 1. 拾取椭球面点（不依赖是否有实体）
const cartesian = viewer.camera.pickEllipsoid(
  event.position,
  viewer.scene.globe.ellipsoid,
);
if (cartesian) {
  const carto = Cesium.Cartographic.fromCartesian(cartesian);
  const lon = Cesium.Math.toDegrees(carto.longitude);
  const lat = Cesium.Math.toDegrees(carto.latitude);
}

// 2. 拾取实体/图元（返回 Entity 或 Primitive）
const picked = viewer.scene.pick(event.position);
if (Cesium.defined(picked)) {
  // 可能是 Entity（带 id 属性）
  if (picked.id instanceof Cesium.Entity) {
    const entity = picked.id as Cesium.Entity;
    console.log(entity.id);
  }
  // 也可能是 Primitive 的 attributes
  if (picked.primitive) {
    // Primitive + GeometryInstance：picked.id 是你传入的 instance.id
    console.log(picked.id);
  }
}

// 3. 深度拾取（有地形/3D Tiles 时更准确）
const depthPick = viewer.scene.pickPosition(event.position);
if (Cesium.defined(depthPick)) {
  // 这个点是真实的表面点，包括地形起伏
}

// 4. 穿透拾取（一次性拿到所有命中的对象）
const hits = viewer.scene.drillPick(event.position, 10); // 最多穿透 10 层
for (const hit of hits) {
  // 按优先级处理
}
```

**注意：** `pick` 在 `requestRenderMode: true` 下也能正常工作，因为 Cesium 内部做了一次临时渲染。

### 2.7 相机飞行

```ts
// === 飞到 Entity ===
viewer.flyTo(entity, {
  duration: 1.5,
  offset: new Cesium.HeadingPitchRange(
    Cesium.Math.toRadians(0),    // heading
    Cesium.Math.toRadians(-35),  // pitch
    5000,                        // range（米）
  ),
});

// === 飞到包围球 ===
const boundingSphere = new Cesium.BoundingSphere(
  Cesium.Cartesian3.fromDegrees(103.9, 31.05, 0),
  10000, // 半径米
);
viewer.camera.flyToBoundingSphere(boundingSphere, {
  duration: 2,
  offset: new Cesium.HeadingPitchRange(
    0, Cesium.Math.toRadians(-45), 0,
  ),
});

// === 飞到矩形 ===
viewer.camera.flyTo({
  destination: Cesium.Rectangle.fromDegrees(
    103.85, 31.00,
    103.95, 31.10,
  ),
});

// === 逐帧控制（配合 requestAnimationFrame）===
// 不要用 Cesium.Camera.flyTo 之外的手动 position 设置
// 否则会与默认轨道控制打架
```

### 2.8 事件监听

```ts
const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

// 左键点击
handler.setInputAction((event) => {
  const picked = viewer.scene.pick(event.position);
  // ...
}, Cesium.ScreenSpaceEventType.LEFT_CLICK);

// 鼠标移动（节流）
let lastMoveTime = 0;
handler.setInputAction((event) => {
  const now = performance.now();
  if (now - lastMoveTime < 80) return;
  lastMoveTime = now;
  // ...
}, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

// 右键
handler.setInputAction((event) => {
  // ...
}, Cesium.ScreenSpaceEventType.RIGHT_CLICK);

// 卸载时必须清理！
handler.destroy();
```

### 2.9 销毁

```ts
// 完整销毁
viewer.entities.removeAll();
viewer.imageryLayers.removeAll(true);
viewer.scene.primitives.removeAll();
viewer.dataSources.removeAll(true);
viewer.destroy(); // 会自动清理 canvas、WebGL 上下文等

// 事件 handler 也要手动销毁
handler.destroy();
handler = null;
```

### 2.10 常见坑

| 坑 | 原因 | 解法 |
|---|---|---|
| Entity 属性修改不生效 | 直接改 `entity.point.pixelSize = 16` 不会触发 Property 变更 | 用 `new Cesium.ConstantProperty(16)` 包装 |
| 按需渲染下画面不更新 | `requestRenderMode: true` | 数据变更后调 `scene.requestRender()` |
| clampToGround 贴地折线闪烁 | 异步建几何 + 按需渲染 | 折线用 `arcType: NONE` + 固定高度；贴地改用 Entity.polyline.clampToGround |
| 切换底图后覆盖物整体偏移 | 底图坐标系（GCJ-02）和数据坐标系（WGS84）不一致 | 统一转换：数据入库存 WGS84，显示时按底图 CRS 转换 |
| 硬编码 ion Token 泄露 | Cesium ion Token 提交到 Git | 用环境变量 + .env |
| EntityCollection.add 只收单个 | `entities.add([a, b])` 不行 | 逐个 add 或用循环 |

---

## 第三章 Three.js 核心

### 3.1 初始化顺序（不能乱）

```text
WebGLRenderer → Scene → Camera → OrbitControls
→ CSS2DRenderer（需要时）
→ 场景内容（Mesh / Group）
→ 事件监听
→ requestAnimationFrame 循环
```

```ts
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";

// === 1. Renderer ===
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,           // 透明背景，Cesium 混合时必须开
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
renderer.setSize(host.clientWidth, host.clientHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
host.appendChild(renderer.domElement);

// === 2. Scene ===
const scene = new THREE.Scene();
scene.background = null; // alpha:true 时设 null 让底层透出来
scene.fog = new THREE.FogExp2(0x1a2332, 0.002);

// === 3. Camera ===
const camera = new THREE.PerspectiveCamera(
  45,                                      // fov
  host.clientWidth / host.clientHeight,    // aspect
  0.1,                                     // near
  10000,                                   // far
);
camera.position.set(200, 150, 200);
camera.lookAt(0, 0, 0);

// === 4. Controls ===
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 50;
controls.maxDistance = 5000;
controls.maxPolarAngle = Math.PI / 2 - 0.05; // 不让翻过地平线
controls.target.set(0, 30, 0);

// === 5. Lights ===
const hemi = new THREE.HemisphereLight(0xb3c9ff, 0x0a0f1a, 0.6);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff0e0, 1.2);
sun.position.set(200, 400, 150);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -500;
sun.shadow.camera.right = 500;
sun.shadow.camera.top = 500;
sun.shadow.camera.bottom = -500;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 2000;
scene.add(sun);

// === 6. CSS2D Renderer ===
const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(host.clientWidth, host.clientHeight);
labelRenderer.domElement.style.position = "absolute";
labelRenderer.domElement.style.top = "0";
labelRenderer.domElement.style.pointerEvents = "none"; // 关键：不挡鼠标！
host.appendChild(labelRenderer.domElement);
```

### 3.2 Three 常用几何体

```ts
// 盒体
new THREE.BoxGeometry(w, h, d);

// 球体
new THREE.SphereGeometry(radius, 32, 24);

// 圆柱
new THREE.CylinderGeometry(topR, bottomR, h, segments);

// 圆环（扫描圈/选中圈）
new THREE.RingGeometry(innerR, outerR, segments);

// 平面
new THREE.PlaneGeometry(w, h, segW, segH);

// 管道（沿曲线扫）
const curve = new THREE.CatmullRomCurve3(points);
new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, closed);

// 圆环面（甜甜圈）
new THREE.TorusGeometry(outerR, tubeR, radialSeg, tubularSeg);

// 缓冲几何体（手工装配）
const geometry = new THREE.BufferGeometry();
geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
geometry.setIndex(indices);
geometry.computeVertexNormals();
geometry.computeBoundingBox();
```

### 3.3 材质系统

```ts
// === MeshStandardMaterial（PBR，有金属/粗糙度）===
const standardMat = new THREE.MeshStandardMaterial({
  color: 0x4a90d9,
  metalness: 0.3,
  roughness: 0.7,
  emissive: 0x000000,
  emissiveIntensity: 0,
  transparent: false,
  opacity: 1.0,
  side: THREE.FrontSide,     // FrontSide / BackSide / DoubleSide
  depthWrite: true,
  depthTest: true,
});

// === MeshBasicMaterial（不受光，纯色/贴图显示）===
// 管线/描边常用，颜色不随光照变化
const basicMat = new THREE.MeshBasicMaterial({
  color: 0xff6b35,
  transparent: true,
  opacity: 0.8,
});

// === MeshBasicMaterial 做描边 ===
// BackSide + 略大的 Mesh
const strokeMat = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  side: THREE.BackSide,
  depthWrite: false,
});
const stroke = new THREE.Mesh(geometry.clone(), strokeMat);
stroke.scale.multiplyScalar(1.05); // 略放大
parent.add(stroke);

// === 裁剪（地质剖切）===
const clipPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, -1), z)];
const clippedMat = new THREE.MeshStandardMaterial({
  // ...
  clippingPlanes: clipPlanes,
  clipShadows: true,
});
renderer.localClippingEnabled = true; // 必须开

// === MeshPhongMaterial（旧风格，高光简单）===
// MeshLambertMaterial（旧风格，无高光）

// === 纹理 ===
const textureLoader = new THREE.TextureLoader();
const texture = textureLoader.load("/path/to/texture.jpg");
texture.wrapS = THREE.RepeatWrapping;
texture.wrapT = THREE.RepeatWrapping;
texture.repeat.set(5, 5);

const mat = new THREE.MeshStandardMaterial({ map: texture });

// === 动态纹理（DataTexture）===
// 管道流动：一维短带纹理
const data = new Uint8Array(256 * 4);
for (let i = 0; i < 256; i++) {
  if (i < 42) {
    data[i * 4 + 0] = 255;
    data[i * 4 + 1] = 120;
    data[i * 4 + 2] = 50;
    data[i * 4 + 3] = 255;
  } else if (i < 56) {
    // 软边过渡
    const t = (i - 42) / 14;
    data[i * 4 + 3] = Math.round(255 * (1 - t));
  }
}
const flowTex = new THREE.DataTexture(data, 256, 1, THREE.RGBAFormat);
flowTex.wrapS = THREE.RepeatWrapping;
flowTex.needsUpdate = true;

// 每帧只改 offset，不重建
flowTex.offset.x += 0.002;
```

### 3.4 InstancedMesh（十万级同构物体）

```ts
// 同一几何体 + 每实例独立变换
const geometry = new THREE.BoxGeometry(2, 10, 2);
const material = new THREE.MeshStandardMaterial({ color: 0x4a90d9 });
const mesh = new THREE.InstancedMesh(geometry, material, 100000);

// 每实例设置变换
const dummy = new THREE.Object3D();
for (let i = 0; i < 100000; i++) {
  dummy.position.set(Math.random() * 1000, 5, Math.random() * 1000);
  dummy.rotation.y = Math.random() * Math.PI;
  dummy.updateMatrix();
  mesh.setMatrixAt(i, dummy.matrix);
}
mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); // 频繁更新
mesh.instanceMatrix.needsUpdate = true;

// 每实例独立颜色
const color = new THREE.Color();
for (let i = 0; i < 100000; i++) {
  color.setHSL(Math.random(), 0.7, 0.5);
  mesh.setColorAt(i, color);
}
mesh.instanceColor!.needsUpdate = true;

// 动态改某一个实例
mesh.setMatrixAt(targetIndex, newMatrix);
mesh.instanceMatrix.needsUpdate = true;

// 拾取（返回 instanceId）
const hit = raycaster.intersectObject(mesh)[0];
if (hit) {
  const instanceId = hit.instanceId; // 就是你在 setMatrixAt 里的索引
}
```

### 3.5 拾取（Raycaster）

```ts
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

function hitTest(event: MouseEvent): string | null {
  const rect = renderer.domElement.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(mouse, camera);

  // 候选对象数组（只检测可拾取的）
  const hits = raycaster.intersectObjects(pickTargets, false);
  if (!hits.length) return null;

  const hit = hits[0];
  // 优先取 InstancedMesh 的 instanceId
  if (hit.instanceId !== undefined) {
    return idMap.get(hit.instanceId) ?? null;
  }
  // 普通 Mesh
  return hit.object.userData.wellId ?? null;
}
```

### 3.6 渲染循环

```ts
let rafId = 0;
const clock = new THREE.Clock();

function animate(): void {
  rafId = requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.1); // 截断 dt，切后台回来不跳帧

  // === 更新 ===
  controls.update();          // OrbitControls 阻尼
  flight?.update(dt);         // 自定义飞行
  flowTex.offset.x += dt * 0.5; // 管道流动

  // === 渲染 ===
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}
animate();
```

### 3.7 resize（四步）

```ts
function onResize(): void {
  const w = host.clientWidth || 1;
  const h = host.clientHeight || 1;
  camera.aspect = w / h;
  camera.updateProjectionMatrix(); // 别忘！否则 aspect 不生效
  renderer.setSize(w, h);
  labelRenderer?.setSize(w, h);     // CSS2D 必须同步
}

const resizeObserver = new ResizeObserver(onResize);
resizeObserver.observe(host);
```

### 3.8 清理（按顺序）

```ts
function dispose(): void {
  // 1. 停驱动源
  cancelAnimationFrame(rafId);
  resizeObserver?.disconnect();

  // 2. 停 controls
  controls?.dispose();

  // 3. 移除事件
  canvas?.removeEventListener("pointerdown", onPointerDown);
  canvas?.removeEventListener("click", onClick);

  // 4. 移除 CSS2D 的 DOM（手工创建的，Three 不自动管）
  labelElements.forEach((el) => el.element.remove());
  labelElements.clear();

  // 5. 释放 geometry / material / texture
  scene?.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();

    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) material.forEach((m) => disposeMaterial(m));
    else disposeMaterial(material);
  });

  function disposeMaterial(mat?: THREE.Material) {
    if (!mat) return;
    // 释放材质上关联的纹理
    for (const key in mat) {
      const tex = (mat as any)[key];
      if (tex && tex.isTexture) tex.dispose();
    }
    mat.dispose();
  }

  // 6. Renderer 释放
  renderer?.dispose();
  renderer?.forceContextLoss();

  // 7. 移除 DOM
  canvas?.remove();
  labelRenderer?.domElement?.remove();

  // 8. 引用置 null
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
}
```

### 3.9 常见坑

| 坑 | 原因 | 解法 |
|---|---|---|
| 两个 WebGL 上下文卡顿 | 每个上下文占 GPU 资源 | Three 设 `alpha: true` + `powerPreference` 高/低适配 |
| `lerp` 改成指数逼近 | `from.lerp(to, t)` 会原地改 from | 用 `Vector3.lerpVectors(from, to, t)`，每帧从固定起点算 |
| CSS2D 挡事件 | `pointer-events` 默认 auto | `labelRenderer.domElement.style.pointerEvents = "none"` |
| ResizeObserver 比 window.onresize 更可靠 | 容器被布局挤压时也触发 | 用 `ResizeObserver` 监听具体容器 |
| Proxy 包 Three 对象 | Three 内部大量 `===` 比较和私有字段 | **绝对不要**把 `scene/camera/renderer` 放进 Vue 的 `ref` |
| Texture 不更新 | `needsUpdate` 默认 false | 修改后 `texture.needsUpdate = true` |
| BackSide 描边没效果 | Mesh 被原 Mesh 遮挡 | 加 `depthWrite: false`，调整 `renderOrder` |
| 裁剪每帧重编译 | `Plane` 对象每次新建 | 复用同一个 `Plane`，只改 `constant` |

---

## 第四章 坐标系统

### 4.1 坐标系全家福

| 名称 | 单位 | 形态 | 用途 |
|---|---|---|---|
| WGS84 经纬度 (EPSG:4326) | 度 | 球面 | GPS/北斗原始数据、Cesium 业务数据 |
| CGCS2000 (EPSG:4490) | 度 | 球面 | 国内测绘（与 WGS84 差厘米级，展示当作相同） |
| GCJ-02 火星坐标 | 度 | 球面 | 高德/腾讯/Google 中国（非线性偏移 300~700m） |
| BD-09 百度坐标 | 度 | 球面 | 百度（GCJ-02 基础上再偏） |
| ECEF 笛卡尔 | 米 | 地心 XYZ | Cesium 内部计算全用这个 |
| ENU 局部坐标 | 米 | 东-北-天 | Three 场景（锚定一个经纬度原点） |
| Web Mercator (EPSG:3857) | 米 | 平面 | 瓦片底图切片投影 |
| 屏幕坐标 / NDC | 像素 / -1~1 | 2D | 鼠标交互、拾取、HUD |

### 4.2 Cesium 内部转换链

```text
WGS84 经纬度（lon, lat, height）
    │ Cartesian3.fromDegrees(lon, lat, height)
    ▼
ECEF 笛卡尔 Cartesian3（地心为原点，单位米）
    │ Cartographic.fromCartesian(cartesian)
    ▼
Cartographic（弧度 longitude / latitude，height 米）
    │ Math.toDegrees(cartographic.longitude)
    ▼
可读经纬度（度）
```

```ts
// 经纬度(度) → 笛卡尔(米)
const p = Cesium.Cartesian3.fromDegrees(105.42, 30.18, 0);

// 笛卡尔 → 经纬度(度)
const c = Cesium.Cartographic.fromCartesian(p);
const lon = Cesium.Math.toDegrees(c.longitude);
const lat = Cesium.Math.toDegrees(c.latitude);
```

### 4.3 ENU 局部坐标

Cesium ↔ Three 的核心桥梁：

```ts
// 1. 选一个原点（场区中心）
const origin = Cesium.Cartesian3.fromDegrees(103.9, 31.05, 0);

// 2. ENU → ECEF 的 4x4 矩阵
const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(origin);

// 3. ECEF → ENU（取逆）
const fixedToEnu = Cesium.Matrix4.inverse(enuToFixed, new Cesium.Matrix4());

// 4. Cesium 笛卡尔 → ENU
const local = Cesium.Matrix4.multiplyByPoint(
  fixedToEnu,
  cartesian,
  new Cesium.Cartesian3(),
);
// local.x = 东（east）
// local.y = 北（north）
// local.z = 天（up）

// 5. 映射到 Three（y 向上）
// three.x = local.x     东
// three.y = local.z     天/上
// three.z = -local.y    北 → -Z
```

### 4.4 GCJ-02 偏移

**一句话记忆：数据入库存 WGS84，显示时按底图转换，底图和数据必须同源。**

```ts
import coordtransform from "coordtransform";

// WGS84 → GCJ-02
const [gcjLon, gcjLat] = coordtransform.wgs84togcj02(lon, lat);

// GCJ-02 → WGS84（近似反算，误差约 1-2m）
const [wgsLon, wgsLat] = coordtransform.gcj02towgs84(gcjLon, gcjLat);

// GCJ-02 → BD-09
const [bdLon, bdLat] = coordtransform.gcj02tobd09(gcjLon, gcjLat);

// BD-09 → WGS84（两步：BD09→GCJ02→WGS84）
const [gcj2Lon, gcj2Lat] = coordtransform.bd09togcj02(bdLon, bdLat);
const [wgs2Lon, wgs2Lat] = coordtransform.gcj02towgs84(gcj2Lon, gcj2Lat);
```

### 4.5 距离公式

```ts
// === 简化估算（场区几十公里内足够）===
// 经度差的米数 = 111320 × cos(lat) × Δlon
// 纬度差的米数 = 110540 × Δlat
// 总距离 ≈ √(Δx² + Δy²)

const deltaX = 111320 * Math.cos(lat * Math.PI / 180) * (lon2 - lon1);
const deltaY = 110540 * (lat2 - lat1);
const distance = Math.hypot(deltaX, deltaY);

// === Haversine 公式（球面精确计算）===
const EARTH_RADIUS = 6371008.8;
function haversine(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLon = (b.lon - a.lon) * Math.PI / 180;
  const lat1 = a.lat * Math.PI / 180;
  const lat2 = b.lat * Math.PI / 180;
  const h = Math.sin(dLat/2)**2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon/2)**2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}
```

---

## 第五章 瓦片与底图

### 5.1 Web Mercator 瓦片数学

```ts
// === 经纬度 → 瓦片行列号 ===
function lngLatToTile(lon: number, lat: number, z: number) {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = lat * Math.PI / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return {
    x: Math.max(0, Math.min(n - 1, x)),
    y: Math.max(0, Math.min(n - 1, y)),
    z,
  };
}

// === 瓦片 → 经纬度包围盒 ===
function tileBounds(x: number, y: number, z: number) {
  const n = 2 ** z;
  const halfWorld = 20037508.342789244; // Web Mercator 半宽米
  const world = 2 * halfWorld;
  const west = (x / n) * 360 - 180;
  const east = ((x + 1) / n) * 360 - 180;
  const north = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180 / Math.PI;
  const south = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180 / Math.PI;
  return { west, south, east, north };
}

// === 瓦片金字塔 ===
// z=0：1张覆盖全球
// z=1：2×2 = 4张
// z=18：2^18 × 2^18 ≈ 687 亿张
// 单张 256px，z=18 时每张覆盖约 2.36m × 2.36m（赤道）
```

### 5.2 瓦片服务类型

| 协议 | URL 模板 | Cesium Provider |
|---|---|---|
| XYZ | `{x}/{y}/{z}.png` | UrlTemplateImageryProvider |
| WMTS | `?SERVICE=WMTS&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}` | WebMapTileServiceImageryProvider |
| WMS | `?SERVICE=WMS&BBOX={minX},{minY},{maxX},{maxY}` | WebMapServiceImageryProvider |

```ts
// === OSM（XYZ）===
viewer.imageryLayers.addImageryProvider(
  new Cesium.UrlTemplateImageryProvider({
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    maximumLevel: 19,
    credit: "© OpenStreetMap contributors",
  }),
);

// === Esri World Imagery（XYZ）===
viewer.imageryLayers.addImageryProvider(
  new Cesium.UrlTemplateImageryProvider({
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    maximumLevel: 19,
  }),
);

// === 天地图（WMTS，需 Key）===
viewer.imageryLayers.addImageryProvider(
  new Cesium.WebMapTileServiceImageryProvider({
    url: "https://t{s}.tianditu.gov.cn/DataServer?T=img_w&x={x}&y={y}&l={z}&tk=YOUR_KEY",
    subdomains: ["0", "1", "2", "3", "4", "5", "6", "7"],
    layer: "img_w",
    style: "default",
    tileMatrixSetID: "GoogleMapsCompatible",
    credit: "© 天地图",
  }),
);
```

### 5.3 底图源降级

```ts
interface TileSource {
  id: string;
  name: string;
  priority: number;   // 越小越优先
  latencyMs: number;
  online: boolean;
}

function pickTileSource(
  candidates: TileSource[],
  maxLatencyMs = 3000,
): TileSource | null {
  const available = candidates.filter(
    (c) => c.online && c.latencyMs <= maxLatencyMs,
  );
  if (!available.length) return null;
  available.sort((a, b) => a.priority - b.priority || a.latencyMs - b.latencyMs);
  return available[0];
}

// 主源挂了？降级用备用
const source = pickTileSource([
  { id: "local", name: "本地离线", priority: 1, latencyMs: 0, online: hasOffline },
  { id: "amap", name: "高德主源", priority: 2, latencyMs: 180, online: true },
  { id: "osm", name: "OSM 备用", priority: 3, latencyMs: 400, online: true },
]);
// source === null 时：显示网格底图 + toast 提示
```

### 5.4 合规红线

| 数据源 | 商用 | 备注 |
|---|---|---|
| 高德 XYZ | 需购买授权 | 禁止抓取、缓存；必须保留审图号/版权 |
| OSM 官方 | 有限 | ODbL 许可；轻量使用可；重度用需自托管 |
| Esri World Imagery | 需授权 | Maxar/Earthstar 影像也有版权 |
| 天地图 | 需申请 Key | 国内合规首选 |
| Protomaps (PMTiles) | 低风险 | OSM 数据 + BSD-3 代码；可自托管 |
| OpenFreeMap | 低风险 | 开源托管 OSM 瓦片 |
| Sentinel-2 | 免费 | 需署名 |

---

## 第六章 Cesium + Three 混合渲染

### 6.1 为什么混合？

| Cesium 擅长 | Three 擅长 | 分工 |
|---|---|---|
| 真实经纬度、影像瓦片、地形 | 精细模型、程序化材质、后处理 | Cesium 管地球 |
| 时间轴、3D Tiles | InstancedMesh 十万级实例 | Three 管场景内容 |
| 飞行定位、二三维切换 | CSS2D HTML 标签 | Cesium 管相机 |

**核心原则：Cesium 做地理底座 + 唯一相机源；Three 做局部场景。**

### 6.2 DOM 层叠顺序

```text
舞台容器（fixed 1920×1080，等比缩放）
├─ Cesium canvas    z=1  pointer-events: auto      ← 事件入口
├─ Three canvas     z=2  pointer-events: none      ← 透明背景
├─ CSS2D 标签层      z=3  pointer-events: none      ← Three 内部
└─ HUD 面板          z=5  pointer-events: auto      ← Vue
```

### 6.3 相机同步（最关键！）

**Cesium 是相机主导方，Three 的相机每帧被动同步。**

```ts
const ENU_ORIGIN = Cesium.Cartesian3.fromDegrees(103.9, 31.05, 0);
const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(ENU_ORIGIN);
const fixedToEnu = Cesium.Matrix4.inverse(enuToFixed, new Cesium.Matrix4());

// 每帧同步
function syncThreeFromCesium(): void {
  const cam = viewer.camera;

  // 1. 把 Cesium 相机的 ECEF 位置/方向转到 ENU
  const enuPos = Cesium.Matrix4.multiplyByPoint(
    fixedToEnu, cam.positionWC, new Cesium.Cartesian3(),
  );
  const enuDir = Cesium.Matrix4.multiplyByPointAsVector(
    fixedToEnu, cam.directionWC, new Cesium.Cartesian3(),
  );
  const enuUp = Cesium.Matrix4.multiplyByPointAsVector(
    fixedToEnu, cam.upWC, new Cesium.Cartesian3(),
  );
  const enuRight = Cesium.Matrix4.multiplyByPointAsVector(
    fixedToEnu, cam.rightWC, new Cesium.Cartesian3(),
  );

  // 2. 映射到 Three（x=东, y=上, z=-北）
  threeCamera.position.set(enuPos.x, enuPos.z, -enuPos.y);

  // 用 up/right/direction 直接构造正交基，避免 lookAt 在俯视时 roll 翻转
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(enuRight.x, enuRight.z, -enuRight.y),    // x 轴
    new THREE.Vector3(enuUp.x, enuUp.z, -enuUp.y),             // y 轴
    new THREE.Vector3(enuDir.x, enuDir.z, -enuDir.y).negate(), // z 轴 = -direction
  );
  threeCamera.quaternion.setFromRotationMatrix(m);

  // 3. 同步投影参数
  threeCamera.fov = Cesium.Math.toDegrees(cam.frustum.fov);
  threeCamera.aspect = cam.frustum.aspectRatio;
  threeCamera.near = Math.max(0.1, cam.frustum.near);
  threeCamera.far = Math.min(10000, cam.frustum.far);
  threeCamera.updateProjectionMatrix();
}

// 放到 Cesium 的 preRender 里
viewer.scene.preRender.addEventListener(() => {
  syncThreeFromCesium();
});
```

### 6.4 Three 场景落位

```ts
// Three 世界坐标 ← ENU（以场区中心为原点，米）
// three.x = 东 = (lon - originLon) * 111320 * cos(originLat)
// three.y = 高度（米）
// three.z = 北的反方向 = -(lat - originLat) * 110540

const ORIGIN_LON = 103.9;
const ORIGIN_LAT = 31.05;
const originLatRad = ORIGIN_LAT * Math.PI / 180;

function wgs84ToThree(lon: number, lat: number, height = 0): THREE.Vector3 {
  const x = (lon - ORIGIN_LON) * 111320 * Math.cos(originLatRad);
  const z = -(lat - ORIGIN_LAT) * 110540;
  return new THREE.Vector3(x, height, z);
}
```

### 6.5 Three Canvas 配置

```ts
// Three 必须透明，让 Cesium 的底图透出来
const threeRenderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,           // 关键
  powerPreference: "high-performance",
});
threeRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
threeRenderer.setSize(1920, 1080);
threeRenderer.setClearColor(0x000000, 0); // 透明清除

// 画布叠到 Cesium 上面
threeRenderer.domElement.style.position = "absolute";
threeRenderer.domElement.style.top = "0";
threeRenderer.domElement.style.left = "0";
threeRenderer.domElement.style.pointerEvents = "none"; // 关键！事件统一走 Cesium
```

### 6.6 拾取流程

```text
用户点击 Cesium canvas
  → Cesium 先处理：drillPick 检查 Entity/Primitive
  → 如果没命中 Three 可拾取对象：
      1. clientX/Y → canvas.getBoundingClientRect → 舞台坐标（1920×1080）
      2. 舞台坐标 → NDC（-1~1）
      3. raycaster.setFromCamera(ndc, threeCamera)
      4. intersectObjects(threePickTargets, false)
      5. 取 [0].userData.id 或 instanceId
```

### 6.7 落地红线（必须遵守）

1. **单一相机主导**：Cesium 主导，Three 只被动同步
2. **Three 只渲染局部**：固定 ENU 原点，相机到原点距离设上限（如 40km）
3. **事件只在一层监听**：只在 Cesium canvas 挂交互
4. **每帧一个事实源**：相机状态只写一处
5. **两个 WebGL 上下文**：低配机要有降级预案
6. **渲染顺序**：Cesium preRender → 同步相机 → Three 渲染 → CSS2D 渲染

---

## 第七章 空间分析

### 7.1 点在多边形内（射线法）

```ts
function pointInRing(point: { lon: number; lat: number }, ring: { lon: number; lat: number }[]): boolean {
  if (ring.length < 3) return false;
  let count = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    // 射线：从 point 向 +X 方向
    // a、b 分居射线上下两侧才可能相交
    if ((a.lat > point.lat) !== (b.lat > point.lat)) {
      const xIntersect =
        a.lon + ((point.lat - a.lat) / (b.lat - a.lat)) * (b.lon - a.lon);
      if (xIntersect > point.lon) count++;
    }
  }
  return count % 2 === 1;
}
```

### 7.2 折线长度（球面）

```ts
function measureLineMeters(positions: { lon: number; lat: number }[]): number {
  if (positions.length < 2) return 0;
  let length = 0;
  for (let i = 0; i < positions.length - 1; i++) {
    length += haversine(positions[i], positions[i + 1]);
  }
  return length;
}
```

### 7.3 多边形面积（鞋带公式）

```ts
function measureRingAreaKm2(ring: { lon: number; lat: number }[]): number {
  if (ring.length < 3) return 0;

  // 1. 求平均纬度
  const meanLat = ring.reduce((s, p) => s + p.lat, 0) / ring.length;
  const meanLatRad = meanLat * Math.PI / 180;
  const cosMeanLat = Math.cos(meanLatRad);

  // 2. 投影到局部米制平面
  const x = ring.map((p) => p.lon * 111320 * cosMeanLat);
  const y = ring.map((p) => p.lat * 111320);

  // 3. 鞋带公式
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    sum += x[i] * y[(i + 1) % ring.length] - x[(i + 1) % ring.length] * y[i];
  }

  return Math.abs(sum / 2) / 1_000_000; // 平方米 → 平方公里
}
```

### 7.4 网格空间索引

```ts
interface GridIndex {
  cellSize: number;
  cells: Map<string, SpatialPoint[]>;
}

function createGridIndex(
  points: SpatialPoint[],
  cellSize: number, // 度
): GridIndex {
  if (cellSize <= 0) return { cellSize, cells: new Map() };

  const cells = new Map<string, SpatialPoint[]>();
  for (const p of points) {
    const cx = Math.floor(p.lon / cellSize);
    const cy = Math.floor(p.lat / cellSize);
    const key = `${cx}:${cy}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key)!.push(p);
  }
  return { cellSize, cells };
}

function queryBBox(index: GridIndex, bbox: BBox): SpatialPoint[] {
  const { cellSize, cells } = index;
  if (cellSize <= 0) return [];

  const minCx = Math.floor(bbox.minLon / cellSize);
  const maxCx = Math.floor(bbox.maxLon / cellSize);
  const minCy = Math.floor(bbox.minLat / cellSize);
  const maxCy = Math.floor(bbox.maxLat / cellSize);

  const result: SpatialPoint[] = [];
  const seen = new Set<string>();

  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cy = minCy; cy <= maxCy; cy++) {
      const candidates = cells.get(`${cx}:${cy}`);
      if (!candidates) continue;
      for (const p of candidates) {
        if (pointInBBox(p, bbox) && !seen.has(p.id)) {
          seen.add(p.id);
          result.push(p);
        }
      }
    }
  }
  return result;
}
```

---

## 第八章 性能优化

### 8.1 Cesium 优化清单

| 手段 | 效果 | 注意 |
|---|---|---|
| `requestRenderMode: true` + `scene.requestRender()` | 静止时不渲染，降 GPU | 任何实体/属性变更后要手动 requestRender |
| `resolutionScale` 封顶 1.5 | 4K 屏省 GPU | Cesium 和 Three 各自设 |
| 关 skyBox / sun / moon / fog / atmosphere | 纯暗色模式省不少 | 夜景可保留大气层 |
| Entity 改用 Primitive + GeometryInstance | 万级以上 draw call 合并 | 动态属性需要 PerInstanceColorAppearance |
| PointPrimitiveCollection | 大量点比 Entity.point 轻 | 但不能加 label |
| 3D Tiles maximumScreenSpaceError | 调粗降数据量 | 16 = 默认，32 更粗 |
| 深度测试关闭 (`disableDepthTestDistance: Infinity`) | 远处对象不被地球遮挡 | Billboard 常用 |
| 标签距离阈值 `distanceDisplayCondition` | 拉远自动隐藏 | |

### 8.2 Three 优化清单

| 手段 | 效果 |
|---|---|
| `InstancedMesh` 合批 | 十万级同构物体一次 draw call |
| 静态几何 `static=true` | GPU 端标记不更新 |
| `mesh.frustumCulled = true` | 视椎外自动跳过 |
| 纹理压缩 (BasisUniversal) | 显存省 4~6 倍 |
| DPR 封顶 1.25 | 高 DPI 屏省 GPU |
| `PCFSoftShadowMap` → `PCFShadowMap` | 低端机省 |
| 按需渲染 `controls.change` 置脏 | 静止时不跑 raf |
| `renderer.info.autoReset = false` + 周期性读取 | 调试 draw call/triangle |
| `BackSide` 描边的 Mesh 设 `depthWrite: false` | 不产生多余深度写入 |
| 共用材质 | 不要每 Mesh 一份材质实例 |

### 8.3 混合渲染优化

```text
1. Cesium resolutionScale 1.25 + Three setPixelRatio 1.25
2. Three canvas alpha:true + transparent 背景
3. Three canvas pointer-events:none，事件统一走 Cesium
4. Three 只渲染局部（camera 到原点距离 < 40km 硬限制）
5. CSS2D 标签定期（160ms）筛选 + 优先级 AABB 避让
6. 远距淡出：视距 > 24km 开始关流动纹理，44km 完全关
7. 按需渲染：Cesium requestRenderMode + Three controls.change
8. 低端机降级：Three canvas 直接隐藏（保留 Cesium Entity 方案）
```

### 8.4 性能监控

```ts
// Three 侧：
console.log("draw calls:", renderer.info.render.calls);
console.log("triangles:", renderer.info.render.triangles);
console.log("geometries:", renderer.info.memory.geometries);
console.log("textures:", renderer.info.memory.textures);

// Cesium 侧（加一个 Inspector widget，生产用）：
viewer.scene.debugShowFramesPerSecond = true;
```

---

## 第九章 生命周期与资源管理

### 9.1 谁管谁

| 资源 | 谁负责 | 释放方式 |
|---|---|---|
| Cesium Viewer | Cesium 内部 | `viewer.destroy()` |
| Cesium Entity | EntityCollection | `entities.remove(id)` / `removeAll()` |
| Cesium ImageryLayer | ImageryLayerCollection | `imageryLayers.remove(layer, true)` 第二参数 true = 同时释放 provider |
| Cesium Primitive | PrimitiveCollection | `primitives.remove(prim, true)` |
| Cesium ScreenSpaceEventHandler | 你自己 | `handler.destroy()` |
| Three Geometry | 你自己 | `geometry.dispose()` |
| Three Material | 你自己 | `material.dispose()` |
| Three Texture | 你自己 | `texture.dispose()`（材质 dispose 时不会自动释放关联纹理！）|
| Three Renderer | 你自己 | `renderer.dispose()` + `forceContextLoss()` |
| CSS2D DOM | 你自己 | `label.element.remove()` |
| Raycaster / OrbitControls | 你自己 | `controls.dispose()` |

### 9.2 完整生命周期模板

```ts
// === Setup ===
let viewer: Cesium.Viewer | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: THREE.OrbitControls | null = null;
let labelRenderer: THREE.CSS2DRenderer | null = null;
let resizeObserver: ResizeObserver | null = null;
let rafId = 0;
let handler: Cesium.ScreenSpaceEventHandler | null = null;

async function setup(host: HTMLElement) {
  // 1. Cesium
  viewer = new Cesium.Viewer(host, { /*...*/ });

  // 2. Three
  renderer = new THREE.WebGLRenderer({ alpha: true });
  renderer.domElement.style.pointerEvents = "none";
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10000);
  controls = new THREE.OrbitControls(camera, renderer.domElement);

  // 3. CSS2D
  labelRenderer = new THREE.CSS2DRenderer();
  labelRenderer.domElement.style.pointerEvents = "none";

  // 4. Events
  handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  handler.setInputAction(onLeftClick, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  resizeObserver = new ResizeObserver(onResize);
  resizeObserver.observe(host);
  onResize();

  // 5. 渲染循环（Three 部分）
  const clock = new THREE.Clock();
  function animate() {
    rafId = requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.1);

    syncThreeFromCesium(); // 关键
    controls!.update();
    updateAnimations(dt);

    renderer!.render(scene!, camera!);
    labelRenderer!.render(scene!, camera!);
  }
  animate();

  // 6. Cesium 驱动 Three 渲染（Cesium 主导帧率）
  viewer.scene.preRender.addEventListener(() => {
    syncThreeFromCesium();
  });
}

// === Dispose ===
function dispose() {
  // 停驱动源
  cancelAnimationFrame(rafId);
  resizeObserver?.disconnect();

  // Cesium
  handler?.destroy();
  viewer?.destroy();

  // Three
  controls?.dispose();
  scene?.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach(disposeMaterial);
    else disposeMaterial(mat);
  });
  renderer?.dispose();
  renderer?.forceContextLoss();
  labelRenderer?.domElement?.remove();

  // 清空引用
  viewer = null;
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
  labelRenderer = null;
  handler = null;
  resizeObserver = null;
}

function disposeMaterial(mat?: THREE.Material) {
  if (!mat) return;
  for (const key in mat) {
    const tex = (mat as any)[key];
    if (tex && tex.isTexture) tex.dispose();
  }
  mat.dispose();
}
```

---

## 第十章 常见问题速查

### Q1: Entity 改了属性但画面没变？

**A**: 不能直接 `entity.point.pixelSize = 16`，要用 `new Cesium.ConstantProperty(16)` 包装。Entity 属性系统基于 Property 模式，直接赋值绕过了变更追踪。

### Q2: 按需渲染下实体改了画面不刷新？

**A**: `requestRenderMode: true` 时任何数据变更后都要手动 `viewer.scene.requestRender()`。

### Q3: 为什么 Cesium 底图上直接放 WGS84 井位会偏？

**A**: 高德/腾讯底图是 GCJ-02（火星坐标），和 WGS84 有 300-700m 非线性偏移。数据入库统一 WGS84，显示前用 `coordtransform.wgs84togcj02` 转换，底图和覆盖物必须同源。

### Q4: Cesium + Three 渲染时 Three 画面漂移？

**A**: 相机同步时，**Three 必须被动跟随 Cesium**，不能自己维护相机位姿。每帧在 Cesium 的 preRender 回调里，把 Cesium 相机的 ECEF 位姿转成 ENU，再映射到 Three。

### Q5: Three 画了 BackSide 描边但看不到？

**A**: 默认深度写入开启，BackSide Mesh 写了深度后原 Mesh 被挡。设 `material.depthWrite = false`，并调整 `renderOrder` 让描边在原 Mesh 之后渲染。

### Q6: 剖切时想看到剖面实心色带？

**A**: `clippingPlanes` 只是片元级裁剪（不画某一侧），几何本身没被切开，所以剖面是空壳。要看到实心剖面，有两种路：
- 重建几何（把深度截断到剖切位置）
- 用背面补面 / 模板缓冲 / 自定义 Shader 封口

### Q7: InstancedMesh 怎么改单个实例颜色？

**A**: `mesh.setColorAt(instanceId, new THREE.Color(...))` 然后 `mesh.instanceColor.needsUpdate = true`。不要改 `mesh.material.color`，那会影响全部实例。

### Q8: Cesium hardcode ion Token 能不能上线？

**绝对不能**。Cesium ion 资源（World Terrain 等）不属于 Apache-2.0，Token 提交到 Git 等于泄露。用环境变量 `.env`，只在前端用（不要放后端）。

### Q9: 混合渲染时事件怎么处理？

**A**: 只在 Cesium canvas 上挂 `ScreenSpaceEventHandler`。Three canvas 设 `pointer-events: none`，CSS2D 标签层也设 `pointer-events: none`。Three 需要拾取时，把 Cesium 画布上的点击坐标换算成 Three 的 NDC，用 Raycaster。

### Q10: Vue 的 `ref` 包 Three 对象行吗？

**绝对不行**。Vue 的 `ref` 会用 Proxy 包一层，而 Three 内部大量使用 `===` 比较和访问私有字段，被代理后会出现极难排查的异常。用模块级 `let` 变量存 Three 运行时对象。

---

## 附录 A: 关键 API 速查

### CesiumJS 常用 API

| 场景 | API |
|---|---|
| 初始化 Viewer | `new Cesium.Viewer(container, options)` |
| 加 Entity | `viewer.entities.add(entityConfig)` |
| 加底图 | `viewer.imageryLayers.addImageryProvider(provider)` |
| 加 3D Tiles | `Cesium.Cesium3DTileset.fromUrl(url)` |
| 拾取实体 | `viewer.scene.pick(windowPos)` |
| 拾取椭球面 | `viewer.camera.pickEllipsoid(windowPos, ellipsoid)` |
| 深度拾取 | `viewer.scene.pickPosition(windowPos)` |
| 穿透拾取 | `viewer.scene.drillPick(windowPos, limit)` |
| 飞到对象 | `viewer.flyTo(target, options)` |
| 飞到包围球 | `viewer.camera.flyToBoundingSphere(sphere)` |
| 屏幕坐标→笛卡尔 | `Cesium.SceneTransforms.windowToWorldCoordinates(scene, cartesian)` |
| 笛卡尔→屏幕坐标 | 同上（反向） |
| 事件处理 | `new Cesium.ScreenSpaceEventHandler(canvas)` |
| 按需渲染 | `viewer.scene.requestRender()` |
| 销毁 | `viewer.destroy()` |

### Three.js 常用 API

| 场景 | API |
|---|---|
| 渲染器 | `new THREE.WebGLRenderer({ antialias, alpha })` |
| 场景 | `new THREE.Scene()` |
| 相机 | `new THREE.PerspectiveCamera(fov, aspect, near, far)` |
| 轨道控制 | `new OrbitControls(camera, domElement)` |
| 射线拾取 | `new THREE.Raycaster()` + `.intersectObjects()` |
| 实例化 | `new THREE.InstancedMesh(geo, mat, count)` |
| 局部裁剪 | `material.clippingPlanes = [new THREE.Plane(...)]` |
| CSS2D 标签 | `CSS2DRenderer` + `CSS2DObject` |
| 纹理 | `new THREE.TextureLoader().load(url)` |
| 数据纹理 | `new THREE.DataTexture(data, w, h, format)` |
| 飞行插值 | `Vector3.lerpVectors(from, to, t)` |
| 资源释放 | `geometry.dispose()` / `material.dispose()` / `texture.dispose()` |

---

## 第十一章 Cesium 材质系统（Fabric）

> Cesium 的材质系统叫 Fabric，是一种声明式的材质描述（JSON/对象），底层自动编译成 GLSL。
> Entity 和 Primitive 都用 Fabric 材质，区别是 Entity 用 `Cesium.Color` 等高层类型，Primitive 用 Fabric 直接描述。

### 11.1 Entity 材质 vs Fabric 直接材质

```ts
// === Entity 侧：高层类型，自动转 Fabric ===
entity.polygon.material = Cesium.Color.fromCssColorString("rgba(0,229,160,0.3)");

// === Primitive 侧：直接用 Fabric ===
primitives.add(new Cesium.Primitive({
  geometryInstances: [...],
  appearance: new Cesium.EllipsoidSurfaceAppearance({
    material: Cesium.Material.fromType("Image", {
      image: "path/to/texture.jpg",
      repeat: new Cesium.Cartesian2(4, 4),
    }),
  }),
}));
```

### 11.2 内置材质类型速查

| 类型 | 用途 | 核心属性 |
|---|---|---|
| `Color` | 纯色填充 | `color` (Cartesian3/Cartesian4) |
| `Image` | 单张图片纹理 | `image`, `repeat` |
| `Grid` | 网格线（扫描常用） | `color`, `cellSize`, `glowColor` |
| `Stripe` | 条纹渐变 | `horizontal`, `evenColor`, `oddColor`, `repeatCount` |
| `Checkerboard` | 棋盘格 | `lightColor`, `darkColor`, `repeat` |
| `Dot` | 点阵 | `lightColor`, `darkColor`, `dotRadius` |
| `PolylineArrow` | 管线箭头方向 | 内部自动，polyline 用 |
| `PolylineGlow` | 管线发光 | `glowPower`, `taperPower` |
| `PolylineDash` | 管线虚线 | `dashLength`, `pattern` |
| `EllipsoidFade` | 球体由中心向外渐隐（扫描圈） | `thickness` |
| `DiffuseMap` | 漫反射贴图 | `image` |
| `NormalMap` | 法线贴图（凹凸感） | `image`, `strength` |
| `SpecularMap` | 高光贴图 | `image`, `specularMap`, `alpha` |

### 11.3 常用材质示例

```ts
// === 网格材质（场区扫描网格）===
const gridMat = new Cesium.GridMaterialProperty({
  cells: 8,                              // 一个轴上的分割数
  color: Cesium.Color.fromCssColorString("#00e5a0"),
  glowColor: Cesium.Color.fromCssColorString("#00e5a066"),
  glowPower: 0.25,
  tileWidth: 1000,                       // 网格覆盖宽度（米）
  tileHeight: 1000,
});

new Cesium.Entity({
  polygon: {
    hierarchy: ringHierarchy,
    material: gridMat,
    outline: false,
  },
});

// === 管线发光 ===
new Cesium.Entity({
  polyline: {
    positions: Cesium.Cartesian3.fromDegreesArray([...]),
    width: 5,
    material: new Cesium.PolylineGlowMaterialProperty({
      glowPower: 0.25,           // 发光宽度（0~1 之间）
      color: Cesium.Color.fromCssColorString("#ff6b35"),
    }),
  },
});

// === 管线虚线 ===
new Cesium.Entity({
  polyline: {
    positions: [...],
    width: 3,
    material: new Cesium.PolylineDashMaterialProperty({
      color: Cesium.Color.RED,
      dashLength: 16,
      // pattern: 0xFF00FF00, // 自定义 dash 模式（32 位）
    }),
  },
});

// === 球/椭球渐隐（扫描波）===
// 这种材质从中心向外逐渐变透明，做成球壳 = 扫描圈
const fadeEntity = viewer.entities.add({
  position: Cesium.Cartesian3.fromDegrees(103.9, 31.05, 0),
  ellipsoid: {
    radii: new Cesium.Cartesian3(500, 500, 500),
    material: new Cesium.EllipsoidFadeMaterialProperty({
      color: Cesium.Color.fromCssColorString("#00e5a0"),
      thickness: 1.0,             // 从中心到边缘的衰减强度
    }),
    outline: false,
  },
});
// 扫描动画：用 SampledProperty 插值 radii
const radii = new Cesium.SampledProperty(Cesium.Cartesian3);
for (let r = 100; r <= 5000; r += 100) {
  radii.addSample(
    Cesium.JulianDate.fromIso8601(`2026-01-01T00:00:0${r/100}.000Z`),
    new Cesium.Cartesian3(r, r, r),
  );
}
fadeEntity.ellipsoid!.radii = radii;
```

### 11.4 自定义 Fabric 材质

Fabric 是一个 JSON 描述系统，可以组合多个 source（纹理、数学函数、噪声等）。

```ts
// 自定义材质：组合噪声 + Image 做岩石纹理
const customFabric = {
  uniforms: {
    u_time: 0.0,
    u_noiseScale: 80.0,
    u_baseColor: new Cesium.Cartesian4(0.2, 0.3, 0.5, 1.0),
  },
  sources: {
    noise: `
      float noise(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p *= 2.0;
          a *= 0.5;
        }
        return v;
      }
    `,
  },
  fragmentShader: `
    void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
      vec2 uv = fsInput.attributes.texCoord_0 * u_noiseScale;
      float n = fbm(uv + vec2(u_time * 0.01, 0.0));
      material.diffuse = u_baseColor.rgb * (0.6 + 0.4 * n);
      material.alpha = u_baseColor.a;
    }
  `,
};

// 应用到 Primitive Appearance
const mat = new Cesium.Material({
  fabric: customFabric,
  translucent: true,
});

primitives.add(new Cesium.Primitive({
  geometryInstances: instances,
  appearance: new Cesium.EllipsoidSurfaceAppearance({
    material: mat,
    translucent: true,
  }),
}));

// 动画更新 uniform
viewer.clock.onTick.addEventListener((clock) => {
  mat.uniforms.u_time = clock.currentTime.secondsOfDay;
});
```

---

## 第十二章 Cesium CustomShader & 高级着色

> Cesium 1.95+ 引入的 CustomShader 是新一代着色 API，专门用于 3D Tiles 和 Model，
> 直接写 `fragmentMain` / `vertexMain` 覆盖或扩展默认着色。

### 12.1 CustomShader vs Fabric

| 对比 | CustomShader | Fabric |
|---|---|---|
| 目标 | Model / Cesium3DTileset 专用 | 所有 Primitive / Entity |
| 粒度 | 可改写每个片元/顶点 | 声明式组合 source |
| 元数据访问 | 直接读 3D Tiles metadata | 不支持 |
| 3D Tiles 分类/高亮 | 原生支持 | 不支持 |
| 复杂度 | 较高（需懂 GLSL） | 较低（JSON + 内建函数） |

### 12.2 3D Tiles 分类着色

```ts
// 按 3D Tiles 元数据字段（如 classification）改颜色
const customShader = new Cesium.CustomShader({
  // 元数据字段声明
  uniforms: {
    u_time: {
      type: Cesium.UniformType.FLOAT,
      value: 0.0,
    },
    u_highlightId: {
      type: Cesium.UniformType.FLOAT,
      value: -1.0,
    },
  },

  // 片段着色器（控制最终颜色）
  fragmentShaderText: `
    void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
      // 读 3D Tiles 元数据属性（名称在 tileset metadata 里定义）
      float cls = fsInput.metadata.Classification;
      float id = fsInput.metadata.FeatureId;

      // 高亮判断
      if (id == u_highlightId) {
        material.emissive = vec3(1.0, 0.85, 0.2);
        material.emissiveStrength = 0.8;
      }

      // 分类着色
      if (cls == 1.0) {
        material.diffuse = vec3(0.30, 0.55, 0.20); // 植被绿
      } else if (cls == 2.0) {
        material.diffuse = vec3(0.55, 0.40, 0.25); // 土壤棕
      } else if (cls == 3.0) {
        material.diffuse = vec3(0.60, 0.60, 0.65); // 建筑灰
      }

      // 扫描效果：从井口向外扩散的波
      float dist = length(fsInput.attributes.positionWC.xz);
      float wave = sin(dist * 0.01 - u_time * 2.0);
      if (wave > 0.5) {
        material.emissive = vec3(0.0, 1.0, 0.7);
        material.emissiveStrength = 0.3 * (wave - 0.5) * 2.0;
      }
    }
  `,

  // 顶点着色器（可选，控制位置/法线/切线）
  // vertexShaderText: `
  //   void vertexMain(VertexInput vsInput, inout czm_modelVertexOutput vsOutput) {
  //     // 顶点沿法线上浮（突出显示）
  //     vec3 n = vsInput.attributes.normalEC;
  //     vsOutput.positionEC += vec4(n * 0.0, 0.0);
  //   }
  // `,
});

// 应用到 3D Tileset
const tileset = await Cesium.Cesium3DTileset.fromUrl(url);
tileset.customShader = customShader;
viewer.scene.primitives.add(tileset);

// 每帧更新 uniform
viewer.clock.onTick.addEventListener((clock) => {
  customShader.setUniform("u_time", clock.currentTime.secondsOfDay);
});
```

### 12.3 CustomShader 访问指南

```glsl
// === FragmentInput 可用属性 ===
fsInput.attributes.positionWC      // 世界坐标
fsInput.attributes.positionEC      // 眼坐标
fsInput.attributes.normalEC        // 眼空间法线
fsInput.attributes.texCoord_0       // 第一组 UV
fsInput.attributes.color_0          // 顶点色
fsInput.metadata.XXX                // 3D Tiles 元数据（类型自动推导）

// === czm_modelMaterial 输出 ===
material.diffuse      // 漫反射颜色
material.emissive     // 发光色
material.emissiveStrength  // 发光强度
material.specular     // 高光色
material.shininess    // 光泽度
material.alpha        // 透明度

// === 内置 uniform ===
czm_view                          // 视图矩阵
czm_projection                    // 投影矩阵
czm_model                         // 模型矩阵
czm_viewport                      // 视口
czm_frameNumber                   // 当前帧号
czm_sunDirectionWC                // 太阳方向
```

### 12.4 PostProcessStage（后期处理）

Cesium 自带一些后期处理能力，可以叠加扫光、发光、调色等效果：

```ts
// === Bloom（泛光）===
// Cesium 1.104+ 原生支持
viewer.scene.postProcessStages.bloom.enabled = true;
viewer.scene.postProcessStages.bloom.uniforms.intensity = 0.8;
viewer.scene.postProcessStages.bloom.uniforms.threshold = 0.5;
viewer.scene.postProcessStages.bloom.uniforms.softThreshold = 0.2;

// === 自定义 PostProcessStage ===
const scanStage = viewer.scene.postProcessStages.add(
  new Cesium.PostProcessStage({
    name: "horizontal-scan",
    fragmentShader: `
      uniform sampler2D colorTexture;
      varying vec2 v_textureCoordinates;
      uniform float u_scanY;

      void main() {
        vec4 color = texture2D(colorTexture, v_textureCoordinates);
        float dist = abs(v_textureCoordinates.y - u_scanY);
        if (dist < 0.02) {
          color.rgb += vec3(0.0, 1.0, 0.7) * (1.0 - dist / 0.02);
        }
        gl_FragColor = color;
      }
    `,
    uniforms: {
      u_scanY: () => (performance.now() / 1000 % 2) / 2, // 0~1 循环
    },
  }),
);

// === 深度缓冲操作（Cesium + Three 融合的核心）===
// 把 Cesium 的深度缓冲导出给 Three 用
// 用 PostProcessStage 的 forceDepthTextureOutput
```

---

## 第十三章 Three.js ShaderMaterial & 后期处理

### 13.1 ShaderMaterial 基础

ShaderMaterial 是 Three.js 最自由的材质，直接写 GLSL。

```ts
const material = new THREE.ShaderMaterial({
  // === 自定义 uniforms ===
  uniforms: {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(0xff6b35) },
    uMap: { value: texture },
    uProgress: { value: 0 },
  },

  // === 顶点着色器 ===
  vertexShader: `
    // Three.js 内置属性：position, normal, uv
    // 内置 uniforms：modelMatrix, viewMatrix, projectionMatrix, modelViewMatrix
    // 内置 varying：通常自己声明

    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vWorldPos;

    void main() {
      vUv = uv;
      vNormal = normalize(normalMatrix * normal);
      vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;

      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,

  // === 片段着色器 ===
  fragmentShader: `
    precision mediump float;

    uniform float uTime;
    uniform vec3 uColor;
    uniform sampler2D uMap;
    uniform float uProgress;

    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vWorldPos;

    void main() {
      // 基础光照（定向光）
      vec3 lightDir = normalize(vec3(0.5, 1.0, 0.3));
      float diff = max(dot(vNormal, lightDir), 0.0);
      vec3 ambient = vec3(0.1);
      vec3 diffuse = uColor * diff;

      // 扫描波效果
      float dist = length(vWorldPos.xz);
      float wave = sin(dist * 0.02 - uTime * 2.0);
      float glow = smoothstep(0.3, 1.0, wave);

      vec3 color = ambient + diffuse + uColor * glow * 0.5;

      gl_FragColor = vec4(color, 1.0);
    }
  `,

  // === 配置 ===
  side: THREE.DoubleSide,
  transparent: true,
  depthWrite: false,
});
```

### 13.2 Three.js 内置 uniforms 和 attributes

| 名称 | 类型 | 说明 |
|---|---|---|
| `position` | attribute vec3 | 顶点位置（自动注入） |
| `normal` | attribute vec3 | 顶点法线（自动注入） |
| `uv` | attribute vec2 | 第一组 UV |
| `uv2` | attribute vec2 | 第二组 UV（Lightmap） |
| `color` | attribute vec3 | 顶点色（如果 geometry 有 setAttribute('color')） |
| `modelMatrix` | uniform mat4 | 模型矩阵 |
| `viewMatrix` | uniform mat4 | 视图矩阵 |
| `projectionMatrix` | uniform mat4 | 投影矩阵 |
| `modelViewMatrix` | uniform mat4 | 模型视图矩阵 |
| `normalMatrix` | uniform mat3 | 法线矩阵（= transpose(inverse(modelViewMatrix)) 的上 3×3） |
| `positionWorld` | varying vec3 | 世界坐标（r155+ 自动输出） |
| `cameraPosition` | uniform vec3 | 相机世界坐标（r155+ 自动注入） |

### 13.3 后期处理（EffectComposer）

```ts
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";

// === 1. 创建 EffectComposer ===
const composer = new THREE.EffectComposer(renderer);
composer.setSize(host.clientWidth, host.clientHeight);

// === 2. 基础渲染 Pass ===
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

// === 3. Bloom（泛光，让亮处发光溢出）===
const bloom = new UnrealBloomPass(
  new THREE.Vector2(host.clientWidth, host.clientHeight),
  1.2,   // strength 强度
  0.6,   // radius 半径
  0.8,   // threshold 阈值（多亮才开始泛光）
);
composer.addPass(bloom);

// === 4. 自定义扫描 Pass ===
const scanShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    precision mediump float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      float scanY = fract(uTime * 0.2);
      float dist = abs(vUv.y - scanY);
      if (dist < 0.015) {
        color.rgb += vec3(0.0, 1.0, 0.7) * smoothstep(0.015, 0.0, dist);
      }
      gl_FragColor = color;
    }
  `,
};
const scanPass = new ShaderPass(scanShader);
composer.addPass(scanPass);

// === 5. SMAA（抗锯齿，WebGL1 必加）===
const smaa = new SMAAPass(host.clientWidth, host.clientHeight);
smaa.enabled = true; // 可选开关
composer.addPass(smaa);

// === 渲染循环里用 composer.render() 代替 renderer.render() ===
function animate() {
  rafId = requestAnimationFrame(animate);
  scanPass.uniforms.uTime.value = performance.now() / 1000;
  controls.update();
  composer.render();   // 不是 renderer.render()！
}

// === resize ===
function onResize() {
  composer.setSize(host.clientWidth, host.clientHeight);
}

// === 清理 ===
composer.dispose();
```

**后期处理 Pass 列表（r161 自带）：**
- RenderPass（基础渲染）
- UnrealBloomPass（泛光）
- ShaderPass（自定义）
- SMAAPass / TAARenderPass（抗锯齿）
- FilmPass（电影滤镜）
- NoisePass（噪点）
- VignettePass（暗角）
- GlitchPass（故障特效）
- DOFPass（景深）
- PixelationPass（像素化）

### 13.4 给几何体加自定义属性（Attribute）

```ts
// 给顶点加一个 float 属性，Shader 里读
const geometry = new THREE.BoxGeometry(10, 10, 10, 50, 50, 50);
const count = geometry.attributes.position.count;

// 自定义属性：顶点到中心的距离
const distances = new Float32Array(count);
const center = new THREE.Vector3();
const pos = new THREE.Vector3();

for (let i = 0; i < count; i++) {
  pos.fromBufferAttribute(geometry.attributes.position, i);
  distances[i] = pos.length();
}

geometry.setAttribute("aDistance", new THREE.BufferAttribute(distances, 1));

// Shader 里读
const mat = new THREE.ShaderMaterial({
  vertexShader: `
    attribute float aDistance;
    varying float vDistance;
    void main() {
      vDistance = aDistance;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    varying float vDistance;
    void main() {
      float t = vDistance / 8.66; // 归一化
      gl_FragColor = vec4(mix(vec3(0.1, 0.2, 0.6), vec3(0.8, 0.2, 0.1), t), 1.0);
    }
  `,
});
```

---

## 第十四章 Cesium Model & 时间系统

### 14.1 Model（glTF/GLB）加载

```ts
// === Entity 方式（最简单）===
const entity = viewer.entities.add({
  name: "站库模型",
  position: Cesium.Cartesian3.fromDegrees(103.9, 31.05, 0),
  model: {
    uri: "/models/tank.glb",
    scale: 1.0,
    minimumPixelSize: 64,
    maximumScale: 20000,
    heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
    // 颜色覆盖
    color: Cesium.Color.fromCssColorString("#00e5a0"),
    colorBlendMode: Cesium.ColorBlendMode.MIX,
    colorBlendAmount: 0.3, // 混合度 0~1
    // 轮廓
    outline: true,
    outlineColor: Cesium.Color.BLACK,
    // 动效
    incrementallyLoadTextures: true,
    runAnimations: true,
  },
});

// 位置/朝向可以用时间插值
entity.orientation = new Cesium.VelocityOrientationProperty(entity.position);

// === Model.fromGltfAsync（Primitive 级别）===
const model = await Cesium.Model.fromGltfAsync({
  url: "/models/pipeline.glb",
  modelMatrix: Cesium.Transforms.eastNorthUpToFixedFrame(
    Cesium.Cartesian3.fromDegrees(103.9, 31.05, 10),
  ),
  scale: 1.5,
  allowPicking: true,   // 开启后每个节点可被 pick
  customShader: customShader, // 可以用 CustomShader 着色
});

viewer.scene.primitives.add(model);
await viewer.zoomTo(model);

// === 拾取具体节点 ===
const picked = viewer.scene.pick(windowPos);
if (picked && picked.primitive === model) {
  const node = model.getNode(picked.name); // 按 glTF node name 找
  node.show = false; // 隐藏该节点
}
```

### 14.2 glTF 动画播放

```ts
// Entity 的 model 自动播放所有动画
// 要精确控制用 ModelAnimationCollection
const model = await Cesium.Model.fromGltfAsync({ url: ... });

// 列出所有可用动画
for (const anim of model.animationIds) {
  console.log(anim); // 如 "standalone_animation", "Armature"
}

// 播放指定动画
const anim = model.activeAnimations.add({
  name: "pump_rotate",
  loop: Cesium.ModelAnimationLoop.REPEAT,
  // multiplier: 1.0,  // 速度倍率
  // reverse: false,
  // offset: 0.0,      // 起始时间偏移（秒）
  // duration: 2.0,    // 播放时长（秒）
});

// 停止
model.activeAnimations.remove(anim);

// Entity 方式（时间轴驱动）
const entity = viewer.entities.add({
  model: {
    uri: "/models/compressor.glb",
    runAnimations: true,
  },
});
// 自动用 viewer.clock 驱动所有动画
```

### 14.3 JulianDate（Cesium 时间核心）

Cesium 内部用 JulianDate，不用 JS 的 Date。

```ts
// === 创建 ===
const now = Cesium.JulianDate.now();
const fromIso = Cesium.JulianDate.fromIso8601("2026-06-15T10:30:00.000Z");
const fromDate = Cesium.JulianDate.fromDate(new Date("2026-06-15"));
const fromComponents = Cesium.JulianDate.fromComponents({
  year: 2026,
  month: 6,
  day: 15,
  hour: 10,
  minute: 30,
  second: 0,
});

// === 运算 ===
const later = Cesium.JulianDate.addSeconds(now, 3600, new Cesium.JulianDate());
const diffSec = Cesium.JulianDate.secondsDifference(later, now);
const isBefore = Cesium.JulianDate.lessThan(now, later);

// === 转换回 JS Date ===
const jsDate = Cesium.JulianDate.toDate(now);

// === JulianDate 内部结构 ===
// dayNumber（JD 整数部分，从公元前 4714 年算起）
// secondsOfDay（当天秒数，0~86400）
// 用两个 double 保证高精度（毫秒级精度到几个世纪）
```

### 14.4 Property 时间插值系统

Property 是 Cesium 的核心——Entity 的每个属性都是 Property，可以随时间变化。

```ts
// === ConstantProperty（不变）===
const prop = new Cesium.ConstantProperty("hello");

// === SampledProperty（离散采样，自动插值）===
const sampled = new Cesium.SampledProperty(Cesium.Cartesian3);
sampled.addSample(
  Cesium.JulianDate.fromIso8601("2026-01-01T00:00:00Z"),
  Cesium.Cartesian3.fromDegrees(103.9, 31.05, 500),
);
sampled.addSample(
  Cesium.JulianDate.fromIso8601("2026-01-01T01:00:00Z"),
  Cesium.Cartesian3.fromDegrees(104.0, 31.10, 800),
);
// viewer.clock 推进时，Entity.position 自动插值
entity.position = sampled;

// === TimeDynamicPointCloud（动态点云）===
// 或者 VelocityOrientationProperty（根据 position 自动算朝向）
entity.orientation = new Cesium.VelocityOrientationProperty(entity.position);

// === 插值类型 ===
SampledProperty 支持：
// Cesium.HermitePolynomialApproximation（默认，平滑）
// Cesium.LinearApproximation（线性）
// Cesium.LagrangePolynomialApproximation（拉格朗日）
const sampled = new Cesium.SampledProperty(Cesium.Cartesian3, {
  interpolation: Cesium.HermitePolynomialApproximation,
  interpolationDegree: 3,
});
```

### 14.5 Clock（时钟）

```ts
// viewer 自带 Clock
viewer.clock.startTime = Cesium.JulianDate.fromIso8601("2026-01-01T00:00:00Z");
viewer.clock.stopTime = Cesium.JulianDate.fromIso8601("2026-01-02T00:00:00Z");
viewer.clock.currentTime = Cesium.JulianDate.fromIso8601("2026-01-01T12:00:00Z");
viewer.clock.clockRange = Cesium.ClockRange.CLAMPED;  // 到点停止
// Cesium.ClockRange.LOOP_STOP   // 循环
// Cesium.ClockRange.UNBOUNDED   // 无限

viewer.clock.multiplier = 1.0;    // 速度倍率（可 >1 快进）
viewer.clock.shouldAnimate = true; // 是否自动推进

// 监听时间变化
viewer.clock.onTick.addEventListener((clock) => {
  const time = Cesium.JulianDate.toDate(clock.currentTime);
  updateHUD(time);
});

// === 与 Cesium 绑定渲染循环 ===
// shouldAnimate: false 时必须手动调用 clock.tick() + scene.requestRender()
// 或设置 scene.requestRenderMode: false + shouldAnimate: true 让 Cesium 自动循环
```

---

## 第十五章 Three.js WebGPU 支持

### 15.1 新渲染器

Three.js r152+ 引入了 `WebGPURenderer`，r160+ 成为稳定替代。

```ts
// === 导入方式 ===
// r160+：three/webgpu 独立入口
import * as THREE from "three/webgpu";

// 或者：three 主入口 + WebGPURenderer
import { WebGPURenderer } from "three/webgpu";

// === 初始化 ===
const renderer = new THREE.WebGPURenderer({
  antialias: true,
  powerPreference: "high-performance",
});

// ⚠️ 必须 await init()！
await renderer.init();

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
renderer.setSize(host.clientWidth, host.clientHeight);
host.appendChild(renderer.domElement);

// === 渲染循环 ===
// WebGPURenderer 推荐用 setAnimationLoop
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

// === 降级方案（浏览器不支持 WebGPU）===
if (!renderer.isWebGPUSupported) {
  // 回退到 WebGLRenderer
  const webglRenderer = new THREE.WebGLRenderer({ antialias: true });
  webglRenderer.setSize(host.clientWidth, host.clientHeight);
  host.appendChild(webglRenderer.domElement);
}
```

### 15.2 WebGPU vs WebGL 关键差异

| 对比 | WebGLRenderer | WebGPURenderer |
|---|---|---|
| 初始化 | 同步 | 必须 `await renderer.init()` |
| 渲染循环 | `requestAnimationFrame` 手动 | 推荐 `renderer.setAnimationLoop()` |
| 光照 | 内置 MeshStandardMaterial | 内置，但 API 正在稳定化 |
| 后处理 | EffectComposer | 新的 EffectComposer 也支持 |
| GLSL | GLSL ES 1.0/3.0 | 自动转 WGSL（写 GLSL 代码通用） |
| 性能 | 好 | 更强（多线程 + 现代 GPU 特性） |
| 兼容性 | 所有浏览器 | Chrome 113+/Edge 113+/Safari 16.4+ |
| 混合渲染 | 和 Cesium 双上下文 | 同左 |

### 15.3 什么时候用 WebGPU？

```text
✅ 适合：
   - 万级以上 Mesh / 十万级顶点
   - 复杂后期处理链（Bloom + DOF + SSAO）
   - 需要 GPU 计算（粒子系统、模拟）
   - 现代浏览器为主的内部项目

❌ 暂时别用：
   - 要兼容老浏览器的公网项目
   - 和 Cesium 混合渲染（双 WebGPU 上下文限制多）
   - Three.js 生态还没完全适配（部分 examples/jsm 还没迁）
```

### 15.4 渐进式迁移建议

```text
阶段 1（现在）：继续用 WebGLRenderer，写好 ShaderMaterial 代码
阶段 2（r165+）：同一套 Shader 代码 WebGPU 下自动转译
阶段 3（条件允许）：把渲染器换成 WebGPURenderer，保留 WebGL 降级
阶段 4（Three.js 生态成熟）：探索 Compute Shader（GPU 粒子/模拟）
```

---

## 附录 C: 参考资源汇总

### C.1 CesiumJS 官方资源

| 资源 | 说明 | 地址 |
|---|---|---|
| **API 文档** | 自动生成的 JSDoc，最权威 | https://cesium.com/learn/cesiumjs/ref-doc/ |
| **官方博客** | 新功能介绍、技术原理 | https://cesium.com/blog/ |
| **官方示例** | Sandbox 在线 Demo 代码 | https://sandbox.cesium.com/ |
| **Cesium ion** | 在线资源（地形/影像/3D Tiles）| https://ion.cesium.com/ |
| **GitHub** | 源码 | https://github.com/CesiumGS/cesium |
| **Discord** | 社区交流 | https://discord.gg/7duuu9S |
| **GeoNode 教程** | 新手入门系列 | https://cesium.com/learn/ |

### C.2 Three.js 官方资源

| 资源 | 说明 | 地址 |
|---|---|---|
| **API 文档** | 权威 API 参考 | https://threejs.org/docs/ |
| **官方示例** | 几百个可运行的在线 Demo | https://threejs.org/examples/ |
| **GitHub** | 源码 | https://github.com/mrdoob/three.js |
| **Discord** | 社区 | https://discord.gg/threejs |
| **r161 发布日志** | 查看最新变化 | https://github.com/mrdoob/three.js/releases |

### C.3 中文社区资源

| 资源 | 说明 | 地址 |
|---|---|---|
| **Mars3D 开发者中心** | Cesium 深度封装 + 400+ 中文示例 | http://mars3d.cn/docs/ |
| **山海鲸博客系列** | Cesium + Three 深度缓冲区整合 | https://www.shanhaibi.com/ 搜 GIS 融合之路 |
| **SegmentFault Cesium 专栏** | 原理性文章 | https://segmentfault.com/t/cesiumjs |
| **掘金 Cesium 标签** | 实战教程 | https://juejin.cn/tag/Cesium |
| **掘金 Three.js 标签** | 实战教程 | https://juejin.cn/tag/Three.js |
| **Cesium 中文文档（社区翻译）** | API 中文译版 | https://postor.github.io/cesium-doc-translate/ |

### C.4 英文高质量博客/文章

| 资源 | 说明 | 地址 |
|---|---|---|
| **Cesium + Three 集成（官方博客）** | 混合渲染经典教程 | https://cesium.com/blog/2017/10/23/integrating-cesium-with-threejs |
| **Three.js Design Patterns** | 设计模式与最佳实践 | https://www.mysimulator.uk/content/references/threejs-patterns.html |
| **LearnOpenGL** | WebGL/GLSL 基础（必读）| https://learnopengl.com/ |
| **WebGL Fundamentals** | WebGL 入门 | https://webglfundamentals.org/ |
| **ShaderToy** | 着色器灵感库 | https://www.shadertoy.com/ |
| **The Book of Shaders** | GLSL 交互式教程 | https://thebookofshaders.com/ |

### C.5 3D Tiles / glTF 规范

| 资源 | 说明 | 地址 |
|---|---|---|
| **3D Tiles 规范** | OGC 标准 | https://docs.ogc.org/cs/23-000r2/23-000r2.html |
| **glTF 2.0 规范** | Khronos 标准 | https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html |
| **glTF Validator** | 在线校验工具 | https://gltf.report/ |
| **Draco 压缩** | 几何压缩 | https://github.com/google/draco |
| **KTX2 纹理压缩** | 纹理压缩标准 | https://registry.khronos.org/KTX/specs/2.0/ktxspec.v2.html |

### C.6 WebGL / WebGPU 规范

| 资源 | 说明 | 地址 |
|---|---|---|
| **WebGL 1.0 规范** | Khronos | https://registry.khronos.org/webgl/specs/1.0/ |
| **WebGL 2.0 规范** | Khronos | https://registry.khronos.org/webgl/specs/latest/2.0/ |
| **WebGPU 规范** | W3C | https://www.w3.org/TR/webgpu/ |
| **GLSL ES 3.00 快速参考** | WebGL2 着色器 | https://registry.khronos.org/OpenGL/specs/es/3.0/GLSL_ES_Specification_3.00.pdf |
| **MDN WebGL 参考** | 中文可读 | https://developer.mozilla.org/zh-CN/docs/Web/API/WebGL_API |

### C.7 竞品参考（学习其设计）

| 产品 | 类型 | 值得学什么 | 地址 |
|---|---|---|---|
| **Mapbox GL JS** | 矢量瓦片引擎 | 样式系统、交互、性能 | https://docs.mapbox.com/mapbox-gl-js/ |
| **Deck.gl** | WebGL 数据可视化 | Layer 抽象、大数据渲染 | https://deck.gl/ |
| **Twin.js** | Cesium 封装 | TypeScript SDK 架构 | https://twinny.dev/ |
| **SuperMap iClient3D** | 国产三维 GIS | 功能覆盖 | http://iclient.supermap.io/ |
| **MapGIS Client** | 国产三维 GIS | 地形处理 | https://www.mapgis.com/ |
| **Blender glTF 导出** | DCC 工具 | 模型制作管线 | https://docs.blender.org/manual/en/latest/addons/io_scene_gltf2/ |

### C.8 工具链

| 工具 | 说明 | 地址 |
|---|---|---|
| **glTF Viewer (Don McCurdy)** | 在线预览/对比 glTF | https://gltf-viewer.donmccurdy.com/ |
| **KTX-Software** | KTX2 压缩工具 | https://github.com/KhronosGroup/KTX-Software |
| **Basis Universal** | 纹理压缩（BasisU）| https://github.com/BinomialLLC/basis_universal |
| **npx serve** | 本地静态服务器 | `npx serve .` |
| **DevTools Rendering** | Chrome 渲染面板 | DevTools → More Tools → Rendering |

### C.9 视频频道

| 频道 | 内容 | 备注 |
|---|---|---|
| **Cesium on YouTube** | Cesium 官方演示 | https://youtube.com/@cesiumjs |
| **Three.js Journey (Bruno Simon)** | Three.js 系统课程 | 付费但质量高 |
| **SimonDev (Simon Holshouser)** | Three.js / WebGL 教程 | 免费 |
| **Low Level Learning** | WebGPU 教程 | 入门 WebGPU 首选 |
| **Inigo Quilez** | Shader 艺术（ShaderToy 作者）| GLSL 灵感 |

---

## 附录 B: 推荐学习路线

```text
GisLearn（纯 Three + Cesium 基础，9 节）
  ├─ L01-L08：渲染闭环 → 坐标对齐 → 井轨迹 → 地层建模 → 剖切 → 标注 → 造价 → 工程化
  └─ L09：Cesium × Three 相机同步
         ↓
GisCapstone（综合实战，6 阶段）
  ├─ 阶段 1：坐标系 (CRS)
  ├─ 阶段 2：瓦片数学 (Tiles)
  ├─ 阶段 3：数据集 (Dataset)
  ├─ 阶段 4：空间分析 (Spatial)
  ├─ 阶段 5：性能与工程化
  └─ 阶段 6：综合应用
         ↓
本技术手册（API 速查 + 最佳实践 + 坑点集合）
```

---

*文档结束 · 持续更新中*
