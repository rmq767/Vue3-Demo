/**
 * L06 · 标注、相机与交互（脚手架）
 *
 * 学习目标：把"能看"变成"好用"
 * 已给出：6 个井位、CSS2D 标注、单击选中与高亮、HUD
 * 待完成：
 *   1. 悬停：pointermove 时高亮井位并切换光标
 *   2. 双击聚焦：逐帧缓动飞行（不要 setTimeout）
 *   3. 标注降噪：相机拉远时隐藏次要标注，避免糊成一团
 *   4. Esc 取消选中；卸载时移除监听
 *
 * 验收：悬停有反馈；双击平滑飞行且拖拽不打断；拉远后标注不重叠；Esc 生效。
 */
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-card">
      <header class="lesson-card-head">
        <h1>L06 · 标注与相机</h1>
        <span>hover · flyTo · 标注降噪</span>
      </header>

      <div class="lesson-field">
        <span>选中井位</span>
        <strong>{{ selectedName }}</strong>
      </div>
      <div class="lesson-field">
        <span>悬停井位</span>
        <strong>{{ hoveredName }}</strong>
      </div>
      <div class="lesson-field">
        <span>可见标注</span>
        <strong>{{ visibleLabels }} / {{ WELLS.length }}</strong>
      </div>
      <div class="lesson-field">
        <span>相机距离</span>
        <strong>{{ Math.round(cameraDistance) }} m</strong>
      </div>

      <ul class="lesson-tasks">
        <li>悬停高亮 + 光标</li>
        <li>双击缓动飞行</li>
        <li>按距离隐藏标注</li>
        <li>Esc 取消选中</li>
      </ul>
    </aside>

    <div class="lesson-tip">单击选中 · 双击聚焦 · Esc 取消 · 拖拽旋转 · 滚轮缩放</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";

interface WellPoint {
  id: string;
  name: string;
  position: THREE.Vector3;
  depth: number;
}

const WELLS: WellPoint[] = [
  { id: "W-01", name: "CX-1", position: new THREE.Vector3(-160, 0, -60), depth: 3120 },
  { id: "W-02", name: "CX-2", position: new THREE.Vector3(-40, 0, 90), depth: 3480 },
  { id: "W-03", name: "CX-3", position: new THREE.Vector3(80, 0, -110), depth: 3860 },
  { id: "W-04", name: "CX-4", position: new THREE.Vector3(170, 0, 40), depth: 3320 },
  { id: "W-05", name: "CX-5", position: new THREE.Vector3(-90, 0, 160), depth: 2980 },
  { id: "W-06", name: "CX-6", position: new THREE.Vector3(10, 0, 220), depth: 3560 },
];

const hostRef = ref<HTMLDivElement>();
const selectedId = ref<string | null>(null);
const hoveredId = ref<string | null>(null);
const visibleLabels = ref(WELLS.length);
const cameraDistance = ref(0);

const selectedName = computed(
  () => WELLS.find((well) => well.id === selectedId.value)?.name ?? "未选中",
);
const hoveredName = computed(
  () => WELLS.find((well) => well.id === hoveredId.value)?.name ?? "—",
);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let labelRenderer: CSS2DRenderer | null = null;
let observer: ResizeObserver | null = null;
let rafId = 0;

const pickTargets: THREE.Mesh[] = [];
const wellMeshes = new Map<string, THREE.Mesh>();
const wellLabels = new Map<string, CSS2DObject>();
const baseColors = new Map<string, THREE.Color>();

let downX = 0;
let downY = 0;
let downAt = 0;

function createWell(well: WellPoint): THREE.Mesh {
  const base = new THREE.Color("#8FA6B2");
  baseColors.set(well.id, base.clone());
  const material = new THREE.MeshStandardMaterial({
    color: base,
    roughness: 0.5,
    metalness: 0.12,
  });
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 60, 18), material);
  mesh.position.set(well.position.x, 30, well.position.z);
  mesh.userData.wellId = well.id;
  return mesh;
}

function createLabel(well: WellPoint): CSS2DObject {
  const element = document.createElement("div");
  element.className = "lesson-label";
  element.textContent = `${well.name} · ${well.depth} m`;
  const label = new CSS2DObject(element);
  label.position.set(well.position.x, 100, well.position.z);
  label.center.set(0.5, 1);
  return label;
}

function selectWell(id: string | null): void {
  selectedId.value = id;
  wellMeshes.forEach((mesh, wellId) => {
    const material = mesh.material as THREE.MeshStandardMaterial;
    const base = baseColors.get(wellId) ?? new THREE.Color("#8FA6B2");
    const active = wellId === id;
    material.color.copy(active ? new THREE.Color("#E0532F") : base);
    material.emissive.set(active ? "#E0532F" : "#000000");
    material.emissiveIntensity = active ? 0.35 : 0;
  });
  wellLabels.forEach((label, wellId) => {
    label.element.classList.toggle("is-active", wellId === id);
  });
}

function hitTest(event: PointerEvent): string | null {
  if (!renderer || !camera) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObjects(pickTargets, false)[0];
  return hit ? (hit.object.userData.wellId as string) : null;
}

function onPointerDown(event: PointerEvent): void {
  downX = event.clientX;
  downY = event.clientY;
  downAt = performance.now();
}

function onPointerUp(event: PointerEvent): void {
  if (Math.hypot(event.clientX - downX, event.clientY - downY) > 6) return;
  if (performance.now() - downAt > 600) return;
  selectWell(hitTest(event));
}

function onPointerMove(event: PointerEvent): void {
  // TODO 1：悬停拾取
  // 提示：hitTest(event) 拿到 id；设置 hoveredId、canvas.style.cursor
  // 提示：非选中的悬停井位把 emissive 轻微提亮；移出时复原
  void event;
}

function onDoubleClick(event: MouseEvent): void {
  // TODO 2：拾取后调用 flyTo
  void event;
}

/** TODO 2：逐帧缓动飞行 */
function flyTo(well: WellPoint): void {
  // 提示：记录 from / to / fromTarget / toTarget / startedAt
  // 提示：animate 中 t = (now - startedAt) / duration，easeOutCubic 后 lerp
  void well;
}

function onKeyDown(event: KeyboardEvent): void {
  // TODO 4：按 Esc 时 selectWell(null)
  void event;
}

function animate(): void {
  rafId = requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;

  controls?.update();

  // TODO 2：推进相机飞行
  // TODO 3：标注降噪
  // 提示：用 camera.position.distanceTo(label 的世界坐标) 决定 visible / opacity

  cameraDistance.value = camera.position.length();
  renderer.render(scene, camera);
  labelRenderer?.render(scene, camera);
}

function dispose(): void {
  cancelAnimationFrame(rafId);
  observer?.disconnect();
  // TODO 4：移除 pointer / key 监听、controls.dispose、几何材质释放
  controls?.dispose();
  renderer?.dispose();
  renderer?.domElement.remove();
  labelRenderer?.domElement.remove();
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
  labelRenderer = null;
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
    8000,
  );
  camera.position.set(520, 380, 620);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 30, 40);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.update();

  labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
  Object.assign(labelRenderer.domElement.style, {
    position: "absolute",
    inset: "0",
    pointerEvents: "none",
  });
  host.appendChild(labelRenderer.domElement);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5b6b75, 1.1));
  const key = new THREE.DirectionalLight(0xfff3e2, 1.6);
  key.position.set(300, 500, 260);
  scene.add(key);
  scene.add(new THREE.GridHelper(700, 20, 0xa8bcc7, 0xdae5ea));

  WELLS.forEach((well) => {
    const mesh = createWell(well);
    scene?.add(mesh);
    wellMeshes.set(well.id, mesh);
    pickTargets.push(mesh);

    const label = createLabel(well);
    scene?.add(label);
    wellLabels.set(well.id, label);
  });

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("dblclick", onDoubleClick);
  window.addEventListener("keydown", onKeyDown);

  observer = new ResizeObserver(() => {
    if (!camera || !renderer || !labelRenderer) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    labelRenderer.setSize(width, height);
  });
  observer.observe(host);

  animate();
});

onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>
