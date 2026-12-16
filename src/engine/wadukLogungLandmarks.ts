import * as THREE from 'three';
import { TimeOfDay, WeatherType } from './gameStore';
import {
  createAsphaltPbr,
  createNormalMapFromCanvas,
  createPlasterWallPbr,
  createRoofTilePbr,
  createTeakWoodPbr,
  createWeatheredConcretePbr,
} from './ultraTextures';
import { loadOakTreeObjAssets } from './oakTreeObjLoader';

export interface DamShadowFootprint {
  lx: number;
  lz: number;
  width: number;
  depth: number;
  height: number;
  onWater?: boolean;
}

export interface WadukLogungDamComplexResult {
  group: THREE.Group;
  shadowFootprints: DamShadowFootprint[];
  setEnvironmentState: (timeOfDay: TimeOfDay, weather: WeatherType) => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Procedural pale cream/white limestone rockfill riprap texture matching the real
 * Bendungan Waduk Logung, Kudus embankment slope.
 */
function createLimestoneRiprapTextures(
  isSoftwareGl: boolean,
  maxAnisotropy: number
): {
  colorTex: THREE.CanvasTexture;
  bumpTex: THREE.CanvasTexture;
  normalTex: THREE.CanvasTexture;
} {
  const size = isSoftwareGl ? 256 : 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Deep crevice mortar base between stacked limestone boulders for crisp 3D rock separation
  ctx.fillStyle = '#8b8374';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1c1c1c';
  bCtx.fillRect(0, 0, size, size);

  const rand = seededRand(202615);
  const stonePalette = [
    '#d8d2c4',
    '#cfc8b8',
    '#c4bcab',
    '#dfd9cc',
    '#b8b09e',
    '#c8c1b2',
    '#a8a08e',
  ];

  // Layered angular limestone boulders across the entire slope face
  const stoneCount = isSoftwareGl ? 680 : 3400;
  for (let i = 0; i < stoneCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = (size / 512) * (3.8 + rand() * 7.8);
    const ry = rx * (0.58 + rand() * 0.50);
    const angle = rand() * Math.PI;
    const col = stonePalette[Math.floor(rand() * stonePalette.length)];
    const bVal = Math.round(138 + rand() * 114);

    const drawStone = (ox: number, oy: number) => {
      ctx.save();
      ctx.translate(x + ox, y + oy);
      ctx.rotate(angle);
      ctx.fillStyle = col;
      ctx.strokeStyle = 'rgba(72, 66, 56, 0.54)';
      ctx.lineWidth = Math.max(0.95, size / 440);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      bCtx.save();
      bCtx.translate(x + ox, y + oy);
      bCtx.rotate(angle);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.beginPath();
      bCtx.ellipse(0, 0, rx * 0.88, ry * 0.88, 0, 0, Math.PI * 2);
      bCtx.fill();
      bCtx.restore();
    };

    drawStone(0, 0);
    // Tile-wrap edge stones seamlessly
    if (x < rx + 2) drawStone(size, 0);
    if (x > size - rx - 2) drawStone(-size, 0);
    if (y < ry + 2) drawStone(0, size);
    if (y > size - ry - 2) drawStone(0, -size);
  }

  // Subtle horizontal contour berm bands (characteristic of compacted rockfill layers)
  for (let y = 0; y < size; y += Math.round(size / 8)) {
    ctx.fillStyle = 'rgba(92, 84, 72, 0.22)';
    ctx.fillRect(0, y, size, Math.max(3, size / 110));
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.repeat.set(9, 4);
  if (!isSoftwareGl) colorTex.anisotropy = Math.max(4, maxAnisotropy);
  colorTex.needsUpdate = true;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.colorSpace = THREE.NoColorSpace;
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.repeat.set(9, 4);
  if (!isSoftwareGl) bumpTex.anisotropy = Math.max(4, maxAnisotropy);
  bumpTex.needsUpdate = true;

  const normalTex = createNormalMapFromCanvas(
    bumpCanvas,
    4.8,
    9,
    4,
    maxAnisotropy,
    isSoftwareGl
  );

  return { colorTex, bumpTex, normalTex };
}

/**
 * Ground-mounted concrete slope lettering texture ("BENDUNGAN LOGUNG") seen along the
 * access road embankment in the Waduk Logung aerial photo.
 */
function createSlopeMonumentSignTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Sloped weathered gray concrete retaining slab matching the real Logung monument
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#b9c0c8');
  bg.addColorStop(0.5, '#adb5be');
  bg.addColorStop(1, '#9aa3ad');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 256);

  // Subtle vertical expansion joint lines on the concrete slope
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.22)';
  ctx.lineWidth = 2;
  for (let x = 64; x < 1024; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, 28);
    ctx.lineTo(x, 228);
    ctx.stroke();
  }

  // Manicured lush green turf edges framing top & bottom of the concrete slope
  ctx.fillStyle = '#4f8239';
  ctx.fillRect(0, 0, 1024, 30);
  ctx.fillRect(0, 226, 1024, 30);

  // Crisp concrete curb borders
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 30, 1024, 8);
  ctx.fillRect(0, 218, 1024, 8);

  // Large iconic 3D-effect golden-yellow block lettering "BENDUNG LOGUNG"
  ctx.font = '900 92px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Deep cast shadow behind raised concrete letters
  ctx.fillStyle = 'rgba(30, 41, 59, 0.58)';
  ctx.fillText('BENDUNG LOGUNG', 516, 134);
  // Warm olive-gold / yellow raised block letter fill
  ctx.fillStyle = '#c8aa32';
  ctx.fillText('BENDUNG LOGUNG', 512, 128);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#6f5c16';
  ctx.strokeText('BENDUNG LOGUNG', 512, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Terraced agricultural contour farmland texture (plowed warm earth rows + lush green crops)
 * matching the hillsides bordering the access road in the Waduk Logung photo.
 */
function createTerracedFarmlandTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#6f5136';
  ctx.fillRect(0, 0, 512, 512);

  // Curved warm brown plowed furrows on lower half
  for (let i = 0; i < 28; i++) {
    const y = 240 + i * 10;
    ctx.strokeStyle = i % 2 === 0 ? '#8c6a47' : '#583e27';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(256, y - 34, 512, y + 12);
    ctx.stroke();
  }

  // Vibrant tropical green terraced crop plots on upper half
  const greenGrad = ctx.createLinearGradient(0, 0, 0, 250);
  greenGrad.addColorStop(0, '#3e6e2e');
  greenGrad.addColorStop(0.55, '#4e8438');
  greenGrad.addColorStop(1, '#3b672b');
  ctx.fillStyle = greenGrad;
  ctx.fillRect(0, 0, 512, 248);

  for (let i = 0; i < 18; i++) {
    const y = 14 + i * 13;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(130, 185, 92, 0.35)' : 'rgba(28, 56, 22, 0.30)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(256, y + 18, 512, y - 8);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper to build an authentic Javanese tiered Joglo pavilion (Pendopo Joglo) with
 * elevated stone plinth, timber columns, cream walls, lower overhanging eaves, and
 * steep iconic pyramidal Joglo upper roof crown.
 */
function buildJavaneseJoglo(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  mats: {
    plinth: THREE.Material;
    wall: THREE.Material;
    roof: THREE.Material;
    trim: THREE.Material;
    wood: THREE.Material;
    windowGlass: THREE.Material;
  },
  width: number,
  depth: number,
  heightScale = 1.0
): THREE.Group {
  const g = new THREE.Group();

  // Elevated terraced masonry plinth
  const plinth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width + 2.4, 1.8, depth + 2.4)),
    mats.plinth
  );
  plinth.position.y = 0.9;
  g.add(plinth);

  // Cream main hall walls (2-story cream masonry matching the Logung Pendopo Joglo)
  const wallH = 5.4 * heightScale;
  const wallMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width * 0.8, wallH, depth * 0.8)),
    mats.wall
  );
  wallMesh.position.y = 1.8 + wallH * 0.5;
  g.add(wallMesh);

  // Ground-floor and upper-floor dark glazed timber window bands
  const lowerWinBand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width * 0.82, 1.35 * heightScale, depth * 0.82)),
    mats.windowGlass
  );
  lowerWinBand.position.y = 1.8 + wallH * 0.28;
  g.add(lowerWinBand);

  const upperWinBand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width * 0.82, 1.25 * heightScale, depth * 0.82)),
    mats.windowGlass
  );
  upperWinBand.position.y = 1.8 + wallH * 0.72;
  g.add(upperWinBand);

  // Crisp cream mid-floor horizontal cornice belt
  const beltBand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width * 0.85, 0.36, depth * 0.85)),
    mats.trim
  );
  beltBand.position.y = 1.8 + wallH * 0.5;
  g.add(beltBand);

  // Perimeter verandah pillars
  const colGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.22, wallH, 8));
  const halfW = width * 0.46;
  const halfD = depth * 0.46;
  for (const cx of [-halfW, 0, halfW]) {
    for (const cz of [-halfD, 0, halfD]) {
      if (cx === 0 && cz === 0) continue;
      const col = new THREE.Mesh(colGeo, mats.wood);
      col.position.set(cx, 1.8 + wallH * 0.5, cz);
      g.add(col);
    }
  }

  // Tier 1: Wide gently-sloped lower Javanese verandah eaves roof (dark slate-blue)
  const maxSpan = Math.max(width, depth);
  const rLower = maxSpan * 0.88;
  const lowerRoofH = 3.1 * heightScale;
  const lowerRoof = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(rLower, lowerRoofH, 4)),
    mats.roof
  );
  lowerRoof.rotation.y = Math.PI / 4;
  lowerRoof.scale.set(width / maxSpan, 1, depth / maxSpan);
  lowerRoof.position.y = 1.8 + wallH + lowerRoofH * 0.45;
  g.add(lowerRoof);

  // Bright pale-white eaves trim lining the lower roof edge (very crisp in photo 2)
  const eavesTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width * 1.18, 0.34, depth * 1.18)),
    mats.trim
  );
  eavesTrim.position.y = 1.8 + wallH + 0.14;
  g.add(eavesTrim);

  // Decorative cream fascia band between lower eaves and upper steep crown
  const fascia = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(width * 0.62, 0.55, depth * 0.62)),
    mats.trim
  );
  fascia.position.y = 1.8 + wallH + lowerRoofH * 0.78;
  g.add(fascia);

  // Tier 2: Steep iconic central Javanese Joglo pyramidal crown roof
  const rUpper = maxSpan * 0.48;
  const upperRoofH = 5.6 * heightScale;
  const upperRoof = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(rUpper, upperRoofH, 4)),
    mats.roof
  );
  upperRoof.rotation.y = Math.PI / 4;
  upperRoof.scale.set(width / maxSpan, 1, depth / maxSpan);
  upperRoof.position.y = 1.8 + wallH + lowerRoofH * 0.78 + upperRoofH * 0.48;
  g.add(upperRoof);

  // Bright silver-white corner hip ridge ribs ("jurai") accenting the dark Joglo pyramid
  const ribLen = Math.hypot(rUpper * 0.72, upperRoofH);
  const ribGeo = trackGeo(new THREE.BoxGeometry(0.24, ribLen, 0.24));
  const upperBaseY = 1.8 + wallH + lowerRoofH * 0.78;
  const ribTilt = Math.atan2(rUpper * 0.7, upperRoofH);
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const ribHolder = new THREE.Group();
    ribHolder.position.y = upperBaseY + upperRoofH * 0.48;
    ribHolder.rotation.y = angle;
    const rib = new THREE.Mesh(ribGeo, mats.trim);
    rib.position.z = rUpper * 0.35;
    rib.rotation.x = -ribTilt;
    ribHolder.add(rib);
    g.add(ribHolder);
  }

  // Traditional ornamental Mustaka roof ridge finial
  const finial = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.14, 0.42, 1.25, 6)),
    mats.trim
  );
  finial.position.y = 1.8 + wallH + lowerRoofH * 0.78 + upperRoofH + 0.38;
  g.add(finial);

  return g;
}

/**
 * Helper to build a square red-roofed control pavilion / lakeside viewing gazebo
 * (matching the red-roofed gatehouses on the spillway and lakeside promontory in the photo).
 */
function buildRedRoofPavilion(
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  mats: {
    base: THREE.Material;
    wall: THREE.Material;
    roof: THREE.Material;
    pillar: THREE.Material;
  },
  size: number,
  openSides = false
): THREE.Group {
  const g = new THREE.Group();

  const base = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(size + 0.8, 0.65, size + 0.8)),
    mats.base
  );
  base.position.y = 0.32;
  g.add(base);

  const wallH = size * 0.56;
  if (openSides) {
    const colGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.18, wallH, 6));
    const o = size * 0.42;
    for (const sx of [-o, o]) {
      for (const sz of [-o, o]) {
        const c = new THREE.Mesh(colGeo, mats.pillar);
        c.position.set(sx, 0.65 + wallH * 0.5, sz);
        g.add(c);
      }
    }
  } else {
    const body = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(size * 0.86, wallH, size * 0.86)),
      mats.wall
    );
    body.position.y = 0.65 + wallH * 0.5;
    g.add(body);
  }

  const roofH = size * 0.46;
  const roof = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(size * 0.92, roofH, 4)),
    mats.roof
  );
  roof.rotation.y = Math.PI / 4;
  roof.position.y = 0.65 + wallH + roofH * 0.46;
  g.add(roof);

  return g;
}

/**
 * Builds the complete photo-authentic Bendungan Waduk Logung, Kudus architectural complex:
 * 1. Massive sloped pale white/cream limestone rockfill dam embankment + crest asphalt road + guardrails
 * 2. Standalone in-water Menara Intake tower with cantilevered hipped observation cabin
 * 3. Concrete spillway weir, stepped retaining walls, raised planter promenade & twin red-roofed gate pavilions
 * 4. Terraced lakeside promontory with iconic Javanese Joglo management complex, red-roofed viewing gazebo & secondary pavilion
 * 5. Curving pale concrete access road, white slope embankment with "BENDUNGAN LOGUNG" lettering, vibrant blue viewing tower,
 *    orange-roofed entrance pendopo & adjacent terraced contour farmland
 */
export function createWadukLogungDamComplex(opts: {
  isSoftwareGl: boolean;
  maxAnisotropy: number;
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
}): WadukLogungDamComplexResult {
  const { isSoftwareGl, maxAnisotropy, trackGeo, trackMat, trackTex } = opts;

  const damGroup = new THREE.Group();
  damGroup.name = 'Bendungan_Waduk_Logung_Complex';
  // Positioned right along the SOUTH waterline (-Z) facing NORTH (+Z) toward Gunung Muria!
  // In Three.js right-handed coordinates (+Z = North): +X = WEST (Barat), -X = EAST (Timur)!
  // West (+X) = Horizontal Spillway, Blue Tower, BENDUNG LOGUNG Sign & Pendopo Joglo | East (-X) = Long 342m White Rockfill Dam
  damGroup.position.set(-48, 0, -470);
  damGroup.rotation.y = -0.04;
  damGroup.scale.setScalar(1.22);

  const shadowFootprints: DamShadowFootprint[] = [];

  // --- Shared Ultra-Realistic PBR Materials calibrated to Bendung Logung, Kudus ---
  const {
    colorTex: riprapColor,
    bumpTex: riprapBump,
    normalTex: riprapNormal,
  } = createLimestoneRiprapTextures(isSoftwareGl, maxAnisotropy);
  trackTex(riprapColor);
  trackTex(riprapBump);
  trackTex(riprapNormal);

  const concreteLightPbr = createWeatheredConcretePbr(isSoftwareGl, maxAnisotropy, 5, 2, 'light');
  trackTex(concreteLightPbr.map);
  trackTex(concreteLightPbr.normalMap);
  trackTex(concreteLightPbr.roughnessMap);

  const concreteWeatheredPbr = createWeatheredConcretePbr(isSoftwareGl, maxAnisotropy, 4, 2, 'weathered');
  trackTex(concreteWeatheredPbr.map);
  trackTex(concreteWeatheredPbr.normalMap);
  trackTex(concreteWeatheredPbr.roughnessMap);

  const asphaltPbr = createAsphaltPbr(isSoftwareGl, maxAnisotropy, 16, 2);
  trackTex(asphaltPbr.map);
  trackTex(asphaltPbr.normalMap);
  trackTex(asphaltPbr.roughnessMap);

  const plasterPbr = createPlasterWallPbr(isSoftwareGl, maxAnisotropy, 3, 2);
  trackTex(plasterPbr.map);
  trackTex(plasterPbr.normalMap);
  trackTex(plasterPbr.roughnessMap);

  const jogloRoofPbr = createRoofTilePbr(isSoftwareGl, maxAnisotropy, '#363b52', 7, 7);
  trackTex(jogloRoofPbr.map);
  trackTex(jogloRoofPbr.normalMap);
  trackTex(jogloRoofPbr.roughnessMap);

  const crimsonRoofPbr = createRoofTilePbr(isSoftwareGl, maxAnisotropy, '#bd2f3c', 5, 5);
  trackTex(crimsonRoofPbr.map);
  trackTex(crimsonRoofPbr.normalMap);
  trackTex(crimsonRoofPbr.roughnessMap);

  const terracottaRoofPbr = createRoofTilePbr(isSoftwareGl, maxAnisotropy, '#c46435', 5, 5);
  trackTex(terracottaRoofPbr.map);
  trackTex(terracottaRoofPbr.normalMap);
  trackTex(terracottaRoofPbr.roughnessMap);

  const teakWoodPbr = createTeakWoodPbr(isSoftwareGl, maxAnisotropy, 2, 4);
  trackTex(teakWoodPbr.map);
  trackTex(teakWoodPbr.normalMap);
  trackTex(teakWoodPbr.roughnessMap);

  const riprapMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: riprapColor,
      normalMap: riprapNormal,
      normalScale: new THREE.Vector2(1.65, 1.65),
      bumpMap: riprapBump,
      bumpScale: 0.34,
      color: '#dcd6c8',
      roughness: 0.90,
      metalness: 0.02,
    })
  );
  // Realistic darkened wet-waterline band & mossy splash zone where reservoir waves lap the limestone dam
  riprapMat.customProgramCacheKey = () => 'bendung_logung_wet_riprap_v2';
  riprapMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRiprapWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvRiprapWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRiprapWorldPos;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float _wetBand = 1.0 - smoothstep(0.15, 2.35, vRiprapWorldPos.y);
        float _mossBand = smoothstep(0.6, 1.6, vRiprapWorldPos.y) * (1.0 - smoothstep(1.6, 3.6, vRiprapWorldPos.y));
        float _mNoise = sin(vRiprapWorldPos.x * 0.24) * cos(vRiprapWorldPos.z * 0.31) * 0.5 + 0.5;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.46, 0.50, 0.48), _wetBand * 0.72);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.76, 0.84, 0.68), _mossBand * _mNoise * 0.34);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float _wetRough = 1.0 - smoothstep(0.1, 2.1, vRiprapWorldPos.y);
        roughnessFactor = mix(roughnessFactor, 0.22, _wetRough * 0.78);`
      );
  };

  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: concreteLightPbr.map,
      normalMap: concreteLightPbr.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: concreteLightPbr.roughnessMap,
      color: '#d4d8de',
      roughness: 0.86,
      metalness: 0.04,
    })
  );
  const weatheredConcreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: concreteWeatheredPbr.map,
      normalMap: concreteWeatheredPbr.normalMap,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: concreteWeatheredPbr.roughnessMap,
      color: '#c2c8d0',
      roughness: 0.90,
      metalness: 0.04,
    })
  );
  const paleConcreteSlopeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: concreteLightPbr.map,
      normalMap: concreteLightPbr.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      color: '#dcd9d0',
      roughness: 0.88,
      metalness: 0.03,
    })
  );
  const asphaltMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: asphaltPbr.map,
      normalMap: asphaltPbr.normalMap,
      normalScale: new THREE.Vector2(1.50, 1.50),
      roughnessMap: asphaltPbr.roughnessMap,
      color: '#cbd2dc',
      roughness: 0.88,
      metalness: 0.05,
    })
  );
  const whitePaintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#dce3ec',
      roughness: 0.58,
      metalness: 0.04,
      clearcoat: 0.08,
      clearcoatRoughness: 0.45,
      envMapIntensity: 0.42,
    })
  );
  const creamWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: plasterPbr.map,
      normalMap: plasterPbr.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: plasterPbr.roughnessMap,
      color: '#ebe4d6',
      roughness: 0.80,
      metalness: 0.03,
    })
  );
  const jogloRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: jogloRoofPbr.map,
      normalMap: jogloRoofPbr.normalMap,
      normalScale: new THREE.Vector2(1.55, 1.55),
      roughnessMap: jogloRoofPbr.roughnessMap,
      color: '#dce0ea',
      roughness: 0.74,
      metalness: 0.10,
    })
  );
  const crimsonRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: crimsonRoofPbr.map,
      normalMap: crimsonRoofPbr.normalMap,
      normalScale: new THREE.Vector2(1.50, 1.50),
      roughnessMap: crimsonRoofPbr.roughnessMap,
      color: '#ebdddd',
      roughness: 0.66,
      metalness: 0.08,
    })
  );
  const terracottaRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: terracottaRoofPbr.map,
      normalMap: terracottaRoofPbr.normalMap,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: terracottaRoofPbr.roughnessMap,
      color: '#ebdfd8',
      roughness: 0.70,
      metalness: 0.06,
    })
  );
  const intakeRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: jogloRoofPbr.map,
      normalMap: jogloRoofPbr.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      color: '#8da1b8',
      roughness: 0.62,
      metalness: 0.16,
    })
  );
  const railBlueMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#1d6bd6',
      roughness: 0.48,
      metalness: 0.28,
      clearcoat: 0.18,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.48,
    })
  );
  const towerBlueMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#1a6ef0',
      roughness: 0.46,
      metalness: 0.30,
      clearcoat: 0.20,
      clearcoatRoughness: 0.40,
      envMapIntensity: 0.50,
    })
  );
  const darkWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: teakWoodPbr.map,
      normalMap: teakWoodPbr.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: teakWoodPbr.roughnessMap,
      color: '#ccb094',
      roughness: 0.78,
      metalness: 0.04,
    })
  );
  const planterGrassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#477a32', roughness: 0.90, metalness: 0.02 })
  );
  const windowGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#142336',
      roughness: 0.20,
      metalness: 0.16,
      clearcoat: 0.38,
      clearcoatRoughness: 0.22,
      reflectivity: 0.48,
      envMapIntensity: 0.65,
      emissive: '#0c1829',
      emissiveIntensity: 0.12,
    })
  );
  const lampBulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fff6de',
      emissive: '#ffd080',
      emissiveIntensity: 0.08,
      roughness: 0.16,
      metalness: 0.04,
    })
  );

  // ============================================================================
  // 1. MASSIVE LONG SLOPED WHITE LIMESTONE ROCKFILL DAM EMBANKMENT (localX: -236 .. +44 => 342m Eastward!)
  // ============================================================================
  // Trapezoidal cross-section extruded along X: broad gently-sloped waterside & downstream faces
  const damLen = 280;
  const damCenterX = -96;
  const damHeight = 19.5;
  const crestHalfZ = 5.4;
  const baseHalfZ = 34.5; // wide ~30° rockfill slope plunging directly into the open reservoir water!

  const damShape = new THREE.Shape();
  damShape.moveTo(-baseHalfZ, -4.5);
  damShape.lineTo(-crestHalfZ, damHeight);
  damShape.lineTo(crestHalfZ, damHeight);
  damShape.lineTo(baseHalfZ, -4.5);
  damShape.closePath();

  const damExtrudeGeo = trackGeo(
    new THREE.ExtrudeGeometry(damShape, {
      depth: damLen,
      bevelEnabled: false,
      steps: 1,
    })
  );
  // Rotate so extrusion length runs along +X, profile X runs along Z, profile Y stays Y
  damExtrudeGeo.rotateY(Math.PI / 2);
  // Normalize UVs so the white limestone boulder texture tiles evenly on the broad slope face
  const damPosAttr = damExtrudeGeo.attributes.position as THREE.BufferAttribute;
  const damUvAttr = damExtrudeGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < damPosAttr.count; i++) {
    const px = damPosAttr.getX(i);
    const py = damPosAttr.getY(i);
    const pz = damPosAttr.getZ(i);
    damUvAttr.setXY(i, px * 0.032, (pz + py * 0.85) * 0.038);
  }
  damUvAttr.needsUpdate = true;

  const damEmbankment = new THREE.Mesh(damExtrudeGeo, riprapMat);
  damEmbankment.position.set(damCenterX - damLen * 0.5, 0, 0);
  damGroup.add(damEmbankment);

  // Dark Asphalt Crest Inspection Road running along the entire top of the long limestone dam
  const crestRoad = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(damLen + 2, 0.55, 9.2)),
    asphaltMat
  );
  crestRoad.position.set(damCenterX, damHeight + 0.25, 0);
  damGroup.add(crestRoad);

  // Dashed white road centerline markings along dam crest
  const dashGeo = trackGeo(new THREE.BoxGeometry(4.2, 0.08, 0.26));
  for (let dx = damCenterX - damLen * 0.47; dx <= damCenterX + damLen * 0.47; dx += 10.5) {
    const dash = new THREE.Mesh(dashGeo, whitePaintMat);
    dash.position.set(dx, damHeight + 0.54, 0);
    damGroup.add(dash);
  }

  // Blue & white metal safety guardrails lining both edges of the long dam crest road
  const railBarGeo = trackGeo(new THREE.BoxGeometry(damLen + 1, 0.35, 0.32));
  const curbGeo = trackGeo(new THREE.BoxGeometry(damLen + 1, 0.52, 0.72));
  for (const zSide of [-1, 1]) {
    const curb = new THREE.Mesh(curbGeo, whitePaintMat);
    curb.position.set(damCenterX, damHeight + 0.55, zSide * 4.85);
    damGroup.add(curb);

    const rail = new THREE.Mesh(railBarGeo, railBlueMat);
    rail.position.set(damCenterX, damHeight + 1.25, zSide * 4.85);
    damGroup.add(rail);
  }

  // Row of sleek dam crest lamp posts lining the lake-facing (North / +Z) edge
  const lampPoleGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 5.2, 6));
  const lampHeadGeo = trackGeo(new THREE.BoxGeometry(0.85, 0.22, 0.36));
  const lampBulbGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.12, 0.28));
  for (let lx = damCenterX - 128; lx <= damCenterX + 128; lx += 26) {
    const pole = new THREE.Mesh(lampPoleGeo, whitePaintMat);
    pole.position.set(lx, damHeight + 2.8, 4.75);
    damGroup.add(pole);

    const head = new THREE.Mesh(lampHeadGeo, whitePaintMat);
    head.position.set(lx, damHeight + 5.35, 4.35);
    damGroup.add(head);

    const bulb = new THREE.Mesh(lampBulbGeo, lampBulbMat);
    bulb.position.set(lx, damHeight + 5.21, 4.35);
    damGroup.add(bulb);
  }

  // Downstream concrete rainwater drainage gutters cutting down the South (-Z) rockfill slope
  const drainChuteGeo = trackGeo(new THREE.BoxGeometry(2.1, 0.55, 34));
  for (const dOff of [-48, 36]) {
    const drainChute = new THREE.Mesh(drainChuteGeo, weatheredConcreteMat);
    drainChute.position.set(damCenterX + dOff, damHeight * 0.46, -20.5);
    drainChute.rotation.x = -0.62;
    drainChute.rotation.y = -0.18;
    damGroup.add(drainChute);
  }

  // Far-end Concrete Retaining Abutment Wall (East end, -X side)
  const farAbutmentWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(18, 18, 28)),
    concreteMat
  );
  farAbutmentWall.position.set(damCenterX - damLen * 0.5 - 4, 8.6, -16);
  farAbutmentWall.rotation.y = -0.34;
  damGroup.add(farAbutmentWall);

  shadowFootprints.push(
    { lx: damCenterX, lz: 2, width: damLen, depth: 56, height: damHeight, onWater: false }
  );

  // ============================================================================
  // 2. STANDALONE IN-WATER MENARA INTAKE TOWER (standing out in open water right in front of the long dam!)
  // ============================================================================
  const intakeGroup = new THREE.Group();
  intakeGroup.name = 'Menara_Intake_Waduk_Logung';
  // Stands cleanly in open southern-bay water directly North (+Z) of the white rockfill slope
  intakeGroup.position.set(-22, 0, 41);

  // Submerged concrete foundation plinth + slender vertical square intake shaft
  const intakeBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(5.6, 5.5, 5.6)),
    weatheredConcreteMat
  );
  intakeBase.position.y = -1.2;
  intakeGroup.add(intakeBase);

  const intakeShaft = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.8, 12.2, 3.8)),
    concreteMat
  );
  intakeShaft.position.y = 6.2;
  intakeGroup.add(intakeShaft);

  // Cantilevered upper concrete control house with wrap-around window openings
  const intakeCabin = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(6.4, 3.6, 6.4)),
    creamWallMat
  );
  intakeCabin.position.y = 13.6;
  intakeGroup.add(intakeCabin);

  const intakeWin = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(6.55, 1.35, 6.55)),
    windowGlassMat
  );
  intakeWin.position.y = 13.85;
  intakeGroup.add(intakeWin);

  // Iconic cantilevered blue-gray hipped pyramidal roof
  const intakeRoof = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(5.8, 2.7, 4)),
    intakeRoofMat
  );
  intakeRoof.rotation.y = Math.PI / 4;
  intakeRoof.position.y = 16.65;
  intakeGroup.add(intakeRoof);

  damGroup.add(intakeGroup);
  shadowFootprints.push({ lx: -22, lz: 41, width: 7.2, depth: 7.2, height: 18, onWater: true });

  // ============================================================================
  // 3. MEPET WEST-SIDE (+X) HORIZONTAL SPILLWAY PROMENADE ("TAMAN PELIMPAH")
  //    Directly flush against the west end of the long white rockfill dam (localX: +44 .. +104)
  //    running horizontally westward right along the reservoir waterline, matching the reference photo!
  // ============================================================================
  const spillwayGroup = new THREE.Group();
  spillwayGroup.name = 'Spillway_Pelimpah_Logung';
  spillwayGroup.position.set(0, 0, 0);

  // Dark-asphalt dam-crest junction flare seamlessly linking the rockfill crest road to the west promenade & spillway chute
  const junctionApron = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(14, 1.2, 15)),
    asphaltMat
  );
  junctionApron.position.set(48, damHeight - 0.1, 0);
  spillwayGroup.add(junctionApron);

  // Concrete spillway overflow discharge chute descending South (-Z) cleanly below the junction bridge
  const southChuteFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(13, 1.8, 34)),
    weatheredConcreteMat
  );
  southChuteFloor.position.set(48, damHeight * 0.48, -22);
  southChuteFloor.rotation.x = -0.58;
  spillwayGroup.add(southChuteFloor);

  const southChuteWallGeo = trackGeo(new THREE.BoxGeometry(2.2, 14, 34));
  for (const wx of [41.2, 54.8]) {
    const cw = new THREE.Mesh(southChuteWallGeo, concreteMat);
    cw.position.set(wx, damHeight * 0.52, -21);
    cw.rotation.x = -0.34;
    spillwayGroup.add(cw);
  }

  // Long horizontal reinforced concrete spillway promenade block hugging the lake edge (localX: +46 .. +104, localZ: +2 .. +20)
  const promLen = 58;
  const promCenterX = 75;
  const promCenterZ = 10.5;
  const promDeckY = 18.2;

  const promWallBody = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(promLen, promDeckY + 4.5, 17.5)),
    concreteMat
  );
  promWallBody.position.set(promCenterX, (promDeckY - 4.5) * 0.5, promCenterZ);
  spillwayGroup.add(promWallBody);

  // Iconic vertical concrete structural buttress pilasters along both North (lake) and South (road) walls of the promenade
  const ribGeo = trackGeo(new THREE.BoxGeometry(1.15, promDeckY + 2.5, 1.35));
  for (let rx = 49; rx <= 101; rx += 5.2) {
    const northRib = new THREE.Mesh(ribGeo, weatheredConcreteMat);
    northRib.position.set(rx, promDeckY * 0.5 - 0.8, promCenterZ + 9.0);
    spillwayGroup.add(northRib);

    const southRib = new THREE.Mesh(ribGeo, weatheredConcreteMat);
    southRib.position.set(rx, promDeckY * 0.5 - 0.8, promCenterZ - 9.0);
    spillwayGroup.add(southRib);
  }

  // Bright pale-concrete promenade top deck flush with the dam junction
  const promDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(promLen + 1.2, 0.75, 18.6)),
    paleConcreteSlopeMat
  );
  promDeck.position.set(promCenterX, promDeckY + 0.35, promCenterZ);
  spillwayGroup.add(promDeck);

  // Crisp white/gray perimeter parapet balustrades running along the lakeside & road sides of the promenade
  const promParapetGeo = trackGeo(new THREE.BoxGeometry(promLen + 0.8, 1.15, 0.65));
  for (const pzSide of [-8.9, 8.9]) {
    const parapet = new THREE.Mesh(promParapetGeo, whitePaintMat);
    parapet.position.set(promCenterX, promDeckY + 1.2, promCenterZ + pzSide);
    spillwayGroup.add(parapet);
  }

  // Manicured rectangular green lawn planter beds + 3D Oak Trees (.OBJ) lining the promenade
  const promPlanterCurbGeo = trackGeo(new THREE.BoxGeometry(10.8, 0.65, 6.2));
  const promPlanterGrassGeo = trackGeo(new THREE.BoxGeometry(9.6, 0.78, 5.0));

  for (const px of [64.5, 89.5, 99.0]) {
    const isEndBed = px > 95;
    const curbMesh = new THREE.Mesh(
      isEndBed ? trackGeo(new THREE.BoxGeometry(6.4, 0.65, 6.2)) : promPlanterCurbGeo,
      whitePaintMat
    );
    curbMesh.position.set(px, promDeckY + 0.95, promCenterZ + 2.2);
    spillwayGroup.add(curbMesh);

    const grassMesh = new THREE.Mesh(
      isEndBed ? trackGeo(new THREE.BoxGeometry(5.2, 0.78, 5.0)) : promPlanterGrassGeo,
      planterGrassMat
    );
    grassMesh.position.set(px, promDeckY + 1.0, promCenterZ + 2.2);
    spillwayGroup.add(grassMesh);
  }

  // Row of 3D Oak Trees (.OBJ) along the lakeside edge of the spillway promenade
  const promOakBarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.0,
    })
  );
  const promOakLeafMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.66,
      metalness: 0.0,
    })
  );
  const promTreeXs = [59, 68, 84, 93, 100];
  void loadOakTreeObjAssets()
    .then((assets) => {
      const barkInst = new THREE.InstancedMesh(
        assets.lod0.barkGeo,
        promOakBarkMat,
        promTreeXs.length
      );
      barkInst.name = 'Spillway_OakTree3D_Bark';
      const leafInst = new THREE.InstancedMesh(
        assets.lod0.foliageGeo,
        promOakLeafMat,
        promTreeXs.length
      );
      leafInst.name = 'Spillway_OakTree3D_Foliage';

      const m = new THREE.Object3D();
      promTreeXs.forEach((oakX, idx) => {
        const h = 6.2 + (idx % 3) * 0.55;
        m.position.set(oakX, promDeckY + 0.65, promCenterZ + 6.8);
        m.rotation.set(0, idx * 1.25 + 0.3, 0);
        m.scale.set(h, h, h);
        m.updateMatrix();
        barkInst.setMatrixAt(idx, m.matrix);
        leafInst.setMatrixAt(idx, m.matrix);
      });
      barkInst.instanceMatrix.needsUpdate = true;
      leafInst.instanceMatrix.needsUpdate = true;
      spillwayGroup.add(barkInst);
      spillwayGroup.add(leafInst);
    })
    .catch(() => {
      // Non-fatal if OBJ asset fetch is interrupted
    });

  // Red-Roofed Control Pavilion #1 right at the Dam Junction (East end of promenade, localX = +53.5)
  const gateHouse1 = buildRedRoofPavilion(
    trackGeo,
    { base: concreteMat, wall: creamWallMat, roof: crimsonRoofMat, pillar: whitePaintMat },
    6.4,
    false
  );
  gateHouse1.position.set(53.5, promDeckY + 0.7, promCenterZ + 0.4);
  spillwayGroup.add(gateHouse1);

  // Iconic Stepped Gray Concrete Pyramid Plinth + Red-Roofed Center Pavilion #2 (middle of promenade, localX = +77)
  const step1 = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(10.4, 0.85, 10.4)),
    weatheredConcreteMat
  );
  step1.position.set(77, promDeckY + 1.1, promCenterZ + 0.4);
  spillwayGroup.add(step1);

  const step2 = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(8.2, 0.85, 8.2)),
    concreteMat
  );
  step2.position.set(77, promDeckY + 1.9, promCenterZ + 0.4);
  spillwayGroup.add(step2);

  const gateHouse2 = buildRedRoofPavilion(
    trackGeo,
    { base: whitePaintMat, wall: creamWallMat, roof: crimsonRoofMat, pillar: whitePaintMat },
    5.2,
    true
  );
  gateHouse2.position.set(77, promDeckY + 2.3, promCenterZ + 0.4);
  spillwayGroup.add(gateHouse2);

  // Brown/Terracotta-Roofed Square Guard Shelter ("Pos Jaga") nestled right South of the dam junction (exact photo match!)
  const guardPlinth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(12, 13.5, 12)),
    weatheredConcreteMat
  );
  guardPlinth.position.set(57, 6.2, -13);
  spillwayGroup.add(guardPlinth);

  const guardPost = buildRedRoofPavilion(
    trackGeo,
    { base: concreteMat, wall: darkWoodMat, roof: terracottaRoofMat, pillar: darkWoodMat },
    7.2,
    false
  );
  guardPost.position.set(57, 13.0, -13);
  spillwayGroup.add(guardPost);

  damGroup.add(spillwayGroup);
  shadowFootprints.push(
    { lx: 75, lz: 10.5, width: 60, depth: 20, height: 22, onWater: false },
    { lx: 57, lz: -13, width: 9, depth: 9, height: 18, onWater: false }
  );

  // ============================================================================
  // 4. MEPET BLUE STEEL VIEWING TOWER, GOLDEN "BENDUNG LOGUNG" SLOPE MONUMENT
  //    & CURVED VISITOR PARKING PLAZA WITH WHITE-CURBED GREEN MEDIAN ISLAND
  //    (localX: +104 .. +166, immediately west of the horizontal spillway promenade!)
  // ============================================================================
  const accessGroup = new THREE.Group();
  accessGroup.name = 'Plaza_Akses_Bendung_Logung';
  accessGroup.position.set(0, 0, 0);

  // Retaining base embankment supporting the Blue Tower, "BENDUNG LOGUNG" slope sign & parking apron
  const westBankBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(84, 15.6, 48)),
    paleConcreteSlopeMat
  );
  westBankBase.position.set(134, 6.8, -11);
  accessGroup.add(westBankBase);

  // Open Cobalt-Blue Steel Lattice Viewing Tower ("Menara Pandang Biru") standing right MEPET at west end of spillway!
  const blueTowerGroup = new THREE.Group();
  blueTowerGroup.position.set(108.5, 14.6, 10.0);

  const btPlinth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(7.2, 1.6, 7.2)),
    concreteMat
  );
  btPlinth.position.y = 0.8;
  blueTowerGroup.add(btPlinth);

  // 4 tall cobalt-blue corner structural steel columns rising cleanly above the spillway promenade
  const btColGeo = trackGeo(new THREE.BoxGeometry(0.46, 17.8, 0.46));
  const halfSpan = 2.55;
  for (const bx of [-halfSpan, halfSpan]) {
    for (const bz of [-halfSpan, halfSpan]) {
      const col = new THREE.Mesh(btColGeo, towerBlueMat);
      col.position.set(bx, 10.4, bz);
      blueTowerGroup.add(col);
    }
  }

  // Horizontal blue perimeter ring beams & observation decks at mid-landing, upper deck, and open crown
  const beamXGeo = trackGeo(new THREE.BoxGeometry(halfSpan * 2 + 0.44, 0.38, 0.38));
  const beamZGeo = trackGeo(new THREE.BoxGeometry(0.38, 0.38, halfSpan * 2 + 0.44));
  for (const levelY of [6.8, 12.8, 14.3, 18.9]) {
    for (const bz of [-halfSpan, halfSpan]) {
      const bxBeam = new THREE.Mesh(beamXGeo, towerBlueMat);
      bxBeam.position.set(0, levelY, bz);
      blueTowerGroup.add(bxBeam);
    }
    for (const bx of [-halfSpan, halfSpan]) {
      const bzBeam = new THREE.Mesh(beamZGeo, towerBlueMat);
      bzBeam.position.set(bx, levelY, 0);
      blueTowerGroup.add(bzBeam);
    }
  }

  // Mid-level landing & upper observation deck plates
  const deckGeo = trackGeo(new THREE.BoxGeometry(halfSpan * 2 + 0.36, 0.4, halfSpan * 2 + 0.36));
  const midDeck = new THREE.Mesh(deckGeo, weatheredConcreteMat);
  midDeck.position.y = 6.75;
  blueTowerGroup.add(midDeck);

  const topDeck = new THREE.Mesh(deckGeo, towerBlueMat);
  topDeck.position.y = 12.75;
  blueTowerGroup.add(topDeck);

  // Exterior diagonal blue zigzag steel stair flights climbing ground -> mid landing -> top deck
  const stairGeo = trackGeo(new THREE.BoxGeometry(6.0, 0.3, 1.45));
  const stair1 = new THREE.Mesh(stairGeo, towerBlueMat);
  stair1.position.set(0, 4.0, halfSpan + 0.72);
  stair1.rotation.z = -0.72;
  blueTowerGroup.add(stair1);

  const stair2 = new THREE.Mesh(stairGeo, towerBlueMat);
  stair2.position.set(0, 9.8, halfSpan + 0.72);
  stair2.rotation.z = 0.72;
  blueTowerGroup.add(stair2);

  accessGroup.add(blueTowerGroup);

  // Iconic ground-mounted golden-yellow "BENDUNG LOGUNG" sloped concrete slab right West of the Blue Tower!
  const slopeSignTex = trackTex(createSlopeMonumentSignTexture(maxAnisotropy));
  const slopeSignMat = trackMat(
    new THREE.MeshStandardMaterial({ map: slopeSignTex, roughness: 0.74, metalness: 0.05 })
  );
  const slopeSignBacking = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(46, 2.4, 11.2)),
    weatheredConcreteMat
  );
  slopeSignBacking.position.set(138, 15.6, 6.2);
  slopeSignBacking.rotation.set(0.42, 0.06, 0);
  accessGroup.add(slopeSignBacking);

  const slopeSignPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(45, 10.6)),
    slopeSignMat
  );
  slopeSignPlane.position.set(138, 16.95, 6.85);
  slopeSignPlane.rotation.set(-Math.PI * 0.36, 0.06, 0);
  accessGroup.add(slopeSignPlane);

  // Sweeping Pale Concrete Visitor Parking Apron + Elongated Green Lawn Median Island with Crisp White Curb (right South of sign!)
  const parkingPlaza = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(64, 0.55, 24)),
    paleConcreteSlopeMat
  );
  parkingPlaza.position.set(134, 14.8, -14.5);
  parkingPlaza.rotation.y = 0.08;
  accessGroup.add(parkingPlaza);

  const medianCurb = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(28, 0.78, 6.0)),
    whitePaintMat
  );
  medianCurb.position.set(138, 15.25, -13.5);
  medianCurb.rotation.y = 0.10;
  accessGroup.add(medianCurb);

  const medianLawn = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(26.4, 0.92, 4.6)),
    planterGrassMat
  );
  medianLawn.position.set(138, 15.32, -13.5);
  medianLawn.rotation.y = 0.10;
  accessGroup.add(medianLawn);

  // Sweeping Curved Pale-Concrete Access Road connecting West hillside -> Parking Plaza -> Blue Tower -> Spillway Dam Junction
  const accessRoadPts = [
    new THREE.Vector3(196, 0, -10),
    new THREE.Vector3(164, 0, -14),
    new THREE.Vector3(124, 0, -12),
    new THREE.Vector3(90, 0, -4),
    new THREE.Vector3(54, 0, 0),
  ];
  const accessRoadCurve = new THREE.CatmullRomCurve3(accessRoadPts);
  const accessRoadGeo = trackGeo(new THREE.TubeGeometry(accessRoadCurve, 30, 3.6, 6, false));
  accessRoadGeo.scale(1, 0.16, 1);
  const rPos = accessRoadGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const rx = rPos.getX(i);
    const tRamp = THREE.MathUtils.clamp((196 - rx) / 142, 0, 1);
    rPos.setY(i, rPos.getY(i) + THREE.MathUtils.lerp(15.0, damHeight + 0.15, tRamp));
  }
  rPos.needsUpdate = true;
  accessRoadGeo.computeVertexNormals();
  const accessRoadMesh = new THREE.Mesh(accessRoadGeo, paleConcreteSlopeMat);
  accessGroup.add(accessRoadMesh);

  // Terraced Contour Farmland Patch (plowed warm earth + lush green crops) on the South-West outer hillside edge
  const farmTex = trackTex(createTerracedFarmlandTexture(maxAnisotropy));
  const farmMat = trackMat(
    new THREE.MeshStandardMaterial({ map: farmTex, roughness: 0.94, metalness: 0.01 })
  );
  const farmPatch = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(54, 40, 8, 8)),
    farmMat
  );
  farmPatch.rotation.x = -Math.PI / 2 - 0.18;
  farmPatch.rotation.z = -0.10;
  farmPatch.position.set(184, 15.2, -34);
  accessGroup.add(farmPatch);

  damGroup.add(accessGroup);

  // ============================================================================
  // 5. LAKESIDE GEOMETRIC VIEWING COURTYARD, WHITE/RED GAZEBO & HERO 2-STORY PENDOPO JOGLO
  //    (localX: +134 .. +206, localZ: +16 .. +54, jutting right over the West-South reservoir edge!)
  // ============================================================================
  const plazaGroup = new THREE.Group();
  plazaGroup.name = 'Kompleks_Pendopo_Joglo_Logung';
  plazaGroup.position.set(0, 0, 0);

  // 5A. Cantilevered Geometric White/Gray Concrete Viewing Courtyard right beside the water (localX: +144, localZ: +24.5)
  const viewTerraceWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(24, 15.5, 19)),
    weatheredConcreteMat
  );
  viewTerraceWall.position.set(144, 6.2, 24.5);
  viewTerraceWall.rotation.y = -0.18;
  plazaGroup.add(viewTerraceWall);

  // Vertical lakeside retaining ribs on the cantilevered viewing courtyard wall
  const courtRibGeo = trackGeo(new THREE.BoxGeometry(0.9, 14.5, 1.1));
  for (let cr = -9; cr <= 9; cr += 4.5) {
    const cRib = new THREE.Mesh(courtRibGeo, concreteMat);
    cRib.position.set(144 + cr * 0.98, 6.2, 34.0 + cr * 0.18);
    cRib.rotation.y = -0.18;
    plazaGroup.add(cRib);
  }

  // Bright pale-white paved viewing terrace top + low green hedge border + dark perimeter railing
  const viewDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(23.5, 0.7, 18.2)),
    whitePaintMat
  );
  viewDeck.position.set(144, 14.1, 24.5);
  viewDeck.rotation.y = -0.18;
  plazaGroup.add(viewDeck);

  const viewHedge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(22.6, 0.85, 1.4)),
    planterGrassMat
  );
  viewHedge.position.set(142.5, 14.7, 32.2);
  viewHedge.rotation.y = -0.18;
  plazaGroup.add(viewHedge);

  const viewRail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(23.8, 1.0, 0.35)),
    asphaltMat
  );
  viewRail.position.set(142.3, 15.1, 33.4);
  viewRail.rotation.y = -0.18;
  plazaGroup.add(viewRail);

  // 5B. Terraced Lakeside Promontory Platform supporting the Red-Roofed Gazebo & Hero 2-Story Pendopo Joglo
  const jogloPromontoryBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(28, 36, 17.5, 12)),
    paleConcreteSlopeMat
  );
  jogloPromontoryBase.scale.set(1.38, 1.0, 0.92);
  jogloPromontoryBase.position.set(176, 5.8, 35);
  plazaGroup.add(jogloPromontoryBase);

  const jogloCourtyardDeck = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(25.5, 26.5, 0.65, 12)),
    weatheredConcreteMat
  );
  jogloCourtyardDeck.scale.set(1.34, 1.0, 0.88);
  jogloCourtyardDeck.position.set(176, 14.7, 35);
  plazaGroup.add(jogloCourtyardDeck);

  // Cute White-Walled Red-Roofed Lakeside Gazebo / Mushola right between the viewing courtyard and the Joglo (photo match!)
  const lakeGazebo = buildRedRoofPavilion(
    trackGeo,
    { base: concreteMat, wall: whitePaintMat, roof: crimsonRoofMat, pillar: whitePaintMat },
    8.2,
    false
  );
  lakeGazebo.position.set(162, 14.9, 31);
  lakeGazebo.rotation.y = -0.22;
  plazaGroup.add(lakeGazebo);

  // HERO BUILDING: Prominent 2-Story Cream Javanese Pendopo Joglo with Dark Slate-Blue Roof & Crisp White Jurai Ribs!
  const mainJoglo = buildJavaneseJoglo(
    trackGeo,
    {
      plinth: weatheredConcreteMat,
      wall: creamWallMat,
      roof: jogloRoofMat,
      trim: whitePaintMat,
      wood: darkWoodMat,
      windowGlass: windowGlassMat,
    },
    20.5,
    17.2,
    1.15
  );
  mainJoglo.position.set(186, 15.0, 39);
  mainJoglo.rotation.y = -0.26;
  plazaGroup.add(mainJoglo);

  // Curved white stone parapet framing the Joglo lakeside cliff overlook
  const overlookWall = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(25.8, 0.44, 6, 18, Math.PI * 1.1)),
    whitePaintMat
  );
  overlookWall.rotation.x = Math.PI / 2;
  overlookWall.rotation.z = Math.PI * 0.95;
  overlookWall.scale.set(1.32, 0.86, 1);
  overlookWall.position.set(176, 15.4, 35);
  plazaGroup.add(overlookWall);

  // Connecting concrete ramp road from the Parking Plaza right up to the Lakeside Gazebo & Joglo Courtyard
  const jogloConnector = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(34, 0.65, 8.5)),
    paleConcreteSlopeMat
  );
  jogloConnector.position.set(162, 14.8, 14);
  jogloConnector.rotation.y = 0.68;
  plazaGroup.add(jogloConnector);

  damGroup.add(plazaGroup);

  // Downstream Toe Operations & Valve House Complex (white hall + red-roofed buildings at South dam foot)
  const toeGroup = new THREE.Group();
  toeGroup.name = 'Gedung_Operasi_Kaki_Bendungan';
  toeGroup.position.set(-14, 1.5, -44);

  const valveHall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(15, 5.2, 8.5)),
    whitePaintMat
  );
  valveHall.position.set(0, 2.6, 0);
  toeGroup.add(valveHall);

  const valveHallRoof = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(16.2, 0.7, 9.6)),
    weatheredConcreteMat
  );
  valveHallRoof.position.set(0, 5.5, 0);
  toeGroup.add(valveHallRoof);

  const toeRedBldg1 = buildRedRoofPavilion(
    trackGeo,
    { base: concreteMat, wall: whitePaintMat, roof: crimsonRoofMat, pillar: whitePaintMat },
    7.8,
    false
  );
  toeRedBldg1.position.set(12.5, 0, 1.5);
  toeGroup.add(toeRedBldg1);

  const toeRedBldg2 = buildRedRoofPavilion(
    trackGeo,
    { base: concreteMat, wall: whitePaintMat, roof: crimsonRoofMat, pillar: whitePaintMat },
    5.4,
    false
  );
  toeRedBldg2.position.set(-17.5, 0, 3.2);
  toeGroup.add(toeRedBldg2);

  damGroup.add(toeGroup);

  shadowFootprints.push(
    { lx: 108.5, lz: 10.0, width: 7.5, depth: 7.5, height: 22, onWater: false },
    { lx: 144, lz: 24.5, width: 24, depth: 19, height: 15, onWater: false },
    { lx: 162, lz: 31, width: 9, depth: 9, height: 14, onWater: false },
    { lx: 186, lz: 39, width: 24, depth: 20, height: 20, onWater: false }
  );

  const setEnvironmentState = (timeOfDay: TimeOfDay, weather: WeatherType) => {
    const isNight = timeOfDay === 'night';
    const isSunset = timeOfDay === 'sunset';
    const isRain = weather === 'rain';

    // Warm golden dam crest streetlamps & Pendopo Joglo architectural windows bloom at Sunset/Night
    lampBulbMat.emissiveIntensity = isNight ? 4.4 : isSunset ? 1.85 : isRain ? 0.85 : 0.06;
    windowGlassMat.emissive.set(isNight ? '#ffb454' : isSunset ? '#f59c4e' : '#0c1829');
    windowGlassMat.emissiveIntensity = isNight ? 1.65 : isSunset ? 0.62 : 0.14;

    // Rain-slicked specular wetness across dam asphalt road, concrete walls, and limestone rockfill
    asphaltMat.roughness = isRain ? 0.24 : 0.88;
    concreteMat.roughness = isRain ? 0.42 : 0.84;
    weatheredConcreteMat.roughness = isRain ? 0.48 : 0.90;
    paleConcreteSlopeMat.roughness = isRain ? 0.44 : 0.86;
    riprapMat.roughness = isRain ? 0.46 : 0.92;
  };

  return { group: damGroup, shadowFootprints, setEnvironmentState };
}

export interface GunungMuriaUniforms {
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uHazeColor: { value: THREE.Color };
  uTime: { value: number };
  uCloudShadowStrength: { value: number };
}

export interface GunungMuriaBackdropResult {
  mesh: THREE.Group;
  material: THREE.MeshStandardMaterial;
  mistMaterial: THREE.MeshBasicMaterial;
  uniforms: GunungMuriaUniforms;
}

/**
 * Creates a soft feathery horizontal mountain-mist ribbon texture that floats cinematically
 * along the mid-lower waist of Gunung Muria (classic Javanese highland morning/afternoon haze).
 */
function createMountainMistTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 1024, 128);

  const rand = seededRand(90913);
  for (let i = 0; i < 48; i++) {
    const x = rand() * 1024;
    const y = 44 + rand() * 44;
    const rx = 55 + rand() * 125;
    const ry = 18 + rand() * 26;
    const drawPuff = (ox: number) => {
      const g = ctx.createRadialGradient(x + ox, y, 2, x + ox, y, rx);
      g.addColorStop(0.0, 'rgba(232, 244, 255, 0.24)');
      g.addColorStop(0.55, 'rgba(210, 232, 252, 0.11)');
      g.addColorStop(1.0, 'rgba(195, 222, 248, 0.0)');
      ctx.save();
      ctx.translate(x + ox, y);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    drawPuff(0);
    if (x < rx) drawPuff(1024);
    if (x > 1024 - rx) drawPuff(-1024);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the colossal panoramic multi-peaked volcanic silhouette of Gunung Muria rising to the NORTH (+Z)
 * behind the low green hills of expanded Waduk Logung, Kudus, complete with sculpted 3D volcanic ridges,
 * atmospheric perspective haze, and a soft floating highland cloud-mist belt along its flanks.
 */
export function createGunungMuriaBackdrop(opts: {
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex?: <T extends THREE.Texture>(t: T) => T;
}): GunungMuriaBackdropResult {
  const { trackGeo, trackMat, trackTex } = opts;

  const holder = new THREE.Group();
  holder.name = 'Gunung_Muria_Horizon_Massif';

  const segU = 220;
  const segV = 34;
  const geo = trackGeo(new THREE.BufferGeometry());

  const vertCount = (segU + 1) * (segV + 1);
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  // Sweeping NORTHERN (+Z) panoramic horizon arc behind the expanded reservoir (angle = PI/2 is pure North +Z)
  const centerX = 45;
  const centerZ = -25;
  const baseRadius = 1120;
  const startAngle = -Math.PI * 0.16; // Sweeping East-Northeast foothills
  const endAngle = Math.PI * 1.16;    // Sweeping past pure North (+Z) across West-Northwest foothills

  // Authentic Gunung Muria jagged multi-peak volcanic skyline profile scaled for the grand 1.6x lake:
  const ridgeProfile = (u: number): number => {
    const baseSlope = 96 * Math.sin(u * Math.PI);
    const westShoulder = 178 * Math.exp(-Math.pow((u - 0.33) / 0.13, 2));
    const subPeakLeft = 128 * Math.exp(-Math.pow((u - 0.44) / 0.065, 2));
    const mainPeak1 = 365 * Math.exp(-Math.pow((u - 0.515) / 0.098, 2));
    const mainPeak2 = 152 * Math.exp(-Math.pow((u - 0.575) / 0.044, 2));
    const eastShoulder = 224 * Math.exp(-Math.pow((u - 0.665) / 0.088, 2));
    const farEastRidge = 132 * Math.exp(-Math.pow((u - 0.79) / 0.12, 2));
    const crags =
      Math.sin(u * 46.0 + 0.4) * 10.5 +
      Math.cos(u * 84.0 - 1.1) * 6.2 +
      Math.sin(u * 138.0) * 3.1;
    const envelope = Math.sin(u * Math.PI);
    return Math.max(
      0,
      (baseSlope + westShoulder + subPeakLeft + mainPeak1 + mainPeak2 + eastShoulder + farEastRidge) *
        (0.55 + 0.45 * envelope) +
        crags * envelope
    );
  };

  // Cinematic atmospheric perspective palette: deep misty teal-green foothills -> cobalt-cerulean volcanic slopes -> hazy sky-blue peaks
  const cFoot = new THREE.Color('#2d5a6c');
  const cMid = new THREE.Color('#4776a6');
  const cPeak = new THREE.Color('#6fa0d0');
  const cShadow = new THREE.Color('#2c4d75');
  const cSunRidge = new THREE.Color('#8bb6de');
  const tmpColor = new THREE.Color();

  let ptr = 0;
  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = base below horizon, 1 = volcanic summit crest
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const angle = THREE.MathUtils.lerp(startAngle, endAngle, u);
      const maxH = ridgeProfile(u);

      const y = -38 + Math.pow(v, 0.92) * (maxH + 38);

      // Sculpted 3D radial volcanic buttresses and deep erosion gullies running down Gunung Muria
      const ridgeRib =
        Math.sin(u * 38.0 + v * 2.4) * 24.0 +
        Math.cos(u * 74.0 - v * 3.6) * 13.0 +
        Math.sin(u * 120.0 + v * 5.2) * 6.0;
      const r = baseRadius - (1 - v) * 145 + ridgeRib * Math.sin(v * Math.PI * 0.88);

      const x = centerX + Math.cos(angle) * r;
      const z = centerZ + Math.sin(angle) * r;

      positions[ptr * 3] = x;
      positions[ptr * 3 + 1] = y;
      positions[ptr * 3 + 2] = z;

      const hNorm = THREE.MathUtils.clamp((y + 12) / 390, 0, 1);
      if (hNorm < 0.36) {
        tmpColor.copy(cFoot).lerp(cMid, hNorm / 0.36);
      } else {
        tmpColor.copy(cMid).lerp(cPeak, (hNorm - 0.36) / 0.64);
      }
      // Sunlit volcanic ridge highlights + cool deep gully shading for photorealistic 3D depth
      const gullyFactor = THREE.MathUtils.clamp(0.5 + ridgeRib / 48.0, 0, 1);
      if (gullyFactor < 0.5) {
        tmpColor.lerp(cShadow, (0.5 - gullyFactor) * 0.52 * (1 - hNorm * 0.3));
      } else {
        tmpColor.lerp(cSunRidge, (gullyFactor - 0.5) * 0.34);
      }

      colors[ptr * 3] = tmpColor.r;
      colors[ptr * 3 + 1] = tmpColor.g;
      colors[ptr * 3 + 2] = tmpColor.b;
      ptr++;
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = (iv + 1) * (segU + 1) + iu;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const muriaUniforms: GunungMuriaUniforms = {
    uSunDir: { value: new THREE.Vector3(-0.5, 0.72, 0.48).normalize() },
    uSunColor: { value: new THREE.Color('#fff2d4') },
    uHazeColor: { value: new THREE.Color('#8ec3e6') },
    uTime: { value: 0 },
    uCloudShadowStrength: { value: 0.20 },
  };

  const material = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: '#ffffff',
      roughness: 0.94,
      metalness: 0.0,
      fog: false,
      side: THREE.DoubleSide,
    })
  );
  material.customProgramCacheKey = () => 'gunung_muria_cinematic_volcanic_v3';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = muriaUniforms.uSunDir;
    shader.uniforms.uSunColor = muriaUniforms.uSunColor;
    shader.uniforms.uHazeColor = muriaUniforms.uHazeColor;
    shader.uniforms.uTime = muriaUniforms.uTime;
    shader.uniforms.uCloudShadowStrength = muriaUniforms.uCloudShadowStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMuriaPos;
        varying vec3 vMuriaWorldNormal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vMuriaPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vMuriaWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uHazeColor;
        uniform float uTime;
        uniform float uCloudShadowStrength;
        varying vec3 vMuriaPos;
        varying vec3 vMuriaWorldNormal;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // High-frequency volcanic forest canopy & eroded lava-gully micro-texture
        float _g1 = sin(vMuriaPos.x * 0.042 + vMuriaPos.y * 0.028) * cos(vMuriaPos.z * 0.038 - vMuriaPos.y * 0.019);
        float _g2 = sin(vMuriaPos.x * 0.11 - vMuriaPos.z * 0.095 + vMuriaPos.y * 0.065);
        float _g3 = cos(vMuriaPos.x * 0.24 + vMuriaPos.y * 0.19 - vMuriaPos.z * 0.21);
        float _ridgeDetail = 0.87 + _g1 * 0.12 + _g2 * 0.08 + _g3 * 0.04;
        diffuseColor.rgb *= _ridgeDetail;

        // Animated drifting cloud shadows gliding slowly over Gunung Muria's volcanic slopes
        vec2 _mcUv = vMuriaPos.xz * 0.0028 + vec2(uTime * 0.0085, uTime * 0.0042);
        float _mc1 = sin(_mcUv.x * 2.4 + cos(_mcUv.y * 2.1) * 1.3) * cos(_mcUv.y * 2.2 - sin(_mcUv.x * 1.9));
        float _mcSh = smoothstep(0.16, 0.78, 0.5 + _mc1 * 0.52);
        diffuseColor.rgb *= (1.0 - _mcSh * uCloudShadowStrength * 0.85);

        // Golden-hour Mie sun-directional ridge rim-light & atmospheric aerial scattering
        vec3 _mView = normalize(cameraPosition - vMuriaPos);
        float _sunAlign = pow(max(dot(-_mView, uSunDir), 0.0), 3.6);
        float _ridgeLit = smoothstep(70.0, 290.0, vMuriaPos.y) * max(0.0, dot(vMuriaWorldNormal, uSunDir) * 0.5 + 0.5);
        diffuseColor.rgb += uSunColor * (_ridgeLit * 0.16 + _sunAlign * 0.14 * smoothstep(20.0, 220.0, vMuriaPos.y));

        // Time-of-day synced highland valley Rayleigh mist haze
        float _valleyMist = 1.0 - smoothstep(12.0, 168.0, vMuriaPos.y);
        vec3 _aerialTint = mix(uHazeColor, uSunColor * 0.92, _sunAlign * 0.35);
        diffuseColor.rgb = mix(diffuseColor.rgb, _aerialTint, _valleyMist * 0.42);`
      );
  };

  const mountainMesh = new THREE.Mesh(geo, material);
  mountainMesh.renderOrder = -2;
  holder.add(mountainMesh);

  // Cinematic Floating Highland Cloud-Mist Belt drifting gently along Gunung Muria's lower slopes
  const mistTex = createMountainMistTexture();
  if (trackTex) trackTex(mistTex);
  mistTex.repeat.set(3, 1);

  const mistGeo = trackGeo(
    new THREE.CylinderGeometry(
      baseRadius - 92,
      baseRadius - 92,
      105,
      64,
      1,
      true,
      Math.PI * 0.36,
      Math.PI * 1.28
    )
  );
  const mistMaterial = trackMat(
    new THREE.MeshBasicMaterial({
      map: mistTex,
      color: '#e8f4ff',
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    })
  );
  const mistMesh = new THREE.Mesh(mistGeo, mistMaterial);
  mistMesh.position.set(centerX, 66, centerZ);
  mistMesh.rotation.y = -Math.PI * 0.5;
  mistMesh.name = 'Muria_Valley_Mist';
  mistMesh.renderOrder = -1;
  holder.add(mistMesh);

  return { mesh: holder, material, mistMaterial, uniforms: muriaUniforms };
}

