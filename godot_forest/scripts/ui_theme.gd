extends RefCounted
class_name UiTheme

## Warm sunlit Toy-Craft Forest palette (parchment cream, soft cedar wood trim, muted pine-sage).

const PANEL_BG := Color(0.957, 0.925, 0.855, 0.96)        # #f4ecda sunlit parchment cream
const PANEL_BORDER := Color(0.710, 0.604, 0.455, 0.98)    # #b59a74 warm cedar trim
const CARD_BG := Color(0.906, 0.863, 0.761, 0.98)         # #e7dcc2 warm linen
const CARD_HOVER := Color(0.875, 0.820, 0.690, 1.0)       # #dfd1b0
const CARD_SEL_BORDER := Color(0.282, 0.478, 0.322, 1.0)  # #487a52 muted pine-green
const CTA_BG := Color(0.886, 0.631, 0.259, 1.0)           # #e2a142 honey-amber
const CTA_HOVER := Color(0.929, 0.663, 0.290, 1.0)        # #eda94a
const CTA_SAGE := Color(0.310, 0.514, 0.345, 1.0)         # #4f8358 forest-sage
const CTA_TEXT := Color(0.169, 0.133, 0.098, 1.0)         # #2b2219 espresso-bark
const TEXT_CREAM := Color(0.169, 0.133, 0.098, 1.0)       # espresso-bark primary text on light cards
const TEXT_LIGHT := Color(0.969, 0.945, 0.890, 1.0)       # cream text on dark/sage buttons
const TEXT_SAGE := Color(0.369, 0.412, 0.345, 1.0)        # #5e6958 muted moss-grey
const TEXT_GOLD := Color(0.620, 0.396, 0.055, 1.0)        # deep warm amber-gold readable on cream
const RISK_SAFE := Color(0.310, 0.514, 0.345, 1.0)        # muted emerald-sage
const RISK_STACK := Color(0.855, 0.580, 0.200, 1.0)       # honey amber
const RISK_DARE := Color(0.765, 0.325, 0.275, 1.0)        # warm terracotta crimson


static func panel_box(radius: int = 16, pad_x: int = 16, pad_y: int = 14) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = PANEL_BG
	sb.border_color = PANEL_BORDER
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(radius)
	sb.shadow_color = Color(0.16, 0.12, 0.07, 0.28)
	sb.shadow_size = 10
	sb.shadow_offset = Vector2(0, 4)
	sb.content_margin_left = pad_x; sb.content_margin_right = pad_x
	sb.content_margin_top = pad_y; sb.content_margin_bottom = pad_y
	return sb


static func card_box(selected: bool = false, hovered: bool = false, radius: int = 12) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = CARD_HOVER if hovered else CARD_BG
	sb.border_color = CARD_SEL_BORDER if selected else Color(0.710, 0.604, 0.455, 0.65)
	sb.set_border_width_all(2 if selected else 1)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = 10; sb.content_margin_right = 10
	sb.content_margin_top = 8; sb.content_margin_bottom = 8
	return sb


static func cta_box(col: Color = CTA_BG, radius: int = 11) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = col
	sb.border_color = col.darkened(0.18)
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = 12; sb.content_margin_right = 12
	sb.content_margin_top = 7; sb.content_margin_bottom = 7
	return sb


static func style_cta_button(btn: Button, bg: Color = CTA_BG, hover: Color = CTA_HOVER, fg: Color = CTA_TEXT) -> void:
	btn.add_theme_stylebox_override("normal", cta_box(bg, 11))
	btn.add_theme_stylebox_override("hover", cta_box(hover, 11))
	btn.add_theme_stylebox_override("pressed", cta_box(bg.darkened(0.12), 11))
	btn.add_theme_stylebox_override("disabled", cta_box(Color(0.80, 0.76, 0.67, 0.85), 11))
	btn.add_theme_color_override("font_color", fg)
	btn.add_theme_color_override("font_hover_color", fg)
	btn.add_theme_color_override("font_pressed_color", fg)
	btn.add_theme_color_override("font_disabled_color", Color(0.45, 0.42, 0.36, 0.75))


static func style_icon_button(btn: Button, active: bool = false) -> void:
	btn.add_theme_stylebox_override("normal", panel_box(12, 8, 8) if not active else cta_box(CTA_SAGE, 12))
	btn.add_theme_stylebox_override("hover", card_box(true, true, 12))
	btn.add_theme_stylebox_override("pressed", cta_box(CTA_SAGE.darkened(0.1), 12))


static func make_coin_row(amount_text: String, icon_px: int = 22, font_px: int = 16, col: Color = TEXT_GOLD) -> HBoxContainer:
	var hb := HBoxContainer.new()
	hb.add_theme_constant_override("separation", 6)
	hb.alignment = BoxContainer.ALIGNMENT_CENTER
	hb.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var ic := TextureRect.new()
	ic.texture = UiIcons.get_icon("coin")
	ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ic.custom_minimum_size = Vector2(icon_px, icon_px)
	ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hb.add_child(ic)
	var lbl := Label.new()
	lbl.text = amount_text
	lbl.add_theme_font_size_override("font_size", font_px)
	lbl.add_theme_color_override("font_color", col)
	lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hb.add_child(lbl)
	return hb


static func make_price_button(label_prefix: String, cost: int, disabled: bool, cb: Callable, bg: Color = CTA_BG, fg: Color = CTA_TEXT) -> Button:
	var btn := Button.new()
	btn.custom_minimum_size = Vector2(0, 34)
	btn.disabled = disabled
	style_cta_button(btn, bg, bg.lightened(0.08), fg)
	var row := HBoxContainer.new()
	row.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.add_theme_constant_override("separation", 6)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	btn.add_child(row)
	if label_prefix != "":
		var pl := Label.new(); pl.text = label_prefix
		pl.add_theme_font_size_override("font_size", 13)
		pl.add_theme_color_override("font_color", Color(0.45, 0.42, 0.36) if disabled else fg)
		pl.mouse_filter = Control.MOUSE_FILTER_IGNORE; row.add_child(pl)
	var ic := TextureRect.new(); ic.texture = UiIcons.get_icon("coin")
	ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ic.custom_minimum_size = Vector2(18, 18); ic.mouse_filter = Control.MOUSE_FILTER_IGNORE
	ic.modulate = Color(1, 1, 1, 0.55 if disabled else 1.0); row.add_child(ic)
	var vl := Label.new(); vl.text = "%d" % cost
	vl.add_theme_font_size_override("font_size", 14)
	vl.add_theme_color_override("font_color", Color(0.45, 0.42, 0.36) if disabled else fg)
	vl.mouse_filter = Control.MOUSE_FILTER_IGNORE; row.add_child(vl)
	btn.pressed.connect(cb)
	return btn
