import * as THREE from 'three';
import { TimeOfDay, WeatherType } from './gameStore';
import { getTrackBlueprint, WaterObstacleKind } from './trackBlueprints';
import waterPhotoUrl from '../assets/images/reservoir_water_texture_1797097099435.jpg';
import grassPhotoUrl from '../assets/images/hillside_grass_texture_1797097120876.jpg';

const USER_SKY_PHOTO_URL = '/assets/aistudio/ilustrasi-langit_43_cd54ae5a.jpeg';

interface TreeSpeciesSpec {
  id: string;
  url: string;
  removeWhiteBg: boolean;
  cropBottomPct: number;
  clearTopLeftCorner?: boolean;
  minHeight: number;
  maxHeight: number;
  widthRatio: number;
  preferShore?: boolean;
}

const USER_TREE_SPECIES: TreeSpeciesSpec[] = [
  {
    id: 'tabebuya_yellow_dense',
    url: '/assets/aistudio/pngtree-golden-trumpet-tree-or-tabebuia-chrysantha-dense-png-image_10383995_0eef2849.png',
    removeWhiteBg: false,
    cropBottomPct: 0.02,
    minHeight: 9.0,
    maxHeight: 14.5,
    widthRatio: 1.08,
  },
  {
    id: 'tabebuya_yellow_bright',
    url: '/assets/aistudio/images__1___7__f76134bd.jpeg',
    removeWhiteBg: true,
    cropBottomPct: 0.08,
    minHeight: 8.5,
    maxHeight: 13.5,
    widthRatio: 1.05,
  },
  {
    id: 'tabebuya_pink_blossom',
    url: '/assets/aistudio/images__1___8__fdb15e42.jpeg',
    removeWhiteBg: true,
    cropBottomPct: 0.17,
    clearTopLeftCorner: true,
    minHeight: 8.5,
    maxHeight: 13.2,
    widthRatio: 1.02,
  },
  {
    id: 'banana_lush_green',
    url: '/assets/aistudio/pngtree-a-3d-render-of-lush-green-banana-tree-with-transparent-background-png-image_19775172_ae1fc823.png',
    removeWhiteBg: false,
    cropBottomPct: 0.01,
    minHeight: 4.8,
    maxHeight: 7.4,
    widthRatio: 1.04,
    preferShore: true,
  },
  {
    id: 'banana_with_fruit',
    url: '/assets/aistudio/Banana-plant-with-bananas-3D-Model_39ea33fc.webp',
    removeWhiteBg: true,
    cropBottomPct: 0.06,
    minHeight: 4.4,
    maxHeight: 6.8,
    widthRatio: 1.06,
    preferShore: true,
  },
];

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
// Circuit Control Points across Waduk Logung, Kudus (~1,280 m championship loop)
// ============================================================================
const CIRCUIT_WAYPOINTS: [number, number, number][] = [
  // Start/Finish Marina straight (heading +Z toward Bendungan)
  [0, 0, -145],
  [8, 0, -55],
  [20, 0, 50],
  // Sweeping Dam Embankment Curve (passing Bendungan Waduk Logung on the right)
  [85, 0, 145],
  [165, 0, 178],
  [235, 0, 130],
  // Teluk Muria Fast S-Curve (with Gunung Muria ridges ahead)
  [255, 0, 35],
  [195, 0, -35],
  [225, 0, -135],
  // Southern Bay Hairpin & Pulau Tengah Chicane
  [155, 0, -225],
  [45, 0, -248],
  [-85, 0, -215],
  // Western Forest Straight & Final Sweeper back to Start Marina
  [-172, 0, -135],
  [-168, 0, -25],
  [-105, 0, 40],
  [-92, 0, -68],
  [-48, 0, -165],
];

// Central scenic island coordinates (safely inside the western/southern bay loop)
const ISLAND_CENTER = new THREE.Vector2(-30, -110);
const ISLAND_RADIUS = 30;

// Secondary eastern peninsula hill separating the S-curves
const PENINSULA_CENTER = new THREE.Vector2(130, -45);
const PENINSULA_RADIUS = 44;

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
  colorTex.repeat.set(40, 40);
  colorTex.anisotropy = aniso;
  colorTex.needsUpdate = true;

  const bumpTex = loader.load(waterPhotoUrl);
  bumpTex.colorSpace = THREE.NoColorSpace;
  bumpTex.wrapS = THREE.MirroredRepeatWrapping;
  bumpTex.wrapT = THREE.MirroredRepeatWrapping;
  bumpTex.repeat.set(52, 52);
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
 * Builds a clean alpha-cutout CanvasTexture from one of the user's attached tree images.
 * Removes white studio backgrounds, corner text watermarks, and studio floor shadow discs
 * cleanly while preserving crisp blossoms and leaves with zero white halos.
 */
function createTreeCutoutTexture(
  spec: TreeSpeciesSpec,
  isSoftwareGl: boolean
): THREE.CanvasTexture {
  const size = isSoftwareGl ? 384 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    ctx.clearRect(0, 0, size, size);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    const cropH = Math.max(1, Math.round(srcH * (1 - spec.cropBottomPct)));

    // Preserve aspect ratio centered horizontally, anchored right at the ground baseline (y = size)
    const scale = Math.min(size / srcW, size / cropH);
    const drawW = Math.round(srcW * scale);
    const drawH = Math.round(cropH * scale);
    const drawX = Math.round((size - drawW) * 0.5);
    const drawY = size - drawH;

    ctx.drawImage(img, 0, 0, srcW, cropH, drawX, drawY, drawW, drawH);

    if (spec.removeWhiteBg || spec.clearTopLeftCorner) {
      const imgData = ctx.getImageData(0, 0, size, size);
      const d = imgData.data;
      const cornerMaxX = Math.round(size * 0.22);
      const cornerMaxY = Math.round(size * 0.12);

      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const idx = (y * size + x) * 4;
          if (spec.clearTopLeftCorner && x < cornerMaxX && y < cornerMaxY) {
            d[idx + 3] = 0;
            continue;
          }
          if (!spec.removeWhiteBg) continue;

          const r = d[idx];
          const g = d[idx + 1];
          const b = d[idx + 2];
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC - minC;
          const lum = (r + g + b) / 3;

          // Pure white / light gray studio backdrop -> fully transparent
          if (lum > 234 && sat < 24) {
            d[idx + 3] = 0;
          } else if (lum > 202 && sat < 34) {
            // Smooth edge fringe de-halo: softly fade alpha & gently deepen near-white rim
            const t = THREE.MathUtils.clamp((234 - lum) / 32, 0, 1);
            d[idx + 3] = Math.round(d[idx + 3] * t * t);
            d[idx] = Math.round(r * (0.72 + 0.28 * t));
            d[idx + 1] = Math.round(g * (0.72 + 0.28 * t));
            d[idx + 2] = Math.round(b * (0.72 + 0.28 * t));
          }
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    tex.needsUpdate = true;
  };
  img.src = spec.url;

  return tex;
}

/**
 * Creates a volumetric 3-plane crossed star-card tree geometry (0°, 60°, 120°)
 * with ground pivot at y = 0 and unit width/height (1.0 x 1.0) so instanced trees
 * look rich and 3D from every camera angle including overhead Drone view.
 */
function createCrossedTreeGeometry(): THREE.BufferGeometry {
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let p = 0; p < angles.length; p++) {
    const a = angles[p];
    const ca = Math.cos(a) * 0.5;
    const sa = Math.sin(a) * 0.5;
    const base = p * 4;

    // Bottom-left, bottom-right, top-right, top-left
    positions.push(-ca, 0, -sa);
    positions.push(ca, 0, sa);
    positions.push(ca, 1, sa);
    positions.push(-ca, 1, -sa);

    // Upward-biased soft foliage normals for even, sunlit tropical canopy shading
    for (let k = 0; k < 4; k++) {
      normals.push(0, 1, 0);
    }

    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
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
      if (i % 3 === 0) {
        minimapPoints.push({ x: pos.x, z: pos.z });
      }
    }

    minimapBounds.minX = minX;
    minimapBounds.maxX = maxX;
    minimapBounds.minZ = minZ;
    minimapBounds.maxZ = maxZ;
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

  // 2. Continuous Heightfield for Waduk Logung Basin + Gunung Muria Hills
  const groundHeightAt = (x: number, z: number): number => {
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
    const outerMountainRing = Math.min(24, Math.max(0, radialDist - 310) * 0.14);
    const muriaBias =
      THREE.MathUtils.smoothstep(z, 210, 510) * 28 +
      THREE.MathUtils.smoothstep(-x, 220, 510) * 16;

    const dIsland = Math.hypot(x - activeIslandCenter.x, z - activeIslandCenter.y);
    const islandBoost = dIsland < activeIslandRadius ? (1 - dIsland / activeIslandRadius) * 6.5 : 0;

    const dPen = Math.hypot(x - activePeninsulaCenter.x, z - activePeninsulaCenter.y);
    const penBoost = dPen < activePeninsulaRadius ? (1 - dPen / activePeninsulaRadius) * 7.5 : 0;

    // Two Iconic Towering Tall Hills framing Waduk Logung
    const h1dx = x + 145;
    const h1dz = z - 325;
    const h1DistSq = h1dx * h1dx + h1dz * h1dz;
    const h1Angle = Math.atan2(h1dz, h1dx);
    const h1Ridge = 1 + 0.13 * Math.sin(h1Angle * 4 + 0.6) + 0.07 * Math.cos(h1Angle * 7 - 0.9);
    const tallHill1 = 104 * Math.exp(-h1DistSq / (2 * 68 * 68 * h1Ridge));

    const h2dx = x - 230;
    const h2dz = z - 380;
    const h2DistSq = h2dx * h2dx + h2dz * h2dz;
    const h2Angle = Math.atan2(h2dz, h2dx);
    const h2Ridge = 1 + 0.14 * Math.sin(h2Angle * 5 - 0.4) + 0.08 * Math.cos(h2Angle * 8 + 1.1);
    const tallHill2 = 122 * Math.exp(-h2DistSq / (2 * 74 * 74 * h2Ridge));

    const damMask =
      1 -
      (1 - THREE.MathUtils.smoothstep(Math.abs(z - 235), 24, 62)) *
        (1 - THREE.MathUtils.smoothstep(Math.abs(x - 120), 115, 165));
    const twinTallHills =
      (tallHill1 + tallHill2) *
      damMask *
      THREE.MathUtils.smoothstep(minEdgeMargin, 22, 90);

    const h =
      -1.2 +
      shoreRise +
      outerRise +
      Math.max(0, n1 + n2 + 7.5) * THREE.MathUtils.smoothstep(minEdgeMargin, 8, 56) * 0.48 +
      (outerMountainRing + muriaBias) * THREE.MathUtils.smoothstep(minEdgeMargin, 32, 120) +
      islandBoost +
      penBoost +
      twinTallHills;

    return Math.min(155, h);
  };

  // 3. Photographic Full-HD 360° Sky Dome + Volumetric Glowing Sun & Moon Discs
  const skyTex = trackTex(createSkyDomeTexture(isSoftwareGl, maxAnisotropy));
  const nightSkyTex = trackTex(createNightSkyDomeTexture(isSoftwareGl, maxAnisotropy));
  const skyGeo = trackGeo(new THREE.SphereGeometry(860, 48, 28));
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
    { angle: -0.44, w: 72, h: 420, ox: -78, oy: -145, baseOp: 0.85 },
    { angle: -0.22, w: 96, h: 460, ox: -34, oy: -165, baseOp: 1.0 },
    { angle: 0.04, w: 84, h: 450, ox: 12, oy: -160, baseOp: 0.9 },
    { angle: 0.28, w: 92, h: 430, ox: 58, oy: -150, baseOp: 0.82 },
    { angle: 0.50, w: 68, h: 390, ox: 96, oy: -135, baseOp: 0.7 },
  ];
  let sunShaftBaseOpacity = 0.09;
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

  // 3B. 3D Volumetric Drifting Cumulus Cloud Layer over Waduk Logung & Gunung Muria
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
  const cloudCount = isSoftwareGl ? 14 : 28;
  for (let i = 0; i < cloudCount; i++) {
    const angle = (i / cloudCount) * Math.PI * 2 + (cloudRand() - 0.5) * 0.35;
    const dist = 160 + cloudRand() * 440;
    const cx = 45 + Math.cos(angle) * dist;
    const cz = -25 + Math.sin(angle) * dist;
    const cy = 112 + cloudRand() * 68;
    const wScale = 95 + cloudRand() * 110;
    const hScale = wScale * (0.44 + cloudRand() * 0.14);

    const sp = new THREE.Sprite(cloudSpriteMat);
    sp.position.set(cx, cy, cz);
    sp.scale.set(wScale, hScale, 1);
    cloudGroup.add(sp);
    driftingClouds.push({
      sprite: sp,
      speedX: 1.4 + cloudRand() * 1.9,
      speedZ: 0.35 + (cloudRand() - 0.5) * 0.7,
      baseY: cy,
      phase: cloudRand() * Math.PI * 2,
    });
  }
  group.add(cloudGroup);

  // 4. Sculpted Lush Grass + Volcanic Cliff Waduk Logung Terrain Mesh (Dynamic per Track!)
  const terrainSize = 1120;
  const terrainSegs = isSoftwareGl ? 76 : 144;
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

  const cBed = new THREE.Color('#1d3533');
  const cWetSand = new THREE.Color('#9c8c6c');
  const cSand = new THREE.Color('#d8cfa9');
  const cGrass = new THREE.Color('#f7fcf2');
  const cMidHill = new THREE.Color('#dfecd8');
  const cHighHill = new THREE.Color('#b8d2ae');
  const cPeak = new THREE.Color('#94b592');
  const cVolcanicRock = new THREE.Color('#6f6d67');
  const tmpColor = new THREE.Color();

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
      } else if (h < 0.35) {
        tmpColor.copy(cWetSand).lerp(cSand, THREE.MathUtils.clamp((h + 0.55) / 0.9, 0, 1));
      } else if (h < 1.55) {
        tmpColor.copy(cSand).lerp(cGrass, THREE.MathUtils.clamp((h - 0.35) / 1.2, 0, 1));
      } else if (h < 28) {
        tmpColor.copy(cGrass).lerp(cMidHill, THREE.MathUtils.clamp((h - 1.55) / 26.45, 0, 1));
      } else if (h < 82) {
        tmpColor.copy(cMidHill).lerp(cHighHill, THREE.MathUtils.clamp((h - 28) / 54, 0, 1));
      } else {
        tmpColor.copy(cHighHill).lerp(cPeak, THREE.MathUtils.clamp((h - 82) / 68, 0, 1));
      }

      // Realistic volcanic rock cliff faces on steep Muria slopes
      if (h > 2.2) {
        const steepness = THREE.MathUtils.smoothstep(1.0 - ny, 0.18, 0.52);
        if (steepness > 0.01) {
          tmpColor.lerp(cVolcanicRock, steepness * 0.68);
        }
      }

      tmpColor.multiplyScalar(microShade);
      terrainColorArray[i * 3] = tmpColor.r;
      terrainColorArray[i * 3 + 1] = tmpColor.g;
      terrainColorArray[i * 3 + 2] = tmpColor.b;
    }
    terrainColorAttr.needsUpdate = true;
    terrainGeo.computeBoundingSphere();
  };

  rebuildTerrainMesh();

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: grassTex,
      bumpMap: grassBump,
      bumpScale: 0.36,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      flatShading: false,
    })
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = !isSoftwareGl;
  terrainMesh.name = 'Waduk_Logung_Terrain';
  group.add(terrainMesh);

  // 5. Ultra-HD Photorealistic Reservoir Water Surface (MeshPhysicalMaterial + Fresnel + Sun Glitter Path + Rolling Waves)
  const { colorTex: waterTex, bumpTex: waterBump } = createWaterPhotoTextures(
    isSoftwareGl,
    maxAnisotropy
  );
  trackTex(waterTex);
  trackTex(waterBump);
  const waterSegs = isSoftwareGl ? 64 : 152;
  const waterGeo = trackGeo(new THREE.PlaneGeometry(1080, 1080, waterSegs, waterSegs));
  waterGeo.rotateX(-Math.PI / 2);

  const waterWaveUniforms = {
    uWaveTime: { value: 0 },
    uWaveAmp: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(-0.5, 0.72, 0.48).normalize() },
    uSunColor: { value: new THREE.Color('#fff5dc') },
    uSkyReflectColor: { value: new THREE.Color('#8ed4fa') },
    uDeepWaterColor: { value: new THREE.Color('#0a495c') },
  };

  const waterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d8eef5'),
      map: waterTex,
      bumpMap: waterBump,
      bumpScale: 0.56,
      roughness: 0.11,
      metalness: 0.15,
      envMapIntensity: 1.02,
      transparent: true,
      opacity: 0.97,
    })
  );
  waterMat.customProgramCacheKey = () => 'waduk_logung_fast_hd_water_v5';
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaveTime = waterWaveUniforms.uWaveTime;
    shader.uniforms.uWaveAmp = waterWaveUniforms.uWaveAmp;
    shader.uniforms.uSunDir = waterWaveUniforms.uSunDir;
    shader.uniforms.uSunColor = waterWaveUniforms.uSunColor;
    shader.uniforms.uSkyReflectColor = waterWaveUniforms.uSkyReflectColor;
    shader.uniforms.uDeepWaterColor = waterWaveUniforms.uDeepWaterColor;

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
        objectNormal = normalize(vec3(-_dhdx * 2.35, 1.0, -_dhdz * 2.35));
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
        transformed.x += cos(_p1) * 0.22 * uWaveAmp;
        transformed.z += cos(_p2) * 0.18 * uWaveAmp;
        vWaveHeight = _waveY;
        vWaveCrest = clamp((_waveY / max(uWaveAmp, 0.25) - 0.18) * 1.65, 0.0, 1.0);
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
        varying float vWaveHeight;
        varying float vWaveCrest;
        varying vec3 vWaterWorldPos;
        varying vec3 vWaterNormal;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Streamlined 3-octave multi-directional capillary micro-ripples (fast & crisp at 60 FPS)
        float _mr1 = sin(vWaterWorldPos.x * 1.35 + vWaterWorldPos.z * 0.95 + uWaveTime * 3.4);
        float _mr2 = cos(vWaterWorldPos.x * 1.95 - vWaterWorldPos.z * 1.65 - uWaveTime * 2.9);
        float _mr3 = sin(vWaterWorldPos.x * 3.65 - vWaterWorldPos.z * 3.15 + uWaveTime * 4.5);
        vec3 _rippleN = normalize(
          vWaterNormal +
          vec3(
            (_mr1 * 0.65 + _mr3 * 0.45) * 0.13,
            0.0,
            (_mr2 * 0.65 - _mr3 * 0.42) * 0.13
          )
        );

        // Physically-based Schlick Fresnel (balanced so reservoir retains deep teal-blue visibility)
        vec3 _viewDir = normalize(cameraPosition - vWaterWorldPos);
        float _ndv = max(dot(_rippleN, _viewDir), 0.0);
        float _fresnel = 0.02 + 0.98 * pow(1.0 - _ndv, 4.4);
        float _camDist = length(cameraPosition - vWaterWorldPos);
        float _nearFade = 1.0 - smoothstep(45.0, 185.0, _camDist);

        // Rich deep reservoir emerald-sapphire body with natural wave trough contrast
        float _troughShade = mix(0.56, 1.05, smoothstep(-0.58, 0.58, vWaveHeight));
        float _sunLum = dot(uSunColor, vec3(0.299, 0.587, 0.114));
        vec3 _emeraldScatter = vec3(0.03, 0.26, 0.28) * (0.3 + 0.7 * clamp(_sunLum, 0.0, 1.0));
        float _backlit = pow(max(dot(-_viewDir, uSunDir), 0.0), 3.2) * vWaveCrest;
        vec3 _baseAqua = mix(uDeepWaterColor, diffuseColor.rgb * _troughShade, 0.52);
        _baseAqua += _emeraldScatter * (_backlit * 0.45 + vWaveCrest * 0.10);

        // Subtle sunlit animated underwater caustic shimmer in clear shallow/mid reservoir water
        float _caust1 = abs(sin(vWaterWorldPos.x * 0.56 + vWaterWorldPos.z * 0.44 + uWaveTime * 1.4));
        float _caust2 = abs(cos(vWaterWorldPos.x * 0.46 - vWaterWorldPos.z * 0.62 - uWaveTime * 1.2));
        float _caustNet = pow(max(0.0, 1.0 - min(_caust1, _caust2)), 5.2);
        _baseAqua += vec3(0.09, 0.28, 0.30) * _caustNet * _ndv * _nearFade * clamp(_sunLum, 0.0, 1.0) * 0.18;

        // Blend water body with controlled Fresnel sky reflection
        diffuseColor.rgb = mix(_baseAqua, uSkyReflectColor * 0.78, clamp(_fresnel * 0.50, 0.02, 0.52));

        // Calibrated crisp sun-sparkle path (clamped so water never blows out to blinding white)
        vec3 _halfVec = normalize(uSunDir + _viewDir);
        float _ndh = max(dot(_rippleN, _halfVec), 0.0);
        float _specDiamond = pow(_ndh, 300.0) * (0.48 + 0.52 * abs(_mr3));
        float _specTight = pow(_ndh, 96.0);
        float _specBroad = pow(_ndh, 26.0);
        float _glitter = min(0.56, _specDiamond * 0.50 + _specTight * 0.18 + _specBroad * 0.05);
        diffuseColor.rgb += uSunColor * _glitter;

        // Subtle natural whitecap foam on steep wave crests
        float _foamLace = smoothstep(0.22, 0.94, vWaveCrest + (_mr2 * 0.06 + _mr3 * 0.04));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.93, 0.97), _foamLace * 0.26);`
      );
  };

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(45, 0, -25);
  // Real-time water shadows are rendered cleanly by the dedicated waterShadowCatcher (avoids double shadow sampling!)
  waterMesh.receiveShadow = false;
  waterMesh.name = 'Waduk_Logung_Water';
  group.add(waterMesh);

  // 5B. Wave-Synchronized Real-Time 3D Shadow Catcher on the Water Surface
  // Captures crisp directional shadows of speedboats, drivers, bimini canopies & obstacles riding the exact 4-wave ripples!
  const shadowCatcherGeo = trackGeo(
    new THREE.PlaneGeometry(104, 104, isSoftwareGl ? 14 : 48, isSoftwareGl ? 14 : 48)
  );
  shadowCatcherGeo.rotateX(-Math.PI / 2);
  const shadowCatcherMat = trackMat(
    new THREE.ShadowMaterial({
      color: new THREE.Color('#031724'),
      opacity: 0.54,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  shadowCatcherMat.customProgramCacheKey = () => 'waduk_logung_water_shadow_catcher_v1';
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
        transformed.x += cos(_p1) * 0.22 * uWaveAmp;
        transformed.z += cos(_p2) * 0.18 * uWaveAmp;`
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
      const hx = groundHeightAt(sx + 1.6, sz) - groundHeightAt(sx - 1.6, sz);
      const hz = groundHeightAt(sx, sz + 1.6) - groundHeightAt(sx, sz - 1.6);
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

  // 6. Iconic Landmark: Bendungan Waduk Logung (Dam Embankment, Crest Road, Spillway & Sign)
  const damGroup = new THREE.Group();
  damGroup.name = 'Bendungan_Waduk_Logung';
  // Positioned prominently along the Northeast dam crest overlooking the sweeping turn (z ~ 228)
  damGroup.position.set(120, 0, 238);
  damGroup.rotation.y = -0.18;

  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.82, metalness: 0.06 })
  );
  const darkConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.88, metalness: 0.05 })
  );
  const asphaltMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.9, metalness: 0.04 })
  );
  const redRoofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#b4442a', roughness: 0.72, metalness: 0.05 })
  );
  const whitePaintMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45, metalness: 0.08 })
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#8a5a32', roughness: 0.84, metalness: 0.04 })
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

  // Main Trapezoidal Dam Embankment Wall
  const damWallGeo = trackGeo(new THREE.BoxGeometry(240, 20, 26));
  const damWall = new THREE.Mesh(damWallGeo, darkConcreteMat);
  damWall.position.set(0, 8, 0);
  damGroup.add(damWall);

  // Sloped riprap/concrete waterside revetment apron
  const damApronGeo = trackGeo(new THREE.BoxGeometry(236, 18, 12));
  const damApron = new THREE.Mesh(damApronGeo, concreteMat);
  damApron.position.set(0, 6.2, -16);
  damApron.rotation.x = 0.56;
  damGroup.add(damApron);

  // Dam Crest Inspection Road
  const roadGeo = trackGeo(new THREE.BoxGeometry(240, 0.7, 10));
  const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
  roadMesh.position.set(0, 18.2, 0);
  damGroup.add(roadMesh);

  // Concrete Parapet Railings along Dam Crest
  const parapetGeo = trackGeo(new THREE.BoxGeometry(240, 1.3, 0.9));
  const parapetFront = new THREE.Mesh(parapetGeo, whitePaintMat);
  parapetFront.position.set(0, 19.1, -5.0);
  damGroup.add(parapetFront);
  const parapetBack = new THREE.Mesh(parapetGeo, whitePaintMat);
  parapetBack.position.set(0, 19.1, 5.0);
  damGroup.add(parapetBack);

  // Concrete Spillway Intake Tower & Gate House (Pintu Air Bendungan)
  const towerGeo = trackGeo(new THREE.BoxGeometry(16, 26, 16));
  const tower = new THREE.Mesh(towerGeo, concreteMat);
  tower.position.set(-48, 12, -18);
  damGroup.add(tower);

  const gateRoofGeo = trackGeo(new THREE.ConeGeometry(13.5, 6.5, 4));
  const gateRoof = new THREE.Mesh(gateRoofGeo, redRoofMat);
  gateRoof.rotation.y = Math.PI / 4;
  gateRoof.position.set(-48, 28, -18);
  damGroup.add(gateRoof);

  // Spillway Chute with Rushing White Water Foam
  const spillwayMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      roughness: 0.25,
      metalness: 0.1,
      emissive: '#38bdf8',
      emissiveIntensity: 0.18,
    })
  );
  const chuteGeo = trackGeo(new THREE.BoxGeometry(28, 2.2, 26));
  const chute = new THREE.Mesh(chuteGeo, spillwayMat);
  chute.position.set(42, 10, -17);
  chute.rotation.x = 0.52;
  damGroup.add(chute);

  // Iconic "WADUK LOGUNG · KUDUS" Monument Billboard above the Dam
  const damSignTex = trackTex(
    createBannerTexture('WADUK LOGUNG', 'KUDUS · JAWA TENGAH', '#0b3578', '#1459d1', '#facc15')
  );
  const damSignMat = trackMat(
    new THREE.MeshStandardMaterial({ map: damSignTex, roughness: 0.35, metalness: 0.08 })
  );
  const signBoardGeo = trackGeo(new THREE.BoxGeometry(56, 13.5, 1.4));
  const signBoard = new THREE.Mesh(signBoardGeo, damSignMat);
  signBoard.position.set(0, 27.5, -2.5);
  damGroup.add(signBoard);

  // Sign support pillars
  const pillarGeo = trackGeo(new THREE.CylinderGeometry(0.65, 0.85, 10, 8));
  for (const px of [-20, 0, 20]) {
    const p = new THREE.Mesh(pillarGeo, whitePaintMat);
    p.position.set(px, 21, -2.5);
    damGroup.add(p);
  }
  applyShadowFlags(damGroup, realShadowsActive, realShadowsActive);
  group.add(damGroup);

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
      'KEJUARAAN SPEEDBOAT · WADUK LOGUNG',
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

  // Floating Wooden Tourist Pier (Dermaga Wisata) alongside Start Grid (clear of final turn)
  const pierGeo = trackGeo(new THREE.BoxGeometry(7.2, 0.75, 34));
  const pierMesh = new THREE.Mesh(pierGeo, woodMat);
  pierMesh.position.set(archSpan * 0.5 + 10.5, 0.55, -4);
  startGateGroup.add(pierMesh);

  const postGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 2.6, 6));
  for (let pz = -18; pz <= 12; pz += 6) {
    const post = new THREE.Mesh(postGeo, whitePaintMat);
    post.position.set(archSpan * 0.5 + 7.2, 1.3, pz);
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

  // 7B. Waterside Spectator Grandstands (Tribun Penonton Utama & Tribun VIP) beside the Start Line
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.42, metalness: 0.65 })
  );
  const canopyRoofMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.45, metalness: 0.18 })
  );
  const seatBlueMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1d4ed8', roughness: 0.5, metalness: 0.08 })
  );
  const seatRedMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.5, metalness: 0.08 })
  );
  const tribunBannerTex = trackTex(
    createBannerTexture(
      'TRIBUN PENONTON',
      'WADUK LOGUNG RACE · KUDUS',
      '#0b2c68',
      '#1e40af',
      '#facc15'
    )
  );
  const tribunBannerMat = trackMat(
    new THREE.MeshStandardMaterial({ map: tribunBannerTex, roughness: 0.35, metalness: 0.08 })
  );

  interface CrowdEntry {
    x: number;
    y: number;
    z: number;
    phase: number;
    shirtHex: string;
    skinHex: string;
    facingYaw: number;
  }
  const crowdList: CrowdEntry[] = [];
  const shirtPalette = [
    '#ef4444',
    '#f59e0b',
    '#10b981',
    '#3b82f6',
    '#ec4899',
    '#f8fafc',
    '#06b6d4',
    '#eab308',
    '#8b5cf6',
  ];
  const skinPalette = ['#e6b89c', '#d49a74', '#c6865e', '#f1c7ad'];
  const crowdRand = seededRandom(88421);

  const buildGrandstand = (
    name: string,
    localX: number,
    localZ: number,
    facingDir: 1 | -1, // +1 faces +X (left bank), -1 faces -X (right VIP bank)
    lengthZ: number,
    rows: number
  ) => {
    const stand = new THREE.Group();
    stand.name = name;
    // Compute local terrain height so the relocated shoreline grandstands sit cleanly on the bank
    const worldX = startSample.pos.x + localX * Math.cos(startYaw) + localZ * Math.sin(startYaw);
    const worldZ = startSample.pos.z - localX * Math.sin(startYaw) + localZ * Math.cos(startYaw);
    const standBaseY = Math.max(0, groundHeightAt(worldX, worldZ) - 0.85);
    stand.position.set(localX, standBaseY, localZ);
    // Rotate so local +Z points along track and local +X faces the water/start line
    stand.rotation.y = facingDir === 1 ? 0 : Math.PI;

    const depthX = rows * 1.65 + 2.4;

    // Waterside foundation concrete platform & sturdy pilings into lakebed
    const deckGeo = trackGeo(new THREE.BoxGeometry(depthX + 1.6, 0.9, lengthZ + 2.0));
    const deck = new THREE.Mesh(deckGeo, concreteMat);
    deck.position.set(0, 0.95, 0);
    stand.add(deck);

    const pilingGeo = trackGeo(new THREE.CylinderGeometry(0.38, 0.44, 5.4, 8));
    for (let pz = -lengthZ * 0.45; pz <= lengthZ * 0.46; pz += lengthZ * 0.225) {
      for (const px of [-depthX * 0.42, 0, depthX * 0.42]) {
        const piling = new THREE.Mesh(pilingGeo, darkConcreteMat);
        piling.position.set(px, -1.6, pz);
        stand.add(piling);
      }
    }

    // Stepped tiered concrete bleachers + colored stadium seat strips
    for (let r = 0; r < rows; r++) {
      const stepH = 0.72;
      const stepY = 1.4 + r * stepH;
      const stepX = depthX * 0.42 - r * 1.55; // Front row closest to +X (water), back rows step upward to -X

      const tierGeo = trackGeo(new THREE.BoxGeometry(1.55, stepH + r * stepH, lengthZ));
      const tier = new THREE.Mesh(tierGeo, darkConcreteMat);
      tier.position.set(stepX, 1.4 + (stepH + r * stepH) * 0.5, 0);
      stand.add(tier);

      const benchGeo = trackGeo(new THREE.BoxGeometry(0.72, 0.22, lengthZ - 0.6));
      const bench = new THREE.Mesh(benchGeo, r % 2 === 0 ? seatBlueMat : seatRedMat);
      bench.position.set(stepX + 0.18, stepY + 0.56, 0);
      stand.add(bench);

      // Populate cheering spectators along each bleacher row
      const seatCount = Math.floor(lengthZ / 1.48);
      for (let s = 0; s < seatCount; s++) {
        if (crowdRand() < 0.18) continue; // natural sparse gaps
        const sz = -lengthZ * 0.46 + (s / Math.max(1, seatCount - 1)) * (lengthZ * 0.92);
        const sx = stepX + 0.24 + (crowdRand() - 0.5) * 0.16;
        const sy = standBaseY + stepY + 0.75;
        // Convert stand-local coords into startGateGroup coords
        const gx = localX + (facingDir === 1 ? sx : -sx);
        const gz = localZ + (facingDir === 1 ? sz : -sz);
        crowdList.push({
          x: gx,
          y: sy,
          z: gz,
          phase: crowdRand() * Math.PI * 2,
          shirtHex: shirtPalette[Math.floor(crowdRand() * shirtPalette.length)],
          skinHex: skinPalette[Math.floor(crowdRand() * skinPalette.length)],
          facingYaw: facingDir === 1 ? Math.PI * 0.5 : -Math.PI * 0.5,
        });
      }
    }

    // Back structural wall & side windbreak walls
    const backWallH = rows * 0.72 + 4.4;
    const backWallGeo = trackGeo(new THREE.BoxGeometry(0.55, backWallH, lengthZ + 0.6));
    const backWall = new THREE.Mesh(backWallGeo, whitePaintMat);
    backWall.position.set(-depthX * 0.48, 1.4 + backWallH * 0.5, 0);
    stand.add(backWall);

    // Front safety guardrail facing the racing boats
    const railGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.14, lengthZ + 0.4));
    const rail = new THREE.Mesh(railGeo, whitePaintMat);
    rail.position.set(depthX * 0.5 + 0.35, 2.45, 0);
    stand.add(rail);

    const railPostGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 1.25, 6));
    for (let pz = -lengthZ * 0.48; pz <= lengthZ * 0.49; pz += 3.8) {
      const rp = new THREE.Mesh(railPostGeo, steelMat);
      rp.position.set(depthX * 0.5 + 0.35, 1.85, pz);
      stand.add(rp);
    }

    // Steel truss roof support pillars along the back and middle-edges
    const roofH = backWallH + 1.85;
    const roofColGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.26, roofH, 8));
    for (let pz = -lengthZ * 0.46; pz <= lengthZ * 0.47; pz += lengthZ * 0.23) {
      const col = new THREE.Mesh(roofColGeo, steelMat);
      col.position.set(-depthX * 0.44, 1.4 + roofH * 0.5, pz);
      stand.add(col);
    }

    // Cantilevered sloped stadium canopy roof sheltering the spectators
    const roofGeo = trackGeo(new THREE.BoxGeometry(depthX + 3.4, 0.42, lengthZ + 1.8));
    const roof = new THREE.Mesh(roofGeo, canopyRoofMat);
    roof.position.set(0.75, 1.4 + roofH + 0.45, 0);
    roof.rotation.z = -0.14; // slopes upward toward the lake for unobstructed view
    stand.add(roof);

    // Bold overhead grandstand fascia banner facing the Start Line & cameras
    const bannerGeo = trackGeo(new THREE.BoxGeometry(0.32, 1.95, lengthZ + 1.2));
    const banner = new THREE.Mesh(bannerGeo, tribunBannerMat);
    banner.position.set(depthX * 0.5 + 2.25, 1.4 + roofH + 0.95, 0);
    stand.add(banner);

    // Festive colorful bunting flags hanging along front roof fascia
    const flagGeo = trackGeo(new THREE.ConeGeometry(0.42, 0.95, 3));
    flagGeo.rotateX(Math.PI);
    const flagMats = [archRedMat, archBlueMat, goldMat, whitePaintMat];
    const flagSteps = Math.floor(lengthZ / 2.2);
    for (let f = 0; f <= flagSteps; f++) {
      const fz = -lengthZ * 0.48 + (f / flagSteps) * (lengthZ * 0.96);
      const flag = new THREE.Mesh(flagGeo, flagMats[f % flagMats.length]);
      flag.position.set(depthX * 0.5 + 2.25, 1.4 + roofH - 0.35, fz);
      stand.add(flag);
    }

    startGateGroup.add(stand);
  };

  // Place Right-Side Spectator Grandstand well back on the clear right bank & Left-Side VIP Grandstand safely outside the channel
  buildGrandstand('Tribun_Penonton_Utama', -(archSpan * 0.5 + 51.0), 48, 1, 28, 5);
  buildGrandstand('Tribun_Penonton_VIP', archSpan * 0.5 + 23.5, 4, -1, 26, 4);

  // Instanced cheering spectator torsos & heads (zero-GC per-frame subtle cheering animation)
  const crowdTorsoGeo = trackGeo(new THREE.CylinderGeometry(0.20, 0.25, 0.68, 6));
  const crowdHeadGeo = trackGeo(new THREE.SphereGeometry(0.18, 7, 6));
  const crowdMat = trackMat(new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.04 }));
  const crowdTorsoInst = new THREE.InstancedMesh(crowdTorsoGeo, crowdMat, Math.max(1, crowdList.length));
  const crowdHeadInst = new THREE.InstancedMesh(crowdHeadGeo, crowdMat, Math.max(1, crowdList.length));
  const cCol = new THREE.Color();
  crowdList.forEach((p, idx) => {
    dummy.position.set(p.x, p.y + 0.34, p.z);
    dummy.rotation.set(0, p.facingYaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    crowdTorsoInst.setMatrixAt(idx, dummy.matrix);
    cCol.set(p.shirtHex);
    crowdTorsoInst.setColorAt(idx, cCol);

    dummy.position.set(p.x, p.y + 0.84, p.z);
    dummy.updateMatrix();
    crowdHeadInst.setMatrixAt(idx, dummy.matrix);
    cCol.set(p.skinHex);
    crowdHeadInst.setColorAt(idx, cCol);
  });
  crowdTorsoInst.instanceMatrix.needsUpdate = true;
  crowdHeadInst.instanceMatrix.needsUpdate = true;
  if (crowdTorsoInst.instanceColor) crowdTorsoInst.instanceColor.needsUpdate = true;
  if (crowdHeadInst.instanceColor) crowdHeadInst.instanceColor.needsUpdate = true;
  startGateGroup.add(crowdTorsoInst, crowdHeadInst);

  applyShadowFlags(startGateGroup, realShadowsActive, realShadowsActive);
  // Keep 240+ tiny crowd instances out of the shadow map pass for silky 60 FPS
  crowdTorsoInst.castShadow = false;
  crowdHeadInst.castShadow = false;
  group.add(startGateGroup);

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
  const reefRockMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#44484d', roughness: 0.92, metalness: 0.06 })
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

  // 11. Instanced Photographic 3D Crossed-Card Tropical Trees (Dynamic per Track Terrain!)
  const crossedTreeGeo = trackGeo(createCrossedTreeGeometry());
  const treeSpeciesMats = USER_TREE_SPECIES.map((sp) => {
    const treeTex = trackTex(createTreeCutoutTexture(sp, isSoftwareGl));
    treeTex.anisotropy = Math.min(8, maxAnisotropy);
    return trackMat(
      new THREE.MeshStandardMaterial({
        map: treeTex,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.86,
        metalness: 0.02,
      })
    );
  });
  const dynamicTreesGroup = new THREE.Group();
  dynamicTreesGroup.name = 'Dynamic_Tropical_Trees';
  group.add(dynamicTreesGroup);

  const rebuildTrees = (trackId: number) => {
    dynamicTreesGroup.clear();
    treeShadowCasters.length = 0;
    const rand = seededRandom(202607 + trackId * 313);
    const maxTrees = isSoftwareGl ? 240 : 440;
    const buckets: { x: number; y: number; z: number; h: number; w: number; rot: number }[][] =
      USER_TREE_SPECIES.map(() => []);
    const startP = samples[0].pos;

    for (let attempt = 0; attempt < 3400; attempt++) {
      let totalPlaced = 0;
      for (let k = 0; k < buckets.length; k++) totalPlaced += buckets[k].length;
      if (totalPlaced >= maxTrees) break;

      const tx = -340 + rand() * 760;
      const tz = -390 + rand() * 820;
      if (tz > 195 && tz < 275 && tx > -25 && tx < 265) continue;
      if (Math.hypot(tx - startP.x, tz - startP.z) < 62) continue;

      const ty = groundHeightAt(tx, tz);
      if (ty < 1.65 || ty > 118) continue;

      let speciesIdx: number;
      if (ty < 6.8 && rand() < 0.62) {
        speciesIdx = rand() < 0.56 ? 3 : 4;
      } else {
        const rPick = rand();
        if (rPick < 0.28) speciesIdx = 0;
        else if (rPick < 0.54) speciesIdx = 1;
        else if (rPick < 0.80) speciesIdx = 2;
        else if (rPick < 0.91) speciesIdx = 3;
        else speciesIdx = 4;
      }

      const sp = USER_TREE_SPECIES[speciesIdx];
      const h = sp.minHeight + rand() * (sp.maxHeight - sp.minHeight);
      const wTree = h * sp.widthRatio;
      buckets[speciesIdx].push({
        x: tx,
        y: ty - 0.35,
        z: tz,
        h,
        w: wTree,
        rot: rand() * Math.PI * 2,
      });
      treeShadowCasters.push({ x: tx, y: ty, z: tz, w: wTree, h });
    }

    USER_TREE_SPECIES.forEach((sp, sIdx) => {
      const list = buckets[sIdx];
      if (list.length === 0) return;

      const inst = new THREE.InstancedMesh(crossedTreeGeo, treeSpeciesMats[sIdx], list.length);
      inst.name = `Trees_${sp.id}`;
      // Trees cast crisp sun-aligned ground shadows via 1-draw-call Instanced_Tree_Shadows (avoids expensive alpha-test shadow-map pass!)
      inst.castShadow = false;
      inst.receiveShadow = false;
      list.forEach((tp, idx) => {
        dummy.position.set(tp.x, tp.y, tp.z);
        dummy.rotation.set(0, tp.rot, 0);
        dummy.scale.set(tp.w, tp.h, tp.w);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      dynamicTreesGroup.add(inst);
    });
  };

  // 11B. Animated 3D Flying Bird Flocks soaring over Waduk Logung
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
    { cx: 6, cz: -102, y: 24, rx: 52, rz: 44, count: isSoftwareGl ? 5 : 8 }, // Right over Start Line & Tribun!
    { cx: 112, cz: 148, y: 34, rx: 72, rz: 58, count: isSoftwareGl ? 4 : 6 }, // Over Bendungan Waduk Logung
    { cx: -28, cz: -108, y: 27, rx: 58, rz: 50, count: isSoftwareGl ? 4 : 6 }, // Over Pulau Tengah
    { cx: 48, cz: -12, y: 40, rx: 110, rz: 90, count: isSoftwareGl ? 4 : 6 }, // High sweeping lake flock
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
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 0));
  const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: '#6b7280', roughness: 0.94 }));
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
      [activeIslandCenter.x, activeIslandCenter.y],
      [activePeninsulaCenter.x, activePeninsulaCenter.y],
      [-235, -55],
      [65, -295],
      [295, 85],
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
        name: 'Bendungan Waduk Logung',
        category: 'dam',
        x: 120,
        z: 210,
        waterX: sMid.pos.x,
        waterZ: sMid.pos.z,
        description: 'Tanggul beton utama, jalan inspeksi, menara pintu air & spillway.',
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
        name: 'Pulau Tengah & Gazebo',
        category: 'island',
        x: activeIslandCenter.x,
        z: activeIslandCenter.y,
        waterX: s0.pos.x,
        waterZ: s0.pos.z,
        description: 'Pulau kecil artistik di tengah lintasan waduk dengan gazebo wisata.',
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
      const count = spot.herd === 'horse' ? 2 : 3;
      for (let k = 0; k < count; k++) {
        const jitterSide = (animalRand() - 0.5) * 9.0;
        const jitterAlong = (animalRand() - 0.5) * 14.0;
        const ax = s.pos.x + s.right.x * (spot.side * (baseOffset + jitterSide)) + s.tangent.x * jitterAlong;
        const az = s.pos.z + s.right.z * (spot.side * (baseOffset + jitterSide)) + s.tangent.z * jitterAlong;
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
    if (treeShadowCasters.length > 0) {
      const tInst = new THREE.InstancedMesh(
        shadowPlaneGeo,
        treeShadowMat,
        treeShadowCasters.length
      );
      tInst.name = 'Instanced_Tree_Shadows';
      tInst.renderOrder = 3;
      tInst.frustumCulled = false;

      for (let i = 0; i < treeShadowCasters.length; i++) {
        const tp = treeShadowCasters[i];
        const shadowW = tp.w * 0.94;
        const shadowL = tp.w * 0.56 + tp.h * 0.62 * stretch;
        const shiftDist = shadowL * 0.40;
        const sx = tp.x + castX * shiftDist;
        const sz = tp.z + castZ * shiftDist;
        const mat = composeGroundAlignedShadowMatrix(sx, sz, castX, castZ, shadowW, shadowL, false);
        tInst.setMatrixAt(i, mat);
      }
      tInst.instanceMatrix.needsUpdate = true;
      treeShadowInst = tInst;
      projectedShadowsGroup.add(tInst);
    }

    // 2. All Buildings & Landmark Structures (Bendungan, Intake Tower, Start Arch, Pier, Grandstands, Gazebos)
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
      onWater = false
    ) => {
      const cosY = Math.cos(parentYaw);
      const sinY = Math.sin(parentYaw);
      const sx = lx * parentScaleX;
      const wx = parentPos.x + sx * cosY + lz * sinY;
      const wz = parentPos.z - sx * sinY + lz * cosY;
      buildings.push({
        x: wx,
        z: wz,
        width: width * parentScaleX,
        depth,
        height,
        yaw: parentYaw,
        onWater,
      });
    };

    // Bendungan Waduk Logung: Main Dam Embankment, Spillway Intake Tower & Gate House
    addLocalBuilding(damGroup.position, damGroup.rotation.y, 1, 0, -4, 240, 34, 18, false);
    addLocalBuilding(damGroup.position, damGroup.rotation.y, 1, -48, -18, 17, 17, 27, true);
    addLocalBuilding(damGroup.position, damGroup.rotation.y, 1, 0, -2.5, 56, 4.5, 16, false);

    // Start/Finish Arch, Floating Tourist Pier, Tribun Penonton Utama & Tribun Penonton VIP
    const sgScaleX = startGateGroup.scale.x || 1;
    const sgYaw = startGateGroup.rotation.y;
    const sgPos = startGateGroup.position;
    addLocalBuilding(sgPos, sgYaw, sgScaleX, -archSpan * 0.5, 0, 4.8, 6.8, archHeight, true);
    addLocalBuilding(sgPos, sgYaw, sgScaleX, archSpan * 0.5, 0, 4.8, 6.8, archHeight, true);
    addLocalBuilding(sgPos, sgYaw, sgScaleX, 0, 0, archSpan + 2.5, 3.8, archHeight + 1.5, true);
    addLocalBuilding(sgPos, sgYaw, sgScaleX, archSpan * 0.5 + 10.5, -4, 7.6, 34.5, 2.8, true);
    addLocalBuilding(sgPos, sgYaw, sgScaleX, -(archSpan * 0.5 + 51.0), 48, 13.8, 30.5, 10.5, false);
    addLocalBuilding(sgPos, sgYaw, sgScaleX, archSpan * 0.5 + 23.5, 4, 12.2, 28.0, 9.5, false);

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

    let skyTint = '#e8f0f7';
    let bgHex = '#3c96dc';
    let fogHex = '#8ecae8';
    let fogDensity = 0.00062;
    let sunHex = '#fff3d6';
    let sunInt = 1.85;
    let sunPos: [number, number, number] = [-145, 185, 125];
    let hemiSky = '#bfe6ff';
    let hemiGround = '#224f3c';
    let hemiInt = 0.78;
    let waterHex = '#d4ecf4';
    let skyReflectHex = '#6dbce8';
    let deepWaterHex = '#073b4d';
    let celestialHex = '#fff2cf';
    let celestialOpacity = 0.68;
    let celestialSize = 145;

    if (timeOfDay === 'morning') {
      skyTint = '#f5dec6';
      bgHex = '#86c0de';
      fogHex = '#b8dae8';
      fogDensity = 0.00118;
      sunHex = '#ffdda6';
      sunInt = 1.65;
      sunPos = [190, 88, 120];
      hemiSky = '#cce8fa';
      hemiGround = '#2b5844';
      hemiInt = 0.74;
      waterHex = '#dce2d8';
      skyReflectHex = '#aed0e4';
      deepWaterHex = '#093f4f';
      celestialHex = '#ffe0a8';
      celestialOpacity = 0.72;
      celestialSize = 160;
    } else if (timeOfDay === 'sunset') {
      skyTint = '#f28f5e';
      bgHex = '#c76c48';
      fogHex = '#d98c5e';
      fogDensity = 0.00098;
      sunHex = '#ff8c42';
      sunInt = 1.75;
      sunPos = [-220, 48, 85];
      hemiSky = '#f5aa62';
      hemiGround = '#24353c';
      hemiInt = 0.68;
      waterHex = '#deb08c';
      skyReflectHex = '#e6945e';
      deepWaterHex = '#0c2b3d';
      celestialHex = '#ffa454';
      celestialOpacity = 0.78;
      celestialSize = 185;
    } else if (timeOfDay === 'night') {
      skyTint = '#e4ecfc';
      bgHex = '#050a18';
      fogHex = '#071124';
      fogDensity = 0.00084;
      sunHex = '#a8cbff';
      sunInt = 0.96;
      sunPos = [145, 150, 165];
      hemiSky = '#34589c';
      hemiGround = '#112236';
      hemiInt = 0.65;
      waterHex = '#567a9e';
      skyReflectHex = '#18315c';
      deepWaterHex = '#03101d';
      celestialHex = '#cde0fa';
      celestialOpacity = 0.62;
      celestialSize = 135;
    }

    if (weather === 'cloudy') {
      fogDensity *= 1.28;
      sunInt *= 0.68;
      skyTint = timeOfDay === 'night' ? '#92a5c9' : '#a8bcc9';
      fogHex = timeOfDay === 'night' ? '#081020' : '#92aab8';
      bgHex = fogHex;
      waterHex = timeOfDay === 'night' ? '#324a60' : '#bed0d9';
      skyReflectHex = timeOfDay === 'night' ? '#14223d' : '#8ea8b8';
      celestialOpacity *= 0.32;
    } else if (weather === 'rain') {
      fogDensity *= 1.72;
      sunInt *= 0.48;
      skyTint = timeOfDay === 'night' ? '#62769c' : '#708699';
      fogHex = timeOfDay === 'night' ? '#060c18' : '#657c8f';
      bgHex = fogHex;
      waterHex = timeOfDay === 'night' ? '#263b4d' : '#92a5b0';
      skyReflectHex = timeOfDay === 'night' ? '#0e1a2e' : '#667e91';
      celestialOpacity *= 0.12;
    }

    const targetSkyTex = timeOfDay === 'night' ? nightSkyTex : skyTex;
    if (skyMat.map !== targetSkyTex) {
      skyMat.map = targetSkyTex;
      skyMat.needsUpdate = true;
    }

    skyMat.color.set(skyTint);
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(fogHex, fogDensity);
    sunLight.color.set(sunHex);
    sunLight.intensity = sunInt;
    sunLight.position.set(sunPos[0], sunPos[1], sunPos[2]);
    hemiLight.color.set(hemiSky);
    hemiLight.groundColor.set(hemiGround);
    hemiLight.intensity = hemiInt;
    fillLight.intensity = timeOfDay === 'night' ? 0.34 : 0.34;
    waterMat.color.set(waterHex);

    // Sync Ultra-HD Water Fresnel & Sun Glitter Shader Uniforms + Celestial Sun/Moon Halo
    const sunDirNorm = new THREE.Vector3(sunPos[0], sunPos[1], sunPos[2]).normalize();
    currentSunDir.copy(sunDirNorm);
    waterWaveUniforms.uSunDir.value.copy(sunDirNorm);
    waterWaveUniforms.uSunColor.value.set(sunHex).multiplyScalar(weather === 'rain' ? 0.28 : weather === 'cloudy' ? 0.52 : 0.85);
    waterWaveUniforms.uSkyReflectColor.value.set(skyReflectHex);
    waterWaveUniforms.uDeepWaterColor.value.set(deepWaterHex);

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
      45 + sunDirNorm.x * 640,
      Math.max(48, sunDirNorm.y * 640),
      -25 + sunDirNorm.z * 640
    );
    celestialMat.color.set(celestialHex);
    celestialMat.opacity = celestialOpacity;
    celestialSprite.scale.set(celestialSize, celestialSize, 1);

    // Sync glowing Full Moon disc in Night mode (softly dimmed during cloudy/rain)
    moonSprite.visible = timeOfDay === 'night';
    moonSprite.position.set(
      45 + sunDirNorm.x * 615,
      Math.max(58, sunDirNorm.y * 615),
      -25 + sunDirNorm.z * 615
    );
    moonMat.opacity = weather === 'rain' ? 0.35 : weather === 'cloudy' ? 0.68 : 0.96;
    moonSprite.scale.set(96, 96, 1);

    // Subtle atmospheric solar scatter & natural 3D drifting cumulus cloud tinting
    sunScatterSprite.position.copy(celestialSprite.position);
    sunScatterMat.color.set(celestialHex);
    sunScatterMat.opacity =
      timeOfDay === 'sunset'
        ? celestialOpacity * 0.26
        : timeOfDay === 'morning'
        ? celestialOpacity * 0.20
        : timeOfDay === 'night'
        ? celestialOpacity * 0.10
        : celestialOpacity * 0.14;
    sunScatterSprite.scale.set(celestialSize * 1.75, celestialSize * 1.75, 1);

    // Sync Volumetric Sun Shafts (God Rays) to exact sun/moon position facing lake center
    sunShaftsGroup.position.copy(celestialSprite.position);
    sunShaftsGroup.lookAt(45, 28, -25);
    const shaftColor =
      timeOfDay === 'sunset'
        ? '#ffb36b'
        : timeOfDay === 'morning'
        ? '#ffe7b8'
        : timeOfDay === 'night'
        ? '#9ec3f5'
        : '#fff3d6';
    sunShaftBaseOpacity =
      weather === 'rain'
        ? 0.0
        : weather === 'cloudy'
        ? 0.03
        : timeOfDay === 'sunset'
        ? 0.145
        : timeOfDay === 'morning'
        ? 0.12
        : timeOfDay === 'night'
        ? 0.055
        : 0.085;
    sunShaftsGroup.visible = sunShaftBaseOpacity > 0.005;
    sunShaftMats.forEach((m, idx) => {
      m.color.set(shaftColor);
      m.opacity = sunShaftBaseOpacity * sunShaftSpecs[idx].baseOp;
    });

    let cloudHex = '#eef4fa';
    let cloudOp = 0.46;
    if (timeOfDay === 'morning') {
      cloudHex = '#f5e4d0';
      cloudOp = 0.50;
    } else if (timeOfDay === 'sunset') {
      cloudHex = '#f09b6c';
      cloudOp = 0.56;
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

  // Update per-frame water drift + sky drift + 3D drifting clouds + beacon + rain animation (ZERO GC allocations)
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
    waterTex.offset.x = (time * 0.015 * waveSpeed) % 2;
    waterTex.offset.y = (time * 0.009 * waveSpeed) % 2;
    waterBump.offset.x = (-time * 0.021 * waveSpeed) % 2;
    waterBump.offset.y = (time * 0.013 * waveSpeed) % 2;

    skyDome.rotation.y += dt * (isNightTime ? 0.0014 : 0.0045);

    // Keep the wave-synced water shadow catcher centered under the player's speedboat fleet
    if (focusPos && waterShadowCatcher.visible) {
      waterShadowCatcher.position.set(
        Math.round(focusPos.x * 0.5) * 2,
        0.055,
        Math.round(focusPos.z * 0.5) * 2
      );
    }

    // Gentle breathing shimmer on volumetric sunbeams (cinema-lens atmosphere)
    if (sunShaftsGroup.visible) {
      for (let i = 0; i < sunShaftMats.length; i++) {
        const pulse = 0.84 + 0.16 * Math.sin(time * (0.45 + i * 0.12) + i * 1.7);
        sunShaftMats[i].opacity = sunShaftBaseOpacity * sunShaftSpecs[i].baseOp * pulse;
      }
    }

    // Drift 3D volumetric cumulus clouds gently across Waduk Logung
    const windMult = isRaining ? 2.1 : 1.0;
    for (let i = 0; i < driftingClouds.length; i++) {
      const cl = driftingClouds[i];
      cl.sprite.position.x += cl.speedX * windMult * dt;
      cl.sprite.position.z += cl.speedZ * windMult * dt;
      cl.sprite.position.y = cl.baseY + Math.sin(time * 0.25 + cl.phase) * 2.2;
      if (cl.sprite.position.x > 640) cl.sprite.position.x = -550;
      if (cl.sprite.position.z > 580) cl.sprite.position.z = -620;
      if (cl.sprite.position.z < -620) cl.sprite.position.z = 580;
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

    for (let i = 0; i < crowdList.length; i++) {
      const p = crowdList[i];
      const cheer = Math.max(0, Math.sin(time * 3.8 + p.phase)) * 0.12;
      dummy.position.set(p.x, p.y + 0.34 + cheer, p.z);
      dummy.rotation.set(0, p.facingYaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      crowdTorsoInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, p.y + 0.84 + cheer, p.z);
      dummy.updateMatrix();
      crowdHeadInst.setMatrixAt(i, dummy.matrix);
    }
    crowdTorsoInst.instanceMatrix.needsUpdate = true;
    crowdHeadInst.instanceMatrix.needsUpdate = true;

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

    const s0 = samples[0];
    startGateGroup.position.copy(s0.pos);
    startGateGroup.rotation.y = Math.atan2(s0.tangent.x, s0.tangent.z);
    const widthScale = THREE.MathUtils.clamp(s0.halfWidth / 19.5, 0.86, 1.08);
    startGateGroup.scale.set(widthScale, 1, 1);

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
      applyShadowFlags(startGateGroup, realShadowsActive, realShadowsActive);
      crowdTorsoInst.castShadow = false;
      crowdHeadInst.castShadow = false;
      dynamicShorePropsGroup.children.forEach((ch) => {
        if (ch instanceof THREE.Group) {
          applyShadowFlags(ch, realShadowsActive, realShadowsActive);
        }
      });
    },
    areRealShadowsActive: () => realShadowsActive,
    groundHeightAt,
    findClosestTrackSample,
    dispose,
  };

  return worldApi;
}
