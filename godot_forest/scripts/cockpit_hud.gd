extends CanvasLayer
class_name CockpitHud

## Minimal zero-warning bottom pill HUD (km/h | L Lights | C Cam | H Horn | R Reset)
## + sleek dark Cockpit dashboard with live speedometer needle & rotating steering wheel.

var truck: ForestTruck = null
var cam: TruckCamera = null
var winch: Node = null

var _pill_label: Label = null
var _cockpit_ctrl: _DashControl = null


func _ready() -> void:
	layer = 4
	_cockpit_ctrl = _DashControl.new()
	_cockpit_ctrl.set_anchors_preset(Control.PRESET_FULL_RECT)
	_cockpit_ctrl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_cockpit_ctrl.visible = false
	add_child(_cockpit_ctrl)

	var margin := MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	margin.offset_top = -54
	margin.offset_bottom = -16
	margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(margin)

	var center := CenterContainer.new()
	center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	margin.add_child(center)

	var panel := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.07, 0.10, 0.08, 0.78)
	sb.border_color = Color(0.32, 0.44, 0.34, 0.65)
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(18)
	sb.content_margin_left = 18; sb.content_margin_right = 18
	sb.content_margin_top = 7; sb.content_margin_bottom = 7
	panel.add_theme_stylebox_override("panel", sb)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	center.add_child(panel)

	_pill_label = Label.new()
	_pill_label.add_theme_font_size_override("font_size", 14)
	_pill_label.add_theme_color_override("font_color", Color(0.90, 0.94, 0.88))
	_pill_label.text = "0 km/h   |   E Winch   |   L Lights   |   C Cam   |   H Horn   |   R Reset"
	panel.add_child(_pill_label)


func _process(_delta: float) -> void:
	if truck == null or cam == null:
		return
	var kmh: float = truck.get_speed_kmh()
	var l_txt: String = "ON" if truck.headlights_on else "OFF"
	var w_txt: String = "ON" if (winch != null and winch.is_attached()) else "OFF"
	_pill_label.text = "%2d km/h   |   E Winch (%s)   |   L Lights (%s)   |   C Cam (%s)   |   H Horn   |   R Reset" % [int(round(kmh)), w_txt, l_txt, cam.get_mode_name()]
	var is_cockpit: bool = (cam.mode == TruckCamera.Mode.COCKPIT)
	_cockpit_ctrl.visible = is_cockpit
	if is_cockpit:
		_cockpit_ctrl.speed_kmh = kmh
		_cockpit_ctrl.steer_rad = truck.steering
		_cockpit_ctrl.lights_on = truck.headlights_on
		_cockpit_ctrl.queue_redraw()


class _DashControl extends Control:
	var speed_kmh: float = 0.0
	var steer_rad: float = 0.0
	var lights_on: bool = true

	func _draw() -> void:
		var sz: Vector2 = size
		if sz.x < 10.0 or sz.y < 10.0:
			return
		var dash_top: float = sz.y * 0.67
		# Matte dark dashboard cowling curving smoothly across bottom
		var poly := PackedVector2Array([
			Vector2(0.0, sz.y),
			Vector2(0.0, dash_top + 28.0),
			Vector2(sz.x * 0.22, dash_top),
			Vector2(sz.x * 0.78, dash_top),
			Vector2(sz.x, dash_top + 32.0),
			Vector2(sz.x, sz.y),
		])
		draw_colored_polygon(poly, Color(0.09, 0.10, 0.09, 0.96))
		draw_line(Vector2(sz.x * 0.22, dash_top), Vector2(sz.x * 0.78, dash_top), Color(0.24, 0.28, 0.23, 0.8), 2.5)

		# A-pillars framing windshield lightly for authentic cab depth
		draw_colored_polygon(PackedVector2Array([Vector2(0, 0), Vector2(46, 0), Vector2(18, dash_top + 28), Vector2(0, dash_top + 28)]), Color(0.08, 0.09, 0.08, 0.92))
		draw_colored_polygon(PackedVector2Array([Vector2(sz.x - 46, 0), Vector2(sz.x, 0), Vector2(sz.x, dash_top + 32), Vector2(sz.x - 18, dash_top + 32)]), Color(0.08, 0.09, 0.08, 0.92))

		# Speedometer dial recessed cleanly INSIDE the dashboard housing (below dash_top edge)
		var cx: float = sz.x * 0.34
		var dial_r: float = 34.0
		var dial_c := Vector2(cx, dash_top + dial_r + 14.0)
		draw_circle(dial_c, dial_r + 8.0, Color(0.06, 0.07, 0.06, 0.98))
		draw_circle(dial_c, dial_r, Color(0.04, 0.05, 0.04))
		draw_arc(dial_c, dial_r - 1.0, 0.0, TAU, 36, Color(0.45, 0.49, 0.42), 1.6)

		for i in range(9):
			var frac: float = float(i) / 8.0
			var ang: float = lerpf(PI * 0.78, PI * 2.22, frac)
			var p0: Vector2 = dial_c + Vector2(cos(ang), sin(ang)) * (dial_r - 9.0)
			var p1: Vector2 = dial_c + Vector2(cos(ang), sin(ang)) * (dial_r - 2.5)
			var tick_c: Color = Color(0.88, 0.36, 0.28) if i >= 6 else Color(0.82, 0.85, 0.78)
			draw_line(p0, p1, tick_c, 1.8)

		var spd_f: float = clampf(speed_kmh / 40.0, 0.0, 1.0)
		var n_ang: float = lerpf(PI * 0.78, PI * 2.22, spd_f)
		draw_line(dial_c, dial_c + Vector2(cos(n_ang), sin(n_ang)) * (dial_r - 8.0), Color(0.98, 0.62, 0.22), 2.4)
		draw_circle(dial_c, 4.0, Color(0.75, 0.76, 0.72))

		# Headlight status pip beside recessed dial
		var lamp_c := dial_c + Vector2(dial_r + 22.0, -6.0)
		draw_circle(lamp_c, 5.0, Color(0.98, 0.86, 0.42) if lights_on else Color(0.22, 0.24, 0.22))

		# Steering wheel centered cleanly below dial, completely clear of gauge & bottom pill
		var wc := Vector2(cx, sz.y * 0.96)
		var wr: float = minf(sz.x, sz.y) * 0.132
		var rot: float = -steer_rad * 3.4
		draw_arc(wc, wr, 0.0, TAU, 42, Color(0.16, 0.17, 0.15), 14.0)
		draw_arc(wc, wr, 0.0, TAU, 42, Color(0.26, 0.28, 0.25), 3.5)
		for sp_ang in [rot, rot + PI, rot + PI * 0.5]:
			draw_line(wc, wc + Vector2(cos(sp_ang), sin(sp_ang)) * (wr - 4.0), Color(0.20, 0.21, 0.19), 9.0)
		draw_circle(wc, 22.0, Color(0.14, 0.15, 0.14))
		draw_circle(wc, 8.0, Color(0.78, 0.64, 0.24))
