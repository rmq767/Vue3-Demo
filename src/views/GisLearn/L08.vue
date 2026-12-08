/** * L08 · 工程化与性能 * * 学习目标：知道性能问题从哪来、怎么量、怎么优化 *
已实现：10000 个独立井位 Mesh、InstancedMesh 切换、按需渲染、FPS / draw call
面板 * * 验收：切换后 draw call 从 ~10000 降到个位数；静止时不再持续重绘。 */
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
        <span>启用 InstancedMesh</span>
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
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const WELL_COUNT = 20000;
const SPACING = 50;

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
let grid: THREE.GridHelper | null = null;

let frames = 0;
let sampleStart = performance.now();
let idleSince = 0;
let needsRender = true;
let onDemand = true;

const positions: THREE.Vector3[] = [];

watch(optimized, applyMode);

function createPositions(): void {
  positions.length = 0;
  const cols = 100;
  const rows = Math.ceil(WELL_COUNT / cols);
  for (let i = 0; i < WELL_COUNT; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    positions.push(
      new THREE.Vector3(
        (col - cols / 2) * SPACING,
        0,
        (row - rows / 2) * SPACING,
      ),
    );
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
    const mesh = new THREE.Mesh(
      sharedGeometry as THREE.BufferGeometry,
      sharedMaterial as THREE.Material,
    );
    mesh.position.set(position.x, 20, position.z);
    mesh.userData.index = index;
    naiveGroup?.add(mesh);
  });

  scene.add(naiveGroup);
}

/** 用 InstancedMesh 把 10000 次绘制压成 1 次 */
function buildInstanced(): void {
  if (!scene || !sharedGeometry || !sharedMaterial) return;

  const mesh = new THREE.InstancedMesh(
    sharedGeometry,
    sharedMaterial,
    WELL_COUNT,
  );
  mesh.visible = false;

  const dummy = new THREE.Object3D();
  positions.forEach((position, index) => {
    dummy.position.set(position.x, 20, position.z);
    dummy.updateMatrix();
    // dummy 不在场景里，matrixWorld 恒为单位矩阵，必须用 matrix
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;

  scene.add(mesh);
  instancedMesh = mesh;
}

function applyMode(): void {
  const naive = naiveGroup;
  const instanced = instancedMesh;
  if (!naive || !instanced) return;

  naive.visible = !optimized.value;
  instanced.visible = optimized.value;
  invalidate();
}

function invalidate(): void {
  needsRender = true;
}

function animate(): void {
  rafId = requestAnimationFrame(animate);

  // 按需渲染：静止时不重绘，交互 / resize / 切换方案时由 invalidate() 唤醒
  if (onDemand && !needsRender) {
    if (!idleSince) idleSince = performance.now();
    return;
  }
  needsRender = false;

  // 从静止恢复：丢弃空闲时间，避免第一帧 FPS 被算成接近 0
  if (idleSince) {
    frames = 0;
    sampleStart = performance.now();
    idleSince = 0;
  }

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
  observer = null;

  controls?.removeEventListener("change", invalidate);
  controls?.dispose();
  controls = null;

  if (naiveGroup) {
    scene?.remove(naiveGroup);
    naiveGroup = null;
  }
  if (instancedMesh) {
    scene?.remove(instancedMesh);
    instancedMesh.dispose();
    instancedMesh = null;
  }
  if (grid) {
    scene?.remove(grid);
    grid.geometry.dispose();
    const material = grid.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material.dispose();
    grid = null;
  }

  // 共享几何/材质只释放一次
  sharedGeometry?.dispose();
  sharedGeometry = null;
  sharedMaterial?.dispose();
  sharedMaterial = null;
  positions.length = 0;

  renderer?.dispose();
  renderer?.domElement.remove();
  renderer = null;
  scene = null;
  camera = null;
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
  controls.addEventListener("change", invalidate);
  controls.update();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5b6b75, 1.1));
  const key = new THREE.DirectionalLight(0xfff3e2, 1.5);
  key.position.set(4000, 6000, 3000);
  scene.add(key);
  grid = new THREE.GridHelper(9000, 30, 0xa8bcc7, 0xdae5ea);
  scene.add(grid);

  createPositions();
  createNaiveWells();
  buildInstanced();
  applyMode();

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

