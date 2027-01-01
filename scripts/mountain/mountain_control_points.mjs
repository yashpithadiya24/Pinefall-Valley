// Stacked East-West Himalayan / Tianmen switchback control points (~1,606 m, 0 -> +220 m).
// [x, y, z, tag] stepping inward toward mountain core (-Z) as elevation climbs.

export function buildSwitchbackControlPoints() {
  return [
    // Leg 1 (Eastbound): FOOTHILL BASE (0 m)
    [-98, 0.0, 118, "base"],
    [-72, 0.0, 118, "base"],
    [-20, 6.0, 114, "foothill"],
    [22, 13.0, 120, "foothill"],
    [76, 22.0, 112, "foothill"],
    // Hairpin 1 (East nose)
    [104, 27.0, 98, "hairpin"],
    [82, 32.0, 84, "foothill"],
    // Leg 2 (Westbound): climbs to CHAI POINT (~55 m)
    [28, 41.0, 86, "foothill"],
    [-16, 48.0, 78, "foothill"],
    [-60, 55.0, 84, "cp_chai"],
    [-82, 55.0, 82, "cp_chai"],
    // Hairpin 2 (West nose)
    [-106, 61.0, 68, "hairpin"],
    [-84, 67.0, 54, "gorge"],
    // Leg 3 (Eastbound): Cliff Overhang + Waterfall Slick Ledge
    [-38, 76.0, 52, "overhang"],
    [6, 84.0, 56, "gorge"],
    [48, 91.0, 48, "waterfall"],
    [78, 96.0, 48, "gorge"],
    // Hairpin 3 (East nose)
    [102, 102.0, 34, "hairpin"],
    [80, 107.0, 20, "gorge"],
    // Leg 4 (Westbound): rising cleanly above Cloud Sea (Y = 104 m)
    [24, 111.0, 18, "gorge"],
    [-24, 114.0, 16, "gorge"],
    [-70, 115.0, 18, "cp_gorge"],
    [-86, 115.0, 16, "cp_gorge"],
    // Hairpin 4 (West nose)
    [-106, 121.0, 2, "hairpin"],
    [-82, 127.0, -12, "tunnel"],
    // Leg 5 (Eastbound): Guoliang 3-segment Rock Window Gallery looking SOUTH over Cloud Sea!
    [-36, 134.0, -14, "tunnel"],
    [2, 138.0, -14, "tunnel"],
    [48, 145.0, -12, "ridge"],
    [76, 150.0, -14, "ridge"],
    // Hairpin 5 (East nose)
    [98, 156.0, -28, "hairpin"],
    [76, 161.0, -42, "ridge"],
    // Leg 6 (Westbound): Exposed Cloud Ridge above clouds + rockfall zone
    [20, 168.0, -40, "ridge"],
    [-28, 174.0, -46, "cp_cloud"],
    [-64, 175.0, -44, "cp_cloud"],
    // Hairpin 6 (West nose)
    [-88, 181.0, -58, "hairpin"],
    [-66, 187.0, -72, "snow"],
    // Leg 7 (Eastbound): Zoji La snow-walled climb
    [-16, 194.0, -72, "snow"],
    [34, 200.0, -68, "snow"],
    [66, 204.0, -72, "snow"],
    // Hairpin 7 (East nose)
    [84, 210.0, -86, "hairpin"],
    [60, 214.0, -100, "snow"],
    // Leg 8 (Final Westbound): SKY PEAK (+220 m Summit)
    [16, 219.0, -100, "cp_sky"],
    [-14, 220.0, -102, "cp_sky"],
    [-36, 220.0, -102, "cp_sky"],
  ].map(([x, y, z, tag]) => ({ x, y, z, tag }));
}
