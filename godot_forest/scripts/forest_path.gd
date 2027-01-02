extends RefCounted
class_name ForestPath

## Closed ~610 m winding single-track loop inside 240x240 m Pacific Northwest terrain.
## Strictly 3.4 m trail width (half=1.7 m), widening to 7.5 m only at BASECAMP & PINE RIDGE.

const TRAIL_HALF_WIDTH: float = 1.70
const APRON_HALF_WIDTH: float = 3.75
const SAMPLES: int = 512
const GRID_SIZE: int = 24
const WORLD_HALF: float = 120.0
const CREEK_WATER_Y: float = 1.02
const BRIDGE_WATER_Y: float = 0.52
const BRIDGE_SPAN_HALF: float = 4.65
const BRIDGE_DECK_Y: float = 3.55

var pts: PackedVector3Array = PackedVector3Array()
var tangents: PackedVector3Array = PackedVector3Array()
var half_widths: PackedFloat32Array = PackedFloat32Array()
var cum_len: PackedFloat32Array = PackedFloat32Array()
var total_length: float = 0.0

var basecamp_idx: int = 0
var creek_idx: int = 0
var pineridge_idx: int = 0
var bridge_idx: int = 0

var basecamp_pos: Vector3 = Vector3.ZERO
var basecamp_fwd: Vector3 = Vector3.RIGHT
var creek_pos: Vector3 = Vector3.ZERO
var creek_fwd: Vector3 = Vector3.FORWARD
var pineridge_pos: Vector3 = Vector3.ZERO
var pineridge_fwd: Vector3 = Vector3.LEFT
var bridge_pos: Vector3 = Vector3.ZERO
var bridge_fwd: Vector3 = Vector3.BACK

var _grid: Array = []

const CTRL_XZ: Array[Vector2] = [
	Vector2(-19.0, 78.0),  # 0 BASECAMP clearing
	Vector2(15.0, 76.0),   # 1 exit apron
	Vector2(52.0, 82.0),   # 2 south-east fern bend
	Vector2(82.0, 58.0),   # 3 east hollow
	Vector2(62.0, 26.0),   # 4 inward S-curve
	Vector2(86.0, -7.0),   # 5 swinging east
	Vector2(78.0, -41.0),  # 6 SHALLOW CREEK FORD
	Vector2(50.0, -73.0),  # 7 north-east climb
	Vector2(15.0, -60.0),  # 8 inward S-curve
	Vector2(-19.0, -82.0), # 9 PINE RIDGE clearing
	Vector2(-56.0, -73.0), # 10 north-west descent
	Vector2(-82.0, -43.0), # 11 west woods
	Vector2(-62.0, -11.0), # 12 deep inward S-bend
	Vector2(-86.0, 24.0),  # 13 approach to ravine
	Vector2(-73.0, 56.0),  # 14 MOSSY WOODEN BRIDGE
	Vector2(-50.0, 73.0),  # 15 return bend to BASECAMP
]


func _init() -> void:
	_build_loop()
	_build_spatial_grid()


func _catmull_2d(p0: Vector2, p1: Vector2, p2: Vector2, p3: Vector2, t: float) -> Vector2:
	var t2: float = t * t
	var t3: float = t2 * t
	return 0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3)


func _build_loop() -> void:
	var n_ctrl: int = CTRL_XZ.size()
	pts.resize(SAMPLES)
	tangents.resize(SAMPLES)
	half_widths.resize(SAMPLES)
	cum_len.resize(SAMPLES)

	var flat_pts: Array[Vector2] = []
	flat_pts.resize(SAMPLES)
	for i in range(SAMPLES):
		var u: float = float(i) / float(SAMPLES) * float(n_ctrl)
		var seg: int = int(floor(u)) % n_ctrl
		var lt: float = u - floor(u)
		var p0: Vector2 = CTRL_XZ[(seg - 1 + n_ctrl) % n_ctrl]
		var p1: Vector2 = CTRL_XZ[seg]
		var p2: Vector2 = CTRL_XZ[(seg + 1) % n_ctrl]
		var p3: Vector2 = CTRL_XZ[(seg + 2) % n_ctrl]
		flat_pts[i] = _catmull_2d(p0, p1, p2, p3, lt)

	basecamp_idx = 0
	creek_idx = int(round(6.0 / float(n_ctrl) * SAMPLES))
	pineridge_idx = int(round(9.0 / float(n_ctrl) * SAMPLES))
	bridge_idx = int(round(14.0 / float(n_ctrl) * SAMPLES))

	var acc: float = 0.0
	for i in range(SAMPLES):
		if i > 0:
			acc += flat_pts[i].distance_to(flat_pts[i - 1])
		cum_len[i] = acc
	total_length = acc + flat_pts[0].distance_to(flat_pts[SAMPLES - 1])

	for i in range(SAMPLES):
		var s: float = cum_len[i]
		var db: float = _loop_dist(s, cum_len[basecamp_idx])
		var dc: float = _loop_dist(s, cum_len[creek_idx])
		var dp: float = _loop_dist(s, cum_len[pineridge_idx])
		var dr: float = _loop_dist(s, cum_len[bridge_idx])

		# Rolling Pacific Northwest profile (3-8 deg hills) pinned cleanly at landmarks
		var y: float = 4.6 + sin(s * 0.021) * 1.9 + sin(s * 0.054 + 1.1) * 0.85
		y = lerpf(y, 3.2, _bell(db, 11.0, 26.0))
		y = lerpf(y, 0.72, _bell(dc, 3.2, 16.0))
		y = lerpf(y, 9.2, _bell(dp, 12.0, 32.0))
		y = lerpf(y, BRIDGE_DECK_Y, _bell(dr, 7.2, 20.0))

		var hw: float = TRAIL_HALF_WIDTH
		hw = maxf(hw, lerpf(TRAIL_HALF_WIDTH, APRON_HALF_WIDTH, _bell(db, 9.5, 22.0)))
		hw = maxf(hw, lerpf(TRAIL_HALF_WIDTH, APRON_HALF_WIDTH, _bell(dp, 9.5, 22.0)))

		pts[i] = Vector3(flat_pts[i].x, y, flat_pts[i].y)
		half_widths[i] = hw

	for i in range(SAMPLES):
		var prev_p: Vector3 = pts[(i - 1 + SAMPLES) % SAMPLES]
		var next_p: Vector3 = pts[(i + 1) % SAMPLES]
		tangents[i] = Vector3(next_p.x - prev_p.x, 0.0, next_p.z - prev_p.z).normalized()

	basecamp_pos = pts[basecamp_idx]
	basecamp_fwd = tangents[basecamp_idx]
	creek_pos = pts[creek_idx]
	creek_fwd = tangents[creek_idx]
	pineridge_pos = pts[pineridge_idx]
	pineridge_fwd = tangents[pineridge_idx]
	bridge_pos = pts[bridge_idx]
	bridge_fwd = tangents[bridge_idx]


func _loop_dist(a: float, b: float) -> float:
	var d: float = absf(a - b)
	return minf(d, total_length - d)


func _bell(d: float, inner: float, outer: float) -> float:
	if d <= inner:
		return 1.0
	if d >= outer:
		return 0.0
	var t: float = 1.0 - (d - inner) / maxf(outer - inner, 0.001)
	return t * t * (3.0 - 2.0 * t)


func _build_spatial_grid() -> void:
	_grid.resize(GRID_SIZE * GRID_SIZE)
	for c in range(_grid.size()):
		_grid[c] = PackedInt32Array()
	var cell_sz: float = (WORLD_HALF * 2.0) / float(GRID_SIZE)
	for i in range(SAMPLES):
		var gx: int = clampi(int((pts[i].x + WORLD_HALF) / cell_sz), 0, GRID_SIZE - 1)
		var gz: int = clampi(int((pts[i].z + WORLD_HALF) / cell_sz), 0, GRID_SIZE - 1)
		for oz in range(-2, 3):
			for ox in range(-2, 3):
				var nx: int = gx + ox
				var nz: int = gz + oz
				if nx >= 0 and nx < GRID_SIZE and nz >= 0 and nz < GRID_SIZE:
					var key: int = nz * GRID_SIZE + nx
					var arr: PackedInt32Array = _grid[key]
					if arr.is_empty() or arr[arr.size() - 1] != i:
						arr.append(i)
						_grid[key] = arr


func query(x: float, z: float) -> Dictionary:
	var cell_sz: float = (WORLD_HALF * 2.0) / float(GRID_SIZE)
	var gx: int = clampi(int((x + WORLD_HALF) / cell_sz), 0, GRID_SIZE - 1)
	var gz: int = clampi(int((z + WORLD_HALF) / cell_sz), 0, GRID_SIZE - 1)
	var bucket: PackedInt32Array = _grid[gz * GRID_SIZE + gx]
	var best_d2: float = 1e12
	var best_i: int = 0
	var best_proj := Vector3.ZERO
	var p := Vector2(x, z)

	if bucket.is_empty():
		for i in range(SAMPLES):
			var d2: float = (pts[i].x - x) * (pts[i].x - x) + (pts[i].z - z) * (pts[i].z - z)
			if d2 < best_d2:
				best_d2 = d2; best_i = i; best_proj = pts[i]
	else:
		for k in range(bucket.size()):
			var i: int = bucket[k]
			var a: Vector3 = pts[i]
			var b: Vector3 = pts[(i + 1) % SAMPLES]
			var ab := Vector2(b.x - a.x, b.z - a.z)
			var ab_l2: float = maxf(ab.length_squared(), 1e-6)
			var t: float = clampf((p - Vector2(a.x, a.z)).dot(ab) / ab_l2, 0.0, 1.0)
			var q: Vector3 = a.lerp(b, t)
			var d2: float = (q.x - x) * (q.x - x) + (q.z - z) * (q.z - z)
			if d2 < best_d2:
				best_d2 = d2; best_i = i; best_proj = q

	var dist: float = sqrt(best_d2)
	var hw: float = half_widths[best_i]
	return {
		"dist": dist,
		"idx": best_i,
		"s": cum_len[best_i],
		"road_y": best_proj.y,
		"half_w": hw,
		"closest": best_proj,
		"tangent": tangents[best_i],
	}


func get_bridge_local(x: float, z: float) -> Vector2:
	var rel := Vector3(x - bridge_pos.x, 0.0, z - bridge_pos.z)
	var right := Vector3(-bridge_fwd.z, 0.0, bridge_fwd.x).normalized()
	return Vector2(rel.dot(right), rel.dot(bridge_fwd))


func get_creek_local(x: float, z: float) -> Vector2:
	var rel := Vector3(x - creek_pos.x, 0.0, z - creek_pos.z)
	var right := Vector3(-creek_fwd.z, 0.0, creek_fwd.x).normalized()
	return Vector2(rel.dot(right), rel.dot(creek_fwd))
