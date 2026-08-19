const fs = require("fs");

const path = require("path");



const dir = path.join(__dirname, "locales");



function readJson(name) {

  return JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));

}



const commands = {

  zh: readJson("commands.zh.json"),

  en: readJson("commands.en.json"),

  ja: readJson("commands.ja.json"),

};



const studio = {

  zh: readJson("studio.zh.json"),

  en: readJson("studio.en.json"),

  ja: readJson("studio.ja.json"),

};



const out = `(function (g) {

  g.ScriptCommandsLocales = ${JSON.stringify(commands)};

  g.StudioLocales = ${JSON.stringify(studio)};

})(typeof globalThis !== "undefined" ? globalThis : this);

`;



fs.writeFileSync(path.join(dir, "locales-bundle.js"), out);

console.log("locales-bundle.js written:", out.length, "bytes");



/* 打包完成后同步 HTML 资源引用哈希：bundle 内容变化 → 各页面 ?v= 自动刷新（tools/sync-versions.js） */

try {

  require("../tools/sync-versions").run();

} catch (err) {

  console.error("sync-versions skipped:", err.message);

}

