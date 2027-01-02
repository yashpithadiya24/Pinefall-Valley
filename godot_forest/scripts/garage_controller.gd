extends Control
class_name GarageController

## Racing-Game Live 3D Showroom Garage: spinning 3D preview SubViewport, Bottom Rail
## (3 trucks lock/unlock/select), Left Rail (Upgrades), Right Rail (Accessories & 5 paints).

var save_store: SaveStore = null
var truck: ForestTruck = null
var audio: ForestAudio = null

var _panel: PanelContainer = null
var _coins_lbl: Label = null
var _preview_pivot: Node3D = null
var _preview_acc: Array[Node3D] = []
var _left_box: VBoxContainer = null
var _right_box: VBoxContainer = null
var _bottom_box: HBoxContainer = null
var _preview_id: String = "trail_pickup"


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_ui()


func bind(p_store: SaveStore, p_truck: ForestTruck, p_audio: ForestAudio) -> void:
	save_store = p_store; truck = p_truck; audio = p_audio
	_preview_id = p_store.active_truck if p_store != null else "trail_pickup"
	_rebuild_all()


func toggle_open() -> void:
	if audio != null: audio.play_sfx("ui_click", -5.0, 1.0)
	if _panel.visible:
		var tw: Tween = create_tween(); tw.tween_property(_panel, "modulate:a", 0.0, 0.14)
		tw.tween_callback(func(): _panel.visible = false)
	else:
		_preview_id = save_store.active_truck if save_store != null else "trail_pickup"
		_rebuild_all()
		_panel.visible = true; _panel.modulate.a = 0.0
		create_tween().tween_property(_panel, "modulate:a", 1.0, 0.18)


func _process(delta: float) -> void:
	if _panel != null and _panel.visible and _preview_pivot != null:
		_preview_pivot.rotation.y += delta * 0.55


func _build_ui() -> void:
	var c := CenterContainer.new(); c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE; add_child(c)
	_panel = PanelContainer.new(); _panel.custom_minimum_size = Vector2(920, 490)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.06, 0.09, 0.08, 0.96); sb.border_color = Color(0.42, 0.56, 0.42, 0.85)
	sb.set_border_width_all(1); sb.set_corner_radius_all(14)
	sb.content_margin_left = 14; sb.content_margin_right = 14; sb.content_margin_top = 10; sb.content_margin_bottom = 12
	_panel.add_theme_stylebox_override("panel", sb); _panel.visible = false; c.add_child(_panel)

	var root_v := VBoxContainer.new(); root_v.add_theme_constant_override("separation", 8); _panel.add_child(root_v)
	var hdr := HBoxContainer.new(); root_v.add_child(hdr)
	var t := Label.new(); t.text = "SHOWROOM GARAGE"; t.add_theme_font_size_override("font_size", 18)
	t.size_flags_horizontal = Control.SIZE_EXPAND_FILL; hdr.add_child(t)
	_coins_lbl = Label.new(); _coins_lbl.text = "120 c"; _coins_lbl.add_theme_font_size_override("font_size", 16); hdr.add_child(_coins_lbl)
	var xb := Button.new(); xb.text = "X"; xb.pressed.connect(toggle_open); hdr.add_child(xb)

	var mid := HBoxContainer.new(); mid.size_flags_vertical = Control.SIZE_EXPAND_FILL
	mid.add_theme_constant_override("separation", 10); root_v.add_child(mid)
	_left_box = VBoxContainer.new(); _left_box.custom_minimum_size = Vector2(215, 0)
	_left_box.add_theme_constant_override("separation", 6); mid.add_child(_left_box)
	mid.add_child(_build_showroom_viewport())
	_right_box = VBoxContainer.new(); _right_box.custom_minimum_size = Vector2(215, 0)
	_right_box.add_theme_constant_override("separation", 6); mid.add_child(_right_box)

	_bottom_box = HBoxContainer.new(); _bottom_box.add_theme_constant_override("separation", 10)
	root_v.add_child(_bottom_box)


func _build_showroom_viewport() -> SubViewportContainer:
	var svc := SubViewportContainer.new(); svc.stretch = true
	svc.size_flags_horizontal = Control.SIZE_EXPAND_FILL; svc.custom_minimum_size = Vector2(460, 310)
	var vp := SubViewport.new(); vp.own_world_3d = true; vp.size = Vector2i(460, 310)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	svc.add_child(vp)

	var env := Environment.new(); env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.08, 0.12, 0.11); env.ambient_light_color = Color(0.55, 0.65, 0.62)
	env.ambient_light_energy = 0.9
	var we := WorldEnvironment.new(); we.environment = env; vp.add_child(we)

	var sun := DirectionalLight3D.new(); sun.rotation_degrees = Vector3(-38, 35, 0); sun.light_energy = 1.45; vp.add_child(sun)
	var ped := MeshInstance3D.new(); var cyl := CylinderMesh.new()
	cyl.top_radius = 3.2; cyl.bottom_radius = 3.4; cyl.height = 0.25
	ped.mesh = cyl; ped.position = Vector3(0.0, -0.14, 0.0)
	var pm := StandardMaterial3D.new(); pm.albedo_color = Color(0.14, 0.17, 0.16); pm.roughness = 0.55
	ped.material_override = pm; vp.add_child(ped)

	_preview_pivot = Node3D.new(); vp.add_child(_preview_pivot)
	var cam := Camera3D.new(); cam.look_at_from_position(Vector3(4.6, 2.2, 5.2), Vector3(0.0, 0.85, 0.0), Vector3.UP)
	vp.add_child(cam)
	return svc


func _refresh_preview_model() -> void:
	if _preview_pivot == null or save_store == null: return
	for ch in _preview_pivot.get_children(): ch.queue_free()
	_preview_acc.clear()
	var spec: Dictionary = TruckCatalog.TRUCKS[_preview_id]
	var sc: PackedScene = load(spec["glb"])
	if sc == null: return
	var vis: Node3D = sc.instantiate(); vis.scale = Vector3.ONE * float(spec["scale"])
	_preview_pivot.add_child(vis)
	if save_store.paint_idx != 0:
		TruckCargo.apply_paint(vis, spec["paint_nodes"], save_store.get_paint_color())
	TruckCargo.mount_accessories(_preview_pivot, spec, save_store, _preview_acc)


func _rebuild_all() -> void:
	if save_store == null: return
	_coins_lbl.text = "%d c" % save_store.coins
	_refresh_preview_model()
	for box in [_left_box, _right_box, _bottom_box]:
		for ch in box.get_children(): ch.queue_free()

	var l_hdr := Label.new(); l_hdr.text = "UPGRADES"; _left_box.add_child(l_hdr)
	for uid in TruckCatalog.UPGRADES.keys():
		var u: Dictionary = TruckCatalog.UPGRADES[uid]
		var owned: bool = save_store.has_upgrade(uid)
		var b := Button.new()
		b.text = "%s\n%s" % [u["name"], "OWNED" if owned else ("%d c • %s" % [u["cost"], u["desc"]])]
		b.disabled = owned or save_store.coins < int(u["cost"])
		b.pressed.connect(_buy_upgrade.bind(uid))
		_left_box.add_child(b)

	var r_hdr := Label.new(); r_hdr.text = "ACCESSORIES"; _right_box.add_child(r_hdr)
	for aid in TruckCatalog.ACCESSORIES.keys():
		var a: Dictionary = TruckCatalog.ACCESSORIES[aid]
		var owned: bool = save_store.is_acc_owned(aid); var eq: bool = save_store.is_acc_equipped(aid)
		var b := Button.new()
		b.text = "%s (%s)" % [a["name"], ("ON" if eq else "OFF") if owned else "%d c" % a["cost"]]
		b.disabled = (not owned and save_store.coins < int(a["cost"]))
		b.pressed.connect(_toggle_or_buy_acc.bind(aid))
		_right_box.add_child(b)

	var p_hdr := Label.new(); p_hdr.text = "PAINT"; _right_box.add_child(p_hdr)
	var prow := HBoxContainer.new(); _right_box.add_child(prow)
	for i in range(TruckCatalog.PAINTS.size()):
		var sw := Button.new(); sw.text = TruckCatalog.PAINTS[i]["name"].substr(0, 1)
		sw.modulate = TruckCatalog.PAINTS[i]["color"]; sw.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		sw.pressed.connect(_set_paint.bind(i)); prow.add_child(sw)

	for tid in TruckCatalog.TRUCK_ORDER:
		var sp: Dictionary = TruckCatalog.TRUCKS[tid]; var owned: bool = save_store.has_truck(tid)
		var active: bool = (save_store.active_truck == tid)
		var b := Button.new(); b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.text = "%s\n%s" % [sp["name"], "ACTIVE" if active else ("SELECT" if owned else "UNLOCK %d c" % sp["cost"])]
		b.disabled = (not owned and save_store.coins < int(sp["cost"]))
		b.pressed.connect(_select_or_buy_truck.bind(tid)); _bottom_box.add_child(b)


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


func _set_paint(idx: int) -> void:
	save_store.paint_idx = idx; _apply_and_save()


func _select_or_buy_truck(tid: String) -> void:
	if not save_store.has_truck(tid):
		var cost: int = int(TruckCatalog.TRUCKS[tid]["cost"])
		if save_store.coins < cost: return
		save_store.coins -= cost; save_store.unlocked_trucks.append(tid)
	save_store.active_truck = tid; _preview_id = tid; _apply_and_save()
