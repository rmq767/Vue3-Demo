# GisLearn 课程笔记：从 Three 渲染闭环到造价联动

> 用途：把 `src/views/GisLearn` 八节课的学习目标、已实现思路、关键代码、踩坑点和待完成解法沉淀成资产。
> 复习方法：先看每课的「一句话」和「验收」，再顺着「实现步骤」回忆，最后对照「关键代码」默写。
> 源码位置：`src/views/GisLearn/L01.vue ~ L08.vue`，公共样式 `src/views/GisLearn/shared/lesson.scss`。
> 路由：`/GisLearn/L01` ~ `/GisLearn/L08`（按 `src/views` 目录自动生成）。

---

## 0. 总览

八节课是一条递进链：**能画 → 能定位 → 能表达井 → 能表达地层 → 能剖切 → 能交互 → 能接业务 → 能扛性能**。

| 课 | 路由 | 主题 | 核心能力 | 代码状态 |
|:--|:--|:--|:--|:--|
| L01 | `/GisLearn/L01` | 渲染闭环 + 拾取 | renderer/scene/camera/raf、Raycaster、选中态、相机飞行、资源释放 | 已实现 |
| L02 | `/GisLearn/L02` | 坐标与底图对齐 | Cesium 落点、pickEllipsoid、WGS84/GCJ-02 偏移、requestRenderMode | 已实现 |
| L03 | `/GisLearn/L03` | 井轨迹 | 测斜积分、CatmullRom + TubeGeometry、TVD/水平位移 | 已实现 |
| L04 | `/GisLearn/L04` | 地层体建模 | 顶底网格、四壁闭合、法线、相邻层共用分界面 | 已实现 |
| L05 | `/GisLearn/L05` | 剖切与封口 | clippingPlanes 与重建几何的差异 | 已实现（已修复泄漏/重复编译） |
| L06 | `/GisLearn/L06` | 标注与相机 | 悬停、双击飞行、标注降噪、Esc | 已实现（已修复悬停/清理等问题） |
| L07 | `/GisLearn/L07` | 造价语义联动 | 分带积分、ECharts 深度—成本剖面、选中联动 | 已实现（已修复图表方向/资源释放） |
| L08 | `/GisLearn/L08` | 工程化与性能 | InstancedMesh、按需渲染、draw call 观测 | 已实现（已修复居中/FPS/释放） |
| L09 | `/GisLearn/L09` | 双引擎视角同步 | Cesium × Three 相机矩阵同步、两种主导模式 | 已实现（双引擎同步验证通过） |

> 说明：L02–L08 的实现都已补全；L05–L08 的检查与修复记录分别见 6.3、7.3、8.3、9.3，且全部通过 `vue-tsc` 类型检查与浏览器实测（见第 14 章）。
> L09 已实现：双画布、HUD、模式切换、清理，以及 `buildFrame / syncThreeFromCesium / syncCesiumFromThree` 三个核心函数（见第 13 章）。
> 本文第 6–9 章给出 L05–L08 的实现思路与参考解法，便于快速复现。

---

## 1. 所有 Three 课共用的骨架

八节课里 L01/L03/L04/L05/L06/L07/L08 都是同一套生命周期，只是内容不同。把这套骨架背下来，写任何 Three 页面都不会乱。

### 1.1 初始化顺序不能乱

```
renderer → scene → camera → controls → (CSS2DRenderer) → 场景内容 → 事件 → 渲染循环
```

原因：

- `OrbitControls` 需要 `camera` 和 `renderer.domElement` 已存在；
- `CSS2DRenderer` 需要宿主尺寸确定；
- 场景内容构建依赖 `scene`，事件绑定依赖 `renderer`；
- `animate()` 依赖以上全部就绪。

### 1.2 两类变量的存放原则

| 类型 | 存放方式 | 例子 |
|:--|:--|:--|
| 要驱动界面文字/样式的数据 | `ref` / `computed` | `selectedId`、`cameraDistance`、指标卡数值 |
| Three 运行时对象 | 普通模块级变量（`let`，初值 `null`） | `renderer`、`scene`、`camera`、`controls`、`rafId` |

**不要**把 `scene / camera / renderer` 放进 `ref`：`ref` 会用 Proxy 包一层，而 Three 内部大量用 `===` 和私有字段，被代理后会出现极难排查的异常；而且它们本来也不需要触发视图更新。

### 1.3 resize 四步

```ts
const width = host.clientWidth || 1;
const height = host.clientHeight || 1;
camera.aspect = width / height;
camera.updateProjectionMatrix(); // 不加这句新 aspect 不生效
renderer.setSize(width, height);
labelRenderer?.setSize(width, height); // 有 CSS2D 时必须同步
```

用 `ResizeObserver` 监听容器，而不是 `window.onresize`：容器被布局挤压时也能感知。

### 1.4 卸载清理顺序

```
停驱动源（raf / ResizeObserver / 事件监听）
→ 停 controls
→ 移除 CSS2D 的 DOM
→ traverse 场景释放 geometry / material
→ renderer.dispose()
→ 移除 canvas / label DOM
→ 引用置 null
```

**先停源再拆对象**：否则清理过程中还可能有回调进来引用已销毁对象。

```ts
function dispose(): void {
  cancelAnimationFrame(rafId);
  rafId = 0;
  resizeObserver?.disconnect();
  resizeObserver = null;

  const canvas = renderer?.domElement;
  canvas?.removeEventListener("pointerdown", onPointerDown);
  canvas?.removeEventListener("pointerup", onPointerUp);
  canvas?.removeEventListener("dblclick", onDoubleClick);

  controls?.dispose();
  controls = null;

  wellLabels.forEach((label) => label.element.remove());
  wellLabels.clear();
  wellMeshes.clear();
  pickTargets.length = 0;

  // 鸭子类型判断，能覆盖 Mesh/Line/Points 等所有带 geometry/material 的对象
  scene?.traverse((child) => {
    const object = child as THREE.Mesh;
    object.geometry?.dispose();
    const material = object.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });

  renderer?.dispose();
  canvas?.remove();
  labelRenderer?.domElement?.remove();
}
```

### 1.5 CSS2D 标注的两个固定坑

1. `labelRenderer.domElement.style.pointerEvents = "none"`：这层覆盖在 canvas 上，如果可交互会挡住鼠标，导致射线拾取完全失效。
2. 标注 DOM 是 `document.createElement` 出来的，**不受 `<style scoped>` 管辖**。所以两套样式都写成全局样式并加前缀（`l01-label` / `lesson-label`），否则选中态样式不生效。

### 1.6 屏幕像素 → 射线的固定管线

```
像素坐标 → getBoundingClientRect 求相对偏移 → NDC(-1~1，y 取反)
→ raycaster.setFromCamera(ndc, camera) → intersectObjects(候选列表, false)
→ 取 [0]（最近命中）→ 读 userData 里的业务 id
```

```ts
const rect = canvas.getBoundingClientRect();
const ndc = new THREE.Vector2(
  ((event.clientX - rect.left) / rect.width) * 2 - 1,
  -((event.clientY - rect.top) / rect.height) * 2 + 1,
);
raycaster.setFromCamera(ndc, camera);
const hit = raycaster.intersectObjects(pickTargets, false)[0];
```

---

## 2. L01 · 井位巡检：渲染闭环 + 拾取

> 一句话：在一个 DOM 容器里挂 WebGL 画布，画 3 个井位；单击选中（射线拾取），双击缓动飞过去，卸载时清理干净。

### 2.1 学什么

1. **渲染闭环**：`renderer`（画）+ `scene`（存）+ `camera`（看）+ `requestAnimationFrame`（每帧重复），四件套缺一白屏。
2. **拾取**：2D 像素坐标如何变成 3D 射线，命中后如何拿业务 id。
3. **选中态同步**：`selectedId` 是唯一事实来源，数据驱动 3D 材质和 CSS2D 样式。
4. **相机飞行**：OrbitControls 下必须同时插值 `camera.position` 和 `controls.target`。
5. **生命周期**：GPU 资源不归 GC 管，必须手动 `dispose()`。

### 2.2 已实现思路

**场景内容**：3 个井位 = 1 个圆柱 Mesh（可拾取）+ 1 个 CSS2D 标注。两者都按井 id 存进 `Map`，后续只改状态、不重建对象。

**数据结构**：

```ts
interface WellPoint {
  id: string;
  name: string;
  position: THREE.Vector3; // y = 0 表示地面
}

const WELLS: WellPoint[] = [
  { id: "W-01", name: "CX-1", position: new THREE.Vector3(0, 0, 0) },
  { id: "W-02", name: "CX-2", position: new THREE.Vector3(120, 0, -80) },
  { id: "W-03", name: "CX-3", position: new THREE.Vector3(-90, 0, 60) },
];
```

**圆柱位置取几何中心**：`CylinderGeometry` 以中心为原点，所以 Mesh 的 `y = 高度/2`；相机聚焦点也取柱体中心，否则镜头会对着柱子顶端或地面。

```ts
mesh.position.set(well.position.x, WELL_HEIGHT / 2, well.position.z);
mesh.userData.wellId = well.id; // 射线命中后反查业务 id
```

**单击 vs 拖拽**：`pointerdown` 记录起点和时刻，`pointerup` 时判断：

```ts
const moved = Math.hypot(event.clientX - downX, event.clientY - downY);
if (moved > 6 || performance.now() - downAt > 600) return; // 拖拽/长按，不算单击
selectWell(pickWell(event)?.id ?? null); // 未命中 = 点空白 = 取消选中
```

**选中态：一处数据，两处视图**：

```ts
function selectWell(id: string | null): void {
  selectedId.value = id;

  wellMeshes.forEach((mesh, wellId) => {
    const material = mesh.material as THREE.MeshStandardMaterial;
    const active = wellId === id;
    material.color.copy(active ? WELL_ACTIVE_COLOR : WELL_BASE_COLOR);
    material.emissive.copy(active ? WELL_ACTIVE_COLOR : WELL_BASE_COLOR);
    material.emissiveIntensity = active ? 0.45 : 0;
  });

  wellLabels.forEach((label, wellId) => {
    label.element.classList.toggle("is-active", wellId === id);
  });
}
```

要点：

- 遍历**全部**井位统一刷状态，而不是只修「上一个 + 当前」，避免残留高亮；
- 原地改材质属性，不要每次 `new Material`（旧材质不会自动回收）。

**相机飞行**：OrbitControls 把相机表示成围绕 `target` 的球坐标，每帧 `update()` 会重新让相机看向 `target`。所以只改 `camera.position` 不改 `target`，画面会像没动。正确做法：

```ts
// 计算终点：保留当前水平朝向，固定 38° 俯角、260 距离
const flat = camera.position.clone().sub(controls.target);
flat.y = 0;
if (flat.lengthSq() < 1e-6) flat.set(1, 0, 1); // 正上方退化保护

const elevation = THREE.MathUtils.degToRad(38);
const distance = 260;
const offset = flat
  .multiplyScalar(Math.cos(elevation) * distance)
  .setY(Math.sin(elevation) * distance);

flight = {
  fromPos: camera.position.clone(),
  toPos: focus.clone().add(offset),
  fromTarget: controls.target.clone(),
  toTarget: focus,
  startedAt: performance.now(),
  duration: 760,
};
```

逐帧推进（放在 `animate` 里）：

```ts
const raw = Math.min((performance.now() - flight.startedAt) / flight.duration, 1);
const t = 1 - Math.pow(1 - raw, 3); // easeOutCubic：起步快、收尾稳
camera.position.lerpVectors(flight.fromPos, flight.toPos, t);
controls.target.lerpVectors(flight.fromTarget, flight.toTarget, t);
if (raw >= 1) flight = null;
```

**为什么用 `lerpVectors(from, to, t)` 而不是 `from.lerp(to, t)`**：`lerp` 会原地修改 `from`，下一帧基于被改过的起点再插值，结果是指数逼近、永远到不了终点。`lerpVectors` 每帧都从固定起点算，帧率无关、结果确定。

**用户接管时中断飞行**：`pointerdown` 里如果 `flight` 存在就置 `null`，否则 OrbitControls 和飞行逻辑会同时改相机互相打架。

**渲染循环固定顺序**：

```ts
function animate(): void {
  rafId = requestAnimationFrame(animate); // 先续帧，某帧抛错也能继续
  if (!renderer || !scene || !camera) return;

  // 1. 推进飞行
  // 2. controls.update()：处理阻尼，并让相机对准 target
  // 3. renderer.render(scene, camera)
  // 4. labelRenderer.render(scene, camera) —— 与 3D 用同一帧相机矩阵
}
```

### 2.3 验收点

- 拖拽旋转不误触发选中（位移 6px + 时长 600ms 双阈值）；
- 点空白取消选中；
- 双击平滑飞行，拖拽可打断；
- resize 不变形；卸载后无 raf / 事件 / observer / GPU 资源残留。

---

## 3. L02 · 坐标与底图对齐（Cesium）

> 一句话：把井位按经纬度落到地球上，点击任意位置反算经纬度，并直观看到 WGS84 与 GCJ-02 的偏移。

### 3.1 学什么

1. `viewer.entities` 用 `Cartesian3.fromDegrees(lon, lat, height)` 落点。
2. **拾取坐标**用 `camera.pickEllipsoid`，它和「有没有点中实体」无关；**拾取实体**才用 `scene.pick`。
3. 高德底图是 **GCJ-02**，WGS84 坐标直接叠上去会偏移几百米。
4. `requestRenderMode: true` 下数据改了必须 `scene.requestRender()` 手动请求一帧。
5. 卸载时 `destroy()` viewer 与 handler。
6. **坐标转换链**：经纬度（度）↔ 笛卡尔（ECEF，米）↔ 屏幕像素，以及三维局部坐标与经纬度的换算。
7. **加密坐标的区别**：WGS84 / CGCS2000 / GCJ-02 / BD-09 各自是谁、差多少、什么时候转。

### 3.2 坐标系全家福：经纬度、笛卡尔、墨卡托到底谁是谁

先用一句话分清三件容易混的东西：

- **经纬度**是「门牌号」：说明在球面的哪个位置，单位是度（°）。
- **笛卡尔 `Cartesian3`** 是「地心坐标尺」：以地心为原点，用 x/y/z 三个米数描述空间位置，Cesium 内部计算全靠它。
- **墨卡托 / 瓦片**是「把地球剥下来摊平」：地图服务商先把球面投影成平面，再切成一块块图片；瓦片 URL 里的 `x/y/z` 既不是经纬度也不是米，而是「第几列、第几行、第几级」的编号。

| 名称 | 形态 / 单位 | 谁在用 | 关键 API / 说明 |
|:--|:--|:--|:--|
| WGS84 经纬度（EPSG:4326） | 经度、纬度，度 | GPS、北斗原始数据、Cesium 业务数据 | `Cesium.Cartesian3.fromDegrees(lon, lat, height)` |
| CGCS2000（EPSG:4490） | 经纬度，度 | 国内测绘、天地图 | 与 WGS84 差异厘米级，展示时可当作同一套 |
| Web 墨卡托（EPSG:3857） | 平面坐标，米 | 高德/腾讯/OSM/Google 的底图切片 | Leaflet 内部用它显示，但接受 4326 数据 |
| ECEF 笛卡尔（`Cartesian3`） | x/y/z，米，地心为原点 | Cesium 场景内部 | `Cartographic.fromCartesian`、`fromDegrees` |
| 局部三维坐标（ENU） | 东/北/天，米 | Three.js 场景 | 需要一个经纬度原点 + 旋转，见下文 |
| 屏幕坐标 / NDC | 像素 / -1~1 | 鼠标交互、拾取 | `pickEllipsoid`、`SceneTransforms`、`Raycaster` |

**Cesium 里最常用的一条转换链**：

```
业务数据：经度 lon、纬度 lat（度，WGS84）
        │ Cesium.Cartesian3.fromDegrees(lon, lat, height)
        ▼
笛卡尔 Cartesian3（ECEF，地心为原点，单位米）
        │ Cesium.Cartographic.fromCartesian(cartesian)
        ▼
Cartographic（longitude / latitude 是弧度，height 是米）
        │ Cesium.Math.toDegrees(...)
        ▼
可读经纬度（度）
```

对应代码：

```ts
// 经纬度(度) → 笛卡尔(米)
const p = Cesium.Cartesian3.fromDegrees(105.42, 30.18, 0);

// 笛卡尔(米) → 经纬度(弧度) → 经纬度(度)
const c = Cesium.Cartographic.fromCartesian(p);
const lon = Cesium.Math.toDegrees(c.longitude);
const lat = Cesium.Math.toDegrees(c.latitude);
const height = c.height; // 椭球高，米

// 也可以直接由"度"造 Cartographic（内部仍是弧度）
const c2 = Cesium.Cartographic.fromDegrees(105.42, 30.18, 0);
```

**屏幕像素与三维坐标互转**（做 HUD、标注、点击定位时用）：

```ts
// 屏幕像素 → 椭球面笛卡尔（点到天空时返回 undefined）
const cartesian = viewer.camera.pickEllipsoid(
  event.position,
  viewer.scene.globe.ellipsoid,
);

// 三维点 → 屏幕像素（用同一帧相机矩阵投影）
const windowPos = Cesium.SceneTransforms.worldToWindowCoordinates(
  viewer.scene,
  cartesian,
);
```

> 注意区分：`camera.pickEllipsoid` 只和椭球面求交，**与有没有点中实体无关**；
> `scene.pick` 返回的是被点中的实体/图元；`scene.pickPosition` 则依赖深度缓冲，能拿到地形/3D Tiles 表面的点，拿不到时返回 `undefined`。

**Three.js 的局部坐标怎么回到地球**：Three 场景通常用「米」为单位的局部坐标（L01 的 y 向上、L03 的 y 向下为负）。它本身不知道自己在哪，必须锚一个经纬度原点，再用 ENU（东-北-天）坐标系旋转：

```ts
// 选一个原点：区块中心
const origin = Cesium.Cartesian3.fromDegrees(105.42, 30.18, 0);

// ENU → ECEF 的 4x4 矩阵
const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(origin);

// ECEF → ENU：取逆矩阵再乘点
const fixedToEnu = Cesium.Matrix4.inverse(enuToFixed, new Cesium.Matrix4());
const local = Cesium.Matrix4.multiplyByPoint(
  fixedToEnu,
  cartesian,
  new Cesium.Cartesian3(),
);
// local.x = 东，local.y = 北，local.z = 天
```

映射到 Three（y 轴向上）时通常取：

```
three.x = local.x   （东）
three.y = local.z   （天 / 向上）
three.z = -local.y  （北 → 屏幕里通常是 -z）
```

**一句话记忆**：业务数据存经纬度，Cesium 算笛卡尔，交互转屏幕像素；Three 用局部米制坐标，必须「锚定原点 + 统一轴向」才能和地理坐标对上。三维地层、井轨迹之所以能和地图对齐，靠的就是这一步。

### 3.3 WGS84 / CGCS2000 / GCJ-02 / BD-09：到底差在哪

再打个比方：

- **WGS84**：国际通用的一把尺子，GPS 原始输出就是它。
- **CGCS2000**：中国自己的国家大地坐标系，但刻度和 WGS84 几乎一模一样（差厘米级）。
- **GCJ-02**：国内地图为了合规，在 WGS84 上做了一次**非线性平移**，俗称「火星坐标」。
- **BD-09**：百度在 GCJ-02 的基础上又加了一次偏移。

| 坐标系 | 别称 | 谁在用 | 与 WGS84 的关系 | 典型偏移 |
|:--|:--|:--|:--|:--|
| WGS84 | 国际标准 | GPS、北斗原始、Google Earth | 基准 | 0 |
| CGCS2000 | 国家大地坐标系 | 国内测绘、天地图 | 厘米级差异，可视为相同 | 约 0 |
| GCJ-02 | 火星坐标、国测局坐标 | 高德、腾讯、Google 中国 | 非线性偏移，随位置变化 | 数百米（约 300~700 m） |
| BD-09 | 百度坐标 | 百度地图 | 在 GCJ-02 上再偏一次 | 在 GCJ-02 基础上再偏几百米 |

**偏移长什么样**：

```
WGS84 真实位置 ●
              ╲  偏移方向、距离随经纬度变化
               ╲ （不是固定往东/往西平移）
                ● GCJ-02 显示位置
```

必须记住的 5 件事：

1. **GCJ-02 不是安全意义上的「加密」**，而是坐标加偏（混淆）。叫「加密坐标」只是习惯说法，不要往密码学上理解。
2. **偏移量不是固定值**：不同城市、不同经纬度，偏移的方向和距离都不同，所以不能用「统一加几百米」来修正，必须用转换函数。
3. **WGS84 与 CGCS2000 不要互转**：两者差异在厘米级，展示尺度上完全看不出，反复转换只会引入误差。
4. **GCJ-02 的反向转换是近似的**：WGS84→GCJ-02 有明确公式；GCJ-02→WGS84 没有精确闭式解，常用实现是近似反算（误差约 1~2 m，展示足够）或迭代逼近。
5. **底图和覆盖物必须同源**：这是 L02 想让你亲眼看到的结论。

**转换代码**（项目里用的 `coordtransform`）：

```ts
import coordtransform from "coordtransform";

// WGS84 → GCJ-02
const [gcjLon, gcjLat] = coordtransform.wgs84togcj02(lon, lat);

// GCJ-02 → WGS84（近似反算）
const [wgsLon, wgsLat] = coordtransform.gcj02towgs84(gcjLon, gcjLat);

// GCJ-02 → BD-09
const [bdLon, bdLat] = coordtransform.gcj02tobd09(gcjLon, gcjLat);
```

**底图与数据的搭配规则**：

| 底图 | 坐标系 | 覆盖物怎么处理 |
|:--|:--|:--|
| 天地图 / Esri 卫星 | CGCS2000 / WGS84 | 直接用 WGS84 经纬度，不需要偏转 |
| 高德 / 腾讯 | GCJ-02 | 显示前 WGS84→GCJ-02；点击读数后 GCJ-02→WGS84 再入库 |
| 百度 | BD-09 | WGS84→GCJ-02→BD-09（或直接用 `wgs84tobd09`） |

其余实践建议：

- **入库统一用 WGS84 或 CGCS2000**，只在「展示层」按底图转换；用户点击拾取的坐标，先转回 WGS84 再保存。
- **不要混用底图**：今天用高德、明天换 Esri，覆盖物会整体跳几百米，这不是数据错了，而是坐标系没统一。
- **距离/面积在同一个坐标系里算**：混算会得到「看起来差不多、其实偏了几百米」的结果。
- **不要反复转来转去**：近似逆变换每转一次都会累积一点误差。

**L02 代码里的对应**：它把同一口井分别用 WGS84 和 GCJ-02 落两个点，再用一条线连起来、把距离写进标签，目的就是让你**直观看到偏移**。这是教学演示；生产环境不会同时画两个点，而是按底图选定一套坐标。

### 3.4 已实现思路

**Viewer 配置**（关掉所有默认控件，按需渲染）：

```ts
viewer = new Cesium.Viewer(host, {
  baseLayer: false,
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
  requestRenderMode: true,
  maximumRenderTimeChange: Infinity,
});
```

**高德卫星底图**：

```ts
viewer.imageryLayers.addImageryProvider(
  new Cesium.UrlTemplateImageryProvider({
    url: "https://webst02.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}",
    maximumLevel: 18,
  }),
);
```

**井位落点**：`Entity` 用 `point + label`，标签 `verticalOrigin` 用 `BOTTOM`，再用 `pixelOffset` 往上抬，避免压住点。

```ts
new Cesium.Entity({
  id: well.id,
  name: well.name,
  position: Cesium.Cartesian3.fromDegrees(well.lon, well.lat, 0),
  point: { pixelSize: 10, color: /* 绿色 */ },
  label: {
    text: well.name,
    verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
    pixelOffset: new Cesium.Cartesian2(0, -14),
  },
});
```

> `EntityCollection.add` 一次只接收一个 Entity，数组要逐个 `add`。

**单击读取经纬度**：

```ts
const cartesian = viewer.camera.pickEllipsoid(
  event.position,
  viewer.scene.globe.ellipsoid,
);
if (!cartesian) return; // 点到天空，忽略
const cartographic = Cesium.Cartographic.fromCartesian(cartesian);
const lon = Cesium.Math.toDegrees(cartographic.longitude);
const lat = Cesium.Math.toDegrees(cartographic.latitude);
```

**再拾取实体并高亮**：先全部复位，再点亮当前，避免出现多个红点；属性更新必须包成 `ConstantProperty`。

```ts
const picked = viewer.scene.pick(event.position)?.id as Cesium.Entity | undefined;
if (!picked || picked === offsetEntity.value) return;

viewer.entities.values.forEach((entity) => {
  if (entity === offsetEntity.value) return;
  if (entity.point) entity.point.color = new Cesium.ConstantProperty(WELL_POINT_COLOR);
  if (entity.label) entity.label.fillColor = new Cesium.ConstantProperty(WELL_LABEL_COLOR);
});

picked.point!.color = new Cesium.ConstantProperty(ACTIVE_COLOR);
picked.label!.fillColor = new Cesium.ConstantProperty(ACTIVE_COLOR);
```

**GCJ-02 偏移对比**：单例实体，挂载时创建、后续只改 `show / position / text`：

```ts
const [gcjLon, gcjLat] = coordtransform.wgs84togcj02(well.lon, well.lat);
const wgs84 = Cesium.Cartesian3.fromDegrees(well.lon, well.lat, LINE_LIFT);
const gcj = Cesium.Cartesian3.fromDegrees(gcjLon, gcjLat, LINE_LIFT);
const distance = Cesium.Cartesian3.distance(wgs84, gcj); // 直接写进标签
```

细节：

- 连线抬高 5 m（`LINE_LIFT`），否则折线贴地和椭球面深度冲突，会时隐时现；
- `arcType: Cesium.ArcType.NONE`，两点直连，不做大地线细分；
- **不要用 `clampToGround`**：贴地折线异步建几何，配合按需渲染首帧常没准备好，会闪烁；
- 标签用深色底 + 白字（`showBackground`），否则纯白小字压在卫星影像上看不清。

**按需渲染**：任何 `entities` 变更后调用 `viewer.scene.requestRender()`，否则画面不更新。

### 3.5 验收点

- 点不漂移（井位坐标与底图同源）；
- 点击读数正确（椭球面反算，不依赖是否命中实体）；
- 开关能明显看出 GCJ-02 偏移（几百米）；
- 能说清「经纬度 → Cartesian3 → Cartographic」每一步的单位和 API；
- 能解释为什么高德底图上直接放 WGS84 井位会偏，以及生产环境该怎么处理；
- 卸载销毁 viewer/handler，无控制台报错。

---

## 4. L03 · 井轨迹：测斜数据 → 三维管线

> 一句话：从井口出发，沿井斜/方位一小步一小步积分出三维坐标，再用曲线 + 管子画出来。

### 4.1 学什么

1. 测斜数据 `MD / INC / AZI` 的含义：在某测深处，井眼朝哪个方向。
2. 积分公式：`dTVD = cos(inc)·dMD`，`dS = sin(inc)·dMD`，再按方位角拆到 x/z。
3. `CatmullRomCurve3` 让折线变平滑，`TubeGeometry` 把曲线扫成井眼。
4. 用井底坐标算 TVD 与水平位移。
5. 卸载释放几何与材质。

### 4.2 已实现思路

**数据**（示意，测点间角度线性变化）：

```ts
const SURVEY = [
  { md: 0,    inc: 0,  azi: 30 },
  { md: 600,  inc: 0,  azi: 30 },
  { md: 1400, inc: 0,  azi: 30 },
  { md: 1900, inc: 45, azi: 30 },
  { md: 2250, inc: 45, azi: 30 },
  { md: 2600, inc: 45, azi: 30 },
];
```

**任意测深插值出角度**（找到所在区间，线性插值，度转弧度）：

```ts
const sampleAt = (md: number) => {
  let i = 0;
  while (i < SURVEY.length - 2 && md > SURVEY[i + 1].md) i += 1;
  const prev = SURVEY[i];
  const next = SURVEY[i + 1];
  const t = THREE.MathUtils.clamp((md - prev.md) / (next.md - prev.md), 0, 1);
  return {
    inc: THREE.MathUtils.degToRad(prev.inc + (next.inc - prev.inc) * t),
    azi: THREE.MathUtils.degToRad(prev.azi + (next.azi - prev.azi) * t),
  };
};
```

**按 20 m 步长积分**：

```ts
const points: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
let md = 0;

while (md < endMd) {
  const nextMd = Math.min(md + STEP, endMd);
  const dMd = nextMd - md;

  // 用区间中点角，比端点角更接近真实积分
  const { inc, azi } = sampleAt((md + nextMd) / 2);

  const dTvd = Math.cos(inc) * dMd;   // 这一小步贡献的垂深
  const dHoriz = Math.sin(inc) * dMd; // 这一小步贡献的水平位移
  const last = points[points.length - 1];

  points.push(
    new THREE.Vector3(
      last.x + dHoriz * Math.cos(azi),
      last.y - dTvd, // 场景里 y 向下为负
      last.z + dHoriz * Math.sin(azi),
    ),
  );

  md = nextMd;
}
```

**成管**：

```ts
const curve = new THREE.CatmullRomCurve3(points);
const geometry = new THREE.TubeGeometry(
  curve,
  300, // 沿井眼细分：越大越顺滑
  10,  // 井眼半径（m）
  16,  // 截面圆边数：至少 3，否则截面塌成一条线
  false, // 井眼不是闭合环
);
```

**指标**：

```ts
const bottom = points[points.length - 1];
tvd.value = Math.abs(bottom.y);                 // 井口到井底的垂直距离
lateral.value = Math.hypot(bottom.x, bottom.z); // x-z 平面合位移
pointCount.value = points.length;
```

### 4.3 验收点

- 轨迹从井口 `(0,0,0)` 起、到井底止；
- TVD ≈ 2345 m、水平位移 ≈ 681 m（±5%）；
- 拖拽旋转时管线不闪；
- 反复进出页面显存不涨（`traverse` 释放了 geometry/material）。

---

## 5. L04 · 地层体建模：顶底网格 + 四壁闭合

> 一句话：用「顶界函数 + 底界函数」生成上下两张网格，再把四周用侧壁缝起来，得到一个闭合的地层块体。

### 5.1 学什么

1. `BufferGeometry` 手工装配：`position` 数组 + `index` 索引。
2. 顶点布局：**顶面 N 个 + 底面 N 个**，编号一一对应。
3. 三角形绕序决定法线方向，绕反了会发黑。
4. 侧壁就是「剖面」，层与层的颜色差就是层界线。
5. **相邻两层必须共用同一个分界面函数**（上层底界 = 下层顶界），否则会穿插。

### 5.2 已实现思路

**统一构造函数**：所有层共用一个 `depthAt`，保证层间不穿插。

```ts
// 缓褶皱 + 东倾
function depthAt(base: number, x: number, z: number): number {
  return base + 70 * Math.sin(x / 420) * Math.cos(z / 360) - x * 0.02;
}

// 每层只是传入不同的 top / bottom 基准深度
buildLayerGeometry(
  (x, z) => depthAt(layer.top, x, z),
  (x, z) => depthAt(layer.bottom, x, z),
);
```

**顶点：顶面在前 N 个，底面在后 N 个**：

```ts
const N = (SEG_X + 1) * (SEG_Z + 1);
const position = new Float32Array(2 * N * 3);

for (let j = 0; j <= SEG_Z; j++) {
  for (let i = 0; i <= SEG_X; i++) {
    const x = (i / SEG_X) * EXTENT_X - halfX;
    const z = (j / SEG_Z) * EXTENT_Z - halfZ;
    const k = i + j * (SEG_X + 1);

    // 顶面：y = -顶界埋深（场景 y 向下为负）
    position[k * 3] = x;
    position[k * 3 + 1] = -topAt(x, z);
    position[k * 3 + 2] = z;

    // 底面：编号 = k + N
    const kb = k + N;
    position[kb * 3] = x;
    position[kb * 3 + 1] = -bottomAt(x, z);
    position[kb * 3 + 2] = z;
  }
}
```

**顶/底面的三角形索引**：

```ts
for (let j = 0; j < SEG_Z; j++) {
  for (let i = 0; i < SEG_X; i++) {
    const a = i + j * (SEG_X + 1);
    const b = a + 1;
    const d = a + (SEG_X + 1);
    const c = d + 1;

    index.push(a, c, b, a, d, c);          // 顶面：法线朝 +y
    index.push(N + a, N + b, N + c, N + a, N + c, N + d); // 底面：法线朝 -y
  }
}
```

绕序验证：顶面三角形 `(a, c, b)` 的两条边叉乘得到 `+y`；底面反向得到 `-y`。

**侧壁：沿边界走一圈，把上下两圈顶点缝成四边形**：

```ts
const loop: number[] = [];
for (let i = 0; i <= SEG_X; i++) loop.push(i);                          // 上边：左→右
for (let j = 1; j <= SEG_Z; j++) loop.push(j * (SEG_X + 1) + SEG_X);    // 右边：上→下
for (let i = SEG_X - 1; i >= 0; i--) loop.push(i + SEG_Z * (SEG_X + 1));// 下边：右→左
for (let j = SEG_Z - 1; j >= 1; j--) loop.push(j * (SEG_X + 1));        // 左边：下→上

for (let n = 0; n < loop.length; n++) {
  const t1 = loop[n];
  const t2 = loop[(n + 1) % loop.length];
  index.push(t1, t2, N + t2, t1, N + t2, N + t1);
}
```

**收尾**：

```ts
geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
geometry.setIndex(index);
geometry.computeVertexNormals();
geometry.computeBoundingBox();
```

材质用 `side: THREE.DoubleSide`，即使个别面绕序有误也不会出现空洞（但法线光照仍建议修正）。

**线框/标准材质切换**：把标准材质存在 `mesh.userData.solidMaterial`，线框材质只建一份共享，`watch(isSolid)` 里直接换 `mesh.material`，不重建几何。

### 5.3 验收点

- 4 层完整闭合、侧面无缝隙；
- 拖动旋转不闪面（`computeVertexNormals` 后光照正确）；
- 卡片里的三角面数/顶点数能验证几何确实生成；
- 线框切换正常。

---

## 6. L05 · 剖切与封口（已实现）

> 一句话：对比「材质裁剪」和「重建几何」两种剖切方式，理解为什么裁剪会看到空壳、地质剖面必须封口。
> 状态：功能已完成，资源泄漏与重复编译已修复，`vue-tsc` 类型检查通过。

### 6.1 学什么

1. **裁剪是片元级操作**：`clippingPlanes` 只是让 GPU「不画」某一侧的片元，几何本身没有被切开，所以剖面处没有盖面。
2. **Plane 的语义**：`normal·p + constant = 0` 是平面方程，保留距离为正的一侧。当前实现用 `normal=(0,0,-1)`、`constant=sectionZ`，即保留 `z ≤ sectionZ` 的部分。
3. **重建几何封口**：把盒子深度截断到剖切位置，新生成的 `BoxGeometry` 自带前后盖面，剖面才是实心色带。
4. **滑杆联动**：`watch(sectionZ)` 按当前模式重新应用。
5. **资源释放**：重建时旧几何要 dispose；切换/重置时材质也不能漏。

### 6.2 当前实现思路

**裁剪（空壳）**：复用同一个 `Plane`，滑杆只改 `constant`，避免每一步都重编译。

```ts
let clipPlanes: THREE.Plane[] | null = null;

function applyClipping(): void {
  const wasRebuild = mode.value === "rebuild";
  mode.value = "clip";
  if (wasRebuild) createBlocks(); // 先恢复全深几何

  if (!clipPlanes) {
    clipPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, -1), sectionZ.value)];
  } else {
    clipPlanes[0].constant = sectionZ.value; // 只改参数，不重编译
  }

  materials.forEach((material) => {
    // 只有裁剪面数量变化（null → 1 个）时才需要重编译
    if (material.clippingPlanes !== clipPlanes) {
      material.clippingPlanes = clipPlanes;
      material.needsUpdate = true;
    }
  });
}
```

要点：

- 从重建模式切回裁剪时，先 `createBlocks()` 恢复完整深度的块体，否则会在截断后的几何上再裁剪；
- 材质是 `DoubleSide`，所以裁剪后能看到几何内侧/背面，形成「空壳」效果；
- 剖面处没有盖面——这正是课程要你观察的结论。

**重建（封口）**：

```ts
function rebuildCapped(): void {
  mode.value = "rebuild";
  if (!blocksGroup) return;

  // 只在确实有裁剪面时清空，避免滑杆每一步都触发重编译
  materials.forEach((material) => {
    if (material.clippingPlanes) {
      material.clippingPlanes = null;
      material.needsUpdate = true;
    }
  });

  // 保留 z <= sectionZ 的部分，后端面固定在 -DEPTH/2
  const depth = Math.max(sectionZ.value - -DEPTH / 2, 1);
  blocksGroup.children.forEach((child) => {
    const mesh = child as THREE.Mesh;
    const oldGeometry = mesh.geometry;
    mesh.geometry = new THREE.BoxGeometry(WIDTH, HEIGHT, depth);
    oldGeometry.dispose();
    mesh.position.z = -DEPTH / 2 + depth / 2;
  });
}
```

要点：

- 先清空裁剪面，否则新补的盖面会被同一个平面裁掉；
- `depth = sectionZ + DEPTH/2`，中心 `z = -DEPTH/2 + depth/2`，保证后端面始终在 `-DEPTH/2`；
- 旧的 `BoxGeometry` 必须 `dispose()`，否则每次拖动滑杆都会泄漏几何。

**滑杆联动**：

```ts
watch(sectionZ, () => {
  if (mode.value === "clip") applyClipping();
  else if (mode.value === "rebuild") rebuildCapped();
});
```

### 6.3 检查与修复记录

| 级别 | 问题 | 原因 / 位置 | 修正 | 状态 |
|:--|:--|:--|:--|:--|
| 高 | 重置/切换模式泄漏材质 | `createBlocks()` 只 `dispose()` 了 `geometry`，没有释放旧 `material` | `traverse` 里同时对 `material` 调用 `dispose()` | 已修复 |
| 中 | 滑杆每步重编译 shader | `applyClipping()` 每次 `new Plane` + `needsUpdate = true`；`rebuildCapped()` 每次都置 `null` + `needsUpdate = true` | 复用同一个 `Plane`，只改 `constant`；仅裁剪面数量变化时重编译 | 已修复 |
| 低 | 注释与 UI 不一致 | 文件头写「局部裁剪开关」，但模板里没有 | 删除注释中的该描述，并更新实现状态 | 已修复 |
| 低 | 「重置」不重置滑杆 | `resetBlocks()` 只重置 `mode` | 重置时加 `sectionZ.value = 0` | 已修复 |
| 低 | 按钮没有选中态 | 三个按钮没有 `is-active` 状态 | 暂未改；当前靠「当前模式」文字判断 | 未改 |
| 低 | TODO 注释残留 | 功能已实现，函数上方仍写「TODO」 | 改为「实现要点/已实现」注释 | 已修复 |

补充：`renderer.info.memory` 只统计 geometry/texture，不统计 material；想验证材质是否泄漏，可以看 `renderer.info.programs.length` 是否随反复重置持续增长。

### 6.4 关键实现细节（复习用）

**① 创建块体时同时释放旧材质**：

```ts
function createBlocks(): void {
  if (!scene) return;

  if (blocksGroup) {
    blocksGroup.traverse((node) => {
      const mesh = node as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material?.dispose();
    });
    scene.remove(blocksGroup);
  }

  blocksGroup = new THREE.Group();
  materials.length = 0;
  // ……创建 5 层块体（保持不变）
}
```

**② 复用裁剪面，避免每步重编译**：

```ts
let clipPlanes: THREE.Plane[] | null = null;

function applyClipping(): void {
  const wasRebuild = mode.value === "rebuild";
  mode.value = "clip";
  if (wasRebuild) createBlocks();

  if (!clipPlanes) {
    clipPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, -1), sectionZ.value)];
  } else {
    // 只改 constant，不改变平面数量，不需要重编译
    clipPlanes[0].constant = sectionZ.value;
  }

  materials.forEach((material) => {
    // 从「没有裁剪面」变成「有 1 个裁剪面」才需要重编译
    if (material.clippingPlanes !== clipPlanes) {
      material.clippingPlanes = clipPlanes;
      material.needsUpdate = true;
    }
  });
}
```

**③ 重建时只清一次裁剪面**：

```ts
function rebuildCapped(): void {
  mode.value = "rebuild";
  if (!blocksGroup) return;

  materials.forEach((material) => {
    // 已经是 null 就不要再置 needsUpdate，否则滑杆每一步都会重编译
    if (material.clippingPlanes) {
      material.clippingPlanes = null;
      material.needsUpdate = true;
    }
  });

  const depth = Math.max(sectionZ.value + DEPTH / 2, 1);
  blocksGroup.children.forEach((child) => {
    const mesh = child as THREE.Mesh;
    const old = mesh.geometry;
    mesh.geometry = new THREE.BoxGeometry(WIDTH, HEIGHT, depth);
    old.dispose();
    mesh.position.z = -DEPTH / 2 + depth / 2;
  });
}
```

> 真实项目里，滑杆高频拖动时逐帧重建 5 个 `BoxGeometry` 还能接受；几十层地层就不合适了，应改成「裁剪 + 模板缓冲/背面补面/着色器封口」，或只在拖动结束时重建一次。

### 6.5 验收点

- 两种模式随时切换，切换后几何状态正确（裁剪→重建、重建→裁剪都不残留）；
- 裁剪模式能看到空壳，重建模式剖面实心、无透空；
- 拖动滑杆时当前模式实时重算，且不因 shader 重编译明显卡顿；
- 反复点「重置」/来回切换 20 次，`renderer.info.programs.length` 基本稳定；
- 旧几何、旧材质都被释放，反复进出页面显存不持续增长。

---

## 7. L06 · 标注与相机（已实现）

> 一句话：把「能看」变成「好用」——悬停反馈、双击飞行、拉远自动藏标注、Esc 取消。
> 状态：功能已完成，悬停复原、双击拾取、飞行边界、标注计数与卸载清理已修复，`vue-tsc` 类型检查通过。

### 7.1 学什么

1. **悬停**：`pointermove` 时做射线拾取，高亮井位并切换光标。
2. **双击飞行**：先拾取井位，再逐帧缓动相机，不要用 `setTimeout` 硬切。
3. **标注降噪**：相机拉远时隐藏次要标注，避免糊成一团。
4. **Esc 取消**：键盘操作与鼠标操作状态一致。
5. **清理**：pointer / key 监听、几何、材质、CSS2D DOM 都要移除。

### 7.2 当前实现思路

**悬停**：记录上一个悬停对象，只复原非选中对象；移出画布时清空。

```ts
function setHover(id: string | null): void {
  if (id === hoveredId.value) return;

  const prevId = hoveredId.value;
  if (prevId && prevId !== selectedId.value) {
    const prev = wellMeshes.get(prevId);
    const material = prev?.material as THREE.MeshStandardMaterial | undefined;
    if (material) {
      material.emissive.copy(BLACK);
      material.emissiveIntensity = 0;
    }
  }

  hoveredId.value = id;
  renderer!.domElement.style.cursor = id ? "pointer" : "default";

  if (id && id !== selectedId.value) {
    const mesh = wellMeshes.get(id);
    const material = mesh?.material as THREE.MeshStandardMaterial | undefined;
    if (material) {
      material.emissive.copy(ACTIVE_COLOR);
      material.emissiveIntensity = 0.18;
    }
  }
}

function onPointerMove(event: PointerEvent): void {
  setHover(hitTest(event));
}

function onPointerLeave(): void {
  setHover(null);
}
```

**双击 → 飞行**：先按鼠标位置拾取，未命中就直接返回。

```ts
function onDoubleClick(event: MouseEvent): void {
  const id = hitTest(event);
  if (!id) return;

  selectWell(id);
  const well = WELLS.find((item) => item.id === id);
  if (well) flyTo(well);
}
```

`flyTo` 与 L01 同一套状态机，记录 `fromPos / toPos / fromTarget / toTarget / startedAt / duration`，`animate` 里用 `easeOutCubic` 插值。

**逐帧推进 + 标注降噪**：

```ts
if (flight) {
  const raw = Math.min(
    (performance.now() - flight.startedAt) / flight.duration,
    1,
  );
  const t = 1 - Math.pow(1 - raw, 3);
  camera.position.lerpVectors(flight.fromPos, flight.toPos, t);
  controls?.target.lerpVectors(flight.fromTarget, flight.toTarget, t);
  if (raw >= 1) flight = null;
}

controls?.update(); // 飞行之后统一更新一次

let visible = 0;
wellLabels.forEach((label, wellId) => {
  const distance = camera!.position.distanceTo(label.position);
  const keep =
    wellId === selectedId.value ||
    wellId === hoveredId.value ||
    distance < 1000;
  label.visible = keep; // CSS2DRenderer 每帧按 visible 重写 display
  if (keep) visible += 1;
});
visibleLabels.value = visible;

cameraDistance.value = camera.position.distanceTo(controls!.target);
```

**Esc**：

```ts
function onKeyDown(event: KeyboardEvent): void {
  if (event.key === "Escape") selectWell(null);
}
```

### 7.3 检查与修复记录

> 以下问题均已在当前代码中修复，保留记录用于复习。

| 级别 | 问题 | 原因 / 位置 | 修正 |
|:--|:--|:--|:--|
| 高 | 卸载清理不完整 | `dispose()` 没有移除 pointer / key 监听，没有释放 geometry / material，也没有清空 Map | 完整移除监听、释放资源、清空 Map（见 7.4） |
| 高 | 悬停高亮不复原 | `onPointerMove` 只处理「当前悬停」和「空白」，没有复原上一个悬停对象 | 记录 `prevId`，只复原非选中对象；增加 `pointerleave` |
| 中 | 双击不看鼠标位置 | `onDoubleClick` 用 `selectedId` 或 `WELLS[0]`，没有 `hitTest(event)` | 先拾取，未命中直接 `return` |
| 中 | 飞行会冲过头、拖拽会打架 | `raw` 没有 `clamp` 到 1；`pointerdown` 没有取消 `flight` | `raw = Math.min(..., 1)`；`pointerdown` 里 `flight = null` |
| 中 | 可见标注数不更新 | `visibleLabels` 初始化后从未重新统计；`console.log(distance)` 每帧输出 | 循环里计数并写回；删除 `console.log` |
| 中 | 降噪不包含悬停对象 | 条件只有 `distance < 1000` 或选中 | 条件加上 `wellId === hoveredId.value` |
| 低 | 每次 pointermove 新建 Raycaster | `hitTest()` 内部 `new THREE.Raycaster()` | 提到模块级复用 |
| 低 | 没有判断鼠标左键 | `onPointerDown/Up` 没有 `event.button !== 0` 检查 | 只响应左键 |
| 低 | 飞行焦点在地面 | `flyTo` 的 `toTarget = well.position`，`y = 0` | 焦点统一取 `y = 30` |
| 低 | 每帧两次 `controls.update()` | `animate` 开头一次，飞行分支里又一次 | 飞行结束后只调用一次 |
| 低 | 每次选中都 new Color | `selectWell` 里 `new THREE.Color("#E0532F")` | 抽成 `ACTIVE_COLOR` / `BLACK` / `BASE_COLOR` 常量 |

关于阈值：当前 `distance < 1000` 在初始视角下会隐藏 CX-1（相机到其标签约 1010 m），其他 5 个可见。这是「降噪」的预期效果；若希望初始全显，把阈值调到 1100 左右，或改用屏幕空间尺寸判断。

### 7.4 完整参考实现（复习用）

**① 复用 Raycaster，兼容 Mouse/Pointer 事件**：

```ts
const raycaster = new THREE.Raycaster();

function hitTest(event: { clientX: number; clientY: number }): string | null {
  if (!renderer || !camera) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  if (!rect.width || !rect.height) return null; // 容器隐藏时避免除 0

  const ndc = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObjects(pickTargets, false)[0];
  return hit ? (hit.object.userData.wellId as string) : null;
}
```

**② 悬停：复原上一个、保留选中、处理移出**：

```ts
function setHover(id: string | null): void {
  if (id === hoveredId.value) return;

  const prevId = hoveredId.value;
  if (prevId && prevId !== selectedId.value) {
    const prev = wellMeshes.get(prevId);
    const material = prev?.material as THREE.MeshStandardMaterial | undefined;
    if (material) {
      material.emissive.set("#000000");
      material.emissiveIntensity = 0;
    }
  }

  hoveredId.value = id;
  renderer!.domElement.style.cursor = id ? "pointer" : "default";

  if (id && id !== selectedId.value) {
    const mesh = wellMeshes.get(id);
    const material = mesh?.material as THREE.MeshStandardMaterial | undefined;
    if (material) {
      material.emissive.set("#E0532F");
      material.emissiveIntensity = 0.18;
    }
  }
}

function onPointerMove(event: PointerEvent): void {
  setHover(hitTest(event));
}

function onPointerLeave(): void {
  setHover(null);
}
```

> `onMounted` 里记得同时注册 `pointerleave`，`dispose` 里对称移除。

**③ 双击先拾取，再选中和飞行**：

```ts
function onDoubleClick(event: MouseEvent): void {
  const id = hitTest(event);
  if (!id) return;

  selectWell(id);
  const well = WELLS.find((item) => item.id === id);
  if (well) flyTo(well);
}
```

**④ 飞行焦点与终点统一**：

```ts
function flyTo(well: WellPoint): void {
  if (!camera || !controls) return;

  // 焦点取井柱中心，而不是地面井口
  const focus = new THREE.Vector3(well.position.x, 30, well.position.z);

  const flat = camera.position.clone().sub(controls.target);
  flat.y = 0;
  if (flat.lengthSq() < 1e-6) flat.set(1, 0, 1);
  flat.normalize();

  const elevation = THREE.MathUtils.degToRad(38);
  const offset = flat
    .multiplyScalar(Math.cos(elevation) * 260)
    .setY(Math.sin(elevation) * 260);

  flight = {
    fromPos: camera.position.clone(),
    toPos: focus.clone().add(offset),
    fromTarget: controls.target.clone(),
    toTarget: focus,
    startedAt: performance.now(),
    duration: 760,
  };
}
```

**⑤ 用户一按下就接管相机**：

```ts
function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return;
  flight = null; // 中断飞行，避免和 OrbitControls 同时改相机
  downX = event.clientX;
  downY = event.clientY;
  downAt = performance.now();
}

function onPointerUp(event: PointerEvent): void {
  if (event.button !== 0) return;
  if (Math.hypot(event.clientX - downX, event.clientY - downY) > 6) return;
  if (performance.now() - downAt > 600) return;
  selectWell(hitTest(event));
}
```

**⑥ 渲染循环：先飞行，再 update 一次，并统计可见标注**：

```ts
function animate(): void {
  rafId = requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;

  if (flight) {
    const raw = Math.min(
      (performance.now() - flight.startedAt) / flight.duration,
      1,
    );
    const t = 1 - Math.pow(1 - raw, 3);
    camera.position.lerpVectors(flight.fromPos, flight.toPos, t);
    controls?.target.lerpVectors(flight.fromTarget, flight.toTarget, t);
    if (raw >= 1) flight = null;
  }

  // 阻尼与飞行之后统一更新一次
  controls?.update();

  let visible = 0;
  wellLabels.forEach((label, wellId) => {
    const distance = camera!.position.distanceTo(label.position);
    const keep =
      wellId === selectedId.value ||
      wellId === hoveredId.value ||
      distance < 1000;
    // CSS2DRenderer 每帧会根据 label.visible 重写 display，
    // 所以隐藏要用 label.visible，而不是 element.style.display
    label.visible = keep;
    if (keep) visible += 1;
  });
  visibleLabels.value = visible;

  cameraDistance.value = camera.position.distanceTo(controls!.target);
  renderer.render(scene, camera);
  labelRenderer?.render(scene, camera);
}
```

**⑦ 完整卸载**：

```ts
function dispose(): void {
  cancelAnimationFrame(rafId);
  observer?.disconnect();
  observer = null;

  const canvas = renderer?.domElement;
  canvas?.removeEventListener("pointerdown", onPointerDown);
  canvas?.removeEventListener("pointerup", onPointerUp);
  canvas?.removeEventListener("pointermove", onPointerMove);
  canvas?.removeEventListener("pointerleave", onPointerLeave);
  canvas?.removeEventListener("dblclick", onDoubleClick);
  window.removeEventListener("keydown", onKeyDown);

  // geometry / material 不归 GC 管，必须手动释放
  scene?.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });

  // CSS2D 的 DOM 是手工创建的，Three 不会自动移除
  wellLabels.forEach((label) => label.element.remove());
  wellLabels.clear();
  wellMeshes.clear();
  pickTargets.length = 0;
  baseColors.clear();

  controls?.dispose();
  controls = null;
  flight = null;
  renderer?.dispose();
  canvas?.remove();
  labelRenderer?.domElement?.remove();

  renderer = null;
  scene = null;
  camera = null;
  labelRenderer = null;
  selectedId.value = null;
  hoveredId.value = null;
}
```

### 7.5 验收点

- 悬停 A → B 时，A 复原、B 高亮；移到空白处全部复原；移出画布光标恢复；
- 选中的井高亮不被悬停覆盖，悬停移开后选中态仍保留；
- 双击有井的位置才飞行；双击空白不动；
- 飞行平滑、结束不冲过头；拖拽可立即打断飞行；
- 拉远后可见标注数下降，`visibleLabels` 实时变化；选中的井始终可见；
- Esc 取消选中；路由离开后再按 Esc 不再有反应、控制台无报错；
- 反复进出页面显存不持续增长。

---

## 8. L07 · 造价语义联动（已实现）

> 一句话：把三维选中的井接到业务数据上——按井深分带积分出累计投资，画成「深度—成本」曲线，并和三维高亮联动。
> 状态：功能已完成，修复了图表方向、积分末段与资源释放；`vue-tsc` 与浏览器实测通过。

### 8.1 学什么

1. **分带积分**：按井深分带取综合单价，乘井型系数，累加出累计投资。
2. **深度—成本剖面**：X 轴累计投资（value），Y 轴井深（value + `inverse: true`），井深向下增长。
3. **选中联动**：三维高亮、指标卡、ECharts 曲线共用同一个 `selectedId`。
4. **单位换算**：单价 元/m × 米 ÷ 10000 = 万元。
5. **释放**：ECharts、井柱 geometry/material、监听器都要清理。

### 8.2 最终实现

**分带积分**（20 m 步长，取区间中点单价）：

```ts
function computeCost(well: WellDef) {
  const STEP = 20;
  const points = [{ depth: 0, cost: FIXED_COST }];
  let cost = FIXED_COST;

  for (let depth = 0; depth < well.td; depth += STEP) {
    const next = Math.min(depth + STEP, well.td);
    const mid = (depth + next) / 2;

    // 元/m × m ÷ 10000 = 万元
    cost += ((next - depth) * rateAt(mid) * TYPE_FACTOR[well.type]) / 10000;
    points.push({ depth: next, cost });
  }

  // 试油压裂一次性计入末端
  cost += STIM_COST[well.type];
  points[points.length - 1].cost = cost;

  return {
    total: cost,
    perMeter: (cost * 10000) / well.td,
    points,
  };
}
```

**ECharts 配置**：井深作为 Y 轴并倒置（0 在顶部、井底在底部），累计投资作为 X 轴。

```ts
function buildOption(points: { depth: number; cost: number }[]): echarts.EChartsOption {
  return {
    grid: { left: 52, right: 34, top: 28, bottom: 38 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "cross" },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params];
        const first = list[0] as { value?: [number, number] } | undefined;
        const [cost, depth] = first?.value ?? [0, 0];
        return `井深 ${depth.toFixed(0)} m<br/>累计投资 ${cost.toFixed(0)} 万元`;
      },
    },
    xAxis: {
      type: "value",
      name: "累计投资（万元）",
      nameTextStyle: { fontSize: 10, color: "#8a9ca7" },
      axisLabel: { fontSize: 10 },
      splitLine: { lineStyle: { color: "#eef3f6" } },
    },
    yAxis: {
      type: "value",
      inverse: true, // 关键：井深向下增长
      name: "井深（m）",
      nameTextStyle: { fontSize: 10, color: "#8a9ca7" },
      axisLabel: { fontSize: 10 },
      splitLine: { lineStyle: { color: "#eef3f6" } },
    },
    series: [
      {
        type: "line",
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, color: "#0b6e99" },
        areaStyle: { opacity: 0.14, color: "#0b6e99" },
        data: points.map((point) => [point.cost, point.depth]),
      },
    ],
  };
}
```

**联动更新**：选中变化 → 算成本 → 写指标 → 重绘图表。

```ts
function updateChart(): void {
  const result = computeCost(selectedWell.value);
  totalCost.value = result.total;
  perMeter.value = result.perMeter;
  chart?.setOption(buildOption(result.points), true); // true：不合并旧配置
}
```

**卸载释放**：`chart?.dispose()` + `scene.traverse` 释放井柱 geometry/material + 清空 `wellMeshes / pickTargets / baseColors`。

### 8.3 检查与修复记录

> 以下问题均已在当前代码中修复，保留记录用于复习。

| 级别 | 问题 | 原因 / 位置 | 修正 |
|:--|:--|:--|:--|
| 高 | 图表方向与课程要求不一致 | `buildOption` 把井深放 X 轴、成本放 Y 轴 | 改为 X 累计投资、Y 井深且 `inverse: true`，数据用 `[cost, depth]` |
| 中 | 积分末段可能丢失 | 循环用 `depth <= td` 步进，完钻井深不是 20 的整数倍时漏掉最后一段 | 改为 `from = 0; to = min(from + step, td)`，末点深度等于 `td` |
| 中 | 卸载泄漏 Three 资源 | `dispose` 只释放了 ECharts，没有释放井柱 geometry/material 与 Map | `scene.traverse` 释放资源，清空 Map，`observer` 置空 |
| 低 | 每次点击新建 Raycaster、未判断左键、每次选中 new Color | `hitTest / onPointerDown / selectWell` | 复用模块级 Raycaster；只响应左键；颜色抽成常量 |
| 低 | TODO 注释与占位文案残留 | 文件头、函数上方、图表占位 | 更新为「已实现/最终实现」并移除占位 |

### 8.4 验收点

- 切换三口井，指标和曲线都跟着变；
- 曲线末端累计值 = 卡片里的单井投资；
- 图表 Y 轴为井深且向下增长，X 轴为累计投资；
- 定向井/水平井因井型系数与试油费用而更贵；
- 窗口 resize 时 `chart.resize()`；
- 卸载后无 ECharts 实例、无井柱 geometry/material 残留。

---

## 9. L08 · 工程化与性能（已实现）

> 一句话：先用 10000 个独立 Mesh 制造 draw call 问题，再用 InstancedMesh 压成一次，最后用按需渲染让静止时不再空转。
> 状态：功能已完成，修复了井位居中、FPS 空闲采样、资源释放与注释状态；`vue-tsc` 与浏览器实测通过。

### 9.1 学什么

1. **draw call 成本**：10000 个独立 Mesh 会产生约 10000 次绘制调用。
2. **InstancedMesh**：同一 geometry/material，用每实例矩阵合并成 1 次绘制。
3. **按需渲染**：静止时不重绘，交互/resize/切换方案时 `invalidate()`。
4. **FPS 采样**：只统计真正渲染的帧，不能把空闲时间算进去。
5. **释放**：实例矩阵、共享 geometry/material、GridHelper、监听器都要清理。

### 9.2 最终实现

**井位布局：按实际行数居中**：

```ts
function createPositions(): void {
  positions.length = 0;
  const cols = 100;
  const rows = Math.ceil(WELL_COUNT / cols);

  for (let i = 0; i < WELL_COUNT; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    positions.push(
      new THREE.Vector3(
        (col - cols / 2) * SPACING,
        0,
        (row - rows / 2) * SPACING,
      ),
    );
  }
}
```

**InstancedMesh：一次绘制画 10000 个**：

```ts
function buildInstanced(): void {
  if (!scene || !sharedGeometry || !sharedMaterial) return;

  const mesh = new THREE.InstancedMesh(
    sharedGeometry,
    sharedMaterial,
    WELL_COUNT,
  );
  mesh.visible = false;

  const dummy = new THREE.Object3D();
  positions.forEach((position, index) => {
    dummy.position.set(position.x, 20, position.z);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;

  scene.add(mesh);
  instancedMesh = mesh;
}
```

**方案切换**：

```ts
function applyMode(): void {
  const naive = naiveGroup;
  const instanced = instancedMesh;
  if (!naive || !instanced) return;

  naive.visible = !optimized.value;
  instanced.visible = optimized.value;
  invalidate();
}
```

**按需渲染 + FPS 空闲处理**：

```ts
function animate(): void {
  rafId = requestAnimationFrame(animate);

  if (onDemand && !needsRender) {
    if (!idleSince) idleSince = performance.now();
    return;
  }
  needsRender = false;

  // 从静止恢复：丢弃空闲时间，避免第一帧 FPS 被算成接近 0
  if (idleSince) {
    frames = 0;
    sampleStart = performance.now();
    idleSince = 0;
  }

  if (!renderer || !scene || !camera) return;

  controls?.update();
  renderer.render(scene, camera);

  drawCalls.value = renderer.info.render.calls;
  triangles.value = renderer.info.render.triangles;

  frames += 1;
  const elapsed = performance.now() - sampleStart;
  if (elapsed >= 500) {
    fps.value = Math.round((frames * 1000) / elapsed);
    frames = 0;
    sampleStart = performance.now();
  }
}
```

触发重绘的入口：`controls.addEventListener("change", invalidate)`，resize / 切换方案也调用 `invalidate()`。

**卸载释放**：

```ts
instancedMesh?.dispose(); // 释放 instanceMatrix
grid?.geometry.dispose();
(grid?.material as THREE.Material | undefined)?.dispose();
sharedGeometry?.dispose(); // 共享资源只释放一次
sharedMaterial?.dispose();
positions.length = 0;
```

### 9.3 检查与修复记录

> 以下问题均已在当前代码中修复，保留记录用于复习。

| 级别 | 问题 | 原因 / 位置 | 修正 |
|:--|:--|:--|:--|
| 中 | 10000 个井位没有居中 | `createPositions` 仍写死 `row - 15`，10000/100=100 行时应为 `row - 50` | 用 `rows = Math.ceil(WELL_COUNT / cols)`，按 `row - rows / 2` 居中 |
| 中 | 静止恢复后 FPS 瞬间接近 0 | FPS 采样把空闲时间也算进 `elapsed` | 用 `idleSince` 标记空闲，恢复时重置 `frames` 与 `sampleStart` |
| 中 | 卸载漏释放 GridHelper | `dispose` 没有释放网格 geometry/material，`naiveGroup` 的遍历是空操作 | 显式释放 grid、instancedMesh、共享 geometry/material |
| 低 | 文档/注释仍写 1500 与 TODO | `WELL_COUNT` 已改为 10000，文件头和 checkbox 未同步 | 更新脚手架注释、checkbox 文案与验收标准 |
| 低 | `applyMode` 使用非空断言 | 依赖初始化顺序，类型层面不够稳 | 先取局部变量并显式判空 |

### 9.4 验收点

- 10000 个井位居中铺开，构图对称；
- 初始「独立 Mesh」，Draw calls 约 10000（实测 10001）；
- 勾选 InstancedMesh 后 Draw calls 降到个位数（实测 2）；
- 取消勾选能恢复原始方案；
- 拖动时 FPS 正常更新，从静止恢复不会瞬间掉到接近 0；
- 静止后不再持续重绘；反复切换方案和进出页面不泄漏。

---

## 10. 复习与快速实现清单

### 10.1 按知识点回忆

| 知识点 | 必须能默写/解释 |
|:--|:--|
| 渲染闭环 | renderer/scene/camera/raf 四件套；相机 aspect + updateProjectionMatrix |
| 拾取 | NDC 公式（y 取反）、`intersectObjects(targets, false)`、`userData` 反查 id |
| 拖拽不误选 | 位移阈值 + 时间阈值双判定 |
| 选中态 | 唯一事实来源 `selectedId`，全量刷新，原地改材质 |
| 相机飞行 | 同时插值 position 与 target；`lerpVectors`；easeOutCubic；用户操作中断 |
| CSS2D | `pointerEvents: none`；样式必须全局（非 scoped）；resize 同步 setSize |
| 释放 | raf/observer/事件先停 → controls → traverse dispose → renderer.dispose → 移除 DOM |
| 坐标体系 | WGS84/CGCS2000 经纬度（度）、`Cartesian3`（ECEF，米）、`Cartographic`（弧度）、Web 墨卡托瓦片（x/y/z）、Three 局部 ENU（米）各自用途 |
| Cesium 坐标转换 | `fromDegrees` 度→ECEF；`Cartographic.fromCartesian` → 弧度；`toDegrees`；`pickEllipsoid` 屏幕→椭球面点；`SceneTransforms.worldToWindowCoordinates` 反向 |
| Cesium × Three 同步 | ENU 原点 + 相机矩阵；Cesium 主导复制 `inverseViewMatrix`，Three 主导反算 ECEF；同步 fov/aspect/near/far；两套 WebGL 深度不共享 |
| 坐标加密 | WGS84 国际基准；CGCS2000 ≈ WGS84；GCJ-02 非线性偏移 300~700 m（高德/腾讯）；BD-09 在 GCJ-02 上再偏（百度） |
| 底图搭配 | 天地图/Esri 用 WGS84；高德/腾讯转 GCJ-02；百度转 BD-09；入库统一 WGS84，仅在展示层转换 |
| Cesium 属性更新 | 必须包 `ConstantProperty`；`requestRenderMode` 下手动 `requestRender()` |
| 井轨迹 | `dTVD=cos(inc)dMD`、`dS=sin(inc)dMD`、按 azi 分解、y 取负 |
| 井眼几何 | `CatmullRomCurve3` + `TubeGeometry(curve, 300, 10, 16, false)` |
| 地层几何 | 顶 N + 底 N 顶点、顶面 +y / 底面 -y 绕序、边界 loop 缝侧壁 |
| 分界面 | 相邻层共用同一曲面函数，否则穿插 |
| 剖切 | 裁剪=不画（空壳）；重建=截断并补盖面；`localClippingEnabled` |
| 裁剪面更新 | 复用同一个 `Plane`，只改 `constant`；`clippingPlanes` 数量变化时才 `needsUpdate` |
| CSS2D 显隐 | 用 `label.visible`；`CSS2DRenderer` 每帧会重写 `display`，直接改 `element.style.display` 会被覆盖 |
| 悬停状态 | 记录上一个 `hoveredId`，只复原非选中对象；`pointerleave` 清空悬停和光标 |
| 飞行边界 | `raw` clamp 到 1；`pointerdown` 取消 `flight`；每帧只调用一次 `controls.update()` |
| 造价积分 | 分带单价、井型系数、固定费 + 试油费；单位换算 元→万元；循环用 `from/to + min` 收口 |
| 造价图表 | X 累计投资（value），Y 井深（value + `inverse: true`），数据 `[cost, depth]`，末端含试油费 |
| 性能 | InstancedMesh `setMatrixAt` + `instanceMatrix.needsUpdate`；按需渲染 `invalidate` |
| FPS 采样 | 只统计真正渲染的帧；静止恢复时重置 `frames/sampleStart`，不要把空闲时间算进去 |

### 10.2 新写一个 Three 教学页面的动作顺序

1. 容器 + 公共样式 `lesson.scss`；
2. 声明非响应式运行时变量（全部 `let ... = null`）；
3. 业务数据与视觉常量（颜色只创建一次）；
4. `buildScene()`：灯光 → 网格 → 内容（登记 `Map` 与 `pickTargets`）；
5. 拾取与交互（复用 `Raycaster`，单击/双击/悬停分开）；
6. 选中态同步（数据驱动，全量刷新）；
7. `animate()`（续帧 → 动画 → controls.update → render → label 投影）；
8. `ResizeObserver` 四步；
9. `dispose()`（按第 1.4 节顺序）；
10. 跑 `pnpm type-check` 与 `pnpm test`；
11. 对照「验收」逐条过。

### 10.3 高频踩坑

> 下表中 L05–L08 相关条目是在本次修复中真实出现过的问题，代码已修复，保留用于复习。

| 现象 | 原因 | 修法 |
|:--|:--|:--|
| 白屏 | 少 renderer/scene/camera/raf 之一；容器尺寸为 0 | 检查四件套与 `clientWidth/Height` |
| 点不中 | NDC 的 y 没取反；CSS2D 层挡住鼠标 | 修改公式；`pointerEvents: none` |
| 一拖就选中 | 没做位移/时间判定 | 双阈值 |
| 双击飞过去又弹回 | 只改了 position 没改 target | 同时插值 target |
| 相机飞不到终点 | 用 `from.lerp(to,t)` 原地修改起点 | 改 `lerpVectors` |
| 标注样式不生效 | 写在 `<style scoped>` 里 | 改全局样式 |
| 标注错位 | resize 只更新了 renderer | 同步 `labelRenderer.setSize` |
| 反复进出页面卡顿/显存涨 | geometry/material 没 dispose | `traverse` 逐个释放 |
| 图层闪烁 | Cesium 贴地折线 + 按需渲染 | 避免 `clampToGround`，抬高几何 |
| Cesium 改了实体不刷新 | `requestRenderMode` 开启 | 手动 `scene.requestRender()` |
| 高德底图上井位整体偏几百米 | 底图是 GCJ-02，数据是 WGS84 | 展示前转 GCJ-02，或换 WGS84/CGCS2000 底图 |
| 点击坐标存库后又偏 | 底图 GCJ-02 的读数没转回 WGS84 | 拾取后 `gcj02towgs84` 再入库 |
| 坐标越转越偏 | 反复做近似逆变换 | 源头保持 WGS84，只在展示层转一次 |
| 三维模型放到地球上错位 | 没锚定经纬度原点或轴向映射不一致 | 用 ENU 矩阵换算，统一 x=东、y=天、z=-北 |
| 地层穿插 | 相邻层用了不同分界面函数 | 上层底界 = 下层顶界 |
| 剖切看到空壳 | 只用了 clippingPlanes | 需要封口时重建几何或补剖面 |
| 重置/切换剖切模式后材质持续增长 | `createBlocks` 只 dispose geometry，没 dispose material | 遍历时同时释放 material |
| 拖动剖切滑杆卡顿 | 每步都 `needsUpdate = true` 触发 shader 重编译 | 复用 `Plane` 只改 `constant`，数量变化时才重编译 |
| 悬停移开后仍高亮 | 只处理了「当前悬停」和「空白」，没复原上一个 | 记录 `prevId`，只复原非选中对象 |
| 鼠标移出画布光标/hover 残留 | 没监听 `pointerleave` | 增加 `pointerleave`，清空悬停和光标 |
| 双击空白也飞过去 | 双击没有按鼠标位置拾取 | 先 `hitTest(event)`，未命中直接 return |
| 飞行结束冲过头 | `raw` 没 clamp 到 1 | `Math.min(raw, 1)` |
| 飞行中拖拽打架 | `pointerdown` 没取消 `flight` | 按下鼠标时 `flight = null` |
| 可见标注数一直不变 | `visibleLabels` 没有重新统计 | 每次降噪循环计数并写回 |
| 改了 `element.style.display` 标注仍显示 | `CSS2DRenderer` 每帧会重写 display | 用 `label.visible` 控制显隐 |
| 离开页面后按 Esc 还有反应 | `window` 的 keydown 监听没移除 | `dispose` 里对称 `removeEventListener` |
| 右键也会选中井位 | 没判断鼠标左键 | `event.button !== 0` 直接 return |
| Cesium/Three 视角漂移 | 只同步 position，没同步四元数与投影 | 同步完整矩阵 + fov/aspect/near/far |
| Three 叠层物体穿透地形 | 两个 WebGL 上下文不共享深度 | 接受 overlay，或做深度纹理/共享深度，或改用 Cesium Primitive |
| 双引擎画面抖动 | ECEF 百万级坐标塞进 float32 | 用局部原点/RTC，Three 只存局部米制坐标 |
| 造价曲线和卡片对不上 | 试油费没计入末点；元/万元混用 | 末端统一加一次性费用，严格换算 |
| 深度—成本图画反了 | 井深放到了 X 轴，成本放到了 Y 轴 | X 累计投资，Y 井深且 `inverse: true`，数据 `[cost, depth]` |
| 完钻井深不是 20 的倍数时少算末段 | 循环用 `depth <= td` 步进 | 用 `from / to = min(from + step, td)` 收口 |
| 10000 个井位偏在一侧 | 居中写死 `row - 15`，实际有 100 行 | 按 `rows / 2` 居中 |
| 静止很久后 FPS 瞬间接近 0 | 空闲时间被算进了 FPS 采样窗口 | 用 `idleSince` 标记空闲，恢复时重置采样 |
| 切到 InstancedMesh 后 draw call 没降 | 只创建了实例化对象，没有切换 visible | `applyMode` 里按 `optimized` 切 `naiveGroup / instancedMesh` 的可见性 |
| 实例化方案卸载后仍泄漏 | 只释放了共享 geometry/material，漏了 GridHelper 和 instanceMatrix | 显式释放 grid、`instancedMesh.dispose()`、共享资源 |

---

## 11. 与业务 demo 的衔接

`GisLearn` 是能力课，`CostTwin` 是综合落地。对应关系：

| 课程能力 | 在业务 demo 里的落点 |
|:--|:--|
| L01 渲染闭环/拾取/飞行 | 三维场景的井位选中、镜头聚焦 |
| L02 坐标与底图 | Cesium 地理底座、真实井位落点 |
| L03 井轨迹 | 单井井眼、定向/水平井形态 |
| L04 地层体 | 地层块体、层界线 |
| L05 剖切 | 深度—成本剖面、任意剖切 |
| L06 标注与相机 | 井名/深度标注、悬停反馈 |
| L07 造价联动 | 单井投资、成本构成、多井对比 |
| L08 性能 | 多井/多点大数据量场景 |

一句话判断标准：**每个三维效果都要能回答「它帮造价/技术人员多看到了什么、少算了什么」**，答不上来就不做。

---

## 12. 课程外延伸：每节课背后的必修知识

课程解决的是「能跑通」，项目交付还需要「能稳定、能维护、能解释业务」。下面按课列出课程外要补的知识。

优先级说明：**★★★ 马上要用**、**★★ 做完对应课程后补**、**★ 知道有这个东西即可**。

### 12.1 跨课程通用底座

| 方向 | 要掌握什么 | 为什么 / 用在哪 | 优先级 |
|:--|:--|:--|:--|
| 线性代数 | 向量加减/点乘/叉乘、矩阵乘法、逆矩阵、四元数、投影矩阵 | 相机、射线、法线、ENU 旋转、飞行插值全部靠它；叉乘决定三角面朝向 | ★★★ |
| WebGL 基础 | 顶点/片元着色器、绘制调用、纹理、帧缓冲、GPU 显存 | 理解「为什么 dispose」「为什么 draw call 贵」「为什么 clipping 是片元级操作」 | ★★ |
| 色彩管理 | sRGB / 线性空间、色调映射、PBR 材质 | 同一颜色在不同显示器/截图里发灰或过曝，多半是色彩空间没配对 | ★★ |
| TypeScript | 泛型、联合类型、`strictNullChecks`、Three/Cesium 类型声明 | 3D 对象大量可选属性，类型能挡掉一半「undefined 崩」 | ★★ |
| 组件化架构 | composable（`useThreeScene` / `useCesiumViewer` / `usePicking`）、状态与渲染分离 | 八课有大量重复骨架，抽出来后每节课只关心业务内容 | ★★★ |
| 调试与度量 | `renderer.info`、Spector.js、Chrome Performance、WebGL Inspector | 卡顿要能定位是 CPU、GPU、draw call 还是内存 | ★★ |
| 异常兜底 | WebGL 上下文丢失（`webglcontextlost`）、初始化失败提示 | 移动端切后台、显卡驱动异常会让画布直接黑掉 | ★ |

### 12.2 L01 延伸：渲染闭环之外

| 方向 | 要掌握什么 | 为什么 / 用在哪 | 优先级 |
|:--|:--|:--|:--|
| 渲染器参数 | `alpha`、`antialias`、`powerPreference`、`logarithmicDepthBuffer`、`outputColorSpace` | 大场景 z-fighting、笔记本双显卡、透明背景都靠这些开关 | ★★ |
| 场景图与矩阵 | `matrixAutoUpdate`、`updateMatrixWorld`、局部/世界坐标、`attach` | 静态场景关掉自动更新能省 CPU；父子节点移动要理解矩阵传递 | ★★ |
| 相机类型 | 透视 vs 正交、FOV、`near/far` 精度、`lookAt` | 剖面图、工程图更适合正交相机；near 太小会损失深度精度 | ★★ |
| 拾取进阶 | `Layers` 过滤、`three-mesh-bvh` 加速、GPU 颜色拾取、InstancedMesh 拾取 | 十万级三角面或上千实例时，默认 Raycaster 会卡 | ★★ |
| 标注方案 | CSS2D、Sprite、SDF 文字（troika）、位图字体、遮挡处理 | CSS2D 数量一多就掉帧；地下标注还需要被地层正确遮挡 | ★★ |
| 交互细节 | Pointer Events、触摸、`setPointerCapture`、`passive` 监听、双击/长按 | 移动端和大屏触控的体验差异都在这 | ★★ |
| 资源类型 | 纹理、RenderTarget、环境贴图、`forceContextLoss` | 只 dispose geometry/material 还不够，纹理和离屏缓冲同样占显存 | ★★ |
| 可访问性 | `prefers-reduced-motion`、键盘操作、颜色对比度 | 演示页也要考虑；动画飞行可被关闭 | ★ |

### 12.3 L02 延伸：坐标背后的测绘知识

| 方向 | 要掌握什么 | 为什么 / 用在哪 | 优先级 |
|:--|:--|:--|:--|
| 椭球与高程 | WGS84 椭球参数（a=6378137 m，1/f≈298.257）、椭球高 vs 正高、大地水准面 EGM96/EGM2008 | 「海拔」和「椭球高」能差几十米，井口高程、地层海拔都受影响 | ★★★ |
| 地图投影 | Web 墨卡托、UTM、高斯-克吕格 3°/6° 分带、中央经线、带号 | 国内测绘成果常是高斯投影；跨带拼接、面积量算会踩坑 | ★★ |
| 坐标精度 | float32 抖动、RTC（relative-to-center）、局部原点 | 坐标值上百万米时 GPU 精度不够，模型会抖；大场景必须用局部坐标 | ★★★ |
| Cesium 进阶 | Entity vs Primitive、TerrainProvider、3D Tiles（b3dm/i3dm/pnts/glTF）、地下模式 | 课程只用了 Entity；数据量大时要换 Primitive/3D Tiles | ★★ |
| 相机体系 | `setView` 的 heading/pitch/roll、`flyTo`、`ScreenSpaceCameraController` 限制 | 地下视角、禁用户钻到地下、镜头巡演都要用 | ★★ |
| 数据服务 | WMTS/WMS、影像子域、CORS、服务 token、离线缓存 | 底图 403、跨域、内网离线是常见交付问题 | ★★ |
| 空间分析 | Turf 的缓冲区/距离/面积、球面测地线 vs 平面距离 | 井距、管线长度、避让分析不能直接拿平面勾股定理算 | ★★ |
| 数据治理 | 入库坐标系、展示层转换、坐标校验、井口补心海拔（KB） | 避免「一套数据多个坐标」，也避免读数存错基准 | ★★★ |

### 12.4 L03 延伸：钻井工程与轨迹计算

| 方向 | 要掌握什么 | 为什么 / 用在哪 | 优先级 |
|:--|:--|:--|:--|
| 测斜方法 | MWD/陀螺测斜、测点间隔、井斜/方位/工具面 | 课程是简化数据；真实数据有噪声、缺测点、仪器误差 | ★★ |
| 轨迹算法 | 最小曲率法（行业标准）、平衡正切法、曲率半径法、build & hold | 课程用中点角积分是教学简化；工程交付通常用最小曲率法 | ★★★ |
| 轨迹指标 | MD、TVD、TVDSS、水平位移、闭合方位、狗腿度 DLS、造斜率/扭方位率 | 甲方汇报和防碰分析都用这套指标，不只是画一根管子 | ★★ |
| 方位基准 | 真北 / 网格北 / 磁北、磁偏角、子午线收敛角 | 方位角差一点，井底位置差很多；必须先声明基准 | ★★★ |
| 数据格式 | WITSML、LAS、CSV、测斜表字段规范 | 对接钻井实时数据和录井/测井数据时会遇到 | ★★ |
| 多井表达 | 井眼管线的 LOD、实例化、共享材质、按需更新 | 几十口井同时显示时，TubeGeometry 数量会迅速吃性能 | ★★ |
| 防碰 | 分离系数、误差椭球、邻井距离扫描 | 井轨迹不只是一张图，钻井现场要用它做防碰决策 | ★ |

### 12.5 L04 延伸：地质建模与网格质量

| 方向 | 要掌握什么 | 为什么 / 用在哪 | 优先级 |
|:--|:--|:--|:--|
| 地层模型 | 层面、断层、不整合、尖灭、等厚图/等深图、地层柱 | 课程只有 4 层水平褶皱；真实地层有断层和缺失 | ★★ |
| 曲面插值 | IDW、克里金、RBF、样条、井分层约束 | 从多口井的层顶数据生成曲面，是「点→面」的核心 | ★★★ |
| 网格质量 | 流形/水密、法线、UV、绕序、顶点焊接（`mergeVertices`）、面数控制 | 剖面、剖切、CSG 都要求网格封闭且法线正确 | ★★ |
| BufferGeometry | `position/normal/uv/index`、`groups`、`drawRange`、TypedArray、显存估算 | 自定义几何是性能大头，顶点数翻倍显存也翻倍 | ★★ |
| 生成性能 | 复用缓冲区、避免逐帧重建、Web Worker 生成网格 | 大网格在主线程生成会卡住交互 | ★★ |
| 替代方案 | 高度场位移、Marching Cubes 等值面、体素/3D Tiles | 复杂地质体不是「两层网格 + 侧壁」能表达的 | ★ |
| 材质细节 | 透明排序、`depthWrite`、`polygonOffset`、`DoubleSide` 开销 | 层间共面会闪烁，透明地层会排序错乱 | ★★ |
| 地质配色 | 年代/岩性标准色、色盲友好、图例一致 | 汇报图要和行业习惯、二维剖面保持一致 | ★★ |

### 12.6 L05 延伸：裁剪原理与封口方案

| 方向 | 要掌握什么 | 为什么 / 用在哪 | 优先级 |
|:--|:--|:--|:--|
| 裁剪原理 | 片元级裁剪、`clippingPlanes`、`clipIntersection`、`clipShadows`、世界/局部平面 | 裁剪不是切开几何，只是丢弃片元，所以没有盖面 | ★★★ |
| 封口方案 | 模板缓冲、背面渲染补面、着色器封口、CSG（`three-bvh-csg`） | 生产级剖面必须封口，不同方案成本差异很大 | ★★★ |
| 剖面提取 | 平面与网格求交、交线提取、Marching Squares、色带生成 | 二维剖面图、剖面面积、地层对比都依赖交线 | ★★ |
| 剖面规范 | 垂向放大、基准线、比例尺、图例、层色、标注 | 地质剖面有行业表达习惯，不是随便画 | ★★ |
| 地下可视化 | 透明排序、深度提示、双面渲染、地下相机限制 | 地下场景常见「看穿」「排序错」问题 | ★★ |
| 性能细节 | 复用 Plane 只改 `constant`；只在 `clippingPlanes` 数量变化时 `needsUpdate`；避免逐帧改数组 | 滑杆拖动时卡顿，往往是材质频繁重编译 | ★★ |

### 12.7 L06 延伸：标注系统与交互设计

| 方向 | 要掌握什么 | 为什么 / 用在哪 | 优先级 |
|:--|:--|:--|:--|
| 标注选型 | CSS2D / Sprite / SDF 文字 / 位图字体，DOM 数量与重排成本 | 几十个标签用 CSS2D 很舒服，上千个就要换方案 | ★★★ |
| 遮挡与降噪 | 屏幕空间碰撞检测、优先级、聚合、淡入淡出、地形遮挡；CSS2DRenderer 每帧重写 `display`，隐藏要用 `object.visible` | 拉远后标签糊成一团是三维 GIS 的经典问题 | ★★★ |
| 相机动画 | 缓动函数、帧率无关、动画中断、正交相机 | 课程已实现基础飞行；复杂运镜还需要轨道/路径动画 | ★★ |
| 交互状态 | hover / active / focus / disabled，光标、键盘、触摸双击 | 「看起来能点」和「真的顺手」是两回事 | ★★ |
| 拾取进阶 | 屏幕空间包围盒命中、GPU 拾取、`Layers` 分组 | 标签本身是 DOM，不能只靠 Raycaster | ★★ |
| 动效规范 | 时长、缓动、减少动态效果（`prefers-reduced-motion`） | 演示给领导看，动画要稳、可打断、不眩晕 | ★ |
| 可访问性 | 键盘 Esc/Enter、焦点管理、对比度 | 大屏/桌面端也要能用键盘操作 | ★ |

### 12.8 L07 延伸：造价业务与数据表达

| 方向 | 要掌握什么 | 为什么 / 用在哪 | 优先级 |
|:--|:--|:--|:--|
| 造价构成 | 工程量清单、定额、综合单价、钻前/钻井/固井/测井/试油、井身结构、套管程序 | 不懂口径，图表再漂亮也是错的 | ★★★ |
| 成本模型 | 确定性测算 vs 蒙特卡洛、P10/P50/P90、敏感性分析、AFE | 领导关心「方案哪个省、风险多大」，不是一条曲线 | ★★ |
| 数据治理 | 单位（元/万元）、币种、通胀、地区系数、价格版本 | 口径不统一会导致「同一口井两个投资额」 | ★★★ |
| 图表能力 | ECharts 的 dataset、dataZoom、tooltip、坐标轴倒置、导出图片 | 课程只画了基础折线；汇报还需要交互和导出 | ★★ |
| 联动架构 | Pinia/状态管理、跨视图筛选、2D/3D 同源数据 | 选中一口井要同时驱动三维、卡片、图表、列表 | ★★★ |
| 数据一致性 | 三维层界与二维剖面共用同一曲面函数、同一单位、同一基准 | 课程文档反复强调：两边不一致，业务就不信 | ★★★ |
| 合规表达 | 「演示测算」标注、数据来源、审计追溯 | 造价数据敏感，不能把演示值当真实值对外 | ★★★ |
| 导出能力 | PNG/PDF/Excel、长图、打印适配 | 汇报场景的刚需 | ★ |

### 12.9 L08 延伸：性能工程

| 方向 | 要掌握什么 | 为什么 / 用在哪 | 优先级 |
|:--|:--|:--|:--|
| 性能模型 | CPU bound / GPU bound、draw call、overdraw、fill rate、状态切换 | 只看 FPS 不够，要知道瓶颈在哪 | ★★★ |
| 实例化进阶 | 每实例颜色/属性、包围球、实例拾取、`BatchedMesh` | 实例化后可选/可染色，才是真业务场景 | ★★★ |
| 合批与 LOD | `mergeGeometries`、`THREE.LOD`、impostor、billboard | 大量静态物体和远景井位需要不同策略 | ★★ |
| 剔除与分块 | 视锥剔除、`Layers`、分块加载/流式加载 | 大场景不能一次性全加载 | ★★ |
| 纹理优化 | KTX2/Basis 压缩、mipmap、各向异性、纹理图集 | 纹理显存往往比几何更先爆 | ★★ |
| 性能工具 | `renderer.info`、Spector.js、Chrome Performance、stats.js | 能定位到具体 draw call / shader | ★★ |
| 按需渲染细节 | damping 需要持续帧、controls `change`、FPS 采样、resize 失效 | 课程 TODO 的真实坑：按需渲染后阻尼/统计会「假死」 | ★★★ |
| 大场景精度 | RTC、局部原点、对数深度缓冲、z-fighting | 坐标上百万米后模型抖动、面闪烁 | ★★ |
| 移动端与容灾 | 上下文丢失恢复、显存上限、功耗、后台暂停 | 平板/手机演示时最常见 | ★ |

### 12.10 领域知识：石油、地质与数据标准

| 方向 | 要掌握什么 | 为什么 / 用在哪 | 优先级 |
|:--|:--|:--|:--|
| 石油工程 | 井型（直井/定向/水平）、井身结构、钻井阶段、完井、压裂、试油 | 不掌握就没法判断「这个三维效果有没有业务意义」 | ★★★ |
| 地质基础 | 地层年代、岩性、构造、断层、储层、盖层 | 配色、层序、剖面表达都依赖它 | ★★ |
| 数据标准 | WITSML、LAS、GeoJSON、3D Tiles、EPSG 坐标系编码 | 对接后端和第三方数据的基础 | ★★ |
| 造价业务 | 定额体系、清单计价、综合单价、费用构成 | 决定 L07 的模型是否可信 | ★★★ |
| 行业表达 | 图例、比例尺、指北针、深度基准、单位规范 | 汇报图「像不像专业的图」就靠这些 | ★★ |

### 12.11 工程化：从教学页到可交付模块

| 方向 | 要掌握什么 | 为什么 / 用在哪 | 优先级 |
|:--|:--|:--|:--|
| 组件拆分 | 场景层 / 数据层 / UI 层分离，composable 复用挂载与清理 | 避免一节课一个三千行文件；挂载/清理逻辑只写一次 | ★★★ |
| 状态管理 | Pinia、选中态、筛选态、跨组件联动 | 三维选中要驱动多个面板，不能靠事件满天飞 | ★★ |
| 构建配置 | Vite 分包、Cesium 资源/Worker、base path、CDN、`--max-old-space-size`、`emptyOutDir` | Cesium 配置错会白屏；docs 混放源文档，需防止构建清空 | ★★ |
| 测试 | Vitest 测轨迹/造价等纯函数，Playwright 做视觉回归 | 坐标、积分、造价公式最适合单元测试 | ★★ |
| 网络与安全 | CORS、token 管理、CSP、离线兜底 | 内网部署、底图鉴权、内容安全策略 | ★★ |
| 代码质量 | ESLint、类型检查、资源释放规范、Review 清单 | 3D 代码最容易「能跑但漏资源」 | ★★ |
| 文档与演示 | 每课「已给出/待完成/验收」、演示数据标注、操作说明 | 资产要能被人接手，而不是只有作者看得懂 | ★★ |

### 12.12 建议的补课顺序

1. **先跑通八课**，每课对照「验收点」自查。
2. **优先补 ★★★**：线性代数与矩阵、坐标/投影/高程基准、最小曲率法、造价口径、性能度量、Cesium×Three 双引擎同步、组件化架构。
3. **做项目时按需补 ★★**：Cesium Primitive/3D Tiles、剖切封口、标注降噪、InstancedMesh 进阶、ECharts 联动。
4. **长期再碰 ★**：CSG、Marching Cubes、体渲染、WITSML 实时对接、移动端容灾。

> 不要一上来就啃体渲染和 CSG。先把「坐标对、数据对、口径对、性能可观测」这四件事做扎实，三维效果才有业务价值。

### 12.13 Cesium × Three 双引擎视角同步（后续三维 GIS 必备）

> 结论：后续 M4/M5 大概率要 Cesium 管地球、Three 管井/地层。同步的核心不是「让两个相机差不多」，而是「让同一套位姿和投影在两个引擎里完全一致」。

**两种架构**：

| 架构 | 谁控制相机 | 适合 | 关键动作 |
|:--|:--|:--|:--|
| Cesium 主导 | Cesium | 地球/地形/影像为主，井与地层是叠加 | 每帧把 Cesium 相机矩阵搬给 Three |
| Three 主导 | Three | 局部工程场景为主，地球只是背景 | 每帧把 Three 相机位姿反算成 ECEF |

**坐标链**：

```
WGS84 经纬度 → Cartesian3（ECEF，米）→ ENU（东/北/天）→ Three（x=东, y=上, z=-北）
```

原点取区块中心，Three 用局部米制坐标，避免 float32 抖动。

**Cesium 主导的核心代码**：

```ts
const origin = Cesium.Cartesian3.fromDegrees(lon0, lat0, h0);
const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(origin);
const fixedToEnu = Cesium.Matrix4.inverse(enuToFixed, new Cesium.Matrix4());

// ENU(x东,y北,z天) → Three(x东,y上,z-北)
const threeFromEnu = new THREE.Matrix4().set(
  1, 0, 0, 0,
  0, 0, 1, 0,
  0,-1, 0, 0,
  0, 0, 0, 1,
);
const threeFromFixed = new THREE.Matrix4()
  .fromArray(Cesium.Matrix4.toArray(fixedToEnu))
  .premultiply(threeFromEnu);

function syncThreeCamera(): void {
  const cam = viewer.camera;
  const m = new THREE.Matrix4()
    .fromArray(Cesium.Matrix4.toArray(cam.inverseViewMatrix))
    .premultiply(threeFromFixed);

  m.decompose(threeCamera.position, threeCamera.quaternion, threeCamera.scale);

  const f = cam.frustum as Cesium.PerspectiveFrustum;
  threeCamera.fov = Cesium.Math.toDegrees(f.fovy);
  threeCamera.aspect = f.aspectRatio;
  threeCamera.near = f.near;
  threeCamera.far = f.far;
  threeCamera.updateProjectionMatrix();
  threeCamera.updateMatrixWorld();

  threeRenderer.render(threeScene, threeCamera);
}
viewer.scene.postRender.addEventListener(syncThreeCamera);
```

**必须记住的坑**：

1. 轴映射：ENU 的 y 是北、z 是天；Three 通常 y 向上，必须显式转换，否则模型会翻/转 90°。
2. 只同步 position 不够：俯仰、横滚会漂，必须同步完整矩阵或四元数。
3. 投影也要同步：fov、aspect、near、far 任一不一致，缩放速度和物体大小就会不同。
4. 两套 WebGL 上下文不共享深度：Three 叠层默认会穿透地形；需要遮挡时做深度纹理/共享深度，或把物体改成 Cesium Primitive。
5. 指针：overlay 设 `pointer-events: none`，拾取统一在 Cesium 或转发事件后用同一相机矩阵。
6. 渲染循环：在 Cesium `postRender` 同步渲染，或统一一个 RAF；按需渲染时两边共用 `invalidate()`。
7. 2D/Columbus 模式是正交投影，不能直接套透视相机公式。

**建议下一步做成 L09**：Cesium 地球 + 透明 Three 层 + 已知经纬度的盒子和 Cesium 点重合 + 切换两种相机控制权 + HUD 显示高度/FOV/aspect。验收标准是「旋转、缩放、倾斜时不漂移，盒子和点始终重合」。

> 当前进展：L09 已实现并验证，位置 `src/views/GisLearn/L09.vue`；Cesium 主导与 Three 主导两种模式均通过浏览器实测，见第 13 章。

---

## 13. L09 · 双引擎视角同步（已实现）

> 定位：M4/M5 的前置能力，让 Cesium 与 Three 看起来像同一个场景。
> 文件：`src/views/GisLearn/L09.vue`
> 状态：已实现并通过浏览器实测；Cesium 主导、Three 主导两种模式都能保持盒子重合。

### 13.1 已给出

- Cesium Viewer + Esri WGS84 影像 + 透明 Three 叠加层（`pointer-events: none`）
- 已知 ENU 原点、Cesium 盒子与点、Three 同尺寸线框盒子、坐标轴、地面网格
- 模式切换：Cesium 主导 / Three 主导 / 关闭同步
- HUD：模式、原点、相机高度、FOV/aspect、同步帧
- Cesium `postRender` 驱动 Cesium 主导；`requestAnimationFrame` 驱动 Three 主导
- `dispose()` 清理 viewer、renderer、监听、raf、Three 几何/材质

### 13.2 三个核心实现

**TODO 1：`buildFrame()` 建立 ENU → Three 轴映射**

```ts
const threeFromEnu = new THREE.Matrix4().set(
  1, 0, 0, 0,
  0, 0, 1, 0,
  0,-1, 0, 0,
  0, 0, 0, 1,
);
const threeFromFixed = new THREE.Matrix4()
  .fromArray(Cesium.Matrix4.toArray(fixedToEnu))
  .premultiply(threeFromEnu);

frame = { threeFromEnu, threeFromFixed };
```

**TODO 2：`syncThreeFromCesium()`**

- 用 `cam.inverseViewMatrix` 得到「相机 → ECEF」
- 左乘 `frame.threeFromFixed`，得到「相机 → Three」
- `decompose` 出 position / quaternion / scale
- 同步 fov、aspect、near、far，并 `updateProjectionMatrix / updateMatrixWorld`

```ts
const m = new THREE.Matrix4()
  .fromArray(Cesium.Matrix4.toArray(cam.inverseViewMatrix))
  .premultiply(frame.threeFromFixed);
m.decompose(threeCamera.position, threeCamera.quaternion, threeCamera.scale);

const f = cam.frustum as Cesium.PerspectiveFrustum;
threeCamera.fov = Cesium.Math.toDegrees(f.fovy);
threeCamera.aspect = f.aspectRatio;
threeCamera.near = f.near;
threeCamera.far = f.far;
threeCamera.updateProjectionMatrix();
threeCamera.updateMatrixWorld();
```

**TODO 3：`syncCesiumFromThree()`**

- 构造 `threeToEnu`（TODO 1 的逆映射）
- `camToFixed = enuToFixed * threeToEnu * threeCamera.matrixWorld`
- 从 `camToFixed` 取 position / rotation
- `direction = rotation * (0,0,-1)`，`up = rotation * (0,1,0)`
- `viewer.camera.setView({ destination, orientation: { direction, up } })`
- 把 Three 的 fov/aspect/near/far 写回 Cesium 的 `PerspectiveFrustum`

### 13.3 实现顺序与验收（复习用）

1. 先做实现 1，确认轴映射：Three 的 x=东、y=上、z=-北。
2. 再做实现 2，用「Cesium 主导」把 Three 线框盒子和 Cesium 盒子对齐。
3. 最后做实现 3，用「Three 主导」反向控制 Cesium。

验收：

- Cesium 盒子与 Three 线框盒子重合；
- 切换两种模式时视角连续、不跳变；
- 旋转、缩放、倾斜时盒子不漂移；
- 卸载后无监听、raf、GPU 资源残留。

**实测结果**：

- Cesium 主导：16 个盒子角点投影偏差最大 0 px；
- 切到 Three 主导：高度、FOV、aspect、相机位姿均无变化，跳变 0 px；
- Three 主导滚轮：Cesium 高度 2200 → 2092.5 → 1273.1 → 861.7 m，盒子仍 0 px 偏差；
- 关闭同步：Cesium 仍可滚轮缩放，Three 冻结不跟随，符合预期；
- 无控制台报错。

### 13.4 关键坑

- 只同步 position → 俯仰/横滚漂移，必须同步完整位姿。
- 不同步 fov/aspect/near/far → 缩放速度和物体大小不一致。
- 两套 WebGL 上下文不共享深度 → Three 叠层会穿透地形。
- overlay 不设 `pointer-events: none` → Cesium 收不到鼠标。
- ECEF 百万级坐标塞进 float32 → 模型抖动，必须用局部原点。
- 2D/Columbus 是正交投影，不能直接套透视相机公式。

---

## 14. 验证记录（L05–L09 修复后 + 工程化收尾）

| 验证项 | 方式 | 结果 |
|:--|:--|:--|
| 类型检查 | `pnpm type-check` | 通过，无类型错误 |
| 单元测试 | `pnpm test` | 2 个测试文件、7 个用例全部通过（L03 轨迹 3 个、L07 造价 4 个） |
| L05 页面 | Vite dev server + 浏览器实测 | PASS：页面正常渲染 5 层块体；「裁剪（空壳）」→「裁剪（无盖面）」；「重建（封口）」→「重建（封口）」；「重置」→「未剖切」，滑杆回 0，三角面恢复 60；无 Vite 错误遮罩 |
| L06 页面 | Vite dev server + 浏览器实测 | PASS：6 个 CSS2D 标注；初始 5/6（CX-1 被距离降噪）；悬停 CX-2 后 HUD 更新且光标变 pointer；双击 CX-3 后选中并平滑聚焦，相机距离 854 → 260 m；Esc 取消选中；无控制台报错 |
| L07 页面 | Vite dev server + 浏览器实测 | PASS：Y 轴井深 0→3500 向下增长，X 轴累计投资；切换 CX-1/CX-2/CX-3 指标同步变化（1549/1836/2529 万元）；曲线末端与卡片一致；无错误遮罩 |
| L08 页面 | Vite dev server + 浏览器实测 | PASS：独立 Mesh 时 Draw calls 10001；勾选 InstancedMesh 后降到 2；取消勾选恢复 10001；拖动时 FPS 更新（0→40→22）；无错误遮罩 |
| L09 页面 | Vite dev server + 浏览器实测 | PASS：Cesium 主导 16 角点最大偏差 0 px；切 Three 主导跳变 0 px；滚轮 2200→2092.5→1273.1→861.7 m 仍重合；关闭同步后 Cesium 可操作、Three 冻结；无错误遮罩 |
| 生产构建 | `pnpm build:dist` | 通过，17.9 s（Node 24.9.0 + `--max-old-space-size=8192`） |
| 构建清空风险 | `vite.config.ts` | `outDir: docs` 时设置 `emptyOutDir: false`，避免清空学习路线、课程笔记和 Cesium 静态资源 |

> 结论：L05–L09 的功能与交互均已通过开发服务器实测，类型检查与单元测试通过。最初的 `npm run build` 崩溃是默认堆内存不足，不是代码错误；构建脚本已加 8 GB 堆上限，并新增 `build:dist` 用于本地验证。

### 13.1 常用命令

| 命令 | 说明 |
|:--|:--|
| `pnpm dev` | 启动开发服务器 |
| `pnpm type-check` | 运行 `vue-tsc --noEmit` |
| `pnpm test` | 运行 Vitest 单元测试 |
| `pnpm test:watch` | 监听模式跑测试 |
| `pnpm build:dist` | 构建到 `dist`，适合本地验证 |
| `pnpm build` | 构建到 `docs` 部署目录；不会清空源文档 |
