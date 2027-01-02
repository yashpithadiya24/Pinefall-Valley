extends Node3D
class_name WinchController

## Steel Forest Winch (E): searches an 18 m forward/rear cone for either a fallen pine trunk
## ("winch_movable" RigidBody3D) or solid roadside pine ("winch_anchor"), renders a taut 3D
## steel cable, and applies steady 7,500 N pull (anchor) or log drag force (movable).

const MAX_ATTACH_DIST: float = 18.0
const MAX_BREAK_DIST: float = 22.0
const CONE_MIN_DOT: float = 0.42
const ANCHOR_PULL_FORCE: float = 7500.0
const LOG_DRAG_FORCE: float = 5600.0

var truck: ForestTruck = null
var audio: ForestAudio = null
var force_reel: bool = false

var _attached_node: Node3D = null
var _attached_movable: bool = false
var _use_rear_hitch: bool = false
var _hold_time: float = 0.0
var _ratchet_cd: float = 0.0
var _cable_mi: MeshInstance3D = null
var _hook_mi: MeshInstance3D = null


func _ready() -> void:
	var steel := StandardMaterial3D.new()
	steel.albedo_color = Color(0.62, 0.66, 0.68)
	steel.metallic = 0.88
	steel.roughness = 0.32

	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.024
	cyl.bottom_radius = 0.024
	cyl.height = 1.0
	cyl.radial_segments = 8
	_cable_mi = MeshInstance3D.new()
	_cable_mi.mesh = cyl
	_cable_mi.material_override = steel
	_cable_mi.visible = false
	add_child(_cable_mi)

	var sph := SphereMesh.new()
	sph.radius = 0.09
	sph.height = 0.18
	_hook_mi = MeshInstance3D.new()
	_hook_mi.mesh = sph
	_hook_mi.material_override = steel
	_hook_mi.visible = false
	add_child(_hook_mi)


func is_attached() -> bool:
	return _attached_node != null and is_instance_valid(_attached_node)


func is_attached_movable() -> bool:
	return is_attached() and _attached_movable


func get_attached_node() -> Node3D:
	return _attached_node


func toggle_winch() -> bool:
	if is_attached():
		detach()
		return false
	return attach_best()


func attach_best() -> bool:
	if truck == null:
		return false
	var mov: Node3D = _find_best_in_group("winch_movable")
	if mov != null:
		_attach(mov, true)
		return true
	var anc: Node3D = _find_best_in_group("winch_anchor")
	if anc != null:
		_attach(anc, false)
		return true
	return false


func detach() -> void:
	if is_attached() and audio != null:
		audio.play_sfx("winch_clink", -4.0, 0.86)
	_attached_node = null
	_attached_movable = false
	_hold_time = 0.0
	_cable_mi.visible = false
	_hook_mi.visible = false


func _attach(target: Node3D, movable: bool) -> void:
	_attached_node = target
	_attached_movable = movable
	_hold_time = 0.0
	var to_t: Vector3 = target.global_position - truck.global_position
	_use_rear_hitch = to_t.dot(truck.global_transform.basis.z) < 0.0
	_cable_mi.visible = true
	_hook_mi.visible = true
	if audio != null:
		audio.play_sfx("winch_clink", -1.5, 1.05)


func _find_best_in_group(group_name: String) -> Node3D:
	var best: Node3D = null
	var best_d: float = MAX_ATTACH_DIST
	var fwd: Vector3 = truck.global_transform.basis.z
	var flat_fwd := Vector3(fwd.x, 0.0, fwd.z).normalized()
	for n in get_tree().get_nodes_in_group(group_name):
		if not (n is Node3D):
			continue
		var n3 := n as Node3D
		var delta: Vector3 = n3.global_position - truck.global_position
		var dist: float = Vector2(delta.x, delta.z).length()
		if dist < 1.2 or dist > best_d:
			continue
		var dir2 := Vector3(delta.x, 0.0, delta.z).normalized()
		if absf(dir2.dot(flat_fwd)) < CONE_MIN_DOT:
			continue
		best_d = dist
		best = n3
	return best


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("winch") and not event.is_echo():
		toggle_winch()


func _physics_process(delta: float) -> void:
	_ratchet_cd = maxf(0.0, _ratchet_cd - delta)
	if not is_attached():
		return
	var hitch: Vector3 = truck.to_global(Vector3(0.0, 0.56, -1.92 if _use_rear_hitch else 1.92))
	var anchor: Vector3 = _attached_node.global_position
	var vec: Vector3 = anchor - hitch
	var dist: float = vec.length()
	if dist > MAX_BREAK_DIST or dist < 0.4:
		detach()
		return

	_update_cable_visual(hitch, anchor, vec, dist)
	var holding_e: bool = Input.is_action_pressed("winch")
	if holding_e:
		_hold_time += delta
	var e_reel: bool = holding_e and _hold_time > 0.35

	var dir: Vector3 = vec / dist
	var mult: float = 2.0 if (truck.save_store != null and truck.save_store.has_upgrade("heavy_winch")) else 1.0
	if _attached_movable and _attached_node is RigidBody3D:
		var rb := _attached_node as RigidBody3D
		if Input.is_action_pressed("reverse") or e_reel or force_reel:
			var pull_dir: Vector3 = -dir
			rb.sleeping = false
			rb.apply_central_force(Vector3(pull_dir.x, 0.14, pull_dir.z).normalized() * (LOG_DRAG_FORCE * mult))
			_tick_ratchet()
	else:
		if Input.is_action_pressed("throttle") or e_reel or force_reel:
			truck.apply_central_force(dir * (ANCHOR_PULL_FORCE * mult))
			_tick_ratchet()


func _tick_ratchet() -> void:
	if _ratchet_cd <= 0.0:
		_ratchet_cd = 0.24
		if audio != null:
			audio.play_sfx("winch_ratchet", -5.0, 0.96)


func _update_cable_visual(a: Vector3, b: Vector3, vec: Vector3, dist: float) -> void:
	var mid: Vector3 = (a + b) * 0.5
	var up_dir: Vector3 = vec / maxf(dist, 0.001)
	var ref := Vector3.UP if absf(up_dir.y) < 0.95 else Vector3.RIGHT
	var x_axis: Vector3 = ref.cross(up_dir).normalized()
	var z_axis: Vector3 = x_axis.cross(up_dir).normalized()
	var basis := Basis(x_axis, up_dir, z_axis).scaled(Vector3(1.0, dist, 1.0))
	_cable_mi.global_transform = Transform3D(basis, mid)
	_hook_mi.global_position = b
