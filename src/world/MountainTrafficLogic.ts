import { sampleSplineAtS, type MountainSplineSample } from "./MountainTypes.ts";

export type NpcKind = "bus" | "van";
export type NpcBehavior = "cruise" | "cautious_creep" | "yield_pass" | "blocked_wait";

export interface NpcTrafficUnit {
  id: number;
  kind: NpcKind;
  widthM: number;
  lengthM: number;
  s: number;
  speedMps: number;
  targetSpeedMps: number;
  laneOffsetLeft: number; // negative = outer abyss lane
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitchRad: number;
  behavior: NpcBehavior;
  hazardBlink: boolean;
  flashHeadlights: boolean;
  honkedBlind: boolean;
  honkedReply: boolean;
  impatientCooldown: number;
  passedPlayer: boolean;
  hadCollision: boolean;
  scrapeAwarded: boolean;
  wheelSpin: number;
}

export interface TrafficEvents {
  npcHorns: Array<{ id: number; kind: NpcKind; echo: boolean; distM: number; x: number; y: number; z: number }>;
  oncomingWarning: boolean;
  oncomingDistM: number | null;
  mirrorScrapes: number;
  collisions: Array<{ id: number; x: number; y: number; z: number }>;
}

const SPAWN_MIN_M = 110;
const SPAWN_MAX_M = 158;
const CRUISE_SPEED_BUS = 5.4;
const CRUISE_SPEED_VAN = 6.2;
const CREEP_SPEED_MPS = 2.5;
const CLEARANCE_PASS_M = 2.2;
const MIRROR_SCRAPE_MAX_M = 0.65;

export class MountainTrafficLogic {
  readonly units: NpcTrafficUnit[] = [];
  private readonly spline: readonly MountainSplineSample[];
  private readonly totalLen: number;
  private nextId = 1;
  private spawnTimer = 3.5;

  constructor(spline: readonly MountainSplineSample[]) {
    this.spline = spline;
    this.totalLen = spline.length > 0 ? spline[spline.length - 1].s : 1500;
  }

  reset(): void {
    this.units.length = 0;
    this.spawnTimer = 2.5;
  }

  spawnAhead(playerS: number, kind?: NpcKind, offsetM?: number): NpcTrafficUnit | null {
    const dist = offsetM ?? SPAWN_MIN_M + Math.random() * (SPAWN_MAX_M - SPAWN_MIN_M);
    const spawnS = playerS + dist;
    if (spawnS >= this.totalLen - 28 || spawnS < 45) return null;
    const chosen: NpcKind = kind ?? (Math.random() < 0.45 ? "bus" : "van");
    const widthM = chosen === "bus" ? 2.0 : 1.75;
    const lengthM = chosen === "bus" ? 5.6 : 4.0;
    const pt = sampleSplineAtS(this.spline, spawnS);
    const laneLeft = -(pt.innerSign ?? 1) * Math.max(0.55, pt.outW - widthM * 0.58 - 0.18);
    const unit: NpcTrafficUnit = {
      id: this.nextId++,
      kind: chosen,
      widthM,
      lengthM,
      s: spawnS,
      speedMps: chosen === "bus" ? CRUISE_SPEED_BUS : CRUISE_SPEED_VAN,
      targetSpeedMps: chosen === "bus" ? CRUISE_SPEED_BUS : CRUISE_SPEED_VAN,
      laneOffsetLeft: laneLeft,
      x: pt.x + pt.lx * laneLeft,
      y: pt.y,
      z: pt.z + pt.lz * laneLeft,
      yaw: Math.atan2(-pt.tx, -pt.tz), // descending opposite to climb
      pitchRad: (pt.grade * Math.PI) / 180, // nose pitches downhill as NPC descends
      behavior: "cruise",
      hazardBlink: false,
      flashHeadlights: false,
      honkedBlind: false,
      honkedReply: false,
      impatientCooldown: 0,
      passedPlayer: false,
      hadCollision: false,
      scrapeAwarded: false,
      wheelSpin: 0,
    };
    this.units.push(unit);
    return unit;
  }

  /** Player pressed Horn (H) — any NPC within 100 m ahead echoes back immediately! */
  onPlayerHorn(playerS: number): Array<{ id: number; kind: NpcKind; distM: number; x: number; y: number; z: number }> {
    const replies: Array<{ id: number; kind: NpcKind; distM: number; x: number; y: number; z: number }> = [];
    for (const u of this.units) {
      const ds = u.s - playerS;
      if (ds > -4 && ds <= 100) {
        u.honkedReply = true;
        replies.push({ id: u.id, kind: u.kind, distM: Math.max(0, ds), x: u.x, y: u.y, z: u.z });
      }
    }
    return replies;
  }

  step(
    dt: number,
    playerS: number,
    playerLateralLeft: number,
    playerWidthM: number,
    playerLengthM: number,
    allowAutoSpawn = true,
  ): TrafficEvents {
    const events: TrafficEvents = { npcHorns: [], oncomingWarning: false, oncomingDistM: null, mirrorScrapes: 0, collisions: [] };

    if (allowAutoSpawn && this.units.length < 2) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && playerS > 24 && playerS < this.totalLen - 160) {
        const spawned = this.spawnAhead(playerS);
        this.spawnTimer = spawned ? 11.0 + Math.random() * 5.0 : 4.0;
      }
    }

    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      const pt = sampleSplineAtS(this.spline, u.s);
      const ds = u.s - playerS; // + = NPC ahead of player
      const cruise = u.kind === "bus" ? CRUISE_SPEED_BUS : CRUISE_SPEED_VAN;
      const desiredLaneLeft = -(pt.innerSign ?? 1) * Math.max(0.55, pt.outW - u.widthM * 0.56 - 0.14);
      u.laneOffsetLeft += (desiredLaneLeft - u.laneOffsetLeft) * Math.min(1, dt * 2.5);

      const centerGap = Math.abs(playerLateralLeft - u.laneOffsetLeft);
      const sideClearance = centerGap - (playerWidthM * 0.5 + u.widthM * 0.5);
      const longitudinalGap = Math.abs(ds) - (playerLengthM * 0.5 + u.lengthM * 0.5);
      const hasRoomToPass = centerGap >= CLEARANCE_PASS_M || sideClearance >= 0.35;

      u.hazardBlink = false;
      u.flashHeadlights = false;
      u.impatientCooldown = Math.max(0, u.impatientCooldown - dt);

      if (ds > 0 && ds <= 75) {
        events.oncomingWarning = true;
        if (events.oncomingDistM === null || ds < events.oncomingDistM) events.oncomingDistM = ds;
        if (!u.honkedBlind && (pt.hairpin === 1 || ds < 55)) {
          u.honkedBlind = true;
          events.npcHorns.push({ id: u.id, kind: u.kind, echo: false, distM: ds, x: u.x, y: u.y, z: u.z });
        }
      }

      if (ds > -4 && ds <= 25) {
        if (hasRoomToPass) {
          u.behavior = "yield_pass";
          u.targetSpeedMps = CREEP_SPEED_MPS;
          u.hazardBlink = true;
        } else if (ds < 16) {
          u.behavior = "blocked_wait";
          u.targetSpeedMps = 0;
          u.flashHeadlights = true;
          if (u.impatientCooldown <= 0) {
            u.impatientCooldown = 3.2;
            events.npcHorns.push({ id: u.id, kind: u.kind, echo: false, distM: Math.max(0, ds), x: u.x, y: u.y, z: u.z });
          }
        } else {
          u.behavior = "cautious_creep";
          u.targetSpeedMps = CREEP_SPEED_MPS;
        }
      } else {
        u.behavior = "cruise";
        u.targetSpeedMps = cruise;
      }

      u.speedMps += (u.targetSpeedMps - u.speedMps) * Math.min(1, dt * 4.2);
      u.s -= u.speedMps * dt;
      u.wheelSpin += u.speedMps * dt * 2.4;

      const nextPt = sampleSplineAtS(this.spline, u.s);
      u.x = nextPt.x + nextPt.lx * u.laneOffsetLeft;
      u.y = nextPt.y;
      u.z = nextPt.z + nextPt.lz * u.laneOffsetLeft;
      u.yaw = Math.atan2(-nextPt.tx, -nextPt.tz);
      u.pitchRad = (nextPt.grade * Math.PI) / 180;

      if (longitudinalGap < 0.0 && sideClearance < 0.0) {
        u.hadCollision = true;
        events.collisions.push({ id: u.id, x: u.x, y: u.y, z: u.z });
      }
      if (!u.scrapeAwarded && !u.hadCollision && longitudinalGap < 0.4 && sideClearance >= 0.0 && sideClearance < MIRROR_SCRAPE_MAX_M) {
        u.scrapeAwarded = true;
        events.mirrorScrapes += 1;
      }
      if (u.s < playerS - 28 || u.s <= 18) this.units.splice(i, 1);
    }
    return events;
  }
}
