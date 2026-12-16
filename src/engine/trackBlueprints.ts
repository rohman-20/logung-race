// ============================================================================
// 100 Unique Track Routes & Obstacle Profiles for Waduk Logung, Kudus
// Every track (#1..#100) has a distinct closed non-self-intersecting circuit
// geometry, start heading, channel width, island pocket, and obstacle variety.
// ============================================================================

export type WaterObstacleKind =
  | 'log'
  | 'bamboo_raft'
  | 'drum_barrier'
  | 'rock_reef'
  | 'buoy_tower'
  | 'fishing_cage';

export type ObstacleFormation =
  | 'slalom'
  | 'center_split'
  | 'staggered_pairs'
  | 'apex_guards'
  | 'mixed_chaos';

export const OBSTACLE_LABEL_ID: Record<WaterObstacleKind, string> = {
  log: 'Balok Kayu',
  bamboo_raft: 'Rakit Bambu',
  drum_barrier: 'Pelampung Drum',
  rock_reef: 'Batu Karang',
  buoy_tower: 'Rambu Pelampung',
  fishing_cage: 'Keramba Apung',
};

export interface TrackObstaclePlan {
  sampleFrac: number; // 0..1 along circuit spline
  lateralFrac: number; // -0.5..+0.5 of channel halfWidth
  angleOff: number;
  kind: WaterObstacleKind;
  scale: number;
}

export interface TrackBlueprint {
  trackId: number; // 1..100
  archetypeName: string;
  direction: 1 | -1; // 1 = standard, -1 = reversed loop
  directionLabel: 'Searah' | 'Balik Arah';
  waypoints: [number, number, number][];
  baseHalfWidth: number;
  widthWaveAmp: number;
  islandCenter: [number, number];
  islandRadius: number;
  peninsulaCenter: [number, number];
  peninsulaRadius: number;
  checkpointCount: number;
  boostPadCount: number;
  obstacleKinds: WaterObstacleKind[];
  obstacleThemeLabel: string;
  obstacleFormation: ObstacleFormation;
  obstacles: TrackObstaclePlan[];
  previewPoints: { x: number; z: number }[];
}

// Track #1 preserves the iconic classic Waduk Logung Championship circuit — expanded 1.6x (~2,050m) for grand open-lake scale!
export const CLASSIC_TRACK_1_WAYPOINTS: [number, number, number][] = [
  [-27, 0, -217],
  [-14, 0, -73],
  [5, 0, 95],
  [109, 0, 247],
  [237, 0, 300],
  [349, 0, 223],
  [381, 0, 71],
  [285, 0, -41],
  [333, 0, -201],
  [221, 0, -345],
  [45, 0, -382],
  [-163, 0, -329],
  [-302, 0, -201],
  [-296, 0, -25],
  [-195, 0, 79],
  [-174, 0, -94],
  [-104, 0, -249],
];

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface CircuitArchetype {
  name: string;
  baseRadius: number;
  scaleX: number;
  scaleZ: number;
  a1: number;
  a2: number;
  a3: number;
  a4: number;
  a5: number;
  p2: number;
  p3: number;
  p4: number;
  p5: number;
  pointCount: number;
  direction: 1 | -1;
}

const CIRCUIT_ARCHETYPES: CircuitArchetype[] = [
  {
    name: 'Sirkuit Logung Klasik',
    baseRadius: 170,
    scaleX: 1.08,
    scaleZ: 1.0,
    a1: 18,
    a2: 34,
    a3: 28,
    a4: 18,
    a5: 10,
    p2: 0.4,
    p3: 1.1,
    p4: 0.2,
    p5: 0.8,
    pointCount: 18,
    direction: 1,
  },
  {
    name: 'Teluk Segitiga Muria',
    baseRadius: 162,
    scaleX: 1.12,
    scaleZ: 1.02,
    a1: 12,
    a2: 14,
    a3: 54,
    a4: 10,
    a5: 8,
    p2: 0.2,
    p3: 0.52,
    p4: 1.3,
    p5: 0.4,
    pointCount: 18,
    direction: 1,
  },
  {
    name: 'Lintasan Bulan Sabit',
    baseRadius: 165,
    scaleX: 1.24,
    scaleZ: 0.88,
    a1: 28,
    a2: 52,
    a3: 18,
    a4: 12,
    a5: 6,
    p2: 0.15,
    p3: 2.1,
    p4: 0.7,
    p5: 1.4,
    pointCount: 18,
    direction: -1,
  },
  {
    name: 'Bintang 4 Teluk',
    baseRadius: 160,
    scaleX: 1.06,
    scaleZ: 1.05,
    a1: 10,
    a2: 14,
    a3: 12,
    a4: 50,
    a5: 8,
    p2: 0.8,
    p3: 0.3,
    p4: 0.78,
    p5: 1.9,
    pointCount: 20,
    direction: 1,
  },
  {
    name: 'Slalom 5 Tanjung',
    baseRadius: 164,
    scaleX: 1.10,
    scaleZ: 1.02,
    a1: 8,
    a2: 16,
    a3: 16,
    a4: 12,
    a5: 44,
    p2: 1.1,
    p3: 0.6,
    p4: 1.7,
    p5: 0.35,
    pointCount: 20,
    direction: -1,
  },
  {
    name: 'Sprint Oval Bendungan',
    baseRadius: 158,
    scaleX: 1.32,
    scaleZ: 0.76,
    a1: 14,
    a2: 46,
    a3: 14,
    a4: 16,
    a5: 6,
    p2: 0.0,
    p3: 1.5,
    p4: 0.0,
    p5: 0.9,
    pointCount: 16,
    direction: 1,
  },
  {
    name: 'Tikungan Tajam Kandangmas',
    baseRadius: 162,
    scaleX: 0.92,
    scaleZ: 1.18,
    a1: 22,
    a2: 38,
    a3: 34,
    a4: 18,
    a5: 12,
    p2: 1.45,
    p3: 0.25,
    p4: 2.1,
    p5: 0.6,
    pointCount: 18,
    direction: -1,
  },
  {
    name: 'Labirin Teluk Selatan',
    baseRadius: 165,
    scaleX: 1.14,
    scaleZ: 0.98,
    a1: 16,
    a2: 26,
    a3: 38,
    a4: 28,
    a5: 18,
    p2: 2.1,
    p3: 1.2,
    p4: 0.55,
    p5: 2.3,
    pointCount: 20,
    direction: 1,
  },
  {
    name: 'Kipas Ganda Logung',
    baseRadius: 160,
    scaleX: 1.18,
    scaleZ: 0.96,
    a1: 24,
    a2: 42,
    a3: 24,
    a4: 34,
    a5: 10,
    p2: 0.65,
    p3: 2.4,
    p4: 1.15,
    p5: 0.5,
    pointCount: 20,
    direction: -1,
  },
  {
    name: 'Grand Prix Puncak Muria',
    baseRadius: 168,
    scaleX: 1.16,
    scaleZ: 1.04,
    a1: 18,
    a2: 30,
    a3: 36,
    a4: 26,
    a5: 28,
    p2: 0.95,
    p3: 1.85,
    p4: 0.45,
    p5: 1.2,
    pointCount: 20,
    direction: 1,
  },
];

const OBSTACLE_PROFILES: { kinds: WaterObstacleKind[]; label: string; formation: ObstacleFormation }[] = [
  { kinds: ['log'], label: 'Balok Kayu', formation: 'slalom' },
  { kinds: ['bamboo_raft', 'log'], label: 'Rakit Bambu & Kayu', formation: 'center_split' },
  { kinds: ['drum_barrier', 'log'], label: 'Pelampung Drum & Kayu', formation: 'staggered_pairs' },
  { kinds: ['rock_reef', 'buoy_tower'], label: 'Batu Karang & Rambu', formation: 'apex_guards' },
  { kinds: ['fishing_cage', 'bamboo_raft'], label: 'Keramba Apung & Rakit', formation: 'slalom' },
  { kinds: ['drum_barrier', 'buoy_tower', 'rock_reef'], label: 'Drum, Rambu & Karang', formation: 'center_split' },
  { kinds: ['fishing_cage', 'log', 'drum_barrier'], label: 'Keramba, Kayu & Drum', formation: 'staggered_pairs' },
  { kinds: ['rock_reef', 'bamboo_raft', 'buoy_tower'], label: 'Karang, Rakit & Rambu', formation: 'apex_guards' },
  { kinds: ['fishing_cage', 'rock_reef', 'drum_barrier', 'log'], label: 'Rintangan Ekstrem 4 Jenis', formation: 'mixed_chaos' },
  {
    kinds: ['log', 'bamboo_raft', 'drum_barrier', 'rock_reef', 'buoy_tower', 'fishing_cage'],
    label: 'Semua Halang Rintang',
    formation: 'mixed_chaos',
  },
];

const blueprintCache = new Map<number, TrackBlueprint>();

/**
 * Generates a lightweight closed-loop Catmull-Rom preview polygon (48 points)
 * without needing Three.js objects so UI menus stay blazing fast.
 */
function buildPreviewLoop(waypoints: [number, number, number][], sampleCount = 48): { x: number; z: number }[] {
  const n = waypoints.length;
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const u = (i / sampleCount) * n;
    const idx = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const p0 = waypoints[(idx - 1 + n) % n];
    const p1 = waypoints[idx];
    const p2 = waypoints[(idx + 1) % n];
    const p3 = waypoints[(idx + 2) % n];

    const t2 = t * t;
    const t3 = t2 * t;
    const x =
      0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
    const z =
      0.5 *
      (2 * p1[2] +
        (-p0[2] + p2[2]) * t +
        (2 * p0[2] - 5 * p1[2] + 4 * p2[2] - p3[2]) * t2 +
        (-p0[2] + 3 * p1[2] - 3 * p2[2] + p3[2]) * t3);
    out.push({ x, z });
  }
  return out;
}

export function getTrackBlueprint(rawTrackId = 1): TrackBlueprint {
  const trackId = Math.max(1, Math.min(100, Math.round(rawTrackId)));
  const cached = blueprintCache.get(trackId);
  if (cached) return cached;

  const idx = trackId - 1;
  const rand = seededRandom(trackId * 7919 + 41357);

  // Choose circuit archetype + per-track unique harmonic twist so ALL 100 tracks differ!
  const archIdx = idx % CIRCUIT_ARCHETYPES.length;
  const variantTier = Math.floor(idx / CIRCUIT_ARCHETYPES.length); // 0..9
  const arch = CIRCUIT_ARCHETYPES[archIdx];

  let waypoints: [number, number, number][];
  let direction: 1 | -1 = arch.direction;
  let islandCenter: [number, number] = [-30, -110];
  let islandRadius = 30;
  let peninsulaCenter: [number, number] = [130, -45];
  let peninsulaRadius = 44;

  if (trackId === 1) {
    waypoints = CLASSIC_TRACK_1_WAYPOINTS.map(([x, y, z]) => [x, y, z]);
    direction = 1;
  } else {
    // Flip direction on alternating higher tiers for extra route freshness
    if (variantTier % 2 === 1 && trackId % 3 === 0) {
      direction = (direction * -1) as 1 | -1;
    }

    const nPts = arch.pointCount;
    const startRot = (variantTier * 0.63 + archIdx * 0.41 + rand() * 0.45) % (Math.PI * 2);
    const cx = 36 + (rand() - 0.5) * 68;
    const cz = -38 + (rand() - 0.5) * 64;

    const worldScale = 1.58;
    const sx = arch.scaleX * (0.92 + rand() * 0.16);
    const sz = arch.scaleZ * (0.92 + rand() * 0.16);
    const rBase = arch.baseRadius * worldScale * (0.94 + rand() * 0.12);

    const a1 = arch.a1 * worldScale * (0.75 + rand() * 0.55);
    const a2 = arch.a2 * worldScale * (0.78 + rand() * 0.48);
    const a3 = arch.a3 * worldScale * (0.78 + rand() * 0.48);
    const a4 = arch.a4 * worldScale * (0.75 + rand() * 0.55);
    const a5 = arch.a5 * worldScale * (0.70 + rand() * 0.65);

    const p1 = rand() * Math.PI * 2;
    const p2 = arch.p2 + variantTier * 0.47 + (rand() - 0.5) * 0.4;
    const p3 = arch.p3 + variantTier * 0.71 + (rand() - 0.5) * 0.4;
    const p4 = arch.p4 + variantTier * 0.53 + (rand() - 0.5) * 0.4;
    const p5 = arch.p5 + variantTier * 0.89 + (rand() - 0.5) * 0.4;

    const rawPts: [number, number, number][] = [];
    for (let i = 0; i < nPts; i++) {
      const frac = i / nPts;
      const theta = startRot + direction * frac * Math.PI * 2;
      let r =
        rBase +
        a1 * Math.cos(theta + p1) +
        a2 * Math.cos(2 * theta + p2) +
        a3 * Math.cos(3 * theta + p3) +
        a4 * Math.cos(4 * theta + p4) +
        a5 * Math.cos(5 * theta + p5);

      // Strictly star-shaped lower bound guarantees ZERO self-intersections across the wide reservoir!
      r = Math.max(132, Math.min(378, r));

      let x = cx + Math.cos(theta) * r * sx;
      let z = cz + Math.sin(theta) * r * sz;

      // Keep every waypoint safely inside expanded Waduk Logung open basin and well North of the South Dam wall (z = -490)
      x = Math.max(-345, Math.min(410, x));
      z = Math.max(-385, Math.min(310, z));

      rawPts.push([Math.round(x), 0, Math.round(z)]);
    }

    waypoints = rawPts;

    // Place central open-lake waypoint cleanly inside the wide basin
    islandCenter = [cx, cz];
    islandRadius = 36 + (trackId % 4) * 6;
    peninsulaCenter = [cx + Math.cos(startRot + 1.2) * 52, cz + Math.sin(startRot + 1.2) * 44];
    peninsulaRadius = 28;
  }

  // Generous wide open-lake racing channels that scale smoothly with tier difficulty
  const tierFactor = idx / 99; // 0..1
  const baseHalfWidth =
    trackId === 1 ? 38 : Math.round((38.5 - tierFactor * 6.0 + (rand() - 0.5) * 2.5) * 10) / 10;
  const widthWaveAmp = trackId === 1 ? 5.2 : 3.2 + rand() * 3.4;

  // Obstacle profile & formation vary uniquely across tracks
  const profileIdx =
    trackId === 1
      ? 0
      : (idx + Math.floor(idx / 5) * 3) % OBSTACLE_PROFILES.length;
  const obsProfile = OBSTACLE_PROFILES[profileIdx];

  // Obstacle density grows steadily from 11 (Track #1) up to 24 (Legenda tracks)
  const obstacleCount =
    trackId === 1
      ? 12
      : Math.min(24, 11 + Math.floor(tierFactor * 11) + (trackId % 3));

  const boostPadCount = 5 + ((trackId + 1) % 4); // 5..8 boost rings
  const checkpointCount = trackId <= 35 ? 8 : trackId <= 70 ? 9 : 10;

  // Generate obstacle placement plan avoiding Start Grid (sampleFrac < 0.045 or > 0.955)
  // and keeping clean navigable gaps for both player & AI!
  const obstacles: TrackObstaclePlan[] = [];
  const boostFracs: number[] = [];
  for (let b = 0; b < boostPadCount; b++) {
    boostFracs.push((b + 0.55) / boostPadCount);
  }

  const isNearBoost = (f: number) =>
    boostFracs.some((bf) => {
      const d = Math.abs(bf - f);
      return Math.min(d, 1 - d) < 0.022;
    });

  for (let i = 0; i < obstacleCount; i++) {
    let baseFrac = 0.055 + ((i + 0.35 + (rand() - 0.5) * 0.25) / obstacleCount) * 0.89;
    if (isNearBoost(baseFrac)) {
      baseFrac = Math.min(0.94, baseFrac + 0.028);
    }

    const kind = obsProfile.kinds[(i + Math.floor(rand() * obsProfile.kinds.length)) % obsProfile.kinds.length];

    let lateralFrac = 0;
    if (obsProfile.formation === 'slalom') {
      lateralFrac = (i % 2 === 0 ? -1 : 1) * (0.24 + rand() * 0.16);
    } else if (obsProfile.formation === 'center_split') {
      lateralFrac = i % 3 === 0 ? (rand() - 0.5) * 0.12 : (i % 2 === 0 ? -0.34 : 0.34);
    } else if (obsProfile.formation === 'staggered_pairs') {
      const pairSide = i % 2 === 0 ? -1 : 1;
      lateralFrac = pairSide * (0.20 + rand() * 0.22);
    } else if (obsProfile.formation === 'apex_guards') {
      lateralFrac = (i % 2 === 0 ? 1 : -1) * (0.14 + rand() * 0.28);
    } else {
      lateralFrac = (rand() * 2 - 1) * 0.38;
    }

    obstacles.push({
      sampleFrac: baseFrac,
      lateralFrac,
      angleOff: (rand() - 0.5) * 0.72,
      kind,
      scale: 0.92 + rand() * 0.24,
    });
  }

  const bp: TrackBlueprint = {
    trackId,
    archetypeName: trackId === 1 ? 'Sirkuit Logung Klasik' : arch.name,
    direction,
    directionLabel: direction === 1 ? 'Searah' : 'Balik Arah',
    waypoints,
    baseHalfWidth,
    widthWaveAmp,
    islandCenter,
    islandRadius,
    peninsulaCenter,
    peninsulaRadius,
    checkpointCount,
    boostPadCount,
    obstacleKinds: obsProfile.kinds,
    obstacleThemeLabel: obsProfile.label,
    obstacleFormation: obsProfile.formation,
    obstacles,
    previewPoints: buildPreviewLoop(waypoints, 48),
  };

  blueprintCache.set(trackId, bp);
  return bp;
}
