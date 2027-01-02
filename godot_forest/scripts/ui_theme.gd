extends RefCounted
class_name UiTheme

## Warm Cedar Timber & Deep Forest Pine palette and style helpers for Pinefall Valley.

const PANEL_BG := Color(0.078, 0.137, 0.102, 0.94)        # #14231a
const PANEL_BORDER := Color(0.788, 0.592, 0.298, 0.95)    # #c9974c
const CARD_BG := Color(0.114, 0.192, 0.141, 0.96)         # #1d3124
const CARD_HOVER := Color(0.161, 0.271, 0.200, 0.98)      # #294533
const CARD_SEL_BORDER := Color(0.941, 0.702, 0.259, 1.0)  # #f0b342
const CTA_BG := Color(0.890, 0.616, 0.204, 1.0)           # #e39d34
const CTA_HOVER := Color(0.961, 0.714, 0.302, 1.0)        # #f5b64d
const CTA_TEXT := Color(0.118, 0.078, 0.039, 1.0)         # #1e140a
const TEXT_CREAM := Color(0.961, 0.929, 0.847, 1.0)       # #f5edd8
const TEXT_SAGE := Color(0.659, 0.769, 0.678, 1.0)        # #a8c4ad
const TEXT_GOLD := Color(1.000, 0.820, 0.361, 1.0)        # #ffd15c
const RISK_SAFE := Color(0.184, 0.659, 0.400, 1.0)        # Emerald
const RISK_STACK := Color(0.890, 0.616, 0.204, 1.0)       # Amber
const RISK_DARE := Color(0.812, 0.290, 0.239, 1.0)        # Crimson


static func panel_box(radius: int = 16, pad_x: int = 16, pad_y: int = 14) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = PANEL_BG
	sb.border_color = PANEL_BORDER
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(radius)
	sb.shadow_color = Color(0.0, 0.0, 0.0, 0.48)
	sb.shadow_size = 12
	sb.shadow_offset = Vector2(0, 5)
	sb.content_margin_left = pad_x; sb.content_margin_right = pad_x
	sb.content_margin_top = pad_y; sb.content_margin_bottom = pad_y
	return sb


static func card_box(selected: bool = false, hovered: bool = false, radius: int = 12) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = CARD_HOVER if hovered else CARD_BG
	sb.border_color = CARD_SEL_BORDER if selected else Color(0.32, 0.45, 0.34, 0.65)
	sb.set_border_width_all(2 if selected else 1)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = 10; sb.content_margin_right = 10
	sb.content_margin_top = 8; sb.content_margin_bottom = 8
	return sb


static func cta_box(col: Color = CTA_BG, radius: int = 12) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = col
	sb.border_color = col.lightened(0.22)
	sb.set_border_width_all(1)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = 14; sb.content_margin_right = 14
	sb.content_margin_top = 8; sb.content_margin_bottom = 8
	return sb


static func style_cta_button(btn: Button, bg: Color = CTA_BG, hover: Color = CTA_HOVER, fg: Color = CTA_TEXT) -> void:
	btn.add_theme_stylebox_override("normal", cta_box(bg, 11))
	btn.add_theme_stylebox_override("hover", cta_box(hover, 11))
	btn.add_theme_stylebox_override("pressed", cta_box(bg.darkened(0.14), 11))
	btn.add_theme_stylebox_override("disabled", cta_box(Color(0.20, 0.24, 0.21, 0.8), 11))
	btn.add_theme_color_override("font_color", fg)
	btn.add_theme_color_override("font_hover_color", fg)
	btn.add_theme_color_override("font_pressed_color", fg)
	btn.add_theme_color_override("font_disabled_color", TEXT_SAGE * Color(1, 1, 1, 0.55))


static func style_icon_button(btn: Button, active: bool = false) -> void:
	btn.add_theme_stylebox_override("normal", card_box(active, false, 12))
	btn.add_theme_stylebox_override("hover", card_box(active, true, 12))
	btn.add_theme_stylebox_override("pressed", card_box(true, true, 12))


static func make_coin_row(amount_text: String, icon_px: int = 22, font_px: int = 16, col: Color = TEXT_GOLD) -> HBoxContainer:
	var hb := HBoxContainer.new()
	hb.add_theme_constant_override("separation", 5)
	hb.alignment = BoxContainer.ALIGNMENT_CENTER
	var ic := TextureRect.new()
	ic.texture = UiIcons.get_icon("coin")
	ic.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	ic.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	ic.custom_minimum_size = Vector2(icon_px, icon_px)
	hb.add_child(ic)
	var lbl := Label.new()
	lbl.text = amount_text
	lbl.add_theme_font_size_override("font_size", font_px)
	lbl.add_theme_color_override("font_color", col)
	hb.add_child(lbl)
	return hb
