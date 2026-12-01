/**
 * L08 · 工程化与性能（脚手架）
 *
 * 学习目标：知道性能问题从哪来、怎么量、怎么优化
 * 已给出：1500 个独立井位 Mesh（原始方案）、FPS / draw call / 三角面面板
 * 待完成：
 *   1. buildInstanced()：用 InstancedMesh 把 1500 次绘制压成 1 次
 *   2. 切换按钮：原始方案 ↔ 实例化方案
 *   3. 按需渲染：静止时不重绘，交互时 invalidate
 *   4. 卸载时释放实例化资源
 *
 * 验收：切换后 draw call 从 ~1500 降到个位数；静止时不再持续重绘。
 */
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-card">
      <header class="lesson-card-head">
        <h1>L08 · 工程化与性能</h1>
        <span>draw call · 实例化 · 按需渲染</span>
      </header>

      <div class="lesson-metrics">
        <div>
          <span>FPS</span>
          <strong>{{ fps }}</strong>
        </div>
        <div>
          <span>Draw calls</span>
          <strong>{{ drawCalls }}</strong>
        </div>
        <div>
          <span>三角面</span>
          <strong>{{ Math.round(triangles / 1000) }}k</strong>
        </div>
      </div>

      <div class="lesson-field">
        <span>井位数</span>
        <strong>{{ WELL_COUNT }}</strong>
      </div>
      <div class="lesson-field">
        <span>当前方案</span>
        <strong>{{ optimized ? "InstancedMesh" : "独立 Mesh" }}</strong>
      </div>

      <label class="lesson-toggle">
        <input v-model="optimized" type="checkbox" />
        <span>启用 InstancedMesh（TODO）</span>
      </label>

      <ul class="lesson-tasks">
        <li>量：draw call / 三角面</li>
        <li>InstancedMesh 合并绘制</li>
        <li>按需渲染 + invalidate</li>
        <li>卸载释放实例化资源</li>
      </ul>
    </aside>

    <div class="lesson-tip">拖动旋转观察 FPS 与 Draw calls · 勾选开关对比</div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const WELL_COUNT = 1500;
const SPACING = 120;

const hostRef = ref<HTMLDivElement>();
const optimized = ref(false);
const fps = ref(0);
const drawCalls = ref(0);
const triangles = ref(0);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let observer: ResizeObserver | null = null;
let rafId = 0;

let naiveGroup: THREE.Group | null = null;
let instancedMesh: THREE.InstancedMesh | null = null;
let sharedGeometry: THREE.CylinderGeometry | null = null;
let sharedMaterial: THREE.MeshStandardMaterial | null = null;

let frames = 0;
let sampleStart = performance.now();
let needsRender = true;
let onDemand = false;

const positions: THREE.Vector3[] = [];

function createPositions(): void {
  positions.length = 0;
  const cols = 50;
  for (let i = 0; i < WELL_COUNT; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    positions.push(new THREE.Vector3((col - cols / 2) * SPACING, 0, (row - 15) * SPACING));
  }
}

/** 原始方案：每个井位一个 Mesh */
function createNaiveWells(): void {
  if (!scene) return;
  naiveGroup = new THREE.Group();
  sharedGeometry = new THREE.CylinderGeometry(6, 6, 40, 6);
  sharedMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#7E97A4"),
    roughness: 0.7,
    metalness: 0.1,
  });

  positions.forEach((position, index) => {
    const mesh = new THREE.Mesh(sharedGeometry as THREE.BufferGeometry, sharedMaterial as THREE.Material);
    mesh.position.set(position.x, 20, position.z);
    mesh.userData.index = index;
    naiveGroup?.add(mesh);
  });

  scene.add(naiveGroup);
}

/** TODO 1：用 InstancedMesh 合并成一次绘制 */
function buildInstanced(): void {
  // 提示：new THREE.InstancedMesh(geometry, material, WELL_COUNT)
  // 提示：用 const dummy = new THREE.Object3D()；逐点 setPosition + updateMatrix + setMatrixAt
  // 提示：instanceMatrix.needsUpdate = true；加入场景后默认隐藏
}

function applyMode(): void {
  // TODO 1：按 optimized 切换 naiveGroup / instancedMesh 的 visible
  // 提示：切换后调用 invalidate()，按需渲染模式下才会重绘
}

function invalidate(): void {
  needsRender = true;
}

function animate(): void {
  rafId = requestAnimationFrame(animate);

  // TODO 3：按需渲染
  // 提示：if (onDemand && !needsRender) return; needsRender = false;
  // 提示：controls 的 change 事件里调用 invalidate()

  if (!renderer || !scene || !camera) return;

  controls?.update();
  renderer.render(scene, camera);

  drawCalls.value = renderer.info.render.calls;
  triangles.value = renderer.info.render.triangles;

  frames += 1;
  const elapsed = performance.now() - sampleStart;
  if (elapsed >= 500) {
    fps.value = Math.round((frames * 1000) / elapsed);
    frames = 0;
    sampleStart = performance.now();
  }
}

function dispose(): void {
  cancelAnimationFrame(rafId);
  observer?.disconnect();
  controls?.dispose();

  naiveGroup?.traverse((node) => {
    void node;
  });
  // 共享几何/材质只释放一次
  sharedGeometry?.dispose();
  sharedMaterial?.dispose();

  // TODO 4：instancedMesh?.geometry.dispose() / material.dispose()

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
    40000,
  );
  camera.position.set(6200, 4600, 7800);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 0);
  controls.enableDamping = true;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5b6b75, 1.1));
  const key = new THREE.DirectionalLight(0xfff3e2, 1.5);
  key.position.set(4000, 6000, 3000);
  scene.add(key);
  scene.add(new THREE.GridHelper(9000, 30, 0xa8bcc7, 0xdae5ea));

  createPositions();
  createNaiveWells();

  observer = new ResizeObserver(() => {
    if (!camera || !renderer) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    invalidate();
  });
  observer.observe(host);

  animate();
});

onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>
