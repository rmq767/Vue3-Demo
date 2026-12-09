/**
 * 课程页面共用的小格式化函数
 *
 * 只处理「数字怎么显示」，不包含任何业务口径。
 * 这样可以放心复用到三维、图表、表格里。
 */

/** 整数 + 千分位；0 或非法值显示破折号 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "—";
  return Math.round(value).toLocaleString("zh-CN");
}

/** 保留固定小数位；0 或非法值显示破折号 */
export function formatDecimal(value: number, digits = 1): string {
  if (!Number.isFinite(value) || value <= 0) return "—";
  return value.toFixed(digits);
}
