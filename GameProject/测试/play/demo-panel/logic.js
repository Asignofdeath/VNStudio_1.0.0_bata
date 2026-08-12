/**
 * demo-panel 业务逻辑 — 样式/layout 在 ui.json.playScreens.demo-panel，由界面编辑器维护。
 */
(function () {
  "use strict";

  PlayUIKit.onReady(({ vars, postScore, end, bindAction }) => {
    bindAction("close", () => {
      end({});
    });

    bindAction("primary", () => {
      const scoreVar = vars["示例分数"] != null ? "示例分数" : Object.keys(vars)[0];
      if (!scoreVar) {
        end({});
        return;
      }
      const next = Number(vars[scoreVar] || 0) + 1;
      postScore({ [scoreVar]: next });
      end({ [scoreVar]: next });
    });
  });
})();
