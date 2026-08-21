/**
 * 示例 Behaviour：挂到自定义图层后，在 onAttach 里应用 props。
 * 点击请挂内置 Button。存档/设置/界面请用 this.ctx.save / settings / screen。
 */
class DemoClick extends EntityBehaviour {
  static id = "demo-click";
  static props = {
    message: { type: "string", default: "Hello from script", label: "Message" },
    showName: { type: "boolean", default: true, label: "Show entity name" },
  };

  onAttach() {
    const msg = this.ctx.props.message != null ? String(this.ctx.props.message) : "";
    const name = this.ctx.entity?.name || this.ctx.entity?.id || "";
    const label = this.ctx.props.showName && name ? `${name}: ${msg}` : msg;

    const el = this.ctx.element;
    if (el) {
      el.setAttribute("data-demo-message", label);
      const textNode = el.querySelector(".ui-entity-text");
      if (textNode) textNode.textContent = label;
    }

    // 门面示例（标题页无引擎时 loadSlot/saveSlot 不可用）：
    // const n = this.ctx.save?.listSlots()?.length ?? 0;
    // const locale = this.ctx.settings?.read()?.locale;
    // this.ctx.screen?.open("my-overlay");
  }
}

EntityBehaviour.register(DemoClick);
