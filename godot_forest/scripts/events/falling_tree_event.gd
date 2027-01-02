extends Node3D
class_name FallingTreeEvent

## Dynamic Falling Pine Tree: when truck enters 26-32 m trigger zone, plays wood creak/crack SFX,
## bursts falling pine needles, topples a real RigidBody3D trunk across the 3.4 m trail, and
## tags it "winch_movable" so players can hook E Winch to drag it clear.

var trigger_pos: Vector3 = Vector3.ZERO
var trail_fwd: Vector3 = Vector3.FORWARD
var side_sign: float = 1.0
var trigger_dist: float = 28.0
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
	trigger_dist = p_dist
	ctx = p_ctx
	_build_standing_pine()


func _build_standing_pine() -> void:
	var right := Vector3(-trail_fwd.z, 0.0, trail_fwd.x).normalized()
	var terrain: ForestTerrain = ctx["terrain"]
	var base_xz: Vector3 = trigger_pos + right * (side_sign * 3.15)
	var gy: float = terrain.get_height(base_xz.x, base_xz.z) - 0.15

	trunk_body = RigidBody3D.new()
	trunk_body.name = "FallenPineTrunk"
	trunk_body.mass = 240.0
	trunk_body.collision_layer = 2
	trunk_body.collision_mask = 7
	trunk_body.freeze = true
	trunk_body.linear_damp = 0.45
	trunk_body.angular_damp = 0.55
	trunk_body.add_to_group("winch_movable")
	trunk_body.position = Vector3(base_xz.x, gy + 0.35, base_xz.z)

	var pmat := PhysicsMaterial.new()
	pmat.friction = 0.72
	pmat.bounce = 0.05
	trunk_body.physics_material_override = pmat

	var col := CollisionShape3D.new()
	var cyl_s := CylinderShape3D.new()
	cyl_s.radius = 0.28
	cyl_s.height = 6.8
	col.shape = cyl_s
	col.position = Vector3(0.0, 3.4, 0.0)
	trunk_body.add_child(col)

	var bark := StandardMaterial3D.new()
	bark.albedo_color = Color(0.25, 0.18, 0.12)
	bark.roughness = 0.94
	var mesh_t := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.20; cm.bottom_radius = 0.30; cm.height = 6.8; cm.radial_segments = 10
	mesh_t.mesh = cm; mesh_t.material_override = bark; mesh_t.position = Vector3(0.0, 3.4, 0.0)
	trunk_body.add_child(mesh_t)

	var pine_mat := StandardMaterial3D.new()
	pine_mat.albedo_color = Color(0.16, 0.29, 0.17)
	pine_mat.roughness = 0.88
	for tier in [[3.8, 1.45, 2.2], [5.1, 1.15, 2.1], [6.3, 0.82, 1.9]]:
		var cone := CylinderMesh.new()
		cone.top_radius = 0.04; cone.bottom_radius = tier[1]; cone.height = tier[2]; cone.radial_segments = 8
		var cmi := MeshInstance3D.new()
		cmi.mesh = cone; cmi.material_override = pine_mat; cmi.position = Vector3(0.0, tier[0], 0.0)
		trunk_body.add_child(cmi)

	add_child(trunk_body)
	_build_needle_burst(Vector3(base_xz.x, gy + 4.8, base_xz.z))


func _build_needle_burst(origin: Vector3) -> void:
	_needles = GPUParticles3D.new()
	_needles.position = origin
	_needles.emitting = false
	_needles.one_shot = true
	_needles.explosiveness = 0.72
	_needles.amount = 48
	_needles.lifetime = 2.4
	var pm := ParticleProcessMaterial.new()
	pm.direction = Vector3(0.0, -0.4, 0.0)
	pm.spread = 75.0
	pm.initial_velocity_min = 1.4
	pm.initial_velocity_max = 3.8
	pm.gravity = Vector3(0.0, -4.2, 0.0)
	_needles.process_material = pm
	var q := QuadMesh.new()
	q.size = Vector2(0.12, 0.06)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	m.albedo_color = Color(0.20, 0.36, 0.19)
	q.material = m
	_needles.draw_pass_1 = q
	add_child(_needles)


func trigger_now() -> void:
	if triggered or trunk_body == null:
		return
	triggered = true
	var audio: ForestAudio = ctx["audio"]
	if audio != null:
		audio.play_sfx("wood_creak_crack", 0.5, 0.98)
	if _needles != null:
		_needles.restart()
		_needles.emitting = true
	trunk_body.freeze = false
	var right := Vector3(-trail_fwd.z, 0.0, trail_fwd.x).normalized()
	var fall_dir: Vector3 = -right * side_sign
	var spin_axis: Vector3 = Vector3.UP.cross(fall_dir).normalized()
	trunk_body.apply_impulse(fall_dir * 420.0 + Vector3(0.0, 60.0, 0.0), Vector3(0.0, 4.4, 0.0))
	trunk_body.angular_velocity = spin_axis * 1.45


func _physics_process(delta: float) -> void:
	var truck: ForestTruck = ctx.get("truck", null)
	if truck == null:
		return
	if not triggered:
		if truck.global_position.distance_to(trigger_pos) <= trigger_dist:
			trigger_now()
		return
	if not _thud_done:
		_fall_timer += delta
		if _fall_timer >= 1.15:
			_thud_done = true
			var audio: ForestAudio = ctx["audio"]
			var cam: TruckCamera = ctx["cam"]
			if audio != null:
				audio.play_sfx("pine_thud", 1.5, 0.96)
			if cam != null:
				cam.add_shake(0.32)
