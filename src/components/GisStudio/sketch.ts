/**
 * 绘制会话（Sketch Session）。
 *
 * 这是编辑能力的核心：把一个 Cesium Viewer 变成「可绘制、可编辑的要素」。
 * 对外只暴露一个 createSketch()，内部用闭包维护状态，调用方拿到的是
 * 一组命令式方法（finish / undo / clear / destroy），不需要了解事件细节。
 *
 * ── 两种状态 ──────────────────────────────────────────────
 * 绘制态（drawing）
 *   点击加顶点；鼠标移动显示预览线；点「完成绘制」或按 Enter 结束。
 *   点模式例外：只有一个位置，点击即定位，不进编辑态。
 *
 * 编辑态（editing）
 *   拖动顶点改位置；点击线段中点插入顶点；Delete 或右键删除顶点；
 *   Esc 取消选中。进入编辑态后不再新增顶点。
 *
 * ── 为什么这样设计 ────────────────────────────────────────
 * 1. 不做双击结束：双击在每个点都会先补一个顶点再结束，判定隐晦且容易误触，
 *    所以结束只保留「完成绘制」按钮和 Enter 两个明确入口。
 * 2. 撤销用坐标快照而不是操作日志：顶点数量很少，快照实现简单、不会漏状态，
 *    且绘制态和编辑态可以共用同一套历史。
 * 3. 拖动时不重建实体：Cesium 每帧替换 Property 会销毁重建几何体，
 *    重建落后一帧，表现为线面断裂、面里残留旧线。所以拖动只改缓存数组，
 *    让 CallbackProperty 走动态更新通道。
 */

import * as Cesium from "cesium";
import { hasSelfIntersection, pickLngLat, toCartesian } from "./geo";
import { MIN_POSITIONS } from "./types";
import type { GeometryType, LngLat, MapFeature } from "./types";

/**
 * 实体名称常量。
 *
 * 通过 scene.pick 拿到实体后，靠 name 区分它是顶点、中点还是形状本身，
 * 统一在这里定义，避免各处硬编码字符串导致拼写不一致。
 */
const ENTITY_NAME = {
  /** 顶点：可拖动、可选中 */
  vertex: "gis-sketch-vertex",
  /** 线段中点：编辑态下点击可插入新顶点 */
  midpoint: "gis-sketch-midpoint",
  /** 折线或多边形本体 */
  shape: "gis-sketch-shape",
  /** 绘制时跟随鼠标的预览线 */
  rubber: "gis-sketch-rubber",
} as const;

/** 撤销历史上限。超过后丢弃最旧的一条，防止长时间编辑把内存吃满 */
const HISTORY_LIMIT = 50;

/** 顶点抬高 8 米：高于地表，避免点标记被地形或影像遮挡 */
const VERTEX_HEIGHT = 8;

/**
 * 预览线抬高 3 米。
 * 如果和地表同高度，两者深度值接近会产生 z-fighting，
 * 表现为线条闪烁、若隐若现。
 */
const RUBBER_HEIGHT = 3;

/** 绘制用色。红=顶点，黄=选中，蓝=中点与形状 */
const COLOR = {
  vertex: Cesium.Color.fromCssColorString("#ff4d4f"),
  selected: Cesium.Color.fromCssColorString("#faad14"),
  midpoint: Cesium.Color.fromCssColorString("#1677ff"),
  shape: Cesium.Color.fromCssColorString("#1677ff"),
};

/** 绘制阶段：绘制中 / 编辑中 */
export type SketchPhase = "drawing" | "editing";

/** 创建绘制会话的参数 */
export interface SketchOptions {
  /** 要挂载绘制能力的地图实例 */
  viewer: Cesium.Viewer;
  /** 本次绘制的几何类型，决定能否结束、是否显示中点等行为 */
  mode: GeometryType;
  /**
   * 坐标或阶段变化时回调。
   * 页面用它实时同步 JSON 展示、按钮禁用状态和提示文案。
   */
  onChange?: (positions: LngLat[], phase: SketchPhase) => void;
  /** 成功从绘制态进入编辑态时回调 */
  onFinish?: (positions: LngLat[]) => void;
}

/** 绘制会话对外暴露的能力 */
export interface SketchSession {
  /** 当前所有顶点（深拷贝，外部修改不会影响内部状态） */
  getPositions(): LngLat[];
  /** 当前阶段 */
  getPhase(): SketchPhase;
  /** 是否存在可撤销的操作 */
  canUndo(): boolean;
  /** 结束绘制并进入编辑态；顶点不足时返回 false，不做任何改变 */
  finish(): boolean;
  /** 撤销上一步（加点、插点、删点、拖动），无历史时返回 false */
  undo(): boolean;
  /** 清空当前要素并退出编辑态 */
  clear(): void;
  /** 注销所有事件、移除数据源。重复调用安全 */
  destroy(): void;
}

/**
 * 在指定地图上开启一次绘制会话。
 *
 * 同一个 viewer 同一时刻只应存在一个会话：切换绘制类型时先 destroy 旧的，
 * 再创建新的，避免多套事件互相覆盖。
 */
export function createSketch(options: SketchOptions): SketchSession {
  const { viewer, mode, onChange, onFinish } = options;
  const handler = viewer.screenSpaceEventHandler;

  // ─────────────────────────── 内部状态 ───────────────────────────

  /** 当前几何的全部顶点，顺序即绘制顺序 */
  const positions: LngLat[] = [];
  /** 撤销栈，存的是每次变更前的坐标快照 */
  const history: LngLat[][] = [];
  /** 当前阶段 */
  let phase: SketchPhase = "drawing";
  /** 编辑态下被选中的顶点下标，null 表示未选中 */
  let selected: number | null = null;
  /** 正在拖动的顶点下标，null 表示没有拖动 */
  let dragging: number | null = null;
  /** 拖动开始时的坐标快照，用于判断是否需要写入历史 */
  let dragStart: LngLat[] | null = null;
  /** 本次拖动是否真的移动过（只是点击不算拖动） */
  let dragMoved = false;

  /**
   * 所有绘制实体都放在独立数据源里。
   * 销毁时一次性移除整个数据源，不会残留半个要素到地图上。
   */
  const dataSource = new Cesium.CustomDataSource("gis-sketch");
  viewer.dataSources.add(dataSource);

  /** 形状实体（折线或多边形），顶点不足时为 null */
  let shape: Cesium.Entity | null = null;
  /** 预览线实体，首次需要时才创建 */
  let rubber: Cesium.Entity | null = null;
  /** 顶点实体，下标与 positions 一一对应 */
  let vertexEntities: Cesium.Entity[] = [];
  /** 中点实体，下标对应「第 i 段边」，顺序与 segmentCount 的遍历顺序一致 */
  let midpointEntities: Cesium.Entity[] = [];

  // ─────────────────────────── 通用小工具 ───────────────────────────

  /** 生成坐标快照，隔离内部可变数组与外部引用 */
  const snapshot = (): LngLat[] => positions.map((position) => ({ ...position }));

  /** 请求重绘。持续渲染模式下并非必须，但保留以兼容未来切换渲染模式 */
  const requestRender = () => viewer.scene.requestRender();

  /** 通知外部状态已变化 */
  const emitChange = () => onChange?.(snapshot(), phase);

  /**
   * 写入撤销历史。
   * @param state 要保存的快照，默认取当前坐标；拖动场景需要传拖动前的快照
   */
  const pushHistory = (state: LngLat[] = snapshot()) => {
    history.push(state);
    if (history.length > HISTORY_LIMIT) {
      history.shift();
    }
  };

  // ─────────────────────────── 形状渲染 ───────────────────────────

  /**
   * 轮廓线的坐标缓存。
   *
   * 关键设计：这个数组的「引用」永不替换，只改里面的内容。
   * 配合下面的 CallbackProperty，Cesium 会把它识别为动态几何，
   * 每帧读取最新值直接更新顶点缓冲，而不是销毁重建整个几何体。
   * 拖动时的平滑跟随就是靠这个机制实现的。
   */
  const outlineCache: Cesium.Cartesian3[] = [];

  /**
   * 把当前顶点同步到轮廓缓存，并返回笛卡尔坐标数组。
   * 多边形会自动在末尾补一个起点坐标形成闭合环。
   */
  const refreshOutline = (): Cesium.Cartesian3[] => {
    const cartesians = positions.map((position) => toCartesian(position));
    outlineCache.length = 0;
    outlineCache.push(...cartesians);
    if (mode === "polygon" && cartesians.length >= 3) {
      outlineCache.push(cartesians[0]);
    }
    return cartesians;
  };

  /**
   * 完整重建形状实体。
   *
   * 只在「顶点数量发生结构性变化」时调用（加点、插点、删点、撤销、完成、清空）。
   * 拖动过程不调用，否则会因几何重建滞后产生残影。
   */
  const rebuildShape = () => {
    if (shape) {
      dataSource.entities.remove(shape);
      shape = null;
    }

    // 顶点不足时不显示形状：折线至少要 2 点，多边形至少要 3 点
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
        // 动态属性：每帧返回缓存数组，位置变化时无需重建实体
        positions: new Cesium.CallbackProperty(() => outlineCache, false),
        width: 4,
        material: COLOR.shape,
      },
      polygon:
        mode === "polygon"
          ? {
              hierarchy: new Cesium.PolygonHierarchy(cartesians),
              material: COLOR.shape.withAlpha(0.25),
              // 自相交的多边形 Cesium 三角化会失败、填充出空洞，
              // 这种情况只画轮廓，页面另有提示引导用户修正
              fill: !hasSelfIntersection(positions),
            }
          : undefined,
    });
    dataSource.entities.add(shape);
  };

  /**
   * 拖动中的轻量更新。
   *
   * 只做两件事：刷新轮廓缓存、隐藏填充面。
   *
   * 为什么要隐藏填充：面的填充和轮廓是两套几何，重建时机不同步，
   * 拖动时会出现「面已经是新的、轮廓还停在旧位置」的错位残影。
   * 拖动期间只保留一条动态轮廓线，松手后再统一重建恢复填充。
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

  // ─────────────────────────── 顶点与中点 ───────────────────────────

  /**
   * 创建一个顶点实体。
   * @param position 经纬度
   * @param index    顶点序号，用于显示编号和判断选中态
   */
  const createVertex = (position: LngLat, index: number) => {
    const entity = new Cesium.Entity({
      name: ENTITY_NAME.vertex,
      position: toCartesian(position, VERTEX_HEIGHT),
      point: {
        // 选中时放大并变黄，给出明确的视觉反馈
        pixelSize: selected === index ? 14 : 10,
        color: selected === index ? COLOR.selected : COLOR.vertex,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        // 顶点始终画在地物之上，避免被山体遮挡后无法点击
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      // 点模式只有一个位置，编号没有意义，不创建标签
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

  /**
   * 计算两个顶点之间的球面中点。
   *
   * 用 Cesium 的球面中点而不是简单的经纬度平均值：
   * 跨度大时两者差异明显，球面中点才是线段上真正的中点，
   * 插入顶点后线段不会出现肉眼可见的偏移。
   */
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

  /**
   * 可插入顶点的线段数量。
   *
   * 折线：n 个顶点之间有 n-1 段；
   * 多边形：闭合环有 n 段（最后一段从末尾顶点连回起点）；
   * 点模式：没有边，返回 0。
   */
  const segmentCount = () => {
    if (positions.length < 2 || mode === "point") {
      return 0;
    }
    return mode === "polygon" ? positions.length : positions.length - 1;
  };

  /** 重建全部顶点实体（结构性变化时调用） */
  const renderVertices = () => {
    vertexEntities.forEach((entity) => dataSource.entities.remove(entity));
    vertexEntities = positions.map((position, index) =>
      createVertex(position, index)
    );
  };

  /**
   * 重建全部中点实体。
   * 中点只在编辑态出现，是「点击插入顶点」的操作入口。
   */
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
          // 比顶点小一圈、用蓝色区分，避免误认为是可拖动的顶点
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

  /** 全量重建：形状 + 顶点 + 中点 */
  const renderAll = () => {
    rebuildShape();
    renderVertices();
    renderMidpoints();
    requestRender();
  };

  /**
   * 拖动顶点时更新受影响的相邻中点。
   *
   * 一条边由两个端点决定，所以一个顶点最多影响前后两段的中点。
   * 只改这些中点的 position，不重建实体，既实时又不会闪。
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
      // 只处理包含被拖动顶点的边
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

  // ─────────────────────────── 橡皮筋预览 ───────────────────────────

  /** 预览线坐标缓存，与 outlineCache 同理，靠 CallbackProperty 动态读取 */
  const rubberCache: Cesium.Cartesian3[] = [];

  /** 预览线实体首次需要时才创建，避免空会话占用实体 */
  const ensureRubber = () => {
    if (!rubber) {
      rubber = new Cesium.Entity({
        name: ENTITY_NAME.rubber,
        polyline: {
          positions: new Cesium.CallbackProperty(() => rubberCache, false),
          width: 2,
          // 用实线：虚线的间隔容易被误认为渲染闪烁
          material: COLOR.shape.withAlpha(0.85),
        },
      });
      dataSource.entities.add(rubber);
    }
    return rubber;
  };

  /**
   * 更新预览线：从最后一个顶点连到鼠标位置。
   * 多边形额外补一条从最后一个顶点回到起点的线，提前看到闭合后的形状。
   */
  const syncRubber = (cursor?: LngLat) => {
    // 点模式没有预览线；非绘制态、没有光标、没有顶点时一律隐藏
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

    if (mode === "polygon" && positions.length >= 2) {
      rubberCache.push(toCartesian(positions[0], RUBBER_HEIGHT));
    }

    entity.show = true;
  };

  /** 收起预览线（结束绘制、清空时调用） */
  const hideRubber = () => {
    rubberCache.length = 0;
    if (rubber) {
      rubber.show = false;
    }
  };

  // ─────────────────────────── 数据变更 ───────────────────────────

  /**
   * 追加一个顶点。
   * 点模式特殊：只有唯一位置，再次点击等于移动，所以先清空再放入。
   */
  const appendPosition = (position: LngLat) => {
    pushHistory();
    if (mode === "point") {
      positions.length = 0;
      selected = null;
    }
    positions.push(position);
    selected = null;
    renderAll();
    emitChange();
  };

  /**
   * 在第 segment 段的中点插入一个顶点。
   * 插入后选中新顶点，方便用户立刻拖动或删除。
   */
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

  /**
   * 删除指定下标的顶点。
   * 如果删除后剩余顶点不足以支撑当前几何，退回绘制态，
   * 避免留下一个只有 2 个点却处于「编辑中」的残缺面。
   */
  const removeAt = (index: number) => {
    if (!positions[index]) {
      return;
    }
    pushHistory();
    positions.splice(index, 1);
    selected = null;
    if (phase === "editing" && positions.length < MIN_POSITIONS[mode]) {
      phase = "drawing";
    }
    renderAll();
    emitChange();
  };

  // ─────────────────────────── 拾取 ───────────────────────────

  /** 拾取屏幕位置下的实体，未命中或不是实体时返回 null */
  const pickEntity = (screen: Cesium.Cartesian2): Cesium.Entity | null => {
    const picked = viewer.scene.pick(screen);
    return picked?.id instanceof Cesium.Entity ? picked.id : null;
  };

  /** 实体对应的顶点下标，不是顶点返回 -1 */
  const vertexIndexOf = (entity: Cesium.Entity | null): number =>
    entity ? vertexEntities.indexOf(entity) : -1;

  /** 实体对应的中点段下标，不是中点返回 -1 */
  const midpointIndexOf = (entity: Cesium.Entity | null): number =>
    entity ? midpointEntities.indexOf(entity) : -1;

  // ─────────────────────────── 交互 ───────────────────────────

  /**
   * 拖动顶点后浏览器会紧接着补发一次 click，
   * 这个标志用来吞掉那次 click，否则拖动结果会被点击位置覆盖。
   */
  let suppressNextClick = false;

  /**
   * 刷新顶点选中样式。
   * 只改 pixelSize 和 color，不重建实体——重建会让顶点闪一下。
   */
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

  /** 左键单击：按当前阶段分派到不同逻辑 */
  const onClick = (event: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    // 拖动结束后的那一击不处理
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }

    const entity = pickEntity(event.position);
    const vertexIndex = vertexIndexOf(entity);

    // 点模式：点击即定位，不参与选中 / 编辑
    if (mode === "point") {
      // 点在现有点位上说明位置没变，跳过，避免产生一条空撤销记录
      if (vertexIndex >= 0) {
        return;
      }
      const position = pickLngLat(viewer, event.position);
      if (position) {
        appendPosition(position);
      }
      return;
    }

    // 编辑态：中点 → 插点；顶点 → 选中；空白 → 取消选中
    if (phase === "editing") {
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

    // 绘制态：点到已有顶点时只做选中，不新增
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

  /** 左键按下：命中顶点则进入拖动，并锁住相机 */
  const onLeftDown = (event: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    suppressNextClick = false;
    const index = vertexIndexOf(pickEntity(event.position));
    if (index < 0) {
      return;
    }
    dragging = index;
    // 记录拖动起点，只有真正移动过才写入历史
    dragStart = snapshot();
    dragMoved = false;
    // 拖动期间禁止旋转/平移/缩放，否则地图会跟着一起动
    const controller = viewer.scene.screenSpaceCameraController;
    controller.enableRotate = false;
    controller.enableTranslate = false;
    controller.enableZoom = false;
  };

  /** 左键抬起：结束拖动，恢复相机，必要时重建形状把填充补回来 */
  const onLeftUp = () => {
    if (dragging === null) {
      return;
    }
    const moved = dragMoved;
    suppressNextClick = moved;
    dragging = null;
    dragStart = null;
    dragMoved = false;
    const controller = viewer.scene.screenSpaceCameraController;
    controller.enableRotate = true;
    controller.enableTranslate = true;
    controller.enableZoom = true;
    if (moved) {
      // 拖动期间填充面被隐藏了，这里重建一次恢复填充和正确的中点
      renderAll();
    }
    emitChange();
    requestRender();
  };

  /** 右键：点击顶点直接删除 */
  const onRightClick = (event: Cesium.ScreenSpaceEventHandler.PositionedEvent) => {
    const index = vertexIndexOf(pickEntity(event.position));
    if (index >= 0) {
      removeAt(index);
    }
  };

  /** 鼠标移动：拖动中更新位置；绘制中更新预览线；编辑中更新光标形态 */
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
      // 首次移动时才记入历史，单纯点击选中不产生多余撤销步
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

    // 编辑态：用光标形状提示当前位置可做什么
    if (midpointIndexOf(entity) >= 0) {
      viewer.canvas.style.cursor = "copy";
    } else if (vertexIndexOf(entity) >= 0) {
      viewer.canvas.style.cursor = "grab";
    } else {
      viewer.canvas.style.cursor = "default";
    }
  };

  // ─────────────────────────── 快捷键 ───────────────────────────

  /**
   * 判断事件源是否是输入控件。
   * 在输入框里按 Delete / Ctrl+Z 应该走浏览器默认行为，
   * 不能被绘制快捷键拦截。
   */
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

  /**
   * 全局快捷键。
   * 绑定在 window 上而不是 canvas：Cesium 在 pointerdown 里做了 preventDefault，
   * 画布拿不到焦点，绑在画布上的键盘事件不会触发。
   *
   * Enter      完成绘制
   * Esc        绘制态结束 / 编辑态取消选中
   * Delete     删除选中顶点（Backspace 同义）
   * Ctrl/Cmd+Z 撤销
   */
  const onKeyDown = (event: KeyboardEvent) => {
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

  /** 屏蔽画布右键菜单，右键要用来删除顶点 */
  const preventContextMenu = (event: Event) => event.preventDefault();

  // ─────────────────────────── 事件注册 ───────────────────────────
  // 注册与注销必须成对出现，destroy 里逐个移除，避免重复打开页面时事件叠加

  handler.setInputAction(onClick, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  handler.setInputAction(onLeftDown, Cesium.ScreenSpaceEventType.LEFT_DOWN);
  handler.setInputAction(onLeftUp, Cesium.ScreenSpaceEventType.LEFT_UP);
  handler.setInputAction(onRightClick, Cesium.ScreenSpaceEventType.RIGHT_CLICK);
  handler.setInputAction(onMouseMove, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
  // 鼠标在画布外松开时 Cesium 收不到 LEFT_UP，用 window 事件兜底
  window.addEventListener("pointerup", onLeftUp);
  window.addEventListener("keydown", onKeyDown);
  viewer.canvas.addEventListener("contextmenu", preventContextMenu);
  viewer.canvas.style.cursor = "crosshair";

  // ─────────────────────────── 对外方法 ───────────────────────────

  /**
   * 结束绘制，进入编辑态。
   *
   * @returns 顶点不足时返回 false 且不改变状态，调用方据此提示用户
   */
  function finish(): boolean {
    // 点只有一个位置，没有「绘制完成」这一说，只要有一个点就算完成
    if (mode === "point") {
      return positions.length >= MIN_POSITIONS.point;
    }
    // 已在编辑态，视为成功，保证重复调用幂等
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

  /**
   * 撤销上一步。
   *
   * 恢复快照后可能顶点数量不足以支撑当前几何（例如原本 3 个点的面
   * 撤销到 2 个点），这种情况退回绘制态。
   */
  function undo(): boolean {
    const previous = history.pop();
    if (!previous) {
      return false;
    }
    positions.length = 0;
    positions.push(...previous);
    selected = null;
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

    /** 清空所有顶点和形状，回到绘制态。清空本身也可撤销 */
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

    /** 注销事件、移除数据源，把地图恢复成「未绑定绘制」的干净状态 */
    destroy: () => {
      window.removeEventListener("pointerup", onLeftUp);
      window.removeEventListener("keydown", onKeyDown);
      // viewer 已销毁时 canvas / scene 等字段都不可用，后续清理必须跳过
      if (viewer.isDestroyed()) {
        return;
      }
      viewer.canvas.removeEventListener("contextmenu", preventContextMenu);
      handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_CLICK);
      handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_DOWN);
      handler.removeInputAction(Cesium.ScreenSpaceEventType.LEFT_UP);
      handler.removeInputAction(Cesium.ScreenSpaceEventType.RIGHT_CLICK);
      handler.removeInputAction(Cesium.ScreenSpaceEventType.MOUSE_MOVE);
      // 拖动途中被销毁时相机可能仍是锁定状态，这里强制恢复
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

/**
 * 把绘制结果组装成统一的要素结构。
 * 与渲染页共用 MapFeature，所以绘制产出可以直接当作渲染输入。
 */
export function toFeature(
  type: GeometryType,
  positions: LngLat[],
  name?: string
): MapFeature {
  return { type, name, positions };
}
