<!-- prettier-ignore -->
/**
 * L11 · 任意剖切线与剖面（脚手架）
 *
 * ============ 这一课到底在干什么（人话版） ============
 *
 * 三维地层体像一块千层蛋糕。剖切就是拿一把刀，从蛋糕上切一刀，
 * 然后把切面上看到的颜色、层界画到一张二维图上。
 *
 * 本课做两件事：
 *
 *   1. 三维里：用角度 + 偏移控制一条剖面线，线上再竖一块半透明切面；
 *   2. 二维里：沿着这条线采样每层的顶界深度，画成一条彩色剖面带。
 *
 * 两边的数据必须来自同一组层顶面函数，否则会出现
 * 「三维看起来是这样，二维画出来是那样」的经典事故。
 *
 * ============ 三个关键概念 ============
 *
 * 1) 层顶面函数 topAt(x, z)
 *    输入平面坐标，输出这一层顶界的埋深（米，正数向下）。
 *    本课给了 4 层：第四系 / 白垩系 / 侏罗系 / 三叠系。
 *
 * 2) 剖面线
 *    一条穿过区块的直线，用「角度 + 偏移」描述：
 *      角度 0°   → 沿 +x（东）方向
 *      角度 90°  → 沿 +z（南）方向
 *    偏移是沿着垂直方向平移，保证线始终穿过区块。
 *
 * 3) 采样
 *    在线上等距离取 N 个点，每个点查一次各层顶界深度。
 *    采样点越多，二维剖面越平滑；本课用 121 个点。
 *
 * ============ 已给出 / 你要补 ============
 *
 * 已给出：
 *   - 4 层地层块体（顶底网格 + 四壁闭合）
 *   - 角度/偏移滑杆、三维剖面线、半透明切面
 *   - Canvas 初始化、网格与坐标轴、层色图例
 *   - sectionFrame()：把角度/偏移换算成剖面线的中心和方向
 *
 * TODO 1：sampleSection
 *   沿剖面线等距离采样，返回每个点的 x/z 和各层顶界深度。
 *
 * TODO 2：drawSection
 *   把采样结果画到 Canvas：先铺色带，再画层界线、坐标轴和刻度。
 *
 * ============ 验收标准 ============
 *
 * - 拖动角度/偏移，三维剖面线与二维剖面同步变化；
 * - 二维剖面里的层界顺序、厚度与三维块体一致；
 * - 角度 0° 时剖面沿东西向，90° 时沿南北向；
 * - 卸载页面无 raf / 监听 / Canvas / 显存残留。
 */
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-side">
      <header class="lesson-card-head">
        <h1>L11 · 任意剖切线与剖面</h1>
        <span>角度 + 偏移 → 采样 → 二维色带</span>
      </header>

      <div class="lesson-field">
        <span>剖面角度</span>
        <strong>{{ angle.toFixed(0) }}°</strong>
      </div>
      <input v-model.number="angle" class="lesson-range" type="range" min="0" max="180" step="1" />

      <div class="lesson-field">
        <span>垂直偏移</span>
        <strong>{{ offset.toFixed(0) }} m</strong>
      </div>
      <input v-model.number="offset" class="lesson-range" type="range" min="-260" max="260" step="5" />

      <div class="lesson-field">
        <span>采样点数</span>
        <strong>{{ sampleCount }}</strong>
      </div>

      <!-- 二维剖面：由 TODO 2 负责画 -->
      <div class="l11-canvas-wrap">
        <canvas ref="canvasRef" class="l11-canvas"></canvas>
      </div>

      <div class="l11-legend">
        <span v-for="layer in LAYERS" :key="layer.id" class="l11-legend-item">
          <i :style="{ background: layer.color }"></i>
          {{ layer.name }}
        </span>
      </div>

      <ul class="lesson-tasks">
        <li>TODO 1：sampleSection 沿线采样</li>
        <li>TODO 2：drawSection 画色带与坐标轴</li>
        <li>观察：角度改变时层序是否稳定</li>
        <li>观察：偏移改变时层厚如何变化</li>
      </ul>

      <p class="l11-hint">
        二维画布为了同时容纳水平长度和深度，纵向做了压缩；
        层序、交线位置和厚度比例仍然以采样值为准。
      </p>
    </aside>

    <div class="lesson-tip">拖动滑杆改变剖面线 · 拖拽旋转三维地层体</div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

/**
 * 一层地层的定义
 *
 * topAt(x, z) 返回「这一层顶界的埋深（米，正数向下）」。
 * 所有层共用同一个区域构造函数 surface()，只在基准深度上错开，
 * 这样层与层之间不会交叉，三维块体和二维剖面也更容易对上。
 */
interface LayerDef {
  id: string;
  name: string;
  color: string;
  topAt: (x: number, z: number) => number;
}

/** 区块平面尺寸（m） */
const SIZE = 700;
/** 网格密度：每个方向 24 段 */
const SEG = 24;
/** 最底层底界埋深（m） */
const BOTTOM = 1000;
/** 剖面线长度：比区块对角线略长，保证能切穿 */
const SECTION_LENGTH = 1000;
/** 采样段数：段数 + 1 = 采样点数 */
const SECTION_STEPS = 120;

/**
 * 区域构造：缓褶皱 + 东倾
 *
 * 70 * sin(x/180) * cos(z/160) 是一个起伏约 ±70 m 的缓坡；
 * -x * 0.015 让整个区块向东微微倾斜（x 越大越深）。
 * 所有层都叠加同一个 surface，所以层间不会穿插。
 */
function surface(x: number, z: number): number {
  return 70 * Math.sin(x / 180) * Math.cos(z / 160) - x * 0.015;
}

/** 4 层演示地层：顶界深度依次加深 */
const LAYERS: LayerDef[] = [
  { id: "Q", name: "第四系", color: "#c9b79a", topAt: () => 0 },
  {
    id: "K",
    name: "白垩系",
    color: "#bca383",
    topAt: (x, z) => 110 + surface(x, z),
  },
  {
    id: "J",
    name: "侏罗系",
    color: "#a98b68",
    topAt: (x, z) => 460 + surface(x, z),
  },
  {
    id: "T",
    name: "三叠系",
    color: "#6e8e80",
    topAt: (x, z) => 760 + surface(x, z),
  },
];

/** 一个采样点：距离、平面坐标、各层顶界深度 */
interface SectionSample {
  /** 沿剖面线从起点算起的距离（m） */
  distance: number;
  x: number;
  z: number;
  /** 与 LAYERS 一一对应的顶界深度（m） */
  tops: number[];
}

const hostRef = ref<HTMLDivElement>();
const canvasRef = ref<HTMLCanvasElement>();

const angle = ref(0);
const offset = ref(0);
const sampleCount = ref(0);
const samples = ref<SectionSample[]>([]);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let resizeObserver: ResizeObserver | null = null;
let canvasObserver: ResizeObserver | null = null;
let rafId = 0;

let sectionLine: THREE.Line | null = null;
let sectionPlane: THREE.Mesh | null = null;

let ctx: CanvasRenderingContext2D | null = null;
let canvasWidth = 0;
let canvasHeight = 0;

/**
 * 已给出：把「角度 + 偏移」换算成剖面线的中心和方向
 *
 * 返回：
 *   cx, cz —— 剖面线中点的平面坐标
 *   dx, dz —— 剖面线方向（单位向量）
 *
 * 推导：
 *   角度 a 的方向是 (cos a, sin a)；
 *   垂直于它的方向是 (-sin a, cos a)；
 *   偏移 offset 就是沿垂直方向平移。
 *
 * TODO 1 会直接复用这个函数，不要另写一套角度公式。
 */
function sectionFrame(
  angleDeg: number,
  offsetValue: number,
): { cx: number; cz: number; dx: number; dz: number } {
  const rad = THREE.MathUtils.degToRad(angleDeg);
  const dx = Math.cos(rad);
  const dz = Math.sin(rad);
  const px = -Math.sin(rad);
  const pz = Math.cos(rad);

  return {
    cx: px * offsetValue,
    cz: pz * offsetValue,
    dx,
    dz,
  };
}

/**
 * 已给出：为一层地层生成闭合几何
 *
 * 结构：
 *   - 顶面网格：(SEG+1) × (SEG+1) 个顶点，y = -topAt(x,z)
 *   - 底面网格：同样密度，y = -bottomAt(x,z)
 *   - 四周侧壁：沿边界铺一圈四边形
 *
 * 注意：Three 的 y 轴向上，而埋深是「正数向下」，
 * 所以顶点 y 要取负号。
 */
function buildLayerGeometry(
  topAt: (x: number, z: number) => number,
  bottomAt: (x: number, z: number) => number,
): THREE.BufferGeometry {
  const N = (SEG + 1) * (SEG + 1);
  const positions = new Float32Array(2 * N * 3);
  const indices: number[] = [];
  const half = SIZE / 2;
  const step = SIZE / SEG;

  for (let j = 0; j <= SEG; j += 1) {
    for (let i = 0; i <= SEG; i += 1) {
      const x = -half + i * step;
      const z = -half + j * step;
      const k = i + j * (SEG + 1);

      positions[k * 3] = x;
      positions[k * 3 + 1] = -topAt(x, z);
      positions[k * 3 + 2] = z;

      const kb = k + N;
      positions[kb * 3] = x;
      positions[kb * 3 + 1] = -bottomAt(x, z);
      positions[kb * 3 + 2] = z;
    }
  }

  // 顶面与底面：各两个三角形
  for (let j = 0; j < SEG; j += 1) {
    for (let i = 0; i < SEG; i += 1) {
      const a = i + j * (SEG + 1);
      const b = a + 1;
      const d = a + (SEG + 1);
      const c = d + 1;

      indices.push(a, c, b, a, d, c);
      indices.push(N + a, N + b, N + c, N + a, N + c, N + d);
    }
  }

  // 侧壁：沿四条边界走一圈，不重复角点
  const loop: number[] = [];
  for (let i = 0; i <= SEG; i += 1) loop.push(i);
  for (let j = 1; j <= SEG; j += 1) loop.push(j * (SEG + 1) + SEG);
  for (let i = SEG - 1; i >= 0; i -= 1) loop.push(i + SEG * (SEG + 1));
  for (let j = SEG - 1; j >= 1; j -= 1) loop.push(j * (SEG + 1));

  for (let n = 0; n < loop.length; n += 1) {
    const t1 = loop[n];
    const t2 = loop[(n + 1) % loop.length];
    indices.push(t1, t2, N + t2, t1, N + t2, N + t1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** 已给出：把 4 层地层体加进场景 */
function buildStrata(): void {
  if (!scene) return;

  LAYERS.forEach((layer, index) => {
    const next = LAYERS[index + 1];
    const bottomAt = next ? next.topAt : () => BOTTOM;

    const material = new THREE.MeshStandardMaterial({
      color: layer.color,
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(buildLayerGeometry(layer.topAt, bottomAt), material);
    mesh.name = `layer-${layer.id}`;
    scene?.add(mesh);
  });
}

/** 已给出：建三维剖面线 + 半透明切面 */
function buildSectionVisuals(): void {
  if (!scene) return;

  sectionLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0x1f8a70 }),
  );
  scene.add(sectionLine);

  const planeGeometry = new THREE.BufferGeometry();
  planeGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(4 * 3), 3),
  );
  planeGeometry.setIndex([0, 1, 2, 0, 2, 3]);

  sectionPlane = new THREE.Mesh(
    planeGeometry,
    new THREE.MeshBasicMaterial({
      color: 0x1f8a70,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  sectionPlane.renderOrder = 2;
  scene.add(sectionPlane);
}

/** 已给出：根据角度/偏移更新三维剖面线与切面位置 */
function updateSectionVisuals(angleDeg: number, offsetValue: number): void {
  const { cx, cz, dx, dz } = sectionFrame(angleDeg, offsetValue);
  const half = SECTION_LENGTH / 2;

  // 1) 顶面线：贴着第一层顶界抬高 8 m，避免和地表深度打架
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= 60; i += 1) {
    const t = i / 60;
    const along = t * SECTION_LENGTH - half;
    const x = cx + dx * along;
    const z = cz + dz * along;
    points.push(new THREE.Vector3(x, -LAYERS[0].topAt(x, z) + 8, z));
  }

  if (sectionLine) {
    sectionLine.geometry.dispose();
    sectionLine.geometry = new THREE.BufferGeometry().setFromPoints(points);
  }

  // 2) 半透明切面：四个角点 = 线起点/终点 × 地表/井底
  const startX = cx - dx * half;
  const startZ = cz - dz * half;
  const endX = cx + dx * half;
  const endZ = cz + dz * half;

  const position = sectionPlane?.geometry.getAttribute("position") as
    | THREE.BufferAttribute
    | undefined;

  if (position) {
    position.setXYZ(0, startX, 0, startZ);
    position.setXYZ(1, endX, 0, endZ);
    position.setXYZ(2, endX, -BOTTOM, endZ);
    position.setXYZ(3, startX, -BOTTOM, startZ);
    position.needsUpdate = true;
    sectionPlane?.geometry.computeBoundingSphere();
  }
}

/**
 * =====================================================================
 * TODO 1：沿剖面线采样
 * =====================================================================
 *
 * 输入：
 *   angleDeg   —— 剖面角度（0~180°）
 *   offsetValue—— 垂直偏移（m）
 *
 * 输出：
 *   SectionSample[]，长度 = SECTION_STEPS + 1
 *
 * 建议步骤：
 *
 *   1. 用 sectionFrame(angleDeg, offsetValue) 拿到 cx/cz/dx/dz；
 *   2. 循环 i = 0..SECTION_STEPS：
 *        t = i / SECTION_STEPS            // 0 → 1
 *        along = t * SECTION_LENGTH - SECTION_LENGTH / 2;
 *        x = cx + dx * along;
 *        z = cz + dz * along;
 *        distance = t * SECTION_LENGTH;
 *   3. 对每个点，查所有层的顶界：
 *        tops = LAYERS.map((layer) => layer.topAt(x, z));
 *   4. push { distance, x, z, tops }。
 *
 * 常见坑：
 *   - 不要用「屏幕像素」当距离，采样用的是米；
 *   - 采样点要包含起点和终点，所以循环是 <=，不是 <；
 *   - 不要在循环里 new 一堆 Vector3，直接返回普通对象最省；
 *   - 如果以后层顶面函数变得更陡，采样点要相应加密。
 *
 * 提示：
 *   const out: SectionSample[] = [];
 *   for (let i = 0; i <= SECTION_STEPS; i += 1) {
 *     // ...
 *   }
 *   return out;
 *
 * 验收：
 *   - angle 0°、offset 0 时，x 从 -500 走到 +500，z 基本不变；
 *   - angle 90° 时，z 从 -500 走到 +500，x 基本不变；
 *   - 每个样本的 tops 长度 = 4，且从浅到深单调递增。
 * =====================================================================
 */
function sampleSection(angleDeg: number, offsetValue: number): SectionSample[] {
  // TODO: 按上面的步骤采样。下面返回空数组，保证页面能先跑。
  return [];
}

/** 已给出：初始化 Canvas（处理 DPR，避免高分屏发虚） */
function setupCanvas(): void {
  const canvas = canvasRef.value;
  if (!canvas) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.parentElement?.clientWidth || 380;
  const height = 300;

  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);

  ctx = canvas.getContext("2d");
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);

  canvasWidth = width;
  canvasHeight = height;
}

/** 已给出：画空状态（采样没实现时显示网格 + 提示） */
function drawPlaceholder(): void {
  if (!ctx) return;

  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.fillStyle = "#0f1c24";
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= canvasWidth; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvasHeight);
    ctx.stroke();
  }
  for (let y = 0; y <= canvasHeight; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvasWidth, y);
    ctx.stroke();
  }

  ctx.fillStyle = "#9fb2bd";
  ctx.font = "12px 'Microsoft YaHei', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("TODO：补 sampleSection / drawSection 后", canvasWidth / 2, canvasHeight / 2 - 10);
  ctx.fillText("这里会显示彩色地层剖面", canvasWidth / 2, canvasHeight / 2 + 12);
}

/**
 * =====================================================================
 * TODO 2：把采样结果画成二维剖面
 * =====================================================================
 *
 * 输入：
 *   list —— TODO 1 采出来的 SectionSample[]
 *
 * 画布信息：
 *   canvasWidth / canvasHeight —— CSS 像素尺寸（setupCanvas 已处理 DPR）
 *   ctx                        —— 2D 上下文，坐标原点是左上角
 *
 * 建议步骤：
 *
 *   1. 清屏 + 铺深色背景；
 *   2. 留出边距：
 *        left = 38, right = 12, top = 16, bottom = 30
 *        plotW = canvasWidth - left - right
 *        plotH = canvasHeight - top - bottom
 *   3. 写两个映射函数：
 *        mx(distance) = left + (distance / SECTION_LENGTH) * plotW
 *        my(depth)    = top + (depth / BOTTOM) * plotH
 *   4. 先画网格与坐标轴：
 *        - 深度 0 / 200 / 400 / 600 / 800 / 1000 的水平线；
 *        - 距离 0 / 250 / 500 / 750 / 1000 的竖线；
 *        - 左轴写深度、下轴写距离。
 *   5. 逐层画色带：
 *        对第 i 层：
 *          - 从第一个采样点开始，沿「第 i 层顶界」从左画到右；
 *          - 再从最后一个采样点开始，沿「下一层顶界」从右画回左；
 *          - closePath 后 fillStyle = LAYERS[i].color，fill()。
 *        最后一层的底界用 BOTTOM。
 *   6. 再补一层层界描边（深色细线），让层与层之间更清楚。
 *
 * 常见坑：
 *   - 每一层都要单独 beginPath / closePath，否则会把所有层连成一团；
 *   - 下一层的顶界就是本层的底界；最后一层没有下一层，用 BOTTOM；
 *   - 深度是「正数向下」，my() 里不要再取负号；
 *   - 画布为了同时放下水平长度和深度，纵向做了压缩，这是正常的；
 *   - 采样点为空时直接 return，不要画出一堆 NaN。
 *
 * 提示：
 *   const topDepth = Math.max(0, sample.tops[i]);
 *   const bottomDepth = i + 1 < LAYERS.length
 *     ? Math.max(topDepth + 1, sample.tops[i + 1])
 *     : BOTTOM;
 *
 * 验收：
 *   - 4 层颜色从上到下顺序正确；
 *   - 层界线连续，没有锯齿状断开；
 *   - 拖动角度/偏移时，色带跟着变化；
 *   - 坐标轴刻度和单位看得清。
 * =====================================================================
 */
function drawSection(list: SectionSample[]): void {
  // TODO: 清屏、画网格、逐层铺色带、画层界与坐标轴。
  // 现在先复用空状态，保证页面能跑。
  drawPlaceholder();
}

/** 已给出：更新三维剖面线、采样、二维剖面 */
function updateSection(): void {
  updateSectionVisuals(angle.value, offset.value);
  samples.value = sampleSection(angle.value, offset.value);
  sampleCount.value = samples.value.length;
  drawSection(samples.value);
}

watch([angle, offset], updateSection);

function animate(): void {
  rafId = requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;
  controls?.update();
  renderer.render(scene, camera);
}

function dispose(): void {
  cancelAnimationFrame(rafId);
  resizeObserver?.disconnect();
  canvasObserver?.disconnect();
  controls?.dispose();

  scene?.traverse((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material as
      | THREE.Material
      | THREE.Material[]
      | undefined;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });

  renderer?.dispose();
  renderer?.domElement.remove();

  samples.value = [];
  sectionLine = null;
  sectionPlane = null;
  ctx = null;
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
  resizeObserver = null;
  canvasObserver = null;
}

onMounted(() => {
  const host = hostRef.value;
  const canvas = canvasRef.value;
  if (!host || !canvas) return;

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
  host.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color("#e9f1f4");

  camera = new THREE.PerspectiveCamera(
    45,
    (host.clientWidth || 1) / (host.clientHeight || 1),
    1,
    12000,
  );
  camera.position.set(1500, 1300, 1900);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, -420, 0);
  controls.enableDamping = true;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5b6b75, 1.05));
  const key = new THREE.DirectionalLight(0xfff3e2, 1.5);
  key.position.set(1400, 2200, 1600);
  scene.add(key);

  const grid = new THREE.GridHelper(1600, 16, 0xa8bcc7, 0xdae5ea);
  grid.position.y = 2;
  scene.add(grid);

  buildStrata();
  buildSectionVisuals();
  setupCanvas();
  updateSection();

  resizeObserver = new ResizeObserver(() => {
    if (!camera || !renderer) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  });
  resizeObserver.observe(host);

  // Canvas 宽度跟随面板；父容器尺寸变化时重新设置并重画
  if (canvas.parentElement) {
    canvasObserver = new ResizeObserver(() => {
      setupCanvas();
      drawSection(samples.value);
    });
    canvasObserver.observe(canvas.parentElement);
  }

  animate();
});

onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

<style scoped lang="scss">
.l11-canvas-wrap {
  width: 100%;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid #223642;
  background: #0f1c24;
}

.l11-canvas {
  display: block;
  width: 100%;
  height: 300px;
}

.l11-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin-top: 8px;
  font-size: 10px;
  color: #6b7f8a;
}

.l11-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;

  i {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 2px;
  }
}

.l11-hint {
  margin: 10px 0 0;
  padding-top: 8px;
  border-top: 1px dashed #e3ebef;
  font-size: 10px;
  line-height: 1.7;
  color: #8a9ca7;
}
</style>
