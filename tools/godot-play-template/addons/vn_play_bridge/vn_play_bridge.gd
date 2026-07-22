extends Node
## VN Studio 玩法桥接 Autoload。
## Web 导出时注册 window.vnPlayBindSession，对接适配层 index.html。

signal session_started(session: Dictionary)
signal session_closed

var play_id: String = ""
var vars: Dictionary = {}
var score_var: String = ""
var result_vars: PackedStringArray = []

var _closed: bool = false


func _ready() -> void:
	if not OS.has_feature("web"):
		return
	var win = JavaScript.get_interface("window")
	if win == null:
		push_warning("VnPlayBridge: window 不可用")
		return
	win.vnPlayBindSession = _bind_from_js


func get_var(name: String, default_value: Variant = null) -> Variant:
	if vars.has(name):
		return vars[name]
	return default_value


func report(result: Dictionary) -> void:
	_post_result("vnPlayReport", result)


func finish(result: Dictionary) -> void:
	_post_result("vnPlayFinish", result)


func _bind_from_js(session_json: String) -> void:
	if session_json.is_empty() or session_json == "{}":
		_handle_session_closed()
		return

	var parsed: Variant = JSON.parse_string(session_json)
	if typeof(parsed) != TYPE_DICTIONARY:
		push_warning("VnPlayBridge: session JSON 无效")
		return

	var session: Dictionary = parsed
	play_id = str(session.get("playId", ""))
	vars = session.get("vars", {})
	if typeof(vars) != TYPE_DICTIONARY:
		vars = {}
	score_var = str(session.get("scoreVar", ""))
	var raw_vars: Variant = session.get("resultVars", [])
	result_vars = PackedStringArray() if typeof(raw_vars) != TYPE_ARRAY else PackedStringArray(raw_vars)
	_closed = false
	session_started.emit(session)


func _post_result(js_fn: String, result: Dictionary) -> void:
	if _closed or not OS.has_feature("web"):
		return
	var filtered := _filter_result(result)
	if filtered.is_empty():
		return
	var win = JavaScript.get_interface("window")
	if win == null:
		return
	var fn: Variant = win[js_fn]
	if fn == null:
		push_warning("VnPlayBridge: window.%s 不可用" % js_fn)
		return
	fn.call(filtered)


func _filter_result(result: Dictionary) -> Dictionary:
	if result_vars.is_empty():
		return result.duplicate()
	var out: Dictionary = {}
	for key in result_vars:
		if result.has(key):
			out[key] = result[key]
	return out


func _handle_session_closed() -> void:
	if _closed:
		return
	_closed = true
	session_closed.emit()
