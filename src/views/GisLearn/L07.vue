/**
 * L07 · 造价语义联动（脚手架）
 *
 * 学习目标：把三维选中接到业务数据上
 * 已给出：3 个井位、单击选中、井列表按钮、ECharts 容器、造价参数表
 * 待完成：
 *   1. computeCost()：按井深分带积分，输出累计投资曲线
 *   2. buildOption()：把曲线画成"井深—累计投资"图
 *   3. 切换井位时同步：三维高亮 + 指标 + 图表
 *   4. 卸载时 dispose 图表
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

type WellType = "vertical" | "directional" | "horizontal";

interface WellDef {
  id: string;
  name: string;
  type: WellType;
  td: number;
  position: THREE.Vector3;
}

interface CostBand {
  from: number;
  to: number;
  rate: number;
}

const WELLS: WellDef[] = [
  { id: "W-01", name: "CX-1", type: "vertical", td: 3120, position: new THREE.Vector3(-170, 0, -40) },
  { id: "W-02", name: "CX-2", type: "directional", td: 3480, position: new THREE.Vector3(-10, 0, 80) },
  { id: "W-03", name: "CX-3", type: "horizontal", td: 3860, position: new THREE.Vector3(140, 0, -60) },
];

const COST_BANDS: CostBand[] = [
  { from: 0, to: 600, rate: 2600 },
  { from: 600, to: 1500, rate: 3200 },
  { from: 1500, to: 2500, rate: 3900 },
  { from: 2500, to: 3200, rate: 4600 },
  { from: 3200, to: 4200, rate: 5400 },
];

const TYPE_FACTOR: Record<WellType, number> = {
  vertical: 1,
  directional: 1.06,
  horizontal: 1.15,
};

const FIXED_COST = 370; // 钻前 + 搬安 + 设计（万元）
const STIM_COST: Record<WellType, number> = { vertical: 60, directional: 80, horizontal: 420 };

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
let downX = 0;
let downY = 0;

function rateAt(depth: number): number {
  const band = COST_BANDS.find((item) => depth >= item.from && depth < item.to);
  return band ? band.rate : 5400;
}

/** TODO 1：按 20 m 步长积分，返回累计投资点 */
function computeCost(well: WellDef): { total: number; perMeter: number; points: { depth: number; cost: number }[] } {
  // 提示：每步 cost += meters * rateAt(mid) * TYPE_FACTOR[well.type] / 10000
  // 提示：曲线起点补上 FIXED_COST，终点再加 STIM_COST[well.type]
  void well;
  return { total: 0, perMeter: 0, points: [] };
}

/** TODO 2：ECharts 配置 */
function buildOption(points: { depth: number; cost: number }[]): echarts.EChartsOption {
  void points;
  return {};
}

function updateChart(): void {
  // TODO 1 + 2 + 3：算成本、写指标、渲染图表
  // 提示：const result = computeCost(selectedWell.value)
  // 提示：totalCost.value / perMeter.value = ...
  // 提示：chart?.setOption(buildOption(result.points), true)
}

function selectWell(id: string): void {
  selectedId.value = id;

  wellMeshes.forEach((mesh, wellId) => {
    const material = mesh.material as THREE.MeshStandardMaterial;
    const active = wellId === id;
    material.color.copy(active ? new THREE.Color("#E0532F") : baseColors.get(wellId) ?? new THREE.Color("#8FA6B2"));
    material.emissive.set(active ? "#E0532F" : "#000000");
    material.emissiveIntensity = active ? 0.35 : 0;
  });

  updateChart();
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
}

function onPointerUp(event: PointerEvent): void {
  if (Math.hypot(event.clientX - downX, event.clientY - downY) > 6) return;
  const id = hitTest(event);
  if (id) selectWell(id);
}

function createWell(well: WellDef): THREE.Mesh {
  const base = new THREE.Color("#8FA6B2");
  baseColors.set(well.id, base.clone());
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 7, 50, 16),
    new THREE.MeshStandardMaterial({ color: base, roughness: 0.5, metalness: 0.12 }),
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
  controls?.dispose();
  renderer?.domElement.removeEventListener("pointerdown", onPointerDown);
  renderer?.domElement.removeEventListener("pointerup", onPointerUp);
  // TODO 4：chart?.dispose()
  chart?.dispose();
  chart = null;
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
    chart.setOption({
      title: {
        text: "完成 TODO 后显示曲线",
        left: "center",
        top: "middle",
        textStyle: { fontSize: 11, color: "#93a4ae", fontWeight: "normal" },
      },
    });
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
