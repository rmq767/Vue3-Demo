/**
 * ENU / ECEF ↔ Three 局部坐标的互转，以及双引擎相机同步。
 *
 * 约定：
 * - ENU：x = 东，y = 北，z = 天（Cesium.Transforms.eastNorthUpToFixedFrame 的定义）
 * - Three：x = 东，y = 上，z = -北
 *
 * 命名规则「AFromB」= 把 B 坐标系里的点变到 A 坐标系，
 * 例如 threeFromFixed 就是 "Three 坐标，来自 ECEF"。
 *
 * 为什么需要这层转换：
 * Cesium 用 ECEF（地心直角坐标，单位米）描述整颗地球，
 * Three 用局部右手系描述几公里内的场景，两者不能直接混用。
 * 必须先指定一个局部原点，再按链条逐级翻译：
 *
 *     ECEF --fixedToEnu--> ENU --threeFromEnu--> Three
 *
 * 矩阵乘法从右往左执行，所以两条边合成一个矩阵：
 *     threeFromFixed = threeFromEnu × fixedToEnu
 *
 * 这段逻辑来自 L09 的 buildFrame / syncThreeFromCesium / syncCesiumFromThree，
 * 提取出来供后续业务页直接复用（例如井位落点、设备定位、相机同步）。
 */
import * as Cesium from "cesium";
import * as THREE from "three";
import type { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export interface EnuSite {
  lon: number;
  lat: number;
  /** 原点海拔（米），默认 0 */
  height?: number;
}

export interface EnuFrame {
  site: Required<EnuSite>;
  /** 局部坐标系原点（ECEF） */
  origin: Cesium.Cartesian3;
  enuToFixed: Cesium.Matrix4;
  fixedToEnu: Cesium.Matrix4;
  /** ENU 点 → Three 点（只换轴，不平移） */
  threeFromEnu: THREE.Matrix4;
  /** ENU 点 → Three 点 的逆矩阵 */
  threeToEnu: THREE.Matrix4;
  /** ECEF 点 → Three 点 */
  threeFromFixed: THREE.Matrix4;
  /** Three 点 → ECEF 点（不含相机自身的 matrixWorld） */
  fixedFromThree: THREE.Matrix4;
}

/**
 * 建立一个以 site 为原点的局部坐标系。
 *
 * - origin：经纬高 → ECEF，即局部原点的地心直角坐标；
 * - enuToFixed：ECEF 下“原点处的东-北-天基向量”组成的 4×4 矩阵，
 *   作用是把 ENU 局部坐标搬到 ECEF；
 * - fixedToEnu：它的逆矩阵，把 ECEF 点拉回以原点为基准的 ENU。
 *
 * 这个函数里的矩阵都是常量（原点固定），所以只创建一次，
 * 后续每帧同步直接复用，不要放进循环里反复计算。
 */
export function createEnuFrame(site: EnuSite): EnuFrame {
  const normalized: Required<EnuSite> = {
    lon: site.lon,
    lat: site.lat,
    height: site.height ?? 0,
  };

  const origin = Cesium.Cartesian3.fromDegrees(
    normalized.lon,
    normalized.lat,
    normalized.height,
  );
  const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(origin);
  const fixedToEnu = Cesium.Matrix4.inverse(enuToFixed, new Cesium.Matrix4());

  /*
    轴映射：x_three = x_enu，y_three = z_enu，z_three = -y_enu。

    Matrix4.set() 是**按行**传参，上面这组数字等价于：
      x_three =  x_enu   （东 = 东）
      y_three =  z_enu   （上 = 天）
      z_three = -y_enu   （-北，注意这个负号）

    Three 默认是 y 轴朝上、相机看向 -Z，
    所以“北”必须映射到 -Z，否则整个场景会旋转 90° 或东西南北对调。
  */
  const threeFromEnu = new THREE.Matrix4().set(
    1, 0, 0, 0,
    0, 0, 1, 0,
    0, -1, 0, 0,
    0, 0, 0, 1,
  );
  // 只换轴的矩阵是正交矩阵，逆 = 转置，不用走通用求逆
  const threeToEnu = threeFromEnu.clone().invert();

  /*
    Cesium 的 Matrix4 与 Three 的 Matrix4 都是**列主序**存储，
    所以可以 toArray() → fromArray() 直接搬运，不需要重排元素。

    .premultiply(b) 的结果是 b × a（b 乘在左边）。
    这里 fromArray 先得到 fixedToEnu，再 premultiply(threeFromEnu)，
    于是得到 threeFromEnu × fixedToEnu，正好符合“先 ECEF→ENU，再 ENU→Three”。
  */
  const threeFromFixed = new THREE.Matrix4()
    .fromArray(Cesium.Matrix4.toArray(fixedToEnu))
    .premultiply(threeFromEnu);

  /*
    反方向：Three → ECEF，作用顺序是 Three → ENU → ECEF，
    即 enuToFixed × threeToEnu。这里是 .multiply(b) = a × b（往右乘），
    和上面的 premultiply 方向相反，千万别写混，否则位置会偏出几百万米。

    得到的矩阵还不包含相机自身的 matrixWorld，同步时再乘上去。
  */
  const fixedFromThree = new THREE.Matrix4()
    .fromArray(Cesium.Matrix4.toArray(enuToFixed))
    .multiply(threeToEnu);

  return {
    site: normalized,
    origin,
    enuToFixed,
    fixedToEnu,
    threeFromEnu,
    threeToEnu,
    threeFromFixed,
    fixedFromThree,
  };
}

/**
 * 经纬高 → ECEF 点。
 * 高度单位是米，height 为 0 表示椭球面（不是地形面）。
 */
export function lonLatToFixed(
  lon: number,
  lat: number,
  height = 0,
): Cesium.Cartesian3 {
  return Cesium.Cartesian3.fromDegrees(lon, lat, height);
}

/**
 * 经纬高 → 以 frame 原点建立的 Three 局部坐标。
 * 业务里最常用：把一口井、一个设备的经纬度直接摆到 Three 场景里。
 */
export function lonLatToThree(
  frame: EnuFrame,
  lon: number,
  lat: number,
  height = 0,
): THREE.Vector3 {
  const fixed = lonLatToFixed(lon, lat, height);
  return new THREE.Vector3(fixed.x, fixed.y, fixed.z).applyMatrix4(
    frame.threeFromFixed,
  );
}

/** ENU 点 → Three 点（只换轴，不平移） */
export function enuToThree(frame: EnuFrame, enu: Cesium.Cartesian3): THREE.Vector3 {
  return new THREE.Vector3(enu.x, enu.y, enu.z).applyMatrix4(frame.threeFromEnu);
}

/** Three 点 → ENU 点；注意 clone，不要原地修改调用方传入的向量 */
export function threeToEnu(frame: EnuFrame, point: THREE.Vector3): Cesium.Cartesian3 {
  const enu = point.clone().applyMatrix4(frame.threeToEnu);
  return new Cesium.Cartesian3(enu.x, enu.y, enu.z);
}

/** Three 点 → ECEF 点（同样 clone，避免改到调用方的向量） */
export function threeToFixed(
  frame: EnuFrame,
  point: THREE.Vector3,
): Cesium.Cartesian3 {
  const fixed = point.clone().applyMatrix4(frame.fixedFromThree);
  return new Cesium.Cartesian3(fixed.x, fixed.y, fixed.z);
}

export interface FitCameraOptions {
  /** 朝向（度），默认 0 = 正北，只影响“从哪边看”，与物体大小无关 */
  heading?: number;
  /** 俯角（度），默认 -35，负值表示向下看 */
  pitch?: number;
  /** 留白系数：1 表示包围球刚好内切视口，1.4 约留三成边距 */
  padding?: number;
}

/**
 * 按物体的包围球自动取景，替代手写 height / southOffset。
 *
 * 手调 height 的问题是它和物体尺寸没有关系：物体一改大小或挪了位置，
 * 就得重新试一遍数字。这里改成由“球半径 + 相机视场角”反算距离：
 *
 *     球在画面里的成像半径 = distance × sin(半视角)
 *
 * 让这个值刚好等于半径（再乘留白系数），即可反解出 distance。
 * 物体变多大、挪到哪，包围球跟着变，机位就自动跟着变。
 *
 * 竖直、水平两个半视角取较小者，保证横屏竖屏都不会把物体切掉。
 * heading / pitch 只决定“从哪个方向看”，属于审美参数，仍由调用方给。
 */
export function fitCesiumCameraToSphere(
  frame: EnuFrame,
  viewer: Cesium.Viewer,
  sphere: THREE.Sphere,
  options: FitCameraOptions = {},
): number {
  const { heading = 0, pitch = -35, padding = 1.4 } = options;
  const frustum = viewer.camera.frustum as Cesium.PerspectiveFrustum;

  /*
    首帧渲染之前，frustum 里的比例可能还是画布初始尺寸（300×150）算出来的，
    所以按真实画布重设一次；fovy 的 getter 会据此重算垂直视角。
  */
  frustum.aspectRatio = viewer.canvas.clientWidth / viewer.canvas.clientHeight;

  // fovy 是只读派生值（类型上标了可能为空，实际按上面的比例重算后一定有值，
  // 兜底用 Cesium 相机的默认 60°）；水平视角按宽高比推出来，两者取小的一半
  const fovy = frustum.fovy ?? Cesium.Math.toRadians(60.0);
  const fovx = 2 * Math.atan(Math.tan(fovy / 2) * frustum.aspectRatio);
  const halfAngle = Math.min(fovy, fovx) / 2;
  const distance = (sphere.radius * padding) / Math.sin(halfAngle);

  viewer.camera.lookAt(
    threeToFixed(frame, sphere.center),
    new Cesium.HeadingPitchRange(
      Cesium.Math.toRadians(heading),
      Cesium.Math.toRadians(pitch),
      distance,
    ),
  );
  // lookAt 会把相机挂进“以 target 为原点”的局部参考系，必须解绑回世界系，
  // 否则后续的相机同步读到的 inverseViewMatrix 是相对 target 的，画面会乱掉
  viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
  viewer.scene.requestRender();

  return distance;
}

/**
 * Cesium 主导：把 Cesium 相机位姿与投影参数完整搬到 Three。
 *
 * 核心思路：
 *   1. inverseViewMatrix 是相机的**位姿矩阵**（相机 → ECEF），
 *      第 4 列是位置，前三列是右 / 上 / 后（-Z）三个轴；
 *   2. 左乘 threeFromFixed，把“以 ECEF 为世界”换成“以 Three 为世界”，
 *      这一步同时搬过去位置和朝向；
 *   3. decompose 拆出 position / quaternion / scale 写给 Three 相机。
 *
 * 只 copy position 会怎样？
 * 俯仰、横滚会丢，画面看起来像“位置对了，但视角始终朝一个方向”。
 *
 * 投影参数也必须同步：
 * - Cesium 的 fov 是**水平**视角（宽大于高时），Three 的 fov 是**垂直**视角，
 *   所以读取时取只读派生值 fovy，再转成角度；
 * - near / far 不必照抄，按相机离地高度给一个够用的范围即可：
 *   Three 是局部小场景（几十公里），Cesium 要管整颗地球，尺度差好几个数量级。
 */
export function syncThreeCameraFromCesium(
  frame: EnuFrame,
  viewer: Cesium.Viewer,
  camera: THREE.PerspectiveCamera,
  controls?: OrbitControls | null,
): void {
  const matrix = new THREE.Matrix4()
    .fromArray(Cesium.Matrix4.toArray(viewer.camera.inverseViewMatrix))
    .premultiply(frame.threeFromFixed);
  matrix.decompose(camera.position, camera.quaternion, camera.scale);

  const frustum = viewer.camera.frustum as Cesium.PerspectiveFrustum;
  if (typeof frustum.fovy === "number" && frustum.fovy > 0) {
    camera.fov = Cesium.Math.toDegrees(frustum.fovy);
  }
  if (typeof frustum.aspectRatio === "number" && frustum.aspectRatio > 0) {
    camera.aspect = frustum.aspectRatio;
  }

  // 裁剪面跟着相机高度走：原本固定 far=20000，
  // 相机一拉远，局部场景会被直接裁掉，看起来像“Three 那层罢工了”
  const height = Math.max(1, viewer.camera.positionCartographic.height);
  camera.near = 1;
  camera.far = Math.min(2e8, Math.max(20000, height * 8));

  // 改完投影必须更新投影矩阵；updateMatrixWorld 保证渲染时用的是本帧位姿
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);

  /*
    OrbitControls 每帧 update() 的最后一步都是 object.lookAt(target)，
    target 若一直停在原点，就会把刚同步进来的朝向拽回去（画面永远俯视站点）。
    这里把 target 挪到“相机正前方一段距离”上，lookAt 得到的朝向就与 Cesium 一致；
    距离取相机到原点的距离，切回 Three 主导时轨道中心仍落在场景附近。
  */
  if (controls) {
    const distance = Math.max(1, camera.position.length());
    const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    controls.target.copy(camera.position).addScaledVector(direction, distance);
  }
}

/**
 * Three 主导：把 Three 相机位姿反算回 Cesium。
 *
 * 变换链条（作用于点上是从右往左执行）：
 *
 *     相机局部坐标 --matrixWorld--> Three 世界 --threeToEnu--> ENU --enuToFixed--> ECEF
 *
 * fixedFromThree 已经包含了“Three → ENU → ECEF”两段，
 * 所以每帧只需左乘相机的 matrixWorld 即可。
 *
 * 朝向怎么来：
 * - Three 相机默认看向 -Z、头顶朝 +Y；
 * - 用位姿矩阵里的旋转部分去转这两个向量，得到 direction / up；
 * - 不要用经纬度反算 heading/pitch，那样在倾斜视角下会丢失横滚。
 *
 * fov 方向相反：
 * Three 的 fov 是垂直视角（角度），Cesium 的 fov 是弧度，
 * 且宽大于高时按**水平**视角解释，所以要把垂直视角按 aspect 换算成水平视角。
 * fovy 是只读派生值，不能直接赋值。
 *
 * near / far 故意不同步：
 * Three 的 far 通常只有 20000 米，抄给 Cesium 会把 20km 外的地形裁掉，
 * 地平线处出现一刀切的缺口；Cesium 保持自己的地球尺度裁剪面即可。
 */
export function syncCesiumCameraFromThree(
  frame: EnuFrame,
  camera: THREE.PerspectiveCamera,
  viewer: Cesium.Viewer,
): void {
  // 保证 matrixWorld 是当前帧的最新位姿（OrbitControls 改的是局部 position）
  camera.updateMatrixWorld();
  const camToFixed = frame.fixedFromThree.clone().multiply(camera.matrixWorld);

  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  camToFixed.decompose(position, rotation, new THREE.Vector3());

  // Three 相机默认看 -Z、头顶 +Y
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(rotation);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation);

  // Three 的 Vector3 与 Cesium 的 Cartesian3 类型不通用，
  // 但都只是 (x, y, z)，逐分量拷贝即可
  viewer.camera.setView({
    destination: new Cesium.Cartesian3(position.x, position.y, position.z),
    orientation: {
      direction: new Cesium.Cartesian3(direction.x, direction.y, direction.z),
      up: new Cesium.Cartesian3(up.x, up.y, up.z),
    },
  });

  const frustum = viewer.camera.frustum as Cesium.PerspectiveFrustum;
  const fovY = Cesium.Math.toRadians(camera.fov);
  // aspect > 1 时 Cesium 的 fov 按水平视角解释
  frustum.fov =
    camera.aspect >= 1
      ? 2 * Math.atan(Math.tan(fovY / 2) * camera.aspect)
      : fovY;
  frustum.aspectRatio = camera.aspect;

  // requestRenderMode 下场景不会自己刷新，改了相机必须主动请求一帧
  viewer.scene.requestRender();
}
