/**
 * 将 tool 调用格式化为 Cursor 风格的可读单行文案（服务端 trace / 历史回放）。
 */

function formatToolLabel(name, args) {
  const a = String(args || "").trim();
  const detail = a && a !== "(根目录)" ? ` ${a}` : a === "(根目录)" ? " 根目录" : "";

  switch (name) {
    case "list_project_files":
      return `列出项目文件${detail}`;
    case "list_studio_files":
      return `列出 Studio 文件${detail}`;
    case "read_project_file":
      return detail ? `读取${detail}` : "读取项目文件";
    case "read_studio_file":
      return `读取 Studio${detail || " 文件"}`;
    case "read_skill":
      return detail ? `读取 Skill${detail}` : "读取 Skill";
    case "write_project_file":
      return `写入${detail || " 项目文件"}`;
    case "search_replace_in_project_file":
      return detail ? `局部替换${detail}` : "局部替换项目文件";
    case "delete_project_file":
      return `删除${detail || " 项目文件"}`;
    case "rename_project_file":
      return a ? `重命名文件 ${a}` : "重命名项目文件";
    case "delete_project_directory":
      return detail ? `删除目录${detail}` : "删除项目目录";
    case "move_project_directory":
      return a ? `移动目录 ${a}` : "移动项目目录";
    case "list_ai_write_backups":
      return detail ? `查看写入备份${detail}` : "查看 AI 写入备份";
    case "restore_ai_write_backup":
      return detail ? `恢复备份 ${detail}` : "恢复 AI 写入备份";
    case "search_chat_history":
      return detail ? `搜索聊天记录 "${detail}"` : "搜索聊天记录";
    case "read_project_summary":
      return "读取项目摘要";
    case "list_project_rules":
      return "列出项目规则";
    case "read_project_rule":
      return `读取规则${detail}`;
    case "write_project_rule":
      return `写入规则${detail}`;
    case "delete_project_rule":
      return `删除规则${detail}`;
    case "search_project_text":
      return a ? `搜索 "${a}"` : "搜索项目文本";
    case "search_studio_text":
      return a ? `搜索 Studio "${a}"` : "搜索 Studio 源码";
    case "validate_script":
      return `校验剧本${detail}`;
    case "validate_extensions":
      return "校验项目扩展";
    case "read_script_ir":
      return `读取剧本 IR${detail}`;
    case "patch_script":
      return `Patch 剧本${detail}`;
    case "list_script_lan_sites":
      return a ? `列出译本可译点 ${a}` : "列出译本可译点";
    case "ensure_script_lan":
      return a ? `确保译本文件 ${a}` : "确保译本文件";
    case "apply_script_lan":
      return a ? `写入译本 ${a}` : "写入译本";
    case "create_script":
      return `创建剧本${detail}`;
    case "rename_script":
      return a ? `重命名剧本 ${a}` : "重命名剧本";
    case "delete_script":
      return `删除剧本${detail}`;
    case "read_flow_summary":
      return "读取流程摘要";
    case "read_flow_ir":
      return "读取剧本导图 IR";
    case "patch_flow":
      return `Patch 导图${detail}`;
    case "compile_script":
      return `编译剧本${detail}`;
    case "compile_all_scripts":
      return "编译全部剧本";
    default:
      return a ? `${name} ${a}` : name;
  }
}

module.exports = { formatToolLabel };
