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

// 物体尺寸只在这里改，机位会按包围球自动算，不用再手调 height
const BOX_SIZE = 10;

// 100 × 100 = 10000 个方块，合并进一个 Primitive 画完
const GRID = 100;
const INSTANCE_COUNT = GRID * GRID;
// 间距是两倍边长：物体之间空一个身位
const SPACING = BOX_SIZE * 2;

const BASE_COLOR = Cesium.Color.WHITE;
const SELECTED_COLOR = Cesium.Color.RED;

/*
  自定义受光片段着色器，代替 PerInstanceColorAppearance 自带的 czm_phong。
  自带的 czm_phong 会把环境光压到 0.5、受光面叠加到 1 以上，
  结果顶面过曝成死白、侧面直接发灰，明暗切割很生硬。
  这里改成“环境光垫底 + 方向光塑形”：顶面接近纯白，侧面明显暗一档，
  能看出立方体的体积感，又不会出现死白或发黑的面；
  光固定跟着相机视角走，转到哪个角度都不会突然变暗。
*/
const BOX_FRAGMENT_SHADER = `
in vec3 v_normalEC;
in vec4 v_color;

void main()
{
    vec3 normalEC = normalize(v_normalEC);

    // 光源方向在视空间里固定为“上方偏前”，相当于一直跟着相机打光
    float diffuse = max(dot(normalEC, normalize(vec3(0.3, 0.8, 0.5))), 0.0);
    float shade = 0.76 + 0.24 * diffuse;

    out_FragColor = vec4(czm_gammaCorrect(v_color).rgb * shade, v_color.a);
}
`;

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

let mesh: Cesium.Primitive | null = null;
let selectedId: number | null = null;
// 点击监听挂在 Cesium 画布上，必须在卸载时手动销毁
let clickHandler: Cesium.ScreenSpaceEventHandler | null = null;

/**
 * 第 i 个方块在 ENU 局部坐标里的中心点。
 * 布局和 p1 保持一致：列沿东、行沿南（Three 的 z 轴对应这里的南），并抬高半个边长。
 */
function instanceCenter(instanceId: number): Cesium.Cartesian3 {
  const col = instanceId % GRID;
  const row = Math.floor(instanceId / GRID);
  return new Cesium.Cartesian3(col * SPACING, -row * SPACING, BOX_SIZE / 2);
}

/**
 * 把上万个方块合并成一个 Primitive 绘制。
 *
 * 和 p1 的 InstancedMesh 思路一样：
 * 1. 几何体全场只建一份，由所有 GeometryInstance 共享；
 * 2. 每个实例只记录自己的摆放矩阵和颜色，最终合成一次 draw call；
 * 3. 实例的 id 写成编号，scene.pick 时能直接拿到点中了哪一块。
 */
function buildGrid() {
  const ctx = cesiumCtx.value;
  if (!ctx) return null;

  /*
    vertexFormat 必须和 appearance 对齐（只保留 position + normal，不要 st）。
    BoxGeometry 默认带 st 属性，而 PerInstanceColorAppearance 不声明 st，
    Cesium 压缩顶点时会把 st 和解码后的法线混在一起，导致着色器里拿到的法线是错的数据。
  */
  const boxGeometry = Cesium.BoxGeometry.fromDimensions({
    dimensions: new Cesium.Cartesian3(BOX_SIZE, BOX_SIZE, BOX_SIZE),
    vertexFormat: Cesium.PerInstanceColorAppearance.VERTEX_FORMAT,
  });

  const instances: Cesium.GeometryInstance[] = [];
  for (let i = 0; i < INSTANCE_COUNT; i++) {
    instances.push(
      new Cesium.GeometryInstance({
        geometry: boxGeometry,
        modelMatrix: Cesium.Matrix4.fromTranslation(instanceCenter(i)),
        id: i,
        attributes: {
          color: Cesium.ColorGeometryInstanceAttribute.fromColor(BASE_COLOR),
        },
      }),
    );
  }

  const primitive = new Cesium.Primitive({
    geometryInstances: instances,
    appearance: new Cesium.PerInstanceColorAppearance({
      translucent: false,
      flat: false,
      fragmentShaderSource: BOX_FRAGMENT_SHADER,
    }),
    // 实例矩阵是 ENU 局部坐标，这一层统一搬到地心坐标
    modelMatrix: enuToFixed,
    asynchronous: true,
  });

  ctx.viewer.scene.primitives.add(primitive);
  mesh = primitive;
  return primitive;
}

/** 整片方块阵列的包围球，取景和飞行都用它，不用手调距离 */
function gridBoundingSphere(): Cesium.BoundingSphere {
  const halfExtent = ((GRID - 1) * SPACING) / 2 + BOX_SIZE / 2;
  const centerLocal = new Cesium.Cartesian3(
    ((GRID - 1) * SPACING) / 2,
    -((GRID - 1) * SPACING) / 2,
    BOX_SIZE / 2,
  );
  return new Cesium.BoundingSphere(
    Cesium.Matrix4.multiplyByPoint(
      enuToFixed,
      centerLocal,
      new Cesium.Cartesian3(),
    ),
    Math.sqrt(halfExtent * halfExtent * 2 + (BOX_SIZE / 2) * (BOX_SIZE / 2)),
  );
}

/** 按包围球自动取景，算法同 p1：球半径 + 视场角反算相机距离 */
function frameContent() {
  const ctx = cesiumCtx.value;
  if (!ctx) return;

  const viewer = ctx.viewer;
  const sphere = gridBoundingSphere();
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

function flyToInstance(instanceId: number) {
  const ctx = cesiumCtx.value;
  if (!ctx) return;

  const center = Cesium.Matrix4.multiplyByPoint(
    enuToFixed,
    instanceCenter(instanceId),
    new Cesium.Cartesian3(),
  );

  ctx.viewer.camera.flyToBoundingSphere(
    new Cesium.BoundingSphere(center, BOX_SIZE),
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

/**
 * 选中某个实例。
 * 10000 个方块在同一个 Primitive 里，不能改材质颜色（会一起变红），
 * 只能通过每个实例自己的 color 属性单独改色。
 */
function select(instanceId: number) {
  const ctx = cesiumCtx.value;
  if (!mesh || !ctx) return;

  if (selectedId !== null) {
    const previous = mesh.getGeometryInstanceAttributes(selectedId);
    if (previous)
      previous.color = Cesium.ColorGeometryInstanceAttribute.toValue(
        BASE_COLOR,
        previous.color,
      );
  }

  const current = mesh.getGeometryInstanceAttributes(instanceId);
  if (!current) return;
  current.color = Cesium.ColorGeometryInstanceAttribute.toValue(
    SELECTED_COLOR,
    current.color,
  );

  selectedId = instanceId;
  ctx.requestRender();
  flyToInstance(instanceId);
}

function bindClick() {
  const ctx = cesiumCtx.value;
  if (!ctx) return;

  clickHandler = new Cesium.ScreenSpaceEventHandler(ctx.viewer.canvas);
  clickHandler.setInputAction(
    ({ position }: { position: Cesium.Cartesian2 }) => {
      const picked = ctx.viewer.scene.pick(position);
      // 方块实例的 id 就是编号；点到地面/天空时 id 不是数字
      if (picked && typeof picked.id === "number") select(picked.id);
    },
    Cesium.ScreenSpaceEventType.LEFT_CLICK,
  );
}

onMounted(() => {
  const ctx = cesiumCtx.value;
  if (!ctx) return;

  const primitive = buildGrid();
  if (!primitive) return;
  frameContent();
  bindClick();

  /*
    requestRenderMode 下场景按需渲染：异步 Primitive 在 worker 里算完后
    不会自动再触发一帧，这里持续请求渲染直到它真正就绪。
  */
  let stopWaiting: (() => void) | null = null;
  stopWaiting = ctx.onTick(() => {
    if (primitive.ready) {
      stopWaiting?.();
      ctx.requestRender();
      return;
    }
    ctx.requestRender();
  });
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
  .cesium-host {
    width: 100%;
    height: 100%;
  }
}
</style>

