import * as THREE from "three";
import type { FieldData, Pipeline } from "../data/types";
import type { SceneMaterials } from "../fx/materials";
import type { ScenePalette } from "../styles/tokens";

export interface PipelineSystem {
  group: THREE.Group;
  pickables: THREE.Object3D[];
  update(time: number, range?: number): void;
  refresh(field: FieldData): void;
  setSelected(id: string | null): void;
  /** 跟随填充：progress 0–1 控制实线从起点推进的比例；null 清除填充并恢复短带。 */
  setFollow(id: string | null, progress?: number): void;
  applyTheme(palette: ScenePalette): void;
  dispose(): void;
}

interface PipelineMesh {
  pipeline: Pipeline;
  mesh: THREE.Mesh;
  casing: THREE.Mesh;
  baseMaterial: THREE.Material;
  casingMaterial: THREE.MeshBasicMaterial;
  flow: THREE.Mesh;
  flowMaterial: THREE.MeshBasicMaterial;
  flowTexture: THREE.Texture;
  fill: THREE.Mesh;
  fillMaterial: THREE.MeshBasicMaterial;
  emptyMaterial: THREE.MeshBasicMaterial;
  flowSpeed: number;
  flowPhase: number;
}

/** 流动短带在管长方向上的间距（米）。 */
const FLOW_DASH_METERS = 130;
/** 短带走完一轮的频次（每秒循环数）：气快水慢。 */
const FLOW_SPEED_GAS = 0.7;
const FLOW_SPEED_WATER = 0.45;
/** 视距超过起点后流动短带淡出，避免远景摩尔纹。 */
const FLOW_FADE_START = 24_000;
const FLOW_FADE_END = 44_000;
/** 管体与填充层共用的细分。 */
const TUBE_SEGMENTS = 72;
const TUBE_RADIAL = 6;
/** 填充遮罩纹理宽度：用 alphaMap 连续裁剪，避免按管段阶梯式推进。 */
const FILL_TEX_WIDTH = 256;
const FILL_EDGE = 0.012;

function baseMaterial(materials: SceneMaterials, pipeline: Pipeline): THREE.Material {
  if (pipeline.status === "maintenance") return materials.pipeMaintenance;
  if (pipeline.status === "stopped") return materials.pipeStopped;
  return pipeline.medium === "water" ? materials.pipeWater : materials.pipeGas;
}

/** 填充段压暗介质色，未填充段接近浅色，深浅对比拉开后才读作“充满”。 */
function fillColor(palette: ScenePalette, pipeline: Pipeline): THREE.Color {
  const base = new THREE.Color(
    pipeline.medium === "water" ? palette.pipeWater : palette.pipeGas,
  );
  return base.offsetHSL(0, 0, -0.06);
}

function emptyColor(palette: ScenePalette, pipeline: Pipeline): THREE.Color {
  const base = new THREE.Color(
    pipeline.medium === "water" ? palette.pipeWater : palette.pipeGas,
  );
  return base.lerp(new THREE.Color(palette.pipeFlow), 0.95);
}

/** 填充遮罩：progress 之前全亮、前沿留一小段软边，纹理连续插值。 */
function writeFillTexture(texture: THREE.DataTexture, progress: number): void {
  const data = texture.image.data as Uint8ClampedArray;
  for (let i = 0; i < FILL_TEX_WIDTH; i += 1) {
    const u = (i + 0.5) / FILL_TEX_WIDTH;
    let alpha = 0;
    if (u <= progress) {
      const edge = progress - FILL_EDGE;
      alpha = u <= edge ? 1 : Math.max(0, (progress - u) / FILL_EDGE);
    }
    const value = Math.round(alpha * 255);
    const offset = i * 4;
    data[offset] = value;
    data[offset + 1] = value;
    data[offset + 2] = value;
    data[offset + 3] = 255;
  }
  texture.needsUpdate = true;
}

/** 一维短带纹理：前 42% 为亮带，两端留软边，沿 uv.x 平铺即得到流动虚线。 */
function createDashTexture(): THREE.DataTexture {
  const width = 128;
  const data = new Uint8Array(width * 4);
  const bandEnd = 0.42;
  const edge = 0.06;
  for (let i = 0; i < width; i += 1) {
    const u = (i + 0.5) / width;
    let alpha = 1;
    if (u >= bandEnd) alpha = 0;
    else if (u < edge) alpha = u / edge;
    else if (u > bandEnd - edge) alpha = (bandEnd - u) / edge;
    const value = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
    const offset = i * 4;
    data[offset] = value;
    data[offset + 1] = value;
    data[offset + 2] = value;
    data[offset + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, width, 1, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export function createPipelineSystem(
  field: FieldData,
  materials: SceneMaterials,
  heightAt: (x: number, z: number) => number,
  palette: ScenePalette,
): PipelineSystem {
  const group = new THREE.Group();
  group.name = "pipelines";
  const pickables: THREE.Object3D[] = [];
  const meshes: PipelineMesh[] = [];
  let selectedId: string | null = null;
  let fillId: string | null = null;
  let lastFlowTime: number | null = null;
  let flowBaseOpacity = palette.pipeFlowOpacity;
  let rangeFade = 1;
  // 尊重系统“减少动态效果”：只保留静态虚线，不滚动。
  const reduceMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const dashTexture = createDashTexture();
  const fillTexture = new THREE.DataTexture(
    new Uint8Array(FILL_TEX_WIDTH * 4),
    FILL_TEX_WIDTH,
    1,
    THREE.RGBAFormat,
  );
  fillTexture.wrapS = THREE.ClampToEdgeWrapping;
  fillTexture.wrapT = THREE.ClampToEdgeWrapping;
  fillTexture.magFilter = THREE.LinearFilter;
  fillTexture.minFilter = THREE.LinearFilter;
  fillTexture.generateMipmaps = false;
  writeFillTexture(fillTexture, 0);

  const resetFill = (): void => {
    if (fillId) {
      const entry = meshes.find((item) => item.pipeline.id === fillId);
      if (entry) {
        entry.mesh.material =
          selectedId === entry.pipeline.id ? materials.pipeSelected : entry.baseMaterial;
      }
    }
    fillId = null;
    for (const entry of meshes) {
      entry.fill.visible = false;
      entry.fill.userData.progress = 0;
      entry.flow.visible = entry.pipeline.status === "running";
    }
  };

  for (const pipeline of field.pipelines) {
    const points = pipeline.path.map(
      (point) => new THREE.Vector3(point.x, heightAt(point.x, point.z) + 5, point.z),
    );
    if (points.length < 2) continue;
    const curve = new THREE.CatmullRomCurve3(points);
    // 实际管径只有 DN300–450，但按真实比例在 10 km 视距下不足 1px，只能适度夸张。
    const radius = pipeline.medium === "water" ? 3.6 : 4.2;
    const geometry = new THREE.TubeGeometry(curve, TUBE_SEGMENTS, radius, TUBE_RADIAL, false);
    const material = baseMaterial(materials, pipeline);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = pipeline.id;
    mesh.userData.id = pipeline.id;
    mesh.userData.kind = "pipeline";
    group.add(mesh);
    pickables.push(mesh);

    // BackSide 放大的深色外壳做出制图描边，让管线在卫星影像上保持清晰边缘。
    const casingMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(palette.pipeCasing),
      transparent: true,
      opacity: palette.pipeCasingOpacity,
      side: THREE.BackSide,
      depthWrite: false,
    });
    const casing = new THREE.Mesh(
      new THREE.TubeGeometry(curve, TUBE_SEGMENTS, radius + 1.4, TUBE_RADIAL, false),
      casingMaterial,
    );
    casing.name = `${pipeline.id}-casing`;
    casing.renderOrder = 1;
    group.add(casing);

    // 流动层：比管体略粗的透明管 + 滚动短带，方向由 from 指向 to。
    const flowTexture = dashTexture.clone();
    flowTexture.repeat.set(
      Math.max(2, Math.round(curve.getLength() / FLOW_DASH_METERS)),
      1,
    );
    const flowMaterial = new THREE.MeshBasicMaterial({
      color: new THREE.Color(palette.pipeFlow),
      transparent: true,
      opacity: palette.pipeFlowOpacity,
      alphaMap: flowTexture,
      depthWrite: false,
    });
    const flow = new THREE.Mesh(
      new THREE.TubeGeometry(curve, TUBE_SEGMENTS, radius + 0.9, TUBE_RADIAL, false),
      flowMaterial,
    );
    flow.name = `${pipeline.id}-flow`;
    flow.renderOrder = 2;
    flow.visible = pipeline.status === "running";
    group.add(flow);

    // 跟随填充层：深色介质 + 连续 alphaMap 裁切，未填充段由浅色管体承接。
    const fillMaterial = new THREE.MeshBasicMaterial({
      color: fillColor(palette, pipeline),
      transparent: true,
      opacity: 1,
      alphaMap: fillTexture,
      depthWrite: false,
    });
    const fill = new THREE.Mesh(
      new THREE.TubeGeometry(curve, TUBE_SEGMENTS, radius + 1, TUBE_RADIAL, false),
      fillMaterial,
    );
    fill.name = `${pipeline.id}-fill`;
    fill.renderOrder = 3;
    fill.visible = false;
    fill.userData.progress = 0;
    group.add(fill);

    const emptyMaterial = new THREE.MeshBasicMaterial({
      color: emptyColor(palette, pipeline),
    });

    meshes.push({
      pipeline,
      mesh,
      casing,
      baseMaterial: material,
      casingMaterial,
      flow,
      flowMaterial,
      flowTexture,
      fill,
      fillMaterial,
      emptyMaterial,
      flowSpeed: pipeline.medium === "water" ? FLOW_SPEED_WATER : FLOW_SPEED_GAS,
      flowPhase: 0,
    });
  }

  const applyFlowOpacity = (): void => {
    const opacity = flowBaseOpacity * rangeFade;
    for (const entry of meshes) entry.flowMaterial.opacity = opacity;
  };

  return {
    group,
    pickables,
    update: (time: number, range = 0) => {
      const fade =
        range <= FLOW_FADE_START
          ? 1
          : Math.max(
              0,
              1 - (range - FLOW_FADE_START) / (FLOW_FADE_END - FLOW_FADE_START),
            );
      if (Math.abs(fade - rangeFade) > 0.002) {
        rangeFade = fade;
        applyFlowOpacity();
      }
      const dt =
        lastFlowTime === null ? 0 : Math.min(0.1, Math.max(0, time - lastFlowTime));
      lastFlowTime = time;
      if (reduceMotion) return;
      for (const entry of meshes) {
        if (!entry.flow.visible) continue;
        entry.flowPhase += dt * entry.flowSpeed;
        entry.flowTexture.offset.x = -(entry.flowPhase % 1);
      }
    },
    refresh: (data: FieldData) => {
      for (const entry of meshes) {
        const latest = data.pipelines.find((item) => item.id === entry.pipeline.id);
        if (!latest) continue;
        entry.pipeline = latest;
        entry.baseMaterial = baseMaterial(materials, latest);
        entry.mesh.material =
          latest.id === fillId
            ? entry.emptyMaterial
            : latest.id === selectedId
              ? materials.pipeSelected
              : entry.baseMaterial;
        entry.flow.visible = latest.status === "running" && latest.id !== fillId;
        entry.flowSpeed = latest.medium === "water" ? FLOW_SPEED_WATER : FLOW_SPEED_GAS;
        if (latest.id === fillId && latest.status !== "running") {
          entry.fill.visible = false;
        }
      }
    },
    setSelected: (id: string | null) => {
      selectedId = id;
      if (id !== fillId) resetFill();
      for (const entry of meshes) {
        if (entry.pipeline.id === fillId) continue;
        entry.mesh.material = id === entry.pipeline.id ? materials.pipeSelected : entry.baseMaterial;
      }
    },
    setFollow: (id: string | null, progress = 0) => {
      if (!id) {
        resetFill();
        return;
      }
      if (id !== fillId) resetFill();
      const entry = meshes.find((item) => item.pipeline.id === id);
      if (!entry) {
        resetFill();
        return;
      }
      fillId = id;
      const value = Math.max(0, Math.min(1, progress));
      entry.flow.visible = false;
      entry.mesh.material = entry.emptyMaterial;
      writeFillTexture(fillTexture, value);
      entry.fill.userData.progress = value;
      entry.fill.visible = value > 0;
    },
    applyTheme: (next: ScenePalette) => {
      flowBaseOpacity = next.pipeFlowOpacity;
      meshes.forEach((entry) => {
        entry.casingMaterial.color.set(next.pipeCasing);
        entry.casingMaterial.opacity = next.pipeCasingOpacity;
        entry.flowMaterial.color.set(next.pipeFlow);
        entry.fillMaterial.color.copy(fillColor(next, entry.pipeline));
        entry.emptyMaterial.color.copy(emptyColor(next, entry.pipeline));
      });
      applyFlowOpacity();
    },
    dispose: () => {
      meshes.forEach((entry) => {
        entry.mesh.geometry.dispose();
        entry.casing.geometry.dispose();
        entry.casingMaterial.dispose();
        entry.flow.geometry.dispose();
        entry.flowMaterial.dispose();
        entry.flowTexture.dispose();
        entry.fill.geometry.dispose();
        entry.fillMaterial.dispose();
        entry.emptyMaterial.dispose();
      });
      dashTexture.dispose();
      fillTexture.dispose();
    },
  };
}
