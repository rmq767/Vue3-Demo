import * as Cesium from "cesium";
import { hasSelfIntersection, pickLngLat, toCartesian } from "./geo";
import { MIN_POSITIONS } from "./types";
import type { GeometryType, LngLat, MapFeature } from "./types";

/**
 * 绘制会话。
 *
 * 交互只有两条主线，不做隐藏判定：
 * - 绘制态：点击加点，鼠标移动显示预览线，点「完成绘制」结束；
 * - 编辑态：拖动顶点改位置，点击线段中点插入顶点，Delete 或右键删除顶点。
 *
 * 撤销历史基于坐标快照，两态通用。
 */

const ENTITY_NAME = {
  vertex: "gis-sketch-vertex",
  midpoint: "gis-sketch-midpoint",
  shape: "gis-sketch-shape",
  rubber: "gis-sketch-rubber",
} as const;

/** 撤销历史上限，避免长时间操作占用内存 */
const HISTORY_LIMIT = 50;

/** 顶点抬高一点，避免被地表遮挡 */
const VERTEX_HEIGHT = 8;
/** 预览线再抬高一些，避免与地表深度冲突导致闪烁 */
const RUBBER_HEIGHT = 3;

const COLOR = {
  vertex: Cesium.Color.fromCssColorString("#ff4d4f"),
  selected: Cesium.Color.fromCssColorString("#faad14"),
  midpoint: Cesium.Color.fromCssColorString("#1677ff"),
  shape: Cesium.Color.fromCssColorString("#1677ff"),
};

export type SketchPhase = "drawing" | "editing";

export interface SketchOptions {
  viewer: Cesium.Viewer;
  mode: GeometryType;
  /** 坐标变化时回调 */
  onChange?: (positions: LngLat[], phase: SketchPhase) => void;
  /** 进入编辑态时回调 */
  onFinish?: (positions: LngLat[]) => void;
}

export interface SketchSession {
  getPositions(): LngLat[];
  getPhase(): SketchPhase;
  /** 是否有可撤销的操作 */
  canUndo(): boolean;
  /** 结束绘制并进入编辑态；顶点不足时返回 false */
  finish(): boolean;
  /** 撤销上一步操作（加点、插点、删点、拖动） */
  undo(): boolean;
  /** 清空当前要素 */
  clear(): void;
  destroy(): void;
}

export function createSketch(options: SketchOptions): SketchSession {
  const { viewer, mode, onChange, onFinish } = options;
  const handler = viewer.screenSpaceEventHandler;

  const positions: LngLat[] = [];
  const history: LngLat[][] = [];
  let phase: SketchPhase = "drawing";
  let selected: number | null = null;
  let dragging: number | null = null;
  let dragStart: LngLat[] | null = null;
  let dragMoved = false;

  const dataSource = new Cesium.CustomDataSource("gis-sketch");
  viewer.dataSources.add(dataSource);

  let shape: Cesium.Entity | null = null;
  let rubber: Cesium.Entity | null = null;
  let vertexEntities: Cesium.Entity[] = [];
  let midpointEntities: Cesium.Entity[] = [];

  const snapshot = (): LngLat[] => positions.map((position) => ({ ...position }));
  const requestRender = () => viewer.scene.requestRender();

  const emitChange = () => onChange?.(snapshot(), phase);

  const pushHistory = (state: LngLat[] = snapshot()) => {
    history.push(state);
    if (history.length > HISTORY_LIMIT) {
      history.shift();
    }
  };

  // ---------------------------------------------------------------- 渲染

  /**
   * 轮廓线的坐标缓存。
   * 拖动时只改这个数组的内容，配合 CallbackProperty 让 Cesium 走动态更新，
   * 避免每帧替换 Property 造成的几何重建滞后和残影。
   */
  const outlineCache: Cesium.Cartesian3[] = [];

  const refreshOutline = (): Cesium.Cartesian3[] => {
    const cartesians = positions.map((position) => toCartesian(position));
    outlineCache.length = 0;
    outlineCache.push(...cartesians);
    if (mode === "polygon" && cartesians.length >= 3) {
      outlineCache.push(cartesians[0]);
    }
    return cartesians;
  };

  /** 完整重建形状，只在顶点数量发生结构性变化时调用 */
  const rebuildShape = () => {
    if (shape) {
      dataSource.entities.remove(shape);
      shape = null;
    }

    const enough =
      mode === "polyline" ? positions.length >= 2 : positions.length >= 3;
    if (!enough) {
      outlineCache.length = 0;
      return;
    }

    const cartesians = refreshOutline();
    shape = new Cesium.Entity({
      name: ENTITY_NAME.shape,
      polyline: {
        positions: new Cesium.CallbackProperty(() => outlineCache, false),
        width: 4,
        material: COLOR.shape,
      },
      polygon:
        mode === "polygon"
          ? {
              hierarchy: new Cesium.PolygonHierarchy(cartesians),
              material: COLOR.shape.withAlpha(0.25),
              // 自相交的多边形三角化会出空洞，这种情况只画轮廓不填充
              fill: !hasSelfIntersection(positions),
            }
          : undefined,
    });
    dataSource.entities.add(shape);
  };

  /**
   * 拖动中的轻量更新：只刷新轮廓缓存，隐藏填充面。
   * 面每帧重建会落后于轮廓，看上去就像"面里还留着上一条线"，
   * 所以拖动期间先不显示填充，松手后再重建。
   */
  const updateShapeOnDrag = () => {
    if (!shape) {
      return;
    }
    refreshOutline();
    if (shape.polygon) {
      shape.polygon.show = new Cesium.ConstantProperty(false);
    }
  };

  const createVertex = (position: LngLat, index: number) => {
    const entity = new Cesium.Entity({
      name: ENTITY_NAME.vertex,
      position: toCartesian(position, VERTEX_HEIGHT),
      point: {
        pixelSize: selected === index ? 14 : 10,
        color: selected === index ? COLOR.selected : COLOR.vertex,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label:
        mode === "point"
          ? undefined
          : {
              text: String(index + 1),
              font: "12px sans-serif",
              fillColor: Cesium.Color.WHITE,
              showBackground: true,
              backgroundColor: COLOR.vertex.withAlpha(0.85),
              pixelOffset: new Cesium.Cartesian2(0, -18),
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
    });
    dataSource.entities.add(entity);
    return entity;
  };

  /** 两个顶点之间的球面中点，作为插入顶点的落点 */
  const midpointOf = (from: LngLat, to: LngLat): LngLat => {
    const mid = Cesium.Cartesian3.midpoint(
      toCartesian(from),
      toCartesian(to),
      new Cesium.Cartesian3()
    );
    const cartographic = Cesium.Cartographic.fromCartesian(mid);
    const factor = 1e6;
    return {
      lng:
        Math.round(Cesium.Math.toDegrees(cartographic.longitude) * factor) /
        factor,
      lat:
        Math.round(Cesium.Math.toDegrees(cartographic.latitude) * factor) /
        factor,
    };
  };

  /** 中点的段落数：面是闭合的，最后一段连回起点 */
  const segmentCount = () => {
    if (positions.length < 2 || mode === "point") {
      return 0;
    }
    return mode === "polygon" ? positions.length : positions.length - 1;
  };

  const renderVertices = () => {
    vertexEntities.forEach((entity) => dataSource.entities.remove(entity));
    vertexEntities = positions.map((position, index) =>
      createVertex(position, index)
    );
  };

  const renderMidpoints = () => {
    midpointEntities.forEach((entity) => dataSource.entities.remove(entity));
    midpointEntities = [];

    if (phase !== "editing") {
      return;
    }

    const total = segmentCount();
    for (let index = 0; index < total; index += 1) {
      const from = positions[index];
      const to = positions[(index + 1) % positions.length];
      if (!from || !to) {
        continue;
      }
      const entity = new Cesium.Entity({
        name: ENTITY_NAME.midpoint,
        position: toCartesian(midpointOf(from, to), VERTEX_HEIGHT),
        point: {
          pixelSize: 7,
          color: COLOR.midpoint,
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 1.5,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      });
      dataSource.entities.add(entity);
      midpointEntities.push(entity);
    }
  };

  const renderAll = () => {
    rebuildShape();
    renderVertices();
    renderMidpoints();
    requestRender();
  };

  /**
   * 拖动顶点时只更新受影响的相邻中点位置，不重建实体。
   * 一条边由两个端点决定，所以一个顶点最多影响前后两段的中点。
   */
  const updateMidpointsOnDrag = (vertexIndex: number) => {
    if (phase !== "editing") {
      return;
    }
    const count = positions.length;
    const total = segmentCount();
    for (let index = 0; index < total; index += 1) {
      const start = index;
      const end = (index + 1) % count;
      if (start !== vertexIndex && end !== vertexIndex) {
        continue;
      }
      const entity = midpointEntities[index];
      const from = positions[start];
      const to = positions[end];
      if (!entity || !from || !to) {
        continue;
      }
      entity.position = new Cesium.ConstantPositionProperty(
        toCartesian(midpointOf(from, to), VERTEX_HEIGHT)
      );
    }
  };

  // ---------------------------------------------------------- 橡皮筋预览

  /** 预览线的坐标缓存，配合 CallbackProperty 使用 */
  const rubberCache: Cesium.Cartesian3[] = [];

  const ensureRubber = () => {
    if (!rubber) {
      rubber = new Cesium.Entity({
        name: ENTITY_NAME.rubber,
        polyline: {
          // 同样用可缓存的 CallbackProperty，绘制中只改数组内容
          positions: new Cesium.CallbackProperty(() => rubberCache, false),
          width: 2,
          // 用实线而不是虚线，虚线的间隔容易被误认为渲染闪烁
          material: COLOR.shape.withAlpha(0.85),
        },
      });
      dataSource.entities.add(rubber);
    }
    return rubber;
  };

  /** 预览线：最后一个顶点 → 鼠标位置（面模式再连回起点） */
  const syncRubber = (cursor?: LngLat) => {
    // 点模式只有一个位置，不需要预览线
    if (
      mode === "point" ||
      phase !== "drawing" ||
      !cursor ||
      !positions.length
    ) {
      rubberCache.length = 0;
      if (rubber) {
        rubber.show = false;
      }
      return;
    }

    const entity = ensureRubber();
    const last = positions[positions.length - 1];
    rubberCache.length = 0;
    rubberCache.push(toCartesian(last, RUBBER_HEIGHT));
    rubberCache.push(toCartesian(cursor, RUBBER_HEIGHT));

    // 面模式下补一条回到起点的线，直观看到闭合后的形状
    if (mode === "polygon" && positions.length >= 2) {
      rubberCache.push(toCartesian(positions[0], RUBBER_HEIGHT));
    }

    entity.show = true;
  };

  const hideRubber = () => {
    rubberCache.length = 0;
    if (rubber) {
      rubber.show = false;
    }
  };

  // ------------------------------------------------------------ 数据变更

  const appendPosition = (position: LngLat) => {
    pushHistory();
    if (mode === "point") {
      // 点模式只有一个点，重复点击即移动
      positions.length = 0;
      selected = null;
    }
    positions.push(position);
    selected = null;
    renderAll();
    emitChange();
  };

  const insertAt = (segment: number) => {
    const from = positions[segment];
    const to = positions[(segment + 1) % positions.length];
    if (!from || !to) {
      return;
    }
    pushHistory();
    positions.splice(segment + 1, 0, midpointOf(from, to));
    selected = segment + 1;
    renderAll();
    emitChange();
  };

  const removeAt = (index: number) => {
    if (!positions[index]) {
      return;
    }
    pushHistory();
    positions.splice(index, 1);
    selected = null;
    // 面删除到不足 3 点时退化为绘制态，避免出现半残图形
    if (phase === "editing" && positions.length < MIN_POSITIONS[mode]) {
      phase = "drawing";
    }
    renderAll();
    emitChange();
  };

  // -------------------------------------------------------------- 拾取

  const pickEntity = (screen: Cesium.Cartesian2): Cesium.Entity | null => {
    const picked = viewer.scene.pick(screen);
    return picked?.id instanceof Cesium.Entity ? picked.id : null;
  };

  const vertexIndexOf = (entity: Cesium.Entity | null): number =>
    entity ? vertexEntities.indexOf(entity) : -1;

  const midpointIndexOf = (entity: Cesium.Entity | null): number =>
    entity ? midpointEntities.indexOf(entity) : -1;

  // -------------------------------------------------------------- 交互

  /** 拖动顶点后紧跟着的那次 click 需要忽略 */
  let suppressNextClick = false;

  /** 只更新顶点的选中样式，避免为了高亮重建实体导致画面闪烁 */
  const updateSelection = () => {
    vertexEntities.forEach((entity, index) => {
      const point = entity.point;
      if (!point) {
        return;
      }
      const active = selected === index;
      point.pixelSize = new Cesium.ConstantProperty(active ? 14 : 10);
      point.color = new Cesium.ConstantProperty(
        active ? COLOR.selected : COLOR.vertex
      );
    });
    requestRender();
  };

  const onClick = (event: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    // 拖动顶点后抬手会补发一次 click，这里吞掉，避免位置被覆盖
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }

    const entity = pickEntity(event.position);
    const vertexIndex = vertexIndexOf(entity);

    // 点模式只有一个位置，点击即定位，不参与选中 / 编辑逻辑
    if (mode === "point") {
      // 点在现有点位上说明位置没变，跳过，避免产生空撤销记录
      if (vertexIndex >= 0) {
        return;
      }
      const position = pickLngLat(viewer, event.position);
      if (position) {
        appendPosition(position);
      }
      return;
    }

    if (phase === "editing") {
      // 编辑态：点中点插入顶点，点顶点选中，点空白取消选中
      const midpointIndex = midpointIndexOf(entity);
      if (midpointIndex >= 0) {
        insertAt(midpointIndex);
        return;
      }
      const next = vertexIndex >= 0 ? vertexIndex : null;
      if (next !== selected) {
        selected = next;
        updateSelection();
      }
      return;
    }

    // 绘制态：点中已有顶点时不加点
    if (vertexIndex >= 0) {
      selected = vertexIndex;
      updateSelection();
      return;
    }

    const position = pickLngLat(viewer, event.position);
    if (!position) {
      return;
    }

    appendPosition(position);
    syncRubber();
  };

  const onLeftDown = (event: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    suppressNextClick = false;
    const index = vertexIndexOf(pickEntity(event.position));
    if (index < 0) {
      return;
    }
    dragging = index;
    // 记录拖动起点，只有真正移动过才写入撤销历史
    dragStart = snapshot();
    dragMoved = false;
    // 拖动顶点期间锁住相机，避免地图跟着一起转
    const controller = viewer.scene.screenSpaceCameraController;
    controller.enableRotate = false;
    controller.enableTranslate = false;
    controller.enableZoom = false;
  };

  const onLeftUp = () => {
    if (dragging === null) {
      return;
    }
    const moved = dragMoved;
    // 拖动过就把紧随其后的 click 忽略掉，保住拖动结果
    suppressNextClick = moved;
    dragging = null;
    dragStart = null;
    dragMoved = false;
    const controller = viewer.scene.screenSpaceCameraController;
    controller.enableRotate = true;
    controller.enableTranslate = true;
    controller.enableZoom = true;
    if (moved) {
      // 拖动期间隐藏了填充面，松手后重建一次，把面和中点补齐
      renderAll();
    }
    emitChange();
    requestRender();
  };

  const onRightClick = (event: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    const index = vertexIndexOf(pickEntity(event.position));
    if (index >= 0) {
      removeAt(index);
    }
  };

  const onMouseMove = (
    event: Cesium.ScreenSpaceEventHandler.MotionEvent
  ) => {
    const entity = pickEntity(event.endPosition);

    if (dragging !== null) {
      const position = pickLngLat(viewer, event.endPosition);
      const vertex = vertexEntities[dragging];
      if (!position || !vertex) {
        return;
      }
      // 首次移动时才记入历史，单纯的点击选中不产生多余撤销步
      if (!dragMoved && dragStart) {
        pushHistory(dragStart);
        dragMoved = true;
      }
      positions[dragging] = position;
      vertex.position = new Cesium.ConstantPositionProperty(
        toCartesian(position, VERTEX_HEIGHT)
      );
      // 只刷新轮廓、移动相邻中点，不重建几何，避免拖动过程闪断
      updateShapeOnDrag();
      updateMidpointsOnDrag(dragging);
      return;
    }

    if (phase === "drawing") {
      viewer.canvas.style.cursor = "crosshair";
      // 点模式没有预览线，省掉一次拾取
      if (mode !== "point") {
        syncRubber(pickLngLat(viewer, event.endPosition) ?? undefined);
      }
      return;
    }

    // 编辑态：用光标形状提示可操作目标
    if (midpointIndexOf(entity) >= 0) {
      viewer.canvas.style.cursor = "copy";
    } else if (vertexIndexOf(entity) >= 0) {
      viewer.canvas.style.cursor = "grab";
    } else {
      viewer.canvas.style.cursor = "default";
    }
  };

  // ------------------------------------------------------------ 快捷键

  const isTypingTarget = (target: EventTarget | null): boolean => {
    const element = target as HTMLElement | null;
    if (!element) {
      return false;
    }
    const tag = element.tagName;
    return (
      tag === "INPUT" || tag === "TEXTAREA" || element.isContentEditable === true
    );
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // 输入框里按键时不拦截，否则会影响页面正常输入
    if (isTypingTarget(event.target)) {
      return;
    }

    switch (event.key) {
      case "Enter":
        if (phase === "drawing" && finish()) {
          event.preventDefault();
        }
        break;
      case "Escape":
        if (phase === "drawing") {
          finish();
        } else {
          selected = null;
          renderAll();
        }
        break;
      case "Delete":
      case "Backspace":
        if (selected !== null) {
          removeAt(selected);
          event.preventDefault();
        }
        break;
      case "z":
      case "Z":
        if (event.ctrlKey || event.metaKey) {
          undo();
          event.preventDefault();
        }
        break;
      default:
        break;
    }
  };

  const preventContextMenu = (event: Event) => event.preventDefault();

  handler.setInputAction(onClick, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  handler.setInputAction(onLeftDown, Cesium.ScreenSpaceEventType.LEFT_DOWN);
  handler.setInputAction(onLeftUp, Cesium.ScreenSpaceEventType.LEFT_UP);
  handler.setInputAction(onRightClick, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
  handler.setInputAction(onMouseMove, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
  window.addEventListener("pointerup", onLeftUp);
  window.addEventListener("keydown", onKeyDown);
  viewer.canvas.addEventListener("contextmenu", preventContextMenu);
  viewer.canvas.style.cursor = "crosshair";

  // -------------------------------------------------------------- 对外

  function finish(): boolean {
    // 点只有一个位置，没有"绘制完成"这一说，直接视为完成
    if (mode === "point") {
      return positions.length >= MIN_POSITIONS.point;
    }
    if (phase === "editing") {
      return true;
    }
    if (positions.length < MIN_POSITIONS[mode]) {
      return false;
    }
    phase = "editing";
    selected = null;
    hideRubber();
    renderAll();
    emitChange();
    onFinish?.(snapshot());
    return true;
  }

  function undo(): boolean {
    const previous = history.pop();
    if (!previous) {
      return false;
    }
    positions.length = 0;
    positions.push(...previous);
    selected = null;
    // 撤销后顶点可能不足以支撑当前几何，退回绘制态
    if (phase === "editing" && positions.length < MIN_POSITIONS[mode]) {
      phase = "drawing";
    }
    renderAll();
    emitChange();
    return true;
  }

  return {
    getPositions: snapshot,
    getPhase: () => phase,
    canUndo: () => history.length > 0,
    finish,
    undo,
    clear: () => {
      pushHistory();
      positions.length = 0;
      selected = null;
      phase = "drawing";
      hideRubber();
      rebuildShape();
      renderVertices();
      renderMidpoints();
      emitChange();
      requestRender();
    },
    destroy: () => {
      window.removeEventListener("pointerup", onLeftUp);
      window.removeEventListener("keydown", onKeyDown);
      // viewer 销毁后 canvas / scene 等字段已被置空，所有 viewer 访问都要在此之后
      if (viewer.isDestroyed()) {
        return;
      }
      viewer.canvas.removeEventListener("contextmenu", preventContextMenu);
      handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
      handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOWN);
      handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_UP);
      handler.removeInputAction(Cesium.ScreenSpaceEventType.RIGHT_CLICK);
      handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
      const controller = viewer.scene.screenSpaceCameraController;
      controller.enableRotate = true;
      controller.enableTranslate = true;
      controller.enableZoom = true;
      viewer.canvas.style.cursor = "";
      viewer.dataSources.remove(dataSource, true);
      requestRender();
    },
  };
}

/** 把绘制结果组装成统一的要素结构 */
export function toFeature(
  type: GeometryType,
  positions: LngLat[],
  name?: string
): MapFeature {
  return { type, name, positions };
}
