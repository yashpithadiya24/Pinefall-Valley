extends VehicleBody3D
class_name ForestTruck

## Drivable VehicleBody3D supporting RANGER (4x4), CRAWLER (4x4), and TITAN (6x6),
## 4-gear progressive transmission (R/N/1/2/3/4), reliable R reset & stacked cargo.

signal horn_triggered(world_pos: Vector3)
signal lights_toggled(enabled: bool)
signal truck_reset
signal gear_shifted

const WHEEL_REST: float = 0.16; const MAX_STEER_RAD: float = 0.48; const STEER_RATE: float = 2.5
const BASE_LINEAR_DAMP: float = 0.15; const BRAKE_FORCE: float = 72.0

var terrain: ForestTerrain = null; var save_store: SaveStore = null
var truck_id: String = "trail_pickup"; var headlights_on: bool = true; var crane_locked: bool = false
var weather_friction: float = 2.8; var max_speed_mps: float = 7.22; var engine_force_base: float = 4350.0
var mud_resist: float = 1.0; var crates: Array[RigidBody3D] = []; var wheels: Array[VehicleWheel3D] = []
var transmission := TruckTransmission.new()
var current_gear_label: String = "N"
var rpm_ratio: float = 0.14

var _active_bogs: Dictionary = {}; var _mud_blend: float = 0.0; var _spec: Dictionary = {}
var _visual_root: Node3D = null; var _col_nodes: Array[CollisionShape3D] = []
var _acc_nodes: Array[Node3D] = []; var _cab_nodes: Array[Node3D] = []
var _headlights: Array[SpotLight3D] = []; var _flood_light: SpotLight3D = null
var _headlight_mat: StandardMaterial3D = null; var _steer_cur: float = 0.0
var _horn_cooldown: float = 0.0; var _reset_xf: Transform3D = Transform3D.IDENTITY


func _ready() -> void:
	collision_layer = 2; collision_mask = 3
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0.0, -0.28, 0.02)
	linear_damp = BASE_LINEAR_DAMP; angular_damp = 0.55; can_sleep = false
	_reset_xf = global_transform
	apply_vehicle_spec(truck_id, save_store, 3)


func apply_vehicle_spec(p_id: String, p_store: SaveStore = null, crate_count: int = 3) -> void:
	if not TruckCatalog.TRUCKS.has(p_id): p_id = "trail_pickup"
	truck_id = p_id; save_store = p_store; _spec = TruckCatalog.TRUCKS[p_id]
	mass = float(_spec["mass"]); max_speed_mps = float(_spec["max_kmh"]) / 3.6
	engine_force_base = float(_spec["engine_force"]); mud_resist = float(_spec["mud_resist"])
	if save_store != null and save_store.has_upgrade("mud_tires"): mud_resist *= 0.60
	if save_store != null and save_store.is_acc_equipped("snorkel_exhaust"): mud_resist *= 0.80
	_clear_vehicle_nodes(); _build_colliders_for_spec(); _mount_model_and_wheels()
	var front_z: float = 2.84 if bool(_spec["is_6x6"]) else (1.68 if p_id == "mud_buggy" else 1.94)
	_headlights = TruckCargo.build_headlights(self, front_z, 1.05 if bool(_spec["is_6x6"]) else 0.78)
	_flood_light = TruckCargo.mount_accessories(self, _spec, save_store, _acc_nodes)
	if _flood_light != null: _flood_light.visible = headlights_on
	respawn_crates(crate_count)


func _clear_vehicle_nodes() -> void:
	for c in _col_nodes:
		if is_instance_valid(c): c.queue_free()
	_col_nodes.clear()
	for w in wheels:
		if is_instance_valid(w): w.queue_free()
	wheels.clear()
	for l in _headlights:
		if is_instance_valid(l): l.queue_free()
	_headlights.clear()
	for a in _acc_nodes:
		if is_instance_valid(a): a.queue_free()
	_acc_nodes.clear(); _cab_nodes.clear()
	if _visual_root != null and is_instance_valid(_visual_root): _visual_root.queue_free()
	_visual_root = null; _flood_light = null; _headlight_mat = null


func respawn_crates(count: int) -> void:
	for cr in crates:
		if is_instance_valid(cr): cr.queue_free()
	crates.clear()
	var strapped: bool = (save_store != null and save_store.has_upgrade("cargo_straps"))
	crates = TruckCargo.create_crates(self, count, strapped, float(_spec["bed_floor_y"]), float(_spec["bed_z_center"]))


func _attach_crate(rb: RigidBody3D, _idx: int, local_off: Vector3) -> void:
	if get_parent() == null: return
	get_parent().add_child(rb)
	rb.global_transform = global_transform * Transform3D(Basis.IDENTITY, local_off)


func set_spawn(xf: Transform3D) -> void:
	_reset_xf = xf; global_transform = xf; linear_velocity = Vector3.ZERO; angular_velocity = Vector3.ZERO
	_active_bogs.clear(); _mud_blend = 0.0; transmission.reset(); _sync_trans_fields(); _reset_crates()


func get_grounded_wheel_count() -> int:
	var c: int = 0
	for w in wheels:
		if w.is_in_contact(): c += 1
	return c


func get_speed_kmh() -> float: return linear_velocity.length() * 3.6
func get_forward_speed() -> float: return linear_velocity.dot(global_transform.basis.z)
func set_in_mud(bog_id: int, inside: bool) -> void:
	if inside: _active_bogs[bog_id] = true
	else: _active_bogs.erase(bog_id)
func is_in_mud() -> bool: return not _active_bogs.is_empty()
func get_intact_crate_count() -> int:
	var cnt: int = 0
	for cr in crates:
		if is_instance_valid(cr) and cr.global_position.distance_to(global_position) < 3.6: cnt += 1
	return cnt


func set_cab_hidden_for_cockpit(hidden: bool) -> void:
	for n in _cab_nodes:
		if is_instance_valid(n): n.visible = not hidden


func toggle_lights() -> void:
	headlights_on = not headlights_on
	for sp in _headlights: sp.visible = headlights_on
	if _flood_light != null and is_instance_valid(_flood_light): _flood_light.visible = headlights_on
	if _headlight_mat != null:
		_headlight_mat.emission_enabled = headlights_on
		_headlight_mat.emission_energy_multiplier = 3.2 if headlights_on else 0.0
	lights_toggled.emit(headlights_on)


func trigger_horn() -> void:
	if _horn_cooldown > 0.0: return
	_horn_cooldown = 0.45; horn_triggered.emit(global_position)


func reset_to_trail() -> void:
	var xf: Transform3D = _reset_xf
	if terrain != null:
		var q: Dictionary = terrain.path.query(global_position.x, global_position.z)
		var t: Vector3 = q["tangent"]; var cp: Vector3 = q["closest"]
		var gy: float = terrain.get_height(cp.x, cp.z)
		var b1: Vector2 = terrain.path.get_bridge_local(cp.x, cp.z)
		var b2: Vector2 = terrain.path.get_bridge2_local(cp.x, cp.z)
		if absf(b1.y) < 4.8 and absf(b1.x) < 2.2: gy = ForestPath.BRIDGE_DECK_Y
		elif absf(b2.y) < 4.8 and absf(b2.x) < 2.2: gy = ForestPath.BRIDGE2_DECK_Y
		xf = Transform3D(Basis(Vector3.UP, atan2(t.x, t.z)), Vector3(cp.x, gy + 0.85, cp.z))
	global_transform = xf; linear_velocity = Vector3.ZERO; angular_velocity = Vector3.ZERO
	_active_bogs.clear(); _mud_blend = 0.0; linear_damp = BASE_LINEAR_DAMP
	_steer_cur = 0.0; steering = 0.0; engine_force = 0.0; brake = 0.0
	transmission.reset(); _sync_trans_fields(); _reset_crates()
	truck_reset.emit()


func _reset_crates() -> void:
	if not _spec.is_empty():
		TruckCargo.reset_crates(self, crates, float(_spec["bed_floor_y"]), float(_spec["bed_z_center"]))


func _build_colliders_for_spec() -> void:
	var by: float = float(_spec["bed_floor_y"]); var bz: float = float(_spec["bed_z_center"])
	var bx: float = float(_spec["bed_half_x"]); var bl: float = float(_spec["bed_half_z"]) * 2.0
	var boxes: Array[Array] = [
		[Vector3(bx * 2.2, 0.24, 5.2 if bool(_spec["is_6x6"]) else 3.6), Vector3(0.0, 0.56 if bool(_spec["is_6x6"]) else 0.50, -0.15 if bool(_spec["is_6x6"]) else 0.0)],
		[Vector3(bx * 2.0, 0.08, bl), Vector3(0.0, by, bz)],
		[Vector3(0.10, 0.44, bl), Vector3(bx + 0.06, by + 0.24, bz)],
		[Vector3(0.10, 0.44, bl), Vector3(-(bx + 0.06), by + 0.24, bz)],
		[Vector3(bx * 2.1, 0.44, 0.10), Vector3(0.0, by + 0.24, bz + bl * 0.5)],
		[Vector3(bx * 2.1, 0.38, 0.10), Vector3(0.0, by + 0.21, bz - bl * 0.5)],
	]
	for b in boxes:
		var cs := CollisionShape3D.new(); var bs := BoxShape3D.new(); bs.size = b[0]
		cs.shape = bs; cs.position = b[1]; add_child(cs); _col_nodes.append(cs)


func _mount_model_and_wheels() -> void:
	var scene: PackedScene = load(_spec["glb"])
	if scene == null: return
	var sc: float = float(_spec["scale"])
	_visual_root = scene.instantiate(); _visual_root.name = "VehicleBodyVisual"; _visual_root.scale = Vector3.ONE * sc
	add_child(_visual_root)
	if save_store != null and save_store.paint_idx != 0:
		TruckCargo.apply_paint(_visual_root, _spec["paint_nodes"], save_store.get_paint_color())
	for nm in ["cab_upper", "cab_body", "windows", "roof_cap", "windshield_frame", "windshield_glass"]:
		var f: Node = _visual_root.find_child(nm, true, false)
		if f is Node3D: _cab_nodes.append(f as Node3D)
	var hl: Node = _visual_root.find_child("headlights", true, false)
	if hl is MeshInstance3D:
		var m := StandardMaterial3D.new(); m.albedo_color = Color(1.0, 0.96, 0.84)
		m.emission_enabled = headlights_on; m.emission = Color(1.0, 0.90, 0.68); m.emission_energy_multiplier = 3.2
		_headlight_mat = m; (hl as MeshInstance3D).material_override = m
	for sp in _spec["wheels"]:
		var vw := VehicleWheel3D.new()
		vw.name = "vw_" + str(sp["n"]); vw.position = sp["p"]
		vw.use_as_steering = bool(sp["s"]); vw.use_as_traction = true
		vw.wheel_radius = float(_spec["wheel_r"]); vw.wheel_rest_length = WHEEL_REST; vw.wheel_friction_slip = 2.8
		vw.suspension_travel = 0.28; vw.suspension_stiffness = 34.0
		vw.damping_compression = 4.2; vw.damping_relaxation = 5.0
		add_child(vw); wheels.append(vw)
		var orig_w: Node = _visual_root.find_child(str(sp["n"]), true, false)
		if orig_w is Node3D:
			orig_w.get_parent().remove_child(orig_w); vw.add_child(orig_w)
			(orig_w as Node3D).transform = Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * sc), Vector3.ZERO)


func _input(event: InputEvent) -> void:
	# R reset works regardless of UI focus
	if event is InputEventKey:
		var ke := event as InputEventKey
		if ke.pressed and not ke.echo and (ke.physical_keycode == KEY_R or ke.keycode == KEY_R):
			reset_to_trail(); return
	if event.is_action_pressed("reset_truck") and not event.is_echo():
		reset_to_trail()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("toggle_lights"): toggle_lights()
	elif event.is_action_pressed("horn"): trigger_horn()


func _sync_trans_fields() -> void:
	current_gear_label = transmission.current_gear_label
	rpm_ratio = transmission.rpm_ratio


func _physics_process(delta: float) -> void:
	_horn_cooldown = maxf(0.0, _horn_cooldown - delta)
	var mud_tgt: float = 1.0 if not _active_bogs.is_empty() else 0.0
	_mud_blend = move_toward(_mud_blend, mud_tgt, delta / (0.12 if mud_tgt > 0.5 else 0.35))
	var eff_fric: float = lerpf(weather_friction, lerpf(weather_friction, 1.25, mud_resist), _mud_blend)
	for w in wheels: w.wheel_friction_slip = eff_fric
	linear_damp = lerpf(BASE_LINEAR_DAMP, lerpf(BASE_LINEAR_DAMP, 2.8, mud_resist), _mud_blend)
	if crane_locked:
		engine_force = 0.0; brake = BRAKE_FORCE; transmission.reset(); _sync_trans_fields(); return

	var steer_in: float = Input.get_action_strength("steer_left") - Input.get_action_strength("steer_right")
	_steer_cur = move_toward(_steer_cur, steer_in * MAX_STEER_RAD, STEER_RATE * delta); steering = _steer_cur
	var thr: float = Input.get_action_strength("throttle"); var rev: float = Input.get_action_strength("reverse")
	var hb: float = Input.get_action_strength("handbrake"); var fwd_v: float = get_forward_speed()
	var hill_comp: float = clampf(global_transform.basis.z.y * mass * 9.8, 0.0, 2800.0) * (1.0 - _mud_blend)

	if hb > 0.2:
		engine_force = 0.0; brake = BRAKE_FORCE; rpm_ratio = lerpf(rpm_ratio, 0.14, delta * 5.0); return
	var res: Dictionary = transmission.step(delta, thr, rev, fwd_v, max_speed_mps, _mud_blend > 0.15, func(): gear_shifted.emit())
	_sync_trans_fields()
	engine_force = (engine_force_base + (hill_comp if float(res["force_mul"]) > 0.0 else 0.0)) * float(res["force_mul"])
	brake = float(res["brake"])
