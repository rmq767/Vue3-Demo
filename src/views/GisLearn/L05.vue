/**
 * L05 · 剖切与封口
 *
 * 学习目标：理解 clippingPlanes 与"重建几何"的差异
 * 已实现：5 层块体、剖切滑杆、材质裁剪、几何重建封口、模式切换与重置
 *
 * 结论：
 *   - 裁剪是"把镜头前的东西剪掉"，剖面处没有盖面，会看到几何内侧/背面。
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

      <input
        v-model.number="sectionZ"
        class="lesson-range"
        type="range"
        min="-800"
        max="800"
        step="20"
      />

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
/** 复用同一个裁剪面数组，避免滑杆每动一步都触发材质重编译 */
let clipPlanes: THREE.Plane[] | null = null;

function createBlocks(): void {
  if (!scene) return;
  if (blocksGroup) {
    blocksGroup.traverse((node) => {
      const mesh = node as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material?.dispose();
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
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(WIDTH, HEIGHT, DEPTH),
      material,
    );
    mesh.position.set(0, -index * HEIGHT - HEIGHT / 2, 0);
    blocksGroup?.add(mesh);
  });

  scene.add(blocksGroup);
}

/** 材质级裁剪：复用同一个平面，只在裁剪面数量变化时重编译 */
function applyClipping(): void {
  const wasRebuild = mode.value === "rebuild";
  mode.value = "clip";

  // 从重建模式切回来时，先恢复全深几何，否则裁剪会叠加在已截断的块体上
  if (wasRebuild) createBlocks();

  if (!clipPlanes) {
    clipPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, -1), sectionZ.value)];
  } else {
    // 只改 constant，不改变平面数量，不需要重新编译 shader
    clipPlanes[0].constant = sectionZ.value;
  }

  materials.forEach((material) => {
    // 从「没有裁剪面」变成「有 1 个裁剪面」才需要重编译
    if (material.clippingPlanes !== clipPlanes) {
      material.clippingPlanes = clipPlanes;
      material.needsUpdate = true;
    }
  });
}

/** 按剖切位置重建块体，让剖面封口 */
function rebuildCapped(): void {
  mode.value = "rebuild";
  if (!blocksGroup) return;

  // 重建时不再需要裁剪面，否则补出的盖面会被同一平面裁掉。
  // 已经是 null 就跳过，避免滑杆每一步都触发 shader 重编译。
  materials.forEach((material) => {
    if (material.clippingPlanes) {
      material.clippingPlanes = null;
      material.needsUpdate = true;
    }
  });

  // 保留 z <= sectionZ 的部分，后端面固定在 -DEPTH/2
  const depth = Math.max(sectionZ.value - -DEPTH / 2, 1);
  blocksGroup.children.forEach((child) => {
    const mesh = child as THREE.Mesh;
    const oldGeometry = mesh.geometry;
    mesh.geometry = new THREE.BoxGeometry(WIDTH, HEIGHT, depth);
    oldGeometry.dispose();
    // 中心 = 后端面 + 深度的一半
    mesh.position.z = -DEPTH / 2 + depth / 2;
  });
}

function resetBlocks(): void {
  mode.value = "none";
  sectionZ.value = 0;
  // createBlocks 会释放旧几何/材质，并创建不带裁剪面的全新块体
  createBlocks();
}

watch(sectionZ, () => {
  if (mode.value === "clip") applyClipping();
  else if (mode.value === "rebuild") rebuildCapped();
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
  observer = null;

  controls?.dispose();
  blocksGroup?.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });
  blocksGroup = null;
  materials.length = 0;
  clipPlanes = null;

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

