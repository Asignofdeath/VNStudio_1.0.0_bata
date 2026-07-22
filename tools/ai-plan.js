/**
 * Plan 模式 — 协作规划文档与分步执行的状态与解析。
 * 规划阶段只读；执行阶段每轮对话仅完成一个步骤。
 */
const PLAN_STEP_STATUSES = new Set(["pending", "in_progress", "done", "skipped"]);

/** 空规划初始状态 */
function defaultPlan() {
  return {
    phase: "planning",
    document: "",
    steps: [],
    currentStepIndex: 0,
    updatedAt: null,
  };
}

/**
 * 规范化单步结构。
 * @param {object} raw
 * @param {number} index 用于生成默认 id
 */
function normalizeStep(raw, index = 0) {
  if (!raw || typeof raw !== "object") return null;
  const title = String(raw.title || "").trim();
  if (!title) return null;
  const status = PLAN_STEP_STATUSES.has(raw.status) ? raw.status : "pending";
  return {
    id: String(raw.id || `step-${index + 1}`).trim() || `step-${index + 1}`,
    title,
    description: String(raw.description || "").trim(),
    acceptance: String(raw.acceptance || raw.acceptanceCriteria || "").trim(),
    status,
    completedAt: raw.completedAt || null,
    notes: String(raw.notes || "").trim() || undefined,
  };
}

/** 规范化会话内 plan 字段 */
function normalizePlan(raw) {
  if (!raw || typeof raw !== "object") return defaultPlan();
  const phase = ["planning", "executing", "completed"].includes(raw.phase) ? raw.phase : "planning";
  const steps = Array.isArray(raw.steps)
    ? raw.steps.map((s, i) => normalizeStep(s, i)).filter(Boolean)
    : [];
  const currentStepIndex = Math.max(0, Math.min(Number(raw.currentStepIndex) || 0, Math.max(0, steps.length - 1)));
  return {
    phase,
    document: String(raw.document || "").trim(),
    steps,
    currentStepIndex: steps.length ? currentStepIndex : 0,
    updatedAt: raw.updatedAt || null,
  };
}

/** 从 assistant 回复中提取 JSON 代码块 */
function extractJsonBlocks(content) {
  const blocks = [];
  const re = /```(?:json)?\s*([\s\S]*?)```/gi;
  let m;
  while ((m = re.exec(content)) !== null) {
    const text = String(m[1] || "").trim();
    if (text) blocks.push(text);
  }
  return blocks;
}

/**
 * 从模型回复解析规划文档与步骤清单。
 * 优先解析 JSON 块中的 document + steps；其次解析「规划文档」Markdown 小节。
 * @returns {{ document: string, steps: object[] } | null}
 */
function parsePlanFromAssistantReply(content) {
  const text = String(content || "").trim();
  if (!text) return null;

  let document = "";
  let steps = [];

  for (const block of extractJsonBlocks(text)) {
    try {
      const data = JSON.parse(block);
      if (Array.isArray(data.steps)) {
        steps = data.steps.map((s, i) => normalizeStep(s, i)).filter(Boolean);
      } else if (Array.isArray(data)) {
        steps = data.map((s, i) => normalizeStep(s, i)).filter(Boolean);
      }
      if (typeof data.document === "string" && data.document.trim()) {
        document = data.document.trim();
      }
    } catch {
      /* 尝试下一个 JSON 块 */
    }
  }

  // 从 Markdown 小节提取规划文档
  const docMatch = text.match(
    /(?:^|\n)#+\s*(?:【)?规划文档(?:】)?[^\n]*\n([\s\S]*?)(?=\n#+\s|\n```json|\n```\s*json|$)/i,
  );
  if (docMatch?.[1]) {
    const sectionDoc = docMatch[1].trim();
    if (sectionDoc) document = sectionDoc;
  }

  if (!document && !steps.length) return null;

  return { document, steps };
}

/** 合并解析结果到已有 plan（保留已完成步骤状态） */
function mergeParsedPlan(existingPlan, parsed) {
  const base = normalizePlan(existingPlan);
  if (!parsed) return base;

  const next = { ...base, updatedAt: new Date().toISOString() };
  if (parsed.document) next.document = parsed.document;

  if (parsed.steps?.length) {
    const doneById = new Map();
    for (const s of base.steps) {
      if (s.status === "done" || s.status === "skipped") {
        doneById.set(s.id, s);
      }
    }
    next.steps = parsed.steps.map((s, i) => {
      const prev = doneById.get(s.id);
      if (prev) {
        return { ...s, status: prev.status, completedAt: prev.completedAt, notes: prev.notes };
      }
      return { ...s, status: s.status === "done" ? "done" : "pending" };
    });
    if (next.currentStepIndex >= next.steps.length) {
      next.currentStepIndex = Math.max(0, next.steps.length - 1);
    }
  }

  return next;
}

/**
 * 根据 plan 阶段决定实际 tool 权限：规划=只读，执行=Agent。
 * @returns {"ask"|"agent"}
 */
function resolveEffectiveToolMode(chatMode, plan) {
  if (chatMode !== "plan") {
    return chatMode === "ask" ? "ask" : "agent";
  }
  const normalized = normalizePlan(plan);
  return normalized.phase === "executing" ? "agent" : "ask";
}

/** 规划阶段注入到用户消息前的提醒 */
function buildPlanPlanningReminder() {
  return (
    "（系统：当前为 Plan 规划阶段。你只能查阅项目、不能修改；请输出完整【规划文档】与 JSON 步骤清单；用户确认前不要声称已开始实现。）\n\n"
  );
}

/** 执行阶段注入：限定本轮只完成当前一步 */
function buildPlanExecuteInjection(plan) {
  const normalized = normalizePlan(plan);
  if (normalized.phase !== "executing") return "";

  const steps = normalized.steps;
  const idx = normalized.currentStepIndex;
  const step = steps[idx];
  if (!step) {
    return "（系统：规划步骤已全部完成；请总结并告知用户。）\n\n";
  }

  const total = steps.length;
  const pendingCount = steps.filter((s) => s.status === "pending" || s.status === "in_progress").length;

  return (
    `（系统：Plan 执行阶段。本轮**只允许**完成以下步骤，完成后立即停止，**不要**继续下一步；等待用户确认后再继续。` +
    `当前进度：第 ${idx + 1}/${total} 步，剩余待办约 ${pendingCount} 步。）\n\n` +
    `【执行约束 — 当前步骤】\n` +
    `标题：${step.title}\n` +
    (step.description ? `描述：${step.description}\n` : "") +
    (step.acceptance ? `验收：${step.acceptance}\n` : "") +
    `\n请完成上述步骤并汇报结果，不要自动开始后续步骤。\n\n`
  );
}

/** 找到下一个待执行步骤索引；-1 表示无剩余 */
function findNextPendingStepIndex(steps, fromIndex = 0) {
  if (!Array.isArray(steps) || !steps.length) return -1;
  for (let i = fromIndex; i < steps.length; i++) {
    const st = steps[i]?.status;
    if (st === "pending" || st === "in_progress") return i;
  }
  return -1;
}

/** 执行完一轮后推进步骤状态 */
function advancePlanAfterExecute(plan) {
  const normalized = normalizePlan(plan);
  if (normalized.phase !== "executing") return normalized;

  const steps = normalized.steps.map((s) => ({ ...s }));
  const idx = normalized.currentStepIndex;
  if (steps[idx] && steps[idx].status !== "done" && steps[idx].status !== "skipped") {
    steps[idx].status = "done";
    steps[idx].completedAt = new Date().toISOString();
  }

  const nextIdx = findNextPendingStepIndex(steps, idx + 1);
  const allDone = nextIdx < 0;

  return normalizePlan({
    ...normalized,
    steps,
    currentStepIndex: allDone ? idx : nextIdx,
    phase: allDone ? "completed" : "executing",
    updatedAt: new Date().toISOString(),
  });
}

/** 应用 UI 触发的 plan 动作 */
function applyPlanAction(plan, action) {
  const normalized = normalizePlan(plan);
  const now = new Date().toISOString();

  if (action === "start_executing") {
    if (!normalized.steps.length) {
      throw new Error("尚无步骤清单，请先在规划阶段与 AI 讨论并生成步骤");
    }
    const firstIdx = findNextPendingStepIndex(normalized.steps, 0);
    if (firstIdx < 0) throw new Error("没有可执行的待办步骤");
    const steps = normalized.steps.map((s, i) =>
      i === firstIdx && s.status === "pending" ? { ...s, status: "in_progress" } : { ...s },
    );
    return normalizePlan({
      ...normalized,
      phase: "executing",
      steps,
      currentStepIndex: firstIdx,
      updatedAt: now,
    });
  }

  if (action === "next_step") {
    if (normalized.phase !== "executing" && normalized.phase !== "completed") {
      throw new Error("当前不在执行阶段");
    }
    const nextIdx = findNextPendingStepIndex(normalized.steps, normalized.currentStepIndex);
    if (nextIdx < 0) {
      return normalizePlan({ ...normalized, phase: "completed", updatedAt: now });
    }
    const steps = normalized.steps.map((s, i) =>
      i === nextIdx && s.status === "pending" ? { ...s, status: "in_progress" } : { ...s },
    );
    return normalizePlan({
      ...normalized,
      phase: "executing",
      steps,
      currentStepIndex: nextIdx,
      updatedAt: now,
    });
  }

  if (action === "back_to_planning") {
    return normalizePlan({
      ...normalized,
      phase: "planning",
      updatedAt: now,
    });
  }

  if (action === "skip_step") {
    if (normalized.phase !== "executing") throw new Error("当前不在执行阶段");
    const steps = normalized.steps.map((s, i) =>
      i === normalized.currentStepIndex ? { ...s, status: "skipped", completedAt: now } : { ...s },
    );
    const nextIdx = findNextPendingStepIndex(steps, normalized.currentStepIndex + 1);
    return normalizePlan({
      ...normalized,
      steps,
      currentStepIndex: nextIdx < 0 ? normalized.currentStepIndex : nextIdx,
      phase: nextIdx < 0 ? "completed" : "executing",
      updatedAt: now,
    });
  }

  throw new Error(`未知的 plan 动作: ${action}`);
}

/** 执行步骤时展示给用户的触发消息 */
function buildExecuteTriggerMessage(plan) {
  const normalized = normalizePlan(plan);
  const step = normalized.steps[normalized.currentStepIndex];
  if (!step) return "【执行当前步骤】请根据规划完成剩余工作并总结。";
  return `【执行当前步骤】请完成：${step.title}`;
}

module.exports = {
  defaultPlan,
  normalizePlan,
  normalizeStep,
  parsePlanFromAssistantReply,
  mergeParsedPlan,
  resolveEffectiveToolMode,
  buildPlanPlanningReminder,
  buildPlanExecuteInjection,
  advancePlanAfterExecute,
  applyPlanAction,
  buildExecuteTriggerMessage,
  findNextPendingStepIndex,
};
