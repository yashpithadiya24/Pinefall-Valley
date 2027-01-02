extends Node3D
class_name ForestCheckposts

## Places BASECAMP (basecamp_dock + cargo_crane + bay) and PINE RIDGE (pine_ridge_gatehouse
## + ranger_outpost + cargo_crane + bay) cleanly alongside the widened 7.5 m clearings.

func build_checkposts(terrain: ForestTerrain) -> void:
	var bc_p: Vector3 = terrain.path.basecamp_pos
	var bc_f: Vector3 = terrain.path.basecamp_fwd
	var bc_r := Vector3(-bc_f.z, 0.0, bc_f.x)
	var bc_yaw: float = atan2(bc_f.x, bc_f.z)

	_mount_static("BasecampDock", "res://assets/models/basecamp_dock.glb", bc_p + bc_r * 6.8, bc_yaw + PI * 0.5, Vector3.ONE, terrain, Vector3(10.0, 1.8, 6.0))
	_mount_static("BasecampCrane", "res://assets/models/cargo_crane.glb", bc_p + bc_r * 5.2 + bc_f * 6.8, bc_yaw - 0.6, Vector3.ONE, terrain, Vector3(2.2, 5.2, 2.2))
	_mount_static("BasecampTimber", "res://assets/models/timber_bundle.glb", bc_p - bc_r * 5.4 + bc_f * 3.0, bc_yaw, Vector3.ONE, terrain, Vector3(1.2, 0.9, 2.8))
	_mount_static("BasecampGear", "res://assets/models/camp_gear_pack.glb", bc_p - bc_r * 5.2 - bc_f * 2.2, bc_yaw + 0.4, Vector3.ONE, terrain, Vector3.ZERO)
	_build_parking_bay("BasecampBay", bc_p, bc_yaw, terrain)
	_add_warm_lantern(bc_p + bc_r * 5.2 + Vector3(0.0, 3.1, 0.0))

	var pr_p: Vector3 = terrain.path.pineridge_pos
	var pr_f: Vector3 = terrain.path.pineridge_fwd
	var pr_r := Vector3(-pr_f.z, 0.0, pr_f.x)
	var pr_yaw: float = atan2(pr_f.x, pr_f.z)

	_mount_static("PineRidgeGatehouse", "res://assets/models/pine_ridge_gatehouse.glb", pr_p + pr_r * 6.4, pr_yaw + PI * 0.5, Vector3.ONE, terrain, Vector3(7.0, 4.5, 4.0))
	_mount_static("PineRidgeOutpost", "res://assets/models/ranger_outpost.glb", pr_p - pr_r * 6.6 + pr_f * 3.6, pr_yaw - PI * 0.5, Vector3.ONE, terrain, Vector3(6.2, 4.0, 4.6))
	_mount_static("PineRidgeCrane", "res://assets/models/cargo_crane.glb", pr_p + pr_r * 5.4 - pr_f * 6.4, pr_yaw + 0.9, Vector3.ONE, terrain, Vector3(2.2, 5.2, 2.2))
	_mount_static("PineRidgeTimber", "res://assets/models/timber_bundle.glb", pr_p - pr_r * 5.2 - pr_f * 2.8, pr_yaw + 0.15, Vector3.ONE, terrain, Vector3(1.2, 0.9, 2.8))
	_build_parking_bay("PineRidgeBay", pr_p, pr_yaw, terrain)
	_add_warm_lantern(pr_p + pr_r * 5.2 + Vector3(0.0, 3.4, 0.0))


func _mount_static(node_name: String, glb_path: String, pos: Vector3, yaw: float, sc: Vector3, terrain: ForestTerrain, col_size: Vector3) -> void:
	var scene: PackedScene = load(glb_path)
	if scene == null:
		return
	# Ground at the lowest footprint corner so no dock/crane/cabin ever hovers
	var hx: float = maxf(col_size.x * 0.45, 0.6)
	var hz: float = maxf(col_size.z * 0.45, 0.6)
	var gy: float = terrain.get_height(pos.x, pos.z)
	for ox in [-hx, hx]:
		for oz in [-hz, hz]:
			gy = minf(gy, terrain.get_height(pos.x + ox, pos.z + oz))
	gy -= 0.08
	var n: Node3D = scene.instantiate()
	n.name = node_name
	n.position = Vector3(pos.x, gy, pos.z)
	n.rotation.y = yaw
	n.scale = sc
	add_child(n)
	if col_size != Vector3.ZERO:
		var sb := StaticBody3D.new()
		sb.name = node_name + "_Col"
		sb.collision_layer = 1; sb.collision_mask = 0
		sb.position = Vector3(pos.x, gy + col_size.y * 0.5, pos.z)
		sb.rotation.y = yaw
		var cs := CollisionShape3D.new()
		var box := BoxShape3D.new(); box.size = col_size
		cs.shape = box
		sb.add_child(cs)
		add_child(sb)


func _build_parking_bay(bay_name: String, center: Vector3, yaw: float, terrain: ForestTerrain) -> void:
	var bay := Node3D.new()
	bay.name = bay_name
	var gy: float = terrain.get_height(center.x, center.z) + 0.045
	bay.position = Vector3(center.x, gy, center.z)
	bay.rotation.y = yaw
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.86, 0.72, 0.28, 0.85)
	mat.roughness = 0.88
	var lines: Array[Array] = [
		[Vector3(-1.35, 0.0, 0.0), Vector3(0.10, 0.02, 4.8)],
		[Vector3(1.35, 0.0, 0.0), Vector3(0.10, 0.02, 4.8)],
		[Vector3(0.0, 0.0, 2.4), Vector3(2.8, 0.02, 0.10)],
		[Vector3(0.0, 0.0, -2.4), Vector3(2.8, 0.02, 0.10)],
	]
	for spec in lines:
		var bm := BoxMesh.new(); bm.size = spec[1]
		var mi := MeshInstance3D.new(); mi.mesh = bm; mi.position = spec[0]; mi.material_override = mat
		bay.add_child(mi)
	add_child(bay)


func _add_warm_lantern(pos: Vector3) -> void:
	var omni := OmniLight3D.new()
	omni.position = pos
	omni.light_color = Color(1.0, 0.76, 0.44)
	omni.light_energy = 1.65
	omni.omni_range = 13.0
	omni.shadow_enabled = false
	add_child(omni)
