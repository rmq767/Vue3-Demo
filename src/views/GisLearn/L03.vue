/** * L03 · 井轨迹（脚手架） * * 学习目标：测斜数据 → 三维坐标 → 管线几何 *
已给出：场景/相机/灯光/地面/垂直参考线、测斜数据、指标卡片 * 待完成： * 1.
buildTrajectory()：按 MD 步进积分，算出每个测点的 x / y / z * 2. 用
CatmullRomCurve3 + TubeGeometry 画出井眼 * 3. 统计 TVD 与水平位移，写入卡片 * 4.
卸载时释放 geometry / material * * 积分提示：dMD -> dTVD = cos(inc) *
dMD；水平位移增量 = sin(inc) * dMD， * 再按方位角分解到 x / z。inc
单位是度，计算前转弧度。 * * 验收：轨迹从井口起、到井底止；TVD ≈ 2 345
m，水平位移 ≈ 681 m（±5%）。 */
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-card">
      <header class="lesson-card-head">
        <h1>L03 · 井轨迹</h1>
        <span>测斜数据 → build &amp; hold → 三维管线</span>
      </header>

      <div class="lesson-metrics">
        <div>
          <span>垂深 TVD</span>
          <strong>{{ Math.round(tvd) }}<small>m</small></strong>
        </div>
        <div>
          <span>水平位移</span>
          <strong>{{ Math.round(lateral) }}<small>m</small></strong>
        </div>
        <div>
          <span>测点</span>
          <strong>{{ pointCount }}<small>个</small></strong>
        </div>
      </div>

      <div class="lesson-field" style="margin-top: 10px">
        <span>测斜数据（MD / INC / AZI）</span>
        <span>示意</span>
      </div>
      <div class="lesson-survey">
        <template v-for="point in SURVEY" :key="point.md">
          <span>{{ point.md }}</span>
          <span>{{ point.inc }}°</span>
          <span>{{ point.azi }}°</span>
        </template>
      </div>

      <ul class="lesson-tasks">
        <li>MD 步进积分出 x / y / z</li>
        <li>CatmullRom + TubeGeometry 成管</li>
        <li>算 TVD 与水平位移</li>
        <li>卸载释放几何与材质</li>
      </ul>
    </aside>

    <div class="lesson-tip">灰色竖线是垂直参考 · 拖拽旋转 · 滚轮缩放</div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

interface SurveyPoint {
  /** 测深（m） */
  md: number;
  /** 井斜角（°） */
  inc: number;
  /** 方位角（°，以 +x 为 0） */
  azi: number;
}

const SURVEY: SurveyPoint[] = [
  { md: 0, inc: 0, azi: 30 },
  { md: 600, inc: 0, azi: 30 },
  { md: 1400, inc: 0, azi: 30 },
  { md: 1900, inc: 45, azi: 30 },
  { md: 2250, inc: 45, azi: 30 },
  { md: 2600, inc: 45, azi: 30 },
];

const hostRef = ref<HTMLDivElement>();
const tvd = ref(0);
const lateral = ref(0);
const pointCount = ref(0);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let observer: ResizeObserver | null = null;
let rafId = 0;
let trajectoryMesh: THREE.Mesh | null = null;

/**
 * TODO 1：把测斜数据积分成三维点（场景坐标，y 向下为负）
 *
 * 测斜数据描述的是“在测深 md 处，井眼朝哪个方向”：井斜 inc + 方位 azi。
 * 想拿到坐标，就要从井口出发，沿井眼方向一小步一小步地“走”，记录每一步的位移：
 *
 *        竖直参考
 *           │＼
 *           │  ＼   dMD（沿井眼的一小步）
 *           │    ＼
 *           │      ＼
 *
 *   dTVD = cos(inc) · dMD   这一小步贡献的垂深
 *   dS   = sin(inc) · dMD   这一小步贡献的水平位移
 *
 * 水平位移再按方位角分解到水平面（azi 以 +x 为 0°）：
 *   dx = dS · cos(azi)
 *   dz = dS · sin(azi)
 *   dy = -dTVD              场景里 y 向下为负
 *
 * 每一步的增量加到“上一点”上，累加完就是整条轨迹。
 */
function buildTrajectory(): THREE.Vector3[] {
  // 步长越小越接近真实积分；20 m 在精度和点数之间比较平衡
  const STEP = 20;
  if (SURVEY.length < 2) return [];

  const endMd = SURVEY[SURVEY.length - 1].md;

  /**
   * 在任意测深 md 处插值出井斜 / 方位角（返回弧度）。
   * 测点之间 inc / azi 视为线性变化：
   *   1. 找到 md 落在的区间 [prev, next]
   *   2. 比例 t = (md - prev.md) / (next.md - prev.md)
   *   3. 线性插值，再把“度”转成“弧度”（三角函数只认弧度）
   */
  const sampleAt = (md: number) => {
    let i = 0;
    // 测点按 md 递增排列，顺序找到所在区间（最后一段兜底）
    while (i < SURVEY.length - 2 && md > SURVEY[i + 1].md) i += 1;
    const prev = SURVEY[i];
    const next = SURVEY[i + 1];
    const t = THREE.MathUtils.clamp((md - prev.md) / (next.md - prev.md), 0, 1);
    return {
      inc: THREE.MathUtils.degToRad(prev.inc + (next.inc - prev.inc) * t),
      azi: THREE.MathUtils.degToRad(prev.azi + (next.azi - prev.azi) * t),
    };
  };

  // points[i] 保存“走到第 i 步之后”的位置，首点固定在井口
  const points: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
  let md = 0;

  while (md < endMd) {
    // 正常一步 20 m；接近井底时最后一步不足 20 m，用 endMd 收口
    const nextMd = Math.min(md + STEP, endMd);
    const dMd = nextMd - md;

    // 取区间中点角：inc 在区间内线性变化，中点角比端点角更接近真实积分
    const { inc, azi } = sampleAt((md + nextMd) / 2);

    // 这一小步拆成两个分量：垂深、水平位移
    const dTvd = Math.cos(inc) * dMd;
    const dHoriz = Math.sin(inc) * dMd;
    const last = points[points.length - 1];

    // 水平位移按方位角拆到 x / z，并在上一点的基础上累加
    points.push(
      new THREE.Vector3(
        last.x + dHoriz * Math.cos(azi),
        last.y - dTvd,
        last.z + dHoriz * Math.sin(azi),
      ),
    );

    md = nextMd;
  }

  return points;
}

/** TODO 2：把轨迹点变成可见的井眼 */
function buildWellbore(points: THREE.Vector3[]): void {
  if (!scene) return;

  // 1. 折线 → 平滑曲线：CatmullRom 会依次经过所有轨迹点
  const curve = new THREE.CatmullRomCurve3(points);

  // 2. 沿曲线扫出圆管：
  //    tubularSegments 300 —— 沿井眼方向的细分，越大越顺滑
  //    radius 10           —— 井眼半径（m）
  //    radialSegments 16   —— 截面圆边数，至少要 3，否则截面塌成一条线看不见
  //    closed false        —— 井眼不是首尾相连的环
  const geometry = new THREE.TubeGeometry(curve, 300, 10, 16, false);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    roughness: 0.45,
    metalness: 0.15,
  });

  trajectoryMesh = new THREE.Mesh(geometry, material);
  scene.add(trajectoryMesh);

  // 3. 写入指标卡：
  //    TVD 是井口到井底的垂直距离，取 y 的绝对值
  //    水平位移是井底在 x-z 平面上的合位移，用勾股定理
  const bottom = points[points.length - 1];
  tvd.value = Math.abs(bottom.y);
  lateral.value = Math.hypot(bottom.x, bottom.z);
  pointCount.value = points.length;
}

function buildScene(): void {
  if (!scene) return;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5b6b75, 1.1));
  const key = new THREE.DirectionalLight(0xfff3e2, 1.7);
  key.position.set(1600, 2400, 1400);
  scene.add(key);

  const grid = new THREE.GridHelper(3000, 30, 0xa8bcc7, 0xdae5ea);
  scene.add(grid);

  // 垂直参考线：地面 → 2600 m
  const axisGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -2600, 0),
  ]);
  const axis = new THREE.Line(
    axisGeometry,
    new THREE.LineBasicMaterial({
      color: 0x8fa6b2,
      transparent: true,
      opacity: 0.5,
    }),
  );
  scene.add(axis);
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

  // TODO 4：遍历整棵场景树，逐个释放 GPU 资源。
  // geometry / material 不会随 JS 对象被回收而自动释放，
  // 不 dispose 的话，反复进出页面会持续占用显存
  scene?.traverse((object) => {
    const mesh = object as Partial<THREE.Mesh>;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) {
      material.forEach((item) => item.dispose());
    } else {
      material?.dispose();
    }
  });
  scene?.clear();
  trajectoryMesh = null;

  renderer?.dispose();
  renderer?.domElement.remove();
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
  observer = null;
}

onMounted(() => {
  const host = hostRef.value;
  if (!host) return;

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
  host.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color("#E9F1F4");

  camera = new THREE.PerspectiveCamera(
    45,
    (host.clientWidth || 1) / (host.clientHeight || 1),
    1,
    20000,
  );
  camera.position.set(2600, 1800, 3200);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, -1000, 0);
  controls.enableDamping = true;
  controls.update();

  buildScene();

  // TODO 1 + 2：数据 → 点 → 井眼
  const points = buildTrajectory();
  if (points.length > 1) buildWellbore(points);

  observer = new ResizeObserver(() => {
    if (!camera || !renderer) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  });
  observer.observe(host);

  animate();
});

onBeforeUnmount(() => {
  trajectoryMesh = null;
  dispose();
});
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

