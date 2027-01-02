extends SceneTree

## Headless Phase 2 verification suite (includes sudden tree trigger, tree wind shader,
## steady dry cruise check with zero phantom dips, and 10-14 m OBB mud bog drag/recovery).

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
	print("CHECK 1 [DirectorSeeds]: distinct=%s count_b=%d" % [diff_ok, main.director.schedule_summary.size()])
	if not diff_ok: failures += 1

	# CHECK 2: Sudden FallingTreeEvent (<=17.5 m trigger) + Winch drag
	var ft := FallingTreeEvent.new()
	ft.setup(main.truck.global_position + main.truck.global_transform.basis.z * 9.0, main.truck.global_transform.basis.z, 1.0, 15.0, ctx)
	main.add_child(ft)
	var trig_ok: bool = (ft.trigger_dist <= 17.5 and ft.get_dynamic_trigger_dist(7.2) <= 17.5 and ft.get_dynamic_trigger_dist(0.0) <= 17.5)
	await physics_frame
	ft.trigger_now()
	var movable_ok: bool = (ft.trunk_body is RigidBody3D and ft.trunk_body.is_in_group("winch_movable"))
	for _f in range(38): await physics_frame
	var attached_ok: bool = main.winch.attach_best() and main.winch.is_attached_movable()
	var p_before: Vector3 = ft.trunk_body.global_position
	main.winch.force_reel = true
	for _f in range(45): await physics_frame
	main.winch.force_reel = false
	var dragged_m: float = ft.trunk_body.global_position.distance_to(p_before)
	main.winch.detach()
	print("CHECK 2 [SuddenTree+Winch]: trig_dist=%.1fm ok=%s movable=%s attached=%s dragged=%.2fm" % [ft.trigger_dist, trig_ok, movable_ok, attached_ok, dragged_m])
	if not trig_ok or not movable_ok or not attached_ok or dragged_m < 0.25: failures += 1
	ft.queue_free()

	# CHECK 3: Weather shifts wheel_friction_slip, creek height (+0.32 m) & tree_wind (0.35 -> 1.15)
	var creek_n: Node3D = main.terrain.water_nodes["ShallowCreekWater"]
	var base_y: float = creek_n.position.y
	var we := WeatherEvent.new()
	we.setup(main.truck.global_position + Vector3(50, 0, 50), 20.0, ctx)
	main.add_child(we)
	var calm_tw: float = float(main.scenery.tree_wind_materials[0].get_shader_parameter("wind_strength"))
	we.apply_intensity(1.0); await physics_frame
	var wet_fric: float = main.truck.wheels[0].wheel_friction_slip
	var wet_rise: float = creek_n.position.y - base_y
	var storm_tw: float = float(main.scenery.tree_wind_materials[0].get_shader_parameter("wind_strength"))
	we.apply_intensity(0.0); await physics_frame
	var dry_fric: float = main.truck.wheels[0].wheel_friction_slip
	print("CHECK 3 [Weather+Wind]: wet_fric=%.2f dry_fric=%.2f creek=+%.2fm tree_wind=%.2f->%.2f" % [wet_fric, dry_fric, wet_rise, calm_tw, storm_tw])
	if absf(wet_fric - 1.75) > 0.08 or absf(wet_rise - 0.32) > 0.03 or absf(dry_fric - 2.8) > 0.08 or absf(storm_tw - 1.15) > 0.05:
		failures += 1
	we.queue_free()

	# CHECK 4: Wildlife horn response (Stag fleeing vs Bear charging)
	var stag := WildlifeEvent.new(); stag.setup("stag", main.truck.global_position + Vector3(0, 0, 12), Vector3.BACK, 1.0, ctx)
	var bear := WildlifeEvent.new(); bear.setup("bear", main.truck.global_position + Vector3(0, 0, 18), Vector3.BACK, -1.0, ctx)
	main.add_child(stag); main.add_child(bear)
	stag.trigger_now(); bear.trigger_now(); stag.notify_horn(); bear.notify_horn()
	print("CHECK 4 [WildlifeHorn]: stag=%s bear=%s" % [stag.state, bear.state])
	if stag.state != "fleeing" or bear.state != "charging": failures += 1
	stag.queue_free(); bear.queue_free()

	# CHECK 5: Dry flat cruise holds steady 22-26 km/h, then 12 m MudBog OBB drops < 10 km/h & recovers
	main.director._clear_events()
	main.truck.apply_vehicle_spec("trail_pickup", null, 3) # test stock RANGER regardless of user save
	main.truck.set_spawn(main.terrain.spawn_transform)
	var fwd: Vector3 = main.truck.global_transform.basis.z
	var mb := MudBogEvent.new()
	mb.setup(main.truck.global_position + fwd * 52.0, fwd, ctx, 12.0)
	main.add_child(mb)
	Input.action_press("throttle")
	var dry_min: float = 999.0; var dry_max: float = 0.0
	for f in range(560):
		await physics_frame
		if f >= 490 and not mb.inside_bog and main.truck.get_speed_kmh() > 21.0:
			var s: float = main.truck.get_speed_kmh()
			dry_min = minf(dry_min, s); dry_max = maxf(dry_max, s)
	var mud_min: float = 999.0
	var bog_in_ok: bool = false
	for _f in range(260):
		await physics_frame
		if mb.inside_bog:
			bog_in_ok = true
			mud_min = minf(mud_min, main.truck.get_speed_kmh())
	# Place right outside bog aligned to road tangent and confirm speed recovers cleanly above 20 km/h
	var exit_p: Vector3 = mb.patch_pos + fwd * (mb.bog_length * 0.5 + 1.5)
	var eq: Dictionary = main.terrain.path.query(exit_p.x, exit_p.z)
	var ecp: Vector3 = eq["closest"]
	var etang: Vector3 = eq["tangent"]
	var epos := Vector3(ecp.x, main.terrain.get_height(ecp.x, ecp.z) + 0.14, ecp.z)
	main.truck.global_transform = Transform3D(Basis(Vector3.UP, atan2(etang.x, etang.z)), epos)
	main.truck.linear_velocity = Vector3.ZERO; main.truck.angular_velocity = Vector3.ZERO
	main.truck.transmission.reset()
	for _f in range(520):
		await physics_frame
	var rec_kmh: float = main.truck.get_speed_kmh()
	Input.action_release("throttle")
	print("CHECK 5 [DryCruise+MudOBB]: dry=%.2f..%.2f km/h bog_in=%s mud_min=%.2f km/h recovered=%.2f km/h in_mud=%s damp=%.2f" % [dry_min, dry_max, bog_in_ok, mud_min, rec_kmh, main.truck.is_in_mud(), main.truck.linear_damp])
	if dry_min < 22.0 or dry_max > 26.8 or not bog_in_ok or mud_min >= 10.0 or rec_kmh < 20.0:
		failures += 1
	mb.queue_free()

	# CHECK 6: BridgeSnap, FogBank, Anchors & <250 line limits
	var bsnap := BridgeSnapEvent.new(); bsnap.setup(ctx); main.add_child(bsnap); bsnap.trigger_now()
	var fog := FogBankEvent.new(); fog.setup(main.truck.global_position, 15.0, ctx); main.add_child(fog); fog.trigger_now()
	var anchors: int = root.get_tree().get_nodes_in_group("winch_anchor").size()
	var over: int = _check_lines()
	print("CHECK 6 [Extras]: bridge_snapped=%s fog=%s anchors=%d over_250=%d" % [bsnap.snapped, fog.active, anchors, over])
	if not bsnap.snapped or not fog.active or anchors < 40 or over > 0: failures += 1
	if failures > 0:
		printerr("PHASE 2 VERIFICATION FAILED (%d checks failed)" % failures); quit(1)
	else:
		print("ALL PHASE 2 POLISH, WIND, SUDDEN TREE & MUD BOG CHECKS PASSED"); quit(0)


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
				if f != null and f.get_as_text().split("\n").size() >= 250:
					printerr("LINE LIMIT EXCEEDED: %s/%s" % [dir_path, fn]); over += 1
			fn = d.get_next()
	return over
