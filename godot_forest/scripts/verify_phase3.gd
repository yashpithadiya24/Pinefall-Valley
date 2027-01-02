extends SceneTree

## Headless Phase 3 verification suite:
## 1. All 6 unique checkposts + painted parking bays + cranes grounded cleanly on 360x360 m map.
## 2. All 3 VehicleBody3D trucks (Trail Pickup, Mud Buggy, Timber Truck) pass 90-frame wheel grounding.
## 3. Contract start -> crane load -> delivery unload -> coin payout (+35% survival bonus) -> SaveStore round-trip.
## 4. Scenery density (pines >= 1400, ferns >= 2000), GPS route polyline, accessories & <250 line limits.

func _initialize() -> void:
	var sc: PackedScene = load("res://scenes/LivingForest.tscn")
	if sc == null:
		printerr("FAIL: Could not load LivingForest.tscn"); quit(1); return
	var main := sc.instantiate() as LivingForestMain
	root.add_child(main)
	call_deferred("_run_checks", main)


func _run_checks(main: LivingForestMain) -> void:
	var failures: int = 0
	for _i in range(4): await physics_frame
	main.director._clear_events()

	# CHECK 1: 6 unique checkposts + 6 bays + 6 cranes grounded cleanly on 360x360 m map
	var cp_ids: Array[String] = ["basecamp", "river_stn", "pine_ridge", "timber_mill", "summit", "firewatch"]
	var grounded_cps: int = 0
	for cid in cp_ids:
		var bay: CraneBayController = main.checkposts.bays.get(cid, null)
		var bldg: Node3D = main.checkposts.get_node_or_null("Building_" + cid) as Node3D
		var crane: Node3D = main.checkposts.get_node_or_null("Crane_" + cid) as Node3D
		if bay != null and bldg != null and crane != null:
			var gy: float = main.terrain.get_height(bay.bay_center.x, bay.bay_center.z)
			if absf(bay.global_position.y - gy) < 0.8 and absf(bldg.global_position.y - gy) < 2.2:
				grounded_cps += 1
	var pines: int = int(main.scenery.counts["pines"])
	var ferns: int = int(main.scenery.counts["ferns"])
	print("CHECK 1 [6Checkposts]: grounded=%d/6 pines=%d ferns=%d map=%dm" % [grounded_cps, pines, ferns, int(ForestTerrain.WORLD_SIZE)])
	if grounded_cps != 6 or pines < 1400 or ferns < 2000: failures += 1

	# CHECK 2: All 3 trucks pass 90-frame wheel-contact grounding check
	var truck_results: Array[String] = []
	var all_trucks_ok: bool = true
	for tid in TruckCatalog.TRUCK_ORDER:
		var exp_w: int = (TruckCatalog.TRUCKS[tid]["wheels"] as Array).size()
		main.truck.apply_vehicle_spec(tid, main.save_store, 2)
		main.truck.set_spawn(main.terrain.spawn_transform)
		for _f in range(90): await physics_frame
		var wc: int = main.truck.get_grounded_wheel_count()
		var ok: bool = (wc == exp_w)
		if not ok: all_trucks_ok = false
		truck_results.append("%s=%d/%d" % [tid, wc, exp_w])
	print("CHECK 2 [3Trucks90F]: %s" % ", ".join(truck_results))
	if not all_trucks_ok: failures += 1

	# CHECK 3: Contract start -> crane load -> delivery unload -> payout (+35%) -> SaveStore round-trip
	var tmp_save: String = "user://pinefall_forest_verify.cfg"
	var st := SaveStore.new(); st.coins = 100
	main.contracts.save_store = st
	main.contracts.current_cp = "basecamp"
	main.contracts.refresh_contracts()
	var started: bool = main.contracts.start_contract(0, 0) # SAFE 1x (2 crates)
	var gps_pts: int = main.contracts.get_active_route().size()
	main.contracts._finish_load()
	await physics_frame; await physics_frame
	var payout: Dictionary = main.contracts.complete_active_delivery()
	var pay_ok: bool = (int(payout.get("total", 0)) > 0 and int(payout.get("bonus", 0)) > 0 and st.coins > 100)
	st.unlocked_trucks.append("mud_buggy"); st.upgrades["mud_tires"] = true; st.owned_accessories["roof_lightbar"] = true
	st.equipped_accessories["roof_lightbar"] = true; st.paint_idx = 2
	st.save_to(tmp_save)
	var st2 := SaveStore.new()
	var loaded: bool = st2.load_from(tmp_save)
	var rt_ok: bool = (loaded and st2.coins == st.coins and st2.has_truck("mud_buggy") and st2.has_upgrade("mud_tires") and st2.is_acc_equipped("roof_lightbar") and st2.paint_idx == 2)
	DirAccess.remove_absolute(ProjectSettings.globalize_path(tmp_save))
	print("CHECK 3 [Contract+Save]: started=%s gps_pts=%d total=+%dc bonus=+%dc rt_ok=%s" % [started, gps_pts, int(payout.get("total", 0)), int(payout.get("bonus", 0)), rt_ok])
	if not started or gps_pts < 2 or not pay_ok or not rt_ok: failures += 1

	# CHECK 4: Redesigned UI checks (1-word names, locked preview, part zoom targets, contract map & 1x/2x/3x payouts)
	var names_ok: bool = (
		TruckCatalog.TRUCKS["trail_pickup"]["name"] == "RANGER" and
		TruckCatalog.TRUCKS["mud_buggy"]["name"] == "CRAWLER" and
		TruckCatalog.TRUCKS["timber_truck"]["name"] == "TITAN"
	)
	main.garage.save_store = st
	main.garage.preview_truck("timber_truck")
	var lock_prev_ok: bool = (main.garage.showroom.active_truck_id == "timber_truck" and not st.has_truck("timber_truck"))
	var zoom_ok: bool = true
	for part_id in ["mud_tires", "heavy_winch", "cargo_straps", "roof_lightbar", "snorkel_exhaust", "heavy_bullbar"]:
		if not main.garage.showroom.zoom_to_part(part_id): zoom_ok = false
	main.contracts.refresh_contracts()
	main.contracts_ui.select_contract(2)
	main.contracts_ui._select_risk(0); var p1: int = main.contracts_ui.get_selected_payout_total()
	main.contracts_ui._select_risk(1); var p2: int = main.contracts_ui.get_selected_payout_total()
	main.contracts_ui._select_risk(2); var p3: int = main.contracts_ui.get_selected_payout_total()
	var map_ok: bool = (main.contracts_ui._map_view.to_id == main.contracts.available[2]["to_id"] and p2 > p1 and p3 > p2)
	var router_pts: int = main.terrain.path.get_route_polyline("basecamp", "summit").size()
	var auto_rot_off: bool = (not main.garage.showroom.auto_rotate)
	main.garage.showroom._orbit_yaw = 1.9
	main.garage.showroom.reset_view(true)
	var reset_cam_ok: bool = is_equal_approx(float(main.garage.showroom.get_camera_state()["yaw"]), GarageViewport.HERO_YAW)
	print("CHECK 4 [UI+Showroom]: names=%s locked_prev=%s zoom_ok=%s map_pay=%s (%d/%d/%d) router_pts=%d auto_rot_off=%s cam_reset=%s" % [names_ok, lock_prev_ok, zoom_ok, map_ok, p1, p2, p3, router_pts, auto_rot_off, reset_cam_ok])
	if not names_ok or not lock_prev_ok or not zoom_ok or not map_ok or router_pts < 6 or not auto_rot_off or not reset_cam_ok: failures += 1

	# CHECK 5: Progressive 4-gear acceleration (>3.5 s to reach 20 km/h) + R reset upright
	main.truck.apply_vehicle_spec("trail_pickup", null, 2)
	main.truck.set_spawn(main.terrain.spawn_transform)
	Input.action_press("throttle")
	var t_to_20: float = -1.0
	for f in range(620):
		await physics_frame
		if t_to_20 < 0.0 and main.truck.get_speed_kmh() >= 20.0:
			t_to_20 = float(f) / 60.0
	var top_gear: String = main.truck.current_gear_label
	Input.action_release("throttle")
	main.truck.global_position += Vector3(0.0, 4.0, 0.0)
	main.truck.rotation_degrees = Vector3(180.0, 0.0, 0.0)
	main.truck.reset_to_trail()
	var r_ok: bool = (main.truck.global_transform.basis.y.y > 0.95 and main.truck.linear_velocity.length() < 0.05)
	print("CHECK 5 [4Gear+Reset]: t_to_20=%.2fs gear=%s r_reset_ok=%s" % [t_to_20, top_gear, r_ok])
	if t_to_20 < 3.5 or top_gear != "4" or not r_ok: failures += 1

	# CHECK 6: Line limit guard (< 250 lines across all scripts & shaders)
	var over: int = _check_lines()
	print("CHECK 6 [LineLimits]: over_250=%d" % over)
	if over > 0: failures += 1

	if failures > 0:
		printerr("PHASE 3 VERIFICATION FAILED (%d checks failed)" % failures); quit(1)
	else:
		print("ALL PHASE 3 FULL LIVING FOREST CHECKS PASSED"); quit(0)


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
