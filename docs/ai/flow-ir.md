# 剧本导图 Flow IR（AI Skills）



理解**跨章叙事结构**时用 `read_flow_ir`（只读）。不要直接解析 `flow.json` 的坐标与 opaque `nodeId`。



## 何时使用



| 场景 | 推荐 tool |

|------|-----------|

| 主线怎么走、章与章怎么连 | `read_flow_ir` |

| 分支节点路由（钥匙/表达式/默认出口） | `read_flow_ir` → 看 `branches`；修改用 `patch_flow` |

| 剧本 `[跳转剧本]` 与导图是否一致 | `read_flow_ir` → 看 `jumpsFromScripts` 与 `warnings` |

| 仅要章列表 + jumpMap（轻量） | `read_flow_summary` |



改单章台词/指令仍用 `read_script_ir` + `patch_script`（见 [script-ir.md](./script-ir.md)）。



## 调用



```

read_flow_ir({ includeWarnings: true })

```



## 返回字段



| 字段 | 含义 |

|------|------|

| `scripts` | 项目章列表（合并 project + 磁盘 + 导图） |

| `graphScripts` | 导图上有 script 节点的章名 |

| `edges` | 语义边：`from` / `to` 为章名或 `__start__` / `__end__` / `branch:标题` |

| `edges[].kind` | `normal` 主流程连线；`jump` 剧本跳转同步到导图的线 |

| `branches` | 分支节点路由 IR（v1.1）：入线规则、默认出口、route 目标 |

| `jumpsFromScripts` | 从各章**编译结果**扫出的 `[跳转剧本]` 目标 |

| `entry` / `exit` | 从 `__start__` / `__end__` 出发的 normal 边 |

| `storyChains` | 故事链分组（`scripts` 为链内章名序） |

| `warnings` | 剧本与导图不一致、分支配置校验等问题 |

| `stats` | 节点/边/分支数量统计 |

| `limits` | `branchesIncluded` 表示是否展开了分支路由 |



## branches 结构（v1.1）



每个分支节点一项：



| 字段 | 含义 |

|------|------|

| `ref` | `branch:标题` |

| `title` | 节点标题 |

| `routes` | 所有出口 route：`{ tag: "出A", ref: "目标章名或 __end__" }` |

| `inputs` | 入线配置列表 |

| `inputs[].tag` | `入A` / `入B` … |

| `inputs[].from` | 入线来源：`kind: "script"` 或 `kind: "cascade"`（上游分支出线） |

| `inputs[].rules` | 规则列表：`name`、`when`（AST）、`whenLabel`（人类可读）、`to` |

| `inputs[].defaultTo` | 无规则命中时的默认出口 |



### when AST



| kind | 字段 |

|------|------|

| `key` | `mode`（has / hasAny / hasAll / notHas）、`names`（钥匙名数组） |

| `expr` | `expression`（变量表达式） |

| `logic` | `op`（and / or）、`items`（嵌套 when） |



## 常见 warnings



| code | 含义 |

|------|------|

| `scriptNotOnGraph` | 项目有该章，但导图无对应 script 节点 |

| `graphScriptWithoutSource` | 导图有节点，但无 `文本/<章>.script.txt` |

| `jumpInScriptNotOnGraph` | 剧本写了跳转，导图上无 jump 边（可 `compile_script` 后由 sync 补线） |

| `jumpOnGraphNotInScript` | 导图有 jump 边，但剧本编译结果未列出该跳转 |

| `duplicateScriptNode` | 同一章名绑了多个 script 节点 |

| `branchValidation` | 分支节点配置问题（`level` + `branch` + `text`） |



## 两套「跳转」



1. **剧本内** `[跳转剧本：章名]` → `jumpsFromScripts`

2. **导图上** `kind: "jump"` 的边 → `edges`（通常由编译后 `syncFlowJumps` 同步）



二者应一致；不一致时看 `warnings`。



分支路由与上述 jump 边独立：看 `branches`，不要从 `edges` 推断 route 规则。



## patch_flow（v1.3）

改导图前：`read_flow_ir` 定位章名、`branch:标题`、`inputTag`（入A）、`routeTag`（出A）。

### 结构编辑（v1.3 新增）

```
patch_flow({
  ops: [
    { op: "add_node", nodeType: "script", script: "第三章" },
    { op: "add_node", nodeType: "branch", title: "结局判定" },
    { op: "connect", from: "第二章", to: "branch:结局判定", connType: "normal" },
    { op: "connect", from: "branch:结局判定", to: "好结局", connType: "route" },
    { op: "disconnect", from: "开场", to: "第二章", connType: "normal" }
  ]
})
```

| op | 必填字段 | 说明 |
|----|----------|------|
| `add_node` | nodeType | `script` 需 `script`（章名）；`branch` 需 `title`。可选 `x`/`y` |
| `connect` | from, to | `connType`: `normal`（主线/入线）或 `route`（分支出线，from 须为 branch） |
| `disconnect` | from, to | 可选 `connType`；不删 jump 边 |

`from` / `to` 引用：`章名`、`__start__`、`__end__`、`branch:标题`。

### 分支规则（v1.2）

```
patch_flow({
  ops: [
    { op: "add_rule", branch: "branch:结局判定", inputTag: "入A",
      name: "好结局",
      when: { kind: "key", mode: "hasAll", names: ["flag_a", "flag_b"] },
      toTag: "出A" },
    { op: "set_default", branch: "branch:结局判定", inputTag: "入A", toTag: "出B" },
    { op: "set_route_target", branch: "branch:结局判定", routeTag: "出A", to: "好结局" }
  ]
})
```

| op | 必填字段 | 说明 |
|----|----------|------|
| `add_rule` | branch, inputTag, when, toTag | 追加规则；可选 name |
| `update_rule` | branch, inputTag, ruleIndex 或 ruleName | 可选 name / when / toTag |
| `delete_rule` | branch, inputTag, ruleIndex 或 ruleName | 删除规则 |
| `set_default` | branch, inputTag, toTag | 设置默认出口 |
| `clear_default` | branch, inputTag | 清除默认出口 |
| `set_route_target` | branch, routeTag, to | 改 route 目标（章名 / __end__ / branch:标题） |

写回前校验分支配置；error 级问题会拒绝写入。分支节点须同时有入线与 route 出口（可在同一批 ops 内完成）。

## 限制

- **route 边**不出现在 `edges` 中（仅在 `branches` 展开）；`stats.branchRouteCount` 仍统计数量
- **jump 边**由 `compile_script` / sync 维护，勿用 `connect` 手建
- 非上述能力的导图编辑（拖拽坐标、故事链 UI）仍须在 flow 编辑器完成