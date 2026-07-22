# 剧本 IR（AI Skills）

通过结构化 IR **修改已有剧本**：`read_script_ir` → `patch_script`。**新建整章**见下文「场景分流」，不必强行拆成多次 patch。

## 场景分流（重要）

| 场景 | 推荐方式 | 说明 |
|------|----------|------|
| **新建整章 / 大段铺量**（7+ step） | 先 `validate_script({ text })`，再 `create_script` + `text` | 干跑校验通过后再写盘 → `compile_script`。见 [script-dsl.md](./script-dsl.md) |
| **在已有章上追加多步** | **一次** `patch_script`，`ops` 里多个 `insert_step` | 不要逐步多次调用 `patch_script` |
| **改台词、插/删单条指令、精修** | `read_script_ir` + `patch_script`（`update` / `insert` / `delete`） | 精准定位，不必手写 `[指令]` |
| **只检查语法** | `validate_script` | 只读 |

含 **选择项 / 判断 / 循环** 的 step 会标记 `frozen: true`，**不可** patch 其内部指令；可改其它 step 的台词。新建章若含复杂块结构，优先 DSL + `validate_script` 校验。

## 批量 patch（一次调用，多个 step）

`patch_script` 的 `ops` **可以是数组**。铺多步剧情时，**一次调用、一次编译**，不要拆成 N 次 `patch_script`。

示例：在空章（仅场景块）后连续插入 4 个 step——**只调 1 次** `patch_script`：

```json
{
  "scriptName": "放学后",
  "ops": [
    {
      "op": "insert_step",
      "after": 0,
      "commands": [
        { "type": "bg", "desc": "教室" },
        { "type": "bgm", "desc": "日常" }
      ]
    },
    {
      "op": "insert_step",
      "after": 1,
      "commands": [
        { "type": "say", "speaker": "少女", "text": "你来啦。" }
      ]
    },
    {
      "op": "insert_step",
      "after": 2,
      "commands": [
        { "type": "say", "speaker": "少女", "text": "其实……我下周就要转学了。" }
      ]
    },
    {
      "op": "insert_step",
      "after": 3,
      "commands": [
        { "type": "wait", "seconds": 1 }
      ]
    }
  ]
}
```

`after` 索引随前面插入递增；也可先 `read_script_ir` 确认当前 `stepCount`，再从末尾 `after: stepCount - 1` 起追加。**禁止**为每个 step 单独调一次 `patch_script`。

同一 `ops` 内还可混用 `update`、`delete`、`insert`（按顺序执行）。

## 读取 IR

```
read_script_ir({ scriptName: "开场" })
```

返回 `steps[]`，每步含 `index`、`frozen`、`commands[]`（每条有 `index` 与 `type` 槽位）。

大章可分段：`stepFrom` / `stepTo`。

## Step 与空行（执行步）

剧本 DSL 用**空行**分步，IR 用 **`steps[]`** 表达同一概念。你**不必手写空行**，但须理解 step 语义，才能选对 `insert` 还是 `insert_step`。

| DSL 文本 | IR 结构 | 运行时 |
|----------|---------|--------|
| 连续多行、中间**无空行** | 同一 `step` 内的多条 `commands` | 玩家**一次点击**前进后，该 step 内指令按顺序执行完 |
| **空行**隔开的两段 | 两个不同的 `step` | 分两次点击前进，中间可停顿、等玩家阅读 |

示例（`开场` 第 1 步）——背景与 BGM **在同一步**：

```
[背景：教室]
[BGM：日常]
```

对应 IR 大致为：

```json
{ "index": 1, "commands": [
  { "type": "bg", "desc": "教室" },
  { "type": "bgm", "desc": "日常" }
]}
```

若台词应单独成步（常见），须用 **`insert_step`**，不要用 `insert` 塞进上一步。`patch_script` 写回时，同 step 内指令会发射为连续行，step 之间自动插入空行。

**选用原则：**

- 应与已有指令**同一次点击内**播完（如同时换背景+开 BGM）→ `insert` 到该 step
- 需要玩家**看完再点一下**（如新一句台词、单独停顿）→ `insert_step` 新开一步
- 不确定时：台词、`wait` 通常各自独立成步；`bg`+`bgm` 常可同一步

## Patch 操作

### update — 改已有指令槽位

```json
{
  "op": "update",
  "step": 2,
  "cmd": 0,
  "fields": { "text": "新台词" }
}
```

### insert — 在 step 内插入指令（与既有指令同一步，发射后无空行）

```json
{
  "op": "insert",
  "step": 1,
  "cmd": 2,
  "command": { "type": "bgm", "desc": "日常" }
}
```

`cmd` 省略时追加到该 step 末尾。

### delete — 删除指令

```json
{ "op": "delete", "step": 3, "cmd": 0 }
```

### insert_step — 插入新步骤（独立一步，与相邻 step 之间会有空行）

```json
{
  "op": "insert_step",
  "after": 4,
  "commands": [
    { "type": "say", "speaker": "少女", "text": "你好。" }
  ]
}
```

`before` 与 `after` 二选一；均省略则追加到章末。

## 可 patch 的 type

`sceneNote`、`say`、`bg`、`bgm`、`bgmStop`、`wait`、`spriteShow`、`spriteChange`、`spriteHide`、`se`、`varSet`、`varAdd`

## 槽位速查

| type | 主要槽位 |
|------|----------|
| sceneNote | scene, time, notes[] |
| say | speaker, text, voice（可选） |
| bg / bgm / se | desc |
| wait | seconds |
| spriteShow | char, slot（默认主位）, expr |
| spriteChange | char, expr |
| spriteHide | char |
| varSet | name, value（字面量，非表达式） |
| varAdd | name, delta（增量数值） |

## 手写 DSL 时的易错点（`create_script` + `text`）

新建章若一次写入 DSL，以下格式与多数 `[标签：参数]` 不同，易写错。改已有章请用 `patch_script` 填槽位，由发射器生成正确 DSL。

| 意图 | ❌ 常见误写 | ✅ 正确 DSL | IR 槽位（推荐） |
|------|------------|------------|----------------|
| 停顿 | `[停顿：1.5]`、`[停顿1.5]` | `[停顿1.5s]` | `{ "type": "wait", "seconds": 1.5 }` |
| 变量 +5 | `[变量赋值：好感 = 好感 + 5]` | `[变量增加：好感 5]` | `{ "type": "varAdd", "name": "好感", "delta": 5 }` |
| 变量赋初值 | 在赋值里写表达式 | `[变量赋值：好感 = 10]` | `{ "type": "varSet", "name": "好感", "value": 10 }` |
| 立绘出现 | 省略 `@主位` | `[立绘出现：少女 @主位 — 表情：普通]` | `spriteShow` 的 char / slot / expr |

权威格式以 `js/locales/commands.zh.json` 的 `example` / `pattern` 为准；[script-dsl.md](./script-dsl.md) 反例节有完整列表。

## 注意

1. 每次 `patch_script` 前先 `read_script_ir`，避免索引过期
2. `patch_script` 会自动校验、写盘、编译，无需再 `write_project_file` 或 `compile_script`
3. **修改已有章**时不要对 `.script.txt` 用 `search_replace`（除非用户明确要求文本级操作）
4. **新建整章**优先 `create_script({ scriptName, text })` 一次写入；或在已有章用**单次** `patch_script` 批量 `insert_step`
5. 不要为铺量多步而连续多次调用 `patch_script`——合并进同一个 `ops` 数组
