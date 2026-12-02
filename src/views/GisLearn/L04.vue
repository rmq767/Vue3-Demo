/** * L04 · 地层体建模（脚手架） * * 学习目标：用"顶界 + 底界"函数生成闭合地层体
* 已给出：场景/相机/灯光/地面、4 套地层参数、层顶底埋深函数 * 待完成： * 1.
buildLayerGeometry()：生成顶面 + 底面 + 四周侧壁 * 2. buildStrata()：每层建
mesh，颜色取地层色 * 3. 让三角面数出现在卡片里（验证几何确实生成了） * 4.
卸载释放 * * 关键点： * - 相邻两层共用同一个分界面函数（上层底界 =
下层顶界），否则会穿插。 * - 侧壁就是"剖面"，层与层的颜色差就是层界线。 * -
顶面三角形绕序决定法线方向，绕反了会发黑。 * * 验收：4
层完整闭合、侧面无缝隙、拖动旋转不闪面。 */
<!-- https://threejs-learning.com/zh/posts/custom-geometry.html  自定义几何体-->
<template>
  <div class="lesson-page">
    <div ref="hostRef" class="lesson-stage"></div>

    <aside class="lesson-card">
      <header class="lesson-card-head">
        <h1>L04 · 地层体建模</h1>
        <span>顶界 / 底界函数 → 闭合体</span>
      </header>

      <div class="lesson-metrics">
        <div>
          <span>地层</span>
          <strong>{{ LAYERS.length }}<small>套</small></strong>
        </div>
        <div>
          <span>三角面</span>
          <strong>{{ triangles }}<small>个</small></strong>
        </div>
        <div>
          <span>网格</span>
          <strong>{{ SEG_X }}×{{ SEG_Z }}</strong>
        </div>
        <div>
          <span>顶点</span>
          <strong>{{ vertexCount }}</strong>
        </div>
        <div>
          <span>浮点数</span>
          <strong>{{ positionCount }}</strong>
        </div>
      </div>

      <ul class="lesson-tasks">
        <li>顶面 / 底面网格</li>
        <li>四周侧壁闭合</li>
        <li>computeVertexNormals</li>
        <li>相邻层共用分界面</li>
      </ul>
      <div class="lesson-switch">
        <button @click="isSolid = true">标准材质</button>
        <button @click="isSolid = false">线框材质</button>
      </div>
    </aside>

    <div class="lesson-tip">完成 TODO 后应出现 4 层彩色地层块 · 拖拽旋转</div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

interface LayerDef {
  id: string;
  name: string;
  /** 参考点顶界埋深（m） */
  top: number;
  /** 参考点底界埋深（m） */
  bottom: number;
  color: string;
}

const LAYERS: LayerDef[] = [
  { id: "Q", name: "第四系", top: 0, bottom: 120, color: "#C9B79A" },
  { id: "K", name: "白垩系", top: 120, bottom: 520, color: "#BCA383" },
  { id: "J", name: "侏罗系", top: 520, bottom: 1200, color: "#A98B68" },
  { id: "T", name: "三叠系", top: 1200, bottom: 1800, color: "#6E8E80" },
];

const EXTENT_X = 2000;
const EXTENT_Z = 1600;
// 网格密度X
const SEG_X = 40;
// 网格密度Z
const SEG_Z = 32;

/** 区域构造：缓褶皱 + 东倾；所有层共用，保证层间不穿插 */
function depthAt(base: number, x: number, z: number): number {
  return base + 70 * Math.sin(x / 420) * Math.cos(z / 360) - x * 0.02;
}

const hostRef = ref<HTMLDivElement>();
const triangles = ref(0);
const vertexCount = ref(0);
const positionCount = ref(0);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let observer: ResizeObserver | null = null;
let rafId = 0;
const layerMeshes: THREE.Mesh[] = [];

const materialSets = new Map<string, THREE.Material>();
const isSolid = ref(true);

watch(isSolid, (newVal) => {
  layerMeshes.forEach((mesh) => {
    mesh.material = newVal
      ? (mesh.userData.solidMaterial as THREE.Material)
      : materialSets.get("wire")!;
  });
});

/**
 * TODO 1：生成一层闭合几何
 * - 顶面网格：(SEG_X+1) × (SEG_Z+1) 个顶点，y = -topAt(x, z)
 * - 底面网格：同样密度，y = -bottomAt(x, z)
 * - 侧壁：沿四条边界各铺一圈四边形
 * - 索引：顶面绕序让法线朝 +y，底面朝 -y
 */
function buildLayerGeometry(
  topAt: (x: number, z: number) => number,
  bottomAt: (x: number, z: number) => number,
): THREE.BufferGeometry {
  // N = (SEG_X+1) × (SEG_Z+1) 个顶点 网格+1=顶点数
  const N = (SEG_X + 1) * (SEG_Z + 1);
  vertexCount.value = N;
  // 浮点数position = 2*N*3 // 2=顶层+低层 N=每层点数 3=每个点有x,y,z坐标
  const position = new Float32Array(2 * N * 3);
  positionCount.value = 2 * N * 3;
  const index: number[] = [];
  const halfX = EXTENT_X / 2;
  const halfZ = EXTENT_Z / 2;

  // 1. 顶点：顶面在前 N 个，底面在后 N 个，编号一一对应 保存顶点索引
  for (let j = 0; j <= SEG_Z; j++) {
    for (let i = 0; i <= SEG_X; i++) {
      // x坐标
      const x = (i / SEG_X) * EXTENT_X - halfX;
      // z坐标
      const z = (j / SEG_Z) * EXTENT_Z - halfZ;
      // 顶点编号
      const k = i + j * (SEG_X + 1);
      // 顶面 顶点索引  *3是顶点的3个坐标
      position[k * 3] = x;
      position[k * 3 + 1] = -topAt(x, z);
      position[k * 3 + 2] = z;
      // 底面 顶点索引 底面是顶面结束的下一个点 N是顶面/底面顶点数
      const kb = k + N;
      position[kb * 3] = x;
      position[kb * 3 + 1] = -bottomAt(x, z);
      position[kb * 3 + 2] = z;
    }
  }

  // 2. 三角面：顶面绕序让法线朝 +y，底面朝 -y 保存三角面索引
  /**
      a -- b
      |    |
      d -- c
   */
  for (let j = 0; j < SEG_Z; j++) {
    for (let i = 0; i < SEG_X; i++) {
      const a = i + j * (SEG_X + 1);
      const b = a + 1;
      const d = a + (SEG_X + 1);
      const c = d + 1;
      index.push(a, c, b, a, d, c); // 顶面+y 逆时针
      index.push(N + a, N + b, N + c, N + a, N + c, N + d); // 底面+y 顺时针
    }
  }

  // 3. 侧壁：沿四条边界各铺一圈四边形 保存四边形个点 逆时针
  const loop: number[] = [];
  // 上边 从左往右遍历
  for (let i = 0; i <= SEG_X; i++) {
    loop.push(i);
  }
  // 右边 从第二行最后一个点开始往下遍历
  for (let j = 1; j <= SEG_Z; j++) {
    loop.push(j * (SEG_X + 1) + SEG_X);
  }
  // 下边 从右往左遍历
  for (let i = SEG_X - 1; i >= 0; i--) {
    loop.push(i + SEG_Z * (SEG_X + 1));
  }
  // 左边 从下往上遍历 从倒数第二行第一个点开始往上遍历
  for (let j = SEG_Z - 1; j >= 1; j--) {
    loop.push(j * (SEG_X + 1));
  }
  // 将侧边每四边形的三角形索引 逆时针（正面）保存到index数组中
  for (let n = 0; n < loop.length; n++) {
    const t1 = loop[n];
    const t2 = loop[(n + 1) % loop.length];
    index.push(t1, t2, N + t2, t1, N + t2, N + t1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

/** TODO 2：为每套地层建 mesh */
function buildStrata(): void {
  if (!scene) return;
  LAYERS.forEach((layer) => {
    const geometry = buildLayerGeometry(
      (x, z) => depthAt(layer.top, x, z),
      (x, z) => depthAt(layer.bottom, x, z),
    );
    const solidMaterial = new THREE.MeshStandardMaterial({
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.DoubleSide,
      color: layer.color,
    });
    const mesh = new THREE.Mesh(geometry, solidMaterial);
    mesh.userData.solidMaterial = solidMaterial;
    mesh.name = `layer-${layer.id}`;
    scene?.add(mesh);
    layerMeshes.push(mesh);
  });
}

function buildScene(): void {
  if (!scene) return;

  scene.add(new THREE.HemisphereLight(0xffffff, 0x5b6b75, 1.0));
  const key = new THREE.DirectionalLight(0xfff3e2, 1.6);
  key.position.set(1800, 2600, 1600);
  scene.add(key);

  const grid = new THREE.GridHelper(2400, 24, 0xa8bcc7, 0xdae5ea);
  grid.position.y = 0;
  scene.add(grid);
  buildStrata();
}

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
  layerMeshes.forEach((mesh) => {
    mesh.geometry.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material.dispose();
  });
  layerMeshes.length = 0;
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
    20000,
  );
  camera.position.set(3000, 2300, 3500);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, -800, 0);
  controls.enableDamping = true;
  controls.update();

  buildScene();

  observer = new ResizeObserver(() => {
    if (!camera || !renderer) return;
    const width = host.clientWidth || 1;
    const height = host.clientHeight || 1;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  });
  observer.observe(host);

  // 例：在标准材质 / 线框材质之间切换
  const solid = new THREE.MeshStandardMaterial({
    roughness: 0.95,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const wire = new THREE.MeshBasicMaterial({
    wireframe: true,
    color: "#000000",
  });
  materialSets.set("solid", solid);
  materialSets.set("wire", wire);

  animate();
});

onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>

