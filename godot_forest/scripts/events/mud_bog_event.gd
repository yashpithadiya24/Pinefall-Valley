extends Node3D
class_name MudBogEvent

## Hidden Mud Sinkhole / Soft Bog: places dark glossy mud_rut_patch.glb patches in trail hollows.
## Driving inside plays squelching SFX, emits mud splash particles, drops friction to 1.35 & adds drag.

var patch_pos: Vector3 = Vector3.ZERO
var trail_fwd: Vector3 = Vector3.FORWARD
var bog_radius: float = 3.2
var ctx: Dictionary = {}

var inside_bog: bool = false
var _squelch_cd: float = 0.0
var _splash: GPUParticles3D = null


func setup(p_pos: Vector3, p_fwd: Vector3, p_ctx: Dictionary) -> void:
	patch_pos = p_pos
	trail_fwd = p_fwd
	ctx = p_ctx
	var terrain: ForestTerrain = ctx["terrain"]
	var gy: float = terrain.get_height(p_pos.x, p_pos.z) - 0.03
	var scene: PackedScene = load("res://assets/models/mud_rut_patch.glb")
	if scene != null:
		var m: Node3D = scene.instantiate()
		m.position = Vector3(p_pos.x, gy, p_pos.z)
		m.rotation.y = atan2(p_fwd.x, p_fwd.z)
		m.scale = Vector3(0.84, 0.65, 1.35)
		add_child(m)
	_build_mud_particles()


func _build_mud_particles() -> void:
	_splash = GPUParticles3D.new()
	_splash.emitting = false
	_splash.amount = 36
	_splash.lifetime = 0.65
	var pm := ParticleProcessMaterial.new()
	pm.direction = Vector3(0.0, 1.0, 0.0)
	pm.spread = 58.0
	pm.initial_velocity_min = 1.6
	pm.initial_velocity_max = 3.8
	pm.gravity = Vector3(0.0, -9.8, 0.0)
	_splash.process_material = pm
	var q := QuadMesh.new()
	q.size = Vector2(0.11, 0.11)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	m.albedo_color = Color(0.24, 0.16, 0.10, 0.85)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	q.material = m
	_splash.draw_pass_1 = q
	add_child(_splash)


func _physics_process(delta: float) -> void:
	var truck: ForestTruck = ctx.get("truck", null)
	if truck == null:
		return
	var d2: float = Vector2(truck.global_position.x - patch_pos.x, truck.global_position.z - patch_pos.z).length()
	var now_in: bool = d2 < bog_radius
	if now_in != inside_bog:
		inside_bog = now_in
		if inside_bog:
			truck.mud_friction_cap = 1.35
			truck.mud_extra_damp = 2.4
			var audio: ForestAudio = ctx["audio"]
			if audio != null:
				audio.play_sfx("mud_squelch", -1.5, 0.96)
		else:
			truck.mud_friction_cap = 9.9
			truck.mud_extra_damp = 0.0
	if inside_bog:
		var moving: bool = truck.get_speed_kmh() > 1.8
		if _splash != null:
			_splash.global_position = truck.global_position + Vector3(0.0, 0.28, 0.0)
			_splash.emitting = moving
		_squelch_cd -= delta
		if moving and _squelch_cd <= 0.0:
			_squelch_cd = 0.65
			var audio: ForestAudio = ctx["audio"]
			if audio != null:
				audio.play_sfx("mud_squelch", -4.0, 1.04)
	elif _splash != null:
		_splash.emitting = false
