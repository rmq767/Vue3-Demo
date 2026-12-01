/**
 * L05 · 剖切与封口（脚手架）
 *
 * 学习目标：理解 clippingPlanes 与"重建几何"的差异
 * 已给出：5 层块体、剖切位置滑杆、重置、局部裁剪开关
 * 待完成：
 *   1. applyClipping()：给所有层材质加裁剪面，观察"空壳"现象
 *   2. rebuildCapped()：按剖切位置重建几何，得到真正封口的剖面
 *   3. 拖动滑杆时按当前模式重新应用
 *
 * 结论预告：
 *   - 裁剪是"把镜头前的东西剪掉"，剖面处没有盖面，会看到几何内侧。
 *   - 真正的地质剖面要把几何截断并补上侧壁（本次用 BoxGeometry 演示原理）。
 *
 * 验收：两种方式能随时切换；重建模式下剖面是实心色带，没有透空。
 */
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-card">
      <header class="lesson-card-head">
        <h1>L05 · 剖切与封口</h1>
        <span>clippingPlanes vs 重建几何</span>
      </header>

      <div class="lesson-field">
        <span>剖切位置</span>
        <strong>{{ sectionZ }} m</strong>
      </div>
      <div class="lesson-field">
        <span>当前模式</span>
        <strong>{{ modeLabel }}</strong>
      </div>
      <div class="lesson-field">
        <span>三角面</span>
        <strong>{{ triangles }}</strong>
      </div>

      <input v-model.number="sectionZ" class="lesson-range" type="range" min="-800" max="800" step="20" />

      <div style="display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap">
        <button class="lesson-btn" @click="applyClipping">裁剪（空壳）</button>
        <button class="lesson-btn" @click="rebuildCapped">重建（封口）</button>
        <button class="lesson-btn" @click="resetBlocks">重置</button>
      </div>

      <ul class="lesson-tasks">
        <li>裁剪面：Plane + 材质 clippingPlanes</li>
        <li>重建：按 z 截断并重新生成</li>
        <li>滑杆切换时重算</li>
        <li>对比两者剖面差异</li>
      </ul>
    </aside>

    <div class="lesson-tip">先点“裁剪”观察空壳，再点“重建”对比封口效果</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

interface BlockDef {
  id: string;
  color: string;
}

const BLOCKS: BlockDef[] = [
  { id: "Q", color: "#C9B79A" },
  { id: "K", color: "#BCA383" },
  { id: "J2", color: "#A98B68" },
  { id: "J1", color: "#8A6B50" },
  { id: "T", color: "#6E8E80" },
];

const WIDTH = 1800;
const DEPTH = 1800;
const HEIGHT = 220;

const hostRef = ref<HTMLDivElement>();
const sectionZ = ref(0);
const triangles = ref(0);
const mode = ref<"none" | "clip" | "rebuild">("none");

const modeLabel = computed(() => {
  if (mode.value === "clip") return "裁剪（无盖面）";
  if (mode.value === "rebuild") return "重建（封口）";
  return "未剖切";
});

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let observer: ResizeObserver | null = null;
let rafId = 0;

let blocksGroup: THREE.Group | null = null;
const materials: THREE.MeshStandardMaterial[] = [];

function createBlocks(): void {
  if (!scene) return;
  if (blocksGroup) {
    blocksGroup.traverse((node) => {
      const mesh = node as THREE.Mesh;
      mesh.geometry?.dispose();
    });
    scene.remove(blocksGroup);
  }

  blocksGroup = new THREE.Group();
  materials.length = 0;

  BLOCKS.forEach((block, index) => {
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(block.color),
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    materials.push(material);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(WIDTH, HEIGHT, DEPTH), material);
    mesh.position.set(0, -index * HEIGHT - HEIGHT / 2, 0);
    blocksGroup?.add(mesh);
  });

  scene.add(blocksGroup);
}

/** TODO 1：材质级裁剪（提示：renderer.localClippingEnabled 已打开） */
function applyClipping(): void {
  mode.value = "clip";
  // 提示：new THREE.Plane(new THREE.Vector3(0, 0, -1), sectionZ.value)
  // 提示：materials.forEach(m => { m.clippingPlanes = [plane]; m.needsUpdate = true })
  // 观察：剖面处没有盖面，能看到几何内侧/背面
}

/** TODO 2：按剖切位置重建块体，让剖面封口 */
function rebuildCapped(): void {
  mode.value = "rebuild";
  // 提示：把每层 BoxGeometry 的深度改为 (sectionZ - (-DEPTH/2))
  // 提示：同时调整 mesh.position.z，让后端面保持不动
  // 提示：旧的 geometry 要 dispose
}

function resetBlocks(): void {
  mode.value = "none";
  materials.forEach((material) => {
    material.clippingPlanes = null;
    material.needsUpdate = true;
  });
  createBlocks();
}

watch(sectionZ, () => {
  // TODO 3：按当前 mode 重新应用
  // 提示：mode === "clip" 时更新裁剪面；mode === "rebuild" 时重新生成几何
});

function animate(): void {
  rafId = requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;
  controls?.update();
  renderer.render(scene, camera);
  triangles.value = renderer.info.render.triangles;
}

function dispose(): void {
  cancelAnimationFrame(rafId);
  observer?.disconnect();
  controls?.dispose();
  blocksGroup?.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });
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
  // 材质级裁剪必须打开这个开关
  renderer.localClippingEnabled = true;
  host.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color("#E9F1F4");

  camera = new THREE.PerspectiveCamera(
    45,
    (host.clientWidth || 1) / (host.clientHeight || 1),
    1,
    20000,
  );
  camera.position.set(2600, 1900, 3200);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, -550, 0);
  controls.enableDamping = true;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5b6b75, 1.0));
  const key = new THREE.DirectionalLight(0xfff3e2, 1.6);
  key.position.set(1800, 2600, 1600);
  scene.add(key);
  const grid = new THREE.GridHelper(2600, 26, 0xa8bcc7, 0xdae5ea);
  grid.position.y = -2;
  scene.add(grid);

  createBlocks();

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

onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>
