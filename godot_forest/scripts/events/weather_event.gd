extends Node3D
class_name WeatherEvent

## Flash Canopy Cloudburst & Rising Creek: transitions dappled sun to downpour over 8-12 s,
## ramps fern wind sway 2.5x, drops wheel_friction_slip 2.8 -> 1.75, raises creek +0.32 m,
## spawns rain streaks + thunder SFX, then clears smoothly after 45-65 s.

var trigger_pos: Vector3 = Vector3.ZERO
var trigger_dist: float = 24.0
var hold_duration: float = 52.0
var ramp_duration: float = 10.0
var ctx: Dictionary = {}

var active: bool = false
var intensity: float = 0.0
var fog_contribution: float = 0.0044

var _elapsed: float = 0.0
var _rain: GPUParticles3D = null
var _thunder_cd: float = 4.0
var _base_sun_energy: float = 1.25
var _base_ambient: float = 0.88
var _base_fog: float = 0.0044
var _base_water_y: Dictionary = {}


func setup(p_pos: Vector3, p_hold: float, p_ctx: Dictionary) -> void:
	trigger_pos = p_pos
	hold_duration = p_hold
	ctx = p_ctx
	var sun: DirectionalLight3D = ctx["sun"]
	var env: Environment = ctx["env"]
	var terrain: ForestTerrain = ctx["terrain"]
	if sun != null: _base_sun_energy = sun.light_energy
	if env != null:
		_base_ambient = env.ambient_light_energy
		_base_fog = env.fog_density
	if terrain != null:
		for k in terrain.water_nodes.keys():
			var wn: Node3D = terrain.water_nodes[k]
			_base_water_y[k] = wn.position.y
	_build_rain_particles()


func _build_rain_particles() -> void:
	_rain = GPUParticles3D.new()
	_rain.name = "CanopyRain"
	_rain.emitting = false
	_rain.amount = 360
	_rain.lifetime = 0.72
	_rain.visibility_aabb = AABB(Vector3(-18, -12, -18), Vector3(36, 22, 36))
	var pm := ParticleProcessMaterial.new()
	pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	pm.emission_box_extents = Vector3(16.0, 2.0, 16.0)
	pm.direction = Vector3(-0.08, -1.0, 0.05)
	pm.spread = 4.0
	pm.initial_velocity_min = 16.0
	pm.initial_velocity_max = 22.0
	pm.gravity = Vector3(0.0, -9.8, 0.0)
	_rain.process_material = pm
	var q := QuadMesh.new()
	q.size = Vector2(0.025, 0.72)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.billboard_mode = BaseMaterial3D.BILLBOARD_FIXED_Y
	m.albedo_color = Color(0.76, 0.85, 0.88, 0.42)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	q.material = m
	_rain.draw_pass_1 = q
	add_child(_rain)


func trigger_now() -> void:
	if active:
		return
	active = true
	_elapsed = 0.0
	_thunder_cd = 1.5
	var audio: ForestAudio = ctx["audio"]
	if audio != null:
		audio.play_sfx("thunder_rumble", -1.0, 0.92)


func apply_intensity(v: float) -> void:
	intensity = clampf(v, 0.0, 1.0)
	var sun: DirectionalLight3D = ctx["sun"]
	var env: Environment = ctx["env"]
	var truck: ForestTruck = ctx["truck"]
	var terrain: ForestTerrain = ctx["terrain"]
	var scenery: ForestScenery = ctx["scenery"]
	var audio: ForestAudio = ctx["audio"]

	if sun != null:
		sun.light_energy = lerpf(_base_sun_energy, 0.52, intensity)
	if env != null:
		env.ambient_light_energy = lerpf(_base_ambient, 0.58, intensity)
		fog_contribution = lerpf(_base_fog, 0.0115, intensity)
	if truck != null:
		truck.weather_friction = lerpf(2.8, 1.75, intensity)
	if terrain != null:
		for k in _base_water_y.keys():
			if terrain.water_nodes.has(k):
				(terrain.water_nodes[k] as Node3D).position.y = float(_base_water_y[k]) + 0.32 * intensity
	if scenery != null:
		if scenery.fern_material != null:
			scenery.fern_material.set_shader_parameter("wind_strength", lerpf(0.075, 0.075 * 2.5, intensity))
			scenery.fern_material.set_shader_parameter("wind_speed", lerpf(1.8, 3.2, intensity))
		var tw: float = lerpf(0.35, 1.15, intensity)
		for tm in scenery.tree_wind_materials:
			tm.set_shader_parameter("wind_strength", tw)
	if audio != null:
		audio.rain_intensity = intensity
	if _rain != null:
		_rain.emitting = intensity > 0.08


func _physics_process(delta: float) -> void:
	var truck: ForestTruck = ctx.get("truck", null)
	if truck == null:
		return
	if _rain != null:
		_rain.global_position = truck.global_position + Vector3(0.0, 11.0, 0.0)
	if not active:
		if truck.global_position.distance_to(trigger_pos) <= trigger_dist:
			trigger_now()
		return
	_elapsed += delta
	var target: float = 0.0
	if _elapsed < ramp_duration:
		target = _elapsed / ramp_duration
	elif _elapsed < ramp_duration + hold_duration:
		target = 1.0
	elif _elapsed < ramp_duration * 2.0 + hold_duration:
		target = 1.0 - (_elapsed - ramp_duration - hold_duration) / ramp_duration
	else:
		active = false
		apply_intensity(0.0)
		return
	apply_intensity(target)
	_thunder_cd -= delta
	if _thunder_cd <= 0.0 and target > 0.55:
		_thunder_cd = 16.0
		var audio: ForestAudio = ctx["audio"]
		if audio != null:
			audio.play_sfx("thunder_rumble", -3.0, 0.86)
