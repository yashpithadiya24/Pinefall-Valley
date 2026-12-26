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
| `trail_pickup` | `0.68` | `[-0.675, +0.675]` | `[-1.930, -0.430]` | `1.35 × 1.50` | `1.145` (bed cap) | Ribbed bed liner strips sit `+0.010 m` high (`y = 0.690`); holds `supply_crate` (`0.90³ m`). |
| `mud_buggy` | `0.72` | `[-0.560, +0.560]` | `[-1.500, -0.760]` | `1.12 × 0.74` | `1.06` (tub) / `1.264` (rack rail) | Compact open rear utility bay behind roll-cage crossbar. |
| `timber_truck` | `1.14` | `[-1.015, +1.015]` | `[-3.130, +0.106]` | `2.03 × 3.24` (deck) | `2.04` (side stakes) / `2.336` (headboard) | 9 timber planks (`x ∈ [-1.003, +1.003]`, rear sill outer edge `z = -3.20`). |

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
4. Target budget: **`<= 250 KB`** per optimized uncompressed vehicle `.glb`.
