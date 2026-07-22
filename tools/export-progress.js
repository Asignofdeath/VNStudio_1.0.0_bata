/**
 * 导出任务进度 — 内存 Job 存储 + 异步启动 exportGameHtml
 * 本地 Studio 单用户场景，轮询 GET /api/export/jobs/:id 获取阶段进度。
 */
const crypto = require("crypto");
const { exportGameHtml, buildExportSteps } = require("./export-core.js");

const JOB_TTL_MS = 10 * 60 * 1000;
const jobs = new Map();
let activeJobId = null;

function pruneOldJobs() {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (now - job.createdAt > JOB_TTL_MS) jobs.delete(id);
  }
}

/** @returns {object|null} */
function getExportJob(jobId) {
  pruneOldJobs();
  return jobs.get(jobId) || null;
}

function hasActiveExportJob() {
  if (!activeJobId) return false;
  const job = jobs.get(activeJobId);
  return Boolean(job && !job.done);
}

/**
 * 启动后台导出，立即返回 jobId 与步骤列表
 * @param {object} body 与 exportGameHtml 相同参数
 */
function startExportJob(body) {
  if (hasActiveExportJob()) {
    throw new Error("已有导出任务正在进行，请稍候");
  }

  const jobId = crypto.randomUUID();
  const steps = buildExportSteps(body);
  const job = {
    jobId,
    step: 0,
    totalSteps: steps.length,
    stepId: null,
    steps,
    done: false,
    error: null,
    result: null,
    createdAt: Date.now(),
  };
  jobs.set(jobId, job);
  activeJobId = jobId;

  setImmediate(async () => {
    try {
      const onProgress = ({ step, totalSteps, stepId }) => {
        const current = jobs.get(jobId);
        if (!current || current.done) return;
        current.step = step;
        current.totalSteps = totalSteps;
        current.stepId = stepId;
      };

      const result = await exportGameHtml({
        ...body,
        onProgress,
        _steps: steps,
      });

      const current = jobs.get(jobId);
      if (current) {
        current.done = true;
        current.result = result;
        current.stepId = "done";
        current.step = steps.length;
      }
    } catch (e) {
      const current = jobs.get(jobId);
      if (current) {
        current.done = true;
        current.error = e.message || String(e);
      }
    } finally {
      if (activeJobId === jobId) activeJobId = null;
    }
  });

  return { jobId, steps, totalSteps: steps.length };
}

module.exports = {
  getExportJob,
  hasActiveExportJob,
  startExportJob,
};
