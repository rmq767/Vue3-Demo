<template>
  <div class="gis">
    <div class="three-host" ref="threeHostRef"></div>
    <div class="cesium-host" ref="cesiumHostRef"></div>
  </div>
</template>

<script lang="ts">
export default { name: "GisTest" };
</script>
<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import {
  ScreenSpaceEventHandler,
  ScreenSpaceEventType,
  type Cartesian2,
} from "cesium";
import { useThreeScene } from "@/hooks/gis/useThreeScene";
import { useCesiumViewer, useEngineSync } from "@/hooks/gis";
import {
  createEnuFrame,
  fitCesiumCameraToSphere,
  syncThreeCameraFromCesium,
  threeToFixed,
} from "@/utils/gis/enuFrame";
import * as THREE from "three";
import * as Cesium from "cesium";

const site = {
  lon: 103.45,
  lat: 30.83,
};

// 以 site 为原点的局部坐标系：site 自己换算后就是 (0, 0, 0)
const siteFrame = createEnuFrame(site);

// 物体尺寸只在这里改，机位会按包围球自动算，不用再手调 height
const BOX_SIZE = 10;

const threeHostRef = ref<HTMLDivElement>();
const cesiumHostRef = ref<HTMLDivElement>();
const threeCtx = useThreeScene(threeHostRef, {
  alpha: true,
  background: null,
});
// 不再手写初始机位：挂载后由 frameContent() 按物体包围球自动取景
const cesiumCtx = useCesiumViewer(cesiumHostRef);
useEngineSync(threeCtx, cesiumCtx, site);

let instancedMesh: THREE.InstancedMesh | null = null;

// 100 × 100 = 10000 个方块，用一次 draw call 画完
const GRID = 100;
const INSTANCE_COUNT = GRID * GRID;
// 间距是两倍边长：物体之间空一个身位，和原来的摆法一致
const SPACING = BOX_SIZE * 2;

const BASE_COLOR = new THREE.Color(0xffffff);
const SELECTED_COLOR = new THREE.Color(0xff0000);
let selectedId: number | null = null;

function createLight() {
  if (!threeCtx.value) {
    return;
  }

  const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
  const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
  directionalLight.position.set(1, 1, 1);
  directionalLight.intensity = 1.5;
  threeCtx.value.scene.add(ambientLight, directionalLight);
}

/**
 * 按物体包围球自动取景。
 * 尺寸和位置从 mesh 上算出来，heading / pitch 只表达“从哪个角度看”。
 */
function frameContent(object: THREE.Object3D) {
  const three = threeCtx.value;
  const cesium = cesiumCtx.value;
  if (!three || !cesium) {
    return;
  }

  const sphere = new THREE.Box3()
    .setFromObject(object)
    .getBoundingSphere(new THREE.Sphere());
  fitCesiumCameraToSphere(siteFrame, cesium.viewer, sphere, { pitch: -35 });
  // 立刻对齐一次，避免 Three 首帧还停在旧机位上闪一下
  syncThreeCameraFromCesium(
    siteFrame,
    cesium.viewer,
    three.camera,
    three.controls,
  );
}

/**
 * 选中某个实例。
 * InstancedMesh 的 10000 个方块共用一份材质，改 material.color 会一起变红，
 * 单块高亮只能写进 instanceColor 缓冲区，所以这里按 instanceId 改色。
 */
function select(instanceId: number) {
  if (!instancedMesh) return;
  if (selectedId !== null) instancedMesh.setColorAt(selectedId, BASE_COLOR);
  instancedMesh.setColorAt(instanceId, SELECTED_COLOR);
  if (instancedMesh.instanceColor)
    instancedMesh.instanceColor.needsUpdate = true;
  selectedId = instanceId;
  flyToInstance(instanceId);
}

// 点击监听挂在 Cesium 画布上，必须在卸载时手动销毁
let clickHandler: ScreenSpaceEventHandler | null = null;

/**
 * 把上万个方块合并成一次 InstancedMesh 绘制。
 *
 * 两个前提，缺一不可：
 * 1. 只往场景里加 instancedMesh，原来的 10000 个独立 Mesh 不能再渲染，
 *    否则 draw call 还是 10000 次，优化等于没做；
 * 2. 必须用 setMatrixAt 逐个写实例矩阵，实例矩阵默认是单位矩阵，
 *    不写的话 10000 个方块会全部叠在原点。
 */
function buildInstanced() {
  const three = threeCtx.value;
  if (!three) return null;

  // 几何体和材质全场只建一份，由所有实例共享，这也是实例化省内存的前提
  const geometry = new THREE.BoxGeometry(BOX_SIZE, BOX_SIZE, BOX_SIZE);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff });

  const mesh = new THREE.InstancedMesh(geometry, material, INSTANCE_COUNT);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < INSTANCE_COUNT; i++) {
    const col = i % GRID;
    const row = Math.floor(i / GRID);
    // y 抬半个边长，让方块站在地面上而不是嵌进去一半
    dummy.position.set(col * SPACING, BOX_SIZE / 2, row * SPACING);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;

  three.scene.add(mesh);
  instancedMesh = mesh;
  return mesh;
}

function flyToInstance(instanceId: number) {
  const mesh = instancedMesh;
  const cesium = cesiumCtx.value;
  if (!mesh || !cesium) return;

  // 实例矩阵是相对 InstancedMesh 的，再乘 matrixWorld 才是场景世界坐标
  const matrix = new THREE.Matrix4();
  mesh.getMatrixAt(instanceId, matrix);
  const center = new THREE.Vector3()
    .setFromMatrixPosition(matrix)
    .applyMatrix4(mesh.matrixWorld);

  cesium.viewer.camera.flyToBoundingSphere(
    new Cesium.BoundingSphere(threeToFixed(siteFrame, center), BOX_SIZE),
    {
      offset: new Cesium.HeadingPitchRange(
        0, // 正北看
        Cesium.Math.toRadians(-35), // 俯角
        BOX_SIZE * 8, // 距离
      ),
      duration: 1.2,
    },
  );
}

onMounted(() => {
  const mesh = buildInstanced();
  if (mesh) frameContent(mesh);
  createLight();

  const three = threeCtx.value;
  const cesium = cesiumCtx.value;
  if (!three || !cesium || !mesh) return;

  /*
    不能用 three.onClick：three-host 的 CSS 和 useEngineSync 都把 Three 画布的
    pointer-events 设成了 none（Cesium 主导相机时必须让出指针事件），
    事件只会落在 Cesium 的画布上。所以点击挂在 Cesium，
    再把屏幕坐标交给 Three 的相机做射线拾取。
    Cesium 的 LEFT_CLICK 自带拖拽/点击阈值，不会把旋转地球误判成单击。
  */
  clickHandler = new ScreenSpaceEventHandler(cesium.viewer.canvas);
  clickHandler.setInputAction(({ position }: { position: Cartesian2 }) => {
    // position 是相对 Cesium 画布的像素，换算成 clientX/clientY 给 pick 用
    const rect = cesium.viewer.canvas.getBoundingClientRect();
    const hit = three.pick(
      { clientX: rect.left + position.x, clientY: rect.top + position.y },
      [mesh],
    )[0];
    // 命中的是 InstancedMesh，靠 instanceId 才知道具体是哪一块
    if (hit && hit.instanceId !== undefined) select(hit.instanceId);
  }, ScreenSpaceEventType.LEFT_CLICK);
});

onBeforeUnmount(() => {
  clickHandler?.destroy();
  clickHandler = null;
});
</script>

<style lang="scss" scoped>
.gis {
  width: 100%;
  height: 100%;
  position: relative;
  > div {
    width: 100%;
    height: 100%;
  }
  .three-host {
    position: absolute;
    top: 0;
    left: 0;
    /* Cesium 的 .cesium-widget 也是定位元素且排在后面，不给层级会被它盖住 */
    z-index: 1;
    pointer-events: none;
  }
}
</style>

