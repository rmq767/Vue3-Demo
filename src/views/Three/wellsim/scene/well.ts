import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { makeChipLabel } from "../core/label";
import {
  CASINGS,
  depthY,
  PACKER_DEPTH,
  PALETTE,
  PERF_BOTTOM,
  PERF_TOP,
  TAIL_BOTTOM,
  TUBING,
  WELL,
} from "../core/tokens";
import type { PartInfo } from "../core/types";

export interface WellParts {
  group: THREE.Group;
  pickables: THREE.Object3D[];
  labels: CSS2DObject[];
  setCasingVisible(visible: boolean): void;
  setCementVisible(visible: boolean): void;
  setTubingVisible(visible: boolean): void;
  setLabelsVisible(visible: boolean): void;
}

/**
 * 剖切井筒：所有管柱都只留「背半圈」（thetaStart=π/2, thetaLength=π），
 * 开口正对镜头，因此能一层层看进套管、水泥环和油管内部。
 */
function halfShell(
  radius: number,
  topY: number,
  bottomY: number,
  material: THREE.Material,
  radial = 40
): THREE.Mesh {
  const height = Math.abs(topY - bottomY);
  const geometry = new THREE.CylinderGeometry(
    radius,
    radius,
    height,
    radial,
    1,
    true,
    Math.PI / 2,
    Math.PI
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(WELL.x, (topY + bottomY) / 2, WELL.z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** 水平或倾斜的短管，用来画表管、控制管线 */
function pipeBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  radius: number,
  material: THREE.Material
): THREE.Mesh {
  const direction = new THREE.Vector3().subVectors(b, a);
  const length = direction.length();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, length, 8),
    material
  );
  mesh.position.copy(a).addScaledVector(direction, 0.5);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize()
  );
  return mesh;
}

export function createWell(): WellParts {
  const group = new THREE.Group();
  group.name = "well";

  const casingGroup = new THREE.Group();
  const cementGroup = new THREE.Group();
  const tubingGroup = new THREE.Group();
  group.add(casingGroup, cementGroup, tubingGroup);

  const pickables: THREE.Object3D[] = [];
  const casingLabels: CSS2DObject[] = [];
  const cementLabels: CSS2DObject[] = [];
  const tubingLabels: CSS2DObject[] = [];

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: PALETTE.wallRing,
    metalness: 0.65,
    roughness: 0.42,
    side: THREE.DoubleSide,
  });
  const cementMaterial = new THREE.MeshStandardMaterial({
    color: PALETTE.cement,
    roughness: 0.97,
    metalness: 0,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const tubingMaterial = new THREE.MeshStandardMaterial({
    color: PALETTE.tubing,
    metalness: 0.72,
    roughness: 0.32,
    side: THREE.DoubleSide,
  });
  const rubberMaterial = new THREE.MeshStandardMaterial({
    color: "#3A3B3C",
    roughness: 0.92,
    metalness: 0.05,
  });
  const lineMaterial = new THREE.MeshStandardMaterial({
    color: "#E3B23C",
    metalness: 0.08,
    roughness: 0.55,
    emissive: new THREE.Color("#3A2A00"),
    emissiveIntensity: 0.35,
  });
  const shotMaterial = new THREE.MeshStandardMaterial({
    color: "#C9924A",
    roughness: 0.7,
    metalness: 0.2,
    emissive: new THREE.Color("#4A2C05"),
    emissiveIntensity: 0.4,
  });

  // ---- 套管程序：每层套管 + 水泥环 + 壁厚环 ----
  CASINGS.forEach((spec) => {
    const casingMaterial = new THREE.MeshStandardMaterial({
      color: spec.color,
      metalness: 0.7,
      roughness: 0.34,
      side: THREE.DoubleSide,
    });

    const topY = spec.comeOut;
    const bottomY = depthY(spec.shoeDepth);

    const shell = halfShell(spec.radius, topY, bottomY, casingMaterial);
    shell.name = `casing-${spec.key}`;
    shell.userData.kind = "casing";
    shell.userData.info = {
      title: spec.name,
      tag: "套管程序",
      rows: [
        { label: "规格", value: `${spec.size} · ${spec.diameter}` },
        { label: "钢级", value: spec.grade },
        { label: "壁厚", value: spec.wall },
        { label: "下深", value: `${spec.shoeDepth} m` },
        {
          label: "水泥返深",
          value: spec.cementTop === 0 ? "返至地面" : `${spec.cementTop} m`,
        },
      ],
    } satisfies PartInfo;
    casingGroup.add(shell);
    pickables.push(shell);

    const topRing = new THREE.Mesh(
      new THREE.RingGeometry(spec.radius - 0.22, spec.radius, 26, 1, 0, Math.PI).rotateX(
        -Math.PI / 2
      ),
      wallMaterial
    );
    topRing.position.set(WELL.x, topY, WELL.z);
    topRing.raycast = () => {};
    casingGroup.add(topRing);

    const cementTop = spec.cementTop === 0 ? 0.05 : depthY(spec.cementTop);
    const cement = halfShell(
      spec.radius + 0.3,
      cementTop,
      bottomY - 0.1,
      cementMaterial
    );
    cement.name = `cement-${spec.key}`;
    cement.userData.kind = "cement";
    cement.userData.info = {
      title: "水泥环",
      tag: `封固 · ${spec.name}`,
      rows: [
        { label: "封固对象", value: `${spec.name}与井壁环空` },
        {
          label: "水泥返深",
          value: spec.cementTop === 0 ? "返至地面" : `${spec.cementTop} m`,
        },
        {
          label: "封固长度",
          value: `${spec.shoeDepth - spec.cementTop} m`,
        },
        { label: "作用", value: "封隔地层流体、支撑套管" },
      ],
    } satisfies PartInfo;
    cementGroup.add(cement);
    pickables.push(cement);

    const label = new CSS2DObject(
      makeChipLabel(
        `${spec.name} ${spec.size} · ${spec.shoeDepth} m`,
        spec.color
      )
    );
    label.position.set(WELL.x + 8.2, depthY(spec.shoeDepth), WELL.z);
    label.center.set(0, 0.5);
    casingGroup.add(label);
    casingLabels.push(label);

    if (spec.key === "production") {
      const cementLabel = new CSS2DObject(
        makeChipLabel("水泥环 1200–1778 m", PALETTE.cement)
      );
      cementLabel.position.set(WELL.x + 9.2, depthY(1400), WELL.z);
      cementLabel.center.set(0, 0.5);
      cementGroup.add(cementLabel);
      cementLabels.push(cementLabel);
    }
  });

  // ---- 生产油管 ----
  const tubingTop = 1.1;
  const tubingBottom = depthY(TUBING.bottom);
  const tubingShell = halfShell(
    TUBING.radius,
    tubingTop,
    tubingBottom,
    tubingMaterial,
    28
  );
  tubingShell.name = "tubing";
  tubingShell.userData.kind = "tubing";
  tubingShell.userData.info = {
    title: TUBING.name,
    tag: "生产管柱",
    rows: [
      { label: "规格", value: `${TUBING.size} · ${TUBING.diameter}` },
      { label: "钢级", value: TUBING.grade },
      { label: "壁厚", value: TUBING.wall },
      { label: "下深", value: `${TUBING.bottom} m` },
      { label: "内径", value: "φ76.0 mm" },
    ],
  } satisfies PartInfo;
  tubingGroup.add(tubingShell);
  pickables.push(tubingShell);

  // 尾管与喇叭口
  const tail = halfShell(
    0.82,
    depthY(TUBING.bottom),
    depthY(TAIL_BOTTOM),
    tubingMaterial,
    24
  );
  tail.userData.kind = "tubing";
  tail.userData.info = {
    title: "尾管喇叭口",
    tag: "生产管柱",
    rows: [
      { label: "下深", value: `${TAIL_BOTTOM} m` },
      { label: "作用", value: "扩大进液面积、引导流体入井" },
    ],
  } satisfies PartInfo;
  tubingGroup.add(tail);
  pickables.push(tail);

  const bell = new THREE.Mesh(
    new THREE.CylinderGeometry(
      0.82,
      1.35,
      1.4,
      24,
      1,
      true,
      Math.PI / 2,
      Math.PI
    ),
    tubingMaterial
  );
  bell.position.set(WELL.x, depthY(TAIL_BOTTOM) + 0.7, WELL.z);
  bell.castShadow = true;
  bell.name = "bell-mouth";
  bell.raycast = () => {};
  tubingGroup.add(bell);

  // 油管接箍：每 60 m 一道，用实例化保住 draw call
  const couplingDepth: number[] = [];
  for (let depth = 100; depth < TUBING.bottom - 20; depth += 60) {
    couplingDepth.push(depth);
  }
  const couplingGeometry = new THREE.CylinderGeometry(1.04, 1.04, 0.14, 20);
  const couplingMaterial = new THREE.MeshStandardMaterial({
    color: "#B9C4CB",
    metalness: 0.6,
    roughness: 0.38,
  });
  const couplingMesh = new THREE.InstancedMesh(
    couplingGeometry,
    couplingMaterial,
    couplingDepth.length
  );
  const dummy = new THREE.Object3D();
  couplingDepth.forEach((depth, i) => {
    dummy.position.set(WELL.x, depthY(depth), WELL.z);
    dummy.updateMatrix();
    couplingMesh.setMatrixAt(i, dummy.matrix);
  });
  couplingMesh.instanceMatrix.needsUpdate = true;
  couplingMesh.raycast = () => {};
  tubingGroup.add(couplingMesh);

  // ---- 封隔器 ----
  const packerY = depthY(PACKER_DEPTH);
  const packer = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.2, 0.9, 28),
    rubberMaterial
  );
  packer.position.set(WELL.x, packerY, WELL.z);
  packer.castShadow = true;
  packer.userData.kind = "packer";
  packer.userData.info = {
    title: "封隔器",
    tag: "生产管柱",
    rows: [
      { label: "坐封深度", value: `${PACKER_DEPTH} m` },
      { label: "类型", value: "压缩式单管封隔器" },
      { label: "作用", value: "封隔油套环空、保护套管" },
    ],
  } satisfies PartInfo;
  tubingGroup.add(packer);
  pickables.push(packer);

  [-0.65, 0.65].forEach((offset) => {
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(2.32, 2.32, 0.18, 28),
      wallMaterial
    );
    ring.position.set(WELL.x, packerY + offset, WELL.z);
    ring.raycast = () => {};
    ring.castShadow = true;
    tubingGroup.add(ring);
  });

  // ---- 井下安全阀与控制管线 ----
  const sssvDepth = 300;
  const sssv = new THREE.Mesh(
    new THREE.CylinderGeometry(1.16, 1.16, 1.2, 20),
    wallMaterial
  );
  sssv.position.set(WELL.x, depthY(sssvDepth), WELL.z);
  sssv.castShadow = true;
  sssv.userData.kind = "sssv";
  sssv.userData.info = {
    title: "井下安全阀",
    tag: "生产管柱",
    rows: [
      { label: "下深", value: `${sssvDepth} m` },
      { label: "类型", value: "地面控制型流动安全阀" },
      { label: "控制方式", value: "液压控制管线" },
    ],
  } satisfies PartInfo;
  tubingGroup.add(sssv);
  pickables.push(sssv);

  const controlLine = pipeBetween(
    new THREE.Vector3(WELL.x + 1.35, 0.9, WELL.z),
    new THREE.Vector3(WELL.x + 1.35, depthY(sssvDepth), WELL.z),
    0.06,
    lineMaterial
  );
  controlLine.raycast = () => {};
  tubingGroup.add(controlLine);

  // ---- 射孔：储层段两簇，孔眼沿径向打穿水泥环 ----
  const perfGroup = new THREE.Group();
  const shotGeometry = new THREE.CylinderGeometry(0.13, 0.13, 2.8, 6);
  const shotInfo: PartInfo = {
    title: "射孔段",
    tag: "完井",
    rows: [
      { label: "射孔井段", value: `${PERF_TOP}–${PERF_BOTTOM} m` },
      { label: "孔密", value: "16 孔/m" },
      { label: "相位", value: "60° 螺旋布孔" },
      { label: "孔径", value: "φ10 mm" },
    ],
  };
  [1717, 1745].forEach((depth) => {
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const direction = new THREE.Vector3(
        Math.sin(angle),
        0,
        Math.cos(angle)
      );
      // 朝正前方的孔眼会飞出剖切面，只保留打向槽壁与地层的
      if (direction.z > 0.15) continue;
      const shot = new THREE.Mesh(shotGeometry, shotMaterial);
      shot.position
        .set(WELL.x, depthY(depth), WELL.z)
        .addScaledVector(direction, 3.9);
      shot.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction
      );
      shot.userData.kind = "perforation";
      shot.userData.info = shotInfo;
      perfGroup.add(shot);
      pickables.push(shot);
    }
  });
  tubingGroup.add(perfGroup);

  const tubingLabel = new CSS2DObject(
    makeChipLabel(`生产油管 ${TUBING.size}`, TUBING.color)
  );
  tubingLabel.position.set(WELL.x + 8.2, depthY(500), WELL.z);
  tubingLabel.center.set(0, 0.5);
  tubingGroup.add(tubingLabel);
  tubingLabels.push(tubingLabel);

  const packerLabel = new CSS2DObject(
    makeChipLabel(`封隔器 ${PACKER_DEPTH} m`, "#3A3B3C")
  );
  packerLabel.position.set(WELL.x + 8.2, packerY - 1.4, WELL.z);
  packerLabel.center.set(0, 0.5);
  tubingGroup.add(packerLabel);
  tubingLabels.push(packerLabel);

  const perfLabel = new CSS2DObject(
    makeChipLabel(`射孔段 ${PERF_TOP}–${PERF_BOTTOM} m`, PALETTE.oil)
  );
  perfLabel.position.set(WELL.x + 9.2, depthY(1731), WELL.z);
  perfLabel.center.set(0, 0.5);
  tubingGroup.add(perfLabel);
  tubingLabels.push(perfLabel);

  let casingOn = true;
  let cementOn = true;
  let tubingOn = true;
  let labelsOn = true;

  const sync = () => {
    casingGroup.visible = casingOn;
    cementGroup.visible = cementOn;
    tubingGroup.visible = tubingOn;
    casingLabels.forEach((label) => {
      label.visible = labelsOn && casingOn;
    });
    cementLabels.forEach((label) => {
      label.visible = labelsOn && cementOn;
    });
    tubingLabels.forEach((label) => {
      label.visible = labelsOn && tubingOn;
    });
  };

  return {
    group,
    pickables,
    labels: [...casingLabels, ...cementLabels, ...tubingLabels],
    setCasingVisible(visible: boolean) {
      casingOn = visible;
      sync();
    },
    setCementVisible(visible: boolean) {
      cementOn = visible;
      sync();
    },
    setTubingVisible(visible: boolean) {
      tubingOn = visible;
      sync();
    },
    setLabelsVisible(visible: boolean) {
      labelsOn = visible;
      sync();
    },
  };
}
