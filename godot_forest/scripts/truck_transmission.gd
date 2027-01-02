extends RefCounted
class_name TruckTransmission

## Weighty 4-gear progressive off-road transmission (R / N / 1 / 2 / 3 / 4)
## with 0.18 s shift pauses, live rpm_ratio (0..1), and ~7.5-9 s 0->top ramp.

const SHIFT_PAUSE_S: float = 0.18
const GEAR_MAX_KMH: Array[float] = [7.0, 14.0, 21.0, 28.0]
const GEAR_ACCEL_MPS2: Array[float] = [1.52, 1.32, 1.12, 0.92]

var gear: int = 0                 # -1=R, 0=N, 1..4
var current_gear_label: String = "N"
var rpm_ratio: float = 0.12
var shift_timer: float = 0.0
var throttle_sm: float = 0.0
var _env_mps: float = 0.0


func reset() -> void:
	gear = 0; current_gear_label = "N"; rpm_ratio = 0.12
	shift_timer = 0.0; throttle_sm = 0.0; _env_mps = 0.0


func step(delta: float, thr: float, rev: float, fwd_mps: float, max_mps: float, in_mud: bool, shift_cb: Callable) -> Dictionary:
	var spd_kmh: float = absf(fwd_mps) * 3.6
	var want_drive: float = maxf(thr, rev)
	throttle_sm = move_toward(throttle_sm, want_drive, delta * (1.45 if want_drive > throttle_sm else 2.6))

	if shift_timer > 0.0:
		shift_timer = maxf(0.0, shift_timer - delta)
		rpm_ratio = lerpf(rpm_ratio, 0.28, delta * 9.0)
		return {"force_mul": 0.0, "cap_mps": maxf(fwd_mps, 0.0), "brake": 0.0}

	if thr > 0.05:
		var tgt_g: int = 1
		if spd_kmh >= 21.0: tgt_g = 4
		elif spd_kmh >= 14.0: tgt_g = 3
		elif spd_kmh >= 7.0: tgt_g = 2
		if in_mud: tgt_g = 1
		if gear >= 1 and tgt_g != gear and not in_mud:
			gear = tgt_g; shift_timer = SHIFT_PAUSE_S
			current_gear_label = str(gear)
			if shift_cb.is_valid(): shift_cb.call()
			return {"force_mul": 0.0, "cap_mps": maxf(fwd_mps, 0.0), "brake": 0.0}
		if gear != tgt_g:
			gear = tgt_g; current_gear_label = str(gear)

		var rate: float = GEAR_ACCEL_MPS2[gear - 1]
		_env_mps = minf(maxf(_env_mps, maxf(fwd_mps, 0.0)) + rate * throttle_sm * delta, max_mps)
		var g_lo: float = 0.0 if gear == 1 else GEAR_MAX_KMH[gear - 2]
		var g_hi: float = maxf(g_lo + 2.0, minf(GEAR_MAX_KMH[gear - 1], max_mps * 3.6))
		var g_pos: float = clampf((spd_kmh - g_lo) / (g_hi - g_lo), 0.0, 1.0)
		rpm_ratio = lerpf(rpm_ratio, clampf(0.24 + g_pos * 0.72 + throttle_sm * 0.12, 0.18, 1.0), delta * 6.5)

		var err: float = _env_mps - fwd_mps
		var gov: float = clampf(err / 0.22, 0.0, 1.0)
		if in_mud:
			_env_mps = minf(_env_mps, 2.3)
			return {"force_mul": 0.56 * throttle_sm * clampf((2.3 - fwd_mps) / 0.4, 0.0, 1.0), "cap_mps": _env_mps, "brake": 0.0}
		return {"force_mul": throttle_sm * gov, "cap_mps": _env_mps, "brake": 10.0 if fwd_mps > max_mps + 0.18 else 0.0}
	elif rev > 0.05:
		gear = -1; current_gear_label = "R"
		_env_mps = maxf(fwd_mps, 0.0)
		rpm_ratio = lerpf(rpm_ratio, clampf(0.28 + (spd_kmh / 11.0) * 0.55, 0.22, 0.9), delta * 6.0)
		var rgov: float = clampf((3.05 + fwd_mps) / 0.75, 0.0, 1.0)
		return {"force_mul": -0.68 * throttle_sm * rgov, "cap_mps": 3.05, "brake": 0.0}
	else:
		if spd_kmh < 0.8:
			gear = 0; current_gear_label = "N"; _env_mps = 0.0
		else:
			_env_mps = move_toward(_env_mps, maxf(fwd_mps, 0.0), delta * 3.0)
		rpm_ratio = lerpf(rpm_ratio, 0.14, delta * 5.0)
		return {"force_mul": 0.0, "cap_mps": _env_mps, "brake": 10.5}
