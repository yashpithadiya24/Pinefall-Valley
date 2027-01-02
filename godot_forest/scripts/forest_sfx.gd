extends Node
class_name ForestSfx

## Procedural 22 kHz mono AudioStreamWAV bank on the ducked Foley bus.
## Generates crisp organic SFX in memory (zero disk files): wood creak/crack, pine thud,
## thunder rumble, mud squelch, stag snort, bear growl, plank snap, winch clink & ratchet.

const RATE: int = 22050

var _streams: Dictionary = {}
var _pool: Array[AudioStreamPlayer] = []
var _pool_idx: int = 0
var _rng := RandomNumberGenerator.new()


func _ready() -> void:
	_rng.seed = 90017
	for _i in range(6):
		var p := AudioStreamPlayer.new()
		p.bus = "Foley"
		add_child(p)
		_pool.append(p)
	_streams["wood_creak_crack"] = _gen_creak_crack()
	_streams["pine_thud"] = _gen_thud()
	_streams["thunder_rumble"] = _gen_thunder()
	_streams["mud_squelch"] = _gen_squelch()
	_streams["stag_snort"] = _gen_snort()
	_streams["bear_growl"] = _gen_growl()
	_streams["plank_snap"] = _gen_plank_snap()
	_streams["winch_clink"] = _gen_clink()
	_streams["winch_ratchet"] = _gen_ratchet()
	_streams["crane_beep"] = _gen_beep(920.0, 0.24)
	_streams["strap_click"] = _gen_ratchet()
	_streams["ui_click"] = _gen_beep(660.0, 0.08)
	_streams["shift_clunk"] = _gen_beep(165.0, 0.11)


func _exit_tree() -> void:
	for p in _pool:
		if is_instance_valid(p):
			p.stop()
	_streams.clear()


func play(sfx_name: String, vol_db: float = -2.0, pitch: float = 1.0) -> void:
	if not _streams.has(sfx_name) or _pool.is_empty():
		return
	var p: AudioStreamPlayer = _pool[_pool_idx]
	_pool_idx = (_pool_idx + 1) % _pool.size()
	p.stream = _streams[sfx_name]
	p.volume_db = vol_db
	p.pitch_scale = pitch
	p.play()


func _pack(samples: PackedFloat32Array) -> AudioStreamWAV:
	var bytes := PackedByteArray()
	bytes.resize(samples.size() * 2)
	for i in range(samples.size()):
		var v: int = clampi(int(round(samples[i] * 32000.0)), -32767, 32767)
		bytes.encode_s16(i * 2, v)
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = RATE
	wav.stereo = false
	wav.data = bytes
	return wav


func _gen_creak_crack() -> AudioStreamWAV:
	var n: int = int(RATE * 1.45)
	var out := PackedFloat32Array(); out.resize(n)
	var ph: float = 0.0
	for i in range(n):
		var t: float = float(i) / float(RATE)
		var creak_hz: float = 95.0 + sin(t * 14.0) * 28.0 + t * 40.0
		ph += TAU * creak_hz / float(RATE)
		var c_env: float = clampf(t / 0.12, 0.0, 1.0) * clampf((1.08 - t) / 0.18, 0.0, 1.0)
		var pulse: float = maxf(0.0, sin(t * 24.0))
		var s: float = signf(sin(ph)) * 0.28 * c_env * (0.4 + 0.6 * pulse)
		if t > 0.92:
			var ct: float = t - 0.92
			var crack: float = _rng.randf_range(-1.0, 1.0) * exp(-ct * 22.0)
			var body: float = sin(TAU * (240.0 - ct * 380.0) * ct) * exp(-ct * 16.0)
			s += (crack * 0.72 + body * 0.48)
		out[i] = clampf(s, -0.95, 0.95)
	return _pack(out)


func _gen_thud() -> AudioStreamWAV:
	var n: int = int(RATE * 0.95)
	var out := PackedFloat32Array(); out.resize(n)
	var lp: float = 0.0
	for i in range(n):
		var t: float = float(i) / float(RATE)
		var boom: float = sin(TAU * (68.0 * exp(-t * 4.5) + 26.0) * t) * exp(-t * 4.8) * 0.85
		lp = lerpf(lp, _rng.randf_range(-1.0, 1.0), 0.18)
		var brush: float = lp * exp(-t * 3.4) * 0.35
		out[i] = clampf(boom + brush, -0.95, 0.95)
	return _pack(out)


func _gen_thunder() -> AudioStreamWAV:
	var n: int = int(RATE * 2.8)
	var out := PackedFloat32Array(); out.resize(n)
	var lp: float = 0.0
	for i in range(n):
		var t: float = float(i) / float(RATE)
		lp = lerpf(lp, _rng.randf_range(-1.0, 1.0), 0.028)
		var env: float = clampf(t / 0.18, 0.0, 1.0) * exp(-t * 0.95)
		var roll: float = 0.65 + 0.35 * sin(t * 7.2 + sin(t * 2.3))
		out[i] = clampf(lp * 2.1 * env * roll, -0.92, 0.92)
	return _pack(out)


func _gen_squelch() -> AudioStreamWAV:
	var n: int = int(RATE * 0.42)
	var out := PackedFloat32Array(); out.resize(n)
	var lp: float = 0.0
	for i in range(n):
		var t: float = float(i) / float(RATE)
		lp = lerpf(lp, _rng.randf_range(-1.0, 1.0), 0.08 + 0.12 * sin(t * 34.0))
		var env: float = sin(clampf(t / 0.42, 0.0, 1.0) * PI)
		out[i] = clampf((lp * 0.85 + sin(TAU * (180.0 + sin(t * 42.0) * 90.0) * t) * 0.25) * env, -0.9, 0.9)
	return _pack(out)


func _gen_snort() -> AudioStreamWAV:
	var n: int = int(RATE * 0.48)
	var out := PackedFloat32Array(); out.resize(n)
	var lp: float = 0.0
	for i in range(n):
		var t: float = float(i) / float(RATE)
		lp = lerpf(lp, _rng.randf_range(-1.0, 1.0), 0.32)
		var env1: float = exp(-pow((t - 0.09) / 0.045, 2.0))
		var env2: float = exp(-pow((t - 0.29) / 0.06, 2.0))
		out[i] = clampf(lp * (env1 * 0.72 + env2 * 0.55), -0.9, 0.9)
	return _pack(out)


func _gen_growl() -> AudioStreamWAV:
	var n: int = int(RATE * 1.15)
	var out := PackedFloat32Array(); out.resize(n)
	var lp: float = 0.0; var ph: float = 0.0
	for i in range(n):
		var t: float = float(i) / float(RATE)
		var f: float = 62.0 + sin(t * 28.0) * 14.0 - t * 12.0
		ph += TAU * maxf(f, 38.0) / float(RATE)
		lp = lerpf(lp, _rng.randf_range(-1.0, 1.0), 0.09)
		var env: float = clampf(t / 0.08, 0.0, 1.0) * clampf((1.15 - t) / 0.25, 0.0, 1.0)
		var rasp: float = sin(ph + sin(ph * 2.1) * 1.4) * 0.55 + lp * 0.45
		out[i] = clampf(rasp * env * 0.85, -0.95, 0.95)
	return _pack(out)


func _gen_plank_snap() -> AudioStreamWAV:
	var n: int = int(RATE * 0.58)
	var out := PackedFloat32Array(); out.resize(n)
	for i in range(n):
		var t: float = float(i) / float(RATE)
		var snap: float = _rng.randf_range(-1.0, 1.0) * exp(-t * 34.0) * 0.85
		var wood: float = sin(TAU * (340.0 * exp(-t * 6.0) + 90.0) * t) * exp(-t * 14.0) * 0.55
		var spl: float = (_rng.randf_range(-1.0, 1.0) * exp(-maxf(t - 0.16, 0.0) * 9.0) * 0.35) if t > 0.16 else 0.0
		out[i] = clampf(snap + wood + spl, -0.95, 0.95)
	return _pack(out)


func _gen_clink() -> AudioStreamWAV:
	var n: int = int(RATE * 0.22)
	var out := PackedFloat32Array(); out.resize(n)
	for i in range(n):
		var t: float = float(i) / float(RATE)
		var s: float = (sin(TAU * 1980.0 * t) * 0.45 + sin(TAU * 3140.0 * t) * 0.35 + sin(TAU * 4620.0 * t) * 0.2) * exp(-t * 28.0)
		out[i] = clampf(s, -0.9, 0.9)
	return _pack(out)


func _gen_ratchet() -> AudioStreamWAV:
	var n: int = int(RATE * 0.18)
	var out := PackedFloat32Array(); out.resize(n)
	for i in range(n):
		var t: float = float(i) / float(RATE)
		var click: float = 0.0
		for ct in [0.0, 0.06, 0.12]:
			if t >= ct:
				var dt: float = t - ct
				click += (sin(TAU * 1420.0 * dt) * 0.5 + _rng.randf_range(-1.0, 1.0) * 0.35) * exp(-dt * 85.0)
		out[i] = clampf(click * 0.65, -0.9, 0.9)
	return _pack(out)


func _gen_beep(freq: float, dur: float) -> AudioStreamWAV:
	var n: int = int(RATE * dur)
	var out := PackedFloat32Array(); out.resize(n)
	for i in range(n):
		var t: float = float(i) / float(RATE)
		var env: float = clampf(t / 0.012, 0.0, 1.0) * clampf((dur - t) / 0.025, 0.0, 1.0)
		out[i] = sin(TAU * freq * t) * env * 0.36
	return _pack(out)
