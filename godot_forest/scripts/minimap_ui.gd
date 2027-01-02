extends Control
class_name MinimapUi

## Zoomed-in rounded-square (188x188 px) Toy-Craft parchment-and-sage GPS minimap:
## ~95 m local follow radius, real winding roads, creek/bridges, bright GPS route,
## N compass badge, clamped edge-arrow to destination & clean 1-line GPS pill.

var terrain: ForestTerrain = null
var truck: ForestTruck = null
var cam: TruckCamera = null
var contracts: ContractManager = null

const MAP_SZ: float = 188.0
const VIEW_RADIUS_M: float = 95.0
var _pulse: float = 0.0
var _gps_lbl: Label = null


func _ready() -> void:
	custom_minimum_size = Vector2(MAP_SZ, MAP_SZ + 28.0)
	size = Vector2(MAP_SZ, MAP_SZ + 28.0)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	clip_contents = false

	var pill := PanelContainer.new()
	pill.add_theme_stylebox_override("panel", UiTheme.panel_box(10, 10, 3))
	pill.position = Vector2(0.0, MAP_SZ + 4.0)
	pill.custom_minimum_size = Vector2(MAP_SZ, 24.0)
	pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(pill)
	_gps_lbl = Label.new()
	_gps_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_gps_lbl.add_theme_font_size_override("font_size", 11)
	_gps_lbl.add_theme_color_override("font_color", UiTheme.TEXT_CREAM)
	_gps_lbl.text = "FREE ROAM"
	pill.add_child(_gps_lbl)


func _process(delta: float) -> void:
	_pulse += delta * 4.0
	if contracts != null and truck != null and not contracts.active_contract.is_empty():
		var dest_id: String = str(contracts.active_contract["to_id"])
		var dest_cp: Dictionary = terrain.path.get_checkpost(dest_id)
		var d_m: int = int(round(truck.global_position.distance_to(dest_cp["pos"])))
		_gps_lbl.text = "→ %s • %d m" % [str(dest_cp["label"]), d_m]
	elif _gps_lbl != null:
		_gps_lbl.text = "FREE ROAM"
	queue_redraw()


func _to_map(wx: float, wz: float, cw: Vector2) -> Vector2:
	var rel := Vector2(wx, wz) - cw
	var scale_f: float = (MAP_SZ * 0.5) / VIEW_RADIUS_M
	return Vector2(MAP_SZ * 0.5, MAP_SZ * 0.5) + rel * scale_f


func _clamp_to_box(p: Vector2, pad: float) -> Vector2:
	return Vector2(clampf(p.x, pad, MAP_SZ - pad), clampf(p.y, pad, MAP_SZ - pad))


func _draw() -> void:
	if terrain == null or truck == null: return
	# Soft rounded parchment-and-sage wilderness map (north-up for instant readability)
	var bg_rect := Rect2(Vector2.ZERO, Vector2(MAP_SZ, MAP_SZ))
	draw_rect(bg_rect.grow(2), UiTheme.PANEL_BORDER, false, 3.0)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.84, 0.87, 0.77, 0.96); sb.border_color = UiTheme.PANEL_BORDER
	sb.set_border_width_all(3); sb.set_corner_radius_all(16)
	sb.shadow_color = Color(0.16, 0.12, 0.07, 0.28); sb.shadow_size = 8
	draw_style_box(sb, bg_rect)

	var cw := Vector2(truck.global_position.x, truck.global_position.z)
	var inside_rect := Rect2(Vector2(6, 6), Vector2(MAP_SZ - 12, MAP_SZ - 12))

	# Thick tan dirt roads (only drawing segments within zoomed viewport)
	for rt in terrain.path.routes:
		var rpts: PackedVector3Array = rt["pts"]
		var seg_line := PackedVector2Array()
		for i in range(0, rpts.size(), 3):
			var mp: Vector2 = _to_map(rpts[i].x, rpts[i].z, cw)
			if inside_rect.has_point(mp):
				seg_line.append(mp)
			else:
				if seg_line.size() >= 2: draw_polyline(seg_line, Color(0.67, 0.56, 0.41), 6.0, true)
				seg_line.clear()
		if seg_line.size() >= 2: draw_polyline(seg_line, Color(0.67, 0.56, 0.41), 6.0, true)

	# Creek & bridge ticks
	var ck: Vector2 = _to_map(terrain.path.creek_pos.x, terrain.path.creek_pos.z, cw)
	if inside_rect.has_point(ck): draw_circle(ck, 6.0, Color(0.32, 0.62, 0.74))
	for bp in [terrain.path.bridge_pos, terrain.path.bridge2_pos]:
		var bm := _to_map(bp.x, bp.z, cw)
		if inside_rect.has_point(bm): draw_rect(Rect2(bm - Vector2(5, 3), Vector2(10, 6)), Color(0.50, 0.34, 0.19))

	# Active GPS road-following route (bright vibrant amber-teal)
	var dest_id: String = ""
	if contracts != null and not contracts.active_contract.is_empty():
		dest_id = str(contracts.active_contract["to_id"])
		var route: PackedVector2Array = contracts.get_active_route()
		var gline := PackedVector2Array()
		for wp in route:
			var mp: Vector2 = _to_map(wp.x, wp.y, cw)
			if inside_rect.has_point(mp): gline.append(mp)
			else:
				if gline.size() >= 2:
					draw_polyline(gline, Color(0.95, 0.68, 0.18, 0.55), 7.5, true)
					draw_polyline(gline, Color(0.14, 0.68, 0.62, 0.98), 3.6, true)
				gline.clear()
		if gline.size() >= 2:
			draw_polyline(gline, Color(0.95, 0.68, 0.18, 0.55), 7.5, true)
			draw_polyline(gline, Color(0.14, 0.68, 0.62, 0.98), 3.6, true)

	# Nearby checkpost dots (labels ONLY when inside view) + clamped edge-arrow to destination
	var font: Font = ThemeDB.fallback_font
	for cp in terrain.path.checkposts:
		var cid: String = str(cp["id"]); var pp: Vector3 = cp["pos"]
		var mp: Vector2 = _to_map(pp.x, pp.z, cw)
		if cid == dest_id:
			if inside_rect.has_point(mp):
				draw_arc(mp, 8.0 + sin(_pulse) * 3.0, 0.0, TAU, 20, Color(0.18, 0.66, 0.40), 2.4)
				draw_circle(mp, 5.2, Color(0.18, 0.66, 0.40))
			else:
				var edge_p: Vector2 = _clamp_to_box(mp, 13.0)
				var dir: Vector2 = (mp - Vector2(MAP_SZ * 0.5, MAP_SZ * 0.5)).normalized()
				var side := Vector2(-dir.y, dir.x)
				draw_colored_polygon(PackedVector2Array([edge_p + dir * 7.0, edge_p - dir * 5.0 + side * 5.5, edge_p - dir * 5.0 - side * 5.5]), Color(0.18, 0.66, 0.40))
		elif inside_rect.has_point(mp):
			draw_circle(mp, 4.2, UiTheme.CTA_BG)
			if font != null:
				draw_string(font, mp + Vector2(-28.0, -7.0), str(cp["label"]), HORIZONTAL_ALIGNMENT_CENTER, 56, 8, UiTheme.TEXT_CREAM)

	# N compass badge
	if font != null:
		draw_circle(Vector2(MAP_SZ - 18, 18), 10.0, UiTheme.PANEL_BG)
		draw_string(font, Vector2(MAP_SZ - 26, 22), "N", HORIZONTAL_ALIGNMENT_CENTER, 16, 10, Color("#c35346"))

	# Center directional player chevron matching exact truck heading
	var fwd: Vector3 = truck.global_transform.basis.z
	var h2 := Vector2(fwd.x, fwd.z).normalized()
	var s2 := Vector2(-h2.y, h2.x)
	var pc := Vector2(MAP_SZ * 0.5, MAP_SZ * 0.5)
	draw_colored_polygon(PackedVector2Array([pc + h2 * 10.0, pc - h2 * 6.5 + s2 * 7.0, pc - h2 * 3.0, pc - h2 * 6.5 - s2 * 7.0]), UiTheme.TEXT_CREAM)
	draw_colored_polygon(PackedVector2Array([pc + h2 * 7.0, pc - h2 * 4.5 + s2 * 4.5, pc - h2 * 2.0, pc - h2 * 4.5 - s2 * 4.5]), Color("#e26835"))
