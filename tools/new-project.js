#!/usr/bin/env node
/**
 * 命令行创建游戏项目（一般由 Studio 界面自动调用）
 * 用法：node tools/new-project.js 游戏名
 */

const { createProject } = require("./project-core.js");

const name = process.argv[2]?.trim();
if (!name) {
  console.error("用法: node tools/new-project.js <游戏名>");
  process.exit(1);
}

try {
  const game = createProject({ name });
  console.log(`✓ 已创建 GameProject/${name}/`);
  console.log(`  ID: ${game.id}`);
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
