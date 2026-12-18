import * as THREE from "three";
import { MeshBatch, createSignTexture } from "./batch";

/** 生成警示牌纹理（底色 + 黑框黑字） */
function createWarningTexture(title: string, sub: string, bg = "#e8b62c"): THREE.CanvasTexture {
  const width = 512;
  const height = 320;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "#141414";
    ctx.lineWidth = 16;
    ctx.strokeRect(10, 10, width - 20, height - 20);
    ctx.fillStyle = "#141414";
    ctx.font = "bold 112px 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, width / 2, height / 2 - 28);
    ctx.font = "bold 42px 'Microsoft YaHei', sans-serif";
    ctx.fillText(sub, width / 2, height - 62);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// ==================== 1. W-104 注水井站 ====================

export interface InjectionStation {
  group: THREE.Group;
  update(elapsed: number): void;
}

/**
 * 注水井站（局部坐标：井口在原点，注水橇在 -X 侧）：
 * 井口采油树 + 撬装注水泵组 + 蓝色高压注水管线 + 蓝色注水指示光点
 */
export function createInjectionStation(): InjectionStation {
  const group = new THREE.Group();
  group.name = "injection-station";

  const concrete = new THREE.MeshStandardMaterial({ color: 0x7b8388, roughness: 0.92, metalness: 0.04 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x44525d, roughness: 0.5, metalness: 0.7 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x2f3a42, roughness: 0.55, metalness: 0.6 });
  const bluePaint = new THREE.MeshStandardMaterial({ color: 0x2f6fa0, roughness: 0.5, metalness: 0.35 });
  const red = new THREE.MeshStandardMaterial({ color: 0xa9332d, roughness: 0.55, metalness: 0.3 });
  const waterPipe = new THREE.MeshStandardMaterial({ color: 0x3b86b8, roughness: 0.4, metalness: 0.55 });
  const blueGlow = new THREE.MeshBasicMaterial({ color: 0x67d2ff, toneMapped: false });

  const batch = new MeshBatch();
  // 混凝土井场
  batch.addBox([11, 0.12, 8], concrete, [0, 0.06, 0]);

  // 井口采油树（注水井口）
  batch.addCylinder(0.62, 0.68, 0.16, steel, [0, 0.2, 0], [0, 0, 0], 18);
  batch.addCylinder(0.45, 0.5, 0.85, steel, [0, 0.71, 0], [0, 0, 0], 18);
  batch.addCylinder(0.56, 0.56, 0.14, steel, [0, 1.2, 0], [0, 0, 0], 18);
  batch.addCylinder(0.36, 0.4, 0.72, steel, [0, 1.63, 0], [0, 0, 0], 16);
  batch.addCylinder(0.52, 0.52, 0.14, steel, [0, 2.06, 0], [0, 0, 0], 18);
  batch.addCylinder(0.22, 0.3, 0.42, steel, [0, 2.34, 0], [0, 0, 0], 14);
  // 两侧闸门 + 红色手轮
  for (const side of [-1, 1]) {
    batch.addCylinder(0.11, 0.11, 0.9, steel, [0, 1.66, 0], [Math.PI / 2, 0, 0], 12);
    batch.addCylinder(0.18, 0.18, 0.08, steel, [0, 1.66, side * 0.46], [Math.PI / 2, 0, 0], 12);
    batch.add(new THREE.TorusGeometry(0.3, 0.055, 8, 18), red, [0, 1.66, side * 0.72]);
    batch.addCylinder(0.055, 0.055, 0.1, red, [0, 1.66, side * 0.72], [Math.PI / 2, 0, 0], 8);
  }

  // 注水橇：底座 + 电机 + 注水泵 + 控制柜
  batch.addBox([4.6, 0.24, 2.6], darkSteel, [-3.9, 0.24, 0]);
  batch.addCylinder(0.42, 0.42, 1.5, bluePaint, [-4.9, 0.95, 0.55], [0, 0, Math.PI / 2], 16);
  batch.addCylinder(0.34, 0.34, 0.9, steel, [-3.65, 0.9, 0.55], [0, 0, Math.PI / 2], 16);
  batch.addBox([0.65, 0.95, 0.65], steel, [-2.92, 0.85, 0.55]);
  batch.addBox([0.9, 1.5, 0.55], darkSteel, [-5.6, 0.98, -0.75]);
  batch.addBox([0.72, 0.5, 0.06], blueGlow, [-5.6, 1.25, -0.46]);
  // 橇上管汇
  batch.addCylinder(0.13, 0.13, 2.6, waterPipe, [-3.9, 1.15, -0.85], [0, 0, Math.PI / 2], 12);
  batch.addCylinder(0.11, 0.11, 0.85, waterPipe, [-2.62, 1.15, -0.85], [0, 0, 0], 12);
  batch.add(new THREE.TorusGeometry(0.26, 0.05, 8, 16), red, [-2.62, 1.75, -0.85], [Math.PI / 2, 0, 0]);

  // 蓝色注水管线：从注水橇出口接到井口
  const pipeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-3.9, 1.15, -0.85),
    new THREE.Vector3(-2.4, 1.15, -1.5),
    new THREE.Vector3(-1.1, 1.2, -1.6),
    new THREE.Vector3(-0.75, 1.66, -0.95),
    new THREE.Vector3(-0.25, 1.66, -0.45),
  ]);
  const pipeMesh = new THREE.Mesh(
    new THREE.TubeGeometry(pipeCurve, 32, 0.14, 8, false),
    waterPipe,
  );
  group.add(pipeMesh);

  // 注入水流动光点（从泵 → 井口）
  const dotGeo = new THREE.SphereGeometry(0.16, 8, 8);
  const flowDots: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const dot = new THREE.Mesh(dotGeo, blueGlow);
    group.add(dot);
    flowDots.push(dot);
  }

  // 状态灯柱
  batch.addCylinder(0.06, 0.08, 1.7, steel, [4.6, 0.97, 2.6], [0, 0, 0], 8);
  batch.add(new THREE.SphereGeometry(0.17, 12, 12), blueGlow, [4.6, 1.95, 2.6]);

  group.add(batch.build());

  // 地面蓝色光环
  const ringGeo = new THREE.RingGeometry(3.6, 4.2, 44);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x4fb9ff,
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.set(0, 0.14, 0);
  group.add(ring);

  // 电机联轴器（转动指示）
  const coupling = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 0.28, 12),
    new THREE.MeshStandardMaterial({ color: 0xc9d1d6, roughness: 0.3, metalness: 0.85 }),
  );
  coupling.rotation.z = Math.PI / 2;
  coupling.position.set(-4.03, 0.95, 0.55);
  group.add(coupling);

  const update = (elapsed: number): void => {
    // 注水光点：沿管线由注水橇流向井口
    for (let i = 0; i < flowDots.length; i++) {
      const t = (elapsed * 0.35 + i / flowDots.length) % 1;
      pipeCurve.getPointAt(t, flowDots[i].position);
    }
    const pulse = (elapsed * 0.5) % 1;
    ring.scale.setScalar(0.7 + pulse * 0.7);
    ringMat.opacity = (1 - pulse) * 0.38;
    coupling.rotation.x = elapsed * 9;
  };

  return { group, update };
}

// ==================== 2. 管线管墩 + 阀组 + 清管器 ====================

/** 集输管线配套：沿线混凝土管墩、两处截断阀组、罐区入口清管器收发筒 */
export function createPipelineProps(pipelineCurve: THREE.CatmullRomCurve3): THREE.Group {
  const group = new THREE.Group();
  group.name = "pipeline-props";

  const concrete = new THREE.MeshStandardMaterial({ color: 0x7b8388, roughness: 0.92, metalness: 0.04 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x44525d, roughness: 0.5, metalness: 0.7 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xb48a2f, roughness: 0.55, metalness: 0.3 });
  const red = new THREE.MeshStandardMaterial({ color: 0xa9332d, roughness: 0.55, metalness: 0.3 });

  const batch = new MeshBatch();
  const total = pipelineCurve.getLength();
  // 管墩：每 13m 一座，顶住管道底部（管中心 1.6m、半径 0.55m → 底 1.05m）
  const supportCount = Math.max(2, Math.floor(total / 13));
  for (let i = 1; i < supportCount; i++) {
    const t = i / supportCount;
    const p = pipelineCurve.getPointAt(t);
    const tan = pipelineCurve.getTangentAt(t);
    const yaw = Math.atan2(-tan.z, tan.x);
    batch.addBox([0.62, 1.02, 0.72], concrete, [p.x, 0.51, p.z], [0, yaw, 0]);
    batch.addBox([0.8, 0.16, 0.95], steel, [p.x, 1.04, p.z], [0, yaw, 0]);
  }

  // 截断阀组（沿管线两处）
  for (const [east, north] of [
    [-52, 46],
    [-26, 17],
  ]) {
    const x = east;
    const z = -north;
    batch.addBox([2.6, 0.2, 2.6], concrete, [x, 0.1, z]);
    batch.addCylinder(0.24, 0.24, 1.7, steel, [x, 1.45, z], [0, 0, 0], 12);
    batch.addCylinder(0.36, 0.36, 0.42, paint, [x, 2.35, z], [0, 0, 0], 14);
    batch.addCylinder(0.46, 0.46, 0.1, steel, [x, 2.6, z], [0, 0, 0], 14);
    batch.add(new THREE.TorusGeometry(0.36, 0.06, 8, 16), red, [x, 2.96, z], [Math.PI / 2, 0, 0]);
    batch.addCylinder(0.05, 0.05, 0.55, red, [x, 2.78, z], [0, 0, 0], 8);
  }

  // 清管器收发筒（放在罐区东侧管线上，朝向管线走向）
  const launcher = new THREE.Group();
  launcher.position.set(31.5, 0, -4);
  launcher.rotation.y = Math.atan2(-(-19), 8); // 管线该段走向 (东 8, 北 -19)
  const lb = new MeshBatch();
  lb.addBox([4.6, 0.22, 1.6], concrete, [0, 0.11, 0]);
  lb.addBox([0.55, 1.0, 0.8], concrete, [-1.25, 0.6, 0]);
  lb.addBox([0.55, 1.0, 0.8], concrete, [1.25, 0.6, 0]);
  lb.addCylinder(0.44, 0.44, 3.6, paint, [0, 1.55, 0], [0, 0, Math.PI / 2], 16);
  lb.addCylinder(0.52, 0.52, 0.16, steel, [1.85, 1.55, 0], [0, 0, Math.PI / 2], 16);
  lb.addCylinder(0.52, 0.52, 0.12, steel, [-1.85, 1.55, 0], [0, 0, Math.PI / 2], 16);
  lb.add(new THREE.TorusGeometry(0.32, 0.055, 8, 16), red, [2.05, 1.55, 0], [0, Math.PI / 2, 0]);
  lb.addCylinder(0.1, 0.1, 0.5, steel, [0.2, 2.14, 0], [0, 0, 0], 10);
  lb.add(new THREE.TorusGeometry(0.3, 0.05, 8, 16), red, [0.2, 2.42, 0], [Math.PI / 2, 0, 0]);
  launcher.add(lb.build());
  group.add(launcher);

  group.add(batch.build());
  return group;
}

// ==================== 3. 罐区配套（外输泵棚 + 防火堤踏步 + 消防器材） ====================

export function createTankfarmAux(): THREE.Group {
  const group = new THREE.Group();
  group.name = "tankfarm-aux";

  const concrete = new THREE.MeshStandardMaterial({ color: 0x7b8388, roughness: 0.92, metalness: 0.04 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x44525d, roughness: 0.5, metalness: 0.7 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x39434b, roughness: 0.7, metalness: 0.3 });
  const pumpPaint = new THREE.MeshStandardMaterial({ color: 0x2f6fa0, roughness: 0.5, metalness: 0.35 });
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x5c6a72, roughness: 0.45, metalness: 0.65 });
  const red = new THREE.MeshStandardMaterial({ color: 0xb53a32, roughness: 0.55, metalness: 0.25 });

  const batch = new MeshBatch();

  // —— 外输泵棚：位于罐区南侧 (8, -20) ——
  const sx = 8;
  const sz = 20; // north = -20 → three z = +20
  batch.addBox([9.6, 0.12, 6.6], concrete, [sx, 0.06, sz]);
  for (const dx of [-4.2, 4.2]) {
    for (const dz of [-2.6, 2.6]) {
      batch.addBox([0.18, 3.9, 0.18], steel, [sx + dx, 2.05, sz + dz]);
    }
  }
  batch.addBox([9.4, 0.18, 6.2], roofMat, [sx, 4.06, sz]);
  // 两台外输泵机组（卧式电机 + 泵体 + 管汇）
  for (const dx of [-2.1, 0.9]) {
    batch.addBox([3.4, 0.24, 1.1], steel, [sx + dx, 0.24, sz + 0.4]);
    batch.addCylinder(0.32, 0.32, 1.15, pumpPaint, [sx + dx - 0.85, 0.78, sz + 0.4], [0, 0, Math.PI / 2], 14);
    batch.addCylinder(0.28, 0.28, 0.7, steel, [sx + dx + 0.55, 0.76, sz + 0.4], [0, 0, Math.PI / 2], 14);
    batch.addCylinder(0.12, 0.12, 1.3, pipeMat, [sx + dx + 0.95, 1.55, sz + 0.4], [0, 0, 0], 10);
  }
  // 汇管 + 通往罐区方向的外输管
  batch.addCylinder(0.15, 0.15, 6.4, pipeMat, [sx - 0.6, 2.2, sz + 0.4], [0, 0, Math.PI / 2], 12);
  batch.addCylinder(0.16, 0.16, 5.6, pipeMat, [sx - 0.6, 1.0, sz - 2.6], [Math.PI / 2, 0, 0], 12);

  // —— 防火堤踏步（南北两侧各一处，混凝土三级台阶） ——
  const steps: Array<[number, number, 1 | -1]> = [
    [-8, 12.5, 1],
    [11, 12.5, 1],
    [4, -12.5, -1],
  ];
  for (const [x, zEdge, dir] of steps) {
    for (let i = 0; i < 3; i++) {
      const height = 0.9 - i * 0.3;
      const depth = 0.42;
      batch.addBox(
        [1.9, height, depth],
        concrete,
        [x, height / 2, zEdge + dir * (0.21 + i * depth)],
      );
    }
  }

  // —— 消防器材 ——
  // 消防砂箱（红箱 + 黄盖）
  const sandX = 2.4;
  const sandZ = 17.2; // north ≈ -17.2
  batch.addBox([2.2, 0.9, 1.2], red, [sandX, 0.55, sandZ]);
  batch.addBox([2.36, 0.12, 1.36], red, [sandX, 1.05, sandZ]);
  batch.addCylinder(0.07, 0.07, 1.2, steel, [sandX + 1.2, 0.75, sandZ + 0.4], [0.4, 0, 0.5], 8);
  // 灭火器箱
  batch.addBox([0.65, 0.9, 0.34], red, [4.1, 0.6, 16.5]);
  batch.addBox([0.65, 0.9, 0.34], red, [-10.5, 0.6, 13.6]);
  // 消防栓（红柱 + 双侧出水口）
  for (const [hx, hz] of [
    [4, 37],
    [26.8, 0],
  ]) {
    batch.addCylinder(0.15, 0.18, 0.95, red, [hx, 0.48, hz], [0, 0, 0], 12);
    batch.add(new THREE.SphereGeometry(0.17, 12, 10), red, [hx, 1.0, hz]);
    batch.addCylinder(0.075, 0.075, 0.7, red, [hx, 0.68, hz], [0, 0, Math.PI / 2], 10);
  }

  group.add(batch.build());
  return group;
}

// ==================== 4. 安全标识 / 风向袋 / 监控摄像头 ====================

export interface SafetyProps {
  group: THREE.Group;
  update(elapsed: number): void;
}

export function createSafetyProps(): SafetyProps {
  const group = new THREE.Group();
  group.name = "safety-props";

  const steel = new THREE.MeshStandardMaterial({ color: 0x44525d, roughness: 0.5, metalness: 0.7 });
  const white = new THREE.MeshStandardMaterial({ color: 0xc9d1d6, roughness: 0.6, metalness: 0.2 });
  const sockOrange = new THREE.MeshStandardMaterial({ color: 0xe2612b, roughness: 0.75, metalness: 0.05 });
  const sockWhite = new THREE.MeshStandardMaterial({ color: 0xe8ecee, roughness: 0.75, metalness: 0.05 });

  const batch = new MeshBatch();

  // —— 安全警示牌 ——
  const signNoFire = createWarningTexture("严禁烟火", "NO OPEN FLAME");
  const signSpeed = createWarningTexture("限速 5", "场内道路减速慢行");
  const addBoardSign = (
    texture: THREE.CanvasTexture,
    x: number,
    z: number,
    yaw: number,
  ): void => {
    const mat = new THREE.MeshStandardMaterial({
      map: texture,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: 0.15,
      roughness: 0.7,
      metalness: 0.1,
    });
    const nx = Math.sin(yaw);
    const nz = Math.cos(yaw);
    // 立柱 + 牌面（牌面沿法线方向略微前移，避免和立柱穿插闪面）
    batch.addCylinder(0.055, 0.065, 2.1, steel, [x - nx * 0.06, 1.05, z - nz * 0.06], [0, 0, 0], 8);
    batch.addBox([1.5, 0.95, 0.07], steel, [x, 2.15, z], [0, yaw, 0]);
    batch.add(new THREE.PlaneGeometry(1.44, 0.9), mat, [x + nx * 0.045, 2.15, z + nz * 0.045], [0, yaw, 0]);
  };
  // 罐区南侧空地（朝南，面向进场道路）
  addBoardSign(signNoFire, -2.5, 16.4, 0);
  // 进场主路东侧（面向大门来车方向）
  addBoardSign(signSpeed, -88.6, 185.5, 0.1);

  // —— 风向袋（罐区西北侧空地） ——
  const wsX = -32;
  const wsZ = -20; // north = 20
  batch.addCylinder(0.09, 0.13, 8, white, [wsX, 4, wsZ], [0, 0, 0], 10);
  batch.add(new THREE.SphereGeometry(0.14, 10, 10), white, [wsX, 8.05, wsZ]);
  group.add(batch.build());

  const sockPivot = new THREE.Group();
  sockPivot.position.set(wsX, 7.85, wsZ);
  const sockCone = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1.9, 12, 1, true), sockOrange);
  sockCone.rotation.z = -Math.PI / 2;
  sockCone.position.set(0.95, 0, 0);
  sockPivot.add(sockCone);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.32, 0.45, 12, 1, true), sockWhite);
  band.rotation.z = -Math.PI / 2;
  band.position.set(0.95, 0, 0);
  sockPivot.add(band);
  const sockMount = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 8, 16), sockWhite);
  sockMount.rotation.y = Math.PI / 2;
  sockMount.position.set(0.05, 0, 0);
  sockPivot.add(sockMount);
  group.add(sockPivot);

  // —— 监控摄像头（球机缓慢左右巡视） ——
  const camHeads: THREE.Group[] = [];
  const addCamera = (x: number, z: number, baseYaw: number): void => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.4, 8), steel);
    pole.position.set(x, 2.7, z);
    group.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.07, 0.07), steel);
    arm.position.set(x + Math.cos(baseYaw) * 0.32, 5.33, z - Math.sin(baseYaw) * 0.32);
    arm.rotation.y = baseYaw;
    group.add(arm);
    const head = new THREE.Group();
    head.position.set(x + Math.cos(baseYaw) * 0.62, 5.15, z - Math.sin(baseYaw) * 0.62);
    head.rotation.y = baseYaw;
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.3, 10), white);
    housing.position.y = 0.08;
    head.add(housing);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), new THREE.MeshStandardMaterial({ color: 0x18242d, roughness: 0.2, metalness: 0.6 }));
    dome.position.y = -0.12;
    head.add(dome);
    group.add(head);
    camHeads.push(head);
  };
  addCamera(-102.5, 191.5, 0.6);
  addCamera(12.5, 16.6, -0.5);

  const update = (elapsed: number): void => {
    // 风向袋随风摆动
    sockPivot.rotation.y = 0.55 + Math.sin(elapsed * 0.7) * 0.12;
    sockPivot.rotation.z = -0.06 + Math.sin(elapsed * 2.1) * 0.07;
    sockCone.scale.y = 1 + Math.sin(elapsed * 3.3) * 0.04;
    // 球机缓慢巡航
    camHeads.forEach((head, i) => {
      head.rotation.y = Math.sin(elapsed * 0.45 + i * 2.1) * 0.85;
    });
  };

  return { group, update };
}
