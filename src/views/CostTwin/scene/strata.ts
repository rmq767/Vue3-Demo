/**
 * 三维地层块体
 *
 * 由顶/底埋深函数生成闭合体（顶面 + 底面 + 四周侧壁）。
 * 剖切分析不依赖 clippingPlanes：直接把 z 范围截到剖切位置重新生成几何，
 * 剖面因此是真实封口的层带，而不是被剪开的空壳。
 */
import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { BLOCK, STRATA, groundElevAt, strataBottomDepthAt, strataTopDepthAt } from "../data/strata";

export type ViewMode = "solid" | "xray" | "section";

export interface StrataVisual {
  group: THREE.Group;
  labels: CSS2DObject[];
  setMode(mode: ViewMode): void;
  setSection(z: number): void;
  dispose(): void;
}

const SEG_X = 56;
const SEG_Z = 44;
const Z_MIN = -BLOCK.extentZ / 2;
const Z_MAX = BLOCK.extentZ / 2;

function buildLayerGeometry(
  topAt: (x: number, z: number) => number,
  bottomAt: (x: number, z: number) => number,
  zMax: number,
  index: number,
  shell: boolean,
): THREE.BufferGeometry {
  const { extentX } = BLOCK;
  const nx = SEG_X + 1;
  const nz = SEG_Z + 1;
  const xs: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i < nx; i += 1) xs.push(-extentX / 2 + (extentX * i) / SEG_X);
  for (let j = 0; j < nz; j += 1) zs.push(Z_MIN + ((zMax - Z_MIN) * j) / SEG_Z);

  const positions: number[] = [];
  const indices: number[] = [];
  const idx = (i: number, j: number) => i * nz + j;

  for (let i = 0; i < nx; i += 1) {
    for (let j = 0; j < nz; j += 1) {
      const x = xs[i];
      const z = zs[j];
      positions.push(x, groundElevAt(x, z) - topAt(x, z), z);
    }
  }
  const bottomOffset = nx * nz;
  for (let i = 0; i < nx; i += 1) {
    for (let j = 0; j < nz; j += 1) {
      const x = xs[i];
      const z = zs[j];
      positions.push(x, groundElevAt(x, z) - bottomAt(x, z), z);
    }
  }

  // xray 模式只保留地表与块底两个盖面，避免十几个水平面叠加把颜色洗灰
  const includeTop = !shell || index === 0;
  const includeBottom = !shell || index === STRATA.length - 1;
  for (let i = 0; i < SEG_X; i += 1) {
    for (let j = 0; j < SEG_Z; j += 1) {
      const a = idx(i, j);
      const b = idx(i, j + 1);
      const c = idx(i + 1, j);
      const d = idx(i + 1, j + 1);
      if (includeTop) indices.push(a, b, c, b, d, c);
      if (includeBottom) {
        indices.push(bottomOffset + a, bottomOffset + c, bottomOffset + b);
        indices.push(bottomOffset + b, bottomOffset + c, bottomOffset + d);
      }
    }
  }

  const addSide = (xA: number, zA: number, xB: number, zB: number) => {
    const base = positions.length / 3;
    const yAT = groundElevAt(xA, zA) - topAt(xA, zA);
    const yBT = groundElevAt(xB, zB) - topAt(xB, zB);
    const yAB = groundElevAt(xA, zA) - bottomAt(xA, zA);
    const yBB = groundElevAt(xB, zB) - bottomAt(xB, zB);
    positions.push(xA, yAT, zA, xB, yBT, zB, xA, yAB, zA, xB, yBB, zB);
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  };

  for (let j = 0; j < SEG_Z; j += 1) addSide(xs[0], zs[j], xs[0], zs[j + 1]);
  for (let j = 0; j < SEG_Z; j += 1) addSide(xs[nx - 1], zs[j], xs[nx - 1], zs[j + 1]);
  for (let i = 0; i < SEG_X; i += 1) addSide(xs[i], zs[0], xs[i + 1], zs[0]);
  for (let i = 0; i < SEG_X; i += 1) addSide(xs[i], zs[nz - 1], xs[i + 1], zs[nz - 1]);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildTopOutline(zMax: number): THREE.LineLoop {
  const { extentX } = BLOCK;
  const points: THREE.Vector3[] = [];
  const steps = 40;
  const push = (x: number, z: number) => {
    const y = groundElevAt(x, z) - strataTopDepthAt(0, x, z) + 4;
    points.push(new THREE.Vector3(x, y, z));
  };
  for (let i = 0; i < steps; i += 1) push(-extentX / 2 + (extentX * i) / steps, Z_MIN);
  for (let i = 0; i < steps; i += 1) push(extentX / 2, Z_MIN + ((zMax - Z_MIN) * i) / steps);
  for (let i = 0; i < steps; i += 1) push(extentX / 2 - (extentX * i) / steps, zMax);
  for (let i = 0; i < steps; i += 1) push(-extentX / 2, zMax - ((zMax - Z_MIN) * i) / steps);
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({
    color: 0x1c3a47,
    transparent: true,
    opacity: 0.35,
  });
  return new THREE.LineLoop(geometry, material);
}

function buildSectionLines(zMax: number): THREE.Group {
  const group = new THREE.Group();
  const { extentX } = BLOCK;
  const z = zMax + 2;
  for (let index = 1; index < STRATA.length; index += 1) {
    const points: THREE.Vector3[] = [];
    for (let i = 0; i <= 56; i += 1) {
      const x = -extentX / 2 + (extentX * i) / 56;
      const y = groundElevAt(x, z) - strataTopDepthAt(index, x, z);
      points.push(new THREE.Vector3(x, y, z));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.18,
    });
    group.add(new THREE.Line(geometry, material));
  }
  return group;
}

function buildLayerLabel(index: number): CSS2DObject {
  const layer = STRATA[index];
  const element = document.createElement("div");
  element.className = `ct-layer-label${layer.reservoir ? " is-reservoir" : ""}`;
  element.innerHTML = `<i style="background:${layer.color}"></i><b>${layer.code}</b><span>${layer.name}</span><em></em>`;
  const object = new CSS2DObject(element);
  object.center.set(1, 0.5);
  return object;
}

export function createStrata(): StrataVisual {
  const group = new THREE.Group();
  group.name = "cost-strata";
  const labels: CSS2DObject[] = [];
  const materials: THREE.MeshStandardMaterial[] = [];
  const meshes: THREE.Mesh[] = [];
  const labelObjects: CSS2DObject[] = [];

  STRATA.forEach((layer, index) => {
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(layer.color),
      roughness: 0.94,
      metalness: 0.02,
      side: THREE.DoubleSide,
      flatShading: false,
      emissive: new THREE.Color(layer.reservoir ? "#1d3b33" : "#000000"),
      emissiveIntensity: layer.reservoir ? 0.35 : 0,
    });
    materials.push(material);
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    mesh.name = `layer-${layer.id}`;
    meshes.push(mesh);
    group.add(mesh);

    if (index < STRATA.length - 2) {
      const label = buildLayerLabel(index);
      labels.push(label);
      labelObjects.push(label);
      group.add(label);
    }
  });

  let outline: THREE.LineLoop = buildTopOutline(Z_MAX);
  let sectionLines: THREE.Group = buildSectionLines(Z_MAX);
  group.add(outline);
  group.add(sectionLines);

  const rebuild = (zMax: number) => {
    const shell = mode === "xray";
    STRATA.forEach((_, index) => {
      const mesh = meshes[index];
      mesh.geometry.dispose();
      mesh.geometry = buildLayerGeometry(
        (x, z) => strataTopDepthAt(index, x, z),
        (x, z) => strataBottomDepthAt(index, x, z),
        zMax,
        index,
        shell,
      );
    });

    outline.geometry.dispose();
    group.remove(outline);
    outline = buildTopOutline(zMax);
    group.add(outline);

    sectionLines.traverse((node) => {
      const line = node as THREE.Line;
      line.geometry?.dispose();
      const material = line.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material?.dispose();
    });
    group.remove(sectionLines);
    sectionLines = buildSectionLines(zMax);
    group.add(sectionLines);

    labelObjects.forEach((label, index) => {
      const x = -BLOCK.extentX / 2 - 40;
      const z = Math.min(zMax + 20, Z_MAX);
      const top = strataTopDepthAt(index, x, z);
      const bottom = strataBottomDepthAt(index, x, z);
      label.position.set(x, groundElevAt(x, z) - (top + bottom) / 2, z);
      const meta = label.element.querySelector("em");
      if (meta) meta.textContent = `${Math.round(top)}–${Math.round(bottom)} m`;
    });
  };

  let mode: ViewMode = "solid";
  let sectionZ = 0;
  let bakedZ = Z_MAX;
  let bakedShell = false;
  let raf = 0;
  let targetZ = Z_MAX;

  const bake = () => {
    raf = 0;
    const shell = mode === "xray";
    if (Math.abs(targetZ - bakedZ) < 1 && shell === bakedShell) return;
    bakedZ = targetZ;
    bakedShell = shell;
    rebuild(bakedZ);
  };

  const requestBake = (z: number) => {
    targetZ = z;
    if (raf) return;
    raf = requestAnimationFrame(bake);
  };

  const applyMode = (next: ViewMode) => {
    mode = next;
    materials.forEach((material) => {
      const xray = next === "xray";
      material.transparent = xray;
      material.opacity = xray ? 0.3 : 1;
      material.depthWrite = !xray;
      material.needsUpdate = true;
    });
    meshes.forEach((mesh) => {
      mesh.renderOrder = next === "xray" ? 1 : 0;
    });
    requestBake(next === "section" ? sectionZ : Z_MAX);
  };

  rebuild(Z_MAX);
  applyMode("solid");

  return {
    group,
    labels,
    setMode: applyMode,
    setSection: (z: number) => {
      sectionZ = THREE.MathUtils.clamp(z, Z_MIN + 160, Z_MAX);
      if (mode === "section") requestBake(sectionZ);
    },
    dispose: () => {
      if (raf) cancelAnimationFrame(raf);
      group.traverse((node) => {
        const mesh = node as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material?.dispose();
        const label = node as CSS2DObject;
        if (label.element) label.element.remove();
      });
      group.clear();
    },
  };
}
