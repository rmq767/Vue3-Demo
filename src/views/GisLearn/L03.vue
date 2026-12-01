/**
 * L03 · 井轨迹（脚手架）
 *
 * 学习目标：测斜数据 → 三维坐标 → 管线几何
 * 已给出：场景/相机/灯光/地面/垂直参考线、测斜数据、指标卡片
 * 待完成：
 *   1. buildTrajectory()：按 MD 步进积分，算出每个测点的 x / y / z
 *   2. 用 CatmullRomCurve3 + TubeGeometry 画出井眼
 *   3. 统计 TVD 与水平位移，写入卡片
 *   4. 卸载时释放 geometry / material
 *
 * 积分提示：dMD -> dTVD = cos(inc) * dMD；水平位移增量 = sin(inc) * dMD，
 * 再按方位角分解到 x / z。inc 单位是度，计算前转弧度。
 *
 * 验收：轨迹从井口起、到井底止；TVD ≈ 2 345 m，水平位移 ≈ 681 m（±5%）。
 */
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

/** TODO 1：把测斜数据积分成三维点（场景坐标，y 向下为负） */
function buildTrajectory(): THREE.Vector3[] {
  // 建议：20 m 一个步长；在相邻测点之间对 inc / azi 做线性插值
  return [];
}

/** TODO 2：把轨迹点变成可见的井眼 */
function buildWellbore(points: THREE.Vector3[]): void {
  // 提示：CatmullRomCurve3 → TubeGeometry(curve, segments, radius, radial, closed)
  // 提示：半径建议 8~12；材质 MeshStandardMaterial
  // 提示：完成后把 trajectoryMesh 加到场景，并更新 tvd / lateral / pointCount
  void points;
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
    new THREE.LineBasicMaterial({ color: 0x8fa6b2, transparent: true, opacity: 0.5 }),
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

  // TODO 4：遍历场景释放 geometry / material，再 renderer.dispose()
  renderer?.dispose();
  renderer?.domElement.remove();
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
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
