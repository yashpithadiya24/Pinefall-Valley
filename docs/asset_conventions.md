# Pinefall Valley — 3D Asset Conventions

This document records the canonical coordinate system, grounding rules, wheel node naming, and cargo bed dimensions shared across Sculta source scripts (`assets/sculta/**`), exported glTF assets (`public/models/*.glb`), and the Phase 2 Three.js / Rapier3D runtime.

## 1. Coordinate System & Units

- **Units:** Meters (`1.0` unit = `1.0 m`).
- **Source (Sculta-Pipe, right-handed Z-up):**
  - `X`: vehicle lateral axis (`+X` = driver's left, `-X` = driver's right), centered at `X = 0`.
  - `Y`: vehicle longitudinal axis (**`-Y` = front**, `+Y` = rear).
  - `Z`: vertical up (`Z = 0` = ground plane, tire bottoms sit flush at `Z = 0`).
- **Exported glTF 2.0 (right-handed Y-up):**
  - Sculta maps `(X, Y, Z) -> (X, Z, -Y)` on export (`asset.extras.sculta_yup = true`).
  - `X`: lateral (`+X` = driver's left, `-X` = driver's right), centered at `X = 0`.
  - **`Y`: up (`Y_min = 0.0` flush on ground plane).**
  - **`Z`: forward (`+Z` = front of vehicle, `-Z` = rear of vehicle).**

## 2. Wheel Naming, Hierarchy & Pivots

Every driven wheel is exported as a **separate named node** (never boolean-unioned with the chassis/body), with its local node origin centered at the exact wheel axle center (`| pivot("center")` in Sculta) so Three.js steering and spin act in place:

- **4×4 Vehicles (`trail_pickup`, `mud_buggy`):** `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`
- **6×6 Vehicle (`timber_truck`):** `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `wheel_rl2`, `wheel_rr2`
- Non-driven cosmetic tires (e.g. `mud_buggy` tailgate spare) MUST NOT use the `wheel_` prefix (`spare_tire` is used instead).

### Shared Wheel Mesh Optimization
To stay well within the `<= 250 KB` uncompressed `.glb` per-vehicle budget (with `--compress false`), each vehicle reuses `wheel_fl`'s mesh across all wheel nodes:
- Left wheels (`wheel_fl`, `wheel_rl`, `wheel_rl2`) have identity rotation `[0, 0, 0, 1]` (outboard hub faces `+X`).
- Right wheels (`wheel_fr`, `wheel_rr`, `wheel_rr2`) are rotated `180°` around `+Y` (`quaternion = [0, 1, 0, 0]`) so the outboard hub faces `-X`.
- In Phase 2 Three.js, wrap each wheel mesh node in a parent steering/suspension `Object3D` pivot at the wheel's `translation`, **or** invert the local spin angle (`-spin`) for right-side wheels when spinning directly around local `X`.
- On `mud_buggy`, `spare_tire` also reuses `wheel_fl`'s mesh with `rotation = [0, 0.70710678, 0, 0.70710678]` (`+90°` around `+Y`, outboard hub facing `-Z`) and `scale = [0.868, 0.868, 0.868]`.

## 3. Cargo Bed / Deck Bounds (Exported glTF Meters, Y-Up)

| Vehicle | `cargo_bed_floor_y` (m) | Inner `X` Bounds (m) | Inner `Z` Bounds (m) | Usable Width × Length (m) | Wall / Rail Top `Y` (m) | Notes |
| --- | :---: | :---: | :---: | :---: | :---: | --- |
| `trail_pickup` | `0.685` | `[-0.675, +0.675]` | `[-1.930, -0.430]` | `1.35 × 1.50` | `1.145` (bed cap) | Bedliner lifted `+0.005 m` (`base top y = 0.685 m`, ribs `y = 0.695 m`); holds `supply_crate` (`0.90³ m`). |
| `mud_buggy` | `0.72` | `[-0.560, +0.560]` | `[-1.500, -0.760]` | `1.12 × 0.74` | `1.06` (tub) / `1.264` (rack rail) | Compact open rear utility bay behind roll-cage crossbar. |
| `timber_truck` | `1.14` | `[-1.015, +1.015]` | `[-3.130, +0.106]` | `2.03 × 3.24` (deck) | `2.04` (side stakes) / `2.336` (headboard) | 9 timber planks (`x ∈ [-1.003, +1.003]`, rear sill outer edge `z = -3.20`). |
| `river_barge` | `0.85` | `[-1.700, +1.700]` | `[-1.700, +3.700]` | `3.40 × 5.40` (loading bay) | `1.16` (gunwale) / `2.80` (beacon) | Yellow guide stripes mark clear bay (`z ∈ [-1.71, +3.70]`); fits any hero vehicle or crates. |
| `basecamp_dock` | `1.00` | `[-4.790, +4.790]` | `[-2.790, +2.880]` | `9.58 × 5.67` (deck) | `1.88` (3-side fence) | Open `+Z` ramp edge; side stairway descends on `+X` (`x = +4.78 .. +5.88`, `z = -2.29 .. -0.91`). |

## 4. Wheel Axle Positions & Radii (Exported glTF Meters, Y-Up)

| Vehicle | Radius `r_w` (m) | Width `w_w` (m) | Track Center `±X` (m) | Axle `Z` Positions (m) |
| --- | :---: | :---: | :---: | --- |
| `trail_pickup` | `0.38` | `0.22` | `±0.815` | Front `+1.280`, Rear `-1.180` |
| `mud_buggy` | `0.44` | `0.28` | `±0.825` | Front `+1.220`, Rear `-1.080` |
| `timber_truck` | `0.46` | `0.28` | `±0.920` | Front `+2.280`, Rear 1 `-1.060`, Rear 2 `-2.180` |

## 5. Build & Optimization Pipeline

1. Author parametric solids in `assets/sculta/vehicles/<name>.sculta` (strict watertight `WT=ok`, `NM=0`, `B=0`).
2. Evaluate & render quad preview:
   ```bash
   npx sculta-3d eval --strict --scene --critique --profile visual --view quad --size 1024 \
     --render assets/previews/<name>.png --out public/models/<name>.raw.glb \
     assets/sculta/vehicles/<name>.sculta
   ```
3. Strip Sculta CAD-only mesh metadata (`sculta_surfaces`, `sculta_tri_surfaces`) and share identical wheel mesh references (preserving `asset.extras`, materials, wheel names, and axle pivots), then run:
   ```bash
   npx gltf-transform optimize <prep.glb> public/models/<name>.glb \
     --compress false --join false --palette false --flatten false --instance false --simplify false
   ```
   - `--join false` and `--flatten false` preserve separate named wheel/body nodes.
   - `--palette false` keeps named PBR materials directly usable in Three.js without atlas texture overhead.
   - `--simplify false` preserves exact `Y_min == 0.0` tire grounding with zero vertex drift.
4. Target budget: **`<= 250 KB`** per optimized uncompressed vehicle `.glb`, and **`<= 1.1 MB`** combined for the Step 1B-2 7-asset batch (`666.09 KB` actual).

## 6. Props & Structures Catalog (Exported glTF Meters, Y-Up)

| Asset | File | Bounding Box (W × H × L) | `Y_min` | Size (KB) | Notes |
| --- | --- | :---: | :---: | :---: | --- |
| `supply_crate` | `public/models/supply_crate.glb` | `0.90 × 0.90 × 0.90 m` | `0.0` | `42.54` | Re-exported with safe flags so rivets keep exact grounding. |
| `timber_bundle` | `public/models/timber_bundle.glb` | `1.15 × 0.87 × 2.85 m` | `0.0` | `107.93` | 6-log 3-2-1 pyramid with 2 iron/amber bands; fits `timber_truck` flatbed (`2.03 × 3.24 m`). |
| `camp_gear_pack` | `public/models/camp_gear_pack.glb` | `0.92 × 0.66 × 0.72 m` | `0.0` | `54.85` | Red jerrycan, cobalt cooler with white lid, tan bedroll, rear ammo tin on base mat. |
| `basecamp_dock` | `public/models/basecamp_dock.glb` | `10.88 × 1.88 × 6.00 m` | `0.0` | `148.82` | Deck surface at `Y = 1.00 m`; `+Z` front open; `+X` stairway reaches `Y = 0`. |
| `ranger_outpost` | `public/models/ranger_outpost.glb` | `6.22 × 4.00 × 4.71 m` | `0.0` | `90.24` | Porch/awning faces `+Z`; 2 solar panels on `+Z` roof slope; stone chimney on `-X`. |
| `cargo_crane` | `public/models/cargo_crane.glb` | `2.20 × 5.11 × 3.36 m` | `0.0` | `78.31` | Base footprint `2.20 × 2.20 m`; boom extends forward overhead to `z = +2.12 m`. |
| `fork_signpost` | `public/models/fork_signpost.glb` | `1.56 × 2.40 × 0.68 m` | `0.0` | `52.79` | Arrow boards point `-X` (upper) and `+X` (lower); stone cairn base grounded at `Y = 0`. |

## 7. Animated Nodes & Pivots (Exported glTF Meters, Y-Up)

| Asset | Node Name | Pivot Translation `[x, y, z]` | Motion Axis / Purpose |
| --- | --- | :---: | --- |
| `river_barge` | `ramp_front` | `[0, 0.85, 3.75]` | Rotate around local `X` to lower/raise bow ramp onto dock deck (stowed upright at ~`58°`). |
| `cargo_crane` | `crane_base` | `[0, 0, 0]` | Fixed pedestal anchored flush at `Y = 0`. |
| `cargo_crane` | `crane_turret` | `[0, 1.18, 0]` | Rotate around `Y` to slew cab and counterweight. |
| `cargo_crane` | `crane_boom` | `[-0.28, 1.65, 0.22]` | Rotate around `X` to luff boom arm (reparent under `crane_turret` via `attach()` in Three.js). |
| `cargo_crane` | `crane_hook` | `[-0.28, 4.86, 1.78]` | Translate/scale along `Y` to hoist block & hook (reparent under `crane_boom` via `attach()` in Three.js). |
| `bridge_segment` | `plank_01` .. `plank_10` | `[0, 0.92, -2.70]` .. `[0, 0.92, +2.70]` | `0.60 m` pitch (`deck_top_y = 0.96 m`, thickness `0.08 m`); tilt/sag/drop individually for Trail State Ledger. |
| `waterfall_foam` | `water_sheet`, `foam_base` | `[0, 0, 0]` | Animate UV/offset/bobbing separately for falling water ribbons vs. splash-pool foam puffs. |
| `mud_rut_patch` | `puddle_surface` | `[0, 0, 0]` | Separate glossy puddle mesh (`roughness = 0.08`) spanning `y = 0.068 .. 0.090 m` for ripples/reflection. |
| `grizzly_bear` | `head` | `[0, 0.88, 0.58]` | Neck pivot; rotate around `Y` to turn head toward player truck on horn. |
| `valley_stag` | `head_antlers` | `[0, 1.06, 0.52]` | Neck pivot; rotate around `Y` (and subtle pitch `X`) to alert toward player truck on horn. |

## 8. Hazards, Instanced Wilderness Props & Wildlife (Step 1B-3, Exported glTF Y-Up)

- **Step 1B-3 Batch Total (12 `.glb` files):** `294,028 B` (`294.03 KB` / `0.280 MiB`, well under `<= 900 KB` budget).
- **Full Canonical Hero Asset Pack (23 `.glb` files, excl. 2 legacy `supply_crate_test*.glb`):** `1,667.33 KB` (`1.590 MiB`, ~13.3% of the 12 MB web boot budget).

| Asset | File | Bounding Box (W × H × L) | `Y_min` | Size (KB) | Notes / Instancing |
| --- | --- | :---: | :---: | :---: | --- |
| `bridge_segment` | `public/models/bridge_segment.glb` | `4.40 × 1.40 × 6.00 m` | `0.0` | `52.38` | **`deck_top_y = 0.96 m`**; 10 separate planks (`plank_01..10`) share 2 alternating meshes (`meshes=5`). |
| `landslide_boulder_a` | `public/models/landslide_boulder_a.glb` | `1.68 × 1.36 × 1.41 m` | `0.0` | `7.95` | 90 tris, single mesh — ideal for `THREE.InstancedMesh` rockfalls. |
| `landslide_boulder_b` | `public/models/landslide_boulder_b.glb` | `1.26 × 0.84 × 0.99 m` | `0.0` | `7.95` | 90 tris, single mesh — cooler grey-tan limestone variant. |
| `roadblock_sawhorse` | `public/models/roadblock_sawhorse.glb` | `1.60 × 0.95 × 0.68 m` | `0.0` | `23.65` | Upright A-frame; amber/charcoal striped beam faces `+Z`. |
| `waterfall_foam` | `public/models/waterfall_foam.glb` | `4.50 × 6.00 × 2.58 m` | `0.0` | `50.14` | Cascade faces `+Z`; `water_sheet` & `foam_base` separated for animation. |
| `mud_rut_patch` | `public/models/mud_rut_patch.glb` | `4.40 × 0.22 × 6.00 m` | `0.0` | `10.11` | Twin ruts along `Z` (`x = ±0.85 m`); `puddle_surface` separate. |
| `pine_tree_a` | `public/models/pine_tree_a.glb` | `2.28 × 6.20 × 2.34 m` | `0.0` | `12.04` | 4-tier alpine pine (lean faceted cones) — `THREE.InstancedMesh` friendly. |
| `pine_tree_b` | `public/models/pine_tree_b.glb` | `2.13 × 4.40 × 2.18 m` | `0.0` | `10.13` | 3-tier broader spruce — `THREE.InstancedMesh` friendly. |
| `cliff_rock` | `public/models/cliff_rock.glb` | `2.63 × 1.70 × 2.01 m` | `0.0` | `8.77` | 120 tris, single mesh with flat top shelf — `THREE.InstancedMesh` friendly. |
| `fence_post_rail` | `public/models/fence_post_rail.glb` | `3.00 × 0.95 × 0.20 m` | `0.0` | `13.06` | Modular guardrail tiling seamlessly at `3.0 m` intervals along `X`. |
| `grizzly_bear` | `public/models/grizzly_bear.glb` | `0.88 × 1.24 × 2.14 m` | `0.0` | `40.85` | Faces `+Z`; separate `head` node pivoted at `[0, 0.88, 0.58]`. |
| `valley_stag` | `public/models/valley_stag.glb` | `0.74 × 1.65 × 1.75 m` | `0.0` | `57.02` | Faces `+Z`; separate `head_antlers` node pivoted at `[0, 1.06, 0.52]`. |

## 9. Undergrowth Pack, CC0 PBR Textures & Collision Tooling (Step 1F)

4 ultra-lightweight (`<= 12 KB` each) instancing-ready undergrowth `.glb` assets (`--strict`, `WT=ok / NM=0 / B=0`, grounded flush at `Y = 0`):

| Asset | File | Bounding Box (W × H × L) | `Y_min` | Size (KB) | Notes / Instancing |
| --- | --- | :---: | :---: | :---: | --- |
| `bush_cluster` | `public/models/bush_cluster.glb` | `1.50 × 0.83 × 0.92 m` | `0.0` | `9.68` | 3-lobe faceted `subdiv=0` shrub; matte mossy olive (`roughness=0.95`). |
| `grass_tuft` | `public/models/grass_tuft.glb` | `0.60 × 0.47 × 0.58 m` | `0.0` | `6.30` | 7 angled 3-sided meadow grass blades; `castShadow=false` when instanced. |
| `wildflower_patch` | `public/models/wildflower_patch.glb` | `0.55 × 0.46 × 0.46 m` | `0.0` | `10.89` | 4 grass blades + 4 stemmed upward-cupped yellow/white alpine blooms; `castShadow=false`. |
| `roadside_stone` | `public/models/roadside_stone.glb` | `0.73 × 0.32 × 0.52 m` | `0.0` | `9.79` | Low faceted mossy trailside stone cluster for road shoulders & abutments. |

### CC0 PBR Texture Attribution (`public/textures/pbr/`)
Seamless 256×256 photogrammetry maps (`570.95 KB` total, `<= 600 KB` budget) sourced from **Poly Haven** (CC0 1.0 Universal) via [`wrong-nebula/rootcause`](https://github.com/wrong-nebula/rootcause) (`assets/pbr`), documented in `public/textures/pbr/LICENSE.txt`:
- `meadow_grass_albedo.png` (`141.95 KB`) & `meadow_grass_nor_gl.png` (`147.66 KB`) ← Poly Haven `leafy_grass`
- `forest_floor_albedo.png` (`160.34 KB`) ← Poly Haven `forest_floor`
- `alpine_granite_albedo.png` (`120.31 KB`) ← Poly Haven `cliff_side`
- Dirt roads (`road_surface`) use a 512×512 procedural `CanvasTexture` (`#c49a6c` warm sandy-ochre base + `#7c5838` dual tire ruts, zero green vertex-color multiply).

### Optional Phase 2 Tooling Verified
- **`hullyeah-3d v0.4 (WASM)`** verified runnable via `npx -y hullyeah-3d --help` (supports `spec`, `inspect`, `eval --strict`, `--normal-map`, `--ao-map`, `--orm-map`, and convex hull / `UCX_*` collision authoring for Phase 2 Rapier3D integration).

## 10. Fun Pass 2A — Set-Pieces & Truck Accessories (Exported glTF Y-Up)

8 new strict watertight (`WT=ok / NM=0 / B=0`, grounded flush at `Y_min = 0.0`) Sculta hero assets bringing the canonical manifest to **35** hero/prop/environment `.glb`s (+ 1 terrain `.glb`):

| Asset | File | Bounding Box (W × H × L) | `Y_min` | Size (KB) | Deck / Key Notes |
| --- | --- | :---: | :---: | :---: | --- |
| `firewatch_tower` | `public/models/firewatch_tower.glb` | `4.600 × 11.500 × 4.620 m` | `0.0000` | `225.88` | Concrete footing piers, X-braced stilts, 2-flight stairs, wrap-around catwalk, warm glowing lookout cabin, hip roof & red beacon mast. |
| `log_beam_bridge` | `public/models/log_beam_bridge.glb` | `3.400 × 0.893 × 10.000 m` | `0.0000` | `48.14` | **`deck_top_y = 0.76 m`**; twin parallel debarked log pairs, iron lashing bands, cross-sleepers & wheel-guide curb logs. |
| `ramp_jump_bridge` | `public/models/ramp_jump_bridge.glb` | `4.600 × 1.887 × 6.880 m` | `0.0000` | `90.74` | **`slope ≈ 16.0°`**; entry grounded at `-Z`, launch deck climbs from `0.05 m` to `1.66 m` at `+Z` with splintered tip planks & amber-black hazard curbs. |
| `steel_bridge` | `public/models/steel_bridge.glb` | `4.869 × 3.200 × 12.000 m` | `0.0000` | `170.70` | **`deck_top_y = 0.72 m`**; open-top red-oxide Warren pony truss (clears 3× stacked cargo), steel bearing shoes & timber deck. |
| `breakable_barricade` | `public/models/breakable_barricade.glb` | `4.201 × 1.400 × 0.500 m` | `0.0000` | `36.36` | Red-white hazard planks; distinct smashable nodes (`post_left`, `post_mid`, `post_right`, `plank_upper_*`, `plank_lower_*`, `brace_mid`). |
| `roof_lightbar` | `public/models/roof_lightbar.glb` | `1.200 × 0.220 × 0.218 m` | `0.0000` | `57.67` | Chrome crossbar with 4 warm-white emissive off-road spotlights (`+Z` forward). |
| `snorkel_exhaust` | `public/models/snorkel_exhaust.glb` | `0.180 × 1.150 × 0.335 m` | `0.0000` | `27.61` | Matte-black raised overland intake scoop with mounting clamps & slatted grille (`+Z` forward). |
| `heavy_bullbar` | `public/models/heavy_bullbar.glb` | `1.534 × 0.651 × 0.472 m` | `0.0000` | `48.97` | Matte-charcoal tubular safari brush guard, skid pan, winch fairlead slot & twin red tow shackles (`+Z` forward). |

## 11. Unique Checkpost Buildings (Pre-Merge Polish Pass, `public/assets/models/`)

4 strict watertight (`WT=ok / NM=0 / B=0`, grounded flush at `Y_min = 0.0`) Sculta buildings replacing cloned `ranger_outpost.glb` cabins across the valley while keeping `public/models/` untouched (36 GLBs byte-locked):

| Asset | File | Bounding Box (W × H × L) | `Y_min` | Size (KB) | Preview PNG |
| --- | --- | :---: | :---: | :---: | --- |
| `river_station_booth` | `public/assets/models/river_station_booth.glb` | `4.33 × 3.81 × 3.76 m` | `0.000` | `77.45` | `docs/previews/checkposts/river_station_booth.png` |
| `pine_ridge_gatehouse` | `public/assets/models/pine_ridge_gatehouse.glb` | `7.45 × 5.50 × 4.21 m` | `0.000` | `32.91` | `docs/previews/checkposts/pine_ridge_gatehouse.png` |
| `sawmill_shed` | `public/assets/models/sawmill_shed.glb` | `7.06 × 4.61 × 4.70 m` | `0.000` | `82.81` | `docs/previews/checkposts/sawmill_shed.png` |
| `summit_shelter` | `public/assets/models/summit_shelter.glb` | `5.06 × 5.60 × 4.70 m` | `0.000` | `29.93` | `docs/previews/checkposts/summit_shelter.png` |
