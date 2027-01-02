extends RefCounted
class_name FernMeshBuilder

## Procedural 3D arching Pacific Northwest sword fern mesh (6-7 tapered fronds,
## rich forest-green vertex colors #2d5e31 -> #497a3e, upward-biased normals).

static func build_fern_mesh() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)

	var frond_count: int = 7
	var base_col := Color(0.145, 0.31, 0.155)   # deep shaded crown
	var mid_col := Color(0.176, 0.369, 0.192)   # #2d5e31
	var tip_col := Color(0.286, 0.478, 0.243)   # #497a3e

	for f in range(frond_count):
		var yaw: float = (TAU / float(frond_count)) * float(f) + float(f % 2) * 0.14
		var dir := Vector3(cos(yaw), 0.0, sin(yaw))
		var side := Vector3(-sin(yaw), 0.0, cos(yaw))
		var reach: float = 0.78 + float(f % 3) * 0.14
		var arch_h: float = 0.48 + float((f + 1) % 3) * 0.12
		var segs: int = 5

		for s in range(segs):
			var t0: float = float(s) / float(segs)
			var t1: float = float(s + 1) / float(segs)
			var w0: float = sin(t0 * PI) * 0.18 + 0.025 * (1.0 - t0)
			var w1: float = sin(t1 * PI) * 0.18 + 0.008 * (1.0 - t1)

			var p0: Vector3 = dir * (t0 * reach) + Vector3(0.0, sin(t0 * PI * 0.88) * arch_h + t0 * 0.08, 0.0)
			var p1: Vector3 = dir * (t1 * reach) + Vector3(0.0, sin(t1 * PI * 0.88) * arch_h + t1 * 0.08, 0.0)

			var drop0: float = -0.045 * t0
			var drop1: float = -0.045 * t1
			var l0: Vector3 = p0 - side * w0 + Vector3(0.0, drop0, 0.0)
			var r0: Vector3 = p0 + side * w0 + Vector3(0.0, drop0, 0.0)
			var l1: Vector3 = p1 - side * w1 + Vector3(0.0, drop1, 0.0)
			var r1: Vector3 = p1 + side * w1 + Vector3(0.0, drop1, 0.0)

			var c0: Color = base_col.lerp(mid_col, minf(t0 * 1.6, 1.0)).lerp(tip_col, maxf(t0 - 0.45, 0.0) * 1.7)
			var c1: Color = base_col.lerp(mid_col, minf(t1 * 1.6, 1.0)).lerp(tip_col, maxf(t1 - 0.45, 0.0) * 1.7)

			# Left leaflet quad (two triangles, V-cupped along midrib for lush 3D volume)
			var n_l: Vector3 = (Vector3.UP * 0.82 - side * 0.22 + dir * 0.1).normalized()
			var n_r: Vector3 = (Vector3.UP * 0.82 + side * 0.22 + dir * 0.1).normalized()
			_add_tri(st, p0, l0, l1, c0, c0, c1, n_l)
			_add_tri(st, p0, l1, p1, c0, c1, c1, n_l)
			# Right leaflet quad
			_add_tri(st, p0, r1, r0, c0, c1, c0, n_r)
			_add_tri(st, p0, p1, r1, c0, c1, c1, n_r)

	return st.commit()


static func _add_tri(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, ca: Color, cb: Color, cc: Color, n: Vector3) -> void:
	st.set_color(ca); st.set_normal(n); st.add_vertex(a)
	st.set_color(cb); st.set_normal(n); st.add_vertex(b)
	st.set_color(cc); st.set_normal(n); st.add_vertex(c)
