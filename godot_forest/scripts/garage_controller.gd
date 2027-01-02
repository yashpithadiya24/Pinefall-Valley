extends Control
class_name GarageController

## Warm Toy-Craft Live 3D Showroom Garage: auto_rotate=false, working camera reset (↻),
## non-overlapping HBox price buttons, 1-word names (RANGER/CRAWLER/TITAN), & part zoom.

var save_store: SaveStore = null
var truck: ForestTruck = null
var audio: ForestAudio = null
var showroom: GarageViewport = null

var _panel: PanelContainer = null
var _coins_lbl: Label = null
var _left_box: VBoxContainer = null
var _right_box: VBoxContainer = null
var _stats_box: VBoxContainer = null
var _bottom_box: HBoxContainer = null
var _action_slot: HBoxContainer = null
var _preview_id: String = "trail_pickup"
var _sel_part: String = ""


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_ui()


func bind(p_store: SaveStore, p_truck: ForestTruck, p_audio: ForestAudio) -> void:
	save_store = p_store; truck = p_truck; audio = p_audio
	_preview_id = p_store.active_truck if p_store != null else "trail_pickup"
	_rebuild_all()


func preview_truck(tid: String) -> void:
	if not TruckCatalog.TRUCKS.has(tid): return
	_preview_id = tid; _sel_part = ""
	if audio != null: audio.play_sfx("ui_click", -5.0, 1.02)
	if showroom != null: showroom.reset_view()
	_rebuild_all()


func toggle_open() -> void:
	if audio != null: audio.play_sfx("ui_click", -5.0, 1.0)
	if _panel.visible:
		var tw: Tween = create_tween(); tw.tween_property(_panel, "modulate:a", 0.0, 0.14)
		tw.tween_callback(func(): _panel.visible = false)
	else:
		_preview_id = save_store.active_truck if save_store != null else "trail_pickup"
		_sel_part = ""; showroom.reset_view(true); _rebuild_all()
		_panel.visible = true; _panel.modulate.a = 0.0
		create_tween().tween_property(_panel, "modulate:a", 1.0, 0.18)


func _build_ui() -> void:
	var c := CenterContainer.new(); c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(c)
	_panel = PanelContainer.new(); _panel.custom_minimum_size = Vector2(1010, 560)
	_panel.add_theme_stylebox_override("panel", UiTheme.panel_box(16, 16, 12))
	_panel.visible = false; c.add_child(_panel)

	var rv := VBoxContainer.new(); rv.add_theme_constant_override("separation", 8); _panel.add_child(rv)
	var hdr := HBoxContainer.new(); hdr.add_theme_constant_override("separation", 8); rv.add_child(hdr)
	var t := Label.new(); t.text = "SHOWROOM GARAGE"
	t.add_theme_font_size_override("font_size", 20); t.add_theme_color_override("font_color", UiTheme.TEXT_CREAM)
	t.size_flags_horizontal = Control.SIZE_EXPAND_FILL; hdr.add_child(t)
	var crow := UiTheme.make_coin_row("120", 26, 20, UiTheme.TEXT_CREAM); _coins_lbl = crow.get_child(1) as Label; hdr.add_child(crow)
	var rvb := Button.new(); rvb.custom_minimum_size = Vector2(38, 38); rvb.tooltip_text = "Reset Camera View"
	rvb.icon = UiIcons.get_icon("reset_view"); rvb.expand_icon = true; UiTheme.style_icon_button(rvb, false)
	rvb.pressed.connect(func():
		_sel_part = ""
		if audio != null: audio.play_sfx("ui_click", -5.0, 1.05)
		showroom.reset_view(false)
		_rebuild_all()
	)
	hdr.add_child(rvb)
	var xb := Button.new(); xb.custom_minimum_size = Vector2(38, 38); xb.icon = UiIcons.get_icon("close")
	xb.expand_icon = true; UiTheme.style_icon_button(xb, false); xb.pressed.connect(toggle_open); hdr.add_child(xb)

	var mid := HBoxContainer.new(); mid.size_flags_vertical = Control.SIZE_EXPAND_FILL
	mid.add_theme_constant_override("separation", 12); rv.add_child(mid)
	_left_box = VBoxContainer.new(); _left_box.custom_minimum_size = Vector2(236, 0)
	_left_box.add_theme_constant_override("separation", 7); mid.add_child(_left_box)
	var center_col := VBoxContainer.new(); center_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	center_col.add_theme_constant_override("separation", 6); mid.add_child(center_col)
	showroom = GarageViewport.new(); center_col.add_child(showroom)
	_stats_box = VBoxContainer.new(); _stats_box.add_theme_constant_override("separation", 3); center_col.add_child(_stats_box)
	_action_slot = HBoxContainer.new(); center_col.add_child(_action_slot)
	_right_box = VBoxContainer.new(); _right_box.custom_minimum_size = Vector2(236, 0)
	_right_box.add_theme_constant_override("separation", 7); mid.add_child(_right_box)
	_bottom_box = HBoxContainer.new(); _bottom_box.add_theme_constant_override("separation", 10); rv.add_child(_bottom_box)


func _build_part_card(id: String, title: String, desc: String, icon_nm: String, cost: int, owned: bool, eq: bool, is_acc: bool) -> PanelContainer:
	var card := PanelContainer.new(); card.add_theme_stylebox_override("panel", UiTheme.card_box(_sel_part == id, false, 11))
	var v := VBoxContainer.new(); v.add_theme_constant_override("separation", 5); card.add_child(v)
	var top := HBoxContainer.new(); top.add_theme_constant_override("separation", 7); v.add_child(top)
	var ic := TextureRect.new(); ic.texture = UiIcons.get_icon(icon_nm); ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED; ic.custom_minimum_size = Vector2(28, 28); top.add_child(ic)
	var tv := VBoxContainer.new(); tv.size_flags_horizontal = Control.SIZE_EXPAND_FILL; top.add_child(tv)
	var nl := Label.new(); nl.text = title; nl.add_theme_font_size_override("font_size", 13)
	nl.add_theme_color_override("font_color", UiTheme.TEXT_CREAM); tv.add_child(nl)
	if desc != "":
		var dl := Label.new(); dl.text = desc; dl.add_theme_font_size_override("font_size", 10)
		dl.add_theme_color_override("font_color", UiTheme.TEXT_SAGE); tv.add_child(dl)

	if owned:
		var bt := Button.new(); bt.custom_minimum_size = Vector2(0, 32)
		bt.text = ("ON" if eq else "OFF") if is_acc else "OWNED"
		bt.disabled = not is_acc
		UiTheme.style_cta_button(bt, UiTheme.CTA_SAGE if (eq or not is_acc) else UiTheme.CARD_HOVER, UiTheme.CTA_SAGE.lightened(0.1), UiTheme.TEXT_LIGHT if (eq or not is_acc) else UiTheme.TEXT_CREAM)
		bt.pressed.connect(func():
			_sel_part = id
			showroom.zoom_to_part(id)
			if is_acc:
				_toggle_or_buy_acc(id)
		)
		v.add_child(bt)
	else:
		var pb: Button = UiTheme.make_price_button("", cost, save_store.coins < cost, func():
			_sel_part = id; showroom.zoom_to_part(id)
			if is_acc: _toggle_or_buy_acc(id)
			else: _buy_upgrade(id)
		)
		v.add_child(pb)

	card.gui_input.connect(func(ev: InputEvent):
		if ev is InputEventMouseButton and (ev as InputEventMouseButton).pressed and (ev as InputEventMouseButton).button_index == MOUSE_BUTTON_LEFT:
			_sel_part = id; showroom.zoom_to_part(id); _rebuild_all()
	)
	return card


func _rebuild_all() -> void:
	if save_store == null: return
	_coins_lbl.text = "%d" % save_store.coins
	showroom.show_truck(_preview_id, save_store)
	for box in [_left_box, _right_box, _stats_box, _action_slot, _bottom_box]:
		for ch in box.get_children(): ch.queue_free()

	var lh := Label.new(); lh.text = "UPGRADES"; lh.add_theme_color_override("font_color", UiTheme.TEXT_SAGE); _left_box.add_child(lh)
	for uid in TruckCatalog.UPGRADES.keys():
		var u: Dictionary = TruckCatalog.UPGRADES[uid]
		_left_box.add_child(_build_part_card(uid, u["name"], u["desc"], u["icon"], int(u["cost"]), save_store.has_upgrade(uid), true, false))

	var rh := Label.new(); rh.text = "ACCESSORIES"; rh.add_theme_color_override("font_color", UiTheme.TEXT_SAGE); _right_box.add_child(rh)
	for aid in TruckCatalog.ACCESSORIES.keys():
		var a: Dictionary = TruckCatalog.ACCESSORIES[aid]
		_right_box.add_child(_build_part_card(aid, a["name"], "", a["icon"], int(a["cost"]), save_store.is_acc_owned(aid), save_store.is_acc_equipped(aid), true))

	var ph := Label.new(); ph.text = "PAINT"; ph.add_theme_color_override("font_color", UiTheme.TEXT_SAGE); _right_box.add_child(ph)
	var prow := HBoxContainer.new(); prow.add_theme_constant_override("separation", 8); _right_box.add_child(prow)
	for i in range(TruckCatalog.PAINTS.size()):
		var sw := Button.new(); sw.custom_minimum_size = Vector2(36, 36); sw.tooltip_text = TruckCatalog.PAINTS[i]["name"]
		var sb := StyleBoxFlat.new(); sb.bg_color = TruckCatalog.PAINTS[i]["color"]; sb.set_corner_radius_all(18)
		sb.border_color = UiTheme.CARD_SEL_BORDER if save_store.paint_idx == i else Color(0.2, 0.16, 0.12, 0.35)
		sb.set_border_width_all(3 if save_store.paint_idx == i else 1)
		sw.add_theme_stylebox_override("normal", sb); sw.add_theme_stylebox_override("hover", sb); sw.add_theme_stylebox_override("pressed", sb)
		sw.pressed.connect(func(): save_store.paint_idx = i; _apply_and_save()); prow.add_child(sw)

	var sp: Dictionary = TruckCatalog.TRUCKS[_preview_id]; var stats: Dictionary = sp["stats"]
	for sk in [["TRACTION", stats["traction"]], ["TORQUE", stats["torque"]], ["CARGO", stats["cargo"]]]:
		var sr := HBoxContainer.new(); sr.add_theme_constant_override("separation", 8)
		var sl := Label.new(); sl.text = sk[0]; sl.custom_minimum_size = Vector2(74, 0); sl.add_theme_font_size_override("font_size", 11)
		sl.add_theme_color_override("font_color", UiTheme.TEXT_SAGE); sr.add_child(sl)
		var bar := ProgressBar.new(); bar.max_value = 100.0; bar.value = float(sk[1]); bar.show_percentage = false
		bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL; bar.custom_minimum_size = Vector2(0, 8)
		var fill := StyleBoxFlat.new(); fill.bg_color = UiTheme.CTA_SAGE; fill.set_corner_radius_all(4)
		var bg := StyleBoxFlat.new(); bg.bg_color = Color(0.82, 0.77, 0.66); bg.set_corner_radius_all(4)
		bar.add_theme_stylebox_override("fill", fill); bar.add_theme_stylebox_override("background", bg); sr.add_child(bar); _stats_box.add_child(sr)

	var p_owned: bool = save_store.has_truck(_preview_id); var p_active: bool = (save_store.active_truck == _preview_id)
	var stage_btn: Button
	if p_owned:
		stage_btn = Button.new(); stage_btn.custom_minimum_size = Vector2(0, 40)
		stage_btn.text = "ACTIVE" if p_active else "EQUIP " + str(sp["name"])
		stage_btn.disabled = p_active
		UiTheme.style_cta_button(stage_btn, UiTheme.CTA_SAGE, UiTheme.CTA_SAGE.lightened(0.1), UiTheme.TEXT_LIGHT)
		stage_btn.pressed.connect(_on_stage_cta)
	else:
		stage_btn = UiTheme.make_price_button("UNLOCK " + str(sp["name"]), int(sp["cost"]), save_store.coins < int(sp["cost"]), _on_stage_cta)
		stage_btn.custom_minimum_size = Vector2(0, 40)
	stage_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL; _action_slot.add_child(stage_btn)

	for tid in TruckCatalog.TRUCK_ORDER:
		var t_sp: Dictionary = TruckCatalog.TRUCKS[tid]; var owned: bool = save_store.has_truck(tid)
		var card := PanelContainer.new(); card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		card.add_theme_stylebox_override("panel", UiTheme.card_box(_preview_id == tid, false, 12))
		var h := HBoxContainer.new(); h.alignment = BoxContainer.ALIGNMENT_CENTER; h.add_theme_constant_override("separation", 8); card.add_child(h)
		if not owned:
			var lk := TextureRect.new(); lk.texture = UiIcons.get_icon("lock"); lk.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
			lk.custom_minimum_size = Vector2(18, 18); lk.mouse_filter = Control.MOUSE_FILTER_IGNORE; h.add_child(lk)
		var nm := Label.new(); nm.text = str(t_sp["name"]); nm.add_theme_font_size_override("font_size", 16)
		nm.add_theme_color_override("font_color", UiTheme.TEXT_CREAM); h.add_child(nm)
		h.add_child(UiTheme.make_coin_row("%d" % int(t_sp["cost"]), 18, 13, UiTheme.TEXT_GOLD) if not owned else _badge("ACTIVE" if save_store.active_truck == tid else "OWNED"))
		card.gui_input.connect(func(ev: InputEvent):
			if ev is InputEventMouseButton and (ev as InputEventMouseButton).pressed and (ev as InputEventMouseButton).button_index == MOUSE_BUTTON_LEFT:
				preview_truck(tid)
		)
		_bottom_box.add_child(card)


func _badge(txt: String) -> Label:
	var l := Label.new(); l.text = txt; l.add_theme_font_size_override("font_size", 11)
	l.add_theme_color_override("font_color", UiTheme.CTA_SAGE if txt == "ACTIVE" else UiTheme.TEXT_SAGE)
	return l


func _on_stage_cta() -> void:
	if not save_store.has_truck(_preview_id):
		var cost: int = int(TruckCatalog.TRUCKS[_preview_id]["cost"])
		if save_store.coins < cost: return
		save_store.coins -= cost; save_store.unlocked_trucks.append(_preview_id)
	save_store.active_truck = _preview_id; _apply_and_save()


func _apply_and_save() -> void:
	save_store.save_to()
	if truck != null: truck.apply_vehicle_spec(save_store.active_truck, save_store, maxi(2, truck.crates.size()))
	if audio != null: audio.play_sfx("ui_click", -4.0, 1.08)
	_rebuild_all()


func _buy_upgrade(uid: String) -> void:
	var cost: int = int(TruckCatalog.UPGRADES[uid]["cost"])
	if save_store.has_upgrade(uid) or save_store.coins < cost: return
	save_store.coins -= cost; save_store.upgrades[uid] = true; _apply_and_save()


func _toggle_or_buy_acc(aid: String) -> void:
	if not save_store.is_acc_owned(aid):
		var cost: int = int(TruckCatalog.ACCESSORIES[aid]["cost"])
		if save_store.coins < cost: return
		save_store.coins -= cost; save_store.owned_accessories[aid] = true; save_store.equipped_accessories[aid] = true
	else:
		save_store.equipped_accessories[aid] = not save_store.is_acc_equipped(aid)
	_apply_and_save()
