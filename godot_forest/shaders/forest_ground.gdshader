shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_back, diffuse_burley, specular_schlick_ggx;

uniform sampler2D albedo_noise_tex : filter_linear_mipmap, repeat_enable;
uniform sampler2D normal_noise_tex : hint_normal, filter_linear_mipmap, repeat_enable;
uniform sampler2D detail_noise_tex : filter_linear_mipmap, repeat_enable;
uniform float world_uv_scale = 0.09;
uniform float detail_uv_scale = 0.42;
uniform float normal_strength = 0.95;

// Damp Pacific Northwest palette (zero neon green, zero orange leaves)
uniform vec3 dirt_dark : source_color = vec3(0.24, 0.19, 0.14);   // damp ruts
uniform vec3 dirt_mid : source_color = vec3(0.34, 0.285, 0.227);   // #57493a
uniform vec3 dirt_light : source_color = vec3(0.431, 0.365, 0.294);// #6e5d4b
uniform vec3 moss_dark : source_color = vec3(0.141, 0.22, 0.137);  // #243823
uniform vec3 moss_mid : source_color = vec3(0.204, 0.31, 0.176);   // #344f2d
uniform vec3 moss_needle : source_color = vec3(0.19, 0.17, 0.115); // pine litter
uniform vec3 rock_base : source_color = vec3(0.31, 0.329, 0.306);  // #4f544e
uniform vec3 rock_moss : source_color = vec3(0.22, 0.29, 0.20);

varying vec3 v_world_pos;
varying vec3 v_world_nrm;

void vertex() {
	vec4 wp = MODEL_MATRIX * vec4(VERTEX, 1.0);
	v_world_pos = wp.xyz;
	v_world_nrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	vec2 uv_macro = v_world_pos.xz * world_uv_scale;
	vec2 uv_detail = v_world_pos.xz * detail_uv_scale;
	vec2 uv_fine = v_world_pos.xz * 1.15;

	float n_macro = texture(albedo_noise_tex, uv_macro).r;
	float n_detail = texture(detail_noise_tex, uv_detail).r;
	float n_fine = texture(detail_noise_tex, uv_fine).r;

	// Vertex color splat weights: R=trail dirt, G=mossy floor, B=rocky banks, A=tire rut dampness
	vec3 w = max(COLOR.rgb, vec3(0.0));
	float w_sum = max(w.r + w.g + w.b, 0.001);
	w /= w_sum;
	float damp_rut = clamp(COLOR.a, 0.0, 1.0);

	// 1. Damp earthy trail dirt with tire tracks and scattered gravel flecks
	vec3 dirt_col = mix(dirt_mid, dirt_light, smoothstep(0.28, 0.78, n_macro * 0.65 + n_detail * 0.35));
	float pebble = smoothstep(0.74, 0.88, n_fine);
	dirt_col = mix(dirt_col, vec3(0.42, 0.41, 0.38), pebble * 0.36);
	dirt_col = mix(dirt_col, dirt_dark, damp_rut * 0.72);
	float trail_wetness = clamp(damp_rut * 0.65 + smoothstep(1.38, 1.05, v_world_pos.y) * 0.55, 0.0, 1.0);

	// 2. Deep shadowy mossy pine-needle forest floor
	vec3 floor_col = mix(moss_dark, moss_mid, smoothstep(0.25, 0.82, n_macro * 0.7 + n_detail * 0.3));
	float litter_patch = smoothstep(0.56, 0.82, n_detail * 0.6 + n_macro * 0.4);
	floor_col = mix(floor_col, moss_needle, litter_patch * 0.48);

	// 3. Weathered damp moss-tinted granite banks
	float slope_up = clamp(v_world_nrm.y, 0.0, 1.0);
	vec3 rock_col = mix(rock_base * 0.78, rock_base * 1.15, n_detail);
	rock_col = mix(rock_col, rock_moss, smoothstep(0.68, 0.94, slope_up) * 0.58 * n_macro);

	vec3 col = dirt_col * w.r + floor_col * w.g + rock_col * w.b;
	// Subtle darkening in low creek hollow for wet contact depth
	float bank_damp = smoothstep(1.85, 0.95, v_world_pos.y);
	col *= mix(1.0, 0.72, bank_damp * 0.85);

	// Blend two normal-map scales for fine pebbles on trail & organic floor depth
	vec3 nm1 = texture(normal_noise_tex, uv_detail).rgb;
	vec3 nm2 = texture(normal_noise_tex, uv_fine * 0.85 + vec2(0.37, 0.19)).rgb;
	vec3 nm_mix = normalize(mix(vec3(0.5, 0.5, 1.0), mix(nm1, nm2, 0.45), 0.72));

	ALBEDO = col;
	NORMAL_MAP = nm_mix;
	NORMAL_MAP_DEPTH = normal_strength * (0.7 + w.r * 0.45 + w.b * 0.55);
	ROUGHNESS = clamp(0.92 - trail_wetness * 0.28 - bank_damp * 0.16 + n_fine * 0.04, 0.48, 0.96);
	SPECULAR = mix(0.22, 0.45, max(trail_wetness, bank_damp * 0.6));
}
