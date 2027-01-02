shader_type spatial;
render_mode blend_mix, depth_draw_opaque, cull_disabled, diffuse_burley, specular_schlick_ggx;

uniform vec3 base_tint : source_color = vec3(0.14, 0.24, 0.16);
uniform float wind_strength = 0.35; // 0.35 calm dappled sun -> 1.15 storm cloudburst
uniform float roughness_val = 0.88;
uniform float backlight_amount = 0.22;
uniform float is_trunk = 0.0;

varying vec3 v_col;
varying float v_h;

void vertex() {
	// Keep y=0 trunk base 100% locked in the ground while upper boughs & crowns sway organically
	float h = pow(clamp(VERTEX.y / 9.0, 0.0, 1.4), 1.7);
	float phase = MODEL_MATRIX[3].x * 0.35 + MODEL_MATRIX[3].z * 0.45;
	float speed_mul = mix(1.0, 1.65, clamp((wind_strength - 0.35) / 0.80, 0.0, 1.0));

	float slow_sway = sin(TIME * 1.15 * speed_mul + phase);
	float flutter = sin(TIME * 2.85 * speed_mul + phase * 1.9 + VERTEX.y * 0.45) * (1.0 - is_trunk * 0.72);
	float disp_x = (slow_sway * 0.72 + flutter * 0.28) * wind_strength * 0.56 * h;
	float disp_z = (cos(TIME * 0.92 * speed_mul + phase * 1.25) * 0.58 + flutter * 0.22) * wind_strength * 0.42 * h;

	VERTEX.x += disp_x;
	VERTEX.z += disp_z;

	if (is_trunk < 0.5) {
		NORMAL = normalize(mix(NORMAL, vec3(0.0, 1.0, 0.0), 0.58));
	}
	v_col = COLOR.rgb;
	v_h = clamp(VERTEX.y / 6.5, 0.0, 1.0);
}

void fragment() {
	vec3 tint = base_tint * (is_trunk < 0.5 ? v_col : vec3(1.0));
	float ao = is_trunk < 0.5 ? mix(0.76, 1.06, smoothstep(0.0, 0.88, v_h)) : mix(0.80, 1.02, v_h);
	ALBEDO = tint * ao;
	ROUGHNESS = roughness_val;
	SPECULAR = is_trunk < 0.5 ? 0.16 : 0.10;
	EMISSION = is_trunk < 0.5 ? tint * 0.055 : vec3(0.0);
	BACKLIGHT = is_trunk < 0.5 ? tint * backlight_amount : vec3(0.0);
}
