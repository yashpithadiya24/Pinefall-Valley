extends Control
class_name MinimapUi

## GTA-style rounded tilted GPS minimap (bottom-left): rotates with camera/heading,
## displays all 6 named checkposts, trail web, glowing active GPS route, and player arrow.

var terrain: ForestTerrain = null
var truck: ForestTruck = null
var cam: TruckCamera = null
var contracts: ContractManager = null

const MAP_SZ: float = 176.0
const WORLD_SPAN: float = 180.0


func _ready() -> void:
	custom_minimum_size = Vector2(MAP_SZ, MAP_SZ)
	size = Vector2(MAP_SZ, MAP_SZ)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	clip_contents = true


func _process(_delta: float) -> void:
	queue_redraw()


func _to_map(wx: float, wz: float, center_w: Vector2, yaw: float) -> Vector2:
	var rel := Vector2(wx, wz) - center_w
	var c: float = cos(yaw); var s: float = sin(yaw)
	var rot := Vector2(rel.x * c - rel.y * s, rel.x * s + rel.y * c)
	var scale_f: float = (MAP_SZ * 0.5) / (WORLD_SPAN * 0.92)
	return Vector2(MAP_SZ * 0.5, MAP_SZ * 0.56) + rot * scale_f


func _draw() -> void:
	if terrain == null or truck == null: return
	var c := Vector2(MAP_SZ * 0.5, MAP_SZ * 0.5)
	var r: float = MAP_SZ * 0.49
	# Rounded forest radar disc with crisp border
	draw_circle(c, r, Color(0.06, 0.10, 0.08, 0.86))
	draw_arc(c, r - 1.5, 0.0, TAU, 48, Color(0.38, 0.56, 0.42, 0.88), 3.0)

	var fwd: Vector3 = truck.global_transform.basis.z
	if cam != null:
		fwd = -cam.global_transform.basis.z
	var yaw: float = atan2(fwd.x, -fwd.z)
	var cw := Vector2(truck.global_position.x, truck.global_position.z)

	# Draw all single-track trail routes
	for rt in terrain.path.routes:
		var rpts: PackedVector3Array = rt["pts"]
		var line := PackedVector2Array()
		for i in range(0, rpts.size(), 6):
			var mp: Vector2 = _to_map(rpts[i].x, rpts[i].z, cw, yaw)
			if mp.distance_to(c) < r - 6.0: line.append(mp)
		if line.size() >= 2:
			draw_polyline(line, Color(0.46, 0.40, 0.31, 0.88), 4.0, true)

	# Glowing active GPS route path
	if contracts != null and not contracts.active_contract.is_empty():
		var route: PackedVector2Array = contracts.get_active_route()
		var gline := PackedVector2Array()
		for wp in route:
			gline.append(_to_map(wp.x, wp.y, cw, yaw))
		if gline.size() >= 2:
			draw_polyline(gline, Color(0.98, 0.80, 0.24, 0.45), 7.0, true)
			draw_polyline(gline, Color(0.30, 0.96, 0.72, 0.95), 3.2, true)

	# 6 named checkposts
	var font: Font = ThemeDB.fallback_font
	for cp in terrain.path.checkposts:
		var pp: Vector3 = cp["pos"]
		var mp: Vector2 = _to_map(pp.x, pp.z, cw, yaw)
		if mp.distance_to(c) > r - 10.0:
			mp = c + (mp - c).normalized() * (r - 12.0)
		var is_dest: bool = (contracts != null and not contracts.active_contract.is_empty() and contracts.active_contract["to_id"] == cp["id"])
		draw_circle(mp, 5.5 if is_dest else 4.0, Color(0.28, 0.95, 0.48) if is_dest else Color(0.94, 0.72, 0.24))
		if font != null:
			draw_string(font, mp + Vector2(-22.0, -8.0), str(cp["label"]), HORIZONTAL_ALIGNMENT_CENTER, 48, 8, Color(0.92, 0.95, 0.90))

	# Directional player arrow
	var pa := Vector2(MAP_SZ * 0.5, MAP_SZ * 0.56)
	var tri := PackedVector2Array([pa + Vector2(0, -8), pa + Vector2(-5.5, 6), pa + Vector2(0, 3), pa + Vector2(5.5, 6)])
	draw_colored_polygon(tri, Color(1.0, 0.92, 0.34))
