extends RefCounted
class_name ForestPath

## Full 360x360 m 6-checkpost single-track forest network (strictly 3.4 m trail width,
## widening to 7.6 m only at the 6 checkpost pads). Outer loop + river/summit cross spurs.

const TRAIL_HALF_WIDTH: float = 1.70
const APRON_HALF_WIDTH: float = 3.80
const WORLD_HALF: float = 180.0
const GRID_SIZE: int = 30
const CREEK_WATER_Y: float = 1.02
const BRIDGE_WATER_Y: float = 0.52
const BRIDGE_SPAN_HALF: float = 4.65
const BRIDGE_DECK_Y: float = 3.55
const BRIDGE2_DECK_Y: float = 4.20
const BRIDGE2_WATER_Y: float = 1.15
const SAMPLES: int = 512

var pts: PackedVector3Array = PackedVector3Array()       # Route 0 (Main Outer Loop)
var tangents: PackedVector3Array = PackedVector3Array()
var half_widths: PackedFloat32Array = PackedFloat32Array()
var cum_len: PackedFloat32Array = PackedFloat32Array()
var total_length: float = 0.0
var routes: Array[Dictionary] = []                       # Route 0=loop, 1=west-river-east, 2=camp-river-peak
var checkposts: Array[Dictionary] = []                   # id, label, glb, pos, fwd, elev

var basecamp_idx: int = 0
var creek_idx: int = 0
var pineridge_idx: int = 0
var bridge_idx: int = 0

var basecamp_pos: Vector3 = Vector3.ZERO; var basecamp_fwd: Vector3 = Vector3.RIGHT
var creek_pos: Vector3 = Vector3.ZERO; var creek_fwd: Vector3 = Vector3.RIGHT
var pineridge_pos: Vector3 = Vector3.ZERO; var pineridge_fwd: Vector3 = Vector3.FORWARD
var bridge_pos: Vector3 = Vector3.ZERO; var bridge_fwd: Vector3 = Vector3.BACK
var bridge2_pos: Vector3 = Vector3.ZERO; var bridge2_fwd: Vector3 = Vector3.FORWARD

var _all_segs: Array[Dictionary] = []
var _grid: Array = []

const OUTER_CTRL: Array[Vector2] = [
	Vector2(0.0, 118.0),    # 0 BASECAMP (South, exits straight East)
	Vector2(42.0, 118.0),   # 1 straight departure for clean spawn/tests
	Vector2(88.0, 104.0),   # 2 SE fern hollow
	Vector2(118.0, 56.0),   # 3 E approach
	Vector2(116.0, 14.0),   # 4 TIMBER MILL (East)
	Vector2(126.0, -42.0),  # 5 NE climb
	Vector2(90.0, -102.0),  # 6 SUMMIT (North-East)
	Vector2(36.0, -118.0),  # 7 N ridge
	Vector2(-18.0, -118.0), # 8 FIREWATCH (North Peak)
	Vector2(-82.0, -96.0),  # 9 NW descent
	Vector2(-118.0, -44.0), # 10 BRIDGE #1 ravine
	Vector2(-112.0, 12.0),  # 11 PINE RIDGE (West)
	Vector2(-94.0, 72.0),   # 12 SW woods
	Vector2(-52.0, 114.0),  # 13 return bend into BASECAMP
]

const SPUR_EW_CTRL: Array[Vector2] = [
	Vector2(-112.0, 12.0), Vector2(-68.0, 26.0), Vector2(-34.0, 32.0),
	Vector2(6.0, 38.0), Vector2(42.0, 26.0), Vector2(82.0, 20.0), Vector2(116.0, 14.0),
]

const SPUR_SN_CTRL: Array[Vector2] = [
	Vector2(0.0, 118.0), Vector2(-4.0, 82.0), Vector2(6.0, 38.0),
	Vector2(4.0, -8.0), Vector2(-6.0, -56.0), Vector2(-18.0, -118.0),
]

const CP_DEFS: Array[Dictionary] = [
	{"id": "basecamp", "label": "BASECAMP", "glb": "res://assets/models/basecamp_dock.glb", "xz": Vector2(0.0, 118.0), "y": 3.2, "fwd": Vector3(1, 0, 0)},
	{"id": "river_stn", "label": "RIVER STN", "glb": "res://assets/models/river_station_booth.glb", "xz": Vector2(6.0, 38.0), "y": 2.4, "fwd": Vector3(1, 0, 0)},
	{"id": "pine_ridge", "label": "PINE RIDGE", "glb": "res://assets/models/pine_ridge_gatehouse.glb", "xz": Vector2(-112.0, 12.0), "y": 8.6, "fwd": Vector3(0, 0, 1)},
	{"id": "timber_mill", "label": "TIMBER MILL", "glb": "res://assets/models/sawmill_shed.glb", "xz": Vector2(116.0, 14.0), "y": 6.0, "fwd": Vector3(0, 0, -1)},
	{"id": "summit", "label": "SUMMIT", "glb": "res://assets/models/summit_shelter.glb", "xz": Vector2(90.0, -102.0), "y": 12.4, "fwd": Vector3(-1, 0, -0.3)},
	{"id": "firewatch", "label": "FIREWATCH", "glb": "res://assets/models/firewatch_tower.glb", "xz": Vector2(-18.0, -118.0), "y": 14.6, "fwd": Vector3(-1, 0, 0.2)},
]


func _init() -> void:
	for d in CP_DEFS:
		var xz: Vector2 = d["xz"]
		var fwd: Vector3 = (d["fwd"] as Vector3).normalized()
		checkposts.append({"id": d["id"], "label": d["label"], "glb": d["glb"], "pos": Vector3(xz.x, d["y"], xz.y), "fwd": fwd})
	_build_outer_loop()
	_build_spur(SPUR_EW_CTRL, 120, false)
	_build_spur(SPUR_SN_CTRL, 120, true)
	_build_spatial_grid()


func _catmull(p0: Vector2, p1: Vector2, p2: Vector2, p3: Vector2, t: float) -> Vector2:
	var t2: float = t * t; var t3: float = t2 * t
	return 0.5 * ((2.0 * p1) + (-p0 + p2) * t + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2 + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3)


func _elev_for_xz(x: float, z: float, s: float, bridge_pin: bool = false, b_pos: Vector2 = Vector2.ZERO, b_y: float = 0.0) -> float:
	var y: float = 5.4 + sin(s * 0.017) * 1.9 + cos(s * 0.043) * 0.7
	for cp in checkposts:
		var p: Vector3 = cp["pos"]
		y = lerpf(y, p.y, _bell(Vector2(x - p.x, z - p.z).length(), 10.5, 34.0))
	if bridge_pin:
		y = lerpf(y, b_y, _bell(Vector2(x - b_pos.x, z - b_pos.y).length(), 7.4, 22.0))
	# Shallow creek dip along East-West spur near (42, 26)
	y = lerpf(y, 0.72, _bell(Vector2(x - 42.0, z - 26.0).length(), 3.2, 16.0))
	return y


func _half_w_at(x: float, z: float) -> float:
	var hw: float = TRAIL_HALF_WIDTH
	for cp in checkposts:
		var p: Vector3 = cp["pos"]
		hw = maxf(hw, lerpf(TRAIL_HALF_WIDTH, APRON_HALF_WIDTH, _bell(Vector2(x - p.x, z - p.z).length(), 10.0, 22.0)))
	return hw


func _build_outer_loop() -> void:
	var nc: int = OUTER_CTRL.size()
	pts.resize(SAMPLES); tangents.resize(SAMPLES); half_widths.resize(SAMPLES); cum_len.resize(SAMPLES)
	var xz: Array[Vector2] = []; xz.resize(SAMPLES)
	for i in range(SAMPLES):
		var u: float = float(i) / float(SAMPLES) * float(nc)
		var seg: int = int(floor(u)) % nc; var lt: float = u - floor(u)
		xz[i] = _catmull(OUTER_CTRL[(seg - 1 + nc) % nc], OUTER_CTRL[seg], OUTER_CTRL[(seg + 1) % nc], OUTER_CTRL[(seg + 2) % nc], lt)
	basecamp_idx = 0
	bridge_idx = int(round(10.0 / float(nc) * SAMPLES))
	pineridge_idx = int(round(11.0 / float(nc) * SAMPLES))
	var acc: float = 0.0
	for i in range(SAMPLES):
		if i > 0: acc += xz[i].distance_to(xz[i - 1])
		cum_len[i] = acc
		var y: float = _elev_for_xz(xz[i].x, xz[i].y, acc, true, OUTER_CTRL[10], BRIDGE_DECK_Y)
		# Keep first 42 m departing BASECAMP silky flat for predictable launches
		y = lerpf(y, 3.2, _bell(Vector2(xz[i].x - 18.0, xz[i].y - 118.0).length(), 18.0, 34.0))
		pts[i] = Vector3(xz[i].x, y, xz[i].y)
		half_widths[i] = _half_w_at(xz[i].x, xz[i].y)
	total_length = acc + xz[0].distance_to(xz[SAMPLES - 1])
	for i in range(SAMPLES):
		var a: Vector3 = pts[(i - 1 + SAMPLES) % SAMPLES]; var b: Vector3 = pts[(i + 1) % SAMPLES]
		tangents[i] = Vector3(b.x - a.x, 0.0, b.z - a.z).normalized()
		_all_segs.append({"a": pts[i], "b": pts[(i + 1) % SAMPLES], "hw": half_widths[i], "t": tangents[i], "r": 0, "i": i})
	routes.append({"pts": pts, "tangents": tangents, "half_widths": half_widths, "closed": true})
	basecamp_pos = pts[basecamp_idx]; basecamp_fwd = tangents[basecamp_idx]
	bridge_pos = pts[bridge_idx]; bridge_fwd = tangents[bridge_idx]
	pineridge_pos = pts[pineridge_idx]; pineridge_fwd = tangents[pineridge_idx]


func _build_spur(ctrl: Array[Vector2], n_pts: int, has_b2: bool) -> void:
	var sp := PackedVector3Array(); sp.resize(n_pts)
	var st := PackedVector3Array(); st.resize(n_pts)
	var sh := PackedFloat32Array(); sh.resize(n_pts)
	var nc: int = ctrl.size()
	var s_acc: float = 0.0
	for i in range(n_pts):
		var u: float = float(i) / float(n_pts - 1) * float(nc - 1)
		var seg: int = mini(int(floor(u)), nc - 2); var lt: float = u - float(seg)
		var p: Vector2 = _catmull(ctrl[maxi(seg - 1, 0)], ctrl[seg], ctrl[seg + 1], ctrl[mini(seg + 2, nc - 1)], lt)
		if i > 0: s_acc += p.distance_to(Vector2(sp[i - 1].x, sp[i - 1].z))
		var y: float = _elev_for_xz(p.x, p.y, s_acc, has_b2, Vector2(-1.0, -32.0), BRIDGE2_DECK_Y)
		sp[i] = Vector3(p.x, y, p.y); sh[i] = _half_w_at(p.x, p.y)
	for i in range(n_pts):
		var a: Vector3 = sp[maxi(i - 1, 0)]; var b: Vector3 = sp[mini(i + 1, n_pts - 1)]
		st[i] = Vector3(b.x - a.x, 0.0, b.z - a.z).normalized()
		if i < n_pts - 1:
			_all_segs.append({"a": sp[i], "b": sp[i + 1], "hw": sh[i], "t": st[i], "r": routes.size(), "i": i})
	if not has_b2:
		creek_idx = int(n_pts * 0.62)
		creek_pos = Vector3(42.0, 0.72, 26.0); creek_fwd = st[creek_idx]
	else:
		var bi: int = int(n_pts * 0.60)
		bridge2_pos = Vector3(sp[bi].x, BRIDGE2_DECK_Y, sp[bi].z); bridge2_fwd = st[bi]
	routes.append({"pts": sp, "tangents": st, "half_widths": sh, "closed": false})


func _bell(d: float, inner: float, outer: float) -> float:
	if d <= inner: return 1.0
	if d >= outer: return 0.0
	var t: float = 1.0 - (d - inner) / maxf(outer - inner, 0.001)
	return t * t * (3.0 - 2.0 * t)


func _build_spatial_grid() -> void:
	_grid.resize(GRID_SIZE * GRID_SIZE)
	for c in range(_grid.size()): _grid[c] = PackedInt32Array()
	var csz: float = (WORLD_HALF * 2.0) / float(GRID_SIZE)
	for si in range(_all_segs.size()):
		var a: Vector3 = _all_segs[si]["a"]
		var gx: int = clampi(int((a.x + WORLD_HALF) / csz), 0, GRID_SIZE - 1)
		var gz: int = clampi(int((a.z + WORLD_HALF) / csz), 0, GRID_SIZE - 1)
		for oz in range(-1, 2):
			for ox in range(-1, 2):
				var nx: int = gx + ox; var nz: int = gz + oz
				if nx >= 0 and nx < GRID_SIZE and nz >= 0 and nz < GRID_SIZE:
					var k: int = nz * GRID_SIZE + nx
					var arr: PackedInt32Array = _grid[k]; arr.append(si); _grid[k] = arr


func query(x: float, z: float) -> Dictionary:
	var csz: float = (WORLD_HALF * 2.0) / float(GRID_SIZE)
	var gx: int = clampi(int((x + WORLD_HALF) / csz), 0, GRID_SIZE - 1)
	var gz: int = clampi(int((z + WORLD_HALF) / csz), 0, GRID_SIZE - 1)
	var bucket: PackedInt32Array = _grid[gz * GRID_SIZE + gx]
	var best_d2: float = 1e12; var best_si: int = 0; var best_proj := Vector3.ZERO; var p := Vector2(x, z)
	for k in range(bucket.size()):
		var si: int = bucket[k]; var seg: Dictionary = _all_segs[si]
		var a: Vector3 = seg["a"]; var b: Vector3 = seg["b"]
		var ab := Vector2(b.x - a.x, b.z - a.z)
		var t: float = clampf((p - Vector2(a.x, a.z)).dot(ab) / maxf(ab.length_squared(), 1e-6), 0.0, 1.0)
		var q: Vector3 = a.lerp(b, t)
		var d2: float = (q.x - x) * (q.x - x) + (q.z - z) * (q.z - z)
		if d2 < best_d2: best_d2 = d2; best_si = si; best_proj = q
	var bseg: Dictionary = _all_segs[best_si]
	return {"dist": sqrt(best_d2), "idx": int(bseg["i"]), "road_y": best_proj.y, "half_w": float(bseg["hw"]), "closest": best_proj, "tangent": bseg["t"]}


func get_bridge_local(x: float, z: float) -> Vector2:
	var rel := Vector3(x - bridge_pos.x, 0.0, z - bridge_pos.z)
	return Vector2(rel.dot(Vector3(-bridge_fwd.z, 0.0, bridge_fwd.x).normalized()), rel.dot(bridge_fwd))


func get_bridge2_local(x: float, z: float) -> Vector2:
	var rel := Vector3(x - bridge2_pos.x, 0.0, z - bridge2_pos.z)
	return Vector2(rel.dot(Vector3(-bridge2_fwd.z, 0.0, bridge2_fwd.x).normalized()), rel.dot(bridge2_fwd))


func get_creek_local(x: float, z: float) -> Vector2:
	var rel := Vector3(x - creek_pos.x, 0.0, z - creek_pos.z)
	return Vector2(rel.dot(Vector3(-creek_fwd.z, 0.0, creek_fwd.x).normalized()), rel.dot(creek_fwd))


func get_checkpost(cp_id: String) -> Dictionary:
	for cp in checkposts:
		if cp["id"] == cp_id: return cp
	return checkposts[0]


func get_route_polyline(from_id: String, to_id: String) -> PackedVector2Array:
	var a: Vector3 = get_checkpost(from_id)["pos"]; var b: Vector3 = get_checkpost(to_id)["pos"]
	var r: Vector3 = get_checkpost("river_stn")["pos"]
	var line := PackedVector2Array([Vector2(a.x, a.z)])
	if (from_id == "basecamp" and to_id == "firewatch") or (from_id == "firewatch" and to_id == "basecamp") or from_id == "river_stn" or to_id == "river_stn":
		line.append(Vector2(r.x, r.z))
	else:
		line.append(Vector2((a.x + b.x) * 0.52, (a.z + b.z) * 0.52))
	line.append(Vector2(b.x, b.z))
	return line
