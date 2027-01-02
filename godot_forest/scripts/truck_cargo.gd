extends RefCounted
class_name TruckCargo

## Headlights, accessory mounting (roof_lightbar, snorkel_exhaust, heavy_bullbar),
## paint tint application, and 2/3/4/6 RigidBody3D supply_crate.glb cargo spawning.

static func crate_offsets(count: int = 3, bed_y: float = 0.62, bed_z: float = -1.10) -> Array[Vector3]:
	var y1: float = bed_y + 0.34
	var y2: float = y1 + 0.54
	if count == 2:
		return [Vector3(-0.30, y1, bed_z), Vector3(0.30, y1, bed_z)]
	if count == 3:
		return [Vector3(-0.30, y1, bed_z - 0.32), Vector3(0.30, y1, bed_z - 0.32), Vector3(0.0, y1, bed_z + 0.28)]
	if count == 4:
		return [Vector3(-0.30, y1, bed_z - 0.30), Vector3(0.30, y1, bed_z - 0.30), Vector3(-0.30, y1, bed_z + 0.30), Vector3(0.30, y1, bed_z + 0.30)]
	return [
		Vector3(-0.30, y1, bed_z - 0.30), Vector3(0.30, y1, bed_z - 0.30),
		Vector3(-0.30, y1, bed_z + 0.30), Vector3(0.30, y1, bed_z + 0.30),
		Vector3(-0.28, y2, bed_z), Vector3(0.28, y2, bed_z),
	]


static func build_headlights(truck: Node3D, z_front: float = 1.94, light_y: float = 0.78) -> Array[SpotLight3D]:
	var lights: Array[SpotLight3D] = []
	for sx in [0.54, -0.54]:
		var spot := SpotLight3D.new()
		spot.position = Vector3(sx, light_y, z_front)
		spot.rotation_degrees = Vector3(-7.0, 180.0, 0.0)
		spot.light_color = Color(1.0, 0.89, 0.68)
		spot.light_energy = 5.8
		spot.spot_range = 36.0; spot.spot_angle = 36.0; spot.spot_attenuation = 1.25
		spot.shadow_enabled = false
		truck.add_child(spot); lights.append(spot)
	return lights


static func apply_paint(visual: Node3D, paint_nodes: Array, color: Color) -> void:
	for nm in paint_nodes:
		var found: Node = visual.find_child(str(nm), true, false)
		if found is MeshInstance3D:
			var mi := found as MeshInstance3D
			var mat := StandardMaterial3D.new()
			mat.albedo_color = color
			mat.roughness = 0.42
			mat.metallic = 0.12
			mi.material_override = mat


static func mount_accessories(parent: Node3D, spec: Dictionary, store: SaveStore, target_list: Array[Node3D]) -> SpotLight3D:
	for old in target_list:
		if is_instance_valid(old): old.queue_free()
	target_list.clear()
	if store == null: return null
	var mounts: Dictionary = spec["acc_mounts"]
	var flood: SpotLight3D = null
	for acc_id in TruckCatalog.ACCESSORIES.keys():
		if not store.is_acc_equipped(acc_id) or not mounts.has(acc_id): continue
		var sc: PackedScene = load(TruckCatalog.ACCESSORIES[acc_id]["glb"])
		if sc == null: continue
		var inst: Node3D = sc.instantiate()
		var m_info: Array = mounts[acc_id]
		inst.position = m_info[0]
		inst.scale = Vector3.ONE * float(m_info[1])
		parent.add_child(inst); target_list.append(inst)
		if acc_id == "roof_lightbar":
			flood = SpotLight3D.new()
			flood.position = m_info[0] + Vector3(0.0, 0.12, 0.18)
			flood.rotation_degrees = Vector3(-9.0, 180.0, 0.0)
			flood.light_color = Color(1.0, 0.96, 0.86)
			flood.light_energy = 7.5; flood.spot_range = 52.0; flood.spot_angle = 48.0
			flood.shadow_enabled = false
			parent.add_child(flood); target_list.append(flood)
	return flood


static func create_crates(truck: Node3D, count: int = 3, strapped: bool = false, bed_y: float = 0.62, bed_z: float = -1.10) -> Array[RigidBody3D]:
	var result: Array[RigidBody3D] = []
	var c_scene: PackedScene = load("res://assets/models/supply_crate.glb")
	if c_scene == null: return result
	var pmat := PhysicsMaterial.new()
	pmat.friction = 1.0 if strapped else 0.88
	pmat.bounce = 0.01 if strapped else 0.04
	var offs: Array[Vector3] = crate_offsets(count, bed_y, bed_z)
	for i in range(offs.size()):
		var rb := RigidBody3D.new()
		rb.name = "CargoCrate_%d" % (i + 1)
		rb.mass = 22.0 if strapped else 18.0
		rb.collision_layer = 4; rb.collision_mask = 7
		rb.physics_material_override = pmat
		rb.linear_damp = 0.55 if strapped else 0.12
		rb.angular_damp = 0.85 if strapped else 0.35
		var cs := CollisionShape3D.new(); var bs := BoxShape3D.new(); bs.size = Vector3(0.50, 0.50, 0.50)
		cs.shape = bs; cs.position = Vector3(0.0, 0.25, 0.0); rb.add_child(cs)
		var vis: Node3D = c_scene.instantiate(); vis.scale = Vector3.ONE * 0.56; rb.add_child(vis)
		result.append(rb)
		truck.call_deferred("_attach_crate", rb, i, offs[i])
	return result


static func reset_crates(truck: Node3D, crates: Array[RigidBody3D], bed_y: float = 0.62, bed_z: float = -1.10) -> void:
	var offs: Array[Vector3] = crate_offsets(crates.size(), bed_y, bed_z)
	for i in range(crates.size()):
		var rb: RigidBody3D = crates[i]
		if is_instance_valid(rb) and rb.is_inside_tree() and i < offs.size():
			rb.global_transform = truck.global_transform * Transform3D(Basis.IDENTITY, offs[i])
			rb.linear_velocity = Vector3.ZERO; rb.angular_velocity = Vector3.ZERO
