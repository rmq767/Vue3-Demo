import { onBeforeUnmount, onMounted, shallowRef, type Ref } from "vue";
import {
  createThreeScene,
  type ThreeSceneContext,
  type ThreeSceneOptions,
} from "@/utils/gis/threeScene";

/**
 * Three 场景的 Vue 生命周期封装。
 *
 * 三个设计点：
 * 1. 用 shallowRef 而不是 ref：
 *    ref 会深度代理对象，Three 内部大量依赖 === 与私有字段，
 *    被 Proxy 包一层后容易出现“渲染空白、拾取错位”等难排查问题；
 *    shallowRef 只代理最外层引用，ctx 里的 renderer/scene/camera 仍是原对象。
 * 2. 必须在 onMounted 里创建：
 *    setup 阶段 DOM 还没挂载，hostRef.value 为空，拿不到容器尺寸。
 * 3. options 只在挂载时读取一次：
 *    它是“初始化配置”，运行期改参数需要重新挂载组件；
 *    需要动态调整的开关请直接操作 ctx 里的对象。
 *
 * 用法：
 *   const hostRef = ref<HTMLDivElement>();
 *   const ctx = useThreeScene(hostRef, { controls: { target: [0, 25, 0] } });
 *   onMounted(() => ctx.value?.scene.add(mesh));  // 注意 ctx 是 Ref
 */
export function useThreeScene(
  hostRef: Ref<HTMLElement | null | undefined>,
  options: ThreeSceneOptions = {},
) {
  const ctx = shallowRef<ThreeSceneContext | null>(null);

  onMounted(() => {
    const host = hostRef.value;
    if (!host) return; // 容器不存在时静默跳过，避免在无 DOM 环境里报错
    ctx.value = createThreeScene(host, options);
  });

  // 卸载时释放 WebGL 上下文、rAF 循环、ResizeObserver 与场景 GPU 资源
  onBeforeUnmount(() => {
    ctx.value?.dispose();
    ctx.value = null;
  });

  return ctx;
}
