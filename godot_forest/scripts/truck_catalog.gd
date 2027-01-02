extends RefCounted
class_name TruckCatalog

## Catalog of 3 balanced forest trucks (all capped 25-28 km/h), upgrades,
## visual accessories, and 5 vehicle paint swatches.

const TRUCKS: Dictionary = {
	"trail_pickup": {
		"name": "RANGER", "cost": 0, "glb": "res://assets/models/trail_pickup.glb",
		"stats": {"traction": 72, "torque": 66, "cargo": 62},
		"cam_parts": {
			"mud_tires": [Vector3(1.85, 0.56, 2.35), Vector3(0.75, 0.42, 1.18)],
			"heavy_winch": [Vector3(1.15, 0.88, 3.65), Vector3(0.0, 0.56, 1.88)],
			"heavy_bullbar": [Vector3(1.25, 0.92, 3.70), Vector3(0.0, 0.54, 1.92)],
			"cargo_straps": [Vector3(2.25, 2.25, -2.55), Vector3(0.0, 0.85, -1.10)],
			"roof_lightbar": [Vector3(1.65, 2.28, 2.15), Vector3(0.0, 1.62, 0.25)],
			"snorkel_exhaust": [Vector3(-2.35, 1.48, 1.95), Vector3(-0.78, 1.02, 0.62)],
		},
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
		"name": "CRAWLER", "cost": 400, "glb": "res://assets/models/mud_buggy.glb",
		"stats": {"traction": 96, "torque": 78, "cargo": 54},
		"cam_parts": {
			"mud_tires": [Vector3(1.85, 0.62, 2.25), Vector3(0.75, 0.48, 1.10)],
			"heavy_winch": [Vector3(1.15, 0.95, 3.45), Vector3(0.0, 0.62, 1.68)],
			"heavy_bullbar": [Vector3(1.25, 0.95, 3.45), Vector3(0.0, 0.62, 1.72)],
			"cargo_straps": [Vector3(2.20, 2.20, -2.40), Vector3(0.0, 0.95, -0.98)],
			"roof_lightbar": [Vector3(1.65, 2.22, 2.20), Vector3(0.0, 1.60, 0.42)],
			"snorkel_exhaust": [Vector3(-2.20, 1.46, 1.85), Vector3(-0.72, 1.02, 0.45)],
		},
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
		"name": "TITAN", "cost": 900, "glb": "res://assets/models/timber_truck.glb",
		"stats": {"traction": 84, "torque": 98, "cargo": 100},
		"cam_parts": {
			"mud_tires": [Vector3(2.10, 0.72, 3.35), Vector3(0.84, 0.48, 2.04)],
			"heavy_winch": [Vector3(1.45, 1.15, 4.95), Vector3(0.0, 0.68, 2.86)],
			"heavy_bullbar": [Vector3(1.55, 1.18, 5.05), Vector3(0.0, 0.70, 2.88)],
			"cargo_straps": [Vector3(2.95, 2.95, -3.55), Vector3(0.0, 1.25, -1.35)],
			"roof_lightbar": [Vector3(1.95, 3.05, 3.25), Vector3(0.0, 2.24, 1.15)],
			"snorkel_exhaust": [Vector3(-2.75, 2.15, 3.05), Vector3(-0.92, 1.50, 1.55)],
		},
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
	"mud_tires": {"name": "Mud-Chain Tires", "cost": 180, "desc": "-40% mud bog drag", "icon": "tire"},
	"heavy_winch": {"name": "Heavy Winch", "cost": 220, "desc": "2x faster pull speed", "icon": "winch"},
	"cargo_straps": {"name": "Heavy Cargo Straps", "cost": 150, "desc": "Stabilizes stacked crates", "icon": "straps"},
}

const ACCESSORIES: Dictionary = {
	"roof_lightbar": {"name": "Roof Lightbar", "cost": 160, "glb": "res://assets/models/roof_lightbar.glb", "icon": "lightbar"},
	"snorkel_exhaust": {"name": "Snorkel Exhaust", "cost": 140, "glb": "res://assets/models/snorkel_exhaust.glb", "icon": "snorkel"},
	"heavy_bullbar": {"name": "Heavy Bullbar", "cost": 200, "glb": "res://assets/models/heavy_bullbar.glb", "icon": "bullbar"},
}

const PAINTS: Array[Dictionary] = [
	{"name": "Amber", "color": Color(0.86, 0.68, 0.20)},
	{"name": "Forest", "color": Color(0.20, 0.42, 0.26)},
	{"name": "Rust", "color": Color(0.68, 0.26, 0.18)},
	{"name": "Slate", "color": Color(0.32, 0.44, 0.52)},
	{"name": "Sand", "color": Color(0.76, 0.70, 0.56)},
]
