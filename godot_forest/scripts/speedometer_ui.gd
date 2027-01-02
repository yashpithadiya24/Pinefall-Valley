extends Control
class_name SpeedometerUi

## Medium-sized (152x152 px) Warm Parchment & Espresso Analog + Digital Speedometer
## with RPM color arc, sweeping red-amber needle, digital km/h & Gear badge (R/N/1/2/3/4).

const SZ: float = 152.0
var truck: ForestTruck = null
var _disp_kmh: float = 0.0


func _ready() -> void:
	custom_minimum_size = Vector2(SZ, SZ)
	size = Vector2(SZ, SZ)
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func _process(delta: float) -> void:
	if truck != null:
		_disp_kmh = lerpf(_disp_kmh, truck.get_speed_kmh(), clampf(delta * 10.0, 0.0, 1.0))
	queue_redraw()


func _draw() -> void:
	var c := Vector2(SZ * 0.5, SZ * 0.5)
	var r: float = SZ * 0.47
	# Drop shadow + warm parchment dial + cedar wood outer ring
	draw_circle(c + Vector2(0, 3), r, Color(0.16, 0.12, 0.07, 0.28))
	draw_circle(c, r, UiTheme.PANEL_BG)
	draw_arc(c, r - 1.5, 0.0, TAU, 48, UiTheme.PANEL_BORDER, 3.0)

	var a0: float = PI * 0.78
	var a1: float = PI * 2.22
	# Speed track arc + RPM accent glow strip
	draw_arc(c, r - 12.0, a0, a1, 36, Color(0.82, 0.76, 0.64), 6.0)
	var rpm: float = truck.rpm_ratio if truck != null else 0.12
	var rpm_col: Color = UiTheme.RISK_SAFE if rpm < 0.68 else (UiTheme.CTA_BG if rpm < 0.88 else UiTheme.RISK_DARE)
	draw_arc(c, r - 12.0, a0, lerpf(a0, a1, clampf(rpm, 0.0, 1.0)), 28, rpm_col, 6.0)

	# Major ticks 0..30 km/h (5 km/h steps)
	var font: Font = ThemeDB.fallback_font
	for i in range(7):
		var frac: float = float(i) / 6.0
		var ang: float = lerpf(a0, a1, frac)
		var p0: Vector2 = c + Vector2(cos(ang), sin(ang)) * (r - 22.0)
		var p1: Vector2 = c + Vector2(cos(ang), sin(ang)) * (r - 14.0)
		draw_line(p0, p1, UiTheme.TEXT_CREAM, 2.2)
		if font != null and (i == 0 or i == 2 or i == 4 or i == 6):
			var tp: Vector2 = c + Vector2(cos(ang), sin(ang)) * (r - 32.0) + Vector2(-9, 4)
			draw_string(font, tp, "%d" % (i * 5), HORIZONTAL_ALIGNMENT_CENTER, 18, 9, UiTheme.TEXT_SAGE)

	# Sweeping red-amber needle
	var spd_f: float = clampf(_disp_kmh / 30.0, 0.0, 1.0)
	var n_ang: float = lerpf(a0, a1, spd_f)
	draw_line(c, c + Vector2(cos(n_ang), sin(n_ang)) * (r - 18.0), Color("#c94f38"), 3.2)
	draw_circle(c, 5.5, UiTheme.TEXT_CREAM)

	# Digital readout + Gear badge positioned with zero overlap around needle hub
	var g_lbl: String = truck.current_gear_label if truck != null else "N"
	var g_rect := Rect2(Vector2(c.x - 16, c.y - 36), Vector2(32, 22))
	var g_bg: Color = UiTheme.RISK_DARE if g_lbl == "R" else (UiTheme.CTA_SAGE if g_lbl != "N" else UiTheme.CARD_BG)
	draw_rect(g_rect, g_bg)
	draw_rect(g_rect, UiTheme.PANEL_BORDER, false, 1.5)
	if font != null:
		draw_string(font, Vector2(c.x - 16, c.y - 20), g_lbl, HORIZONTAL_ALIGNMENT_CENTER, 32, 14, UiTheme.TEXT_LIGHT if g_lbl != "N" else UiTheme.TEXT_CREAM)
		draw_string(font, Vector2(c.x - 32, c.y + 30), "%d" % int(round(_disp_kmh)), HORIZONTAL_ALIGNMENT_CENTER, 64, 24, UiTheme.TEXT_CREAM)
		draw_string(font, Vector2(c.x - 24, c.y + 44), "km/h", HORIZONTAL_ALIGNMENT_CENTER, 48, 10, UiTheme.TEXT_SAGE)
