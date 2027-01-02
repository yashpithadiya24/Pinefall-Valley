extends Node3D
class_name MudBogEvent

## Unmistakable 10-14 m long x 3.6 m wide sunken glossy dark-brown mud bog.
## Uses exact oriented bounding box (OBB, ±0.25 m tolerance) — zero invisible drag outside!

var patch_pos: Vector3 = Vector3.ZERO
var trail_fwd: Vector3 = Vector3.FORWARD
var trail_right: Vector3 = Vector3.RIGHT
var bog_length: float = 12.0
var bog_width: float = 3.6
var ctx: Dictionary = {}

var inside_bog: bool = false
var _squelch_cd: float = 0.0
var _splash: GPUParticles3D = null


func setup(p_pos: Vector3, p_fwd: Vector3, p_ctx: Dictionary, p_length: float = 12.0) -> void:
	patch_pos = p_pos
	trail_fwd = Vector3(p_fwd.x, 0.0, p_fwd.z).normalized()
	trail_right = Vector3(-trail_fwd.z, 0.0, trail_fwd.x).normalized()
	bog_length = clampf(p_length, 10.0, 14.0)
	ctx = p_ctx
	_build_visual_stretch()
	_build_mud_particles()


func _build_visual_stretch() -> void:
	var terrain: ForestTerrain = ctx["terrain"]
	var yaw: float = atan2(trail_fwd.x, trail_fwd.z)
	var scene: PackedScene = load("res://assets/models/mud_rut_patch.glb")

	var wet_mat := StandardMaterial3D.new()
	wet_mat.albedo_color = Color(0.16, 0.11, 0.07)
	wet_mat.roughness = 0.22
	wet_mat.metallic = 0.06

	var puddle_mat := StandardMaterial3D.new()
	puddle_mat.albedo_color = Color(0.15, 0.12, 0.08, 0.72)
	puddle_mat.roughness = 0.08
	puddle_mat.metallic = 0.18
	puddle_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA

	# Chain 3-4 overlapping patches seamlessly across bog_length x 3.6 m, each conformed to terrain
	var seg_count: int = 4 if bog_length >= 12.5 else 3
	var seg_len: float = bog_length / float(seg_count)
	var pm := PlaneMesh.new()
	pm.size = Vector2(bog_width * 0.88, seg_len * 1.12)
	for i in range(seg_count):
		var along: float = -bog_length * 0.5 + (float(i) + 0.5) * seg_len
		var sp: Vector3 = patch_pos + trail_fwd * along
		var gy: float = terrain.get_height(sp.x, sp.z) - 0.015
		if scene != null:
			var m: Node3D = scene.instantiate()
			m.position = Vector3(sp.x, gy, sp.z)
			m.rotation.y = yaw
			m.scale = Vector3(bog_width / 4.4, 0.72, (seg_len * 1.18) / 6.0)
			for ch in m.find_children("*", "MeshInstance3D", true, false):
				var mi := ch as MeshInstance3D
				mi.material_override = puddle_mat if mi.name.to_lower().contains("puddle") else wet_mat
			add_child(m)
		var sheen := MeshInstance3D.new()
		sheen.mesh = pm
		sheen.material_override = puddle_mat
		var snrm: Vector3 = terrain.get_terrain_normal(sp.x, sp.z)
		var sx: Vector3 = trail_right.slide(snrm).normalized()
		var sz: Vector3 = sx.cross(snrm).normalized()
		sheen.global_transform = Transform3D(Basis(sx, snrm, sz), Vector3(sp.x, gy + 0.055, sp.z))
		add_child(sheen)


func _build_mud_particles() -> void:
	_splash = GPUParticles3D.new()
	_splash.emitting = false
	_splash.amount = 44
	_splash.lifetime = 0.65
	var pm := ParticleProcessMaterial.new()
	pm.direction = Vector3(0.0, 1.0, 0.0)
	pm.spread = 55.0
	pm.initial_velocity_min = 1.8
	pm.initial_velocity_max = 4.2
	pm.gravity = Vector3(0.0, -9.8, 0.0)
	_splash.process_material = pm
	var q := QuadMesh.new()
	q.size = Vector2(0.13, 0.13)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	m.albedo_color = Color(0.20, 0.13, 0.08, 0.90)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	q.material = m
	_splash.draw_pass_1 = q
	add_child(_splash)


func is_point_inside_obb(world_p: Vector3) -> bool:
	var rel: Vector3 = world_p - patch_pos
	var lf: float = rel.dot(trail_fwd)
	var ls: float = rel.dot(trail_right)
	return absf(lf) <= (bog_length * 0.5 + 0.25) and absf(ls) <= (bog_width * 0.5 + 0.25)


func _exit_tree() -> void:
	var truck: ForestTruck = ctx.get("truck", null)
	if truck != null and is_instance_valid(truck):
		truck.set_in_mud(get_instance_id(), false)


func _physics_process(delta: float) -> void:
	var truck: ForestTruck = ctx.get("truck", null)
	if truck == null:
		return
	var now_in: bool = is_point_inside_obb(truck.global_position)
	if now_in != inside_bog:
		inside_bog = now_in
		truck.set_in_mud(get_instance_id(), inside_bog)
		if inside_bog:
			var audio: ForestAudio = ctx["audio"]
			if audio != null:
				audio.play_sfx("mud_squelch", -0.5, 0.94)
	if inside_bog:
		var moving: bool = truck.get_speed_kmh() > 1.2
		if _splash != null:
			_splash.global_position = truck.global_position + Vector3(0.0, 0.28, 0.0)
			_splash.emitting = moving
		_squelch_cd -= delta
		if moving and _squelch_cd <= 0.0:
			_squelch_cd = 0.55
			var audio: ForestAudio = ctx["audio"]
			if audio != null:
				audio.play_sfx("mud_squelch", -3.0, 1.05)
	elif _splash != null:
		_splash.emitting = false
