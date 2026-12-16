import * as THREE from 'three';
import { TimeOfDay, WeatherType } from './gameStore';
import { getTrackBlueprint, WaterObstacleKind } from './trackBlueprints';
import { createGunungMuriaBackdrop, createWadukLogungDamComplex } from './wadukLogungLandmarks';
import { loadOakTreeObjAssets, OakTreeObjAssets } from './oakTreeObjLoader';
import {
  createRoofTilePbr,
  createTeakWoodPbr,
  createTerrainDetailNormalMap,
  createUltraWaterNormalMap,
  createVolcanicRockPhotoPbr,
  createWeatheredConcretePbr,
} from './ultraTextures';
import waterPhotoUrl from '../assets/images/reservoir_water_texture_1797097099435.jpg';
import grassPhotoUrl from '../assets/images/hillside_grass_texture_1797097120876.jpg';

const USER_SKY_PHOTO_URL = '/assets/aistudio/ilustrasi-langit_43_cd54ae5a.jpeg';
const USER_ROCK_PHOTO_URL = '/assets/aistudio/images_1289123c.jpg';

export interface TrackSample {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  t: number;
  arcLength: number;
  halfWidth: number;
}

export interface CheckpointData {
  index: number;
  t: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  halfWidth: number;
  isFinishLine: boolean;
}

export interface BoostPadData {
  id: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  radius: number;
  cooldown: number;
  mesh: THREE.Group;
}

export interface FloatingLogObstacle {
  id: number;
  kind: WaterObstacleKind;
  position: THREE.Vector3;
  yaw: number;
  halfLength: number;
  radius: number;
  phase: number;
  stationary?: boolean;
  mesh: THREE.Group;
}

export interface MapLandmark {
  id: string;
  name: string;
  category: 'start' | 'pier' | 'garage' | 'dam' | 'tourism' | 'island' | 'challenge';
  x: number;
  z: number;
  waterX: number;
  waterZ: number;
  description: string;
}

export type StartLightState = 'off' | 'red' | 'yellow' | 'green';

export interface WadukLogungWorld {
  group: THREE.Group;
  activeTrackId: number;
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  totalLength: number;
  checkpoints: CheckpointData[];
  boostPads: BoostPadData[];
  floatingLogs: FloatingLogObstacle[];
  landmarks: MapLandmark[];
  minimapPoints: { x: number; z: number }[];
  minimapBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  activeBeacon: THREE.Group;
  loadTrack: (trackId: number) => void;
  update: (
    time: number,
    dt: number,
    activeCheckpointIdx: number,
    showRaceBeacon: boolean,
    focusPos?: THREE.Vector3
  ) => void;
  applyEnvironment: (
    timeOfDay: TimeOfDay,
    weather: WeatherType,
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    fillLight: THREE.DirectionalLight
  ) => void;
  setGpsWaypoint: (x: number | null, z: number | null) => void;
  setStartLightState: (state: StartLightState) => void;
  getWaveAmplitude: () => number;
  getSunDirection: () => THREE.Vector3;
  getShadowOpacity: () => number;
  setShadowsEnabled: (enabled: boolean) => void;
  setWaterReflection: (enabled: boolean) => void;
  areRealShadowsActive: () => boolean;
  groundHeightAt: (x: number, z: number) => number;
  findClosestTrackSample: (
    x: number,
    z: number,
    hintIndex?: number
  ) => {
    sample: TrackSample;
    index: number;
    distSq: number;
    lateralOffset: number;
  };
  dispose: () => void;
}

// ============================================================================
// Shared deterministic 4-wave directional swell function (CPU + GPU Shader Sync)
// ============================================================================
export function waveHeightAt(
  x: number,
  z: number,
  time: number,
  ampScale = 1.0
): number {
  const w1 = Math.sin(x * 0.13 + z * 0.09 + time * 2.15) * 0.34;
  const w2 = Math.sin(-x * 0.08 + z * 0.17 + time * 1.75) * 0.24;
  const w3 = Math.cos(x * 0.24 - z * 0.19 - time * 2.65) * 0.14;
  const w4 = Math.sin(-x * 0.31 - z * 0.27 + time * 3.1) * 0.07;
  return (w1 + w2 + w3 + w4) * ampScale;
}

// Deterministic pseudo-random helper for repeatable Waduk Logung scenery
function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ============================================================================
// Circuit Control Points across Expanded Waduk Logung, Kudus (~2,050 m grand loop)
// ============================================================================
const CIRCUIT_WAYPOINTS: [number, number, number][] = [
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

// Central open-lake scenic reference coordinates
const ISLAND_CENTER = new THREE.Vector2(-30, -110);
const ISLAND_RADIUS = 38;

// Secondary eastern bay reference coordinates
const PENINSULA_CENTER = new THREE.Vector2(145, -45);
const PENINSULA_RADIUS = 52;

// ============================================================================
// Photographic Full-HD Textures for Sky Dome, Reservoir Water & Hillside Grass
// ============================================================================
function createWaterPhotoTextures(
  isSoftwareGl: boolean,
  maxAnisotropy: number
): { colorTex: THREE.Texture; bumpTex: THREE.Texture } {
  const loader = new THREE.TextureLoader();
  const aniso = isSoftwareGl ? 1 : Math.max(4, maxAnisotropy);

  const colorTex = loader.load(waterPhotoUrl);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.MirroredRepeatWrapping;
  colorTex.wrapT = THREE.MirroredRepeatWrapping;
  colorTex.repeat.set(66, 66);
  colorTex.anisotropy = aniso;
  colorTex.needsUpdate = true;

  const bumpTex = loader.load(waterPhotoUrl);
  bumpTex.colorSpace = THREE.NoColorSpace;
  bumpTex.wrapS = THREE.MirroredRepeatWrapping;
  bumpTex.wrapT = THREE.MirroredRepeatWrapping;
  bumpTex.repeat.set(84, 84);
  bumpTex.anisotropy = aniso;
  bumpTex.needsUpdate = true;

  return { colorTex, bumpTex };
}

function createHillsideGrassTextures(
  isSoftwareGl: boolean,
  maxAnisotropy: number
): { colorTex: THREE.Texture; bumpTex: THREE.Texture } {
  const loader = new THREE.TextureLoader();
  const aniso = isSoftwareGl ? 1 : Math.max(4, maxAnisotropy);

  const colorTex = loader.load(grassPhotoUrl);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.MirroredRepeatWrapping;
  colorTex.wrapT = THREE.MirroredRepeatWrapping;
  colorTex.repeat.set(72, 72);
  colorTex.anisotropy = aniso;
  colorTex.needsUpdate = true;

  const bumpTex = loader.load(grassPhotoUrl);
  bumpTex.colorSpace = THREE.NoColorSpace;
  bumpTex.wrapS = THREE.MirroredRepeatWrapping;
  bumpTex.wrapT = THREE.MirroredRepeatWrapping;
  bumpTex.repeat.set(72, 72);
  bumpTex.anisotropy = aniso;
  bumpTex.needsUpdate = true;

  return { colorTex, bumpTex };
}

/**
 * Maps the user's attached daytime blue sky & cumulus cloud photograph seamlessly
 * around the 360-degree upper sky dome hemisphere at crisp Full HD resolution.
 */
function createSkyDomeTexture(isSoftwareGl: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const w = isSoftwareGl ? 1536 : 3072;
  const h = isSoftwareGl ? 768 : 1536;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Immediate fallback blue sky gradient while photo decodes
  const fallbackGrad = ctx.createLinearGradient(0, 0, 0, h);
  fallbackGrad.addColorStop(0.0, '#0a52b5');
  fallbackGrad.addColorStop(0.26, '#237fe0');
  fallbackGrad.addColorStop(0.46, '#8acaf5');
  fallbackGrad.addColorStop(0.54, '#d4eefc');
  fallbackGrad.addColorStop(1.0, '#1d5d73');
  ctx.fillStyle = fallbackGrad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (!isSoftwareGl) tex.anisotropy = Math.max(4, maxAnisotropy);
  tex.needsUpdate = true;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const panels = 4;
    const panelW = w / panels;
    const horizonY = Math.round(h * 0.545);

    // Paint 4 alternating normal/mirrored sky photo tiles across the full upper hemisphere
    for (let i = 0; i < panels; i++) {
      ctx.save();
      if (i % 2 === 1) {
        ctx.translate((i + 1) * panelW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0, panelW, horizonY);
      } else {
        ctx.drawImage(img, i * panelW, 0, panelW, horizonY);
      }
      ctx.restore();
    }

    // Softly blend the lower edge below the horizon down into matching lake-horizon mist
    const belowGrad = ctx.createLinearGradient(0, horizonY - 26, 0, h);
    belowGrad.addColorStop(0.0, 'rgba(206, 229, 245, 0)');
    belowGrad.addColorStop(0.08, 'rgba(196, 224, 242, 0.92)');
    belowGrad.addColorStop(0.28, '#8ec2de');
    belowGrad.addColorStop(1.0, '#1b4a5e');
    ctx.fillStyle = belowGrad;
    ctx.fillRect(0, horizonY - 26, w, h - (horizonY - 26));

    tex.needsUpdate = true;
  };
  img.src = USER_SKY_PHOTO_URL;

  return tex;
}

/**
 * Maps the exact same daytime sky cloud photograph around the 360-degree upper
 * sky dome hemisphere, graded into a natural moonlit night sky and enriched with
 * crisp twinkling stars across the upper sky.
 */
function createNightSkyDomeTexture(isSoftwareGl: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const w = isSoftwareGl ? 1536 : 3072;
  const h = isSoftwareGl ? 768 : 1536;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const drawStarsOverlay = (horizonY: number) => {
    const rand = seededRandom(91204);
    const starCount = isSoftwareGl ? 420 : 720;
    const starColors = ['#ffffff', '#e2f1ff', '#cfe6ff', '#fff7d6', '#dbeafe'];

    ctx.save();
    for (let s = 0; s < starCount; s++) {
      const sx = rand() * w;
      const yFrac = Math.pow(rand(), 0.78); // slightly denser high in the sky
      const sy = yFrac * (horizonY * 0.92);
      const horizonFade = THREE.MathUtils.clamp((horizonY * 0.94 - sy) / (horizonY * 0.28), 0, 1);
      const brightness = (0.35 + rand() * 0.65) * horizonFade;
      if (brightness < 0.08) continue;

      const isBright = rand() > 0.94;
      const r = isBright ? (isSoftwareGl ? 1.5 : 2.5) + rand() * 1.4 : (isSoftwareGl ? 0.6 : 0.95) + rand() * 1.15;
      const color = starColors[Math.floor(rand() * starColors.length)];

      if (isBright) {
        // Soft starlight glow halo + subtle 4-point cross glint
        const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 4.2);
        halo.addColorStop(0, `rgba(240, 248, 255, ${(brightness * 0.9).toFixed(3)})`);
        halo.addColorStop(0.35, `rgba(191, 219, 254, ${(brightness * 0.35).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(191, 219, 254, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(sx, sy, r * 4.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(255, 255, 255, ${(brightness * 0.7).toFixed(3)})`;
        ctx.lineWidth = isSoftwareGl ? 0.8 : 1.2;
        const arm = r * 3.4;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy);
        ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm);
        ctx.lineTo(sx, sy + arm);
        ctx.stroke();
      }

      ctx.globalAlpha = brightness;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  // Immediate night-graded fallback with stars while sky photo decodes
  const fallbackGrad = ctx.createLinearGradient(0, 0, 0, h);
  fallbackGrad.addColorStop(0.0, '#040b1d');
  fallbackGrad.addColorStop(0.28, '#0c1c3e');
  fallbackGrad.addColorStop(0.52, '#162a52');
  fallbackGrad.addColorStop(1.0, '#040914');
  ctx.fillStyle = fallbackGrad;
  ctx.fillRect(0, 0, w, h);
  drawStarsOverlay(Math.round(h * 0.545));

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (!isSoftwareGl) tex.anisotropy = Math.max(4, maxAnisotropy);
  tex.needsUpdate = true;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const panels = 4;
    const panelW = w / panels;
    const horizonY = Math.round(h * 0.545);

    // 1. Draw the exact same daytime sky photo texture across all 4 seamless panels
    for (let i = 0; i < panels; i++) {
      ctx.save();
      if (i % 2 === 1) {
        ctx.translate((i + 1) * panelW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0, panelW, horizonY);
      } else {
        ctx.drawImage(img, i * panelW, 0, panelW, horizonY);
      }
      ctx.restore();
    }

    // 2. Grade the daytime cloud texture into a natural moonlit night sky (preserving every cloud shape)
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const nightGrade = ctx.createLinearGradient(0, 0, 0, horizonY);
    nightGrade.addColorStop(0.0, '#102145');
    nightGrade.addColorStop(0.45, '#193261');
    nightGrade.addColorStop(0.82, '#223e6e');
    nightGrade.addColorStop(1.0, '#172c52');
    ctx.fillStyle = nightGrade;
    ctx.fillRect(0, 0, w, horizonY);
    ctx.restore();

    ctx.save();
    const veilGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    veilGrad.addColorStop(0.0, 'rgba(3, 8, 22, 0.58)');
    veilGrad.addColorStop(0.55, 'rgba(5, 13, 34, 0.42)');
    veilGrad.addColorStop(1.0, 'rgba(7, 17, 38, 0.36)');
    ctx.fillStyle = veilGrad;
    ctx.fillRect(0, 0, w, horizonY);
    ctx.restore();

    // 3. Paint crisp twinkling stars across the night sky above the horizon
    drawStarsOverlay(horizonY);

    // 4. Softly feather the lower horizon edge down into midnight lake reflection darkness
    const belowGrad = ctx.createLinearGradient(0, horizonY - 32, 0, h);
    belowGrad.addColorStop(0.0, 'rgba(7, 17, 38, 0)');
    belowGrad.addColorStop(0.1, 'rgba(7, 17, 38, 0.92)');
    belowGrad.addColorStop(0.28, '#061024');
    belowGrad.addColorStop(1.0, '#020610');
    ctx.fillStyle = belowGrad;
    ctx.fillRect(0, horizonY - 32, w, h - (horizonY - 32));

    tex.needsUpdate = true;
  };
  img.src = USER_SKY_PHOTO_URL;

  return tex;
}

/**
 * Maps the daytime cloud photograph into a rich tropical crimson-red & coral-gold
 * sunset sky dome ("Senja") with warm glowing clouds and zero muddy brown tinting.
 */
function createSunsetSkyDomeTexture(isSoftwareGl: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const w = isSoftwareGl ? 1536 : 3072;
  const h = isSoftwareGl ? 768 : 1536;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const fallbackGrad = ctx.createLinearGradient(0, 0, 0, h);
  fallbackGrad.addColorStop(0.0, '#2e1c47');
  fallbackGrad.addColorStop(0.20, '#802b46');
  fallbackGrad.addColorStop(0.38, '#c9433a');
  fallbackGrad.addColorStop(0.50, '#eb6a46');
  fallbackGrad.addColorStop(0.56, '#f2905c');
  fallbackGrad.addColorStop(1.0, '#3a222b');
  ctx.fillStyle = fallbackGrad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (!isSoftwareGl) tex.anisotropy = Math.max(4, maxAnisotropy);
  tex.needsUpdate = true;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const panels = 4;
    const panelW = w / panels;
    const horizonY = Math.round(h * 0.545);

    // 1. Draw the 4 seamless mirrored cloud photo panels
    for (let i = 0; i < panels; i++) {
      ctx.save();
      if (i % 2 === 1) {
        ctx.translate((i + 1) * panelW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(img, 0, 0, panelW, horizonY);
      } else {
        ctx.drawImage(img, i * panelW, 0, panelW, horizonY);
      }
      ctx.restore();
    }

    // 2. Recolor sky & clouds cleanly into rich reddish-crimson twilight using 'color' blend (keeps cloud luminance crisp!)
    ctx.save();
    ctx.globalCompositeOperation = 'color';
    const hueGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    hueGrad.addColorStop(0.0, '#4a245e');
    hueGrad.addColorStop(0.32, '#b33447');
    hueGrad.addColorStop(0.68, '#df4838');
    hueGrad.addColorStop(1.0, '#f26d44');
    ctx.fillStyle = hueGrad;
    ctx.fillRect(0, 0, w, horizonY);
    ctx.restore();

    // 3. Soft crimson-scarlet atmospheric dusk veil so the whole sky glows warmly red-coral
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    const sunsetVeil = ctx.createLinearGradient(0, 0, 0, horizonY);
    sunsetVeil.addColorStop(0.0, 'rgba(54, 24, 68, 0.42)');
    sunsetVeil.addColorStop(0.38, 'rgba(178, 48, 56, 0.36)');
    sunsetVeil.addColorStop(0.76, 'rgba(224, 74, 52, 0.38)');
    sunsetVeil.addColorStop(1.0, 'rgba(244, 118, 72, 0.44)');
    ctx.fillStyle = sunsetVeil;
    ctx.fillRect(0, 0, w, horizonY);
    ctx.restore();

    // 4. Blend lower horizon smoothly into warm reddish-amber lake horizon mist
    const belowGrad = ctx.createLinearGradient(0, horizonY - 28, 0, h);
    belowGrad.addColorStop(0.0, 'rgba(235, 108, 76, 0)');
    belowGrad.addColorStop(0.09, 'rgba(222, 104, 76, 0.92)');
    belowGrad.addColorStop(0.30, '#8f3e3b');
    belowGrad.addColorStop(1.0, '#2a1822');
    ctx.fillStyle = belowGrad;
    ctx.fillRect(0, horizonY - 28, w, h - (horizonY - 28));

    tex.needsUpdate = true;
  };
  img.src = USER_SKY_PHOTO_URL;

  return tex;
}

function createBannerTexture(
  title: string,
  subtitle: string,
  bgTop: string,
  bgBot: string,
  accentColor: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, bgTop);
  grad.addColorStop(1, bgBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  // Checkered racing edges
  const sq = 32;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#0f172a';
      ctx.fillRect(c * sq, r * sq, sq, sq);
      ctx.fillRect(1024 - (c + 1) * sq, r * sq, sq, sq);
    }
  }

  // Accent borders
  ctx.fillStyle = accentColor;
  ctx.fillRect(96, 12, 832, 12);
  ctx.fillRect(96, 232, 832, 12);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 72px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(title, 512, 106);

  ctx.fillStyle = accentColor;
  ctx.font = '800 38px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(subtitle, 512, 182);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft, organic multi-lobe canopy shadow texture for tropical trees.
 * UV v=1 (top of canvas, local -Z) = trunk base; UV v=0 (bottom of canvas, local +Z) = elongated canopy tip.
 */
function createTreeShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Trunk base anchor shadow extending into lower canopy
  const trunkGrad = ctx.createLinearGradient(size * 0.5, size * 0.08, size * 0.5, size * 0.52);
  trunkGrad.addColorStop(0, 'rgba(255, 255, 255, 0.25)');
  trunkGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.72)');
  trunkGrad.addColorStop(1, 'rgba(255, 255, 255, 0.45)');
  ctx.fillStyle = trunkGrad;
  ctx.beginPath();
  ctx.ellipse(size * 0.5, size * 0.28, size * 0.11, size * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Organic multi-lobe leafy canopy clusters for natural dappled tree shadow silhouette
  const lobes: [number, number, number, number, number][] = [
    [0.50, 0.56, 0.34, 0.30, 0.85],
    [0.34, 0.52, 0.23, 0.21, 0.72],
    [0.66, 0.53, 0.23, 0.21, 0.72],
    [0.42, 0.72, 0.22, 0.20, 0.68],
    [0.59, 0.73, 0.21, 0.19, 0.66],
    [0.50, 0.40, 0.24, 0.18, 0.75],
    [0.50, 0.80, 0.18, 0.14, 0.50],
  ];

  for (const [lx, ly, rx, ry, alpha] of lobes) {
    ctx.save();
    ctx.translate(lx * size, ly * size);
    ctx.scale(1, ry / rx);
    const r = rx * size;
    const g = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r);
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(0.58, `rgba(255, 255, 255, ${alpha * 0.62})`);
    g.addColorStop(0.84, `rgba(255, 255, 255, ${alpha * 0.22})`);
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft-edged rectangular architectural shadow texture for buildings,
 * grandstands, gazebos, dam walls, spillway tower, and floating docks.
 */
function createBuildingShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Layered soft-feathered rounded rectangles create realistic penumbra falloff
  const layers = [
    { pad: 10, rad: 34, alpha: 0.16 },
    { pad: 20, rad: 28, alpha: 0.28 },
    { pad: 32, rad: 22, alpha: 0.44 },
    { pad: 44, rad: 16, alpha: 0.72 },
    { pad: 54, rad: 12, alpha: 0.90 },
  ];
  for (const l of layers) {
    ctx.fillStyle = `rgba(255, 255, 255, ${l.alpha})`;
    ctx.beginPath();
    ctx.roundRect(l.pad, l.pad, size - l.pad * 2, size - l.pad * 2, l.rad);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// Build Complete Waduk Logung, Kudus 3D Racing Arena
// ============================================================================
export function createWadukLogungWorld(
  isSoftwareGl: boolean,
  maxAnisotropy = 8,
  initialTrackId = 1
): WadukLogungWorld {
  const group = new THREE.Group();
  group.name = 'Waduk_Logung_Kudus_World';
  const dummy = new THREE.Object3D();

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTexs: THREE.Texture[] = [];
  let trackLocalGeos: THREE.BufferGeometry[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackCourseGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackLocalGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTexs.push(t);
    return t;
  };

  // 1. Dynamic Closed Catmull-Rom Circuit Spline (unique per Track #1..#100)
  const SAMPLE_COUNT = 240;
  const samples: TrackSample[] = [];
  const minimapPoints: { x: number; z: number }[] = [];
  const upVec = new THREE.Vector3(0, 1, 0);

  let activeTrackId = Math.max(1, Math.min(100, Math.round(initialTrackId)));
  let curve = new THREE.CatmullRomCurve3(
    CIRCUIT_WAYPOINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    true,
    'catmullrom',
    0.48
  );
  let totalLength = 1280;
  const minimapBounds = { minX: -200, maxX: 260, minZ: -260, maxZ: 200 };
  const activeIslandCenter = new THREE.Vector2(ISLAND_CENTER.x, ISLAND_CENTER.y);
  let activeIslandRadius = ISLAND_RADIUS;
  const activePeninsulaCenter = new THREE.Vector2(PENINSULA_CENTER.x, PENINSULA_CENTER.y);
  let activePeninsulaRadius = PENINSULA_RADIUS;

  const LOOP_POLY_STEP = 3;
  const LOOP_POLY_COUNT = Math.floor(SAMPLE_COUNT / LOOP_POLY_STEP);
  const loopPolyX = new Float32Array(LOOP_POLY_COUNT);
  const loopPolyZ = new Float32Array(LOOP_POLY_COUNT);

  const rebuildSplineData = (trackId: number) => {
    activeTrackId = Math.max(1, Math.min(100, Math.round(trackId)));
    const bp = getTrackBlueprint(activeTrackId);

    activeIslandCenter.set(bp.islandCenter[0], bp.islandCenter[1]);
    activeIslandRadius = bp.islandRadius;
    activePeninsulaCenter.set(bp.peninsulaCenter[0], bp.peninsulaCenter[1]);
    activePeninsulaRadius = bp.peninsulaRadius;

    const controlPts = bp.waypoints.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    curve = new THREE.CatmullRomCurve3(controlPts, true, 'catmullrom', 0.48);
    totalLength = curve.getLength();

    samples.length = 0;
    minimapPoints.length = 0;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const t = i / SAMPLE_COUNT;
      const pos = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(upVec, tangent).normalize();
      const halfWidth = bp.baseHalfWidth + bp.widthWaveAmp * Math.sin(t * Math.PI * 6);
      samples.push({
        pos,
        tangent,
        right,
        t,
        arcLength: t * totalLength,
        halfWidth,
      });
      if (pos.x < minX) minX = pos.x;
      if (pos.x > maxX) maxX = pos.x;
      if (pos.z < minZ) minZ = pos.z;
      if (pos.z > maxZ) maxZ = pos.z;
      if (i % LOOP_POLY_STEP === 0) {
        const pIdx = i / LOOP_POLY_STEP;
        if (pIdx < LOOP_POLY_COUNT) {
          loopPolyX[pIdx] = pos.x;
          loopPolyZ[pIdx] = pos.z;
        }
        minimapPoints.push({ x: pos.x, z: pos.z });
      }
    }

    minimapBounds.minX = minX;
    minimapBounds.maxX = maxX;
    minimapBounds.minZ = minZ;
    minimapBounds.maxZ = maxZ;
  };

  // Fast ray-casting check for the open interior basin of Waduk Logung (left side of the circuit)
  const isPointInsideTrackLoop = (x: number, z: number): boolean => {
    if (
      x < minimapBounds.minX ||
      x > minimapBounds.maxX ||
      z < minimapBounds.minZ ||
      z > minimapBounds.maxZ
    ) {
      return false;
    }
    let inside = false;
    for (let i = 0, j = LOOP_POLY_COUNT - 1; i < LOOP_POLY_COUNT; j = i++) {
      const xi = loopPolyX[i];
      const zi = loopPolyZ[i];
      const xj = loopPolyX[j];
      const zj = loopPolyZ[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
        inside = !inside;
      }
    }
    return inside;
  };

  rebuildSplineData(activeTrackId);

  const findClosestTrackSample = (x: number, z: number, hintIndex?: number) => {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < SAMPLE_COUNT) {
      for (let offset = -24; offset <= 24; offset++) {
        const idx = (hintIndex + offset + SAMPLE_COUNT) % SAMPLE_COUNT;
        const s = samples[idx];
        const dx = x - s.pos.x;
        const dz = z - s.pos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
      if (bestDistSq > 72 * 72) {
        for (let i = 0; i < SAMPLE_COUNT; i++) {
          const s = samples[i];
          const dx = x - s.pos.x;
          const dz = z - s.pos.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestIdx = i;
          }
        }
      }
    } else {
      for (let i = 0; i < SAMPLE_COUNT; i++) {
        const s = samples[i];
        const dx = x - s.pos.x;
        const dz = z - s.pos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const best = samples[bestIdx];
    const lateralOffset = (x - best.pos.x) * best.right.x + (z - best.pos.z) * best.right.z;
    return { sample: best, index: bestIdx, distSq: bestDistSq, lateralOffset };
  };

  // 2. Continuous Heightfield for Wide Open Waduk Logung Reservoir Basin + Outer Gunung Muria Hills
  const groundHeightAt = (x: number, z: number): number => {
    // Open the entire interior basin (left side of the track) into wide, deep reservoir water
    // so Waduk Logung looks like an authentic open lake instead of a narrow river corridor!
    if (isPointInsideTrackLoop(x, z)) {
      return -6.5;
    }

    // Carve the Southern Reservoir Dam Bay cleanly below water right up to the long white limestone dam crest
    // and the horizontal West-side (+X) spillway promenade, viewing courtyard & lakeside Joglo promontory
    // so zero land/ridges ever appear right in front of the dam on any track (#1..#100) or mesh resolution!
    const damCrestZ = -470 + (x + 48) * 0.04;
    let damBayCarve = 0;
    if (x > -374 && x < 266 && z > damCrestZ - 22 && z < -182) {
      const edgeFadeX =
        THREE.MathUtils.smoothstep(x, -374, -342) * (1 - THREE.MathUtils.smoothstep(x, 226, 266));
      const crestFadeZ = THREE.MathUtils.smoothstep(z, damCrestZ - 22, damCrestZ - 4);
      const northFadeZ = 1 - THREE.MathUtils.smoothstep(z, -214, -182);
      damBayCarve = edgeFadeX * crestFadeZ * northFadeZ;
    }
    // Wide central open-water connection between the Southern Dam Bay and the central lake basin across all tracks (#1..#100)
    // while keeping Track #1's right shoreline and Tribun Penonton (x < -55, z > -182) completely intact.
    if (x > -45 && x < 235 && z > -250 && z < -120) {
      const chX =
        THREE.MathUtils.smoothstep(x, -45, -15) * (1 - THREE.MathUtils.smoothstep(x, 195, 235));
      const chZ =
        THREE.MathUtils.smoothstep(z, -250, -215) * (1 - THREE.MathUtils.smoothstep(z, -155, -120));
      damBayCarve = Math.max(damBayCarve, chX * chZ);
    }
    if (damBayCarve > 0.85) {
      return -6.4;
    }

    let minEdgeMargin = Infinity;
    for (let i = 0; i < SAMPLE_COUNT; i += 2) {
      const s = samples[i];
      const dx = x - s.pos.x;
      const dz = z - s.pos.z;
      const d = Math.sqrt(dx * dx + dz * dz) - (s.halfWidth + 7.5);
      if (d < minEdgeMargin) minEdgeMargin = d;
    }

    // Keep track channel deep & crystal-clear under water
    if (minEdgeMargin <= 0) {
      return -5.5 + Math.max(-2.5, minEdgeMargin * 0.12);
    }

    const shoreRise = Math.pow(Math.min(minEdgeMargin / 32, 1.0), 1.45) * 6.5;
    const outerRise = Math.min(18, Math.max(0, minEdgeMargin - 24) * 0.085);

    const n1 = Math.sin(x * 0.013 + z * 0.009) * 5.2 + Math.cos(x * 0.008 - z * 0.015) * 5.5;
    const n2 = Math.sin(x * 0.031 - z * 0.027) * 1.9 + Math.cos(x * 0.024 + z * 0.035) * 1.7;

    const radialDist = Math.sqrt((x - 45) * (x - 45) + (z + 25) * (z + 25));
    // Keep the northern (+Z) foreground vista low & gently rolling so Gunung Muria towers clearly behind it!
    const northVistaFade = 1 - THREE.MathUtils.smoothstep(z, 150, 420) * 0.76;
    const outerMountainRing =
      Math.min(22, Math.max(0, radialDist - 495) * 0.1) * northVistaFade;
    const muriaBias =
      THREE.MathUtils.smoothstep(z, 340, 780) * 5.0 +
      THREE.MathUtils.smoothstep(-x, 360, 780) * 14;

    // Gentle rolling green northern Logung hills (kept intentionally low so Gunung Muria & its mist shine clearly!)
    const h1dx = x + 235;
    const h1dz = z - 515;
    const h1DistSq = h1dx * h1dx + h1dz * h1dz;
    const h1Angle = Math.atan2(h1dz, h1dx);
    const h1Ridge = 1 + 0.13 * Math.sin(h1Angle * 4 + 0.6) + 0.07 * Math.cos(h1Angle * 7 - 0.9);
    const tallHill1 = 30 * Math.exp(-h1DistSq / (2 * 110 * 110 * h1Ridge));

    const h2dx = x - 365;
    const h2dz = z - 565;
    const h2DistSq = h2dx * h2dx + h2dz * h2dz;
    const h2Angle = Math.atan2(h2dz, h2dx);
    const h2Ridge = 1 + 0.14 * Math.sin(h2Angle * 5 - 0.4) + 0.08 * Math.cos(h2Angle * 8 + 1.1);
    const tallHill2 = 38 * Math.exp(-h2DistSq / (2 * 120 * 120 * h2Ridge));

    // Rolling wooded domed hills framing the vast reservoir bays + conical green dam-abutment hills on South-East & South-West
    const dDome1 = (x + 360) * (x + 360) + (z - 255) * (z - 255);
    const dDome2 = (x - 540) * (x - 540) + (z - 165) * (z - 165);
    const dDome3 = (x + 395) * (x + 395) + (z + 485) * (z + 485);
    const dDome4 = (x + 485) * (x + 485) + (z + 185) * (z + 185);
    const dDome5 = (x - 515) * (x - 515) + (z + 345) * (z + 345);
    const dDome6 = (x - 408) * (x - 408) + (z + 455) * (z + 455);
    const scenicLogungHills =
      32 * Math.exp(-dDome1 / (2 * 112 * 112)) +
      42 * Math.exp(-dDome2 / (2 * 124 * 124)) +
      92 * Math.exp(-dDome3 / (2 * 88 * 88)) +
      62 * Math.exp(-dDome4 / (2 * 120 * 120)) +
      60 * Math.exp(-dDome5 / (2 * 112 * 112)) +
      76 * Math.exp(-dDome6 / (2 * 116 * 116));

    // Clean flattened footprint around expanded SOUTH-shore 342m Bendung rockfill dam (-X), horizontal spillway, and West Joglo complex (+X)
    const damMask =
      1 -
      (1 - THREE.MathUtils.smoothstep(Math.abs(z + 470), 68, 136)) *
        (1 - THREE.MathUtils.smoothstep(Math.abs(x + 56), 292, 370));
    const twinTallHills =
      (tallHill1 + tallHill2 + scenicLogungHills) *
      damMask *
      THREE.MathUtils.smoothstep(minEdgeMargin, 22, 110);

    let h =
      -1.2 +
      shoreRise +
      outerRise * northVistaFade +
      Math.max(0, n1 + n2 + 7.5) *
        THREE.MathUtils.smoothstep(minEdgeMargin, 8, 64) *
        0.48 *
        northVistaFade +
      (outerMountainRing + muriaBias) * THREE.MathUtils.smoothstep(minEdgeMargin, 36, 145) * damMask +
      twinTallHills;

    // Smooth shoreline blend into the carved Southern Dam & Spillway Reservoir Bay
    if (damBayCarve > 0) {
      h = THREE.MathUtils.lerp(h, -6.4, damBayCarve);
    }

    return Math.min(165, h);
  };

  // 3. Photographic Full-HD 360° Sky Dome + Panoramic Gunung Muria + Volumetric Glowing Sun & Moon Discs
  const skyTex = trackTex(createSkyDomeTexture(isSoftwareGl, maxAnisotropy));
  const sunsetSkyTex = trackTex(createSunsetSkyDomeTexture(isSoftwareGl, maxAnisotropy));
  const nightSkyTex = trackTex(createNightSkyDomeTexture(isSoftwareGl, maxAnisotropy));
  const skyGeo = trackGeo(new THREE.SphereGeometry(1550, 56, 32));
  const skyMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.position.set(45, 0, -25);
  skyDome.name = 'Sky_Dome_Muria';
  group.add(skyDome);

  // Towering Multi-Peaked Gunung Muria Massif + Floating Highland Mist rising behind the low northern Logung hills
  const {
    mesh: muriaMassifMesh,
    material: muriaMassifMat,
    mistMaterial: muriaMistMat,
    uniforms: muriaUniforms,
  } = createGunungMuriaBackdrop({
    trackGeo,
    trackMat,
    trackTex,
  });
  group.add(muriaMassifMesh);

  // Realistic Atmospheric Sun/Moon Halo Billboard aligned with Directional SunLight
  const celestialGlowTex = trackTex(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 128);
      g.addColorStop(0.0, 'rgba(255, 255, 252, 1.0)');
      g.addColorStop(0.14, 'rgba(255, 248, 224, 0.96)');
      g.addColorStop(0.32, 'rgba(255, 226, 168, 0.44)');
      g.addColorStop(0.62, 'rgba(255, 200, 120, 0.14)');
      g.addColorStop(1.0, 'rgba(255, 190, 110, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })()
  );
  const celestialMat = trackMat(
    new THREE.SpriteMaterial({
      map: celestialGlowTex,
      color: '#fff7de',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const celestialSprite = new THREE.Sprite(celestialMat);
  celestialSprite.scale.set(175, 175, 1);
  celestialSprite.name = 'Celestial_Sun_Moon_Halo';
  group.add(celestialSprite);

  // Detailed Luminous Full Moon Disc (visible exclusively in Night mode)
  const moonDiscTex = trackTex(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, 256, 256);

      // Soft outer silver-blue moonlight aura
      const aura = ctx.createRadialGradient(128, 128, 48, 128, 128, 126);
      aura.addColorStop(0.0, 'rgba(241, 245, 249, 0.95)');
      aura.addColorStop(0.45, 'rgba(203, 224, 255, 0.35)');
      aura.addColorStop(1.0, 'rgba(147, 197, 253, 0.0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, 256, 256);

      // Crisp spherical lunar body
      ctx.save();
      ctx.beginPath();
      ctx.arc(128, 128, 56, 0, Math.PI * 2);
      ctx.clip();

      const bodyGrad = ctx.createRadialGradient(112, 112, 8, 128, 128, 58);
      bodyGrad.addColorStop(0.0, '#ffffff');
      bodyGrad.addColorStop(0.55, '#f1f5f9');
      bodyGrad.addColorStop(0.88, '#dbe6f5');
      bodyGrad.addColorStop(1.0, '#b8cae2');
      ctx.fillStyle = bodyGrad;
      ctx.fillRect(70, 70, 116, 116);

      // Subtle lunar maria / crater shading for authentic moon look
      const maria: [number, number, number, number][] = [
        [108, 108, 16, 0.24],
        [142, 102, 12, 0.2],
        [136, 134, 18, 0.22],
        [105, 140, 11, 0.18],
        [152, 124, 9, 0.16],
        [124, 152, 8, 0.15],
      ];
      for (const [mx, my, mr, ma] of maria) {
        const mg = ctx.createRadialGradient(mx, my, 1, mx, my, mr);
        mg.addColorStop(0, `rgba(100, 116, 139, ${ma})`);
        mg.addColorStop(0.7, `rgba(148, 163, 184, ${(ma * 0.55).toFixed(3)})`);
        mg.addColorStop(1, 'rgba(148, 163, 184, 0)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })()
  );
  const moonMat = trackMat(
    new THREE.SpriteMaterial({
      map: moonDiscTex,
      color: '#f8fbff',
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      fog: false,
    })
  );
  const moonSprite = new THREE.Sprite(moonMat);
  moonSprite.scale.set(92, 92, 1);
  moonSprite.visible = false;
  moonSprite.name = 'Night_Full_Moon_Disc';
  group.add(moonSprite);

  // Secondary Wide Atmospheric Solar Scatter Aureole (adds realistic horizon sunlight bloom)
  const sunScatterMat = trackMat(
    new THREE.SpriteMaterial({
      map: celestialGlowTex,
      color: '#ffdfaa',
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  );
  const sunScatterSprite = new THREE.Sprite(sunScatterMat);
  sunScatterSprite.scale.set(420, 420, 1);
  sunScatterSprite.name = 'Atmospheric_Solar_Scatter';
  group.add(sunScatterSprite);

  // 3A. Volumetric Atmospheric Sun Shafts (Subtle Cinematic God Rays radiating down toward Muria horizon)
  const sunShaftTex = trackTex(
    (() => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, 128, 512);
      // Soft vertical taper from sun origin (top) down toward mountain horizon (bottom)
      const vGrad = ctx.createLinearGradient(0, 0, 0, 512);
      vGrad.addColorStop(0.0, 'rgba(255, 248, 224, 0.0)');
      vGrad.addColorStop(0.14, 'rgba(255, 245, 214, 0.85)');
      vGrad.addColorStop(0.45, 'rgba(255, 234, 185, 0.45)');
      vGrad.addColorStop(0.82, 'rgba(255, 224, 165, 0.12)');
      vGrad.addColorStop(1.0, 'rgba(255, 220, 155, 0.0)');
      ctx.fillStyle = vGrad;
      ctx.fillRect(0, 0, 128, 512);

      // Horizontal feathered beam falloff
      ctx.globalCompositeOperation = 'destination-in';
      const hGrad = ctx.createLinearGradient(0, 0, 128, 0);
      hGrad.addColorStop(0.0, 'rgba(255,255,255,0)');
      hGrad.addColorStop(0.28, 'rgba(255,255,255,0.65)');
      hGrad.addColorStop(0.50, 'rgba(255,255,255,1.0)');
      hGrad.addColorStop(0.72, 'rgba(255,255,255,0.65)');
      hGrad.addColorStop(1.0, 'rgba(255,255,255,0)');
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, 0, 128, 512);
      ctx.globalCompositeOperation = 'source-over';

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })()
  );

  const sunShaftsGroup = new THREE.Group();
  sunShaftsGroup.name = 'Volumetric_Sun_Shafts';
  const sunShaftGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const sunShaftMats: THREE.MeshBasicMaterial[] = [];
  const sunShaftSpecs = [
    { angle: -0.44, w: 125, h: 720, ox: -135, oy: -255, baseOp: 0.85 },
    { angle: -0.22, w: 165, h: 790, ox: -58, oy: -285, baseOp: 1.0 },
    { angle: 0.04, w: 145, h: 775, ox: 20, oy: -275, baseOp: 0.9 },
    { angle: 0.28, w: 158, h: 740, ox: 98, oy: -260, baseOp: 0.82 },
    { angle: 0.50, w: 118, h: 675, ox: 165, oy: -235, baseOp: 0.7 },
  ];
  let sunShaftBaseOpacity = 0.11;
  sunShaftSpecs.forEach((spec, idx) => {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        map: sunShaftTex,
        color: '#ffe8be',
        transparent: true,
        opacity: sunShaftBaseOpacity * spec.baseOp,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      })
    );
    sunShaftMats.push(mat);
    const shaft = new THREE.Mesh(sunShaftGeo, mat);
    shaft.scale.set(spec.w, spec.h, 1);
    shaft.position.set(spec.ox, spec.oy, idx * 0.4);
    shaft.rotation.z = spec.angle;
    sunShaftsGroup.add(shaft);
  });
  group.add(sunShaftsGroup);

  // 3B. 3D Volumetric Drifting Cumulus Cloud Layer over Expanded Waduk Logung & Gunung Muria
  const cloudPuffTex = trackTex(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 192;
      const ctx = c.getContext('2d')!;
      ctx.clearRect(0, 0, 256, 192);
      const puffs: [number, number, number, string, string][] = [
        [128, 96, 68, 'rgba(255,255,255,0.88)', 'rgba(220,234,248,0.0)'],
        [82, 108, 54, 'rgba(250,252,255,0.80)', 'rgba(210,226,244,0.0)'],
        [176, 106, 56, 'rgba(252,254,255,0.82)', 'rgba(212,228,245,0.0)'],
        [110, 74, 52, 'rgba(255,255,255,0.92)', 'rgba(226,238,250,0.0)'],
        [152, 78, 48, 'rgba(255,255,255,0.88)', 'rgba(224,236,248,0.0)'],
        [52, 118, 38, 'rgba(242,248,255,0.68)', 'rgba(205,222,240,0.0)'],
        [206, 118, 38, 'rgba(244,249,255,0.68)', 'rgba(205,222,240,0.0)'],
      ];
      for (const [cx, cy, r, c0, c1] of puffs) {
        const g = ctx.createRadialGradient(cx, cy - r * 0.16, r * 0.08, cx, cy, r);
        g.addColorStop(0.0, c0);
        g.addColorStop(0.58, c0.replace(/0\.\d+\)/, '0.45)'));
        g.addColorStop(1.0, c1);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle cool underside shading for realistic 3D volumetric depth
      const underGrad = ctx.createLinearGradient(0, 96, 0, 165);
      underGrad.addColorStop(0.0, 'rgba(148, 175, 205, 0.0)');
      underGrad.addColorStop(0.65, 'rgba(130, 158, 190, 0.18)');
      underGrad.addColorStop(1.0, 'rgba(120, 148, 180, 0.0)');
      ctx.globalCompositeOperation = 'source-atop';
      ctx.fillStyle = underGrad;
      ctx.fillRect(0, 96, 256, 70);
      ctx.globalCompositeOperation = 'source-over';

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })()
  );

  const cloudSpriteMat = trackMat(
    new THREE.SpriteMaterial({
      map: cloudPuffTex,
      color: '#ffffff',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      fog: true,
    })
  );

  const cloudGroup = new THREE.Group();
  cloudGroup.name = 'Volumetric_Clouds_Muria';
  interface DriftingCloud {
    sprite: THREE.Sprite;
    speedX: number;
    speedZ: number;
    baseY: number;
    phase: number;
  }
  const driftingClouds: DriftingCloud[] = [];
  const cloudRand = seededRandom(88421);
  const cloudCount = isSoftwareGl ? 18 : 42;
  for (let i = 0; i < cloudCount; i++) {
    const angle = (i / cloudCount) * Math.PI * 2 + (cloudRand() - 0.5) * 0.35;
    const dist = 240 + cloudRand() * 760;
    const cx = 45 + Math.cos(angle) * dist;
    const cz = -25 + Math.sin(angle) * dist;
    const cy = 158 + cloudRand() * 115;
    const wScale = 145 + cloudRand() * 170;
    const hScale = wScale * (0.42 + cloudRand() * 0.14);

    const sp = new THREE.Sprite(cloudSpriteMat);
    sp.position.set(cx, cy, cz);
    sp.scale.set(wScale, hScale, 1);
    cloudGroup.add(sp);
    driftingClouds.push({
      sprite: sp,
      speedX: 1.8 + cloudRand() * 2.4,
      speedZ: 0.4 + (cloudRand() - 0.5) * 0.8,
      baseY: cy,
      phase: cloudRand() * Math.PI * 2,
    });
  }
  group.add(cloudGroup);

  // 4. Sculpted Lush Grass + Volcanic Cliff Waduk Logung Terrain Mesh (Expanded 1860m Basin!)
  const terrainSize = 1860;
  const terrainSegs = isSoftwareGl ? 88 : 168;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs));
  terrainGeo.rotateX(-Math.PI / 2);

  const { colorTex: grassTex, bumpTex: grassBump } = createHillsideGrassTextures(
    isSoftwareGl,
    maxAnisotropy
  );
  trackTex(grassTex);
  trackTex(grassBump);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  // Pre-offset X/Z once so rebuildTerrainMesh only updates Y, normals & photorealistic vertex colors
  for (let i = 0; i < posAttr.count; i++) {
    posAttr.setX(i, posAttr.getX(i) + 45);
    posAttr.setZ(i, posAttr.getZ(i) - 25);
  }
  const terrainColorArray = new Float32Array(posAttr.count * 3);
  const terrainColorAttr = new THREE.BufferAttribute(terrainColorArray, 3);
  terrainGeo.setAttribute('color', terrainColorAttr);

  const cBed = new THREE.Color('#18302b');
  const cWetSand = new THREE.Color('#7a6242');
  const cSand = new THREE.Color('#a68c64');
  const cGrass = new THREE.Color('#bdd4a6');
  const cMidHill = new THREE.Color('#9ab882');
  const cHighHill = new THREE.Color('#7ca372');
  const cPeak = new THREE.Color('#648a78');
  const cVolcanicRock = new THREE.Color('#6c5c48');
  const tmpColor = new THREE.Color();

  // 4B. Baked Terrain + Dam Bathymetry Depth Map (DataTexture) for true Beer-Lambert shallow water absorption & shoreline surf!
  const depthMapSize = 256;
  const depthMapData = new Uint8Array(depthMapSize * depthMapSize * 4);
  const terrainDepthTex = trackTex(
    new THREE.DataTexture(depthMapData, depthMapSize, depthMapSize, THREE.RGBAFormat)
  );
  terrainDepthTex.colorSpace = THREE.NoColorSpace;
  terrainDepthTex.magFilter = THREE.LinearFilter;
  terrainDepthTex.minFilter = THREE.LinearFilter;
  terrainDepthTex.wrapS = THREE.ClampToEdgeWrapping;
  terrainDepthTex.wrapT = THREE.ClampToEdgeWrapping;

  const rebuildTerrainMesh = () => {
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      const h = groundHeightAt(vx, vz);
      posAttr.setY(i, h);
    }
    posAttr.needsUpdate = true;
    terrainGeo.computeVertexNormals();

    const normAttr = terrainGeo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const h = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const ny = normAttr.getY(i);

      const microShade =
        0.92 +
        0.09 * Math.sin(vx * 0.045) * Math.cos(vz * 0.045) +
        0.05 * Math.sin(vx * 0.11 - vz * 0.09);

      if (h < -0.55) {
        tmpColor.copy(cBed);
      } else if (h < 2.65) {
        // Authentic Waduk Logung exposed ochre-tan stratified reservoir waterline bank
        const tBank = THREE.MathUtils.clamp((h + 0.55) / 3.2, 0, 1);
        const strata = 1.0 + Math.sin(h * 5.2) * 0.055;
        tmpColor.copy(cWetSand).lerp(cSand, tBank).multiplyScalar(strata);
      } else if (h < 4.35) {
        tmpColor.copy(cSand).lerp(cGrass, THREE.MathUtils.clamp((h - 2.65) / 1.7, 0, 1));
      } else if (h < 32) {
        tmpColor.copy(cGrass).lerp(cMidHill, THREE.MathUtils.clamp((h - 4.35) / 27.65, 0, 1));
      } else if (h < 88) {
        tmpColor.copy(cMidHill).lerp(cHighHill, THREE.MathUtils.clamp((h - 32) / 56, 0, 1));
      } else {
        tmpColor.copy(cHighHill).lerp(cPeak, THREE.MathUtils.clamp((h - 88) / 64, 0, 1));
      }

      // Warm exposed earthy bluff faces on steeper hillside slopes
      if (h > 2.4) {
        const steepness = THREE.MathUtils.smoothstep(1.0 - ny, 0.2, 0.54);
        if (steepness > 0.01) {
          tmpColor.lerp(cVolcanicRock, steepness * 0.62);
        }
      }

      tmpColor.multiplyScalar(microShade);
      terrainColorArray[i * 3] = tmpColor.r;
      terrainColorArray[i * 3 + 1] = tmpColor.g;
      terrainColorArray[i * 3 + 2] = tmpColor.b;
    }
    terrainColorAttr.needsUpdate = true;
    terrainGeo.computeBoundingSphere();

    // Bake terrain + Bendung Logung rockfill dam heights into 256x256 bathymetry texture
    const damCos = Math.cos(0.04);
    const damSin = Math.sin(0.04);
    for (let iz = 0; iz < depthMapSize; iz++) {
      const v = (iz + 0.5) / depthMapSize;
      const wz = -25 + (v - 0.5) * terrainSize;
      for (let ix = 0; ix < depthMapSize; ix++) {
        const u = (ix + 0.5) / depthMapSize;
        const wx = 45 + (u - 0.5) * terrainSize;
        let h = groundHeightAt(wx, wz);

        // Include Bendung Logung dam embankment, intake tower, and West management peninsula
        // Inverse of damGroup.rotation.y = -0.04 rotates by +0.04 into dam local space
        const dx = (wx + 48) / 1.22;
        const dz = (wz + 470) / 1.22;
        const lx = dx * damCos + dz * damSin;
        const lz = -dx * damSin + dz * damCos;
        if (lx >= -240 && lx <= 48 && Math.abs(lz) <= 36) {
          const slopeT = THREE.MathUtils.clamp((Math.abs(lz) - 5.4) / 29.5, 0, 1);
          const damH = 19.5 * (1 - slopeT) - 3.8 * slopeT;
          if (damH > h) h = damH;
        } else if (lx > 48 && lx <= 216 && lz >= -44 && lz <= 48) {
          const edgeT = THREE.MathUtils.clamp((lz - 30) / 18, 0, 1);
          const plazaH = 9.0 * (1 - edgeT) - 2.5 * edgeT;
          if (plazaH > h) h = plazaH;
        }
        // In-water intake tower plinth at local (-22, 41)
        const dIntake = Math.hypot(lx + 22, lz - 41);
        if (dIntake < 5.5) {
          const intakeH = (1 - dIntake / 5.5) * 6.0;
          if (intakeH > h) h = intakeH;
        }

        const normH = THREE.MathUtils.clamp((h + 7.0) / 13.0, 0, 1);
        const byteVal = Math.round(normH * 255);
        const idx = (iz * depthMapSize + ix) * 4;
        depthMapData[idx] = byteVal;
        depthMapData[idx + 1] = byteVal;
        depthMapData[idx + 2] = byteVal;
        depthMapData[idx + 3] = 255;
      }
    }
    terrainDepthTex.needsUpdate = true;
  };

  rebuildTerrainMesh();

  const terrainDetailNormal = trackTex(
    createTerrainDetailNormalMap(isSoftwareGl, maxAnisotropy, 96, 96)
  );

  const terrainShaderUniforms = {
    uCloudTime: { value: 0 },
    uCloudShadowStrength: { value: 0.20 },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.72, 0.48).normalize() },
    uSunColor: { value: new THREE.Color('#fff2d4') },
    uHazeColor: { value: new THREE.Color('#9cd1ed') },
    uRainWetness: { value: 0.0 },
    uAerialStrength: { value: 0.34 },
  };

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: grassTex,
      normalMap: terrainDetailNormal,
      normalScale: new THREE.Vector2(1.48, 1.48),
      bumpMap: grassBump,
      bumpScale: 0.42,
      vertexColors: true,
      roughness: 0.90,
      metalness: 0.02,
      flatShading: false,
    })
  );
  terrainMat.customProgramCacheKey = () => 'bendung_logung_ultra_terrain_v5';
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uCloudTime = terrainShaderUniforms.uCloudTime;
    shader.uniforms.uCloudShadowStrength = terrainShaderUniforms.uCloudShadowStrength;
    shader.uniforms.uSunDir = terrainShaderUniforms.uSunDir;
    shader.uniforms.uSunColor = terrainShaderUniforms.uSunColor;
    shader.uniforms.uHazeColor = terrainShaderUniforms.uHazeColor;
    shader.uniforms.uRainWetness = terrainShaderUniforms.uRainWetness;
    shader.uniforms.uAerialStrength = terrainShaderUniforms.uAerialStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uCloudTime;
        uniform float uCloudShadowStrength;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uHazeColor;
        uniform float uRainWetness;
        uniform float uAerialStrength;
        varying vec3 vTerrainWorldPos;
        varying vec3 vTerrainWorldNormal;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // 1. Multi-scale tropical foliage & botanical undergrowth micro-detail (breaks up tiling at all distances)
        float _mac1 = sin(vTerrainWorldPos.x * 0.017 + vTerrainWorldPos.z * 0.013) * cos(vTerrainWorldPos.x * 0.011 - vTerrainWorldPos.z * 0.021);
        float _mac2 = sin(vTerrainWorldPos.x * 0.055 - vTerrainWorldPos.z * 0.048);
        float _botanical = sin(vTerrainWorldPos.x * 0.38 + vTerrainWorldPos.z * 0.31) * cos(vTerrainWorldPos.x * 0.29 - vTerrainWorldPos.z * 0.44);
        float _tuft = sin(vTerrainWorldPos.x * 1.15 - vTerrainWorldPos.z * 0.92) * 0.5 + 0.5;
        float _foliageShift = 0.87 + _mac1 * 0.16 + _mac2 * 0.08 + _botanical * 0.07 + (_tuft - 0.5) * 0.07;
        diffuseColor.rgb *= _foliageShift;

        // 2. High-detail volcanic cliff strata, rock fractures & mossy crevices on steep hillside slopes
        float _slope = smoothstep(0.14, 0.48, 1.0 - clamp(vTerrainWorldNormal.y, 0.0, 1.0));
        if (_slope > 0.01 && vTerrainWorldPos.y > 1.6) {
          float _strata = sin(vTerrainWorldPos.y * 2.8 + sin(vTerrainWorldPos.x * 0.09 + vTerrainWorldPos.z * 0.08) * 1.9) * 0.5 + 0.5;
          float _rockGrain = sin(vTerrainWorldPos.x * 0.52 + vTerrainWorldPos.y * 0.92) * cos(vTerrainWorldPos.z * 0.48 - vTerrainWorldPos.y * 0.82) * 0.5 + 0.5;
          float _crack = smoothstep(0.84, 0.98, abs(sin(vTerrainWorldPos.x * 0.85 - vTerrainWorldPos.y * 1.35 + vTerrainWorldPos.z * 0.65)));
          vec3 _cliffCol = mix(vec3(0.24, 0.20, 0.16), vec3(0.44, 0.37, 0.29), _strata * 0.58 + _rockGrain * 0.42);
          _cliffCol *= (1.0 - _crack * 0.38);
          diffuseColor.rgb = mix(diffuseColor.rgb, _cliffCol, _slope * 0.76);
        }

        // 3. Detailed shoreline riverbed pebbles, wet clay strata & tropical rain darkening
        float _shoreWet = 1.0 - smoothstep(-0.35, 1.85, vTerrainWorldPos.y);
        float _pebble = sin(vTerrainWorldPos.x * 2.4) * cos(vTerrainWorldPos.z * 2.4) * 0.5 + 0.5;
        float _gravel = sin(vTerrainWorldPos.x * 5.8 + vTerrainWorldPos.z * 4.9) * 0.5 + 0.5;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.44 + _pebble * 0.18 + _gravel * 0.10), _shoreWet * 0.74);
        diffuseColor.rgb *= (1.0 - uRainWetness * 0.22);

        // 4. Drifting volumetric cloud shadows sweeping organically across the hills
        vec2 _cUv = vTerrainWorldPos.xz * 0.0046 + vec2(uCloudTime * 0.014, uCloudTime * 0.007);
        float _c1 = sin(_cUv.x * 2.1 + cos(_cUv.y * 1.9) * 1.4) * cos(_cUv.y * 2.3 - sin(_cUv.x * 1.7));
        float _c2 = sin(_cUv.x * 4.5 - _cUv.y * 3.8 + 1.2) * 0.45;
        float _cloudShadow = smoothstep(0.15, 0.78, 0.5 + (_c1 + _c2) * 0.48);
        diffuseColor.rgb *= (1.0 - _cloudShadow * uCloudShadowStrength);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Wet shoreline & tropical rainfall reflect sunlight realistically with glossy specular sheen
        float _wetR = 1.0 - smoothstep(-0.2, 1.35, vTerrainWorldPos.y);
        roughnessFactor = mix(roughnessFactor, 0.26, max(_wetR * 0.80, uRainWetness * 0.70));`
      )
      .replace(
        '#include <fog_fragment>',
        `// Rayleigh + Mie atmospheric aerial perspective across distant Bendung Logung hills
        vec3 _tViewVec = vTerrainWorldPos - cameraPosition;
        float _tCamDist = length(_tViewVec);
        vec3 _tViewDir = _tViewVec / max(_tCamDist, 0.001);
        float _tSunAlign = pow(max(dot(_tViewDir, uSunDir), 0.0), 4.0);
        float _aerialFac = smoothstep(260.0, 1140.0, _tCamDist) * uAerialStrength * (1.0 - smoothstep(25.0, 130.0, vTerrainWorldPos.y) * 0.35);
        vec3 _aerialCol = mix(uHazeColor, uSunColor * 0.94, _tSunAlign * 0.32);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, _aerialCol, clamp(_aerialFac, 0.0, 0.54));
        #include <fog_fragment>`
      );
  };
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = !isSoftwareGl;
  terrainMesh.name = 'Waduk_Logung_Terrain';
  group.add(terrainMesh);

  // 5. GTA 6 Next-Gen Photorealistic Reservoir Water Surface (MeshPhysicalMaterial + Dual Capillary Normals + Wind Streaks + SSS + Reflections)
  const { colorTex: waterTex, bumpTex: waterBump } = createWaterPhotoTextures(
    isSoftwareGl,
    maxAnisotropy
  );
  const ultraWaterNormal = createUltraWaterNormalMap(isSoftwareGl, maxAnisotropy);
  trackTex(waterTex);
  trackTex(waterBump);
  trackTex(ultraWaterNormal);
  const waterSegs = isSoftwareGl ? 72 : 184;
  const waterGeo = trackGeo(new THREE.PlaneGeometry(1800, 1800, waterSegs, waterSegs));
  waterGeo.rotateX(-Math.PI / 2);

  const waterWaveUniforms = {
    uWaveTime: { value: 0 },
    uWaveAmp: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.72, 0.48).normalize() },
    uSunColor: { value: new THREE.Color('#fff5dc') },
    uSkyReflectColor: { value: new THREE.Color('#8ed4fa') },
    uDeepWaterColor: { value: new THREE.Color('#0a495c') },
    uUltraNormalMap: { value: ultraWaterNormal },
    uTerrainDepthMap: { value: terrainDepthTex },
    uCloudShadowStrength: { value: 0.18 },
    uRainIntensity: { value: 0.0 },
    uReflectionStrength: { value: 1.0 },
  };

  const waterMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#c4dfe8'),
      map: waterTex,
      bumpMap: waterBump,
      bumpScale: 0.56,
      roughness: 0.24,
      metalness: 0.06,
      clearcoat: 0.22,
      clearcoatRoughness: 0.30,
      ior: 1.333,
      reflectivity: 0.38,
      envMapIntensity: 0.36,
      transparent: true,
      opacity: 0.98,
    })
  );
  waterMat.customProgramCacheKey = () => 'waduk_logung_gta6_ultra_water_v10';
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaveTime = waterWaveUniforms.uWaveTime;
    shader.uniforms.uWaveAmp = waterWaveUniforms.uWaveAmp;
    shader.uniforms.uSunDir = waterWaveUniforms.uSunDir;
    shader.uniforms.uSunColor = waterWaveUniforms.uSunColor;
    shader.uniforms.uSkyReflectColor = waterWaveUniforms.uSkyReflectColor;
    shader.uniforms.uDeepWaterColor = waterWaveUniforms.uDeepWaterColor;
    shader.uniforms.uUltraNormalMap = waterWaveUniforms.uUltraNormalMap;
    shader.uniforms.uTerrainDepthMap = waterWaveUniforms.uTerrainDepthMap;
    shader.uniforms.uCloudShadowStrength = waterWaveUniforms.uCloudShadowStrength;
    shader.uniforms.uRainIntensity = waterWaveUniforms.uRainIntensity;
    shader.uniforms.uReflectionStrength = waterWaveUniforms.uReflectionStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWaveTime;
        uniform float uWaveAmp;
        varying float vWaveHeight;
        varying float vWaveCrest;
        varying vec3 vWaterWorldPos;
        varying vec3 vWaterNormal;`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float _wx = position.x + 45.0;
        float _wz = position.z - 25.0;
        float _p1 = _wx * 0.13 + _wz * 0.09 + uWaveTime * 2.15;
        float _p2 = -_wx * 0.08 + _wz * 0.17 + uWaveTime * 1.75;
        float _p3 = _wx * 0.24 - _wz * 0.19 - uWaveTime * 2.65;
        float _p4 = -_wx * 0.31 - _wz * 0.27 + uWaveTime * 3.10;
        float _dhdx = (
          cos(_p1) * 0.13 * 0.34 +
          cos(_p2) * (-0.08) * 0.24 -
          sin(_p3) * 0.24 * 0.14 +
          cos(_p4) * (-0.31) * 0.07
        ) * uWaveAmp;
        float _dhdz = (
          cos(_p1) * 0.09 * 0.34 +
          cos(_p2) * 0.17 * 0.24 -
          sin(_p3) * (-0.19) * 0.14 +
          cos(_p4) * (-0.27) * 0.07
        ) * uWaveAmp;
        objectNormal = normalize(vec3(-_dhdx * 2.45, 1.0, -_dhdz * 2.45));
        vWaterNormal = objectNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float _waveY = (
          sin(_p1) * 0.34 +
          sin(_p2) * 0.24 +
          cos(_p3) * 0.14 +
          sin(_p4) * 0.07
        ) * uWaveAmp;
        transformed.y += _waveY;
        transformed.x += cos(_p1) * 0.24 * uWaveAmp;
        transformed.z += cos(_p2) * 0.19 * uWaveAmp;
        vWaveHeight = _waveY;
        vWaveCrest = clamp((_waveY / max(uWaveAmp, 0.25) - 0.16) * 1.72, 0.0, 1.0);
        vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWaveTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyReflectColor;
        uniform vec3 uDeepWaterColor;
        uniform sampler2D uUltraNormalMap;
        uniform sampler2D uTerrainDepthMap;
        uniform float uCloudShadowStrength;
        uniform float uRainIntensity;
        uniform float uReflectionStrength;
        varying float vWaveHeight;
        varying float vWaveCrest;
        varying vec3 vWaterWorldPos;
        varying vec3 vWaterNormal;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // 1. Sample baked Bendung Logung bathymetry depth map for Beer-Lambert shallow optical absorption & shoreline surf
        vec2 _dUv = clamp((vWaterWorldPos.xz - vec2(45.0, -25.0)) / 1860.0 + 0.5, 0.002, 0.998);
        float _bedH = texture2D(uTerrainDepthMap, _dUv).r * 13.0 - 7.0;
        float _rawDepth = vWaveHeight - _bedH;
        float _waterDepth = max(0.0, _rawDepth);
        float _shallowFactor = 1.0 - smoothstep(0.18, 3.6, _waterDepth);
        float _deepFactor = smoothstep(2.4, 6.2, _waterDepth);

        // Distance-calibrated 512px dual-scrolling capillary wavelet normals for crisp liquid surface texture!
        float _camDist = length(cameraPosition - vWaterWorldPos);
        float _nearFade = 1.0 - smoothstep(45.0, 280.0, _camDist);
        float _distCalm = mix(0.28, 1.0, 1.0 - smoothstep(110.0, 580.0, _camDist));

        // Sample 3 opposing high-definition 512px procedural capillary normal layers
        vec2 _nUvA = vWaterWorldPos.xz * 0.055 + vec2(uWaveTime * 0.042, uWaveTime * 0.028);
        vec2 _nUvB = vWaterWorldPos.xz * 0.125 + vec2(-uWaveTime * 0.036, uWaveTime * 0.051);
        vec2 _nUvC = vWaterWorldPos.xz * 0.295 + vec2(uWaveTime * 0.068, -uWaveTime * 0.048);
        vec3 _tnA = texture2D(uUltraNormalMap, _nUvA).rgb * 2.0 - 1.0;
        vec3 _tnB = texture2D(uUltraNormalMap, _nUvB).rgb * 2.0 - 1.0;
        vec3 _tnC = texture2D(uUltraNormalMap, _nUvC).rgb * 2.0 - 1.0;

        // Animated tropical wind-gust bands sweeping across the lake surface (modulates chop & sheen)
        float _windBand = sin(vWaterWorldPos.x * 0.015 + vWaterWorldPos.z * 0.021 - uWaveTime * 0.42) *
                          cos(vWaterWorldPos.x * 0.019 - vWaterWorldPos.z * 0.012 + uWaveTime * 0.28);
        float _gust = smoothstep(-0.35, 0.75, _windBand);
        float _chopScale = (0.66 + 0.56 * _gust) * _distCalm;

        vec2 _microSlope = (_tnA.xy * 0.50 + _tnB.xy * 0.40 + _tnC.xy * 0.24 * _nearFade) * 0.34 * _chopScale;

        // Concentric expanding raindrop splash ripple rings across near/mid water during tropical rain
        if (uRainIntensity > 0.05 && _nearFade > 0.02) {
          vec2 _rpA = vWaterWorldPos.xz * 0.58;
          vec2 _rcA = floor(_rpA);
          vec2 _rfA = fract(_rpA) - 0.5;
          float _rhA = fract(sin(dot(_rcA, vec2(127.1, 311.7))) * 43758.5453);
          float _rtA = fract(uWaveTime * 1.45 + _rhA);
          float _rdA = length(_rfA - (vec2(fract(_rhA * 17.3), fract(_rhA * 31.7)) - 0.5) * 0.38);
          float _ringA = sin((_rdA - _rtA * 0.48) * 44.0) * exp(-abs(_rdA - _rtA * 0.48) * 14.0) * (1.0 - _rtA);

          vec2 _rpB = vWaterWorldPos.xz * 0.88 + vec2(3.7, -2.3);
          vec2 _rcB = floor(_rpB);
          vec2 _rfB = fract(_rpB) - 0.5;
          float _rhB = fract(sin(dot(_rcB, vec2(269.5, 183.3))) * 43758.5453);
          float _rtB = fract(uWaveTime * 1.72 + _rhB);
          float _rdB = length(_rfB - (vec2(fract(_rhB * 19.1), fract(_rhB * 41.3)) - 0.5) * 0.38);
          float _ringB = sin((_rdB - _rtB * 0.46) * 48.0) * exp(-abs(_rdB - _rtB * 0.46) * 15.0) * (1.0 - _rtB);

          vec2 _rainN = (normalize(_rfA + vec2(0.0001)) * _ringA + normalize(_rfB + vec2(0.0001)) * _ringB) * uRainIntensity * _nearFade * 0.36;
          _microSlope += _rainN;
        }

        vec3 _rippleN = normalize(
          mix(vec3(0.0, 1.0, 0.0), vWaterNormal, 0.46 + 0.54 * _distCalm) +
          vec3(_microSlope.x, 0.0, _microSlope.y)
        );

        // Physically-based Schlick Fresnel (IOR 1.333 => F0 = 0.02)
        vec3 _viewDir = normalize(cameraPosition - vWaterWorldPos);
        float _ndv = max(dot(_rippleN, _viewDir), 0.0);
        float _fresnel = 0.02 + 0.98 * pow(1.0 - _ndv, 4.4);

        // Beer-Lambert optical depth absorption: rich emerald-turquoise shallow -> deep jade-sapphire reservoir
        float _troughShade = mix(0.52, 1.08, smoothstep(-0.56, 0.56, vWaveHeight));
        float _rippleMicroShade = 0.90 + clamp((_tnA.x + _tnB.y) * 0.14, -0.14, 0.14);
        float _sunLum = clamp(dot(uSunColor, vec3(0.299, 0.587, 0.114)), 0.0, 1.2);
        vec3 _shallowAqua = vec3(0.11, 0.40, 0.36) * (0.28 + 0.72 * min(1.0, _sunLum));
        vec3 _jadeScatter = vec3(0.02, 0.28, 0.25) * (0.30 + 0.70 * min(1.0, _sunLum));
        float _backlit = pow(max(dot(-_viewDir, uSunDir), 0.0), 3.4) * (0.35 + 0.65 * vWaveCrest);
        float _thinCrest = pow(clamp(vWaveCrest, 0.0, 1.0), 1.6) * (0.45 + 0.55 * (1.0 - _ndv));
        vec3 _midAqua = mix(uDeepWaterColor, diffuseColor.rgb * _troughShade, 0.44 - _deepFactor * 0.18) * _rippleMicroShade;
        vec3 _baseAqua = mix(_midAqua, _shallowAqua, _shallowFactor * 0.66);
        _baseAqua += _jadeScatter * (_backlit * 0.44 + _thinCrest * 0.20);

        // Crisp underwater caustic lattice shimmering through clear foreground & shallow shoreline water
        float _cA = abs(sin(vWaterWorldPos.x * 0.54 + vWaterWorldPos.z * 0.44 + _tnB.x * 1.5 + uWaveTime * 1.45));
        float _cB = abs(cos(vWaterWorldPos.x * 0.46 - vWaterWorldPos.z * 0.60 + _tnA.y * 1.5 - uWaveTime * 1.25));
        float _caustNet = pow(max(0.0, 1.0 - min(_cA, _cB)), 5.2);
        _baseAqua += vec3(0.12, 0.34, 0.30) * _caustNet * _ndv * max(_nearFade, _shallowFactor * 0.68) * min(1.0, _sunLum) * (0.22 + _shallowFactor * 0.34);

        // Calm, low-reflection natural lake surface (minimal glare, deep emerald clarity)
        vec3 _reflDir = reflect(-_viewDir, _rippleN);
        float _reflElev = clamp(_reflDir.y, 0.0, 1.0);
        float _sunHorizonBounce = pow(max(dot(_reflDir, normalize(vec3(uSunDir.x, max(0.06, uSunDir.y * 0.55), uSunDir.z))), 0.0), 5.0);
        vec3 _skyZenith = uSkyReflectColor * 0.56;
        vec3 _skyHoriz = mix(uSkyReflectColor * 0.78, uSunColor * 0.72, _sunHorizonBounce * 0.10);
        vec3 _skyMirror = mix(_skyHoriz, _skyZenith, smoothstep(0.02, 0.55, _reflElev));

        // Mountain & forested hillside silhouette reflection along low reflection rays
        float _muriaAz = smoothstep(-0.1, 0.65, _reflDir.z);
        float _hillBand = (1.0 - smoothstep(0.03, 0.18 + _muriaAz * 0.11, _reflElev)) * (0.48 + 0.52 * _muriaAz);
        vec3 _hillReflColor = mix(uDeepWaterColor * 0.80, vec3(0.07, 0.19, 0.15), min(1.0, _sunLum));
        _skyMirror = mix(_skyMirror, _hillReflColor, _hillBand * 0.52);

        diffuseColor.rgb = mix(_baseAqua, _skyMirror, clamp(_fresnel * 0.34 * uReflectionStrength, 0.02, 0.36));

        // Drifting overhead cloud shadow patches across the open reservoir water
        vec2 _wcUv = vWaterWorldPos.xz * 0.0046 + vec2(uWaveTime * 0.014, uWaveTime * 0.007);
        float _wc1 = sin(_wcUv.x * 2.1 + cos(_wcUv.y * 1.9) * 1.4) * cos(_wcUv.y * 2.3 - sin(_wcUv.x * 1.7));
        float _wc2 = sin(_wcUv.x * 4.5 - _wcUv.y * 3.8 + 1.2) * 0.45;
        float _wCloudSh = smoothstep(0.15, 0.78, 0.5 + (_wc1 + _wc2) * 0.48);
        diffuseColor.rgb *= (1.0 - _wCloudSh * uCloudShadowStrength);

        // Very subtle, non-glaring water sun shimmer (minimal specular reflection)
        vec3 _halfVec = normalize(uSunDir + _viewDir);
        float _ndh = max(dot(_rippleN, _halfVec), 0.0);
        float _sparkleGate = smoothstep(0.22, 0.84, abs(_tnC.x - _tnB.y));
        float _specDiamond = pow(_ndh, 540.0) * (0.35 + 0.65 * _sparkleGate);
        float _specTight = pow(_ndh, 130.0) * (0.45 + 0.20 * _gust);
        float _specBroad = pow(_ndh, 30.0);
        float _glitter = min(0.16, (_specDiamond * 0.14 + _specTight * 0.045 + _specBroad * 0.012) * (1.0 - _wCloudSh * 0.65));
        diffuseColor.rgb += uSunColor * _glitter;

        // Crisp fine foam lace along steep wind-driven wave crests & lapping shoreline surf
        float _foamNoise = (_tnA.x + _tnB.y + _tnC.x * 0.6) * 0.44;
        float _foamLace = smoothstep(0.26, 0.90, vWaveCrest + _foamNoise * 0.18) * _distCalm * (0.55 + 0.45 * _gust);

        float _shoreZone = (1.0 - smoothstep(0.04, 1.45, _waterDepth)) * smoothstep(-0.18, 0.06, _rawDepth);
        float _lapWave = sin(_waterDepth * 9.5 - uWaveTime * 2.6 + _foamNoise * 3.8) * 0.5 + 0.5;
        float _shoreFoam = _shoreZone * smoothstep(0.32, 0.84, _lapWave + (1.0 - _waterDepth * 0.68) * 0.45 + _foamNoise * 0.24);
        vec3 _surfCol = mix(vec3(0.50, 0.64, 0.74), vec3(0.84, 0.91, 0.94), min(1.0, _sunLum));
        diffuseColor.rgb = mix(diffuseColor.rgb, _surfCol, clamp(_foamLace * 0.24 + _shoreFoam * 0.58, 0.0, 0.78));

        // Soft optical waterline alpha feathering eliminates hard geometry clipping seams along shores & dam
        diffuseColor.a *= mix(0.98, 1.0, _deepFactor) * smoothstep(-0.08, 0.34, _rawDepth);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Modulate water roughness calmly so moving ripples never shimmer or flicker
        float _rGust = sin(vWaterWorldPos.x * 0.015 + vWaterWorldPos.z * 0.021 - uWaveTime * 0.42) * 0.5 + 0.5;
        roughnessFactor = clamp(roughnessFactor + _rGust * 0.06 + uRainIntensity * 0.06, 0.24, 0.44);`
      );
  };

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(45, 0, -25);
  // Real-time water shadows are rendered cleanly by the dedicated waterShadowCatcher (avoids double shadow sampling!)
  waterMesh.receiveShadow = false;
  waterMesh.name = 'Waduk_Logung_Water';
  group.add(waterMesh);

  // 5B. Wave-Synchronized Real-Time 3D Shadow Catcher on the Water Surface
  // Captures crisp directional shadows of speedboats, drivers, bimini canopies & obstacles without Z-fighting!
  const shadowCatcherGeo = trackGeo(
    new THREE.PlaneGeometry(104, 104, isSoftwareGl ? 14 : 44, isSoftwareGl ? 14 : 44)
  );
  shadowCatcherGeo.rotateX(-Math.PI / 2);
  const shadowCatcherMat = trackMat(
    new THREE.ShadowMaterial({
      color: new THREE.Color('#031724'),
      opacity: 0.38,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  shadowCatcherMat.customProgramCacheKey = () => 'waduk_logung_water_shadow_catcher_v2';
  shadowCatcherMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaveTime = waterWaveUniforms.uWaveTime;
    shader.uniforms.uWaveAmp = waterWaveUniforms.uWaveAmp;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWaveTime;
        uniform float uWaveAmp;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 _swp = modelMatrix * vec4(transformed, 1.0);
        float _wx = _swp.x;
        float _wz = _swp.z;
        float _p1 = _wx * 0.13 + _wz * 0.09 + uWaveTime * 2.15;
        float _p2 = -_wx * 0.08 + _wz * 0.17 + uWaveTime * 1.75;
        float _p3 = _wx * 0.24 - _wz * 0.19 - uWaveTime * 2.65;
        float _p4 = -_wx * 0.31 - _wz * 0.27 + uWaveTime * 3.10;
        float _waveY = (
          sin(_p1) * 0.34 +
          sin(_p2) * 0.24 +
          cos(_p3) * 0.14 +
          sin(_p4) * 0.07
        ) * uWaveAmp;
        transformed.y += _waveY;
        transformed.x += cos(_p1) * 0.24 * uWaveAmp;
        transformed.z += cos(_p2) * 0.19 * uWaveAmp;`
      );
  };
  const waterShadowCatcher = new THREE.Mesh(shadowCatcherGeo, shadowCatcherMat);
  waterShadowCatcher.position.set(0, 0.055, -145);
  waterShadowCatcher.receiveShadow = !isSoftwareGl;
  waterShadowCatcher.visible = !isSoftwareGl;
  waterShadowCatcher.renderOrder = 1;
  waterShadowCatcher.frustumCulled = false;
  waterShadowCatcher.name = 'Water_Realtime_Shadow_Catcher';
  group.add(waterShadowCatcher);

  let realShadowsActive = !isSoftwareGl;
  let projectedShadowsEnabled = true;
  let currentShadowOpacity = 0.54;
  const currentSunDir = new THREE.Vector3(-145, 185, 125).normalize();

  const applyShadowFlags = (obj: THREE.Object3D, cast: boolean, receive = cast) => {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = cast;
        child.receiveShadow = receive;
      }
    });
  };

  interface TreeShadowCaster {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
  }

  interface BuildingShadowCaster {
    x: number;
    z: number;
    width: number;
    depth: number;
    height: number;
    yaw: number;
    onWater?: boolean;
  }

  const shadowPlaneGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  shadowPlaneGeo.rotateX(-Math.PI / 2);

  const treeShadowTex = trackTex(createTreeShadowTexture());
  const treeShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#031724',
      alphaMap: treeShadowTex,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const buildingShadowTex = trackTex(createBuildingShadowTexture());
  const buildingShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#031724',
      alphaMap: buildingShadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const projectedShadowsGroup = new THREE.Group();
  projectedShadowsGroup.name = 'World_Projected_Shadows';
  group.add(projectedShadowsGroup);

  const treeShadowCasters: TreeShadowCaster[] = [];
  const gazeboShadowCasters: BuildingShadowCaster[] = [];
  let treeShadowInst: THREE.InstancedMesh | null = null;
  let buildingShadowInst: THREE.InstancedMesh | null = null;

  // Scratch vectors & basis matrix for zero-GC terrain-hugging directional shadow orientation
  const shUp = new THREE.Vector3();
  const shFwd = new THREE.Vector3();
  const shRight = new THREE.Vector3();
  const shBasis = new THREE.Matrix4();
  const shQuat = new THREE.Quaternion();
  const shPos = new THREE.Vector3();
  const shScale = new THREE.Vector3();
  const shMat = new THREE.Matrix4();

  const composeGroundAlignedShadowMatrix = (
    sx: number,
    sz: number,
    dirX: number,
    dirZ: number,
    width: number,
    length: number,
    forceWaterPlane = false
  ) => {
    const gy = forceWaterPlane ? 0.0 : groundHeightAt(sx, sz);
    const onWater = forceWaterPlane || gy <= 0.08;
    if (onWater) {
      shUp.set(0, 1, 0);
      shPos.set(sx, 0.06, sz);
    } else {
      const hx = THREE.MathUtils.clamp(
        groundHeightAt(sx + 1.6, sz) - groundHeightAt(sx - 1.6, sz),
        -1.0,
        1.0
      );
      const hz = THREE.MathUtils.clamp(
        groundHeightAt(sx, sz + 1.6) - groundHeightAt(sx, sz - 1.6),
        -1.0,
        1.0
      );
      shUp.set(-hx, 3.2, -hz).normalize();
      shPos.set(sx, gy + 0.16, sz);
    }
    // Project cast direction onto terrain tangent plane
    const dot = dirX * shUp.x + dirZ * shUp.z;
    shFwd.set(dirX - shUp.x * dot, -shUp.y * dot, dirZ - shUp.z * dot);
    if (shFwd.lengthSq() < 1e-5) {
      shFwd.set(0, 0, 1);
    } else {
      shFwd.normalize();
    }
    shRight.crossVectors(shUp, shFwd).normalize();
    shFwd.crossVectors(shRight, shUp).normalize();
    shBasis.makeBasis(shRight, shUp, shFwd);
    shQuat.setFromRotationMatrix(shBasis);
    shScale.set(width, 1, length);
    shMat.compose(shPos, shQuat, shScale);
    return shMat;
  };

  // 6. Iconic Landmark: Photo-Authentic Bendungan Waduk Logung Complex
  //    (Sloped White Limestone Rockfill Dam, In-Water Intake Tower, Spillway + Twin Red Gatehouses,
  //     Javanese Joglo Management Complex, Blue Viewing Tower, "BENDUNGAN LOGUNG" Slope Sign & Farmland)
  // Full 512px PBR textures for lakeside piers, gazebos, grandstands, concrete structures & roofs
  const worldConcretePbr = createWeatheredConcretePbr(isSoftwareGl, maxAnisotropy, 3, 2, 'light');
  trackTex(worldConcretePbr.map);
  trackTex(worldConcretePbr.normalMap);
  trackTex(worldConcretePbr.roughnessMap);

  const worldDarkConcretePbr = createWeatheredConcretePbr(isSoftwareGl, maxAnisotropy, 3, 2, 'weathered');
  trackTex(worldDarkConcretePbr.map);
  trackTex(worldDarkConcretePbr.normalMap);
  trackTex(worldDarkConcretePbr.roughnessMap);

  const worldRoofPbr = createRoofTilePbr(isSoftwareGl, maxAnisotropy, '#b4442a', 4, 4);
  trackTex(worldRoofPbr.map);
  trackTex(worldRoofPbr.normalMap);
  trackTex(worldRoofPbr.roughnessMap);

  const worldWoodPbr = createTeakWoodPbr(isSoftwareGl, maxAnisotropy, 3, 6);
  trackTex(worldWoodPbr.map);
  trackTex(worldWoodPbr.normalMap);
  trackTex(worldWoodPbr.roughnessMap);

  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: worldConcretePbr.map,
      normalMap: worldConcretePbr.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: worldConcretePbr.roughnessMap,
      color: '#cbd2dc',
      roughness: 0.85,
      metalness: 0.05,
    })
  );
  const darkConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: worldDarkConcretePbr.map,
      normalMap: worldDarkConcretePbr.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: worldDarkConcretePbr.roughnessMap,
      color: '#6b788a',
      roughness: 0.90,
      metalness: 0.05,
    })
  );
  const redRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: worldRoofPbr.map,
      normalMap: worldRoofPbr.normalMap,
      normalScale: new THREE.Vector2(1.40, 1.40),
      roughnessMap: worldRoofPbr.roughnessMap,
      color: '#e8d8d2',
      roughness: 0.72,
      metalness: 0.05,
    })
  );
  const whitePaintMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.50, metalness: 0.06 })
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: worldWoodPbr.map,
      normalMap: worldWoodPbr.normalMap,
      normalScale: new THREE.Vector2(1.30, 1.30),
      roughnessMap: worldWoodPbr.roughnessMap,
      color: '#d4b596',
      roughness: 0.80,
      metalness: 0.04,
    })
  );
  const goldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      roughness: 0.32,
      metalness: 0.65,
      emissive: '#92400e',
      emissiveIntensity: 0.25,
    })
  );

  const damSignTex = trackTex(
    createBannerTexture('BENDUNG LOGUNG', 'KUDUS · JAWA TENGAH', '#0b3578', '#1459d1', '#facc15')
  );
  const {
    group: damGroup,
    shadowFootprints: damShadowFootprints,
    setEnvironmentState: setDamEnvironmentState,
  } = createWadukLogungDamComplex({
    isSoftwareGl,
    maxAnisotropy,
    trackGeo,
    trackMat,
    trackTex,
  });
  applyShadowFlags(damGroup, realShadowsActive, realShadowsActive);
  group.add(damGroup);

  // 6B. Iconic "BENDUNG LOGUNG · KUDUS" Monument Billboard perched on the East hill straight in line with the dam, facing WEST (+X)
  const HILL_SIGN_X = -380;
  const HILL_SIGN_Z = -483;
  const hillSignGroup = new THREE.Group();
  hillSignGroup.name = 'Reklame_Bukit_Bendung_Logung';
  // rotation.y = PI/2 - 0.04 faces straight WEST (+X) along the exact dam crest axis, text reading left-to-right!
  hillSignGroup.rotation.y = Math.PI / 2 - 0.04;

  const hillSignFrontMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: damSignTex,
      emissive: new THREE.Color('#fff2d6'),
      emissiveMap: damSignTex,
      emissiveIntensity: 0.04,
      roughness: 0.34,
      metalness: 0.08,
    })
  );
  const hillSignFrameMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45, metalness: 0.25 })
  );
  const hillSignBackMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.65, metalness: 0.35 })
  );

  // Main giant monument billboard board seated lower & closer to the hillside slope (front +Z faces West +X)
  const hillSignBoard = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(66, 15.0, 1.8)),
    [
      hillSignFrameMat,
      hillSignFrameMat,
      hillSignFrameMat,
      hillSignFrameMat,
      hillSignFrontMat,
      hillSignBackMat,
    ]
  );
  hillSignBoard.position.set(0, 8.2, 0);
  hillSignGroup.add(hillSignBoard);

  // Rear diagonal truss braces + deep-anchored concrete hill piers tucked cleanly behind the lowered board
  const hillPillarGeo = trackGeo(new THREE.CylinderGeometry(0.85, 1.15, 28, 8));
  const hillBraceGeo = trackGeo(new THREE.BoxGeometry(0.65, 16, 0.65));
  for (const px of [-23, 0, 23]) {
    const pillar = new THREE.Mesh(hillPillarGeo, whitePaintMat);
    pillar.position.set(px, -5.8, -0.45);
    hillSignGroup.add(pillar);

    const brace = new THREE.Mesh(hillBraceGeo, darkConcreteMat);
    brace.position.set(px, 1.8, -4.4);
    brace.rotation.x = 0.52;
    hillSignGroup.add(brace);
  }

  const updateHillSignElevation = () => {
    const hCenter = groundHeightAt(HILL_SIGN_X, HILL_SIGN_Z);
    const hSouth = groundHeightAt(HILL_SIGN_X, HILL_SIGN_Z - 24);
    const hNorth = groundHeightAt(HILL_SIGN_X, HILL_SIGN_Z + 24);
    const hillBaseY = Math.max(hCenter, (hSouth + hNorth) * 0.5, 24.5);
    hillSignGroup.position.set(HILL_SIGN_X, hillBaseY - 1.2, HILL_SIGN_Z);
  };
  updateHillSignElevation();
  applyShadowFlags(hillSignGroup, realShadowsActive, realShadowsActive);
  group.add(hillSignGroup);

  // 7. Start/Finish Floating Marina Pier & Overhead Inflatable Racing Arch
  const startSample = samples[0];
  const startYaw = Math.atan2(startSample.tangent.x, startSample.tangent.z);

  const startGateGroup = new THREE.Group();
  startGateGroup.name = 'Start_Finish_Arch';
  startGateGroup.position.copy(startSample.pos);
  startGateGroup.rotation.y = startYaw;

  const archSpan = startSample.halfWidth * 1.65;
  const archHeight = 16.5;

  const archBlueMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1459d1', roughness: 0.32, metalness: 0.12 })
  );
  const archRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35, metalness: 0.1 })
  );
  const archFloatGeo = trackGeo(new THREE.BoxGeometry(4.4, 1.3, 6.4));
  const archColGeo = trackGeo(new THREE.CylinderGeometry(1.35, 1.75, archHeight, 12));

  for (const side of [-1, 1]) {
    const floatBase = new THREE.Mesh(archFloatGeo, archRedMat);
    floatBase.position.set(side * (archSpan * 0.5), 0.35, 0);
    startGateGroup.add(floatBase);

    const col = new THREE.Mesh(archColGeo, archBlueMat);
    col.position.set(side * (archSpan * 0.5), archHeight * 0.5 + 0.5, 0);
    startGateGroup.add(col);
  }

  const startBannerTex = trackTex(
    createBannerTexture(
      'START / FINISH',
      'KEJUARAAN SPEEDBOAT · BENDUNG LOGUNG',
      '#0b2c68',
      '#1459d1',
      '#fde047'
    )
  );
  const startBannerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: startBannerTex,
      roughness: 0.35,
      metalness: 0.08,
    })
  );
  const headerGeo = trackGeo(new THREE.BoxGeometry(archSpan + 2.5, 4.6, 1.8));
  const headerMesh = new THREE.Mesh(headerGeo, startBannerMat);
  headerMesh.position.set(0, archHeight + 1.1, 0);
  startGateGroup.add(headerMesh);

  // Floating Wooden Tourist Pier (Dermaga Wisata) docked along the right shoreline so left side opens into vast lake
  const pierGeo = trackGeo(new THREE.BoxGeometry(7.2, 0.75, 34));
  const pierMesh = new THREE.Mesh(pierGeo, woodMat);
  pierMesh.position.set(-(archSpan * 0.5 + 10.5), 0.55, 18);
  startGateGroup.add(pierMesh);

  const postGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 2.6, 6));
  for (let pz = 4; pz <= 34; pz += 6) {
    const post = new THREE.Mesh(postGeo, whitePaintMat);
    post.position.set(-(archSpan * 0.5 + 7.2), 1.3, pz);
    startGateGroup.add(post);
  }

  // Overhead Racing Start Signal Gantry (Red - Yellow - Green Lamps) hung right beneath Start Arch
  const gantryHousingMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.42, metalness: 0.55 })
  );
  const gantryVisorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#020617', roughness: 0.65, metalness: 0.28 })
  );
  const startLampRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#450a0a',
      emissive: '#ef4444',
      emissiveIntensity: 0.08,
      roughness: 0.22,
      metalness: 0.1,
    })
  );
  const startLampYellowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#422006',
      emissive: '#facc15',
      emissiveIntensity: 0.08,
      roughness: 0.22,
      metalness: 0.1,
    })
  );
  const startLampGreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#052e16',
      emissive: '#22c55e',
      emissiveIntensity: 0.08,
      roughness: 0.22,
      metalness: 0.1,
    })
  );

  const startGantryGroup = new THREE.Group();
  startGantryGroup.name = 'Start_Light_Gantry';
  startGantryGroup.position.set(0, archHeight - 2.35, 0);

  const gantryBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(11.4, 3.1, 1.25)),
    gantryHousingMat
  );
  startGantryGroup.add(gantryBox);

  const strutGeo = trackGeo(new THREE.BoxGeometry(0.45, 2.2, 0.45));
  for (const sx of [-3.9, 3.9]) {
    const strut = new THREE.Mesh(strutGeo, gantryHousingMat);
    strut.position.set(sx, 2.0, 0);
    startGantryGroup.add(strut);
  }

  const lampLensGeo = trackGeo(new THREE.CylinderGeometry(1.05, 1.05, 1.42, 20));
  lampLensGeo.rotateX(Math.PI / 2);
  const lampHoodGeo = trackGeo(
    new THREE.CylinderGeometry(1.22, 1.22, 1.15, 20, 1, true, -Math.PI * 0.55, Math.PI * 1.1)
  );
  lampHoodGeo.rotateX(Math.PI / 2);

  const lampSpecs: [number, THREE.MeshStandardMaterial][] = [
    [-3.45, startLampRedMat],
    [0, startLampYellowMat],
    [3.45, startLampGreenMat],
  ];
  for (const [lx, mat] of lampSpecs) {
    const lens = new THREE.Mesh(lampLensGeo, mat);
    lens.position.set(lx, 0, 0);
    startGantryGroup.add(lens);

    // Visor hoods on both sides (-Z facing start grid, +Z facing forward)
    for (const zDir of [-1, 1]) {
      const hood = new THREE.Mesh(lampHoodGeo, gantryVisorMat);
      hood.position.set(lx, 0.05, zDir * 0.95);
      startGantryGroup.add(hood);
    }
  }
  startGateGroup.add(startGantryGroup);

  const setStartLightState = (state: StartLightState) => {
    const redOn = state === 'red';
    const yellowOn = state === 'yellow';
    const greenOn = state === 'green';

    startLampRedMat.color.set(redOn ? '#ff4d4d' : '#450a0a');
    startLampRedMat.emissiveIntensity = redOn ? 2.8 : 0.08;

    startLampYellowMat.color.set(yellowOn ? '#fde047' : '#422006');
    startLampYellowMat.emissiveIntensity = yellowOn ? 2.8 : 0.08;

    startLampGreenMat.color.set(greenOn ? '#4ade80' : '#052e16');
    startLampGreenMat.emissiveIntensity = greenOn ? 3.0 : 0.08;
  };

  // 7B. Waterside Spectator Grandstands (Photo-Matched Stadium Canopy, Vertical Rear Fence & Packed Animated Cheering Crowd)
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#a8b2bd', roughness: 0.36, metalness: 0.68 })
  );
  const tanColumnMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#9c8d72', roughness: 0.46, metalness: 0.28 })
  );
  const tanBeamMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#8a7b62', roughness: 0.50, metalness: 0.26 })
  );
  const canopyRoofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#dfd9cc', roughness: 0.48, metalness: 0.16 })
  );
  const seatCreamMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#ddd6c2', roughness: 0.56, metalness: 0.06 })
  );
  const seatBackMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#cbc3ad', roughness: 0.60, metalness: 0.05 })
  );
  const umbrellaDarkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#3b1d20', roughness: 0.65, metalness: 0.05, side: THREE.DoubleSide })
  );
  const umbrellaCharcoalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#242933', roughness: 0.65, metalness: 0.05, side: THREE.DoubleSide })
  );
  const umbrellaCreamMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#e3ded2', roughness: 0.62, metalness: 0.04, side: THREE.DoubleSide })
  );
  const tribunBannerTex = trackTex(
    createBannerTexture(
      'TRIBUN PENONTON',
      'BENDUNG LOGUNG RACE · KUDUS',
      '#1e293b',
      '#0f172a',
      '#fb923c'
    )
  );
  const tribunBannerMat = trackMat(
    new THREE.MeshStandardMaterial({ map: tribunBannerTex, roughness: 0.38, metalness: 0.08 })
  );

  interface CrowdEntry {
    x: number;
    y: number;
    z: number;
    row: number;
    seatFrac: number;
    phase: number;
    cheerSpeed: number;
    shirtHex: string;
    skinHex: string;
    capHex: string;
    facingDir: 1 | -1;
    facingYaw: number;
    hasSticks: boolean;
    stickIdx: number;
    leftStickHex: string;
    rightStickHex: string;
    waveBias: number;
  }
  interface GrandstandCrowdBundle {
    crowdList: CrowdEntry[];
    torsoInst: THREE.InstancedMesh;
    headInst: THREE.InstancedMesh;
    capInst: THREE.InstancedMesh;
    leftArmInst: THREE.InstancedMesh;
    rightArmInst: THREE.InstancedMesh;
    leftStickInst: THREE.InstancedMesh;
    rightStickInst: THREE.InstancedMesh;
  }
  interface GrandstandRecord {
    group: THREE.Group;
    depthX: number;
    lengthZ: number;
    height: number;
    preferredSampleIdx: number;
    worldX: number;
    worldZ: number;
    worldYaw: number;
    sightlineX: number;
    sightlineZ: number;
    crowdBundle: GrandstandCrowdBundle;
  }

  const grandstandsGroup = new THREE.Group();
  grandstandsGroup.name = 'Tribun_Penonton_Complex';
  const grandstandRecords: GrandstandRecord[] = [];
  const allCrowdInsts: THREE.InstancedMesh[] = [];
  const umbrellaNodes: { mesh: THREE.Object3D; baseY: number; phase: number }[] = [];

  // Shared instanced crowd geometries & PBR materials (used across both grandstands)
  const crowdTorsoGeo = trackGeo(new THREE.CylinderGeometry(0.21, 0.26, 0.66, 7));
  const crowdHeadGeo = trackGeo(new THREE.SphereGeometry(0.165, 8, 7));
  const crowdCapGeo = trackGeo(new THREE.SphereGeometry(0.175, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const crowdArmGeo = trackGeo(new THREE.CylinderGeometry(0.062, 0.052, 0.52, 6));
  crowdArmGeo.translate(0, 0.24, 0); // Pivot cleanly at shoulder joint!
  const crowdStickGeo = trackGeo(new THREE.CylinderGeometry(0.058, 0.045, 0.66, 7));
  crowdStickGeo.translate(0, 0.33, 0); // Pivot cleanly at hand grip!

  const crowdMat = trackMat(new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.04 }));
  const crowdStickMat = trackMat(new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.06 }));

  // Weighted outfit palette matching the reference grandstand crowd (predominantly crisp white team shirts + red/orange/dark accents)
  const shirtPalette = [
    '#eef2f7',
    '#e4eaf2',
    '#f2f5f9',
    '#e9eef5',
    '#dce3ec',
    '#edf1f7',
    '#e6ebf3',
    '#f0f3f8',
    '#c8242b',
    '#b91c1c',
    '#ea6418',
    '#f07a22',
    '#1e293b',
    '#273244',
    '#e2b026',
    '#2456b8',
  ];
  const skinPalette = ['#e2b394', '#d19873', '#bf835c', '#ebc0a4'];
  const capPalette = ['#18181b', '#231b16', '#1c1917', '#eef2f7', '#c8242b', '#e5b324', '#1e3a8a'];
  const crowdRand = seededRandom(88421);
  const cCol = new THREE.Color();

  const buildGrandstand = (
    name: string,
    preferredSampleIdx: number,
    lengthZ: number,
    rows: number
  ) => {
    const stand = new THREE.Group();
    stand.name = name;

    const rowDepth = 1.24;
    const stepH = 0.66;
    const depthX = rows * rowDepth + 2.6;
    const standCrowd: CrowdEntry[] = [];

    // Waterside foundation concrete platform & deep pilings reaching cleanly into slope or lakebed
    const deckGeo = trackGeo(new THREE.BoxGeometry(depthX + 1.8, 0.9, lengthZ + 2.2));
    const deck = new THREE.Mesh(deckGeo, concreteMat);
    deck.position.set(0, 0.95, 0);
    stand.add(deck);

    const pilingGeo = trackGeo(new THREE.CylinderGeometry(0.38, 0.44, 12.0, 8));
    for (let pz = -lengthZ * 0.45; pz <= lengthZ * 0.46; pz += lengthZ * 0.225) {
      for (const px of [-depthX * 0.42, 0, depthX * 0.42]) {
        const piling = new THREE.Mesh(pilingGeo, darkConcreteMat);
        piling.position.set(px, -4.9, pz);
        stand.add(piling);
      }
    }

    // Steep tiered stadium seating with cream/beige bucket seats & backrests (matching reference photo)
    for (let r = 0; r < rows; r++) {
      const stepY = 1.4 + r * stepH;
      const stepX = depthX * 0.42 - r * rowDepth;

      const tierGeo = trackGeo(new THREE.BoxGeometry(rowDepth, stepH + r * stepH, lengthZ));
      const tier = new THREE.Mesh(tierGeo, concreteMat);
      tier.position.set(stepX, 1.4 + (stepH + r * stepH) * 0.5, 0);
      stand.add(tier);

      const seatPanGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.14, lengthZ - 0.4));
      const seatPan = new THREE.Mesh(seatPanGeo, seatCreamMat);
      seatPan.position.set(stepX + 0.16, stepY + 0.46, 0);
      stand.add(seatPan);

      const seatBackGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.44, lengthZ - 0.4));
      const seatBack = new THREE.Mesh(seatBackGeo, seatBackMat);
      seatBack.position.set(stepX - 0.10, stepY + 0.68, 0);
      stand.add(seatBack);

      // Densely packed cheering spectators along each stadium row (stored in stand-local space!)
      const seatSpacing = 1.02;
      const seatCount = Math.floor((lengthZ - 1.0) / seatSpacing);
      for (let s = 0; s < seatCount; s++) {
        if (crowdRand() < 0.08) continue; // dense packed crowd like the photo
        const seatFrac = s / Math.max(1, seatCount - 1);
        const sz = -lengthZ * 0.47 + seatFrac * (lengthZ * 0.94) + (crowdRand() - 0.5) * 0.12;
        const sx = stepX + 0.18 + (crowdRand() - 0.5) * 0.10;
        const sy = stepY + 0.56;

        const hasSticks = crowdRand() < 0.64;
        const stickStyle = crowdRand();
        const leftStickHex = stickStyle < 0.52 ? '#ff6a14' : stickStyle < 0.82 ? '#f4f7fb' : '#ff7b24';
        const rightStickHex = stickStyle < 0.52 ? '#f4f7fb' : stickStyle < 0.82 ? '#ff6a14' : '#ff6a14';

        standCrowd.push({
          x: sx,
          y: sy,
          z: sz,
          row: r,
          seatFrac,
          phase: crowdRand() * Math.PI * 2,
          cheerSpeed: 4.4 + crowdRand() * 2.6,
          shirtHex: shirtPalette[Math.floor(crowdRand() * shirtPalette.length)],
          skinHex: skinPalette[Math.floor(crowdRand() * skinPalette.length)],
          capHex: capPalette[Math.floor(crowdRand() * capPalette.length)],
          facingDir: 1,
          facingYaw: Math.PI * 0.5,
          hasSticks,
          stickIdx: -1,
          leftStickHex,
          rightStickHex,
          waveBias: 0.75 + crowdRand() * 0.55,
        });
      }
    }

    // Spectator Umbrellas in lower 2 rows (matching the dark & light umbrellas in the foreground of the photo)
    const umbCanopyGeo = trackGeo(new THREE.ConeGeometry(1.12, 0.44, 10, 1, true));
    const umbPoleGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 1.35, 5));
    const umbMats = [umbrellaDarkMat, umbrellaCharcoalMat, umbrellaCreamMat];
    const umbOffsets = [-0.36, 0.14, 0.40];
    umbOffsets.forEach((zFrac, uIdx) => {
      const rIdx = uIdx % 2;
      const stepY = 1.4 + rIdx * stepH;
      const stepX = depthX * 0.42 - rIdx * rowDepth + 0.36;
      const umbGroup = new THREE.Group();
      const umbCanopy = new THREE.Mesh(umbCanopyGeo, umbMats[uIdx % umbMats.length]);
      umbCanopy.position.y = 0.65;
      umbCanopy.rotation.z = -0.14;
      const umbPole = new THREE.Mesh(umbPoleGeo, steelMat);
      umbGroup.add(umbCanopy, umbPole);
      const baseY = stepY + 1.48;
      umbGroup.position.set(stepX, baseY, zFrac * lengthZ);
      stand.add(umbGroup);
      umbrellaNodes.push({ mesh: umbGroup, baseY, phase: uIdx * 2.1 + preferredSampleIdx * 0.7 });
    });

    // Open Galvanized Silver Vertical-Bar Rear Safety Fence behind the top row (exact photo match!)
    const topStepY = 1.4 + rows * stepH;
    const backFenceX = -depthX * 0.46;
    const fenceH = 2.05;
    const topRailGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.10, lengthZ + 0.4));
    const backTopRail = new THREE.Mesh(topRailGeo, steelMat);
    backTopRail.position.set(backFenceX, topStepY + fenceH, 0);
    stand.add(backTopRail);

    const backMidRail = new THREE.Mesh(topRailGeo, steelMat);
    backMidRail.position.set(backFenceX, topStepY + 0.25, 0);
    stand.add(backMidRail);

    const picketGeo = trackGeo(new THREE.CylinderGeometry(0.035, 0.035, fenceH, 5));
    const picketCount = Math.floor(lengthZ / 0.58);
    for (let p = 0; p <= picketCount; p++) {
      const pz = -lengthZ * 0.49 + (p / picketCount) * (lengthZ * 0.98);
      const picket = new THREE.Mesh(picketGeo, steelMat);
      picket.position.set(backFenceX, topStepY + fenceH * 0.5, pz);
      stand.add(picket);
    }

    // Front safety guardrail facing the racing boats
    const frontRailGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.12, lengthZ + 0.4));
    const frontRail = new THREE.Mesh(frontRailGeo, steelMat);
    frontRail.position.set(depthX * 0.5 + 0.35, 2.35, 0);
    stand.add(frontRail);

    const railPostGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 1.15, 6));
    for (let pz = -lengthZ * 0.48; pz <= lengthZ * 0.49; pz += 3.2) {
      const rp = new THREE.Mesh(railPostGeo, steelMat);
      rp.position.set(depthX * 0.5 + 0.35, 1.82, pz);
      stand.add(rp);
    }

    // Warm Tan / Champagne-Beige Tubular Steel Canopy Columns + Diagonal Cross-Braces (exact photo match!)
    const roofY = topStepY + fenceH + 2.35;
    const colH = roofY - 1.35;
    const frontColGeo = trackGeo(new THREE.CylinderGeometry(0.20, 0.22, colH, 10));
    const collarGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.24, 10));
    const braceGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 2.55, 7));

    const pillarZPositions = [-lengthZ * 0.44, -lengthZ * 0.15, lengthZ * 0.15, lengthZ * 0.44];
    for (const pz of pillarZPositions) {
      // Rear tan steel support column
      const backCol = new THREE.Mesh(frontColGeo, tanColumnMat);
      backCol.position.set(-depthX * 0.42, 1.35 + colH * 0.5, pz);
      stand.add(backCol);

      // Front/mid tan tubular canopy column standing cleanly in front of upper rows (just like photo)
      const frontCol = new THREE.Mesh(frontColGeo, tanColumnMat);
      frontCol.position.set(depthX * 0.38, 1.35 + colH * 0.5, pz);
      stand.add(frontCol);

      // Decorative steel collar capitals & diagonal canopy braces at the top of each column
      for (const cx of [-depthX * 0.42, depthX * 0.38]) {
        const collar = new THREE.Mesh(collarGeo, tanBeamMat);
        collar.position.set(cx, roofY - 0.55, pz);
        stand.add(collar);

        for (const dirZ of [-1, 1]) {
          if ((pz < -lengthZ * 0.4 && dirZ === -1) || (pz > lengthZ * 0.4 && dirZ === 1)) continue;
          const brace = new THREE.Mesh(braceGeo, tanBeamMat);
          brace.position.set(cx, roofY - 1.05, pz + dirZ * 0.92);
          brace.rotation.x = dirZ * 0.78;
          stand.add(brace);
        }
      }

      // Overhead transverse tan girder beam connecting front & rear columns
      const crossBeamGeo = trackGeo(new THREE.BoxGeometry(depthX + 2.4, 0.36, 0.30));
      const crossBeam = new THREE.Mesh(crossBeamGeo, tanBeamMat);
      crossBeam.position.set(0.15, roofY - 0.12, pz);
      stand.add(crossBeam);
    }

    // Longitudinal tan steel canopy fascia beams
    const longBeamGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.42, lengthZ + 1.8));
    for (const bx of [-depthX * 0.44, depthX * 0.48 + 0.65]) {
      const lb = new THREE.Mesh(longBeamGeo, tanBeamMat);
      lb.position.set(bx, roofY + 0.08, 0);
      stand.add(lb);
    }

    // Open-air flat/gently pitched stadium shade canopy roof
    const roofGeo = trackGeo(new THREE.BoxGeometry(depthX + 2.9, 0.34, lengthZ + 2.0));
    const roof = new THREE.Mesh(roofGeo, canopyRoofMat);
    roof.position.set(0.25, roofY + 0.32, 0);
    roof.rotation.z = -0.05;
    stand.add(roof);

    // Clean compact grandstand header fascia facing the water & race start
    const bannerGeo = trackGeo(new THREE.BoxGeometry(0.24, 1.35, lengthZ + 1.0));
    const banner = new THREE.Mesh(bannerGeo, tribunBannerMat);
    banner.position.set(depthX * 0.48 + 1.35, roofY + 0.45, 0);
    stand.add(banner);

    // Build stand-local InstancedMesh cheering spectators (parented directly to stand with frustumCulled = false!)
    let stickTotal = 0;
    for (let i = 0; i < standCrowd.length; i++) {
      if (standCrowd[i].hasSticks) {
        standCrowd[i].stickIdx = stickTotal++;
      }
    }
    const crowdCount = Math.max(1, standCrowd.length);
    const stickCount = Math.max(1, stickTotal);

    const torsoInst = new THREE.InstancedMesh(crowdTorsoGeo, crowdMat, crowdCount);
    const headInst = new THREE.InstancedMesh(crowdHeadGeo, crowdMat, crowdCount);
    const capInst = new THREE.InstancedMesh(crowdCapGeo, crowdMat, crowdCount);
    const leftArmInst = new THREE.InstancedMesh(crowdArmGeo, crowdMat, crowdCount);
    const rightArmInst = new THREE.InstancedMesh(crowdArmGeo, crowdMat, crowdCount);
    const leftStickInst = new THREE.InstancedMesh(crowdStickGeo, crowdStickMat, stickCount);
    const rightStickInst = new THREE.InstancedMesh(crowdStickGeo, crowdStickMat, stickCount);

    standCrowd.forEach((p, idx) => {
      const dir = p.facingDir;

      dummy.position.set(p.x, p.y + 0.34, p.z);
      dummy.rotation.set(0, p.facingYaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      torsoInst.setMatrixAt(idx, dummy.matrix);
      cCol.set(p.shirtHex);
      torsoInst.setColorAt(idx, cCol);

      dummy.position.set(p.x, p.y + 0.80, p.z);
      dummy.updateMatrix();
      headInst.setMatrixAt(idx, dummy.matrix);
      cCol.set(p.skinHex);
      headInst.setColorAt(idx, cCol);

      dummy.position.set(p.x, p.y + 0.83, p.z);
      dummy.updateMatrix();
      capInst.setMatrixAt(idx, dummy.matrix);
      cCol.set(p.capHex);
      capInst.setColorAt(idx, cCol);

      dummy.position.set(p.x + dir * 0.04, p.y + 0.56, p.z - dir * 0.24);
      dummy.rotation.set(-0.26 * dir, 0, -0.18 * dir);
      dummy.updateMatrix();
      leftArmInst.setMatrixAt(idx, dummy.matrix);
      cCol.set(p.shirtHex);
      leftArmInst.setColorAt(idx, cCol);

      dummy.position.set(p.x + dir * 0.04, p.y + 0.56, p.z + dir * 0.24);
      dummy.rotation.set(0.26 * dir, 0, -0.18 * dir);
      dummy.updateMatrix();
      rightArmInst.setMatrixAt(idx, dummy.matrix);
      cCol.set(p.shirtHex);
      rightArmInst.setColorAt(idx, cCol);

      if (p.hasSticks && p.stickIdx >= 0) {
        dummy.position.set(p.x + dir * 0.12, p.y + 1.02, p.z - dir * 0.36);
        dummy.rotation.set(-0.18 * dir, 0, -0.14 * dir);
        dummy.updateMatrix();
        leftStickInst.setMatrixAt(p.stickIdx, dummy.matrix);
        cCol.set(p.leftStickHex);
        leftStickInst.setColorAt(p.stickIdx, cCol);

        dummy.position.set(p.x + dir * 0.12, p.y + 1.02, p.z + dir * 0.36);
        dummy.rotation.set(0.18 * dir, 0, -0.14 * dir);
        dummy.updateMatrix();
        rightStickInst.setMatrixAt(p.stickIdx, dummy.matrix);
        cCol.set(p.rightStickHex);
        rightStickInst.setColorAt(p.stickIdx, cCol);
      }
    });

    const standInsts = [
      torsoInst,
      headInst,
      capInst,
      leftArmInst,
      rightArmInst,
      leftStickInst,
      rightStickInst,
    ];
    for (const inst of standInsts) {
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.frustumCulled = false; // Never let dynamic cheering crowd pop out when Start Arch leaves frustum
      stand.add(inst);
      allCrowdInsts.push(inst);
    }

    grandstandsGroup.add(stand);
    grandstandRecords.push({
      group: stand,
      depthX,
      lengthZ,
      height: roofY + 1.2,
      preferredSampleIdx,
      worldX: 0,
      worldZ: 0,
      worldYaw: 0,
      sightlineX: 0,
      sightlineZ: 0,
      crowdBundle: {
        crowdList: standCrowd,
        torsoInst,
        headInst,
        capInst,
        leftArmInst,
        rightArmInst,
        leftStickInst,
        rightStickInst,
      },
    });
  };

  // Build both Photo-Matched Spectator Grandstands (Utama + VIP) along the Start Straight outer shoreline
  buildGrandstand('Tribun_Penonton_Utama', 8, 30, 6);
  buildGrandstand('Tribun_Penonton_VIP', 11, 27, 5);

  // Dynamically seat both grandstands cleanly above the outer shoreline on ANY track (#1..#100)
  // so they are always unobstructed in camera view, never buried underground, and never block racing lanes.
  const updateGrandstandsForTrack = () => {
    const sProbe = samples[7 % SAMPLE_COUNT];
    const probeNegH = groundHeightAt(
      sProbe.pos.x - sProbe.right.x * (sProbe.halfWidth + 24),
      sProbe.pos.z - sProbe.right.z * (sProbe.halfWidth + 24)
    );
    const probePosH = groundHeightAt(
      sProbe.pos.x + sProbe.right.x * (sProbe.halfWidth + 24),
      sProbe.pos.z + sProbe.right.z * (sProbe.halfWidth + 24)
    );
    const shoreSign: 1 | -1 = probeNegH >= probePosH ? -1 : 1;

    let prevPlacedX: number | null = null;
    let prevPlacedZ: number | null = null;

    for (const rec of grandstandRecords) {
      let sIdx = rec.preferredSampleIdx % SAMPLE_COUNT;
      // Ensure the second grandstand stays cleanly spaced (>= 38m center-to-center) from the first even on compact tracks
      if (prevPlacedX !== null && prevPlacedZ !== null) {
        for (let step = 0; step < 12; step++) {
          const candIdx = (rec.preferredSampleIdx + step) % SAMPLE_COUNT;
          const candS = samples[candIdx];
          const candOff = candS.halfWidth + 11.5;
          const cx = candS.pos.x + candS.right.x * (shoreSign * candOff);
          const cz = candS.pos.z + candS.right.z * (shoreSign * candOff);
          if (Math.hypot(cx - prevPlacedX, cz - prevPlacedZ) >= 38) {
            sIdx = candIdx;
            break;
          }
        }
      }

      const s = samples[sIdx];
      const trackYaw = Math.atan2(s.tangent.x, s.tangent.z);
      // Place cleanly outside boundary buoys (halfWidth + 11.5m), hugging the waterside shoreline for clear sightlines
      let lateralOffset = s.halfWidth + 11.5;
      for (let off = s.halfWidth + 11.5; off <= s.halfWidth + 15.5; off += 1.5) {
        const tx = s.pos.x + s.right.x * (shoreSign * off);
        const tz = s.pos.z + s.right.z * (shoreSign * off);
        if (groundHeightAt(tx, tz) >= -0.6) {
          lateralOffset = off;
          break;
        }
      }

      const wx = s.pos.x + s.right.x * (shoreSign * lateralOffset);
      const wz = s.pos.z + s.right.z * (shoreSign * lateralOffset);
      // Stand local +X faces directly toward the racing water (+s.right when on -s.right shore, -s.right when on +s.right shore)
      const standRotY = shoreSign === -1 ? trackYaw : trackYaw + Math.PI;
      const cosR = Math.cos(standRotY);
      const sinR = Math.sin(standRotY);

      // Sample maximum terrain height across the full 3x3 grandstand footprint so NO row or corner is ever buried underground
      let maxFootprintH = -10;
      for (const dx of [-rec.depthX * 0.54, 0, rec.depthX * 0.54]) {
        for (const dz of [-rec.lengthZ * 0.52, 0, rec.lengthZ * 0.52]) {
          const gx = wx + dx * cosR + dz * sinR;
          const gz = wz - dx * sinR + dz * cosR;
          const gh = groundHeightAt(gx, gz);
          if (gh > maxFootprintH) maxFootprintH = gh;
        }
      }
      const standBaseY = Math.max(0.55, maxFootprintH - 0.15);

      rec.group.position.set(wx, standBaseY, wz);
      rec.group.rotation.y = standRotY;
      rec.worldX = wx;
      rec.worldZ = wz;
      rec.worldYaw = standRotY;
      rec.sightlineX = (wx + s.pos.x) * 0.5;
      rec.sightlineZ = (wz + s.pos.z) * 0.5;

      prevPlacedX = wx;
      prevPlacedZ = wz;
    }
  };

  updateGrandstandsForTrack();

  applyShadowFlags(startGateGroup, realShadowsActive, realShadowsActive);
  applyShadowFlags(grandstandsGroup, realShadowsActive, realShadowsActive);
  // Keep 340+ animated multi-part crowd instances out of the shadow map pass for silky 60 FPS
  for (const inst of allCrowdInsts) {
    inst.castShadow = false;
  }
  group.add(startGateGroup);
  group.add(grandstandsGroup);

  // 8-10. Dynamic Per-Track Course (Checkpoints + Merah Putih Flags, Boost Pads, 6-Type Water Obstacles, Yellow Boundary Buoys & Orange Ropes)
  const dynamicTrackGroup = new THREE.Group();
  dynamicTrackGroup.name = 'Dynamic_Track_Course';
  group.add(dynamicTrackGroup);

  const checkpoints: CheckpointData[] = [];
  const boostPads: BoostPadData[] = [];
  const floatingLogs: FloatingLogObstacle[] = [];
  const redWhiteFlags: { mesh: THREE.Mesh; baseYaw: number; phase: number }[] = [];

  const cpPylonGeo = trackGeo(new THREE.ConeGeometry(1.45, 7.2, 10));
  const cpFloatGeo = trackGeo(new THREE.CylinderGeometry(2.0, 2.2, 1.0, 12));
  const cpOrangeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f97316',
      roughness: 0.35,
      metalness: 0.1,
      emissive: '#7c2d12',
      emissiveIntensity: 0.22,
    })
  );

  // Procedural Indonesian Red-and-White ("Bendera Merah Putih") flag cloth texture
  const merahPutihTex = trackTex(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 160;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(0, 0, 256, 80);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 80, 256, 80);
      for (let x = 0; x < 256; x += 4) {
        const fold = Math.sin((x / 256) * Math.PI * 5) * 0.08;
        ctx.fillStyle =
          fold > 0
            ? `rgba(255,255,255,${fold.toFixed(3)})`
            : `rgba(15,23,42,${(-fold * 1.15).toFixed(3)})`;
        ctx.fillRect(x, 0, 4, 160);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.min(8, maxAnisotropy);
      return tex;
    })()
  );
  const merahPutihMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: merahPutihTex,
      roughness: 0.45,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })
  );
  const flagPoleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.28,
      metalness: 0.72,
    })
  );
  const mainPoleGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.085, 3.6, 8));
  const sidePoleGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.06, 3.1, 8));
  const poleFinialGeo = trackGeo(new THREE.SphereGeometry(0.14, 8, 6));

  const buildFlagGeo = (width: number, height: number) => {
    const geo = trackGeo(new THREE.PlaneGeometry(width, height, 8, 1));
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i) + width * 0.5;
      const frac = lx / width;
      const waveZ = Math.sin(frac * Math.PI * 2.1) * (0.14 * frac);
      pos.setXYZ(i, lx, pos.getY(i), waveZ);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const mainFlagGeo = buildFlagGeo(2.85, 1.75);
  const sideFlagGeo = buildFlagGeo(1.85, 1.15);

  // Animated Floating Active-Checkpoint Beacon (guides player smoothly to next gate)
  const activeBeacon = new THREE.Group();
  activeBeacon.name = 'Active_Checkpoint_Beacon';
  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: '#f59e0b',
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.3,
    })
  );
  const chevronGeo = trackGeo(new THREE.OctahedronGeometry(2.4, 0));
  const chevronMesh = new THREE.Mesh(chevronGeo, beaconMat);
  chevronMesh.scale.set(1.2, 1.8, 0.55);
  activeBeacon.add(chevronMesh);
  group.add(activeBeacon);

  // Shared Floating 3D Nitro Star Pickup geometries & materials (replaces half-circle water rings)
  const buildStarGeo = (outerR: number, innerR: number, depth: number, bevel: number) => {
    const shape = new THREE.Shape();
    const spikes = 5;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (i * Math.PI) / spikes + Math.PI / 2;
      const x = Math.cos(angle) * r;
      const y = Math.sin(angle) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel * 0.85,
      bevelSegments: 2,
    });
    geo.center();
    return trackGeo(geo);
  };
  const nitroStarGeo = buildStarGeo(1.75, 0.78, 0.36, 0.14);
  const nitroStarCoreGeo = buildStarGeo(0.88, 0.42, 0.56, 0.06);
  const nitroStarGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: '#f59e0b',
      emissiveIntensity: 0.95,
      roughness: 0.18,
      metalness: 0.65,
    })
  );
  const boostCyanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#06b6d4',
      emissiveIntensity: 1.15,
      roughness: 0.18,
      metalness: 0.45,
    })
  );

  // Shared 6-Type Water Obstacle Textures, Materials & Unit Geometries
  const logBarkTex = trackTex(
    (() => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#6b4226';
      ctx.fillRect(0, 0, 256, 256);
      const lRand = seededRandom(44219);
      for (let i = 0; i < 72; i++) {
        const y = lRand() * 256;
        const h = 2 + lRand() * 7;
        ctx.fillStyle =
          lRand() > 0.45
            ? `rgba(54, 29, 14, ${(0.28 + lRand() * 0.35).toFixed(2)})`
            : `rgba(148, 102, 62, ${(0.22 + lRand() * 0.3).toFixed(2)})`;
        ctx.fillRect(0, y, 256, h);
      }
      for (let k = 0; k < 6; k++) {
        ctx.beginPath();
        ctx.ellipse(30 + lRand() * 196, 20 + lRand() * 216, 12 + lRand() * 10, 5 + lRand() * 4, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(42, 22, 10, 0.55)';
        ctx.fill();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = Math.min(8, maxAnisotropy);
      tex.needsUpdate = true;
      return tex;
    })()
  );

  const logEndTex = trackTex(
    (() => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#d4a373';
      ctx.fillRect(0, 0, 128, 128);
      for (let r = 56; r >= 8; r -= 7) {
        ctx.beginPath();
        ctx.arc(64, 64, r, 0, Math.PI * 2);
        ctx.strokeStyle = r % 14 === 0 ? '#7c4d2b' : '#b07d4f';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    })()
  );

  const logBarkMat = trackMat(
    new THREE.MeshStandardMaterial({ map: logBarkTex, roughness: 0.86, metalness: 0.04 })
  );
  const logEndMat = trackMat(
    new THREE.MeshStandardMaterial({ map: logEndTex, roughness: 0.8, metalness: 0.04 })
  );
  const logFoamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#e0f7ff',
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    })
  );
  const logBandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f97316',
      emissive: '#9a3412',
      emissiveIntensity: 0.34,
      roughness: 0.38,
    })
  );
  const bambooMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#a3a83b', roughness: 0.62, metalness: 0.05 })
  );
  const bambooNodeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#6b7024', roughness: 0.72, metalness: 0.04 })
  );
  const drumRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.36, metalness: 0.32 })
  );
  const drumYellowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#facc15',
      roughness: 0.34,
      metalness: 0.25,
      emissive: '#854d0e',
      emissiveIntensity: 0.2,
    })
  );
  const drumBlueMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.34, metalness: 0.22 })
  );
  const rockPhotoPbr = createVolcanicRockPhotoPbr(
    USER_ROCK_PHOTO_URL,
    isSoftwareGl,
    maxAnisotropy,
    2,
    2
  );
  trackTex(rockPhotoPbr.map);
  trackTex(rockPhotoPbr.normalMap);
  trackTex(rockPhotoPbr.roughnessMap);

  const reefRockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d8dde4',
      map: rockPhotoPbr.map,
      normalMap: rockPhotoPbr.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: rockPhotoPbr.roughnessMap,
      roughness: 0.80,
      metalness: 0.08,
    })
  );
  const reefMossMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#4d6b3c', roughness: 0.88, metalness: 0.03 })
  );
  const netDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.92,
      metalness: 0.04,
      transparent: true,
      opacity: 0.86,
    })
  );
  const towerBeaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: '#f59e0b',
      emissiveIntensity: 1.25,
      roughness: 0.2,
      metalness: 0.2,
    })
  );
  const steelTowerMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.38, metalness: 0.68 })
  );

  // Unit reusable obstacle geometries (scaled cleanly per obstacle instance)
  const unitHorizCylGeo = trackGeo(new THREE.CylinderGeometry(1, 1, 1, 12));
  unitHorizCylGeo.rotateZ(Math.PI / 2);
  const unitFoamRingGeo = trackGeo(new THREE.RingGeometry(0.55, 0.92, 20));
  unitFoamRingGeo.rotateX(-Math.PI / 2);
  const logStubGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.22, 0.95, 6));
  const logBandGeo = trackGeo(new THREE.CylinderGeometry(1.05, 1.05, 0.26, 10));
  logBandGeo.rotateZ(Math.PI / 2);
  const obsFlagGeo = trackGeo(new THREE.ConeGeometry(0.42, 0.92, 3));
  obsFlagGeo.rotateZ(-Math.PI / 2);
  const obsDodecaGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 1));
  const obsBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const obsCylGeo = trackGeo(new THREE.CylinderGeometry(1, 1, 1, 10));
  const obsOctGeo = trackGeo(new THREE.CylinderGeometry(1.0, 1.15, 0.9, 8));
  const obsBeaconGeo = trackGeo(new THREE.SphereGeometry(0.45, 10, 8));

  // Shared Boundary Buoy, Rope & Pennant materials/geometries
  const buoyGeo = trackGeo(new THREE.ConeGeometry(0.95, 2.05, 3));
  const yellowTriMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#facc15',
      roughness: 0.3,
      metalness: 0.08,
      emissive: '#a16207',
      emissiveIntensity: 0.24,
    })
  );
  const buoyBaseGeo = trackGeo(new THREE.CylinderGeometry(1.05, 1.15, 0.45, 8));
  const boundaryRopeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f97316',
      emissive: '#c2410c',
      emissiveIntensity: 0.3,
      roughness: 0.42,
      metalness: 0.05,
    })
  );
  const pennantGeo = trackGeo(new THREE.BufferGeometry());
  pennantGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, -0.52, 0, 0, 0.52, 0, -0.95, 0], 3)
  );
  pennantGeo.computeVertexNormals();
  const pennantMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: '#ca8a04',
      emissiveIntensity: 0.22,
      roughness: 0.42,
      side: THREE.DoubleSide,
    })
  );

  // Build any of the 6 distinct photorealistic 3D water obstacle assemblies
  const buildWaterObstacleMesh = (
    kind: WaterObstacleKind,
    length: number,
    radius: number,
    idx: number
  ): THREE.Group => {
    const grp = new THREE.Group();
    grp.name = `Rintangan_${kind}_${idx + 1}`;
    const castSh = !isSoftwareGl;

    if (kind === 'log') {
      const trunk = new THREE.Mesh(unitHorizCylGeo, [logBarkMat, logEndMat, logEndMat]);
      trunk.scale.set(length, radius, radius);
      trunk.position.y = 0.08;
      trunk.castShadow = castSh;
      trunk.receiveShadow = castSh;
      grp.add(trunk);

      const stub = new THREE.Mesh(logStubGeo, logBarkMat);
      stub.position.set(length * (idx % 2 === 0 ? 0.18 : -0.2), radius * 0.72, 0.14);
      stub.rotation.set(0.35, 0.4, idx % 2 === 0 ? -0.55 : 0.55);
      grp.add(stub);

      for (const endSign of [-1, 1]) {
        const band = new THREE.Mesh(logBandGeo, logBandMat);
        band.scale.set(1, radius, radius);
        band.position.set(endSign * (length * 0.36), 0.08, 0);
        grp.add(band);
      }

      const foam = new THREE.Mesh(unitFoamRingGeo, logFoamMat);
      foam.scale.set(length * 0.62, 1, radius * 2.15);
      foam.position.y = 0.04;
      grp.add(foam);
    } else if (kind === 'bamboo_raft') {
      // 5 lashed golden-green bamboo poles + 2 crossbars + warning red flag
      const poleCount = 5;
      const raftDepth = Math.max(2.1, radius * 2.2);
      for (let p = 0; p < poleCount; p++) {
        const zOff = ((p / (poleCount - 1)) - 0.5) * raftDepth;
        const pole = new THREE.Mesh(unitHorizCylGeo, bambooMat);
        pole.scale.set(length, 0.24, 0.24);
        pole.position.set(0, 0.14, zOff);
        pole.castShadow = castSh;
        grp.add(pole);
      }
      for (const cx of [-length * 0.32, length * 0.32]) {
        const cross = new THREE.Mesh(obsBoxGeo, bambooNodeMat);
        cross.scale.set(0.26, 0.24, raftDepth + 0.45);
        cross.position.set(cx, 0.34, 0);
        grp.add(cross);
      }
      const mast = new THREE.Mesh(obsCylGeo, bambooNodeMat);
      mast.scale.set(0.08, 2.5, 0.08);
      mast.position.set(0, 1.45, 0);
      grp.add(mast);

      const cautionFlag = new THREE.Mesh(obsFlagGeo, drumRedMat);
      cautionFlag.position.set(0.45, 2.35, 0);
      grp.add(cautionFlag);

      const foam = new THREE.Mesh(unitFoamRingGeo, logFoamMat);
      foam.scale.set(length * 0.64, 1, raftDepth * 0.72);
      foam.position.y = 0.04;
      grp.add(foam);
    } else if (kind === 'drum_barrier') {
      // 3 linked ribbed red & yellow safety barrels + steel safety frame
      const drumLen = length / 3.15;
      for (let d = -1; d <= 1; d++) {
        const drum = new THREE.Mesh(
          unitHorizCylGeo,
          d === 0 ? drumYellowMat : drumRedMat
        );
        drum.scale.set(drumLen * 0.94, radius * 0.88, radius * 0.88);
        drum.position.set(d * (drumLen * 1.04), 0.2, 0);
        drum.castShadow = castSh;
        grp.add(drum);

        for (const rib of [-0.26, 0.26]) {
          const band = new THREE.Mesh(logBandGeo, steelTowerMat);
          band.scale.set(0.65, radius * 0.91, radius * 0.91);
          band.position.set(d * (drumLen * 1.04) + rib * drumLen, 0.2, 0);
          grp.add(band);
        }
      }
      const rail = new THREE.Mesh(obsBoxGeo, logBandMat);
      rail.scale.set(length * 0.96, 0.16, 0.24);
      rail.position.set(0, radius * 0.96 + 0.18, 0);
      grp.add(rail);

      const foam = new THREE.Mesh(unitFoamRingGeo, logFoamMat);
      foam.scale.set(length * 0.62, 1, radius * 2.05);
      foam.position.y = 0.04;
      grp.add(foam);
    } else if (kind === 'rock_reef') {
      // Submerged & jutting dark Muria basalt rock reef cluster with mossy crown & surf ring
      const mainRock = new THREE.Mesh(obsDodecaGeo, reefRockMat);
      mainRock.scale.set(length * 0.42, 1.55 + (idx % 3) * 0.28, radius * 1.25);
      mainRock.position.set(0, 0.55, 0);
      mainRock.rotation.set(0.25, idx * 0.9, 0.18);
      mainRock.castShadow = castSh;
      mainRock.receiveShadow = castSh;
      grp.add(mainRock);

      const sideRockL = new THREE.Mesh(obsDodecaGeo, reefRockMat);
      sideRockL.scale.set(length * 0.26, 1.05, radius * 0.95);
      sideRockL.position.set(-length * 0.3, 0.25, 0.22);
      sideRockL.rotation.set(0.4, idx * 1.3, -0.2);
      grp.add(sideRockL);

      const sideRockR = new THREE.Mesh(obsDodecaGeo, reefRockMat);
      sideRockR.scale.set(length * 0.24, 0.9, radius * 0.88);
      sideRockR.position.set(length * 0.3, 0.18, -0.25);
      sideRockR.rotation.set(-0.3, idx * 0.7, 0.3);
      grp.add(sideRockR);

      const mossCap = new THREE.Mesh(obsDodecaGeo, reefMossMat);
      mossCap.scale.set(length * 0.28, 0.45, radius * 0.85);
      mossCap.position.set(0.08, 1.45 + (idx % 3) * 0.2, 0.06);
      grp.add(mossCap);

      const surf = new THREE.Mesh(unitFoamRingGeo, logFoamMat);
      surf.scale.set(length * 0.68, 1, radius * 2.0);
      surf.position.y = 0.06;
      grp.add(surf);
    } else if (kind === 'buoy_tower') {
      // Maritime navigation buoy tower: octagonal float + 3-leg steel tripod + glowing amber beacon
      const base = new THREE.Mesh(obsOctGeo, idx % 2 === 0 ? drumRedMat : drumYellowMat);
      base.scale.set(radius * 1.12, 1.05, radius * 1.12);
      base.position.y = 0.25;
      base.castShadow = castSh;
      grp.add(base);

      const collar = new THREE.Mesh(obsOctGeo, whitePaintMat);
      collar.scale.set(radius * 0.85, 0.4, radius * 0.85);
      collar.position.y = 0.82;
      grp.add(collar);

      for (let leg = 0; leg < 3; leg++) {
        const a = (leg / 3) * Math.PI * 2;
        const strut = new THREE.Mesh(obsCylGeo, steelTowerMat);
        strut.scale.set(0.08, 3.1, 0.08);
        strut.position.set(Math.cos(a) * radius * 0.42, 2.25, Math.sin(a) * radius * 0.42);
        strut.rotation.z = Math.cos(a) * 0.22;
        strut.rotation.x = -Math.sin(a) * 0.22;
        grp.add(strut);
      }

      const topRing = new THREE.Mesh(obsOctGeo, drumYellowMat);
      topRing.scale.set(0.62, 0.28, 0.62);
      topRing.position.y = 3.7;
      grp.add(topRing);

      const beacon = new THREE.Mesh(obsBeaconGeo, towerBeaconMat);
      beacon.position.y = 4.25;
      grp.add(beacon);

      const foam = new THREE.Mesh(unitFoamRingGeo, logFoamMat);
      foam.scale.set(radius * 1.85, 1, radius * 1.85);
      foam.position.y = 0.04;
      grp.add(foam);
    } else {
      // 'fishing_cage' — Traditional Waduk Logung Keramba Jaring Apung
      const w = length;
      const d = Math.max(3.2, radius * 2.1);
      const beamThick = 0.42;

      const frontBeam = new THREE.Mesh(obsBoxGeo, woodMat);
      frontBeam.scale.set(w, 0.24, beamThick);
      frontBeam.position.set(0, 0.42, d * 0.5);
      frontBeam.castShadow = castSh;
      grp.add(frontBeam);

      const backBeam = new THREE.Mesh(obsBoxGeo, woodMat);
      backBeam.scale.set(w, 0.24, beamThick);
      backBeam.position.set(0, 0.42, -d * 0.5);
      backBeam.castShadow = castSh;
      grp.add(backBeam);

      for (const sx of [-1, 1]) {
        const sideBeam = new THREE.Mesh(obsBoxGeo, woodMat);
        sideBeam.scale.set(beamThick, 0.24, d + beamThick);
        sideBeam.position.set(sx * (w * 0.5), 0.42, 0);
        grp.add(sideBeam);

        for (const sz of [-1, 1]) {
          // Bright blue plastic buoyancy barrels under each corner
          const barrel = new THREE.Mesh(unitHorizCylGeo, drumBlueMat);
          barrel.scale.set(1.05, 0.36, 0.36);
          barrel.position.set(sx * (w * 0.42), 0.14, sz * (d * 0.42));
          grp.add(barrel);

          // Corner bamboo/wood lantern post
          const post = new THREE.Mesh(obsCylGeo, bambooNodeMat);
          post.scale.set(0.07, 1.55, 0.07);
          post.position.set(sx * (w * 0.48), 1.15, sz * (d * 0.48));
          grp.add(post);
        }
      }

      // Dark suspended fish-net square inside the keramba
      const net = new THREE.Mesh(obsBoxGeo, netDarkMat);
      net.scale.set(w - 0.65, 0.16, d - 0.65);
      net.position.set(0, 0.12, 0);
      grp.add(net);

      // Single glowing safety lantern on front-right corner
      const lamp = new THREE.Mesh(obsBeaconGeo, towerBeaconMat);
      lamp.scale.setScalar(0.62);
      lamp.position.set(w * 0.48, 2.02, d * 0.48);
      grp.add(lamp);

      const foam = new THREE.Mesh(unitFoamRingGeo, logFoamMat);
      foam.scale.set(w * 0.72, 1, d * 0.72);
      foam.position.y = 0.04;
      grp.add(foam);
    }

    return grp;
  };

  const rebuildTrackCourse = (trackId: number) => {
    dynamicTrackGroup.clear();
    trackLocalGeos.forEach((g) => g.dispose());
    trackLocalGeos = [];

    checkpoints.length = 0;
    boostPads.length = 0;
    floatingLogs.length = 0;
    redWhiteFlags.length = 0;

    const bp = getTrackBlueprint(trackId);

    // 8. Checkpoints & Festive Merah Putih Flag Pylons
    const cpCount = bp.checkpointCount;
    for (let c = 0; c < cpCount; c++) {
      const sampleIdx = Math.floor((c / cpCount) * SAMPLE_COUNT) % SAMPLE_COUNT;
      const s = samples[sampleIdx];
      checkpoints.push({
        index: c,
        t: s.t,
        position: s.pos.clone(),
        tangent: s.tangent.clone(),
        right: s.right.clone(),
        halfWidth: s.halfWidth,
        isFinishLine: c === 0,
      });

      if (c > 0) {
        const gateG = new THREE.Group();
        gateG.position.copy(s.pos);
        gateG.rotation.y = Math.atan2(s.tangent.x, s.tangent.z);
        const gateOffset = s.halfWidth * 0.84;

        for (const side of [-1, 1]) {
          const base = new THREE.Mesh(cpFloatGeo, whitePaintMat);
          base.position.set(side * gateOffset, 0.3, 0);
          gateG.add(base);

          const pylon = new THREE.Mesh(cpPylonGeo, side === 1 ? cpOrangeMat : archBlueMat);
          pylon.position.set(side * gateOffset, 4.1, 0);
          gateG.add(pylon);

          if (side === -1) {
            const bx = side * gateOffset;
            const topPole = new THREE.Mesh(mainPoleGeo, flagPoleMat);
            topPole.position.set(bx, 8.95, 0);
            gateG.add(topPole);

            const topFinial = new THREE.Mesh(poleFinialGeo, goldMat);
            topFinial.position.set(bx, 10.8, 0);
            gateG.add(topFinial);

            const mainFlag = new THREE.Mesh(mainFlagGeo, merahPutihMat);
            mainFlag.name = `Bendera_Merah_Putih_Main_${c}`;
            mainFlag.position.set(bx, 9.85, 0);
            mainFlag.rotation.y = 0.25;
            gateG.add(mainFlag);
            redWhiteFlags.push({ mesh: mainFlag, baseYaw: 0.25, phase: c * 1.15 });

            for (const fSide of [-1, 1]) {
              const holder = new THREE.Group();
              holder.position.set(bx + fSide * 1.35, 0.78, fSide * 0.45);
              holder.rotation.z = -fSide * 0.34;
              holder.rotation.x = fSide * 0.14;

              const sPole = new THREE.Mesh(sidePoleGeo, flagPoleMat);
              sPole.position.set(0, 1.55, 0);
              holder.add(sPole);

              const sFinial = new THREE.Mesh(poleFinialGeo, goldMat);
              sFinial.scale.setScalar(0.75);
              sFinial.position.set(0, 3.14, 0);
              holder.add(sFinial);

              const sFlag = new THREE.Mesh(sideFlagGeo, merahPutihMat);
              sFlag.name = `Bendera_Merah_Putih_Side_${c}_${fSide > 0 ? 'R' : 'L'}`;
              sFlag.position.set(0, 2.52, 0);
              const sBaseYaw = fSide > 0 ? 0.35 : Math.PI - 0.35;
              sFlag.rotation.y = sBaseYaw;
              holder.add(sFlag);
              redWhiteFlags.push({
                mesh: sFlag,
                baseYaw: sBaseYaw,
                phase: c * 1.15 + (fSide > 0 ? 1.4 : 2.8),
              });
              gateG.add(holder);
            }
          }
        }
        dynamicTrackGroup.add(gateG);
      }
    }

    // 9. Floating 3D Spinning Nitro Star Pickups (ram to collect Nitro energy)
    const boostCount = Math.max(5, bp.boostPadCount + 1);
    for (let idx = 0; idx < boostCount; idx++) {
      const frac = 0.08 + ((idx + 0.5) / boostCount) * 0.84;
      const sIdx = Math.floor(frac * SAMPLE_COUNT) % SAMPLE_COUNT;
      const s = samples[sIdx];
      const lateralBias = (idx % 2 === 0 ? 1 : -1) * Math.min(5.2, s.halfWidth * 0.26);
      const pos = s.pos.clone().addScaledVector(s.right, lateralBias);
      pos.y = 0;

      const starGroup = new THREE.Group();
      starGroup.name = `Nitro_Star_Pickup_${idx}`;
      starGroup.position.set(pos.x, 2.25, pos.z);
      starGroup.rotation.y = idx * 0.85;

      const outerStar = new THREE.Mesh(nitroStarGeo, nitroStarGoldMat);
      starGroup.add(outerStar);

      const innerCore = new THREE.Mesh(nitroStarCoreGeo, boostCyanMat);
      starGroup.add(innerCore);

      dynamicTrackGroup.add(starGroup);
      boostPads.push({
        id: idx,
        position: pos,
        tangent: s.tangent.clone(),
        radius: 4.6,
        cooldown: 0,
        mesh: starGroup,
      });
    }

    // 9B. Varied 3D Water Obstacles (6 distinct types & formations per track!)
    const obstacleDimensions: Record<WaterObstacleKind, { length: number; radius: number }> = {
      log: { length: 5.8, radius: 0.56 },
      bamboo_raft: { length: 6.1, radius: 1.18 },
      drum_barrier: { length: 6.4, radius: 0.72 },
      rock_reef: { length: 5.2, radius: 1.42 },
      buoy_tower: { length: 2.6, radius: 1.32 },
      fishing_cage: { length: 6.2, radius: 1.78 },
    };

    bp.obstacles.forEach((obs, idx) => {
      const sIdx = Math.floor(obs.sampleFrac * SAMPLE_COUNT) % SAMPLE_COUNT;
      const s = samples[sIdx];
      const lateral = s.halfWidth * obs.lateralFrac;
      const pos = s.pos.clone().addScaledVector(s.right, lateral);
      pos.y = 0;

      const baseDim = obstacleDimensions[obs.kind];
      const obsLength = baseDim.length * obs.scale;
      const obsRadius = baseDim.radius * obs.scale;
      const baseYaw = Math.atan2(s.tangent.x, s.tangent.z) + obs.angleOff;
      const obsMesh = buildWaterObstacleMesh(obs.kind, obsLength, obsRadius, idx);
      obsMesh.position.copy(pos);
      obsMesh.rotation.y = baseYaw;
      dynamicTrackGroup.add(obsMesh);

      floatingLogs.push({
        id: idx,
        kind: obs.kind,
        stationary: obs.kind === 'rock_reef',
        position: pos,
        yaw: baseYaw,
        halfLength: obsLength * 0.5,
        radius: obsRadius,
        phase: idx * 1.17 + trackId * 0.37,
        mesh: obsMesh,
      });
    });

    // 10. Racing Boundary Line: Yellow Triangular Buoys + Continuous Orange Floating Ropes + Yellow Pennants
    const buoyStep = 4;
    const buoyCount = Math.floor(SAMPLE_COUNT / buoyStep) * 2;
    const buoyInst = new THREE.InstancedMesh(buoyGeo, yellowTriMat, buoyCount);
    buoyInst.name = 'Race_Channel_Yellow_Triangles';

    const buoyBaseInst = new THREE.InstancedMesh(buoyBaseGeo, whitePaintMat, buoyCount);
    buoyBaseInst.name = 'Race_Channel_Triangle_Bases';

    let bIdx = 0;
    const leftRopePts: THREE.Vector3[] = [];
    const rightRopePts: THREE.Vector3[] = [];

    for (let i = 0; i < SAMPLE_COUNT; i += buoyStep) {
      const s = samples[i];
      const dist = s.halfWidth * 0.96;
      const lx = s.pos.x - s.right.x * dist;
      const lz = s.pos.z - s.right.z * dist;
      const rx = s.pos.x + s.right.x * dist;
      const rz = s.pos.z + s.right.z * dist;

      leftRopePts.push(new THREE.Vector3(lx, 1.05, lz));
      rightRopePts.push(new THREE.Vector3(rx, 1.05, rz));

      for (const side of [-1, 1]) {
        if (bIdx >= buoyCount) break;
        const bx = side === -1 ? lx : rx;
        const bz = side === -1 ? lz : rz;
        const yaw = Math.atan2(s.tangent.x, s.tangent.z);

        dummy.position.set(bx, 1.15, bz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        buoyInst.setMatrixAt(bIdx, dummy.matrix);

        dummy.position.set(bx, 0.16, bz);
        dummy.updateMatrix();
        buoyBaseInst.setMatrixAt(bIdx, dummy.matrix);
        bIdx++;
      }
    }
    buoyInst.instanceMatrix.needsUpdate = true;
    buoyBaseInst.instanceMatrix.needsUpdate = true;
    dynamicTrackGroup.add(buoyInst, buoyBaseInst);

    const ropeSegs = isSoftwareGl ? 180 : 280;
    const leftRopeCurve = new THREE.CatmullRomCurve3(leftRopePts, true, 'centripetal');
    const rightRopeCurve = new THREE.CatmullRomCurve3(rightRopePts, true, 'centripetal');

    const leftRopeGeo = trackCourseGeo(new THREE.TubeGeometry(leftRopeCurve, ropeSegs, 0.18, 6, true));
    const rightRopeGeo = trackCourseGeo(new THREE.TubeGeometry(rightRopeCurve, ropeSegs, 0.18, 6, true));
    const leftRopeMesh = new THREE.Mesh(leftRopeGeo, boundaryRopeMat);
    leftRopeMesh.name = 'Race_Boundary_Rope_Left';
    const rightRopeMesh = new THREE.Mesh(rightRopeGeo, boundaryRopeMat);
    rightRopeMesh.name = 'Race_Boundary_Rope_Right';
    dynamicTrackGroup.add(leftRopeMesh, rightRopeMesh);

    const pennantsPerSide = isSoftwareGl ? 120 : 200;
    const pennantInst = new THREE.InstancedMesh(pennantGeo, pennantMat, pennantsPerSide * 2);
    pennantInst.name = 'Race_Boundary_Yellow_Pennants';
    let pIdx = 0;
    const ropeCurves = [leftRopeCurve, rightRopeCurve];
    for (let cIdx = 0; cIdx < ropeCurves.length; cIdx++) {
      const rCurve = ropeCurves[cIdx];
      for (let k = 0; k < pennantsPerSide; k++) {
        const u = (k + 0.5) / pennantsPerSide;
        const pt = rCurve.getPointAt(u);
        const tan = rCurve.getTangentAt(u);
        const yaw = Math.atan2(tan.x, tan.z);
        dummy.position.set(pt.x, pt.y - 0.04, pt.z);
        dummy.rotation.set(0, yaw, Math.sin(k * 1.7) * 0.14);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pennantInst.setMatrixAt(pIdx++, dummy.matrix);
      }
    }
    pennantInst.instanceMatrix.needsUpdate = true;
    dynamicTrackGroup.add(pennantInst);
  };

  // 11. Instanced 3D Oak Tree (.OBJ) Forest with Wind Sway & Backlit Leaf Subsurface Translucency
  let worldDisposed = false;
  let oakTreeAssets: OakTreeObjAssets | null = null;
  const treeWindUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.72, 0.48).normalize() },
    uSunColor: { value: new THREE.Color('#fff2d4') },
  };

  const oakBarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.0,
    })
  );
  oakBarkMat.customProgramCacheKey = () => 'bendung_logung_oak3d_bark_v1';
  oakBarkMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = treeWindUniforms.uTime;
    shader.uniforms.uWindStrength = treeWindUniforms.uWindStrength;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float _hMask = clamp(position.y, 0.0, 1.0);
        float _swayMask = _hMask * _hMask;
        vec2 _instSeed = vec2(0.0);
        #ifdef USE_INSTANCING
          _instSeed = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #endif
        float _phase = _instSeed.x * 0.11 + _instSeed.y * 0.15;
        transformed.x += sin(uTime * 1.35 + _phase) * 0.022 * _swayMask * uWindStrength;
        transformed.z += cos(uTime * 1.15 + _phase * 1.3) * 0.015 * _swayMask * uWindStrength;`
      );
  };

  const oakFoliageMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.66,
      metalness: 0.0,
    })
  );
  oakFoliageMat.customProgramCacheKey = () => 'bendung_logung_oak3d_foliage_v1';
  oakFoliageMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = treeWindUniforms.uTime;
    shader.uniforms.uWindStrength = treeWindUniforms.uWindStrength;
    shader.uniforms.uSunDir = treeWindUniforms.uSunDir;
    shader.uniforms.uSunColor = treeWindUniforms.uSunColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        varying float vTreeHeight;
        varying vec3 vTreeWorldPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTreeHeight = clamp(position.y, 0.0, 1.0);
        float _swayMask = vTreeHeight * vTreeHeight;
        vec2 _instSeed = vec2(0.0);
        #ifdef USE_INSTANCING
          _instSeed = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #endif
        float _phase = _instSeed.x * 0.11 + _instSeed.y * 0.15;
        float _flutter = sin(uTime * 2.8 + _phase * 2.3 + position.x * 7.5 + position.z * 7.5) * 0.008;
        transformed.x += (sin(uTime * 1.35 + _phase) * 0.024 + _flutter) * _swayMask * uWindStrength;
        transformed.z += (cos(uTime * 1.15 + _phase * 1.3) * 0.017 + _flutter * 0.7) * _swayMask * uWindStrength;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 _twp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          _twp = instanceMatrix * _twp;
        #endif
        vTreeWorldPos = (modelMatrix * _twp).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying float vTreeHeight;
        varying vec3 vTreeWorldPos;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Natural backlit oak canopy translucency (warm sun glow through outer oak leaves)
        vec3 _tView = normalize(cameraPosition - vTreeWorldPos);
        float _sss = pow(max(dot(-_tView, uSunDir), 0.0), 3.0) * (0.25 + 0.75 * vTreeHeight);
        diffuseColor.rgb += diffuseColor.rgb * uSunColor * _sss * 0.36;`
      );
  };

  const dynamicTreesGroup = new THREE.Group();
  dynamicTreesGroup.name = 'Dynamic_Oak_3D_Trees';
  group.add(dynamicTreesGroup);

  interface OakTreePlacement {
    x: number;
    y: number;
    z: number;
    h: number;
    wScale: number;
    rot: number;
    tintR: number;
    tintG: number;
    tintB: number;
  }

  let currentTreePlacements: {
    lod0: OakTreePlacement[];
    lod1: OakTreePlacement[];
    lod2: OakTreePlacement[];
  } = { lod0: [], lod1: [], lod2: [] };

  const treeTintTmp = new THREE.Color();
  const populateOakTreeMeshes = () => {
    dynamicTreesGroup.clear();
    if (!oakTreeAssets) return;

    const lodEntries: Array<{
      key: string;
      list: OakTreePlacement[];
      barkGeo: THREE.BufferGeometry;
      foliageGeo: THREE.BufferGeometry;
    }> = [
      {
        key: 'LOD0',
        list: currentTreePlacements.lod0,
        barkGeo: oakTreeAssets.lod0.barkGeo,
        foliageGeo: oakTreeAssets.lod0.foliageGeo,
      },
      {
        key: 'LOD1',
        list: currentTreePlacements.lod1,
        barkGeo: oakTreeAssets.lod1.barkGeo,
        foliageGeo: oakTreeAssets.lod1.foliageGeo,
      },
      {
        key: 'LOD2',
        list: currentTreePlacements.lod2,
        barkGeo: oakTreeAssets.lod2.barkGeo,
        foliageGeo: oakTreeAssets.lod2.foliageGeo,
      },
    ];

    for (const entry of lodEntries) {
      const { key, list, barkGeo, foliageGeo } = entry;
      if (list.length === 0) continue;

      const barkInst = new THREE.InstancedMesh(barkGeo, oakBarkMat, list.length);
      barkInst.name = `OakTree3D_${key}_Bark`;
      barkInst.castShadow = false;
      barkInst.receiveShadow = false;

      const foliageInst = new THREE.InstancedMesh(foliageGeo, oakFoliageMat, list.length);
      foliageInst.name = `OakTree3D_${key}_Foliage`;
      // Crisp directional ground shadows handled via 1-draw-call Instanced_Tree_Shadows
      foliageInst.castShadow = false;
      foliageInst.receiveShadow = false;

      for (let i = 0; i < list.length; i++) {
        const tp = list[i];
        dummy.position.set(tp.x, tp.y, tp.z);
        dummy.rotation.set(0, tp.rot, 0);
        dummy.scale.set(tp.h * tp.wScale, tp.h, tp.h * tp.wScale);
        dummy.updateMatrix();
        barkInst.setMatrixAt(i, dummy.matrix);
        foliageInst.setMatrixAt(i, dummy.matrix);

        treeTintTmp.setRGB(tp.tintR, tp.tintG, tp.tintB);
        foliageInst.setColorAt(i, treeTintTmp);
        // Subtle warm/cool bark tone variation
        const barkTone = 0.88 + (i % 5) * 0.05;
        treeTintTmp.setRGB(barkTone, barkTone * 0.99, barkTone * 0.97);
        barkInst.setColorAt(i, treeTintTmp);
      }

      barkInst.instanceMatrix.needsUpdate = true;
      foliageInst.instanceMatrix.needsUpdate = true;
      if (barkInst.instanceColor) barkInst.instanceColor.needsUpdate = true;
      if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;

      dynamicTreesGroup.add(barkInst);
      dynamicTreesGroup.add(foliageInst);
    }
  };

  const rebuildTrees = (trackId: number) => {
    dynamicTreesGroup.clear();
    treeShadowCasters.length = 0;

    const rand = seededRandom(202607 + trackId * 313);
    const maxTrees = isSoftwareGl ? 150 : 300;
    const lod0Cap = isSoftwareGl ? 18 : 38;
    const lod1Cap = isSoftwareGl ? 54 : 112;
    const allPlaced: Array<OakTreePlacement & { lakeDist: number }> = [];
    const startP = samples[0].pos;

    for (let attempt = 0; attempt < 5600; attempt++) {
      if (allPlaced.length >= maxTrees) break;

      const tx = -580 + rand() * 1260;
      const tz = -620 + rand() * 1260;
      if (tz < -382 && tz > -580 && tx > -388 && tx < 246) continue;
      if (Math.hypot(tx - HILL_SIGN_X, tz - HILL_SIGN_Z) < 62) continue;
      if (Math.hypot(tx - startP.x, tz - startP.z) < 76) continue;

      // Keep 3D oak trees completely clear of both Tribun Penonton grandstands & their waterside sightline
      let blocksGrandstand = false;
      for (let gIdx = 0; gIdx < grandstandRecords.length; gIdx++) {
        const rec = grandstandRecords[gIdx];
        if (
          Math.hypot(tx - rec.worldX, tz - rec.worldZ) < 28 ||
          Math.hypot(tx - rec.sightlineX, tz - rec.sightlineZ) < 20
        ) {
          blocksGrandstand = true;
          break;
        }
      }
      if (blocksGrandstand) continue;

      const ty = groundHeightAt(tx, tz);
      if (ty < 1.65 || ty > 125) continue;

      // Avoid clumping trees right on top of each other so individual 3D oak silhouettes shine
      let tooClose = false;
      for (let k = allPlaced.length - 1; k >= Math.max(0, allPlaced.length - 48); k--) {
        const dx = allPlaced[k].x - tx;
        const dz = allPlaced[k].z - tz;
        if (dx * dx + dz * dz < 110) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      const h = ty < 8.0 ? 8.2 + rand() * 4.4 : 9.8 + rand() * 6.4;
      const wScale = 0.9 + rand() * 0.24;
      const wTree = h * 0.68 * wScale;
      const tintBase = 0.88 + rand() * 0.24;

      allPlaced.push({
        x: tx,
        y: ty - 0.3,
        z: tz,
        h,
        wScale,
        rot: rand() * Math.PI * 2,
        tintR: tintBase * (0.95 + rand() * 0.1),
        tintG: tintBase * (0.97 + rand() * 0.08),
        tintB: tintBase * (0.9 + rand() * 0.1),
        lakeDist: Math.hypot(tx - 15, tz + 15),
      });
      treeShadowCasters.push({ x: tx, y: ty, z: tz, w: wTree, h });
    }

    // Closest shoreline & lakeside trees get full crisp LOD0; mid hills LOD1; distant ridges LOD2
    allPlaced.sort((a, b) => a.lakeDist - b.lakeDist);
    currentTreePlacements = {
      lod0: allPlaced.slice(0, lod0Cap),
      lod1: allPlaced.slice(lod0Cap, lod0Cap + lod1Cap),
      lod2: allPlaced.slice(lod0Cap + lod1Cap),
    };

    populateOakTreeMeshes();
  };

  // Load the user's 3D Oak Tree .OBJ asynchronously (cached across reloads & landmarks)
  void loadOakTreeObjAssets()
    .then((assets) => {
      if (worldDisposed) return;
      oakTreeAssets = assets;
      populateOakTreeMeshes();
    })
    .catch(() => {
      // Non-fatal: world remains playable if asset fetch is interrupted
    });

  // 11B. Animated 3D Flying Bird Flocks soaring over Expanded Waduk Logung
  interface FlyingBirdInstance {
    root: THREE.Group;
    leftWing: THREE.Group;
    rightWing: THREE.Group;
    cx: number;
    cz: number;
    baseY: number;
    rx: number;
    rz: number;
    angle: number;
    angSpeed: number;
    flapSpeed: number;
    flapPhase: number;
    bobAmp: number;
    scale: number;
  }

  const birdsGroup = new THREE.Group();
  birdsGroup.name = 'Flying_Birds_Waduk_Logung';

  const birdBodyGeo = trackGeo(new THREE.ConeGeometry(0.18, 1.05, 5));
  birdBodyGeo.rotateX(Math.PI / 2);
  const birdWingGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.05, 0.42));
  birdWingGeo.translate(0.57, 0, 0);
  const birdWingTipGeo = trackGeo(new THREE.BoxGeometry(0.55, 0.04, 0.28));
  birdWingTipGeo.translate(1.32, 0, -0.05);
  const birdTailGeo = trackGeo(new THREE.ConeGeometry(0.16, 0.45, 3));
  birdTailGeo.rotateX(-Math.PI / 2);

  const egretWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.55, metalness: 0.04 })
  );
  const swallowDarkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6, metalness: 0.08 })
  );
  const beakGoldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.45 })
  );

  const birdFlockCenters = [
    { cx: -12, cz: -145, y: 28, rx: 88, rz: 74, count: isSoftwareGl ? 5 : 8 },
    { cx: 65, cz: -385, y: 42, rx: 115, rz: 85, count: isSoftwareGl ? 4 : 7 },
    { cx: 145, cz: 195, y: 36, rx: 120, rz: 96, count: isSoftwareGl ? 4 : 7 },
    { cx: 48, cz: -20, y: 52, rx: 195, rz: 165, count: isSoftwareGl ? 5 : 8 },
  ];

  const birdRand = seededRandom(55129);
  const flyingBirds: FlyingBirdInstance[] = [];

  for (const flock of birdFlockCenters) {
    const flockDir = birdRand() > 0.5 ? 1 : -1;
    const baseAngle = birdRand() * Math.PI * 2;
    for (let b = 0; b < flock.count; b++) {
      const isWhiteEgret = b % 2 === 0;
      const mainMat = isWhiteEgret ? egretWhiteMat : swallowDarkMat;
      const tipMat = isWhiteEgret ? swallowDarkMat : egretWhiteMat;

      const root = new THREE.Group();
      const body = new THREE.Mesh(birdBodyGeo, mainMat);
      root.add(body);

      const tail = new THREE.Mesh(birdTailGeo, tipMat);
      tail.position.set(0, 0, -0.58);
      root.add(tail);

      const beak = new THREE.Mesh(birdTailGeo, beakGoldMat);
      beak.scale.set(0.35, 0.35, 0.55);
      beak.rotation.x = Math.PI;
      beak.position.set(0, -0.02, 0.58);
      root.add(beak);

      const leftWing = new THREE.Group();
      leftWing.add(new THREE.Mesh(birdWingGeo, mainMat));
      leftWing.add(new THREE.Mesh(birdWingTipGeo, tipMat));
      root.add(leftWing);

      const rightWing = new THREE.Group();
      rightWing.scale.x = -1;
      rightWing.add(new THREE.Mesh(birdWingGeo, mainMat));
      rightWing.add(new THREE.Mesh(birdWingTipGeo, tipMat));
      root.add(rightWing);

      const sc = isWhiteEgret ? 1.05 + birdRand() * 0.42 : 0.85 + birdRand() * 0.35;
      root.scale.setScalar(sc);
      birdsGroup.add(root);

      flyingBirds.push({
        root,
        leftWing,
        rightWing,
        cx: flock.cx + (birdRand() - 0.5) * 22,
        cz: flock.cz + (birdRand() - 0.5) * 22,
        baseY: flock.y + (birdRand() - 0.5) * 9,
        rx: flock.rx + (birdRand() - 0.5) * 18,
        rz: flock.rz + (birdRand() - 0.5) * 18,
        angle: baseAngle + b * 0.19 + (birdRand() - 0.5) * 0.14,
        angSpeed: flockDir * (0.14 + birdRand() * 0.08),
        flapSpeed: 6.2 + birdRand() * 3.4,
        flapPhase: birdRand() * Math.PI * 2,
        bobAmp: 1.1 + birdRand() * 1.4,
        scale: sc,
      });
    }
  }
  group.add(birdsGroup);

  // 11B. 3D Broadcast / Patrol Helicopter flying between specific Waduk Logung waypoints
  const heliGroup = new THREE.Group();
  heliGroup.name = 'Helikopter_Waduk_Logung';
  heliGroup.rotation.order = 'YXZ';

  const heliBlueMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#0f3b8c', roughness: 0.28, metalness: 0.35 })
  );
  const heliWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.28, metalness: 0.16 })
  );
  const heliAccentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.32, metalness: 0.18 })
  );
  const heliGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0c1f3a',
      roughness: 0.12,
      metalness: 0.78,
      emissive: '#082f49',
      emissiveIntensity: 0.25,
    })
  );
  const heliBladeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.45 })
  );
  const heliTipMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#facc15',
      roughness: 0.35,
      emissive: '#a16207',
      emissiveIntensity: 0.35,
    })
  );
  const heliRotorBlurMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#cbd5e1',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const heliStrobeMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#ff2e4c' })
  );

  // Fuselage main cabin pod (local +Z = nose forward)
  const heliPodGeo = trackGeo(new THREE.SphereGeometry(1.55, 16, 12));
  heliPodGeo.scale(0.86, 0.88, 1.85);
  const heliPod = new THREE.Mesh(heliPodGeo, heliBlueMat);
  heliPod.position.set(0, 0, 0.35);
  heliGroup.add(heliPod);

  // Crisp upper white cowling & orange side stripe
  const heliTopCowlGeo = trackGeo(new THREE.BoxGeometry(1.55, 0.72, 2.55));
  const heliTopCowl = new THREE.Mesh(heliTopCowlGeo, heliWhiteMat);
  heliTopCowl.position.set(0, 1.05, -0.15);
  heliGroup.add(heliTopCowl);

  const heliStripeGeo = trackGeo(new THREE.BoxGeometry(2.74, 0.28, 3.1));
  const heliStripe = new THREE.Mesh(heliStripeGeo, heliAccentMat);
  heliStripe.position.set(0, -0.15, 0.2);
  heliGroup.add(heliStripe);

  // Wrap-around dark tinted nose cockpit glass
  const heliGlassGeo = trackGeo(new THREE.SphereGeometry(1.38, 14, 10));
  heliGlassGeo.scale(0.88, 0.76, 1.28);
  const heliGlass = new THREE.Mesh(heliGlassGeo, heliGlassMat);
  heliGlass.position.set(0, 0.22, 1.48);
  heliGroup.add(heliGlass);

  // Tapered rear tail boom
  const heliBoomGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.56, 6.2, 10));
  heliBoomGeo.rotateX(Math.PI / 2);
  const heliBoom = new THREE.Mesh(heliBoomGeo, heliWhiteMat);
  heliBoom.position.set(0, 0.45, -4.4);
  heliGroup.add(heliBoom);

  // Vertical tail fin & horizontal tail stabilizer
  const heliFinGeo = trackGeo(new THREE.BoxGeometry(0.18, 1.95, 1.15));
  const heliFin = new THREE.Mesh(heliFinGeo, heliBlueMat);
  heliFin.position.set(0, 1.05, -7.35);
  heliFin.rotation.x = -0.25;
  heliGroup.add(heliFin);

  const heliStabGeo = trackGeo(new THREE.BoxGeometry(2.4, 0.14, 0.65));
  const heliStab = new THREE.Mesh(heliStabGeo, heliAccentMat);
  heliStab.position.set(0, 0.52, -6.2);
  heliGroup.add(heliStab);

  // Twin tubular landing skids & angled struts
  const heliSkidGeo = trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 4.6, 8));
  heliSkidGeo.rotateX(Math.PI / 2);
  const heliStrutGeo = trackGeo(new THREE.CylinderGeometry(0.07, 0.07, 1.25, 6));
  for (const side of [-1, 1]) {
    const skid = new THREE.Mesh(heliSkidGeo, heliBladeMat);
    skid.position.set(side * 1.25, -1.72, 0.35);
    heliGroup.add(skid);
    for (const sz of [-0.75, 1.25]) {
      const strut = new THREE.Mesh(heliStrutGeo, heliBladeMat);
      strut.position.set(side * 0.96, -1.16, sz);
      strut.rotation.z = side * 0.34;
      heliGroup.add(strut);
    }
  }

  // Main rotor mast + spinning 4-blade main rotor + blur disc
  const heliMastGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.22, 0.95, 8));
  const heliMast = new THREE.Mesh(heliMastGeo, heliBladeMat);
  heliMast.position.set(0, 1.72, 0.15);
  heliGroup.add(heliMast);

  const heliMainRotor = new THREE.Group();
  heliMainRotor.position.set(0, 2.18, 0.15);
  const mainBladeGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.05, 5.2));
  const mainTipGeo = trackGeo(new THREE.BoxGeometry(0.30, 0.055, 0.72));
  for (let b = 0; b < 4; b++) {
    const arm = new THREE.Group();
    arm.rotation.y = (b * Math.PI) / 2;
    const blade = new THREE.Mesh(mainBladeGeo, heliBladeMat);
    blade.position.z = 2.6;
    arm.add(blade);
    const tip = new THREE.Mesh(mainTipGeo, heliTipMat);
    tip.position.z = 4.95;
    arm.add(tip);
    heliMainRotor.add(arm);
  }
  const mainBlurGeo = trackGeo(new THREE.RingGeometry(1.2, 5.3, 28));
  mainBlurGeo.rotateX(-Math.PI / 2);
  heliMainRotor.add(new THREE.Mesh(mainBlurGeo, heliRotorBlurMat));
  heliGroup.add(heliMainRotor);

  // Spinning tail rotor mounted on tail fin
  const heliTailRotor = new THREE.Group();
  heliTailRotor.position.set(0.28, 1.22, -7.5);
  const tailBladeGeo = trackGeo(new THREE.BoxGeometry(0.06, 1.95, 0.20));
  const tailBlade1 = new THREE.Mesh(tailBladeGeo, heliBladeMat);
  const tailBlade2 = new THREE.Mesh(tailBladeGeo, heliBladeMat);
  tailBlade2.rotation.x = Math.PI / 2;
  heliTailRotor.add(tailBlade1, tailBlade2);
  heliGroup.add(heliTailRotor);

  // Aviation anti-collision strobe light on top of tail fin
  const heliStrobeGeo = trackGeo(new THREE.SphereGeometry(0.22, 8, 6));
  const heliStrobe = new THREE.Mesh(heliStrobeGeo, heliStrobeMat);
  heliStrobe.position.set(0, 2.08, -7.55);
  heliGroup.add(heliStrobe);

  heliGroup.scale.setScalar(1.38);
  group.add(heliGroup);

  // Specific Waduk Logung aerial waypoints for the helicopter (flies point-to-point & hovers at each spot)
  const heliWaypoints: THREE.Vector3[] = [
    new THREE.Vector3(12, 34, -104),  // 1. Start/Finish Marina & Tribun Overlook
    new THREE.Vector3(115, 44, 178),  // 2. Bendungan Waduk Logung Dam Crest
    new THREE.Vector3(210, 38, 18),   // 3. Teluk Muria S-Curve
    new THREE.Vector3(-28, 36, -108), // 4. Pulau Tengah Central Island
    new THREE.Vector3(-124, 38, -72), // 5. Western Bay Straight
  ];
  const heliTmpPos = new THREE.Vector3();
  const heliTmpDir = new THREE.Vector3();
  let heliCurrentYaw = 0;

  // 11C. 3D Banner-Tow Airplane flying high across the sky with waving "Dolphin Studio" banner
  const planeGroup = new THREE.Group();
  planeGroup.name = 'Pesawat_Dolphin_Studio';
  planeGroup.rotation.order = 'YXZ';

  const planeWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.28, metalness: 0.14 })
  );
  const planeBlueMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1459d1', roughness: 0.30, metalness: 0.22 })
  );
  const planeRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.34, metalness: 0.14 })
  );
  const planeGoldMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.32, metalness: 0.35 })
  );

  // Sculpted fuselage (local +Z = nose forward)
  const fuseGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.72, 6.8, 12));
  fuseGeo.rotateX(Math.PI / 2);
  const fuseMesh = new THREE.Mesh(fuseGeo, planeWhiteMat);
  fuseMesh.position.set(0, 0, -0.4);
  planeGroup.add(fuseMesh);

  const noseGeo = trackGeo(new THREE.SphereGeometry(0.72, 12, 10));
  noseGeo.scale(1.0, 1.0, 1.65);
  const noseMesh = new THREE.Mesh(noseGeo, planeBlueMat);
  noseMesh.position.set(0, 0, 3.15);
  planeGroup.add(noseMesh);

  // Cockpit canopy glass
  const planeGlassGeo = trackGeo(new THREE.SphereGeometry(0.68, 12, 8));
  planeGlassGeo.scale(0.92, 0.72, 1.65);
  const planeGlass = new THREE.Mesh(planeGlassGeo, heliGlassMat);
  planeGlass.position.set(0, 0.56, 1.15);
  planeGroup.add(planeGlass);

  // Wide high-visibility wings + red wingtips + navigation strobes
  const mainWingGeo = trackGeo(new THREE.BoxGeometry(10.8, 0.20, 1.65));
  const mainWing = new THREE.Mesh(mainWingGeo, planeWhiteMat);
  mainWing.position.set(0, 0.45, 0.95);
  planeGroup.add(mainWing);

  const wingStripeGeo = trackGeo(new THREE.BoxGeometry(10.84, 0.22, 0.42));
  const wingStripe = new THREE.Mesh(wingStripeGeo, planeBlueMat);
  wingStripe.position.set(0, 0.46, 0.55);
  planeGroup.add(wingStripe);

  const wingTipGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.22, 1.55));
  const navLightGeo = trackGeo(new THREE.SphereGeometry(0.18, 6, 6));
  const portLightMat = trackMat(new THREE.MeshBasicMaterial({ color: '#ff2e4c' }));
  const stbdLightMat = trackMat(new THREE.MeshBasicMaterial({ color: '#22c55e' }));
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(wingTipGeo, planeRedMat);
    tip.position.set(side * 5.95, 0.52, 0.92);
    tip.rotation.z = side * 0.08;
    planeGroup.add(tip);

    const nav = new THREE.Mesh(navLightGeo, side < 0 ? portLightMat : stbdLightMat);
    nav.position.set(side * 6.52, 0.56, 0.95);
    planeGroup.add(nav);
  }

  // Tail empennage (vertical fin + horizontal stabilizer)
  const tailFinGeo = trackGeo(new THREE.BoxGeometry(0.16, 1.95, 1.45));
  const tailFin = new THREE.Mesh(tailFinGeo, planeBlueMat);
  tailFin.position.set(0, 0.92, -3.55);
  tailFin.rotation.x = -0.22;
  planeGroup.add(tailFin);

  const tailHorizGeo = trackGeo(new THREE.BoxGeometry(3.8, 0.14, 0.95));
  const tailHoriz = new THREE.Mesh(tailHorizGeo, planeRedMat);
  tailHoriz.position.set(0, 0.24, -3.55);
  planeGroup.add(tailHoriz);

  // Spinning nose propeller + spinner cone
  const planePropeller = new THREE.Group();
  planePropeller.position.set(0, 0, 4.35);
  const spinnerGeo = trackGeo(new THREE.ConeGeometry(0.28, 0.58, 10));
  spinnerGeo.rotateX(Math.PI / 2);
  planePropeller.add(new THREE.Mesh(spinnerGeo, planeGoldMat));
  const propBladeGeo = trackGeo(new THREE.BoxGeometry(0.18, 2.35, 0.06));
  planePropeller.add(new THREE.Mesh(propBladeGeo, heliBladeMat));
  const propBlurGeo = trackGeo(new THREE.RingGeometry(0.22, 1.22, 18));
  planePropeller.add(new THREE.Mesh(propBlurGeo, heliRotorBlurMat));
  planeGroup.add(planePropeller);

  // Tow cable + vertical lead stabilizer bar connecting airplane tail to "Dolphin Studio" banner
  const towCableLen = 6.2;
  const towCableGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, towCableLen, 6));
  towCableGeo.rotateX(Math.PI / 2);
  const towCable = new THREE.Mesh(towCableGeo, heliWhiteMat);
  towCable.position.set(0, 0, -3.9 - towCableLen * 0.5);
  planeGroup.add(towCable);

  const leadBarGeo = trackGeo(new THREE.CylinderGeometry(0.10, 0.10, 4.6, 8));
  const leadBar = new THREE.Mesh(leadBarGeo, planeGoldMat);
  leadBar.position.set(0, 0, -10.1);
  planeGroup.add(leadBar);

  // Crisp, ultra-readable "Dolphin Studio" aerial flag banner canvas texture
  const dolphinBannerTex = trackTex(
    (() => {
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = 256;
      const ctx = c.getContext('2d')!;

      // Bright high-contrast white cloth backdrop for crystal readability against day & night skies
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 1024, 256);

      // Vibrant ocean-blue & gold top/bottom racing borders
      const borderGrad = ctx.createLinearGradient(0, 0, 1024, 0);
      borderGrad.addColorStop(0, '#0b3a99');
      borderGrad.addColorStop(0.5, '#1459d1');
      borderGrad.addColorStop(1, '#0284c7');
      ctx.fillStyle = borderGrad;
      ctx.fillRect(0, 0, 1024, 30);
      ctx.fillRect(0, 226, 1024, 30);

      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 30, 1024, 9);
      ctx.fillRect(0, 217, 1024, 9);

      // Left emblem circle + stylized leaping dolphin silhouette
      ctx.save();
      ctx.translate(116, 128);
      ctx.beginPath();
      ctx.arc(0, 0, 68, 0, Math.PI * 2);
      ctx.fillStyle = '#0ea5e9';
      ctx.fill();
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#0b3a99';
      ctx.stroke();

      // Stylized jumping dolphin arc
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-42, 16);
      ctx.quadraticCurveTo(-10, -48, 38, -8);
      ctx.quadraticCurveTo(46, -2, 34, 8);
      ctx.quadraticCurveTo(8, -14, -18, 22);
      ctx.lineTo(-32, 34);
      ctx.lineTo(-26, 14);
      ctx.closePath();
      ctx.fill();
      // Dorsal fin
      ctx.beginPath();
      ctx.moveTo(-4, -20);
      ctx.lineTo(10, -38);
      ctx.lineTo(14, -16);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Huge, bold, crisp "Dolphin Studio" lettering
      ctx.font = '900 104px "Plus Jakarta Sans", Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0b2c68';
      ctx.fillText('Dolphin Studio', 214, 132);

      // Subtle trailing pennant accent chevrons at far right end
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(994, 39, 30, 178);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    })()
  );

  // Build TWO back-to-back subdivided banner faces (+X and -X) so "Dolphin Studio" reads
  // cleanly left-to-right from BOTH sides of the sky without mirroring!
  const bannerSegs = 16;
  const bannerLen = 22.0;
  const bannerH = 4.6;
  const bannerStartZ = -10.15;

  const buildBannerSideGeo = (isStarboardPlusX: boolean) => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const xOff = isStarboardPlusX ? 0.05 : -0.05;

    for (let i = 0; i <= bannerSegs; i++) {
      const t = i / bannerSegs; // 0 = front lead bar, 1 = trailing edge
      const z = bannerStartZ - t * bannerLen;
      // Right-handed UV rule: +X face reads +Z(left)->-Z(right) (u=t); -X face reads -Z(left)->+Z(right) (u=1-t)
      const u = isStarboardPlusX ? t : 1 - t;
      positions.push(xOff, bannerH * 0.5, z);
      uvs.push(u, 1);
      positions.push(xOff, -bannerH * 0.5, z);
      uvs.push(u, 0);
    }

    for (let i = 0; i < bannerSegs; i++) {
      const a = i * 2;
      const c = a + 1;
      const b = a + 2;
      const d = a + 3;
      if (isStarboardPlusX) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  const bannerGeoRight = trackGeo(buildBannerSideGeo(true));
  const bannerGeoLeft = trackGeo(buildBannerSideGeo(false));
  const dolphinBannerMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: dolphinBannerTex,
      roughness: 0.42,
      metalness: 0.04,
      emissive: '#ffffff',
      emissiveMap: dolphinBannerTex,
      emissiveIntensity: 0.24,
      side: THREE.FrontSide,
    })
  );

  const bannerMeshR = new THREE.Mesh(bannerGeoRight, dolphinBannerMat);
  const bannerMeshL = new THREE.Mesh(bannerGeoLeft, dolphinBannerMat);
  bannerMeshR.name = 'Dolphin_Studio_Banner_Starboard';
  bannerMeshL.name = 'Dolphin_Studio_Banner_Port';
  planeGroup.add(bannerMeshR, bannerMeshL);

  planeGroup.scale.setScalar(1.32);
  group.add(planeGroup);

  // 12-13. Dynamic Shoreline Volcanic Boulders & Lakeside Javanese Tourist Gazebos
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 1));
  {
    const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rPos.count; i++) {
      const vx = rPos.getX(i);
      const vy = rPos.getY(i);
      const vz = rPos.getZ(i);
      const ridge =
        1.0 +
        0.14 * Math.sin(vx * 3.7 + vy * 2.9) +
        0.10 * Math.cos(vz * 4.1 - vx * 2.3);
      rPos.setXYZ(i, vx * ridge, vy * ridge, vz * ridge);
    }
    rPos.needsUpdate = true;
    rockGeo.computeVertexNormals();
  }
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: rockPhotoPbr.map,
      normalMap: rockPhotoPbr.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: rockPhotoPbr.roughnessMap,
      roughness: 0.94,
      metalness: 0.05,
    })
  );
  const gBaseGeo = trackGeo(new THREE.BoxGeometry(6.8, 0.8, 6.8));
  const gPostGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 3.6, 6));
  const gRoofGeo = trackGeo(new THREE.ConeGeometry(5.8, 3.0, 4));

  const dynamicShorePropsGroup = new THREE.Group();
  dynamicShorePropsGroup.name = 'Dynamic_Shore_Props';
  group.add(dynamicShorePropsGroup);

  const rebuildShoreProps = (trackId: number) => {
    dynamicShorePropsGroup.clear();
    gazeboShadowCasters.length = 0;
    const sRand = seededRandom(88421 + trackId * 179);
    const rockPositions: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number }[] = [];
    const maxRocks = isSoftwareGl ? 65 : 115;

    for (let attempt = 0; attempt < 1600 && rockPositions.length < maxRocks; attempt++) {
      const rx = -280 + sRand() * 620;
      const rz = -320 + sRand() * 580;
      const ry = groundHeightAt(rx, rz);
      if (ry < -0.4 || ry > 2.4) continue;
      rockPositions.push({
        x: rx,
        y: ry - 0.3,
        z: rz,
        sx: 1.4 + sRand() * 2.8,
        sy: 0.9 + sRand() * 1.9,
        sz: 1.4 + sRand() * 2.6,
        ry: sRand() * Math.PI * 2,
      });
    }

    if (rockPositions.length > 0) {
      const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockPositions.length);
      rockInst.castShadow = false;
      rockInst.receiveShadow = realShadowsActive;
      rockPositions.forEach((rp, i) => {
        dummy.position.set(rp.x, rp.y, rp.z);
        dummy.rotation.set(0.2, rp.ry, 0.15);
        dummy.scale.set(rp.sx, rp.sy, rp.sz);
        dummy.updateMatrix();
        rockInst.setMatrixAt(i, dummy.matrix);
      });
      rockInst.instanceMatrix.needsUpdate = true;
      dynamicShorePropsGroup.add(rockInst);
    }

    const gazeboSites: [number, number][] = [
      [-45, -18],
      [-235, -55],
      [65, -295],
      [295, 85],
      [285, -110],
    ];

    gazeboSites.forEach(([gx, gz]) => {
      const gy = groundHeightAt(gx, gz);
      if (gy < 0.35) return;
      const gGroup = new THREE.Group();
      gGroup.position.set(gx, Math.max(1.2, gy), gz);

      const floor = new THREE.Mesh(gBaseGeo, woodMat);
      floor.position.y = 0.4;
      gGroup.add(floor);

      for (const px of [-2.8, 2.8]) {
        for (const pz of [-2.8, 2.8]) {
          const post = new THREE.Mesh(gPostGeo, woodMat);
          post.position.set(px, 2.2, pz);
          gGroup.add(post);
        }
      }

      const roof = new THREE.Mesh(gRoofGeo, redRoofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 5.2;
      gGroup.add(roof);
      applyShadowFlags(gGroup, realShadowsActive, realShadowsActive);
      dynamicShorePropsGroup.add(gGroup);

      gazeboShadowCasters.push({
        x: gx,
        z: gz,
        width: 8.2,
        depth: 8.2,
        height: 6.8,
        yaw: 0,
      });
    });
  };

  // 14. Dynamic Interactive Map Landmarks across Waduk Logung, Desa Kandangmas, Kudus
  const landmarks: MapLandmark[] = [];
  const rebuildLandmarks = () => {
    const s0 = samples[0];
    const sMid = samples[Math.floor(SAMPLE_COUNT * 0.42)];
    const sSouth = samples[Math.floor(SAMPLE_COUNT * 0.72)];
    const bp = getTrackBlueprint(activeTrackId);

    landmarks.length = 0;
    landmarks.push(
      {
        id: 'start_finish',
        name: `Start / Finish · ${bp.archetypeName}`,
        category: 'start',
        x: s0.pos.x,
        z: s0.pos.z,
        waterX: s0.pos.x,
        waterZ: s0.pos.z,
        description: `Gerbang resmi Track #${activeTrackId} (${bp.archetypeName} · ${bp.obstacleThemeLabel}).`,
      },
      {
        id: 'dermaga_utama',
        name: 'Dermaga Utama Kandangmas',
        category: 'pier',
        x: s0.pos.x - s0.right.x * 22,
        z: s0.pos.z - s0.right.z * 22,
        waterX: s0.pos.x - s0.right.x * 8,
        waterZ: s0.pos.z - s0.right.z * 8,
        description: 'Dermaga wisata kayu tempat sandar speedboat dan pengunjung.',
      },
      {
        id: 'garasi_dolphin',
        name: 'Garasi Dolphin Studio',
        category: 'garage',
        x: s0.pos.x - s0.tangent.x * 26 - s0.right.x * 16,
        z: s0.pos.z - s0.tangent.z * 26 - s0.right.z * 16,
        waterX: s0.pos.x - s0.tangent.x * 20,
        waterZ: s0.pos.z - s0.tangent.z * 20,
        description: 'Bengkel upgrade mesin 15–90 HP dan kustomisasi cat fiberglass.',
      },
      {
        id: 'bendungan_logung',
        name: 'BENDUNG LOGUNG & Pendopo Joglo (Selatan)',
        category: 'dam',
        x: -112,
        z: -452,
        waterX: sSouth.pos.x,
        waterZ: sSouth.pos.z,
        description:
          'Tanggul batu putih panjang BENDUNG LOGUNG langsung di tepi air selatan, menara intake, spillway atap merah, menara biru & Pendopo Joglo di sisi barat.',
      },
      {
        id: 'teluk_muria',
        name: `Zona Rintangan (${bp.obstacleThemeLabel})`,
        category: 'challenge',
        x: sMid.pos.x,
        z: sMid.pos.z,
        waterX: sMid.pos.x,
        waterZ: sMid.pos.z,
        description: `Sektor menantang dengan ${bp.obstacles.length} rintangan air khas Track #${activeTrackId}.`,
      },
      {
        id: 'pulau_tengah',
        name: 'Tengah BENDUNG LOGUNG (Perairan Terbuka)',
        category: 'island',
        x: activePeninsulaCenter.x,
        z: activePeninsulaCenter.y,
        waterX: activePeninsulaCenter.x,
        waterZ: activePeninsulaCenter.y,
        description: 'Hamparan air terbuka luas di tengah BENDUNG LOGUNG untuk jelajah bebas.',
      },
      {
        id: 'wisata_selatan',
        name: 'Kawasan Wisata & Teluk',
        category: 'tourism',
        x: sSouth.pos.x,
        z: sSouth.pos.z,
        waterX: sSouth.pos.x,
        waterZ: sSouth.pos.z,
        description: 'Area rekreasi tepi waduk dan jalur cepat sektor akhir.',
      }
    );
  };

  // 14B. 3D Shoreline Animals ("Kuda, Sapi/Kerbau, Kambing & Bebek Tepi Waduk")
  interface ShoreAnimalEntry {
    root: THREE.Group;
    headPivot: THREE.Object3D;
    tailPivot: THREE.Object3D | null;
    phase: number;
    grazingSpeed: number;
    kind: 'horse' | 'cow' | 'goat' | 'duck';
  }
  const shoreAnimals: ShoreAnimalEntry[] = [];
  const animalsGroup = new THREE.Group();
  animalsGroup.name = 'Hewan_Pinggir_Waduk';

  const horseCoats = [
    trackMat(new THREE.MeshStandardMaterial({ color: '#8b4513', roughness: 0.76 })), // Chestnut brown
    trackMat(new THREE.MeshStandardMaterial({ color: '#4a2511', roughness: 0.78 })), // Dark bay
    trackMat(new THREE.MeshStandardMaterial({ color: '#d4a373', roughness: 0.74 })), // Palomino tan
    trackMat(new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.72 })), // White stallion
  ];
  const darkManeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1c1917', roughness: 0.85 }));
  const cowWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.78 }));
  const cowSpotMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.82 }));
  const buffaloMat = trackMat(new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.84 }));
  const hornMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e7e5e4', roughness: 0.52 }));
  const goatCoatMats = [
    trackMat(new THREE.MeshStandardMaterial({ color: '#f5f5f4', roughness: 0.86 })),
    trackMat(new THREE.MeshStandardMaterial({ color: '#d6c7b2', roughness: 0.86 })),
    trackMat(new THREE.MeshStandardMaterial({ color: '#785a40', roughness: 0.86 })),
  ];
  const duckWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.65 }));
  const duckBeakMat = trackMat(new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.45 }));

  // Shared animal primitive geometries
  const horseBodyGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.78, 1.72));
  const horseLegGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.065, 1.05, 6));
  const horseHoofGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 6));
  const horseNeckGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.92, 0.44));
  const horseManeGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.95, 0.24));
  const horseHeadGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.34, 0.76));
  const horseEarGeo = trackGeo(new THREE.ConeGeometry(0.06, 0.22, 4));
  const horseTailGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.09, 0.92, 5));

  const cowBodyGeo = trackGeo(new THREE.BoxGeometry(0.96, 0.92, 1.82));
  const cowSpotGeo = trackGeo(new THREE.BoxGeometry(0.99, 0.52, 0.65));
  const cowLegGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.08, 0.88, 6));
  const cowHeadGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.46, 0.68));
  const cowHornGeo = trackGeo(new THREE.ConeGeometry(0.055, 0.42, 5));

  const goatBodyGeo = trackGeo(new THREE.BoxGeometry(0.52, 0.50, 0.92));
  const goatLegGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.045, 0.56, 5));
  const goatHeadGeo = trackGeo(new THREE.BoxGeometry(0.26, 0.26, 0.44));

  const duckBodyGeo = trackGeo(new THREE.SphereGeometry(0.32, 8, 6));
  duckBodyGeo.scale(0.85, 0.75, 1.35);
  const duckNeckGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.11, 0.42, 6));
  const duckHeadGeo = trackGeo(new THREE.SphereGeometry(0.15, 7, 6));
  const duckBeakGeo = trackGeo(new THREE.ConeGeometry(0.06, 0.22, 5));
  duckBeakGeo.rotateX(Math.PI / 2);

  const spawnHorse = (x: number, z: number, yaw: number, coatIdx: number, scale: number, phase: number) => {
    const gy = groundHeightAt(x, z);
    if (gy < 0.35 || gy > 14.5) return;
    const coatMat = horseCoats[coatIdx % horseCoats.length];
    const horse = new THREE.Group();
    horse.position.set(x, gy - 0.05, z);
    horse.rotation.y = yaw;
    horse.scale.setScalar(scale);

    const body = new THREE.Mesh(horseBodyGeo, coatMat);
    body.position.set(0, 1.28, 0);
    horse.add(body);

    for (const lx of [-0.24, 0.24]) {
      for (const lz of [-0.62, 0.62]) {
        const leg = new THREE.Mesh(horseLegGeo, coatMat);
        leg.position.set(lx, 0.54, lz);
        horse.add(leg);
        const hoof = new THREE.Mesh(horseHoofGeo, darkManeMat);
        hoof.position.set(lx, 0.07, lz);
        horse.add(hoof);
      }
    }

    const neckPivot = new THREE.Group();
    neckPivot.position.set(0, 1.48, 0.72);
    const neck = new THREE.Mesh(horseNeckGeo, coatMat);
    neck.position.set(0, 0.36, 0.18);
    neck.rotation.x = 0.46;
    neckPivot.add(neck);

    const mane = new THREE.Mesh(horseManeGeo, darkManeMat);
    mane.position.set(0, 0.44, 0.04);
    mane.rotation.x = 0.46;
    neckPivot.add(mane);

    const head = new THREE.Mesh(horseHeadGeo, coatMat);
    head.position.set(0, 0.72, 0.56);
    head.rotation.x = 0.38;
    neckPivot.add(head);

    for (const ex of [-0.11, 0.11]) {
      const ear = new THREE.Mesh(horseEarGeo, coatMat);
      ear.position.set(ex, 0.94, 0.36);
      neckPivot.add(ear);
    }
    horse.add(neckPivot);

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 1.42, -0.86);
    const tail = new THREE.Mesh(horseTailGeo, darkManeMat);
    tail.position.set(0, -0.42, -0.10);
    tail.rotation.x = -0.22;
    tailPivot.add(tail);
    horse.add(tailPivot);

    animalsGroup.add(horse);
    shoreAnimals.push({
      root: horse,
      headPivot: neckPivot,
      tailPivot,
      phase,
      grazingSpeed: 1.15 + (coatIdx % 3) * 0.22,
      kind: 'horse',
    });
  };

  const spawnCowOrBuffalo = (x: number, z: number, yaw: number, isBuffalo: boolean, scale: number, phase: number) => {
    const gy = groundHeightAt(x, z);
    if (gy < 0.35 || gy > 14.5) return;
    const baseMat = isBuffalo ? buffaloMat : cowWhiteMat;
    const animal = new THREE.Group();
    animal.position.set(x, gy - 0.05, z);
    animal.rotation.y = yaw;
    animal.scale.setScalar(scale);

    const body = new THREE.Mesh(cowBodyGeo, baseMat);
    body.position.set(0, 1.18, 0);
    animal.add(body);

    if (!isBuffalo) {
      const spot = new THREE.Mesh(cowSpotGeo, cowSpotMat);
      spot.position.set(0, 1.24, 0.16);
      animal.add(spot);
    }

    for (const lx of [-0.30, 0.30]) {
      for (const lz of [-0.66, 0.66]) {
        const leg = new THREE.Mesh(cowLegGeo, baseMat);
        leg.position.set(lx, 0.44, lz);
        animal.add(leg);
      }
    }

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.26, 0.92);
    const head = new THREE.Mesh(cowHeadGeo, isBuffalo ? buffaloMat : cowSpotMat);
    head.position.set(0, 0.08, 0.26);
    head.rotation.x = 0.24;
    headPivot.add(head);

    for (const hx of [-0.26, 0.26]) {
      const horn = new THREE.Mesh(cowHornGeo, hornMat);
      horn.position.set(hx, 0.34, 0.18);
      horn.rotation.z = hx > 0 ? -0.68 : 0.68;
      horn.rotation.x = isBuffalo ? -0.35 : 0.15;
      headPivot.add(horn);
    }
    animal.add(headPivot);

    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 1.32, -0.92);
    const tail = new THREE.Mesh(horseTailGeo, isBuffalo ? buffaloMat : cowSpotMat);
    tail.scale.set(0.65, 0.72, 0.65);
    tail.position.set(0, -0.32, -0.05);
    tailPivot.add(tail);
    animal.add(tailPivot);

    animalsGroup.add(animal);
    shoreAnimals.push({
      root: animal,
      headPivot,
      tailPivot,
      phase,
      grazingSpeed: 0.95,
      kind: 'cow',
    });
  };

  const spawnGoat = (x: number, z: number, yaw: number, coatIdx: number, scale: number, phase: number) => {
    const gy = groundHeightAt(x, z);
    if (gy < 0.35 || gy > 14.5) return;
    const coatMat = goatCoatMats[coatIdx % goatCoatMats.length];
    const goat = new THREE.Group();
    goat.position.set(x, gy - 0.04, z);
    goat.rotation.y = yaw;
    goat.scale.setScalar(scale);

    const body = new THREE.Mesh(goatBodyGeo, coatMat);
    body.position.set(0, 0.72, 0);
    goat.add(body);

    for (const lx of [-0.16, 0.16]) {
      for (const lz of [-0.32, 0.32]) {
        const leg = new THREE.Mesh(goatLegGeo, coatMat);
        leg.position.set(lx, 0.28, lz);
        goat.add(leg);
      }
    }

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.84, 0.46);
    const head = new THREE.Mesh(goatHeadGeo, coatMat);
    head.position.set(0, 0.12, 0.18);
    head.rotation.x = 0.22;
    headPivot.add(head);
    for (const hx of [-0.09, 0.09]) {
      const horn = new THREE.Mesh(horseEarGeo, hornMat);
      horn.position.set(hx, 0.28, 0.12);
      horn.rotation.x = -0.25;
      headPivot.add(horn);
    }
    goat.add(headPivot);

    animalsGroup.add(goat);
    shoreAnimals.push({
      root: goat,
      headPivot,
      tailPivot: null,
      phase,
      grazingSpeed: 1.5,
      kind: 'goat',
    });
  };

  const spawnShoreDuck = (x: number, z: number, yaw: number, phase: number) => {
    const gy = groundHeightAt(x, z);
    if (gy < 0.05 || gy > 4.2) return;
    const duck = new THREE.Group();
    duck.position.set(x, gy + 0.14, z);
    duck.rotation.y = yaw;
    duck.scale.setScalar(1.35);

    const body = new THREE.Mesh(duckBodyGeo, duckWhiteMat);
    body.position.set(0, 0.16, 0);
    duck.add(body);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.28, 0.32);
    const neck = new THREE.Mesh(duckNeckGeo, duckWhiteMat);
    neck.position.set(0, 0.18, 0.05);
    neck.rotation.x = 0.18;
    headPivot.add(neck);
    const head = new THREE.Mesh(duckHeadGeo, duckWhiteMat);
    head.position.set(0, 0.38, 0.12);
    headPivot.add(head);
    const beak = new THREE.Mesh(duckBeakGeo, duckBeakMat);
    beak.position.set(0, 0.36, 0.30);
    headPivot.add(beak);
    duck.add(headPivot);

    animalsGroup.add(duck);
    shoreAnimals.push({
      root: duck,
      headPivot,
      tailPivot: null,
      phase,
      grazingSpeed: 2.3,
      kind: 'duck',
    });
  };

  // Place guaranteed visible shoreline herds of Horses, Cows/Buffalo, Goats & Lakeside Ducks dynamically per track
  const pastureSpots: { sampleIdx: number; side: 1 | -1; distOut: number; herd: 'horse' | 'cow' | 'goat' | 'duck' }[] = [
    { sampleIdx: 10, side: 1, distOut: 16, herd: 'horse' },
    { sampleIdx: 24, side: -1, distOut: 18, herd: 'horse' },
    { sampleIdx: 68, side: 1, distOut: 17, herd: 'horse' },
    { sampleIdx: 120, side: -1, distOut: 18, herd: 'horse' },
    { sampleIdx: 178, side: 1, distOut: 17, herd: 'horse' },
    { sampleIdx: 42, side: 1, distOut: 19, herd: 'cow' },
    { sampleIdx: 96, side: -1, distOut: 18, herd: 'cow' },
    { sampleIdx: 152, side: 1, distOut: 18, herd: 'cow' },
    { sampleIdx: 18, side: -1, distOut: 16, herd: 'goat' },
    { sampleIdx: 82, side: 1, distOut: 17, herd: 'goat' },
    { sampleIdx: 140, side: -1, distOut: 16, herd: 'goat' },
    { sampleIdx: 204, side: 1, distOut: 17, herd: 'goat' },
    { sampleIdx: 14, side: 1, distOut: 10, herd: 'duck' },
    { sampleIdx: 56, side: -1, distOut: 11, herd: 'duck' },
    { sampleIdx: 110, side: 1, distOut: 10, herd: 'duck' },
    { sampleIdx: 190, side: -1, distOut: 10, herd: 'duck' },
  ];

  const rebuildShoreAnimals = (trackId: number) => {
    animalsGroup.clear();
    shoreAnimals.length = 0;
    const animalRand = seededRandom(71829 + trackId * 251);

    for (let h = 0; h < 3; h++) {
      const ang = h * 2.1 + 0.4;
      spawnHorse(
        activeIslandCenter.x + Math.cos(ang) * Math.min(9.5, activeIslandRadius * 0.48),
        activeIslandCenter.y + Math.sin(ang) * Math.min(9.5, activeIslandRadius * 0.48),
        ang + 1.4,
        h,
        1.38 + (h % 2) * 0.14,
        h * 1.7
      );
    }

    pastureSpots.forEach((spot, sIdx) => {
      const s = samples[spot.sampleIdx % SAMPLE_COUNT];
      const baseOffset = s.halfWidth + spot.distOut;
      // Pick the dry outer shoreline side automatically (avoiding the open inner lake water)
      const testX = s.pos.x + s.right.x * (spot.side * baseOffset);
      const testZ = s.pos.z + s.right.z * (spot.side * baseOffset);
      const resolvedSide = groundHeightAt(testX, testZ) >= 0.25 ? spot.side : -spot.side;
      const count = spot.herd === 'horse' ? 2 : 3;
      for (let k = 0; k < count; k++) {
        const jitterSide = (animalRand() - 0.5) * 9.0;
        const jitterAlong = (animalRand() - 0.5) * 14.0;
        const ax = s.pos.x + s.right.x * (resolvedSide * (baseOffset + jitterSide)) + s.tangent.x * jitterAlong;
        const az = s.pos.z + s.right.z * (resolvedSide * (baseOffset + jitterSide)) + s.tangent.z * jitterAlong;
        const toLakeYaw = Math.atan2(s.pos.x - ax, s.pos.z - az) + (animalRand() - 0.5) * 1.4;
        const phase = animalRand() * Math.PI * 2;

        if (spot.herd === 'horse') {
          spawnHorse(ax, az, toLakeYaw, sIdx + k, 1.35 + animalRand() * 0.22, phase);
        } else if (spot.herd === 'cow') {
          spawnCowOrBuffalo(ax, az, toLakeYaw, (sIdx + k) % 2 === 1, 1.28 + animalRand() * 0.18, phase);
        } else if (spot.herd === 'goat') {
          spawnGoat(ax, az, toLakeYaw, sIdx + k, 1.25 + animalRand() * 0.2, phase);
        } else {
          spawnShoreDuck(ax, az, toLakeYaw, phase);
        }
      }
    });
    applyShadowFlags(animalsGroup, realShadowsActive, realShadowsActive);
  };
  group.add(animalsGroup);

  /**
   * Builds & updates full-world GPU-instanced directional shadows for EVERY tree (up to 440)
   * and EVERY building/landmark (Bendungan dam + tower, Start/Finish arch, Floating Pier,
   * Tribun Utama & VIP grandstands, and all Javanese lakeside gazebos), aligned to the exact
   * sun direction and terrain hillside slope normal.
   */
  const rebuildProjectedShadows = () => {
    projectedShadowsGroup.clear();
    treeShadowInst = null;
    buildingShadowInst = null;

    const sunHoriz = Math.hypot(currentSunDir.x, currentSunDir.z);
    const castX = -currentSunDir.x / Math.max(0.001, sunHoriz);
    const castZ = -currentSunDir.z / Math.max(0.001, sunHoriz);
    const sunElev = Math.max(0.28, currentSunDir.y);
    const stretch = THREE.MathUtils.clamp(sunHoriz / sunElev, 0.35, 2.15);
    const castYaw = Math.atan2(castX, castZ);

    // 1. All Tropical Trees (1 single InstancedMesh draw call across the entire lake)
    const validTreeShadows: { sx: number; sz: number; w: number; l: number }[] = [];
    for (let i = 0; i < treeShadowCasters.length; i++) {
      const tp = treeShadowCasters[i];
      const shadowW = tp.w * 0.94;
      const shadowL = tp.w * 0.56 + tp.h * 0.62 * stretch;
      const shiftDist = shadowL * 0.40;
      const sx = tp.x + castX * shiftDist;
      const sz = tp.z + castZ * shiftDist;
      // Never project flat hillside tree shadow quads onto or over the 3D Bendungan dam complex
      if (sx > -368 && sx < 248 && sz > -518 && sz < -412) continue;
      validTreeShadows.push({ sx, sz, w: shadowW, l: shadowL });
    }
    if (validTreeShadows.length > 0) {
      const tInst = new THREE.InstancedMesh(
        shadowPlaneGeo,
        treeShadowMat,
        validTreeShadows.length
      );
      tInst.name = 'Instanced_Tree_Shadows';
      tInst.renderOrder = 3;
      tInst.frustumCulled = false;

      for (let i = 0; i < validTreeShadows.length; i++) {
        const ts = validTreeShadows[i];
        const mat = composeGroundAlignedShadowMatrix(ts.sx, ts.sz, castX, castZ, ts.w, ts.l, false);
        tInst.setMatrixAt(i, mat);
      }
      tInst.instanceMatrix.needsUpdate = true;
      treeShadowInst = tInst;
      projectedShadowsGroup.add(tInst);
    }

    // 2. All Buildings & Landmark Structures (In-Water Intake Tower, Start Arch, Pier, Grandstands, Gazebos)
    const buildings: BuildingShadowCaster[] = [...gazeboShadowCasters];

    // Helper: transform local coordinates of a rotated/scaled parent group into world XZ
    const addLocalBuilding = (
      parentPos: THREE.Vector3,
      parentYaw: number,
      parentScaleX: number,
      lx: number,
      lz: number,
      width: number,
      depth: number,
      height: number,
      onWater = false,
      parentScaleZ = 1
    ) => {
      const cosY = Math.cos(parentYaw);
      const sinY = Math.sin(parentYaw);
      const sx = lx * parentScaleX;
      const sz = lz * parentScaleZ;
      const wx = parentPos.x + sx * cosY + sz * sinY;
      const wz = parentPos.z - sx * sinY + sz * cosY;
      buildings.push({
        x: wx,
        z: wz,
        width: width * parentScaleX,
        depth: depth * parentScaleZ,
        height,
        yaw: parentYaw,
        onWater,
      });
    };

    // Bendungan Waduk Logung: only project flat water shadow for the standalone in-water Intake Tower.
    // Elevated 3D structures (rockfill dam embankment, spillway, towers & Joglo) use real GPU shadows
    // without flat ground-aligned shadow planes that would tilt/float above the dam crest.
    const damScale = damGroup.scale.x || 1;
    for (const fp of damShadowFootprints) {
      if (!fp.onWater) continue;
      addLocalBuilding(
        damGroup.position,
        damGroup.rotation.y,
        damScale,
        fp.lx,
        fp.lz,
        fp.width,
        fp.depth,
        fp.height * damScale,
        true,
        damScale
      );
    }

    // Start/Finish Arch, Floating Tourist Pier, Tribun Penonton Utama & Tribun Penonton VIP
    const sgScaleX = startGateGroup.scale.x || 1;
    const sgYaw = startGateGroup.rotation.y;
    const sgPos = startGateGroup.position;
    addLocalBuilding(sgPos, sgYaw, sgScaleX, -archSpan * 0.5, 0, 4.8, 6.8, archHeight, true);
    addLocalBuilding(sgPos, sgYaw, sgScaleX, archSpan * 0.5, 0, 4.8, 6.8, archHeight, true);
    addLocalBuilding(sgPos, sgYaw, sgScaleX, 0, 0, archSpan + 2.5, 3.8, archHeight + 1.5, true);
    addLocalBuilding(sgPos, sgYaw, sgScaleX, -(archSpan * 0.5 + 10.5), 18, 7.6, 34.5, 2.8, true);
    for (const rec of grandstandRecords) {
      buildings.push({
        x: rec.worldX,
        z: rec.worldZ,
        width: rec.depthX + 3.2,
        depth: rec.lengthZ + 1.0,
        height: rec.height,
        yaw: rec.worldYaw,
        onWater: false,
      });
    }

    if (buildings.length > 0) {
      // Two shadow quads per building: (0) soft grounded base AO shadow + (1) sun-cast directional shadow
      const bInst = new THREE.InstancedMesh(
        shadowPlaneGeo,
        buildingShadowMat,
        buildings.length * 2
      );
      bInst.name = 'Instanced_Building_Shadows';
      bInst.renderOrder = 3;
      bInst.frustumCulled = false;

      let idx = 0;
      for (const b of buildings) {
        // A. Grounded contact/AO shadow beneath building footprint
        const bDirX = Math.sin(b.yaw);
        const bDirZ = Math.cos(b.yaw);
        const baseMat = composeGroundAlignedShadowMatrix(
          b.x,
          b.z,
          bDirX,
          bDirZ,
          b.width * 1.12,
          b.depth * 1.12,
          Boolean(b.onWater)
        );
        bInst.setMatrixAt(idx++, baseMat);

        // B. Sun-direction-aligned projected shadow extending away from the sun
        const cosRel = Math.abs(Math.cos(b.yaw - castYaw));
        const sinRel = Math.abs(Math.sin(b.yaw - castYaw));
        const projW = b.width * cosRel + b.depth * sinRel;
        const projFootprintD = b.depth * cosRel + b.width * sinRel;
        const castLen = Math.min(48, b.height * 0.72 * stretch);
        const totalL = projFootprintD * 0.85 + castLen;
        const shiftDist = castLen * 0.52;
        const sx = b.x + castX * shiftDist;
        const sz = b.z + castZ * shiftDist;

        const castMat = composeGroundAlignedShadowMatrix(
          sx,
          sz,
          castX,
          castZ,
          projW * 1.04,
          totalL,
          Boolean(b.onWater)
        );
        bInst.setMatrixAt(idx++, castMat);
      }
      bInst.instanceMatrix.needsUpdate = true;
      buildingShadowInst = bInst;
      projectedShadowsGroup.add(bInst);
    }

    projectedShadowsGroup.visible = projectedShadowsEnabled;
  };

  // Build initial active track layout & shoreline props
  rebuildTrackCourse(activeTrackId);
  rebuildTrees(activeTrackId);
  rebuildShoreProps(activeTrackId);
  rebuildShoreAnimals(activeTrackId);
  rebuildLandmarks();
  rebuildProjectedShadows();

  // 15. GPS Waypoint Pillar Beacon (visible when player marks a destination on Full Map)
  const gpsBeacon = new THREE.Group();
  gpsBeacon.name = 'GPS_Waypoint_Beacon';
  gpsBeacon.visible = false;
  const gpsBeamGeo = trackGeo(new THREE.CylinderGeometry(1.1, 2.2, 42, 12, 1, true));
  const gpsBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const gpsBeam = new THREE.Mesh(gpsBeamGeo, gpsBeamMat);
  gpsBeam.position.y = 21;
  gpsBeacon.add(gpsBeam);

  const gpsRingGeo = trackGeo(new THREE.TorusGeometry(4.2, 0.35, 8, 24));
  const gpsRingMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.85 })
  );
  const gpsRing = new THREE.Mesh(gpsRingGeo, gpsRingMat);
  gpsRing.rotation.x = Math.PI / 2;
  gpsRing.position.y = 1.2;
  gpsBeacon.add(gpsRing);
  group.add(gpsBeacon);

  const setGpsWaypoint = (x: number | null, z: number | null) => {
    if (x === null || z === null) {
      gpsBeacon.visible = false;
    } else {
      gpsBeacon.position.set(x, 0, z);
      gpsBeacon.visible = true;
    }
  };

  // 16. 3D Instanced Tropical Rain System (active when weather === 'rain')
  const rainCount = isSoftwareGl ? 140 : 320;
  const rainGeo = trackGeo(new THREE.BoxGeometry(0.05, 1.85, 0.05));
  const rainMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#cfe8f8',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  const rainInst = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
  rainInst.visible = false;
  rainInst.frustumCulled = false;
  rainInst.name = 'Weather_Rain_System';

  const rainDrops: { ox: number; oy: number; oz: number; speed: number }[] = [];
  const rainRand = seededRandom(99412);
  for (let i = 0; i < rainCount; i++) {
    rainDrops.push({
      ox: (rainRand() - 0.5) * 95,
      oy: rainRand() * 38,
      oz: (rainRand() - 0.5) * 95,
      speed: 28 + rainRand() * 14,
    });
  }
  group.add(rainInst);

  let isRaining = false;
  let isNightTime = false;
  let currentWaveAmp = 1.0;

  // 17. Dynamic Time-of-Day & Weather Environment Controller (Full-HD Atmospheric Lighting & Water Reflection Sync)
  const applyEnvironment = (
    timeOfDay: TimeOfDay,
    weather: WeatherType,
    scene: THREE.Scene,
    sunLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
    fillLight: THREE.DirectionalLight
  ) => {
    isRaining = weather === 'rain';
    isNightTime = timeOfDay === 'night';
    rainInst.visible = isRaining;
    currentWaveAmp = weather === 'rain' ? 1.55 : weather === 'cloudy' ? 1.15 : 0.95;

    let skyTint = '#dceaf5';
    let bgHex = '#4b9ad6';
    let fogHex = '#90c3dd';
    let fogDensity = 0.00032;
    let sunHex = '#faedd2';
    let sunInt = 1.52;
    let sunPos: [number, number, number] = [-185, 108, 155];
    let hemiSky = '#badcf2';
    let hemiGround = '#2a5640';
    let hemiInt = 0.72;
    let waterHex = '#c2dce6';
    let skyReflectHex = '#68aed9';
    let deepWaterHex = '#083a4a';
    let celestialHex = '#f5e4bc';
    let celestialOpacity = 0.46;
    let celestialSize = 215;

    if (timeOfDay === 'morning') {
      skyTint = '#e8d8c5';
      bgHex = '#80b6d4';
      fogHex = '#b5d1e0';
      fogDensity = 0.00055;
      sunHex = '#f7dbb0';
      sunInt = 1.42;
      sunPos = [210, 86, 135];
      hemiSky = '#c4dff0';
      hemiGround = '#2e5945';
      hemiInt = 0.68;
      waterHex = '#c8d4cc';
      skyReflectHex = '#9bbfd4';
      deepWaterHex = '#0a3d4d';
      celestialHex = '#f2d39c';
      celestialOpacity = 0.48;
      celestialSize = 235;
    } else if (timeOfDay === 'sunset') {
      // Reddish-crimson tropical sunset over Bendung Logung with comfortable bright gameplay visibility
      skyTint = '#ffe6dc';
      bgHex = '#c94c42';
      fogHex = '#d9725c';
      fogDensity = 0.00044;
      sunHex = '#ff9c6e';
      sunInt = 1.48;
      sunPos = [-235, 52, 95];
      hemiSky = '#f2987e';
      hemiGround = '#334540';
      hemiInt = 0.74;
      waterHex = '#cfa698';
      skyReflectHex = '#db6c5a';
      deepWaterHex = '#122e3d';
      celestialHex = '#ff8452';
      celestialOpacity = 0.56;
      celestialSize = 265;
    } else if (timeOfDay === 'night') {
      skyTint = '#d8e5f8';
      bgHex = '#0d1b36';
      fogHex = '#15294c';
      fogDensity = 0.00028;
      sunHex = '#bdd8ff';
      sunInt = 1.18;
      sunPos = [165, 120, 175];
      hemiSky = '#5b86c9';
      hemiGround = '#223b54';
      hemiInt = 0.90;
      waterHex = '#6c92b8';
      skyReflectHex = '#2c538a';
      deepWaterHex = '#0c2742';
      celestialHex = '#d8e8ff';
      celestialOpacity = 0.68;
      celestialSize = 220;
    }

    if (weather === 'cloudy') {
      fogDensity *= timeOfDay === 'night' ? 1.18 : 1.32;
      sunInt *= timeOfDay === 'night' ? 0.82 : 0.76;
      skyTint = timeOfDay === 'night' ? '#a6bce0' : timeOfDay === 'sunset' ? '#dbaaa0' : '#bcccd9';
      fogHex = timeOfDay === 'night' ? '#15243e' : timeOfDay === 'sunset' ? '#b8766a' : '#9eb5c2';
      bgHex = fogHex;
      waterHex = timeOfDay === 'night' ? '#56799c' : '#c2d4dd';
      skyReflectHex = timeOfDay === 'night' ? '#264470' : '#98b2bf';
      celestialOpacity *= 0.42;
    } else if (weather === 'rain') {
      fogDensity *= timeOfDay === 'night' ? 1.35 : 1.72;
      sunInt *= timeOfDay === 'night' ? 0.72 : 0.62;
      skyTint = timeOfDay === 'night' ? '#859ec4' : timeOfDay === 'sunset' ? '#a87872' : '#859bab';
      fogHex = timeOfDay === 'night' ? '#121f36' : timeOfDay === 'sunset' ? '#8a5955' : '#738b9e';
      bgHex = fogHex;
      waterHex = timeOfDay === 'night' ? '#486a8c' : '#99acb8';
      skyReflectHex = timeOfDay === 'night' ? '#1f385e' : '#70889c';
      celestialOpacity *= 0.22;
    }

    const targetSkyTex =
      timeOfDay === 'night'
        ? nightSkyTex
        : timeOfDay === 'sunset'
        ? sunsetSkyTex
        : skyTex;
    if (skyMat.map !== targetSkyTex) {
      skyMat.map = targetSkyTex;
      skyMat.needsUpdate = true;
    }

    skyMat.color.set(skyTint);
    // Sync distant Gunung Muria & floating highland mist with time-of-day and weather
    const muriaTintHex =
      timeOfDay === 'night'
        ? '#3b5c8c'
        : timeOfDay === 'sunset'
        ? '#e08982'
        : timeOfDay === 'morning'
        ? '#d4e6f5'
        : weather === 'rain'
        ? '#96acc0'
        : weather === 'cloudy'
        ? '#bfd0de'
        : '#ffffff';
    muriaMassifMat.color.set(muriaTintHex);
    const mistHex =
      timeOfDay === 'night'
        ? '#3d5c8f'
        : timeOfDay === 'sunset'
        ? '#f5a392'
        : timeOfDay === 'morning'
        ? '#f7efe4'
        : weather === 'rain'
        ? '#96aab8'
        : '#e8f4ff';
    muriaMistMat.color.set(mistHex);
    muriaMistMat.opacity =
      timeOfDay === 'night'
        ? 0.28
        : timeOfDay === 'morning'
        ? 0.72
        : timeOfDay === 'sunset'
        ? 0.58
        : weather === 'rain'
        ? 0.65
        : 0.56;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(fogHex, fogDensity);
    sunLight.color.set(sunHex);
    sunLight.intensity = sunInt;
    sunLight.position.set(sunPos[0], sunPos[1], sunPos[2]);
    hemiLight.color.set(hemiSky);
    hemiLight.groundColor.set(hemiGround);
    hemiLight.intensity = hemiInt;
    fillLight.color.set(
      timeOfDay === 'night' ? '#7ba7e0' : timeOfDay === 'sunset' ? '#f09c86' : '#9ed4f5'
    );
    fillLight.intensity = timeOfDay === 'night' ? 0.58 : timeOfDay === 'sunset' ? 0.38 : 0.34;
    waterMat.color.set(waterHex);

    // Sync Ultra-HD Water Fresnel, Depth, Rain Ripples, Terrain Aerial Haze, Muria Massif & Foliage Shaders
    const sunDirNorm = new THREE.Vector3(sunPos[0], sunPos[1], sunPos[2]).normalize();
    currentSunDir.copy(sunDirNorm);
    const sunScalar =
      timeOfDay === 'night'
        ? weather === 'rain'
          ? 0.68
          : weather === 'cloudy'
          ? 0.80
          : 1.0
        : weather === 'rain'
        ? 0.30
        : weather === 'cloudy'
        ? 0.55
        : 0.98;
    waterWaveUniforms.uSunDir.value.copy(sunDirNorm);
    waterWaveUniforms.uSunColor.value.set(sunHex).multiplyScalar(sunScalar);
    waterWaveUniforms.uSkyReflectColor.value.set(skyReflectHex);
    waterWaveUniforms.uDeepWaterColor.value.set(deepWaterHex);
    waterWaveUniforms.uRainIntensity.value = weather === 'rain' ? 1.0 : 0.0;
    const cloudSh =
      timeOfDay === 'night'
        ? 0.08
        : weather === 'rain'
        ? 0.06
        : weather === 'cloudy'
        ? 0.24
        : 0.20;
    waterWaveUniforms.uCloudShadowStrength.value = cloudSh;
    terrainShaderUniforms.uCloudShadowStrength.value = cloudSh;
    terrainShaderUniforms.uSunDir.value.copy(sunDirNorm);
    terrainShaderUniforms.uSunColor.value.set(sunHex).multiplyScalar(sunScalar);
    terrainShaderUniforms.uHazeColor.value.set(fogHex);
    terrainShaderUniforms.uRainWetness.value = weather === 'rain' ? 1.0 : 0.0;
    terrainShaderUniforms.uAerialStrength.value =
      timeOfDay === 'night'
        ? 0.24
        : timeOfDay === 'morning'
        ? 0.44
        : timeOfDay === 'sunset'
        ? 0.46
        : weather === 'rain'
        ? 0.52
        : 0.34;

    muriaUniforms.uSunDir.value.copy(sunDirNorm);
    muriaUniforms.uSunColor.value.set(sunHex).multiplyScalar(sunScalar);
    muriaUniforms.uHazeColor.value.set(fogHex);
    muriaUniforms.uCloudShadowStrength.value = cloudSh;

    treeWindUniforms.uSunDir.value.copy(sunDirNorm);
    treeWindUniforms.uSunColor.value.set(sunHex).multiplyScalar(sunScalar);
    treeWindUniforms.uWindStrength.value =
      weather === 'rain' ? 2.15 : weather === 'cloudy' ? 1.35 : 0.95;

    // Sync Bendung Logung dam night lamps, Joglo architectural window glow, rain wetness & hillside billboard uplight
    setDamEnvironmentState(timeOfDay, weather);
    hillSignFrontMat.emissiveIntensity =
      timeOfDay === 'night' ? 0.92 : timeOfDay === 'sunset' ? 0.36 : weather === 'rain' ? 0.22 : 0.04;

    // Sync real-time water shadow darkness & tint with time-of-day & weather
    let shadowOp =
      timeOfDay === 'sunset'
        ? 0.58
        : timeOfDay === 'morning'
        ? 0.54
        : timeOfDay === 'night'
        ? 0.30
        : 0.56;
    if (weather === 'cloudy') shadowOp *= 0.52;
    else if (weather === 'rain') shadowOp *= 0.28;
    currentShadowOpacity = shadowOp;
    const shadowColorHex =
      timeOfDay === 'sunset'
        ? '#140c18'
        : timeOfDay === 'night'
        ? '#020612'
        : '#031724';
    shadowCatcherMat.opacity = shadowOp;
    shadowCatcherMat.color.set(shadowColorHex);
    treeShadowMat.color.set(shadowColorHex);
    treeShadowMat.opacity = THREE.MathUtils.clamp(shadowOp * 0.82, 0.14, 0.52);
    buildingShadowMat.color.set(shadowColorHex);
    buildingShadowMat.opacity = THREE.MathUtils.clamp(shadowOp * 0.88, 0.16, 0.56);
    rebuildProjectedShadows();

    celestialSprite.position.set(
      45 + sunDirNorm.x * 1240,
      Math.max(92, sunDirNorm.y * 1240),
      -25 + sunDirNorm.z * 1240
    );
    celestialMat.color.set(celestialHex);
    celestialMat.opacity = celestialOpacity;
    celestialSprite.scale.set(celestialSize, celestialSize, 1);

    // Sync glowing Full Moon disc in Night mode (softly dimmed during cloudy/rain)
    moonSprite.visible = timeOfDay === 'night';
    moonSprite.position.set(
      45 + sunDirNorm.x * 1200,
      Math.max(105, sunDirNorm.y * 1200),
      -25 + sunDirNorm.z * 1200
    );
    moonMat.opacity = weather === 'rain' ? 0.35 : weather === 'cloudy' ? 0.68 : 0.96;
    moonSprite.scale.set(158, 158, 1);

    // Subtle atmospheric solar scatter & natural 3D drifting cumulus cloud tinting (comfortable, zero glare)
    sunScatterSprite.position.copy(celestialSprite.position);
    sunScatterMat.color.set(celestialHex);
    sunScatterMat.opacity =
      timeOfDay === 'sunset'
        ? celestialOpacity * 0.14
        : timeOfDay === 'morning'
        ? celestialOpacity * 0.11
        : timeOfDay === 'night'
        ? celestialOpacity * 0.08
        : celestialOpacity * 0.08;
    sunScatterSprite.scale.set(celestialSize * 1.55, celestialSize * 1.55, 1);

    // Sync Volumetric Sun Shafts (God Rays) gently so they never cause eye strain
    sunShaftsGroup.position.copy(celestialSprite.position);
    sunShaftsGroup.lookAt(45, 34, -25);
    const shaftColor =
      timeOfDay === 'sunset'
        ? '#f0a663'
        : timeOfDay === 'morning'
        ? '#edd7ab'
        : timeOfDay === 'night'
        ? '#8cb0e0'
        : '#ede2c7';
    sunShaftBaseOpacity =
      weather === 'rain'
        ? 0.0
        : weather === 'cloudy'
        ? 0.015
        : timeOfDay === 'sunset'
        ? 0.075
        : timeOfDay === 'morning'
        ? 0.055
        : timeOfDay === 'night'
        ? 0.035
        : 0.042;
    sunShaftsGroup.visible = sunShaftBaseOpacity > 0.005;
    sunShaftMats.forEach((m, idx) => {
      m.color.set(shaftColor);
      m.opacity = sunShaftBaseOpacity * sunShaftSpecs[idx].baseOp;
    });

    let cloudHex = '#eef4fa';
    let cloudOp = 0.48;
    if (timeOfDay === 'morning') {
      cloudHex = '#f5e4d0';
      cloudOp = 0.52;
    } else if (timeOfDay === 'sunset') {
      cloudHex = '#f09b6c';
      cloudOp = 0.58;
    } else if (timeOfDay === 'night') {
      cloudHex = '#233457';
      cloudOp = 0.26;
    }
    if (weather === 'cloudy') {
      cloudHex = timeOfDay === 'night' ? '#192640' : '#b8c8d4';
      cloudOp = timeOfDay === 'night' ? 0.36 : 0.68;
    } else if (weather === 'rain') {
      cloudHex = timeOfDay === 'night' ? '#10192b' : '#738796';
      cloudOp = timeOfDay === 'night' ? 0.42 : 0.76;
    }
    cloudSpriteMat.color.set(cloudHex);
    cloudSpriteMat.opacity = cloudOp;
  };

  // Update per-frame water drift + sky drift + mountain mist + 3D drifting clouds + beacon + rain animation
  const update = (
    time: number,
    dt: number,
    activeCheckpointIdx: number,
    showRaceBeacon: boolean,
    focusPos?: THREE.Vector3
  ) => {
    const waveSpeed = isRaining ? 1.55 : 1.0;
    waterWaveUniforms.uWaveTime.value = time;
    waterWaveUniforms.uWaveAmp.value = currentWaveAmp;
    terrainShaderUniforms.uCloudTime.value = time;
    muriaUniforms.uTime.value = time;
    treeWindUniforms.uTime.value = time;
    waterTex.offset.x = (time * 0.015 * waveSpeed) % 2;
    waterTex.offset.y = (time * 0.009 * waveSpeed) % 2;
    waterBump.offset.x = (-time * 0.021 * waveSpeed) % 2;
    waterBump.offset.y = (time * 0.013 * waveSpeed) % 2;

    skyDome.rotation.y += dt * (isNightTime ? 0.0014 : 0.0042);
    if (muriaMistMat.map) {
      muriaMistMat.map.offset.x = (muriaMistMat.map.offset.x + dt * 0.0075) % 1;
    }

    // Keep the wave-synced water shadow catcher smoothly centered above wave crests (zero Z-fighting flicker)
    if (focusPos && waterShadowCatcher.visible) {
      waterShadowCatcher.position.set(focusPos.x, 0.14, focusPos.z);
    }

    // Gentle breathing shimmer on volumetric sunbeams (cinema-lens atmosphere)
    if (sunShaftsGroup.visible) {
      for (let i = 0; i < sunShaftMats.length; i++) {
        const pulse = 0.84 + 0.16 * Math.sin(time * (0.45 + i * 0.12) + i * 1.7);
        sunShaftMats[i].opacity = sunShaftBaseOpacity * sunShaftSpecs[i].baseOp * pulse;
      }
    }

    // Drift 3D volumetric cumulus clouds gently across Expanded Waduk Logung
    const windMult = isRaining ? 2.1 : 1.0;
    for (let i = 0; i < driftingClouds.length; i++) {
      const cl = driftingClouds[i];
      cl.sprite.position.x += cl.speedX * windMult * dt;
      cl.sprite.position.z += cl.speedZ * windMult * dt;
      cl.sprite.position.y = cl.baseY + Math.sin(time * 0.25 + cl.phase) * 2.6;
      if (cl.sprite.position.x > 1060) cl.sprite.position.x = -960;
      if (cl.sprite.position.z > 980) cl.sprite.position.z = -1020;
      if (cl.sprite.position.z < -1020) cl.sprite.position.z = 980;
    }

    activeBeacon.visible = showRaceBeacon;
    if (showRaceBeacon && checkpoints.length > 0) {
      const cp = checkpoints[activeCheckpointIdx % checkpoints.length];
      if (cp) {
        activeBeacon.position.set(
          cp.position.x,
          11.8 + Math.sin(time * 3.8) * 1.35,
          cp.position.z
        );
        activeBeacon.rotation.y += dt * 2.2;
      }
    }

    if (gpsBeacon.visible) {
      gpsRing.scale.setScalar(1.0 + Math.sin(time * 3.4) * 0.14);
    }

    for (let i = 0; i < boostPads.length; i++) {
      const star = boostPads[i];
      if (star.cooldown > 0) {
        star.cooldown = Math.max(0, star.cooldown - dt);
        star.mesh.visible = star.cooldown <= 0;
      }
      if (star.mesh.visible) {
        star.mesh.position.y = 2.25 + Math.sin(time * 3.1 + i * 1.1) * 0.36;
        star.mesh.rotation.y += dt * 2.35;
      }
    }

    for (let i = 0; i < flyingBirds.length; i++) {
      const b = flyingBirds[i];
      b.angle += b.angSpeed * dt;
      const cosA = Math.cos(b.angle);
      const sinA = Math.sin(b.angle);
      const bx = b.cx + cosA * b.rx;
      const bz = b.cz + sinA * b.rz;
      const by = b.baseY + Math.sin(time * 0.85 + b.flapPhase) * b.bobAmp;

      const vx = -sinA * b.rx * b.angSpeed;
      const vz = cosA * b.rz * b.angSpeed;
      const heading = Math.atan2(vx, vz);

      b.root.position.set(bx, by, bz);
      b.root.rotation.set(
        Math.cos(time * 0.85 + b.flapPhase) * 0.08,
        heading,
        b.angSpeed > 0 ? 0.22 : -0.22
      );

      const glideFactor = Math.sin(time * 0.55 + b.flapPhase) > 0.55 ? 0.16 : 1.0;
      const wingAngle = Math.sin(time * b.flapSpeed + b.flapPhase) * 0.62 * glideFactor;
      b.leftWing.rotation.z = wingAngle;
      b.rightWing.rotation.z = -wingAngle;
    }

    {
      const hoverSec = 3.2;
      const travelSec = 8.2;
      const legSec = hoverSec + travelSec;
      const totalCycle = legSec * heliWaypoints.length;
      const cycleT = time % totalCycle;
      const legIdx = Math.floor(cycleT / legSec);
      const legLocalT = cycleT - legIdx * legSec;

      const wpFrom = heliWaypoints[legIdx];
      const wpTo = heliWaypoints[(legIdx + 1) % heliWaypoints.length];

      let pitchTarget = 0;
      let rollTarget = 0;

      if (legLocalT < hoverSec) {
        heliTmpPos.copy(wpFrom);
        heliTmpPos.y += Math.sin(time * 2.1) * 0.65;
        heliTmpDir.subVectors(wpTo, wpFrom);
        const nextYaw = Math.atan2(heliTmpDir.x, heliTmpDir.z);
        const turnBlend = THREE.MathUtils.smoothstep(legLocalT, hoverSec - 1.3, hoverSec);
        const dYaw = Math.atan2(Math.sin(nextYaw - heliCurrentYaw), Math.cos(nextYaw - heliCurrentYaw));
        heliCurrentYaw += dYaw * Math.min(1, dt * (1.2 + turnBlend * 3.5));
        pitchTarget = Math.sin(time * 1.4) * 0.03;
        rollTarget = Math.cos(time * 1.1) * 0.04;
      } else {
        const u = (legLocalT - hoverSec) / travelSec;
        const ease = u * u * (3 - 2 * u);
        const speedBell = Math.sin(u * Math.PI);
        heliTmpPos.lerpVectors(wpFrom, wpTo, ease);
        heliTmpPos.y += speedBell * 4.5 + Math.sin(time * 2.4) * 0.35;

        heliTmpDir.subVectors(wpTo, wpFrom);
        const travelYaw = Math.atan2(heliTmpDir.x, heliTmpDir.z);
        const dYaw = Math.atan2(Math.sin(travelYaw - heliCurrentYaw), Math.cos(travelYaw - heliCurrentYaw));
        heliCurrentYaw += dYaw * Math.min(1, dt * 4.5);

        pitchTarget = 0.16 * speedBell;
        rollTarget = THREE.MathUtils.clamp(-dYaw * 0.38, -0.22, 0.22);
      }

      heliGroup.position.copy(heliTmpPos);
      heliGroup.rotation.set(pitchTarget, heliCurrentYaw, rollTarget);
      heliMainRotor.rotation.y += dt * 24.0;
      heliTailRotor.rotation.x += dt * 36.0;
      heliStrobe.visible = Math.sin(time * 7.5) > 0.35;
    }

    {
      const planeAngle = time * 0.165 + 0.55;
      const pCx = 24;
      const pCz = -28;
      const pRx = 185;
      const pRz = 160;
      const cosP = Math.cos(planeAngle);
      const sinP = Math.sin(planeAngle);
      const px = pCx + cosP * pRx;
      const pz = pCz + sinP * pRz;
      const py = 54 + Math.sin(planeAngle * 2.0) * 4.2;

      const pVx = -sinP * pRx * 0.165;
      const pVz = cosP * pRz * 0.165;
      const pHeading = Math.atan2(pVx, pVz);

      planeGroup.position.set(px, py, pz);
      planeGroup.rotation.set(
        Math.cos(planeAngle * 2.0) * 0.04,
        pHeading,
        -0.18
      );
      planePropeller.rotation.z += dt * 38.0;

      const rPos = bannerGeoRight.attributes.position as THREE.BufferAttribute;
      const lPos = bannerGeoLeft.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i <= bannerSegs; i++) {
        const frac = i / bannerSegs;
        const ripple =
          Math.sin(frac * 9.5 - time * 9.2) * frac * 0.85 +
          Math.sin(frac * 17.0 - time * 13.5) * frac * 0.24;
        const topIdx = i * 2;
        const botIdx = i * 2 + 1;
        rPos.setX(topIdx, 0.05 + ripple);
        rPos.setX(botIdx, 0.05 + ripple * 0.94);
        lPos.setX(topIdx, -0.05 + ripple);
        lPos.setX(botIdx, -0.05 + ripple * 0.94);
      }
      rPos.needsUpdate = true;
      lPos.needsUpdate = true;
    }

    // Lively Stadium Crowd Animation: Jumping, Side Sway, Mexican Wave, Arm Waving & Clapping Balon Tepuk Thundersticks!
    for (let gIdx = 0; gIdx < grandstandRecords.length; gIdx++) {
      const bundle = grandstandRecords[gIdx].crowdBundle;
      const standCrowd = bundle.crowdList;
      for (let i = 0; i < standCrowd.length; i++) {
        const p = standCrowd[i];
        const dir = p.facingDir;

        // Rolling stadium Mexican Wave sweeping horizontally down the grandstand
        const waveCycle = Math.sin(time * 2.1 - p.seatFrac * 6.5 - p.row * 0.25);
        const mexicanWave = Math.pow(Math.max(0, waveCycle), 3.0);

        // Individual cheering bounce & torso sway
        const bounceRaw = Math.max(0, Math.sin(time * p.cheerSpeed + p.phase));
        const jump = bounceRaw * 0.16 * p.waveBias + mexicanWave * 0.34;
        const swayZ = Math.sin(time * (p.cheerSpeed * 0.5) + p.phase) * 0.085;
        const leanPitch = (bounceRaw * 0.08 + mexicanWave * 0.12) * dir;
        const headTurn = Math.sin(time * 1.45 + p.phase * 1.3) * 0.22;

        const baseX = p.x;
        const baseY = p.y + jump;
        const baseZ = p.z + swayZ;

        // Torso
        dummy.position.set(baseX, baseY + 0.34, baseZ);
        dummy.rotation.set(swayZ * 0.9, p.facingYaw, 0);
        dummy.scale.set(1, 1 + mexicanWave * 0.08, 1);
        dummy.updateMatrix();
        bundle.torsoInst.setMatrixAt(i, dummy.matrix);

        // Head & Cap/Hair
        dummy.position.set(baseX + dir * leanPitch * 0.14, baseY + 0.80, baseZ + swayZ * 0.35);
        dummy.rotation.set(0, p.facingYaw + headTurn, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bundle.headInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(baseX + dir * leanPitch * 0.14, baseY + 0.83, baseZ + swayZ * 0.35);
        dummy.updateMatrix();
        bundle.capInst.setMatrixAt(i, dummy.matrix);

        // Raised Cheering Arms (exact Euler(rx, 0, rz) math: rz leans forward toward water, rx waves & claps sideways!)
        const clapWave = Math.sin(time * (p.cheerSpeed * 1.45) + p.phase);
        const swayArm = Math.sin(time * 3.4 + p.phase + p.seatFrac * 3.0) * 0.26;
        const armRz = -(0.18 + mexicanWave * 0.14 + bounceRaw * 0.08) * dir;
        const sinArmRz = Math.sin(armRz);
        const cosArmRz = Math.cos(armRz);
        const armLen = 0.48;

        // Left arm (shoulder at -Z * dir)
        const lArmRx = (-0.36 + clapWave * 0.30 + swayArm) * dir;
        const lShX = baseX + dir * 0.04;
        const lShY = baseY + 0.56;
        const lShZ = baseZ - dir * 0.23;

        dummy.position.set(lShX, lShY, lShZ);
        dummy.rotation.set(lArmRx, 0, armRz);
        dummy.updateMatrix();
        bundle.leftArmInst.setMatrixAt(i, dummy.matrix);

        // Right arm (shoulder at +Z * dir)
        const rArmRx = (0.36 - clapWave * 0.30 + swayArm) * dir;
        const rShX = baseX + dir * 0.04;
        const rShY = baseY + 0.56;
        const rShZ = baseZ + dir * 0.23;

        dummy.position.set(rShX, rShY, rShZ);
        dummy.rotation.set(rArmRx, 0, armRz);
        dummy.updateMatrix();
        bundle.rightArmInst.setMatrixAt(i, dummy.matrix);

        // Inflatable Orange & White Balon Tepuk Thundersticks locked directly to each moving hand!
        if (p.hasSticks && p.stickIdx >= 0) {
          const lHandX = lShX - sinArmRz * armLen;
          const lHandY = lShY + cosArmRz * Math.cos(lArmRx) * armLen;
          const lHandZ = lShZ + cosArmRz * Math.sin(lArmRx) * armLen;

          dummy.position.set(lHandX, lHandY, lHandZ);
          dummy.rotation.set(lArmRx + clapWave * 0.24 * dir, 0, armRz * 0.72);
          dummy.updateMatrix();
          bundle.leftStickInst.setMatrixAt(p.stickIdx, dummy.matrix);

          const rHandX = rShX - sinArmRz * armLen;
          const rHandY = rShY + cosArmRz * Math.cos(rArmRx) * armLen;
          const rHandZ = rShZ + cosArmRz * Math.sin(rArmRx) * armLen;

          dummy.position.set(rHandX, rHandY, rHandZ);
          dummy.rotation.set(rArmRx - clapWave * 0.24 * dir, 0, armRz * 0.72);
          dummy.updateMatrix();
          bundle.rightStickInst.setMatrixAt(p.stickIdx, dummy.matrix);
        }
      }
      bundle.torsoInst.instanceMatrix.needsUpdate = true;
      bundle.headInst.instanceMatrix.needsUpdate = true;
      bundle.capInst.instanceMatrix.needsUpdate = true;
      bundle.leftArmInst.instanceMatrix.needsUpdate = true;
      bundle.rightArmInst.instanceMatrix.needsUpdate = true;
      bundle.leftStickInst.instanceMatrix.needsUpdate = true;
      bundle.rightStickInst.instanceMatrix.needsUpdate = true;
    }

    // Gentle spectator umbrella bobbing in the lower rows
    for (let u = 0; u < umbrellaNodes.length; u++) {
      const un = umbrellaNodes[u];
      un.mesh.position.y = un.baseY + Math.sin(time * 2.2 + un.phase) * 0.045;
      un.mesh.rotation.z = Math.sin(time * 1.6 + un.phase) * 0.05;
    }

    for (let i = 0; i < redWhiteFlags.length; i++) {
      const f = redWhiteFlags[i];
      f.mesh.rotation.y = f.baseYaw + Math.sin(time * 4.4 + f.phase) * 0.22;
      f.mesh.rotation.x = Math.cos(time * 3.1 + f.phase * 0.8) * 0.06;
    }

    // Bob & roll floating water obstacles; keep solid basalt rock reefs planted firmly in the lakebed
    for (let i = 0; i < floatingLogs.length; i++) {
      const obs = floatingLogs[i];
      if (obs.stationary) {
        obs.mesh.position.y = 0;
        obs.mesh.rotation.x = 0;
        obs.mesh.rotation.z = 0;
      } else {
        const wy = waveHeightAt(obs.position.x, obs.position.z, time, currentWaveAmp);
        const rollScale = obs.kind === 'fishing_cage' ? 0.35 : obs.kind === 'buoy_tower' ? 0.72 : 1.0;
        obs.mesh.position.y = wy - 0.06;
        obs.mesh.rotation.x = Math.sin(time * 1.85 + obs.phase) * 0.15 * rollScale;
        obs.mesh.rotation.z = Math.cos(time * 1.35 + obs.phase * 0.7) * 0.07 * rollScale;
      }
    }

    for (let i = 0; i < shoreAnimals.length; i++) {
      const an = shoreAnimals[i];
      const nod = Math.sin(time * an.grazingSpeed + an.phase);
      if (an.kind === 'horse') {
        const grazeDip = Math.max(0, nod) * 0.52;
        an.headPivot.rotation.x = grazeDip;
        an.headPivot.rotation.y = Math.sin(time * 0.6 + an.phase) * 0.18;
      } else if (an.kind === 'cow') {
        an.headPivot.rotation.x = Math.max(0, nod) * 0.36;
        an.headPivot.rotation.y = Math.sin(time * 0.5 + an.phase) * 0.15;
      } else if (an.kind === 'goat') {
        an.headPivot.rotation.x = Math.max(0, nod) * 0.42;
      } else {
        an.headPivot.rotation.x = nod * 0.24;
      }
      if (an.tailPivot) {
        an.tailPivot.rotation.z = Math.sin(time * 3.6 + an.phase) * 0.28;
      }
    }

    if (isRaining && focusPos) {
      const fx = focusPos.x;
      const fz = focusPos.z;
      for (let i = 0; i < rainCount; i++) {
        const drop = rainDrops[i];
        drop.oy -= drop.speed * dt;
        if (drop.oy < 0.2) {
          drop.oy = 36 + (i % 7);
        }
        dummy.position.set(fx + drop.ox, drop.oy, fz + drop.oz);
        dummy.rotation.set(0.12, 0, 0.08);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rainInst.setMatrixAt(i, dummy.matrix);
      }
      rainInst.instanceMatrix.needsUpdate = true;
    }
  };

  // Switch active circuit track (Track #1..#100) dynamically in-place without recreating WebGL context
  const loadTrack = (trackId: number) => {
    const clamped = Math.max(1, Math.min(100, Math.round(trackId)));
    rebuildSplineData(clamped);
    rebuildTerrainMesh();
    updateHillSignElevation();

    const s0 = samples[0];
    startGateGroup.position.copy(s0.pos);
    startGateGroup.rotation.y = Math.atan2(s0.tangent.x, s0.tangent.z);
    const widthScale = THREE.MathUtils.clamp(s0.halfWidth / 19.5, 0.86, 1.08);
    startGateGroup.scale.set(widthScale, 1, 1);

    updateGrandstandsForTrack();
    rebuildTrackCourse(clamped);
    rebuildTrees(clamped);
    rebuildShoreProps(clamped);
    rebuildShoreAnimals(clamped);
    rebuildLandmarks();
    rebuildProjectedShadows();

    worldApi.activeTrackId = activeTrackId;
    worldApi.curve = curve;
    worldApi.totalLength = totalLength;
  };

  const dispose = () => {
    worldDisposed = true;
    trackLocalGeos.forEach((g) => g.dispose());
    trackLocalGeos = [];
    disposableGeos.forEach((g) => g.dispose());
    disposableMats.forEach((m) => m.dispose());
    disposableTexs.forEach((t) => t.dispose());
  };

  const worldApi: WadukLogungWorld = {
    group,
    activeTrackId,
    curve,
    samples,
    totalLength,
    checkpoints,
    boostPads,
    floatingLogs,
    landmarks,
    minimapPoints,
    minimapBounds,
    activeBeacon,
    loadTrack,
    update,
    applyEnvironment,
    setGpsWaypoint,
    setStartLightState,
    getWaveAmplitude: () => currentWaveAmp,
    getSunDirection: () => currentSunDir,
    getShadowOpacity: () => currentShadowOpacity,
    setShadowsEnabled: (enabled: boolean) => {
      realShadowsActive = !isSoftwareGl && enabled;
      projectedShadowsEnabled = enabled;
      projectedShadowsGroup.visible = projectedShadowsEnabled;
      waterShadowCatcher.visible = realShadowsActive;
      waterShadowCatcher.receiveShadow = realShadowsActive;
      terrainMesh.receiveShadow = realShadowsActive;
      applyShadowFlags(damGroup, realShadowsActive, realShadowsActive);
      applyShadowFlags(hillSignGroup, realShadowsActive, realShadowsActive);
      applyShadowFlags(startGateGroup, realShadowsActive, realShadowsActive);
      applyShadowFlags(grandstandsGroup, realShadowsActive, realShadowsActive);
      for (const inst of allCrowdInsts) {
        inst.castShadow = false;
      }
      dynamicShorePropsGroup.children.forEach((ch) => {
        if (ch instanceof THREE.Group) {
          applyShadowFlags(ch, realShadowsActive, realShadowsActive);
        }
      });
    },
    setWaterReflection: (enabled: boolean) => {
      waterWaveUniforms.uReflectionStrength.value = enabled ? 0.65 : 0.16;
      waterMat.envMapIntensity = enabled ? 0.36 : 0.14;
    },
    areRealShadowsActive: () => realShadowsActive,
    groundHeightAt,
    findClosestTrackSample,
    dispose,
  };

  return worldApi;
}
