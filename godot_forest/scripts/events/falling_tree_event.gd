extends Node3D
class_name FallingTreeEvent

## Sudden Falling Pine Tree: disguised as a normal upright roadside pine (pine_tree_a.glb)
## until the truck closes within 13.0-17.5 m (scaled by speed). Snaps sharply in ~1.0-1.3 s
## across the 3.4 m trail, tagged "winch_movable" for E Winch dragging.

var trigger_pos: Vector3 = Vector3.ZERO
var trail_fwd: Vector3 = Vector3.FORWARD
var side_sign: float = 1.0
var trigger_dist: float = 15.0
var ctx: Dictionary = {}

var triggered: bool = false
var trunk_body: RigidBody3D = null
var _thud_done: bool = false
var _fall_timer: float = 0.0
var _needles: GPUParticles3D = null


func setup(p_pos: Vector3, p_fwd: Vector3, p_side: float, p_dist: float, p_ctx: Dictionary) -> void:
	trigger_pos = p_pos
	trail_fwd = p_fwd
	side_sign = p_side
	trigger_dist = clampf(p_dist, 13.0, 17.5)
	ctx = p_ctx
	_build_standing_pine()


func get_dynamic_trigger_dist(speed_mps: float) -> float:
	return clampf(12.0 + maxf(speed_mps, 0.0) * 0.9, 13.0, 17.5)


func _build_standing_pine() -> void:
	var right := Vector3(-trail_fwd.z, 0.0, trail_fwd.x).normalized()
	var terrain: ForestTerrain = ctx["terrain"]
	var base_xz: Vector3 = trigger_pos + right * (side_sign * 3.35)
	var gy: float = terrain.get_height(base_xz.x, base_xz.z) - 0.35

	trunk_body = RigidBody3D.new()
	trunk_body.name = "FallenPineTrunk"
	trunk_body.mass = 220.0
	trunk_body.collision_layer = 2
	trunk_body.collision_mask = 7
	trunk_body.freeze = true
	trunk_body.linear_damp = 0.42
	trunk_body.angular_damp = 0.45
	trunk_body.add_to_group("winch_movable")
	trunk_body.position = Vector3(base_xz.x, gy + 0.35, base_xz.z)

	var pmat := PhysicsMaterial.new()
	pmat.friction = 0.72; pmat.bounce = 0.04
	trunk_body.physics_material_override = pmat

	var col := CollisionShape3D.new()
	var cyl_s := CylinderShape3D.new()
	cyl_s.radius = 0.28; cyl_s.height = 7.2
	col.shape = cyl_s; col.position = Vector3(0.0, 3.6, 0.0)
	trunk_body.add_child(col)

	# Disguise as an identical roadside pine_tree_a.glb matching the forest palette
	var pine_sc: PackedScene = load("res://assets/models/pine_tree_a.glb")
	if pine_sc != null:
		var vis: Node3D = pine_sc.instantiate()
		vis.scale = Vector3(1.22, 1.38, 1.22)
		vis.position = Vector3(0.0, -0.35, 0.0)
		for ch in vis.find_children("*", "MeshInstance3D", true, false):
			var mi := ch as MeshInstance3D
			var src_m: Material = mi.get_active_material(0)
			mi.material_override = ForestMeshUtils.make_pine_wind_mat(src_m, mi.name.to_lower() == "trunk")
		trunk_body.add_child(vis)

	add_child(trunk_body)
	_build_needle_burst(Vector3(base_xz.x, gy + 4.8, base_xz.z))


func _build_needle_burst(origin: Vector3) -> void:
	_needles = GPUParticles3D.new()
	_needles.position = origin
	_needles.emitting = false; _needles.one_shot = true; _needles.explosiveness = 0.78
	_needles.amount = 56; _needles.lifetime = 2.0
	var pm := ParticleProcessMaterial.new()
	pm.direction = Vector3(0.0, -0.4, 0.0); pm.spread = 80.0
	pm.initial_velocity_min = 1.6; pm.initial_velocity_max = 4.2
	pm.gravity = Vector3(0.0, -4.8, 0.0)
	_needles.process_material = pm
	var q := QuadMesh.new(); q.size = Vector2(0.12, 0.06)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	m.albedo_color = Color(0.18, 0.34, 0.18)
	q.material = m
	_needles.draw_pass_1 = q
	add_child(_needles)


func trigger_now() -> void:
	if triggered or trunk_body == null:
		return
	triggered = true
	var audio: ForestAudio = ctx["audio"]
	if audio != null:
		audio.play_sfx("wood_creak_crack", 1.2, 1.08)
	if _needles != null:
		_needles.restart(); _needles.emitting = true
	trunk_body.freeze = false
	trunk_body.gravity_scale = 1.65
	var right := Vector3(-trail_fwd.z, 0.0, trail_fwd.x).normalized()
	var fall_dir: Vector3 = -right * side_sign
	var spin_axis: Vector3 = Vector3.UP.cross(fall_dir).normalized()
	trunk_body.apply_impulse(fall_dir * 620.0 + Vector3(0.0, 30.0, 0.0), Vector3(0.0, 4.6, 0.0))
	trunk_body.angular_velocity = spin_axis * 2.15


func _physics_process(delta: float) -> void:
	var truck: ForestTruck = ctx.get("truck", null)
	if truck == null:
		return
	if not triggered:
		var dyn_d: float = get_dynamic_trigger_dist(truck.get_forward_speed())
		if truck.global_position.distance_to(trigger_pos) <= dyn_d:
			trigger_now()
		return
	if not _thud_done:
		_fall_timer += delta
		if _fall_timer >= 1.05:
			_thud_done = true
			if trunk_body != null:
				trunk_body.gravity_scale = 1.0
			var audio: ForestAudio = ctx["audio"]
			var cam: TruckCamera = ctx["cam"]
			if audio != null:
				audio.play_sfx("pine_thud", 2.0, 0.95)
			if cam != null:
				cam.add_shake(0.36)
