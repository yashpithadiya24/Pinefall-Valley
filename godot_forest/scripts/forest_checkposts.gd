extends Node3D
class_name ForestCheckposts

## Places all 6 unique themed checkpost buildings, timber/gear props, warm lanterns,
## and 6 interactive CraneBayController parking bays on the 360x360 m trail web.

var bays: Dictionary = {} # cp_id -> CraneBayController

const PROP_LAYOUT: Dictionary = {
	"basecamp": {"col": Vector3(10.0, 1.8, 6.0), "off": Vector3(-7.6, 0.0, -1.6), "yaw_add": 1.5708},
	"river_stn": {"col": Vector3(4.6, 3.8, 3.8), "off": Vector3(-6.4, 0.0, -1.6), "yaw_add": 1.5708},
	"pine_ridge": {"col": Vector3(7.0, 4.5, 4.0), "off": Vector3(-6.6, 0.0, 0.0), "yaw_add": 1.5708},
	"timber_mill": {"col": Vector3(6.8, 4.2, 4.6), "off": Vector3(-7.0, 0.0, 0.0), "yaw_add": 1.5708},
	"summit": {"col": Vector3(4.8, 4.2, 4.4), "off": Vector3(-6.6, 0.0, 0.0), "yaw_add": 1.5708},
	"firewatch": {"col": Vector3(4.4, 9.6, 4.4), "off": Vector3(-6.8, 0.0, 0.0), "yaw_add": 0.0},
}


func build_checkposts(terrain: ForestTerrain, truck: ForestTruck = null, audio: ForestAudio = null) -> void:
	bays.clear()
	for cp in terrain.path.checkposts:
		var cid: String = cp["id"]
		var pos: Vector3 = cp["pos"]
		var fwd: Vector3 = cp["fwd"]
		var right := Vector3(-fwd.z, 0.0, fwd.x).normalized()
		var yaw: float = atan2(fwd.x, fwd.z)
		var lay: Dictionary = PROP_LAYOUT[cid]
		var loff: Vector3 = lay["off"]
		var b_pos: Vector3 = pos + right * (-loff.x) + fwd * loff.z

		_mount_static("Building_" + cid, cp["glb"], b_pos, yaw + float(lay["yaw_add"]), Vector3.ONE, terrain, lay["col"])
		_add_warm_lantern(b_pos + Vector3(0.0, 3.6, 0.0))

		if cid == "basecamp" or cid == "timber_mill":
			_mount_static("Timber_" + cid, "res://assets/models/timber_bundle.glb", pos - right * 5.6 + fwd * 3.0, yaw, Vector3.ONE, terrain, Vector3(1.2, 0.9, 2.8))
		if cid == "timber_mill":
			_mount_static("Timber2_" + cid, "res://assets/models/timber_bundle.glb", pos - right * 6.0 - fwd * 2.5, yaw + 0.15, Vector3.ONE, terrain, Vector3(1.2, 0.9, 2.8))
		if cid == "basecamp" or cid == "summit":
			_mount_static("Gear_" + cid, "res://assets/models/camp_gear_pack.glb", pos - right * 5.2 - fwd * 2.2, yaw + 0.35, Vector3.ONE, terrain, Vector3.ZERO)

		var bay := CraneBayController.new()
		bay.name = "Bay_" + cid
		bay.truck = truck; bay.audio = audio
		add_child(bay)
		bay.setup(cid, cp["label"], pos, fwd, terrain)
		bays[cid] = bay


func bind_runtime(truck: ForestTruck, audio: ForestAudio) -> void:
	for k in bays.keys():
		var b: CraneBayController = bays[k]
		b.truck = truck; b.audio = audio


func _mount_static(node_name: String, glb_path: String, pos: Vector3, yaw: float, sc: Vector3, terrain: ForestTerrain, col_size: Vector3) -> void:
	var scene: PackedScene = load(glb_path)
	if scene == null: return
	var hx: float = maxf(col_size.x * 0.45, 0.6); var hz: float = maxf(col_size.z * 0.45, 0.6)
	var gy: float = terrain.get_height(pos.x, pos.z)
	for ox in [-hx, hx]:
		for oz in [-hz, hz]:
			gy = minf(gy, terrain.get_height(pos.x + ox, pos.z + oz))
	gy -= 0.08
	var n: Node3D = scene.instantiate()
	n.name = node_name; n.position = Vector3(pos.x, gy, pos.z); n.rotation.y = yaw; n.scale = sc
	add_child(n)
	if col_size != Vector3.ZERO:
		var sb := StaticBody3D.new(); sb.name = node_name + "_Col"
		sb.collision_layer = 1; sb.collision_mask = 0
		sb.position = Vector3(pos.x, gy + col_size.y * 0.5, pos.z); sb.rotation.y = yaw
		var cs := CollisionShape3D.new(); var box := BoxShape3D.new(); box.size = col_size
		cs.shape = box; sb.add_child(cs); add_child(sb)


func _add_warm_lantern(pos: Vector3) -> void:
	var omni := OmniLight3D.new()
	omni.position = pos; omni.light_color = Color(1.0, 0.78, 0.46)
	omni.light_energy = 1.6; omni.omni_range = 14.0; omni.shadow_enabled = false
	add_child(omni)
