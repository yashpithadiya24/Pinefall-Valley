shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_back, diffuse_burley, specular_schlick_ggx;

uniform sampler2D ripple_normal : hint_normal, filter_linear_mipmap, repeat_enable;
uniform vec3 shallow_col : source_color = vec3(0.18, 0.30, 0.27);
uniform vec3 deep_col : source_color = vec3(0.08, 0.16, 0.16);
uniform vec2 flow_dir = vec2(0.0, 1.0);
uniform float flow_speed = 0.26;
uniform float alpha_base = 0.66;

varying vec3 v_world_pos;

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 uv1 = v_world_pos.xz * 0.19 + flow_dir * TIME * flow_speed;
	vec2 uv2 = v_world_pos.xz * 0.34 - flow_dir.yx * TIME * (flow_speed * 0.62);
	vec3 n1 = texture(ripple_normal, uv1).rgb;
	vec3 n2 = texture(ripple_normal, uv2).rgb;
	vec3 nm = normalize(mix(n1, n2, 0.5));

	float fres = pow(1.0 - clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0), 3.0);
	float foam = smoothstep(0.68, 0.90, nm.x * 0.5 + nm.y * 0.5);
	vec3 col = mix(shallow_col, deep_col, 0.35 + 0.35 * (1.0 - fres));
	col = mix(col, vec3(0.76, 0.84, 0.82), fres * 0.42 + foam * 0.22);

	ALBEDO = col;
	NORMAL_MAP = nm;
	NORMAL_MAP_DEPTH = 0.65;
	ROUGHNESS = 0.14;
	SPECULAR = 0.72;
	ALPHA = clamp(alpha_base + fres * 0.24 + foam * 0.12, 0.45, 0.92);
}
