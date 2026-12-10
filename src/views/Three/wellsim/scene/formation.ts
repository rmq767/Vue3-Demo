import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { makeChipLabel } from "../core/label";
import { createGrainTexture } from "../core/texture";
import { depthY, PALETTE, SCENE, STRATA, WELL, type Stratum } from "../core/tokens";
import type { PartInfo } from "../core/types";

export interface FormationLayer {
  stratum: Stratum;
  topDepth: number;
  bottomDepth: number;
  material: THREE.MeshStandardMaterial;
  meshes: THREE.Mesh[];
  label: CSS2DObject;
}

export interface Formation {
  group: THREE.Group;
  layers: FormationLayer[];
  pickables: THREE.Object3D[];
  labels: CSS2DObject[];
  setVisible(visible: boolean): void;
  setLabelsVisible(visible: boolean): void;
}

const HALF_WIDTH = SCENE.width / 2;
const HALF_NOTCH = SCENE.notchWidth / 2;
const BACK_FACE = -SCENE.notchDepth;

/**
 * 地层剖面：每层拆成左、右、后三块，围出一条正对镜头的剖切槽，
 * 井筒就立在这条槽里，前后不被岩体遮挡，又能看出埋深与层位。
 */
export function createFormation(): Formation {
  const group = new THREE.Group();
  group.name = "formation";

  const strataGroup = new THREE.Group();
  strataGroup.name = "strata";
  group.add(strataGroup);

  const layers: FormationLayer[] = [];
  const pickables: THREE.Object3D[] = [];
  const labels: CSS2DObject[] = [];

  const leftWidth = HALF_WIDTH - HALF_NOTCH;
  const backWidth = SCENE.notchWidth;
  const backDepth = SCENE.blockDepth + BACK_FACE;

  let topDepth = 0;
  STRATA.forEach((stratum) => {
    const bottomDepth = topDepth + stratum.thickness;
    const yTop = depthY(topDepth);
    const yBottom = depthY(bottomDepth);
    const height = yTop - yBottom;
    const yMid = (yTop + yBottom) / 2;

    const material = new THREE.MeshStandardMaterial({
      color: stratum.color,
      map: createGrainTexture(8, Math.max(1.2, stratum.thickness * 0.018)),
      roughness: 0.96,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    if (stratum.reservoir) {
      material.emissive = new THREE.Color("#4A2C05");
      material.emissiveIntensity = 0.28;
    }

    const info: PartInfo = {
      title: stratum.name,
      tag: "地层",
      rows: [
        { label: "层顶埋深", value: `${topDepth} m` },
        { label: "层底埋深", value: `${bottomDepth} m` },
        { label: "层厚", value: `${stratum.thickness} m` },
        {
          label: "岩性",
          value: stratum.reservoir ? "含油砂岩（孔隙型）" : stratum.name,
        },
        ...(stratum.reservoir
          ? [{ label: "含油饱和度", value: "62 %" }]
          : []),
      ],
    };

    const edgeMaterial = new THREE.LineBasicMaterial({
      color: new THREE.Color(stratum.color).multiplyScalar(0.45),
      transparent: true,
      opacity: 0.35,
    });

    const meshes: THREE.Mesh[] = [];
    const boxes: [number, number, number, number, number, number][] = [
      // 宽、高、深、x、y、z
      [leftWidth, height, SCENE.blockDepth, -(HALF_WIDTH + HALF_NOTCH) / 2, yMid, -SCENE.blockDepth / 2],
      [leftWidth, height, SCENE.blockDepth, (HALF_WIDTH + HALF_NOTCH) / 2, yMid, -SCENE.blockDepth / 2],
      [backWidth, height, backDepth, 0, yMid, BACK_FACE - backDepth / 2],
    ];

    boxes.forEach(([w, h, d, x, y, z]) => {
      const geometry = new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      mesh.userData.kind = "stratum";
      mesh.userData.info = info;

      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry),
        edgeMaterial
      );
      // 分界线只做视觉分层，屏蔽 raycast 后拾取始终落在实体层上
      edges.raycast = () => {};
      mesh.add(edges);

      strataGroup.add(mesh);
      pickables.push(mesh);
      meshes.push(mesh);
    });

    const label = new CSS2DObject(
      makeChipLabel(stratum.name, stratum.color)
    );
    // 靠右缘、文字向左展开，避免标注越过右侧面板
    label.position.set(HALF_WIDTH - 1.5, yMid, 0.3);
    label.center.set(1, 0.5);
    strataGroup.add(label);
    labels.push(label);

    layers.push({
      stratum,
      topDepth,
      bottomDepth,
      material,
      meshes,
      label,
    });
    topDepth = bottomDepth;
  });

  // ---- 地表覆土与井口平台：地层关掉也保留，采油树不能悬空 ----
  const surfaceGroup = new THREE.Group();
  surfaceGroup.name = "surface";

  const soil = new THREE.Mesh(
    new THREE.BoxGeometry(SCENE.width + 2, SCENE.surface, SCENE.blockDepth + 2),
    new THREE.MeshStandardMaterial({
      color: PALETTE.ground,
      map: createGrainTexture(14, 14),
      roughness: 0.98,
      metalness: 0,
    })
  );
  soil.position.set(0, -SCENE.surface / 2, -SCENE.blockDepth / 2);
  soil.receiveShadow = true;
  soil.castShadow = true;
  surfaceGroup.add(soil);

  const pad = new THREE.Mesh(
    new THREE.CylinderGeometry(7.6, 7.6, 0.36, 48),
    new THREE.MeshStandardMaterial({
      color: "#AEB5B8",
      map: createGrainTexture(6, 6),
      roughness: 0.98,
      metalness: 0.02,
    })
  );
  pad.position.set(WELL.x, 0.18, WELL.z);
  pad.receiveShadow = true;
  pad.castShadow = true;
  pad.userData.kind = "pad";
  pad.userData.info = {
    title: "井口平台",
    tag: "地面工程",
    rows: [
      { label: "井号", value: "川中-07 井" },
      { label: "完钻井深", value: "1780 m" },
      { label: "地面高程", value: "486.2 m" },
      { label: "井口装置", value: "70 MPa 采油树" },
    ],
  } satisfies PartInfo;
  surfaceGroup.add(pad);
  pickables.push(pad);

  const safetyRing = new THREE.Mesh(
    new THREE.TorusGeometry(5.8, 0.09, 8, 48),
    new THREE.MeshStandardMaterial({
      color: "#C9A227",
      roughness: 0.7,
      metalness: 0.15,
    })
  );
  safetyRing.rotation.x = -Math.PI / 2;
  safetyRing.position.set(WELL.x, 0.38, WELL.z);
  safetyRing.raycast = () => {};
  surfaceGroup.add(safetyRing);

  group.add(surfaceGroup);

  let labelsOn = true;
  let strataOn = true;

  const sync = () => {
    strataGroup.visible = strataOn;
    labels.forEach((label) => {
      label.visible = labelsOn && strataOn;
    });
  };

  return {
    group,
    layers,
    pickables,
    labels,
    setVisible(visible: boolean) {
      strataOn = visible;
      sync();
    },
    setLabelsVisible(visible: boolean) {
      labelsOn = visible;
      sync();
    },
  };
}
