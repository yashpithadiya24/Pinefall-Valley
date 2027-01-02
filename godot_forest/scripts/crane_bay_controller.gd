extends Node3D
class_name CraneBayController

## 3D painted 7.2 x 4.0 m parking bay with 4 glowing corner bollards (Amber -> Pulsing Green)
## + beside-bay animated cargo_crane.glb performing a ~2.2 s slew/lower/lift/drop sequence.

signal bay_parked(cp_id: String)
signal crane_sequence_done(cp_id: String, mode: String)

const BAY_L: float = 7.2
const BAY_W: float = 4.0

var cp_id: String = ""
var cp_label: String = ""
var bay_center: Vector3 = Vector3.ZERO
var bay_fwd: Vector3 = Vector3.RIGHT
var truck: ForestTruck = null
var audio: ForestAudio = null

var is_parked: bool = false
var is_animating: bool = false

var _bollard_mats: Array[StandardMaterial3D] = []
var _crane_root: Node3D = null
var _turret: Node3D = null
var _hook: Node3D = null
var _boom: Node3D = null
var _cargo_ghost: Node3D = null
var _anim_t: float = 0.0
var _anim_mode: String = "load"
var _anim_stage: int = 0
var _pulse_t: float = 0.0
var _base_turret_y: float = 0.0
var _base_hook_y: float = 4.86
var _bay_yaw: float = 0.0
var _staging_pos: Vector3 = Vector3.ZERO


func setup(p_id: String, p_label: String, p_center: Vector3, p_fwd: Vector3, terrain: ForestTerrain) -> void:
	cp_id = p_id; cp_label = p_label; bay_center = p_center; bay_fwd = p_fwd.normalized()
	_bay_yaw = atan2(bay_fwd.x, bay_fwd.z)
	var gy: float = terrain.get_height(bay_center.x, bay_center.z)
	position = Vector3(bay_center.x, gy + 0.04, bay_center.z)
	rotation.y = _bay_yaw
	_build_painted_bay()
	_build_crane_and_pallet(terrain)


func _build_painted_bay() -> void:
	var line_mat := StandardMaterial3D.new()
	line_mat.albedo_color = Color(0.92, 0.72, 0.22)
	line_mat.roughness = 0.85
	var segs: Array[Array] = [
		[Vector3(-BAY_W * 0.5, 0.0, 0.0), Vector3(0.12, 0.025, BAY_L)],
		[Vector3(BAY_W * 0.5, 0.0, 0.0), Vector3(0.12, 0.025, BAY_L)],
		[Vector3(0.0, 0.0, BAY_L * 0.5), Vector3(BAY_W, 0.025, 0.12)],
		[Vector3(0.0, 0.0, -BAY_L * 0.5), Vector3(BAY_W, 0.025, 0.12)],
	]
	for sp in segs:
		var bm := BoxMesh.new(); bm.size = sp[1]
		var mi := MeshInstance3D.new(); mi.mesh = bm; mi.position = sp[0]; mi.material_override = line_mat
		add_child(mi)

	var post_mat := StandardMaterial3D.new(); post_mat.albedo_color = Color(0.18, 0.20, 0.18); post_mat.roughness = 0.8
	for sx in [-BAY_W * 0.5, BAY_W * 0.5]:
		for sz in [-BAY_L * 0.5, BAY_L * 0.5]:
			var pm := CylinderMesh.new(); pm.top_radius = 0.08; pm.bottom_radius = 0.10; pm.height = 0.78
			var pmi := MeshInstance3D.new(); pmi.mesh = pm; pmi.position = Vector3(sx, 0.39, sz); pmi.material_override = post_mat
			add_child(pmi)
			var gm := SphereMesh.new(); gm.radius = 0.11; gm.height = 0.22
			var lmat := StandardMaterial3D.new()
			lmat.albedo_color = Color(1.0, 0.68, 0.18)
			lmat.emission_enabled = true; lmat.emission = Color(1.0, 0.62, 0.14); lmat.emission_energy_multiplier = 2.2
			var gmi := MeshInstance3D.new(); gmi.mesh = gm; gmi.position = Vector3(sx, 0.84, sz); gmi.material_override = lmat
			add_child(gmi); _bollard_mats.append(lmat)


func _build_crane_and_pallet(terrain: ForestTerrain) -> void:
	var right := Vector3(-bay_fwd.z, 0.0, bay_fwd.x).normalized()
	var c_pos: Vector3 = bay_center + right * 4.9 + bay_fwd * 2.4
	var c_gy: float = terrain.get_height(c_pos.x, c_pos.z) - 0.10
	var sc: PackedScene = load("res://assets/models/cargo_crane.glb")
	if sc == null: return
	_crane_root = sc.instantiate()
	_crane_root.name = "Crane_" + cp_id
	_crane_root.position = Vector3(c_pos.x, c_gy, c_pos.z)
	_crane_root.rotation.y = _bay_yaw - PI * 0.5
	get_parent().add_child(_crane_root)
	_turret = _crane_root.find_child("crane_turret", true, false) as Node3D
	_hook = _crane_root.find_child("crane_hook", true, false) as Node3D
	_boom = _crane_root.find_child("crane_boom", true, false) as Node3D
	if _turret != null: _base_turret_y = _turret.rotation.y
	if _hook != null: _base_hook_y = _hook.position.y
	_staging_pos = bay_center + right * 4.4 - bay_fwd * 2.2

	var pallet: PackedScene = load("res://assets/models/supply_crate.glb")
	if pallet != null:
		var pn: Node3D = pallet.instantiate()
		pn.scale = Vector3.ONE * 0.65
		pn.position = Vector3(_staging_pos.x, terrain.get_height(_staging_pos.x, _staging_pos.z), _staging_pos.z)
		get_parent().add_child(pn)


func start_crane_sequence(mode: String, cargo_glb: String = "res://assets/models/supply_crate.glb") -> void:
	if is_animating: return
	is_animating = true; _anim_t = 0.0; _anim_mode = mode; _anim_stage = 0
	if audio != null: audio.play_sfx("crane_beep", -2.5, 1.0)
	if _hook != null:
		if _cargo_ghost != null and is_instance_valid(_cargo_ghost): _cargo_ghost.queue_free()
		var sc: PackedScene = load(cargo_glb)
		if sc != null:
			_cargo_ghost = sc.instantiate(); _cargo_ghost.scale = Vector3.ONE * 0.58
			_cargo_ghost.position = Vector3(0.0, -2.5, 0.0)
			_cargo_ghost.visible = (mode == "load")
			_hook.add_child(_cargo_ghost)
	if truck != null: truck.crane_locked = true


func is_truck_inside() -> bool:
	if truck == null: return false
	var rel: Vector3 = truck.global_position - bay_center
	var right := Vector3(-bay_fwd.z, 0.0, bay_fwd.x).normalized()
	return absf(rel.dot(bay_fwd)) <= BAY_L * 0.55 and absf(rel.dot(right)) <= BAY_W * 0.62


func _process(delta: float) -> void:
	_pulse_t += delta * 5.0
	var now_parked: bool = is_truck_inside() and truck != null and truck.linear_velocity.length() < 1.2
	if now_parked and not is_parked:
		is_parked = true; bay_parked.emit(cp_id)
	elif not now_parked:
		is_parked = false

	for lm in _bollard_mats:
		if is_parked:
			lm.albedo_color = Color(0.24, 0.94, 0.42)
			lm.emission = Color(0.18, 0.92, 0.36)
			lm.emission_energy_multiplier = 2.0 + sin(_pulse_t) * 1.1
		else:
			lm.albedo_color = Color(1.0, 0.68, 0.18)
			lm.emission = Color(1.0, 0.62, 0.14)
			lm.emission_energy_multiplier = 1.9

	if not is_animating: return
	_anim_t += delta
	var u: float = clampf(_anim_t / 2.2, 0.0, 1.0)
	if _turret != null:
		var ang: float = lerpf(-0.9, 0.0, smoothstep(0.18, 0.72, u)) if _anim_mode == "load" else lerpf(0.0, -0.9, smoothstep(0.22, 0.78, u))
		_turret.rotation.y = _base_turret_y + ang
		if _boom != null: _boom.rotation.y = ang
	if _hook != null:
		var drop: float = sin(clampf(u / 0.25, 0.0, 1.0) * PI) * 1.3 + sin(clampf((u - 0.68) / 0.32, 0.0, 1.0) * PI) * 1.4
		_hook.position.y = _base_hook_y - drop
	if u >= 0.26 and _anim_stage == 0:
		_anim_stage = 1
		if _cargo_ghost != null: _cargo_ghost.visible = true
		if audio != null: audio.play_sfx("winch_clink", -2.0, 0.92)
	elif u >= 0.78 and _anim_stage == 1:
		_anim_stage = 2
		if audio != null: audio.play_sfx("strap_click", -1.5, 1.0)
		if truck != null: truck.apply_central_impulse(Vector3(0.0, -1100.0, 0.0))
	if u >= 1.0:
		is_animating = false
		if _cargo_ghost != null and is_instance_valid(_cargo_ghost):
			_cargo_ghost.queue_free(); _cargo_ghost = null
		if truck != null: truck.crane_locked = false
		crane_sequence_done.emit(cp_id, _anim_mode)
