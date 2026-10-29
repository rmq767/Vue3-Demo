import * as THREE from "three";
import gsap from "gsap";
import type { GisProEngineApi, DebugInfo, QualityLevel } from "./api";
import type {
  Alarm,
  CameraHud,
  CameraState,
  FeatureDetail,
  FeatureKind,
  FieldData,
  HoverInfo,
  ImageryStatus,
  LayerKey,
  Stats,
} from "../data/types";
import { buildFeatureDetail, findPipeline, findPlatform, findStation, findWell } from "../data/chuanxi";
import { createSimulation } from "../data/simulation";
import { createTourScript } from "../data/tourScript";
import { createCesiumBase } from "./cesiumBase";
import { createThreeStage } from "./threeStage";
import { createCameraRig } from "./cameraRig";
import { createCameraSync } from "./cameraSync";
import { createOrbitController, type OrbitController } from "./orbit";
import { createPicker, type Picker, type PickResult } from "./picker";
import { createLabelSystem } from "./labels";
import { createTourController, type TourController } from "./tour";
import { createFacilities } from "../scene/facilities";
import { createPipelineSystem } from "../scene/pipeline";
import { createEffects, type EffectsSystem } from "../scene/effects";
import { createWellTrajectory, type WellTrajectoryView } from "../scene/wellTrajectory";
import { DEFAULT_THEME, getSceneTheme, type ThemeMode } from "../styles/tokens";

/** 跟随流向：镜头沿管线的巡游速度（米/秒）与时长边界。 */
const FOLLOW_SPEED = 280;
const FOLLOW_MIN_DURATION = 5;
const FOLLOW_MAX_DURATION = 13;
/** 跟随镜头的俯角、视距（首尾拉远），以及向前看点距离。 */
const FOLLOW_PITCH = -30;
const FOLLOW_RANGE = 950;
const FOLLOW_EDGE_RANGE = 1_300;
const FOLLOW_LOOKAHEAD = 180;
/** 实线填充领先镜头，让填充头落在画面中前部而不是脚下。 */
const FOLLOW_FILL_LEAD = 200;

export interface EngineElements {
  stage: HTMLElement;
  cesium: HTMLElement;
  three: HTMLElement;
  labels: HTMLElement;
}

export interface EngineCallbacks {
  onReady?: () => void;
  onTick?: (stats: Stats, alarms: Alarm[]) => void;
  onSelect?: (detail: FeatureDetail | null) => void;
  onHover?: (hover: HoverInfo | null) => void;
  onTour?: (patch: {
    playing?: boolean;
    chapter?: number;
    canResume?: boolean;
  }) => void;
  onTourProgress?: (progress: number) => void;
  onCamera?: (hud: CameraHud) => void;
  onImagery?: (status: ImageryStatus) => void;
  onSceneMode?: (mode: "surface" | "trajectory") => void;
  onTourTrajectory?: (active: boolean) => void;
  onFollow?: (following: boolean) => void;
  onCaption?: (label: string, subtitle: string) => void;
  onLayer?: (key: LayerKey, visible: boolean) => void;
  onFps?: (fps: number) => void;
}

function kindOf(field: FieldData, id: string): FeatureKind | null {
  if (findWell(field, id)) return "well";
  if (findStation(field, id)) return "station";
  if (findPipeline(field, id)) return "pipeline";
  return null;
}

export function createEngine(
  field: FieldData,
  elements: EngineElements,
  callbacks: EngineCallbacks = {},
  initialTheme: ThemeMode = DEFAULT_THEME,
): GisProEngineApi {
  const query = new URLSearchParams(window.location.search);
  const exposeDebug = import.meta.env.DEV && query.get("debug") === "1";
  const requestedQuality = query.get("quality");
  const quality: QualityLevel =
    requestedQuality === "medium" || requestedQuality === "low" ? requestedQuality : "high";

  const script = createTourScript(field);
  const simulation = createSimulation(field);
  const cesiumBase = createCesiumBase({
    container: elements.cesium,
    field,
    theme: initialTheme,
    onImagery: (status) => callbacks.onImagery?.(status),
  });
  const stage = createThreeStage(elements.three, initialTheme);
  stage.setQuality(quality);
  const scenePalette = getSceneTheme(initialTheme);

  const fieldGroup = new THREE.Group();
  fieldGroup.name = "gis-field";
  stage.scene.add(fieldGroup);
  const groundHeight = (): number => 0;

  const facilities = createFacilities(field, stage.materials, groundHeight, scenePalette);
  fieldGroup.add(facilities.group);

  const pipelines = createPipelineSystem(field, stage.materials, groundHeight, scenePalette);
  fieldGroup.add(pipelines.group);

  const effects: EffectsSystem = createEffects(field, scenePalette, groundHeight, fieldGroup);

  let activateLabel:
    | ((id: string, kind: "well" | "station" | "platform" | "pipeline" | "block") => void)
    | null = null;
  const labels = createLabelSystem(
    elements.labels,
    fieldGroup,
    field,
    stage.scene,
    (id, kind) => activateLabel?.(id, kind),
  );
  const wellTrajectory: WellTrajectoryView = createWellTrajectory(field, scenePalette);
  stage.scene.add(wellTrajectory.group);

  const cameraSync = createCameraSync(field);
  const rig = createCameraRig(cesiumBase.viewer, field, script.overview);

  let orbit: OrbitController | null = null;
  let picker: Picker | null = null;
  let tour: TourController | null = null;

  let selectedId: string | null = null;
  let selectedKind: FeatureKind | null = null;
  let trajectoryMode = false;
  let tourTrajectory = false;
  let labelsVisible = true;
  let lastWellPick = { id: "", time: 0 };
  let cameraTween: gsap.core.Tween | null = null;
  let cameraAnimating = false;
  let activeAlarmIds = new Set<string>();
  // 记录点选聚焦前的视角，取消聚焦时回到这里，避免相机继续绕旧目标旋转。
  let focusOrigin: CameraState | null = null;
  let following = false;
  let followId: string | null = null;
  let followCurve: THREE.CatmullRomCurve3 | null = null;
  let followLength = 0;
  let followT = 0;
  let followDuration = 0;
  let started = false;
  let destroyed = false;
  let frameDt = 0.016;
  let elapsed = 0;
  let lastFrame = performance.now();
  let debugFps = 0;
  let fpsFrames = 0;
  let fpsWindowStart = performance.now();
  let lastCameraUpdate = 0;
  let lastProgressPoll = 0;

  const activeAlarmTargets = (): string[] =>
    simulation
      .getAlarms()
      .filter((alarm) => alarm.status !== "resolved")
      .map((alarm) => alarm.targetId);

  const refreshAlarms = (): void => {
    callbacks.onTick?.(simulation.getStats(), simulation.getAlarms());
    labels.setAlarms(activeAlarmTargets());
    if (selectedId) {
      const detail = buildFeatureDetail(field, selectedId);
      if (detail) callbacks.onSelect?.(detail);
    }
  };

  const applyLabels = (visible: boolean, notify = true): void => {
    labelsVisible = visible;
    if (!trajectoryMode) labels.setEnabled(visible);
    if (notify) callbacks.onLayer?.("labels", visible);
  };

  const stopFollow = (notify = true): void => {
    const wasFollowing = following;
    following = false;
    followId = null;
    followCurve = null;
    followLength = 0;
    followT = 0;
    pipelines.setFollow(null);
    if (!wasFollowing) return;
    if (cameraTween) {
      cameraTween.kill();
      cameraTween = null;
    }
    cameraAnimating = false;
    orbit?.sync();
    if (notify) callbacks.onFollow?.(false);
  };

  const animateCamera = (
    to: Partial<CameraState>,
    duration = 1,
    onDone?: () => void,
    keepFollow = false,
  ): void => {
    if (!keepFollow) stopFollow();
    cameraTween?.kill();
    cameraAnimating = true;
    orbit?.setAutoRotate(false);
    cameraTween = gsap.to(rig.state, {
      ...to,
      duration,
      ease: "power2.inOut",
      overwrite: true,
      onComplete: () => {
        cameraTween = null;
        cameraAnimating = false;
        orbit?.sync();
        onDone?.();
      },
    });
  };

  const selectById = (id: string, focusCamera: boolean): void => {
    const detail = buildFeatureDetail(field, id);
    if (!detail) return;
    selectedId = id;
    selectedKind = detail.kind;
    callbacks.onSelect?.(detail);
    labels.setSelected(id);
    effects.setSelection(detail.kind, id);
    pipelines.setSelected(detail.kind === "pipeline" ? id : null);
    if (!focusCamera) return;
    focusFeature(id);
  };

  const clearSelection = (): void => {
    stopFollow();
    orbit?.setLockTarget(null);
    if (trajectoryMode) closeWellTrajectory();
    const hadSelection = Boolean(selectedId);
    selectedId = null;
    selectedKind = null;
    callbacks.onSelect?.(null);
    labels.setSelected(null);
    effects.setSelection("well", null);
    pipelines.setSelected(null);
    if (!hadSelection) return;
    const origin = focusOrigin;
    focusOrigin = null;
    if (tour?.isPlaying()) return;
    if (origin) {
      animateCamera(origin, 0.9);
      return;
    }
    // 巡演 / 告警等入口留下的聚焦没有记录起点，退回标准全景。
    if (Math.hypot(rig.state.x, rig.state.z) > 24) {
      animateCamera(script.overview, 0.95);
    }
  };

  const focusBlock = (id: string): void => {
    const block = field.blocks.find((item) => item.id === id);
    if (!block) return;
    stopFollow();
    orbit?.setLockTarget(null);
    tour?.stop();
    focusOrigin = null;
    selectedId = null;
    selectedKind = null;
    callbacks.onSelect?.(null);
    labels.setSelected(null);
    effects.setSelection("well", null);
    pipelines.setSelected(null);
    animateCamera(
      {
        x: block.center.x,
        z: block.center.z,
        height: 0,
        heading: rig.state.heading,
        pitch: -32,
        range: Math.max(4200, block.radius * 2.8),
      },
      1.05,
    );
  };

  const focusPlatform = (id: string): void => {
    const platform = findPlatform(field, id);
    if (!platform) return;
    stopFollow();
    orbit?.setLockTarget(null);
    tour?.stop();
    focusOrigin = null;
    selectedId = null;
    selectedKind = null;
    callbacks.onSelect?.(null);
    labels.setSelected(null);
    effects.setSelection("well", null);
    pipelines.setSelected(null);
    animateCamera(
      {
        x: platform.pos.x,
        z: platform.pos.z,
        height: 0,
        heading: rig.state.heading,
        pitch: -26,
        range: 1600,
      },
      1.05,
    );
  };

  activateLabel = (id, kind) => {
    if (kind === "block") {
      focusBlock(id);
      return;
    }
    if (kind === "platform") {
      focusPlatform(id);
      return;
    }
    selectById(id, true);
  };

  const enterTourTrajectory = (wellId: string): void => {
    const well = findWell(field, wellId);
    if (!well) return;
    selectById(wellId, false);
    orbit?.setLockTarget(null);
    focusOrigin = null;
    tourTrajectory = true;
    trajectoryMode = true;
    fieldGroup.visible = false;
    labels.setEnabled(false);
    callbacks.onLayer?.("labels", false);
    cesiumBase.setUnderground(true);
    wellTrajectory.open(well);
    orbit?.setPitchRange(-88, 65);
    callbacks.onSceneMode?.("trajectory");
    callbacks.onTourTrajectory?.(true);
  };

  const exitTourTrajectory = (): void => {
    if (!tourTrajectory) return;
    tourTrajectory = false;
    trajectoryMode = false;
    wellTrajectory.close();
    fieldGroup.visible = true;
    cesiumBase.setUnderground(false);
    labels.setEnabled(labelsVisible);
    orbit?.setPitchRange(-85, -14);
    callbacks.onLayer?.("labels", labelsVisible);
    callbacks.onSceneMode?.("surface");
    callbacks.onTourTrajectory?.(false);
  };

  const closeWellTrajectory = (): void => {
    if (!trajectoryMode) return;
    if (tourTrajectory) {
      tourTrajectory = false;
      // 中止巡演回到全景时恢复场区标签；巡演章节本身的标签状态不再沿用。
      labelsVisible = true;
      callbacks.onTourTrajectory?.(false);
      tour?.stop();
      callbacks.onTour?.({ playing: false, chapter: -1, canResume: false });
      tour?.resetProgress();
    }
    trajectoryMode = false;
    focusOrigin = null;
    wellTrajectory.close();
    fieldGroup.visible = true;
    cesiumBase.setUnderground(false);
    labels.setEnabled(labelsVisible);
    orbit?.setPitchRange(-85, -14);
    orbit?.setLockTarget(null);
    callbacks.onLayer?.("labels", labelsVisible);
    callbacks.onSceneMode?.("surface");
    animateCamera(script.overview, 1.15);
  };

  const openWellTrajectory = (id: string): void => {
    const well = findWell(field, id);
    if (!well) return;
    selectById(id, false);
    orbit?.setLockTarget(null);
    focusOrigin = null;
    tourTrajectory = false;
    callbacks.onTourTrajectory?.(false);
    tour?.stop();
    trajectoryMode = true;
    fieldGroup.visible = false;
    labels.setEnabled(false);
    callbacks.onLayer?.("labels", false);
    cesiumBase.setUnderground(true);
    wellTrajectory.open(well);
    orbit?.setPitchRange(-88, 65);
    callbacks.onSceneMode?.("trajectory");
    const sectionDepth = Math.max(1600, Math.ceil((well.depth + 180) / 100) * 100);
    const sectionCenter = -sectionDepth / 2 + 500;
    animateCamera(
      {
        x: well.pos.x,
        z: well.pos.z,
        height: sectionCenter,
        heading: -14,
        pitch: -22,
        range: 15_000,
      },
      1.2,
    );
  };

  const followPose = (t: number, alignHeading = false): CameraState => {
    const curve = followCurve;
    if (!curve) return { ...rig.state };
    const lookAhead = Math.min(FOLLOW_LOOKAHEAD, followLength * 0.25) / followLength;
    const point = curve.getPointAt(Math.min(1, t + lookAhead));
    const tangent = curve.getTangentAt(Math.min(0.9999, t));
    let heading = (Math.atan2(tangent.x, -tangent.z) * 180) / Math.PI;
    if (alignHeading) {
      // 入镜时取与当前朝向最近的等价角，避免绕远路转一大圈。
      const delta = ((((heading - rig.state.heading) % 360) + 540) % 360) - 180;
      heading = rig.state.heading + delta;
    }
    const edge = Math.min(1, Math.min(t, 1 - t) / 0.12);
    return {
      x: point.x,
      z: point.z,
      height: 5,
      heading,
      pitch: FOLLOW_PITCH,
      range: FOLLOW_EDGE_RANGE + (FOLLOW_RANGE - FOLLOW_EDGE_RANGE) * edge,
    };
  };

  const advanceFollow = (dt: number): void => {
    if (!following || !followCurve) return;
    followT = Math.min(1, followT + dt / followDuration);
    Object.assign(rig.state, followPose(followT));
    if (followId) {
      const lead = Math.min(FOLLOW_FILL_LEAD, followLength * 0.1) / followLength;
      pipelines.setFollow(followId, Math.min(1, followT + lead));
    }
    if (followT < 1) return;
    // 跟随结束保留满格实线，直到取消选中、切换目标或重新跟随。
    if (followId) pipelines.setFollow(followId, 1);
    following = false;
    followId = null;
    followCurve = null;
    orbit?.setLockTarget({ x: rig.state.x, z: rig.state.z });
    orbit?.sync();
    callbacks.onFollow?.(false);
  };

  const startFollow = (id: string): void => {
    const pipeline = findPipeline(field, id);
    if (!pipeline || pipeline.status !== "running") return;
    if (trajectoryMode) closeWellTrajectory();
    tour?.stop();
    stopFollow(false);
    orbit?.setLockTarget(null);
    if (selectedId !== id) selectById(id, false);
    if (selectedId !== id) return;
    const points = pipeline.path.map((point) => new THREE.Vector3(point.x, 5, point.z));
    if (points.length < 2) return;
    const curve = new THREE.CatmullRomCurve3(points);
    const length = curve.getLength();
    if (length < 1) return;
    if (!focusOrigin) focusOrigin = { ...rig.state };
    followId = id;
    followCurve = curve;
    followLength = length;
    followT = 0;
    followDuration = Math.min(
      FOLLOW_MAX_DURATION,
      Math.max(FOLLOW_MIN_DURATION, length / FOLLOW_SPEED),
    );
    following = true;
    pipelines.setFollow(id, 0);
    callbacks.onFollow?.(true);
    // 先飞到起点机位，再按帧推进；这段过渡不打断跟随状态。
    animateCamera(followPose(0, true), 1.1, undefined, true);
  };

  const focusFeature = (id: string): void => {
    const detail = buildFeatureDetail(field, id);
    if (!detail) return;
    stopFollow();
    const wasTrajectory = trajectoryMode;
    if (wasTrajectory) closeWellTrajectory();
    if (wasTrajectory) focusOrigin = { ...script.overview };
    else if (!focusOrigin) focusOrigin = { ...rig.state };
    tour?.stop();
    if (selectedId !== id) selectById(id, false);
    const target =
      detail.kind === "well"
        ? findWell(field, detail.wellId ?? id)
        : detail.kind === "station"
          ? findStation(field, detail.stationId ?? id)
          : findPipeline(field, detail.pipelineId ?? id);
    if (!target) return;
    const pos =
      detail.kind === "pipeline"
        ? (target as { path: { x: number; z: number }[] }).path[
            Math.floor((target as { path: { x: number; z: number }[] }).path.length / 2)
          ]
        : (target as { pos: { x: number; z: number } }).pos;
    // 选中即锁定轨道中心：之后旋转 / 缩放都围绕该物体，不把它拖出画面。
    orbit?.setLockTarget({ x: pos.x, z: pos.z });
    animateCamera(
      {
        x: pos.x,
        z: pos.z,
        height: 0,
        heading: rig.state.heading,
        pitch: detail.kind === "well" ? -18 : detail.kind === "station" ? -25 : -25,
        range: detail.kind === "well" ? 340 : detail.kind === "station" ? 820 : 1100,
      },
      1.05,
    );
  };

  const handlePick = (result: PickResult | null): void => {
    if (!result) {
      lastWellPick = { id: "", time: 0 };
      clearSelection();
      return;
    }
    if (result.kind === "well") {
      const now = performance.now();
      if (lastWellPick.id === result.id && now - lastWellPick.time < 340) {
        lastWellPick = { id: "", time: 0 };
        openWellTrajectory(result.id);
      } else {
        lastWellPick = { id: result.id, time: now };
        selectById(result.id, true);
      }
      return;
    }
    lastWellPick = { id: "", time: 0 };
    selectById(result.id, true);
  };

  const handleHover = (result: { result: PickResult; x: number; y: number } | null): void => {
    if (!result) {
      callbacks.onHover?.(null);
      return;
    }
    const detail = buildFeatureDetail(field, result.result.id);
    if (!detail) {
      callbacks.onHover?.(null);
      return;
    }
    const firstMetric = detail.metrics[0];
    const meta = firstMetric
      ? `${firstMetric.label} ${firstMetric.value}${firstMetric.unit}`
      : detail.subtitle;
    callbacks.onHover?.({
      visible: true,
      x: result.x,
      y: result.y,
      name: detail.name,
      kindLabel:
        result.result.kind === "well" ? "井位" : result.result.kind === "station" ? "站库" : "管线",
      meta,
    });
  };

  const handleInteract = (): void => {
    if (destroyed) return;
    // 跟随期间忽略拖拽 / 缩放，由按钮或切换选中结束跟随。
    if (following) return;
    if (cameraTween) {
      cameraTween.kill();
      cameraTween = null;
    }
    cameraAnimating = false;
    if (tour?.isPlaying()) {
      tour.stop();
    }
    orbit?.setAutoRotate(false);
    orbit?.sync();
    callbacks.onHover?.(null);
  };

  picker = createPicker({
    stage: elements.stage,
    canvas: cesiumBase.viewer.scene.canvas,
    camera: stage.camera,
    getPickables: () => [...facilities.pickables, ...pipelines.pickables],
    onPick: handlePick,
    onHover: handleHover,
  });

  orbit = createOrbitController({
    canvas: cesiumBase.viewer.scene.canvas,
    state: rig.state,
    onTap: (x, y) => picker?.tap(x, y),
    onInteract: handleInteract,
  });

  tour = createTourController(rig, script, {
    onTour: (patch) => {
      callbacks.onTour?.(patch);
      // 暂停 / 结束巡演后立刻把轨道目标对到当前机位，并停掉自动环绕，
      // 否则暂停在地层柱上时镜头仍在缓慢转动，层间缝会持续闪。
      if (patch.playing === false) {
        orbit?.setAutoRotate(false);
        orbit?.sync();
      }
    },
    onCue: (cue, shot) => {
      callbacks.onCaption?.(shot.label, shot.subtitle ?? "");
      // 同一章节内切换镜头目标时，详情卡同步切换。
      if (shot.targetId) selectById(shot.targetId, false);
    },
    onChapterStart: (chapter) => {
      focusOrigin = null;
      if (chapter.trajectoryWellId) {
        enterTourTrajectory(chapter.trajectoryWellId);
      } else if (tourTrajectory) {
        exitTourTrajectory();
      }
      applyLabels(chapter.labels ?? true);
      const targetId = chapter.shots.find((shot) => shot.targetId)?.targetId;
      if (targetId) selectById(targetId, false);
      else if (chapter.id === "overview") clearSelection();
    },
    onComplete: () => {
      orbit?.sync();
      orbit?.setAutoRotate(true);
    },
  });

  const preRender = (): void => {
    if (destroyed) return;
    const now = performance.now();
    const dt = Math.min(0.06, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    frameDt = dt;
    elapsed += dt;

    if (!cameraAnimating && !tour?.isPlaying()) {
      if (following) advanceFollow(dt);
      else orbit?.update(dt);
    }
    rig.apply();

    const range = rig.state.range;
    fieldGroup.visible = !trajectoryMode && range < 200_000;
    // 近景交给井口模型，二维圆环只在 2.6–6km 的中景当作定位点。
    facilities.setMarkerMode(
      trajectoryMode ? "hidden" : range > 6000 ? "overview" : range < 2600 ? "near" : "detail",
    );

    if (now - lastCameraUpdate > 480) {
      lastCameraUpdate = now;
      callbacks.onCamera?.(rig.getHud());
    }

    if (now - lastProgressPoll > 100) {
      lastProgressPoll = now;
      callbacks.onTourProgress?.(tour?.getProgress() ?? 0);
    }
  };

  const postRender = (): void => {
    if (destroyed) return;
    cameraSync.sync(stage.camera, cesiumBase.viewer.camera);
    facilities.update(elapsed, frameDt);
    pipelines.update(elapsed, rig.state.range);
    effects.update(elapsed);
    wellTrajectory.update(elapsed);

    stage.render();
    labels.update(stage.camera, rig.state.range);
    labels.render(stage.camera);

    fpsFrames += 1;
    const now = performance.now();
    const windowMs = now - fpsWindowStart;
    if (windowMs >= 1000) {
      debugFps = (fpsFrames * 1000) / windowMs;
      fpsFrames = 0;
      fpsWindowStart = now;
      callbacks.onFps?.(debugFps);
    }

    if (!started) {
      started = true;
      callbacks.onReady?.();
    }
  };

  const removePre = cesiumBase.viewer.scene.preRender.addEventListener(preRender);
  const removePost = cesiumBase.viewer.scene.postRender.addEventListener(postRender);

  const tickTimer = window.setInterval(() => {
    if (destroyed || document.hidden) return;
    const result = simulation.tick();
    const activeAlarms = result.alarms.filter((alarm) => alarm.status !== "resolved");
    const newAlarm = activeAlarms.find((alarm) => !activeAlarmIds.has(alarm.id));
    activeAlarmIds = new Set(activeAlarms.map((alarm) => alarm.id));
    if (newAlarm) effects.triggerAlarm(newAlarm.targetId);
    if (!activeAlarms.length) effects.clearAlarm();
    pipelines.refresh(field);
    labels.updateField(field);
    labels.setAlarms(activeAlarmTargets());
    callbacks.onTick?.(result.stats, result.alarms);
    if (selectedId) {
      const detail = buildFeatureDetail(field, selectedId);
      if (detail) callbacks.onSelect?.(detail);
    }
  }, 3000);

  let wasPlayingOnHide = false;
  const handleVisibility = (): void => {
    if (document.hidden) {
      wasPlayingOnHide = Boolean(tour?.isPlaying());
      if (wasPlayingOnHide) tour?.pause();
    } else if (wasPlayingOnHide) {
      wasPlayingOnHide = false;
      tour?.resume();
    }
  };
  document.addEventListener("visibilitychange", handleVisibility);

  callbacks.onTick?.(simulation.getStats(), simulation.getAlarms());

  if (exposeDebug) {
    (window as unknown as { __af?: unknown }).__af = {
      stage,
      rig,
      orbit,
      tour,
      viewer: cesiumBase.viewer,
      picker,
      labels,
      wellTrajectory,
      focusFeature,
      clearSelection,
      startFollow,
      stopFollow,
      handlePick,
      openWellTrajectory,
      closeWellTrajectory,
      ackAlarm: (id: string) => {
        simulation.ackAlarm(id);
        effects.clearAlarm();
        refreshAlarms();
      },
      handleInteract,
    };
  }

  return {
    focusFeature,
    clearSelection,
    followPipeline: (id: string) => startFollow(id),
    stopFollow: () => {
      stopFollow();
      if (selectedKind === "pipeline" && selectedId) {
        // 手动停下时管线仍选中：把当前机位中心锁在管线上，后续旋转 / 缩放不飘走。
        orbit?.setLockTarget({ x: rig.state.x, z: rig.state.z });
        orbit?.sync();
      }
    },
    setLayer: (key: LayerKey, visible: boolean) => {
      if (key === "wells") {
        facilities.wellGroup.visible = visible;
        labels.setKindEnabled("well", visible);
      } else if (key === "stations") {
        facilities.stationGroup.visible = visible;
        labels.setKindEnabled("station", visible);
        labels.setKindEnabled("platform", visible);
      } else if (key === "pipelines") {
        pipelines.group.visible = visible;
        labels.setKindEnabled("pipeline", visible);
        if (!visible) stopFollow();
      } else if (key === "blocks") {
        facilities.blockGroup.visible = visible;
        labels.setKindEnabled("block", visible);
      } else if (key === "labels") {
        applyLabels(visible);
      }
    },
    setTheme: (theme: ThemeMode) => {
      const palette = getSceneTheme(theme);
      cesiumBase.applyTheme(theme);
      stage.applyTheme(theme);
      facilities.applyTheme(palette);
      pipelines.applyTheme(palette);
      effects.applyTheme(palette);
      wellTrajectory.applyTheme(palette);
    },
    openWellTrajectory,
    closeWellTrajectory,
    playTour: () => {
      if (trajectoryMode && !tourTrajectory) closeWellTrajectory();
      stopFollow();
      orbit?.setLockTarget(null);
      focusOrigin = null;
      tour?.play();
    },
    pauseTour: () => {
      tour?.pause();
      orbit?.setAutoRotate(false);
    },
    resumeTour: () => {
      if (trajectoryMode && !tourTrajectory) closeWellTrajectory();
      stopFollow();
      orbit?.setLockTarget(null);
      focusOrigin = null;
      tour?.resume();
    },
    nextChapter: () => {
      if (trajectoryMode && !tourTrajectory) closeWellTrajectory();
      stopFollow();
      orbit?.setLockTarget(null);
      focusOrigin = null;
      tour?.next();
    },
    goToChapter: (index: number) => {
      if (trajectoryMode && !tourTrajectory) closeWellTrajectory();
      stopFollow();
      orbit?.setLockTarget(null);
      focusOrigin = null;
      tour?.goTo(index);
    },
    resetView: () => {
      if (trajectoryMode) closeWellTrajectory();
      stopFollow();
      orbit?.setLockTarget(null);
      focusOrigin = null;
      animateCamera(script.overview, 1.15);
    },
    ackAlarm: (id: string) => {
      simulation.ackAlarm(id);
      effects.clearAlarm();
      refreshAlarms();
    },
    setQuality: (next: QualityLevel) => {
      stage.setQuality(next);
    },
    getCameraHud: () => rig.getHud(),
    getDebugInfo: (): DebugInfo => ({
      fps: Math.round(debugFps),
      drawCalls: stage.renderer.info.render.calls,
      triangles: stage.renderer.info.render.triangles,
      quality: stage.quality,
      labels: labels.getVisibleCount(),
    }),
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      window.clearInterval(tickTimer);
      document.removeEventListener("visibilitychange", handleVisibility);
      removePre();
      removePost();
      cameraTween?.kill();
      cameraTween = null;
      tour?.destroy();
      orbit?.destroy();
      picker?.destroy();
      labels.dispose();
      wellTrajectory.dispose();
      effects.dispose();
      pipelines.dispose();
      facilities.dispose();
      cameraSync.destroy();
      stage.dispose();
      cesiumBase.destroy();
    },
  };
}
