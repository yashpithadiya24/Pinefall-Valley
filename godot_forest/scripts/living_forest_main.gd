extends Node3D
class_name LivingForestMain

## Full Phase 3 Living Forest Game orchestrator: 360x360 m 6-checkpost network,
## animated crane bays, ForestDirector, steel winch, contracts, GPS minimap & Showroom Garage.

var terrain: ForestTerrain = null
var scenery: ForestScenery = null
var checkposts: ForestCheckposts = null
var truck: ForestTruck = null
var cam: TruckCamera = null
var hud: CockpitHud = null
var audio: ForestAudio = null
var winch: WinchController = null
var director: ForestDirector = null
var save_store: SaveStore = null
var contracts: ContractManager = null
var contracts_ui: ContractsUi = null
var garage: GarageController = null
var sun_light: DirectionalLight3D = null
var world_env: Environment = null
var bird_launches: int = 0

var _pollen: GPUParticles3D = null
var _birds: Array[Dictionary] = []
var _muted: bool = false


func _ready() -> void:
	_setup_environment_and_sun()
	save_store = SaveStore.new()
	save_store.load_from()

	terrain = ForestTerrain.new(); terrain.name = "ForestTerrain"; add_child(terrain)
	scenery = ForestScenery.new(); scenery.name = "ForestScenery"; add_child(scenery)
	scenery.populate(terrain)

	checkposts = ForestCheckposts.new(); checkposts.name = "ForestCheckposts"; add_child(checkposts)
	checkposts.build_checkposts(terrain)

	truck = (load("res://scenes/ForestTruck.tscn") as PackedScene).instantiate() as ForestTruck
	truck.name = "ForestTruck"; truck.terrain = terrain; truck.save_store = save_store
	truck.truck_id = save_store.active_truck
	add_child(truck)
	truck.set_spawn(terrain.spawn_transform)

	cam = TruckCamera.new(); cam.name = "TruckCamera"; cam.truck = truck; add_child(cam); cam.make_current()
	audio = ForestAudio.new(); audio.name = "ForestAudio"; audio.truck = truck; audio.terrain = terrain; add_child(audio)
	checkposts.bind_runtime(truck, audio)

	winch = WinchController.new(); winch.name = "WinchController"; winch.truck = truck; winch.audio = audio; add_child(winch)
	contracts = ContractManager.new(); contracts.name = "ContractManager"; add_child(contracts)
	contracts.setup(terrain, checkposts, truck, save_store)

	hud = CockpitHud.new(); hud.name = "CockpitHud"; hud.winch = winch; hud.save_store = save_store; add_child(hud)
	hud.bind_minimap(terrain, truck, cam, contracts)
	contracts_ui = ContractsUi.new(); hud.add_child(contracts_ui); contracts_ui.bind(contracts, audio)
	garage = GarageController.new(); hud.add_child(garage); garage.bind(save_store, truck, audio)

	hud.open_contracts.connect(contracts_ui.toggle_open)
	hud.open_garage.connect(garage.toggle_open)
	hud.toggle_mute.connect(_on_toggle_mute)
	hud.toggle_pause.connect(_on_toggle_pause)
	hud.back_to_camp.connect(_on_back_to_camp)

	director = ForestDirector.new(); director.name = "ForestDirector"; add_child(director)
	director.initialize({"terrain": terrain, "scenery": scenery, "truck": truck, "cam": cam, "audio": audio, "sun": sun_light, "env": world_env})

	truck.horn_triggered.connect(_on_horn_triggered)
	truck.truck_reset.connect(func(): if winch != null: winch.detach())
	truck.gear_shifted.connect(func(): if audio != null: audio.play_sfx("shift_clunk", -8.0, 0.95))
	_build_pollen_motes(); _build_ambient_birds()


func _on_toggle_mute() -> void:
	_muted = not _muted
	AudioServer.set_bus_mute(0, _muted)
	if hud != null: hud.is_muted = _muted
	if audio != null: audio.play_sfx("ui_click", -5.0, 0.95 if _muted else 1.08)


func _on_toggle_pause() -> void:
	get_tree().paused = not get_tree().paused
	if audio != null: audio.play_sfx("ui_click", -5.0, 1.0)


func _on_back_to_camp() -> void:
	if truck != null and terrain != null:
		truck.set_spawn(terrain.spawn_transform)
		contracts.current_cp = "basecamp"
		contracts.refresh_contracts()


func _setup_environment_and_sun() -> void:
	var sky_mat := ShaderMaterial.new(); sky_mat.shader = load("res://shaders/forest_sky.gdshader")
	var sky := Sky.new(); sky.sky_material = sky_mat
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY; env.sky = sky
	env.tonemap_mode = Environment.TONE_MAPPER_ACES; env.tonemap_exposure = 0.88
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_color = Color(0.36, 0.46, 0.41); env.ambient_light_energy = 0.88
	env.fog_enabled = true; env.fog_light_color = Color(0.54, 0.66, 0.62)
	env.fog_density = 0.0044; env.fog_sky_affect = 0.25
	var we := WorldEnvironment.new(); we.name = "ForestEnvironment"; we.environment = env; world_env = env; add_child(we)

	var sun := DirectionalLight3D.new(); sun.name = "CanopySun"
	sun.light_color = Color(1.0, 0.91, 0.75); sun.light_energy = 1.25
	sun.rotation_degrees = Vector3(-31.0, 38.0, 0.0); sun.shadow_enabled = true
	sun.shadow_bias = 0.04; sun.shadow_normal_bias = 1.15
	sun.directional_shadow_max_distance = 72.0; sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun_light = sun; add_child(sun)
	sky_mat.set_shader_parameter("sun_dir", sun.global_transform.basis.z)


func _build_pollen_motes() -> void:
	_pollen = GPUParticles3D.new(); _pollen.name = "SunlitPollen"; _pollen.amount = 64; _pollen.lifetime = 7.5
	_pollen.visibility_aabb = AABB(Vector3(-18, -4, -18), Vector3(36, 12, 36))
	var pm := ParticleProcessMaterial.new(); pm.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	pm.emission_box_extents = Vector3(14.0, 4.5, 14.0); pm.direction = Vector3(0.4, 0.15, 0.2)
	pm.spread = 45.0; pm.initial_velocity_min = 0.25; pm.initial_velocity_max = 0.65; pm.gravity = Vector3(0, -0.02, 0)
	_pollen.process_material = pm
	var quad := QuadMesh.new(); quad.size = Vector2(0.06, 0.06)
	var m := StandardMaterial3D.new(); m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED; m.albedo_color = Color(0.98, 0.94, 0.78, 0.45)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA; quad.material = m; _pollen.draw_pass_1 = quad
	add_child(_pollen)


func _build_ambient_birds() -> void:
	var st := SurfaceTool.new(); st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.add_vertex(Vector3(0.0, 0.0, 0.14)); st.add_vertex(Vector3(-0.34, 0.08, -0.08)); st.add_vertex(Vector3(0.0, 0.0, -0.06))
	st.add_vertex(Vector3(0.0, 0.0, 0.14)); st.add_vertex(Vector3(0.0, 0.0, -0.06)); st.add_vertex(Vector3(0.34, 0.08, -0.08))
	var bird_mesh: ArrayMesh = st.commit()
	var mat := StandardMaterial3D.new(); mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED; mat.albedo_color = Color(0.14, 0.16, 0.15)
	for i in range(10):
		var mi := MeshInstance3D.new(); mi.mesh = bird_mesh; mi.material_override = mat; mi.visible = false
		add_child(mi); _birds.append({"node": mi, "vel": Vector3.ZERO, "life": 0.0, "phase": float(i) * 0.7})


func _on_horn_triggered(world_pos: Vector3) -> void:
	if audio != null: audio.play_horn()
	if director != null: director.notify_horn()
	bird_launches += 1
	var rng := RandomNumberGenerator.new(); rng.seed = bird_launches * 917 + 13
	for i in range(_birds.size()):
		var b: Dictionary = _birds[i]; var n: MeshInstance3D = b["node"]
		n.position = world_pos + Vector3(rng.randf_range(-10, 10), rng.randf_range(5.5, 9.5), rng.randf_range(-10, 10))
		var v := Vector3(rng.randf_range(-5, 5), rng.randf_range(2.4, 4.6), rng.randf_range(-5, 5))
		b["vel"] = v if v.length() >= 3.0 else v + Vector3(3.0, 1.5, 2.0)
		b["life"] = rng.randf_range(4.0, 6.2); n.visible = true; _birds[i] = b


func _process(delta: float) -> void:
	if _pollen != null and truck != null: _pollen.global_position = truck.global_position + Vector3(0, 2.4, 0)
	for i in range(_birds.size()):
		var b: Dictionary = _birds[i]
		if b["life"] > 0.0:
			var n: MeshInstance3D = b["node"]; var v: Vector3 = b["vel"]
			n.position += v * delta; b["phase"] += delta * 14.0
			n.scale = Vector3(1.0, 0.4 + absf(sin(b["phase"])) * 1.4, 1.0)
			n.look_at(n.position + v, Vector3.UP); b["life"] -= delta
			if b["life"] <= 0.0: n.visible = false
			_birds[i] = b
