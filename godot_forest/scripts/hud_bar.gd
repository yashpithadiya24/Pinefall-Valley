extends Control
class_name HudBar

## Top-Left Big Golden Coin HUD Pill (with pop animation on payout)
## + Top-Right 46x46 Icon-Only Utility Bar (Contracts, Garage, Mute, Pause, Camp).

signal open_contracts
signal open_garage
signal toggle_mute
signal toggle_pause
signal back_to_camp

var _coin_pill: PanelContainer = null
var _coin_lbl: Label = null
var _mute_btn: Button = null
var _pause_btn: Button = null
var _last_coins: int = -1


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_coin_pill()
	_build_icon_bar()


func _build_coin_pill() -> void:
	_coin_pill = PanelContainer.new()
	_coin_pill.add_theme_stylebox_override("panel", UiTheme.panel_box(22, 14, 7))
	_coin_pill.position = Vector2(16, 14)
	_coin_pill.pivot_offset = Vector2(68, 22)
	_coin_pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_coin_pill)

	var hb := HBoxContainer.new()
	hb.add_theme_constant_override("separation", 8)
	_coin_pill.add_child(hb)

	var ic := TextureRect.new()
	ic.texture = UiIcons.get_icon("coin")
	ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ic.custom_minimum_size = Vector2(32, 32)
	hb.add_child(ic)

	_coin_lbl = Label.new()
	_coin_lbl.text = "120"
	_coin_lbl.add_theme_font_size_override("font_size", 22)
	_coin_lbl.add_theme_color_override("font_color", UiTheme.TEXT_GOLD)
	hb.add_child(_coin_lbl)


func _build_icon_bar() -> void:
	var hb := HBoxContainer.new()
	hb.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	hb.offset_left = -268; hb.offset_right = -14; hb.offset_top = 14; hb.offset_bottom = 60
	hb.add_theme_constant_override("separation", 7)
	add_child(hb)

	_mute_btn = _make_icon_btn("speaker_on", "Mute / Unmute", func(): toggle_mute.emit())
	_pause_btn = _make_icon_btn("pause", "Pause / Resume", func(): toggle_pause.emit())

	hb.add_child(_make_icon_btn("contracts", "Delivery Contracts", func(): open_contracts.emit()))
	hb.add_child(_make_icon_btn("garage", "Showroom Garage", func(): open_garage.emit()))
	hb.add_child(_mute_btn)
	hb.add_child(_pause_btn)
	hb.add_child(_make_icon_btn("camp", "Back to Basecamp", func(): back_to_camp.emit()))


func _make_icon_btn(icon_name: String, tip: String, cb: Callable) -> Button:
	var b := Button.new()
	b.custom_minimum_size = Vector2(46, 46)
	b.tooltip_text = tip
	b.icon = UiIcons.get_icon(icon_name)
	b.icon_alignment = HORIZONTAL_ALIGNMENT_CENTER
	b.expand_icon = true
	UiTheme.style_icon_button(b, false)
	b.pressed.connect(cb)
	return b


func update_state(coins: int, muted: bool, paused: bool) -> void:
	if coins != _last_coins:
		var gained: bool = (_last_coins >= 0 and coins > _last_coins)
		_last_coins = coins
		if _coin_lbl != null:
			_coin_lbl.text = "%d" % coins
		if gained and _coin_pill != null:
			_coin_pill.scale = Vector2(1.20, 1.20)
			create_tween().tween_property(_coin_pill, "scale", Vector2.ONE, 0.28).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	if _mute_btn != null:
		_mute_btn.icon = UiIcons.get_icon("speaker_off" if muted else "speaker_on")
		UiTheme.style_icon_button(_mute_btn, muted)
	if _pause_btn != null:
		_pause_btn.icon = UiIcons.get_icon("play" if paused else "pause")
		UiTheme.style_icon_button(_pause_btn, paused)
