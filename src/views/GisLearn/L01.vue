<!--
  ==========================================================================
  L01 · 井位巡检 —— 渲染闭环 + 拾取（教学版）
  ==========================================================================

  【一句话概括】
  在一个 DOM 容器里挂一块 WebGL 画布，画出 3 个井位；用鼠标点击(射线拾取)
  选中井位，双击让相机缓动飞过去；组件卸载时把所有资源清干净。

  【本课要掌握的 5 个知识点】
  1. 渲染闭环
     renderer(画) + scene(存) + camera(看) + requestAnimationFrame(每帧重复)
     四件套齐了，屏幕上才会有画面；少一个就是白屏。

  2. 拾取(ray picking)
     鼠标只有 2D 像素坐标，而物体在 3D 世界里。
     所以要走一条固定管线：
       像素坐标 → NDC(归一化设备坐标 -1~1) → Raycaster 生成一条射线
       → 与候选物体求交 → 拿到最近命中的物体 → 读 userData 里的业务 id

  3. 选中态同步（数据驱动视图）
     selectedId 是"唯一事实来源"：
       它一变 → 3D 材质颜色变 + CSS2D 标注 class 变。
     不要反过来"点谁就把谁染色"，否则一旦漏还原就会残留高亮。

  4. 相机飞行
     OrbitControls 的相机永远看向 controls.target。
     所以"飞到某个井位"= 同时插值 camera.position 和 controls.target，
     只动位置不动 target，视线会被拉回原处（这正是最容易踩的坑）。
     缓动用 easeOutCubic，不要用累积 lerp，也不要 setTimeout 硬切。

  5. 生命周期与资源释放
     Three.js 的 geometry / material / renderer 占的是 GPU 资源，
     不归 JS 垃圾回收管，必须手动 dispose()，否则反复进出页面会显存泄漏。

  【交互验收标准】
  - 拖拽旋转时不应误触发选中（用位移阈值 + 时间阈值双重判定）
  - 点空白处取消选中
  - 窗口 resize 后画面不变形
  - 组件卸载后无 raf / 事件 / observer / GPU 资源残留
-->

<template>
  <!--
    .l01-page 作为定位上下文(position: relative)，
    里面三层结构自下而上：WebGL 画布 → CSS2D 标注层 → 悬浮 UI 卡片。
    注意：<canvas> 和 CSS2D 的 DOM 都是 JS 动态 append 到 .l01-stage 里的，
    模板里只留一个空壳容器。
  -->
  <div class="l01-page">
    <div ref="hostRef" class="l01-stage"></div>

    <!-- 右侧信息面板：完全由 Vue 响应式状态驱动，不直接读 Three 对象 -->
    <aside class="l01-card">
      <header class="l01-card-head">
        <h1>L01 · 井位巡检</h1>
        <span>渲染闭环 + 拾取</span>
      </header>

      <!-- selectedWell 是 computed：selectedId 一变，这里自动重算 -->
      <div class="l01-field">
        <span>选中井位</span>
        <strong>{{ selectedWell ? selectedWell.name : "未选中" }}</strong>
      </div>
      <div class="l01-field">
        <span>井位 ID</span>
        <strong>{{ selectedWell?.id ?? "—" }}</strong>
      </div>
      <!-- 坐标来自 WELLS 的静态数据，单位与 Three 世界坐标一致(约等于米) -->
      <div class="l01-field">
        <span>局部坐标</span>
        <strong>{{ coordText }}</strong>
      </div>
      <!-- cameraDistance 由渲染循环逐帧写入，因此不需要额外监听相机事件 -->
      <div class="l01-field">
        <span>相机距离</span>
        <strong>{{ Math.round(cameraDistance) }} m</strong>
      </div>

      <ul class="l01-tasks">
        <li>3 个井位 + CSS2D 标注</li>
        <li>单击选中 / 点空白取消</li>
        <li>双击聚焦（lerp 飞行）</li>
        <li>resize + 卸载清理</li>
      </ul>
    </aside>

    <div class="l01-tip">单击选中 · 双击聚焦 · 拖拽旋转 · 滚轮缩放</div>
  </div>
</template>

<script setup lang="ts">
/*
  ==========================================================================
  一、依赖与类型
  ==========================================================================
  - OrbitControls：轨道控制，把"鼠标拖拽/滚轮"翻译成相机的球坐标变化
  - CSS2DRenderer：把 3D 坐标投影到屏幕像素，再用普通 DOM 显示文字标注。
    为什么不用 Sprite 做标注？因为 DOM 文字更清晰、可用 CSS 控制样式，
    缺点是数量多时性能差，所以只适合少量标签。
*/
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";

/** 井位的业务数据结构。Three 对象（Mesh 等）不放在这里，保持数据与渲染分离 */
interface WellPoint {
  id: string;
  name: string;
  /** 井口局部坐标，y = 0 表示地面 */
  position: THREE.Vector3;
}

/*
  ==========================================================================
  二、业务数据 & 视觉常量
  ==========================================================================
*/
const WELLS: WellPoint[] = [
  { id: "W-01", name: "CX-1", position: new THREE.Vector3(0, 0, 0) },
  { id: "W-02", name: "CX-2", position: new THREE.Vector3(120, 0, -80) },
  { id: "W-03", name: "CX-3", position: new THREE.Vector3(-90, 0, 60) },
];

/**
 * 井位柱体高度。
 * mesh 的 position 取"柱体中心"(y + 高度/2)，因为 CylinderGeometry 以几何中心为原点；
 * 而相机聚焦点也取柱体中心，否则镜头会对着一根柱子的顶端或地面。
 */
const WELL_HEIGHT = 50;
/** 常规颜色 */
const WELL_BASE_COLOR = new THREE.Color("#8FA6B2");
/** 选中颜色（与标注高亮色一致，形成视觉统一） */
const WELL_ACTIVE_COLOR = new THREE.Color("#E0532F");

/*
  ==========================================================================
  三、Vue 响应式状态
  ==========================================================================
  原则：只有"需要驱动界面文字/样式"的数据才放进 ref。
  Three.js 的 scene / camera / renderer 坚决不放 ref，原因有二：
    1. ref 会把对象包成 Proxy，Three 内部大量使用 === 比较与私有字段，
       被代理后容易出现极难排查的行为异常；
    2. 它们不需要触发视图更新，放普通变量即可。
*/
const hostRef = ref<HTMLDivElement>();
/** 当前选中的井位 id —— UI 与 3D 外观的唯一事实来源 */
const selectedId = ref<string | null>(null);
/** 相机到观察目标的距离，逐帧更新，用于面板显示 */
const cameraDistance = ref(0);

/** 由 id 反查业务数据；模板里用 selectedWell?.name 直接取 */
const selectedWell = computed(
  () => WELLS.find((well) => well.id === selectedId.value) ?? null,
);
/** 坐标文本：保留 0 位小数，避免面板抖动 */
const coordText = computed(() => {
  const well = selectedWell.value;
  if (!well) return "—";
  return `${well.position.x.toFixed(0)}, ${well.position.y.toFixed(0)}, ${well.position.z.toFixed(0)}`;
});

/*
  ==========================================================================
  四、非响应式的 Three 运行时资源
  ==========================================================================
  声明为模块级(setup 作用域)普通变量，初始为 null，便于 dispose 时统一判空。
  这些对象的生命周期 = 组件挂载 → 卸载。
*/
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let labelRenderer: CSS2DRenderer | null = null;

/** requestAnimationFrame 的句柄，卸载时要 cancel，否则循环会继续跑 */
let rafId = 0;
/** 监听容器尺寸变化（比 window.resize 更准确，容器被布局挤压时也能感知） */
let resizeObserver: ResizeObserver | null = null;

/*
  拾取相关：
  - pickTargets 只放"允许被点中"的物体，不要把灯光、网格线、标注塞进来，
    否则射线会命中它们，浪费性能且容易拿到脏数据。
  - wellMeshes / wellLabels 用 id 建立索引，方便按 id O(1) 找到对象做状态切换。
*/
const pickTargets: THREE.Object3D[] = [];
const wellMeshes = new Map<string, THREE.Mesh>();
const wellLabels = new Map<string, CSS2DObject>();
/** 复用一个 Raycaster，避免每次点击 new 一个（减少 GC 压力，也是官方推荐做法） */
const raycaster = new THREE.Raycaster();

/*
  区分"单击选中"和"拖拽旋转"：
  pointerdown 记录起点与时间，pointerup 时比较位移与耗时。
  没有这一步，用户拖动旋转视角一松手就会误选中某个井位。
*/
let downX = 0;
let downY = 0;
let downAt = 0;

/*
  ==========================================================================
  五、场景搭建（只在挂载时执行一次）
  ==========================================================================
*/
function buildScene(): void {
  if (!scene) return;

  // —— 灯光 ——
  // HemisphereLight(天空色, 地面色, 强度)：环境光，给暗部补光，避免背光面全黑
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5b6b75, 1.1));
  // DirectionalLight 是平行光（类似太阳），position 只决定方向，不影响衰减
  const key = new THREE.DirectionalLight(0xfff3e2, 1.6);
  key.position.set(180, 260, 160);
  scene.add(key);

  // —— 地面参考网格 ——
  // GridHelper 是 LineSegments，既提供空间尺度感，也方便肉眼判断透视是否正确。
  // 它不加入 pickTargets，所以点网格不会误选。
  const grid = new THREE.GridHelper(400, 20, 0xa8bcc7, 0xd8e4ea);
  scene.add(grid);

  // —— 井位 + 标注 ——
  // 每个井位产生两个对象：Mesh(可拾取的 3D 柱体) 和 CSS2DObject(文字标注)。
  // 两者都用 id 登记进 Map，后续 selectWell 只改状态、不重新创建对象。
  WELLS.forEach((well) => {
    const mesh = createWell(well);
    scene?.add(mesh);
    wellMeshes.set(well.id, mesh);
    pickTargets.push(mesh);

    const label = createLabel(well);
    // 标注浮在柱体上方 30 个单位处(柱顶是 +50，这里 +80)
    label.position.set(well.position.x, well.position.y + 80, well.position.z);
    scene?.add(label);
    wellLabels.set(well.id, label);
  });
}

/**
 * 创建一个井位占位模型（圆柱）。
 * 真实项目里这里换成模型文件 / InstancedMesh 即可，外部交互代码不用改。
 */
function createWell(well: WellPoint): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(8, 8, WELL_HEIGHT, 16);
  const material = new THREE.MeshStandardMaterial({
    color: WELL_BASE_COLOR.clone(), // clone：每个井位独立材质，才能单独改颜色
    roughness: 0.55,
    metalness: 0.1,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(
    well.position.x,
    well.position.y + WELL_HEIGHT / 2,
    well.position.z,
  );
  // userData 是 Three 官方留给业务数据的挂载点，射线命中后可据此反查业务 id。
  // 注意：不要往 userData 里塞整个 Vue 响应式对象，容易引发额外开销。
  mesh.userData.wellId = well.id;
  return mesh;
}

/**
 * 创建 CSS2D 文字标注。
 * CSS2DObject 本身不参与渲染，它只是一个"锚点"：
 * CSS2DRenderer 每帧把锚点的 3D 坐标投到屏幕，再把对应 DOM 的 translate 改成该像素坐标。
 */
function createLabel(well: WellPoint): CSS2DObject {
  const element = document.createElement("div");
  element.className = "l01-label";
  element.textContent = well.name;
  return new CSS2DObject(element);
}

/*
  ==========================================================================
  六、事件绑定 & 尺寸自适应
  ==========================================================================
*/
function bindEvents(host: HTMLElement): void {
  const canvas = renderer?.domElement;
  if (!canvas) return;

  // 监听 canvas 而不是 window：这样只有在画布上的操作才算数
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("dblclick", onDoubleClick);

  /*
    resize 的正确姿势（四步）：
    1. 更新相机的 aspect（否则画面拉伸变形）
    2. 调用相机 updateProjectionMatrix()（否则新的 aspect 不生效）
    3. renderer.setSize() 重设画布像素尺寸
    4. labelRenderer.setSize() 同步 CSS2D 投影矩阵，否则标注会错位
    用 ResizeObserver 而不是 window.onresize，容器因布局变化而改尺寸时同样有效。
  */
  resizeObserver = new ResizeObserver(() => {
    if (!camera || !renderer || !labelRenderer) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    labelRenderer.setSize(width, height);
  });
  resizeObserver.observe(host);
}

/** 记录按下位置与时间，作为"单击 vs 拖拽"的判定依据 */
function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return; // 只响应左键
  downX = event.clientX;
  downY = event.clientY;
  downAt = performance.now();

  // 用户一按下就视为要接管相机：立即中断进行中的飞行，避免两边同时改相机互相打架
  if (flight) {
    flight = null;
  }
}

/**
 * 拾取核心管线：屏幕像素 → NDC → 射线 → 求交。
 *
 * 为什么是 NDC？
 * Raycaster 不认识像素，它只认识标准化的设备坐标：
 *   x: 左 -1 → 右 +1
 *   y: 下 -1 → 上 +1（注意 WebGL 的 y 轴与 CSS 屏幕坐标相反，所以要取反）
 * 相机内部用"逆投影矩阵"把 NDC 上的一个点反推出世界空间中的射线。
 *
 * 用 getBoundingClientRect 而不是 offsetX/offsetY：
 * offsetX 相对于事件目标，遇到 CSS 缩放、子元素、变换时容易得到错误值；
 * clientX - rect.left 才是与画布像素严格对应的偏移。
 */
function pickWell(event: MouseEvent): WellPoint | null {
  const canvas = renderer?.domElement;
  if (!canvas || !camera) return null;

  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null; // 容器被隐藏时避免除以 0

  const ndc = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);

  // intersectObjects(候选列表, recursive)
  // recursive = false：只检测列表里的对象本身，不深入子节点，性能更好且结果可控。
  // 返回结果按距离由近到远排序，[0] 就是最前面的那个。
  const hit = raycaster.intersectObjects(pickTargets, false)[0];
  const wellId = hit?.object.userData.wellId as string | undefined;
  return wellId ? (WELLS.find((well) => well.id === wellId) ?? null) : null;
}

/**
 * 单击判定：
 * - 位移 > 6px  → 用户是在拖拽旋转，不选中
 * - 按住 > 600ms → 视为长按/慢操作，也不选中
 * 这是"拖拽不误选"的关键实现，两个条件缺一不可。
 */
function onPointerUp(event: PointerEvent): void {
  if (event.button !== 0) return; // 只响应左键
  const moved = Math.hypot(event.clientX - downX, event.clientY - downY);
  if (moved > 6 || performance.now() - downAt > 600) return;

  // 命中就选中，未命中(点空白)就传 null → 取消选中
  selectWell(pickWell(event)?.id ?? null);
}

/** 双击：先选中，再让相机飞过去。未命中则什么都不做（避免误清空选中） */
function onDoubleClick(event: MouseEvent): void {
  const well = pickWell(event);
  if (!well) return;

  selectWell(well.id);
  flyTo(well);
}

/*
  ==========================================================================
  七、选中态：一处数据，两处视图
  ==========================================================================
  设计要点：
  - 遍历"全部"井位统一刷状态，而不是只修上一个和当前这个。
    这样无论从哪个状态切到哪个状态，结果都一致，不会出现残留高亮。
  - 原地修改已有材质属性，而不是每次 new Material：
    new 出来的材质不会被自动回收，点击几次就泄漏几份 GPU 资源。
  - emissive(自发光) 用来做高亮最直观：不受光照影响，暗处也能看清。
*/
function selectWell(id: string | null): void {
  selectedId.value = id;

  wellMeshes.forEach((mesh, wellId) => {
    const material = mesh.material as THREE.MeshStandardMaterial;
    const active = wellId === id;
    material.color.copy(active ? WELL_ACTIVE_COLOR : WELL_BASE_COLOR);
    material.emissive.copy(active ? WELL_ACTIVE_COLOR : WELL_BASE_COLOR);
    material.emissiveIntensity = active ? 0.45 : 0; // 未选中时自发光强度归零
  });

  // classList.toggle(类名, 布尔)：第二个参数直接表达"该不该有"，比 add/remove 更不易出错
  wellLabels.forEach((label, wellId) => {
    label.element.classList.toggle("is-active", wellId === id);
  });
}

/*
  ==========================================================================
  八、相机飞行
  ==========================================================================
  OrbitControls 的本质：
  它把相机位置表示成"围绕 target 的球坐标(r, theta, phi)"，每帧 update() 时
  根据 target + 球坐标重算 camera.position，并让相机 lookAt(target)。
  因此：
  - 只改 camera.position 不改 target → 下一帧 update() 仍让相机看向旧 target，
    画面中心纹丝不动，看起来就像"相机没动"或"一直锁在某个井位"。
  - 正确做法是位置和 target 一起插值，让"看的目标"平滑迁移到新井位。
*/
interface CameraFlight {
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  startedAt: number;
  duration: number;
}

/** 当前的飞行任务；null 表示没有飞行（这个状态机让"飞行"和"用户操作"可以互斥） */
let flight: CameraFlight | null = null;

/**
 * 计算飞行终点并登记任务，真正的逐帧推进放在 animate() 里。
 *
 * 终点机位的算法：保留当前水平朝向，固定 38° 俯角、260 距离。
 * 为什么不直接沿"井位 - 当前目标"的方向外推？
 * 因为如果相机恰好接近正上方，方向向量会退化成 (0,1,0)，水平分量归一化会出 NaN；
 * 而且用户可能一直是贴近地面的低角度，外推会得到"贴地机位"甚至穿到地下。
 */
function flyTo(well: WellPoint): void {
  if (!camera || !controls) return;

  // 聚焦点是柱体中心，而不是地面上的井口坐标
  const focus = new THREE.Vector3(
    well.position.x,
    well.position.y + WELL_HEIGHT / 2,
    well.position.z,
  );

  // 水平朝向 = 当前"相机 → 目标"方向在地平面上的投影
  const flat = camera.position.clone().sub(controls.target);
  flat.y = 0;
  if (flat.lengthSq() < 1e-6) flat.set(1, 0, 1); // 退化保护
  flat.normalize();

  // 用球坐标思路构造偏移：水平分量 = cos(俯角) * 距离，垂直分量 = sin(俯角) * 距离
  const elevation = THREE.MathUtils.degToRad(38);
  const distance = 260;
  const offset = flat
    .multiplyScalar(Math.cos(elevation) * distance)
    .setY(Math.sin(elevation) * distance);

  flight = {
    fromPos: camera.position.clone(), // 必须 clone：否则插值时会把原对象改掉
    toPos: focus.clone().add(offset),
    fromTarget: controls.target.clone(),
    toTarget: focus,
    startedAt: performance.now(),
    duration: 760,
  };
}

/*
  ==========================================================================
  九、渲染循环
  ==========================================================================
  每一帧按固定顺序做四件事：
  1. 续帧：先 requestAnimationFrame 再干活，保证即使某帧抛错也还能继续
  2. 推进动画（相机飞行）
  3. controls.update()：处理阻尼惯性，并让相机对准 target
  4. 渲染：WebGL 渲 3D，CSS2DRenderer 更新标注位置
*/
function animate(): void {
  rafId = requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;

  if (flight) {
    // raw 是线性时间进度 0~1；duration 是真实毫秒数，因此动画时长与设备帧率无关
    const raw = Math.min(
      (performance.now() - flight.startedAt) / flight.duration,
      1,
    );

    /*
      easeOutCubic：t = 1 - (1 - raw)^3
      起步快、收尾慢，符合"镜头飞过去然后稳稳停住"的直觉。
      注意不要写成 flight.from.lerp(to, t)：lerp 会原地修改 from，
      每帧基于"已经被改过的 from"再插值，结果是指数逼近、且永远到不了终点。
      正确做法是用 lerpVectors(from, to, t) 从固定起点算，每帧互相独立。
    */
    const t = 1 - Math.pow(1 - raw, 3);
    camera.position.lerpVectors(flight.fromPos, flight.toPos, t);
    controls?.target.lerpVectors(flight.fromTarget, flight.toTarget, t);

    if (raw >= 1) {
      flight = null; // 动画结束，清空任务，之后控制权完全交给 OrbitControls
    }
  }

  // 阻尼(damping)需要每帧调用 update() 才会逐渐衰减，因此这一行必须放在循环里
  controls?.update();

  // 面板上的"相机距离"逐帧同步：距离 = 相机位置到观察目标
  if (controls) {
    const next = camera.position.distanceTo(controls.target);
    if (Math.abs(next - cameraDistance.value) > 1) cameraDistance.value = next;
  }

  renderer.render(scene, camera);
  // 3D 渲完之后再投影标注，保证两者使用的是同一帧的相机矩阵
  labelRenderer?.render(scene, camera);
}

/*
  ==========================================================================
  十、卸载清理
  ==========================================================================
  Three.js 资源分两类：
  - JS 堆对象：GC 会回收，但只有还持有引用时会慢一点，手动置 null 更及时
  - GPU 资源(geometry / material / texture / renderer 内部的 WebGL 上下文)：
    GC 看不到显存，必须显式 dispose()，否则每进一次页面就泄漏一份。

  清理顺序讲究：先停"驱动源"(raf / observer / 事件)，再拆对象，最后拆容器。
  先停源可以保证清理过程中不会再有回调进来引用已销毁的对象。
*/
function dispose(): void {
  cancelAnimationFrame(rafId);
  rafId = 0;

  resizeObserver?.disconnect();
  resizeObserver = null;

  const canvas = renderer?.domElement;
  canvas?.removeEventListener("pointerdown", onPointerDown);
  canvas?.removeEventListener("pointerup", onPointerUp);
  canvas?.removeEventListener("dblclick", onDoubleClick);

  // OrbitControls 也绑定了 wheel / pointer 等监听，dispose() 会一并解绑
  controls?.dispose();
  controls = null;

  // CSS2DObject 的 DOM 是手工 append 的，Three 不会帮你移除，必须逐个 remove
  wellLabels.forEach((label) => label.element.remove());
  wellLabels.clear();
  wellMeshes.clear();
  pickTargets.length = 0;

  /*
    traverse 会遍历场景中的所有子对象（含 GridHelper 这类 LineSegments）。
    这里用"鸭子类型"判断 geometry/material 是否存在，
    而不是 instanceof Mesh，否则会漏掉非 Mesh 对象上的 GPU 资源。
    材质可能是数组（多材质模型），两种形态都要处理。
  */
  scene?.traverse((child) => {
    const object = child as THREE.Mesh;
    object.geometry?.dispose();
    const material = object.material as
      | THREE.Material
      | THREE.Material[]
      | undefined;
    if (Array.isArray(material)) {
      material.forEach((item) => item.dispose());
    } else {
      material?.dispose();
    }
  });

  renderer?.dispose();
  // 移除 DOM：canvas 由 WebGLRenderer 创建，CSS2D 容器由 CSS2DRenderer 创建，
  // 都挂在 host 下，不清掉的话重复挂载会叠出多块画布
  canvas?.remove();
  labelRenderer?.domElement?.remove();

  flight = null;
  selectedId.value = null;
}

/*
  ==========================================================================
  十一、挂载：初始化顺序不能乱
  ==========================================================================
  renderer → scene → camera → controls → CSS2DRenderer → 场景内容 → 事件 → 循环
  原因：
  - controls 需要 camera 和 renderer.domElement 已存在
  - CSS2DRenderer 需要宿主容器尺寸确定
  - buildScene 里用到 scene；bindEvents 里用到 renderer
  - animate 依赖以上全部就绪
*/
onMounted(() => {
  const host = hostRef.value;
  if (!host) return;

  // 1) 渲染器：WebGLRenderer 内部持有 WebGL 上下文，一个页面别建太多
  renderer = new THREE.WebGLRenderer({ antialias: true });
  // 限制 DPR 上限为 2：高分屏下 3 倍像素量对性能不划算，肉眼也看不出差别
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
  host.appendChild(renderer.domElement);

  // 2) 场景：背景色用浅灰蓝，和页面渐变接近，避免出现生硬的色块边界
  scene = new THREE.Scene();
  scene.background = new THREE.Color("#E9F1F4");

  // 3) 透视相机：45° 视野、近裁面 0.1、远裁面 5000
  //    near 太小会损失深度精度，far 太大同理；这里按场景尺度取经验值
  camera = new THREE.PerspectiveCamera(
    45,
    (host.clientWidth || 1) / (host.clientHeight || 1),
    0.1,
    5000,
  );
  camera.position.set(250, 185, 300);

  // 4) 轨道控制
  controls = new OrbitControls(camera, renderer.domElement);
  // target 是"相机看向的点"，所有旋转/缩放都围绕它进行，也是飞行的插值目标之一
  controls.target.set(0, 25, 0);
  // 阻尼：松手后惯性缓停，体验更顺滑；代价是必须每帧调用 update()
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.update();

  // 5) CSS2D 渲染器：一个覆盖在 canvas 上的透明 DOM 层
  labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
  Object.assign(labelRenderer.domElement.style, {
    position: "absolute",
    inset: "0",
    // 关键：这层如果可交互，会挡住下面 canvas 的鼠标事件，导致拾取完全失效
    pointerEvents: "none",
  });
  host.appendChild(labelRenderer.domElement);

  // 6) 内容 → 7) 事件 → 8) 循环
  buildScene();
  bindEvents(host);
  animate();
});

/*
  卸载时先 dispose，再把引用置空。
  dispose 内部已经做了清理，这里置空是为了：
  1. 防止闭包继续持有已销毁对象（便于 GC 回收 JS 侧内存）
  2. 让重复进入页面时 onMounted 从干净状态开始
*/
onBeforeUnmount(() => {
  dispose();
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
  labelRenderer = null;
});
</script>

<style lang="scss">
/*
  ==========================================================================
  样式说明
  ==========================================================================
  注意本文件没有用 <style scoped>：
  因为 .l01-label 的 DOM 是运行时 document.createElement 出来的，
  不属于模板编译器管辖范围，scoped 的 data-v 属性加不到它身上，
  写在 scoped 里会完全不生效。所以统一用全局样式 + 前缀 l01- 避免污染。
*/
.l01-page {
  position: relative; /* 子元素 absolute 定位的参照系 */
  height: 100vh;
  overflow: hidden;
  background: radial-gradient(
    120% 90% at 50% 0%,
    #fbfdfe 0%,
    #e9f1f4 45%,
    #d8e4e9 100%
  );
  font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif;
  color: #17262e;
}

/* 画布与 CSS2D 层都绝对定位铺满，形成叠层结构 */
.l01-stage {
  position: absolute;
  inset: 0;

  canvas {
    /* 去掉行内元素的基线留白，否则底部会出现几像素空隙 */
    display: block;
  }
}

/* 信息面板：浮在 3D 画面之上，属于普通 DOM UI，不参与 Three 渲染 */
.l01-card {
  position: absolute;
  top: 16px;
  right: 16px;
  width: 268px;
  padding: 14px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.94);
  border: 1px solid #dfe8ec;
  box-shadow: 0 10px 28px rgba(23, 38, 46, 0.1);
  backdrop-filter: blur(8px);
}

.l01-card-head {
  padding-bottom: 10px;
  margin-bottom: 10px;
  border-bottom: 1px solid #edf2f5;

  h1 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  span {
    display: block;
    margin-top: 3px;
    font-size: 10px;
    color: #7d909b;
  }
}

.l01-field {
  display: flex;
  align-items: baseline; /* 让标签和数值按文字基线对齐，比 center 更整齐 */
  justify-content: space-between;
  padding: 4px 0;
  font-size: 11px;

  span {
    color: #8a9ca7;
  }

  strong {
    font-weight: 600;
    /* 等宽数字：数值逐帧变化时宽度不跳动 */
    font-variant-numeric: tabular-nums;
  }
}

.l01-tasks {
  margin: 10px 0 0;
  padding: 10px 0 0 16px;
  border-top: 1px dashed #e3ebef;
  font-size: 10px;
  line-height: 1.9;
  color: #7d909b;
}

/* 底部操作提示条 */
.l01-tip {
  position: absolute;
  left: 50%;
  bottom: 16px;
  transform: translateX(-50%);
  padding: 5px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid rgba(223, 232, 236, 0.9);
  font-size: 10px;
  color: #6b7f8a;
  white-space: nowrap;
  /* 提示条不能挡住画布上的鼠标操作 */
  pointer-events: none;
}

/* CSS2D 标注由场景动态创建，样式必须放在 scoped 之外（原因见本节开头） */
.l01-label {
  padding: 3px 7px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.92);
  border: 1px solid rgba(23, 38, 46, 0.12);
  box-shadow: 0 4px 10px rgba(23, 38, 46, 0.08);
  font-size: 11px;
  font-weight: 600;
  color: #17262e;
  white-space: nowrap;
  /* 只过渡颜色类属性：过渡 transform 会和高频更新的 translate 冲突，导致标注抖动 */
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease;

  /* 选中态由 selectWell 里的 classList.toggle 切换 */
  &.is-active {
    border-color: #e0532f;
    color: #c2410c;
    box-shadow: 0 6px 16px rgba(224, 83, 47, 0.22);
  }
}
</style>

