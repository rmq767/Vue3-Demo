/**
 * L04 · 地层体建模（脚手架）
 *
 * 学习目标：用"顶界 + 底界"函数生成闭合地层体
 * 已给出：场景/相机/灯光/地面、4 套地层参数、层顶底埋深函数
 * 待完成：
 *   1. buildLayerGeometry()：生成顶面 + 底面 + 四周侧壁
 *   2. buildStrata()：每层建 mesh，颜色取地层色
 *   3. 让三角面数出现在卡片里（验证几何确实生成了）
 *   4. 卸载释放
 *
 * 关键点：
 *   - 相邻两层共用同一个分界面函数（上层底界 = 下层顶界），否则会穿插。
 *   - 侧壁就是"剖面"，层与层的颜色差就是层界线。
 *   - 顶面三角形绕序决定法线方向，绕反了会发黑。
 *
 * 验收：4 层完整闭合、侧面无缝隙、拖动旋转不闪面。
 */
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
      </div>

      <ul class="lesson-tasks">
        <li>顶面 / 底面网格</li>
        <li>四周侧壁闭合</li>
        <li>computeVertexNormals</li>
        <li>相邻层共用分界面</li>
      </ul>
    </aside>

    <div class="lesson-tip">完成 TODO 后应出现 4 层彩色地层块 · 拖拽旋转</div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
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
const SEG_X = 40;
const SEG_Z = 32;

/** 区域构造：缓褶皱 + 东倾；所有层共用，保证层间不穿插 */
function depthAt(base: number, x: number, z: number): number {
  return base + 70 * Math.sin(x / 420) * Math.cos(z / 360) - x * 0.02;
}

const hostRef = ref<HTMLDivElement>();
const triangles = ref(0);

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let controls: OrbitControls | null = null;
let observer: ResizeObserver | null = null;
let rafId = 0;
const layerMeshes: THREE.Mesh[] = [];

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
  const geometry = new THREE.BufferGeometry();
  void topAt;
  void bottomAt;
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
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(layer.color),
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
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
  grid.position.y = -2;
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

  animate();
});

onBeforeUnmount(dispose);
</script>

<style lang="scss" src="./shared/lesson.scss"></style>
