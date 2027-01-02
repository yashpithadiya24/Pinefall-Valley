shader_type sky;

uniform vec3 zenith_color : source_color = vec3(0.24, 0.37, 0.40);
uniform vec3 horizon_color : source_color = vec3(0.56, 0.68, 0.64);
uniform vec3 ground_color : source_color = vec3(0.11, 0.16, 0.12);
uniform vec3 sun_tint : source_color = vec3(1.0, 0.91, 0.74);
uniform vec3 sun_dir = vec3(0.55, 0.46, -0.70);

void sky() {
	vec3 d = normalize(EYEDIR);
	float h = clamp(d.y, 0.0, 1.0);
	vec3 upper = mix(horizon_color, zenith_color, pow(h, 0.58));
	vec3 col = d.y >= 0.0 ? upper : mix(horizon_color * 0.72, ground_color, clamp(-d.y * 3.0, 0.0, 1.0));

	vec3 sdir = normalize(sun_dir);
	float sun_dot = max(dot(d, sdir), 0.0);
	col += sun_tint * pow(sun_dot, 16.0) * 0.34;
	col += sun_tint * smoothstep(0.996, 0.9994, sun_dot) * 1.4;

	// Soft Pacific Northwest high canopy mist bands
	float haze = exp(-abs(d.y) * 6.5);
	col = mix(col, horizon_color, haze * 0.42);
	COLOR = col;
}
