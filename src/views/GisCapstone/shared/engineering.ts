/**
 * 阶段 6 · 工程化交付：错误归一、降级策略、质量门禁（你要补 3 个核心函数）
 *
 * 能跑起来不等于能交付。工程化要解决三个问题：
 *   1. 出错怎么归类？（WebGL 挂了 / 底图挂了 / 模型挂了，处理方式完全不同）
 *   2. 出问题怎么降级？（不是白屏，而是按优先级关掉非核心能力）
 *   3. 什么时候算“可以交付”？（把检查项收成一道确定性的质量门禁）
 *
 * ============ 已给出 ============
 *   - 所有类型：RenderErrorCode / ErrorLike / DegradeContext / DegradePlan /
 *     QualityGateCheck / QualityGateReport
 *
 * ============ 你要补 ============
 *   核心 6-1：classifyRenderError  把异常文本归到五类渲染错误之一
 *   核心 6-2：resolveDegradePlan   根据运行环境给出降级计划
 *   核心 6-3：buildQualityGate     汇总检查项，输出阻塞项与警告项
 *
 * ============ 验收 ============
 *   实现后把 engineering.test.ts 里的 describe.skip 改成 describe，运行：
 *     npx vitest run src/views/GisCapstone/shared/engineering.test.ts
 */

export type RenderErrorCode =
  | "WEBGL_UNAVAILABLE"
  | "CONTEXT_LOST"
  | "IMAGERY_FAILED"
  | "MODEL_FAILED"
  | "UNKNOWN";

export interface ErrorLike {
  name?: string;
  message?: string;
  code?: string;
}

export interface DegradeContext {
  /** 浏览器是否支持 WebGL2 */
  webgl2Supported: boolean;
  /** 当前底图服务是否可达 */
  imageryReachable: boolean;
  /** 内存压力：low 正常 / high 吃紧 */
  memoryPressure: "low" | "high";
  /** 系统是否偏好减少动效（prefers-reduced-motion） */
  prefersReducedMotion: boolean;
}

export interface DegradePlan {
  /** full 全功能 / degraded 降级运行 / fallback 静态兜底 */
  mode: "full" | "degraded" | "fallback";
  /** 是否启用底图影像 */
  useImagery: boolean;
  /** 设备像素比上限（1 或 2） */
  pixelRatioCap: number;
  /** 是否启用相机飞行 / 循环动画 */
  enableAnimation: boolean;
  /** 给开发者的降级说明（按触发顺序记录） */
  notes: string[];
}

export interface QualityGateCheck {
  id: string;
  label: string;
  /** 必选项失败会阻塞交付；可选项失败只产生警告 */
  required: boolean;
  passed: boolean;
}

export interface QualityGateReport {
  /** 所有必选项都通过才为 true */
  passed: boolean;
  /** 未通过的必选项 label */
  blockers: string[];
  /** 未通过的可选项 label */
  warnings: string[];
}

/**
 * TODO 核心 6-1：把异常归类成五类渲染错误之一
 *
 * 步骤：
 *   1. 把 error.code 与 error.message 拼成一个小写字符串 text：
 *        const text = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
 *   2. 按优先级判断（顺序很重要，先匹配更具体的）：
 *        a) text 包含 "context lost" / "contextlost" / "context_lost"
 *           → "CONTEXT_LOST"（上下文丢失，通常可监听 webglcontextrestored 恢复）
 *        b) text 包含 "webgl" 或 "gpu"
 *           → "WEBGL_UNAVAILABLE"（环境不支持，只能静态降级）
 *        c) text 包含 "imagery" / "wmts" / "wms" / "tile"
 *           → "IMAGERY_FAILED"（底图服务问题，可切无底图继续用）
 *        d) text 包含 "gltf" / "glb" / "model"
 *           → "MODEL_FAILED"（模型资源问题，跳过模型继续渲染）
 *        e) 其余 → "UNKNOWN"
 *
 * 常见坑：
 *   - "WebGL context lost" 同时包含 webgl 和 context lost，所以必须先判 CONTEXT_LOST；
 *   - 用返回固定枚举值，不要把原始 message 直接抛给 UI；
 *   - error 可能只有 message，没有 code，缺失字段用空串兜底。
 */
export function classifyRenderError(error: ErrorLike): RenderErrorCode {
  // TODO: 按上面的规则实现。现在先全部返回 UNKNOWN，页面上的错误都会归到「未知」。
  const text = `${error.code ?? ""} ${error.message ?? ""}`.toLowerCase();
  if (
    text.includes("context lost") ||
    text.includes("contextlost") ||
    text.includes("context_lost")
  ) {
    return "CONTEXT_LOST";
  }
  if (text.includes("webgl") || text.includes("gpu")) {
    return "WEBGL_UNAVAILABLE";
  }
  if (
    text.includes("imagery") ||
    text.includes("wmts") ||
    text.includes("wms") ||
    text.includes("tile")
  ) {
    return "IMAGERY_FAILED";
  }
  if (text.includes("gltf") || text.includes("glb") || text.includes("model")) {
    return "MODEL_FAILED";
  }
  return "UNKNOWN";
}

/**
 * TODO 核心 6-2：根据运行环境给出降级计划
 *
 * 规则（按顺序判断，notes 按触发顺序记录）：
 *   1. 如果 webgl2Supported === false：
 *        直接返回 fallback 方案：
 *        { mode: "fallback", useImagery: false, pixelRatioCap: 1, enableAnimation: false,
 *          notes: ["WebGL2 不可用：切换静态降级视图", "关闭影像与动画"] }
 *   2. 否则从全功能开始：mode = "full"，useImagery = imageryReachable，notes = []；
 *      - 若 imageryReachable === false：
 *          mode = "degraded"，notes.push("底图不可用：保持无底图可读，不阻塞数据层")；
 *      - 若 memoryPressure === "high"：
 *          mode = "degraded"，pixelRatioCap = 1，notes.push("内存压力高：pixelRatio 上限压到 1，关闭动画")；
 *        否则 pixelRatioCap = 2；
 *      - enableAnimation = !prefersReducedMotion && memoryPressure !== "high"；
 *        若 prefersReducedMotion === true：
 *          notes.push("系统偏好减少动效：关闭相机飞行与循环动画")；
 *   3. 返回 { mode, useImagery, pixelRatioCap, enableAnimation, notes }。
 *
 * 验收：
 *   - 全部正常 → full / useImagery true / cap 2 / animation true / notes []
 *   - 无 WebGL2 → fallback / useImagery false / cap 1 / animation false
 *   - 仅底图不可达 → degraded / useImagery false / animation true
 *   - 内存高压 → degraded / cap 1 / animation false
 *   - 减少动效 → mode 不变，enableAnimation false
 */
export function resolveDegradePlan(ctx: DegradeContext): DegradePlan {
  if (!ctx.webgl2Supported) {
    return {
      mode: "fallback",
      useImagery: false,
      pixelRatioCap: 1,
      enableAnimation: false,
      notes: ["WebGL2 不可用：切换静态降级视图", "关闭影像与动画"],
    };
  }

  let mode: "full" | "degraded" = "full";
  const notes: string[] = [];
  let pixelRatioCap = 2;

  // 底图不可达 → 降级 + 关影像
  let useImagery = ctx.imageryReachable;
  if (!ctx.imageryReachable) {
    mode = "degraded";
    notes.push("底图不可用：保持无底图可读，不阻塞数据层");
  }

  // 内存高压 → 降级 + 压分辨率
  if (ctx.memoryPressure === "high") {
    mode = "degraded";
    pixelRatioCap = 1;
    notes.push("内存压力高：pixelRatio 上限压到 1，关闭动画");
  }

  // 动效偏好
  let enableAnimation = !ctx.prefersReducedMotion && ctx.memoryPressure !== "high";
  if (ctx.prefersReducedMotion) {
    notes.push("系统偏好减少动效：关闭相机飞行与循环动画");
  }

  return { mode, useImagery, pixelRatioCap, enableAnimation, notes };
}

/**
 * TODO 核心 6-3：汇总质量门禁
 *
 * 步骤：
 *   1. 创建 blockers: string[] = []，warnings: string[] = []；
 *   2. 遍历 checks：
 *        - if (!check.passed && check.required) blockers.push(check.label);
 *        - else if (!check.passed && !check.required) warnings.push(check.label);
 *        - 已通过的直接忽略；
 *   3. passed = blockers.length === 0（可选项失败不阻塞交付）；
 *   4. 返回 { passed, blockers, warnings }。
 *
 * 常见坑：
 *   - 不要把通过项写进任何列表；
 *   - 必选项失败才进 blockers；可选失败只进 warnings；
 *   - 不要把「没有检查项」当成不通过（空数组时 blockers 为空 → passed true）。
 */
export function buildQualityGate(
  checks: QualityGateCheck[],
): QualityGateReport {
  const blockers: string[] = [];
  const warnings: string[] = [];
  for (const check of checks) {
    if (check.passed) continue;
    if (check.required) blockers.push(check.label);
    else warnings.push(check.label);
  }
  return { passed: blockers.length === 0, blockers, warnings };
}

