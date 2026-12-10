import * as THREE from "three";
import { depthY, PALETTE, WELL } from "../core/tokens";
import { FLOWLINE_POINTS } from "./tree";

export interface FlowParts {
  mesh: THREE.InstancedMesh;
  update(dt: number, rate: number, producing: boolean): void;
  setVisible(visible: boolean): void;
}

/** 粒子从井底喇叭口一路上行，穿过油管、采油树，再沿出油管线离开 */
const PATH_POINTS: THREE.Vector3[] = [
  new THREE.Vector3(WELL.x, depthY(1755), WELL.z),
  new THREE.Vector3(WELL.x, depthY(1400), WELL.z),
  new THREE.Vector3(WELL.x, depthY(900), WELL.z),
  new THREE.Vector3(WELL.x, depthY(300), WELL.z),
  new THREE.Vector3(WELL.x, 1.0, WELL.z),
  new THREE.Vector3(WELL.x, 4.0, WELL.z),
  new THREE.Vector3(WELL.x, 8.85, WELL.z),
  new THREE.Vector3(WELL.x + 2.9, 8.85, WELL.z),
  new THREE.Vector3(WELL.x + 6.9, 8.85, WELL.z),
  new THREE.Vector3(WELL.x + 11.7, 8.85, WELL.z),
  ...FLOWLINE_POINTS,
];

const COUNT = 130;

export function createFlow(): FlowParts {
  const curve = new THREE.CatmullRomCurve3(
    PATH_POINTS,
    false,
    "centripetal"
  );
  const length = curve.getLength();

  const geometry = new THREE.SphereGeometry(0.26, 8, 6);
  const material = new THREE.MeshBasicMaterial({
    color: PALETTE.oil,
    transparent: true,
    opacity: 0.95,
  });

  const mesh = new THREE.InstancedMesh(geometry, material, COUNT);
  mesh.name = "flow-particles";
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // 粒子只做流动指示，不参与拾取，否则会挡住油管与采油树
  mesh.raycast = () => {};

  const dummy = new THREE.Object3D();
  const point = new THREE.Vector3();
  const scaleOf = (i: number) => 0.55 + ((i * 37) % 100) / 100 * 0.8;

  /** 以等弧长铺满整条路径，静止时也是连续的一串油滴 */
  for (let i = 0; i < COUNT; i++) {
    curve.getPointAt(i / COUNT, point);
    dummy.position.copy(point);
    dummy.scale.setScalar(scaleOf(i));
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;

  let progress = 0;
  let speed = 0;
  let visible = true;

  const update = (dt: number, rate: number, producing: boolean) => {
    const target = producing ? 3 + rate * 0.13 : 0;
    speed += (target - speed) * Math.min(1, dt * 3);
    mesh.visible = visible && speed > 0.25;
    if (!mesh.visible) return;

    progress = (progress + (speed * dt) / length) % 1;
    for (let i = 0; i < COUNT; i++) {
      const u = (progress + i / COUNT) % 1;
      curve.getPointAt(u, point);
      dummy.position.copy(point);
      dummy.scale.setScalar(scaleOf(i));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    mesh,
    update,
    setVisible(value: boolean) {
      visible = value;
      if (!value) mesh.visible = false;
    },
  };
}
