# Spine 3.8 WebGL Runtime

本目录包含 Esoteric Software 官方 **spine-runtimes 3.8** 分支预构建文件：

- `spine-webgl.js` — 全局变量 `spine`（含 core + webgl）

来源：https://github.com/EsotericSoftware/spine-runtimes/tree/3.8/spine-ts

## 导出要求（Spine Editor 3.8）

- 数据格式：JSON 或二进制 `.skel`（与 `skeleton` 字段扩展名一致）
- 纹理：配套 `.atlas` 与贴图（建议 **Premultiplied alpha** 导出，与 `premultipliedAlpha: true` 匹配）
- 版本：编辑器与运行时均为 **3.8.x**

## 许可

在发行游戏中使用 Spine 运行时，须遵守 Esoteric Software 的 [Spine Runtimes License](https://esotericsoftware.com/spine-runtimes)。
