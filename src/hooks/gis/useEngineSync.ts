import { onBeforeUnmount, ref, shallowRef, watch, type Ref } from "vue";
import {
  createEnuFrame,
  syncCesiumCameraFromThree,
  syncThreeCameraFromCesium,
  type EnuFrame,
  type EnuSite,
} from "@/utils/gis/enuFrame";
import type { CesiumViewerContext } from "@/utils/gis/cesiumViewer";
import type { ThreeSceneContext } from "@/utils/gis/threeScene";

/** 谁在控制相机：none = 不同步，cesium = Cesium 主导，three = Three 主导 */
export type SyncMode = "none" | "cesium" | "three";

export interface EngineSyncOptions {
  /** 初始模式，默认 cesium（地球镜头是主视角） */
  initialMode?: SyncMode;
  /** 切换模式时是否自动启停 Three 的 OrbitControls，默认 true */
  toggleControls?: boolean;
}

/**
 * 双引擎（Cesium + Three）相机同步。
 *
 * 对应 L09 的 buildFrame + 两个 sync 函数 + 两条渲染循环，
 * 这里只负责“谁主导、谁跟谁”的编排：
 * - cesium 模式：Cesium 每次 postRender 把相机搬给 Three；
 * - three 模式：Three 每帧把相机写回 Cesium；
 * - none 模式：两边各看各的，互不干扰。
 *
 * 为什么同时存在两条循环：
 * - Cesium 开了 requestRenderMode，只在需要时渲染，所以同步挂在 postRender 上；
 * - Three 的 rAF 一直在跑（OrbitControls 的阻尼需要每帧 update），
 *   真正写回 Cesium 的逻辑由 mode === "three" 拦住，不会误操作。
 *
 * 前提：Three 场景使用 alpha 透明画布叠加在 Cesium 画布之上，
 * 且两者的宿主容器尺寸一致；否则画面会错位或拉伸。
 *
 * 用法：
 *   const three = useThreeScene(threeHostRef, { alpha: true, background: null });
 *   const cesium = useCesiumViewer(cesiumHostRef, { ... });
 *   const { mode } = useEngineSync(three, cesium, { lon: 105.42, lat: 30.18 });
 *   // mode.value = "three" / "cesium" 切换主导权
 *
 * 注意：这个 Hook 依赖 useThreeScene / useCesiumViewer 返回的 shallowRef，
 * 传普通对象或 deep ref 会拿不到挂载后的上下文。
 */
export function useEngineSync(
  threeRef: Ref<ThreeSceneContext | null>,
  cesiumRef: Ref<CesiumViewerContext | null>,
  site: EnuSite,
  options: EngineSyncOptions = {},
) {
  const { initialMode = "cesium", toggleControls = true } = options;
  const mode = ref<SyncMode>(initialMode);
  const frame = shallowRef<EnuFrame | null>(null);

  let offTick: (() => void) | null = null;
  let offFrame: (() => void) | null = null;

  function applyControls(next: SyncMode): void {
    const three = threeRef.value;
    if (!three) return;
    /*
      Three 的画布盖在 Cesium 上面，且同样铺满容器：
      Cesium 主导时必须让出指针事件，否则拖拽全被 Three 吃掉，地球一点都转不动。
    */
    // 宿主容器和 canvas 都要设：只关 canvas 的话，空 div 仍会盖住 Cesium 吃掉指针事件
    three.host.style.pointerEvents = next === "three" ? "auto" : "none";
    three.renderer.domElement.style.pointerEvents =
      next === "three" ? "auto" : "none";
    if (!toggleControls) return;
    // Three 主导时才允许拖拽：否则鼠标操作会和 Cesium 的镜头控制打架
    if (three.controls) three.controls.enabled = next === "three";
  }

  function stop(): void {
    offTick?.();
    offFrame?.();
    offTick = null;
    offFrame = null;
    frame.value = null;
  }

  function start(three: ThreeSceneContext, cesium: CesiumViewerContext): void {
    stop();
    // 原点固定，矩阵只建一次；后续每帧同步直接复用
    frame.value = createEnuFrame(site);

    // Cesium 渲染完一帧 → 同步 Three 相机并重绘叠加层
    offTick = cesium.onTick(() => {
      if (mode.value !== "cesium" || !frame.value) return;
      syncThreeCameraFromCesium(
        frame.value,
        cesium.viewer,
        three.camera,
        three.controls,
      );
      // Three 的 rAF 也在跑，但这里再画一帧能保证和 Cesium 同一帧对齐
      three.render();
    });

    // Three 每帧 → Three 主导时把相机写回 Cesium
    offFrame = three.onFrame(() => {
      if (mode.value !== "three" || !frame.value) return;
      syncCesiumCameraFromThree(frame.value, three.camera, cesium.viewer);
    });

    applyControls(mode.value);
    // 刚绑定时 Cesium 可能还没渲染过，主动请求一帧以触发首次同步
    cesium.requestRender();
  }

  /*
    immediate: true 让 watch 立刻执行一次：
    如果两个上下文在挂载时已经就绪，就立即建立同步；
    否则等它们依次挂载完成后（两个 Ref 都非空）再建。
    这是在 setup 阶段调用、挂载后才拿到 DOM 上下文的必然做法。
  */
  watch(
    [threeRef, cesiumRef],
    ([three, cesium]) => {
      if (three && cesium) start(three, cesium);
      else stop();
    },
    { immediate: true },
  );

  watch(mode, (next) => {
    applyControls(next);
    // 切回 Cesium 主导时请求一帧，触发 postRender 里的相机同步
    cesiumRef.value?.requestRender();
  });

  onBeforeUnmount(stop);

  return { mode, frame };
}
