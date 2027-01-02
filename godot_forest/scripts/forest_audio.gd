extends Node
class_name ForestAudio

## Procedural warm non-fatiguing forest audio using Godot audio buses:
## Ambience (pine wind + creek rush + birds), Foley (gravel crunch + horn), Engine (-14 dB low-pass purr).

const MIX_RATE: float = 22050.0

var truck: ForestTruck = null
var terrain: ForestTerrain = null
var rain_intensity: float = 0.0
var sfx: ForestSfx = null

var _players: Array[AudioStreamPlayer] = []
var _amb_pb: AudioStreamGeneratorPlayback = null
var _fol_pb: AudioStreamGeneratorPlayback = null
var _eng_pb: AudioStreamGeneratorPlayback = null

var _rng := RandomNumberGenerator.new()
var _wind_lp: float = 0.0
var _creek_lp: float = 0.0
var _rain_lp: float = 0.0
var _gravel_lp: float = 0.0
var _eng_phase: float = 0.0
var _horn_t: float = -1.0
var _horn_phase_a: float = 0.0
var _horn_phase_b: float = 0.0
var _bird_timer: float = 3.2
var _bird_t: float = -1.0
var _bird_phase: float = 0.0
var _bird_base_hz: float = 2400.0
var _time_s: float = 0.0


func _ready() -> void:
	_rng.seed = 202701
	_amb_pb = _make_gen_player("Ambience", -8.0)
	_fol_pb = _make_gen_player("Foley", -9.0)
	_eng_pb = _make_gen_player("Engine", -10.0)
	sfx = ForestSfx.new()
	sfx.name = "ForestSfx"
	add_child(sfx)


func play_sfx(sfx_name: String, vol_db: float = -2.0, pitch: float = 1.0) -> void:
	if sfx != null:
		sfx.play(sfx_name, vol_db, pitch)


func _make_gen_player(bus_name: String, vol_db: float) -> AudioStreamGeneratorPlayback:
	var p := AudioStreamPlayer.new()
	p.name = bus_name + "Player"
	p.bus = bus_name
	p.volume_db = vol_db
	var gen := AudioStreamGenerator.new()
	gen.mix_rate = MIX_RATE
	gen.buffer_length = 0.22
	p.stream = gen
	add_child(p)
	_players.append(p)
	p.play()
	return p.get_stream_playback() as AudioStreamGeneratorPlayback


func _exit_tree() -> void:
	for p in _players:
		if is_instance_valid(p):
			p.stop()
	_amb_pb = null
	_fol_pb = null
	_eng_pb = null


func play_horn() -> void:
	_horn_t = 0.0


func _process(delta: float) -> void:
	_time_s += delta
	_bird_timer -= delta
	if _bird_timer <= 0.0 and _bird_t < 0.0:
		_bird_t = 0.0
		_bird_base_hz = _rng.randf_range(2100.0, 3150.0)
		_bird_timer = _rng.randf_range(5.5, 11.5)

	var spd: float = 0.0
	var grounded: float = 0.0
	var creek_gain: float = 0.04
	var throttle_load: float = 0.0
	if truck != null:
		spd = truck.linear_velocity.length()
		grounded = float(truck.get_grounded_wheel_count()) / 4.0
		throttle_load = Input.get_action_strength("throttle")
		if terrain != null:
			var dc: float = truck.global_position.distance_to(terrain.path.creek_pos)
			var db: float = truck.global_position.distance_to(terrain.path.bridge_pos)
			var dmin: float = minf(dc, db)
			creek_gain = clampf(1.0 - dmin / 38.0, 0.04, 1.0)

	_fill_ambience(creek_gain)
	_fill_foley(spd, grounded)
	_fill_engine(spd, throttle_load)


func _fill_ambience(creek_gain: float) -> void:
	if _amb_pb == null:
		return
	var avail: int = mini(_amb_pb.get_frames_available(), 512)
	for _i in range(avail):
		var wn: float = _rng.randf_range(-1.0, 1.0)
		_wind_lp = lerpf(_wind_lp, wn, 0.018)
		var gust: float = 0.55 + 0.45 * sin(_time_s * 0.27)
		var wind_s: float = _wind_lp * 0.22 * gust

		var cn: float = _rng.randf_range(-1.0, 1.0)
		_creek_lp = lerpf(_creek_lp, cn, 0.14)
		var creek_s: float = _creek_lp * 0.28 * creek_gain

		var rn: float = _rng.randf_range(-1.0, 1.0)
		_rain_lp = lerpf(_rain_lp, rn, 0.34)
		var rain_s: float = _rain_lp * 0.32 * rain_intensity

		var bird_s: float = 0.0
		if _bird_t >= 0.0 and rain_intensity < 0.4:
			_bird_t += 1.0 / MIX_RATE
			var env: float = sin(clampf(_bird_t / 0.24, 0.0, 1.0) * PI)
			var chirp_hz: float = _bird_base_hz + sin(_bird_t * 36.0) * 320.0 - _bird_t * 1400.0
			_bird_phase += TAU * maxf(chirp_hz, 800.0) / MIX_RATE
			bird_s = sin(_bird_phase) * env * 0.08
			if _bird_t > 0.26:
				_bird_t = -1.0

		var out: float = clampf(wind_s + creek_s + rain_s + bird_s, -0.78, 0.78)
		_amb_pb.push_frame(Vector2(out, out * 0.94))


func _fill_foley(spd: float, grounded: float) -> void:
	if _fol_pb == null:
		return
	var avail: int = mini(_fol_pb.get_frames_available(), 512)
	var crunch_amp: float = clampf(spd / 7.2, 0.0, 1.0) * grounded * 0.22
	for _i in range(avail):
		var gn: float = _rng.randf_range(-1.0, 1.0)
		_gravel_lp = lerpf(_gravel_lp, gn, 0.16)
		var gr: float = _gravel_lp * crunch_amp * (0.7 + 0.3 * sin(_time_s * 14.0))

		var hs: float = 0.0
		if _horn_t >= 0.0:
			_horn_t += 1.0 / MIX_RATE
			var henv: float = clampf(_horn_t / 0.02, 0.0, 1.0) * clampf((0.36 - _horn_t) / 0.06, 0.0, 1.0)
			_horn_phase_a += TAU * 392.0 / MIX_RATE
			_horn_phase_b += TAU * 494.0 / MIX_RATE
			hs = (sin(_horn_phase_a) * 0.55 + sin(_horn_phase_b) * 0.45) * henv * 0.38
			if _horn_t > 0.36:
				_horn_t = -1.0

		var out: float = clampf(gr + hs, -0.8, 0.8)
		_fol_pb.push_frame(Vector2(out, out))


func _fill_engine(spd: float, load_v: float) -> void:
	if _eng_pb == null:
		return
	var avail: int = mini(_eng_pb.get_frames_available(), 512)
	var rpm_r: float = truck.rpm_ratio if truck != null else clampf(spd / 7.2, 0.0, 1.0)
	var rpm_hz: float = lerpf(40.0, 128.0, clampf(rpm_r, 0.0, 1.0)) + load_v * 10.0
	var amp: float = lerpf(0.15, 0.30, maxf(rpm_r, load_v * 0.5))
	for _i in range(avail):
		_eng_phase += TAU * rpm_hz / MIX_RATE
		var s: float = (sin(_eng_phase) * 0.62 + sin(_eng_phase * 2.0) * 0.28 + sin(_eng_phase * 0.5) * 0.16) * amp
		_eng_pb.push_frame(Vector2(s, s))
