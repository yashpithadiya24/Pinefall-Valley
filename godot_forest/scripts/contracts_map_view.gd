extends Control
class_name ContractsMapView

## Interactive forest valley route preview map for the 2-column Contracts Dispatch Board.
## Highlights the selected contract path with an animated golden glow, start pin,
## pulsing destination ring, bridge/creek icons, and all 6 named checkposts.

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
	var u: float = clampf((wx + 150.0) / 300.0, 0.0, 1.0)
	var v: float = clampf((wz + 150.0) / 300.0, 0.0, 1.0)
	return Vector2(pad + u * inner_w, pad + v * inner_h)


func _draw() -> void:
	var rect := Rect2(Vector2.ZERO, size)
	draw_rect(rect, Color(0.082, 0.145, 0.106, 1.0))
	draw_rect(rect.grow(-2.0), Color(0.788, 0.592, 0.298, 0.55), false, 2.0)

	# Stylized subtle topo rings for forest valley relief
	var vc := size * 0.5
	for i in range(4):
		draw_arc(vc, 45.0 + float(i) * 44.0, 0.0, TAU, 48, Color(0.20, 0.34, 0.23, 0.32), 1.2)
	if terrain == null: return

	# Trail network lines
	for rt in terrain.path.routes:
		var rpts: PackedVector3Array = rt["pts"]
		var line := PackedVector2Array()
		for i in range(0, rpts.size(), 6):
			line.append(_world_to_map(rpts[i].x, rpts[i].z))
		if line.size() >= 2:
			draw_polyline(line, Color(0.36, 0.32, 0.24, 0.90), 4.0, true)

	# Bridge & Creek landmark markers
	for bp in [terrain.path.bridge_pos, terrain.path.bridge2_pos]:
		var m := _world_to_map(bp.x, bp.z)
		draw_rect(Rect2(m - Vector2(6, 4), Vector2(12, 8)), Color(0.72, 0.50, 0.26))
	var cm := _world_to_map(terrain.path.creek_pos.x, terrain.path.creek_pos.z)
	draw_circle(cm, 6.0, Color(0.28, 0.62, 0.72, 0.85))

	# Highlighted active selected contract path (glowing animated gold)
	if from_id != "" and to_id != "":
		var poly_w: PackedVector2Array = terrain.path.get_route_polyline(from_id, to_id)
		var gline := PackedVector2Array()
		for wp in poly_w: gline.append(_world_to_map(wp.x, wp.y))
		if gline.size() >= 2:
			var glow_a: float = 0.36 + 0.16 * sin(_pulse)
			draw_polyline(gline, Color(0.98, 0.78, 0.24, glow_a), 11.0, true)
			draw_polyline(gline, Color(1.0, 0.84, 0.34, 0.96), 4.0, true)

	# All 6 named checkposts
	var font: Font = ThemeDB.fallback_font
	for cp in terrain.path.checkposts:
		var cid: String = str(cp["id"])
		var p: Vector3 = cp["pos"]
		var mp: Vector2 = _world_to_map(p.x, p.z)
		if cid == to_id:
			var pr: float = 9.0 + sin(_pulse * 1.4) * 4.5
			draw_arc(mp, pr, 0.0, TAU, 24, Color(0.98, 0.80, 0.28, 0.85), 2.5)
			draw_circle(mp, 6.0, Color(0.28, 0.92, 0.48))
		elif cid == from_id:
			draw_circle(mp, 6.5, Color(1.0, 0.82, 0.34))
			draw_arc(mp, 8.5, 0.0, TAU, 20, Color(0.96, 0.92, 0.84), 2.0)
		else:
			draw_circle(mp, 4.2, Color(0.66, 0.77, 0.68))
		if font != null:
			draw_string(font, mp + Vector2(-34.0, -10.0), str(cp["label"]), HORIZONTAL_ALIGNMENT_CENTER, 68, 10, UiTheme.TEXT_CREAM)
