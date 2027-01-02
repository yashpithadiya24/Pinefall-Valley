extends Node3D
class_name ForestTerrain

## Single unified 201x201 rolling forest terrain ArrayMesh (360x360 m, CW upward normals,
## trimesh layer-1 collider), 6 flattened checkpost pads, creek ford & 2 bridge ravines.

const GRID_RES: int = 201
const WORLD_SIZE: float = 360.0
const WORLD_HALF: float = 180.0

var path: ForestPath = ForestPath.new()
var terrain_mesh: ArrayMesh = null
var terrain_body: StaticBody3D = null
var spawn_transform: Transform3D = Transform3D.IDENTITY
var water_nodes: Dictionary = {}
var bridge_info: Dictionary = {}

var _heights: PackedFloat32Array = PackedFloat32Array()
var _noise_macro := FastNoiseLite.new()
var _noise_detail := FastNoiseLite.new()


func _ready() -> void:
	_noise_macro.seed = 104729; _noise_macro.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	_noise_macro.frequency = 0.017; _noise_macro.fractal_octaves = 4
	_noise_detail.seed = 7919; _noise_detail.noise_type = FastNoiseLite.TYPE_PERLIN
	_noise_detail.frequency = 0.075; _noise_detail.fractal_octaves = 3
	_build_height_field()
	_build_terrain_mesh_and_collider()
	water_nodes = ForestBridgeWater.build_creek_waters(self, path)
	bridge_info = ForestBridgeWater.build_wooden_bridge(self, path)
	_compute_spawn()


func get_natural_height(x: float, z: float) -> float:
	var h: float = 6.0 + _noise_macro.get_noise_2d(x, z) * 7.2 + _noise_detail.get_noise_2d(x, z) * 1.4
	var edge: float = maxf(absf(x), absf(z))
	return h + smoothstep(128.0, 180.0, edge) * 14.0


func _eval_sculpted(x: float, z: float, q: Dictionary) -> Dictionary:
	var nat: float = get_natural_height(x, z)
	var dist: float = q["dist"]; var road_y: float = q["road_y"]; var hw: float = q["half_w"]
	var y: float = lerpf(nat, road_y, 1.0 - smoothstep(hw + 0.55, hw + 6.4, dist))

	# Flatten wide solid aprons around ALL 6 checkposts so buildings, bays & cranes sit flush
	var pad_w: float = 0.0
	for cp in path.checkposts:
		var cp_p: Vector3 = cp["pos"]
		var pw: float = 1.0 - smoothstep(11.0, 18.0, Vector2(x - cp_p.x, z - cp_p.z).length())
		if pw > 0.001:
			y = lerpf(y, cp_p.y, pw); pad_w = maxf(pad_w, pw)

	# Carve shallow creek ford & both bridge ravines
	var cl: Vector2 = path.get_creek_local(x, z)
	var creek_ch: float = (1.0 - smoothstep(2.4, 7.6, absf(cl.y + sin(cl.x * 0.14) * 1.6))) * (1.0 - smoothstep(14.0, 30.0, absf(cl.x)))
	if creek_ch > 0.001:
		y = lerpf(y, minf(y, 0.62 + absf(cl.y) * 0.04), creek_ch * (1.0 - smoothstep(1.2, 4.2, dist) * 0.25))

	var bl1: Vector2 = path.get_bridge_local(x, z)
	var ub1: float = (1.0 - smoothstep(1.5, 4.45, absf(bl1.y))) * (1.0 - smoothstep(14.0, 30.0, absf(bl1.x)))
	if ub1 > 0.001: y = lerpf(y, minf(y, -0.35 + absf(bl1.y) * 0.14), ub1)

	var bl2: Vector2 = path.get_bridge2_local(x, z)
	var ub2: float = (1.0 - smoothstep(1.5, 4.45, absf(bl2.y))) * (1.0 - smoothstep(14.0, 30.0, absf(bl2.x)))
	if ub2 > 0.001: y = lerpf(y, minf(y, 0.28 + absf(bl2.y) * 0.14), ub2)

	var trail_w: float = maxf(1.0 - smoothstep(hw - 0.15, hw + 0.95, dist), pad_w * 0.85)
	if (ub1 > 0.25 and absf(bl1.x) < 3.4) or (ub2 > 0.25 and absf(bl2.x) < 3.4):
		trail_w *= 1.0 - smoothstep(0.25, 0.75, maxf(ub1, ub2))
	var rock_w: float = clampf(creek_ch * 0.85 + maxf(ub1, ub2) * 0.92 + smoothstep(0.28, 0.7, absf(y - nat) * 0.07 * (1.0 - trail_w)), 0.0, 1.0)
	if dist < hw + 0.45 and creek_ch > 0.45: rock_w = maxf(rock_w, 0.52)
	var floor_w: float = maxf(0.0, 1.0 - maxf(trail_w, rock_w * 0.8))
	var damp_rut: float = (1.0 - smoothstep(0.18, 0.58, absf(dist - 0.78))) * trail_w * (0.35 if hw > 2.5 else 1.0)
	if creek_ch > 0.35: damp_rut = maxf(damp_rut, trail_w * 0.75)
	return {"y": y, "splat": Color(trail_w, floor_w, rock_w, damp_rut)}


func _build_height_field() -> void:
	_heights.resize(GRID_RES * GRID_RES)
	var step: float = WORLD_SIZE / float(GRID_RES - 1)
	for gz in range(GRID_RES):
		var z: float = -WORLD_HALF + float(gz) * step
		for gx in range(GRID_RES):
			var x: float = -WORLD_HALF + float(gx) * step
			_heights[gz * GRID_RES + gx] = _eval_sculpted(x, z, path.query(x, z))["y"]


func get_height(x: float, z: float) -> float:
	var step: float = WORLD_SIZE / float(GRID_RES - 1)
	var fx: float = clampf((x + WORLD_HALF) / step, 0.0, float(GRID_RES - 1) - 0.001)
	var fz: float = clampf((z + WORLD_HALF) / step, 0.0, float(GRID_RES - 1) - 0.001)
	var ix: int = int(fx); var iz: int = int(fz); var tx: float = fx - float(ix); var tz: float = fz - float(iz)
	var h00: float = _heights[iz * GRID_RES + ix]; var h10: float = _heights[iz * GRID_RES + ix + 1]
	var h01: float = _heights[(iz + 1) * GRID_RES + ix]; var h11: float = _heights[(iz + 1) * GRID_RES + ix + 1]
	return lerpf(lerpf(h00, h10, tx), lerpf(h01, h11, tx), tz)


func get_terrain_normal(x: float, z: float) -> Vector3:
	var e: float = 0.85
	return Vector3(-(get_height(x + e, z) - get_height(x - e, z)), 2.0 * e, -(get_height(x, z + e) - get_height(x, z - e))).normalized()


func _build_terrain_mesh_and_collider() -> void:
	var step: float = WORLD_SIZE / float(GRID_RES - 1)
	var vcount: int = GRID_RES * GRID_RES
	var verts := PackedVector3Array(); verts.resize(vcount)
	var norms := PackedVector3Array(); norms.resize(vcount)
	var uvs := PackedVector2Array(); uvs.resize(vcount)
	var cols := PackedColorArray(); cols.resize(vcount)
	for gz in range(GRID_RES):
		var z: float = -WORLD_HALF + float(gz) * step
		for gx in range(GRID_RES):
			var x: float = -WORLD_HALF + float(gx) * step
			var idx: int = gz * GRID_RES + gx
			verts[idx] = Vector3(x, _heights[idx], z)
			norms[idx] = get_terrain_normal(x, z)
			uvs[idx] = Vector2(float(gx) / float(GRID_RES - 1), float(gz) / float(GRID_RES - 1))
			cols[idx] = _eval_sculpted(x, z, path.query(x, z))["splat"]

	var indices := PackedInt32Array(); indices.resize((GRID_RES - 1) * (GRID_RES - 1) * 6)
	var k: int = 0
	for gz in range(GRID_RES - 1):
		for gx in range(GRID_RES - 1):
			var a: int = gz * GRID_RES + gx; var b: int = a + 1; var c: int = a + GRID_RES; var d: int = c + 1
			indices[k] = a; indices[k + 1] = b; indices[k + 2] = c
			indices[k + 3] = b; indices[k + 4] = d; indices[k + 5] = c
			k += 6

	var arrays: Array = []; arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts; arrays[Mesh.ARRAY_NORMAL] = norms
	arrays[Mesh.ARRAY_TEX_UV] = uvs; arrays[Mesh.ARRAY_COLOR] = cols; arrays[Mesh.ARRAY_INDEX] = indices
	terrain_mesh = ArrayMesh.new()
	terrain_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)

	var mat := ShaderMaterial.new(); mat.shader = load("res://shaders/forest_ground.gdshader")
	mat.set_shader_parameter("albedo_noise_tex", ForestBridgeWater.make_noise_tex(512, 2027, 0.045, false))
	mat.set_shader_parameter("detail_noise_tex", ForestBridgeWater.make_noise_tex(512, 5501, 0.115, false))
	mat.set_shader_parameter("normal_noise_tex", ForestBridgeWater.make_noise_tex(512, 9973, 0.095, true))

	var mi := MeshInstance3D.new(); mi.name = "ForestGroundMesh"; mi.mesh = terrain_mesh
	mi.material_override = mat; mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)

	terrain_body = StaticBody3D.new(); terrain_body.name = "ForestGroundBody"
	terrain_body.collision_layer = 1; terrain_body.collision_mask = 0
	var shape: ConcavePolygonShape3D = terrain_mesh.create_trimesh_shape()
	shape.backface_collision = true
	var cs := CollisionShape3D.new(); cs.shape = shape; terrain_body.add_child(cs)
	add_child(terrain_body)


func _compute_spawn() -> void:
	var p: Vector3 = path.basecamp_pos
	var yaw: float = atan2(path.basecamp_fwd.x, path.basecamp_fwd.z)
	spawn_transform = Transform3D(Basis(Vector3.UP, yaw), Vector3(p.x, get_height(p.x, p.z) + 0.08, p.z))
