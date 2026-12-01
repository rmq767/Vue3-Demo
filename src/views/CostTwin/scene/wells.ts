/**
 * 三维井筒：井眼轨迹 + 套管 + 完井段 + 井口装置 + 工程标注
 *
 * 另有一份"剖面投影"井筒：剖切模式下贴在地层剖面上，
 * 保证井眼与层界在同一平面内可读，避免被实体地层遮挡。
 */
import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { WELL_TYPE_LABEL, type WellRuntime, type WellType } from "../data/wells";

const WELL_COLOR: Record<WellType, string> = {
  vertical: "#0B6E99",
  directional: "#2F7A5E",
  horizontal: "#C2622A",
};

const SELECTED_COLOR = "#E0532F";

export interface WellVisual {
  well: WellRuntime;
  group: THREE.Group;
  label: CSS2DObject;
  setSelected(on: boolean): void;
}

export interface WellsVisual {
  group: THREE.Group;
  visuals: WellVisual[];
  picks: THREE.Mesh[];
  setSelected(id: string | null): void;
  setLabelsVisible(visible: boolean): void;
  setProjection(z: number | null): void;
  wellhead(well: WellRuntime): THREE.Vector3;
  dispose(): void;
}

function pathCurve(well: WellRuntime, flat = false): THREE.CatmullRomCurve3 {
  const points = well.path.map(
    (point) => new THREE.Vector3(point.x, point.y, flat ? 0 : point.z),
  );
  return new THREE.CatmullRomCurve3(points, false, "centripetal", 0.02);
}

function buildWellhead(well: WellRuntime): THREE.Group {
  const group = new THREE.Group();
  const y = well.groundElev;
  const padMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#AEBCC2"),
    roughness: 0.86,
    metalness: 0.08,
  });
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(120, 132, 14, 24), padMaterial);
  pad.position.set(well.x, y + 5, well.z);
  group.add(pad);

  const baseMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#5C6F79"),
    roughness: 0.6,
    metalness: 0.35,
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(70, 24, 70), baseMaterial);
  base.position.set(well.x, y + 24, well.z);
  group.add(base);

  const treeMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#B07A3C"),
    roughness: 0.45,
    metalness: 0.5,
  });
  const tree = new THREE.Mesh(new THREE.CylinderGeometry(16, 20, 56, 10), treeMaterial);
  tree.position.set(well.x, y + 64, well.z);
  group.add(tree);

  return group;
}

export function createWells(wells: WellRuntime[]): WellsVisual {
  const group = new THREE.Group();
  group.name = "cost-wells";
  const labelGroup = new THREE.Group();
  const projectionGroup = new THREE.Group();
  projectionGroup.visible = false;
  group.add(labelGroup);
  group.add(projectionGroup);

  const visuals: WellVisual[] = [];
  const picks: THREE.Mesh[] = [];
  const flatMaterials: { material: THREE.MeshBasicMaterial; well: WellRuntime }[] = [];
  let selectedId: string | null = null;

  wells.forEach((well) => {
    const wellGroup = new THREE.Group();
    wellGroup.name = `well-${well.id}`;
    const baseColor = new THREE.Color(WELL_COLOR[well.type]);
    const curve = pathCurve(well);

    const tubeMaterial = new THREE.MeshStandardMaterial({
      color: baseColor.clone(),
      roughness: 0.42,
      metalness: 0.22,
      emissive: baseColor.clone(),
      emissiveIntensity: 0.18,
    });
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(96, well.path.length), 14, 8, false),
      tubeMaterial,
    );
    wellGroup.add(tube);

    const casingMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color("#E8F2F6"),
      roughness: 0.7,
      metalness: 0.05,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const casing = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(64, Math.floor(well.path.length / 2)), 40, 8, false),
      casingMaterial,
    );
    wellGroup.add(casing);

    // 完井段：最后 240 m 用暖色加粗，对应试油/压裂投入
    const completionPoints = well.path
      .filter((point) => point.md >= well.td - 240)
      .map((point) => new THREE.Vector3(point.x, point.y, point.z));
    if (completionPoints.length > 3) {
      const completionCurve = new THREE.CatmullRomCurve3(completionPoints, false, "centripetal", 0.02);
      const completionMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color("#C2622A"),
        roughness: 0.45,
        metalness: 0.15,
        emissive: new THREE.Color("#C2622A"),
        emissiveIntensity: 0.25,
      });
      const completion = new THREE.Mesh(
        new THREE.TubeGeometry(completionCurve, 64, 17, 8, false),
        completionMaterial,
      );
      wellGroup.add(completion);
    }

    wellGroup.add(buildWellhead(well));

    // 透明拾取体：半径放大，提高细长井眼的命中率
    const pickMaterial = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const pick = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(48, Math.floor(well.path.length / 2)), 52, 5, false),
      pickMaterial,
    );
    pick.userData.wellId = well.id;
    wellGroup.add(pick);
    picks.push(pick);

    group.add(wellGroup);

    // 剖面投影井筒：压平到 z=0 的平面，整体再平移到剖切位置
    const flatMaterial = new THREE.MeshBasicMaterial({ color: baseColor.clone() });
    const flatMesh = new THREE.Mesh(
      new THREE.TubeGeometry(pathCurve(well, true), 120, 10, 6, false),
      flatMaterial,
    );
    projectionGroup.add(flatMesh);
    flatMaterials.push({ material: flatMaterial, well });

    const headMaterial = new THREE.MeshBasicMaterial({ color: baseColor.clone() });
    const head = new THREE.Mesh(new THREE.CircleGeometry(46, 18), headMaterial);
    head.position.set(well.x, well.groundElev, 0);
    projectionGroup.add(head);
    flatMaterials.push({ material: headMaterial, well });

    const element = document.createElement("div");
    element.className = "ct-well-label";
    element.innerHTML = `<i style="background:${WELL_COLOR[well.type]}"></i><div><strong>${
      well.name
    }</strong><span>${WELL_TYPE_LABEL[well.type]} · ${Math.round(well.td)} m</span></div>`;
    const label = new CSS2DObject(element);
    label.position.set(well.x, well.groundElev + 150, well.z);
    label.center.set(0.5, 1);
    labelGroup.add(label);

    const visual: WellVisual = {
      well,
      group: wellGroup,
      label,
      setSelected: (on: boolean) => {
        const color = on ? new THREE.Color(SELECTED_COLOR) : baseColor;
        tubeMaterial.color.copy(color);
        tubeMaterial.emissive.copy(color);
        tubeMaterial.emissiveIntensity = on ? 0.55 : 0.18;
        casingMaterial.opacity = on ? 0.34 : 0.16;
        casingMaterial.color.set(on ? SELECTED_COLOR : "#E8F2F6");
        element.classList.toggle("is-active", on);
        const dot = element.querySelector("i") as HTMLElement | null;
        if (dot) dot.style.background = on ? SELECTED_COLOR : WELL_COLOR[well.type];
        flatMaterials
          .filter((item) => item.well.id === well.id)
          .forEach((item) => item.material.color.copy(color));
      },
    };
    visuals.push(visual);
  });

  const applySelection = () => {
    visuals.forEach((visual) => visual.setSelected(visual.well.id === selectedId));
  };

  return {
    group,
    visuals,
    picks,
    setSelected: (id: string | null) => {
      selectedId = id;
      applySelection();
    },
    setLabelsVisible: (visible: boolean) => {
      visuals.forEach((visual) => {
        visual.label.visible = visible;
      });
    },
    setProjection: (z: number | null) => {
      const projecting = z !== null;
      projectionGroup.visible = projecting;
      if (z !== null) projectionGroup.position.z = z + 4;
      visuals.forEach((visual, index) => {
        visual.group.visible = !projecting;
        visual.label.position.z = projecting ? (z as number) + 4 : visual.well.z;
        // 剖面模式下井口挤在同一平面：标签收成单行，并错两行
        visual.label.element.classList.toggle("is-compact", projecting);
        visual.label.position.y =
          visual.well.groundElev + 150 + (projecting ? (index % 2) * 340 : 0);
      });
    },
    wellhead: (well: WellRuntime) =>
      new THREE.Vector3(well.x, well.groundElev + 40, well.z),
    dispose: () => {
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
