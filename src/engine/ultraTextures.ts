import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Tileable periodic 2D hash & smooth value noise for seamless PBR maps.
 */
function hash2(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  let h = (px * 374761393 + py * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function periodicNoise2D(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2(ix, iy, freq, seed);
  const b = hash2(ix + 1, iy, freq, seed);
  const c = hash2(ix, iy + 1, freq, seed);
  const d = hash2(ix + 1, iy + 1, freq, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbmTileable(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += periodicNoise2D(u, v, freq, seed + o * 7919) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Converts a scalar height buffer (0..1) into a crisp tangent-space NormalMap CanvasTexture
 * using a seamless wrapping Sobel operator.
 */
function heightFieldToNormalTexture(
  heightData: Float32Array,
  size: number,
  strength: number,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const out = img.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightData[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = dz * invLen;

      const idx = (y * size + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (!isSoftwareGl) tex.anisotropy = Math.min(16, Math.max(4, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function finalizePbrTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (!isSoftwareGl) tex.anisotropy = Math.min(16, Math.max(4, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-definition seamless capillary water wave normal map (GTA 6 style dual-layer wavelets).
 */
export function createUltraWaterNormalMap(
  isSoftwareGl: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = isSoftwareGl ? 128 : 512;
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Multi-directional capillary swell + ultra-fine wind-driven micro-ripples
      const w1 = Math.sin((u * 4 + v * 2) * Math.PI * 2) * 0.24;
      const w2 = Math.cos((u * 3 - v * 5) * Math.PI * 2) * 0.20;
      const w3 = Math.sin((u * 7 + v * 6) * Math.PI * 2 + 1.1) * 0.14;
      const n1 = fbmTileable(u, v, 8, 4, 101) * 0.56;
      const n2 = fbmTileable(u + 0.37, v + 0.61, 16, 4, 307) * 0.34;
      const n3 = periodicNoise2D(u, v, 48, 709) * 0.14;
      const ridge = (1.0 - Math.abs(n1 * 2.0 - 1.0)) * 0.36;
      h[y * size + x] =
        0.5 + (w1 + w2 + w3) * 0.32 + (n1 - 0.5) * 0.55 + (n2 - 0.5) * 0.38 + (n3 - 0.5) * 0.24 + ridge * 0.26;
    }
  }

  return heightFieldToNormalTexture(h, size, 4.6, 1, 1, maxAnisotropy, isSoftwareGl);
}

/**
 * Architectural poured concrete PBR set (formwork panels, tie-rod dimples, tropical rain staining).
 */
export function createWeatheredConcretePbr(
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  repeatX = 4,
  repeatY = 2,
  baseTone: 'light' | 'weathered' = 'light'
): PbrTextureSet {
  const size = isSoftwareGl ? 128 : 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const h = new Float32Array(size * size);
  const baseR = baseTone === 'light' ? 192 : 150;
  const baseG = baseTone === 'light' ? 196 : 155;
  const baseB = baseTone === 'light' ? 200 : 159;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const coarse = fbmTileable(u, v, 6, 4, 411);
      const fine = fbmTileable(u, v, 24, 4, 919);
      const grit = periodicNoise2D(u, v, 96, 1217);
      const streak = fbmTileable(u, v * 0.25, 16, 3, 557);

      // Crisp architectural formwork panel seams + recessed tie-rod bolt dimples
      const seamX = Math.min(Math.abs(u - 0.5), Math.min(u, 1 - u));
      const seamY = Math.min(Math.abs(v - 0.5), Math.min(v, 1 - v));
      const seamMask = (seamX < 0.007 || seamY < 0.009) ? 0.22 : 0.0;

      const tx = ((u * 2) % 1) - 0.5;
      const ty = ((v * 2) % 1) - 0.5;
      const tieDist = Math.hypot(Math.abs(tx) - 0.28, Math.abs(ty) - 0.28);
      const tieDimple = tieDist < 0.022 ? (1.0 - tieDist / 0.022) * 0.35 : 0.0;

      // Subtle vertical tropical rain runoff weathering & moss tint near panel joints
      const stain = Math.max(0, streak - 0.53) * 0.56;
      const micro = (fine - 0.5) * 34 + (coarse - 0.5) * 26 + (grit - 0.5) * 18;

      const r = THREE.MathUtils.clamp(baseR + micro - (seamMask + tieDimple) * 95 - stain * 42, 38, 232);
      const g = THREE.MathUtils.clamp(baseG + micro - (seamMask + tieDimple) * 95 - stain * 30, 42, 234);
      const b = THREE.MathUtils.clamp(baseB + micro - (seamMask + tieDimple) * 92 - stain * 46, 40, 236);

      const idx = (y * size + x) * 4;
      cImg.data[idx] = r;
      cImg.data[idx + 1] = g;
      cImg.data[idx + 2] = b;
      cImg.data[idx + 3] = 255;

      const rough = THREE.MathUtils.clamp(Math.round((0.78 + (fine - 0.5) * 0.20 + stain * 0.18) * 255), 145, 250);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      h[y * size + x] = 0.5 + (coarse - 0.5) * 0.34 + (fine - 0.5) * 0.52 + (grit - 0.5) * 0.22 - (seamMask + tieDimple) * 1.3;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizePbrTex(colorCanvas, true, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
    normalMap: heightFieldToNormalTexture(h, size, 3.4, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
    roughnessMap: finalizePbrTex(roughCanvas, false, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
  };
}

/**
 * Weathered tropical asphalt PBR set for the Bendung Logung dam crest road & plaza.
 */
export function createAsphaltPbr(
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  repeatX = 12,
  repeatY = 2
): PbrTextureSet {
  const size = isSoftwareGl ? 128 : 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbmTileable(u, v, 4, 3, 733);
      const grit = periodicNoise2D(u, v, 96, 811);
      const med = fbmTileable(u, v, 20, 4, 619);

      // Subtle tire wear tracks along the road lanes
      const track1 = Math.exp(-Math.pow((v - 0.28) / 0.08, 2));
      const track2 = Math.exp(-Math.pow((v - 0.72) / 0.08, 2));
      const wear = Math.max(track1, track2);

      // High-detail mineral crushed-stone aggregate speckles
      const pebble = grit > 0.74 ? 26 : grit < 0.18 ? -16 : 0;
      const base = 42 + (macro - 0.5) * 18 + (med - 0.5) * 16 + pebble - wear * 7;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = THREE.MathUtils.clamp(base, 20, 108);
      cImg.data[idx + 1] = THREE.MathUtils.clamp(base + 3, 22, 112);
      cImg.data[idx + 2] = THREE.MathUtils.clamp(base + 7, 26, 118);
      cImg.data[idx + 3] = 255;

      // Tire wear tracks are slightly smoother/glossier under sunlight
      const rough = THREE.MathUtils.clamp(
        Math.round((0.88 - wear * 0.16 + (grit - 0.5) * 0.18) * 255),
        142,
        246
      );
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      h[y * size + x] = 0.5 + (grit - 0.5) * 0.62 + (med - 0.5) * 0.30;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizePbrTex(colorCanvas, true, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
    normalMap: heightFieldToNormalTexture(h, size, 3.8, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
    roughnessMap: finalizePbrTex(roughCanvas, false, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
  };
}

/**
 * Authentic Javanese Genteng curved roof tile PBR set (slate-blue Joglo, crimson, or terracotta).
 */
export function createRoofTilePbr(
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  hexColor: string,
  repeatX = 6,
  repeatY = 6
): PbrTextureSet {
  const size = isSoftwareGl ? 128 : 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const h = new Float32Array(size * size);
  const col = new THREE.Color(hexColor);
  const br = col.r * 255;
  const bg = col.g * 255;
  const bb = col.b * 255;

  const cols = 12;
  const rows = 10;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowF = v * rows;
    const rowI = Math.floor(rowF);
    const localV = rowF - rowI;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const colF = u * cols + (rowI % 2) * 0.5;
      const colI = Math.floor(colF);
      const localU = colF - colI;

      // Crisp curved scalloped genteng rib profile + deep overlapping lip AO shadow
      const arch = Math.sin(localU * Math.PI);
      const overlapShadow = localV < 0.16 ? 0.58 + (localV / 0.16) * 0.42 : 1.0;
      const tileVar = 0.85 + hash2(colI, rowI, cols, 991) * 0.28;
      const weather = (fbmTileable(u, v, 10, 4, 211) - 0.5) * 0.20;

      const shade = overlapShadow * (0.78 + arch * 0.28) * tileVar + weather;
      const idx = (y * size + x) * 4;
      cImg.data[idx] = THREE.MathUtils.clamp(br * shade, 15, 240);
      cImg.data[idx + 1] = THREE.MathUtils.clamp(bg * shade, 15, 240);
      cImg.data[idx + 2] = THREE.MathUtils.clamp(bb * shade, 15, 240);
      cImg.data[idx + 3] = 255;

      const rough = THREE.MathUtils.clamp(Math.round((0.68 - arch * 0.16 + weather * 0.4) * 255), 115, 238);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      h[y * size + x] = arch * 0.68 + (1.0 - localV) * 0.32;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizePbrTex(colorCanvas, true, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
    normalMap: heightFieldToNormalTexture(h, size, 4.2, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
    roughnessMap: finalizePbrTex(roughCanvas, false, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
  };
}

/**
 * Warm Javanese teak wood timber PBR set (rich wood fibers & plank seams) for Joglo pillars & piers.
 */
export function createTeakWoodPbr(
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  repeatX = 2,
  repeatY = 4
): PbrTextureSet {
  const size = isSoftwareGl ? 128 : 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = fbmTileable(u, v, 4, 3, 409) * 0.18;
      const ring = Math.sin((u * 14 + warp * 18) * Math.PI * 2) * 0.5 + 0.5;
      const fiber = fbmTileable(u * 4.0, v * 0.5, 20, 4, 521);
      // Dark plank grooves every 4 planks across tile width
      const plankEdge = Math.min((u * 4) % 1, 1 - ((u * 4) % 1));
      const groove = plankEdge < 0.025 ? 0.55 : 1.0;
      const grain = (ring * 0.55 + fiber * 0.45) * groove;

      const r = THREE.MathUtils.clamp(72 + grain * 54, 34, 152);
      const g = THREE.MathUtils.clamp(44 + grain * 35, 22, 108);
      const b = THREE.MathUtils.clamp(24 + grain * 21, 12, 68);

      const idx = (y * size + x) * 4;
      cImg.data[idx] = r;
      cImg.data[idx + 1] = g;
      cImg.data[idx + 2] = b;
      cImg.data[idx + 3] = 255;

      const rough = THREE.MathUtils.clamp(Math.round((0.70 - grain * 0.20) * 255), 115, 230);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      h[y * size + x] = (0.5 + (grain - 0.5) * 0.65) * groove;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizePbrTex(colorCanvas, true, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
    normalMap: heightFieldToNormalTexture(h, size, 3.0, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
    roughnessMap: finalizePbrTex(roughCanvas, false, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
  };
}

/**
 * Cream plastered tropical masonry wall PBR set for Pendopo Joglo & lakeside buildings.
 */
export function createPlasterWallPbr(
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  repeatX = 3,
  repeatY = 2
): PbrTextureSet {
  const size = isSoftwareGl ? 128 : 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbmTileable(u, v, 6, 4, 641);
      const trowel = fbmTileable(u, v, 24, 4, 769);
      const pore = periodicNoise2D(u, v, 80, 937);
      const shade = (macro - 0.5) * 22 + (trowel - 0.5) * 18 + (pore - 0.5) * 10;

      const idx = (y * size + x) * 4;
      cImg.data[idx] = THREE.MathUtils.clamp(226 + shade, 178, 240);
      cImg.data[idx + 1] = THREE.MathUtils.clamp(218 + shade, 172, 234);
      cImg.data[idx + 2] = THREE.MathUtils.clamp(202 + shade, 160, 220);
      cImg.data[idx + 3] = 255;

      const rough = THREE.MathUtils.clamp(Math.round((0.76 + (trowel - 0.5) * 0.18) * 255), 148, 238);
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;

      h[y * size + x] = 0.5 + (trowel - 0.5) * 0.48 + (macro - 0.5) * 0.24 + (pore - 0.5) * 0.16;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: finalizePbrTex(colorCanvas, true, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
    normalMap: heightFieldToNormalTexture(h, size, 2.4, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
    roughnessMap: finalizePbrTex(roughCanvas, false, repeatX, repeatY, maxAnisotropy, isSoftwareGl),
  };
}

/**
 * Marine non-slip diamond-plate EVA deck floor Normal Map + Marine stitched leather Normal Map
 * for ultra-realistic speedboat close-up detail (cockpit cam & garage showcase!).
 */
let cachedMarineBoatMaps: {
  deckNormal: THREE.CanvasTexture;
  leatherNormal: THREE.CanvasTexture;
  metalBrushedNormal: THREE.CanvasTexture;
} | null = null;

export function getMarineBoatDetailNormals(isSoftwareGl: boolean): {
  deckNormal: THREE.CanvasTexture;
  leatherNormal: THREE.CanvasTexture;
  metalBrushedNormal: THREE.CanvasTexture;
} {
  if (cachedMarineBoatMaps) return cachedMarineBoatMaps;

  const size = isSoftwareGl ? 128 : 512;

  // 1. Marine Non-Slip Diamond-Pattern EVA Deck Floor Normal Map
  const deckH = new Float32Array(size * size);
  const cells = 22;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * cells;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cells;
      const fu = Math.abs((u - Math.floor(u)) - 0.5) * 2;
      const fv = Math.abs((v - Math.floor(v)) - 0.5) * 2;
      const diamond = Math.max(0, 1.0 - (fu + fv));
      deckH[y * size + x] = diamond * diamond;
    }
  }
  const deckNormal = heightFieldToNormalTexture(deckH, size, 3.4, 6, 10, 8, isSoftwareGl);

  // 2. Marine Pebble-Grain Leather Vinyl Normal Map for Racing Bucket Seats
  const leatherH = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pebble = fbmTileable(u, v, 36, 4, 1301);
      const micro = periodicNoise2D(u, v, 96, 1511);
      leatherH[y * size + x] = pebble * 0.65 + micro * 0.35;
    }
  }
  const leatherNormal = heightFieldToNormalTexture(leatherH, size, 2.5, 5, 5, 8, isSoftwareGl);

  // 3. Anisotropic Brushed 316 Marine Stainless Steel Micro-Grain Normal Map
  const metalH = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const brush = periodicNoise2D(u * 0.25, v * 12.0, 48, 1877);
      metalH[y * size + x] = brush;
    }
  }
  const metalBrushedNormal = heightFieldToNormalTexture(metalH, size, 1.25, 3, 3, 8, isSoftwareGl);

  cachedMarineBoatMaps = { deckNormal, leatherNormal, metalBrushedNormal };
  return cachedMarineBoatMaps;
}

/**
 * Volumetric sunlit water-spray mist puff alpha texture (for photorealistic liquid rooster-tails
 * and bow-wave splashes instead of faceted polygons!).
 */
export function createVolumetricSprayTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRng(202699);

  ctx.clearRect(0, 0, size, size);

  // Soft outer misty cloudlet halo
  const baseGrad = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.48);
  baseGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  baseGrad.addColorStop(0.32, 'rgba(242, 251, 255, 0.72)');
  baseGrad.addColorStop(0.68, 'rgba(218, 242, 252, 0.26)');
  baseGrad.addColorStop(1, 'rgba(205, 238, 252, 0.0)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Layered organic liquid mist puffs & sunlit micro-droplet bursts
  for (let i = 0; i < 18; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = rand() * size * 0.26;
    const cx = size * 0.5 + Math.cos(ang) * dist;
    const cy = size * 0.5 + Math.sin(ang) * dist;
    const r = size * (0.10 + rand() * 0.16);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255, 255, 255, ${0.42 + rand() * 0.28})`);
    g.addColorStop(0.6, `rgba(232, 248, 255, ${0.18 + rand() * 0.14})`);
    g.addColorStop(1, 'rgba(220, 244, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp glistening fine water droplets around the mist fringe
  for (let i = 0; i < 36; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = size * (0.16 + rand() * 0.30);
    const dx = size * 0.5 + Math.cos(ang) * dist;
    const dy = size * 0.5 + Math.sin(ang) * dist;
    const dr = 1.0 + rand() * 2.2;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.45 + rand() * 0.45})`;
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a high-relief tangent-space NormalMap from an existing grayscale/height canvas
 * (used to upgrade Bendung Logung limestone riprap rocks from flat bump to true normal relief!).
 */
export function createNormalMapFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  strength: number,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): THREE.CanvasTexture {
  const size = sourceCanvas.width;
  const srcCtx = sourceCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, size, size).data;
  const h = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    h[i] = srcData[i * 4] / 255;
  }
  return heightFieldToNormalTexture(h, size, strength, repeatX, repeatY, maxAnisotropy, isSoftwareGl);
}

/**
 * Multi-scale organic tropical hillside soil, grass-tuft & volcanic rock micro-relief Normal Map
 * so terrain ridges, shorelines, and cliffs catch crisp directional sunlight instead of flat shading.
 */
export function createTerrainDetailNormalMap(
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  repeatX = 96,
  repeatY = 96
): THREE.CanvasTexture {
  const size = isSoftwareGl ? 128 : 512;
  const h = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbmTileable(u, v, 6, 4, 2111);
      const mid = fbmTileable(u + 0.19, v + 0.43, 18, 4, 3517);
      const fine = periodicNoise2D(u, v, 72, 4903);
      const microGrit = periodicNoise2D(u + 0.31, v + 0.77, 144, 6211);
      // Ridged volcanic soil, grass-tuft & rock-fracture micro-relief
      const ridge = 1.0 - Math.abs(mid * 2.0 - 1.0);
      h[y * size + x] = macro * 0.40 + ridge * 0.34 + fine * 0.18 + microGrit * 0.08;
    }
  }

  return heightFieldToNormalTexture(h, size, 4.4, repeatX, repeatY, maxAnisotropy, isSoftwareGl);
}

/**
 * Creates a seamless PBR texture set (albedo + Sobel normal map + mineral roughness map)
 * directly from a user-supplied rock photograph, cropping the pure interior rock surface
 * and cross-blending edges via half-offset feathering so 3D boulders wrap with zero seams
 * and zero background corners.
 */
export function createVolcanicRockPhotoPbr(
  imageUrl: string,
  isSoftwareGl: boolean,
  maxAnisotropy: number,
  repeatX = 2,
  repeatY = 2
): PbrTextureSet {
  const size = isSoftwareGl ? 128 : 512;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const nCtx = normalCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bakeNormalAndRoughness = () => {
    const src = cCtx.getImageData(0, 0, size, size).data;
    const h = new Float32Array(size * size);
    const rImg = rCtx.createImageData(size, size);
    const rd = rImg.data;

    for (let i = 0; i < size * size; i++) {
      const pi = i * 4;
      const lum = (src[pi] * 0.299 + src[pi + 1] * 0.587 + src[pi + 2] * 0.114) / 255;
      h[i] = lum;
      // Dark crevices stay matte rough (~0.96), bright mineral flecks get subtle micro-sheen (~0.66)
      const roughVal = Math.round(THREE.MathUtils.clamp(0.97 - Math.max(0, lum - 0.34) * 0.62, 0.64, 0.97) * 255);
      rd[pi] = roughVal;
      rd[pi + 1] = roughVal;
      rd[pi + 2] = roughVal;
      rd[pi + 3] = 255;
    }
    rCtx.putImageData(rImg, 0, 0);

    const nImg = nCtx.createImageData(size, size);
    const nd = nImg.data;
    const strength = 4.2;
    const sampleH = (x: number, y: number) => {
      const wx = ((x % size) + size) % size;
      const wy = ((y % size) + size) % size;
      return h[wy * size + wx];
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const tl = sampleH(x - 1, y - 1);
        const tc = sampleH(x, y - 1);
        const tr = sampleH(x + 1, y - 1);
        const ml = sampleH(x - 1, y);
        const mr = sampleH(x + 1, y);
        const bl = sampleH(x - 1, y + 1);
        const bc = sampleH(x, y + 1);
        const br = sampleH(x + 1, y + 1);

        const dX = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
        const dY = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
        const invLen = 1 / Math.sqrt(dX * dX + dY * dY + 1);

        const pi = (y * size + x) * 4;
        nd[pi] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
        nd[pi + 1] = Math.round((-dY * invLen * 0.5 + 0.5) * 255);
        nd[pi + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
        nd[pi + 3] = 255;
      }
    }
    nCtx.putImageData(nImg, 0, 0);
  };

  // Immediate dark granular basalt fallback before photo finishes decoding (zero pop/flash)
  const fImg = cCtx.createImageData(size, size);
  const fd = fImg.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = fbmTileable(u, v, 8, 4, 8317);
      const grit = periodicNoise2D(u, v, 64, 9127);
      const base = Math.round(52 + n * 42 + grit * 26);
      const pi = (y * size + x) * 4;
      fd[pi] = base;
      fd[pi + 1] = base + 2;
      fd[pi + 2] = base + 4;
      fd[pi + 3] = 255;
    }
  }
  cCtx.putImageData(fImg, 0, 0);
  bakeNormalAndRoughness();

  const configureTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = isSoftwareGl ? 1 : maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  const map = configureTex(colorCanvas, true);
  const normalMap = configureTex(normalCanvas, false);
  const roughnessMap = configureTex(roughCanvas, false);

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    // Crop the pure interior basalt surface (excludes studio background corners & outer drop shadow)
    const sx = Math.round(img.width * 0.20);
    const sy = Math.round(img.height * 0.14);
    const sw = Math.max(16, Math.round(img.width * 0.64));
    const sh = Math.max(16, Math.round(img.height * 0.70));

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = size;
    cropCanvas.height = size;
    const cropCtx = cropCanvas.getContext('2d')!;
    cropCtx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);

    // Build seamless half-offset wrap with smooth cosine edge feathering (zero visible seams)
    const srcData = cropCtx.getImageData(0, 0, size, size).data;
    const outImg = cCtx.createImageData(size, size);
    const out = outImg.data;
    const half = size >> 1;

    for (let y = 0; y < size; y++) {
      // Smooth weight: 1.0 in interior, fading cleanly to 0.0 at tile border
      const wy = Math.sin((y / size) * Math.PI);
      const wy2 = wy * wy;
      const syOff = (y + half) % size;
      for (let x = 0; x < size; x++) {
        const wx = Math.sin((x / size) * Math.PI);
        const wA = wx * wx * wy2;
        const sxOff = (x + half) % size;

        const iA = (y * size + x) * 4;
        const iB = (syOff * size + sxOff) * 4;

        // Weighted seamless blend between centered sample A and half-shifted sample B
        const wB = 1.0 - wA;
        out[iA] = Math.round(srcData[iA] * wA + srcData[iB] * wB);
        out[iA + 1] = Math.round(srcData[iA + 1] * wA + srcData[iB + 1] * wB);
        out[iA + 2] = Math.round(srcData[iA + 2] * wA + srcData[iB + 2] * wB);
        out[iA + 3] = 255;
      }
    }
    cCtx.putImageData(outImg, 0, 0);
    bakeNormalAndRoughness();

    map.needsUpdate = true;
    normalMap.needsUpdate = true;
    roughnessMap.needsUpdate = true;
  };
  img.src = imageUrl;

  return { map, normalMap, roughnessMap };
}


