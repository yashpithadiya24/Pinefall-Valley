extends Node3D
class_name FogBankEvent

## Sudden Rolling Ground Fog Bank: swells fog_density 0.0044 -> 0.032 (~14 m sightline)
## for 20-30 s as the truck enters a lowland hollow, then lifts cleanly.

var trigger_pos: Vector3 = Vector3.ZERO
var trigger_dist: float = 22.0
var hold_duration: float = 24.0
var ctx: Dictionary = {}

var active: bool = false
var fog_contribution: float = 0.0044
var _elapsed: float = 0.0
var _base_fog: float = 0.0044


func setup(p_pos: Vector3, p_hold: float, p_ctx: Dictionary) -> void:
	trigger_pos = p_pos
	hold_duration = p_hold
	ctx = p_ctx
	var env: Environment = ctx["env"]
	if env != null:
		_base_fog = env.fog_density


func trigger_now() -> void:
	if active:
		return
	active = true
	_elapsed = 0.0


func _physics_process(delta: float) -> void:
	var truck: ForestTruck = ctx.get("truck", null)
	var env: Environment = ctx.get("env", null)
	if truck == null or env == null:
		return
	if not active:
		if truck.global_position.distance_to(trigger_pos) <= trigger_dist:
			trigger_now()
		return
	_elapsed += delta
	var f_t: float = 0.0
	if _elapsed < 6.0:
		f_t = _elapsed / 6.0
	elif _elapsed < 6.0 + hold_duration:
		f_t = 1.0
	elif _elapsed < 12.0 + hold_duration:
		f_t = 1.0 - (_elapsed - 6.0 - hold_duration) / 6.0
	else:
		active = false
		fog_contribution = _base_fog
		return
	fog_contribution = lerpf(_base_fog, 0.032, clampf(f_t, 0.0, 1.0))
