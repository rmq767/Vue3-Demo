import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { projectToScreen } from "./project";

function makeCamera() {
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

describe("three · projectToScreen", () => {
  it("相机正前方的世界原点投到屏幕中心", () => {
    const camera = makeCamera();
    const point = projectToScreen(camera, new THREE.Vector3(0, 0, 0), 800, 600);
    expect(point.visible).toBe(true);
    expect(point.x).toBeCloseTo(400, 5);
    expect(point.y).toBeCloseTo(300, 5);
  });

  it("y 轴向上的点在屏幕上位置更靠上（y 更小）", () => {
    const camera = makeCamera();
    const center = projectToScreen(camera, new THREE.Vector3(0, 0, 0), 800, 600);
    const up = projectToScreen(camera, new THREE.Vector3(0, 1, 0), 800, 600);
    expect(up.y).toBeLessThan(center.y);
  });

  it("相机背后的点 visible 为 false", () => {
    const camera = makeCamera();
    const behind = projectToScreen(camera, new THREE.Vector3(0, 0, 20), 800, 600);
    expect(behind.visible).toBe(false);
  });
});
