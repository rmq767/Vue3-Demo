<!-- prettier-ignore -->
/**
 * L14 · 模型部件拾取与高亮（脚手架）
 *
 * ============ 这一课到底在干什么（人话版） ============
 *
 * L13 把整个 glb 当成一个整体加载进来。
 * 但真实模型是「一棵树」：
 *
 *   井口装置
 *     ├─ 套管头
 *     ├─ 油管头
 *     ├─ 主阀
 *     ├─ 翼阀
 *     ├─ 阀门手轮
 *     └─ 出油管线
 *
 * 业务上需要点「主阀」，只亮主阀、显示主阀的信息，
 * 而不是整棵树一起亮。
 *
 * 所以本课做三件事：
 *   1. 遍历场景树，把有业务语义的部件收集成列表；
 *   2. 用 Raycaster 点中某个部件；
 *   3. 用包围盒 / 高亮把选中部件标出来，并更新信息卡。
 *
 * ============ 三个关键技术点 ============
 *
 * 1) 场景树遍历
 *    glTF 里的每个节点都是 Object3D，可能有 name、userData、children。
 *    本项目的模型在导出时给设备节点写了：
 *      userData.kind = "equipment"
 *      userData.label = "主阀（采油树）"
 *    我们要靠这些语义字段筛出「可点选的部件」。
 *
 * 2) Raycaster 拾取
 *    鼠标点击是屏幕坐标，Three 是三维空间。
 *    先转 NDC（-1 ~ 1），再发一条射线，看它第一个撞到哪个 Mesh。
 *
 * 3) 包围盒高亮
 *    最直观的选中反馈是给部件套一个 Box3Helper（线框盒）。
 *    它不影响模型材质，也不需要改 shader，适合做教学和调试。
 *
 * ============ 已给出 / 你要补 ============
 *
 * 已给出：
 *   - 渲染器、PBR 环境、灯光、相机、OrbitControls
 *   - GLTFLoader 加载、阴影、贴图各向异性、资源释放
 *   - 部件列表 UI、信息卡、选中包围盒对象 selectionBox
 *   - 点击/拖拽区分、聚焦选中、重新加载
 *
 * 核心 1：collectParts
 *   遍历模型树，收集 equipment / structure 部件。
 *
 * 核心 2：pickPart
 *   射线拾取，从命中的 Mesh 往上找到部件节点。
 *
 * 核心 3：selectPart
 *   更新选中 id、包围盒位置和信息卡。
 *
 * ============ 验收标准 ============
 *
 * - 左侧列表出现模型里的设备/结构部件；
 * - 点列表或点三维模型，只选中一个部件；
 * - 选中部件出现绿色包围盒；
 * - 信息卡显示部件名、节点名、三角面、包围盒尺寸；
 * - 点「聚焦选中」能把相机对准该部件；
 * - 卸载页面无 WebGL / 显存残留。
 */
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-side">
      <header class="lesson-card-head">
        <h1>L14 · 模型部件拾取与高亮</h1>
        <span>场景树 · Raycaster · Box3Helper</span>
      </header>

      <div class="l14-badges">
        <span class="l14-badge">{{ status }}</span>
        <span class="l14-badge l14-badge-warn">演示模型</span>
      </div>

      <div class="lesson-metrics">
        <div>
          <span>部件</span>
          <strong>{{ parts.length }}</strong>
        </div>
        <div>
          <span>三角面</span>
          <strong>{{ triangleText }}</strong>
        </div>
        <div>
          <span>当前选中</span>
          <strong class="l14-selected-name">{{
            selectedPart?.label ?? "—"
          }}</strong>
        </div>
      </div>

      <div class="l14-actions">
        <button class="lesson-btn" @click="reload">重新加载</button>
        <button
          class="lesson-btn"
          :disabled="!selectedPart"
          @click="focusSelected"
        >
          聚焦选中
        </button>
      </div>

      <div v-if="parts.length" class="l14-part-list">
        <button
          v-for="part in parts"
          :key="part.id"
          class="l14-part"
          :class="{ 'is-active': part.id === selectedId }"
          @click="selectPart(part.id)"
        >
          <span class="l14-part-name">{{ part.label }}</span>
          <span class="l14-part-node">{{ part.id }}</span>
        </button>
      </div>
      <p v-else class="l14-empty">
        部件列表还是空的：去补
        <code>collectParts()</code>，把场景树里的设备节点收集出来。
      </p>

      <div v-if="selectedPart" class="l14-info">
        <h2>{{ selectedPart.label }}</h2>
        <div class="lesson-field">
          <span>节点名</span>
          <strong>{{ selectedPart.id }}</strong>
        </div>
        <div class="lesson-field">
          <span>三角面</span>
          <strong>{{ selectedPart.triangles.toLocaleString("zh-CN") }}</strong>
        </div>
        <div class="lesson-field">
          <span>包围盒尺寸</span>
          <strong>{{ selectedSize }}</strong>
        </div>
      </div>

      <ul class="lesson-tasks">
        <li>collectParts：遍历模型树</li>
        <li>pickPart：射线拾取部件</li>
        <li>selectPart：包围盒 + 信息卡</li>
        <li>观察：点空白处是否清除选中</li>
      </ul>

      <p class="l14-hint">
        模型节点来自 glb 自带的 userData：<code>kind</code> 和
        <code>label</code>。 如果列表为空，先打印一下场景树，确认字段名没变。
      </p>
    </aside>

    <div v-if="error" class="l14-overlay">
      <strong>模型加载失败</strong>
      <p>{{ error }}</p>
    </div>
    <div v-else-if="!ready" class="l14-overlay">
      <strong>正在加载 GLB…</strong>
      <p>{{ MODEL_URL }}</p>
    </div>

    <div class="lesson-tip">单击部件选中 · 拖拽旋转 · 滚轮缩放</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/** public/models 下的静态资源，用 baseURI 拼，部署到子路径也不会 404 */
const MODEL_URL = new URL("models/wellhead-assembly.glb", document.baseURI)
  .href;

/** 一个可点选的模型部件 */
interface PartInfo {
  /** 节点名，例如 master-valve */
  id: string;
  /** 业务显示名，例如 主阀（采油树） */
  label: string;
  /** 场景树里的节点，用它算包围盒 / 聚焦 */
  object: THREE.Object3D;
  /** 这个节点下的三角面数量 */
  triangles: number;
  /** 部件包围盒（世界坐标） */
  box: THREE.Box3;
}

const hostRef = ref<HTMLDivElement>();
const status = ref("未加载");
const error = ref("");
const ready = ref(false);
const triangleCount = ref(0);

const parts = ref<PartInfo[]>([]);
const selectedId = ref<string | null>(null);

const selectedPart = computed(
  () => parts.value.find((part) => part.id === selectedId.value) ?? null,
);

const triangleText = computed(() =>
  triangleCount.value > 0 ? triangleCount.value.toLocaleString("zh-CN") : "—",
);

const selectedSize = computed(() => {
  const part = selectedPart.value;
  if (!part || part.box.isEmpty()) return "—";
  const size = part.box.getSize(new THREE.Vector3());
  return `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} m`;
});

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let observer: ResizeObserver | null = null;
let rafId = 0;

let pmrem: THREE.PMREMGenerator | null = null;
let environment: THREE.Texture | null = null;
let modelRoot: THREE.Group | null = null;

/** 选中部件时显示的绿色线框盒；默认隐藏 */
let selectionBox: THREE.Box3Helper | null = null;

/** id → 部件，拾取时用 id 快速回查 */
const partMap = new Map<string, PartInfo>();

/** 拾取用的射线和鼠标 NDC 坐标 */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

/** 点击/拖拽判定 */
let downX = 0;
let downY = 0;

/** 已给出：渲染器 */
function setupRenderer(host: HTMLElement): void {
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
    stencil: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
}

/** 已给出：场景、PBR 环境、灯光、相机、选中包围盒 */
function setupScene(): void {
  if (!renderer) return;

  scene = new THREE.Scene();
  scene.background = new THREE.Color("#e9eef2");

  pmrem = new THREE.PMREMGenerator(renderer);
  environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = environment;

  camera = new THREE.PerspectiveCamera(
    38,
    (renderer.domElement.clientWidth || 1) /
      (renderer.domElement.clientHeight || 1),
    0.1,
    400,
  );
  camera.position.set(18, 12, 20);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.86;
  controls.minDistance = 1.2;
  controls.maxDistance = 90;
  controls.target.set(0, -1.5, 0);
  controls.update();

  const key = new THREE.DirectionalLight(0xfff2e2, 2.6);
  key.position.set(9, 14, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -14;
  key.shadow.camera.right = 14;
  key.shadow.camera.top = 14;
  key.shadow.camera.bottom = -14;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 60;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xd7e6ff, 0.8);
  fill.position.set(-10, 6, -8);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffffff, 0.6);
  rim.position.set(-4, 3, 12);
  scene.add(rim);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x4a453e, 0.5));

  const grid = new THREE.GridHelper(40, 40, 0xa8bcc7, 0xdae5ea);
  scene.add(grid);

  // 选中包围盒：先给一个极小盒子，选中时再 setFromObject
  selectionBox = new THREE.Box3Helper(
    new THREE.Box3(
      new THREE.Vector3(-0.5, -0.5, -0.5),
      new THREE.Vector3(0.5, 0.5, 0.5),
    ),
    0x2f8f78,
  );
  selectionBox.visible = false;
  scene.add(selectionBox);
}

/** 已给出：加载 GLB，统计数据并加进场景 */
async function loadModel(): Promise<THREE.Group> {
  if (!renderer) throw new Error("renderer 还没初始化");

  status.value = "加载中";
  error.value = "";
  ready.value = false;

  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(MODEL_URL);
  const root = gltf.scene;

  let triangles = 0;
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;

    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const geometry = mesh.geometry as THREE.BufferGeometry;
    triangles +=
      (geometry.getIndex()?.count ?? geometry.attributes.position.count) / 3;

    const material = mesh.material as THREE.MeshStandardMaterial;
    if (material?.map) {
      material.map.anisotropy = renderer!.capabilities.getMaxAnisotropy();
      material.needsUpdate = true;
    }
  });

  scene?.add(root);
  modelRoot = root;
  triangleCount.value = Math.round(triangles);
  ready.value = true;
  status.value = "已加载";

  return root;
}

/** 已给出：数一个节点下的三角面，信息卡用 */
function countTriangles(object: THREE.Object3D): number {
  let total = 0;
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry as THREE.BufferGeometry;
    total +=
      (geometry.getIndex()?.count ?? geometry.attributes.position.count) / 3;
  });
  return Math.round(total);
}

/**
 * =====================================================================
 * 核心 1：收集可点选部件
 * =====================================================================
 *
 * 输入：root —— 加载出来的模型根节点
 *
 * 输出：
 *   把 parts.value 填成 PartInfo[]，同时把 partMap 填好。
 *
 * 建议步骤：
 *
 *   1. 清空旧数据：
 *        partMap.clear();
 *        parts.value = [];
 *
 *   2. 遍历整棵场景树：
 *        root.traverse((node) => {
 *          const data = node.userData as { kind?: string; label?: string };
 *          if (data.kind !== "equipment" && data.kind !== "structure") return;
 *          ...
 *        });
 *
 *   3. 过滤无效节点：
 *        - node.name 为空；
 *        - 包围盒为空（没有几何）。
 *
 *   4. 组装 PartInfo：
 *        const box = new THREE.Box3().setFromObject(node);
 *        const part: PartInfo = {
 *          id: node.name,
 *          label: data.label ?? node.name,
 *          object: node,
 *          triangles: countTriangles(node),
 *          box,
 *        };
 *        partMap.set(part.id, part);
 *        list.push(part);
 *
 *   5. 排序 + 写回响应式：
 *        list.sort((a, b) => a.label.localeCompare(b.label, "zh-CN"));
 *        parts.value = list;
 *
 * 常见坑：
 *   - 不要把所有 Mesh 都当部件：模型里还有地层、混凝土基础等，
 *     这里用 userData.kind 筛，语义最稳；
 *   - `Box3.setFromObject` 算的是世界坐标，模型之后如果整体移动，
 *     包围盒要重新算；
 *   - node.name 可能重复，重复时 id 会冲突，需要加后缀；
 *   - 组件是响应式的，但 THREE 对象不是，PartInfo 里放 object 没问题，
 *     只是不要指望改 object 会自动触发 Vue 更新。
 *
 * 验收：
 *   - 列表出现模型里的 equipment / structure 部件；
 *   - 每个部件的 label、三角面、尺寸都有值；
 *   - 列表顺序稳定，不随点击变化。
 * =====================================================================
 */
function collectParts(root: THREE.Group): void {
  // TODO: 按上面的步骤遍历模型树。
  // 现在先留空，页面会显示「部件列表还是空的」。

  // 清空旧数据
  partMap.clear();
  parts.value = [];

  // list 用于排序
  const list: PartInfo[] = [];
  // 遍历整棵场景树
  root.traverse((node) => {
    const data = node.userData as { kind?: string; label?: string };
    if (data.kind !== "equipment" && data.kind !== "structure") return;
    if (!node.name) return;
    const box = new THREE.Box3().setFromObject(node);
    if (box.isEmpty()) return;
    const part: PartInfo = {
      id: node.name,
      label: data.label ?? node.name,
      object: node,
      triangles: countTriangles(node),
      box,
    };
    partMap.set(part.id, part);
    list.push(part);
  });
  // 排序 + 写回响应式
  list.sort((a, b) => a.label.localeCompare(b.label, "zh-CN"));
  parts.value = list;
}

/**
 * =====================================================================
 * 核心 2：射线拾取部件
 * =====================================================================
 *
 * 输入：event —— 浏览器点击事件
 *
 * 目标：
 *   把鼠标位置变成射线，找到第一个命中的部件，然后调用 selectPart。
 *
 * 建议步骤：
 *
 *   1. 屏幕坐标 → NDC：
 *        const rect = renderer.domElement.getBoundingClientRect();
 *        pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
 *        pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
 *
 *   2. 发射线：
 *        raycaster.setFromCamera(pointer, camera);
 *        const hits = raycaster.intersectObject(modelRoot, true);
 *
 *   3. 找「有业务语义」的命中：
 *        let node: THREE.Object3D | null = hits[0]?.object ?? null;
 *        while (node) {
 *          const kind = (node.userData as { kind?: string }).kind;
 *          if (kind === "equipment" || kind === "structure") break;
 *          node = node.parent;
 *        }
 *
 *   4. 命中则选中，未命中则清除：
 *        selectPart(node?.name ?? null);
 *
 * 常见坑：
 *   - 射线可能先打到子 Mesh，子 Mesh 没有 userData，
 *     所以要沿着 parent 往上找；
 *   - 不要 `intersectObjects(scene.children, true)`：
 *     会把网格地面、包围盒也打进去；
 *   - 模型有缩放/旋转时，Raycaster 会自动处理，不用手动换算；
 *   - 点击和拖拽要用位移阈值区分，否则旋转时容易误选。
 *
 * 验收：
 *   - 点主阀只选中主阀；
 *   - 点空白处清除选中；
 *   - 拖拽旋转不误选。
 * =====================================================================
 */
function pickPart(event: MouseEvent): void {
  // TODO: 按上面的步骤实现。
  if (!camera || !renderer || !modelRoot) return;
  // 屏幕坐标 → NDC
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  // 发射线
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObject(modelRoot, true);
  // 找「有业务语义」的命中
  let node: THREE.Object3D | null = hits[0]?.object ?? null;
  while (node) {
    const kind = (node.userData as { kind?: string }).kind;
    if (kind === "equipment" || kind === "structure") break;
    node = node.parent;
  }
  // 命中则选中，未命中则清除
  selectPart(node?.name ?? null);
}

/**
 * =====================================================================
 * 核心 3：选中 / 取消选中一个部件
 * =====================================================================
 *
 * 输入：id —— 部件 id；传 null 表示清除选择
 *
 * 你要做：
 *
 *   1. 记录 selectedId：
 *        selectedId.value = id;
 *
 *   2. 没有选中时隐藏包围盒：
 *        if (!id) { if (selectionBox) selectionBox.visible = false; return; }
 *
 *   3. 找到部件：
 *        const part = partMap.get(id);
 *        if (!part || !selectionBox) return;
 *
 *   4. 把包围盒套到部件上：
 *        selectionBox.box.setFromObject(part.object);
 *        selectionBox.visible = true;
 *
 *   5. 信息卡由 selectedPart / selectedSize 这两个 computed 自动更新，
 *      不需要手动改 DOM。
 *
 * 常见坑：
 *   - Box3Helper 的 box 是「引用」的：直接修改它的 min/max 后，
 *     helper 下一帧就会按新范围重画，不用重建对象；
 *   - 不要每次选中都 new 一个 Box3Helper，否则旧的会留在场景里；
 *   - 选中后如果模型整体移动，记得重新 setFromObject。
 *
 * 验收：
 *   - 列表高亮、三维包围盒、信息卡三处同步；
 *   - 点空白处包围盒消失；
 *   - 切换部件时只有当前部件有包围盒。
 * =====================================================================
 */
function selectPart(id: string | null): void {
  selectedId.value = id;

  // 没有选中时隐藏包围盒
  if (!id) {
    if (selectionBox) selectionBox.visible = false;
    return;
  }
  // 找到部件
  const part = partMap.get(id);
  if (!part || !selectionBox) return;
  // 把包围盒套到部件上
  selectionBox.box.setFromObject(part.object);
  selectionBox.visible = true;
}

/** 已给出：把相机聚焦到当前选中部件 */
function focusSelected(): void {
  const part = selectedPart.value;
  if (!part || !camera || !controls) return;

  const box = new THREE.Box3().setFromObject(part.object);
  if (box.isEmpty()) return;

  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const radius = Math.max(sphere.radius, 1);
  const fov = (camera.fov * Math.PI) / 180;
  const distance = (radius / Math.sin(fov / 2)) * 1.6;
  const direction = new THREE.Vector3(0.9, 0.55, 1).normalize();

  camera.position.copy(sphere.center).addScaledVector(direction, distance);
  controls.target.copy(sphere.center);
  controls.update();
}

/** 已给出：区分点击和拖拽 */
function onPointerDown(event: PointerEvent): void {
  downX = event.clientX;
  downY = event.clientY;
}

function onClick(event: MouseEvent): void {
  const moved = Math.hypot(event.clientX - downX, event.clientY - downY);
  if (moved > 5) return;
  pickPart(event);
}

/** 已给出：重新加载（先释放旧模型） */
async function reload(): Promise<void> {
  try {
    if (modelRoot) {
      scene?.remove(modelRoot);
      disposeObject(modelRoot);
      modelRoot = null;
    }

    selectPart(null);
    parts.value = [];
    partMap.clear();

    const root = await loadModel();
    collectParts(root);
  } catch (reason) {
    ready.value = false;
    status.value = "失败";
    error.value = String((reason as Error)?.message ?? reason);
  }
}

/** 已给出：释放模型上的几何、材质、贴图 */
function disposeObject(object: THREE.Object3D): void {
  object.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;

    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];

    materials.forEach((material) => {
      const standard = material as THREE.MeshStandardMaterial;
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
  rafId = requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;
  controls?.update();
  renderer.render(scene, camera);
}

function dispose(): void {
  cancelAnimationFrame(rafId);
  observer?.disconnect();
  controls?.dispose();

  if (modelRoot) {
    disposeObject(modelRoot);
    modelRoot = null;
  }

  environment?.dispose();
  pmrem?.dispose();
  renderer?.dispose();
  renderer?.domElement.remove();

  environment = null;
  pmrem = null;
  selectionBox = null;
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
  observer = null;
  parts.value = [];
  partMap.clear();
}

onMounted(() => {
  const host = hostRef.value;
  if (!host) return;

  setupRenderer(host);
  setupScene();

  renderer?.domElement.addEventListener("pointerdown", onPointerDown);
  renderer?.domElement.addEventListener("click", onClick);

  observer = new ResizeObserver(() => {
    if (!renderer || !camera) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  });
  observer.observe(host);

  void reload();
  animate();
});

onBeforeUnmount(() => {
  renderer?.domElement.removeEventListener("pointerdown", onPointerDown);
  renderer?.domElement.removeEventListener("click", onClick);
  dispose();
});
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

<style scoped lang="scss">
.l14-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.l14-badge {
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

.l14-actions {
  display: flex;
  gap: 6px;
  margin: 10px 0 4px;
}

.l14-selected-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.l14-part-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
  max-height: 220px;
  overflow-y: auto;
}

.l14-part {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid #e2eaee;
  background: #fbfdfe;
  text-align: left;
  cursor: pointer;

  &:hover {
    border-color: #b9d3cb;
  }

  &.is-active {
    border-color: #2f8f78;
    background: #eef8f4;
  }
}

.l14-part-name {
  font-size: 11px;
  color: #33464f;
}

.l14-part-node {
  font-size: 9px;
  color: #8a9ca7;
}

.l14-empty {
  margin: 8px 0 0;
  padding: 8px;
  border-radius: 6px;
  background: #fff7e8;
  border: 1px solid #f3ddb5;
  color: #8a5a12;
  font-size: 10px;
  line-height: 1.7;

  code {
    padding: 1px 3px;
    border-radius: 3px;
    background: #f6e7c9;
  }
}

.l14-info {
  margin-top: 10px;
  padding: 10px;
  border-radius: 8px;
  background: #f8fbfc;
  border: 1px solid #e6eef2;

  h2 {
    margin: 0 0 6px;
    font-size: 13px;
    color: #24343d;
  }
}

.l14-hint {
  margin: 10px 0 0;
  padding-top: 8px;
  border-top: 1px dashed #e3ebef;
  font-size: 10px;
  line-height: 1.7;
  color: #8a9ca7;

  code {
    padding: 1px 3px;
    border-radius: 3px;
    background: #eef2f5;
  }
}

.l14-overlay {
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

