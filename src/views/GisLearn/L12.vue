<!-- prettier-ignore -->
/**
 * L12 · 井身结构与完井段（已实现）
 *
 * ============ 这一课到底在干什么（人话版） ============
 *
 * 前面 L03 画的是一根「井眼」；但真实井不是一根光溜溜的管子，
 * 而是像俄罗斯套娃一样，一层套管套一层套管：
 *
 *   导管 → 表层套管 → 技术套管 → 生产套管
 *
 * 完井之后还要射孔（把套管打穿，让油气进来），
 * 需要增产时再做压裂（把地层压出裂缝）。
 *
 * 技术上关心的是：
 *   「一条测斜轨迹，怎么变成一层层同轴套管和完井标记？」
 *
 * 所以本课把「井轨迹 + 套管 + 射孔/压裂」叠在一起：
 *   - 三维：看得见每一层套管和完井段；
 *   - 表格：看得见每一段的起止测深和长度；
 *   - 联动：点表格行，三维里对应段高亮。
 *
 * ============ 已给出 / 本课实现 ============
 *
 * 已给出：
 *   - 测斜数据、井轨迹、井眼圆管
 *   - 套管 / 射孔 / 压裂的演示数据
 *   - 显隐开关、井段表、选中高亮、场景生命周期
 *   - sliceTrajectoryByMd()：按测深截取轨迹点
 *
 * 核心 1：buildCasingMeshes
 *   为每层套管截取对应轨迹，沿轨迹扫出圆管。
 *
 * 核心 2：buildCompletionMeshes
 *   为射孔/压裂段在轨迹上放标记球。
 *
 * ============ 验收标准 ============
 *
 * - 四层套管同轴显示，长度与 fromMd/toMd 一致；
 * - 射孔段是红色小标记，压裂段是蓝色大标记；
 * - 表格里的井段与长度和数据一致；
 * - 点表格行，三维里对应段高亮，其他段复位；
 * - 两个开关能分别隐藏套管 / 完井段；
 * - 卸载页面无 raf / 监听 / 显存残留。
 */
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-side">
      <header class="lesson-card-head">
        <h1>L12 · 井身结构与完井段</h1>
        <span>套管 · 固井 · 射孔 · 压裂</span>
      </header>

      <div class="lesson-metrics">
        <div>
          <span>完钻井深</span>
          <strong>{{ formatNumber(TOTAL_MD) }}<small>m</small></strong>
        </div>
        <div>
          <span>套管层数</span>
          <strong>{{ CASINGS.length }}<small>层</small></strong>
        </div>
        <div>
          <span>完井段</span>
          <strong>{{ COMPLETIONS.length }}<small>段</small></strong>
        </div>
      </div>

      <label class="lesson-toggle">
        <input v-model="showCasing" type="checkbox" />
        <span>显示套管 / 固井</span>
      </label>
      <label class="lesson-toggle">
        <input v-model="showCompletion" type="checkbox" />
        <span>显示射孔 / 压裂</span>
      </label>

      <div class="l12-table-wrap">
        <table class="l12-table">
          <thead>
            <tr>
              <th>类型</th>
              <th>名称</th>
              <th>井段 (m)</th>
              <th>长度</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in segmentRows"
              :key="row.id"
              :class="{ 'is-active': row.id === selectedSegmentId }"
              @click="selectSegment(row.id)"
            >
              <td>{{ kindText(row.kind) }}</td>
              <td>{{ row.name }}</td>
              <td>{{ row.fromMd }}–{{ row.toMd }}</td>
              <td>{{ row.toMd - row.fromMd }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <ul class="lesson-tasks">
        <li>buildCasingMeshes：分段圆管</li>
        <li>buildCompletionMeshes：射孔/压裂标记</li>
        <li>观察：套管半径逐层变小</li>
        <li>观察：射孔段和压裂段的标记差异</li>
      </ul>

      <p class="l12-hint">
        本课只关心「结构怎么画出来、怎么选中」，不计算费用；
        井深、井段都来自上面的演示测斜数据。
      </p>
    </aside>

    <div class="lesson-tip">单击表格行选中井段 · 拖拽旋转 · 滚轮缩放</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildTrajectory, type SurveyPoint } from "./shared/trajectory";
import { formatNumber } from "./shared/format";

/** 测斜数据：前段垂直，后段造斜到 45° */
const SURVEY: SurveyPoint[] = [
  { md: 0, inc: 0, azi: 30 },
  { md: 600, inc: 0, azi: 30 },
  { md: 1400, inc: 0, azi: 30 },
  { md: 1900, inc: 45, azi: 30 },
  { md: 2250, inc: 45, azi: 30 },
  { md: 2600, inc: 45, azi: 30 },
];

const TOTAL_MD = SURVEY[SURVEY.length - 1].md;

/** 井段类型：套管 / 射孔 / 压裂 */
type SegmentKind = "casing" | "perforation" | "fracture";

interface CasingDef {
  id: string;
  name: string;
  fromMd: number;
  toMd: number;
  /** 显示半径（m）；真实套管直径只有几百毫米，这里放大便于观察 */
  radius: number;
  color: string;
}

/**
 * 四层套管（演示数据）
 *
 * 真实井身结构里，套管是逐层下入的，越深越细：
 *   导管 → 表层 → 技术 → 生产。
 * 这里所有套管都从井口 0 m 开始，方便观察「套娃」关系。
 */
const CASINGS: CasingDef[] = [
  {
    id: "c-conductor",
    name: "导管",
    fromMd: 0,
    toMd: 120,
    radius: 52,
    color: "#9aa7b1",
  },
  {
    id: "c-surface",
    name: "表层套管",
    fromMd: 0,
    toMd: 900,
    radius: 40,
    color: "#7f8c8d",
  },
  {
    id: "c-technical",
    name: "技术套管",
    fromMd: 0,
    toMd: 2100,
    radius: 28,
    color: "#5d6d7e",
  },
  {
    id: "c-production",
    name: "生产套管",
    fromMd: 0,
    toMd: 2600,
    radius: 18,
    color: "#e0b45c",
  },
];

interface CompletionDef {
  id: string;
  name: string;
  kind: "perforation" | "fracture";
  fromMd: number;
  toMd: number;
  color: string;
}

/** 完井段：射孔段短、标记小；压裂段更短但标记大 */
const COMPLETIONS: CompletionDef[] = [
  {
    id: "p-1",
    name: "射孔段 1",
    kind: "perforation",
    fromMd: 2260,
    toMd: 2340,
    color: "#e15759",
  },
  {
    id: "p-2",
    name: "射孔段 2",
    kind: "perforation",
    fromMd: 2400,
    toMd: 2460,
    color: "#e15759",
  },
  {
    id: "f-1",
    name: "压裂段 1",
    kind: "fracture",
    fromMd: 2500,
    toMd: 2540,
    color: "#4e79a7",
  },
  {
    id: "f-2",
    name: "压裂段 2",
    kind: "fracture",
    fromMd: 2560,
    toMd: 2600,
    color: "#4e79a7",
  },
];

const hostRef = ref<HTMLDivElement>();
const selectedSegmentId = ref<string | null>(null);
const showCasing = ref(true);
const showCompletion = ref(true);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let resizeObserver: ResizeObserver | null = null;
let rafId = 0;

let casingGroup: THREE.Group | null = null;
let completionGroup: THREE.Group | null = null;

/** 轨迹点只算一次，套管、完井段、井眼都共用 */
let trajectoryPoints: THREE.Vector3[] = [];

/**
 * 井段表的行：套管 + 完井段合并
 *
 * 只保留结构信息：类型、名称、起止测深。
 */
const segmentRows = computed(() => {
  const casingRows = CASINGS.map((item) => ({
    id: item.id,
    name: item.name,
    kind: "casing" as SegmentKind,
    fromMd: item.fromMd,
    toMd: item.toMd,
  }));

  const completionRows = COMPLETIONS.map((item) => ({
    id: item.id,
    name: item.name,
    kind: item.kind as SegmentKind,
    fromMd: item.fromMd,
    toMd: item.toMd,
  }));

  return [...casingRows, ...completionRows];
});

function kindText(kind: SegmentKind): string {
  if (kind === "casing") return "套管";
  if (kind === "perforation") return "射孔";
  return "压裂";
}

/**
 * 已给出：按测深截取轨迹点
 *
 * buildTrajectory 每 20 m 一个点，points[i] 对应测深 i * 20。
 * 这里用 floor/ceil 把起止点包进来，保证首尾不丢。
 */
function sliceTrajectoryByMd(
  points: THREE.Vector3[],
  fromMd: number,
  toMd: number,
): THREE.Vector3[] {
  const step = 20;
  const from = Math.max(0, Math.floor(fromMd / step));
  const to = Math.min(points.length - 1, Math.ceil(toMd / step));
  return points.slice(from, to + 1);
}

/** 已给出：井眼（细管），作为所有套管的中心线参考 */
function buildWellbore(): void {
  if (!scene || trajectoryPoints.length < 2) return;

  const curve = new THREE.CatmullRomCurve3(trajectoryPoints);
  const geometry = new THREE.TubeGeometry(curve, 320, 6, 12, false);
  const material = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    roughness: 0.35,
    metalness: 0.2,
  });

  scene.add(new THREE.Mesh(geometry, material));
}

/**
 * =====================================================================
 * 核心 1：为每层套管生成圆管
 * =====================================================================
 *
 * 已给出：
 *   - trajectoryPoints：整口井的轨迹点（Vector3，每 20 m 一个）
 *   - sliceTrajectoryByMd(points, from, to)：截取某一段轨迹
 *   - casingGroup：专门装套管的 Group
 *
 * 你要做：
 *   遍历 CASINGS，为每一层套管：
 *
 *   1. 截取轨迹：
 *        const segment = sliceTrajectoryByMd(
 *          trajectoryPoints, casing.fromMd, casing.toMd,
 *        );
 *        if (segment.length < 2) continue;
 *
 *   2. 把折线变成平滑曲线：
 *        const curve = new THREE.CatmullRomCurve3(segment);
 *
 *   3. 沿曲线扫出圆管：
 *        const geometry = new THREE.TubeGeometry(
 *          curve,
 *          Math.max(12, segment.length * 2), // 沿井眼方向的细分
 *          casing.radius,                    // 半径
 *          16,                               // 截面圆边数
 *          false,                            // 不闭合
 *        );
 *
 *   4. 每个套管单独 new 一个材质（不要共用！）：
 *        const material = new THREE.MeshStandardMaterial({
 *          color: casing.color,
 *          transparent: true,
 *          opacity: 0.4,
 *          roughness: 0.5,
 *          side: THREE.DoubleSide,
 *          depthWrite: false,
 *        });
 *
 *   5. 建 Mesh、写 userData、加进 Group：
 *        const mesh = new THREE.Mesh(geometry, material);
 *        mesh.userData.segmentId = casing.id; // 选中联动要用
 *        casingGroup?.add(mesh);
 *
 * 为什么材质要单独 new？
 *   如果你把同一份材质给四层套管，选中一层时改 emissive，
 *   四层会一起亮。每个段一份材质，才能只亮当前段。
 *
 * 常见坑：
 *   - segment 少于 2 个点时 CatmullRomCurve3 会报错，必须 continue；
 *   - 半径是米，不是像素；本课把真实套管放大了，便于观察；
 *   - 透明套管叠加时，depthWrite: false 可以减少「谁挡谁」的闪烁；
 *   - 重复调用本函数前，先清空 casingGroup（见 rebuild 注释）。
 *
 * 验收：
 *   - 四层套管都从井口开始，越深越细；
 *   - 生产套管延伸到 2600 m；
 *   - 点表格里的「生产套管」，只有它高亮。
 * =====================================================================
 */
function buildCasingMeshes(): void {
  if (!casingGroup) return;

  // 先释放旧内容，避免重复调用时叠出两层、也避免显存泄漏
  clearGroup(casingGroup);

  for (let i = 0; i < CASINGS.length; i++) {
    const casing = CASINGS[i];
    // 截取轨迹点
    const segment = sliceTrajectoryByMd(
      trajectoryPoints,
      casing.fromMd,
      casing.toMd,
    );
    if (segment.length < 2) continue;
    // 把折线变成平滑曲线
    const curve = new THREE.CatmullRomCurve3(segment);
    // 沿曲线扫出圆管
    const geometry = new THREE.TubeGeometry(
      curve,
      Math.max(12, segment.length * 2), // 沿井眼方向的细分
      casing.radius, // 半径
      16, // 截面圆边数
      false, // 不闭合
    );
    // 每个套管单独 new 一个材质（不要共用！）
    const material = new THREE.MeshStandardMaterial({
      color: casing.color,
      transparent: true,
      opacity: 0.4,
      roughness: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    // 建 Mesh、写 userData、加进 Group
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.segmentId = casing.id; // 选中联动要用
    casingGroup?.add(mesh);
  }
}

/**
 * =====================================================================
 * 核心 2：为射孔 / 压裂段生成标记
 * =====================================================================
 *
 * 已给出：
 *   - completionGroup：专门装完井标记的 Group
 *   - sliceTrajectoryByMd()：截取某一段轨迹
 *
 * 你要做：
 *   遍历 COMPLETIONS，为每一段：
 *
 *   1. 截取轨迹点；
 *   2. 在轨迹点上放球体标记：
 *        - 射孔（perforation）：半径小一点，例如 10；
 *        - 压裂（fracture）：半径大一点，例如 20。
 *   3. 为了少建几何体，可以每种类型共用一个 SphereGeometry，
 *      但材质仍然每个段 new 一份（选中时要单独高亮）。
 *   4. 每 2~3 个采样点放一个球即可，不用每个点都放，否则太密。
 *   5. 写 userData.segmentId，再加进 completionGroup。
 *
 * 提示：
 *   const radius = item.kind === "fracture" ? 20 : 10;
 *   const geometry = new THREE.SphereGeometry(radius, 12, 12);
 *   // 注意：如果 geometry 共用，不要在每个循环里 dispose 它
 *
 * 常见坑：
 *   - 球体是实心的，会挡住井眼；可以稍微偏移，或用半透明材质；
 *   - 射孔段有 80 m，如果每个点都放球会变成一条粗链，
 *     建议每隔 2~3 个点放一个；
 *   - 材质共用会导致「选中一段，所有段一起亮」，所以材质要按段 new。
 *
 * 验收：
 *   - 2260–2340 和 2400–2460 两段出现红色射孔标记；
 *   - 2500–2540 和 2560–2600 两段出现蓝色压裂标记；
 *   - 点表格行，只有对应标记高亮。
 * =====================================================================
 */
function buildCompletionMeshes(): void {
  if (!completionGroup) return;

  clearGroup(completionGroup);

  // 同一种完井类型共用一个球体几何；材质按「段」创建，
  // 这样选中一段时，这段的所有球一起高亮，其他段不受影响。
  const geometries: Record<"perforation" | "fracture", THREE.SphereGeometry> = {
    perforation: new THREE.SphereGeometry(10, 12, 12),
    fracture: new THREE.SphereGeometry(20, 12, 12),
  };

  for (let i = 0; i < COMPLETIONS.length; i += 1) {
    const completion = COMPLETIONS[i];
    const segment = sliceTrajectoryByMd(
      trajectoryPoints,
      completion.fromMd,
      completion.toMd,
    );
    if (segment.length < 2) continue;

    const material = new THREE.MeshStandardMaterial({
      color: completion.color,
      transparent: true,
      opacity: 0.4,
      roughness: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const geometry = geometries[completion.kind];

    segment.forEach((point) => {
      const mesh = new THREE.Mesh(geometry, material);
      // 位置放在 mesh 上，几何体就能被同一段的所有球复用
      mesh.position.copy(point);
      mesh.userData.segmentId = completion.id; // 选中联动要用
      completionGroup?.add(mesh);
    });
  }
}

/**
 * 已给出：清空 Group，并释放旧几何 / 材质
 *
 * Group.clear() 只把子对象从场景树里摘掉，不会释放显存；
 * 重建套管 / 标记前先走这个函数，避免旧资源一直占着 GPU。
 */
function clearGroup(group: THREE.Group | null): void {
  group?.traverse((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material as
      | THREE.Material
      | THREE.Material[]
      | undefined;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });
  group?.clear();
}

/** 已给出：点表格行后，让对应井段高亮 */
function selectSegment(id: string | null): void {
  selectedSegmentId.value = id;

  [casingGroup, completionGroup].forEach((group) => {
    group?.traverse((child) => {
      const mesh = child as THREE.Mesh;
      const material = mesh.material;

      if (material instanceof THREE.MeshStandardMaterial) {
        const active = mesh.userData.segmentId === id;
        material.emissive.setHex(active ? 0x2f8f78 : 0x000000);
        material.emissiveIntensity = active ? 0.8 : 0;
      }
    });
  });
}

/** 已给出：显隐开关 */
watch([showCasing, showCompletion], () => {
  if (casingGroup) casingGroup.visible = showCasing.value;
  if (completionGroup) completionGroup.visible = showCompletion.value;
});

function animate(): void {
  rafId = requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;
  controls?.update();
  renderer.render(scene, camera);
}

function dispose(): void {
  cancelAnimationFrame(rafId);
  resizeObserver?.disconnect();
  controls?.dispose();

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

  renderer?.dispose();
  renderer?.domElement.remove();

  trajectoryPoints = [];
  casingGroup = null;
  completionGroup = null;
  renderer = null;
  scene = null;
  camera = null;
  controls = null;
  resizeObserver = null;
}

onMounted(() => {
  const host = hostRef.value;
  if (!host) return;

  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
  host.appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.background = new THREE.Color("#e9f1f4");

  camera = new THREE.PerspectiveCamera(
    45,
    (host.clientWidth || 1) / (host.clientHeight || 1),
    1,
    20000,
  );
  camera.position.set(2200, 1500, 2800);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, -1200, 0);
  controls.enableDamping = true;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5b6b75, 1.05));
  const key = new THREE.DirectionalLight(0xfff3e2, 1.6);
  key.position.set(1600, 2400, 1800);
  scene.add(key);

  const grid = new THREE.GridHelper(3000, 30, 0xa8bcc7, 0xdae5ea);
  scene.add(grid);

  // 井口到井底的垂直参考线
  scene.add(
    new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -TOTAL_MD, 0),
      ]),
      new THREE.LineBasicMaterial({
        color: 0x8fa6b2,
        transparent: true,
        opacity: 0.45,
      }),
    ),
  );

  trajectoryPoints = buildTrajectory(SURVEY);
  buildWellbore();

  casingGroup = new THREE.Group();
  completionGroup = new THREE.Group();
  scene.add(casingGroup, completionGroup);

  // 核心 1 / 核心 2：数据 → 圆管 / 标记
  buildCasingMeshes();
  buildCompletionMeshes();

  resizeObserver = new ResizeObserver(() => {
    if (!camera || !renderer) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  });
  resizeObserver.observe(host);

  animate();
});

onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

<style scoped lang="scss">
.l12-table-wrap {
  overflow-x: auto;
}

.l12-table {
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
  td:nth-child(2),
  th:nth-child(3),
  td:nth-child(3) {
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

.l12-hint {
  margin: 10px 0 0;
  padding-top: 8px;
  border-top: 1px dashed #e3ebef;
  font-size: 10px;
  line-height: 1.7;
  color: #8a9ca7;
}
</style>

