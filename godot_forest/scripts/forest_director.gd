extends Node3D
class_name ForestDirector

## Hidden tension-driven Forest Director: rolls 3-5 unpredictable dynamic events per run
## with zero floating HUD warning banners. Supports configure_seed() for deterministic tests.

var schedule_summary: Array[Dictionary] = []
var falling_tree_events: Array[FallingTreeEvent] = []
var weather_event: WeatherEvent = null
var mud_events: Array[MudBogEvent] = []
var wildlife_events: Array[WildlifeEvent] = []
var bridge_snap_event: BridgeSnapEvent = null
var fog_event: FogBankEvent = null
var ranger_npc: RangerNpc = null

var _ctx: Dictionary = {}
var _seed_val: int = 0


func initialize(p_ctx: Dictionary, p_seed: int = 0) -> void:
	_ctx = p_ctx
	if p_seed == 0:
		var rng_t := RandomNumberGenerator.new(); rng_t.randomize(); _seed_val = rng_t.randi()
	else:
		_seed_val = p_seed
	_roll_schedule()


func _clear_events() -> void:
	for ch in get_children(): ch.queue_free()
	schedule_summary.clear(); falling_tree_events.clear(); mud_events.clear(); wildlife_events.clear()
	weather_event = null; bridge_snap_event = null; fog_event = null; ranger_npc = null


func _pick_slot(rng: RandomNumberGenerator, path: ForestPath, used_indices: Array[int]) -> int:
	for _try in range(40):
		var idx: int = rng.randi_range(64, ForestPath.SAMPLES - 36)
		if absi(idx - path.pineridge_idx) < 28 or absi(idx - path.bridge_idx) < 26: continue
		var ok: bool = true
		for ui in used_indices:
			if absi(idx - ui) < 36: ok = false; break
		if ok: used_indices.append(idx); return idx
	var fallback: int = clampi(80 + used_indices.size() * 48, 40, ForestPath.SAMPLES - 40)
	used_indices.append(fallback); return fallback


func _roll_schedule() -> void:
	_clear_events()
	var rng := RandomNumberGenerator.new(); rng.seed = _seed_val
	var terrain: ForestTerrain = _ctx["terrain"]; var path: ForestPath = terrain.path
	var used: Array[int] = []
	var pool: Array[String] = ["falling_tree", "weather", "mud_bog", "stag", "bear", "fog_bank"]
	for i in range(pool.size() - 1, 0, -1):
		var j: int = rng.randi_range(0, i); var tmp: String = pool[i]; pool[i] = pool[j]; pool[j] = tmp
	var count: int = rng.randi_range(3, 5)
	for k in range(count):
		var ev_type: String = pool[k]
		var idx: int = _pick_slot(rng, path, used)
		var pos: Vector3 = path.pts[idx]; var fwd: Vector3 = path.tangents[idx]
		var side: float = -1.0 if rng.randf() < 0.5 else 1.0
		schedule_summary.append({"type": ev_type, "idx": idx, "side": side})
		match ev_type:
			"falling_tree":
				var ft := FallingTreeEvent.new()
				ft.setup(pos, fwd, side, rng.randf_range(13.0, 17.0), _ctx)
				add_child(ft); falling_tree_events.append(ft)
			"weather":
				weather_event = WeatherEvent.new()
				weather_event.setup(pos, rng.randf_range(45.0, 65.0), _ctx); add_child(weather_event)
			"mud_bog":
				var mb := MudBogEvent.new()
				mb.setup(pos, fwd, _ctx, rng.randf_range(10.0, 14.0)); add_child(mb); mud_events.append(mb)
				if rng.randf() < 0.65:
					var idx2: int = _pick_slot(rng, path, used)
					var mb2 := MudBogEvent.new()
					mb2.setup(path.pts[idx2], path.tangents[idx2], _ctx, rng.randf_range(10.0, 14.0))
					add_child(mb2); mud_events.append(mb2)
			"stag", "bear":
				var wl := WildlifeEvent.new()
				wl.setup(ev_type, pos, fwd, side, _ctx); add_child(wl); wildlife_events.append(wl)
			"fog_bank":
				fog_event = FogBankEvent.new()
				fog_event.setup(pos, rng.randf_range(20.0, 30.0), _ctx); add_child(fog_event)

	if rng.randf() < 0.5:
		bridge_snap_event = BridgeSnapEvent.new(); bridge_snap_event.setup(_ctx); add_child(bridge_snap_event)
		schedule_summary.append({"type": "bridge_snap", "idx": path.bridge_idx, "side": 0.0})
	if rng.randf() < 0.6:
		ranger_npc = RangerNpc.new(); ranger_npc.setup(terrain, _ctx["truck"], rng.randi_range(140, 380))
		add_child(ranger_npc)


func notify_horn() -> void:
	for wl in wildlife_events:
		if is_instance_valid(wl):
			wl.notify_horn()


func _physics_process(_delta: float) -> void:
	var env: Environment = _ctx.get("env", null)
	if env == null:
		return
	var target_fog: float = 0.0044
	if weather_event != null and is_instance_valid(weather_event):
		target_fog = maxf(target_fog, weather_event.fog_contribution)
	if fog_event != null and is_instance_valid(fog_event):
		target_fog = maxf(target_fog, fog_event.fog_contribution)
	env.fog_density = target_fog
