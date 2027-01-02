extends RefCounted
class_name TrailRouter

## Real graph-based road pathfinder (Dijkstra over actual ForestPath road waypoints).
## Guarantees both the Dispatch Board Map and GPS Minimap follow winding roads—never straight lines.

var _nodes: PackedVector2Array = PackedVector2Array()
var _adj: Array = []          # Array of Array[Dictionary{to, w}]
var _cp_nodes: Dictionary = {} # cp_id -> node_idx
var _cache: Dictionary = {}


func build_from_path(path: ForestPath) -> void:
	_nodes.clear(); _adj.clear(); _cp_nodes.clear(); _cache.clear()
	# Subsample routes densely (~6-10 m per node) while stitching shared junction points cleanly
	var step_loop: int = 8
	var step_spur: int = 4
	for ri in range(path.routes.size()):
		var rt: Dictionary = path.routes[ri]
		var rpts: PackedVector3Array = rt["pts"]
		var closed: bool = bool(rt["closed"])
		var step: int = step_loop if ri == 0 else step_spur
		var idxs: Array[int] = []
		var i: int = 0
		while i < rpts.size():
			idxs.append(_add_or_merge(Vector2(rpts[i].x, rpts[i].z), 4.5))
			i += step
		if not closed and rpts.size() > 1:
			idxs.append(_add_or_merge(Vector2(rpts[rpts.size() - 1].x, rpts[rpts.size() - 1].z), 4.5))
		for k in range(idxs.size() - 1):
			_link(idxs[k], idxs[k + 1])
		if closed and idxs.size() >= 2:
			_link(idxs[idxs.size() - 1], idxs[0])

	for cp in path.checkposts:
		var p: Vector3 = cp["pos"]
		_cp_nodes[str(cp["id"])] = _nearest_node(Vector2(p.x, p.z))


func _add_or_merge(pt: Vector2, merge_r: float) -> int:
	var r2: float = merge_r * merge_r
	for i in range(_nodes.size()):
		if _nodes[i].distance_squared_to(pt) <= r2:
			return i
	var id: int = _nodes.size()
	_nodes.append(pt)
	_adj.append([])
	return id


func _link(a: int, b: int) -> void:
	if a == b: return
	var d: float = _nodes[a].distance_to(_nodes[b])
	for e in _adj[a]:
		if e["to"] == b: return
	_adj[a].append({"to": b, "w": d})
	_adj[b].append({"to": a, "w": d})


func _nearest_node(pt: Vector2) -> int:
	var best_i: int = 0; var best_d2: float = 1e18
	for i in range(_nodes.size()):
		var d2: float = _nodes[i].distance_squared_to(pt)
		if d2 < best_d2: best_d2 = d2; best_i = i
	return best_i


func get_route_polyline(from_id: String, to_id: String) -> PackedVector2Array:
	var key: String = from_id + "->" + to_id
	if _cache.has(key):
		return _cache[key]
	if not _cp_nodes.has(from_id) or not _cp_nodes.has(to_id):
		return PackedVector2Array()
	var start: int = int(_cp_nodes[from_id])
	var goal: int = int(_cp_nodes[to_id])
	var n: int = _nodes.size()
	var dist := PackedFloat32Array(); dist.resize(n)
	var prev := PackedInt32Array(); prev.resize(n)
	var used := PackedByteArray(); used.resize(n)
	for i in range(n): dist[i] = 1e18; prev[i] = -1; used[i] = 0
	dist[start] = 0.0

	for _iter in range(n):
		var u: int = -1; var best: float = 1e18
		for i in range(n):
			if used[i] == 0 and dist[i] < best:
				best = dist[i]; u = i
		if u == -1 or u == goal: break
		used[u] = 1
		for e in _adj[u]:
			var v: int = int(e["to"])
			var nd: float = dist[u] + float(e["w"])
			if nd < dist[v]:
				dist[v] = nd; prev[v] = u

	var rev: Array[Vector2] = []
	var cur: int = goal
	while cur != -1:
		rev.append(_nodes[cur])
		cur = prev[cur]
	rev.reverse()
	var out := PackedVector2Array(rev)
	_cache[key] = out
	return out
