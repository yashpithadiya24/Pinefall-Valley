extends Node3D
class_name WildlifeEvent

## Wildlife Encounter:
## - "stag": steps onto trail & freezes. Honking (H) spooks it (snort SFX) so it flees!
## - "bear": lumbers onto trail foraging. Stopping (<1.5 km/h) for 4 s or dimming headlights (L)
##   lets it wander off peacefully. Honking (H) or rushing within 6 m makes it growl & bump bumper!

var kind: String = "stag"
var encounter_pos: Vector3 = Vector3.ZERO
var trail_fwd: Vector3 = Vector3.FORWARD
var side_sign: float = 1.0
var trigger_dist: float = 28.0
var ctx: Dictionary = {}

var state: String = "waiting" # waiting | active | fleeing | peaceful_exit | charging | done
var _animal: Node3D = null
var _calm_timer: float = 0.0
var _escape_dir: Vector3 = Vector3.RIGHT
var _charge_cd: float = 0.0


func setup(p_kind: String, p_pos: Vector3, p_fwd: Vector3, p_side: float, p_ctx: Dictionary) -> void:
	kind = p_kind
	encounter_pos = p_pos
	trail_fwd = p_fwd
	side_sign = p_side
	ctx = p_ctx

	var terrain: ForestTerrain = ctx["terrain"]
	var right := Vector3(-trail_fwd.z, 0.0, trail_fwd.x).normalized()
	_escape_dir = -right * side_sign
	var start_p: Vector3 = encounter_pos + right * (side_sign * 4.4)
	var gy: float = terrain.get_height(start_p.x, start_p.z) - 0.04
	var glb_path: String = "res://assets/models/valley_stag.glb" if kind == "stag" else "res://assets/models/grizzly_bear.glb"
	var sc: PackedScene = load(glb_path)
	if sc != null:
		_animal = sc.instantiate()
		_animal.scale = Vector3.ONE * (1.22 if kind == "stag" else 1.18)
		_animal.position = Vector3(start_p.x, gy, start_p.z)
		_animal.rotation.y = atan2(-right.x * side_sign, -right.z * side_sign)
		add_child(_animal)


func trigger_now() -> void:
	if state == "waiting":
		state = "active"


func notify_horn() -> void:
	if state != "active":
		return
	var audio: ForestAudio = ctx["audio"]
	if kind == "stag":
		state = "fleeing"
		if audio != null:
			audio.play_sfx("stag_snort", -1.0, 1.0)
	else:
		state = "charging"
		if audio != null:
			audio.play_sfx("bear_growl", 1.0, 0.94)


func _move_ground(target_pos: Vector3, spd: float, delta: float) -> void:
	var terrain: ForestTerrain = ctx["terrain"]
	var cur: Vector3 = _animal.position
	var delta_v := Vector3(target_pos.x - cur.x, 0.0, target_pos.z - cur.z)
	if delta_v.length() > 0.08:
		var dir: Vector3 = delta_v.normalized()
		cur += dir * minf(spd * delta, delta_v.length())
		_animal.rotation.y = atan2(dir.x, dir.z)
	cur.y = terrain.get_height(cur.x, cur.z) - 0.04
	_animal.position = cur


func _physics_process(delta: float) -> void:
	if _animal == null or state == "done":
		return
	var truck: ForestTruck = ctx.get("truck", null)
	if truck == null:
		return
	var d_truck: float = Vector2(truck.global_position.x - _animal.global_position.x, truck.global_position.z - _animal.global_position.z).length()
	if state == "waiting":
		if truck.global_position.distance_to(encounter_pos) <= trigger_dist:
			state = "active"
		return

	if state == "active":
		_move_ground(encounter_pos, 2.2 if kind == "stag" else 1.4, delta)
		if kind == "bear":
			var quiet_stop: bool = truck.get_speed_kmh() < 1.5
			if quiet_stop:
				_calm_timer += delta * (1.8 if not truck.headlights_on else 1.0)
				if _calm_timer >= 4.0:
					state = "peaceful_exit"
			else:
				_calm_timer = 0.0
				if d_truck < 6.0 and truck.get_speed_kmh() > 3.5:
					state = "charging"
					var audio: ForestAudio = ctx["audio"]
					if audio != null:
						audio.play_sfx("bear_growl", 1.5, 0.90)
	elif state == "fleeing" or state == "peaceful_exit":
		var out_spd: float = 8.5 if kind == "stag" else 2.6
		_move_ground(_animal.position + _escape_dir * 20.0, out_spd, delta)
		if _animal.position.distance_to(encounter_pos) > 16.0:
			state = "done"
	elif state == "charging":
		_charge_cd -= delta
		var bumper: Vector3 = truck.to_global(Vector3(0.0, 0.0, 1.9))
		_move_ground(bumper, 6.8, delta)
		if d_truck < 2.65 and _charge_cd <= 0.0:
			_charge_cd = 1.6
			var push_dir: Vector3 = (truck.global_position - _animal.global_position).normalized()
			var bull_mul: float = 0.45 if (truck.save_store != null and truck.save_store.is_acc_equipped("heavy_bullbar")) else 1.0
			truck.apply_central_impulse(Vector3(push_dir.x, 0.25, push_dir.z).normalized() * (3400.0 * bull_mul))
			var cam: TruckCamera = ctx["cam"]
			if cam != null:
				cam.add_shake(0.45)
			state = "peaceful_exit"
