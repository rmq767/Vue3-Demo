import * as THREE from "three";

/** 释放材质自身与其上的贴图，避免只 dispose 材质而漏掉 GPU 纹理 */
function disposeMaterial(material: THREE.Material): void {
  const record = material as unknown as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    const value = record[key] as { isTexture?: boolean; dispose?: () => void } | null;
    if (value?.isTexture) value.dispose?.();
  }
  material.dispose();
}

/**
 * 释放对象树上的 GPU 资源并清空子节点。
 *
 * 同一几何体 / 材质被多个网格共享时会先去重，只释放一次；
 * 几何体、材质不会随 JS 对象被 GC 而自动释放，必须显式 dispose。
 */
export function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  root.traverse((node) => {
    const mesh = node as Partial<THREE.Mesh>;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((m) => materials.add(m));
    else if (material) materials.add(material);
  });

  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach(disposeMaterial);
  root.clear();
}
