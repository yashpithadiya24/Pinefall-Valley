extends RefCounted
class_name TruckCatalog

## Catalog of 3 balanced forest trucks (all capped 25-28 km/h), upgrades,
## visual accessories, and 5 vehicle paint swatches.

const TRUCKS: Dictionary = {
	"trail_pickup": {
		"name": "Trail Pickup", "cost": 0, "glb": "res://assets/models/trail_pickup.glb",
		"scale": 0.93, "mass": 1480.0, "max_kmh": 26.0, "engine_force": 4350.0,
		"wheel_r": 0.353, "wheel_y": 0.493, "mud_resist": 1.0, "bed_cap": 4, "is_6x6": false,
		"wheels": [
			{"n": "wheel_fl", "p": Vector3(0.758, 0.493, 1.190), "s": true},
			{"n": "wheel_fr", "p": Vector3(-0.758, 0.493, 1.190), "s": true},
			{"n": "wheel_rl", "p": Vector3(0.758, 0.493, -1.097), "s": false},
			{"n": "wheel_rr", "p": Vector3(-0.758, 0.493, -1.097), "s": false},
		],
		"paint_nodes": ["body_lower", "cab_upper", "roof_cap"],
		"acc_mounts": {
			"roof_lightbar": [Vector3(0.0, 1.62, 0.25), 0.92],
			"snorkel_exhaust": [Vector3(-0.78, 0.85, 0.62), 0.86],
			"heavy_bullbar": [Vector3(0.0, 0.40, 1.92), 0.92],
		},
		"bed_floor_y": 0.62, "bed_z_center": -1.10, "bed_half_x": 0.62, "bed_half_z": 0.72,
	},
	"mud_buggy": {
		"name": "Mud Buggy", "cost": 400, "glb": "res://assets/models/mud_buggy.glb",
		"scale": 0.92, "mass": 1120.0, "max_kmh": 27.5, "engine_force": 4200.0,
		"wheel_r": 0.405, "wheel_y": 0.545, "mud_resist": 0.55, "bed_cap": 4, "is_6x6": false,
		"wheels": [
			{"n": "wheel_fl", "p": Vector3(0.759, 0.545, 1.122), "s": true},
			{"n": "wheel_fr", "p": Vector3(-0.759, 0.545, 1.122), "s": true},
			{"n": "wheel_rl", "p": Vector3(0.759, 0.545, -0.994), "s": false},
			{"n": "wheel_rr", "p": Vector3(-0.759, 0.545, -0.994), "s": false},
		],
		"paint_nodes": ["body_tub", "mud_fenders"],
		"acc_mounts": {
			"roof_lightbar": [Vector3(0.0, 1.60, 0.42), 0.90],
			"snorkel_exhaust": [Vector3(-0.72, 0.88, 0.45), 0.82],
			"heavy_bullbar": [Vector3(0.0, 0.48, 1.72), 0.88],
		},
		"bed_floor_y": 0.82, "bed_z_center": -0.98, "bed_half_x": 0.56, "bed_half_z": 0.52,
	},
	"timber_truck": {
		"name": "Timber Truck", "cost": 900, "glb": "res://assets/models/timber_truck.glb",
		"scale": 0.90, "mass": 2450.0, "max_kmh": 25.0, "engine_force": 6400.0,
		"wheel_r": 0.414, "wheel_y": 0.574, "mud_resist": 0.82, "bed_cap": 6, "is_6x6": true,
		"wheels": [
			{"n": "wheel_fl", "p": Vector3(0.828, 0.574, 2.052), "s": true},
			{"n": "wheel_fr", "p": Vector3(-0.828, 0.574, 2.052), "s": true},
			{"n": "wheel_rl", "p": Vector3(0.828, 0.574, -0.954), "s": false},
			{"n": "wheel_rr", "p": Vector3(-0.828, 0.574, -0.954), "s": false},
			{"n": "wheel_rl2", "p": Vector3(0.828, 0.574, -1.962), "s": false},
			{"n": "wheel_rr2", "p": Vector3(-0.828, 0.574, -1.962), "s": false},
		],
		"paint_nodes": ["cab_body", "hood_and_fenders"],
		"acc_mounts": {
			"roof_lightbar": [Vector3(0.0, 2.24, 1.15), 1.08],
			"snorkel_exhaust": [Vector3(-0.92, 1.32, 1.55), 1.05],
			"heavy_bullbar": [Vector3(0.0, 0.54, 2.86), 1.12],
		},
		"bed_floor_y": 1.03, "bed_z_center": -1.35, "bed_half_x": 0.84, "bed_half_z": 1.42,
	},
}

const TRUCK_ORDER: Array[String] = ["trail_pickup", "mud_buggy", "timber_truck"]

const UPGRADES: Dictionary = {
	"mud_tires": {"name": "Mud-Chain Tires", "cost": 180, "desc": "-40% mud bog drag"},
	"heavy_winch": {"name": "Heavy Winch", "cost": 220, "desc": "2x faster pull speed"},
	"cargo_straps": {"name": "Heavy Cargo Straps", "cost": 150, "desc": "Stabilizes stacked crates"},
}

const ACCESSORIES: Dictionary = {
	"roof_lightbar": {"name": "Roof Lightbar", "cost": 160, "glb": "res://assets/models/roof_lightbar.glb"},
	"snorkel_exhaust": {"name": "Snorkel Exhaust", "cost": 140, "glb": "res://assets/models/snorkel_exhaust.glb"},
	"heavy_bullbar": {"name": "Heavy Bullbar", "cost": 200, "glb": "res://assets/models/heavy_bullbar.glb"},
}

const PAINTS: Array[Dictionary] = [
	{"name": "Amber", "color": Color(0.86, 0.68, 0.20)},
	{"name": "Forest", "color": Color(0.20, 0.42, 0.26)},
	{"name": "Rust", "color": Color(0.68, 0.26, 0.18)},
	{"name": "Slate", "color": Color(0.32, 0.44, 0.52)},
	{"name": "Sand", "color": Color(0.76, 0.70, 0.56)},
]
