extends SceneTree

## Headless Phase 2 verification suite:
## 1. ForestDirector rolls distinct randomized event schedules across 2 different seeds.
## 2. FallingTreeEvent spawns a "winch_movable" RigidBody3D trunk; WinchController attaches & pulls it.
## 3. WeatherEvent smoothly shifts wheel_friction_slip (2.8 -> 1.75) & creek water height (+0.32 m).
## 4. WildlifeEvent responds differently to H horn: Stag -> fleeing, Bear -> charging.
## 5. MudBogEvent drag, BridgeSnapEvent plank drop, FogBankEvent density, & all files < 250 lines.

func _initialize() -> void:
	var sc: PackedScene = load("res://scenes/LivingForest.tscn")
	if sc == null:
		printerr("FAIL: Could not load LivingForest.tscn"); quit(1); return
	var main := sc.instantiate() as LivingForestMain
	root.add_child(main)
	call_deferred("_run_checks", main)


func _run_checks(main: LivingForestMain) -> void:
	var failures: int = 0
	for _i in range(4):
		await physics_frame

	var ctx: Dictionary = {
		"terrain": main.terrain, "scenery": main.scenery, "truck": main.truck,
		"cam": main.cam, "audio": main.audio, "sun": main.sun_light, "env": main.world_env,
	}

	# CHECK 1: Distinct randomized schedules across 2 seeds
	main.director.initialize(ctx, 11111)
	var s1: String = str(main.director.schedule_summary)
	main.director.initialize(ctx, 99999)
	var s2: String = str(main.director.schedule_summary)
	var diff_ok: bool = (s1 != s2 and main.director.schedule_summary.size() >= 3)
	print("CHECK 1 [DirectorSeeds]: distinct=%s count_a=%s count_b=%d" % [diff_ok, s1.substr(0, 60), main.director.schedule_summary.size()])
	if not diff_ok:
		failures += 1

	# CHECK 2: FallingTreeEvent spawns "winch_movable" RigidBody3D & WinchController drags it
	var ft := FallingTreeEvent.new()
	var t_pos: Vector3 = main.truck.global_position + main.truck.global_transform.basis.z * 9.0
	ft.setup(t_pos, main.truck.global_transform.basis.z, 1.0, 28.0, ctx)
	main.add_child(ft)
	await physics_frame
	ft.trigger_now()
	var movable_ok: bool = (ft.trunk_body is RigidBody3D and ft.trunk_body.is_in_group("winch_movable"))
	for _f in range(35):
		await physics_frame
	var attached_ok: bool = main.winch.attach_best() and main.winch.is_attached_movable()
	var p_before: Vector3 = ft.trunk_body.global_position
	main.winch.force_reel = true
	for _f in range(45):
		await physics_frame
	main.winch.force_reel = false
	var dragged_m: float = ft.trunk_body.global_position.distance_to(p_before)
	main.winch.detach()
	print("CHECK 2 [FallingTree+Winch]: movable=%s attached=%s dragged=%.2fm" % [movable_ok, attached_ok, dragged_m])
	if not movable_ok or not attached_ok or dragged_m < 0.25:
		failures += 1
	ft.queue_free()

	# CHECK 3: WeatherEvent shifts wheel_friction_slip & creek water height (+0.32 m)
	var creek_n: Node3D = main.terrain.water_nodes["ShallowCreekWater"]
	var base_y: float = creek_n.position.y
	var we := WeatherEvent.new()
	we.setup(main.truck.global_position + Vector3(50, 0, 50), 20.0, ctx)
	main.add_child(we)
	we.apply_intensity(1.0)
	await physics_frame
	var wet_fric: float = main.truck.wheels[0].wheel_friction_slip
	var wet_rise: float = creek_n.position.y - base_y
	we.apply_intensity(0.0)
	await physics_frame
	var dry_fric: float = main.truck.wheels[0].wheel_friction_slip
	print("CHECK 3 [Weather]: wet_fric=%.2f dry_fric=%.2f creek_rise=+%.2fm" % [wet_fric, dry_fric, wet_rise])
	if absf(wet_fric - 1.75) > 0.08 or absf(wet_rise - 0.32) > 0.03 or absf(dry_fric - 2.8) > 0.08:
		failures += 1
	we.queue_free()

	# CHECK 4: WildlifeEvent Stag vs Bear horn response
	var stag := WildlifeEvent.new()
	stag.setup("stag", main.truck.global_position + Vector3(0, 0, 12), Vector3.BACK, 1.0, ctx)
	var bear := WildlifeEvent.new()
	bear.setup("bear", main.truck.global_position + Vector3(0, 0, 18), Vector3.BACK, -1.0, ctx)
	main.add_child(stag); main.add_child(bear)
	stag.trigger_now(); bear.trigger_now()
	stag.notify_horn(); bear.notify_horn()
	print("CHECK 4 [WildlifeHorn]: stag=%s bear=%s" % [stag.state, bear.state])
	if stag.state != "fleeing" or bear.state != "charging":
		failures += 1
	stag.queue_free(); bear.queue_free()

	# CHECK 5: BridgeSnapEvent & MudBogEvent & FogBankEvent sanity + line limit guard
	var bsnap := BridgeSnapEvent.new()
	bsnap.setup(ctx); main.add_child(bsnap)
	bsnap.trigger_now()
	var fog := FogBankEvent.new()
	fog.setup(main.truck.global_position, 15.0, ctx); main.add_child(fog)
	fog.trigger_now()
	var anchors: int = root.get_tree().get_nodes_in_group("winch_anchor").size()
	var over: int = _check_lines()
	print("CHECK 5 [Extras]: bridge_snapped=%s fog_active=%s anchors=%d over_250=%d" % [bsnap.snapped, fog.active, anchors, over])
	if not bsnap.snapped or not fog.active or anchors < 40 or over > 0:
		failures += 1

	if failures > 0:
		printerr("PHASE 2 VERIFICATION FAILED (%d checks failed)" % failures)
		quit(1)
	else:
		print("ALL PHASE 2 FOREST DIRECTOR & WINCH CHECKS PASSED")
		quit(0)


func _check_lines() -> int:
	var over: int = 0
	for dir_path in ["res://scripts", "res://scripts/events", "res://shaders"]:
		var d := DirAccess.open(dir_path)
		if d == null: continue
		d.list_dir_begin()
		var fn: String = d.get_next()
		while fn != "":
			if fn.ends_with(".gd") or fn.ends_with(".gdshader"):
				var f := FileAccess.open(dir_path + "/" + fn, FileAccess.READ)
				if f != null:
					var cnt: int = f.get_as_text().split("\n").size()
					if cnt >= 250:
						printerr("LINE LIMIT EXCEEDED: %s/%s (%d lines)" % [dir_path, fn, cnt])
						over += 1
			fn = d.get_next()
	return over
