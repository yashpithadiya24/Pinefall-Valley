extends RefCounted
class_name UiIcons

## Procedural antialiased 48x48 RGBA ImageTexture icons (zero missing font/emoji glyphs!).

static var _cache: Dictionary = {}
const SZ: int = 48


static func get_icon(name: String) -> ImageTexture:
	if _cache.has(name):
		return _cache[name]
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
	var r: float = (col.r * a + dst.r * dst.a * (1.0 - a)) / out_a
	var g: float = (col.g * a + dst.g * dst.a * (1.0 - a)) / out_a
	var b: float = (col.b * a + dst.b * dst.a * (1.0 - a)) / out_a
	img.set_pixel(x, y, Color(r, g, b, out_a))


static func _disc(img: Image, cx: float, cy: float, r: float, col: Color) -> void:
	for y in range(SZ):
		for x in range(SZ):
			var d: float = Vector2(x + 0.5 - cx, y + 0.5 - cy).length()
			_blend(img, x, y, col, clampf(r + 0.7 - d, 0.0, 1.0))


static func _ring(img: Image, cx: float, cy: float, r: float, w: float, col: Color) -> void:
	for y in range(SZ):
		for x in range(SZ):
			var d: float = absf(Vector2(x + 0.5 - cx, y + 0.5 - cy).length() - r)
			_blend(img, x, y, col, clampf(w * 0.5 + 0.7 - d, 0.0, 1.0))


static func _rect(img: Image, x0: float, y0: float, x1: float, y1: float, rad: float, col: Color) -> void:
	var c := Vector2((x0 + x1) * 0.5, (y0 + y1) * 0.5)
	var hs := Vector2((x1 - x0) * 0.5 - rad, (y1 - y0) * 0.5 - rad)
	for y in range(SZ):
		for x in range(SZ):
			var q := Vector2(absf(x + 0.5 - c.x) - hs.x, absf(y + 0.5 - c.y) - hs.y)
			var d: float = Vector2(maxf(q.x, 0.0), maxf(q.y, 0.0)).length() + minf(maxf(q.x, q.y), 0.0) - rad
			_blend(img, x, y, col, clampf(0.7 - d, 0.0, 1.0))


static func _seg(img: Image, a: Vector2, b: Vector2, w: float, col: Color) -> void:
	var ab: Vector2 = b - a
	var l2: float = maxf(ab.length_squared(), 0.001)
	for y in range(SZ):
		for x in range(SZ):
			var p := Vector2(x + 0.5, y + 0.5)
			var t: float = clampf((p - a).dot(ab) / l2, 0.0, 1.0)
			var d: float = p.distance_to(a + ab * t)
			_blend(img, x, y, col, clampf(w * 0.5 + 0.7 - d, 0.0, 1.0))


static func _draw_coin(img: Image) -> void:
	_disc(img, 24, 25, 20.0, Color(0.50, 0.30, 0.05, 0.85))
	_disc(img, 24, 23, 20.0, Color(0.86, 0.58, 0.12))
	_disc(img, 24, 23, 16.5, Color(1.0, 0.82, 0.32))
	_ring(img, 24, 23, 13.8, 2.2, Color(0.84, 0.56, 0.10))
	_seg(img, Vector2(24, 14), Vector2(24, 32), 3.6, Color(0.78, 0.49, 0.08))
	_seg(img, Vector2(18, 24), Vector2(24, 15), 3.0, Color(0.78, 0.49, 0.08))
	_seg(img, Vector2(30, 24), Vector2(24, 15), 3.0, Color(0.78, 0.49, 0.08))
	_seg(img, Vector2(15, 13), Vector2(21, 9), 2.8, Color(1.0, 0.96, 0.76, 0.88))


static func _draw_clipboard(img: Image) -> void:
	var cream := Color("#f5edd8"); var gold := Color("#e39d34")
	_rect(img, 10, 9, 38, 42, 4, cream)
	_rect(img, 13, 14, 35, 39, 2, Color("#1d3124"))
	_rect(img, 17, 5, 31, 13, 3, gold)
	_seg(img, Vector2(17, 21), Vector2(31, 21), 2.8, gold)
	_seg(img, Vector2(17, 28), Vector2(31, 28), 2.8, cream)
	_seg(img, Vector2(17, 35), Vector2(26, 35), 2.8, Color("#a8c4ad"))


static func _draw_wrench(img: Image) -> void:
	var c := Color("#f5edd8")
	_seg(img, Vector2(12, 36), Vector2(32, 16), 6.5, c)
	_disc(img, 34, 14, 9.0, c)
	_disc(img, 37, 11, 5.2, Color(0, 0, 0, 0))
	for y in range(SZ):
		for x in range(SZ):
			if Vector2(x + 0.5 - 37.5, y + 0.5 - 10.5).length() < 5.0:
				img.set_pixel(x, y, Color(0, 0, 0, 0))
	_disc(img, 12, 36, 4.8, c)


static func _draw_speaker(img: Image, muted: bool) -> void:
	var c := Color("#f5edd8")
	_rect(img, 8, 18, 16, 30, 2, c)
	for x in range(15, 26):
		var span: float = lerpf(6.0, 14.0, float(x - 15) / 10.0)
		_seg(img, Vector2(x, 24 - span), Vector2(x, 24 + span), 1.8, c)
	if muted:
		_seg(img, Vector2(29, 17), Vector2(41, 31), 3.6, Color("#e05344"))
		_seg(img, Vector2(41, 17), Vector2(29, 31), 3.6, Color("#e05344"))
	else:
		_seg(img, Vector2(30, 18), Vector2(32, 24), 2.8, Color("#ffd15c"))
		_seg(img, Vector2(32, 24), Vector2(30, 30), 2.8, Color("#ffd15c"))
		_seg(img, Vector2(36, 13), Vector2(40, 24), 2.8, Color("#ffd15c"))
		_seg(img, Vector2(40, 24), Vector2(36, 35), 2.8, Color("#ffd15c"))


static func _draw_pause(img: Image) -> void:
	_rect(img, 13, 10, 21, 38, 3, Color("#f5edd8"))
	_rect(img, 27, 10, 35, 38, 3, Color("#f5edd8"))


static func _draw_play(img: Image) -> void:
	for y in range(10, 39):
		var t: float = absf(float(y) - 24.0) / 14.0
		var x1: float = lerpf(37.0, 14.0, t)
		_seg(img, Vector2(14, y), Vector2(x1, y), 1.8, Color("#ffd15c"))


static func _draw_tent(img: Image) -> void:
	var c := Color("#f5edd8")
	_seg(img, Vector2(7, 36), Vector2(24, 11), 4.5, c)
	_seg(img, Vector2(41, 36), Vector2(24, 11), 4.5, c)
	_seg(img, Vector2(6, 37), Vector2(42, 37), 3.8, Color("#c9974c"))
	_seg(img, Vector2(20, 36), Vector2(24, 24), 3.4, Color("#e39d34"))
	_seg(img, Vector2(28, 36), Vector2(24, 24), 3.4, Color("#e39d34"))


static func _draw_lock(img: Image) -> void:
	var g := Color("#ffd15c")
	_ring(img, 24, 18, 9.0, 4.2, g)
	_rect(img, 12, 20, 36, 40, 5, g)
	_disc(img, 24, 29, 3.0, Color("#1e140a"))
	_rect(img, 22.5, 29, 25.5, 35, 1, Color("#1e140a"))


static func _draw_close(img: Image) -> void:
	_seg(img, Vector2(13, 13), Vector2(35, 35), 4.6, Color("#f5edd8"))
	_seg(img, Vector2(35, 13), Vector2(13, 35), 4.6, Color("#f5edd8"))


static func _draw_reset(img: Image) -> void:
	_ring(img, 24, 24, 13.0, 3.8, Color("#f5edd8"))
	for y in range(6, 18):
		for x in range(28, 44): img.set_pixel(x, y, Color(0, 0, 0, 0))
	_seg(img, Vector2(28, 12), Vector2(38, 14), 3.6, Color("#ffd15c"))
	_seg(img, Vector2(33, 6), Vector2(38, 14), 3.6, Color("#ffd15c"))


static func _draw_tire(img: Image) -> void:
	_ring(img, 24, 24, 14.0, 8.0, Color("#f5edd8"))
	_ring(img, 24, 24, 6.2, 2.8, Color("#e39d34"))
	for i in range(8):
		var a: float = TAU * float(i) / 8.0
		_seg(img, Vector2(24 + cos(a) * 16, 24 + sin(a) * 16), Vector2(24 + cos(a) * 20, 24 + sin(a) * 20), 4.0, Color("#f5edd8"))


static func _draw_winch(img: Image) -> void:
	_rect(img, 9, 14, 15, 34, 2, Color("#f5edd8"))
	_rect(img, 33, 14, 39, 34, 2, Color("#f5edd8"))
	_rect(img, 15, 18, 33, 30, 1, Color("#e39d34"))
	_seg(img, Vector2(19, 18), Vector2(19, 30), 2.0, Color("#1e140a"))
	_seg(img, Vector2(24, 18), Vector2(24, 30), 2.0, Color("#1e140a"))
	_seg(img, Vector2(29, 18), Vector2(29, 30), 2.0, Color("#1e140a"))
	_seg(img, Vector2(24, 30), Vector2(24, 41), 3.0, Color("#f5edd8"))


static func _draw_straps(img: Image) -> void:
	_rect(img, 9, 11, 39, 37, 4, Color("#a8c4ad"))
	_seg(img, Vector2(9, 16), Vector2(39, 32), 4.5, Color("#e39d34"))
	_seg(img, Vector2(39, 16), Vector2(9, 32), 4.5, Color("#e39d34"))
	_rect(img, 20, 20, 28, 28, 2, Color("#f5edd8"))


static func _draw_lightbar(img: Image) -> void:
	_rect(img, 6, 17, 42, 28, 3, Color("#f5edd8"))
	for lx in [13, 21, 29, 37]:
		_disc(img, lx, 22.5, 3.0, Color("#ffd15c"))
		_seg(img, Vector2(lx, 28), Vector2(lx, 38), 2.6, Color(1.0, 0.88, 0.45, 0.72))


static func _draw_snorkel(img: Image) -> void:
	_seg(img, Vector2(17, 40), Vector2(17, 13), 5.8, Color("#f5edd8"))
	_seg(img, Vector2(17, 13), Vector2(29, 11), 5.8, Color("#f5edd8"))
	_rect(img, 26, 7, 36, 16, 2, Color("#e39d34"))


static func _draw_bullbar(img: Image) -> void:
	_rect(img, 8, 17, 40, 31, 4, Color("#f5edd8"))
	_rect(img, 12, 21, 36, 27, 2, Color("#1d3124"))
	_seg(img, Vector2(16, 17), Vector2(16, 36), 3.6, Color("#e39d34"))
	_seg(img, Vector2(32, 17), Vector2(32, 36), 3.6, Color("#e39d34"))
