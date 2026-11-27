<template>
  <div class="logic-flow-container">
    <div class="logic-flow-header">
      <el-button type="primary" @click="getData">获取数据</el-button>
      <el-button type="primary" @click="submit">提交</el-button>
    </div>
    <div class="logic-flow-main">
      <div class="logic-flow" ref="logicFlowRef"></div>
      <Setting
        class="logic-flow-setting"
        :data="nodeData"
        :lf="lf"
        :type="settingType"
        :flow="flowConfig"
      ></Setting>
      <NodePanel :lf="lf"></NodePanel>
    </div>
    <!-- 当lf有值 才能注册事件 -->
    <Control v-if="lf" :lf="lf"></Control>
  </div>
</template>

<script lang="ts">
export default { name: "LogicFlow" };
</script>
<script lang="ts" setup>
import LogicFlow from "@logicflow/core";
import "@logicflow/core/lib/style/index.css";
import "@logicflow/extension/lib/style/index.css";
import { onMounted, onUnmounted, reactive, ref, shallowRef } from "vue";
import NodePanel from "./components/node-panel.vue";
import { registeNode, registerKeyboard, validateGraph } from "./index";
import { ElMessage } from "element-plus";
import Control from "./components/control.vue";
import Setting from "./components/setting.vue";
import { FlowConfig, SettingType } from "@/types/logic-flow";

/** 不可删除、不可复制的节点/连线类型 */
const PROTECTED_TYPES = ["start", "end", "launch", "startPolyline"];

const logicFlowRef = ref<HTMLDivElement>();
const nodeData = ref<LogicFlow.NodeData | LogicFlow.EdgeData>(); // 节点数据
const settingType = ref<SettingType>("all");
const lf = shallowRef<LogicFlow>();
const flowConfig = reactive<FlowConfig>({
  processName: "流程1",
  businessName: "业务1",
  action: ["add"],
  processRun: "on",
  remark: "",
});
let resizeObserver: ResizeObserver | null = null;
let graphReady = false;
let lastProtectedTip = 0;

/**
 * @description 受保护元素提示，避免批量删除时连续弹多条
 */
const showProtectedTip = (message: string) => {
  const now = Date.now();
  if (now - lastProtectedTip < 500) return;
  lastProtectedTip = now;
  ElMessage.warning(message);
};

const getSettingInfo = (data: LogicFlow.NodeData | LogicFlow.EdgeData) => {
  switch (data.type) {
    case "launch":
    case "approver":
    case "link":
    case "review":
    case "polyline":
    case "dashedLine":
      nodeData.value = data;
      settingType.value = data.type;
      break;
    default:
      // 开始/结束等无配置节点，回到流程属性并清空节点数据
      nodeData.value = undefined;
      settingType.value = "all";
      break;
  }
};

const resetSettingIfDeleted = (id: string) => {
  if (nodeData.value?.id === id) {
    nodeData.value = undefined;
    settingType.value = "all";
  }
};

/**
 * @description 延迟聚焦画布：SVG 节点点击后默认焦点会落到 body，
 * 需要等浏览器默认行为结束后再聚焦，键盘快捷键才会生效
 */
const focusCanvas = () => {
  window.setTimeout(() => lf.value?.container.focus(), 0);
};

/**
 * @description 注册事件
 */
const initEvent = () => {
  lf.value?.on("blank:click", () => {
    nodeData.value = undefined;
    settingType.value = "all";
  });
  lf.value?.on("node:mousedown", ({ data }) => {
    lf.value?.clearSelectElements();
    lf.value?.selectElementById(data.id, true);
    getSettingInfo(data);
    focusCanvas(); // 聚焦 能够使用键盘操作
  });
  lf.value?.on("edge:click", ({ data }) => {
    lf.value?.clearSelectElements();
    lf.value?.selectElementById(data.id, true);
    getSettingInfo(data);
    focusCanvas();
  });
  lf.value?.on("connection:not-allowed", (data) => {
    ElMessage.error(data.msg);
    return false;
  });
  lf.value?.on("node:dnd-add", ({ data }) => {
    // 选中节点 更改信息
    lf.value?.selectElementById(data.id, false);
    getSettingInfo(data);
    focusCanvas();
  });
  // 内置复制/粘贴新增节点后，同步右侧配置面板
  lf.value?.on("node:add", ({ data }) => {
    if (!graphReady) return;
    getSettingInfo(data);
  });
  lf.value?.on("node:delete", ({ data }) => resetSettingIfDeleted(data.id));
  lf.value?.on("edge:delete", ({ data }) => resetSettingIfDeleted(data.id));
};
/**
 * @description 获取数据
 */
const getData = () => {
  const graphData = lf.value?.getGraphData() as LogicFlow.GraphData | undefined;
  console.log("流程图数据：", {
    flow: { ...flowConfig },
    nodes: graphData?.nodes,
    edges: graphData?.edges,
  });
};
/**
 * @description 提交 验证数据
 */
const submit = () => {
  const graphData = lf.value?.getGraphData() as LogicFlow.GraphData | undefined;
  if (!graphData) return;
  const errors = validateGraph(graphData);
  if (errors.length) {
    const message =
      errors.length === 1
        ? errors[0]
        : `${errors[0]}（共 ${errors.length} 项问题）`;
    ElMessage.error(message);
    return;
  }
  console.log("提交流程数据：", {
    flow: { ...flowConfig },
    nodes: graphData.nodes,
    edges: graphData.edges,
  });
  ElMessage.success("流程校验通过");
};

onMounted(() => {
  lf.value = new LogicFlow({
    container: logicFlowRef.value!,
    grid: true,
    keyboard: {
      enabled: true,
      shortcuts: registerKeyboard(lf),
    },
    textEdit: false,
    // multipleSelectKey: "meta(cmd)、shift、alt",
    stopScrollGraph: true,
    guards: {
      beforeDelete: (data) => {
        if (PROTECTED_TYPES.includes(data.type)) {
          showProtectedTip("开始、结束、发起节点及起始连线不可删除");
          return false;
        }
        return true;
      },
      beforeClone: (data) => {
        const cloneNodes = (data as LogicFlow.GraphData).nodes;
        const nodes = Array.isArray(cloneNodes)
          ? cloneNodes
          : [data as LogicFlow.NodeData];
        if (nodes.some((node) => PROTECTED_TYPES.includes(node.type))) {
          showProtectedTip("开始、结束、发起节点及起始连线不可复制");
          return false;
        }
        return true;
      },
    },
  });
  registeNode(lf);
  initEvent();
  lf.value.render({
    nodes: [
      {
        id: "node_1",
        type: "start",
        x: 100,
        y: 300,
        properties: {
          width: 60,
          height: 60,
        },
        text: {
          x: 100,
          y: 300,
          value: "开始",
        },
      },
      {
        id: "node_2",
        type: "launch",
        x: 100,
        y: 400,
        properties: {
          width: 120,
          height: 50,
        },
        text: {
          x: 100,
          y: 400,
          value: "发起流程",
        },
      },
      {
        id: "node_3",
        type: "end",
        x: 100,
        y: 600,
        properties: {
          width: 60,
          height: 60,
        },
        text: {
          x: 100,
          y: 600,
          value: "结束",
        },
      },
    ],
    edges: [
      {
        id: "edge_1",
        type: "startPolyline",
        sourceNodeId: "node_1",
        targetNodeId: "node_2",
      },
    ],
  });
  graphReady = true;
  lf.value.translateCenter(); // 将图形移动到画布中央
  // 容器尺寸变化时同步画布尺寸
  resizeObserver = new ResizeObserver(() => lf.value?.resize());
  resizeObserver.observe(logicFlowRef.value!);
});

onUnmounted(() => {
  resizeObserver?.disconnect();
  resizeObserver = null;
  lf.value?.destroy();
  lf.value = undefined;
});
</script>

<style lang="scss" scoped>
.logic-flow-container {
  position: relative;
  width: 100%;
  height: 100%;
  .logic-flow-header {
    height: 50px;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    border-bottom: 1px solid #ccc;
    padding: 0 20px;
  }
  .logic-flow-main {
    display: flex;
    width: 100%;
    height: calc(100% - 51px);
    position: relative;
    .logic-flow-setting {
      flex-basis: 400px;
      flex-shrink: 0;
      border-left: 1px solid #ccc;
      overflow-y: auto;
    }
    .logic-flow {
      position: relative;
      flex: 1;
      height: 100%;
    }
  }
}
</style>
