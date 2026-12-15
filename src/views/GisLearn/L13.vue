<!-- prettier-ignore -->
/**
 * L13 · glTF 模型加载与场景适配（已实现）
 *
 * ============ 这一课到底在干什么（人话版） ============
 *
 * 前面的井、地层、套管都是代码算出来的几何。
 * 真实项目里，井口装置、压缩机、阀门、站房，通常是美术/建模软件
 * 导出的 glTF / glb 模型，直接加载进来用。
 *
 * 一个 .glb 文件里通常装着三样东西：
 *   1. 场景树（节点、层级、名字）
 *   2. 几何（顶点、法线、UV、索引）
 *   3. 材质 + 贴图（albedo / normal / roughness / metalness …）
 *
 * GLTFLoader 负责把 .glb 解析成 Three 的 Object3D，但「加载出来」不等于「能用」：
 *   - 模型可能不在原点；
 *   - 模型可能特别大或特别小；
 *   - 模型可能悬空或陷进地里；
 *   - 相机可能太近/太远，看不全。
 *
 * 所以本课分两步：
 *   加载：GLTFLoader 把文件变成场景树（已给出）
 *   适配：归一化 + 取景（本课已实现）
 *
 * ============ 三个关键概念 ============
 *
 * 1) GLTF / GLB
 *    可以把它想成「3D 界的 HTML」：JSON 描述节点和材质，二进制存几何和贴图。
 *    .glb 是把 JSON + 二进制 + 贴图打包成一个文件，方便传输。
 *
 * 2) Box3（轴对齐包围盒）
 *    一个能把模型整个包住的长方体。
 *    用它量出 size（多大）、center（中心在哪）、min/max（最低/最高点）。
 *
 * 3) PBR 环境
 *    金属材质靠「反射环境」才像金属；没有环境贴图，金属会发黑。
 *    本课用 RoomEnvironment 烘一张室内摄影棚环境，配合 ACES 色调映射，
 *    高光不会死白，暗部不会糊死。
 *
 * ============ 已给出 / 本课实现 ============
 *
 * 已给出：
 *   - 渲染器、相机、OrbitControls、灯光、阴影
 *   - PBR 环境（PMREM + RoomEnvironment）、ACES 色调映射
 *   - GLTFLoader 加载、贴图各向异性、节点/三角面/贴图统计
 *   - 加载/失败遮罩、重新加载、资源释放
 *
 * 核心 1：normalizeModel
 *   把模型居中、缩放到目标尺寸、底面落到 y = 0。
 *
 * 核心 2：fitCameraToObject
 *   根据模型包围球算相机距离，让模型完整落在画面里。
 *
 * ============ 验收标准 ============
 *
 * - 模型能完整显示，不黑、不透明、不丢贴图；
 * - 模型居中，底面贴地，尺寸在 18 m 左右；
 * - 点「重新取景」后模型完整落在画面里；
 * - 切换页面无 WebGL 报错，显存不持续增长。
 *
 * ============ 代码阅读顺序 ============
 *
 *   1. setupRenderer / setupScene   先把「舞台」搭起来（渲染器、相机、灯光、环境）
 *   2. loadModel                    把模型放进来，顺便统计面数/贴图
 *   3. normalizeModel / fitCamera   把模型摆正、把镜头摆好（本课两个核心函数）
 *   4. reload / refit               两个按钮入口，把上面几步串起来
 *   5. disposeObject / dispose      卸载时把几何、材质、贴图、显存还回去
 *   6. onMounted / onBeforeUnmount  生命周期：什么时候创建、什么时候销毁
 */
<template>
  <!--
    页面结构（和前面几课一致）：
      .lesson-stage  铺满整屏的 3D 画布容器，renderer 的 canvas 会挂进来
      .lesson-side   浮在画布右上角的说明面板
    先 3D 后面板，DOM 顺序天然保证面板盖在 canvas 上面。
  -->
  <div class="lesson-page">
    <!-- canvas 宿主：宽高由 CSS 决定，脚本里用 ResizeObserver 跟着它同步渲染尺寸 -->
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-side">
      <header class="lesson-card-head">
        <h1>L13 · glTF 模型加载与场景适配</h1>
        <span>GLTFLoader · PBR · 归一化 · 取景</span>
      </header>

      <!-- status 会经历 未加载 → 加载中 → 已加载/失败；第二个是固定标签，说明用的是内置示例模型 -->
      <div class="l13-badges">
        <span class="l13-badge">{{ status }}</span>
        <span class="l13-badge l13-badge-warn">演示模型</span>
      </div>

      <!--
        三个加载统计，全部由 loadModel 里的 traverse 算出来：
          节点   = 场景树里所有 Object3D 的数量（含 Group 等空节点）
          三角面 = 所有 Mesh 的索引数 / 3
          贴图   = 带 map 的材质数量
        这三项是判断「模型重不重」最直观的指标。
      -->
      <div class="lesson-metrics">
        <div>
          <span>节点</span>
          <strong>{{ nodeCount }}</strong>
        </div>
        <div>
          <span>三角面</span>
          <strong>{{ triangleText }}</strong>
        </div>
        <div>
          <span>贴图</span>
          <strong>{{ textureCount }}</strong>
        </div>
      </div>

      <!-- 加载耗时来自 performance.now() 的差值；尺寸和缩放倍数由 normalizeModel 写回 -->
      <div class="lesson-field">
        <span>加载耗时</span>
        <strong>{{ loadMs > 0 ? `${loadMs.toFixed(0)} ms` : "—" }}</strong>
      </div>
      <div class="lesson-field">
        <span>模型尺寸</span>
        <strong>{{ sizeText }}</strong>
      </div>
      <div class="lesson-field">
        <span>归一化缩放</span>
        <strong>{{ scaleText }}</strong>
      </div>

      <!--
        两个按钮的区别：
          重新加载 = 释放旧模型 → 重新请求 glb → 归一化 → 取景（会重新走网络和解析）
          重新取景 = 只根据当前模型重算相机位置（模型没变，只是想回到能看全的视角）
      -->
      <div class="l13-actions">
        <button class="lesson-btn" @click="reload">重新加载</button>
        <button class="lesson-btn" @click="refit">重新取景</button>
      </div>

      <ul class="lesson-tasks">
        <li>normalizeModel：居中 / 缩放 / 落地</li>
        <li>fitCameraToObject：按包围球算距离</li>
        <li>观察：模型太大/太小/悬空时怎么修</li>
        <li>观察：环境贴图对金属材质的影响</li>
      </ul>

      <p class="l13-hint">
        模型：public/models/wellhead-assembly.glb。
        如果画面里看不到模型，先检查控制台是否有 404 或解析错误。
      </p>
    </aside>

    <!--
      遮罩层放在 aside 之后，DOM 顺序保证它盖住画布。
      v-if / v-else-if 三态：失败 > 加载中 > 什么都不显示。
    -->
    <div v-if="error" class="l13-overlay">
      <strong>模型加载失败</strong>
      <p>{{ error }}</p>
    </div>
    <div v-else-if="!ready" class="l13-overlay">
      <strong>正在加载 GLB…</strong>
      <p>{{ MODEL_URL }}</p>
    </div>

    <!-- 底部操作提示；公共样式里已设 pointer-events: none，不会挡住 3D 交互 -->
    <div class="lesson-tip">拖拽旋转 · 滚轮缩放 · 右键平移</div>
  </div>
</template>

<script setup lang="ts">
// —— Vue 部分 ——
// ref：把 3D 里的数字/状态同步到面板（值变了模板自动刷新）
// computed：triangleText 这种「由状态推导出来的显示文本」
// onMounted / onBeforeUnmount：3D 资源必须在组件挂载后创建、卸载前销毁
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

// —— Three 核心库 ——
import * as THREE from "three";

// —— Three 官方扩展（不在核心里，按需从 examples/jsm 引入）——
// OrbitControls：鼠标交互（左键旋转 / 滚轮缩放 / 右键平移）
// GLTFLoader：把 .glb / .gltf 解析成 THREE.Object3D 场景树
// RoomEnvironment：内置的「摄影棚」环境场景，用来烘 PBR 环境贴图
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * public/models 下的静态资源。
 *
 * 为什么用 document.baseURI 拼？
 * Vite 打包后页面可能部署在子路径下（例如 /demo/），
 * 直接写 "/models/xxx.glb" 会跑到域名根目录，模型就 404 了。
 */
const MODEL_URL = new URL("models/wellhead-assembly.glb", document.baseURI)
  .href;
// 对应 public/models/wellhead-assembly.glb：
// public 下的文件不参与打包分析，构建时原样拷到产物根目录，所以用相对 URL 访问。

/** 归一化后的目标尺寸：模型最长边缩放到 18 m 左右 */
const TARGET_SIZE = 18;

// —— 界面状态（响应式，改了模板会自动更新）——
const hostRef = ref<HTMLDivElement>(); // canvas 宿主 DOM
const status = ref("未加载"); // 徽标文字：未加载 / 加载中 / 已加载 / 失败
const error = ref(""); // 失败原因；非空时显示错误遮罩
const ready = ref(false); // 模型是否已进场景；false 且没 error 时显示加载遮罩

// —— 模型统计（只用于面板展示，不参与 3D 计算）——
const nodeCount = ref(0); // 场景树节点数
const triangleCount = ref(0); // 三角面总数
const textureCount = ref(0); // 带贴图的材质数量
const loadMs = ref(0); // 从发请求到解析完成的耗时
const sizeText = ref("—"); // 归一化后的尺寸，如 "18.0 × 9.2 × 6.4 m"
const scaleText = ref("—"); // 归一化缩放倍数，如 "0.37×"

// 三角面数量通常上万，加千分位更易读；为 0 时显示「—」，避免误以为模型没面
const triangleText = computed(() =>
  triangleCount.value > 0 ? triangleCount.value.toLocaleString("zh-CN") : "—",
);

// —— 3D 运行时对象 ——
// 全部用普通变量、不放 ref：Three 的对象内部引用关系复杂，
// 被 Vue 的 Proxy 包一层既没必要，还容易出兼容/性能问题。
// 约定：dispose() 里统一置 null，代表「场景已拆干净」。
let renderer: THREE.WebGLRenderer | null = null; // 渲染器（持有 canvas 和 WebGL 上下文）
let scene: THREE.Scene | null = null; // 场景根节点
let camera: THREE.PerspectiveCamera | null = null; // 透视相机
let controls: OrbitControls | null = null; // 鼠标交互控制器
let observer: ResizeObserver | null = null; // 监听宿主尺寸，同步相机比例
let rafId = 0; // requestAnimationFrame 的句柄，卸载时用来 cancel

// PBR 环境相关：
// pmrem 把普通环境场景「预过滤」成适合金属反射的贴图，用完即可 dispose；
// environment 是烘出来的环境贴图，赋给 scene.environment 全局生效。
let pmrem: THREE.PMREMGenerator | null = null;
let environment: THREE.Texture | null = null;

// 当前加载的模型根节点；重新加载/卸载时要靠它找到旧模型并释放
let modelRoot: THREE.Group | null = null;

/** 已给出：渲染器 + PBR 输出设置 */
function setupRenderer(host: HTMLElement): void {
  renderer = new THREE.WebGLRenderer({
    antialias: true, // 开抗锯齿：细管、格栅的边缘不会有锯齿
    powerPreference: "high-performance", // 有独显时优先用独显
    stencil: false, // 本课不用模板缓冲，关掉省一点显存
  });
  // 像素比封顶 1.5：高分屏原生 2~3 倍像素，全量渲染填充压力成倍增加，
  // 1.5 是清晰度和性能的折中。
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(host.clientWidth || 1, host.clientHeight || 1);

  // 三件套：开阴影 → 用 ACES 色调映射压高光 → 输出 sRGB 色彩空间。
  // 少任何一件，PBR 材质都会发灰、发黑或高光死白。
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap; // 软阴影，边缘不硬
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // 电影级色调映射
  renderer.toneMappingExposure = 1.05; // 整体亮度微调
  renderer.outputColorSpace = THREE.SRGBColorSpace; // 按 sRGB 输出，避免整体偏暗

  // renderer 自己创建的 canvas 要手动挂到宿主上，否则页面上什么都看不到
  host.appendChild(renderer.domElement);
}

/** 已给出：环境贴图 + 场景 */
function setupScene(): void {
  if (!renderer) return;

  scene = new THREE.Scene();
  // 浅灰蓝背景：和页面底色接近，模型边缘不会「贴死」在背景上
  scene.background = new THREE.Color("#e9eef2");

  // 用内置「摄影棚」场景烘一张环境贴图：
  // 金属材质会反射它，粗糙材质会用它做环境光。
  pmrem = new THREE.PMREMGenerator(renderer);
  // RoomEnvironment 是一个只有墙和灯的虚拟摄影棚；
  // 第二个参数 0.04 是模糊度，越大反射越柔和（像磨砂金属）。
  environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  // 赋给 scene.environment 后，所有 PBR 材质自动拿它做环境光/反射，
  // 不需要逐个材质设置 envMap。
  scene.environment = environment;

  camera = new THREE.PerspectiveCamera(
    38, // fov：38° 比默认 50° 更「长焦」，透视变形小、看着更稳
    (renderer.domElement.clientWidth || 1) /
      (renderer.domElement.clientHeight || 1),
    0.1, // near：归一化后模型约 18 m，0.1 足够近
    400, // far：留足余量，相机拉到最远 90 m 也不会把模型裁掉
  );
  // 默认视角：先给一个能看见原始模型的位置。
  // 真正合适的取景由 fitCameraToObject 算，不依赖这个固定值。
  camera.position.set(18, 12, 20);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; // 惯性：松手后还会滑一段，手感更顺
  controls.dampingFactor = 0.08; // 阻尼系数，越小滑得越久
  controls.maxPolarAngle = Math.PI * 0.86; // 限制俯仰角，别转到地面以下
  controls.minDistance = 1.2; // 最近推到 1.2 m，再近会穿模
  controls.maxDistance = 90; // 最远拉到 90 m，再远模型就是个小点
  // target 是「相机看向的点」，不是相机位置；略微向下让模型偏画面中上
  controls.target.set(0, -1.5, 0);
  // 改完 target / position 必须 update，否则阻尼下一帧会把相机拉回去
  controls.update();

  // 三点布光：主光定阴影方向，补光提暗面，轮廓光勾边。
  // 都是平行光：位置只决定方向，强度不随距离衰减，适合 18 m 这种尺度。
  const key = new THREE.DirectionalLight(0xfff2e2, 2.6);
  key.position.set(9, 14, 7);
  key.castShadow = true;
  // 阴影贴图 2048²：清晰度和显存的平衡点
  key.shadow.mapSize.set(2048, 2048);
  // 阴影相机的可视范围要罩住 18 m 的模型（±14 留了余量）：
  // 范围太小阴影会被裁掉，范围太大又会让阴影变糊。
  key.shadow.camera.left = -14;
  key.shadow.camera.right = 14;
  key.shadow.camera.top = 14;
  key.shadow.camera.bottom = -14;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 60;
  // bias 微调阴影深度，normalBias 沿法线推一点距离，
  // 两者都是为了消除「阴影痤疮」（表面上的条纹噪点）。
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  scene.add(key);

  // 补光：偏冷的弱光，放在左后方，把主光照不到的面提起来
  const fill = new THREE.DirectionalLight(0xd7e6ff, 0.8);
  fill.position.set(-10, 6, -8);
  scene.add(fill);

  // 轮廓光：从正面偏右打，让模型边缘有一道亮边，和背景分得开
  const rim = new THREE.DirectionalLight(0xffffff, 0.6);
  rim.position.set(-4, 3, 12);
  scene.add(rim);

  // 半球光：天空色 + 地面色，补一层无方向的环境光，暗部不会纯黑
  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x4a453e, 0.5));

  // 40 m 网格做地面参照：没有它很难判断模型到底是 2 m 还是 20 m
  const grid = new THREE.GridHelper(40, 40, 0xa8bcc7, 0xdae5ea);
  scene.add(grid);
}

/** 已给出：加载 GLB，并把贴图/阴影/统计处理好 */
async function loadModel(): Promise<THREE.Group> {
  if (!renderer) throw new Error("renderer 还没初始化");

  // 每次加载前重置界面状态：清掉上一次的错误，遮罩回到「加载中」
  status.value = "加载中";
  error.value = "";
  ready.value = false;
  loadMs.value = 0;

  const startedAt = performance.now(); // 开始计时（网络 + 解析都算在内）
  const loader = new GLTFLoader();
  // loadAsync 是 load 的 Promise 版：解析失败会 throw，
  // 由外层 reload() 的 try/catch 接住并显示错误遮罩。
  const gltf = await loader.loadAsync(MODEL_URL);
  // gltf.scene 是模型根节点（Group）；gltf.scenes 可能有多个，本课只用第一个
  const root = gltf.scene;

  // 遍历整棵场景树（traverse 会递归所有子节点），一边统计一边设置
  // 注意：节点数包含 Group/空节点；三角面、贴图只统计 Mesh
  let nodes = 0;
  let triangles = 0;
  let textures = 0;

  root.traverse((node) => {
    nodes += 1;
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return; // 只有 Mesh 才谈得上几何和材质

    // glb 里未必开了阴影，这里统一替模型打开：
    // castShadow = 自己投影；receiveShadow = 接收别人的投影
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const geometry = mesh.geometry as THREE.BufferGeometry;
    // 三角形数 = 索引数 / 3；没有索引时退化成顶点数 / 3
    triangles +=
      (geometry.getIndex()?.count ?? geometry.attributes.position.count) / 3;

    const material = mesh.material as THREE.MeshStandardMaterial;
    if (material?.map) {
      // 各向异性过滤：斜着看大平面时贴图不糊；上限由显卡决定，取最大值即可
      material.map.anisotropy = renderer!.capabilities.getMaxAnisotropy();
      // anisotropy 属于采样器参数，改完必须标记 needsUpdate 才会重新上传 GPU
      material.needsUpdate = true;
      textures += 1;
    }
  });

  scene?.add(root);
  // 记下根节点：重新加载/卸载时靠它移除并释放，否则旧模型会一直占显存
  modelRoot = root;

  // 统计结果写回响应式 ref，面板自动刷新
  nodeCount.value = nodes;
  triangleCount.value = Math.round(triangles); // 取整，避免出现半个三角形
  textureCount.value = textures;
  loadMs.value = performance.now() - startedAt;
  ready.value = true; // 隐藏「正在加载」遮罩
  status.value = "已加载";

  return root;
}

/**
 * =====================================================================
 * 核心 1：模型归一化
 * =====================================================================
 *
 * 输入：root —— GLTFLoader 加载出来的场景根节点
 *
 * 目标：
 *   1. 让模型的「最长边」等于 TARGET_SIZE（18 m）；
 *   2. 把模型在 x / z 方向居中；
 *   3. 把模型最低点抬到 y = 0（落地，而不是悬空/陷地）。
 *
 * 建议步骤：
 *
 *   1. 先量原始包围盒：
 *        const box = new THREE.Box3().setFromObject(root);
 *        const size = box.getSize(new THREE.Vector3());
 *        const center = box.getCenter(new THREE.Vector3());
 *
 *   2. 算缩放：
 *        const maxSide = Math.max(size.x, size.y, size.z);
 *        const scale = TARGET_SIZE / maxSide;
 *        root.scale.setScalar(scale);
 *
 *   3. 缩放后包围盒会变，必须重新量一次：
 *        const box2 = new THREE.Box3().setFromObject(root);
 *        const center2 = box2.getCenter(new THREE.Vector3());
 *
 *   4. 平移：
 *        root.position.x -= center2.x;
 *        root.position.z -= center2.z;
 *        root.position.y -= box2.min.y;  // 最低点贴到 y = 0
 *
 *   5. 更新界面：
 *        sizeText.value = ...
 *        scaleText.value = scale.toFixed(2) + "×"
 *
 * 常见坑：
 *   - 不要只缩放不重新量包围盒：缩放后旧的 box 已经不准了；
 *   - 不要用 position.y -= center.y 来落地，那样是「中心贴地」，
 *     模型会有一半埋到地下；要用 box.min.y；
 *   - 如果模型自身带旋转/父级变换，setFromObject 会自动算进去；
 *   - 模型很大时相机 near/far 也要跟着调，否则会被裁掉。
 *
 * 提示：
 *   const box = new THREE.Box3().setFromObject(root);
 *   const size = box.getSize(new THREE.Vector3());
 *   const maxSide = Math.max(size.x, size.y, size.z);
 *   const scale = TARGET_SIZE / maxSide;
 *   root.scale.setScalar(scale);
 *   const box2 = new THREE.Box3().setFromObject(root);
 *   root.position.x -= (box2.min.x + box2.max.x) / 2;
 *   root.position.z -= (box2.min.z + box2.max.z) / 2;
 *   root.position.y -= box2.min.y;
 *
 * 验收：
 *   - 模型最长边约 18 m；
 *   - 模型在 x/z 方向居中；
 *   - 模型底面贴地，不悬空、不陷入。
 * =====================================================================
 */
function normalizeModel(root: THREE.Group): void {
  // 整个函数只做三件事：量 → 缩 → 挪。
  // root 是一个 Group，改它的 scale / position 会作用到整棵子树，
  // 所以不需要（也不该）逐个 Mesh 去改，一次搞定「整体归一化」。
  //
  // 注意执行顺序：量 → 缩放 → 重新量 → 平移，顺序错了结果就错。

  // ① 量原始包围盒 ------------------------------------------------
  // Box3 是「轴对齐包围盒」（AABB）：一个紧贴着模型、边平行于坐标轴的长方体。
  // setFromObject 会递归遍历所有子节点，把每个顶点的世界坐标算进去，
  // 所以模型自带的旋转 / 父级变换都会被正确考虑。
  // 注意：此时量到的是「模型原始尺寸」，可能只有 0.02 m，也可能 500 m。
  const box = new THREE.Box3().setFromObject(root);
  // getSize 返回长宽高：size.x / size.y / size.z 就是盒子三个方向的边长
  const size = box.getSize(new THREE.Vector3());

  // ② 按最长边算缩放倍数 -------------------------------------------
  // 取最长边做基准，而不是固定用高度：
  //   - 井口装置是「瘦高」的，用宽度会把模型放大到撑出画面；
  //   - 压缩机是「矮胖」的，用高度又会让它太小。
  // 用最长边，保证任何形状的模型缩完后都不会超出 TARGET_SIZE。
  const maxSide = Math.max(size.x, size.y, size.z);
  // scale = 目标尺寸 / 当前最长边：> 1 是放大，< 1 是缩小
  const scale = TARGET_SIZE / maxSide;
  // setScalar 是把 x / y / z 三个轴设成同一个值（等比缩放，不会把模型压扁）
  root.scale.setScalar(scale);

  // ③ 缩放后必须重新量包围盒 ---------------------------------------
  // 这里是最容易漏的一步：
  // 上面那个 box / size 是「缩放前」的数字，模型一缩，它们全部作废。
  // 再 setFromObject 一次，拿到「缩放后」的真实位置和尺寸，
  // 后面的平移才有正确依据。
  const box2 = new THREE.Box3().setFromObject(root);

  // ④ 平移：x / z 居中，y 落地 -------------------------------------
  // 先解释为什么用「减」而不是「赋值」：
  // root.position 是模型自己的偏移量，默认 (0,0,0)；
  // 而 box2 的 min/max 是「已经包含这个偏移」的世界坐标。
  // 所以要把「当前多出来的量」减掉，而不是直接覆盖成某个值。
  //
  // x / z 方向的中心 = (min + max) / 2，
  // 减掉它，包围盒中心就落到 x = 0 / z = 0，模型站在网格原点上。
  root.position.x -= (box2.min.x + box2.max.x) / 2;
  root.position.z -= (box2.min.z + box2.max.z) / 2;
  // y 方向不能用中心！要用「最低点」：
  //   - 减去中心 → 模型中心贴地，会有一半埋进地下（常见错误）；
  //   - 减去 min.y → 最低点刚好落到 y = 0，也就是站在地面上。
  // 这就是验收标准里说的「底面贴地，不悬空、不陷入」。
  root.position.y -= box2.min.y;

  // ⑤ 把结果写回面板 -----------------------------------------------
  // 这两个值只用于界面展示，不参与 3D 计算。
  // 尺寸要用「缩放后」的 box2 来量：它才是屏幕上真实的米数，
  // 最长边应该正好 ≈ TARGET_SIZE（18 m），可以直接对照验收标准。
  // 如果误用缩放前的 size，显示的是模型原始大小，和画面里的比例对不上。
  const finalSize = box2.getSize(new THREE.Vector3());
  // toFixed(2) 保留两位小数，避免出现 0.30000000000000004 这种浮点残渣。
  sizeText.value = `${finalSize.x.toFixed(2)} m x ${finalSize.y.toFixed(2)} m x ${finalSize.z.toFixed(2)} m`;
  scaleText.value = scale.toFixed(2) + "×";

  // ⑥ 顺手取景 -----------------------------------------------------
  // 模型刚被缩放 + 平移，原来的相机距离肯定不合适了，
  // 这里直接调一次 fitCameraToObject 让画面立刻到位。
  // （reload() 里还会再调一次，重复调用没有副作用，只是多算一遍包围盒。）
  fitCameraToObject(root);
}

/**
 * =====================================================================
 * 核心 2：根据模型自动取景
 * =====================================================================
 *
 * 输入：root —— 已经归一化（或原始）的模型根节点
 *
 * 目标：
 *   相机退到合适距离，让整个模型完整落在画面里。
 *
 * 建议步骤：
 *
 *   1. 量模型包围球：
 *        const box = new THREE.Box3().setFromObject(root);
 *        const sphere = box.getBoundingSphere(new THREE.Sphere());
 *
 *   2. 用「视场角」算距离：
 *        const fov = (camera.fov * Math.PI) / 180;  // 角度转弧度
 *        const distance = (sphere.radius / Math.sin(fov / 2)) * 1.2;
 *      （1.2 是留白系数，避免模型正好卡在画面边缘）
 *
 *   3. 选一个斜上方方向：
 *        const direction = new THREE.Vector3(0.85, 0.55, 1).normalize();
 *
 *   4. 相机位置 = 包围球中心 + 方向 × 距离：
 *        camera.position.copy(sphere.center)
 *          .addScaledVector(direction, distance);
 *        controls.target.copy(sphere.center);
 *        controls.update();
 *
 * 常见坑：
 *   - 只用模型高度算距离会漏掉水平方向，模型很宽时会被裁掉；
 *     用包围球半径最稳；
 *   - 不要忘记 controls.target.copy，否则镜头还在看旧位置；
 *   - 改完相机要 controls.update()，否则阻尼控制器下一帧会拉回去；
 *   - 距离别用固定值，模型大小一变就不合适了。
 *
 * 验收：
 *   - 点「重新取景」后，模型完整落在画面里；
 *   - 旋转、缩放后模型不会被裁掉；
 *   - 不同大小的模型都能用同一个函数取景。
 * =====================================================================
 */
function fitCameraToObject(root: THREE.Group): void {
  // 目标：不管模型多大，都把相机退到一个「刚好能看全」的距离。
  // 整个思路就一句话：量出模型有多大 → 换算成「要多远才装得下」→ 沿某个方向退过去。
  //
  // 这个函数只动相机，不动模型，所以「重新取景」可以反复点，
  // 手滑把镜头转飞了也能一键回到能看全的角度。

  // 可能被 reload() 之外的时机调用（比如组件正在卸载），先做空值保护，
  // 否则后面 camera.fov 会抛「Cannot read property of null」。
  if (!camera || !controls) return;

  // ① 量包围球 ----------------------------------------------------
  // 先拿包围盒，再从盒子里取「外接球」。
  // 为什么不用盒子算距离？因为透视相机是锥形的视角，
  // 从任何角度看，模型最远的顶点都在包围球内，用球半径算出的距离
  // 才能保证「任意旋转角度都不被裁掉」，比用宽/高各自算更稳。
  const box = new THREE.Box3().setFromObject(root);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  // sphere 里有两个关键值：
  //   sphere.center —— 球心，后面既做相机的朝向目标，也做退后的起点
  //   sphere.radius —— 球半径，可以理解为「模型的半尺寸」

  // ② 用视场角把「尺寸」换算成「距离」 -----------------------------
  // camera.fov 是垂直视野角，单位是「度」；三角函数要「弧度」，所以先换算。
  // 38° × π / 180 ≈ 0.663 rad。
  const fov = (camera.fov * Math.PI) / 180; // 角度转弧度
  // 这个公式从三角形来想：
  //   相机在顶点，视野张开 fov 角，模型半径是「对边」，距离是「斜边」。
  //   在直角三角形里：sin(fov / 2) = 半径 / 距离
  //   反解：距离 = 半径 / sin(fov / 2)
  // 也就是说：半径越大 → 退得越远；视野越窄（fov 小）→ 退得越远。
  // 最后乘 1.2 是「留白系数」：不加的话模型正好卡在画面四边，
  // 视觉上很挤，而且稍微有点浮动就会被切掉。
  const distance = (sphere.radius / Math.sin(fov / 2)) * 1.2;

  // ③ 选一个观察方向 -----------------------------------------------
  // 这是「相机相对球心的方向」，不是模型的方向。
  // 0.85 偏右、0.55 偏上、1 偏前：一个右前方的斜俯视角度，
  // 比正对着看更有立体感（正视图会看不出厚度）。
  // normalize() 把长度压成 1，这样下一步乘 distance 时，
  // 距离就完全由 distance 决定，不会被向量的长度污染。
  const direction = new THREE.Vector3(0.85, 0.55, 1).normalize();

  // ④ 把相机放到「球心 + 方向 × 距离」 -----------------------------
  // copy(球心) 是先把相机挪到球心，
  // addScaledVector(方向, 距离) 再沿方向退出去这么远。
  // 两步合起来 = position = center + direction * distance。
  camera.position.copy(sphere.center).addScaledVector(direction, distance);

  // 相机位置变了，但「看向哪里」默认还是旧目标，所以必须同步 target，
  // 否则会出现「相机后退了，视线却还盯着老地方」——模型偏到画面一角。
  controls.target.copy(sphere.center);

  // OrbitControls 开了阻尼（enableDamping），它内部维护着一份状态；
  // 直接改 camera.position / target 后必须 update() 一次，
  // 让控制器把这份新状态同步进去，否则下一帧阻尼会把相机拉回原位，看起来像没生效。
  controls.update();
}

/** 已给出：重新加载（先释放旧模型） */
async function reload(): Promise<void> {
  try {
    // 先「摘掉 + 释放」旧模型：
    // 只 remove 不 dispose，几何/贴图还占着显存；
    // 反复点「重新加载」就会越叠越多。
    if (modelRoot) {
      scene?.remove(modelRoot);
      disposeObject(modelRoot);
      modelRoot = null;
    }

    // 顺序不能乱：先加载 → 再归一化 → 最后取景。
    // 如果先取景，相机量到的是归一化前的尺寸，会取错位置。
    const root = await loadModel();
    normalizeModel(root);
    fitCameraToObject(root);
  } catch (reason) {
    // 任何一步失败（404、解析错误、WebGL 异常）都落到这里：
    // 关掉加载遮罩，换成错误遮罩并显示原因。
    ready.value = false;
    status.value = "失败";
    error.value = String((reason as Error)?.message ?? reason);
  }
}

/** 已给出：重新取景（模型不动，只把相机拉回能看全的位置） */
function refit(): void {
  if (modelRoot) fitCameraToObject(modelRoot);
}

/** 已给出：释放模型上的几何、材质、贴图 */
function disposeObject(object: THREE.Object3D): void {
  // 从根往下走，每个 Mesh 释放三样东西：几何、材质、材质上的贴图。
  // Three 只负责丢掉 CPU 侧引用，GPU 里的缓冲 / 纹理必须手动 dispose。
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;

    mesh.geometry?.dispose(); // 顶点 / 索引缓冲
    // 一个 Mesh 可能挂数组材质（多材质分面），统一转成数组处理
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];

    materials.forEach((material) => {
      const standard = material as THREE.MeshStandardMaterial;
      // 贴图是独立的 GPU 纹理，材质 dispose 不会连带释放，必须逐个来
      standard.map?.dispose();
      standard.normalMap?.dispose();
      standard.roughnessMap?.dispose();
      standard.metalnessMap?.dispose();
      standard.aoMap?.dispose();
      standard.emissiveMap?.dispose();
      material.dispose();
    });
  });
}

function animate(): void {
  // 先排下一帧、再画这一帧：即使某次渲染抛错，循环也不会断掉
  rafId = requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;
  // 开了阻尼就必须每帧 update，否则相机的惯性不会被推进
  controls?.update();
  renderer.render(scene, camera);
}

function dispose(): void {
  // 释放顺序：先停「驱动」（raf / 观察器 / 控制器），再放资源，最后放渲染器。
  // 反过来先销毁 renderer，后面对贴图做 dispose 时可能用到已失效的上下文。
  cancelAnimationFrame(rafId);
  observer?.disconnect();
  controls?.dispose();

  if (modelRoot) {
    disposeObject(modelRoot);
    modelRoot = null;
  }

  // 环境贴图 + PMREM 生成器都是 GPU 资源，用完要还回去
  environment?.dispose();
  pmrem?.dispose();
  renderer?.dispose(); // 销毁 WebGL 上下文
  renderer?.domElement.remove(); // canvas 从 DOM 中摘掉

  // 全部置 null：卸载后才返回的异步加载会拿到 null 直接退出，
  // 不会往已经销毁的场景里塞对象。
  environment = null;
  pmrem = null;
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
  observer = null;
}

onMounted(() => {
  // 挂载后 hostRef 才有真实 DOM，3D 的一切都必须从这里开始
  const host = hostRef.value;
  if (!host) return;

  setupRenderer(host); // 必须先有 renderer，PMREMGenerator 依赖它
  setupScene();

  // 窗口 / 布局变化时 canvas 不会自己适配，需要手动同步：
  // 先改相机宽高比和投影矩阵，再改渲染器尺寸，画面才不会拉伸。
  observer = new ResizeObserver(() => {
    if (!renderer || !camera) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix(); // 改了 aspect 必须重算投影矩阵
    renderer.setSize(width, height);
  });
  observer.observe(host);

  // 不 await：先让动画循环跑起来（空场景也不会报错），模型到了自然出现
  void reload();
  animate();
});

// 组件卸载时手动销毁 3D 资源：WebGL 的显存不会被垃圾回收自动回收
onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

<style scoped lang="scss">
/* 状态徽标：加载状态 + 模型来源提示 */
.l13-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* 徽标胶囊；-warn 修饰符换成暖色，提示「这是演示模型」 */
.l13-badge {
  padding: 3px 8px;
  border-radius: 999px;
  background: #e8f3f0;
  color: #2f6f5f;
  font-size: 10px;

  &-warn {
    background: #fff1db;
    color: #9a6414;
  }
}

/* 操作按钮行（按钮基础样式来自公共 lesson.scss 的 .lesson-btn） */
.l13-actions {
  display: flex;
  gap: 6px;
  margin: 10px 0 4px;
}

/* 面板底部小字说明：上虚线分隔 + 更浅的字色，视觉上是次要信息 */
.l13-hint {
  margin: 10px 0 0;
  padding-top: 8px;
  border-top: 1px dashed #e3ebef;
  font-size: 10px;
  line-height: 1.7;
  color: #8a9ca7;
}

/*
  全屏遮罩（加载中 / 加载失败）。
  inset: 0 铺满整个 lesson-page；pointer-events: none 让鼠标穿透到 canvas，
  所以加载完成后不需要额外去关闭/移除它，切换 v-if 即可。
  DOM 顺序在 aside 之后，天然盖在面板和画布上层。
*/
.l13-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  background: rgba(233, 241, 244, 0.72);
  color: #33464f;
  font-size: 12px;
  pointer-events: none;

  strong {
    font-size: 15px;
  }

  p {
    margin: 0;
    max-width: 70%;
    word-break: break-all;
    text-align: center;
    font-size: 10px;
    color: #7d909b;
  }
}
</style>

