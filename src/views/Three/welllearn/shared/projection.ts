/**
 * WL01 · 三维点到屏幕像素（核心 5：projectToScreen）
 *
 * ============ 这一课在干什么（人话版） ============
 * 3D 里的标注不一定要用 Sprite 或 CSS2D 库：Three 已经把「投影」这件事做成了 API，
 * 你只要把世界坐标交给相机，它会算出 NDC（-1 ~ +1 的归一化设备坐标），
 * 再换算成页面像素坐标，就能用普通 HTML/SVG 盖在画布上，做引线和文字。
 *
 * 坐标转换链（记住这一条就够用了）：
 *   世界坐标 (x, y, z)
 *     → world.project(camera) 得到 NDC (x, y, z)，其中 x、y ∈ [-1, 1]
 *     → 像素 x = (ndc.x * 0.5 + 0.5) * width
 *     → 像素 y = (-ndc.y * 0.5 + 0.5) * height   ← 注意 y 要翻转！
 *     → 是否可见：点在相机前方（观察空间 z < 0）且 ndc.z 在 [-1, 1]
 *
 * ============ 核心 5：projectToScreen(world, camera, width, height) ============
 * 步骤：
 *   1. 先 clone 一份 world，再调用 cloneWorld.project(camera)（project 会原地修改向量，
 *      不要污染传进来的对象；用 clone 后 applyMatrix4(camera.matrixWorldInverse) 判断前后也可以）；
 *   2. 按上面的公式把 ndc.x / ndc.y 换算成像素；
 *   3. visible 需要同时满足：点在相机前方（观察空间 z < 0，可留一点近裁剪余量）且 ndc.z < 1；
 *   4. 返回 { x, y, visible }。
 *
 * 常见坑：
 *   - 忘记翻转 y：屏幕 y 轴向下，NDC y 轴向上，不翻转标注会上下颠倒；
 *   - 直接用 world.project(camera) 修改了传入的向量，导致后续引线锚点或按钮位置飘掉；
 *   - 只判断 ndc.x/y 在 [-1,1] 就把相机背后的点当成可见：背后点的 ndc 也可能在范围内，
 *     必须用观察空间 z（相机前方为负）或 view 矩阵判断；
 *   - 相机/画布 resize 后没调用相机更新矩阵，投影结果就会停留在旧尺寸。
 *
 * 验收：
 *   - 相机在 (0, 0, 5) 看向原点、fov=50、aspect=4/3、画布 800×600 时：
 *     原点 → (400, 300) 且 visible=true；
 *     (1, 0, 0) → x > 400；(0, 1, 0) → y < 300；
 *     (0, 0, 10)（在相机背后）→ visible=false；
 *   - 传入的 world 向量不能被修改。
 */

import * as THREE from "three";

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
}

export function projectToScreen(
  world: THREE.Vector3,
  camera: THREE.Camera,
  width: number,
  height: number,
): ScreenPoint {
  // 1. 先复制一份再做投影：project() 会原地修改向量，不能污染传入的 world
  const cloneWorld = world.clone();

  // 2. 世界坐标 → NDC（Normalized Device Coordinates，三个分量都在 [-1, 1] 附近）
  //    其中 ndc.z 是「深度」：-1 = 近裁剪面，+1 = 远裁剪面，不是「相机前方为负」的观察空间 z
  const ndc = cloneWorld.project(camera);

  // 3. NDC → 屏幕像素：
  //    ndc.x 从左(-1)到右(+1)，直接线性映射到 [0, width]
  //    ndc.y 从下(-1)到上(+1)，而屏幕 y 向下，所以要先取负再映射到 [0, height]
  const x = (ndc.x * 0.5 + 0.5) * width;
  const y = (-ndc.y * 0.5 + 0.5) * height;

  // 4. 判断可见性，需要同时满足两个条件：
  //    a) 点在相机前方：把点乘上相机的逆世界矩阵(camera.matrixWorldInverse)，
  //       得到的 viewZ 就是观察空间 z：相机前方是负数，相机背后是正数。
  //       这里留 0.05 的余量，避免点贴在镜头/近裁剪面上。
  //       注意：不能拿 ndc.z < 0 来判断前后——相机前方 5 m 的点 ndc.z≈0.96（正数）。
  //    b) 点在远裁剪面以内：ndc.z < 1。
  const viewZ = world.clone().applyMatrix4(camera.matrixWorldInverse).z;
  const visible = viewZ < -0.05 && ndc.z < 1;

  return { x, y, visible };
}

