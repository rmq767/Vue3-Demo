import * as THREE from "three";

export interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
}

const tmpView = new THREE.Vector3();
const tmpProj = new THREE.Vector3();

/**
 * 世界坐标 → 屏幕像素坐标（左上角为原点，y 轴向下）。
 *
 * visible 表示点位于相机前方（相机空间 z < 0）且投影未越过远裁剪面；
 * 调用前相机矩阵需为当前帧状态（render 时已更新）。
 */
export function projectToScreen(
  camera: THREE.Camera,
  world: THREE.Vector3,
  width: number,
  height: number
): ProjectedPoint {
  tmpView.copy(world).applyMatrix4(camera.matrixWorldInverse);
  tmpProj.copy(world).project(camera);
  return {
    x: (tmpProj.x * 0.5 + 0.5) * width,
    y: (-tmpProj.y * 0.5 + 0.5) * height,
    visible: tmpView.z < -0.05 && tmpProj.z < 1,
  };
}
