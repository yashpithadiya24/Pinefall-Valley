extends VehicleBody3D
class_name ForestTruck

## Scaled 1.72 m wide trail_pickup.glb VehicleBody3D with 4x VehicleWheel3D suspension,
## strict 26 km/h crawl governor, warm 3D headlights, and 3 real RigidBody3D cargo crates.

signal horn_triggered(world_pos: Vector3)
signal lights_toggled(enabled: bool)

const TRUCK_SCALE: float = 0.93
const WHEEL_RADIUS: float = 0.353
const WHEEL_REST: float = 0.16
const MAX_STEER_RAD: float = 0.48
const STEER_RATE: float = 2.5
const MAX_SPEED_MPS: float = 7.22  # 26.0 km/h strict forward cap
const MAX_REV_MPS: float = 3.33    # 12.0 km/h reverse cap
const BASE_LINEAR_DAMP: float = 0.15
const ENGINE_FORCE: float = 4350.0
const BRAKE_FORCE: float = 72.0

var terrain: ForestTerrain = null
var headlights_on: bool = true
var weather_friction: float = 2.8
var _active_bogs: Dictionary = {}
var _mud_blend: float = 0.0
var crates: Array[RigidBody3D] = []
var wheels: Array[VehicleWheel3D] = []
var _cab_nodes: Array[Node3D] = []
var _headlights: Array[SpotLight3D] = []
var _headlight_mat: StandardMaterial3D = null
var _steer_cur: float = 0.0
var _horn_cooldown: float = 0.0
var _reset_xf: Transform3D = Transform3D.IDENTITY


func _ready() -> void:
	mass = 1480.0
	collision_layer = 2
	collision_mask = 3
	center_of_mass_mode = RigidBody3D.CENTER_OF_MASS_MODE_CUSTOM
	center_of_mass = Vector3(0.0, -0.28, 0.02)
	linear_damp = BASE_LINEAR_DAMP
	angular_damp = 0.55
	can_sleep = false
	_reset_xf = global_transform

	_build_colliders()
	_mount_pickup_and_wheels()
	_headlights = TruckCargo.build_headlights(self)
	crates = TruckCargo.create_crates(self)


func set_spawn(xf: Transform3D) -> void:
	_reset_xf = xf
	global_transform = xf
	linear_velocity = Vector3.ZERO
	angular_velocity = Vector3.ZERO
	_reset_crates()


func get_grounded_wheel_count() -> int:
	var c: int = 0
	for w in wheels:
		if w.is_in_contact():
			c += 1
	return c


func get_speed_kmh() -> float:
	return linear_velocity.length() * 3.6


func get_forward_speed() -> float:
	return linear_velocity.dot(global_transform.basis.z)


func set_cab_hidden_for_cockpit(hidden: bool) -> void:
	for n in _cab_nodes:
		if is_instance_valid(n):
			n.visible = not hidden


func toggle_lights() -> void:
	headlights_on = not headlights_on
	for sp in _headlights:
		sp.visible = headlights_on
	if _headlight_mat != null:
		_headlight_mat.emission_enabled = headlights_on
		_headlight_mat.emission_energy_multiplier = 3.2 if headlights_on else 0.0
	lights_toggled.emit(headlights_on)


func trigger_horn() -> void:
	if _horn_cooldown > 0.0:
		return
	_horn_cooldown = 0.45
	horn_triggered.emit(global_position)


func reset_to_trail() -> void:
	var xf: Transform3D = _reset_xf
	if terrain != null:
		var q: Dictionary = terrain.path.query(global_position.x, global_position.z)
		var t: Vector3 = q["tangent"]
		var cp: Vector3 = q["closest"]
		var gy: float = terrain.get_height(cp.x, cp.z)
		var bl: Vector2 = terrain.path.get_bridge_local(cp.x, cp.z)
		if absf(bl.y) < 4.8 and absf(bl.x) < 2.2:
			gy = ForestPath.BRIDGE_DECK_Y
		xf = Transform3D(Basis(Vector3.UP, atan2(t.x, t.z)), Vector3(cp.x, gy + 0.12, cp.z))
	global_transform = xf
	linear_velocity = Vector3.ZERO
	angular_velocity = Vector3.ZERO
	_steer_cur = 0.0
	steering = 0.0
	_reset_crates()


func _build_colliders() -> void:
	# Chassis slab + hood + cab + hollow bed walls keeping 3 RigidBody3D crates snug
	var boxes: Array[Array] = [
		[Vector3(1.50, 0.24, 3.68), Vector3(0.0, 0.50, 0.0)], [Vector3(1.48, 0.58, 1.38), Vector3(0.0, 0.88, 1.14)],
		[Vector3(1.42, 0.58, 1.02), Vector3(0.0, 1.28, 0.16)], [Vector3(1.26, 0.08, 1.44), Vector3(0.0, 0.62, -1.10)],
		[Vector3(0.10, 0.42, 1.46), Vector3(0.68, 0.85, -1.10)], [Vector3(0.10, 0.42, 1.46), Vector3(-0.68, 0.85, -1.10)],
		[Vector3(1.36, 0.42, 0.10), Vector3(0.0, 0.85, -0.36)], [Vector3(1.36, 0.36, 0.10), Vector3(0.0, 0.82, -1.84)],
	]
	for b in boxes:
		var cs := CollisionShape3D.new(); var bs := BoxShape3D.new(); bs.size = b[0]
		cs.shape = bs; cs.position = b[1]; add_child(cs)


func _mount_pickup_and_wheels() -> void:
	var scene: PackedScene = load("res://assets/models/trail_pickup.glb")
	if scene == null:
		push_error("Missing trail_pickup.glb"); return
	var visual: Node3D = scene.instantiate()
	visual.name = "TrailPickupBody"
	visual.scale = Vector3(TRUCK_SCALE, TRUCK_SCALE, TRUCK_SCALE)
	add_child(visual)

	for nm in ["cab_upper", "windows", "roof_cap"]:
		var found: Node = visual.find_child(nm, true, false)
		if found is Node3D:
			_cab_nodes.append(found as Node3D)

	var hl_node: Node = visual.find_child("headlights", true, false)
	if hl_node is MeshInstance3D:
		var m := StandardMaterial3D.new()
		m.albedo_color = Color(1.0, 0.96, 0.84)
		m.emission_enabled = true; m.emission = Color(1.0, 0.90, 0.68); m.emission_energy_multiplier = 3.2
		_headlight_mat = m
		(hl_node as MeshInstance3D).material_override = m

	var specs: Array[Dictionary] = [
		{"name": "wheel_fl", "pos": Vector3(0.758, 0.493, 1.190), "steer": true},
		{"name": "wheel_fr", "pos": Vector3(-0.758, 0.493, 1.190), "steer": true},
		{"name": "wheel_rl", "pos": Vector3(0.758, 0.493, -1.097), "steer": false},
		{"name": "wheel_rr", "pos": Vector3(-0.758, 0.493, -1.097), "steer": false},
	]
	for sp in specs:
		var vw := VehicleWheel3D.new()
		vw.name = "vw_" + sp["name"]; vw.position = sp["pos"]
		vw.use_as_steering = sp["steer"]; vw.use_as_traction = true
		vw.wheel_radius = WHEEL_RADIUS; vw.wheel_rest_length = WHEEL_REST; vw.wheel_friction_slip = 2.8
		vw.suspension_travel = 0.28; vw.suspension_stiffness = 34.0
		vw.damping_compression = 4.2; vw.damping_relaxation = 5.0
		add_child(vw); wheels.append(vw)
		var orig_w: Node = visual.find_child(sp["name"], true, false)
		if orig_w is Node3D:
			orig_w.get_parent().remove_child(orig_w)
			vw.add_child(orig_w)
			(orig_w as Node3D).transform = Transform3D(Basis.IDENTITY.scaled(Vector3.ONE * TRUCK_SCALE), Vector3.ZERO)


func _attach_crate(rb: RigidBody3D, idx: int) -> void:
	if get_parent() == null:
		return
	get_parent().add_child(rb)
	rb.global_transform = global_transform * Transform3D(Basis.IDENTITY, TruckCargo.crate_offsets()[idx])


func _reset_crates() -> void:
	TruckCargo.reset_crates(self, crates)


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("toggle_lights"):
		toggle_lights()
	elif event.is_action_pressed("horn"):
		trigger_horn()
	elif event.is_action_pressed("reset_truck"):
		reset_to_trail()


func set_in_mud(bog_id: int, inside: bool) -> void:
	if inside: _active_bogs[bog_id] = true
	else: _active_bogs.erase(bog_id)


func is_in_mud() -> bool:
	return not _active_bogs.is_empty()


func _physics_process(delta: float) -> void:
	_horn_cooldown = maxf(0.0, _horn_cooldown - delta)
	var mud_target: float = 1.0 if not _active_bogs.is_empty() else 0.0
	_mud_blend = move_toward(_mud_blend, mud_target, delta / (0.12 if mud_target > 0.5 else 0.35))
	var eff_fric: float = lerpf(weather_friction, 1.25, _mud_blend)
	for w in wheels:
		w.wheel_friction_slip = eff_fric
	linear_damp = lerpf(BASE_LINEAR_DAMP, 2.8, _mud_blend)

	var steer_in: float = Input.get_action_strength("steer_left") - Input.get_action_strength("steer_right")
	_steer_cur = move_toward(_steer_cur, steer_in * MAX_STEER_RAD, STEER_RATE * delta)
	steering = _steer_cur

	var thr: float = Input.get_action_strength("throttle")
	var rev: float = Input.get_action_strength("reverse")
	var hb: float = Input.get_action_strength("handbrake")
	var fwd_v: float = get_forward_speed()
	var hill_comp: float = clampf(global_transform.basis.z.y * mass * 9.8, 0.0, 2100.0) * (1.0 - _mud_blend)

	if hb > 0.2:
		engine_force = 0.0; brake = BRAKE_FORCE
	elif thr > 0.05:
		if fwd_v < -0.5:
			engine_force = 0.0; brake = BRAKE_FORCE * 0.75
		else:
			# Zero braking spikes on normal cruise; smooth proportional governor + uphill torque
			var err: float = MAX_SPEED_MPS - fwd_v
			var gov: float = clampf(err / 0.85, 0.0, 1.0)
			engine_force = (ENGINE_FORCE + hill_comp) * thr * (gov if _mud_blend < 0.1 else 0.88)
			brake = 8.0 if (fwd_v > MAX_SPEED_MPS + 0.35 and _mud_blend < 0.1) else 0.0
	elif rev > 0.05:
		if fwd_v > 0.5:
			engine_force = 0.0; brake = BRAKE_FORCE * 0.75
		else:
			var rgov: float = clampf((MAX_REV_MPS + fwd_v) / 0.85, 0.0, 1.0)
			engine_force = -ENGINE_FORCE * 0.72 * rev * (rgov if _mud_blend < 0.1 else 0.55)
			brake = 0.0
	else:
		engine_force = 0.0; brake = 10.5
