extends Node3D
class_name BridgeSnapEvent

## Weakened Snapping Bridge Planks: ~50% chance per run. Halfway across the wooden bridge,
## plays wood crack SFX, detaches & drops 2 center planks as real RigidBody3D debris into the
## creek, and triggers a wheel dip/jolt + camera shake.

var ctx: Dictionary = {}
var snapped: bool = false


func setup(p_ctx: Dictionary) -> void:
	ctx = p_ctx


func trigger_now() -> void:
	if snapped:
		return
	snapped = true
	var audio: ForestAudio = ctx["audio"]
	var cam: TruckCamera = ctx["cam"]
	var truck: ForestTruck = ctx["truck"]
	var terrain: ForestTerrain = ctx["terrain"]
	if audio != null:
		audio.play_sfx("plank_snap", 1.5, 0.98)
	if cam != null:
		cam.add_shake(0.28)
	if truck != null:
		truck.apply_central_impulse(Vector3(0.0, -900.0, 0.0))

	if terrain == null or terrain.bridge_info.is_empty():
		return
	var planks: Array = terrain.bridge_info.get("planks", [])
	for pn in planks:
		if not is_instance_valid(pn) or not (pn is MeshInstance3D):
			continue
		var mi := pn as MeshInstance3D
		var xf: Transform3D = mi.global_transform
		var m_ref: Mesh = mi.mesh
		var mat_ref: Material = mi.get_active_material(0)
		mi.visible = false
		var rb := RigidBody3D.new()
		rb.mass = 22.0
		rb.collision_layer = 4
		rb.collision_mask = 1
		rb.global_transform = xf
		var cs := CollisionShape3D.new()
		var bs := BoxShape3D.new()
		bs.size = Vector3(3.8, 0.08, 0.50)
		cs.shape = bs
		rb.add_child(cs)
		var dmi := MeshInstance3D.new()
		dmi.mesh = m_ref
		dmi.material_override = mat_ref
		rb.add_child(dmi)
		add_child(rb)
		rb.angular_velocity = Vector3(2.2, 0.4, 0.9)

	# Slightly recess deck collider shape to give a tangible center bump/dip while remaining drivable
	var deck_col: CollisionShape3D = terrain.bridge_info.get("deck_col", null)
	var body: StaticBody3D = terrain.bridge_info.get("body", null)
	if deck_col != null and body != null:
		deck_col.disabled = true
		for pz in [-3.1, 3.1]:
			var seg := CollisionShape3D.new()
			var sb := BoxShape3D.new()
			sb.size = Vector3(4.0, 0.24, 4.4)
			seg.shape = sb
			seg.position = Vector3(0.0, 0.84, pz)
			body.add_child(seg)
		var dip := CollisionShape3D.new()
		var db := BoxShape3D.new()
		db.size = Vector3(4.0, 0.16, 2.0)
		dip.shape = db
		dip.position = Vector3(0.0, 0.72, 0.0)
		body.add_child(dip)


func _physics_process(_delta: float) -> void:
	if snapped:
		return
	var truck: ForestTruck = ctx.get("truck", null)
	var terrain: ForestTerrain = ctx.get("terrain", null)
	if truck == null or terrain == null:
		return
	var bl: Vector2 = terrain.path.get_bridge_local(truck.global_position.x, truck.global_position.z)
	if absf(bl.y) < 1.2 and absf(bl.x) < 2.2:
		trigger_now()
