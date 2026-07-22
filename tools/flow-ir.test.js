/**
 * Flow IR 测试
 * 运行：node tools/flow-ir.test.js
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const FlowIr = require("../js/flow-ir/index.js");
const FlowIrPatch = require("../js/flow-ir/patch.js");
const { readFlowIr } = require("./flow-ir-service.js");

const TEST_FLOW = path.join(
  __dirname,
  "fixtures",
  "flow-sample.json",
);

function testNormalizeJumpEdge() {
  const graph = JSON.parse(fs.readFileSync(TEST_FLOW, "utf8"));
  const ir = FlowIr.buildFlowIr({
    graph,
    scripts: ["开场", "第二章"],
    diskScripts: ["开场", "第二章"],
    jumpMap: { 第二章: ["开场"] },
  });

  assert.ok(ir.edges.some((e) => e.kind === "jump" && e.from === "第二章" && e.to === "开场"));
  assert.deepStrictEqual(ir.jumpsFromScripts, { 第二章: ["开场"] });
  assert.strictEqual(ir.stats.scriptNodes, 2);
}

function testJumpWarningWhenMissingOnGraph() {
  const graph = JSON.parse(fs.readFileSync(TEST_FLOW, "utf8"));
  const graphNoConn = {
    ...graph,
    connections: [],
  };

  const ir = FlowIr.buildFlowIr({
    graph: graphNoConn,
    scripts: ["开场", "第二章"],
    diskScripts: ["开场", "第二章"],
    jumpMap: { 第二章: ["开场"] },
  });

  assert.ok(
    ir.warnings.some((w) => w.code === "jumpInScriptNotOnGraph" && w.from === "第二章"),
  );
}

function testScriptNotOnGraphWarning() {
  const graph = JSON.parse(fs.readFileSync(TEST_FLOW, "utf8"));
  const ir = FlowIr.buildFlowIr({
    graph,
    scripts: ["开场", "第二章", "第三章"],
    diskScripts: ["开场", "第二章"],
    jumpMap: {},
  });

  assert.ok(ir.warnings.some((w) => w.code === "scriptNotOnGraph" && w.script === "第三章"));
}

function testReadFlowIrService() {
  const ir = readFlowIr({ folder: "abcdefg" });
  assert.strictEqual(ir.exists, true);
  assert.ok(Array.isArray(ir.edges));
  assert.ok(Array.isArray(ir.scripts));
  assert.ok(Array.isArray(ir.branches));
}

/** 含分支节点的内联 fixture：钥匙规则 + 默认出口 */
function testBranchIrExpansion() {
  const graph = {
    version: 2,
    nodes: [
      { id: "__start__", type: "start", x: 0, y: 0, title: "开始", systemNode: true },
      { id: "__end__", type: "end", x: 0, y: 0, title: "结束", systemNode: true },
      {
        id: "script_a",
        type: "script",
        x: 0,
        y: 0,
        title: "开场",
        config: { script: "开场" },
      },
      {
        id: "script_good",
        type: "script",
        x: 0,
        y: 0,
        title: "好结局",
        config: { script: "好结局" },
      },
      {
        id: "script_bad",
        type: "script",
        x: 0,
        y: 0,
        title: "坏结局",
        config: { script: "坏结局" },
      },
      {
        id: "branch_1",
        type: "branch",
        x: 0,
        y: 0,
        title: "结局判定",
        config: {
          inputs: {
            conn_in: {
              rules: [
                {
                  id: "rule_1",
                  name: "好结局",
                  when: { kind: "key", mode: "hasAll", names: ["flag_a", "flag_b"] },
                  outputConnId: "route_a",
                },
              ],
              defaultOutputConnId: "route_b",
            },
          },
        },
      },
    ],
    connections: [
      {
        id: "conn_in",
        type: "normal",
        fromNodeId: "script_a",
        toNodeId: "branch_1",
      },
      {
        id: "route_a",
        type: "route",
        fromNodeId: "branch_1",
        toNodeId: "script_good",
      },
      {
        id: "route_b",
        type: "route",
        fromNodeId: "branch_1",
        toNodeId: "script_bad",
      },
    ],
    storyChains: [],
  };

  const ir = FlowIr.buildFlowIr({
    graph,
    scripts: ["开场", "好结局", "坏结局"],
    diskScripts: ["开场", "好结局", "坏结局"],
    jumpMap: {},
    declaredVariableNames: ["flag_a", "flag_b"],
  });

  assert.strictEqual(ir.branches.length, 1);
  assert.strictEqual(ir.branches[0].ref, "branch:结局判定");
  assert.strictEqual(ir.branches[0].routes.length, 2);
  assert.strictEqual(ir.branches[0].routes[0].tag, "出A");
  assert.strictEqual(ir.branches[0].routes[0].ref, "好结局");
  assert.strictEqual(ir.branches[0].inputs.length, 1);
  assert.strictEqual(ir.branches[0].inputs[0].tag, "入A");
  assert.strictEqual(ir.branches[0].inputs[0].from.kind, "script");
  assert.strictEqual(ir.branches[0].inputs[0].from.ref, "开场");
  assert.strictEqual(ir.branches[0].inputs[0].rules[0].name, "好结局");
  assert.deepStrictEqual(ir.branches[0].inputs[0].rules[0].when, {
    kind: "key",
    mode: "hasAll",
    names: ["flag_a", "flag_b"],
  });
  assert.strictEqual(ir.branches[0].inputs[0].rules[0].to.ref, "好结局");
  assert.strictEqual(ir.branches[0].inputs[0].defaultTo.ref, "坏结局");
  assert.strictEqual(ir.limits.branchesIncluded, true);
}

function testBranchUndeclaredVarWarning() {
  const graph = {
    version: 2,
    nodes: [
      { id: "__start__", type: "start", x: 0, y: 0, title: "开始", systemNode: true },
      { id: "__end__", type: "end", x: 0, y: 0, title: "结束", systemNode: true },
      {
        id: "script_a",
        type: "script",
        x: 0,
        y: 0,
        title: "开场",
        config: { script: "开场" },
      },
      {
        id: "script_b",
        type: "script",
        x: 0,
        y: 0,
        title: "第二章",
        config: { script: "第二章" },
      },
      {
        id: "branch_1",
        type: "branch",
        x: 0,
        y: 0,
        title: "测试分支",
        config: {
          inputs: {
            conn_in: {
              rules: [
                {
                  id: "rule_1",
                  name: "规则1",
                  when: { kind: "key", mode: "has", names: ["missing_key"] },
                  outputConnId: "route_a",
                },
              ],
              defaultOutputConnId: "route_a",
            },
          },
        },
      },
    ],
    connections: [
      {
        id: "conn_in",
        type: "normal",
        fromNodeId: "script_a",
        toNodeId: "branch_1",
      },
      {
        id: "route_a",
        type: "route",
        fromNodeId: "branch_1",
        toNodeId: "script_b",
      },
    ],
    storyChains: [],
  };

  const ir = FlowIr.buildFlowIr({
    graph,
    scripts: ["开场", "第二章"],
    diskScripts: ["开场", "第二章"],
    jumpMap: {},
    declaredVariableNames: ["other_key"],
  });

  assert.ok(
    ir.warnings.some(
      (w) => w.code === "branchValidation" && w.branch === "branch:测试分支",
    ),
  );
}

function buildPatchableBranchGraph() {
  return {
    version: 2,
    nodes: [
      { id: "__start__", type: "start", x: 0, y: 0, title: "开始", systemNode: true },
      { id: "__end__", type: "end", x: 0, y: 0, title: "结束", systemNode: true },
      {
        id: "script_a",
        type: "script",
        x: 0,
        y: 0,
        title: "开场",
        config: { script: "开场" },
      },
      {
        id: "script_good",
        type: "script",
        x: 0,
        y: 0,
        title: "好结局",
        config: { script: "好结局" },
      },
      {
        id: "script_bad",
        type: "script",
        x: 0,
        y: 0,
        title: "坏结局",
        config: { script: "坏结局" },
      },
      {
        id: "branch_1",
        type: "branch",
        x: 0,
        y: 0,
        title: "结局判定",
        config: { inputs: { conn_in: { rules: [], defaultOutputConnId: "" } } },
      },
    ],
    connections: [
      {
        id: "conn_in",
        type: "normal",
        fromNodeId: "script_a",
        toNodeId: "branch_1",
      },
      {
        id: "route_a",
        type: "route",
        fromNodeId: "branch_1",
        toNodeId: "script_good",
      },
      {
        id: "route_b",
        type: "route",
        fromNodeId: "branch_1",
        toNodeId: "script_bad",
      },
    ],
    storyChains: [],
  };
}

function testPatchFlowAddRuleAndDefault() {
  const graph = buildPatchableBranchGraph();
  const patched = FlowIrPatch.patchFlowGraph(graph, [
    {
      op: "add_rule",
      branch: "branch:结局判定",
      inputTag: "入A",
      name: "好结局",
      when: { kind: "key", mode: "has", names: ["flag_a"] },
      toTag: "出A",
    },
    {
      op: "set_default",
      branch: "branch:结局判定",
      inputTag: "入A",
      toTag: "出B",
    },
  ]);

  assert.strictEqual(patched.ok, true);
  const ir = FlowIr.buildFlowIr({
    graph: patched.graph,
    scripts: ["开场", "好结局", "坏结局"],
    declaredVariableNames: ["flag_a"],
  });
  assert.strictEqual(ir.branches[0].inputs[0].rules.length, 1);
  assert.strictEqual(ir.branches[0].inputs[0].rules[0].name, "好结局");
  assert.strictEqual(ir.branches[0].inputs[0].defaultTo.ref, "坏结局");
}

function testPatchFlowSetRouteTarget() {
  const graph = buildPatchableBranchGraph();
  const patched = FlowIrPatch.patchFlowGraph(
    graph,
    [
      {
        op: "set_route_target",
        branch: "branch:结局判定",
        routeTag: "出A",
        to: "坏结局",
      },
    ],
    { declaredVariableNames: [] },
  );

  assert.strictEqual(patched.ok, true);
  const routeA = patched.graph.connections.find((c) => c.id === "route_a");
  assert.strictEqual(routeA.toNodeId, "script_bad");
}

function testPatchFlowRejectsInvalidInput() {
  const graph = buildPatchableBranchGraph();
  const patched = FlowIrPatch.patchFlowGraph(graph, [
    {
      op: "add_rule",
      branch: "branch:结局判定",
      inputTag: "入Z",
      when: { kind: "key", mode: "has", names: ["flag_a"] },
      toTag: "出A",
    },
  ]);

  assert.strictEqual(patched.ok, false);
  assert.ok(String(patched.error).includes("入Z"));
}

function testPatchFlowAddNodeAndConnect() {
  const graph = {
    version: 2,
    nodes: [
      { id: "__start__", type: "start", x: 0, y: 0, title: "开始", systemNode: true },
      { id: "__end__", type: "end", x: 400, y: 0, title: "结束", systemNode: true },
      {
        id: "script_a",
        type: "script",
        x: 0,
        y: 0,
        title: "开场",
        config: { script: "开场" },
      },
    ],
    connections: [],
    storyChains: [],
  };

  const patched = FlowIrPatch.patchFlowGraph(graph, [
    { op: "add_node", nodeType: "script", script: "第二章" },
    { op: "add_node", nodeType: "branch", title: "分流" },
    { op: "connect", from: "__start__", to: "开场", connType: "normal" },
    { op: "connect", from: "开场", to: "branch:分流", connType: "normal" },
    { op: "connect", from: "branch:分流", to: "第二章", connType: "route" },
  ]);

  assert.strictEqual(patched.ok, true);
  assert.ok(patched.graph.nodes.some((n) => n.type === "script" && n.config?.script === "第二章"));
  assert.ok(patched.graph.nodes.some((n) => n.type === "branch" && n.title === "分流"));
  assert.strictEqual(
    patched.graph.connections.filter((c) => c.type !== "jump").length,
    3,
  );

  const ir = FlowIr.buildFlowIr({
    graph: patched.graph,
    scripts: ["开场", "第二章"],
    jumpMap: {},
  });
  assert.strictEqual(ir.branches.length, 1);
  assert.strictEqual(ir.branches[0].inputs[0].from.ref, "开场");
  assert.strictEqual(ir.branches[0].routes[0].ref, "第二章");
}

function testPatchFlowDisconnect() {
  const graph = buildPatchableBranchGraph();
  const patched = FlowIrPatch.patchFlowGraph(graph, [
    { op: "disconnect", from: "开场", to: "branch:结局判定", connType: "normal" },
  ]);

  assert.strictEqual(patched.ok, true);
  assert.ok(
    !patched.graph.connections.some(
      (c) => c.fromNodeId === "script_a" && c.toNodeId === "branch_1" && c.type === "normal",
    ),
  );
}

function testPatchFlowRejectsDuplicateScriptNode() {
  const graph = buildPatchableBranchGraph();
  const patched = FlowIrPatch.patchFlowGraph(graph, [
    { op: "add_node", nodeType: "script", script: "开场" },
  ]);

  assert.strictEqual(patched.ok, false);
  assert.ok(String(patched.error).includes("开场"));
}

function main() {
  testNormalizeJumpEdge();
  testJumpWarningWhenMissingOnGraph();
  testScriptNotOnGraphWarning();
  testReadFlowIrService();
  testBranchIrExpansion();
  testBranchUndeclaredVarWarning();
  testPatchFlowAddRuleAndDefault();
  testPatchFlowSetRouteTarget();
  testPatchFlowRejectsInvalidInput();
  testPatchFlowAddNodeAndConnect();
  testPatchFlowDisconnect();
  testPatchFlowRejectsDuplicateScriptNode();
  console.log("flow-ir.test.js: all passed");
}

main();
