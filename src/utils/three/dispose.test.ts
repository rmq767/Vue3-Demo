import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { disposeObject3D } from "./dispose";

describe("three · disposeObject3D", () => {
  it("共享几何体与材质只释放一次，并清空子节点", () => {
    const group = new THREE.Group();
    const geometry = new THREE.BoxGeometry();
    const material = new THREE.MeshBasicMaterial();
    group.add(new THREE.Mesh(geometry, material));
    group.add(new THREE.Mesh(geometry, material));

    const geometrySpy = vi.spyOn(geometry, "dispose");
    const materialSpy = vi.spyOn(material, "dispose");

    disposeObject3D(group);

    expect(group.children).toHaveLength(0);
    expect(geometrySpy).toHaveBeenCalledTimes(1);
    expect(materialSpy).toHaveBeenCalledTimes(1);
  });
});
