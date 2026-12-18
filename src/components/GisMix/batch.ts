import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Vec3Tuple = [number, number, number];

/**
 * 轻量几何合批器：按材质收集带变换的几何体，最后每种材质合并成一个 Mesh。
 * 场区围栏、道路、建筑等静态小物件很多，逐个 Mesh 会增加 Draw Call，
 * 统一交给 MeshBatch 合并后每种材质只占 1 次绘制。
 */
export class MeshBatch {
  private buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();

  /** 加入任意几何体（会就地应用位置 / 旋转 / 缩放变换） */
  add(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: Vec3Tuple = [0, 0, 0],
    rotation: Vec3Tuple = [0, 0, 0],
    scale: Vec3Tuple = [1, 1, 1],
  ): this {
    geometry.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...position),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)),
        new THREE.Vector3(...scale),
      ),
    );
    const list = this.buckets.get(material);
    if (list) list.push(geometry);
    else this.buckets.set(material, [geometry]);
    return this;
  }

  /** 加入一个长方体（size 为宽/高/深） */
  addBox(
    size: Vec3Tuple,
    material: THREE.Material,
    position: Vec3Tuple = [0, 0, 0],
    rotation: Vec3Tuple = [0, 0, 0],
  ): this {
    return this.add(new THREE.BoxGeometry(...size), material, position, rotation);
  }

  /** 加入一根圆柱（沿 Y 轴，rTop/rBottom 可做锥形） */
  addCylinder(
    rTop: number,
    rBottom: number,
    height: number,
    material: THREE.Material,
    position: Vec3Tuple = [0, 0, 0],
    rotation: Vec3Tuple = [0, 0, 0],
    segments = 12,
  ): this {
    return this.add(
      new THREE.CylinderGeometry(rTop, rBottom, height, segments),
      material,
      position,
      rotation,
    );
  }

  /** 合并输出为一个 Group，每个材质一个 Mesh */
  build(): THREE.Group {
    const group = new THREE.Group();
    for (const [material, list] of this.buckets) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (merged) group.add(new THREE.Mesh(merged, material));
    }
    return group;
  }
}

/**
 * 生成一张带文字的标牌纹理（用于大门门楣 / 建筑铭牌）
 * aspect 为标牌宽高比，按它生成画布，避免文字被拉伸变形
 */
export function createSignTexture(text: string, subText: string, aspect = 5.5): THREE.CanvasTexture {
  const width = aspect > 8 ? 2048 : 1024;
  const height = Math.max(96, Math.round(width / aspect));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // 深蓝底板 + 青色描边，贴合页面 HUD 风格
    ctx.fillStyle = "#0b1c2c";
    ctx.fillRect(0, 0, width, height);
    const border = Math.max(4, Math.round(height * 0.045));
    ctx.strokeStyle = "#4fd8ff";
    ctx.lineWidth = border;
    ctx.strokeRect(border, border, width - border * 2, height - border * 2);

    ctx.fillStyle = "#f0fbff";
    ctx.font = `bold ${Math.round(height * 0.46)}px 'Microsoft YaHei', 'PingFang SC', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, width / 2, height * 0.43);

    ctx.fillStyle = "#7fe9ff";
    ctx.font = `${Math.round(height * 0.17)}px 'Microsoft YaHei', 'PingFang SC', sans-serif`;
    ctx.fillText(subText, width / 2, height * 0.8);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** 生成铁丝网纹理（透明底 + 斜向菱形网格，作 alphaTest 贴图） */
export function createChainLinkTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(190, 205, 212, 0.95)";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let offset = -size; offset < size * 2; offset += 16) {
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + size, size);
      ctx.moveTo(offset + size, 0);
      ctx.lineTo(offset, size);
    }
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
