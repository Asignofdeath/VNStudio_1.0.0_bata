/**
 * 自由写作：画布表格数据
 */
(function (global) {
  "use strict";

  const TABLE_VERSION = 1;
  const DEFAULT_ROWS = 3;
  const DEFAULT_COLS = 3;
  const DEFAULT_COL_W = 120;
  const DEFAULT_ROW_H = 36;
  const MIN_ROWS = 1;
  const MIN_COLS = 1;
  const MAX_ROWS = 20;
  const MAX_COLS = 12;

  function emptyRow(cols) {
    return Array.from({ length: cols }, () => "");
  }

  function defaultTableData(rows, cols) {
    const r = Math.max(MIN_ROWS, rows || DEFAULT_ROWS);
    const c = Math.max(MIN_COLS, cols || DEFAULT_COLS);
    return {
      version: TABLE_VERSION,
      rows: r,
      cols: c,
      cells: Array.from({ length: r }, () => emptyRow(c)),
    };
  }

  function normalizeTableData(input) {
    if (!input || typeof input !== "object") return defaultTableData();
    const rows = Math.min(MAX_ROWS, Math.max(MIN_ROWS, Number(input.rows) || DEFAULT_ROWS));
    const cols = Math.min(MAX_COLS, Math.max(MIN_COLS, Number(input.cols) || DEFAULT_COLS));
    const cells = [];
    const src = Array.isArray(input.cells) ? input.cells : [];
    for (let r = 0; r < rows; r += 1) {
      const row = Array.isArray(src[r]) ? src[r] : [];
      cells.push(
        Array.from({ length: cols }, (_, c) => String(row[c] ?? "").replace(/\r/g, "")),
      );
    }
    return { version: TABLE_VERSION, rows, cols, cells };
  }

  function defaultTableSize(data) {
    const normalized = normalizeTableData(data);
    return {
      w: normalized.cols * DEFAULT_COL_W,
      h: normalized.rows * DEFAULT_ROW_H + 12,
    };
  }

  function tableIsEmpty(data) {
    const normalized = normalizeTableData(data);
    return normalized.cells.every((row) => row.every((cell) => !String(cell).trim()));
  }

  global.WritingTable = {
    TABLE_VERSION,
    DEFAULT_COL_W,
    DEFAULT_ROW_H,
    MIN_ROWS,
    MIN_COLS,
    MAX_ROWS,
    MAX_COLS,
    defaultTableData,
    normalizeTableData,
    defaultTableSize,
    tableIsEmpty,
  };
})(window);
