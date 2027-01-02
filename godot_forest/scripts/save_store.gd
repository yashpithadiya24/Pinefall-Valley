extends RefCounted
class_name SaveStore

## Persists coins, unlocked trucks, active truck, upgrades, owned/equipped accessories,
## and selected paint cleanly to user://pinefall_forest_save.cfg.

const DEFAULT_PATH: String = "user://pinefall_forest_save.cfg"

var coins: int = 120
var active_truck: String = "trail_pickup"
var unlocked_trucks: Array[String] = ["trail_pickup"]
var upgrades: Dictionary = {"mud_tires": false, "heavy_winch": false, "cargo_straps": false}
var owned_accessories: Dictionary = {"roof_lightbar": false, "snorkel_exhaust": false, "heavy_bullbar": false}
var equipped_accessories: Dictionary = {"roof_lightbar": false, "snorkel_exhaust": false, "heavy_bullbar": false}
var paint_idx: int = 0
var deliveries_done: int = 0


func add_coins(amount: int) -> void:
	coins = maxi(0, coins + amount)


func has_truck(id: String) -> bool:
	return unlocked_trucks.has(id)


func has_upgrade(id: String) -> bool:
	return bool(upgrades.get(id, false))


func is_acc_owned(id: String) -> bool:
	return bool(owned_accessories.get(id, false))


func is_acc_equipped(id: String) -> bool:
	return bool(equipped_accessories.get(id, false))


func get_paint_color() -> Color:
	var idx: int = clampi(paint_idx, 0, TruckCatalog.PAINTS.size() - 1)
	return TruckCatalog.PAINTS[idx]["color"]


func save_to(path: String = DEFAULT_PATH) -> Error:
	var cfg := ConfigFile.new()
	cfg.set_value("progress", "coins", coins)
	cfg.set_value("progress", "active_truck", active_truck)
	cfg.set_value("progress", "unlocked_trucks", unlocked_trucks)
	cfg.set_value("progress", "paint_idx", paint_idx)
	cfg.set_value("progress", "deliveries_done", deliveries_done)
	for k in upgrades.keys():
		cfg.set_value("upgrades", k, bool(upgrades[k]))
	for k in owned_accessories.keys():
		cfg.set_value("acc_owned", k, bool(owned_accessories[k]))
		cfg.set_value("acc_equipped", k, bool(equipped_accessories[k]))
	return cfg.save(path)


func load_from(path: String = DEFAULT_PATH) -> bool:
	var cfg := ConfigFile.new()
	if cfg.load(path) != OK:
		return false
	coins = int(cfg.get_value("progress", "coins", 120))
	active_truck = str(cfg.get_value("progress", "active_truck", "trail_pickup"))
	var raw_u = cfg.get_value("progress", "unlocked_trucks", ["trail_pickup"])
	unlocked_trucks.clear()
	for v in raw_u:
		unlocked_trucks.append(str(v))
	if not unlocked_trucks.has("trail_pickup"):
		unlocked_trucks.append("trail_pickup")
	paint_idx = clampi(int(cfg.get_value("progress", "paint_idx", 0)), 0, TruckCatalog.PAINTS.size() - 1)
	deliveries_done = int(cfg.get_value("progress", "deliveries_done", 0))
	for k in upgrades.keys():
		upgrades[k] = bool(cfg.get_value("upgrades", k, false))
	for k in owned_accessories.keys():
		owned_accessories[k] = bool(cfg.get_value("acc_owned", k, false))
		equipped_accessories[k] = bool(cfg.get_value("acc_equipped", k, false))
	return true
