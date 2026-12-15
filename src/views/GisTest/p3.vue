<template>
  <div class="gis">
    <div class="cesium-host" ref="cesiumHostRef"></div>
  </div>
</template>

<script lang="ts">
export default { name: "GisTest" };
</script>
<script lang="ts" setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import * as Cesium from "cesium";
import { useCesiumViewer } from "@/hooks/gis";

const site = {
  lon: 103.45,
  lat: 30.83,
};

const cesiumHostRef = ref<HTMLDivElement>();
const cesiumCtx = useCesiumViewer(cesiumHostRef);

/*
  以 site 为原点的 ENU 局部坐标系：
  矩阵的三根轴分别是 东(x) / 北(y) / 天(z)。
  所有物体、相机都只在这一套坐标系里算，不再经过 Three ↔ Cesium 来回转换。
*/
const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(
  Cesium.Cartesian3.fromDegrees(site.lon, site.lat),
);

let stopWaiting: (() => void) | null = null;

/** 按模型包围球自动取景，算法同 p2 */
function frameModel(model: Cesium.Model) {
  const ctx = cesiumCtx.value;
  if (!ctx) return;
  const viewer = ctx.viewer;
  const sphere = model.boundingSphere;
  const frustum = viewer.camera.frustum as Cesium.PerspectiveFrustum;
  frustum.aspectRatio = viewer.canvas.clientWidth / viewer.canvas.clientHeight;

  const fovy = frustum.fovy ?? Cesium.Math.toRadians(60);
  const fovx = 2 * Math.atan(Math.tan(fovy / 2) * frustum.aspectRatio);
  const halfAngle = Math.min(fovy, fovx) / 2;
  const distance = (sphere.radius * 1.4) / Math.sin(halfAngle);

  viewer.camera.lookAt(
    sphere.center,
    new Cesium.HeadingPitchRange(
      Cesium.Math.toRadians(0),
      Cesium.Math.toRadians(-35),
      distance,
    ),
  );
  viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
  ctx.requestRender();
}

async function loadGLTF() {
  const ctx = cesiumCtx.value;
  if (!ctx) return;
  const viewer = ctx.viewer;
  const model = await Cesium.Model.fromGltfAsync({
    url: "/models/oilfield/pumpjack.glb",
    modelMatrix: enuToFixed,
  });
  // 等待期间组件可能已卸载，viewer 已销毁
  if (cesiumCtx.value !== ctx) return;
  viewer.scene.primitives.add(model);

  /*
    fromGltfAsync 只等 JSON 解析完就 resolve，此时 model.ready 还是 false，
    boundingSphere 也还是默认的空球（半径 0）——必须等 ready 之后再取景。
    同时 requestRenderMode 下异步资源就绪不会自动出帧，要持续 requestRender。
  */
  stopWaiting = ctx.onTick(() => {
    if (model.ready) {
      stopWaiting?.();
      stopWaiting = null;
      frameModel(model);
      return;
    }
    ctx.requestRender();
  });
}

onMounted(() => {
  loadGLTF();
});

onBeforeUnmount(() => {
  stopWaiting?.();
  stopWaiting = null;
});
</script>

<style lang="scss" scoped>
.gis {
  width: 100%;
  height: 100%;
  position: relative;
  .cesium-host {
    width: 100%;
    height: 100%;
  }
}
</style>

