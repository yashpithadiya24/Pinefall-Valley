extends SceneTree

## Headless Godot 4.7.2 + Jolt Physics verification suite for Phase 1 Living Forest.
## Checks: shaders/resources, road normals y>0.7, tree clearance >=2.4 m, 90-frame 4/4 wheels,
## sustained throttle <=28 km/h, cargo crates, bridge deck, camera modes, horn birds & file length.

func _initialize() -> void:
	var main_sc: PackedScene = load("res://scenes/LivingForest.tscn")
	if main_sc == null:
		printerr("FAIL: Could not load res://scenes/LivingForest.tscn")
		quit(1); return
	var main_node: Node3D = main_sc.instantiate()
	root.add_child(main_node)
	call_deferred("_run_checks", main_node)


func _run_checks(main_node: Node3D) -> void:
	var failures: int = 0
	var main := main_node as LivingForestMain
	if main == null or main.terrain == null or main.scenery == null or main.truck == null:
		printerr("FAIL: Missing core LivingForest nodes")
		quit(1); return

	for _i in range(4):
		await physics_frame

	# CHECK 1: Shaders compile & core resources present
	var shader_paths: Array[String] = [
		"res://shaders/forest_ground.gdshader",
		"res://shaders/foliage_wind.gdshader",
		"res://shaders/creek_water.gdshader",
		"res://shaders/forest_sky.gdshader",
	]
	var bad_shaders: int = 0
	for sp in shader_paths:
		var sh: Shader = load(sp)
		if sh == null or sh.code.is_empty():
			bad_shaders += 1
	print("CHECK 1 [Shaders/Loop]: bad_shaders=%d loop_len=%.1fm" % [bad_shaders, main.terrain.path.total_length])
	if bad_shaders > 0:
		failures += 1

	# CHECK 2: 100% of road-surface terrain normals have y > 0.7
	var terrain: ForestTerrain = main.terrain
	var rm: ArrayMesh = terrain.terrain_mesh
	var arr: Array = rm.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var indices: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var bad_tri: int = 0
	var min_ny: float = 1.0
	for t in range(indices.size() / 3):
		var a: Vector3 = verts[indices[t * 3]]
		var b: Vector3 = verts[indices[t * 3 + 1]]
		var c: Vector3 = verts[indices[t * 3 + 2]]
		var cent: Vector3 = (a + b + c) / 3.0
		var q: Dictionary = terrain.path.query(cent.x, cent.z)
		if q["dist"] <= q["half_w"]:
			var bl: Vector2 = terrain.path.get_bridge_local(cent.x, cent.z)
			var bl2: Vector2 = terrain.path.get_bridge2_local(cent.x, cent.z)
			if (absf(bl.y) < ForestPath.BRIDGE_SPAN_HALF and absf(bl.x) < 2.5) or (absf(bl2.y) < ForestPath.BRIDGE_SPAN_HALF and absf(bl2.x) < 2.5):
				continue # road surface here is a flat wooden bridge deck (normal.y = 1.0)
			# CW winding in Godot -> outward normal is (c - a).cross(b - a)
			var n: Vector3 = (c - a).cross(b - a).normalized()
			min_ny = minf(min_ny, n.y)
			if n.y <= 0.7:
				bad_tri += 1
	print("CHECK 2 [RoadNormals]: verts=%d tris=%d min_ny=%.4f bad=%d" % [verts.size(), indices.size() / 3, min_ny, bad_tri])
	if bad_tri > 0:
		failures += 1

	# CHECK 3: Zero tree trunks within 2.4 m of road centerline + scenery density
	var sc: ForestScenery = main.scenery
	var close_trees: int = 0
	var closest: float = 999.0
	for tp in sc.trunk_positions:
		var q: Dictionary = terrain.path.query(tp.x, tp.z)
		closest = minf(closest, q["dist"])
		if q["dist"] < 2.4:
			close_trees += 1
	print("CHECK 3 [Trees/Scenery]: pines=%d ferns=%d bushes=%d stones=%d boulders=%d min_dist=%.2fm close=%d" % [
		int(sc.counts["pines"]), int(sc.counts["ferns"]), int(sc.counts["bushes"]),
		int(sc.counts["stones"]), int(sc.counts["boulders"]), closest, close_trees
	])
	if close_trees > 0 or int(sc.counts["pines"]) < 700 or int(sc.counts["ferns"]) < 1200:
		failures += 1

	# CHECK 4: 90 physics frames — truck rests stably on trail with 4/4 wheels in contact
	var truck: ForestTruck = main.truck
	var start_y: float = truck.global_position.y
	for _f in range(90):
		await physics_frame
	var end_y: float = truck.global_position.y
	var wc: int = truck.get_grounded_wheel_count()
	var grounded_crates: int = 0
	for cr in truck.crates:
		if is_instance_valid(cr) and cr.global_position.distance_to(truck.global_position) < 2.8:
			grounded_crates += 1
	print("CHECK 4 [90Frames]: start_y=%.2f end_y=%.2f delta=%.2f wheels=%d/4 crates_in_bed=%d/3" % [start_y, end_y, end_y - start_y, wc, grounded_crates])
	if wc != 4 or absf(end_y - start_y) > 1.2 or grounded_crates < 3:
		failures += 1

	# CHECK 5: Sustained full throttle speed stays controlled (<= 28 km/h and > 8 km/h)
	Input.action_press("throttle")
	var peak_kmh: float = 0.0
	for _t in range(280):
		await physics_frame
		peak_kmh = maxf(peak_kmh, truck.get_speed_kmh())
	Input.action_release("throttle")
	var end_dist: float = truck.global_position.distance_to(terrain.path.basecamp_pos)
	print("CHECK 5 [SpeedGovernor]: peak_kmh=%.2f traveled=%.1fm" % [peak_kmh, end_dist])
	if peak_kmh > 28.0 or peak_kmh < 8.0:
		failures += 1

	# CHECK 6: Bridge deck collider, camera cycling, horn bird launch & line-count guard
	var space := truck.get_world_3d().direct_space_state
	var bf: Vector3 = terrain.path.bridge_pos + Vector3(0.0, 3.0, 0.0)
	var bhit: Dictionary = space.intersect_ray(PhysicsRayQueryParameters3D.create(bf, terrain.path.bridge_pos + Vector3(0.0, -1.0, 0.0), 1))
	var b_ok: bool = (not bhit.is_empty() and absf(bhit["position"].y - ForestPath.BRIDGE_DECK_Y) < 0.25)

	var c1: String = main.cam.cycle_mode()
	var c2: String = main.cam.cycle_mode()
	var c3: String = main.cam.cycle_mode()
	var cam_ok: bool = (c1 == "Cockpit" and c2 == "Hood" and c3 == "Chase")

	var before_b: int = main.bird_launches
	truck.trigger_horn()
	var horn_ok: bool = (main.bird_launches == before_b + 1)

	var over_limit: int = _check_line_limits()
	print("CHECK 6 [Extras]: bridge_ok=%s bridge_y=%.2f cam_ok=%s horn_birds=%s over_250=%d" % [
		b_ok, bhit["position"].y if not bhit.is_empty() else -99.0, cam_ok, horn_ok, over_limit
	])
	if not b_ok or not cam_ok or not horn_ok or over_limit > 0:
		failures += 1

	if failures > 0:
		printerr("VERIFICATION FAILED (%d checks failed)" % failures)
		quit(1)
	else:
		print("ALL PHASE 1 LIVING FOREST CHECKS PASSED")
		quit(0)


func _check_line_limits() -> int:
	var over: int = 0
	for dir_path in ["res://scripts", "res://shaders"]:
		var d := DirAccess.open(dir_path)
		if d == null:
			continue
		d.list_dir_begin()
		var fname: String = d.get_next()
		while fname != "":
			if fname.ends_with(".gd") or fname.ends_with(".gdshader"):
				var full: String = dir_path + "/" + fname
				var f := FileAccess.open(full, FileAccess.READ)
				if f != null:
					var lines: int = f.get_as_text().split("\n").size()
					if lines >= 250:
						printerr("LINE LIMIT EXCEEDED: %s has %d lines" % [full, lines])
						over += 1
			fname = d.get_next()
	return over
