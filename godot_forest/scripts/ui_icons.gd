extends RefCounted
class_name UiIcons

## Procedural antialiased 48x48 RGBA ImageTexture icons tuned for Warm Toy-Craft parchment UI.

static var _cache: Dictionary = {}
const SZ: int = 48
const INK := Color(0.169, 0.133, 0.098, 1.0)    # espresso-bark
const PINE := Color(0.282, 0.478, 0.322, 1.0)   # muted pine
const AMBER := Color(0.886, 0.631, 0.259, 1.0)  # honey amber
const CREAM := Color(0.957, 0.925, 0.855, 1.0)  # parchment cream


static func get_icon(name: String) -> ImageTexture:
	if _cache.has(name): return _cache[name]
	var img := Image.create(SZ, SZ, false, Image.FORMAT_RGBA8)
	img.fill(Color(0, 0, 0, 0))
	match name:
		"coin": _draw_coin(img)
		"contracts": _draw_clipboard(img)
		"garage": _draw_wrench(img)
		"speaker_on": _draw_speaker(img, false)
		"speaker_off": _draw_speaker(img, true)
		"pause": _draw_pause(img)
		"play": _draw_play(img)
		"camp": _draw_tent(img)
		"lock": _draw_lock(img)
		"close": _draw_close(img)
		"reset_view": _draw_reset(img)
		"tire": _draw_tire(img)
		"winch": _draw_winch(img)
		"straps": _draw_straps(img)
		"lightbar": _draw_lightbar(img)
		"snorkel": _draw_snorkel(img)
		"bullbar": _draw_bullbar(img)
		_: _draw_coin(img)
	var tex := ImageTexture.create_from_image(img)
	_cache[name] = tex
	return tex


static func _blend(img: Image, x: int, y: int, col: Color, alpha: float) -> void:
	if x < 0 or y < 0 or x >= SZ or y >= SZ or alpha <= 0.002: return
	var a: float = clampf(col.a * alpha, 0.0, 1.0)
	var dst: Color = img.get_pixel(x, y)
	var out_a: float = a + dst.a * (1.0 - a)
	if out_a <= 0.001: return
	img.set_pixel(x, y, Color((col.r * a + dst.r * dst.a * (1.0 - a)) / out_a, (col.g * a + dst.g * dst.a * (1.0 - a)) / out_a, (col.b * a + dst.b * dst.a * (1.0 - a)) / out_a, out_a))


static func _disc(img: Image, cx: float, cy: float, r: float, col: Color) -> void:
	for y in range(SZ):
		for x in range(SZ): _blend(img, x, y, col, clampf(r + 0.7 - Vector2(x + 0.5 - cx, y + 0.5 - cy).length(), 0.0, 1.0))


static func _ring(img: Image, cx: float, cy: float, r: float, w: float, col: Color) -> void:
	for y in range(SZ):
		for x in range(SZ): _blend(img, x, y, col, clampf(w * 0.5 + 0.7 - absf(Vector2(x + 0.5 - cx, y + 0.5 - cy).length() - r), 0.0, 1.0))


static func _rect(img: Image, x0: float, y0: float, x1: float, y1: float, rad: float, col: Color) -> void:
	var c := Vector2((x0 + x1) * 0.5, (y0 + y1) * 0.5); var hs := Vector2((x1 - x0) * 0.5 - rad, (y1 - y0) * 0.5 - rad)
	for y in range(SZ):
		for x in range(SZ):
			var q := Vector2(absf(x + 0.5 - c.x) - hs.x, absf(y + 0.5 - c.y) - hs.y)
			_blend(img, x, y, col, clampf(0.7 - (Vector2(maxf(q.x, 0.0), maxf(q.y, 0.0)).length() + minf(maxf(q.x, q.y), 0.0) - rad), 0.0, 1.0))


static func _seg(img: Image, a: Vector2, b: Vector2, w: float, col: Color) -> void:
	var ab: Vector2 = b - a; var l2: float = maxf(ab.length_squared(), 0.001)
	for y in range(SZ):
		for x in range(SZ):
			var p := Vector2(x + 0.5, y + 0.5)
			_blend(img, x, y, col, clampf(w * 0.5 + 0.7 - p.distance_to(a + ab * clampf((p - a).dot(ab) / l2, 0.0, 1.0)), 0.0, 1.0))


static func _draw_coin(img: Image) -> void:
	_disc(img, 24, 25, 20.0, Color(0.55, 0.34, 0.08, 0.75))
	_disc(img, 24, 23, 20.0, Color(0.84, 0.56, 0.14))
	_disc(img, 24, 23, 16.5, Color(0.99, 0.81, 0.34))
	_ring(img, 24, 23, 13.8, 2.2, Color(0.78, 0.50, 0.10))
	_seg(img, Vector2(24, 14), Vector2(24, 32), 3.4, Color(0.68, 0.42, 0.08))
	_seg(img, Vector2(18, 24), Vector2(24, 15), 3.0, Color(0.68, 0.42, 0.08))
	_seg(img, Vector2(30, 24), Vector2(24, 15), 3.0, Color(0.68, 0.42, 0.08))
	_seg(img, Vector2(15, 13), Vector2(21, 9), 2.8, Color(1.0, 0.96, 0.78, 0.88))


static func _draw_clipboard(img: Image) -> void:
	_rect(img, 10, 9, 38, 42, 4, INK); _rect(img, 13, 14, 35, 39, 2, CREAM)
	_rect(img, 17, 5, 31, 13, 3, AMBER)
	_seg(img, Vector2(17, 21), Vector2(31, 21), 2.8, PINE)
	_seg(img, Vector2(17, 28), Vector2(31, 28), 2.8, INK)
	_seg(img, Vector2(17, 35), Vector2(26, 35), 2.8, AMBER)


static func _draw_wrench(img: Image) -> void:
	_seg(img, Vector2(12, 36), Vector2(32, 16), 6.5, INK)
	_disc(img, 34, 14, 9.0, INK)
	for y in range(SZ):
		for x in range(SZ):
			if Vector2(x + 0.5 - 37.5, y + 0.5 - 10.5).length() < 5.0: img.set_pixel(x, y, Color(0, 0, 0, 0))
	_disc(img, 12, 36, 4.8, INK)


static func _draw_speaker(img: Image, muted: bool) -> void:
	_rect(img, 8, 18, 16, 30, 2, INK)
	for x in range(15, 26):
		var sp: float = lerpf(6.0, 14.0, float(x - 15) / 10.0)
		_seg(img, Vector2(x, 24 - sp), Vector2(x, 24 + sp), 1.8, INK)
	if muted:
		_seg(img, Vector2(29, 17), Vector2(41, 31), 3.6, Color("#c35346"))
		_seg(img, Vector2(41, 17), Vector2(29, 31), 3.6, Color("#c35346"))
	else:
		_seg(img, Vector2(30, 18), Vector2(32, 24), 2.8, PINE)
		_seg(img, Vector2(32, 24), Vector2(30, 30), 2.8, PINE)
		_seg(img, Vector2(36, 13), Vector2(40, 24), 2.8, PINE)
		_seg(img, Vector2(40, 24), Vector2(36, 35), 2.8, PINE)


static func _draw_pause(img: Image) -> void:
	_rect(img, 13, 10, 21, 38, 3, INK); _rect(img, 27, 10, 35, 38, 3, INK)


static func _draw_play(img: Image) -> void:
	for y in range(10, 39):
		_seg(img, Vector2(14, y), Vector2(lerpf(37.0, 14.0, absf(float(y) - 24.0) / 14.0), y), 1.8, CREAM)


static func _draw_tent(img: Image) -> void:
	_seg(img, Vector2(7, 36), Vector2(24, 11), 4.5, INK)
	_seg(img, Vector2(41, 36), Vector2(24, 11), 4.5, INK)
	_seg(img, Vector2(6, 37), Vector2(42, 37), 3.8, PINE)
	_seg(img, Vector2(20, 36), Vector2(24, 24), 3.4, AMBER)
	_seg(img, Vector2(28, 36), Vector2(24, 24), 3.4, AMBER)


static func _draw_lock(img: Image) -> void:
	var g := Color(0.68, 0.44, 0.10)
	_ring(img, 24, 18, 9.0, 4.2, g); _rect(img, 12, 20, 36, 40, 5, g)
	_disc(img, 24, 29, 3.0, CREAM); _rect(img, 22.5, 29, 25.5, 35, 1, CREAM)


static func _draw_close(img: Image) -> void:
	_seg(img, Vector2(13, 13), Vector2(35, 35), 4.6, INK)
	_seg(img, Vector2(35, 13), Vector2(13, 35), 4.6, INK)


static func _draw_reset(img: Image) -> void:
	_ring(img, 24, 24, 13.0, 3.8, INK)
	for y in range(6, 18):
		for x in range(28, 44): img.set_pixel(x, y, Color(0, 0, 0, 0))
	_seg(img, Vector2(28, 12), Vector2(38, 14), 3.8, PINE)
	_seg(img, Vector2(33, 6), Vector2(38, 14), 3.8, PINE)


static func _draw_tire(img: Image) -> void:
	_ring(img, 24, 24, 14.0, 8.0, INK); _ring(img, 24, 24, 6.2, 2.8, AMBER)
	for i in range(8):
		var a: float = TAU * float(i) / 8.0
		_seg(img, Vector2(24 + cos(a) * 16, 24 + sin(a) * 16), Vector2(24 + cos(a) * 20, 24 + sin(a) * 20), 4.0, INK)


static func _draw_winch(img: Image) -> void:
	_rect(img, 9, 14, 15, 34, 2, INK); _rect(img, 33, 14, 39, 34, 2, INK)
	_rect(img, 15, 18, 33, 30, 1, AMBER)
	for x in [19, 24, 29]: _seg(img, Vector2(x, 18), Vector2(x, 30), 2.0, INK)
	_seg(img, Vector2(24, 30), Vector2(24, 41), 3.2, INK)


static func _draw_straps(img: Image) -> void:
	_rect(img, 9, 11, 39, 37, 4, PINE)
	_seg(img, Vector2(9, 16), Vector2(39, 32), 4.5, AMBER)
	_seg(img, Vector2(39, 16), Vector2(9, 32), 4.5, AMBER)
	_rect(img, 20, 20, 28, 28, 2, INK)


static func _draw_lightbar(img: Image) -> void:
	_rect(img, 6, 17, 42, 28, 3, INK)
	for lx in [13, 21, 29, 37]:
		_disc(img, lx, 22.5, 3.0, Color("#ffd15c"))
		_seg(img, Vector2(lx, 28), Vector2(lx, 38), 2.6, Color(0.88, 0.62, 0.16, 0.72))


static func _draw_snorkel(img: Image) -> void:
	_seg(img, Vector2(17, 40), Vector2(17, 13), 5.8, INK)
	_seg(img, Vector2(17, 13), Vector2(29, 11), 5.8, INK)
	_rect(img, 26, 7, 36, 16, 2, PINE)


static func _draw_bullbar(img: Image) -> void:
	_rect(img, 8, 17, 40, 31, 4, INK); _rect(img, 12, 21, 36, 27, 2, CREAM)
	_seg(img, Vector2(16, 17), Vector2(16, 36), 3.6, AMBER)
	_seg(img, Vector2(32, 17), Vector2(32, 36), 3.6, AMBER)
