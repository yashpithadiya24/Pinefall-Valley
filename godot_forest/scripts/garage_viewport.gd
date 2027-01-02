extends SubViewportContainer
class_name GarageViewport

## Interactive 3D Showroom turntable: NO auto-rotation (auto_rotate = false),
## 360° mouse-drag orbit, scroll zoom (3.2-8.0 m), fixed reset_view() & part zoom.

const HERO_YAW: float = 0.72
const HERO_PITCH: float = 0.34
const HERO_DIST: float = 6.2
const HERO_TGT := Vector3(0.0, 0.85, 0.0)
const MIN_ZOOM: float = 3.2
const MAX_ZOOM: float = 8.0

var active_truck_id: String = "trail_pickup"
var auto_rotate: bool = false
var _vp: SubViewport = null
var _cam: Camera3D = null
var _pivot: Node3D = null
var _acc_nodes: Array[Node3D] = []

var _orbit_yaw: float = HERO_YAW
var _orbit_pitch: float = HERO_PITCH
var _orbit_dist: float = HERO_DIST
var _cur_cam_pos: Vector3 = Vector3.ZERO
var _cur_look_tgt: Vector3 = HERO_TGT
var _dragging: bool = false
var _tween: Tween = null


func _ready() -> void:
	stretch = true
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	size_flags_vertical = Control.SIZE_EXPAND_FILL
	custom_minimum_size = Vector2(450, 290)
	mouse_filter = Control.MOUSE_FILTER_STOP
	_build_stage()


func _hero_cam_pos() -> Vector3:
	return _orbit_vec(HERO_YAW, HERO_PITCH, HERO_DIST)


func _orbit_vec(yaw: float, pitch: float, dist: float) -> Vector3:
	return Vector3(sin(yaw) * cos(pitch) * dist, sin(pitch) * dist + 0.55, cos(yaw) * cos(pitch) * dist)


func get_camera_state() -> Dictionary:
	return {"yaw": _orbit_yaw, "pitch": _orbit_pitch, "dist": _orbit_dist, "pos": _cur_cam_pos, "tgt": _cur_look_tgt}


func _build_stage() -> void:
	_vp = SubViewport.new(); _vp.own_world_3d = true; _vp.size = Vector2i(460, 300)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS; add_child(_vp)

	var env := Environment.new(); env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.81, 0.85, 0.77) # sunlit sage-parchment studio backdrop
	env.ambient_light_color = Color(0.76, 0.80, 0.74); env.ambient_light_energy = 1.05
	var we := WorldEnvironment.new(); we.environment = env; _vp.add_child(we)

	var key := DirectionalLight3D.new(); key.rotation_degrees = Vector3(-36, 38, 0)
	key.light_color = Color(1.0, 0.94, 0.82); key.light_energy = 1.45; _vp.add_child(key)
	var rim := DirectionalLight3D.new(); rim.rotation_degrees = Vector3(-22, -142, 0)
	rim.light_color = Color(0.72, 0.86, 0.78); rim.light_energy = 0.65; _vp.add_child(rim)

	var ped := MeshInstance3D.new(); var cyl := CylinderMesh.new()
	cyl.top_radius = 3.3; cyl.bottom_radius = 3.6; cyl.height = 0.24
	ped.mesh = cyl; ped.position = Vector3(0.0, -0.14, 0.0)
	var pm := StandardMaterial3D.new(); pm.albedo_color = Color(0.72, 0.64, 0.50); pm.roughness = 0.62
	ped.material_override = pm; _vp.add_child(ped)

	var ring := MeshInstance3D.new(); var tm := TorusMesh.new()
	tm.inner_radius = 3.24; tm.outer_radius = 3.36
	ring.mesh = tm; ring.position = Vector3(0.0, -0.01, 0.0)
	var rm := StandardMaterial3D.new(); rm.albedo_color = UiTheme.CARD_SEL_BORDER
	rm.roughness = 0.45; ring.material_override = rm; _vp.add_child(ring)

	_pivot = Node3D.new(); _vp.add_child(_pivot)
	_cam = Camera3D.new(); _cam.fov = 48.0
	_vp.add_child(_cam)
	_apply_orbit_camera()


func show_truck(truck_id: String, store: SaveStore) -> void:
	active_truck_id = truck_id
	if _pivot == null: return
	for ch in _pivot.get_children(): ch.queue_free()
	_acc_nodes.clear()
	var spec: Dictionary = TruckCatalog.TRUCKS[truck_id]
	var sc: PackedScene = load(spec["glb"])
	if sc == null: return
	var vis: Node3D = sc.instantiate(); vis.scale = Vector3.ONE * float(spec["scale"])
	_pivot.add_child(vis)
	if store != null and store.paint_idx != 0:
		TruckCargo.apply_paint(vis, spec["paint_nodes"], store.get_paint_color())
	TruckCargo.mount_accessories(_pivot, spec, store, _acc_nodes)


func zoom_to_part(part_id: String) -> bool:
	var spec: Dictionary = TruckCatalog.TRUCKS.get(active_truck_id, {})
	var parts: Dictionary = spec.get("cam_parts", {})
	if not parts.has(part_id) or _cam == null or _pivot == null: return false
	if _tween != null: _tween.kill()
	var pair: Array = parts[part_id]
	var start_p: Vector3 = _cur_cam_pos; var start_t: Vector3 = _cur_look_tgt
	var pos_t: Vector3 = pair[0]; var look_t: Vector3 = pair[1]
	_tween = create_tween().set_parallel(true).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	_tween.tween_property(_pivot, "rotation:y", 0.0, 0.35)
	_tween.tween_method(func(u: float):
		_cur_cam_pos = start_p.lerp(pos_t, u)
		_cur_look_tgt = start_t.lerp(look_t, u)
		_cam.look_at_from_position(_cur_cam_pos, _cur_look_tgt, Vector3.UP)
	, 0.0, 1.0, 0.45)
	return true


func reset_view(instant: bool = false) -> void:
	if _tween != null: _tween.kill(); _tween = null
	_orbit_yaw = HERO_YAW; _orbit_pitch = HERO_PITCH; _orbit_dist = HERO_DIST
	var tgt_p: Vector3 = _hero_cam_pos()
	if _pivot != null: _pivot.rotation = Vector3.ZERO
	if instant or _cam == null or not is_inside_tree():
		_cur_cam_pos = tgt_p; _cur_look_tgt = HERO_TGT
		if _cam != null: _cam.look_at_from_position(_cur_cam_pos, _cur_look_tgt, Vector3.UP)
		return
	var start_p: Vector3 = _cur_cam_pos; var start_t: Vector3 = _cur_look_tgt
	_tween = create_tween().set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	_tween.tween_method(func(u: float):
		_cur_cam_pos = start_p.lerp(tgt_p, u)
		_cur_look_tgt = start_t.lerp(HERO_TGT, u)
		_cam.look_at_from_position(_cur_cam_pos, _cur_look_tgt, Vector3.UP)
	, 0.0, 1.0, 0.38)


func _apply_orbit_camera() -> void:
	if _cam == null: return
	_cur_cam_pos = _orbit_vec(_orbit_yaw, _orbit_pitch, _orbit_dist)
	_cur_look_tgt = HERO_TGT
	_cam.look_at_from_position(_cur_cam_pos, _cur_look_tgt, Vector3.UP)


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			_dragging = mb.pressed
			if _dragging and _tween != null: _tween.kill(); _tween = null
		elif mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			_orbit_dist = clampf(_orbit_dist - 0.5, MIN_ZOOM, MAX_ZOOM)
			if _tween != null: _tween.kill(); _tween = null
			_apply_orbit_camera()
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			_orbit_dist = clampf(_orbit_dist + 0.5, MIN_ZOOM, MAX_ZOOM)
			if _tween != null: _tween.kill(); _tween = null
			_apply_orbit_camera()
	elif event is InputEventMouseMotion and _dragging:
		var mm := event as InputEventMouseMotion
		_orbit_yaw -= mm.relative.x * 0.011
		_orbit_pitch = clampf(_orbit_pitch + mm.relative.y * 0.008, deg_to_rad(10.0), deg_to_rad(48.0))
		if _tween != null: _tween.kill(); _tween = null
		_apply_orbit_camera()


func _process(delta: float) -> void:
	if auto_rotate and is_visible_in_tree() and not _dragging and _pivot != null:
		_pivot.rotation.y += delta * 0.38
