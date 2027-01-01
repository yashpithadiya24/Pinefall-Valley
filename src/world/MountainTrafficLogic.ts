import { sampleSplineAtS, type MountainSplineSample } from "./MountainTypes.ts";

export type NpcKind = "bus" | "van";
export type NpcBehavior = "cruise" | "follow_npc" | "cautious_creep" | "yield_pass" | "blocked_wait" | "unblock_steer" | "unblock_reverse" | "falling";

export interface NpcTrafficUnit {
  id: number;
  kind: NpcKind;
  widthM: number;
  lengthM: number;
  massKg: number;
  s: number;
  cruiseSpeedMps: number;
  speedMps: number;
  targetSpeedMps: number;
  laneOffsetLeft: number;
  targetLaneLeft: number;
  x: number; y: number; z: number;
  yaw: number;
  pitchRad: number;
  behavior: NpcBehavior;
  hazardBlink: boolean;
  flashHeadlights: boolean;
  honkedBlind: boolean;
  honkedReply: boolean;
  impatientCooldown: number;
  blockedTimer: number;
  reverseTimer: number;
  reverseSteerSign: number;
  hadCollision: boolean;
  scrapeAwarded: boolean;
  fallingOffCliff: boolean;
  fallAnnounced: boolean;
  wheelSpin: number;
}

export interface TrafficEvents {
  npcHorns: Array<{ id: number; kind: NpcKind; echo: boolean; distM: number; x: number; y: number; z: number }>;
  oncomingWarning: boolean;
  oncomingDistM: number | null;
  mirrorScrapes: number;
  collisions: Array<{ id: number; x: number; y: number; z: number }>;
  cliffFalls: Array<{ id: number; kind: NpcKind }>;
}

export const MIN_NPC_SPAWN_SPACING_M = 35.0;
const NPC_FOLLOW_GAP_M = 14.0;
const NPC_SCAN_RANGE_M = 22.0;
const CLEARANCE_PASS_M = 2.0;
const MIRROR_SCRAPE_MAX_M = 0.65;

export class MountainTrafficLogic {
  readonly units: NpcTrafficUnit[] = [];
  private readonly spline: readonly MountainSplineSample[];
  private readonly totalLen: number;
  private nextId = 1;
  private spawnTimer = 3.0;

  constructor(spline: readonly MountainSplineSample[]) {
    this.spline = spline;
    this.totalLen = spline.length > 0 ? spline[spline.length - 1].s : 1500;
  }

  reset(): void { this.units.length = 0; this.spawnTimer = 2.5; }

  canSpawnAtS(candidateS: number): boolean {
    return this.units.every((u) => Math.abs(u.s - candidateS) >= MIN_NPC_SPAWN_SPACING_M);
  }

  spawnAhead(playerS: number, kind?: NpcKind, offsetM?: number, customLane?: number): NpcTrafficUnit | null {
    const dist = offsetM ?? 95 + Math.random() * 65;
    const spawnS = playerS + dist;
    if (spawnS >= this.totalLen - 28 || spawnS < 42 || !this.canSpawnAtS(spawnS)) return null;
    const chosen: NpcKind = kind ?? (Math.random() < 0.45 ? "bus" : "van");
    const widthM = chosen === "bus" ? 2.0 : 1.75;
    const lengthM = chosen === "bus" ? 5.6 : 4.0;
    const massKg = chosen === "bus" ? 2900 : 2100;
    const cruise = 5.5 + Math.random() * 2.5; // independent 5.5 - 8.0 m/s
    const pt = sampleSplineAtS(this.spline, spawnS);
    const maxLane = Math.max(0.25, pt.outW - widthM * 0.52);
    const randLane = customLane ?? (-(pt.innerSign ?? 1) * (0.2 + Math.random() * 0.6) * maxLane);
    const unit: NpcTrafficUnit = {
      id: this.nextId++, kind: chosen, widthM, lengthM, massKg,
      s: spawnS, cruiseSpeedMps: cruise, speedMps: cruise, targetSpeedMps: cruise,
      laneOffsetLeft: randLane, targetLaneLeft: randLane,
      x: pt.x + pt.lx * randLane, y: pt.y, z: pt.z + pt.lz * randLane,
      yaw: Math.atan2(-pt.tx, -pt.tz), pitchRad: (pt.grade * Math.PI) / 180,
      behavior: "cruise", hazardBlink: false, flashHeadlights: false,
      honkedBlind: false, honkedReply: false, impatientCooldown: 0,
      blockedTimer: 0, reverseTimer: 0, reverseSteerSign: 1,
      hadCollision: false, scrapeAwarded: false, fallingOffCliff: false, fallAnnounced: false, wheelSpin: 0,
    };
    this.units.push(unit);
    return unit;
  }

  onPlayerHorn(playerS: number): Array<{ id: number; kind: NpcKind; distM: number; x: number; y: number; z: number }> {
    const replies: Array<{ id: number; kind: NpcKind; distM: number; x: number; y: number; z: number }> = [];
    for (const u of this.units) {
      if (u.fallingOffCliff) continue;
      const ds = u.s - playerS;
      if (ds > -4 && ds <= 100) { u.honkedReply = true; replies.push({ id: u.id, kind: u.kind, distM: Math.max(0, ds), x: u.x, y: u.y, z: u.z }); }
    }
    return replies;
  }

  /** Evaluates autonomous avoidance, following gaps, reverse-escape arc & cliff-fall status. */
  step(
    dt: number, playerS: number, playerLateralLeft: number,
    playerWidthM: number, playerLengthM: number, allowAutoSpawn = true,
  ): TrafficEvents {
    const events: TrafficEvents = { npcHorns: [], oncomingWarning: false, oncomingDistM: null, mirrorScrapes: 0, collisions: [], cliffFalls: [] };

    if (allowAutoSpawn && this.units.length < 3) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && playerS > 24 && playerS < this.totalLen - 150) {
        const spawned = this.spawnAhead(playerS);
        this.spawnTimer = spawned ? 9.5 + Math.random() * 4.5 : 3.0;
      }
    }

    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      const pt = sampleSplineAtS(this.spline, u.s);
      if (u.fallingOffCliff || u.y < pt.y - 12) {
        if (!u.fallAnnounced) {
          u.fallingOffCliff = true; u.fallAnnounced = true; u.behavior = "falling";
          events.cliffFalls.push({ id: u.id, kind: u.kind });
        }
        continue;
      }

      const ds = u.s - playerS;
      const innerSign = pt.innerSign ?? 1;
      const maxOut = Math.max(0.25, pt.outW - u.widthM * 0.52);
      const defaultLane = -innerSign * Math.min(maxOut, 0.55);
      u.hazardBlink = false; u.flashHeadlights = false;
      u.impatientCooldown = Math.max(0, u.impatientCooldown - dt);

      if (ds > 0 && ds <= 75) {
        events.oncomingWarning = true;
        if (events.oncomingDistM === null || ds < events.oncomingDistM) events.oncomingDistM = ds;
        if (!u.honkedBlind && (pt.hairpin === 1 || ds < 52)) {
          u.honkedBlind = true;
          events.npcHorns.push({ id: u.id, kind: u.kind, echo: false, distM: ds, x: u.x, y: u.y, z: u.z });
        }
      }

      // Check 22 m forward scan cone for OTHER NPCs (descending ahead means other.s < u.s)
      let npcAhead: NpcTrafficUnit | null = null;
      let minGap = Infinity;
      for (const o of this.units) {
        if (o.id === u.id || o.fallingOffCliff) continue;
        const ahead = u.s - o.s;
        if (ahead > 0 && ahead < NPC_SCAN_RANGE_M && ahead < minGap) { minGap = ahead; npcAhead = o; }
      }

      const centerGap = Math.abs(playerLateralLeft - u.laneOffsetLeft);
      const sideClearance = centerGap - (playerWidthM * 0.5 + u.widthM * 0.5);
      const longGap = Math.abs(ds) - (playerLengthM * 0.5 + u.lengthM * 0.5);
      const hasRoom = centerGap >= CLEARANCE_PASS_M || sideClearance >= 0.30;

      // Active reverse-escape arc after being pinned > 3.5 s
      if (u.reverseTimer > 0) {
        u.reverseTimer = Math.max(0, u.reverseTimer - dt);
        u.behavior = "unblock_reverse";
        u.targetSpeedMps = -2.4;
        u.targetLaneLeft = Math.max(-pt.outW + 0.5, Math.min(pt.inW - 0.5, defaultLane + u.reverseSteerSign * 1.1));
        u.hazardBlink = true;
        if (u.reverseTimer <= 0) u.blockedTimer = 0;
      } else if (npcAhead && minGap < NPC_FOLLOW_GAP_M + 4) {
        u.behavior = "follow_npc";
        u.targetSpeedMps = Math.min(u.cruiseSpeedMps, Math.max(1.5, npcAhead.speedMps * 0.88));
        if (Math.abs(npcAhead.laneOffsetLeft - u.laneOffsetLeft) < 1.6 && pt.inW > 2.8) {
          u.targetLaneLeft = npcAhead.laneOffsetLeft > 0 ? -0.9 : 0.9; // overtake into open bay/side
        }
      } else if (ds > -4 && ds <= 24) {
        if (hasRoom) {
          u.behavior = "yield_pass"; u.targetSpeedMps = 2.6; u.hazardBlink = true; u.blockedTimer = 0;
          u.targetLaneLeft = defaultLane;
        } else if (ds < 16) {
          u.blockedTimer += dt;
          u.flashHeadlights = true;
          if (u.blockedTimer > 3.5) {
            u.reverseTimer = 2.0; u.reverseSteerSign = playerLateralLeft >= u.laneOffsetLeft ? -1 : 1;
            u.behavior = "unblock_reverse"; u.targetSpeedMps = -2.4;
          } else if (u.blockedTimer > 1.8) {
            u.behavior = "unblock_steer"; u.targetSpeedMps = 2.0;
            u.targetLaneLeft = playerLateralLeft >= u.laneOffsetLeft ? -maxOut : Math.min(pt.inW - 0.9, maxOut);
          } else {
            u.behavior = "blocked_wait"; u.targetSpeedMps = 0;
            if (u.impatientCooldown <= 0) {
              u.impatientCooldown = 3.2;
              events.npcHorns.push({ id: u.id, kind: u.kind, echo: false, distM: Math.max(0, ds), x: u.x, y: u.y, z: u.z });
            }
          }
        } else { u.behavior = "cautious_creep"; u.targetSpeedMps = 2.8; u.targetLaneLeft = defaultLane; }
      } else {
        u.behavior = "cruise"; u.targetSpeedMps = u.cruiseSpeedMps; u.targetLaneLeft = defaultLane;
        u.blockedTimer = Math.max(0, u.blockedTimer - dt * 2.0);
      }

      if (longGap < 0.0 && sideClearance < 0.0) { u.hadCollision = true; events.collisions.push({ id: u.id, x: u.x, y: u.y, z: u.z }); }
      if (!u.scrapeAwarded && !u.hadCollision && longGap < 0.4 && sideClearance >= 0.0 && sideClearance < MIRROR_SCRAPE_MAX_M) {
        u.scrapeAwarded = true; events.mirrorScrapes += 1;
      }
      if (u.y < -35 || u.s < playerS - 45 || u.s <= 14) this.units.splice(i, 1);
    }
    return events;
  }
}
