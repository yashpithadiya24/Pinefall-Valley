extends RefCounted
class_name TruckCargo

## Spawns and resets 3 real RigidBody3D supply_crate.glb cargo crates inside the pickup bed
## plus warm 3D headlight SpotLight3D beams pointing down local +Z.

static func crate_offsets() -> Array[Vector3]:
	return [
		Vector3(-0.30, 0.96, -1.42),
		Vector3(0.30, 0.96, -1.42),
		Vector3(0.0, 0.96, -0.82),
	]


static func build_headlights(truck: Node3D) -> Array[SpotLight3D]:
	var lights: Array[SpotLight3D] = []
	for sx in [0.54, -0.54]:
		var spot := SpotLight3D.new()
		spot.position = Vector3(sx, 0.78, 1.94)
		spot.rotation_degrees = Vector3(-7.0, 180.0, 0.0) # SpotLight3D faces -Z; rotate to +Z forward
		spot.light_color = Color(1.0, 0.89, 0.68)
		spot.light_energy = 5.8
		spot.spot_range = 36.0
		spot.spot_angle = 36.0
		spot.spot_attenuation = 1.25
		spot.shadow_enabled = false
		truck.add_child(spot)
		lights.append(spot)
	return lights


static func create_crates(truck: Node3D) -> Array[RigidBody3D]:
	var result: Array[RigidBody3D] = []
	var c_scene: PackedScene = load("res://assets/models/supply_crate.glb")
	if c_scene == null:
		return result
	var pmat := PhysicsMaterial.new()
	pmat.friction = 0.88
	pmat.bounce = 0.04
	var offs: Array[Vector3] = crate_offsets()
	for i in range(offs.size()):
		var rb := RigidBody3D.new()
		rb.name = "CargoCrate_%d" % (i + 1)
		rb.mass = 18.0
		rb.collision_layer = 4
		rb.collision_mask = 7
		rb.physics_material_override = pmat
		rb.linear_damp = 0.12
		rb.angular_damp = 0.35
		var cs := CollisionShape3D.new()
		var bs := BoxShape3D.new()
		bs.size = Vector3(0.50, 0.50, 0.50)
		cs.shape = bs
		cs.position = Vector3(0.0, 0.25, 0.0)
		rb.add_child(cs)
		var vis: Node3D = c_scene.instantiate()
		vis.scale = Vector3.ONE * 0.56
		rb.add_child(vis)
		result.append(rb)
		truck.call_deferred("_attach_crate", rb, i)
	return result


static func reset_crates(truck: Node3D, crates: Array[RigidBody3D]) -> void:
	var offs: Array[Vector3] = crate_offsets()
	for i in range(crates.size()):
		var rb: RigidBody3D = crates[i]
		if is_instance_valid(rb) and rb.is_inside_tree():
			rb.global_transform = truck.global_transform * Transform3D(Basis.IDENTITY, offs[i])
			rb.linear_velocity = Vector3.ZERO
			rb.angular_velocity = Vector3.ZERO
