shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_disabled, diffuse_burley, specular_schlick_ggx;

uniform vec3 base_tint : source_color = vec3(1.0, 1.0, 1.0);
uniform float wind_strength = 0.09;
uniform float wind_speed = 1.65;
uniform float roughness_val = 0.78;
uniform float backlight_amount = 0.34;
uniform float height_factor = 1.0;

varying vec3 v_col;
varying float v_height;

void vertex() {
	vec4 wp = MODEL_MATRIX * vec4(VERTEX, 1.0);
	float h = clamp(VERTEX.y / max(height_factor, 0.15), 0.0, 1.0);
	float sway_weight = h * h;
	float phase = wp.x * 0.55 + wp.z * 0.42 + TIME * wind_speed;
	float gust = sin(TIME * 0.52 + wp.x * 0.11 + wp.z * 0.09) * 0.45 + 0.55;
	float dx = sin(phase) * wind_strength * sway_weight * gust;
	float dz = cos(phase * 0.81 + 1.3) * wind_strength * 0.7 * sway_weight * gust;
	VERTEX.x += dx;
	VERTEX.z += dz;

	// Upward-biased normals keep ferns & undergrowth softly lit under canopy (never black)
	NORMAL = normalize(mix(NORMAL, vec3(0.0, 1.0, 0.0), 0.68));
	v_col = COLOR.rgb;
	v_height = h;
}

void fragment() {
	vec3 tint = base_tint * v_col;
	// Subtle vertical shading + soft forest-floor bounce so shadowed canopy never crushes black
	float ao = mix(0.76, 1.05, smoothstep(0.0, 0.88, v_height));
	ALBEDO = tint * ao;
	ROUGHNESS = roughness_val;
	SPECULAR = 0.16;
	EMISSION = tint * 0.055;
	BACKLIGHT = tint * backlight_amount;
}
