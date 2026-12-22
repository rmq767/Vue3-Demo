# Vue3-Demo

> 基于 **Vue 3 + TypeScript + Vite** 的前端技术演示合集，覆盖三维地图、三维渲染、二维地图、Canvas 组态、动画、流程图、AI 对话等场景。
>
> 路由根据 `src/views/` 目录结构**自动生成**，例如 `src/views/Cesium/Gis/index.vue` 对应路由 `/#/Cesium/Gis/index`，首页 `/#/home` 汇总了全部页面入口。

## 技术栈

| 类别 | 技术/库 |
|:--|:--|
| 框架 | Vue 3 + TypeScript |
| 构建 | Vite 5 |
| UI | Element Plus + @element-plus/icons-vue |
| 三维地图 | Cesium |
| 三维渲染 | Three.js |
| 二维地图 | Leaflet |
| Canvas 2D | Leafer UI |
| 动画 | GSAP |
| 流程图 | LogicFlow + @logicflow/extension |
| 代码编辑器 | CodeMirror 6 |
| 拖拽布局 | gridstack.js |
| 图表 | ECharts |
| 地理计算 | @turf/turf、coordtransform |
| 虚拟滚动 | vue-virtual-scroller |
| Markdown | markdown-it + highlight.js |
| 流式请求 | @microsoft/fetch-event-source |
| 语音录制 | RecordRTC |
| HTTP | Axios |
| 其他 | uuid、html2canvas |
| 测试 | Vitest |

## 功能模块

### 智慧气田与数字井场

| 路由 | 说明 |
|:--|:--|
| `/GisPro` | **川西气田数字孪生大屏**：Cesium 卫星影像底座 + Three 地面气田，区块 / 井 / 平台 / 站库 / 集输管网图层，管网流向动画、亮暗双主题、单井井轨迹、5 章巡演与告警演练 |
| `/GisMix` | **数字井场**：Cesium 管地球与相机、Three 管局部场景，加载 `pumpjack / tankfarm / flare` GLB 模型，支持底图切换、ENU 坐标轴、设施点选详情、场区面积 / 管线长度 / FPS 等 HUD 指标 |
| `/Cesium/Gis/index` | **智慧气田三维 GIS**：深色科技风气田 GIS，区块 / 井 / 平台 / 管道图层、搜索定位、点击详情、井轨迹地下透视、距离测量、二三维切换、双底图与实时告警模拟 |

- `GisPro` 页面位于 `src/views/GisPro.vue`，引擎、场景、面板与设计 token 在 `src/components/GisPro`；演示数据为固定种子生成（`src/components/GisPro/data/chuanxi.ts`）。
- `GisMix` 页面位于 `src/views/GisMix.vue`，场景与设施构建在 `src/components/GisMix`，使用 `public/models/gismix` 下的三类 GLB 模型。
- `Cesium/Gis/index` 页面数据与子组件位于 `src/components/GisMap`，底图支持高德矢量与卫星影像切换。
- 技术路线、二维/三维实现方式与开源许可说明见 [docs/GIS技术路线.md](docs/GIS技术路线.md)，引擎选型依据见 [docs/GIS引擎选型决策.md](docs/GIS引擎选型决策.md)。

### Three.js 三维渲染

| 路由 | 说明 |
|:--|:--|
| `/Three/gltf` | **仿真资产查看**：加载井口采油树模型，支持部件显隐、聚焦设备、自动旋转与模型信息读数 |
| `/Three/welllearn` | **井筒温压教学**：井筒 3D / 平面视图切换，流体温度、压力两类剖面的可视化与指标读取 |
| `/Three/wellschematic` | **井身结构示意**：二维 / 三维视图，结构、流体压力、流体温度标签页，支持轴测 / 正视 / 侧视 / 俯视视角，演示数据（非真实工区） |

- `Three/gltf` 的模型来自 `public/models/wellhead-assembly.glb`，部件显隐与读数逻辑在 `src/views/Three/gltf/core/viewer.ts`。
- `Three/welllearn` 的数据、轨迹、管段与场景逻辑在 `src/views/Three/welllearn/shared`，页面包含 `Stage3D` 与 `PlanarPreview` 两个子视图。
- `Three/wellschematic` 的井身数据、测斜轨迹、剖面与标注布局在 `src/views/Three/wellschematic/core`，组件在 `components/`。

### 地理信息综合实战课程

| 路由 | 说明 |
|:--|:--|
| `/GisCapstone/C00` ~ `/GisCapstone/C06` | **GisCapstone 课程**：阶段 0 技术选型与工程基线、阶段 1 数据接入与坐标归一、阶段 2 底图与瓦片服务、阶段 3 三维渲染管线（Cesium × Three 双引擎）、阶段 4 空间分析与几何算法、阶段 5 性能与规模化、阶段 6 工程化交付 |

- 页面位于 `src/views/GisCapstone`，纯函数与 Cesium 适配逻辑拆分在 `shared/`，配有对应单元测试（`src/views/GisCapstone/shared/*.test.ts`）。
- 课程采用**模板模式**：页面骨架、交互、可视化与样例数据由工程提供，核心实现函数保留为待补全的练习。
- 坐标系转换、ENU 局部坐标、空间分析、瓦片计算等算法可单独运行测试验证。

### GisLearn 教学课程

| 路由 | 说明 |
|:--|:--|
| `/GisLearn/L01` ~ `/GisLearn/L14` | **Three.js 与 GIS 递进课程**：渲染闭环与拾取、坐标与底图对齐、井轨迹、地层体建模、剖切与封口、标注与相机、造价语义联动、工程化与性能、双引擎视角同步、三维拾取与图表联动、任意剖切线与剖面、井身结构与完井段、glTF 模型加载与场景适配、模型部件拾取与高亮 |

- 课程页面位于 `src/views/GisLearn`，公共样式与工具在 `shared/`，学习笔记见 [docs/GisLearn课程笔记.md](docs/GisLearn课程笔记.md)。

### GisStudio 要素绘制与渲染

| 路由 | 说明 |
|:--|:--|
| `/GisStudio/paint` | **要素绘制**：在二维地图上绘制点 / 线 / 面，支持撤销、自相交校验，并保存绘制结果到本地存储 |
| `/GisStudio/preview` | **要素预览**：读取绘制数据或直接输入 GeoJSON，渲染点线面要素 |
| `/GisStudio/glbPreview` | **GLB 油田仿真**：读取同一份要素数据，将点映射为井场与抽油机、线映射为集输管道、面映射为区块范围 |

- 页面位于 `src/views/GisStudio`，画布、解析、绘制与渲染逻辑在 `src/components/GisStudio`；油田布局与模型加载在 `src/components/OilField`，使用 `public/models/oilfield` 下的 GLB 模型。

### Cesium 基础示例

| 路由 | 说明 |
|:--|:--|
| `/Cesium/getData` | 画点线面并生成数据 |
| `/Cesium/drawData` | 根据数据渲染点线面 |

### Leaflet 二维 GIS

| 路由 | 说明 |
|:--|:--|
| `/Leaflet/index` | **气田二维 GIS**：多套底图（GCJ-02 / WGS84 自动对齐）、区块 / 井 / 站库 / 管线图层、标签分级防碰撞、搜索、详情、双击井进入 2D 井轨迹剖面 |

- 页面位于 `src/views/Leaflet`，坐标、底图、图层与 HUD 逻辑拆在 `geo.ts`、`baseMaps.ts`、`fieldLayers.ts`、`useLeafletField.ts` 与 `components/` 中。

### Leafer Canvas 2D 井场组态

| 路由 | 说明 |
|:--|:--|
| `/Leafer/index` | **井场集输管网组态图**：设备 / 管线点选、拖拽重排与正交管线自动重连、鼠标中心缩放、参数编辑、流动动画与整图 PNG 导出 |

- 页面位于 `src/views/Leafer/index.vue`，绘制逻辑拆在 `theme / routing / scene / camera / interaction / export-png` 模块，仅使用 `leafer-ui`。
- 键盘：`F` 适应画布、`+ / -` 缩放、`Esc` 取消选择；按住空格或拖拽空白处平移。

### 流程图

| 路由 | 说明 |
|:--|:--|
| `/LogicFlow/index` | LogicFlow 流程图（节点配置：动作设置、边界设置、审批设置、开始流程） |

### 动画

| 路由 | 说明 |
|:--|:--|
| `/GSAP/scroll-cinematic` | 电影感滚动叙事：星尘画布、固定光球、引力轨道、横向章节与圆形黎明揭示 |

### 编辑器

| 路由 | 说明 |
|:--|:--|
| `/FnEditor/index` | contenteditable 实现插入标签的输入框 |
| `/RulesEditor/index` | CodeMirror 6 公式编辑器 |

### 布局 & UI

| 路由 | 说明 |
|:--|:--|
| `/DragLayout/index` | 拖拽网格布局（gridstack.js，支持持久化与属性面板） |

### AI 对话

| 路由 | 说明 |
|:--|:--|
| `/SSE/chat` | **SSE 流式 AI 对话**：会话管理、虚拟滚动、流式输出（需要本地 `/api/chat` 服务） |

### 语音识别

| 路由 | 说明 |
|:--|:--|
| `/Voice/index` | **语音录制与识别**：录音、试听、下载 WAV 与语音识别接口 |

## 文档

- [docs/CesiumThree技术手册.md](docs/CesiumThree技术手册.md)
- [docs/GisLearn课程笔记.md](docs/GisLearn课程笔记.md)
- [docs/GIS技术路线.md](docs/GIS技术路线.md)
- [docs/GIS引擎选型决策.md](docs/GIS引擎选型决策.md)

## 开发 & 构建

```bash
# 安装依赖
pnpm install

# 启动开发服务器
pnpm dev

# 类型检查
pnpm type-check

# 单元测试
pnpm test

# 构建生产版本（输出到 docs/）
pnpm build

# 预览构建结果
pnpm preview
```
