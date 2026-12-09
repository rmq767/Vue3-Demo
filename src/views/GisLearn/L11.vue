<!-- prettier-ignore -->
/**
 * L11 · 任意剖切线与剖面（已实现）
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
 * ============ 已给出 / 本课实现 ============
 *
 * 已给出：
 *   - 4 层地层块体（顶底网格 + 四壁闭合）
 *   - 角度/偏移滑杆、三维剖面线、半透明切面
 *   - Canvas 初始化、网格与坐标轴、层色图例
 *   - sectionFrame()：把角度/偏移换算成剖面线的中心和方向
 *
 * 核心 1：sampleSection
 *   沿剖面线等距离采样，返回每个点的 x/z 和各层顶界深度。
 *
 * 核心 2：drawSection
 *   把采样结果画到 Canvas：先铺色带，再画层界线、坐标轴和刻度。
 *
 * ============ 建议阅读顺序 ============
 *
 * 第一次看容易晕，按这个顺序读会顺很多：
 *   1. surface() / LAYERS  —— 先弄清「地层长什么样」；
 *   2. sectionFrame()      —— 再弄清「角度 + 偏移怎么变成一条线」；
 *   3. sampleSection()     —— 接着弄清「怎么沿线取数」；
 *   4. drawSection()       —— 最后弄清「怎么把数画成二维图」。
 * buildLayerGeometry() / buildSectionVisuals() 只是三维表现，
 * 看不懂可以先跳过，不影响理解二维剖面。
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
      <input
        v-model.number="angle"
        class="lesson-range"
        type="range"
        min="0"
        max="180"
        step="1"
      />

      <div class="lesson-field">
        <span>垂直偏移</span>
        <strong>{{ offset.toFixed(0) }} m</strong>
      </div>
      <input
        v-model.number="offset"
        class="lesson-range"
        type="range"
        min="-260"
        max="260"
        step="5"
      />

      <div class="lesson-field">
        <span>采样点数</span>
        <strong>{{ sampleCount }}</strong>
      </div>

      <!-- 二维剖面：由 drawSection 负责画 -->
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
        <li>sampleSection：沿线采样 121 个点</li>
        <li>drawSection：色带、层界与坐标轴</li>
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

/**
 * 区块平面尺寸（m）：700 × 700 的正方形地块。
 * 下面所有 x / z 坐标都以区块中心为原点，范围是 -350 ~ +350。
 */
const SIZE = 700;

/**
 * 网格密度：每个方向切 24 段。
 * 24 段 → 每面 25 × 25 = 625 个顶点。
 * 这个数越大，起伏的曲面越光滑，但顶点/三角形也越多；
 * 本课的起伏只有 ±70 m，24 段已经够用。
 */
const SEG = 24;

/**
 * 最底层底界埋深（m）。
 * 最后一层（三叠系）没有"下一层"可以贴，就统一戳到这个深度为止。
 */
const BOTTOM = 1000;

/**
 * 剖面线长度（m）：取 1000，比区块对角线（700 × √2 ≈ 990）还长一点。
 * 为什么故意取长一点？因为剖面线是绕着区块中心转的，
 * 只有比对角线长，转到任何角度都能完整切穿整个区块，不会两头差一截。
 */
const SECTION_LENGTH = 1000;

/**
 * 采样段数：把 1000 m 的剖面线分成 120 段。
 * 段数 + 1 = 采样点数，所以实际是 121 个点（包含起点和终点）。
 * 点越多曲线越平滑，但也要多算 121 次 × 4 层。
 */
const SECTION_STEPS = 120;

/**
 * 区域构造：缓褶皱 + 东倾
 *
 * 【人话版】这就是一张"地表形态表"：
 * 你给出平面坐标 (x, z)，它告诉你这个位置比平均面高/低多少米（可正可负）。
 *
 * 公式拆开看：
 *   70 * sin(x / 180) * cos(z / 160)
 *     → 像一张被轻轻揉过的纸：x 方向是波浪，z 方向也是波浪，
 *       两个方向叠起来就是"缓褶皱"，上下起伏约 ±70 m。
 *       180、160 只是"波长旋钮"：数字越大，波浪越平缓。
 *   - x * 0.015
 *     → 整体向东倾斜：x 越大（越往东），减得越多，埋深越大。
 *       0.015 是坡度旋钮，x 走 700 m 大概多埋 10.5 m。
 *
 * 关键设计：4 层地层都叠加同一个 surface()，只是基准深度不同，
 * 所以层与层永远平行、不会交叉（不然三维里会穿模）。
 */
function surface(x: number, z: number): number {
  return 70 * Math.sin(x / 180) * Math.cos(z / 160) - x * 0.015;
}

/**
 * 4 层演示地层：顶界深度依次加深
 *
 * 每一层的 topAt(x, z) 都返回"这一层顶界在坐标 (x, z) 处的埋深（米，正数向下）"。
 * 可以把每一层想成一张"有起伏的毯子"，从上往下依次是：
 *
 *   第四系  topAt = 0                 （地表，永远是 0）
 *   白垩系  topAt = 110 + surface()   （地表下约 110 m 处起伏）
 *   侏罗系  topAt = 460 + surface()   （约 460 m）
 *   三叠系  topAt = 760 + surface()   （约 760 m）
 *
 * 相邻两层之间的差值，就是上一层地层的"厚度"。
 * 本课里 4 层互不交叉，所以随便怎么切，层序都是稳定的。
 */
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
 * sampleSection 会直接复用这个函数，不要另写一套角度公式。
 */
function sectionFrame(
  angleDeg: number,
  offsetValue: number,
): { cx: number; cz: number; dx: number; dz: number } {
  // 角度转弧度：三角函数只认弧度，不认"度"
  const rad = THREE.MathUtils.degToRad(angleDeg);

  // 方向向量：角度 a 指向 (cos a, sin a)
  //   0°   → (1, 0)  沿 +x（东）
  //   90°  → (0, 1)  沿 +z（南）
  //   180° → (-1, 0) 沿 -x（西）
  // 它是"单位向量"：长度恒为 1，所以可以放心地拿它乘距离。
  const dx = Math.cos(rad);
  const dz = Math.sin(rad);

  // 垂直方向：把方向向量转 90°，得到 (-sin a, cos a)。
  // 就像开车时"往左打一把方向盘"。
  const px = -Math.sin(rad);
  const pz = Math.cos(rad);

  // 偏移 = 沿垂直方向把整条线平移到旁边。
  // 角度固定、只改偏移时，线的方向不变，只是像刀一样左右平移。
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
 * 【人话版】这一层地层就是一块"有厚度的毯子"：
 *   - 上面那面跟着地表起伏（= 本层顶界）；
 *   - 下面那面贴着下一层的顶界（= 本层底界）；
 *   - 四周再用墙围起来，形成封闭的块体。
 *
 * 【顶点怎么排】
 *   一个 (SEG+1) × (SEG+1) 的格子，共 N 个点。
 *   前 N 个点放在"顶面"，后 N 个点放在"底面"，
 *   编号 k 和 k + N 是同一根竖线上的上下两个点。
 *
 * 【数值怎么存】
 *   positions 是"扁平数组"：每 3 个数字 = 一个点的 (x, y, z)，
 *   所以总长度 = 2 个面 × N 个点 × 3 = 2 * N * 3。
 *
 * 注意：Three 的 y 轴向上，而埋深是"正数向下"，
 * 所以顶点 y 要取负号（埋深 110 m → y = -110）。
 */
function buildLayerGeometry(
  topAt: (x: number, z: number) => number,
  bottomAt: (x: number, z: number) => number,
): THREE.BufferGeometry {
  // N：单个面的顶点总数（顶面一份、底面一份）
  const N = (SEG + 1) * (SEG + 1);
  // 2 个面 × N 个点 × 每个点 3 个坐标
  const positions = new Float32Array(2 * N * 3);
  // indices：三角形的"顶点编号"清单，每 3 个数字拼一个三角形
  const indices: number[] = [];
  // 区块以 (0,0) 为中心，所以坐标从 -half 铺到 +half
  const half = SIZE / 2;
  // 相邻两个网格点之间的距离（m）
  const step = SIZE / SEG;

  // 第一步：铺顶点。j 是行号（z 方向），i 是列号（x 方向）
  for (let j = 0; j <= SEG; j += 1) {
    for (let i = 0; i <= SEG; i += 1) {
      const x = -half + i * step;
      const z = -half + j * step;
      // k：这个点在"顶面"里的编号；kb = k + N 就是它在"底面"里的编号
      const k = i + j * (SEG + 1);

      // 顶面：y = -本层顶界埋深
      positions[k * 3] = x;
      positions[k * 3 + 1] = -topAt(x, z);
      positions[k * 3 + 2] = z;

      // 底面：同样的 x / z，只是 y 换成"下一层顶界"（或最底层 BOTTOM）
      const kb = k + N;
      positions[kb * 3] = x;
      positions[kb * 3 + 1] = -bottomAt(x, z);
      positions[kb * 3 + 2] = z;
    }
  }

  // 第二步：把每个小格子拆成两个三角形（顶面、底面各拆一遍）
  //
  //   a --- b        a: 左上    b: 右上
  //   |  \  |        d: 左下    c: 右下
  //   d --- c
  //
  // 注意顺序 a → c → b 是"逆时针"：
  // Three 靠顶点顺序判断正面朝哪边，逆时针 → 法线朝上/朝外。
  // 如果顺序反了，面会朝里，看起来就是黑的（或直接看不见）。
  for (let j = 0; j < SEG; j += 1) {
    for (let i = 0; i < SEG; i += 1) {
      const a = i + j * (SEG + 1);
      const b = a + 1;
      const d = a + (SEG + 1);
      const c = d + 1;

      // 顶面的两个三角形
      indices.push(a, c, b, a, d, c);
      // 底面的两个三角形（编号整体 +N，绕序反过来让法线朝下）
      indices.push(N + a, N + b, N + c, N + a, N + c, N + d);
    }
  }

  // 第三步：围四周的墙。
  // 先把"边界上的点"按一圈的顺序串成 loop（南 → 东 → 北 → 西），
  // 相邻两个点 + 它们下方对应的两个点，正好围出一个竖着的四边形（再拆两个三角形）。
  // 每一段都故意跳过起点，避免四个角被重复放进 loop（重复会生成零面积的破三角形）。
  const loop: number[] = [];
  for (let i = 0; i <= SEG; i += 1) loop.push(i); // 南边：左 → 右
  for (let j = 1; j <= SEG; j += 1) loop.push(j * (SEG + 1) + SEG); // 东边：上 → 下
  for (let i = SEG - 1; i >= 0; i -= 1) loop.push(i + SEG * (SEG + 1)); // 北边：右 → 左
  for (let j = SEG - 1; j >= 1; j -= 1) loop.push(j * (SEG + 1)); // 西边：下 → 上

  for (let n = 0; n < loop.length; n += 1) {
    const t1 = loop[n];
    const t2 = loop[(n + 1) % loop.length]; // 到最后一个点时绕回第一个，把环闭合
    indices.push(t1, t2, N + t2, t1, N + t2, N + t1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  // 根据三角形自动算每个顶点的法线：
  // 光照就是靠法线判断"这面朝哪、该多亮"，没有法线块体会变成一片死黑。
  geometry.computeVertexNormals();
  // 算一个能包住整个块体的球：
  // Three 用它做视锥剔除（镜头看不见就跳过不画），射线拾取也会用到。
  geometry.computeBoundingSphere();
  return geometry;
}

/** 已给出：把 4 层地层体加进场景 */
function buildStrata(): void {
  if (!scene) return;

  LAYERS.forEach((layer, index) => {
    // 本层的底界 = 下一层的顶界。
    // 这样 4 层像叠被子一样严丝合缝，不会在层与层之间露一条缝。
    // 最后一层没有"下一层"，就直接到底 BOTTOM。
    const next = LAYERS[index + 1];
    const bottomAt = next ? next.topAt : () => BOTTOM;

    const material = new THREE.MeshStandardMaterial({
      color: layer.color,
      // roughness 越大越"哑光"，metalness 越大越像金属。
      // 岩土不是塑料，所以粗糙度高、金属度几乎为 0。
      roughness: 0.95,
      metalness: 0.02,
      // DoubleSide：正反两面都画。块体被剖开或镜头钻进内部时，
      // 内壁也有颜色，不会出现"里面是空的"。
      side: THREE.DoubleSide,
      // 【透明相关的两个参数】
      // transparent = true + opacity < 1 → 整层变成半透明，
      // 目的是让镜头能隐约看到埋在块体内部的剖面切面。
      //
      // 但要记住半透明的两个副作用：
      //   1) 颜色会叠着混，层数一多整体就发灰；
      //   2) 半透明物体默认仍然会"写深度"，
      //      也就是会把里面的切面挡掉（想看切面见下面 depthWrite 的说明）。
      transparent: true,
      opacity: 0.14,
      // 不写深度：半透明地层不互相遮挡，里面的剖面切面才看得见
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(
      buildLayerGeometry(layer.topAt, bottomAt),
      material,
    );
    // 起个名字只是为了调试时好认，不影响画面
    mesh.name = `layer-${layer.id}`;
    scene?.add(mesh);
  });
}

/**
 * 已给出：建三维剖面线 + 半透明切面
 *
 * 这里建两个东西：
 *   1) sectionLine  —— 贴着地表的绿色"刀口线"，告诉你刀从哪儿切；
 *   2) sectionPlane —— 从地表一直垂到井底的半透明"刀片"。
 *
 * 现在只建"空的壳"（几何 + 材质），
 * 具体位置留给 updateSectionVisuals() 在每次拖动滑杆时去填。
 */
function buildSectionVisuals(): void {
  if (!scene) return;

  // 线：BufferGeometry 先留空，updateSectionVisuals 里再塞进 61 个点
  sectionLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0x1f8a70 }),
  );
  scene.add(sectionLine);

  // 半透明刀片：只需要 4 个角点，用索引拼成 2 个三角形
  //
  //   0 --- 1      0: 起点·地表    1: 终点·地表
  //   |  /  |      2: 终点·井底    3: 起点·井底
  //   3 --- 2      两个三角形：(0,1,2) 和 (0,2,3)
  //
  // 现在 4 个点全是 (0,0,0)，等 updateSectionVisuals 写入真实坐标。
  const planeGeometry = new THREE.BufferGeometry();
  planeGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(4 * 3), 3),
  );
  planeGeometry.setIndex([0, 1, 2, 0, 2, 3]);

  sectionPlane = new THREE.Mesh(
    planeGeometry,
    // MeshBasicMaterial：不受光照影响，给什么颜色就显示什么颜色。
    // 切面只是"示意"，不需要明暗，所以用它比 MeshStandardMaterial 更直观。
    new THREE.MeshBasicMaterial({
      color: 0x1f8a70,
      // 半透明，像一块染色玻璃
      transparent: true,
      opacity: 0.14,
      // 正反两面都能看到；只画正面的话，镜头转到背面它就"消失"了
      side: THREE.DoubleSide,
      // depthWrite = false：不往"深度缓冲"里写自己的距离。
      //
      // 深度缓冲可以理解成每个像素的一张"谁离镜头更近"的登记表：
      // 每个像素只保留最近的那个物体，后画的如果更远就直接丢弃。
      // 半透明物体如果也去登记，就会把本该透出来的东西挡掉。
      // 关掉之后它只"读表判断自己是否被挡"，不"写表去挡别人"。
      //
      // 小实验：把它改成 true，你会发现镜头转到某些角度时，
      // 这块切面会被前面的地层墙挡没，或者半透明叠加处出现硬边。
      depthWrite: false,
    }),
  );
  // renderOrder = 2：让它在普通不透明物体（默认 0）之后绘制。
  // 半透明物体应该"最后画"，否则混合时它后面的东西还没画出来，结果就不对。
  sectionPlane.renderOrder = 2;
  scene.add(sectionPlane);
}

/**
 * 已给出：根据角度/偏移更新三维剖面线与切面位置
 *
 * 这是"滑杆 → 三维"的桥梁：
 * 每次拖动角度/偏移，都会重新算一遍线的位置和刀片的四个角。
 */
function updateSectionVisuals(angleDeg: number, offsetValue: number): void {
  const { cx, cz, dx, dz } = sectionFrame(angleDeg, offsetValue);
  const half = SECTION_LENGTH / 2;

  // 1) 顶面线：沿剖面线取 61 个点，让线跟着地表起伏走。
  //    点太少线会变成生硬的折线，61 个点肉眼已经看不出棱角。
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= 60; i += 1) {
    const t = i / 60;
    // along：以剖面线中点为 0，向两头各走 half 米
    const along = t * SECTION_LENGTH - half;
    const x = cx + dx * along;
    const z = cz + dz * along;
    // y 取 -顶界埋深，再抬高 8 m：
    // 如果线和地表 y 完全相等，两个面贴在一起会互相"打架"闪烁（z-fighting）；
    // 抬高一点点肉眼看不出来，却能稳定地把线压在地表上面。
    points.push(new THREE.Vector3(x, -LAYERS[0].topAt(x, z) + 8, z));
  }

  if (sectionLine) {
    // 换新几何前先把旧的 dispose 掉，否则每次拖动都会在显存里留一份垃圾
    sectionLine.geometry.dispose();
    sectionLine.geometry = new THREE.BufferGeometry().setFromPoints(points);
  }

  // 2) 半透明切面：四个角点 = 线的起点/终点 × 地表(0)/井底(-BOTTOM)
  //    写入顺序必须和上面索引 (0,1,2) (0,2,3) 对得上，不能乱填。
  const startX = cx - dx * half;
  const startZ = cz - dz * half;
  const endX = cx + dx * half;
  const endZ = cz + dz * half;

  const position = sectionPlane?.geometry.getAttribute("position") as
    | THREE.BufferAttribute
    | undefined;

  if (position) {
    // 0: 起点·地表    1: 终点·地表
    position.setXYZ(0, startX, 0, startZ);
    position.setXYZ(1, endX, 0, endZ);
    // 2: 终点·井底    3: 起点·井底
    position.setXYZ(2, endX, -BOTTOM, endZ);
    position.setXYZ(3, startX, -BOTTOM, startZ);
    // 告诉 Three"顶点数据变了，请重新上传到 GPU"
    position.needsUpdate = true;
    // 顶点动了，包围球也要重算，否则可能被误剔除（该画的时候不画）
    sectionPlane?.geometry.computeBoundingSphere();
  }
}

/**
 * =====================================================================
 * 核心 1：沿剖面线采样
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
  const { cx, cz, dx, dz } = sectionFrame(angleDeg, offsetValue);
  const half = SECTION_LENGTH / 2;
  const out: SectionSample[] = [];

  // i 从 0 走到 SECTION_STEPS（含），所以一共 SECTION_STEPS + 1 = 121 个点，
  // 起点（i = 0）和终点（i = SECTION_STEPS）都会被采到。
  for (let i = 0; i <= SECTION_STEPS; i += 1) {
    // t：0 → 1 的进度条
    const t = i / SECTION_STEPS;
    // along：沿剖面线、以中点为 0 的坐标（-500 → +500）
    const along = t * SECTION_LENGTH - half;
    const x = cx + dx * along;
    const z = cz + dz * along;
    // distance：从起点算起的水平距离（m），二维图的横轴用的就是它，
    // 不是屏幕像素，所以和窗口大小无关。
    const distance = t * SECTION_LENGTH;
    // 依次查 4 层的顶界埋深，顺序和 LAYERS 一一对应
    const tops = LAYERS.map((layer) => layer.topAt(x, z));
    out.push({ distance, x, z, tops });
  }
  return out;
}

/**
 * 已给出：初始化 Canvas（处理 DPR，避免高分屏发虚）
 *
 * 【为什么要这么麻烦】
 * 高分屏（比如 DPR = 2 的笔记本）上，1 个 CSS 像素实际由 2 × 2 个物理像素组成。
 * 如果画布只按 CSS 像素开尺寸，浏览器就会把图"拉伸"去填满，看起来发虚。
 *
 * 做法：
 *   1. 把画布的实际像素尺寸放大 dpr 倍（width/height）；
 *   2. 再用 setTransform(dpr, ...) 把绘图坐标系缩回 CSS 像素。
 * 这样后面写代码时仍然按 CSS 像素思考，显示却是物理分辨率，边缘就清晰了。
 */
function setupCanvas(): void {
  const canvas = canvasRef.value;
  if (!canvas) return;

  // 限制最大 2 倍：4K 屏上再往上翻倍，像素太多会明显掉帧
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // 宽度跟随父容器（右侧面板），高度固定 300
  const width = canvas.parentElement?.clientWidth || 380;
  const height = 300;

  // style 是"显示尺寸"（CSS 像素），width/height 是"实际像素"
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);

  ctx = canvas.getContext("2d");
  // 之后所有绘制坐标都按 CSS 像素来，DPR 的放大由这里统一处理
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);

  canvasWidth = width;
  canvasHeight = height;
}

/** 已给出：采样为空时的兜底画面（正常流程不会走到这里） */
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
  ctx.fillText(
    "暂无采样数据",
    canvasWidth / 2,
    canvasHeight / 2 - 10,
  );
  ctx.fillText(
    "请检查 sampleSection 是否返回了结果",
    canvasWidth / 2,
    canvasHeight / 2 + 12,
  );
}

/**
 * =====================================================================
 * 核心 2：把采样结果画成二维剖面
 * =====================================================================
 *
 * 输入：
 *   list —— sampleSection 采出来的 SectionSample[]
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
  if (!ctx) return;

  // 没有采样结果时退回空状态，避免画出一堆 NaN
  if (!list.length) {
    drawPlaceholder();
    return;
  }

  // 1) 清屏 + 铺深色背景
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);
  ctx.fillStyle = "#0f1c24";
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // 2) 边距与绘图区
  //    left 留宽一点放深度刻度文字；bottom 放下方距离刻度；
  //    剩下的矩形区域才是真正画地层的地方。
  const left = 38;
  const right = 12;
  const top = 16;
  const bottom = 30;
  const plotW = canvasWidth - left - right;
  const plotH = canvasHeight - top - bottom;

  // 3) 两个"翻译函数"：把真实单位（米）翻译成画布像素
  //
  //    mx(500)  → 水平距离 500 m 对应的 x 像素
  //    my(400)  → 埋深 400 m 对应的 y 像素
  //
  // 注意 canvas 的 y 轴是"向下为正"，而深度也是"向下为正"，
  // 两者方向刚好一致，所以 my 里直接加、不用取负号。
  const mx = (distance: number) => left + (distance / SECTION_LENGTH) * plotW;
  const my = (depth: number) => top + (depth / BOTTOM) * plotH;

  // 4) 网格与刻度
  //    网格的作用只是"参照物"，颜色压得很淡，不能抢地层色带的戏。
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.fillStyle = "#8ea3ae";
  ctx.font = "10px 'Microsoft YaHei', sans-serif";

  // 横线 = 深度刻度（0 / 200 / ... / 1000）
  // 数字写在左边距里，所以 textAlign 用 right（右对齐到坐标轴）
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let depth = 0; depth <= BOTTOM; depth += 200) {
    const y = my(depth);
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + plotW, y);
    ctx.stroke();
    ctx.fillText(String(depth), left - 6, y);
  }

  // 竖线 = 距离刻度（0 / 250 / ... / 1000）
  // 数字写在图下方，所以 textAlign 用 center（对准竖线居中）
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let distance = 0; distance <= SECTION_LENGTH; distance += 250) {
    const x = mx(distance);
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, top + plotH);
    ctx.stroke();
    ctx.fillText(String(distance), x, top + plotH + 6);
  }

  // 5) 逐层铺色带
  //
  // 【关键思路】每一层画成一个"闭合多边形"，相当于一张纸条：
  //
  //   顶界（本层）：  ●───●───●───●    从左画到右
  //                   │           │
  //   底界（下一层）：  ●───●───●───●    从右画回左，自动封口
  //
  // 为什么"从右画回左"？因为多边形必须首尾相连才能 fill。
  // 去程画顶界、回程画底界，回程结束时正好回到起点，closePath 再补一刀闭合。
  // 如果只画去程就 fill，canvas 会自己"直线连回起点"，色带就会缺一大块。
  //
  // Math.max(0, ...) 是保险丝：万一某处算出的深度是负数（高于地表），
  // 就按 0 处理，避免多边形上下翻转、填出一片黑。
  const topDepthAt = (sample: SectionSample, layerIndex: number) =>
    Math.max(0, sample.tops[layerIndex]);

  for (let i = 0; i < LAYERS.length; i += 1) {
    // 每一层都要单独 beginPath：
    // 否则所有层的路径会连在一起，一次 fill 会把它们混成一团。
    ctx.beginPath();

    // 去程：本层顶界，从左 → 右
    list.forEach((sample, index) => {
      const x = mx(sample.distance);
      const y = my(topDepthAt(sample, i));
      if (index === 0) ctx?.moveTo(x, y);
      else ctx?.lineTo(x, y);
    });

    // 回程：本层底界（= 下一层顶界），从右 → 左
    // 最后一层没有下一层，底界直接用 BOTTOM（井底）。
    for (let index = list.length - 1; index >= 0; index -= 1) {
      const sample = list[index];
      const depth = i + 1 < LAYERS.length ? topDepthAt(sample, i + 1) : BOTTOM;
      ctx.lineTo(mx(sample.distance), my(depth));
    }

    ctx.closePath();
    ctx.fillStyle = LAYERS[i].color;
    ctx.fill();
  }

  // 6) 层界描边：把每层顶界再描一条深色细线，
  //    相邻两层颜色接近时也能看清分界，不会糊成一片。
  ctx.strokeStyle = "rgba(15,28,36,0.5)";
  ctx.lineWidth = 1;
  for (let i = 1; i < LAYERS.length; i += 1) {
    ctx.beginPath();
    list.forEach((sample, index) => {
      const x = mx(sample.distance);
      const y = my(topDepthAt(sample, i));
      if (index === 0) ctx?.moveTo(x, y);
      else ctx?.lineTo(x, y);
    });
    ctx.stroke();
  }

  // 7) 坐标轴：左边一条竖轴（深度），下边一条横轴（距离），
  //    一次路径画完 L 形，比画两条线少一次 stroke。
  ctx.strokeStyle = "rgba(255,255,255,0.3)";
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(left, top + plotH);
  ctx.lineTo(left + plotW, top + plotH);
  ctx.stroke();

  // 8) 轴标题：写在绘图区内部的两个角上，就不会和刻度数字打架
  ctx.fillStyle = "rgba(159,178,189,0.8)";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("深度 / m", left + 4, top + 4);
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.fillText("距离 / m", left + plotW - 4, top + plotH - 4);
}

/**
 * 已给出：更新三维剖面线、采样、二维剖面
 *
 * 三条数据流共用同一组「角度 + 偏移」，所以三维和二维永远对得上：
 *   1. 三维：线 + 切面搬到新位置；
 *   2. 采样：沿线重新查一遍各层顶界；
 *   3. 二维：拿刚采到的数据重画色带。
 */
function updateSection(): void {
  updateSectionVisuals(angle.value, offset.value);
  samples.value = sampleSection(angle.value, offset.value);
  sampleCount.value = samples.value.length;
  drawSection(samples.value);
}

// 监听角度/偏移两个滑杆，任何一个变了就整体刷新一次。
// 这就是"拖动滑杆 → 三维线和二维剖面同时变化"的全部秘密。
watch([angle, offset], updateSection);

function animate(): void {
  // 每帧先预约下一帧，再去渲染。
  // 先预约的好处：就算这一帧渲染偶尔抛错，下一帧仍然会来，不会整页卡死。
  rafId = requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;
  // OrbitControls 开了阻尼（enableDamping），必须每帧 update 一次，
  // 镜头才会平滑地"滑"到松开鼠标后的最终位置。
  controls?.update();
  renderer.render(scene, camera);
}

/**
 * 已给出：卸载页面时清理资源
 *
 * Three 的几何、材质、纹理都占显存，JS 的垃圾回收管不到 GPU 那边，
 * 必须手动 dispose，否则来回切几次课程显存就满了。
 */
function dispose(): void {
  // 停掉动画循环，否则页面都走了它还在跑
  cancelAnimationFrame(rafId);
  // 停掉两个尺寸监听
  resizeObserver?.disconnect();
  canvasObserver?.disconnect();
  // 解绑 OrbitControls 挂在 DOM 上的鼠标/触摸事件
  controls?.dispose();

  // 遍历场景，把每个物体的几何和材质都还回去
  scene?.traverse((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material as
      | THREE.Material
      | THREE.Material[]
      | undefined;
    // 材质可能是一个，也可能是数组，两种都要处理
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });

  // 销毁渲染器，并把它插进页面的 canvas 元素移走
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

  // ---- 1. 渲染器：负责把场景画到网页上 ----
  renderer = new THREE.WebGLRenderer({ antialias: true }); // antialias 开抗锯齿，斜线不毛糙
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); // 同样限制 2 倍，防止高分屏掉帧
  renderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
  host.appendChild(renderer.domElement); // 把 Three 生成的 canvas 塞进左侧舞台

  // ---- 2. 场景：所有物体的"容器"，背景是浅蓝灰 ----
  scene = new THREE.Scene();
  scene.background = new THREE.Color("#e9f1f4");

  // ---- 3. 相机：透视相机，参数依次是 视场角 / 宽高比 / 近裁剪面 / 远裁剪面 ----
  // 近裁剪 1、远裁剪 12000：离镜头太近或太远的物体会被裁掉，不影响本课。
  camera = new THREE.PerspectiveCamera(
    45,
    (host.clientWidth || 1) / (host.clientHeight || 1),
    1,
    12000,
  );
  // 相机放在右上前方，斜着俯视区块
  camera.position.set(1500, 1300, 1900);

  // ---- 4. 轨道控制器：用鼠标拖拽旋转 / 滚轮缩放 ----
  controls = new OrbitControls(camera, renderer.domElement);
  // 视线焦点对齐区块中部（y = -420 大约在第二层附近），旋转时不会绕着地面打转
  controls.target.set(0, -420, 0);
  controls.enableDamping = true; // 惯性阻尼，松手后镜头会滑一小段
  controls.update();

  // ---- 5. 灯光：一盏"天光"铺底 + 一盏方向光打亮侧面 ----
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5b6b75, 1.05));
  const key = new THREE.DirectionalLight(0xfff3e2, 1.5);
  key.position.set(1400, 2200, 1600);
  scene.add(key);

  // ---- 6. 地面参考网格：1600 m 见方、16 格，抬高 2 m 避免和地表闪烁 ----
  const grid = new THREE.GridHelper(1600, 16, 0xa8bcc7, 0xdae5ea);
  grid.position.y = 2;
  scene.add(grid);

  // ---- 7. 搭内容：4 层地层 → 剖面线/切面 → 二维画布 → 首帧数据 ----
  buildStrata();
  buildSectionVisuals();
  setupCanvas();
  updateSection();

  // ---- 8. 舞台尺寸变化时，同步相机宽高比，避免画面被拉变形 ----
  resizeObserver = new ResizeObserver(() => {
    if (!camera || !renderer) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix(); // 改了相机参数必须调这个，否则不生效
    renderer.setSize(width, height);
  });
  resizeObserver.observe(host);

  // ---- 9. 二维 Canvas 宽度跟随面板；父容器尺寸变化时重新设置并重画 ----
  // 注意：改完 canvas 宽高后画布内容会被清空，所以要紧接着重画一次。
  if (canvas.parentElement) {
    canvasObserver = new ResizeObserver(() => {
      setupCanvas();
      drawSection(samples.value);
    });
    canvasObserver.observe(canvas.parentElement);
  }

  // ---- 10. 启动渲染循环 ----
  animate();
});

onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

<style scoped lang="scss">
.l11-canvas-wrap {
  width: 100%;
  flex-shrink: 0;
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

