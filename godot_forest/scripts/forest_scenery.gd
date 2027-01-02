extends Node3D
class_name ForestScenery

## Cathedral-dense Pacific Northwest forest using single-draw-call MultiMeshInstance3D batches.
## 760+ mossy pines (>=2.5 m from centerline, >=3.6 m trunk spacing), 1,350+ arching ferns,
## bushes, grass tufts, damp mossy stones & cliff boulders, creek details, and wildlife.

var counts: Dictionary = {"pines": 0, "ferns": 0, "bushes": 0, "stones": 0, "boulders": 0}
var min_trunk_dist: float = 999.0
var trunk_positions: PackedVector3Array = PackedVector3Array()
var fern_material: ShaderMaterial = null

var _terrain: ForestTerrain = null
var _rng := RandomNumberGenerator.new()
var _tree_hash: Dictionary = {}
var _granite_mat: StandardMaterial3D = null


func populate(terrain: ForestTerrain) -> void:
	_terrain = terrain
	_rng.seed = 424242
	_granite_mat = ForestMeshUtils.make_mossy_granite_mat()
	_populate_pines()
	_populate_ferns_and_undergrowth()
	_populate_stones_and_boulders()
	_populate_mud_and_wildlife()


func _is_checkpost_zone(x: float, z: float) -> bool:
	var p2 := Vector2(x, z)
	var bc := Vector2(_terrain.path.basecamp_pos.x, _terrain.path.basecamp_pos.z)
	var pr := Vector2(_terrain.path.pineridge_pos.x, _terrain.path.pineridge_pos.z)
	return p2.distance_to(bc) < 13.5 or p2.distance_to(pr) < 13.5


func _can_place_tree(x: float, z: float, min_gap: float) -> bool:
	if _is_checkpost_zone(x, z):
		return false
	var cell: Vector2i = Vector2i(int(floor(x / 4.0)), int(floor(z / 4.0)))
	for oz in range(-1, 2):
		for ox in range(-1, 2):
			var k := Vector2i(cell.x + ox, cell.y + oz)
			if _tree_hash.has(k):
				var arr: Array = _tree_hash[k]
				for p in arr:
					if (p.x - x) * (p.x - x) + (p.y - z) * (p.y - z) < min_gap * min_gap:
						return false
	return true


func _record_tree(x: float, z: float) -> void:
	var cell := Vector2i(int(floor(x / 4.0)), int(floor(z / 4.0)))
	if not _tree_hash.has(cell):
		_tree_hash[cell] = []
	_tree_hash[cell].append(Vector2(x, z))


func _populate_pines() -> void:
	var xfs_a: Array[Transform3D] = []; var cols_a: Array[Color] = []
	var xfs_b: Array[Transform3D] = []; var cols_b: Array[Color] = []
	var trunk_body := StaticBody3D.new()
	trunk_body.name = "RoadsideTrunkColliders"
	trunk_body.collision_layer = 1; trunk_body.collision_mask = 0
	var trunk_shape := CylinderShape3D.new()
	trunk_shape.radius = 0.28; trunk_shape.height = 6.0

	# Pass 1: Canopy tunnel pines packed tightly along BOTH sides (2.65-5.8 m from centerline)
	for i in range(0, ForestPath.SAMPLES, 1):
		var cp: Vector3 = _terrain.path.pts[i]
		var tang: Vector3 = _terrain.path.tangents[i]
		var right := Vector3(-tang.z, 0.0, tang.x)
		var hw: float = _terrain.path.half_widths[i]
		for side in [-1.0, 1.0]:
			var off: float = maxf(hw + 1.45, 3.35) + _rng.randf_range(0.0, 2.6)
			var p: Vector3 = cp + right * (side * off) + tang * _rng.randf_range(-1.2, 1.2)
			if absf(p.x) > 114.0 or absf(p.z) > 114.0: continue
			var q: Dictionary = _terrain.path.query(p.x, p.z)
			if q["dist"] < maxf(q["half_w"] + 1.25, 3.25): continue
			var bl: Vector2 = _terrain.path.get_bridge_local(p.x, p.z)
			if absf(bl.y) < 3.6 and absf(bl.x) < 6.0: continue
			if not _can_place_tree(p.x, p.z, 3.65): continue
			_add_pine(p.x, p.z, q["dist"], xfs_a, cols_a, xfs_b, cols_b, trunk_body, trunk_shape)

	# Pass 2: Deep forest fill across 230x230 m to reach 780+ cathedral-dense pines
	var tries: int = 0
	while (xfs_a.size() + xfs_b.size()) < 800 and tries < 5200:
		tries += 1
		var x: float = _rng.randf_range(-114.0, 114.0)
		var z: float = _rng.randf_range(-114.0, 114.0)
		var q: Dictionary = _terrain.path.query(x, z)
		if q["dist"] < maxf(q["half_w"] + 1.45, 3.35): continue
		var cl: Vector2 = _terrain.path.get_creek_local(x, z)
		if absf(cl.y) < 3.4 and absf(cl.x) < 22.0: continue
		var bl: Vector2 = _terrain.path.get_bridge_local(x, z)
		if absf(bl.y) < 3.8 and absf(bl.x) < 20.0: continue
		if not _can_place_tree(x, z, 3.75): continue
		_add_pine(x, z, q["dist"], xfs_a, cols_a, xfs_b, cols_b, trunk_body, trunk_shape)

	add_child(trunk_body)
	ForestMeshUtils.spawn_multimesh_parts(self, "PineA", ForestMeshUtils.extract_glb_parts("res://assets/models/pine_tree_a.glb"), xfs_a, cols_a, null, true, true)
	ForestMeshUtils.spawn_multimesh_parts(self, "PineB", ForestMeshUtils.extract_glb_parts("res://assets/models/pine_tree_b.glb"), xfs_b, cols_b, null, true, true)
	counts["pines"] = xfs_a.size() + xfs_b.size()


func _add_pine(x: float, z: float, road_dist: float, xfs_a: Array[Transform3D], cols_a: Array[Color], xfs_b: Array[Transform3D], cols_b: Array[Color], trunk_body: StaticBody3D, trunk_shape: CylinderShape3D) -> void:
	_record_tree(x, z)
	trunk_positions.append(Vector3(x, 0.0, z))
	min_trunk_dist = minf(min_trunk_dist, road_dist)
	var gy: float = _terrain.get_height(x, z) - 0.35
	var sc_y: float = _rng.randf_range(1.18, 2.28)
	var sc_xz: float = sc_y * _rng.randf_range(0.84, 1.06)
	var basis := Basis(Vector3.UP, _rng.randf_range(0.0, TAU)).scaled(Vector3(sc_xz, sc_y, sc_xz))
	var xf := Transform3D(basis, Vector3(x, gy, z))
	var shade: float = _rng.randf_range(0.76, 1.18)
	var tint := Color(0.82 * shade, 1.0 * shade, 0.86 * shade)
	if _rng.randf() < 0.55:
		xfs_a.append(xf); cols_a.append(tint)
	else:
		xfs_b.append(xf); cols_b.append(tint)
	if road_dist <= 6.0:
		var cs := CollisionShape3D.new()
		cs.shape = trunk_shape
		cs.position = Vector3(x, gy + 3.0, z)
		trunk_body.add_child(cs)
		var anchor := Node3D.new()
		anchor.position = Vector3(x, gy + 1.15, z)
		anchor.add_to_group("winch_anchor")
		add_child(anchor)


func _populate_ferns_and_undergrowth() -> void:
	var fern_mesh: ArrayMesh = FernMeshBuilder.build_fern_mesh()
	var fern_mat := ShaderMaterial.new()
	fern_mat.shader = load("res://shaders/foliage_wind.gdshader")
	fern_mat.set_shader_parameter("base_tint", Color(1.0, 1.0, 1.0))
	fern_mat.set_shader_parameter("wind_strength", 0.075)
	fern_mat.set_shader_parameter("wind_speed", 1.8)
	fern_mat.set_shader_parameter("backlight_amount", 0.38)
	fern_mat.set_shader_parameter("height_factor", 0.72)
	fern_material = fern_mat

	var fern_xfs: Array[Transform3D] = []; var fern_cols: Array[Color] = []
	var bush_xfs: Array[Transform3D] = []; var bush_cols: Array[Color] = []
	var grass_xfs: Array[Transform3D] = []; var grass_cols: Array[Color] = []

	for i in range(0, ForestPath.SAMPLES, 1):
		var cp: Vector3 = _terrain.path.pts[i]
		var tang: Vector3 = _terrain.path.tangents[i]
		var right := Vector3(-tang.z, 0.0, tang.x)
		var hw: float = _terrain.path.half_widths[i]
		var is_apron: bool = hw > 2.5
		if _is_checkpost_zone(cp.x, cp.z):
			continue
		for side in [-1.0, 1.0]:
			var count_per: int = 1 if is_apron else 2
			for _k in range(count_per):
				var off: float = hw + _rng.randf_range(0.05, 2.75)
				var p: Vector3 = cp + right * (side * off) + tang * _rng.randf_range(-0.9, 0.9)
				var q: Dictionary = _terrain.path.query(p.x, p.z)
				if q["dist"] < q["half_w"] - 0.05: continue
				var bl: Vector2 = _terrain.path.get_bridge_local(p.x, p.z)
				var end_a: float = Vector2(bl.x, bl.y - ForestPath.BRIDGE_SPAN_HALF).length()
				var end_b: float = Vector2(bl.x, bl.y + ForestPath.BRIDGE_SPAN_HALF).length()
				if (absf(bl.y) < 5.2 and absf(bl.x) < 3.0) or end_a < 2.2 or end_b < 2.2: continue
				var gy: float = _terrain.get_height(p.x, p.z) - 0.14
				var sc: float = _rng.randf_range(0.85, 1.55)
				fern_xfs.append(Transform3D(Basis(Vector3.UP, _rng.randf_range(0.0, TAU)).scaled(Vector3(sc, sc * _rng.randf_range(0.85, 1.2), sc)), Vector3(p.x, gy, p.z)))
				fern_cols.append(Color(_rng.randf_range(0.82, 1.08), _rng.randf_range(0.92, 1.15), _rng.randf_range(0.78, 1.02)))
			if _rng.randf() < 0.45:
				var bp: Vector3 = cp + right * (side * (hw + _rng.randf_range(1.1, 4.2))) + tang * _rng.randf_range(-1.2, 1.2)
				var bq: Dictionary = _terrain.path.query(bp.x, bp.z)
				if bq["dist"] > bq["half_w"] + 0.55:
					var bsc: float = _rng.randf_range(0.9, 1.65)
					bush_xfs.append(Transform3D(Basis(Vector3.UP, _rng.randf_range(0.0, TAU)).scaled(Vector3(bsc, bsc * 0.92, bsc)), Vector3(bp.x, _terrain.get_height(bp.x, bp.z) - 0.25, bp.z)))
					bush_cols.append(Color(0.24, 0.42, 0.24).lightened(_rng.randf_range(0.0, 0.14)))
			if _rng.randf() < 0.72:
				var gp: Vector3 = cp + right * (side * (hw + _rng.randf_range(-0.08, 1.85)))
				var gbl: Vector2 = _terrain.path.get_bridge_local(gp.x, gp.z)
				if absf(gbl.y) < ForestPath.BRIDGE_SPAN_HALF + 2.2 and absf(gbl.x) < 3.2: continue
				var gsc: float = _rng.randf_range(0.8, 1.45)
				grass_xfs.append(Transform3D(Basis(Vector3.UP, _rng.randf_range(0.0, TAU)).scaled(Vector3(gsc, gsc * 1.15, gsc)), Vector3(gp.x, _terrain.get_height(gp.x, gp.z) - 0.10, gp.z)))
				grass_cols.append(Color(0.24, 0.41, 0.21).lightened(_rng.randf_range(0.0, 0.16)))

	var fpart: Array[Dictionary] = [{"name": "fronds", "mesh": fern_mesh, "xf": Transform3D.IDENTITY, "mat": null}]
	ForestMeshUtils.spawn_multimesh_parts(self, "Ferns", fpart, fern_xfs, fern_cols, fern_mat, false, false)

	var bmat := fern_mat.duplicate() as ShaderMaterial
	bmat.set_shader_parameter("wind_strength", 0.04)
	ForestMeshUtils.spawn_multimesh_parts(self, "Bushes", ForestMeshUtils.extract_glb_parts("res://assets/models/bush_cluster.glb"), bush_xfs, bush_cols, bmat, false, true)
	ForestMeshUtils.spawn_multimesh_parts(self, "Grass", ForestMeshUtils.extract_glb_parts("res://assets/models/grass_tuft.glb"), grass_xfs, grass_cols, fern_mat, false, false)
	counts["ferns"] = fern_xfs.size(); counts["bushes"] = bush_xfs.size()


func _populate_stones_and_boulders() -> void:
	var stone_xfs: Array[Transform3D] = []; var boulder_xfs: Array[Transform3D] = []
	for i in range(0, ForestPath.SAMPLES, 2):
		var cp: Vector3 = _terrain.path.pts[i]
		var tang: Vector3 = _terrain.path.tangents[i]
		var right := Vector3(-tang.z, 0.0, tang.x)
		var hw: float = _terrain.path.half_widths[i]
		for side in [-1.0, 1.0]:
			if _rng.randf() < 0.72:
				var p: Vector3 = cp + right * (side * (hw + _rng.randf_range(-0.22, 1.35)))
				var sc: float = _rng.randf_range(0.55, 1.25)
				stone_xfs.append(Transform3D(Basis(Vector3.UP, _rng.randf_range(0.0, TAU)).scaled(Vector3(sc, sc * 0.62, sc)), Vector3(p.x, _terrain.get_height(p.x, p.z) - 0.12, p.z)))
	for _b in range(110):
		var x: float = _rng.randf_range(-98.0, 98.0); var z: float = _rng.randf_range(-98.0, 98.0)
		var q: Dictionary = _terrain.path.query(x, z)
		var cl: Vector2 = _terrain.path.get_creek_local(x, z)
		var near_creek: bool = absf(cl.y) < 5.5 and absf(cl.x) < 22.0
		if q["dist"] < q["half_w"] + (0.6 if near_creek else 1.8): continue
		var sc: float = _rng.randf_range(0.65, 1.55)
		boulder_xfs.append(Transform3D(Basis(Vector3.UP, _rng.randf_range(0.0, TAU)).scaled(Vector3(sc, sc * _rng.randf_range(0.65, 1.15), sc)), Vector3(x, _terrain.get_height(x, z) - 0.35, z)))

	ForestMeshUtils.spawn_multimesh_parts(self, "TrailStones", ForestMeshUtils.extract_glb_parts("res://assets/models/roadside_stone.glb"), stone_xfs, [], _granite_mat, false, false)
	ForestMeshUtils.spawn_multimesh_parts(self, "MossyBoulders", ForestMeshUtils.extract_glb_parts("res://assets/models/cliff_rock.glb"), boulder_xfs, [], _granite_mat, false, true)
	counts["stones"] = stone_xfs.size(); counts["boulders"] = boulder_xfs.size()


func _populate_mud_and_wildlife() -> void:
	for idx in [64, 155, 212, 340, 412]:
		var p: Vector3 = _terrain.path.pts[idx]
		var tang: Vector3 = _terrain.path.tangents[idx]
		var mud: Node3D = (load("res://assets/models/mud_rut_patch.glb") as PackedScene).instantiate()
		mud.position = Vector3(p.x, _terrain.get_height(p.x, p.z) - 0.04, p.z)
		mud.rotation.y = atan2(tang.x, tang.z)
		mud.scale = Vector3(0.76, 0.55, 1.0)
		add_child(mud)
	_place_prop("res://assets/models/valley_stag.glb", _terrain.path.pts[110] + Vector3(8.5, 0.0, -4.0), 1.3, 1.15)
	_place_prop("res://assets/models/grizzly_bear.glb", _terrain.path.pts[255] + Vector3(-11.0, 0.0, 6.0), -0.9, 1.12)


func _place_prop(glb_path: String, approx: Vector3, yaw: float, sc: float) -> void:
	var n: Node3D = (load(glb_path) as PackedScene).instantiate()
	n.position = Vector3(approx.x, _terrain.get_height(approx.x, approx.z) - 0.08, approx.z)
	n.rotation.y = yaw; n.scale = Vector3(sc, sc, sc)
	add_child(n)
