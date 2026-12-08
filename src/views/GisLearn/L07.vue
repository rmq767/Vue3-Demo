/**
 * L07 · 造价语义联动
 *
 * 学习目标：把三维选中接到业务数据上
 * 已实现：3 个井位、单击选中、井列表、分带积分、ECharts 深度—成本剖面、选中联动
 *
 * 口径：综合单价随井深递增，乘井型系数，另加钻前/搬安/设计与试油压裂。
 * 验收：切换三口井，指标与曲线都跟着变；曲线末端 = 卡片里的单井投资。
 */
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-side">
      <header class="lesson-card-head">
        <h1>L07 · 造价语义联动</h1>
        <span>三维选中 → 深度—成本剖面</span>
      </header>

      <div class="lesson-metrics">
        <div>
          <span>单井投资</span>
          <strong>{{ Math.round(totalCost) }}<small>万元</small></strong>
        </div>
        <div>
          <span>综合单价</span>
          <strong>{{ Math.round(perMeter) }}<small>元/m</small></strong>
        </div>
        <div>
          <span>完钻井深</span>
          <strong>{{ Math.round(selectedWell.td) }}<small>m</small></strong>
        </div>
      </div>

      <div style="display: flex; gap: 6px; flex-wrap: wrap">
        <button
          v-for="well in WELLS"
          :key="well.id"
          class="lesson-btn"
          :class="{ 'is-active': well.id === selectedId }"
          @click="selectWell(well.id)"
        >
          {{ well.name }}
        </button>
      </div>

      <div ref="chartRef" class="lesson-chart"></div>

      <ul class="lesson-tasks">
        <li>分带积分出累计投资</li>
        <li>ECharts 井深倒置坐标轴</li>
        <li>选中联动三维与卡片</li>
        <li>卸载 dispose 图表</li>
      </ul>
    </aside>

    <div class="lesson-tip">单击井位或上方按钮切换 · 拖拽旋转</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as echarts from "echarts";
import { computeCost, type WellType } from "./shared/cost";

interface WellDef {
  id: string;
  name: string;
  type: WellType;
  td: number;
  position: THREE.Vector3;
}

const WELLS: WellDef[] = [
  {
    id: "W-01",
    name: "CX-1",
    type: "vertical",
    td: 3120,
    position: new THREE.Vector3(-170, 0, -40),
  },
  {
    id: "W-02",
    name: "CX-2",
    type: "directional",
    td: 3480,
    position: new THREE.Vector3(-10, 0, 80),
  },
  {
    id: "W-03",
    name: "CX-3",
    type: "horizontal",
    td: 3860,
    position: new THREE.Vector3(140, 0, -60),
  },
];

const hostRef = ref<HTMLDivElement>();
const chartRef = ref<HTMLDivElement>();
const selectedId = ref(WELLS[0].id);
const totalCost = ref(0);
const perMeter = ref(0);

const selectedWell = computed(
  () => WELLS.find((well) => well.id === selectedId.value) ?? WELLS[0],
);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let observer: ResizeObserver | null = null;
let rafId = 0;
let chart: echarts.ECharts | null = null;

const wellMeshes = new Map<string, THREE.Mesh>();
const baseColors = new Map<string, THREE.Color>();
const pickTargets: THREE.Mesh[] = [];
const raycaster = new THREE.Raycaster();

const ACTIVE_COLOR = new THREE.Color("#E0532F");
const BASE_COLOR = new THREE.Color("#8FA6B2");
const BLACK = new THREE.Color("#000000");

let downX = 0;
let downY = 0;

/** 深度—成本剖面：X 轴累计投资，Y 轴井深且向下增长 */
function buildOption(
  points: { depth: number; cost: number }[],
): echarts.EChartsOption {
  return {
    grid: { left: 52, right: 34, top: 28, bottom: 38 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "cross" },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params];
        const first = list[0] as { value?: [number, number] } | undefined;
        const [cost, depth] = first?.value ?? [0, 0];
        return `井深 ${depth.toFixed(0)} m<br/>累计投资 ${cost.toFixed(0)} 万元`;
      },
    },
    xAxis: {
      type: "value",
      name: "累计投资（万元）",
      nameTextStyle: { fontSize: 10, color: "#8a9ca7" },
      axisLabel: { fontSize: 10 },
      splitLine: { lineStyle: { color: "#eef3f6" } },
    },
    yAxis: {
      type: "value",
      inverse: true,
      name: "井深（m）",
      nameTextStyle: { fontSize: 10, color: "#8a9ca7" },
      axisLabel: { fontSize: 10 },
      splitLine: { lineStyle: { color: "#eef3f6" } },
    },
    series: [
      {
        type: "line",
        smooth: true,
        showSymbol: false,
        lineStyle: { width: 2, color: "#0b6e99" },
        areaStyle: { opacity: 0.14, color: "#0b6e99" },
        data: points.map((item) => [item.cost, item.depth]),
      },
    ],
  };
}

function updateChart(): void {
  const result = computeCost(selectedWell.value);
  totalCost.value = result.total;
  perMeter.value = result.perMeter;
  chart?.setOption(buildOption(result.points), true);
}

function selectWell(id: string): void {
  selectedId.value = id;

  wellMeshes.forEach((mesh, wellId) => {
    const material = mesh.material as THREE.MeshStandardMaterial;
    const active = wellId === id;
    material.color.copy(active ? ACTIVE_COLOR : (baseColors.get(wellId) ?? BASE_COLOR));
    material.emissive.copy(active ? ACTIVE_COLOR : BLACK);
    material.emissiveIntensity = active ? 0.35 : 0;
  });

  updateChart();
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
  downX = event.clientX;
  downY = event.clientY;
}

function onPointerUp(event: PointerEvent): void {
  if (event.button !== 0) return;
  if (Math.hypot(event.clientX - downX, event.clientY - downY) > 6) return;
  const id = hitTest(event);
  if (id) selectWell(id);
}

function createWell(well: WellDef): THREE.Mesh {
  const base = new THREE.Color("#8FA6B2");
  baseColors.set(well.id, base.clone());
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 7, 50, 16),
    new THREE.MeshStandardMaterial({
      color: base,
      roughness: 0.5,
      metalness: 0.12,
    }),
  );
  mesh.position.set(well.position.x, 25, well.position.z);
  mesh.userData.wellId = well.id;
  return mesh;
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
  observer = null;

  const canvas = renderer?.domElement;
  canvas?.removeEventListener("pointerdown", onPointerDown);
  canvas?.removeEventListener("pointerup", onPointerUp);

  // 井柱与网格的 geometry / material 都要释放
  scene?.traverse((node) => {
    const mesh = node as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });

  wellMeshes.clear();
  pickTargets.length = 0;
  baseColors.clear();

  chart?.dispose();
  chart = null;
  controls?.dispose();
  controls = null;
  renderer?.dispose();
  canvas?.remove();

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
    8000,
  );
  camera.position.set(520, 380, 640);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 20, 20);
  controls.enableDamping = true;
  controls.update();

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
  });

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointerup", onPointerUp);

  if (chartRef.value) {
    chart = echarts.init(chartRef.value);
  }

  selectWell(selectedId.value);

  observer = new ResizeObserver(() => {
    if (!camera || !renderer) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    chart?.resize();
  });
  observer.observe(host);

  animate();
});

onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

