import { MyLogicFlowPropertiesType } from "@/types/logic-flow";
import LogicFlow, {
  BaseNodeModel,
  CircleNode,
  CircleNodeModel,
  PolylineEdge,
  PolylineEdgeModel,
  RectNode,
  RectNodeModel,
  h,
} from "@logicflow/core";
import { v4 as uuidv4 } from "uuid";
import type { ShallowRef } from "vue";

/**
 * @description 注册节点
 * @export
 * @param {LogicFlow} lf
 * @return {*}
 */
export function registeNode(lf: ShallowRef<LogicFlow | undefined>) {
  /**
   * @description 自定义开始节点
   */
  class StartNode extends CircleNode {
    getShape() {
      const { x, y } = this.props.model;
      const style = this.props.model.getNodeStyle();
      return h("g", {}, [
        h("circle", {
          ...style,
          cx: x,
          cy: y,
          r: 30,
          stroke: "#000",
          fill: "#000",
        }),
      ]);
    }
    getText() {
      const { x, y, text } = this.props.model;
      return h(
        "text",
        {
          x: x,
          y: y,
          fill: "#fff",
          textAnchor: "middle",
          alignmentBaseline: "middle",
          style: { fontSize: 12 },
        },
        text.value,
      );
    }
  }
  class StartNodeModel extends CircleNodeModel {
    setAttributes() {
      this.r = 30;
      this.isSelected = false;
    }
    getConnectedTargetRules() {
      const rules = super.getConnectedTargetRules();
      const geteWayOnlyAsTarget = {
        message: "开始节点只能连出，不能连入！",
        validate: (source?: BaseNodeModel, target?: BaseNodeModel) => {
          let isValid = true;
          if (target) {
            isValid = false;
          }
          return isValid;
        },
      };
      rules.push(geteWayOnlyAsTarget);
      return rules;
    }
    getConnectedSourceRules() {
      const rules = super.getConnectedSourceRules();
      const onlyOneOutEdge = {
        message: "开始节点只能连出一条线！",
        validate: (source?: BaseNodeModel, target?: BaseNodeModel) => {
          let isValid = true;
          if (source?.outgoing.edges.length) {
            isValid = false;
          }
          return isValid;
        },
      };
      rules.push(onlyOneOutEdge);
      return rules;
    }
    createId() {
      return uuidv4();
    }
  }
  lf.value?.register({
    type: "start",
    view: StartNode,
    model: StartNodeModel,
  });
  /**
   * @description 自定义发起节点
   */
  class LaunchNode extends RectNode {
    getShape() {
      const { x, y, width, height, radius } = this.props.model;
      const style = this.props.model.getNodeStyle();
      return h("g", {}, [
        h("rect", {
          ...style,
          x: x - width / 2,
          y: y - height / 2,
          rx: radius,
          ry: radius,
          width: 120,
          height: 50,
          stroke: "#000",
          fill: "#000",
        }),
      ]);
    }
    getText() {
      const { x, y, text, width, height } = this.props.model;
      return h(
        "foreignObject",
        {
          x: x - width / 2,
          y: y - height / 2,
          className: "foreign-object",
          style: {
            width: width,
            height: height,
          },
        },
        [
          h(
            "p",
            {
              style: {
                fontSize: 12,
                width: width,
                height: height,
                lineHeight: height + "px",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                textAlign: "center",
                padding: "0 8px",
                boxSizing: "border-box",
                margin: "0",
                color: "#fff",
              },
            },
            text.value,
          ),
        ],
      );
    }
  }
  class LaunchModel extends RectNodeModel {
    setAttributes() {
      this.width = 120;
      this.height = 50;
      this.radius = 4;
      this.isSelected = false;
    }
    getConnectedSourceRules() {
      const rules = super.getConnectedSourceRules();
      const notAsTarget = {
        message: "不能连接自己",
        validate: (source?: BaseNodeModel, target?: BaseNodeModel) => {
          let isValid = true;
          if (source?.id === target?.id) {
            isValid = false;
          }
          return isValid;
        },
      };
      rules.push(notAsTarget);
      return rules;
    }
    createId() {
      return uuidv4();
    }
  }
  lf.value?.register({
    type: "launch",
    view: LaunchNode,
    model: LaunchModel,
  });
  /**
   * @description 自定义审批节点
   */
  class ApproverNode extends RectNode {
    getShape() {
      const { x, y, width, height, radius } = this.props.model;
      const style = this.props.model.getNodeStyle();
      return h("g", {}, [
        h("rect", {
          ...style,
          x: x - width / 2,
          y: y - height / 2,
          rx: radius,
          ry: radius,
          width: 120,
          height: 50,
          stroke: "#facd91",
          fill: "#facd91",
        }),
      ]);
    }
    getText() {
      const { x, y, text, width, height } = this.props.model;
      return h(
        "foreignObject",
        {
          x: x - width / 2,
          y: y - height / 2,
          className: "foreign-object",
          style: {
            width: width,
            height: height,
          },
        },
        [
          h(
            "p",
            {
              style: {
                fontSize: 12,
                width: width,
                height: height,
                lineHeight: height + "px",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                textAlign: "center",
                padding: "0 8px",
                boxSizing: "border-box",
                margin: "0",
              },
            },
            text.value,
          ),
        ],
      );
    }
  }
  class ApproverModel extends RectNodeModel {
    setAttributes() {
      this.width = 120;
      this.height = 50;
      this.radius = 4;
      // this.isSelected = true;
    }
    getConnectedSourceRules() {
      const rules = super.getConnectedSourceRules();
      const notAsTarget = {
        message: "不能连接自己",
        validate: (source?: BaseNodeModel, target?: BaseNodeModel) => {
          let isValid = true;
          if (source?.id === target?.id) {
            isValid = false;
          }
          return isValid;
        },
      };
      rules.push(notAsTarget);
      return rules;
    }
    createId() {
      return uuidv4();
    }
  }
  lf.value?.register({
    type: "approver",
    view: ApproverNode,
    model: ApproverModel,
  });
  /**
   * @description 自定义连接点节点
   */
  class LinkNode extends RectNode {
    getShape() {
      const { x, y, width, height, radius } = this.props.model;
      const style = this.props.model.getNodeStyle();
      return h("g", {}, [
        h("rect", {
          ...style,
          x: x - width / 2,
          y: y - height / 2,
          rx: radius,
          ry: radius,
          width: 120,
          height: 50,
          stroke: "#caf982",
          fill: "#caf982",
        }),
      ]);
    }
    getText() {
      const { x, y, text, width, height } = this.props.model;
      return h(
        "foreignObject",
        {
          x: x - width / 2,
          y: y - height / 2,
          className: "foreign-object",
          style: {
            width: width,
            height: height,
          },
        },
        [
          h(
            "p",
            {
              style: {
                fontSize: 12,
                width: width,
                height: height,
                lineHeight: height + "px",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                textAlign: "center",
                padding: "0 8px",
                boxSizing: "border-box",
                margin: "0",
              },
            },
            text.value,
          ),
        ],
      );
    }
  }
  class LinkModel extends RectNodeModel {
    setAttributes() {
      this.width = 120;
      this.height = 50;
      this.radius = 4;
      // this.isSelected = true;
    }
    getConnectedSourceRules() {
      const rules = super.getConnectedSourceRules();
      const notAsTarget = {
        message: "不能连接自己",
        validate: (source?: BaseNodeModel, target?: BaseNodeModel) => {
          let isValid = true;
          if (source?.id === target?.id) {
            isValid = false;
          }
          return isValid;
        },
      };
      rules.push(notAsTarget);
      return rules;
    }
    createId() {
      return uuidv4();
    }
  }
  lf.value?.register({
    type: "link",
    view: LinkNode,
    model: LinkModel,
  });
  /**
   * @description 自定义传阅节点
   */
  class ReviewNode extends RectNode {
    getShape() {
      const { x, y, width, height, radius } = this.props.model;
      const style = this.props.model.getNodeStyle();
      return h("g", {}, [
        h("rect", {
          ...style,
          x: x - width / 2,
          y: y - height / 2,
          rx: radius,
          ry: radius,
          width: 120,
          height: 50,
          stroke: "#81d3f8",
          fill: "#81d3f8",
        }),
      ]);
    }
    getText() {
      const { x, y, text, width, height } = this.props.model;
      return h(
        "foreignObject",
        {
          x: x - width / 2,
          y: y - height / 2,
          className: "foreign-object",
          style: {
            width: width,
            height: height,
          },
        },
        [
          h(
            "p",
            {
              style: {
                fontSize: 12,
                width: width,
                height: height,
                lineHeight: height + "px",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                textAlign: "center",
                padding: "0 8px",
                boxSizing: "border-box",
                margin: "0",
              },
            },
            text.value,
          ),
        ],
      );
    }
  }
  class ReviewModel extends RectNodeModel {
    setAttributes() {
      this.width = 120;
      this.height = 50;
      this.radius = 4;
      // this.isSelected = true;
    }
    getConnectedSourceRules() {
      const rules = super.getConnectedSourceRules();
      const notAsTarget = {
        message: "不能连接自己",
        validate: (source?: BaseNodeModel, target?: BaseNodeModel) => {
          let isValid = true;
          if (source?.id === target?.id) {
            isValid = false;
          }
          return isValid;
        },
      };
      rules.push(notAsTarget);
      return rules;
    }
    createId() {
      return uuidv4();
    }
  }
  lf.value?.register({
    type: "review",
    view: ReviewNode,
    model: ReviewModel,
  });
  // /**
  //  * @description 自定义判断节点
  //  */
  // class JugementNode extends PolygonNode {
  //   getShape() {
  //     const { x, y, width, height, points } = this.props.model;
  //     const style = this.props.model.getNodeStyle();
  //     return h(
  //       "g",
  //       {
  //         transform: `translate(${x - width / 2},${y - height / 2})`,
  //       },
  //       [
  //         h("polygon", {
  //           ...style,
  //           x: x - width / 2,
  //           y: y - height / 2,
  //           points: points
  //             .map((point) => {
  //               return `${point[0]}, ${point[1]}`;
  //             })
  //             .join(" "),
  //           stroke: "rgb(100, 149, 237)",
  //         }),
  //       ]
  //     );
  //   }
  // }
  // class JugementModel extends PolygonNodeModel {
  //   constructor(data: any, graphModel: GraphModel) {
  //     super(data, graphModel);
  //     this.graphModel = graphModel;
  //     this.points = [
  //       [35, 0],
  //       [70, 35],
  //       [35, 70],
  //       [0, 35],
  //     ];
  //   }
  //   // getConnectedSourceRules() {
  //   //   const rules = super.getConnectedSourceRules();
  //   //   const notAsTarget = {
  //   //     message: "判断节点最多只能有两个出边",
  //   //     validate: (sourceNode?: BaseNodeModel) => {
  //   //       const edges = this.graphModel.getNodeOutgoingEdge(sourceNode!.id);
  //   //       if (edges.length > 1) {
  //   //         return false;
  //   //       }
  //   //       return true;
  //   //     },
  //   //   };
  //   //   rules.push(notAsTarget);
  //   //   return rules;
  //   // }
  //   createId() {
  //     return uuidv4();
  //   }
  // }
  // lf.register({
  //   type: "jugement",
  //   view: JugementNode,
  //   model: JugementModel,
  // });
  /**
   * @description 结束节点
   */
  class FinishNode extends CircleNode {
    getShape() {
      const { x, y } = this.props.model;
      const style = this.props.model.getNodeStyle();
      return h("g", {}, [
        h("circle", {
          ...style,
          cx: x,
          cy: y,
          r: 30,
          stroke: "#000",
          fill: "#000",
        }),
      ]);
    }
    getText() {
      const { x, y, text } = this.props.model;
      return h(
        "text",
        {
          x: x,
          y: y,
          fill: "#fff",
          textAnchor: "middle",
          alignmentBaseline: "middle",
          style: { fontSize: 12 },
        },
        text.value,
      );
    }
  }
  class FinishModel extends CircleNodeModel {
    setAttributes() {
      this.r = 30;
      this.isSelected = false;
    }
    getConnectedSourceRules() {
      const rules = super.getConnectedSourceRules();
      const notAsTarget = {
        message: "终止节点不能作为连线的起点",
        validate: () => false,
      };
      rules.push(notAsTarget);
      return rules;
    }
    createId() {
      return uuidv4();
    }
  }
  lf.value?.register({
    type: "end",
    view: FinishNode,
    model: FinishModel,
  });
  /**
   * @description 虚线
   */
  class DashedLineModel extends PolylineEdgeModel {
    getEdgeStyle() {
      const style = super.getEdgeStyle();
      style.stroke = "#000";
      style.strokeDasharray = "3 3";
      return style;
    }
  }
  lf.value?.register({
    type: "dashedLine",
    view: PolylineEdge,
    model: DashedLineModel,
  });
  /**
   * @description 开始的连线
   */
  class StartPolylineModel extends PolylineEdgeModel {
    setAttributes() {
      this.isSelected = false;
      this.isHitable = false;
    }
  }
  lf.value?.register({
    type: "startPolyline",
    view: PolylineEdge,
    model: StartPolylineModel,
  });
}

/**
 * @description 注册键盘快捷键
 * 复制/粘贴/撤销/返回使用 LogicFlow 内置实现（支持连线复制），
 * 这里仅补充 Delete 键删除，是否允许删除由 LogicFlow guards 统一控制。
 * @export
 * @param {(ShallowRef<LogicFlow | undefined>)} lf
 * @return {*}
 */
export function registerKeyboard(lf: ShallowRef<LogicFlow | undefined>) {
  return [
    {
      keys: ["delete"],
      callback: () => {
        const elements = lf.value?.getSelectElements(true);
        if (!elements) return true;
        if (!elements.nodes.length && !elements.edges.length) return true;
        lf.value?.clearSelectElements();
        elements.edges.forEach(
          (edge) => edge.id && lf.value?.deleteEdge(edge.id),
        );
        elements.nodes.forEach(
          (node) => node.id && lf.value?.deleteNode(node.id),
        );
        return false;
      },
    },
  ];
}

/**
 * @description 流程类型
 */
export const flowAction = [
  {
    label: "新增",
    value: "add",
  },
  {
    label: "修改",
    value: "update",
  },
  {
    label: "删除",
    value: "delete",
  },
];

/**
 * @description 开始流程的更多操作
 */
export const startFlowMoreAction = [
  {
    label: "撤回",
    value: "back",
  },
  {
    label: "作废",
    value: "cancel",
  },
  {
    label: "后加签",
    value: "addSign",
  },
  {
    label: "传阅",
    value: "circulate",
  },
];
/**
 * @description 基本操作
 */
export const baseAction = [
  {
    label: "同意",
    value: "agree",
  },
  {
    label: "不同意",
    value: "reject",
  },
  {
    label: "退回",
    value: "back",
  },
];
/**
 * @description 审核的更多操作
 */
export const auditMoreAction = [
  {
    label: "撤回",
    value: "back",
  },
  {
    label: "转办",
    value: "transfer",
  },
  {
    label: "前加签",
    value: "frontAddSign",
  },
  {
    label: "后加签",
    value: "backAddSign",
  },
  {
    label: "传阅",
    value: "circulate",
  },
];

/**
 * @description 校验流程图数据（结构、连线、节点配置），返回全部问题
 * @export
 * @param {LogicFlow.GraphData} graphData
 * @return {string[]}
 */
export function validateGraph(graphData: LogicFlow.GraphData): string[] {
  const errors = new Set<string>();
  const nodes = graphData.nodes || [];
  const edges = graphData.edges || [];
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const outgoing = new Map<string, LogicFlow.EdgeData[]>();
  const incoming = new Map<string, LogicFlow.EdgeData[]>();
  const useOtherCount = new Map<string, number>();

  const nodeName = (node?: LogicFlow.NodeData) => {
    const label = node?.text?.value?.trim();
    return label || node?.id || "未知节点";
  };

  const countByType = (type: string) =>
    nodes.filter((node) => node.type === type).length;
  if (countByType("start") !== 1) errors.add("必须有且仅有一个开始节点");
  if (countByType("launch") !== 1) errors.add("必须有且仅有一个发起节点");
  if (countByType("end") < 1) errors.add("至少需要一个结束节点");

  edges.forEach((edge) => {
    const source = nodeMap.get(edge.sourceNodeId);
    const target = nodeMap.get(edge.targetNodeId);
    if (!source || !target) {
      errors.add("存在指向不存在节点的连线，请检查连线关系");
      return;
    }
    if (target.type === "start") errors.add("开始节点不能作为连线终点");
    if (source.type === "end") errors.add("结束节点不能作为连线起点");

    outgoing.set(source.id, [...(outgoing.get(source.id) || []), edge]);
    incoming.set(target.id, [...(incoming.get(target.id) || []), edge]);

    const props = (edge.properties || {}) as MyLogicFlowPropertiesType;
    const condition = (props.condition || "").trim();
    const conditionName = (props.conditionName || "").trim();
    const edgeLabel = `${nodeName(source)} → ${nodeName(target)}`;
    if (condition && !conditionName) {
      errors.add(`${edgeLabel}：填写了条件表达式但未填写条件名称`);
    }
    if (!condition && conditionName) {
      errors.add(`${edgeLabel}：填写了条件名称但未填写条件表达式`);
    }
    if (props.useOther) {
      useOtherCount.set(source.id, (useOtherCount.get(source.id) || 0) + 1);
    }
  });

  nodes.forEach((node) => {
    const out = outgoing.get(node.id) || [];
    const inc = incoming.get(node.id) || [];
    if (node.type === "start") {
      if (inc.length) errors.add(`${nodeName(node)}节点不能有输入连线`);
      if (out.length !== 1)
        errors.add(`${nodeName(node)}节点必须且只能连出一条线`);
    } else if (node.type === "end") {
      if (!inc.length) errors.add(`${nodeName(node)}节点缺少输入连线`);
      if (out.length) errors.add(`${nodeName(node)}节点不能有输出连线`);
    } else {
      if (!inc.length) errors.add(`${nodeName(node)}节点缺少输入连线`);
      if (!out.length) errors.add(`${nodeName(node)}节点缺少输出连线`);
    }
  });

  const startNode = nodes.find((node) => node.type === "start");
  if (startNode) {
    const visited = new Set<string>();
    const queue = [startNode.id];
    while (queue.length) {
      const id = queue.shift()!;
      if (visited.has(id)) continue;
      visited.add(id);
      (outgoing.get(id) || []).forEach((edge) => queue.push(edge.targetNodeId));
    }
    nodes.forEach((node) => {
      if (!visited.has(node.id)) {
        errors.add(`${nodeName(node)}节点从开始节点不可达`);
      }
    });
  }

  nodes.forEach((node) => {
    const props = (node.properties || {}) as MyLogicFlowPropertiesType;
    const name = nodeName(node);
    if (
      ["launch", "approver", "link", "review"].includes(node.type) &&
      !(node.text?.value || "").trim()
    ) {
      errors.add(`${name}：节点名称不能为空`);
    }
    switch (node.type) {
      case "launch":
        if (!(props.initiator || []).length) {
          errors.add(`${name}：发起者必填`);
        }
        break;
      case "approver": {
        const reviewerSource = props.reviewerSource || "2";
        if (reviewerSource === "2" && !(props.reviewer || []).length) {
          errors.add(`${name}：审核者必填`);
        }
        if (!(props.baseAction ?? ["agree", "reject", "back"]).length) {
          errors.add(`${name}：基本操作必填`);
        }
        if (!(props.backAction ?? "1")) {
          errors.add(`${name}：退回操作必填`);
        }
        break;
      }
      case "review": {
        const readerSource = props.readerSource || "2";
        if (readerSource === "2" && !(props.reader || []).length) {
          errors.add(`${name}：传阅者必填`);
        }
        break;
      }
      default:
        break;
    }
  });

  useOtherCount.forEach((count, sourceId) => {
    if (count > 1) {
      errors.add(`${nodeName(nodeMap.get(sourceId))}节点存在多个“其他条件”分支`);
    }
  });

  return Array.from(errors);
}
