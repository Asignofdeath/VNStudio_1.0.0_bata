/**
 * AI 聊天 Markdown 渲染：将助手回复转为安全 HTML。
 * 支持标题、粗斜体、行内/块代码、无序/有序列表、GFM 表格等常见格式。
 */
(function (global) {
  "use strict";

  /** HTML 转义，防止模型输出中的标签被当作真实 DOM 执行 */
  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /** 行内格式：代码、粗体、斜体（顺序固定，避免互相干扰） */
  function renderInline(text) {
    let html = escapeHtml(text);
    html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");
    return html;
  }

  /** GFM 表格行：以 | 分隔，首尾可有可无 | */
  function isTableRow(line) {
    const t = String(line || "").trim();
    return t.includes("|");
  }

  /** 分隔行：|:---|:---:|---:| */
  function isTableSeparator(line) {
    const t = String(line || "").trim();
    if (!t.includes("|")) return false;
    const inner = t.replace(/^\|/, "").replace(/\|$/, "");
    return inner.split("|").every((cell) => /^:?-{1,}:?$/.test(cell.trim()));
  }

  function parseTableCells(line) {
    const t = String(line || "").trim();
    const inner = t.replace(/^\|/, "").replace(/\|$/, "");
    return inner.split("|").map((c) => c.trim());
  }

  function renderTable(headerLine, bodyLines) {
    const headers = parseTableCells(headerLine);
    const colCount = headers.length;
    let html = '<div class="ac-md-table-wrap"><table class="ac-md-table"><thead><tr>';
    for (const h of headers) {
      html += `<th>${renderInline(h)}</th>`;
    }
    html += "</tr></thead><tbody>";
    for (const rowLine of bodyLines) {
      const cells = parseTableCells(rowLine);
      html += "<tr>";
      for (let i = 0; i < colCount; i++) {
        html += `<td>${renderInline(cells[i] || "")}</td>`;
      }
      html += "</tr>";
    }
    html += "</tbody></table></div>";
    return html;
  }

  /**
   * 将 Markdown 文本渲染为 HTML。
   * 仅用于助手消息；用户输入仍应保持纯文本展示。
   */
  function renderChatMarkdown(content) {
    const lines = String(content ?? "").split(/\r?\n/);
    const out = [];
    let i = 0;
    let inUl = false;
    let inOl = false;
    let inCodeBlock = false;
    let codeLines = [];
    let codeLang = "";

    function closeLists() {
      if (inUl) {
        out.push("</ul>");
        inUl = false;
      }
      if (inOl) {
        out.push("</ol>");
        inOl = false;
      }
    }

    function closeCodeBlock() {
      if (!inCodeBlock) return;
      const code = escapeHtml(codeLines.join("\n"));
      const langClass = codeLang ? ` class="ac-md-code--${escapeHtml(codeLang)}"` : "";
      out.push(`<pre class="ac-md-pre"><code${langClass}>${code}</code></pre>`);
      inCodeBlock = false;
      codeLines = [];
      codeLang = "";
    }

    while (i < lines.length) {
      const raw = lines[i];
      const trimmed = raw.trimEnd();
      const compact = trimmed.trim();

      // 围栏代码块
      if (compact.startsWith("```")) {
        if (inCodeBlock) {
          closeCodeBlock();
        } else {
          closeLists();
          inCodeBlock = true;
          codeLang = compact.slice(3).trim();
          codeLines = [];
        }
        i++;
        continue;
      }

      if (inCodeBlock) {
        codeLines.push(raw);
        i++;
        continue;
      }

      // GFM 表格：表头 + 分隔行 + 若干数据行
      if (
        isTableRow(compact) &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1].trim())
      ) {
        closeLists();
        const headerLine = compact;
        i += 2;
        const bodyLines = [];
        while (i < lines.length) {
          const row = lines[i].trim();
          if (!isTableRow(row) || isTableSeparator(row)) break;
          bodyLines.push(row);
          i++;
        }
        out.push(renderTable(headerLine, bodyLines));
        continue;
      }

      if (!compact) {
        closeLists();
        i++;
        continue;
      }

      const ulMatch = compact.match(/^[-*+]\s+(.+)$/);
      if (ulMatch) {
        if (!inUl) {
          closeLists();
          out.push("<ul>");
          inUl = true;
        }
        out.push(`<li>${renderInline(ulMatch[1])}</li>`);
        i++;
        continue;
      }

      const olMatch = compact.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (!inOl) {
          closeLists();
          out.push("<ol>");
          inOl = true;
        }
        out.push(`<li>${renderInline(olMatch[1])}</li>`);
        i++;
        continue;
      }

      closeLists();

      if (compact.startsWith("### ")) {
        out.push(`<h3>${renderInline(compact.slice(4))}</h3>`);
      } else if (compact.startsWith("## ")) {
        out.push(`<h2>${renderInline(compact.slice(3))}</h2>`);
      } else if (compact.startsWith("# ")) {
        out.push(`<h1>${renderInline(compact.slice(2))}</h1>`);
      } else if (compact.startsWith("> ")) {
        out.push(`<blockquote>${renderInline(compact.slice(2))}</blockquote>`);
      } else {
        out.push(`<p>${renderInline(compact)}</p>`);
      }
      i++;
    }

    closeLists();
    closeCodeBlock();
    return out.join("") || "<p></p>";
  }

  global.AiChatMarkdown = { renderChatMarkdown };
})(window);
