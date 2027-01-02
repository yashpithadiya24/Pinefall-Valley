extends Node3D
class_name RangerNpc

## Rare unpredictable oncoming forest ranger pickup patrolling the outer loop.
## Polite pull-over/wait when encountering the player head-on, then gently squeezes past.

var terrain: ForestTerrain = null
var truck: ForestTruck = null
var _fidx: float = 240.0
var _wait_t: float = 0.0
var _side_shift: float = 0.0
var _body: Node3D = null


func setup(p_terrain: ForestTerrain, p_truck: ForestTruck, start_idx: int) -> void:
	terrain = p_terrain; truck = p_truck; _fidx = float(start_idx)
	var sc: PackedScene = load("res://assets/models/trail_pickup.glb")
	if sc == null: return
	_body = sc.instantiate(); _body.scale = Vector3.ONE * 0.90
	TruckCargo.apply_paint(_body, ["body_lower", "cab_upper", "roof_cap"], Color(0.22, 0.36, 0.25))
	add_child(_body)


func _physics_process(delta: float) -> void:
	if _body == null or terrain == null: return
	var pts: PackedVector3Array = terrain.path.pts
	var n: int = pts.size()
	var i0: int = int(floor(_fidx)) % n
	var ip: int = (i0 - 1 + n) % n
	var frac: float = _fidx - floor(_fidx)
	var p_cur: Vector3 = pts[ip].lerp(pts[i0], frac)
	var dir := Vector3(pts[ip].x - pts[i0].x, 0.0, pts[ip].z - pts[i0].z).normalized()
	var right := Vector3(-dir.z, 0.0, dir.x).normalized()

	var spd: float = 3.6
	if truck != null:
		var d: float = truck.global_position.distance_to(_body.global_position)
		if d < 14.0 and (truck.global_position - _body.global_position).dot(dir) > 0.0:
			_wait_t += delta
			_side_shift = move_toward(_side_shift, 1.35, delta * 1.4)
			spd = 0.0 if _wait_t < 3.5 else 2.0
		else:
			_wait_t = 0.0
			_side_shift = move_toward(_side_shift, 0.0, delta * 1.0)
	var seg_d: float = maxf(pts[i0].distance_to(pts[ip]), 0.25)
	_fidx = fposmod(_fidx - (spd * delta) / seg_d, float(n))
	var pos: Vector3 = p_cur + right * _side_shift
	_body.position = Vector3(pos.x, terrain.get_height(pos.x, pos.z) + 0.34, pos.z)
	_body.rotation.y = atan2(dir.x, dir.z)
