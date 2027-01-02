extends Camera3D
class_name TruckCamera

## 3 camera modes cycled via C: Chase (spring follow + mouse-drag orbit + terrain/canopy pull-in),
## Cockpit (driver view synced to steering wheel & speedometer), and Hood.

signal mode_changed(mode_name: String)

enum Mode { CHASE = 0, COCKPIT = 1, HOOD = 2 }
const MODE_NAMES: Array[String] = ["Chase", "Cockpit", "Hood"]

var truck: ForestTruck = null
var mode: int = Mode.CHASE

var _orbit_yaw: float = 0.0
var _orbit_pitch: float = 0.16
var _dragging: bool = false
var _smooth_pos: Vector3 = Vector3.ZERO
var _initialized: bool = false
var _shake: float = 0.0
var _shake_t: float = 0.0


func add_shake(amount: float) -> void:
	_shake = maxf(_shake, clampf(amount, 0.0, 0.65))


func _ready() -> void:
	fov = 66.0
	near = 0.12
	far = 360.0


func cycle_mode() -> String:
	mode = (mode + 1) % 3
	if truck != null:
		truck.set_cab_hidden_for_cockpit(mode == Mode.COCKPIT)
	fov = 64.0 if mode == Mode.CHASE else (70.0 if mode == Mode.COCKPIT else 68.0)
	mode_changed.emit(MODE_NAMES[mode])
	return MODE_NAMES[mode]


func get_mode_name() -> String:
	return MODE_NAMES[mode]


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("cycle_cam"):
		cycle_mode()
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT or mb.button_index == MOUSE_BUTTON_RIGHT:
			_dragging = mb.pressed
	elif event is InputEventMouseMotion and _dragging and mode == Mode.CHASE:
		var mm := event as InputEventMouseMotion
		_orbit_yaw -= mm.relative.x * 0.006
		_orbit_pitch = clampf(_orbit_pitch + mm.relative.y * 0.005, 0.04, 0.58)


func _physics_process(delta: float) -> void:
	if truck == null:
		return
	match mode:
		Mode.CHASE:
			_update_chase(delta)
		Mode.COCKPIT:
			var eye: Vector3 = truck.to_global(Vector3(0.32, 1.48, 0.16))
			var tgt: Vector3 = truck.to_global(Vector3(0.32, 1.12, 15.0))
			global_position = eye
			look_at(tgt, Vector3.UP)
		Mode.HOOD:
			var eye_h: Vector3 = truck.to_global(Vector3(0.0, 1.24, 0.86))
			var tgt_h: Vector3 = truck.to_global(Vector3(0.0, 1.06, 17.0))
			global_position = eye_h
			look_at(tgt_h, Vector3.UP)
	if _shake > 0.004:
		_shake_t += delta * 42.0
		global_position += Vector3(sin(_shake_t * 1.3), cos(_shake_t * 1.7), sin(_shake_t * 0.9)) * _shake * 0.35
		_shake = move_toward(_shake, 0.0, delta * 0.95)


func _update_chase(delta: float) -> void:
	if not _dragging:
		_orbit_yaw = move_toward(_orbit_yaw, 0.0, delta * 0.85)
		_orbit_pitch = move_toward(_orbit_pitch, 0.16, delta * 0.35)

	var fwd: Vector3 = truck.global_transform.basis.z
	var flat_fwd := Vector3(fwd.x, 0.0, fwd.z).normalized()
	if flat_fwd.length_squared() < 0.01:
		flat_fwd = Vector3.BACK
	var anchor: Vector3 = truck.global_position + Vector3(0.0, 1.42, 0.0)
	var back_dir: Vector3 = (-flat_fwd).rotated(Vector3.UP, _orbit_yaw)
	var dist: float = 4.55
	var desired: Vector3 = anchor + back_dir * (cos(_orbit_pitch) * dist) + Vector3(0.0, sin(_orbit_pitch) * dist + 0.92, 0.0)

	# Keep camera out of terrain / roadside trunks so canopy boughs never block the view
	var space := get_world_3d().direct_space_state
	var q := PhysicsRayQueryParameters3D.create(anchor, desired, 1)
	var hit: Dictionary = space.intersect_ray(q)
	if not hit.is_empty():
		var hp: Vector3 = hit["position"]
		desired = anchor.lerp(hp, 0.82)
		desired.y = maxf(desired.y, hp.y + 0.55)

	if not _initialized:
		_smooth_pos = desired
		_initialized = true
	else:
		_smooth_pos = _smooth_pos.lerp(desired, 1.0 - exp(-delta * 8.5))

	global_position = _smooth_pos
	look_at(truck.global_position + flat_fwd * 2.2 + Vector3(0.0, 1.08, 0.0), Vector3.UP)
