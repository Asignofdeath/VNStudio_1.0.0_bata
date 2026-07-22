# VNSave — 存档 API

`VNSave` 负责存档数据的 schema 校验、槽位持久化，以及与 `ScriptEngine` 的胶水转换。**不依赖任何 HTML 或 DOM**，可在自定义界面中直接调用。

- **源文件**：`js/save-core.js`（游戏项目内为 `GameProject/<项目>/js/save-core.js`）
- **全局名**：`VNSave`（浏览器）/ `require('./save-core.js')`（Node）
- **当前版本**：`SAVE_VERSION = 1`

---

## 设计原则

1. **逻辑存档**：保存剧情进度与运行时状态（章节、步骤、钥匙、变量、导图位置），不保存画面（背景、立绘等）。
2. **槽位无上限**：任意非负整数 `slot` 均可读写；通过扫描 `localStorage` 键名 `vn_save_slot_*` 发现已有槽位。
3. **不做旧档迁移**：无 `version: 1` 的存档一律视为无效（读取返回 `null` 或 `normalize` 抛错）。

### 槽位约定（模板示例，可自定）

| 槽位 | 用途 |
|------|------|
| `0` | 自动存档 / 快存（`DEFAULT_AUTO_SLOT`） |
| `1` 起 | 手动存档 |

---

## 存档 Schema（v1）

```json
{
  "version": 1,
  "savedAt": "2026-07-11T09:00:00.000Z",
  "slot": 3,
  "chapterId": "开场",
  "stepIndex": 12,
  "keys": { "钥匙A": true },
  "vars": { "好感度": 50 },
  "flowNodeId": "node_script_1",
  "prevConnId": "conn_abc",
  "label": "开场 · 步骤 12"
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `version` | number | 固定 `1` |
| `savedAt` | string | ISO 8601 时间 |
| `slot` | number | 可选，写入槽位时由 `writeSlot` 填充 |
| `chapterId` | string | 当前剧本 id（与编译产物 `window[chapterId]` 一致） |
| `stepIndex` | number | 当前步骤下标，`engine.start(stepIndex)` 使用 |
| `keys` | object | 钥匙持有状态（`true` 表示持有） |
| `vars` | object | bool / int / double 运行时变量 |
| `flowNodeId` | string | 导图当前节点 id |
| `prevConnId` | string | 进入当前节点的连线 id（Branch 路由用） |
| `label` | string | UI 展示用摘要，缺省时自动生成 |

### 存储键名

```
vn_save_slot_0
vn_save_slot_1
vn_save_slot_42
…
```

同一浏览器、同一游戏项目 origin 下各槽独立存储。

---

## 常量

| 名称 | 值 | 说明 |
|------|-----|------|
| `VNSave.SAVE_VERSION` | `1` | Schema 版本 |
| `VNSave.DEFAULT_AUTO_SLOT` | `0` | 自动存档默认槽 |
| `VNSave.DEFAULT_PAGE_SIZE` | `100` | `listSlotRange` 默认每页数量（仅 UI 参考，非槽位上限） |
| `VNSave.SLOT_KEY_PREFIX` | `"vn_save_slot_"` | localStorage 键前缀 |

---

## API 参考

### 校验与构造

#### `normalize(raw)`

校验并规范化存档对象。

- `raw == null` → 返回 `null`
- 非法格式或 `version !== 1` → **抛出 Error**
- 返回规范化后的存档对象

#### `createNew(options)`

创建新游戏初始档（通常 `stepIndex: 0`）。

```js
const save = VNSave.createNew({
  chapterId: "开场",      // 必填
  keys: {},                 // 可选，默认 {}
  vars: { 好感度: 0 },      // 可选，建议来自 project.json 默认值
  flowNodeId: "",           // 可选
  prevConnId: "",           // 可选
  label: "",                // 可选
  slot: 0,                  // 可选
});
```

#### `fromEngine(engine, meta?)`

从 `ScriptEngine` 生成标准存档对象（自动补 `version`、`savedAt`）。

```js
const save = VNSave.fromEngine(engine, {
  slot: 5,
  label: "手动存档",
});
```

`engine.getSaveData()` 返回字段：

```js
{
  chapterId,   // script.id
  stepIndex,
  keys,
  vars,
  flowNodeId,
  prevConnId,
}
```

#### `applyToEngine(save, engine)`

将存档中的 `keys` / `vars` / `flowNodeId` / `prevConnId` 写入引擎。

- **不**修改 `engine.stepIndex`（由调用方 `engine.start(stepIndex)` 负责）
- 返回 `{ stepIndex, chapterId }`

```js
const saved = VNSave.readSlot(3);
const { stepIndex, chapterId } = VNSave.applyToEngine(saved, engine);
engine.start(stepIndex);
```

#### `transitionSave(base, patch?)`

章末跳转、剧本内 `[跳转]` 时生成下一章存档，保留 `keys` / `vars`。

```js
const next = VNSave.transitionSave(VNSave.fromEngine(engine), {
  chapterId: "第二章",
  stepIndex: 0,
  flowNodeId: scriptNode.id,
  prevConnId: "",
});
VNSave.writeSlot(slot, next);
```

---

### 槽位读写

#### `writeSlot(slot, save, storage?)`

写入槽位。`save` 会经 `normalize` 校验；`save.slot` 被设为 `slot`。返回写入后的对象。

#### `readSlot(slot, storage?)`

读取槽位。空槽或无效档返回 `null`（无效档会在控制台 `warn`）。

#### `clearSlot(slot, storage?)`

删除槽位数据。

#### `hasSlot(slot, storage?)`

槽位是否有有效存档。

#### `slotKey(slot)`

返回 localStorage 键名，如 `"vn_save_slot_3"`。`slot` 须为非负整数。

---

### 查询与列表

#### `discoverSlotNumbers(storage?)`

扫描存储，返回所有已占用槽位编号（升序数组）。

#### `listSlots(storage?)`

仅返回**有数据**的槽位摘要：

```js
[
  {
    slot: 0,
    hasData: true,
    label: "开场 · 步骤 12",
    savedAt: "…",
    chapterId: "开场",
    stepIndex: 12,
  },
  // …
]
```

#### `listSlotRange(from?, count?, storage?)`

列出连续范围内的槽位（**含空槽**），用于存档页分页 UI。

- 默认 `from = 1`，`count = DEFAULT_PAGE_SIZE`
- 模板 `save-ui.js` 使用 `from=1, count=20`

#### `findFirstEmptySlot(from?, maxScan?, storage?)`

从 `from` 起扫描第一个空槽，用于「快速存档到空位」。默认 `from = 1`。

#### `getLatestSlot(storage?)`

按 `savedAt` 取最近一份有效存档，返回完整对象（含 `slot` 字段），无档返回 `null`。标题页「继续游戏」常用此接口。

---

### 测试

#### `setStorageForTest(storage)`

注入模拟存储（Node 单元测试用）。传 `null` 恢复默认 `localStorage`。

---

## 与 ScriptEngine 的分工

| 职责 | ScriptEngine | VNSave |
|------|--------------|--------|
| 运行时状态 | `keys`, `vars`, `flowNodeId`, `prevConnId`, `stepIndex` | — |
| 序列化快照 | `getSaveData()` | `fromEngine()` |
| 恢复状态 | `loadSave(data)` | `applyToEngine()` |
| 持久化 | — | `writeSlot` / `readSlot` |
| 步骤播放 | `start(stepIndex)` | 读档后由胶水代码调用 |

`loadSave` 只恢复状态字段，**不**设置 `stepIndex`：

```js
// engine.js
loadSave(data) {
  this.keys = { ...data.keys };
  this.vars = { ...data.vars };
  this.flowNodeId = String(data.flowNodeId || "");
  this.prevConnId = String(data.prevConnId || "");
}
```

---

## 典型流程

### 自动存档（步骤变化时）

```js
engine.onStepChange = () => {
  VNSave.writeSlot(
    VNSave.DEFAULT_AUTO_SLOT,
    VNSave.fromEngine(engine, { slot: VNSave.DEFAULT_AUTO_SLOT }),
  );
};
```

### 新游戏

```js
// 1. 清自动槽
VNSave.clearSlot(VNSave.DEFAULT_AUTO_SLOT);

// 2. 初始化变量与 flow 位置后写入初始档
VNSave.writeSlot(0, VNSave.createNew({
  chapterId,
  vars: varDefaults,
  flowNodeId: engine.flowNodeId,
  prevConnId: engine.prevConnId,
  slot: 0,
}));
```

### 继续游戏（标题页）

```js
const latest = VNSave.getLatestSlot();
if (!latest) return;

location.href =
  `game.html?chapter=${encodeURIComponent(latest.chapterId)}` +
  `&continue=1&slot=${latest.slot}`;
```

### 读档（游戏内，同章）

```js
const saved = VNSave.readSlot(slot);
const { stepIndex } = VNSave.applyToEngine(saved, engine);
engine.start(stepIndex);
```

### 读档（异章）

```js
location.href =
  `game.html?chapter=${encodeURIComponent(saved.chapterId)}` +
  `&continue=1&slot=${slot}`;
```

### 章末 Flow 跳转

```js
const next = FlowRuntime.resolveAfterScriptEnd(flowGraph, engine.getSaveData());
if (next.kind === "script") {
  VNSave.writeSlot(slot, VNSave.transitionSave(
    VNSave.fromEngine(engine, { slot }),
    {
      chapterId: next.scriptId,
      stepIndex: 0,
      flowNodeId: next.flowNodeId,
      prevConnId: next.prevConnId,
      slot,
    },
  ));
  // 再跳转 game.html?chapter=…&continue=1&slot=…
}
```

### 通关

模板行为：到达 `end` 节点时 `VNSave.clearSlot(activeSlot)`，清除当前使用的槽位。

---

## URL 参数约定（模板示例）

| 参数 | 含义 |
|------|------|
| `chapter` | 剧本 id |
| `new=1` | 新游戏（清槽 + 写初始档） |
| `continue=1` | 读档模式 |
| `slot=N` | 读写的槽位（默认 `0`） |

创作者可完全自定义路由与 UI，不必沿用上述参数。

---

## 模板参考实现

以下为**可选示例**，非强制框架：

| 文件 | 作用 |
|------|------|
| `GameProject/_template/js/game.js` | 自动存、章末写档、读档胶水 |
| `GameProject/_template/js/main.js` | 标题页开始 / 继续 / 读档 |
| `GameProject/_template/js/save-ui.js` | 全屏存档页 UI（可删改；源文件同步自 `js/save-ui.js`） |

样式由 `ui.json` 的 `screens.save` + `UICore.applySaveScreenToDocument()` 注入，不再使用独立 CSS 文件。运行时文案可在 `screens.save.runtimeCopy` 中配置（标题、提示、覆盖确认、保存反馈等）。

`SaveUI.create({ uiConfig, screenEl, onSave, onLoad, ... })` 会在打开存档页时应用 overlay 样式，**不会**覆盖当前游戏内/首页界面 stylesheet。

引入顺序（`game.html`）：

```html
<script src="js/save-core.js"></script>
<script src="js/save-ui.js"></script>  <!-- 可选 -->
<script src="js/engine.js"></script>
<script src="js/game.js"></script>
```

---

## 已知限制（v1）

1. **画面不随读档恢复**：仅恢复 `stepIndex` 与逻辑状态；背景、立绘需重放步骤或自行实现 `presentation` 快照（未纳入 v1）。
2. **localStorage 容量**：浏览器通常约 5–10 MB；大量槽位或超大 `vars` 可能触顶。
3. **无跨设备同步**：未实现导出/导入或云端存档。
4. **旧 `vn_save` 键**：v1 不再读取，需重新开档。

---

## 相关模块

- `ScriptEngine` — `getSaveData()` / `loadSave()` / `initVars()`
- `FlowRuntime` — 章末 `resolveAfterScriptEnd()`、入口 `resolveEntryScript()`
- `project.json` — 变量默认值（`variables`，`type !== "key"`）
- `flow.json` — 导图节点与 Branch 路由
