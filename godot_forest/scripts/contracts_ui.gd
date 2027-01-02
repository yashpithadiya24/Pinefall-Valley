extends Control
class_name ContractsUi

## Animated Contracts panel (scale/fade tween + UI SFX + X close) with SAFE 1x / STACKED 2x /
## DAREDEVIL 3x risk selector, plus animated Delivery Summary card (+35% Survival Bonus).

var contracts: ContractManager = null
var audio: ForestAudio = null

var _panel: PanelContainer = null
var _list_box: VBoxContainer = null
var _risk_btns: Array[Button] = []
var _risk_idx: int = 0
var _summary_card: PanelContainer = null
var _summary_lbl: Label = null


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_panel()
	_build_summary_card()


func bind(p_cm: ContractManager, p_audio: ForestAudio) -> void:
	contracts = p_cm; audio = p_audio
	if not contracts.contracts_updated.is_connected(_rebuild_list):
		contracts.contracts_updated.connect(_rebuild_list)
	if not contracts.delivery_completed.is_connected(_show_summary):
		contracts.delivery_completed.connect(_show_summary)
	_rebuild_list()


func toggle_open() -> void:
	if audio != null: audio.play_sfx("ui_click", -5.0, 1.0)
	if _panel.visible:
		var tw: Tween = create_tween().set_parallel(true)
		tw.tween_property(_panel, "modulate:a", 0.0, 0.14)
		tw.tween_property(_panel, "scale", Vector2(0.95, 0.95), 0.14)
		tw.chain().tween_callback(func(): _panel.visible = false)
	else:
		_rebuild_list()
		_panel.visible = true; _panel.modulate.a = 0.0; _panel.scale = Vector2(0.95, 0.95)
		var tw: Tween = create_tween().set_parallel(true)
		tw.tween_property(_panel, "modulate:a", 1.0, 0.18)
		tw.tween_property(_panel, "scale", Vector2.ONE, 0.18)


func _style_box(bg: Color, border: Color) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg; sb.border_color = border
	sb.set_border_width_all(1); sb.set_corner_radius_all(12)
	sb.content_margin_left = 14; sb.content_margin_right = 14
	sb.content_margin_top = 10; sb.content_margin_bottom = 10
	return sb


func _build_panel() -> void:
	var center := CenterContainer.new(); center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(center)
	_panel = PanelContainer.new(); _panel.custom_minimum_size = Vector2(640, 380)
	_panel.add_theme_stylebox_override("panel", _style_box(Color(0.07, 0.10, 0.08, 0.94), Color(0.42, 0.56, 0.42, 0.8)))
	_panel.visible = false; _panel.pivot_offset = Vector2(320, 190); center.add_child(_panel)

	var v := VBoxContainer.new(); v.add_theme_constant_override("separation", 8); _panel.add_child(v)
	var hdr := HBoxContainer.new(); v.add_child(hdr)
	var title := Label.new(); title.text = "DELIVERY CONTRACTS"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.add_theme_font_size_override("font_size", 18); hdr.add_child(title)
	var close_b := Button.new(); close_b.text = "X"; close_b.pressed.connect(toggle_open); hdr.add_child(close_b)

	var rrow := HBoxContainer.new(); rrow.add_theme_constant_override("separation", 6); v.add_child(rrow)
	for i in range(ContractManager.RISK_TIERS.size()):
		var t: Dictionary = ContractManager.RISK_TIERS[i]
		var rb := Button.new(); rb.text = "%s (%dc)" % [t["label"], t["crates"]]
		rb.size_flags_horizontal = Control.SIZE_EXPAND_FILL; rb.toggle_mode = true
		rb.button_pressed = (i == 0)
		rb.pressed.connect(_select_risk.bind(i))
		rrow.add_child(rb); _risk_btns.append(rb)

	var scroll := ScrollContainer.new(); scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED; v.add_child(scroll)
	_list_box = VBoxContainer.new(); _list_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_list_box.add_theme_constant_override("separation", 6); scroll.add_child(_list_box)


func _select_risk(idx: int) -> void:
	_risk_idx = idx
	if audio != null: audio.play_sfx("ui_click", -5.0, 1.08)
	for i in range(_risk_btns.size()): _risk_btns[i].button_pressed = (i == idx)
	_rebuild_list()


func _rebuild_list() -> void:
	if _list_box == null or contracts == null: return
	for ch in _list_box.get_children(): ch.queue_free()
	var mult: float = float(ContractManager.RISK_TIERS[_risk_idx]["mult"])
	for i in range(contracts.available.size()):
		var c: Dictionary = contracts.available[i]
		var row := HBoxContainer.new(); row.add_theme_constant_override("separation", 8)
		var lbl := Label.new()
		lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var rew: int = int(round(float(c["base_reward"]) * mult))
		lbl.text = "%s -> %s  •  %s (%dm)  •  %dc" % [c["from_label"], c["to_label"], c["cargo"], c["dist_m"], rew]
		row.add_child(lbl)
		var ab := Button.new(); ab.text = "Accept"
		ab.pressed.connect(func():
			contracts.start_contract(i, _risk_idx)
			toggle_open()
		)
		row.add_child(ab); _list_box.add_child(row)


func _build_summary_card() -> void:
	var c := CenterContainer.new(); c.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	c.offset_top = 64; c.offset_bottom = 128; c.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(c)
	_summary_card = PanelContainer.new()
	_summary_card.add_theme_stylebox_override("panel", _style_box(Color(0.08, 0.14, 0.09, 0.94), Color(0.32, 0.88, 0.48, 0.88)))
	_summary_card.visible = false; c.add_child(_summary_card)
	_summary_lbl = Label.new(); _summary_lbl.add_theme_font_size_override("font_size", 15); _summary_card.add_child(_summary_lbl)


func _show_summary(s: Dictionary) -> void:
	var b_txt: String = "  (+%d c Survival Bonus!)" % int(s["bonus"]) if int(s["bonus"]) > 0 else ""
	_summary_lbl.text = "DELIVERED to %s [%s]  •  %d/%d crates  •  +%d c%s" % [s["to_label"], s["risk_label"], s["intact"], s["expected"], s["total"], b_txt]
	_summary_card.visible = true; _summary_card.modulate.a = 0.0
	var tw: Tween = create_tween()
	tw.tween_property(_summary_card, "modulate:a", 1.0, 0.22)
	tw.tween_interval(4.2)
	tw.tween_property(_summary_card, "modulate:a", 0.0, 0.35)
	tw.tween_callback(func(): _summary_card.visible = false)
