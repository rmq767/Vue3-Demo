import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * 仿真资产查看器。
 *
 * 让 PBR 模型「像真的」有三件事必须做对，缺一件都会显塑料：
 *   1. 环境贴图：金属反射的是环境，没有 environment 的金属只能反射黑；
 *   2. 色调映射：ACES 把高光压回可显示范围，否则高光一片死白；
 *   3. 阴影：没有接触阴影，设备会像贴纸浮在地面上。
 *
 * 页面只负责画 UI，WebGL 的一切都在这里。
 */

export interface LayerInfo {
  id: string;
  lithology: string;
  color: string;
  topDepth: number;
  bottomDepth: number;
  visible: boolean;
}

export interface EquipmentInfo {
  id: string;
  label: string;
  visible: boolean;
}

export interface ModelInfo {
  layers: LayerInfo[];
  equipment: EquipmentInfo[];
  bytes: number;
  loadMs: number;
  nodeCount: number;
  triangles: number;
  imageCount: number;
}

export interface ViewerStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  textures: number;
}

export interface PickInfo {
  title: string;
  subtitle: string;
  rows: { label: string; value: string }[];
}

export interface Viewer {
  load(url: string): Promise<ModelInfo>;
  setVisible(id: string, visible: boolean): void;
  setAutoRotate(on: boolean): void;
  resetView(): void;
  focusEquipment(): void;
  stats(): ViewerStats;
  onPick(listener: (info: PickInfo | null) => void): void;
  dispose(): void;
}

const PALETTE = {
  canvas: "#E9EEF2",
  select: "#D4582B",
};

const MAX_DPR = 1.5;

export function createViewer(host: HTMLElement): Viewer {
  const getSize = () => ({
    width: host.clientWidth || 1,
    height: host.clientHeight || 1,
  });
  const { width, height } = getSize();

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
    stencil: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // ACES + sRGB 输出：金属高光才不会烧成白斑，暗部也不会糊成黑块
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.canvas);

  // 环境贴图：用一个内置的「摄影棚」场景烘一张 PMREM，金属立刻有反射层次
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = environment;

  const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 400);
  camera.position.set(18, 12, 20);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.86;
  controls.minDistance = 1.2;
  controls.maxDistance = 90;
  controls.autoRotateSpeed = 0.45;
  controls.target.set(0, -1.5, 0);

  // 主光负责阴影方向，补光与顶光负责把背光面的细节拉回来
  const key = new THREE.DirectionalLight(0xfff2e2, 2.6);
  key.position.set(9, 14, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -14;
  key.shadow.camera.right = 14;
  key.shadow.camera.top = 14;
  key.shadow.camera.bottom = -14;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 60;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xd7e6ff, 0.8);
  fill.position.set(-10, 6, -8);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffffff, 0.6);
  rim.position.set(-4, 3, 12);
  scene.add(rim);

  scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x4a453e, 0.5));

  // ---- 模型状态 ----
  let layers: LayerInfo[] = [];
  let equipment: EquipmentInfo[] = [];
  const objects = new Map<string, THREE.Object3D>();
  let equipmentRoot: THREE.Object3D | null = null;
  let bounds = new THREE.Box3();
  let home = { position: new THREE.Vector3(18, 12, 20), target: new THREE.Vector3(0, -1.5, 0) };
  let equipmentHome = { position: new THREE.Vector3(), target: new THREE.Vector3() };

  const pickListeners: ((info: PickInfo | null) => void)[] = [];
  const ray = new THREE.Raycaster();

  // ---- 按需渲染 ----
  let needsRender = true;
  let rafId = 0;
  let disposed = false;
  let frames = 0;
  let windowStart = performance.now();
  let fps = 0;

  const invalidate = () => {
    needsRender = true;
  };
  controls.addEventListener("change", invalidate);

  const loop = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(loop);
    frames++;
    if (controls.update()) needsRender = true;

    const elapsed = performance.now() - windowStart;
    if (elapsed >= 500) {
      fps = (frames * 1000) / elapsed;
      frames = 0;
      windowStart = performance.now();
    }
    if (!needsRender) return;
    needsRender = false;
    renderer.render(scene, camera);
  };

  const resize = () => {
    const { width: w, height: h } = getSize();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    invalidate();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);

  const focusBox = (box: THREE.Box3, direction: THREE.Vector3, padding: number) => {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const radius = Math.max(size.length() / 2, 1);
    const distance = (radius / Math.tan((camera.fov * Math.PI) / 360)) * padding;
    const position = center.clone().addScaledVector(direction.clone().normalize(), distance);
    controllerTo(position, center);
    return { position, target: center };
  };

  const controllerTo = (position: THREE.Vector3, target: THREE.Vector3) => {
    camera.position.copy(position);
    controls.target.copy(target);
    controls.update();
    invalidate();
  };

  // ---- 拾取 ----
  let downAt = { x: 0, y: 0 };
  const onPointerDown = (event: PointerEvent) => {
    downAt = { x: event.clientX, y: event.clientY };
  };

  const onClick = (event: MouseEvent) => {
    if (Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > 4) return;
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(scene.children, true);
    const hit = hits.find((item) => item.object.userData.kind);
    if (!hit) {
      pickListeners.forEach((listener) => listener(null));
      return;
    }

    const data = hit.object.userData as Record<string, unknown>;
    if (data.kind === "stratum") {
      const top = Number(data.topDepth ?? 0);
      const bottom = Number(data.bottomDepth ?? 0);
      pickListeners.forEach((listener) =>
        listener({
          title: String(data.lithology ?? "岩层"),
          subtitle: "地层岩芯",
          rows: [
            { label: "层顶埋深", value: `${top.toFixed(1)} m` },
            { label: "层底埋深", value: `${bottom.toFixed(1)} m` },
            { label: "层厚", value: `${(bottom - top).toFixed(1)} m` },
            { label: "命中高程", value: `${hit.point.y.toFixed(2)} m` },
          ],
        })
      );
      return;
    }

    pickListeners.forEach((listener) =>
      listener({
        title: String(data.label ?? hit.object.name),
        subtitle: data.kind === "equipment" ? "井口装备" : "结构件",
        rows: [
          { label: "节点名", value: hit.object.name },
          { label: "面数", value: countTriangles(hit.object).toLocaleString() },
          { label: "包围盒高", value: `${heightOf(hit.object).toFixed(2)} m` },
        ],
      })
    );
  };

  const countTriangles = (object: THREE.Object3D) => {
    let total = 0;
    object.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry as THREE.BufferGeometry;
      total += (geometry.getIndex()?.count ?? geometry.attributes.position.count) / 3;
    });
    return Math.round(total);
  };

  const heightOf = (object: THREE.Object3D) => {
    const box = new THREE.Box3().setFromObject(object);
    return box.isEmpty() ? 0 : box.max.y - box.min.y;
  };

  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("click", onClick);
  renderer.domElement.style.cursor = "crosshair";

  const load = async (url: string): Promise<ModelInfo> => {
    const startedAt = performance.now();
    const response = await fetch(url);
    if (!response.ok) throw new Error(`模型加载失败：HTTP ${response.status}`);
    const bytes = await response.arrayBuffer();

    const gltf = await new Promise<GLTF>((resolve, reject) => {
      new GLTFLoader().parse(bytes, "", resolve, reject);
    });
    const root = gltf.scene;
    scene.add(root);

    let triangles = 0;
    let imageCount = 0;
    root.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (mesh.isMesh) {
        const geometry = mesh.geometry as THREE.BufferGeometry;
        triangles += (geometry.getIndex()?.count ?? geometry.attributes.position.count) / 3;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        // 贴图与各向异性：斜视时纹理才不糊
        const material = mesh.material as THREE.MeshStandardMaterial;
        if (material?.map) {
          material.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
          material.needsUpdate = true;
          imageCount++;
        }
      }

      const extras = node.userData as Record<string, unknown>;
      if (extras.kind === "stratum") {
        layers.push({
          id: node.name,
          lithology: String(extras.lithology ?? node.name),
          color: String(extras.color ?? "#B9B29F"),
          topDepth: Number(extras.topDepth ?? 0),
          bottomDepth: Number(extras.bottomDepth ?? 0),
          visible: true,
        });
        objects.set(node.name, node);
      } else if (extras.kind === "equipment") {
        equipment.push({
          id: node.name,
          label: String(extras.label ?? node.name),
          visible: true,
        });
        objects.set(node.name, node);
      } else if (node.name === "wellhead-assembly") {
        equipmentRoot = node;
      }
    });

    layers.sort((a, b) => a.topDepth - b.topDepth);

    bounds.setFromObject(root);
    // 默认取景：带上井口装置和岩芯上半部分，设备细节才看得清
    const contextBox = bounds.clone();
    contextBox.min.y = Math.max(contextBox.min.y, -3.2);
    home = focusBox(contextBox, new THREE.Vector3(0.85, 0.55, 1), 0.78);

    // 井口装置的取景：只看采油树本体，法兰和手轮才看得清
    const treeBox = new THREE.Box3();
    for (const name of [
      "casing-head",
      "tubing-head",
      "wing-valves",
      "master-valve",
      "valve-handwheels",
    ]) {
      const object = objects.get(name);
      if (object) treeBox.expandByObject(object);
    }
    equipmentHome = focusBox(treeBox.isEmpty() ? bounds : treeBox, new THREE.Vector3(0.9, 0.42, 1), 1.05);
    resetView();

    return {
      layers,
      equipment,
      bytes: bytes.byteLength,
      loadMs: performance.now() - startedAt,
      nodeCount: countNodes(root),
      triangles: Math.round(triangles),
      imageCount,
    };
  };

  const countNodes = (object: THREE.Object3D) => {
    let count = 0;
    object.traverse(() => count++);
    return count;
  };

  const setVisible = (id: string, visible: boolean) => {
    const object = objects.get(id);
    if (!object) return;
    object.visible = visible;
    invalidate();
  };

  const setAutoRotate = (on: boolean) => {
    controls.autoRotate = on;
    invalidate();
  };

  const resetView = () => {
    controllerTo(home.position.clone(), home.target.clone());
  };

  const focusEquipment = () => {
    controllerTo(equipmentHome.position.clone(), equipmentHome.target.clone());
  };

  const stats = (): ViewerStats => ({
    fps,
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    textures: renderer.info.memory.textures,
  });

  const onPick = (listener: (info: PickInfo | null) => void) => {
    pickListeners.push(listener);
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    observer.disconnect();
    controls.removeEventListener("change", invalidate);
    renderer.domElement.removeEventListener("pointerdown", onPointerDown);
    renderer.domElement.removeEventListener("click", onClick);
    controls.dispose();
    scene.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry?.dispose();
      const material = mesh.material;
      if (!material) return;
      (Array.isArray(material) ? material : [material]).forEach((item) => {
        const standard = item as THREE.MeshStandardMaterial;
        standard.map?.dispose();
        standard.normalMap?.dispose();
        standard.roughnessMap?.dispose();
        standard.metalnessMap?.dispose();
        standard.aoMap?.dispose();
        item.dispose();
      });
    });
    environment.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    pickListeners.length = 0;
    objects.clear();
  };

  invalidate();
  loop();

  return {
    load,
    setVisible,
    setAutoRotate,
    resetView,
    focusEquipment,
    stats,
    onPick,
    dispose,
  };
}
