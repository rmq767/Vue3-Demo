/** * L06 · 标注、相机与交互 * * 学习目标：把"能看"变成"好用" * 已实现：6
个井位、CSS2D 标注、悬停高亮、双击缓动飞行、 * 标注降噪、Esc
取消选中、完整资源清理 * *
验收：悬停有反馈；双击平滑飞行且拖拽可打断；拉远后标注不重叠；Esc 生效。 */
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

    <div class="lesson-tip">
      单击选中 · 双击聚焦 · Esc 取消 · 拖拽旋转 · 滚轮缩放
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  CSS2DObject,
  CSS2DRenderer,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";

interface WellPoint {
  id: string;
  name: string;
  position: THREE.Vector3;
  depth: number;
}

const WELLS: WellPoint[] = [
  {
    id: "W-01",
    name: "CX-1",
    position: new THREE.Vector3(-160, 0, -60),
    depth: 3120,
  },
  {
    id: "W-02",
    name: "CX-2",
    position: new THREE.Vector3(-40, 0, 90),
    depth: 3480,
  },
  {
    id: "W-03",
    name: "CX-3",
    position: new THREE.Vector3(80, 0, -110),
    depth: 3860,
  },
  {
    id: "W-04",
    name: "CX-4",
    position: new THREE.Vector3(170, 0, 40),
    depth: 3320,
  },
  {
    id: "W-05",
    name: "CX-5",
    position: new THREE.Vector3(-90, 0, 160),
    depth: 2980,
  },
  {
    id: "W-06",
    name: "CX-6",
    position: new THREE.Vector3(10, 0, 220),
    depth: 3560,
  },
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
const raycaster = new THREE.Raycaster();

const ACTIVE_COLOR = new THREE.Color("#E0532F");
const BLACK = new THREE.Color("#000000");
const BASE_COLOR = new THREE.Color("#8FA6B2");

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
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(8, 8, 60, 18),
    material,
  );
  mesh.position.set(well.position.x, 30, well.position.z);
  mesh.userData.wellId = well.id;
  return mesh;
}

function createLabel(well: WellPoint): CSS2DObject {
  const element = document.createElement("div");
  element.className = "lesson-label";
  element.textContent = `${well.name} · ${well.depth} m`;
  const label = new CSS2DObject(element);
  label.position.set(well.position.x, 70, well.position.z);
  label.center.set(0.5, 1);
  return label;
}

function selectWell(id: string | null): void {
  selectedId.value = id;
  // 选中井位后，相机聚焦到该井位
  camera?.lookAt(id ? wellMeshes.get(id)!.position : new THREE.Vector3());
  wellMeshes.forEach((mesh, wellId) => {
    const material = mesh.material as THREE.MeshStandardMaterial;
    const base = baseColors.get(wellId) ?? BASE_COLOR;
    const active = wellId === id;
    material.color.copy(active ? ACTIVE_COLOR : base);
    material.emissive.copy(active ? ACTIVE_COLOR : BLACK);
    material.emissiveIntensity = active ? 0.35 : 0;
  });
  wellLabels.forEach((label, wellId) => {
    label.element.classList.toggle("is-active", wellId === id);
  });
}

function hitTest(event: { clientX: number; clientY: number }): string | null {
  if (!renderer || !camera) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;

  const ndc = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObjects(pickTargets, false)[0];
  return hit ? (hit.object.userData.wellId as string) : null;
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return;
  // 用户一按下就接管相机，避免飞行与 OrbitControls 同时修改相机
  flight = null;
  downX = event.clientX;
  downY = event.clientY;
  downAt = performance.now();
}

function onPointerUp(event: PointerEvent): void {
  if (event.button !== 0) return;
  if (Math.hypot(event.clientX - downX, event.clientY - downY) > 6) return;
  if (performance.now() - downAt > 600) return;
  selectWell(hitTest(event));
}

function setHover(id: string | null): void {
  if (id === hoveredId.value) return;

  // 复原上一个悬停对象，但不要覆盖选中态
  const prevId = hoveredId.value;
  if (prevId && prevId !== selectedId.value) {
    const prev = wellMeshes.get(prevId);
    const material = prev?.material as THREE.MeshStandardMaterial | undefined;
    if (material) {
      material.emissive.copy(BLACK);
      material.emissiveIntensity = 0;
    }
  }

  hoveredId.value = id;
  renderer!.domElement.style.cursor = id ? "pointer" : "default";

  if (id && id !== selectedId.value) {
    const mesh = wellMeshes.get(id);
    const material = mesh?.material as THREE.MeshStandardMaterial | undefined;
    if (material) {
      material.emissive.copy(ACTIVE_COLOR);
      material.emissiveIntensity = 0.18;
    }
  }
}

function onPointerMove(event: PointerEvent): void {
  setHover(hitTest(event));
}

function onPointerLeave(): void {
  setHover(null);
}

function onDoubleClick(event: MouseEvent): void {
  const id = hitTest(event);
  if (!id) return;

  selectWell(id);
  const well = WELLS.find((item) => item.id === id);
  if (well) flyTo(well);
}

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

/** 逐帧缓动飞行：位置与观察目标一起插值 */
function flyTo(well: WellPoint): void {
  if (!camera || !controls) return;

  // 焦点取井柱中心，而不是地面井口
  const focus = new THREE.Vector3(well.position.x, 30, well.position.z);
  const fromPos = camera.position.clone();

  // 水平朝向 = 当前"相机 → 目标"方向在地平面上的投影
  const flat = camera.position.clone().sub(controls.target);
  flat.y = 0;
  if (flat.lengthSq() < 1e-6) flat.set(1, 0, 1); // 退化保护
  flat.normalize();

  // 球坐标思路：水平分量 = cos(俯角) * 距离，垂直分量 = sin(俯角) * 距离
  const elevation = THREE.MathUtils.degToRad(38);
  const distance = 260;
  const offset = flat
    .multiplyScalar(Math.cos(elevation) * distance)
    .setY(Math.sin(elevation) * distance);

  flight = {
    fromPos,
    toPos: focus.clone().add(offset),
    fromTarget: controls.target.clone(),
    toTarget: focus,
    startedAt: performance.now(),
    duration: 760,
  };
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === "Escape") selectWell(null);
}

function animate(): void {
  rafId = requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;

  if (flight) {
    const raw = Math.min(
      (performance.now() - flight.startedAt) / flight.duration,
      1,
    );
    const t = 1 - Math.pow(1 - raw, 3);
    camera.position.lerpVectors(flight.fromPos, flight.toPos, t);
    controls?.target.lerpVectors(flight.fromTarget, flight.toTarget, t);
    if (raw >= 1) flight = null;
  }

  // 阻尼与飞行之后统一更新一次相机
  controls?.update();

  // 标注降噪：拉远时隐藏次要标注，选中/悬停的始终显示
  let visible = 0;
  wellLabels.forEach((label, wellId) => {
    const distance = camera!.position.distanceTo(label.position);
    const keep =
      wellId === selectedId.value ||
      wellId === hoveredId.value ||
      distance < 1000;
    // CSS2DRenderer 每帧会根据 label.visible 重写 display，
    // 所以这里控制 visible，而不是直接改 element.style
    label.visible = keep;
    if (keep) visible += 1;
  });
  visibleLabels.value = visible;

  cameraDistance.value = camera.position.distanceTo(controls!.target);
  renderer.render(scene, camera);
  labelRenderer?.render(scene, camera);
}

function dispose(): void {
  cancelAnimationFrame(rafId);
  observer?.disconnect();
  observer = null;

  const canvas = renderer?.domElement;
  canvas?.removeEventListener("pointerdown", onPointerDown);
  canvas?.removeEventListener("pointerup", onPointerUp);
  canvas?.removeEventListener("pointermove", onPointerMove);
  canvas?.removeEventListener("pointerleave", onPointerLeave);
  canvas?.removeEventListener("dblclick", onDoubleClick);
  window.removeEventListener("keydown", onKeyDown);

  // geometry / material 不归 GC 管，必须手动释放
  scene?.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });

  // CSS2D 的 DOM 是手工创建的，Three 不会自动移除
  wellLabels.forEach((label) => label.element.remove());
  wellLabels.clear();
  wellMeshes.clear();
  pickTargets.length = 0;
  baseColors.clear();

  controls?.dispose();
  controls = null;
  flight = null;
  renderer?.dispose();
  canvas?.remove();
  labelRenderer?.domElement?.remove();

  renderer = null;
  scene = null;
  camera = null;
  labelRenderer = null;
  selectedId.value = null;
  hoveredId.value = null;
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
  renderer.domElement.addEventListener("pointerleave", onPointerLeave);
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

