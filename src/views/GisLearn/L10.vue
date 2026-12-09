<!-- prettier-ignore -->
/**
 * L10 · 三维拾取与图表联动（已实现）
 *
 * ============ 这一课到底在干什么（人话版） ============
 *
 * 画面里有两块完全不同的技术：
 *   左边：Three.js 画出来的三维井位；
 *   右边：ECharts 画出来的二维图表。
 *
 * 它们本来互不认识。这一课要解决的是：
 *
 *   「点三维里的某口井 → 图表和表格跟着变；
 *     点表格某一行 → 三维里的井跟着亮。」
 *
 * 这不是业务功能，而是一个很通用的前端技术：
 * **多个视图共享同一份状态（selectedId），通过 id 做联动。**
 *
 * 学会之后，你可以把它套到任何场景：
 *   三维设备 + 参数曲线、地图点位 + 统计图、模型 + 属性面板……
 *
 * ============ 三个技术点 ============
 *
 * 1) 射线拾取（Raycaster）
 *    鼠标点击是二维屏幕坐标，Three 的世界是三维的。
 *    先把屏幕坐标转成 NDC（-1 ~ 1），再用 Raycaster 发一条射线，
 *    看它穿过了哪些物体。
 *
 * 2) 点击 vs 拖拽
 *    拖拽旋转时也会触发 click。所以要记录 pointerdown 的位置，
 *    移动距离超过阈值就当拖拽，不触发选中。
 *
 * 3) 跨视图状态同步
 *    三维高亮、表格行、图表选中点，全部只认一个 selectedId。
 *    谁被点击，就改 selectedId，然后各自刷新自己的显示。
 *
 * ============ 已给出 / 本课实现 ============
 *
 * 已给出：
 *   - Three 场景、井位符号、地面网格
 *   - 射线拾取、拖拽防误触、选中高亮 applyHighlight()
 *   - KPI、表格、ECharts 容器、图表刷新入口 refreshChart()
 *
 * 核心 1：buildCompareOption
 *   把井位数据变成 ECharts 散点图：x = 井深，y = 日产。
 *
 * 核心 2：selectStation
 *   点击后同时调用 applyHighlight() 和 refreshChart()。
 *
 * ============ 验收标准 ============
 *
 * - 点三维井位 / 表格行 / 按钮，三处选中状态一致；
 * - 散点图上当前选中的点更大、有描边；
 * - 拖拽旋转不会误选中；
 * - 切换选中时，三维只有一处高亮；
 * - 卸载页面无 raf / 监听 / 显存残留。
 */
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-side">
      <header class="lesson-card-head">
        <h1>L10 · 三维拾取与图表联动</h1>
        <span>Raycaster · ECharts · 同一份 selectedId</span>
      </header>

      <div class="lesson-metrics">
        <div>
          <span>井深</span>
          <strong
            >{{ formatNumber(selectedStation.td) }}<small>m</small></strong
          >
        </div>
        <div>
          <span>日产</span>
          <strong
            >{{ formatDecimal(selectedStation.output)
            }}<small>吨/日</small></strong
          >
        </div>
        <div>
          <span>单位井深产量</span>
          <strong
            >{{ formatDecimal(unitOutput, 2) }}<small>吨/日/千米</small></strong
          >
        </div>
      </div>

      <!-- 按钮、三维井位、表格行，三者共用 selectedId -->
      <div class="l10-buttons">
        <button
          v-for="item in STATIONS"
          :key="item.id"
          class="lesson-btn"
          :class="{ 'is-active': item.id === selectedId }"
          @click="selectStation(item.id)"
        >
          {{ item.name }}
        </button>
      </div>

      <!-- 散点图：x=井深，y=日产；具体内容由 TODO 1 决定 -->
      <div ref="chartRef" class="lesson-chart l10-chart"></div>

      <div class="l10-table-wrap">
        <table class="l10-table">
          <thead>
            <tr>
              <th>井名</th>
              <th>井型</th>
              <th>井深</th>
              <th>日产</th>
              <th>单位井深产量</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in STATIONS"
              :key="item.id"
              :class="{ 'is-active': item.id === selectedId }"
              @click="selectStation(item.id)"
            >
              <td>{{ item.name }}</td>
              <td>{{ wellTypeText(item.wellType) }}</td>
              <td>{{ formatNumber(item.td) }}</td>
              <td>{{ formatDecimal(item.output) }}</td>
              <td>{{ formatDecimal(unitOutputOf(item), 2) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <ul class="lesson-tasks">
        <li>buildCompareOption：散点 + 选中描边</li>
        <li>selectStation：三维 + 图表联动</li>
        <li>观察：拖拽旋转不应误选中</li>
        <li>观察：三维、表格、图表是否只认一个 selectedId</li>
      </ul>
    </aside>

    <div class="lesson-tip">单击三维井位或表格行切换 · 拖拽旋转 · 滚轮缩放</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as echarts from "echarts";
import { formatDecimal, formatNumber } from "./shared/format";

/** 本地场景原点：所有井位都换算成「相对这个经纬度的米」 */
const CENTER = { lon: 105.42, lat: 30.18 };
/** 拖动超过这个像素就不算点击，避免旋转时误选中 */
const CLICK_TOLERANCE = 5;

type WellType = "vertical" | "directional" | "horizontal";

interface WellStation {
  id: string;
  name: string;
  wellType: WellType;
  /** 完钻井深（m） */
  td: number;
  /** 日产（吨/日，演示数据） */
  output: number;
  /** 井口经纬度（WGS84 示意坐标） */
  lon: number;
  lat: number;
}

/** 4 口演示井：只用于技术演示，不代表真实产量 */
const STATIONS: WellStation[] = [
  {
    id: "CX-1",
    name: "CX-1",
    wellType: "vertical",
    td: 3120,
    output: 8.5,
    lon: 105.406,
    lat: 30.192,
  },
  {
    id: "CX-2",
    name: "CX-2",
    wellType: "directional",
    td: 3480,
    output: 12.4,
    lon: 105.437,
    lat: 30.171,
  },
  {
    id: "CX-3",
    name: "CX-3",
    wellType: "horizontal",
    td: 3860,
    output: 21.8,
    lon: 105.421,
    lat: 30.158,
  },
  {
    id: "CX-4",
    name: "CX-4",
    wellType: "vertical",
    td: 2680,
    output: 6.2,
    lon: 105.392,
    lat: 30.176,
  },
];

const hostRef = ref<HTMLDivElement>();
const chartRef = ref<HTMLDivElement>();
const selectedId = ref(STATIONS[0].id);

const selectedStation = computed(
  () => STATIONS.find((item) => item.id === selectedId.value) ?? STATIONS[0],
);

/** 单位井深产量：吨/日 ÷ 千米，用来把不同井深的井放在同一把尺子上 */
const unitOutput = computed(
  () => selectedStation.value.output / (selectedStation.value.td / 1000),
);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let resizeObserver: ResizeObserver | null = null;
let chartObserver: ResizeObserver | null = null;
let rafId = 0;
let chart: echarts.ECharts | null = null;

/** 每口井的三维组：用于整体高亮 / 缩放 */
const wellGroups = new Map<string, THREE.Group>();
/** 参与射线拾取的对象（柱体 + 地面圆环） */
const pickTargets: THREE.Object3D[] = [];

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

/** 按下时的屏幕坐标，用来区分「点击」和「拖拽」 */
let downX = 0;
let downY = 0;

/** 井型 → 颜色：让三维和散点有一致的视觉语言 */
const WELL_COLORS: Record<WellType, string> = {
  vertical: "#4e79a7",
  directional: "#f28e2b",
  horizontal: "#59a14f",
};

function wellTypeText(type: WellType): string {
  if (type === "vertical") return "直井";
  if (type === "directional") return "定向井";
  return "水平井";
}

/** 单口井的单位井深产量，表格里逐行使用 */
function unitOutputOf(item: WellStation): number {
  return item.output / (item.td / 1000);
}

/** 经纬度 → 本地米制坐标（东为 +x，北为 -z） */
function toLocal(lon: number, lat: number): THREE.Vector3 {
  const x =
    (lon - CENTER.lon) * 111320 * Math.cos((CENTER.lat * Math.PI) / 180);
  const z = -(lat - CENTER.lat) * 110540;
  return new THREE.Vector3(x, 0, z);
}

/**
 * 建一个井位符号：
 *   - 柱体代表井架，高度固定，不随产量变化（避免误导）；
 *   - 地面圆环代表井口；
 *   - userData.stationId 是拾取后找回井的钥匙。
 */
function buildWellSymbol(station: WellStation): THREE.Group | null {
  if (!scene) return null;

  const color = new THREE.Color(WELL_COLORS[station.wellType]);
  const group = new THREE.Group();
  group.position.copy(toLocal(station.lon, station.lat));
  group.userData.stationId = station.id;

  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.5,
    metalness: 0.1,
    emissive: new THREE.Color(0x000000),
  });

  const derrick = new THREE.Mesh(
    new THREE.CylinderGeometry(20, 28, 170, 8),
    material,
  );
  derrick.position.y = 85;
  derrick.userData.stationId = station.id;
  group.add(derrick);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(38, 48, 32),
    material.clone() as THREE.MeshStandardMaterial,
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 2;
  ring.userData.stationId = station.id;
  group.add(ring);

  scene.add(group);
  wellGroups.set(station.id, group);
  pickTargets.push(derrick, ring);

  return group;
}

function buildScene(): void {
  if (!scene) return;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5b6b75, 1.05));
  const key = new THREE.DirectionalLight(0xfff3e2, 1.6);
  key.position.set(1600, 2600, 1800);
  scene.add(key);

  // 4 口井的平面跨度约 4.5 km，网格要能盖住全部井位
  const grid = new THREE.GridHelper(6000, 60, 0xa8bcc7, 0xdae5ea);
  grid.position.y = -2;
  scene.add(grid);

  STATIONS.forEach((station) => buildWellSymbol(station));
}

/** 选中态：当前井高亮 + 放大，其他井复位 */
function applyHighlight(): void {
  wellGroups.forEach((group, id) => {
    const active = id === selectedId.value;

    group.traverse((child) => {
      const mesh = child as THREE.Mesh;
      const materials = Array.isArray(mesh.material)
        ? mesh.material
        : mesh.material
          ? [mesh.material]
          : [];

      materials.forEach((material) => {
        if (material instanceof THREE.MeshStandardMaterial) {
          material.emissive.setHex(active ? 0x2f8f78 : 0x000000);
          material.emissiveIntensity = active ? 0.9 : 0;
        }
      });
    });

    group.scale.setScalar(active ? 1.2 : 1);
  });
}

/** 把当前选中状态重新塞给 ECharts；notMerge=true 表示完全替换旧配置 */
function refreshChart(): void {
  chart?.setOption(buildCompareOption(STATIONS, selectedId.value), true);
}

/**
 * =====================================================================
 * 核心 1：生成 ECharts 散点图配置
 * =====================================================================
 *
 * 输入：
 *   stations    —— 井位数据
 *   selectedId  —— 当前选中的井 id
 *
 * 目标：
 *   x 轴 = 井深（m），y 轴 = 日产（吨/日）。
 *   每口井一个点，当前选中的点明显更大、有描边。
 *
 * 建议步骤：
 *
 *   1. 把每口井映射成散点数据：
 *
 *        const data = stations.map((item) => ({
 *          name: item.name,
 *          value: [item.td, item.output],
 *          itemStyle: {
 *            color: WELL_COLORS[item.wellType],
 *            borderColor: item.id === selectedId ? "#17262e" : "#ffffff",
 *            borderWidth: item.id === selectedId ? 3 : 1,
 *          },
 *        }));
 *
 *   2. 写一个 series：
 *
 *        {
 *          type: "scatter",
 *          data,
 *          symbolSize: (value, params) => {
 *            // 提示：params.data.name 或 params.dataIndex 都能拿到当前点
 *            // 选中点给 18，其他点给 11
 *          },
 *          label: {
 *            show: true,
 *            formatter: (params) => params.name,
 *            position: "right",
 *            fontSize: 10,
 *          },
 *          emphasis: { scale: 1.4 },
 *        }
 *
 *   3. tooltip 至少显示：井名、井型、井深、日产、单位井深产量。
 *      提示：formatter 的 params.data 里可以塞额外字段，或者用 name 回查 stations。
 *
 *   4. 坐标轴已经给了；不需要再改坐标轴。
 *
 * 常见坑：
 *   - 不要把井深和日产放到同一个轴上，单位不同；
 *   - 选中点的样式要写在 itemStyle 里，不要只靠 series 的全局 itemStyle；
 *   - setOption 的第二个参数用 true（notMerge），否则切换选中时旧点会残留。
 *
 * 验收：
 *   - 4 个点分别落在 4 口井上；
 *   - 选中点更大、有深色描边；
 *   - 鼠标悬停能看到完整 Tooltip。
 * =====================================================================
 */
function buildCompareOption(
  stations: WellStation[],
  selectedId: string,
): echarts.EChartsOption {
  // 坐标轴和散点系列已给出；可以按需继续调整样式。
  const selected = stations.find((item) => item.id === selectedId);

  const data = stations.map((item) => ({
    id: item.id,
    name: item.name,
    value: [item.td, item.output],
    itemStyle: {
      color: WELL_COLORS[item.wellType],
      borderColor: item.id === selectedId ? "#17262e" : "#ffffff",
      borderWidth: item.id === selectedId ? 3 : 1,
    },
  }));

  return {
    title: {
      text: "井深 × 日产",
      subtext: selected ? `当前：${selected.name}` : "当前：未选择",
      left: 4,
      top: 0,
      textStyle: { fontSize: 12, color: "#24343d" },
      subtextStyle: { fontSize: 10, color: "#8a9ca7" },
    },
    grid: { left: 46, right: 16, top: 42, bottom: 30 },
    tooltip: {
      trigger: "item",
      formatter: (params) => {
        // trigger: "item" 时通常给单个对象，但 ECharts 的类型允许数组，
        // 所以先收窄成单个 item，再取 data.id。
        const item = Array.isArray(params) ? params[0] : params;
        const id = (item?.data as { id?: string } | undefined)?.id;
        const station =
          stations.find((stationItem) => stationItem.id === id) ??
          stations.find((stationItem) => stationItem.name === item?.name);

        if (!station) return item?.name ?? "";

        return [
          `井名：${station.name}`,
          `井型：${wellTypeText(station.wellType)}`,
          `井深：${formatNumber(station.td)} m`,
          `日产：${formatDecimal(station.output)} 吨/日`,
          `单位井深产量：${formatDecimal(unitOutputOf(station), 2)} 吨/日/千米`,
        ].join("<br/>");
      },
    },
    xAxis: {
      type: "value",
      name: "井深 (m)",
      nameTextStyle: { fontSize: 9, color: "#8a9ca7" },
      axisLabel: { fontSize: 9, color: "#7d909b" },
      splitLine: { lineStyle: { color: "#edf2f5" } },
    },
    yAxis: {
      type: "value",
      name: "日产 (吨/日)",
      nameTextStyle: { fontSize: 9, color: "#8a9ca7" },
      axisLabel: { fontSize: 9, color: "#7d909b" },
      splitLine: { lineStyle: { color: "#edf2f5" } },
    },
    series: [
      {
        type: "scatter",
        data,
        symbolSize: (value, params) => {
          // 用 id 判断选中，不要用 name（名称可能重复或被改写）
          const id = (params?.data as { id?: string } | undefined)?.id;
          return id === selectedId ? 18 : 11;
        },
        label: {
          show: true,
          formatter: (params) => params.name,
          position: "right",
          fontSize: 10,
        },
        emphasis: { scale: 1.4 },
      },
    ],
  };
}

/**
 * =====================================================================
 * 核心 2：选中一口井
 * =====================================================================
 *
 * 这个函数是「三维 / KPI / 表格 / 散点」的联动入口：
 *   1. 先改 selectedId；
 *   2. 调用 applyHighlight() —— 让当前井亮起来、其他井复位；
 *   3. 调用 refreshChart()  —— 把新的 selectedId 传给 ECharts。
 *
 * 注意：
 *   - 不要在这里重新建井位，结果已经在 wellGroups 里；
 *   - 不要手动操作 DOM 改表格，Vue 的 computed 会自动更新；
 *   - 三维、表格、图表都只认 selectedId，不要再造第二份选中状态。
 *
 * 验收：
 *   点任意按钮 / 三维井位 / 表格行，三维、KPI、表格、散点四处同时变化。
 * =====================================================================
 */
function selectStation(id: string): void {
  selectedId.value = id;
  applyHighlight();
  refreshChart();
}

/** 点击拾取：只在「按下和抬起位置几乎没动」时才算点击 */
function onClick(event: MouseEvent): void {
  if (!renderer || !camera) return;

  const moved = Math.hypot(event.clientX - downX, event.clientY - downY);
  if (moved > CLICK_TOLERANCE) return;

  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(pickTargets, false)[0];
  if (!hit) return;

  const id = hit.object.userData.stationId as string | undefined;
  if (id) selectStation(id);
}

function onPointerDown(event: PointerEvent): void {
  downX = event.clientX;
  downY = event.clientY;
}

function animate(): void {
  rafId = requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;
  controls?.update();
  renderer.render(scene, camera);
}

function dispose(): void {
  cancelAnimationFrame(rafId);
  resizeObserver?.disconnect();
  chartObserver?.disconnect();
  controls?.dispose();

  renderer?.domElement.removeEventListener("pointerdown", onPointerDown);
  renderer?.domElement.removeEventListener("click", onClick);

  scene?.traverse((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material as
      | THREE.Material
      | THREE.Material[]
      | undefined;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });

  chart?.dispose();
  chart = null;
  renderer?.dispose();
  renderer?.domElement.remove();

  wellGroups.clear();
  pickTargets.length = 0;
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
  resizeObserver = null;
  chartObserver = null;
}

onMounted(() => {
  const host = hostRef.value;
  const chartHost = chartRef.value;
  if (!host || !chartHost) return;

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
  host.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color("#e9f1f4");

  camera = new THREE.PerspectiveCamera(
    50,
    (host.clientWidth || 1) / (host.clientHeight || 1),
    1,
    30000,
  );
  // 退远一点、抬高一点，让 4 口井都落在画面里；右侧面板会遮住一部分，
  // 所以目标点稍微向北偏，把井群整体往左让。
  camera.position.set(0, 3000, 6600);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, -200, 200);
  controls.enableDamping = true;
  controls.update();

  buildScene();

  chart = echarts.init(chartHost);
  applyHighlight();
  refreshChart();

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("click", onClick);

  resizeObserver = new ResizeObserver(() => {
    if (!camera || !renderer) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  });
  resizeObserver.observe(host);

  chartObserver = new ResizeObserver(() => chart?.resize());
  chartObserver.observe(chartHost);

  animate();
});

onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

<style scoped lang="scss">
.l10-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.l10-chart {
  height: 210px;
}

.l10-table-wrap {
  overflow-x: auto;
}

.l10-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 10px;

  th,
  td {
    padding: 6px 5px;
    border-bottom: 1px solid #edf2f5;
    text-align: right;
    white-space: nowrap;
  }

  th:first-child,
  td:first-child,
  th:nth-child(2),
  td:nth-child(2) {
    text-align: left;
  }

  th {
    color: #7d909b;
    font-weight: 600;
    background: #f8fbfc;
  }

  tbody tr {
    cursor: pointer;

    &:hover {
      background: #f6fafb;
    }

    &.is-active {
      background: #eef8f4;
      font-weight: 600;
    }
  }
}
</style>

