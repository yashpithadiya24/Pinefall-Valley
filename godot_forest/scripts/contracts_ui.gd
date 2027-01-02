extends Control
class_name ContractsUi

## Redesigned 2-Column Wilderness Dispatch Sheet: risk tabs (Emerald/Amber/Crimson),
## selectable contract cards (big coin icon + +35% survival bonus preview), live route map,
## bold START DELIVERY CTA, and Delivery Summary banner.

var contracts: ContractManager = null
var audio: ForestAudio = null

var _panel: PanelContainer = null
var _list_box: VBoxContainer = null
var _risk_btns: Array[Button] = []
var _map_view: ContractsMapView = null
var _start_btn: Button = null
var _start_coin_lbl: Label = null
var _summary_card: PanelContainer = null
var _summary_lbl: Label = null
var _risk_idx: int = 0
var _sel_idx: int = 0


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


func select_contract(idx: int) -> void:
	if contracts == null or idx < 0 or idx >= contracts.available.size(): return
	_sel_idx = idx
	if audio != null: audio.play_sfx("ui_click", -5.0, 1.04)
	_rebuild_list()


func get_selected_payout_total() -> int:
	if contracts == null or _sel_idx >= contracts.available.size(): return 0
	var c: Dictionary = contracts.available[_sel_idx]
	var base_p: int = int(round(float(c["base_reward"]) * float(ContractManager.RISK_TIERS[_risk_idx]["mult"])))
	return base_p + int(round(float(base_p) * 0.35))


func toggle_open() -> void:
	if audio != null: audio.play_sfx("ui_click", -5.0, 1.0)
	if _panel.visible:
		var tw: Tween = create_tween().set_parallel(true)
		tw.tween_property(_panel, "modulate:a", 0.0, 0.14)
		tw.tween_property(_panel, "scale", Vector2(0.96, 0.96), 0.14)
		tw.chain().tween_callback(func(): _panel.visible = false)
	else:
		_sel_idx = 0; _rebuild_list()
		_panel.visible = true; _panel.modulate.a = 0.0; _panel.scale = Vector2(0.96, 0.96)
		var tw: Tween = create_tween().set_parallel(true)
		tw.tween_property(_panel, "modulate:a", 1.0, 0.18)
		tw.tween_property(_panel, "scale", Vector2.ONE, 0.18)


func _build_panel() -> void:
	var c := CenterContainer.new(); c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(c)
	_panel = PanelContainer.new(); _panel.custom_minimum_size = Vector2(920, 490)
	_panel.add_theme_stylebox_override("panel", UiTheme.panel_box(16, 18, 14))
	_panel.visible = false; _panel.pivot_offset = Vector2(460, 245); c.add_child(_panel)

	var rv := VBoxContainer.new(); rv.add_theme_constant_override("separation", 10); _panel.add_child(rv)
	var hdr := HBoxContainer.new(); rv.add_child(hdr)
	var title := Label.new(); title.text = "WILDERNESS DISPATCH"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.add_theme_font_size_override("font_size", 20)
	title.add_theme_color_override("font_color", UiTheme.TEXT_CREAM); hdr.add_child(title)
	var xb := Button.new(); xb.custom_minimum_size = Vector2(36, 36); xb.icon = UiIcons.get_icon("close")
	xb.expand_icon = true; UiTheme.style_icon_button(xb, false); xb.pressed.connect(toggle_open); hdr.add_child(xb)

	var cols := HBoxContainer.new(); cols.size_flags_vertical = Control.SIZE_EXPAND_FILL
	cols.add_theme_constant_override("separation", 16); rv.add_child(cols)

	# Left Column: Risk Tabs + Contract Cards
	var left := VBoxContainer.new(); left.custom_minimum_size = Vector2(470, 0)
	left.add_theme_constant_override("separation", 8); cols.add_child(left)
	var rrow := HBoxContainer.new(); rrow.add_theme_constant_override("separation", 6); left.add_child(rrow)
	var tab_cols: Array[Color] = [UiTheme.RISK_SAFE, UiTheme.RISK_STACK, UiTheme.RISK_DARE]
	for i in range(ContractManager.RISK_TIERS.size()):
		var t: Dictionary = ContractManager.RISK_TIERS[i]
		var rb := Button.new(); rb.text = "%s (%dc)" % [t["label"], t["crates"]]
		rb.size_flags_horizontal = Control.SIZE_EXPAND_FILL; rb.toggle_mode = true
		rb.button_pressed = (i == 0); rb.pressed.connect(_select_risk.bind(i))
		rb.set_meta("accent", tab_cols[i])
		rrow.add_child(rb); _risk_btns.append(rb)
	var scroll := ScrollContainer.new(); scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED; left.add_child(scroll)
	_list_box = VBoxContainer.new(); _list_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_list_box.add_theme_constant_override("separation", 8); scroll.add_child(_list_box)

	# Right Column: Live Interactive Route Map + Big START DELIVERY CTA
	var right := VBoxContainer.new(); right.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right.add_theme_constant_override("separation", 10); cols.add_child(right)
	_map_view = ContractsMapView.new(); _map_view.size_flags_vertical = Control.SIZE_EXPAND_FILL; right.add_child(_map_view)
	_start_btn = Button.new(); _start_btn.custom_minimum_size = Vector2(0, 48)
	_start_btn.text = "START DELIVERY"
	_start_btn.add_theme_font_size_override("font_size", 16)
	UiTheme.style_cta_button(_start_btn)
	_start_btn.pressed.connect(func():
		if contracts != null and contracts.start_contract(_sel_idx, _risk_idx): toggle_open()
	)
	var cta_row := HBoxContainer.new(); cta_row.add_theme_constant_override("separation", 10); right.add_child(cta_row)
	_start_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL; cta_row.add_child(_start_btn)
	var payout_pill := PanelContainer.new(); payout_pill.add_theme_stylebox_override("panel", UiTheme.card_box(true, false, 11))
	cta_row.add_child(payout_pill)
	var cr := UiTheme.make_coin_row("0", 24, 18); _start_coin_lbl = cr.get_child(1) as Label
	payout_pill.add_child(cr)


func _select_risk(idx: int) -> void:
	_risk_idx = idx
	if audio != null: audio.play_sfx("ui_click", -5.0, 1.08)
	_rebuild_list()


func _style_risk_tabs() -> void:
	for i in range(_risk_btns.size()):
		var b: Button = _risk_btns[i]; var acc: Color = b.get_meta("accent")
		var active: bool = (i == _risk_idx)
		UiTheme.style_cta_button(b, acc if active else UiTheme.CARD_BG, acc.lightened(0.08), UiTheme.TEXT_LIGHT if active else UiTheme.TEXT_CREAM)


func _rebuild_list() -> void:
	if _list_box == null or contracts == null: return
	_style_risk_tabs()
	for ch in _list_box.get_children(): ch.queue_free()
	var mult: float = float(ContractManager.RISK_TIERS[_risk_idx]["mult"])
	_sel_idx = clampi(_sel_idx, 0, maxi(0, contracts.available.size() - 1))

	for i in range(contracts.available.size()):
		var cd: Dictionary = contracts.available[i]; var sel: bool = (i == _sel_idx)
		var base_p: int = int(round(float(cd["base_reward"]) * mult))
		var tot_p: int = base_p + int(round(float(base_p) * 0.35))
		var card := PanelContainer.new(); card.add_theme_stylebox_override("panel", UiTheme.card_box(sel, false, 12))
		var hb := HBoxContainer.new(); hb.add_theme_constant_override("separation", 10); card.add_child(hb)

		var info := VBoxContainer.new(); info.size_flags_horizontal = Control.SIZE_EXPAND_FILL; hb.add_child(info)
		var dst := Label.new(); dst.text = str(cd["to_label"])
		dst.add_theme_font_size_override("font_size", 16); dst.add_theme_color_override("font_color", UiTheme.TEXT_CREAM)
		info.add_child(dst)
		var sub := Label.new(); sub.text = "%s  •  %dm  •  incl. +35%% bonus" % [cd["cargo"], cd["dist_m"]]
		sub.add_theme_font_size_override("font_size", 11); sub.add_theme_color_override("font_color", UiTheme.TEXT_SAGE)
		info.add_child(sub)

		hb.add_child(UiTheme.make_coin_row("%d" % tot_p, 26, 20))
		card.gui_input.connect(func(ev: InputEvent):
			if ev is InputEventMouseButton and (ev as InputEventMouseButton).pressed and (ev as InputEventMouseButton).button_index == MOUSE_BUTTON_LEFT:
				select_contract(i)
		)
		_list_box.add_child(card)

	if not contracts.available.is_empty():
		var sc: Dictionary = contracts.available[_sel_idx]
		_map_view.set_route(contracts.terrain, sc["from_id"], sc["to_id"])
		_start_coin_lbl.text = "%d" % get_selected_payout_total()


func _build_summary_card() -> void:
	var c := CenterContainer.new(); c.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	c.offset_top = 66; c.offset_bottom = 128; c.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(c)
	_summary_card = PanelContainer.new(); _summary_card.add_theme_stylebox_override("panel", UiTheme.panel_box(14, 18, 10))
	_summary_card.visible = false; c.add_child(_summary_card)
	_summary_lbl = Label.new(); _summary_lbl.add_theme_font_size_override("font_size", 15)
	_summary_lbl.add_theme_color_override("font_color", UiTheme.TEXT_GOLD); _summary_card.add_child(_summary_lbl)


func _show_summary(s: Dictionary) -> void:
	var b_txt: String = "  (+%d Survival Bonus!)" % int(s["bonus"]) if int(s["bonus"]) > 0 else ""
	_summary_lbl.text = "DELIVERED -> %s [%s]  •  %d/%d crates  •  +%d c%s" % [s["to_label"], s["risk_label"], s["intact"], s["expected"], s["total"], b_txt]
	_summary_card.visible = true; _summary_card.modulate.a = 0.0
	var tw: Tween = create_tween()
	tw.tween_property(_summary_card, "modulate:a", 1.0, 0.22); tw.tween_interval(4.2)
	tw.tween_property(_summary_card, "modulate:a", 0.0, 0.35); tw.tween_callback(func(): _summary_card.visible = false)
