extends SubViewportContainer
class_name GarageViewport

## Interactive 3D Showroom turntable: 360° mouse-drag orbit, scroll zoom (3.2-8.0 m),
## idle spin after 4 s inactivity, and cinematic 0.45 s camera zoom onto truck parts.

const HERO_POS := Vector3(4.6, 2.1, 5.2)
const HERO_TGT := Vector3(0.0, 0.85, 0.0)
const MIN_ZOOM: float = 3.2
const MAX_ZOOM: float = 8.0

var active_truck_id: String = "trail_pickup"
var _vp: SubViewport = null
var _cam: Camera3D = null
var _pivot: Node3D = null
var _acc_nodes: Array[Node3D] = []

var _orbit_yaw: float = 0.72
var _orbit_pitch: float = 0.34
var _orbit_dist: float = 6.2
var _dragging: bool = false
var _idle_timer: float = 0.0
var _zoomed_part: String = ""
var _tween: Tween = null


func _ready() -> void:
	stretch = true
	size_flags_horizontal = Control.SIZE_EXPAND_FILL
	size_flags_vertical = Control.SIZE_EXPAND_FILL
	custom_minimum_size = Vector2(450, 290)
	mouse_filter = Control.MOUSE_FILTER_STOP
	_build_stage()


func _build_stage() -> void:
	_vp = SubViewport.new(); _vp.own_world_3d = true; _vp.size = Vector2i(460, 300)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS; add_child(_vp)

	var env := Environment.new(); env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.068, 0.118, 0.092)
	env.ambient_light_color = Color(0.58, 0.68, 0.62); env.ambient_light_energy = 0.92
	var we := WorldEnvironment.new(); we.environment = env; _vp.add_child(we)

	var key := DirectionalLight3D.new(); key.rotation_degrees = Vector3(-36, 38, 0)
	key.light_color = Color(1.0, 0.92, 0.78); key.light_energy = 1.55; _vp.add_child(key)
	var rim := DirectionalLight3D.new(); rim.rotation_degrees = Vector3(-22, -142, 0)
	rim.light_color = Color(0.68, 0.85, 0.78); rim.light_energy = 0.72; _vp.add_child(rim)

	var ped := MeshInstance3D.new(); var cyl := CylinderMesh.new()
	cyl.top_radius = 3.3; cyl.bottom_radius = 3.6; cyl.height = 0.24
	ped.mesh = cyl; ped.position = Vector3(0.0, -0.14, 0.0)
	var pm := StandardMaterial3D.new(); pm.albedo_color = Color(0.11, 0.16, 0.13); pm.roughness = 0.42
	ped.material_override = pm; _vp.add_child(ped)

	var ring := MeshInstance3D.new(); var tm := TorusMesh.new()
	tm.inner_radius = 3.24; tm.outer_radius = 3.36
	ring.mesh = tm; ring.position = Vector3(0.0, -0.01, 0.0)
	var rm := StandardMaterial3D.new(); rm.albedo_color = UiTheme.PANEL_BORDER
	rm.emission_enabled = true; rm.emission = UiTheme.PANEL_BORDER; rm.emission_energy_multiplier = 0.75
	ring.material_override = rm; _vp.add_child(ring)

	_pivot = Node3D.new(); _vp.add_child(_pivot)
	_cam = Camera3D.new(); _cam.fov = 48.0
	_cam.look_at_from_position(HERO_POS, HERO_TGT, Vector3.UP)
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
	if not parts.has(part_id) or _cam == null or _pivot == null:
		return false
	_zoomed_part = part_id; _idle_timer = 0.0
	if _tween != null: _tween.kill()
	var pair: Array = parts[part_id]
	var pos_t: Vector3 = pair[0]; var look_t: Vector3 = pair[1]
	_tween = create_tween().set_parallel(true).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	_tween.tween_property(_pivot, "rotation:y", 0.0, 0.35)
	_tween.tween_method(func(u: float):
		var p: Vector3 = _cam.position.lerp(pos_t, u)
		_cam.look_at_from_position(p, HERO_TGT.lerp(look_t, u), Vector3.UP)
	, 0.0, 1.0, 0.45)
	return true


func reset_view() -> void:
	_zoomed_part = ""; _idle_timer = 0.0
	_orbit_yaw = 0.72; _orbit_pitch = 0.34; _orbit_dist = 6.2
	if _tween != null: _tween.kill()
	var tgt_p := Vector3(sin(_orbit_yaw) * cos(_orbit_pitch) * _orbit_dist, sin(_orbit_pitch) * _orbit_dist + 0.55, cos(_orbit_yaw) * cos(_orbit_pitch) * _orbit_dist)
	_tween = create_tween().set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	_tween.tween_method(func(u: float):
		_cam.look_at_from_position(_cam.position.lerp(tgt_p, u), HERO_TGT, Vector3.UP)
	, 0.0, 1.0, 0.42)


func _apply_orbit_camera() -> void:
	if _cam == null: return
	var p := Vector3(
		sin(_orbit_yaw) * cos(_orbit_pitch) * _orbit_dist,
		sin(_orbit_pitch) * _orbit_dist + 0.55,
		cos(_orbit_yaw) * cos(_orbit_pitch) * _orbit_dist
	)
	_cam.look_at_from_position(p, HERO_TGT, Vector3.UP)


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			_dragging = mb.pressed
			if mb.pressed: _idle_timer = 0.0; _zoomed_part = ""
		elif mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			_orbit_dist = clampf(_orbit_dist - 0.5, MIN_ZOOM, MAX_ZOOM); _idle_timer = 0.0; _zoomed_part = ""
			_apply_orbit_camera()
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			_orbit_dist = clampf(_orbit_dist + 0.5, MIN_ZOOM, MAX_ZOOM); _idle_timer = 0.0; _zoomed_part = ""
			_apply_orbit_camera()
	elif event is InputEventMouseMotion and _dragging:
		var mm := event as InputEventMouseMotion
		_orbit_yaw -= mm.relative.x * 0.011
		_orbit_pitch = clampf(_orbit_pitch + mm.relative.y * 0.008, deg_to_rad(10.0), deg_to_rad(48.0))
		_idle_timer = 0.0; _zoomed_part = ""
		if _tween != null: _tween.kill()
		_apply_orbit_camera()


func _process(delta: float) -> void:
	if not is_visible_in_tree() or _dragging or _zoomed_part != "": return
	_idle_timer += delta
	if _idle_timer >= 4.0 and _pivot != null:
		_pivot.rotation.y += delta * 0.42
