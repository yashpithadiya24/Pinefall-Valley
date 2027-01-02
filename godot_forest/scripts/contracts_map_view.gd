extends Control
class_name ContractsMapView

## Warm Toy-Craft forest valley route preview map showing REAL winding roads
## computed via TrailRouter Dijkstra pathfinding (never straight diagonal lines!).

var terrain: ForestTerrain = null
var from_id: String = "basecamp"
var to_id: String = "river_stn"
var _pulse: float = 0.0


func _ready() -> void:
	custom_minimum_size = Vector2(360, 290)
	clip_contents = true


func set_route(p_terrain: ForestTerrain, p_from: String, p_to: String) -> void:
	terrain = p_terrain; from_id = p_from; to_id = p_to
	queue_redraw()


func _process(delta: float) -> void:
	if visible:
		_pulse += delta * 3.8
		queue_redraw()


func _world_to_map(wx: float, wz: float) -> Vector2:
	var pad: float = 28.0
	var inner_w: float = maxf(size.x - pad * 2.0, 40.0)
	var inner_h: float = maxf(size.y - pad * 2.0, 40.0)
	return Vector2(pad + clampf((wx + 150.0) / 300.0, 0.0, 1.0) * inner_w, pad + clampf((wz + 150.0) / 300.0, 0.0, 1.0) * inner_h)


func _draw() -> void:
	var rect := Rect2(Vector2.ZERO, size)
	draw_rect(rect, Color(0.84, 0.87, 0.77, 1.0))
	draw_rect(rect.grow(-1.5), UiTheme.PANEL_BORDER, false, 2.5)
	var vc := size * 0.5
	for i in range(4):
		draw_arc(vc, 46.0 + float(i) * 44.0, 0.0, TAU, 48, Color(0.68, 0.73, 0.60, 0.45), 1.2)
	if terrain == null: return

	for rt in terrain.path.routes:
		var rpts: PackedVector3Array = rt["pts"]
		var line := PackedVector2Array()
		for i in range(0, rpts.size(), 6): line.append(_world_to_map(rpts[i].x, rpts[i].z))
		if line.size() >= 2: draw_polyline(line, Color(0.68, 0.57, 0.42, 0.92), 4.5, true)

	for bp in [terrain.path.bridge_pos, terrain.path.bridge2_pos]:
		var m := _world_to_map(bp.x, bp.z)
		draw_rect(Rect2(m - Vector2(6, 4), Vector2(12, 8)), Color(0.50, 0.34, 0.19))
	var cm := _world_to_map(terrain.path.creek_pos.x, terrain.path.creek_pos.z)
	draw_circle(cm, 6.0, Color(0.32, 0.62, 0.74, 0.92))

	# Highlight real winding road path from TrailRouter
	if from_id != "" and to_id != "":
		var poly_w: PackedVector2Array = terrain.path.get_route_polyline(from_id, to_id)
		var gline := PackedVector2Array()
		for wp in poly_w: gline.append(_world_to_map(wp.x, wp.y))
		if gline.size() >= 2:
			draw_polyline(gline, Color(0.95, 0.68, 0.18, 0.44 + 0.16 * sin(_pulse)), 10.5, true)
			draw_polyline(gline, Color(0.14, 0.65, 0.58, 0.98), 4.0, true)

	var font: Font = ThemeDB.fallback_font
	for cp in terrain.path.checkposts:
		var cid: String = str(cp["id"]); var p: Vector3 = cp["pos"]; var mp: Vector2 = _world_to_map(p.x, p.z)
		if cid == to_id:
			draw_arc(mp, 9.0 + sin(_pulse * 1.4) * 4.0, 0.0, TAU, 24, UiTheme.RISK_SAFE, 2.5)
			draw_circle(mp, 6.0, UiTheme.RISK_SAFE)
		elif cid == from_id:
			draw_circle(mp, 6.5, UiTheme.CTA_BG)
			draw_arc(mp, 8.5, 0.0, TAU, 20, UiTheme.TEXT_CREAM, 2.0)
		else:
			draw_circle(mp, 4.2, Color(0.45, 0.52, 0.42))
		if font != null:
			draw_string(font, mp + Vector2(-34.0, -10.0), str(cp["label"]), HORIZONTAL_ALIGNMENT_CENTER, 68, 10, UiTheme.TEXT_CREAM)
