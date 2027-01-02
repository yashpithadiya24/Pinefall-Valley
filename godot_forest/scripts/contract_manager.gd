extends Node
class_name ContractManager

## Delivery contract loop: SAFE 1x (2 crates), STACKED 2x (4 crates), DAREDEVIL 3x (6 crates),
## automated crane load/unload at bays, +35% Wilderness Survival Bonus, SaveStore payout.

signal contracts_updated
signal delivery_completed(summary: Dictionary)

const RISK_TIERS: Array[Dictionary] = [
	{"label": "SAFE 1x", "mult": 1.0, "crates": 2},
	{"label": "STACKED 2x", "mult": 2.0, "crates": 4},
	{"label": "DAREDEVIL 3x", "mult": 3.0, "crates": 6},
]

var terrain: ForestTerrain = null
var checkposts: ForestCheckposts = null
var truck: ForestTruck = null
var save_store: SaveStore = null
var current_cp: String = "basecamp"
var available: Array[Dictionary] = []
var active_contract: Dictionary = {}
var is_loaded: bool = false
var _selected_risk: int = 0


func setup(p_terrain: ForestTerrain, p_cps: ForestCheckposts, p_truck: ForestTruck, p_store: SaveStore) -> void:
	terrain = p_terrain; checkposts = p_cps; truck = p_truck; save_store = p_store
	for k in checkposts.bays.keys():
		var b: CraneBayController = checkposts.bays[k]
		if not b.bay_parked.is_connected(_on_bay_parked):
			b.bay_parked.connect(_on_bay_parked)
		if not b.crane_sequence_done.is_connected(_on_crane_done):
			b.crane_sequence_done.connect(_on_crane_done)
	refresh_contracts()


func refresh_contracts() -> void:
	available.clear()
	var origin: Dictionary = terrain.path.get_checkpost(current_cp)
	var op: Vector3 = origin["pos"]
	var cargoes: Array[String] = ["Supply Crates", "Timber Bundle", "Camp Gear"]
	var ci: int = 0
	for cp in terrain.path.checkposts:
		if cp["id"] == current_cp: continue
		var dist: float = op.distance_to(cp["pos"])
		var base_r: int = maxi(80, int(round(dist * 0.95 / 10.0) * 10))
		available.append({
			"from_id": current_cp, "from_label": origin["label"],
			"to_id": cp["id"], "to_label": cp["label"],
			"cargo": cargoes[ci % cargoes.size()], "dist_m": int(round(dist)),
			"base_reward": base_r,
		})
		ci += 1
	contracts_updated.emit()


func start_contract(contract_idx: int, risk_idx: int = 0) -> bool:
	if contract_idx < 0 or contract_idx >= available.size(): return false
	_selected_risk = clampi(risk_idx, 0, RISK_TIERS.size() - 1)
	var tier: Dictionary = RISK_TIERS[_selected_risk]
	var base: Dictionary = available[contract_idx].duplicate()
	base["risk_label"] = tier["label"]
	base["risk_mult"] = tier["mult"]
	base["crate_count"] = tier["crates"]
	active_contract = base
	is_loaded = false
	var bay: CraneBayController = checkposts.bays.get(current_cp, null)
	if bay != null and bay.is_truck_inside():
		bay.start_crane_sequence("load")
	else:
		_finish_load()
	contracts_updated.emit()
	return true


func get_active_route() -> PackedVector2Array:
	if active_contract.is_empty(): return PackedVector2Array()
	return terrain.path.get_route_polyline(active_contract["from_id"], active_contract["to_id"])


func _on_bay_parked(cp_id: String) -> void:
	current_cp = cp_id
	if not active_contract.is_empty() and not is_loaded and cp_id == active_contract["from_id"]:
		(checkposts.bays[cp_id] as CraneBayController).start_crane_sequence("load")
	elif not active_contract.is_empty() and is_loaded and cp_id == active_contract["to_id"]:
		(checkposts.bays[cp_id] as CraneBayController).start_crane_sequence("unload")


func _on_crane_done(_cp_id: String, mode: String) -> void:
	if mode == "load":
		_finish_load()
	elif mode == "unload":
		complete_active_delivery()


func _finish_load() -> void:
	is_loaded = true
	if truck != null and not active_contract.is_empty():
		truck.respawn_crates(int(active_contract["crate_count"]))
	contracts_updated.emit()


func complete_active_delivery() -> Dictionary:
	if active_contract.is_empty(): return {}
	var expected: int = int(active_contract["crate_count"])
	var intact: int = mini(expected, truck.get_intact_crate_count() if truck != null else expected)
	var base_pay: int = int(round(float(active_contract["base_reward"]) * float(active_contract["risk_mult"])))
	var survival_bonus: int = int(round(float(base_pay) * 0.35)) if intact >= expected else 0
	var total: int = base_pay + survival_bonus
	if save_store != null:
		save_store.add_coins(total)
		save_store.deliveries_done += 1
		save_store.save_to()
	var summary: Dictionary = {
		"to_label": active_contract["to_label"], "risk_label": active_contract["risk_label"],
		"intact": intact, "expected": expected,
		"base_pay": base_pay, "bonus": survival_bonus, "total": total,
	}
	current_cp = str(active_contract["to_id"])
	active_contract.clear(); is_loaded = false
	refresh_contracts()
	delivery_completed.emit(summary)
	return summary
