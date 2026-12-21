/**
 * WL01 验收脚本（教学版）
 *
 * 做完 shared/ 下的 5 个核心函数后，把下面的 describe.skip 改成 describe，运行：
 *   npx vitest run src/views/Three/welllearn/shared/welllearn.test.ts
 */
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  BOTTOM_MD,
  BUILD_END_MD,
  PUMP_MD,
  TUBING_BOTTOM_MD,
  samplePath,
  trajectoryAt,
} from "./trajectory";
import {
  PROFILE_MAX_MD,
  rampRgb,
  sampleMetric,
} from "./profile";
import { buildTubeGeometryData } from "./tube";
import { projectToScreen } from "./projection";
import { mdToWorld } from "./world";

describe.skip("WL01 井身结构示意（实现后去掉 .skip 验收）", () => {
  it("trajectoryAt：测斜表积分（直井 / 造斜 / 水平段）", () => {
    expect(trajectoryAt(0)).toEqual({ md: 0, tvd: 0, dis: 0 });

    const kick = trajectoryAt(400);
    expect(kick.tvd).toBeCloseTo(400, 3);
    expect(kick.dis).toBeCloseTo(0, 3);

    const buildEnd = trajectoryAt(BUILD_END_MD);
    expect(buildEnd.tvd).toBeCloseTo(1400, 1);
    expect(buildEnd.dis).toBeCloseTo(1000, 1);

    const end = trajectoryAt(BOTTOM_MD);
    expect(end.tvd).toBeCloseTo(1400, 1);
    expect(end.dis).toBeCloseTo(2617.2, 0);

    expect(trajectoryAt(-10).md).toBe(0);
    expect(trajectoryAt(9999).md).toBe(BOTTOM_MD);
  });

  it("sampleMetric：插值、泵出口/入口同 MD 顺序、灰色尾段", () => {
    expect(sampleMetric("temperature", 0)).toBeCloseTo(22.3, 3);
    expect(sampleMetric("temperature", 100)).toBeCloseTo(25.4, 3);
    expect(sampleMetric("pressure", 100)).toBeCloseTo(2.06, 3);

    expect(sampleMetric("temperature", PUMP_MD)).toBeCloseTo(56.8, 3);
    expect(sampleMetric("temperature", PUMP_MD + 0.01)).toBeCloseTo(51.3, 2);
    expect(sampleMetric("temperature", TUBING_BOTTOM_MD)).toBeCloseTo(52.0, 3);
    expect(sampleMetric("temperature", PROFILE_MAX_MD)).toBeCloseTo(61.9, 3);
    expect(sampleMetric("temperature", PROFILE_MAX_MD + 0.01)).toBeNull();
    expect(sampleMetric("temperature", -1)).toBeNull();

    expect(sampleMetric("pressure", 0)).toBeCloseTo(2.0, 3);
    expect(sampleMetric("pressure", PUMP_MD)).toBeCloseTo(5.8, 3);
    expect(sampleMetric("pressure", PROFILE_MAX_MD)).toBeCloseTo(5.2, 3);
    expect(sampleMetric("pressure", PROFILE_MAX_MD + 0.01)).toBeNull();
  });

  it("rampRgb：色标端点、区间插值与越界夹紧", () => {
    expect(rampRgb(0)).toEqual({ r: 42, g: 100, b: 212 });
    expect(rampRgb(0.18)).toEqual({ r: 29, g: 155, b: 209 });
    expect(rampRgb(0.5)).toEqual({ r: 144, g: 197, b: 80 });
    expect(rampRgb(1)).toEqual({ r: 216, g: 56, b: 42 });
    expect(rampRgb(-1)).toEqual(rampRgb(0));
    expect(rampRgb(2)).toEqual(rampRgb(1));
  });

  it("buildTubeGeometryData：圆环 / 顶点 / 法线 / 索引 / 顶点色", () => {
    const radialSegments = 8;
    const radius = 1;
    const data = buildTubeGeometryData(0, 100, { radius, radialSegments });
    const samples = samplePath(0, 100, 8);
    const ring = radialSegments + 1;
    const vertexCount = samples.length * ring;

    expect(data.positions.length).toBe(vertexCount * 3);
    expect(data.normals.length).toBe(vertexCount * 3);
    expect(data.colors).toEqual([]);
    expect(data.indices.length).toBe(
      (samples.length - 1) * radialSegments * 6
    );

    for (let i = 0; i < data.indices.length; i++) {
      expect(data.indices[i]).toBeGreaterThanOrEqual(0);
      expect(data.indices[i]).toBeLessThan(vertexCount);
    }

    // 每圈首尾闭合：j=0 与 j=radialSegments 顶点重合
    for (let i = 0; i < samples.length; i++) {
      for (let axis = 0; axis < 3; axis++) {
        const first = data.positions[(i * ring + 0) * 3 + axis];
        const last = data.positions[(i * ring + radialSegments) * 3 + axis];
        expect(first).toBeCloseTo(last, 5);
      }
    }

    // 法线是单位向量，顶点到对应采样中心的距离 ≈ radius
    const centers = samples.map((s) => mdToWorld(s.md));
    for (let i = 0; i < samples.length; i++) {
      for (let j = 0; j <= radialSegments; j++) {
        const v = i * ring + j;
        const nx = data.normals[v * 3];
        const ny = data.normals[v * 3 + 1];
        const nz = data.normals[v * 3 + 2];
        expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 5);

        const px = data.positions[v * 3] - centers[i].x;
        const py = data.positions[v * 3 + 1] - centers[i].y;
        const pz = data.positions[v * 3 + 2] - centers[i].z;
        expect(Math.hypot(px, py, pz)).toBeCloseTo(radius, 4);
      }
    }

    const colored = buildTubeGeometryData(0, 100, {
      radius,
      radialSegments,
      colorAt: () => ({ r: 255, g: 0, b: 0 }),
    });
    expect(colored.colors.length).toBe(colored.positions.length);
    expect(colored.colors[0]).toBeCloseTo(1, 5);
    expect(colored.colors[1]).toBeCloseTo(0, 5);
    expect(colored.colors[2]).toBeCloseTo(0, 5);
  });

  it("projectToScreen：像素换算、y 翻转、可见性与不改动入参", () => {
    const camera = new THREE.PerspectiveCamera(50, 800 / 600, 0.1, 100);
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();

    const input = new THREE.Vector3(0, 0, 0);
    const center = projectToScreen(input, camera, 800, 600);
    expect(center.visible).toBe(true);
    expect(center.x).toBeCloseTo(400, 1);
    expect(center.y).toBeCloseTo(300, 1);

    const right = projectToScreen(new THREE.Vector3(1, 0, 0), camera, 800, 600);
    expect(right.visible).toBe(true);
    expect(right.x).toBeGreaterThan(400);

    const up = projectToScreen(new THREE.Vector3(0, 1, 0), camera, 800, 600);
    expect(up.visible).toBe(true);
    expect(up.y).toBeLessThan(300);

    const behind = projectToScreen(
      new THREE.Vector3(0, 0, 10),
      camera,
      800,
      600
    );
    expect(behind.visible).toBe(false);

    expect(input.toArray()).toEqual([0, 0, 0]);
  });
});
