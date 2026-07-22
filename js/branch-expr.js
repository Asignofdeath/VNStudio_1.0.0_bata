/**
 * Branch 条件表达式：安全解析与求值（无 eval）
 * 支持：比较 (x>y)、AND/OR/NOT、括号、变量名（含中文）
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.BranchExpr = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const IDENT_RE = /^[\w\u4e00-\u9fff][\w\u4e00-\u9fff\-]*/;

  function tokenize(src) {
    const s = String(src || "").trim();
    const tokens = [];
    let i = 0;

    function peekWord(word) {
      const rest = s.slice(i);
      const re = new RegExp(`^${word}(?![\\w\u4e00-\u9fff\\-])`, "i");
      return re.test(rest);
    }

    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }

      if (ch === "(") {
        tokens.push({ type: "lparen" });
        i++;
        continue;
      }
      if (ch === ")") {
        tokens.push({ type: "rparen" });
        i++;
        continue;
      }

      const two = s.slice(i, i + 2);
      if (two === ">=" || two === "<=" || two === "==" || two === "!=") {
        tokens.push({ type: "op", value: two });
        i += 2;
        continue;
      }
      if (ch === ">" || ch === "<" || ch === "=") {
        tokens.push({ type: "op", value: ch });
        i++;
        continue;
      }

      if (peekWord("AND") || peekWord("且")) {
        tokens.push({ type: "and" });
        i += s.slice(i).match(/^(AND|且)/i)[0].length;
        continue;
      }
      if (peekWord("OR") || peekWord("或")) {
        tokens.push({ type: "or" });
        i += s.slice(i).match(/^(OR|或)/i)[0].length;
        continue;
      }
      if (peekWord("NOT") || peekWord("非")) {
        tokens.push({ type: "not" });
        i += s.slice(i).match(/^(NOT|非)/i)[0].length;
        continue;
      }

      if (ch === '"' || ch === "'") {
        const quote = ch;
        let j = i + 1;
        let value = "";
        while (j < s.length && s[j] !== quote) {
          value += s[j];
          j++;
        }
        if (j >= s.length) throw new Error("字符串未闭合");
        tokens.push({ type: "string", value });
        i = j + 1;
        continue;
      }

      if (/[0-9.]/.test(ch)) {
        let j = i;
        while (j < s.length && /[0-9.]/.test(s[j])) j++;
        tokens.push({ type: "number", value: Number(s.slice(i, j)) });
        i = j;
        continue;
      }

      if (IDENT_RE.test(s.slice(i))) {
        const m = s.slice(i).match(IDENT_RE);
        const word = m[0];
        const lower = word.toLowerCase();
        if (lower === "true" || word === "真") {
          tokens.push({ type: "bool", value: true });
        } else if (lower === "false" || word === "假") {
          tokens.push({ type: "bool", value: false });
        } else {
          tokens.push({ type: "ident", value: word });
        }
        i += word.length;
        continue;
      }

      throw new Error(`无法解析字符「${ch}」附近`);
    }

    tokens.push({ type: "eof" });
    return tokens;
  }

  function Parser(tokens) {
    let pos = 0;
    const cur = () => tokens[pos] || { type: "eof" };
    const eat = (type) => {
      if (cur().type !== type) throw new Error(`语法错误：期望 ${type}`);
      pos++;
    };

    function parseOr() {
      let node = parseAnd();
      while (cur().type === "or") {
        eat("or");
        node = { type: "or", left: node, right: parseAnd() };
      }
      return node;
    }

    function parseAnd() {
      let node = parseNot();
      while (cur().type === "and") {
        eat("and");
        node = { type: "and", left: node, right: parseNot() };
      }
      return node;
    }

    function parseNot() {
      if (cur().type === "not") {
        eat("not");
        return { type: "not", value: parseNot() };
      }
      return parseCompare();
    }

    function parseCompare() {
      const left = parsePrimary();
      if (cur().type === "op") {
        const op = cur().value;
        eat("op");
        const right = parsePrimary();
        return { type: "compare", op, left, right };
      }
      return left;
    }

    function parsePrimary() {
      if (cur().type === "lparen") {
        eat("lparen");
        const inner = parseOr();
        eat("rparen");
        return inner;
      }
      if (cur().type === "number") {
        const v = cur().value;
        pos++;
        return { type: "literal", value: v };
      }
      if (cur().type === "bool") {
        const v = cur().value;
        pos++;
        return { type: "literal", value: v };
      }
      if (cur().type === "string") {
        const v = cur().value;
        pos++;
        return { type: "literal", value: v };
      }
      if (cur().type === "ident") {
        const v = cur().value;
        pos++;
        return { type: "ident", name: v };
      }
      throw new Error("语法错误：意外的表达式");
    }

    return {
      parse() {
        const ast = parseOr();
        if (cur().type !== "eof") throw new Error("表达式末尾有多余内容");
        return ast;
      },
    };
  }

  function parseExpression(src) {
    const tokens = tokenize(src);
    return new Parser(tokens).parse();
  }

  function resolveIdent(name, ctx) {
    const n = String(name || "").trim();
    if (!n) return undefined;
    if (ctx?.vars && Object.prototype.hasOwnProperty.call(ctx.vars, n)) {
      return ctx.vars[n];
    }
    if (ctx?.keys && Object.prototype.hasOwnProperty.call(ctx.keys, n)) {
      return !!ctx.keys[n];
    }
    return undefined;
  }

  function toNumber(v) {
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "string" && v.trim() !== "") {
      const n = Number(v);
      return Number.isFinite(n) ? n : NaN;
    }
    return NaN;
  }

  function isTruthy(v) {
    if (v === undefined || v === null) return false;
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return v !== 0 && Number.isFinite(v);
    if (typeof v === "string") return v.length > 0;
    return !!v;
  }

  function evalAst(node, ctx) {
    if (!node) return false;

    switch (node.type) {
      case "literal":
        return node.value;
      case "ident": {
        const v = resolveIdent(node.name, ctx);
        return v;
      }
      case "not":
        return !isTruthy(evalAst(node.value, ctx));
      case "and":
        return isTruthy(evalAst(node.left, ctx)) && isTruthy(evalAst(node.right, ctx));
      case "or":
        return isTruthy(evalAst(node.left, ctx)) || isTruthy(evalAst(node.right, ctx));
      case "compare": {
        const l = evalAst(node.left, ctx);
        const r = evalAst(node.right, ctx);
        const ln = toNumber(l);
        const rn = toNumber(r);
        const bothNum = Number.isFinite(ln) && Number.isFinite(rn);
        const op = node.op === "=" ? "==" : node.op;
        if (bothNum) {
          switch (op) {
            case ">": return ln > rn;
            case ">=": return ln >= rn;
            case "<": return ln < rn;
            case "<=": return ln <= rn;
            case "==": return ln === rn;
            case "!=": return ln !== rn;
            default: return false;
          }
        }
        switch (op) {
          case "==": return l === r;
          case "!=": return l !== r;
          default:
            return false;
        }
      }
      default:
        return false;
    }
  }

  function collectIdents(node, out) {
    if (!node) return;
    if (node.type === "ident") out.add(node.name);
    if (node.left) collectIdents(node.left, out);
    if (node.right) collectIdents(node.right, out);
    if (node.value && node.type === "not") collectIdents(node.value, out);
  }

  function validateExpression(src, declaredNames) {
    const text = String(src || "").trim();
    if (!text) return { ok: false, error: "表达式不能为空" };
    try {
      const ast = parseExpression(text);
      const refs = new Set();
      collectIdents(ast, refs);
      const declared = new Set(
        (declaredNames || []).map((n) => String(n).trim()).filter(Boolean),
      );
      // 未在变量表声明的标识符一律视为 unknown（空表时 refs 全部 unknown）
      const unknown = [...refs].filter((n) => !declared.has(n));
      return { ok: true, refs: [...refs], unknown };
    } catch (e) {
      return { ok: false, error: String(e.message || e) };
    }
  }

  function evalExpression(src, ctx) {
    const text = String(src || "").trim();
    if (!text) return false;
    try {
      const ast = parseExpression(text);
      return !!isTruthy(evalAst(ast, ctx || {}));
    } catch (e) {
      return false;
    }
  }

  function normalizeExpression(src) {
    return String(src || "").replace(/\s+/g, " ").trim();
  }

  return {
    tokenize,
    parseExpression,
    validateExpression,
    evalExpression,
    normalizeExpression,
  };
});
