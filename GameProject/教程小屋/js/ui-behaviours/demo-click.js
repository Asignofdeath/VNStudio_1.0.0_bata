/**
 * 示例 UI Behaviour：挂到 title 自定义图层后，点击弹出提示。
 * 演示 ctx.getComponent("Transform")。
 */
VNUiBehaviour.define("demo-click", {
  onAttach(ctx) {
    const t = ctx.getComponent("Transform");
    if (t) {
      /* Transform 始终存在：t.rect / t.setRect */
    }
  },
  onClick(ctx) {
    const name = ctx.entity?.name || ctx.entity?.id || "";
    const t = ctx.getComponent("Transform");
    const r = t?.rect;
    const pos = r ? ` @(${r.x},${r.y})` : "";
    window.alert(`demo-click: ${name}${pos}`);
  },
});
