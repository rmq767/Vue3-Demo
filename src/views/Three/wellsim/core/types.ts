/** 部件参数卡的统一结构，挂在 mesh.userData.info 上供拾取面板读取 */
export interface InfoRow {
  label: string;
  value: string;
}

export interface PartInfo {
  title: string;
  /** 部件分类标签，如「套管程序」「井口装置」 */
  tag?: string;
  rows: InfoRow[];
}
