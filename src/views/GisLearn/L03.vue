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
import { buildTrajectory, type SurveyPoint } from "./shared/trajectory";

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
  const points = buildTrajectory(SURVEY);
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

