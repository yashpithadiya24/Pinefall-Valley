extends RefCounted
class_name ForestMeshUtils

## Shared helpers for extracting GLB mesh parts, building MultiMeshInstance3D batches,
## and constructing cohesive Pacific Northwest granite & wind-sway foliage materials.

static func make_mossy_granite_mat() -> StandardMaterial3D:
	var n := FastNoiseLite.new()
	n.seed = 8011; n.frequency = 0.095; n.fractal_octaves = 3
	var albedo_n := NoiseTexture2D.new()
	albedo_n.width = 256; albedo_n.height = 256; albedo_n.seamless = true; albedo_n.noise = n
	var nrm_tex := NoiseTexture2D.new()
	nrm_tex.width = 256; nrm_tex.height = 256; nrm_tex.seamless = true
	nrm_tex.as_normal_map = true; nrm_tex.bump_strength = 4.2; nrm_tex.noise = n
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.32, 0.36, 0.31)
	mat.albedo_texture = albedo_n
	mat.normal_enabled = true
	mat.normal_texture = nrm_tex
	mat.roughness = 0.86
	mat.metallic = 0.0
	return mat


static func make_pine_wind_mat(src: Material, is_trunk: bool) -> ShaderMaterial:
	var sm := ShaderMaterial.new()
	sm.shader = load("res://shaders/tree_wind.gdshader")
	if is_trunk:
		sm.set_shader_parameter("base_tint", Color(0.24, 0.17, 0.12))
		sm.set_shader_parameter("roughness_val", 0.94)
		sm.set_shader_parameter("backlight_amount", 0.0)
		sm.set_shader_parameter("is_trunk", 1.0)
	else:
		var col := Color(0.14, 0.24, 0.16)
		if src is StandardMaterial3D:
			col = (src as StandardMaterial3D).albedo_color.darkened(0.32)
			col.r *= 0.88
			col.g = minf(col.g * 0.95, 0.34)
			col.b = minf(col.b * 1.15, 0.28)
		sm.set_shader_parameter("base_tint", col)
		sm.set_shader_parameter("roughness_val", 0.86)
		sm.set_shader_parameter("backlight_amount", 0.26)
		sm.set_shader_parameter("is_trunk", 0.0)
	sm.set_shader_parameter("wind_strength", 0.35)
	return sm


static func extract_glb_parts(glb_path: String) -> Array[Dictionary]:
	var scene: PackedScene = load(glb_path)
	if scene == null:
		return []
	var root: Node3D = scene.instantiate()
	var parts: Array[Dictionary] = []
	_collect_meshes(root, Transform3D.IDENTITY, parts)
	root.free()
	return parts


static func _collect_meshes(node: Node, parent_xf: Transform3D, out: Array[Dictionary]) -> void:
	var xf: Transform3D = parent_xf * (node as Node3D).transform if node is Node3D else parent_xf
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		if mi.mesh != null:
			out.append({"name": mi.name.to_lower(), "mesh": mi.mesh, "xf": xf, "mat": mi.get_active_material(0)})
	for ch in node.get_children():
		_collect_meshes(ch, xf, out)


static func spawn_multimesh_parts(parent: Node3D, label: String, parts: Array[Dictionary], xfs: Array[Transform3D], colors: Array[Color], mat_override: Material = null, is_foliage: bool = false, cast_sh: bool = true) -> Array[ShaderMaterial]:
	var tree_mats: Array[ShaderMaterial] = []
	if xfs.is_empty() or parts.is_empty():
		return tree_mats
	for p in parts:
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_colors = not colors.is_empty()
		mm.mesh = p["mesh"]
		mm.instance_count = xfs.size()
		var local_xf: Transform3D = p["xf"]
		for i in range(xfs.size()):
			mm.set_instance_transform(i, xfs[i] * local_xf)
			if mm.use_colors:
				mm.set_instance_color(i, colors[i])
		var mmi := MultiMeshInstance3D.new()
		mmi.name = "%s_%s" % [label, p["name"]]
		mmi.multimesh = mm
		if mat_override != null:
			mmi.material_override = mat_override
		elif is_foliage:
			var tmat: ShaderMaterial = make_pine_wind_mat(p["mat"], p["name"] == "trunk")
			mmi.material_override = tmat
			tree_mats.append(tmat)
		else:
			mmi.material_override = p["mat"].duplicate() if p["mat"] != null else null
		mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if cast_sh else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		parent.add_child(mmi)
	return tree_mats
