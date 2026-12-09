<!-- prettier-ignore -->
/**
 * L09 · 双引擎视角同步（已实现）
 *
 * ============ 这一课到底在干什么（人话版） ============
 *
 * 画面里同时跑了两个"渲染引擎"，它们各画各的，最后叠在同一块屏幕上：
 *   第 0 层：Cesium 在地球上盖了一条"地形 + 影像"的底图（下面 .lesson-stage）
 *   第 1 层：Three 在上面盖了一层透明的玻璃（.l09-three-host），
 *            玻璃上画着线框盒子、坐标轴、网格
 *
 * 问题在于：这两层互不认识。Cesium 有自己的相机，Three 也有自己的相机。
 * 就像两个人分别用不同的镜头拍同一张桌子，然后把两张照片叠在一起——
 * 不把两个镜头"校准"到一模一样，画面就会错位。
 *
 * 所以这一课的核心就是：**一套相机，两个引擎**。
 * 谁有鼠标谁就是"主"（Cesium 主导 / Three 主导），
 * 每帧把主相机的位姿翻译给对方，让两个盒子严丝合缝地重合。
 *
 * ============ 三个必须先搞懂的名词 ============
 *
 * 1) ECEF（地心直角坐标 / Earth-Fixed）
 *    原点在**地心**，X 指向经度 0°、Y 指向东经 90°、Z 指向北极。
 *    单位是米。Cesium 内部所有位置基本都是这个坐标。
 *    可以理解成"从地心拉一根尺子到你的位置"。
 *
 * 2) ENU（东-北-天 / East-North-Up）
 *    原点在**你指定的那个站点**（本课是 SITE 那个经纬度），
 *    x = 正东，y = 正北，z = 正上方（天）。单位还是米。
 *    这是"以站点为中心"的局部坐标系，Three 场景就该搭在这样一个"局部小世界"里——
 *    因为 Three 的浮点精度撑不住地球尺度的大坐标。
 *
 * 3) Three 的坐标轴约定
 *    Three 默认是"y 朝上"的右手系，而 ENU 是"z 朝上"。
 *    所以两者需要一个**换轴**：Three 的 x=东、y=天、z=-北。
 *    注意 z 是"负的北"（因为 y、z 换位后要保持右手系，符号得翻一下）。
 *
 * ============ 本课文件结构 ============
 *
 * 实现 1 buildFrame()            ：建 ENU → Three 的两个"翻译矩阵"
 * 实现 2 syncThreeFromCesium()   ：Cesium 主导时，把 Cesium 相机搬给 Three
 * 实现 3 syncCesiumFromThree()   ：Three 主导时，把 Three 相机反算回 Cesium
 *
 * 其余部分（建场景、建盒子、模式切换、HUD、渲染循环、清理）都是已经给好的，
 * 核心实现集中在三个函数里。本文件里已经把每一步为什么这么做写进了注释。
 *
 * ============ 两个"反直觉"的关键认知 ============
 *
 * - 两套 WebGL 上下文不共享深度缓冲。Cesium 的地球/地形深度信息，
 *   Three 是看不见的。所以 Three 那层永远"浮在最上面"，盒子会穿过地形。
 *   这不是 bug，是叠层方案的天然代价（想解决得做深度共享，成本高得多）。
 *
 * - 只同步 position 不够。相机是有"姿态"的（朝向、俯仰、横滚），
 *   还有投影参数（fov、aspect、near、far）。只搬位置，一抬头就漂。
 *
 * ============ 验收标准 ============
 *
 * - Cesium 盒子和 Three 线框盒子重合；
 * - 两种模式切换时视角连续、不跳变；
 * - 旋转、缩放、倾斜时盒子不漂移；
 * - 卸载后无监听、raf、GPU 资源残留。
 */
<template>
  <div class="lesson-page l09-page">
    <!-- 第 0 层：Cesium 的容器，z-index: 0，里面能看到地球和实体盒子 -->
    <div ref="hostRef" class="lesson-stage"></div>

    <!--
      第 1 层：Three 的透明画布容器，z-index: 1，盖在 Cesium 上面。
      默认 pointer-events: none —— 平时鼠标事件要"穿过"它落到 Cesium 上，
      只有切到"Three 主导"时，setMode() 才会把它的 pointerEvents 打开。
    -->
    <div ref="threeHostRef" class="l09-three-host"></div>

    <!-- 第 3 层：左侧的教学卡片（z-index: 3），永远在最上面，不影响鼠标 -->
    <aside class="lesson-card">
      <header class="lesson-card-head">
        <h1>L09 · 双引擎视角同步</h1>
        <span>Cesium × Three · 一套相机</span>
      </header>

      <!-- 下面这些 <strong> 都是响应式数据，由 updateHud() 每帧刷新，方便你观察同步是否正确 -->
      <div class="lesson-field">
        <span>同步模式</span>
        <strong>{{ modeLabel }}</strong>
      </div>
      <div class="lesson-field">
        <span>ENU 原点</span>
        <strong>{{ SITE.lon.toFixed(5) }}, {{ SITE.lat.toFixed(5) }}</strong>
      </div>
      <div class="lesson-field">
        <span>相机高度</span>
        <strong>{{ Math.round(cameraHeight) }} m</strong>
      </div>
      <div class="lesson-field">
        <span>FOV / aspect</span>
        <!--
          这两个值是判断"投影参数有没有同步成功"的窗口：
          两种模式切换时，如果 fov/aspect 突然变了，说明投影没对齐，画面就会"缩放跳变"。
        -->
        <strong>{{ fov.toFixed(1) }}° / {{ aspect.toFixed(2) }}</strong>
      </div>
      <div class="lesson-field">
        <span>同步帧</span>
        <!-- 计数器：每同步一帧 +1。切模式后它应该继续往上涨，说明同步循环还活着 -->
        <strong>{{ syncFrames }}</strong>
      </div>

      <!-- 三个模式按钮：切换"谁拥有相机" -->
      <div class="l09-mode-row">
        <button
          class="lesson-btn"
          :class="{ 'is-active': mode === 'cesium' }"
          @click="setMode('cesium')"
        >
          Cesium 主导
        </button>
        <button
          class="lesson-btn"
          :class="{ 'is-active': mode === 'three' }"
          @click="setMode('three')"
        >
          Three 主导
        </button>
        <button
          class="lesson-btn"
          :class="{ 'is-active': mode === 'none' }"
          @click="setMode('none')"
        >
          关闭同步
        </button>
      </div>

      <ul class="lesson-tasks">
        <li>buildFrame：ENU → Three</li>
        <li>syncThreeFromCesium：Cesium 主导</li>
        <li>syncCesiumFromThree：Three 主导</li>
        <li>验证盒子重合、切换不跳、无漂移</li>
      </ul>

      <p class="l09-hint">
        切换「Cesium 主导」和「Three 主导」，旋转、缩放、倾斜，观察两个盒子是否始终重合。
      </p>
    </aside>

    <div class="lesson-tip">
      切换两种主导模式 · 观察 Cesium 盒子与 Three 线框盒子是否重合
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import * as Cesium from "cesium";
import * as THREE from "three";
// OrbitControls：Three 侧的鼠标控制器（拖拽旋转、滚轮缩放），只在 Three 主导时启用
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

/** 三种模式：谁在控制相机 */
type SyncMode = "none" | "cesium" | "three";

/**
 * 已知原点：后续换成区块中心即可
 * 整个 Three 场景（盒子、网格、坐标轴）都是以这个经纬度为原点搭的局部 ENU 世界。
 * 盒子在世界坐标里固定摆在 (0, 100, 0) —— 也就是"原点正上方 100 米"。
 */
const SITE = { lon: 105.42, lat: 30.18, height: 0 };

/**
 * 已给出：ECEF ↔ ENU 的基础矩阵
 *
 * origin       ：经纬度 → ECEF 点（地心直角坐标，单位米）
 * enuToFixed   ：4×4 矩阵，负责「ENU 局部坐标 → ECEF」
 *                （名字里的 Fixed 就是 Earth-Fixed，即 ECEF）
 * fixedToEnu   ：它的逆矩阵，负责「ECEF → ENU 局部坐标」
 *
 * 注意：Cesium 的 Matrix4 在内存里是**列主序**存的，
 * 和 Three 的 fromArray 约定一致，所以后面能直接 toArray → fromArray 搬过去。
 */
const origin = Cesium.Cartesian3.fromDegrees(SITE.lon, SITE.lat, SITE.height);
const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(origin);
const fixedToEnu = Cesium.Matrix4.inverse(enuToFixed, new Cesium.Matrix4());

/**
 * 同步所需的两个"翻译矩阵"（类型定义，真正的值在 buildFrame() 里生成）
 *
 *   threeFromEnu   ：ENU 点 → Three 点（只换轴，不平移）
 *   threeFromFixed ：ECEF 点 → Three 点（= threeFromEnu × fixedToEnu）
 *
 * 命名习惯是「AFromB = 把 B 坐标系里的点变到 A 坐标系」，
 * 读法从左往右：three from enu，就是"Three 坐标，来自 ENU"。
 */
interface SyncFrame {
  threeFromEnu: THREE.Matrix4;
  threeFromFixed: THREE.Matrix4;
}

// 两个 DOM 容器：Cesium 的、Three 的
const hostRef = ref<HTMLDivElement>();
const threeHostRef = ref<HTMLDivElement>();

// 响应式数据，只用于 HUD 显示，不参与渲染逻辑
const mode = ref<SyncMode>("none"); // 当前同步模式
const cameraHeight = ref(0); // Cesium 相机离地高度（米）
const fov = ref(45); // Three 相机的垂直视场角（度）
const aspect = ref(1); // Three 相机的宽高比
const syncFrames = ref(0); // 已经同步了多少帧

/**
 * 把 mode 翻译成给人看的文字。
 * computed 会缓存，只有 mode 变化才重新算，这里开销可以忽略。
 */
const modeLabel = computed(() => {
  if (mode.value === "cesium") return "Cesium 主导";
  if (mode.value === "three") return "Three 主导";
  return "未同步";
});

/**
 * 非响应式的引擎对象。
 * 这些是"重对象"（Viewer / WebGLRenderer 等），
 * 绝对不能放进 ref 里 —— Vue 会尝试深度代理它们，性能和兼容性都会炸，
 * 所以统一用普通 let 变量持有，卸载时手动置 null。
 */
let viewer: Cesium.Viewer | null = null;
let threeRenderer: THREE.WebGLRenderer | null = null;
let threeScene: THREE.Scene | null = null;
let threeCamera: THREE.PerspectiveCamera | null = null;
let overlayControls: OrbitControls | null = null;
let observer: ResizeObserver | null = null;
let rafId = 0; // requestAnimationFrame 的句柄，卸载时必须 cancel

/** 完成 buildFrame() 后这里会有值；同步函数先判空 */
let frame: SyncFrame | null = null;

/**
 * 实现 1：建立 ENU → Three 的坐标轴映射
 *
 * 约定：Three 的 x=东、y=上、z=-北。
 * 需要两个矩阵：
 *   threeFromEnu   = 把 ENU 点变成 Three 点
 *   threeFromFixed = threeFromEnu * fixedToEnu（把 ECEF 点变成 Three 点）
 *
 * ---- 为什么是这两个矩阵？----
 * 想定位一个物体，本质是把「物体在哪个坐标系里的坐标」一步步翻译成
 * 「Three 世界里的坐标」。翻译链条是：
 *
 *     ECEF  --fixedToEnu-->  ENU  --threeFromEnu-->  Three
 *
 * 矩阵乘法是"从右往左执行"的，所以三个矩阵乘起来就是：
 *
 *     threeFromFixed = threeFromEnu × fixedToEnu
 *
 * 这样任意一个 ECEF 点（比如 Cesium 相机的位置）左乘 threeFromFixed，
 * 就得到了它在 Three 里的位置。
 *
 * ---- 那个 set(...) 的数字在说什么？----
 * set() 是**按行**传参的，16 个数就是 4 行。上面那组数字等价于：
 *
 *     x_three =  x_enu        （东 = 东）
 *     y_three =  z_enu        （上 = 天）
 *     z_three = -y_enu        （-北，注意这个负号）
 *
 * 如果轴映射写错，你会看到：盒子翻转、旋转 90°、东西南北对调。
 *
 * 提示：
 *   const threeFromEnu = new THREE.Matrix4().set(
 *     1, 0, 0, 0,
 *     0, 0, 1, 0,
 *     0,-1, 0, 0,
 *     0, 0, 0, 1,
 *   );
 *   const threeFromFixed = new THREE.Matrix4()
 *     .fromArray(Cesium.Matrix4.toArray(fixedToEnu))
 *     .premultiply(threeFromEnu);
 *
 * 关于 .premultiply()：a.premultiply(b) 的结果是 b × a（b 乘在左边）。
 * 这里 a = 从 fixedToEnu 搬过来的矩阵，b = threeFromEnu，
 * 于是得到 threeFromEnu × fixedToEnu，正好符合上面的翻译链条。
 *
 * 观察：如果轴映射写错，盒子会翻转、旋转 90° 或东西南北颠倒。
 */
function buildFrame(): void {
  // 建立 ENU → Three 的翻译矩阵
  const threeFromEnu = new THREE.Matrix4().set(
    1,
    0,
    0,
    0,
    0,
    0,
    1,
    0,
    0,
    -1,
    0,
    0,
    0,
    0,
    0,
    1,
  );
  const threeFromFixed = new THREE.Matrix4()
    .fromArray(Cesium.Matrix4.toArray(fixedToEnu))
    .premultiply(threeFromEnu);
  frame = { threeFromEnu, threeFromFixed };
}

/**
 * 实现 2：Cesium 主导
 *
 * 每帧把 Cesium 相机完整搬给 Three：
 *   1. 用 cam.inverseViewMatrix 得到「相机 → ECEF」；
 *   2. 左乘 frame.threeFromFixed，得到「相机 → Three」；
 *   3. decompose 出 position / quaternion / scale；
 *   4. 同步 fov、aspect、near、far，并 updateProjectionMatrix / updateMatrixWorld。
 *
 * ---- 名词解释 ----
 * viewMatrix        ：世界 → 相机（把场景"搬到"相机眼前）
 * inverseViewMatrix ：相机 → 世界，也就是相机自己的**位姿矩阵**
 *                     它的第 4 列（平移部分）是相机位置，
 *                     前三列是相机的右、上、后（-Z 方向）三个轴。
 *
 * 所以：把这个位姿矩阵从"以 ECEF 为世界"换成"以 Three 为世界"，
 * 就只需要左乘 threeFromFixed。这一步同时把**位置和朝向**都搬过去了，
 * 这也印证了"只 copy position 会漂"。
 *
 * decompose(v, q, s) 是 Three 的拆解函数：
 * 把 4×4 矩阵拆成 位置 / 四元数（朝向）/ 缩放。
 * 相机用不到缩放，但 decompose 必须传三个参数，给 camera.scale 也无妨。
 *
 * 关于投影参数：两个引擎的"透视投影"必须一致，否则画面会缩放/裁切不一致。
 * fov、aspect、near、far 四个值要一起同步，改完必须调
 * updateProjectionMatrix()，否则 Three 内部矩阵还是旧的。
 *
 * 提示：
 *   const m = new THREE.Matrix4()
 *     .fromArray(Cesium.Matrix4.toArray(cam.inverseViewMatrix))
 *     .premultiply(frame.threeFromFixed);
 *   m.decompose(threeCamera.position, threeCamera.quaternion, threeCamera.scale);
 *
 * 注意：不要只 copy position，否则俯仰/横滚会漂。
 * 也不要在 decompose 之后忘记 updateMatrixWorld(true)，
 * 否则 Three 渲染时用的还是上一帧的模型矩阵。
 */
function syncThreeFromCesium(): void {
  if (!viewer || !threeCamera || !frame) return;
  // 位姿 + 投影同步
  // 1) 位姿：ECEF 下的 inverseViewMatrix 左乘 threeFromFixed，整体换到 Three 世界
  const m = new THREE.Matrix4()
    .fromArray(Cesium.Matrix4.toArray(viewer.camera.inverseViewMatrix))
    .premultiply(frame.threeFromFixed);
  m.decompose(threeCamera.position, threeCamera.quaternion, threeCamera.scale);

  // 2) 投影参数：只同步位姿不同步投影，缩放时两层画面会各缩各的
  //    Cesium 的 fov 是**水平**视角，Three 的 fov 是**垂直**视角，所以取 fovy
  const frustum = viewer.camera.frustum as Cesium.PerspectiveFrustum;
  if (typeof frustum.fovy === "number" && frustum.fovy > 0) {
    threeCamera.fov = Cesium.Math.toDegrees(frustum.fovy);
  }
  if (typeof frustum.aspectRatio === "number" && frustum.aspectRatio > 0) {
    threeCamera.aspect = frustum.aspectRatio;
  }

  // 3) near/far 要跟着相机高度走：
  //    原来固定 far=20000，相机一拉远，线框盒子和网格直接被裁掉，
  //    看起来就像"缩小时 Three 那层罢工了"
  const height = Math.max(1, viewer.camera.positionCartographic.height);
  threeCamera.near = 1;
  threeCamera.far = Math.min(2e8, Math.max(20000, height * 8));

  threeCamera.updateProjectionMatrix();
  threeCamera.updateMatrixWorld(true);
}

/**
 * 实现 3：Three 主导
 *
 * 每帧把 Three 相机反算成 Cesium：
 *   1. 构造 threeToEnu（实现 1 的逆映射）；
 *   2. camToFixed = enuToFixed * threeToEnu * threeCamera.matrixWorld；
 *   3. 从 camToFixed 取 position 和 rotation；
 *   4. direction = rotation * (0,0,-1)，up = rotation * (0,1,0)；
 *   5. viewer.camera.setView({ destination, orientation: { direction, up } })；
 *   6. 把 Three 的 fov/aspect 写回 Cesium 的 PerspectiveFrustum；
 *   7. requestRenderMode 下记得 viewer.scene.requestRender() 请求一帧。
 *
 * ---- 为什么 near/far 不同步？----
 * fov/aspect 决定"画面框多大"，必须两边一致；
 * 但 near/far 是**裁剪面**，两边尺度差着好几个数量级：
 * Three 是局部的（1 ~ 20000 米），Cesium 要管整颗地球（near 0.1、far 1e10）。
 * 把 Three 的 far=20000 抄给 Cesium，20km 外的地形会被直接裁掉，
 * 地平线处出现一刀切的缺口——所以这一项留给 Cesium 自己，别动。
 * 反方向（Cesium → Three）时 near/far 也不用照抄，按相机高度给个够用的值即可。
 *
 * ---- 为什么第 1 步的逆矩阵可以"手写"？----
 * threeFromEnu 只做了换轴，没有平移、没有缩放，
 * 这种矩阵叫"正交矩阵"（旋转/反射），它的**逆 = 转置**。
 * 所以把行和列对调，就白嫖到了逆矩阵，不用调 .invert() 算。
 *
 * 对比一下：
 *   threeFromEnu = [ 1  0  0 ]      threeToEnu = [ 1  0  0 ]
 *                  [ 0  0  1 ]                   [ 0  0 -1 ]
 *                  [ 0 -1  0 ]                   [ 0  1  0 ]
 * 刚好是转置关系，一个负责"换过去"，一个负责"换回来"。
 *
 * ---- 为什么用 matrixWorld？----
 * matrixWorld 是相机在世界里的最终位姿（含父级变换）。
 * 相机在 Cesium/Three 里通常都挂在场景根部，matrixWorld 就等于
 * 位姿矩阵，用它最稳妥。
 *
 * ---- direction / up 怎么来的？----
 * Three 相机默认朝 -Z 看、头顶朝 +Y。
 * rotation 是相机在世界里的 3×3 旋转，
 * 拿它去转这两个向量，就得到"相机看向哪、头顶朝哪"，
 * 正好就是 Cesium setView 要的 direction 和 up。
 * 不要用经纬度算 heading/pitch，那样会在倾斜时出现横滚丢失。
 *
 * ---- 一个容易踩的坑：fov 的方向 ----
 * Three 的 camera.fov 是**垂直**视角（单位：角度）；
 * Cesium 的 PerspectiveFrustum.fov 单位是**弧度**，且宽大于高时按**水平**视角解释。
 * 真正表示垂直视角的 fovy 是只读的派生值
 * （fovy = 2*atan(tan(fov/2)/aspect)），不能直接赋值，写了会报 readonly。
 * 所以正确做法是：把垂直视角转成弧度，再用 aspect 换算成水平视角写入 frustum.fov；
 * 读取时反过来取 fovy 再 toDegrees 即可（只读属性读没问题）。
 * 不做这个换算，画面就会像"焦距被改了"一样突然放大/缩小。
 *
 * ---- 为什么最后要 requestRender()？----
 * 场景开了 requestRenderMode: true（按需渲染，省性能），
 * Cesium 不会自己每帧刷。你 setView 改了相机，必须主动喊一声
 * "给我渲染一帧"，否则地球那层会停在旧画面，看起来像同步没生效。
 *
 * 提示：
 *   const threeToEnu = new THREE.Matrix4().set(
 *     1, 0, 0, 0,
 *     0, 0,-1, 0,
 *     0, 1, 0, 0,
 *     0, 0, 0, 1,
 *   );
 *
 * 注意：Three 相机默认看 -Z，Cesium direction 也要取 -Z。
 */
function syncCesiumFromThree(): void {
  if (!viewer || !threeCamera || !frame) return;
  // 反算相机位姿并写回 Cesium
  const threeToEnu = new THREE.Matrix4().set(
    1,
    0,
    0,
    0,
    0,
    0,
    -1,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    0,
    1,
  );
  // 这里要的是 enuToFixed * threeToEnu * matrixWorld。
  // 作用到点上是从右往左算：相机局部坐标 → Three 世界 → ENU → ECEF。
  // Three 的 .multiply(m) 是"往右边乘"，.premultiply(m) 是"往左边乘"。
  // 如果像上一步那样一路 premultiply，顺序会翻成
  // matrixWorld * threeToEnu * enuToFixed，相机位置会偏出几百万米。
  const camToFixed = new THREE.Matrix4()
    .fromArray(Cesium.Matrix4.toArray(enuToFixed))
    .multiply(threeToEnu)
    .multiply(threeCamera.matrixWorld);
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  camToFixed.decompose(position, rotation, new THREE.Vector3());
  // Three 的 Quaternion 没有 multiplyVector3，要用 Vector3 的 applyQuaternion 旋转向量
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(rotation);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation);

  // Three 的 position / direction / up 都是 THREE.Vector3，
  // 而 Cesium 的 setView 只认 Cesium.Cartesian3 —— 两者类型不通用，
  // 但都只是 (x, y, z) 三个数，逐分量拷过去即可
  viewer.camera.setView({
    destination: new Cesium.Cartesian3(position.x, position.y, position.z),
    orientation: {
      direction: new Cesium.Cartesian3(direction.x, direction.y, direction.z),
      up: new Cesium.Cartesian3(up.x, up.y, up.z),
    },
  });
  // 把 Three 的 fov/aspect 写回 Cesium 的 PerspectiveFrustum
  // frustum 是联合类型，先收窄成 PerspectiveFrustum 才有这些字段
  const frustum = viewer.camera.frustum as Cesium.PerspectiveFrustum;
  // fovy 是只读的派生值（fovy = 2*atan(tan(fov/2)/aspect)），不能直接赋值。
  // Three 的 fov 是垂直视角（角度），Cesium 的 fov 是弧度，且宽大于高时按水平视角解释，
  // 所以先转弧度，再用 aspect 把垂直视角换算成水平视角写入。
  const fovY = Cesium.Math.toRadians(threeCamera.fov);
  // Cesium 的 fov 在 aspect > 1 时表示水平视角，aspect <= 1 时表示垂直视角
  frustum.fov =
    threeCamera.aspect >= 1
      ? 2 * Math.atan(Math.tan(fovY / 2) * threeCamera.aspect)
      : fovY;
  frustum.aspectRatio = threeCamera.aspect;
  // near/far 刻意不同步：Three 那边是局部场景的小尺度（1 / ≤20000），
  // 抄给 Cesium 会让 20km 外的地形被裁掉、地平线缺一块。
  // Cesium 保持自己的地球尺度近远平面，Three 侧的在 syncThreeFromCesium 里按高度算。
  viewer.scene.requestRender();
}

/**
 * 真正把 Three 场景画一帧。
 * 只是一个薄封装，方便在"Cesium 主导"和"Three 主导"两条循环里共用。
 */
function renderThree(): void {
  if (!threeRenderer || !threeScene || !threeCamera) return;
  threeRenderer.render(threeScene, threeCamera);
}

/**
 * 刷新左上角 HUD 的数字。
 * - 相机高度直接从 Cesium 的相机取（positionCartographic 是经纬高表示）
 * - fov / aspect 从 Three 相机取，用来肉眼核对投影是否同步成功
 */
function updateHud(): void {
  if (viewer) {
    cameraHeight.value = viewer.camera.positionCartographic.height;
  }
  if (threeCamera) {
    fov.value = threeCamera.fov;
    aspect.value = threeCamera.aspect;
  }
}

/**
 * Cesium 每渲染一帧，就把相机交给 Three（Cesium 主导模式）
 *
 * 为什么挂在 postRender 上，而不是自己开 rAF？
 * 因为 Cesium 只在"需要时"渲染（requestRenderMode），
 * 跟着它的渲染节奏走，才能保证两边每一帧都对得上，也不会空转烧 GPU。
 *
 * 注意开头那句 mode 判断：只有 Cesium 主导时才搬相机，
 * 否则会把用户在 Three 里拖出来的视角又拽回去。
 */
function onCesiumPostRender(): void {
  if (mode.value !== "cesium") return;

  syncThreeFromCesium();
  renderThree();
  syncFrames.value += 1;
  updateHud();
}

/**
 * Three 自己的循环：Three 主导模式下推进 OrbitControls、同步 Cesium
 *
 * 这个 rAF 是一直在跑的（不只是 Three 主导时），因为：
 *   - OrbitControls 的阻尼（damping）需要每帧 update() 才会慢慢停下；
 *   - HUD 要持续刷新。
 * 真正干活的逻辑被 mode === "three" 这个判断拦住，不会误操作。
 *
 * 顺序很重要：先 controls.update()（把鼠标输入变成相机位姿），
 * 再 renderThree()，最后 syncCesiumFromThree()（把新位姿写给 Cesium）。
 */
function onThreeFrame(): void {
  rafId = requestAnimationFrame(onThreeFrame);

  if (mode.value === "three") {
    overlayControls?.update();
    renderThree();
    syncCesiumFromThree();
    syncFrames.value += 1;
  }

  updateHud();
}

/**
 * 模式切换：谁拥有相机，谁接收鼠标
 * 这部分已给出，方便你专注在实现 1–3。
 *
 * 关键点：切换时必须"交接"，否则会卡死在某个模式里。
 *   - Cesium 主导：Cesium 的鼠标控制开着，Three 画布 pointer-events: none（鼠标穿透）
 *   - Three 主导：反过来，Cesium 的鼠标控制关掉，Three 画布接收鼠标
 *   - 关闭同步：Cesium 仍可操作，但 Three 不再跟随（方便观察两层错位）
 *
 * 最后那句 syncThreeFromCesium() 是"切换前的对齐"：
 * 先把 Three 摆到 Cesium 当前的位置，再切过去，
 * 这样第一帧就不会出现视角跳变（验收要求里的"切换不跳"）。
 * 切到 Three 主导时，还要把 OrbitControls 的 target 放到当前视线前方，
 * 否则 controls.update() 会把相机重新对准旧 target，产生一次小跳。
 */
function setMode(next: SyncMode): void {
  mode.value = next;
  if (!viewer || !threeRenderer) return;

  const cesiumOwns = next !== "three";
  viewer.scene.screenSpaceCameraController.enableInputs = cesiumOwns;
  threeRenderer.domElement.style.pointerEvents =
    next === "three" ? "auto" : "none";
  if (overlayControls) overlayControls.enabled = next === "three";

  // 切到任一双引擎模式前，先把 Three 对齐到 Cesium，避免第一帧跳变
  if (next !== "none") syncThreeFromCesium();

  // Three 主导：把 target 放到当前视线前方，保持当前朝向不变
  if (next === "three" && threeCamera && overlayControls) {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(
      threeCamera.quaternion,
    );
    const distance = Math.max(
      threeCamera.position.distanceTo(new THREE.Vector3(0, 100, 0)),
      1,
    );
    overlayControls.target
      .copy(threeCamera.position)
      .addScaledVector(forward, distance);
  }

  viewer.scene.requestRender();
}

/**
 * 已给出：Cesium 盒子 + 原点，方便和 Three 线框盒子对照
 *
 * 建了两样东西：
 *   1. 原点：一个点 + 文字标签，disableDepthTestDistance 设为无穷大，
 *      意思是"永远画在最前面，别被地形挡住"，方便你看到 ENU 原点在哪。
 *   2. 盒子：边长 200 米，中心在原点正上方 100 米处，
 *      所以它正好"坐"在地面上，底面贴地。
 *      （200/2 = 100，中心抬 100 米，底面刚好在高度 0）
 *
 * Three 那边的线框盒子是同样的尺寸和位置（world 里 (0,100,0)），
 * 两边坐标系对齐时，它们应该**完全重合**——这就是本课最直观的验收标准。
 */
function buildCesiumEntities(): void {
  if (!viewer) return;

  viewer.entities.add({
    position: origin,
    point: {
      pixelSize: 10,
      color: Cesium.Color.fromCssColorString("#33d6a6"),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    label: {
      text: `ENU 原点\n${SITE.lon.toFixed(5)}, ${SITE.lat.toFixed(5)}`,
      font: "12px 'Microsoft YaHei', 'PingFang SC', sans-serif",
      fillColor: Cesium.Color.WHITE,
      showBackground: true,
      backgroundColor: Cesium.Color.fromCssColorString("rgba(0,0,0,0.62)"),
      backgroundPadding: new Cesium.Cartesian2(6, 3),
      verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      pixelOffset: new Cesium.Cartesian2(0, -16),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
  });

  // 盒子中心：原点正上方 100 米
  const boxPosition = Cesium.Cartesian3.fromDegrees(SITE.lon, SITE.lat, 100);
  viewer.entities.add({
    position: boxPosition,
    // 朝向：heading/pitch/roll 全 0，即"正北朝前、不歪"，和 ENU 轴对齐
    orientation: Cesium.Transforms.headingPitchRollQuaternion(
      boxPosition,
      new Cesium.HeadingPitchRoll(0, 0, 0),
    ),
    box: {
      dimensions: new Cesium.Cartesian3(200, 200, 200),
      material: Cesium.Color.fromCssColorString("#2fbf9f").withAlpha(0.22),
      outline: true,
      outlineColor: Cesium.Color.fromCssColorString("#33d6a6"),
    },
  });
}

/**
 * 已给出：Three 场景、线框盒子和坐标轴
 *
 * 这个场景的"世界"就是 ENU 局部坐标（米制、平地）：
 *   原点 = 站点位置，x=东，y=天，z=-北
 * 所以盒子直接摆 (0, 100, 0)，就等价于 Cesium 里那个盒子。
 * 注意这里完全不需要知道经纬度——经纬度早在 buildFrame() 里被"翻译"掉了。
 *
 * 几个细节：
 *   - alpha: true + 透明清屏色：让下面的 Cesium 画面透出来
 *   - setPixelRatio 上限定 2：高分屏不无脑拉满，省显存
 *   - pointerEvents = "none"：默认让鼠标穿透到 Cesium
 *   - OrbitControls 初始 disabled，只有 Three 主导时才启用
 *   - near=1 / far=20000：局部场景，不需要地球级的远近裁剪面
 *   - GridHelper：给一个"地面参照物"，方便看出倾斜和旋转
 */
function buildThreeScene(): void {
  const host = threeHostRef.value;
  if (!host) return;

  const width = host.clientWidth || 1;
  const height = host.clientHeight || 1;

  threeScene = new THREE.Scene();

  // fov=45（垂直）、near=1、far=20000（米）
  threeCamera = new THREE.PerspectiveCamera(45, width / height, 1, 20000);
  // 初始机位：斜上方看盒子；lookAt 只是让初始画面好看，
  // 一进入 Cesium 主导模式就会被 syncThreeFromCesium() 覆盖掉
  threeCamera.position.set(700, 520, 760);
  threeCamera.lookAt(0, 100, 0);

  threeRenderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  threeRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  threeRenderer.setSize(width, height);
  // 第二个参数 0 = 完全透明，这样 Cesium 的底图能从下面透上来
  threeRenderer.setClearColor(0x000000, 0);
  threeRenderer.domElement.style.pointerEvents = "none";
  host.appendChild(threeRenderer.domElement);

  // 鼠标控制器：target 是"绕着看"的那个点，设成盒子中心
  overlayControls = new OrbitControls(threeCamera, threeRenderer.domElement);
  overlayControls.target.set(0, 100, 0);
  overlayControls.enableDamping = true; // 松手后带一点惯性，手感更顺
  overlayControls.dampingFactor = 0.08;
  overlayControls.enabled = false; // 默认关，切到 Three 主导才开
  overlayControls.update();

  // 线框材质不需要光照，但加上环境光不影响，后续换成实体材质时也用得上
  threeScene.add(new THREE.AmbientLight(0xffffff, 1.2));

  // 线框盒子：尺寸、位置与 Cesium 那个盒子完全一致（200³，中心 (0,100,0)）
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(200, 200, 200),
    new THREE.MeshBasicMaterial({ color: 0xff8a3d, wireframe: true }),
  );
  box.position.set(0, 100, 0);
  threeScene.add(box);

  // 坐标轴：红=x(东)、绿=y(天)、蓝=z(-北)，长度 500 米
  // 可以用它验证轴映射有没有搞错：红轴该指向东边
  threeScene.add(new THREE.AxesHelper(500));

  // 地面网格：2000×2000 米，20 格；半透明，避免盖住下面的影像
  const grid = new THREE.GridHelper(2000, 20, 0x8fa6b2, 0xcbd8df);
  const gridMaterial = grid.material as THREE.Material;
  gridMaterial.transparent = true;
  gridMaterial.opacity = 0.35;
  threeScene.add(grid);
}

/**
 * 清理：把这一课占用的东西全部还回去，避免组件切走后
 * 留下 raf 循环、事件监听、WebGL 上下文（显存泄漏）。
 *
 * 顺序基本是"后创建的先销毁"：
 *   raf → ResizeObserver → Cesium 事件 → OrbitControls →
 *   Three 几何/材质 → 渲染器 → Cesium Viewer
 */
function dispose(): void {
  // 停掉 rAF，否则循环会一直跑，还在引用已经 null 的引擎对象
  cancelAnimationFrame(rafId);
  rafId = 0;

  observer?.disconnect();
  observer = null;

  viewer?.scene.postRender.removeEventListener(onCesiumPostRender);

  overlayControls?.dispose();
  overlayControls = null;

  // Three 的 GPU 资源不会自动回收，必须自己遍历场景逐个 dispose
  threeScene?.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });
  threeScene = null;

  threeRenderer?.dispose();
  threeRenderer?.domElement.remove();
  threeRenderer = null;
  threeCamera = null;

  // Viewer.destroy() 会释放 Cesium 的 WebGL 上下文和内部 DOM
  viewer?.destroy();
  viewer = null;
  frame = null;
  mode.value = "none";
}

/**
 * 挂载流程（顺序有讲究）：
 *   1. 建 Cesium Viewer，关掉一堆没用的 UI 控件
 *   2. 设底色、开影像（用 WGS84 的 ArcGIS 影像，避免高德 GCJ-02 偏移干扰对齐判断）
 *   3. 把相机放到站点南边、斜着往下看，保证一眼能看到盒子
 *   4. 建 Cesium 实体（点 + 盒子）
 *   5. 建 Three 场景（透明叠层）
 *   6. buildFrame() —— 没有它，后面所有同步都是空转
 *   7. 挂 postRender 监听 + 启动 Three 的 rAF
 *   8. 监听尺寸变化，两边一起 resize
 */
onMounted(() => {
  const host = hostRef.value;
  if (!host) return;

  viewer = new Cesium.Viewer(host, {
    baseLayer: false, // 先不加载默认影像，后面手动加（避免多一份网络请求）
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
    sceneMode: Cesium.SceneMode.SCENE3D, // 只玩三维，2D/哥伦布模式会让相机模型对不上
    // 按需渲染：没变化就不画。省电，但意味着你改完相机要手动 requestRender()
    requestRenderMode: true,
    maximumRenderTimeChange: Infinity,
  });

  // 隐藏 Cesium 右下角的版权信息条，避免挡住画面
  const credit = viewer.cesiumWidget.creditContainer as HTMLElement;
  credit.style.display = "none";

  viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString("#0d1a22");
  viewer.scene.globe.enableLighting = false; // 关光照，颜色更稳定，方便对比
  // 关掉地形深度测试：本课是"叠层"方案，地形深度开了也帮不上 Three 那层
  viewer.scene.globe.depthTestAgainstTerrain = false;
  viewer.scene.backgroundColor = Cesium.Color.fromCssColorString("#0d1a22");

  // 用 WGS84 影像，避免高德 GCJ-02 偏移干扰同步判断
  viewer.imageryLayers.addImageryProvider(
    new Cesium.UrlTemplateImageryProvider({
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      maximumLevel: 18,
    }),
  );

  // 初始机位：站点往南 0.028°（约 3.1km）、高 2200 米，俯角 -35°，正北朝前
  // 这样盒子会出现在画面中央偏上，一眼可见
  // 注意：距离要够远。0.012° 只有约 1.3km，视线中心落在地面 3.1km 外，
  // 盒子会掉到画面下边缘之外（俯角 58.8° 远超垂直半视角 16.5°）
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(
      SITE.lon,
      SITE.lat - 0.028,
      2200,
    ),
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-35),
      roll: 0,
    },
  });

  buildCesiumEntities();
  buildThreeScene();

  // 先建立坐标映射，后面的同步才有基础
  buildFrame();
  renderThree();

  // 挂上"Cesium 渲染完一帧"的回调；再启动 Three 自己的 rAF 循环
  viewer.scene.postRender.addEventListener(onCesiumPostRender);
  rafId = requestAnimationFrame(onThreeFrame);

  // 尺寸变化：Cesium 和 Three 必须一起改，否则画面会被拉伸/错位
  observer = new ResizeObserver(() => {
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;

    viewer?.resize();

    if (threeRenderer && threeCamera) {
      threeRenderer.setSize(width, height);
      threeCamera.aspect = width / height;
      // 改完 aspect 必须更新投影矩阵，否则画面还是旧比例
      threeCamera.updateProjectionMatrix();
    }
  });
  observer.observe(host);
});

onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

<style lang="scss">
/* Cesium 层在最底下 */
.l09-page .lesson-stage {
  z-index: 0;
}

/* Three 透明叠层：盖在 Cesium 上面，默认不接管鼠标 */
.l09-three-host {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;

  canvas {
    display: block;
  }
}

/* 教学卡片和提示条要压在最上层，但不参与三维渲染 */
.l09-page .lesson-card {
  z-index: 3;
}

.l09-page .lesson-tip {
  z-index: 3;
}

/* 三个模式按钮并排显示，窄屏自动换行 */
.l09-mode-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 10px;

  .lesson-btn {
    flex: 1;
    min-width: 84px;
  }
}

.l09-hint {
  margin: 10px 0 0;
  padding: 8px 10px;
  border-radius: 6px;
  background: #f5f9fa;
  font-size: 10px;
  line-height: 1.7;
  color: #5c707c;
}
</style>

