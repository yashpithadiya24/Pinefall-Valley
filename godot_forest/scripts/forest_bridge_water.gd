extends RefCounted
class_name ForestBridgeWater

## NoiseTexture2D helpers, flowing creek waters, and 2 flush mossy wooden plank bridges.

static func make_noise_tex(res: int, seed_val: int, freq: float, as_normal: bool) -> NoiseTexture2D:
	var n := FastNoiseLite.new()
	n.seed = seed_val; n.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	n.frequency = freq; n.fractal_octaves = 4
	var tex := NoiseTexture2D.new()
	tex.width = res; tex.height = res; tex.seamless = true; tex.as_normal_map = as_normal
	if as_normal: tex.bump_strength = 4.5
	tex.noise = n
	return tex


static func build_creek_waters(parent: Node3D, path: ForestPath) -> Dictionary:
	var water_mat := ShaderMaterial.new()
	water_mat.shader = load("res://shaders/creek_water.gdshader")
	water_mat.set_shader_parameter("ripple_normal", make_noise_tex(256, 3313, 0.09, true))
	var nodes: Dictionary = {}
	var specs: Array[Dictionary] = [
		{"name": "ShallowCreekWater", "pos": path.creek_pos, "fwd": path.creek_fwd, "y": ForestPath.CREEK_WATER_Y, "w": 46.0, "l": 12.0},
		{"name": "BridgeRavineWater", "pos": path.bridge_pos, "fwd": path.bridge_fwd, "y": ForestPath.BRIDGE_WATER_Y, "w": 46.0, "l": 11.5},
		{"name": "Bridge2RavineWater", "pos": path.bridge2_pos, "fwd": path.bridge2_fwd, "y": ForestPath.BRIDGE2_WATER_Y, "w": 44.0, "l": 11.5},
	]
	for sp in specs:
		var pm := PlaneMesh.new()
		pm.size = Vector2(sp["w"], sp["l"]); pm.subdivide_width = 8; pm.subdivide_depth = 4
		var mi := MeshInstance3D.new()
		mi.name = sp["name"]; mi.mesh = pm; mi.material_override = water_mat
		var f: Vector3 = sp["fwd"]
		mi.position = Vector3(sp["pos"].x, sp["y"], sp["pos"].z)
		mi.rotation.y = atan2(f.x, f.z)
		parent.add_child(mi)
		nodes[sp["name"]] = mi
	return nodes


static func _mount_single_bridge(parent: Node3D, nm: String, pos: Vector3, fwd: Vector3, deck_y: float) -> Dictionary:
	var scene: PackedScene = load("res://assets/models/bridge_segment.glb")
	if scene == null: return {}
	var root := Node3D.new(); root.name = nm
	root.position = Vector3(pos.x, deck_y - 0.96, pos.z)
	root.rotation.y = atan2(fwd.x, fwd.z)
	var vis: Node3D = scene.instantiate()
	vis.scale = Vector3(0.96, 1.0, 1.65)
	root.add_child(vis)

	var sb := StaticBody3D.new(); sb.collision_layer = 1; sb.collision_mask = 0
	var deck := CollisionShape3D.new(); var db := BoxShape3D.new()
	db.size = Vector3(4.0, 0.24, 10.6); deck.shape = db; deck.position = Vector3(0.0, 0.84, 0.0)
	sb.add_child(deck)
	for sx in [-2.02, 2.02]:
		var curb := CollisionShape3D.new(); var cb := BoxShape3D.new()
		cb.size = Vector3(0.24, 0.56, 10.0); curb.shape = cb; curb.position = Vector3(sx, 1.18, 0.0)
		sb.add_child(curb)
	root.add_child(sb)
	parent.add_child(root)
	var planks: Array[Node3D] = []
	for p_nm in ["plank_05", "plank_06"]:
		var pn: Node = vis.find_child(p_nm, true, false)
		if pn is Node3D: planks.append(pn as Node3D)
	return {"root": root, "deck_col": deck, "body": sb, "planks": planks}


static func build_wooden_bridge(parent: Node3D, path: ForestPath) -> Dictionary:
	var b1: Dictionary = _mount_single_bridge(parent, "MossyWoodenBridge", path.bridge_pos, path.bridge_fwd, ForestPath.BRIDGE_DECK_Y)
	_mount_single_bridge(parent, "NorthCreekBridge", path.bridge2_pos, path.bridge2_fwd, ForestPath.BRIDGE2_DECK_Y)
	return b1
