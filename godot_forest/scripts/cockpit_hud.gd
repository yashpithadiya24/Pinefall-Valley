extends CanvasLayer
class_name CockpitHud

## Minimal zero-warning bottom pill, compact top-right utility bar (Contracts, Garage,
## Mute, Pause, Back to Camp), bottom-left GTA minimap & recessed Cockpit dashboard.

signal open_contracts
signal open_garage
signal toggle_mute
signal toggle_pause
signal back_to_camp

var truck: ForestTruck = null
var cam: TruckCamera = null
var winch: Node = null
var terrain: ForestTerrain = null
var contracts: ContractManager = null
var minimap: MinimapUi = null

var _pill_label: Label = null
var _cockpit_ctrl: _DashControl = null


func _ready() -> void:
	layer = 4
	process_mode = Node.PROCESS_MODE_ALWAYS
	_cockpit_ctrl = _DashControl.new()
	_cockpit_ctrl.set_anchors_preset(Control.PRESET_FULL_RECT)
	_cockpit_ctrl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_cockpit_ctrl.visible = false
	add_child(_cockpit_ctrl)

	_build_top_right_bar()
	_build_minimap_slot()
	_build_bottom_pill()


func _build_top_right_bar() -> void:
	var hb := HBoxContainer.new()
	hb.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	hb.offset_left = -360; hb.offset_right = -14; hb.offset_top = 12; hb.offset_bottom = 44
	hb.add_theme_constant_override("separation", 6)
	add_child(hb)
	var items: Array[Array] = [
		["Contracts", func(): open_contracts.emit()],
		["Garage", func(): open_garage.emit()],
		["Mute", func(): toggle_mute.emit()],
		["Pause", func(): toggle_pause.emit()],
		["Camp", func(): back_to_camp.emit()],
	]
	for it in items:
		var b := Button.new(); b.text = it[0]
		b.add_theme_font_size_override("font_size", 12)
		b.pressed.connect(it[1]); hb.add_child(b)


func _build_minimap_slot() -> void:
	minimap = MinimapUi.new()
	minimap.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	minimap.offset_left = 14; minimap.offset_bottom = -14
	minimap.offset_top = -190; minimap.offset_right = 190
	add_child(minimap)


func bind_minimap(p_terrain: ForestTerrain, p_truck: ForestTruck, p_cam: TruckCamera, p_cm: ContractManager) -> void:
	terrain = p_terrain; truck = p_truck; cam = p_cam; contracts = p_cm
	minimap.terrain = p_terrain; minimap.truck = p_truck; minimap.cam = p_cam; minimap.contracts = p_cm


func _build_bottom_pill() -> void:
	var margin := MarginContainer.new(); margin.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	margin.offset_top = -50; margin.offset_bottom = -14; margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(margin)
	var center := CenterContainer.new(); center.mouse_filter = Control.MOUSE_FILTER_IGNORE; margin.add_child(center)
	var panel := PanelContainer.new(); var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.07, 0.10, 0.08, 0.78); sb.border_color = Color(0.32, 0.44, 0.34, 0.65)
	sb.set_border_width_all(1); sb.set_corner_radius_all(18)
	sb.content_margin_left = 16; sb.content_margin_right = 16; sb.content_margin_top = 6; sb.content_margin_bottom = 6
	panel.add_theme_stylebox_override("panel", sb); panel.mouse_filter = Control.MOUSE_FILTER_IGNORE; center.add_child(panel)
	_pill_label = Label.new(); _pill_label.add_theme_font_size_override("font_size", 13)
	_pill_label.add_theme_color_override("font_color", Color(0.90, 0.94, 0.88))
	_pill_label.text = "0 km/h | E Winch | L Lights | C Cam | H Horn | R Reset"
	panel.add_child(_pill_label)


func _process(_delta: float) -> void:
	if truck == null or cam == null: return
	var kmh: float = truck.get_speed_kmh()
	var w_txt: String = "ON" if (winch != null and winch.is_attached()) else "OFF"
	var l_txt: String = "ON" if truck.headlights_on else "OFF"
	_pill_label.text = "%2d km/h  |  E Winch (%s)  |  L Lights (%s)  |  C Cam (%s)  |  H Horn  |  R Reset" % [int(round(kmh)), w_txt, l_txt, cam.get_mode_name()]
	var is_ck: bool = (cam.mode == TruckCamera.Mode.COCKPIT)
	_cockpit_ctrl.visible = is_ck
	if is_ck:
		_cockpit_ctrl.speed_kmh = kmh; _cockpit_ctrl.steer_rad = truck.steering
		_cockpit_ctrl.lights_on = truck.headlights_on; _cockpit_ctrl.queue_redraw()


class _DashControl extends Control:
	var speed_kmh: float = 0.0; var steer_rad: float = 0.0; var lights_on: bool = true

	func _draw() -> void:
		var sz: Vector2 = size
		if sz.x < 10.0 or sz.y < 10.0: return
		var dt: float = sz.y * 0.67
		draw_colored_polygon(PackedVector2Array([Vector2(0, sz.y), Vector2(0, dt + 28), Vector2(sz.x * 0.22, dt), Vector2(sz.x * 0.78, dt), Vector2(sz.x, dt + 32), Vector2(sz.x, sz.y)]), Color(0.09, 0.10, 0.09, 0.96))
		draw_line(Vector2(sz.x * 0.22, dt), Vector2(sz.x * 0.78, dt), Color(0.24, 0.28, 0.23, 0.8), 2.5)
		draw_colored_polygon(PackedVector2Array([Vector2(0, 0), Vector2(46, 0), Vector2(18, dt + 28), Vector2(0, dt + 28)]), Color(0.08, 0.09, 0.08, 0.92))
		draw_colored_polygon(PackedVector2Array([Vector2(sz.x - 46, 0), Vector2(sz.x, 0), Vector2(sz.x, dt + 32), Vector2(sz.x - 18, dt + 32)]), Color(0.08, 0.09, 0.08, 0.92))
		var cx: float = sz.x * 0.34; var dr: float = 34.0; var dc := Vector2(cx, dt + dr + 14.0)
		draw_circle(dc, dr + 8.0, Color(0.06, 0.07, 0.06, 0.98))
		draw_circle(dc, dr, Color(0.04, 0.05, 0.04))
		draw_arc(dc, dr - 1.0, 0.0, TAU, 36, Color(0.45, 0.49, 0.42), 1.6)
		for i in range(9):
			var ang: float = lerpf(PI * 0.78, PI * 2.22, float(i) / 8.0)
			draw_line(dc + Vector2(cos(ang), sin(ang)) * (dr - 9.0), dc + Vector2(cos(ang), sin(ang)) * (dr - 2.5), Color(0.88, 0.36, 0.28) if i >= 6 else Color(0.82, 0.85, 0.78), 1.8)
		var na: float = lerpf(PI * 0.78, PI * 2.22, clampf(speed_kmh / 40.0, 0.0, 1.0))
		draw_line(dc, dc + Vector2(cos(na), sin(na)) * (dr - 8.0), Color(0.98, 0.62, 0.22), 2.4)
		draw_circle(dc, 4.0, Color(0.75, 0.76, 0.72))
		draw_circle(dc + Vector2(dr + 22.0, -6.0), 5.0, Color(0.98, 0.86, 0.42) if lights_on else Color(0.22, 0.24, 0.22))
		var wc := Vector2(cx, sz.y * 0.96); var wr: float = minf(sz.x, sz.y) * 0.132; var rot: float = -steer_rad * 3.4
		draw_arc(wc, wr, 0.0, TAU, 42, Color(0.16, 0.17, 0.15), 14.0)
		draw_arc(wc, wr, 0.0, TAU, 42, Color(0.26, 0.28, 0.25), 3.5)
		for sa in [rot, rot + PI, rot + PI * 0.5]:
			draw_line(wc, wc + Vector2(cos(sa), sin(sa)) * (wr - 4.0), Color(0.20, 0.21, 0.19), 9.0)
		draw_circle(wc, 22.0, Color(0.14, 0.15, 0.14)); draw_circle(wc, 8.0, Color(0.78, 0.64, 0.24))
