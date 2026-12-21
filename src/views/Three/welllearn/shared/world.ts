import * as THREE from "three";
import { trajectoryAt } from "./trajectory";

/**
 * 已给出：三维场景比例（等比例，不做垂向夸张）
 *
 * 1 m 井深/位移 → 0.013 场景单位。水平位移 x 与垂深 y 用同一个比例，
 * 这样井眼形状和真实数据一致（位移约 2617 m、垂深 1400 m）。
 * 场景里 y 向下为负，所以垂深要取负号。
 */
export const SCENE_SCALE = 0.013;

export function mdToWorld(md: number, target = new THREE.Vector3()): THREE.Vector3 {
  const p = trajectoryAt(md);
  return target.set(p.dis * SCENE_SCALE, -p.tvd * SCENE_SCALE, 0);
}
