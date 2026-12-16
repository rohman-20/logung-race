import * as THREE from 'three';
import { SpeedboatTextureBundle } from './liveryTextures';
import { getMarineBoatDetailNormals } from './ultraTextures';

export interface SpeedboatPartMeta {
  id: string;
  label: string;
  group: THREE.Group;
  explodeOffset: THREE.Vector3;
}

export interface SpeedboatAssembly {
  root: THREE.Group;
  parts: SpeedboatPartMeta[];
  materials: Record<string, THREE.Material>;
  dispose: () => void;
}

// ============================================================================
// Parametric Naval Hull Equations (Length = 5.0m, Beam = 1.96m, Keel @ Y = 0)
// t = 0 -> Stern transom (z = -2.45), t = 1 -> Bow stem tip (z = +2.55)
// ============================================================================
const Z_STERN = -2.45;
const HULL_LENGTH = 5.0;

function hullZ(t: number): number {
  return Z_STERN + HULL_LENGTH * t;
}

function hullHalfBeamSheer(t: number): number {
  const sternTuck = 1 - 0.13 * Math.pow(Math.max(0, (0.34 - t) / 0.34), 2.0);
  const bowTaper =
    t <= 0.34
      ? 1
      : Math.pow(Math.max(0.0001, 1 - Math.pow((t - 0.34) / 0.66, 1.78)), 0.68);
  return Math.max(0.022, 0.98 * sternTuck * bowTaper);
}

function hullHalfBeamChine(t: number): number {
  return Math.max(0.014, hullHalfBeamSheer(t) * (0.86 - 0.25 * Math.pow(t, 1.45)));
}

function hullYKeel(t: number): number {
  const bowRise = 0.80 * Math.pow(Math.max(0, (t - 0.56) / 0.44), 2.35);
  return 0.0 + 0.04 * t + bowRise;
}

function hullYChine(t: number): number {
  const deadriseOffset = 0.24 * (1 - 0.68 * Math.pow(t, 2.2));
  return hullYKeel(t) + deadriseOffset;
}

function hullYSheer(t: number): number {
  return 0.77 + 0.08 * Math.sin(t * Math.PI * 0.88) + 0.16 * Math.pow(t, 1.35);
}

function foredeckCrownY(t: number, uNorm: number): number {
  const sheer = hullYSheer(t);
  const crownHeight = 0.105 * (1 - 0.55 * Math.max(0, (t - 0.55) / 0.45));
  return sheer + crownHeight * (1 - uNorm * uNorm);
}

/**
 * Height of the sculpted upper fiberglass side body ("bodon kanan & kiri") above
 * the white rub-rail sheer line — rising proudly behind the black windshield
 * (carrying the "Blue Style" badge) and sweeping smoothly into the white stern deck.
 */
function sideBodonHeight(t: number): number {
  const rise = 0.105 + 0.102 * THREE.MathUtils.smoothstep(t, 0.0, 0.49);
  const midArch = 0.012 * Math.sin(THREE.MathUtils.clamp((t - 0.12) / 0.44, 0, 1) * Math.PI);
  const fwdFade = 1 - THREE.MathUtils.smoothstep(t, 0.49, 0.60);
  return Math.max(0.006, (rise + midArch) * fwdFade);
}

function sideBodonTopY(t: number): number {
  return hullYSheer(t) + sideBodonHeight(t);
}

/**
 * Lofts a smooth indexed BufferGeometry from a grid of 3D points
 */
function buildLoftedGrid(
  rows: THREE.Vector3[][],
  uvs: THREE.Vector2[][],
  flipWinding = false
): THREE.BufferGeometry {
  const nRows = rows.length;
  const nCols = rows[0].length;
  const positions: number[] = [];
  const uvArr: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < nRows; i++) {
    for (let j = 0; j < nCols; j++) {
      const p = rows[i][j];
      const uv = uvs[i][j];
      positions.push(p.x, p.y, p.z);
      uvArr.push(uv.x, uv.y);
    }
  }

  for (let i = 0; i < nRows - 1; i++) {
    for (let j = 0; j < nCols - 1; j++) {
      const a = i * nCols + j;
      const b = (i + 1) * nCols + j;
      const c = (i + 1) * nCols + (j + 1);
      const d = i * nCols + (j + 1);

      if (!flipWinding) {
        indices.push(a, b, d);
        indices.push(b, c, d);
      } else {
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Solid tube along a 3D CatmullRomCurve3 with clean hemispherical end caps
 */
function makeCappedTube(
  points: THREE.Vector3[],
  radius: number,
  tubularSegments: number,
  radialSegments: number,
  material: THREE.Material,
  name: string
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = name;
  const curve = new THREE.CatmullRomCurve3(points);
  const tubeGeo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  const tubeMesh = new THREE.Mesh(tubeGeo, material);
  tubeMesh.name = `${name}_Pipe`;
  tubeMesh.castShadow = true;
  tubeMesh.receiveShadow = true;
  grp.add(tubeMesh);

  const capGeo = new THREE.SphereGeometry(radius * 1.01, 10, 8);
  const capStart = new THREE.Mesh(capGeo, material);
  capStart.position.copy(points[0]);
  capStart.name = `${name}_CapStart`;
  const capEnd = new THREE.Mesh(capGeo, material);
  capEnd.position.copy(points[points.length - 1]);
  capEnd.name = `${name}_CapEnd`;
  grp.add(capStart, capEnd);

  return grp;
}

/**
 * Factory mandrel-bent stainless tube: exact straight LineCurve3 segments joined by
 * smooth QuadraticBezierCurve3 radiused elbows (zero Catmull-Rom wobble).
 */
function makeMandrelBentTube(
  corners: THREE.Vector3[],
  bendRadius: number,
  tubeRadius: number,
  tubularSegments: number,
  radialSegments: number,
  material: THREE.Material,
  name: string
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = name;

  const path = new THREE.CurvePath<THREE.Vector3>();
  let cursor = corners[0].clone();

  for (let i = 1; i < corners.length - 1; i++) {
    const prev = corners[i - 1];
    const curr = corners[i];
    const next = corners[i + 1];

    const vIn = new THREE.Vector3().subVectors(curr, prev);
    const vOut = new THREE.Vector3().subVectors(next, curr);
    const lenIn = vIn.length();
    const lenOut = vOut.length();
    const d = Math.min(bendRadius, lenIn * 0.42, lenOut * 0.42);

    const pEntry = curr.clone().addScaledVector(vIn.normalize(), -d);
    const pExit = curr.clone().addScaledVector(vOut.normalize(), d);

    if (cursor.distanceTo(pEntry) > 1e-4) {
      path.add(new THREE.LineCurve3(cursor, pEntry));
    }
    path.add(new THREE.QuadraticBezierCurve3(pEntry, curr.clone(), pExit));
    cursor = pExit;
  }

  const last = corners[corners.length - 1];
  if (cursor.distanceTo(last) > 1e-4) {
    path.add(new THREE.LineCurve3(cursor, last.clone()));
  }

  const tubeGeo = new THREE.TubeGeometry(path, tubularSegments, tubeRadius, radialSegments, false);
  const tubeMesh = new THREE.Mesh(tubeGeo, material);
  tubeMesh.name = `${name}_Pipe`;
  tubeMesh.castShadow = true;
  tubeMesh.receiveShadow = true;
  grp.add(tubeMesh);

  const capGeo = new THREE.SphereGeometry(tubeRadius * 1.01, 10, 8);
  const capStart = new THREE.Mesh(capGeo, material);
  capStart.position.copy(corners[0]);
  capStart.name = `${name}_CapStart`;
  const capEnd = new THREE.Mesh(capGeo, material);
  capEnd.position.copy(last);
  capEnd.name = `${name}_CapEnd`;
  grp.add(capStart, capEnd);

  return grp;
}

/**
 * Cast 316-stainless marine deck hinge bracket (oval baseplate + 2 bolts + clevis fork + hinge pin)
 */
function buildMarineDeckHinge(
  chrome: THREE.Material,
  darkMetal: THREE.Material,
  name: string
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = name;

  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.012, 0.088), chrome);
  basePlate.position.set(0, 0.006, 0);
  basePlate.name = `${name}_Plate`;
  grp.add(basePlate);

  // Two marine Phillips/hex deck bolts
  for (const bz of [-0.030, 0.030]) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.007, 8), darkMetal);
    bolt.position.set(0, 0.014, bz);
    bolt.name = `${name}_Bolt_${bz > 0 ? 'F' : 'R'}`;
    grp.add(bolt);
  }

  // Twin clevis ears + cross pivot pin
  for (const cx of [-0.014, 0.014]) {
    const ear = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.032, 0.032), chrome);
    ear.position.set(cx, 0.025, 0);
    ear.name = `${name}_Ear_${cx > 0 ? 'R' : 'L'}`;
    grp.add(ear);
  }

  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.044, 10), darkMetal);
  pin.rotation.z = Math.PI / 2;
  pin.position.set(0, 0.032, 0);
  pin.name = `${name}_Pin`;
  grp.add(pin);

  return grp;
}

/**
 * Stainless jaw-slide / hinged knuckle collar with thumbscrew knob
 */
function buildJawSlideKnuckle(
  chrome: THREE.Material,
  darkMetal: THREE.Material,
  radius: number,
  name: string
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = name;

  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.32, radius * 1.32, 0.055, 14),
    chrome
  );
  sleeve.rotation.x = Math.PI / 2;
  sleeve.name = `${name}_Sleeve`;
  grp.add(sleeve);

  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 10), darkMetal);
  knob.rotation.z = Math.PI / 2;
  knob.position.set(0.028, 0, 0);
  knob.name = `${name}_LockKnob`;
  grp.add(knob);

  return grp;
}

/**
 * Builds a high-detail passenger-free bolstered sport bucket seat with pleated ribs,
 * sculpted bolsters, anodized slide tracks, and pedestal base.
 */
function buildSportBucketSeat(
  whiteVinyl: THREE.Material,
  blueVinyl: THREE.Material,
  darkTrim: THREE.Material,
  chrome: THREE.Material,
  name: string
): THREE.Group {
  const seat = new THREE.Group();
  seat.name = name;

  // Heavy-duty pedestal flange with 6 bolt heads
  const baseFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.132, 0.024, 24), chrome);
  baseFlange.position.set(0, 0.012, 0);
  baseFlange.name = `${name}_BaseFlange`;
  seat.add(baseFlange);

  for (let b = 0; b < 6; b++) {
    const a = (b / 6) * Math.PI * 2;
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.01, 6), darkTrim);
    bolt.position.set(Math.cos(a) * 0.095, 0.024, Math.sin(a) * 0.095);
    bolt.name = `${name}_BaseBolt_${b + 1}`;
    seat.add(bolt);
  }

  // Fluted marine aluminum pedestal post + swivel collar
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.21, 18), chrome);
  pedestal.position.set(0, 0.125, 0);
  pedestal.name = `${name}_Pedestal`;
  seat.add(pedestal);

  const swivelCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.035, 16), darkTrim);
  swivelCollar.position.set(0, 0.205, 0);
  swivelCollar.name = `${name}_SwivelCollar`;
  seat.add(swivelCollar);

  // Twin fore-aft seat slide rails underneath pan
  for (const sx of [-0.14, 0.14]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.34), darkTrim);
    rail.position.set(sx, 0.228, 0.02);
    rail.name = `${name}_SlideRail_${sx > 0 ? 'R' : 'L'}`;
    seat.add(rail);
  }

  // Sculpted fiberglass lower seat shell
  const lowerShell = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.04, 0.46), darkTrim);
  lowerShell.position.set(0, 0.245, 0.03);
  lowerShell.name = `${name}_LowerShell`;
  seat.add(lowerShell);

  // White marine vinyl seat cushion base
  const pan = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.09, 0.48), whiteVinyl);
  pan.position.set(0, 0.285, 0.03);
  pan.name = `${name}_SeatPan`;
  pan.castShadow = true;
  pan.receiveShadow = true;
  seat.add(pan);

  // 4 ribbed horizontal cobalt-blue pleated cushion panels on seat bottom
  for (let r = 0; r < 4; r++) {
    const rib = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.028, 0.27, 6, 12),
      blueVinyl
    );
    rib.rotation.z = Math.PI / 2;
    rib.scale.set(1, 1, 1.35);
    rib.position.set(0, 0.328, -0.10 + r * 0.095);
    rib.name = `${name}_SeatPleat_${r + 1}`;
    seat.add(rib);
  }

  // Front flip-up thigh bolster roll
  const thighRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.49, 18), whiteVinyl);
  thighRoll.rotation.z = Math.PI / 2;
  thighRoll.position.set(0, 0.30, 0.265);
  thighRoll.name = `${name}_ThighRoll`;
  seat.add(thighRoll);

  // Sculpted side thigh bolsters (white outer + cobalt accent piping)
  for (const side of [-1, 1]) {
    const sideBolster = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.056, 0.34, 8, 14),
      whiteVinyl
    );
    sideBolster.rotation.x = Math.PI / 2;
    sideBolster.position.set(side * 0.222, 0.342, 0.03);
    sideBolster.name = `${name}_SideThighBolster_${side > 0 ? 'R' : 'L'}`;
    seat.add(sideBolster);

    const piping = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.014, 0.32, 6, 8),
      blueVinyl
    );
    piping.rotation.x = Math.PI / 2;
    piping.position.set(side * 0.185, 0.378, 0.03);
    piping.name = `${name}_ThighPiping_${side > 0 ? 'R' : 'L'}`;
    seat.add(piping);
  }

  // Reclined sculpted sport backrest assembly
  const backGroup = new THREE.Group();
  backGroup.position.set(0, 0.31, -0.17);
  backGroup.rotation.x = -0.22;

  const rearShell = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.57, 0.055), darkTrim);
  rearShell.position.set(0, 0.30, -0.042);
  rearShell.name = `${name}_BackShell`;
  rearShell.castShadow = true;
  backGroup.add(rearShell);

  // 5 pleated cobalt-blue horizontal backrest cushions + lumbar arch
  for (let r = 0; r < 5; r++) {
    const pleat = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.24, 6, 12), blueVinyl);
    pleat.rotation.z = Math.PI / 2;
    pleat.scale.set(1, 1, 0.95);
    const lumbarPush = r === 1 ? 0.015 : 0;
    pleat.position.set(0, 0.11 + r * 0.095, 0.016 + lumbarPush);
    pleat.name = `${name}_BackPleat_${r + 1}`;
    backGroup.add(pleat);
  }

  // Tall sculpted white outer shoulder bolsters (matching photo's bright white seat wings)
  for (const side of [-1, 1]) {
    const bolster = new THREE.Mesh(new THREE.CapsuleGeometry(0.070, 0.45, 10, 16), whiteVinyl);
    bolster.position.set(side * 0.205, 0.31, 0.028);
    bolster.rotation.z = side * -0.055;
    bolster.name = `${name}_BackBolster_${side > 0 ? 'R' : 'L'}`;
    bolster.castShadow = true;
    backGroup.add(bolster);
  }

  // Rounded integrated white sport headrest with blue center insert
  const headrest = new THREE.Mesh(new THREE.CapsuleGeometry(0.118, 0.095, 10, 16), whiteVinyl);
  headrest.rotation.z = Math.PI / 2;
  headrest.scale.set(1, 1, 0.62);
  headrest.position.set(0, 0.635, 0.006);
  headrest.name = `${name}_Headrest`;
  headrest.castShadow = true;
  backGroup.add(headrest);

  const headPad = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.03), blueVinyl);
  headPad.position.set(0, 0.635, 0.068);
  headPad.name = `${name}_HeadrestInsert`;
  backGroup.add(headPad);

  seat.add(backGroup);
  return seat;
}

/**
 * Main factory: Constructs the high-detail 12-component Speedboat 3D model
 * with ZERO passengers, grounded at Y = 0, centered on X = 0.
 */
export function buildSpeedboatModel(
  textures: SpeedboatTextureBundle,
  isSoftwareGl: boolean,
  disposeTextures = true
): SpeedboatAssembly {
  const root = new THREE.Group();
  root.name = 'Logung_Speedboat';

  // ============================================================================
  // GTA 6 Next-Gen Calibrated Wet Marine Gelcoat, Anisotropic 316 Steel & Leather PBR
  // ============================================================================
  const marineNormals = getMarineBoatDetailNormals(isSoftwareGl);

  const applyWaterlineWetness = (mat: THREE.MeshPhysicalMaterial, cacheKey: string) => {
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHullLocalPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHullLocalPos = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHullLocalPos;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          // Subtle wet waterline refraction & spray-zone sheen along the lower hull chine
          float _hullWet = 1.0 - smoothstep(0.08, 0.44, vHullLocalPos.y);
          float _sprayBand = smoothstep(0.18, 0.34, vHullLocalPos.y) * (1.0 - smoothstep(0.34, 0.50, vHullLocalPos.y));
          diffuseColor.rgb *= mix(1.0, 0.89, _hullWet * 0.58);
          diffuseColor.rgb += vec3(0.025, 0.04, 0.05) * _sprayBand;`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float _hullWetR = 1.0 - smoothstep(0.08, 0.46, vHullLocalPos.y);
          roughnessFactor = mix(roughnessFactor, 0.024, _hullWetR * 0.84);`
        );
    };
  };

  const hullWhiteMat = new THREE.MeshPhysicalMaterial({
    name: 'Gelcoat_White_Hull',
    color: 0xdce4ec,
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.38,
    clearcoatRoughness: 0.22,
    ior: 1.50,
    reflectivity: 0.45,
    envMapIntensity: 0.48,
  });
  applyWaterlineWetness(hullWhiteMat, 'speedboat_wet_gelcoat_white_v1');

  const hullLiveryMat = new THREE.MeshPhysicalMaterial({
    name: 'Gelcoat_Hull_Sides',
    map: textures.hullSide.texture,
    roughness: 0.26,
    metalness: 0.06,
    clearcoat: 0.42,
    clearcoatRoughness: 0.20,
    ior: 1.50,
    reflectivity: 0.48,
    envMapIntensity: 0.52,
  });
  applyWaterlineWetness(hullLiveryMat, 'speedboat_wet_gelcoat_livery_v1');

  const foredeckMat = new THREE.MeshPhysicalMaterial({
    name: 'Gelcoat_Foredeck',
    map: textures.foredeck.texture,
    roughness: 0.26,
    metalness: 0.06,
    clearcoat: 0.42,
    clearcoatRoughness: 0.20,
    ior: 1.50,
    reflectivity: 0.48,
    envMapIntensity: 0.52,
  });

  const sideBodonMat = new THREE.MeshPhysicalMaterial({
    name: 'Gelcoat_Side_Bodon',
    map: textures.sideBodon.texture,
    roughness: 0.26,
    metalness: 0.06,
    clearcoat: 0.42,
    clearcoatRoughness: 0.20,
    ior: 1.50,
    reflectivity: 0.48,
    envMapIntensity: 0.52,
  });

  const royalBlueGelcoatMat = new THREE.MeshPhysicalMaterial({
    name: 'Gelcoat_Royal_Blue',
    color: 0x1354c6,
    roughness: 0.26,
    metalness: 0.08,
    clearcoat: 0.44,
    clearcoatRoughness: 0.20,
    ior: 1.50,
    reflectivity: 0.48,
    envMapIntensity: 0.52,
  });

  const cockpitFloorMat = new THREE.MeshStandardMaterial({
    name: 'Cockpit_Nonslip_Floor',
    color: 0xc8d2df,
    normalMap: marineNormals.deckNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.42,
  });

  const floorPadMat = new THREE.MeshStandardMaterial({
    name: 'Cockpit_EVA_Mat_Gray',
    color: 0x8796aa,
    normalMap: marineNormals.deckNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.38,
  });

  const cockpitTubMat = new THREE.MeshPhysicalMaterial({
    name: 'Cockpit_Fiberglass_White',
    color: 0xe2e8f0,
    roughness: 0.36,
    metalness: 0.03,
    clearcoat: 0.28,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.48,
  });

  const stainlessMat = new THREE.MeshPhysicalMaterial({
    name: 'Stainless_Steel_316',
    color: 0xdce4ee,
    metalness: 0.88,
    roughness: 0.26,
    normalMap: marineNormals.metalBrushedNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
    anisotropy: 0.55,
    clearcoat: 0.15,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.78,
  });

  const windshieldGlassMat = new THREE.MeshPhysicalMaterial({
    name: 'Windshield_Tinted_Acrylic',
    color: 0xffffff,
    map: textures.windshield.texture,
    roughness: 0.14,
    metalness: 0.10,
    transparent: true,
    opacity: isSoftwareGl ? 0.90 : 0.92,
    clearcoat: 0.48,
    clearcoatRoughness: 0.16,
    ior: 1.48,
    reflectivity: 0.52,
    envMapIntensity: 0.72,
    side: THREE.FrontSide,
    depthWrite: true,
  });

  const windshieldEdgeMat = new THREE.MeshPhysicalMaterial({
    name: 'Windshield_Smoked_Edge',
    color: 0x060b14,
    roughness: 0.18,
    metalness: 0.14,
    transparent: true,
    opacity: isSoftwareGl ? 0.88 : 0.92,
    clearcoat: 0.42,
    clearcoatRoughness: 0.18,
    envMapIntensity: 0.62,
    side: THREE.FrontSide,
    depthWrite: true,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    name: 'Marine_Trim_Charcoal',
    color: 0x161b24,
    normalMap: marineNormals.metalBrushedNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.48,
    metalness: 0.26,
    envMapIntensity: 0.58,
  });

  const blackRubberMat = new THREE.MeshStandardMaterial({
    name: 'Marine_Rubber_Black',
    color: 0x11141a,
    roughness: 0.80,
    metalness: 0.04,
  });

  const biminiCanvasMat = new THREE.MeshPhysicalMaterial({
    name: 'Bimini_Canvas_Black',
    color: 0x151a24,
    normalMap: marineNormals.leatherNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.86,
    metalness: 0.03,
    sheen: 0.42,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color('#3a4860'),
  });

  const orangeShackleMat = new THREE.MeshPhysicalMaterial({
    name: 'Bow_Shackle_Orange',
    color: 0xea580c,
    roughness: 0.36,
    metalness: 0.45,
    clearcoat: 0.25,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.65,
  });

  const redAccentMat = new THREE.MeshStandardMaterial({
    name: 'NavLight_Port_Red',
    color: 0xef4444,
    roughness: 0.22,
    metalness: 0.10,
    emissive: 0xdc2626,
    emissiveIntensity: 1.35,
  });

  const greenAccentMat = new THREE.MeshStandardMaterial({
    name: 'NavLight_Starboard_Green',
    color: 0x22c55e,
    roughness: 0.22,
    metalness: 0.10,
    emissive: 0x16a34a,
    emissiveIntensity: 1.35,
  });

  const anchorLightMat = new THREE.MeshStandardMaterial({
    name: 'Anchor_Light_Lens',
    color: 0xf8fafc,
    roughness: 0.18,
    metalness: 0.05,
    emissive: 0xfff8e6,
    emissiveIntensity: 1.10,
  });

  const tealHubMat = new THREE.MeshPhysicalMaterial({
    name: 'Steering_Hub_Teal',
    color: 0x14b8a6,
    roughness: 0.30,
    metalness: 0.72,
    clearcoat: 0.28,
    clearcoatRoughness: 0.24,
    envMapIntensity: 0.72,
  });

  const whiteVinylMat = new THREE.MeshPhysicalMaterial({
    name: 'Marine_Vinyl_White',
    color: 0xedf1f6,
    normalMap: marineNormals.leatherNormal,
    normalScale: new THREE.Vector2(0.52, 0.52),
    roughness: 0.62,
    metalness: 0.02,
    sheen: 0.20,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color('#eef2f6'),
    envMapIntensity: 0.45,
  });

  const blueVinylMat = new THREE.MeshPhysicalMaterial({
    name: 'Marine_Vinyl_Cobalt',
    color: 0x124096,
    normalMap: marineNormals.leatherNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.58,
    metalness: 0.03,
    sheen: 0.22,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color('#4a82e0'),
    envMapIntensity: 0.48,
  });

  const dashboardMat = new THREE.MeshPhysicalMaterial({
    name: 'Helm_Dashboard_Cluster',
    map: textures.dashboard.texture,
    roughness: 0.38,
    metalness: 0.12,
    clearcoat: 0.30,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.58,
  });

  const outboardCowlMat = new THREE.MeshPhysicalMaterial({
    name: 'Yamaha_Outboard_Cowling',
    map: textures.outboard.texture,
    roughness: 0.26,
    metalness: 0.40,
    clearcoat: 0.45,
    clearcoatRoughness: 0.20,
    envMapIntensity: 0.72,
  });

  const outboardMetalMat = new THREE.MeshPhysicalMaterial({
    name: 'Yamaha_Metallic_SlateGray',
    color: 0x5c6674,
    normalMap: marineNormals.metalBrushedNormal,
    normalScale: new THREE.Vector2(0.30, 0.30),
    roughness: 0.34,
    metalness: 0.62,
    clearcoat: 0.16,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.68,
  });

  const whitePropMat = new THREE.MeshPhysicalMaterial({
    name: 'Yamaha_Propeller_White',
    color: 0xe6ecf4,
    roughness: 0.30,
    metalness: 0.24,
    clearcoat: 0.32,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.62,
  });

  const brassMat = new THREE.MeshPhysicalMaterial({
    name: 'Marine_Brass_Hardware',
    color: 0xd9af55,
    roughness: 0.32,
    metalness: 0.84,
    anisotropy: 0.42,
    envMapIntensity: 0.75,
  });

  const materials: Record<string, THREE.Material> = {
    hullWhiteMat,
    hullLiveryMat,
    sideBodonMat,
    foredeckMat,
    royalBlueGelcoatMat,
    cockpitFloorMat,
    floorPadMat,
    cockpitTubMat,
    stainlessMat,
    windshieldGlassMat,
    windshieldEdgeMat,
    darkTrimMat,
    blackRubberMat,
    biminiCanvasMat,
    orangeShackleMat,
    redAccentMat,
    greenAccentMat,
    anchorLightMat,
    tealHubMat,
    whiteVinylMat,
    blueVinylMat,
    dashboardMat,
    outboardCowlMat,
    outboardMetalMat,
    whitePropMat,
    brassMat,
  };

  const parts: SpeedboatPartMeta[] = [];
  const registerPart = (
    id: string,
    label: string,
    explodeOffset: THREE.Vector3
  ): THREE.Group => {
    const group = new THREE.Group();
    group.name = id;
    root.add(group);
    parts.push({ id, label, group, explodeOffset });
    return group;
  };

  // Higher longitudinal mesh resolution for silky-smooth hull fairness
  const N_LONG = 60;

  // ============================================================================
  // 1. HULL PLANING BOTTOM (High-res Deep-V bottom + dual lifting strakes + stern step)
  // ============================================================================
  const hullBottomGrp = registerPart(
    'Hull_Planing_Bottom',
    'Lambung V-Hull Bawah',
    new THREE.Vector3(0, -0.45, 0)
  );

  {
    const rows: THREE.Vector3[][] = [];
    const uvs: THREE.Vector2[][] = [];
    for (let i = 0; i <= N_LONG; i++) {
      const t = i / N_LONG;
      const z = hullZ(t);
      const xc = hullHalfBeamChine(t);
      const yk = hullYKeel(t);
      const yc = hullYChine(t);
      const strakeOuter = 0.020 * (1 - t * 0.72);
      const strakeInner = 0.014 * (1 - t * 0.78);

      const row = [
        new THREE.Vector3(-xc, yc, z),
        new THREE.Vector3(-xc * 0.93, yc - 0.020, z),
        new THREE.Vector3(-xc * 0.62, yk + (yc - yk) * 0.57 - strakeOuter, z),
        new THREE.Vector3(-xc * 0.56, yk + (yc - yk) * 0.53, z),
        new THREE.Vector3(-xc * 0.31, yk + (yc - yk) * 0.29 - strakeInner, z),
        new THREE.Vector3(-xc * 0.26, yk + (yc - yk) * 0.25, z),
        new THREE.Vector3(0, yk, z),
        new THREE.Vector3(xc * 0.26, yk + (yc - yk) * 0.25, z),
        new THREE.Vector3(xc * 0.31, yk + (yc - yk) * 0.29 - strakeInner, z),
        new THREE.Vector3(xc * 0.56, yk + (yc - yk) * 0.53, z),
        new THREE.Vector3(xc * 0.62, yk + (yc - yk) * 0.57 - strakeOuter, z),
        new THREE.Vector3(xc * 0.93, yc - 0.020, z),
        new THREE.Vector3(xc, yc, z),
      ];
      const uvRow = row.map((_, j) => new THREE.Vector2(t, j / (row.length - 1)));
      rows.push(row);
      uvs.push(uvRow);
    }

    const bottomGeo = buildLoftedGrid(rows, uvs, true);
    const bottomMesh = new THREE.Mesh(bottomGeo, hullWhiteMat);
    bottomMesh.name = 'Lower_V_Hull_Shell';
    bottomMesh.castShadow = true;
    bottomMesh.receiveShadow = true;
    hullBottomGrp.add(bottomMesh);

    // Sculpted stern integrated swim step with dark non-slip top pad
    const swimStep = new THREE.Mesh(new THREE.BoxGeometry(1.40, 0.10, 0.25), hullWhiteMat);
    swimStep.position.set(0, 0.23, Z_STERN - 0.11);
    swimStep.name = 'Stern_Swim_Step';
    swimStep.castShadow = true;
    swimStep.receiveShadow = true;
    hullBottomGrp.add(swimStep);

    for (const sx of [-0.46, 0.46]) {
      const stepPad = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.012, 0.18), floorPadMat);
      stepPad.position.set(sx, 0.285, Z_STERN - 0.11);
      stepPad.name = `Swim_Step_Nonslip_${sx > 0 ? 'R' : 'L'}`;
      hullBottomGrp.add(stepPad);
    }

    // Brass garboard bilge drain plug at stern keel bottom
    const drainPlug = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.022, 12), brassMat);
    drainPlug.rotation.x = Math.PI / 2;
    drainPlug.position.set(0, 0.08, Z_STERN - 0.015);
    drainPlug.name = 'Stern_Brass_Drain_Plug';
    hullBottomGrp.add(drainPlug);
  }

  // ============================================================================
  // 2. HULL SIDES (Transom + Rub Rail + Nav Lights + Bilge Port)
  // ============================================================================
  const hullSidesGrp = registerPart(
    'Hull_Sides',
    'Body Samping Lambung',
    new THREE.Vector3(0, 0, 0)
  );

  {
    const buildHullFlank = (isStarboard: boolean) => {
      const sign = isStarboard ? 1 : -1;
      const rows: THREE.Vector3[][] = [];
      const uvs: THREE.Vector2[][] = [];
      const vSteps = 10;

      for (let i = 0; i <= N_LONG; i++) {
        const t = i / N_LONG;
        const z = hullZ(t);
        const xc = hullHalfBeamChine(t);
        const xs = hullHalfBeamSheer(t);
        const yc = hullYChine(t);
        const ys = hullYSheer(t);

        const row: THREE.Vector3[] = [];
        const uvRow: THREE.Vector2[] = [];

        for (let j = 0; j <= vSteps; j++) {
          const s = j / vSteps;
          const flareCurve = Math.pow(s, 0.88) + 0.05 * Math.sin(s * Math.PI);
          const x = sign * (xc + (xs - xc) * Math.min(1.03, flareCurve));
          const y = yc + (ys - yc) * s;
          row.push(new THREE.Vector3(x, y, z));

          const uCoord = isStarboard ? t : 1 - t;
          const vCoord = isStarboard ? 0.505 + s * 0.49 : 0.005 + s * 0.49;
          uvRow.push(new THREE.Vector2(uCoord, vCoord));
        }

        rows.push(row);
        uvs.push(uvRow);
      }

      const geo = buildLoftedGrid(rows, uvs, isStarboard);
      const mesh = new THREE.Mesh(geo, hullLiveryMat);
      mesh.name = isStarboard ? 'Hull_Side_Starboard' : 'Hull_Side_Port';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    };

    hullSidesGrp.add(buildHullFlank(true));
    hullSidesGrp.add(buildHullFlank(false));

    // Closed stern transom bulkhead rising cleanly into the left/right sculpted stern bodies
    // with a recessed center motor splashwell cutout for the Yamaha outboard
    const transomShape = new THREE.Shape();
    const xc0 = hullHalfBeamChine(0);
    const xs0 = hullHalfBeamSheer(0);
    const yk0 = hullYKeel(0);
    const yc0 = hullYChine(0);
    const ys0 = hullYSheer(0);
    const yBodon0 = sideBodonTopY(0);

    const xc0Inset = xc0 - 0.025;
    const xs0Inset = xs0 - 0.025;
    transomShape.moveTo(0, yk0);
    transomShape.lineTo(xc0Inset, yc0);
    transomShape.quadraticCurveTo((xc0Inset + xs0Inset) * 0.5, (yc0 + ys0) * 0.5, xs0Inset, ys0);
    transomShape.quadraticCurveTo(xs0Inset - 0.025, ys0 + (yBodon0 - ys0) * 0.72, xs0Inset - 0.11, yBodon0 - 0.01);
    transomShape.lineTo(0.49, yBodon0 - 0.01);
    transomShape.lineTo(0.42, ys0 - 0.14);
    transomShape.lineTo(-0.42, ys0 - 0.14);
    transomShape.lineTo(-0.49, yBodon0 - 0.01);
    transomShape.lineTo(-(xs0Inset - 0.11), yBodon0 - 0.01);
    transomShape.quadraticCurveTo(-(xs0Inset - 0.025), ys0 + (yBodon0 - ys0) * 0.72, -xs0Inset, ys0);
    transomShape.quadraticCurveTo(-(xc0Inset + xs0Inset) * 0.5, (yc0 + ys0) * 0.5, -xc0Inset, yc0);
    transomShape.closePath();

    const transomGeo = new THREE.ExtrudeGeometry(transomShape, {
      depth: 0.08,
      bevelEnabled: false,
    });
    const transomMesh = new THREE.Mesh(transomGeo, hullWhiteMat);
    transomMesh.position.set(0, 0, Z_STERN - 0.01);
    transomMesh.name = 'Stern_Transom_Bulkhead';
    transomMesh.castShadow = true;
    transomMesh.receiveShadow = true;
    hullSidesGrp.add(transomMesh);

    // Transom stainless ski/tie-down U-bolts (port & starboard)
    for (const sign of [-1, 1]) {
      const uBolt = new THREE.Mesh(
        new THREE.TorusGeometry(0.028, 0.006, 8, 16, Math.PI),
        stainlessMat
      );
      uBolt.rotation.y = Math.PI / 2;
      uBolt.rotation.z = Math.PI;
      uBolt.position.set(sign * 0.56, 0.56, Z_STERN - 0.012);
      uBolt.name = `Transom_TieDown_Eye_${sign > 0 ? 'R' : 'L'}`;
      hullSidesGrp.add(uBolt);
    }

    // Through-hull stainless bilge pump outlet fitting on starboard aft quarter (visible in photo!)
    const bilgeBezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.019, 0.022, 0.014, 14),
      stainlessMat
    );
    bilgeBezel.rotation.z = Math.PI / 2;
    bilgeBezel.position.set(hullHalfBeamSheer(0.03) + 0.002, 0.72, hullZ(0.03));
    bilgeBezel.name = 'Starboard_Bilge_Outlet_Bezel';
    hullSidesGrp.add(bilgeBezel);

    const bilgeHole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 0.017, 12),
      blackRubberMat
    );
    bilgeHole.rotation.z = Math.PI / 2;
    bilgeHole.position.set(hullHalfBeamSheer(0.03) + 0.004, 0.72, hullZ(0.03));
    bilgeHole.name = 'Starboard_Bilge_Outlet_Bore';
    hullSidesGrp.add(bilgeHole);

    // Flush-mounted chrome teardrop Marine Navigation Lights (Green Starboard, Red Port)
    for (const sign of [-1, 1]) {
      const tNav = 0.87;
      const zNav = hullZ(tNav);
      const xNav = sign * (hullHalfBeamSheer(tNav) - 0.015);
      const yNav = hullYSheer(tNav) - 0.055;

      const navBezel = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.018, 0.065, 6, 10),
        stainlessMat
      );
      navBezel.rotation.x = Math.PI / 2;
      navBezel.rotation.y = sign * -0.44;
      navBezel.position.set(xNav, yNav, zNav);
      navBezel.name = `NavLight_Bezel_${sign > 0 ? 'Starboard' : 'Port'}`;
      hullSidesGrp.add(navBezel);

      const navLens = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.012, 0.042, 6, 10),
        sign > 0 ? greenAccentMat : redAccentMat
      );
      navLens.rotation.x = Math.PI / 2;
      navLens.rotation.y = sign * -0.44;
      navLens.position.set(xNav + sign * 0.010, yNav, zNav + 0.008);
      navLens.name = `NavLight_Lens_${sign > 0 ? 'Starboard' : 'Port'}`;
      hullSidesGrp.add(navLens);
    }

    // Continuous marine rub-rail molding + inner dark insert bead along sheer
    for (const sign of [-1, 1]) {
      const rubPts: THREE.Vector3[] = [];
      for (let i = 0; i <= 36; i++) {
        const t = i / 36;
        rubPts.push(
          new THREE.Vector3(
            sign * (hullHalfBeamSheer(t) + 0.018),
            hullYSheer(t) - 0.005,
            hullZ(t)
          )
        );
      }
      hullSidesGrp.add(
        makeCappedTube(
          rubPts,
          0.024,
          48,
          10,
          hullWhiteMat,
          sign > 0 ? 'Rub_Rail_Starboard' : 'Rub_Rail_Port'
        )
      );

      const insertPts = rubPts.map((p) => new THREE.Vector3(p.x + sign * 0.015, p.y, p.z));
      hullSidesGrp.add(
        makeCappedTube(
          insertPts,
          0.009,
          44,
          6,
          darkTrimMat,
          sign > 0 ? 'Rub_Insert_Starboard' : 'Rub_Insert_Port'
        )
      );

      // Chrome stern rub-rail end-cap
      const endCap = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), stainlessMat);
      endCap.position.copy(rubPts[0]);
      endCap.name = `Rub_Rail_EndCap_${sign > 0 ? 'Starboard' : 'Port'}`;
      hullSidesGrp.add(endCap);
    }
  }

  // ============================================================================
  // 3. FOREDECK & GUNWALE COAMING (Crowned blue bow deck + anchor hatch + splashwell)
  // ============================================================================
  const deckGrp = registerPart(
    'Foredeck_And_Gunwale',
    'Dek Haluan & Gunwale',
    new THREE.Vector3(0, 0.42, 0.25)
  );

  {
    const tStart = 0.56;
    const fRows: THREE.Vector3[][] = [];
    const fUvs: THREE.Vector2[][] = [];
    const nF = 26;
    const nW = 18;

    for (let i = 0; i <= nF; i++) {
      const frac = i / nF;
      const t = tStart + (1 - tStart) * frac;
      const z = hullZ(t);
      const xs = hullHalfBeamSheer(t);
      const row: THREE.Vector3[] = [];
      const uvRow: THREE.Vector2[] = [];

      for (let j = 0; j <= nW; j++) {
        const u = j / nW;
        const uNorm = u * 2 - 1;
        const x = uNorm * xs;
        const y = foredeckCrownY(t, uNorm);
        row.push(new THREE.Vector3(x, y, z));
        uvRow.push(new THREE.Vector2(u, frac));
      }
      fRows.push(row);
      fUvs.push(uvRow);
    }

    const foredeckGeo = buildLoftedGrid(fRows, fUvs, false);
    const foredeckMesh = new THREE.Mesh(foredeckGeo, foredeckMat);
    foredeckMesh.name = 'Crowned_Blue_Foredeck';
    foredeckMesh.castShadow = true;
    foredeckMesh.receiveShadow = true;
    deckGrp.add(foredeckMesh);

    // Physical 3D stainless flush pull-ring latch + twin hinges on the bow anchor locker hatch
    const tHatch = 0.78;
    const yHatch = foredeckCrownY(tHatch, 0);
    const hatchLatch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.008, 16),
      stainlessMat
    );
    hatchLatch.position.set(0, yHatch + 0.004, hullZ(tHatch));
    hatchLatch.name = 'Foredeck_Hatch_Latch';
    deckGrp.add(hatchLatch);

    for (const hx of [-0.11, 0.11]) {
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.009, 0.020), stainlessMat);
      hinge.position.set(hx, foredeckCrownY(0.84, hx / 0.55) + 0.004, hullZ(0.84));
      hinge.name = `Foredeck_Hatch_Hinge_${hx > 0 ? 'R' : 'L'}`;
      deckGrp.add(hinge);
    }

    // Sculpted Raised Left & Right Side Bodies ("Bodon Kanan & Kiri di Belakang Kaca")
    // Sweeping from the forward windshield cheek (t=0.605) back to the stern transom (t=0),
    // rising proudly above the white rub-rail with the royal-blue "Blue Style" flank & white stern shoulder
    const tBodonEnd = 0.605;
    for (const sign of [-1, 1]) {
      const isStarboard = sign > 0;
      const cRows: THREE.Vector3[][] = [];
      const cUvs: THREE.Vector2[][] = [];
      const nC = 52;

      for (let i = 0; i <= nC; i++) {
        const frac = i / nC;
        const t = frac * tBodonEnd;
        const z = hullZ(t);
        const xs = hullHalfBeamSheer(t);
        const ys = hullYSheer(t);
        const h = sideBodonHeight(t);

        // Stern quarter widens smoothly inward to form the sculpted white stern deck pods
        const sternExtraW = 0.12 * (1 - THREE.MathUtils.smoothstep(t, 0.0, 0.15));
        const innerDropY = t > 0.55 ? ys - 0.02 : ys - 0.16;

        const profile: [number, number][] = [
          [xs, ys - 0.008],
          [xs - 0.006, ys + h * 0.28],
          [xs - 0.024, ys + h * 0.56],
          [xs - 0.052, ys + h * 0.82],
          [xs - 0.088, ys + h * 0.96],
          [xs - 0.132 - sternExtraW * 0.35, ys + h * 1.00],
          [xs - 0.178 - sternExtraW * 0.80, ys + h * 0.965],
          [xs - 0.200 - sternExtraW, ys + h * 0.78],
          [xs - 0.198 - sternExtraW, ys + h * 0.26],
          [xs - 0.188 - sternExtraW * 0.9, innerDropY],
        ];

        const row = profile.map(([rx, ry]) => new THREE.Vector3(sign * rx, ry, z));
        const uCoord = isStarboard ? frac : 1 - frac;
        const uvRow = profile.map((_, j) => {
          const sFrac = j / (profile.length - 1);
          const vCoord = isStarboard ? 0.505 + sFrac * 0.49 : 0.005 + sFrac * 0.49;
          return new THREE.Vector2(uCoord, vCoord);
        });

        cRows.push(row);
        cUvs.push(uvRow);
      }

      const bodonGeo = buildLoftedGrid(cRows, cUvs, isStarboard);
      const bodonMesh = new THREE.Mesh(bodonGeo, sideBodonMat);
      bodonMesh.name = isStarboard ? 'Side_Body_Bodon_Starboard' : 'Side_Body_Bodon_Port';
      bodonMesh.castShadow = true;
      bodonMesh.receiveShadow = true;
      deckGrp.add(bodonMesh);

      // Raised pearl-white stern quarter deck bridge tucked cleanly inside the sculpted side bodon
      const sternPod = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.46), hullWhiteMat);
      sternPod.position.set(sign * 0.57, 0.845, -2.18);
      sternPod.name = isStarboard ? 'Stern_Quarter_Deck_Starboard' : 'Stern_Quarter_Deck_Port';
      sternPod.castShadow = true;
      sternPod.receiveShadow = true;
      deckGrp.add(sternPod);

      // Inner splashwell vertical divider wall connecting raised stern quarter deck to splashwell floor
      const wellWall = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.50), hullWhiteMat);
      wellWall.position.set(sign * 0.43, 0.75, -2.20);
      wellWall.name = isStarboard ? 'Splashwell_Wall_Starboard' : 'Splashwell_Wall_Port';
      deckGrp.add(wellWall);
    }

    // Center aft bridge behind rear seats + stainless fuel filler cap on raised port stern deck
    const sternDeck = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.06, 0.14), hullWhiteMat);
    sternDeck.position.set(0, 0.85, -1.96);
    sternDeck.name = 'Stern_Aft_Deck_Coaming';
    sternDeck.castShadow = true;
    sternDeck.receiveShadow = true;
    deckGrp.add(sternDeck);

    const fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.014, 16), stainlessMat);
    fuelCap.position.set(-0.66, 0.905, -2.14);
    fuelCap.name = 'Deck_Fuel_Filler_Cap';
    deckGrp.add(fuelCap);

    const splashwellFloor = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, 0.46), cockpitTubMat);
    splashwellFloor.position.set(0, 0.62, -2.21);
    splashwellFloor.name = 'Transom_Splashwell';
    deckGrp.add(splashwellFloor);
  }

  // ============================================================================
  // 4. COCKPIT INTERIOR (100% Passenger-Free, Non-Slip EVA Mats, Coaming Pads, Speakers)
  // ============================================================================
  const cockpitGrp = registerPart(
    'Cockpit_Interior',
    'Interior Kokpit (Kosong)',
    new THREE.Vector3(0, -0.18, 0)
  );

  {
    const floorShape = new THREE.Shape();
    floorShape.moveTo(-0.63, -1.92);
    floorShape.lineTo(0.63, -1.92);
    floorShape.lineTo(0.70, -0.55);
    floorShape.lineTo(0.58, 0.44);
    floorShape.lineTo(-0.58, 0.44);
    floorShape.lineTo(-0.70, -0.55);
    floorShape.closePath();

    const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
      depth: 0.05,
      bevelEnabled: false,
    });
    floorGeo.rotateX(Math.PI / 2);
    const floorMesh = new THREE.Mesh(floorGeo, cockpitFloorMat);
    floorMesh.position.set(0, 0.30, 0);
    floorMesh.name = 'Cockpit_Nonslip_Floor';
    floorMesh.receiveShadow = true;
    cockpitGrp.add(floorMesh);

    // Inset non-slip EVA marine floor mats + center ski-locker floor hatch lid
    const mainMatPad = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.010, 1.56), floorPadMat);
    mainMatPad.position.set(0, 0.305, -0.50);
    mainMatPad.name = 'Cockpit_EVA_Deck_Mat';
    mainMatPad.receiveShadow = true;
    cockpitGrp.add(mainMatPad);

    const skiLockerLid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.014, 0.86), cockpitFloorMat);
    skiLockerLid.position.set(0, 0.307, -0.45);
    skiLockerLid.name = 'InFloor_SkiLocker_Hatch';
    cockpitGrp.add(skiLockerLid);

    const skiPull = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 12), stainlessMat);
    skiPull.position.set(0, 0.315, -0.80);
    skiPull.name = 'SkiLocker_Pull_Ring';
    cockpitGrp.add(skiPull);

    // Inner fiberglass side liners, padded thigh bolsters, recessed cupholders & coaxial speakers
    for (const sign of [-1, 1]) {
      const sideLabel = sign > 0 ? 'Starboard' : 'Port';

      // Hull-contoured inner cockpit wall strictly inset 6.8cm inside the outer hull flank
      // with inward-facing normals so it never pokes through or covers hull paint/lettering
      const linerRows: THREE.Vector3[][] = [];
      const linerUvs: THREE.Vector2[][] = [];
      const linerSegsZ = 18;
      const linerSegsY = 6;
      const zLinerAft = -1.92;
      const zLinerFwd = 0.44;
      for (let iz = 0; iz <= linerSegsZ; iz++) {
        const fz = iz / linerSegsZ;
        const zl = zLinerAft + (zLinerFwd - zLinerAft) * fz;
        const tl = (zl - Z_STERN) / HULL_LENGTH;
        const xc = hullHalfBeamChine(tl);
        const xs = hullHalfBeamSheer(tl);
        const yc = hullYChine(tl);
        const ys = hullYSheer(tl);
        const lRow: THREE.Vector3[] = [];
        const lUvRow: THREE.Vector2[] = [];
        for (let iy = 0; iy <= linerSegsY; iy++) {
          const fy = iy / linerSegsY;
          const yl = Math.max(0.29, yc + 0.04) + (Math.min(0.79, ys - 0.03) - Math.max(0.29, yc + 0.04)) * fy;
          const s = THREE.MathUtils.clamp((yl - yc) / Math.max(0.01, ys - yc), 0, 1);
          const flareCurve = Math.pow(s, 0.88) + 0.05 * Math.sin(s * Math.PI);
          const outerX = xc + (xs - xc) * Math.min(1.03, flareCurve);
          const innerX = Math.max(0.45, outerX - 0.068);
          lRow.push(new THREE.Vector3(sign * innerX, yl, zl));
          lUvRow.push(new THREE.Vector2(fz, fy));
        }
        linerRows.push(lRow);
        linerUvs.push(lUvRow);
      }
      // Opposite winding from outer hull flank so normals face strictly INWARD into the cockpit
      const linerGeo = buildLoftedGrid(linerRows, linerUvs, sign < 0);
      const liner = new THREE.Mesh(linerGeo, cockpitTubMat);
      liner.name = `Cockpit_Liner_${sideLabel}`;
      liner.receiveShadow = true;
      cockpitGrp.add(liner);

      // Padded white marine vinyl side coaming bolster pad tucked neatly under the raised bodon lip
      const sidePad = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.042, 1.24, 6, 12),
        whiteVinylMat
      );
      sidePad.rotation.x = Math.PI / 2;
      sidePad.position.set(sign * 0.735, 0.82, -0.78);
      sidePad.name = `Cockpit_CoamingPad_${sideLabel}`;
      cockpitGrp.add(sidePad);

      // Recessed side storage pocket
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.92), darkTrimMat);
      pocket.position.set(sign * 0.74, 0.50, -0.62);
      pocket.name = `Side_Storage_${sideLabel}`;
      cockpitGrp.add(pocket);

      // Round marine coaxial speaker with chrome trim ring & dark mesh cone
      const spkRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072, 0.075, 0.018, 20),
        stainlessMat
      );
      spkRing.rotation.z = Math.PI / 2;
      spkRing.position.set(sign * 0.735, 0.50, 0.02);
      spkRing.name = `Marine_Speaker_Ring_${sideLabel}`;
      cockpitGrp.add(spkRing);

      const spkGrille = new THREE.Mesh(
        new THREE.CylinderGeometry(0.060, 0.060, 0.022, 18),
        darkTrimMat
      );
      spkGrille.rotation.z = Math.PI / 2;
      spkGrille.position.set(sign * 0.731, 0.50, 0.02);
      spkGrille.name = `Marine_Speaker_Grille_${sideLabel}`;
      cockpitGrp.add(spkGrille);

      // Stainless recessed cupholder on rear side shelf
      const cupRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.044, 0.044, 0.012, 16),
        stainlessMat
      );
      cupRing.position.set(sign * 0.73, 0.64, -1.24);
      cupRing.name = `Cupholder_Ring_${sideLabel}`;
      cockpitGrp.add(cupRing);

      const cupWell = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.034, 0.05, 16),
        blackRubberMat
      );
      cupWell.position.set(sign * 0.73, 0.618, -1.24);
      cupWell.name = `Cupholder_Well_${sideLabel}`;
      cockpitGrp.add(cupWell);
    }

    // Hull-contoured forward cockpit bulkhead tucked strictly inside the curved bow flanks
    const fwdBhShape = new THREE.Shape();
    fwdBhShape.moveTo(-0.56, 0.29);
    fwdBhShape.lineTo(0.56, 0.29);
    fwdBhShape.lineTo(0.71, 0.86);
    fwdBhShape.lineTo(-0.71, 0.86);
    fwdBhShape.closePath();
    const fwdBhGeo = new THREE.ExtrudeGeometry(fwdBhShape, {
      depth: 0.055,
      bevelEnabled: false,
    });
    const fwdBulkhead = new THREE.Mesh(fwdBhGeo, cockpitTubMat);
    fwdBulkhead.position.set(0, 0, 0.44);
    fwdBulkhead.name = 'Forward_Cockpit_Bulkhead';
    cockpitGrp.add(fwdBulkhead);

    const aftBulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.50, 0.06), cockpitTubMat);
    aftBulkhead.position.set(0, 0.53, -1.94);
    aftBulkhead.name = 'Aft_Cockpit_Bulkhead';
    cockpitGrp.add(aftBulkhead);
  }

  // ============================================================================
  // 5. LOW-PROFILE AERODYNAMIC RACING WINDSHIELD (Photo-matched heavily raked
  //    frameless piano-black acrylic fairing with front TEAM HORE anchor crest,
  //    tapered shark-fin side wings, and watertight thickened solid edge)
  // ============================================================================
  const windshieldGrp = registerPart(
    'Sport_Windshield',
    'Kaca Depan Sport',
    new THREE.Vector3(0, 0.72, 0.35)
  );

  {
    const nSeg = 56;
    const nProf = 8;
    const shellThickness = 0.011;

    const outerRows: THREE.Vector3[][] = [];
    const outerUvs: THREE.Vector2[][] = [];
    const innerRows: THREE.Vector3[][] = [];
    const innerUvs: THREE.Vector2[][] = [];
    const basePts: THREE.Vector3[] = [];
    const topOuterPts: THREE.Vector3[] = [];
    const topInnerPts: THREE.Vector3[] = [];

    for (let i = 0; i <= nSeg; i++) {
      const s = i / nSeg;
      const angle = (s - 0.5) * Math.PI; // -PI/2 (Port aft) .. 0 (Bow nose) .. +PI/2 (Starboard aft)
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);

      // Sleek U-teardrop base curve sweeping far forward to z=+1.14 between the bow grab rails,
      // and curving back onto the raised royal-blue side bodon shoulder right behind the cockpit cheek
      const xBase = sinA * (0.785 - 0.135 * Math.pow(cosA, 1.5));
      const zBase = -0.06 + 1.20 * Math.pow(cosA, 0.92);
      const tBase = THREE.MathUtils.clamp((zBase - Z_STERN) / HULL_LENGTH, 0.44, 0.78);
      const uNormBase = Math.min(1, Math.abs(xBase) / Math.max(0.1, hullHalfBeamSheer(tBase)));
      const yDeck = foredeckCrownY(tBase, uNormBase);
      const yBodonShoulder = sideBodonTopY(tBase) - 0.018;
      const bodonBlend = 1 - THREE.MathUtils.smoothstep(zBase, 0.14, 0.56);
      const yBase = THREE.MathUtils.lerp(yDeck, Math.max(yDeck, yBodonShoulder), bodonBlend) - 0.006;

      // Low-profile heavily raked top crest curving smoothly down into the raised blue bodon crest
      const xTop = sinA * (0.775 - 0.115 * Math.pow(cosA, 1.2));
      const zTop = -0.06 + 0.46 * Math.pow(cosA, 0.82);
      const yTop = Math.max(
        yBase + 0.022,
        yBase + 0.024 + 0.235 * Math.pow(cosA, 0.62)
      );

      const pBase = new THREE.Vector3(xBase, yBase, zBase);
      const pTop = new THREE.Vector3(xTop, yTop, zTop);
      basePts.push(pBase);

      // Smooth inward offset direction (perpendicular to the curved fairing shell)
      const inDir = new THREE.Vector3(
        -sinA * 0.72,
        -0.55 * (0.35 + 0.65 * cosA),
        -0.52 * cosA
      ).normalize();

      const oRow: THREE.Vector3[] = [];
      const oUvRow: THREE.Vector2[] = [];
      const iRow: THREE.Vector3[] = [];
      const iUvRow: THREE.Vector2[] = [];

      // Map u = 1 - s so exterior vinyl text reads left-to-right from the front & starboard 3/4 view
      const uOuter = 1 - s;

      for (let j = 0; j <= nProf; j++) {
        const v = j / nProf;
        // Compound convex aerodynamic bubble camber along the sloped screen
        const camber = Math.sin(v * Math.PI) * (0.044 * Math.pow(cosA, 0.75) + 0.010);
        const pOut = new THREE.Vector3().lerpVectors(pBase, pTop, v);
        pOut.y += camber * 0.85;
        pOut.z += camber * 0.45 * cosA;
        pOut.x += sinA * camber * 0.18;

        // Slight inward taper at the razor-sleek frameless top lip
        const localThick = shellThickness * (1 - 0.28 * Math.pow(v, 3));
        const pIn = pOut.clone().addScaledVector(inDir, localThick);

        oRow.push(pOut);
        oUvRow.push(new THREE.Vector2(uOuter, v));
        iRow.push(pIn);
        iUvRow.push(new THREE.Vector2(s, v));

        if (j === nProf) {
          topOuterPts.push(pOut);
          topInnerPts.push(pIn);
        }
      }

      outerRows.push(oRow);
      outerUvs.push(oUvRow);
      innerRows.push(iRow);
      innerUvs.push(iUvRow);
    }

    // Exterior glossy smoked acrylic fairing surface with TEAM HORE & anchor vinyl crest
    const outerGlassGeo = buildLoftedGrid(outerRows, outerUvs, false);
    const outerGlassMesh = new THREE.Mesh(outerGlassGeo, windshieldGlassMat);
    outerGlassMesh.name = 'Windshield_Outer_Screen';
    outerGlassMesh.castShadow = true;
    outerGlassMesh.receiveShadow = true;
    outerGlassMesh.renderOrder = 4;
    windshieldGrp.add(outerGlassMesh);

    // Interior clean dark smoked acrylic surface (no reversed decal inside cockpit)
    const innerGlassGeo = buildLoftedGrid(innerRows, innerUvs, true);
    const innerGlassMesh = new THREE.Mesh(innerGlassGeo, windshieldEdgeMat);
    innerGlassMesh.name = 'Windshield_Inner_Screen';
    innerGlassMesh.renderOrder = 3;
    windshieldGrp.add(innerGlassMesh);

    // Polished frameless top acrylic lip connecting outer & inner surfaces (watertight solid)
    const rimRows: THREE.Vector3[][] = [];
    const rimUvs: THREE.Vector2[][] = [];
    for (let i = 0; i <= nSeg; i++) {
      const s = i / nSeg;
      const pOut = topOuterPts[i];
      const pIn = topInnerPts[i];
      const pMid = new THREE.Vector3().lerpVectors(pOut, pIn, 0.5);
      pMid.y += 0.0025;
      rimRows.push([pOut, pMid, pIn]);
      rimUvs.push([
        new THREE.Vector2(s, 0),
        new THREE.Vector2(s, 0.5),
        new THREE.Vector2(s, 1),
      ]);
    }
    const rimGeo = buildLoftedGrid(rimRows, rimUvs, false);
    const rimMesh = new THREE.Mesh(rimGeo, windshieldEdgeMat);
    rimMesh.name = 'Windshield_Frameless_TopEdge';
    rimMesh.renderOrder = 4;
    windshieldGrp.add(rimMesh);

    // Ultra-slim flush black deck rubber weatherstrip gasket along bottom seam only
    windshieldGrp.add(
      makeCappedTube(basePts, 0.0085, 52, 8, blackRubberMat, 'Windshield_Deck_Gasket')
    );

    // Subtle flush stainless marine mounting fasteners tucked neatly along lower perimeter
    const boltIndices = [4, 14, 28, 42, 52];
    boltIndices.forEach((bi, idx) => {
      const bp = basePts[bi];
      const fastener = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0055, 0.0055, 0.006, 10),
        stainlessMat
      );
      fastener.position.set(bp.x, bp.y + 0.012, bp.z + 0.004);
      fastener.rotation.x = 0.45;
      fastener.name = `Windshield_BaseFastener_${idx + 1}`;
      windshieldGrp.add(fastener);
    });
  }

  // ============================================================================
  // 6. SIGNATURE SINGLE-TUBE HEAVY-DUTY STAINLESS UPPER SAFETY ARCH + AFT RAILS
  //    Matched to the photo: ONE single slightly thicker gleaming stainless pipe
  //    per side (not double pipes), sweeping smoothly from the aft windshield
  //    gunwale up to the overhanging rear apex, supported by ONE stout
  //    rearward-leaning diagonal leg and ONE curved rear apex crossbar.
  // ============================================================================
  const archGrp = registerPart(
    'Stainless_Canopy_Arch',
    'Besi Pengaman Atas (Stainless)',
    new THREE.Vector3(0, 1.05, -0.15)
  );

  {
    // Single bold, slightly thicker heavy-gauge marine stainless pipe (~6.0cm OD)
    const heavyPipeR = 0.030;
    const aftGrabR = 0.028;

    for (const sign of [-1, 1]) {
      const sideLabel = sign > 0 ? 'Starboard' : 'Port';

      // Mounting heights flush on top of the sculpted side bodon
      const yFrontMount = sideBodonTopY((0.06 - Z_STERN) / HULL_LENGTH);
      const yAftRailRear = sideBodonTopY((-2.38 - Z_STERN) / HULL_LENGTH);
      const yAftRailPeakDeck = sideBodonTopY((-1.48 - Z_STERN) / HULL_LENGTH);
      const yAftRailFwd = sideBodonTopY((-1.04 - Z_STERN) / HULL_LENGTH);

      // Peak 3-way welded Y-vertex right behind the rear seat (matching close-up photo)
      const pPeakVertex = new THREE.Vector3(sign * 0.822, yAftRailPeakDeck + 0.205, -1.48);

      // A. Single Continuous Sweeping Upper Arch Pipe (front bodon behind windshield ->
      //    smooth curved rear canopy apex bend -> straight diagonal leg down to Y-vertex!)
      const upperArchPts = [
        new THREE.Vector3(sign * 0.805, yFrontMount + 0.024, 0.06),
        new THREE.Vector3(sign * 0.80, yFrontMount + 0.25, -0.24),
        new THREE.Vector3(sign * 0.79, 1.54, -0.70),
        new THREE.Vector3(sign * 0.78, 1.68, -1.26),
        new THREE.Vector3(sign * 0.775, 1.74, -1.78),
        new THREE.Vector3(sign * 0.775, 1.715, -2.02),
      ];
      archGrp.add(
        makeCappedTube(
          upperArchPts,
          heavyPipeR,
          60,
          16,
          stainlessMat,
          `Arch_MainPipe_${sideLabel}`
        )
      );

      // B. Straight Rearward-Leaning Diagonal Strut rising DIRECTLY from the exact Bezier apex
      //    of the peaked lower rail up to the curved rear canopy apex
      const pPeakWeldApex = new THREE.Vector3(pPeakVertex.x, pPeakVertex.y - 0.014, pPeakVertex.z);
      const pApexRear = new THREE.Vector3(sign * 0.775, 1.715, -2.02);
      const pApexTurn = new THREE.Vector3(sign * 0.78, 1.665, -2.06);
      const rearDiagCorners = [pPeakWeldApex, pApexTurn, pApexRear];
      archGrp.add(
        makeMandrelBentTube(
          rearDiagCorners,
          0.075,
          heavyPipeR * 0.96,
          40,
          16,
          stainlessMat,
          `Arch_RearDiagonalLeg_${sideLabel}`
        )
      );

      // C. Photo-Matched Continuous Peaked Lower Rear Rail (A-Frame Base of the Y-Truss):
      //    Stern corner deck -> straight ~17deg climb past Yamaha motor -> rounded peak Y-vertex ->
      //    straight ~18deg descent past rear seat -> flush entry onto blue/white gunwale bodon
      const aftGrabCorners = [
        new THREE.Vector3(sign * 0.765, yAftRailRear - 0.004, -2.38),
        new THREE.Vector3(sign * 0.772, yAftRailRear + 0.038, -2.34),
        pPeakVertex,
        new THREE.Vector3(sign * 0.825, yAftRailFwd + 0.030, -1.08),
        new THREE.Vector3(sign * 0.825, yAftRailFwd - 0.005, -1.04),
      ];
      archGrp.add(
        makeMandrelBentTube(
          aftGrabCorners,
          0.095,
          aftGrabR,
          56,
          16,
          stainlessMat,
          `Aft_SternGrabRail_${sideLabel}`
        )
      );

      // Seamless polished TIG-welded stainless Y-junction node at the peak vertex
      const yWeldSphere = new THREE.Mesh(
        new THREE.SphereGeometry(heavyPipeR * 1.05, 14, 12),
        stainlessMat
      );
      yWeldSphere.position.copy(pPeakWeldApex);
      yWeldSphere.name = `Arch_YVertex_Weld_${sideLabel}`;
      archGrp.add(yWeldSphere);

      // Sleek bolted cast-stainless oval deck flanges at both ends of the peaked lower rail
      const aftRailFlanges: [number, number, number, string][] = [
        [sign * 0.765, yAftRailRear + 0.002, -2.38, `Flange_AftRailRear_${sideLabel}`],
        [sign * 0.825, yAftRailFwd + 0.002, -1.04, `Flange_AftRailFwd_${sideLabel}`],
      ];
      aftRailFlanges.forEach(([fx, fy, fz, fname]) => {
        const flange = new THREE.Mesh(
          new THREE.CylinderGeometry(0.034, 0.040, 0.014, 16),
          stainlessMat
        );
        flange.scale.set(0.88, 1, 1.38);
        flange.position.set(fx, fy, fz);
        flange.name = fname;
        archGrp.add(flange);
      });

      // D. Heavy-Duty Cast-Stainless Deck Clevis Hinge at the front arch foot behind windshield
      const frontHinge = buildMarineDeckHinge(
        stainlessMat,
        darkTrimMat,
        `Hinge_FrontArch_${sideLabel}`
      );
      frontHinge.position.set(sign * 0.805, yFrontMount - 0.006, 0.06);
      frontHinge.scale.setScalar(1.25);
      archGrp.add(frontHinge);

      // E. Machined Stainless Welded Collar / Hinge Knuckle at the rear apex junction
      const apexKnuckle = buildJawSlideKnuckle(
        stainlessMat,
        darkTrimMat,
        heavyPipeR,
        `Arch_ApexKnuckle_${sideLabel}`
      );
      apexKnuckle.position.set(sign * 0.775, 1.71, -2.01);
      if (sign < 0) apexKnuckle.rotation.y = Math.PI;
      archGrp.add(apexKnuckle);
    }

    // F. Single Stout Curved Transverse Rear Apex Hoop connecting Port & Starboard
    //    (keeping the sky above the cockpit 100% open like the photo)
    const apexHoopPts = [
      new THREE.Vector3(-0.77, 1.72, -2.02),
      new THREE.Vector3(-0.39, 1.78, -2.035),
      new THREE.Vector3(0.0, 1.795, -2.04),
      new THREE.Vector3(0.39, 1.78, -2.035),
      new THREE.Vector3(0.77, 1.72, -2.02),
    ];
    archGrp.add(
      makeCappedTube(apexHoopPts, heavyPipeR, 32, 16, stainlessMat, 'Arch_RearApexCrossbar')
    );

    // G. Top-Center All-Round LED Anchor / Navigation Light on rear apex hoop
    const lightStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.015, 0.075, 12),
      stainlessMat
    );
    lightStem.position.set(0, 1.835, -2.04);
    lightStem.name = 'Arch_AnchorLight_Stem';
    archGrp.add(lightStem);

    const lightLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.032, 14),
      anchorLightMat
    );
    lightLens.position.set(0, 1.882, -2.04);
    lightLens.name = 'Arch_AnchorLight_Lens';
    archGrp.add(lightLens);

    const lightCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.020, 0.020, 0.008, 14),
      darkTrimMat
    );
    lightCap.position.set(0, 1.902, -2.04);
    lightCap.name = 'Arch_AnchorLight_Cap';
    archGrp.add(lightCap);
  }

  // ============================================================================
  // 7. FOLDED BLACK BIMINI CANOPY TOP (Sculpted zipped canvas boot + buckled straps)
  // ============================================================================
  const biminiGrp = registerPart(
    'Folded_Bimini_Top',
    'Kanopi Bimini Terlipat',
    new THREE.Vector3(0, 1.38, -0.35)
  );

  {
    const biminiCurve = [
      new THREE.Vector3(-0.73, 1.68, -1.91),
      new THREE.Vector3(-0.36, 1.74, -1.94),
      new THREE.Vector3(0.0, 1.76, -1.95),
      new THREE.Vector3(0.36, 1.74, -1.94),
      new THREE.Vector3(0.73, 1.68, -1.91),
    ];
    biminiGrp.add(
      makeCappedTube(biminiCurve, 0.068, 30, 16, biminiCanvasMat, 'Bimini_Canvas_Boot')
    );

    const foldCurve = [
      new THREE.Vector3(-0.71, 1.69, -1.78),
      new THREE.Vector3(-0.35, 1.75, -1.80),
      new THREE.Vector3(0.0, 1.77, -1.81),
      new THREE.Vector3(0.35, 1.75, -1.80),
      new THREE.Vector3(0.71, 1.69, -1.78),
    ];
    biminiGrp.add(
      makeCappedTube(foldCurve, 0.052, 24, 12, biminiCanvasMat, 'Bimini_Lower_Fold')
    );

    // Subtle canvas gather/fold wrinkle ribs along the rolled boot
    for (const wx of [-0.58, -0.34, -0.09, 0.09, 0.34, 0.58]) {
      const wrinkle = new THREE.Mesh(
        new THREE.TorusGeometry(0.069, 0.006, 6, 16),
        biminiCanvasMat
      );
      wrinkle.rotation.y = Math.PI / 2;
      wrinkle.position.set(wx, 1.752 - Math.abs(wx) * 0.085, -1.935);
      wrinkle.name = `Bimini_FoldRib_${wx > 0 ? 'R' : 'L'}_${Math.round(Math.abs(wx) * 100)}`;
      biminiGrp.add(wrinkle);
    }

    // 4 heavy-duty webbing straps + plastic quick-release buckles
    for (const sx of [-0.50, -0.17, 0.17, 0.50]) {
      const sy = 1.74 - Math.abs(sx) * 0.075;
      const strap = new THREE.Mesh(
        new THREE.TorusGeometry(0.075, 0.0085, 8, 18),
        darkTrimMat
      );
      strap.rotation.y = Math.PI / 2;
      strap.position.set(sx, sy, -1.93);
      strap.name = `Bimini_Strap_${sx > 0 ? 'R' : 'L'}_${Math.round(Math.abs(sx) * 100)}`;
      biminiGrp.add(strap);

      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.026, 0.018), stainlessMat);
      buckle.position.set(sx, sy - 0.068, -1.89);
      buckle.name = `Bimini_Buckle_${sx > 0 ? 'R' : 'L'}_${Math.round(Math.abs(sx) * 100)}`;
      biminiGrp.add(buckle);
    }
  }

  // ============================================================================
  // 8. BOW STAINLESS GRAB RAILS (Forward-raked rails + bolted oval flanges + T-joints)
  // ============================================================================
  const bowRailsGrp = registerPart(
    'Bow_Grab_Rails',
    'Rel Pengaman Haluan',
    new THREE.Vector3(0, 0.78, 0.52)
  );

  {
    const railR = 0.015;
    for (const sign of [-1, 1]) {
      const sideLabel = sign > 0 ? 'Starboard' : 'Port';
      const tStations = [0.60, 0.72, 0.84, 0.94];
      const railTopPts: THREE.Vector3[] = [];

      tStations.forEach((t, idx) => {
        const z = hullZ(t);
        const xs = hullHalfBeamSheer(t) * 0.84;
        const deckY = foredeckCrownY(t, 0.84);
        const hPost = idx === 0 ? 0.13 : idx === 3 ? 0.105 : 0.14;
        const zRake = idx === 3 ? 0.04 : 0.075;

        const basePt = new THREE.Vector3(sign * xs, deckY - 0.01, z);
        const topPt = new THREE.Vector3(sign * (xs * 0.95), deckY + hPost, z + zRake);
        railTopPts.push(topPt);

        bowRailsGrp.add(
          makeCappedTube(
            [basePt, topPt],
            railR * 0.88,
            8,
            10,
            stainlessMat,
            `BowRail_Stanchion_${sideLabel}_${idx}`
          )
        );

        // Oval bolted deck mounting baseplate
        const flange = new THREE.Mesh(
          new THREE.CylinderGeometry(0.026, 0.031, 0.012, 14),
          stainlessMat
        );
        flange.scale.set(0.85, 1, 1.35);
        flange.position.set(basePt.x, deckY + 0.002, basePt.z);
        flange.name = `BowRail_Flange_${sideLabel}_${idx}`;
        bowRailsGrp.add(flange);

        // Welded T-joint collar where stanchion meets top rail
        const teeCollar = new THREE.Mesh(
          new THREE.CylinderGeometry(railR * 1.24, railR * 1.24, 0.036, 12),
          stainlessMat
        );
        teeCollar.rotation.x = Math.PI / 2;
        teeCollar.position.copy(topPt);
        teeCollar.name = `BowRail_TeeJoint_${sideLabel}_${idx}`;
        bowRailsGrp.add(teeCollar);
      });

      bowRailsGrp.add(
        makeCappedTube(
          railTopPts,
          railR,
          30,
          12,
          stainlessMat,
          `BowRail_TopBar_${sideLabel}`
        )
      );
    }
  }

  // ============================================================================
  // 9. BOW HARDWARE (Stem bumper, tow eye, slotted anchor roller, orange shackle, cleats)
  // ============================================================================
  const bowHardwareGrp = registerPart(
    'Bow_Hardware',
    'Roller Jangkar & Cleat',
    new THREE.Vector3(0, 0.32, 0.95)
  );

  {
    const bumper = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.18, 10, 14), blackRubberMat);
    bumper.position.set(0, 0.88, 2.52);
    bumper.rotation.x = 0.52;
    bumper.name = 'Bow_Rubber_Bumper';
    bowHardwareGrp.add(bumper);

    // Stainless bow trailer/tow U-eye beneath stem bumper
    const bowEye = new THREE.Mesh(
      new THREE.TorusGeometry(0.032, 0.007, 8, 16),
      stainlessMat
    );
    bowEye.rotation.y = Math.PI / 2;
    bowEye.position.set(0, 0.72, 2.42);
    bowEye.name = 'Bow_Trailer_Tow_Eye';
    bowHardwareGrp.add(bowEye);

    // Powder-coated steel bow anchor roller channel
    const bracketBase = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.048, 0.36), darkTrimMat);
    bracketBase.position.set(0, 0.99, 2.58);
    bracketBase.rotation.x = 0.08;
    bracketBase.name = 'Bow_Anchor_Roller_Bracket';
    bracketBase.castShadow = true;
    bowHardwareGrp.add(bracketBase);

    for (const sign of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.088, 0.29), darkTrimMat);
      cheek.position.set(sign * 0.048, 1.005, 2.63);
      cheek.name = `Bow_Roller_Cheek_${sign > 0 ? 'R' : 'L'}`;
      bowHardwareGrp.add(cheek);
    }

    // Grooved Delrin roller wheel + stainless axle bolt
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.074, 18), blackRubberMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(0, 0.995, 2.71);
    wheel.name = 'Bow_Anchor_Wheel';
    bowHardwareGrp.add(wheel);

    const axlePin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.125, 12),
      stainlessMat
    );
    axlePin.rotation.z = Math.PI / 2;
    axlePin.position.set(0, 0.995, 2.71);
    axlePin.name = 'Bow_Anchor_Axle_Bolt';
    bowHardwareGrp.add(axlePin);

    // Retaining bail pin across top of roller cheeks
    const bailPin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.006, 0.118, 10),
      stainlessMat
    );
    bailPin.rotation.z = Math.PI / 2;
    bailPin.position.set(0, 1.038, 2.72);
    bailPin.name = 'Bow_Anchor_Bail_Pin';
    bowHardwareGrp.add(bailPin);

    // Iconic orange-copper bow shackle & threaded pin visible at bow tip in photo
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.010, 10, 22), orangeShackleMat);
    shackle.position.set(0, 1.048, 2.65);
    shackle.rotation.x = Math.PI * 0.38;
    shackle.name = 'Bow_Orange_Shackle';
    bowHardwareGrp.add(shackle);

    const shacklePin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.095, 10),
      stainlessMat
    );
    shacklePin.rotation.z = Math.PI / 2;
    shacklePin.position.set(0, 1.022, 2.63);
    shacklePin.name = 'Bow_Shackle_Pin';
    bowHardwareGrp.add(shacklePin);

    // 4 Detailed 4-bolt open-base marine mooring cleats (2 bow quarters + 2 stern quarters)
    const addCleat = (x: number, y: number, z: number, rotY: number, cname: string) => {
      const cleat = new THREE.Group();
      cleat.name = cname;
      cleat.position.set(x, y, z);
      cleat.rotation.y = rotY;

      const base = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.012, 0.105), stainlessMat);
      base.position.set(0, 0.006, 0);
      cleat.add(base);

      for (const lz of [-0.025, 0.025]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.028, 10), stainlessMat);
        leg.position.set(0, 0.022, lz);
        cleat.add(leg);
      }

      const horn = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.15, 8, 12), stainlessMat);
      horn.rotation.x = Math.PI / 2;
      horn.position.set(0, 0.038, 0);
      cleat.add(horn);

      bowHardwareGrp.add(cleat);
    };

    addCleat(0, foredeckCrownY(0.91, 0) + 0.008, hullZ(0.91), 0, 'Mooring_Cleat_Bow');
    addCleat(0.68, 0.90, -2.18, 0, 'Mooring_Cleat_Stern_Starboard');
    addCleat(-0.68, 0.90, -2.18, 0, 'Mooring_Cleat_Stern_Port');
  }

  // ============================================================================
  // 10. HELM CONSOLE, 3D GAUGES, THROTTLE BOX & 3-SPOKE SPORT STEERING WHEEL
  // ============================================================================
  const helmGrp = registerPart(
    'Helm_Console_And_Steering',
    'Konsol Kemudi & Setir',
    new THREE.Vector3(0, 0.45, 0.15)
  );

  {
    const dashBody = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.30, 0.36), cockpitTubMat);
    dashBody.position.set(0, 0.73, 0.28);
    dashBody.name = 'Helm_Dashboard_Body';
    dashBody.castShadow = true;
    dashBody.receiveShadow = true;
    helmGrp.add(dashBody);

    const cowlHood = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.065, 0.36), darkTrimMat);
    cowlHood.position.set(0, 0.885, 0.29);
    cowlHood.rotation.x = 0.08;
    cowlHood.name = 'Helm_Glare_Hood';
    helmGrp.add(cowlHood);

    // Right-side (Starboard, -X when facing +Z) helm gauge panel + physical 3D protruding chrome gauge bezels
    const gaugePanelGrp = new THREE.Group();
    gaugePanelGrp.position.set(-0.32, 0.76, 0.105);
    gaugePanelGrp.rotation.x = -0.18;
    gaugePanelGrp.name = 'Helm_Instrument_Binnacle';

    const gaugePanel = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.21, 0.03), dashboardMat);
    gaugePanel.name = 'Helm_Gauge_Plate';
    gaugePanelGrp.add(gaugePanel);

    // 3 Physical 3D Chrome Gauge Bezels matching the canvas dial positions
    const bezelSpecs: [number, number, string][] = [
      [-0.16, 0.048, 'Tachometer_Bezel'],
      [-0.025, 0.048, 'Speedometer_Bezel'],
      [0.10, 0.035, 'FuelTrim_Bezel'],
    ];
    bezelSpecs.forEach(([bx, br, bname]) => {
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(br, 0.006, 10, 24), stainlessMat);
      bezel.position.set(bx, 0, -0.017);
      bezel.name = bname;
      gaugePanelGrp.add(bezel);
    });

    // 4 Physical 3D toggle rocker switches & ignition key cylinder below gauges
    for (let sw = 0; sw < 4; sw++) {
      const rocker = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.028, 0.012), darkTrimMat);
      rocker.position.set(0.165 + sw * 0.024, -0.068, -0.018);
      rocker.rotation.x = sw % 2 === 0 ? 0.2 : -0.15;
      rocker.name = `Helm_Rocker_Switch_${sw + 1}`;
      gaugePanelGrp.add(rocker);
    }

    const ignitionBezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.015, 0.016, 14),
      stainlessMat
    );
    ignitionBezel.rotation.x = Math.PI / 2;
    ignitionBezel.position.set(-0.23, -0.065, -0.018);
    ignitionBezel.name = 'Helm_Ignition_Switch';
    gaugePanelGrp.add(ignitionBezel);

    // Red safety kill-switch lanyard clip next to ignition
    const killClip = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.022, 0.018), redAccentMat);
    killClip.position.set(-0.185, -0.065, -0.020);
    killClip.name = 'Helm_KillSwitch_Clip';
    gaugePanelGrp.add(killClip);

    helmGrp.add(gaugePanelGrp);

    // Left-side (Port, +X when facing +Z) co-pilot glovebox, marine stereo head unit & stainless grab bar
    const glovebox = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.03), darkTrimMat);
    glovebox.position.set(0.34, 0.75, 0.105);
    glovebox.rotation.x = -0.18;
    glovebox.name = 'Copilot_Glovebox';
    helmGrp.add(glovebox);

    const gloveLatch = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.020, 0.014), stainlessMat);
    gloveLatch.position.set(0.34, 0.78, 0.088);
    gloveLatch.name = 'Copilot_Glovebox_Latch';
    helmGrp.add(gloveLatch);

    const grabPts = [
      new THREE.Vector3(0.56, 0.83, 0.10),
      new THREE.Vector3(0.52, 0.83, 0.02),
      new THREE.Vector3(0.16, 0.83, 0.02),
      new THREE.Vector3(0.12, 0.83, 0.10),
    ];
    helmGrp.add(makeCappedTube(grabPts, 0.012, 16, 10, stainlessMat, 'Copilot_Grab_Handle'));

    // Yamaha 703-style side-mount throttle/shift control box & ergonomic lever on right gunwale (-X)
    const throttleBox = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.17, 0.26), darkTrimMat);
    throttleBox.position.set(-0.71, 0.67, -0.08);
    throttleBox.name = 'Throttle_Control_Box';
    helmGrp.add(throttleBox);

    const throttlePivot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.034, 0.034, 0.026, 16),
      stainlessMat
    );
    throttlePivot.rotation.z = Math.PI / 2;
    throttlePivot.position.set(-0.665, 0.68, -0.08);
    throttlePivot.name = 'Throttle_Pivot_Boss';
    helmGrp.add(throttlePivot);

    const throttleArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.014, 0.24, 12),
      stainlessMat
    );
    throttleArm.position.set(-0.648, 0.785, -0.05);
    throttleArm.rotation.x = 0.28;
    throttleArm.name = 'Throttle_Lever_Arm';
    helmGrp.add(throttleArm);

    const throttleGrip = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.022, 0.082, 8, 14),
      blackRubberMat
    );
    throttleGrip.rotation.z = Math.PI / 2;
    throttleGrip.position.set(-0.612, 0.895, -0.02);
    throttleGrip.name = 'Throttle_Grip';
    helmGrp.add(throttleGrip);

    const trimRocker = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.020, 0.014), redAccentMat);
    trimRocker.position.set(-0.568, 0.898, -0.02);
    trimRocker.name = 'Throttle_Trim_Button';
    helmGrp.add(trimRocker);

    // Steering Column & Detailed 3-Spoke Sport Wheel on right side (-X when facing +Z)
    const wheelGroup = new THREE.Group();
    wheelGroup.name = 'Sport_Steering_Wheel_Assembly';
    wheelGroup.position.set(-0.32, 0.74, -0.05);
    wheelGroup.rotation.x = -0.34;

    const columnBoot = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.072, 0.18, 18), darkTrimMat);
    columnBoot.rotation.x = Math.PI / 2;
    columnBoot.position.set(0, 0, 0.09);
    columnBoot.name = 'Steering_Column_Bellows';
    wheelGroup.add(columnBoot);

    const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.021, 16, 40), blackRubberMat);
    wheelRim.name = 'Steering_Wheel_Rim';
    wheelRim.castShadow = true;
    wheelGroup.add(wheelRim);

    const hubOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.038, 22), darkTrimMat);
    hubOuter.rotation.x = Math.PI / 2;
    hubOuter.position.set(0, 0, -0.01);
    hubOuter.name = 'Steering_Hub_Outer';
    wheelGroup.add(hubOuter);

    const hubTeal = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.044, 22), tealHubMat);
    hubTeal.rotation.x = Math.PI / 2;
    hubTeal.position.set(0, 0, -0.013);
    hubTeal.name = 'Steering_Hub_Teal_Cap';
    wheelGroup.add(hubTeal);

    // 6 Stainless hex bolts circling the cyan-teal center hub cap
    for (let hb = 0; hb < 6; hb++) {
      const a = (hb / 6) * Math.PI * 2;
      const hBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.008, 6), stainlessMat);
      hBolt.rotation.x = Math.PI / 2;
      hBolt.position.set(Math.cos(a) * 0.037, Math.sin(a) * 0.037, -0.031);
      hBolt.name = `Steering_Hub_Bolt_${hb + 1}`;
      wheelGroup.add(hBolt);
    }

    // 3 Sculpted sport spokes with chrome trim accents
    const spokeAngles = [Math.PI * 0.08, Math.PI * 0.92, -Math.PI * 0.5];
    spokeAngles.forEach((ang, idx) => {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.027, 0.014), darkTrimMat);
      spoke.position.set(Math.cos(ang) * 0.092, Math.sin(ang) * 0.092, 0);
      spoke.rotation.z = ang;
      spoke.name = `Steering_Spoke_${idx + 1}`;
      wheelGroup.add(spoke);

      const spokeInlay = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.009, 0.017), stainlessMat);
      spokeInlay.position.set(Math.cos(ang) * 0.095, Math.sin(ang) * 0.095, -0.002);
      spokeInlay.rotation.z = ang;
      spokeInlay.name = `Steering_Spoke_Trim_${idx + 1}`;
      wheelGroup.add(spokeInlay);
    });

    helmGrp.add(wheelGroup);
  }

  // ============================================================================
  // 11. COCKPIT SPORT SEATS (100% Empty — Pleated Twin Front Buckets + Rear Bench)
  // ============================================================================
  const seatsGrp = registerPart(
    'Cockpit_Sport_Seats',
    'Jok Sport (Tanpa Penumpang)',
    new THREE.Vector3(0, 0.62, -0.10)
  );

  {
    const helmSeat = buildSportBucketSeat(
      whiteVinylMat,
      blueVinylMat,
      darkTrimMat,
      stainlessMat,
      'Helm_Bucket_Seat'
    );
    helmSeat.position.set(-0.35, 0.30, -0.58);
    seatsGrp.add(helmSeat);

    const copilotSeat = buildSportBucketSeat(
      whiteVinylMat,
      blueVinylMat,
      darkTrimMat,
      stainlessMat,
      'Copilot_Bucket_Seat'
    );
    copilotSeat.position.set(0.35, 0.30, -0.58);
    seatsGrp.add(copilotSeat);

    // Wide aft bolstered white & cobalt-blue pleated sport bench seat
    const benchGrp = new THREE.Group();
    benchGrp.name = 'Rear_Sport_Bench_Seat';
    benchGrp.position.set(0, 0.30, -1.52);

    const benchBase = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.25, 0.52), cockpitTubMat);
    benchBase.position.set(0, 0.125, 0);
    benchBase.name = 'Rear_Bench_Riser';
    benchBase.castShadow = true;
    benchBase.receiveShadow = true;
    benchGrp.add(benchBase);

    // Recessed under-bench storage vent louvers
    const storageHatch = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.025), darkTrimMat);
    storageHatch.position.set(0, 0.12, 0.255);
    storageHatch.name = 'Rear_Bench_Storage_Access';
    benchGrp.add(storageHatch);

    const benchCushion = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.11, 0.56), whiteVinylMat);
    benchCushion.position.set(0, 0.30, 0.02);
    benchCushion.name = 'Rear_Bench_SeatPan';
    benchCushion.castShadow = true;
    benchGrp.add(benchCushion);

    const benchFrontRoll = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.056, 1.42, 16),
      whiteVinylMat
    );
    benchFrontRoll.rotation.z = Math.PI / 2;
    benchFrontRoll.position.set(0, 0.30, 0.295);
    benchFrontRoll.name = 'Rear_Bench_ThighRoll';
    benchGrp.add(benchFrontRoll);

    // 3 Pleated cobalt-blue seating bays on bench cushion
    for (const bx of [-0.42, 0, 0.42]) {
      for (let r = 0; r < 3; r++) {
        const pleat = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.26, 6, 10), blueVinylMat);
        pleat.rotation.z = Math.PI / 2;
        pleat.position.set(bx, 0.352, -0.09 + r * 0.11);
        pleat.name = `Rear_Bench_SeatPleat_${bx === 0 ? 'C' : bx > 0 ? 'R' : 'L'}_${r + 1}`;
        benchGrp.add(pleat);
      }
    }

    // Reclined Rear Backrest with pleated panels & sculpted bolster wings
    const backBench = new THREE.Group();
    backBench.position.set(0, 0.34, -0.24);
    backBench.rotation.x = -0.18;

    const backMain = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.55, 0.11), whiteVinylMat);
    backMain.position.set(0, 0.275, 0);
    backMain.name = 'Rear_Bench_Backrest';
    backMain.castShadow = true;
    backBench.add(backMain);

    for (const bx of [-0.42, 0, 0.42]) {
      for (let r = 0; r < 4; r++) {
        const bPleat = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.25, 6, 10), blueVinylMat);
        bPleat.rotation.z = Math.PI / 2;
        bPleat.position.set(bx, 0.11 + r * 0.105, 0.054);
        bPleat.name = `Rear_Bench_BackPleat_${bx === 0 ? 'C' : bx > 0 ? 'R' : 'L'}_${r + 1}`;
        backBench.add(bPleat);
      }
    }

    for (const side of [-1, 1]) {
      const bolster = new THREE.Mesh(new THREE.CapsuleGeometry(0.076, 0.44, 8, 14), whiteVinylMat);
      bolster.position.set(side * 0.67, 0.285, 0.052);
      bolster.name = `Rear_Bench_SideBolster_${side > 0 ? 'R' : 'L'}`;
      backBench.add(bolster);
    }

    benchGrp.add(backBench);
    seatsGrp.add(benchGrp);
  }

  // ============================================================================
  // 12. PHOTO-MATCHED YAMAHA E40JMH / 40 ENDURO OUTBOARD MOTOR
  //     (Boxy-tapered slate-gray cowling with [Tuning Forks] YAMAHA + gold/red
  //      Enduro stripe + rear "40", sculpted tapered bottom pan, long tiller
  //      steering handle with ribbed throttle grip, perforated trim-pin transom
  //      bracket, vertical drive leg, cavitation plate, swept skeg & pearl-white
  //      3-blade aluminum propeller)
  // ============================================================================
  const outboardGrp = registerPart(
    'Yamaha_Outboard_Motor',
    'Mesin Tempel Yamaha',
    new THREE.Vector3(0, 0.10, -0.82)
  );

  {
    const engine = new THREE.Group();
    engine.name = 'Yamaha_40_Enduro_Assembly';
    engine.position.set(0, 0.80, Z_STERN - 0.22);
    engine.rotation.x = 0.04;

    // ------------------------------------------------------------------------
    // A. Signature Boxy-Tapered Yamaha E40JMH Top Cowling (flat-crowned trapezoid)
    //    Side profile: steeper front face (+Z), gently sloped rear face (-Z),
    //    crisp chamfered corners & explicit face-normal UV zones
    // ------------------------------------------------------------------------
    const cowlProfile = new THREE.Shape();
    // Shape X maps to local -Z after rotateY(+PI/2); wait: rotateY(PI/2) maps (x,y,z) -> (z,y,-x)
    // So Shape +X -> local -Z (rear), Shape -X -> local +Z (front)
    cowlProfile.moveTo(-0.27, 0.0);    // front-bottom (+Z)
    cowlProfile.lineTo(0.28, 0.0);     // rear-bottom (-Z)
    cowlProfile.lineTo(0.24, 0.33);    // rear-top (-Z, slight inward taper matching photo)
    cowlProfile.quadraticCurveTo(0.23, 0.365, 0.18, 0.368);
    cowlProfile.lineTo(-0.20, 0.368);  // crisp flat-crowned top deck
    cowlProfile.quadraticCurveTo(-0.245, 0.365, -0.25, 0.325);
    cowlProfile.closePath();

    const rawCowlGeo = new THREE.ExtrudeGeometry(cowlProfile, {
      depth: 0.30,
      bevelEnabled: true,
      bevelThickness: 0.036,
      bevelSize: 0.022,
      bevelSegments: 4,
    });
    rawCowlGeo.center();
    rawCowlGeo.rotateY(Math.PI / 2);

    // Taper top slightly narrower along X (authentic Yamaha E40JMH boxy-trapezoidal crown)
    const rawPos = rawCowlGeo.attributes.position;
    for (let i = 0; i < rawPos.count; i++) {
      const px = rawPos.getX(i);
      const py = rawPos.getY(i);
      const hFrac = THREE.MathUtils.clamp((py + 0.20) / 0.40, 0, 1);
      const widthScale = 1 - 0.14 * hFrac;
      rawPos.setX(i, px * widthScale);
    }
    rawCowlGeo.computeVertexNormals();

    // Split to non-indexed triangles for crisp per-face UV mapping (Port / Starboard / Rear "40" / Top)
    const cowlGeo = rawCowlGeo.toNonIndexed();
    rawCowlGeo.dispose();
    cowlGeo.computeVertexNormals();

    const cPos = cowlGeo.attributes.position;
    const cNorm = cowlGeo.attributes.normal;
    const cUv = cowlGeo.attributes.uv;
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const nAvg = new THREE.Vector3();

    for (let i = 0; i < cPos.count; i += 3) {
      vA.fromBufferAttribute(cNorm, i);
      vB.fromBufferAttribute(cNorm, i + 1);
      vC.fromBufferAttribute(cNorm, i + 2);
      nAvg.copy(vA).add(vB).add(vC).normalize();

      const isFlank = Math.abs(nAvg.x) >= Math.abs(nAvg.z) * 0.9 && Math.abs(nAvg.x) >= Math.abs(nAvg.y);
      const isRear = !isFlank && nAvg.z < -0.45 && Math.abs(nAvg.z) >= Math.abs(nAvg.y);

      for (let k = 0; k < 3; k++) {
        const idx = i + k;
        const px = cPos.getX(idx);
        const py = cPos.getY(idx);
        const pz = cPos.getZ(idx);

        const yNorm = THREE.MathUtils.clamp((py + 0.19) / 0.38, 0.02, 0.98);
        const zNorm = THREE.MathUtils.clamp((pz + 0.30) / 0.60, 0.02, 0.98); // 0 = rear (-Z), 1 = front (+Z)

        if (isFlank) {
          if (nAvg.x < 0) {
            // Port (-X): viewed from outside (-X -> +X), rear (-Z) is LEFT (u=0.015) and front (+Z) is RIGHT (u=0.735) -> Zone A
            const u = zNorm * 0.72 + 0.015;
            const v = 0.51 + yNorm * 0.47;
            cUv.setXY(idx, u, v);
          } else {
            // Starboard (+X): viewed from outside (+X -> -X), front (+Z) is LEFT (u=0.015) and rear (-Z) is RIGHT (u=0.735) -> Zone B
            const u = (1 - zNorm) * 0.72 + 0.015;
            const v = 0.015 + yNorm * 0.47;
            cUv.setXY(idx, u, v);
          }
        } else if (isRear) {
          // Rear (-Z) face: viewed from behind (-Z -> +Z), +X is LEFT (u=0.76) and -X is RIGHT (u=0.98) -> Zone C Top
          const xNorm = THREE.MathUtils.clamp((px + 0.18) / 0.36, 0.02, 0.98);
          cUv.setXY(idx, 0.76 + (1 - xNorm) * 0.22, 0.51 + yNorm * 0.47);
        } else {
          // Top cap & Front (+Z) face: Zone C Bottom (clean Yamaha metallic slate-gray)
          const xNorm = THREE.MathUtils.clamp((px + 0.18) / 0.36, 0.05, 0.95);
          cUv.setXY(idx, 0.77 + xNorm * 0.20, 0.05 + zNorm * 0.40);
        }
      }
    }
    cUv.needsUpdate = true;

    const cowling = new THREE.Mesh(cowlGeo, outboardCowlMat);
    cowling.position.set(0, 0.31, -0.04);
    cowling.name = 'Yamaha_Top_Cowling';
    cowling.castShadow = true;
    cowling.receiveShadow = true;
    engine.add(cowling);

    // Physical recessed rear tilt-grip / air-intake bezel at top rear of cowling
    const rearIntakeRecess = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.082, 0.045),
      darkTrimMat
    );
    rearIntakeRecess.position.set(0, 0.425, -0.295);
    rearIntakeRecess.rotation.x = 0.10;
    rearIntakeRecess.name = 'Yamaha_Rear_IntakePocket';
    engine.add(rearIntakeRecess);

    // Signature prominent thick black rubber cowling seam gasket ring
    const gasketGeo = new THREE.BoxGeometry(0.385, 0.024, 0.615);
    const cowlGasket = new THREE.Mesh(gasketGeo, blackRubberMat);
    cowlGasket.position.set(0, 0.118, -0.04);
    cowlGasket.name = 'Outboard_Cowl_RubberSeam';
    engine.add(cowlGasket);

    // Rear cowling lock latch lever & side apron bumper pad
    const cowlLatch = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.030, 0.032), darkTrimMat);
    cowlLatch.position.set(0, 0.085, -0.345);
    cowlLatch.name = 'Yamaha_Cowl_RearLatch';
    engine.add(cowlLatch);

    // ------------------------------------------------------------------------
    // B. Sculpted Tapered Metallic Blue-Gray Bottom Cowling Pan ("Apron")
    //    Wide under the rubber gasket, tapering sharply inward into the midsection leg
    // ------------------------------------------------------------------------
    const panRows: THREE.Vector3[][] = [];
    const panUvs: THREE.Vector2[][] = [];
    const panRingSpecs: [number, number, number, number][] = [
      // [y, halfWidthX, zFront, zRear]
      [0.112, 0.184, 0.262, -0.342],
      [0.068, 0.180, 0.255, -0.335],
      [0.015, 0.155, 0.210, -0.275],
      [-0.065, 0.095, 0.105, -0.175],
    ];
    const nPanTheta = 24;
    panRingSpecs.forEach(([ry, hw, zF, zR], rIdx) => {
      const zCenter = (zF + zR) * 0.5;
      const hz = (zF - zR) * 0.5;
      const row: THREE.Vector3[] = [];
      const uvRow: THREE.Vector2[] = [];
      for (let j = 0; j <= nPanTheta; j++) {
        const a = (j / nPanTheta) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        // Superellipse rounded-box cross-section matching the photo's crisp Yamaha apron
        const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.72) * hw;
        const sz = zCenter + Math.sign(sa) * Math.pow(Math.abs(sa), 0.72) * hz;
        row.push(new THREE.Vector3(sx, ry, sz));
        uvRow.push(new THREE.Vector2(j / nPanTheta, rIdx / (panRingSpecs.length - 1)));
      }
      panRows.push(row);
      panUvs.push(uvRow);
    });
    const lowerPanGeo = buildLoftedGrid(panRows, panUvs, true);
    const lowerPan = new THREE.Mesh(lowerPanGeo, outboardMetalMat);
    lowerPan.name = 'Outboard_Tapered_LowerPan';
    lowerPan.castShadow = true;
    lowerPan.receiveShadow = true;
    engine.add(lowerPan);

    // ------------------------------------------------------------------------
    // C. Long Yamaha Tiller Steering Handle + Ribbed Black Rubber Twist-Grip Throttle
    //    Extending cleanly forward (+Z) from port-front of lower pan into splashwell
    // ------------------------------------------------------------------------
    const tillerGrp = new THREE.Group();
    tillerGrp.name = 'Yamaha_Tiller_Handle_Assembly';
    tillerGrp.position.set(-0.075, 0.025, 0.17);
    tillerGrp.rotation.x = -0.17; // subtle upward tilt matching the reference photo
    tillerGrp.rotation.y = -0.06;

    const tillerPivot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.036, 0.065, 14),
      darkTrimMat
    );
    tillerPivot.rotation.z = Math.PI / 2;
    tillerPivot.name = 'Tiller_Pivot_Bracket';
    tillerGrp.add(tillerPivot);

    // Tapered cast-alloy tiller arm
    const tillerArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.017, 0.025, 0.29, 14),
      outboardMetalMat
    );
    tillerArm.rotation.x = Math.PI / 2;
    tillerArm.scale.set(0.82, 1, 1.15);
    tillerArm.position.set(0, 0.004, 0.155);
    tillerArm.name = 'Tiller_Main_Arm';
    tillerArm.castShadow = true;
    tillerGrp.add(tillerArm);

    // Throttle friction collar & stop switch ring
    const gripCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.021, 0.020, 0.026, 14),
      darkTrimMat
    );
    gripCollar.rotation.x = Math.PI / 2;
    gripCollar.position.set(0, 0.004, 0.305);
    gripCollar.name = 'Tiller_Throttle_Collar';
    tillerGrp.add(gripCollar);

    // Ribbed black rubber twist-grip throttle handle
    const twistGrip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.019, 0.020, 0.135, 16),
      blackRubberMat
    );
    twistGrip.rotation.x = Math.PI / 2;
    twistGrip.position.set(0, 0.004, 0.382);
    twistGrip.name = 'Tiller_TwistGrip_Throttle';
    tillerGrp.add(twistGrip);

    for (let r = 0; r < 5; r++) {
      const rib = new THREE.Mesh(
        new THREE.TorusGeometry(0.0195, 0.0022, 6, 14),
        darkTrimMat
      );
      rib.position.set(0, 0.004, 0.332 + r * 0.024);
      rib.name = `Tiller_GripRib_${r + 1}`;
      tillerGrp.add(rib);
    }

    const stopBtn = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.012, 10),
      redAccentMat
    );
    stopBtn.rotation.x = Math.PI / 2;
    stopBtn.position.set(0, 0.004, 0.452);
    stopBtn.name = 'Tiller_EngineStop_Button';
    tillerGrp.add(stopBtn);

    engine.add(tillerGrp);

    // ------------------------------------------------------------------------
    // D. Detailed Cast-Aluminum Transom Clamp Bracket, Perforated Trim-Pin Arc,
    //    Twin Thumbscrew Clamps & Swivel Mounting Assembly
    // ------------------------------------------------------------------------
    const clampGrp = new THREE.Group();
    clampGrp.name = 'Yamaha_Transom_Clamp_Assembly';

    // Twin vertical clamp side plates gripping the transom
    for (const side of [-1, 1]) {
      const cheekShape = new THREE.Shape();
      cheekShape.moveTo(0, 0);
      cheekShape.lineTo(0.16, 0);
      cheekShape.lineTo(0.16, -0.08);
      cheekShape.lineTo(0.09, -0.26);
      cheekShape.lineTo(0.02, -0.24);
      cheekShape.lineTo(0.01, -0.09);
      cheekShape.lineTo(-0.02, -0.05);
      cheekShape.closePath();

      const cheekGeo = new THREE.ExtrudeGeometry(cheekShape, {
        depth: 0.024,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.003,
        bevelSegments: 2,
      });
      cheekGeo.center();
      cheekGeo.rotateY(Math.PI / 2);

      const cheek = new THREE.Mesh(cheekGeo, outboardMetalMat);
      cheek.position.set(side * 0.072, -0.15, 0.145);
      cheek.name = `Outboard_ClampCheek_${side > 0 ? 'R' : 'L'}`;
      clampGrp.add(cheek);

      // Forward-facing transom thumbscrew clamp bolt + T-handle paddle (visible in photo!)
      const clampScrew = new THREE.Mesh(
        new THREE.CylinderGeometry(0.010, 0.010, 0.095, 10),
        stainlessMat
      );
      clampScrew.rotation.x = Math.PI / 2;
      clampScrew.position.set(side * 0.072, -0.085, 0.225);
      clampScrew.name = `Outboard_ClampScrew_${side > 0 ? 'R' : 'L'}`;
      clampGrp.add(clampScrew);

      const tHandle = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.068, 0.016), darkTrimMat);
      tHandle.position.set(side * 0.072, -0.105, 0.270);
      tHandle.name = `Outboard_ClampHandle_${side > 0 ? 'R' : 'L'}`;
      clampGrp.add(tHandle);
    }

    // Swivel steering column shaft between clamp cheeks & midsection leg
    const swivelCol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.034, 0.25, 16),
      darkTrimMat
    );
    swivelCol.position.set(0, -0.15, 0.085);
    swivelCol.name = 'Outboard_Swivel_Column';
    clampGrp.add(swivelCol);

    // Signature stainless trim-pin rod locking through the perforated clamp quadrant
    const trimPin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, 0.19, 10),
      stainlessMat
    );
    trimPin.rotation.z = Math.PI / 2;
    trimPin.position.set(0, -0.235, 0.145);
    trimPin.name = 'Outboard_ManualTrim_Pin';
    clampGrp.add(trimPin);

    // Side-mounted lower rubber mount damper housing protruding cleanly mid-leg (visible in photo)
    const lowerMountBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.145, 0.078, 0.105),
      outboardMetalMat
    );
    lowerMountBlock.position.set(0, -0.295, 0.035);
    lowerMountBlock.name = 'Outboard_LowerMount_Damper';
    clampGrp.add(lowerMountBlock);

    const mountCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.155, 0.056, 0.055),
      darkTrimMat
    );
    mountCap.position.set(0, -0.295, 0.048);
    mountCap.name = 'Outboard_LowerMount_Cap';
    clampGrp.add(mountCap);

    // Corrugated black rigging cable & steering link rod connecting into transom splashwell
    const riggingPts = [
      new THREE.Vector3(0.10, 0.03, 0.14),
      new THREE.Vector3(0.21, 0.05, 0.25),
      new THREE.Vector3(0.24, -0.05, 0.34),
    ];
    clampGrp.add(
      makeCappedTube(riggingPts, 0.019, 16, 10, blackRubberMat, 'Outboard_Rigging_Hose')
    );

    const steeringRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.009, 0.009, 0.32, 12),
      stainlessMat
    );
    steeringRod.rotation.z = Math.PI / 2;
    steeringRod.position.set(0.06, -0.02, 0.19);
    steeringRod.name = 'Outboard_Steering_LinkRod';
    clampGrp.add(steeringRod);

    engine.add(clampGrp);

    // ------------------------------------------------------------------------
    // E. Sleek Tapered Midsection Drive-Shaft Housing + Swept Cavitation Plate
    //    + Lower Gearcase + Slotted Water Intakes + Crisp Swept Skeg
    // ------------------------------------------------------------------------
    const midLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.064, 0.44, 20),
      outboardMetalMat
    );
    midLeg.scale.set(0.76, 1, 1.56);
    midLeg.position.set(0, -0.25, -0.03);
    midLeg.name = 'Outboard_Midsection_Leg';
    midLeg.castShadow = true;
    engine.add(midLeg);

    // Subtle molded rear exhaust ridge along midsection trailing edge
    const rearSpine = new THREE.Mesh(
      new THREE.BoxGeometry(0.046, 0.40, 0.045),
      outboardMetalMat
    );
    rearSpine.position.set(0, -0.25, -0.125);
    rearSpine.name = 'Outboard_Midsection_RearSpine';
    engine.add(rearSpine);

    // Sharp swept-back horizontal anti-ventilation cavitation plate
    const cavShape = new THREE.Shape();
    cavShape.moveTo(0, 0.13);
    cavShape.lineTo(0.115, 0.04);
    cavShape.lineTo(0.138, -0.18);
    cavShape.lineTo(0.095, -0.24);
    cavShape.lineTo(-0.095, -0.24);
    cavShape.lineTo(-0.138, -0.18);
    cavShape.lineTo(-0.115, 0.04);
    cavShape.closePath();
    const cavGeo = new THREE.ExtrudeGeometry(cavShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
    });
    cavGeo.rotateX(Math.PI / 2);
    const cavPlate = new THREE.Mesh(cavGeo, outboardMetalMat);
    cavPlate.position.set(0, -0.455, -0.02);
    cavPlate.name = 'Outboard_Cavitation_Plate';
    cavPlate.castShadow = true;
    engine.add(cavPlate);

    // Slanted zinc sacrificial trim-tab fin angled downward under rear edge of cavitation plate
    const trimFinShape = new THREE.Shape();
    trimFinShape.moveTo(0, 0);
    trimFinShape.lineTo(0.045, 0);
    trimFinShape.lineTo(0.068, -0.058);
    trimFinShape.lineTo(0.036, -0.062);
    trimFinShape.closePath();
    const trimFinGeo = new THREE.ExtrudeGeometry(trimFinShape, {
      depth: 0.012,
      bevelEnabled: false,
    });
    trimFinGeo.center();
    trimFinGeo.rotateY(Math.PI / 2);
    const trimAnode = new THREE.Mesh(trimFinGeo, outboardMetalMat);
    trimAnode.position.set(0, -0.495, -0.205);
    trimAnode.name = 'Outboard_TrimTab_Fin';
    engine.add(trimAnode);

    // Vertical lower gearcase strut with slatted water-intake vents on both flanks
    const lowerStrut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.058, 0.050, 0.14, 16),
      outboardMetalMat
    );
    lowerStrut.scale.set(0.74, 1, 1.65);
    lowerStrut.position.set(0, -0.525, -0.025);
    lowerStrut.name = 'Outboard_Lower_GearcaseStrut';
    engine.add(lowerStrut);

    for (const sign of [-1, 1]) {
      for (let s = 0; s < 4; s++) {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.009, 0.032), darkTrimMat);
        vent.position.set(sign * 0.043, -0.495 - s * 0.015, -0.015);
        vent.name = `Outboard_WaterIntakeSlot_${sign > 0 ? 'R' : 'L'}_${s + 1}`;
        engine.add(vent);
      }
    }

    // Hydrodynamic torpedo gearcase bullet
    const gearcase = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.053, 0.24, 10, 18),
      outboardMetalMat
    );
    gearcase.rotation.x = Math.PI / 2;
    gearcase.position.set(0, -0.585, -0.035);
    gearcase.name = 'Outboard_Gearcase_Torpedo';
    engine.add(gearcase);

    // Photo-matched sharp swept-back trapezoidal skeg fin (stays cleanly above Y=0 studio floor)
    const skegShape = new THREE.Shape();
    // Shape +X -> local -Z (rear), Shape -X -> local +Z (front)
    skegShape.moveTo(-0.085, 0.0);    // front-top
    skegShape.lineTo(0.070, 0.0);     // rear-top
    skegShape.lineTo(0.075, -0.155);  // straight vertical trailing edge
    skegShape.lineTo(0.028, -0.155);  // crisp flat bottom tip
    skegShape.closePath();            // sharp swept-back leading edge
    const skegGeo = new THREE.ExtrudeGeometry(skegShape, {
      depth: 0.013,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 2,
    });
    skegGeo.center();
    skegGeo.rotateY(Math.PI / 2);
    const skeg = new THREE.Mesh(skegGeo, outboardMetalMat);
    skeg.position.set(0, -0.682, -0.028);
    skeg.name = 'Outboard_Skeg_Fin';
    engine.add(skeg);

    // ------------------------------------------------------------------------
    // F. Signature PEARL-WHITE Yamaha 40 Enduro 3-Blade Aluminum Propeller
    //    with flared white thru-hub exhaust barrel & dark recessed lock nut
    // ------------------------------------------------------------------------
    const propGrp = new THREE.Group();
    propGrp.name = 'Outboard_Propeller_3Blade';
    propGrp.position.set(0, -0.585, -0.185);

    const propHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.052, 0.115, 22),
      whitePropMat
    );
    propHub.rotation.x = Math.PI / 2;
    propHub.name = 'Propeller_White_Hub';
    propGrp.add(propHub);

    // Flared white exhaust outlet rim + dark recessed exhaust bore
    const propFlare = new THREE.Mesh(
      new THREE.TorusGeometry(0.044, 0.006, 10, 22),
      whitePropMat
    );
    propFlare.position.set(0, 0, -0.056);
    propFlare.name = 'Propeller_Exhaust_Flare';
    propGrp.add(propFlare);

    const exhaustBore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.020, 18),
      darkTrimMat
    );
    exhaustBore.rotation.x = Math.PI / 2;
    exhaustBore.position.set(0, 0, -0.052);
    exhaustBore.name = 'Propeller_Exhaust_Bore';
    propGrp.add(exhaustBore);

    const propNut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.018, 0.032, 6),
      brassMat
    );
    propNut.rotation.x = Math.PI / 2;
    propNut.position.set(0, 0, -0.056);
    propNut.name = 'Propeller_Castle_Nut';
    propGrp.add(propNut);

    // Wide rounded "Mickey-ear" 3-blade white Yamaha Enduro blades
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0);
    bladeShape.bezierCurveTo(0.056, 0.034, 0.072, 0.118, 0.022, 0.146);
    bladeShape.bezierCurveTo(-0.032, 0.154, -0.054, 0.082, 0, 0);
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.007,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 2,
    });

    for (let b = 0; b < 3; b++) {
      const bladeHolder = new THREE.Group();
      bladeHolder.rotation.z = (b * Math.PI * 2) / 3 + 0.35;
      const blade = new THREE.Mesh(bladeGeo, whitePropMat);
      blade.position.set(0, 0.026, -0.012);
      blade.rotation.y = 0.52;
      blade.name = `Propeller_WhiteBlade_${b + 1}`;
      blade.castShadow = true;
      bladeHolder.add(blade);
      propGrp.add(bladeHolder);
    }

    engine.add(propGrp);
    outboardGrp.add(engine);
  }

  // Only major silhouette meshes cast real-time shadow-map shadows (skips 140+ tiny bolts/screws/hinges for 5x faster shadow pass!)
  const tmpSize = new THREE.Vector3();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (!obj.geometry.boundingBox) {
        obj.geometry.computeBoundingBox();
      }
      const bb = obj.geometry.boundingBox;
      const diag = bb ? bb.getSize(tmpSize).length() : 0;
      obj.castShadow = diag >= 0.28;
    }
  });

  root.updateMatrixWorld(true);

  const dispose = () => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
    Object.values(materials).forEach((m) => m.dispose());
    if (disposeTextures) {
      textures.hullSide.texture.dispose();
      textures.sideBodon.texture.dispose();
      textures.foredeck.texture.dispose();
      textures.windshield.texture.dispose();
      textures.outboard.texture.dispose();
      textures.dashboard.texture.dispose();
      textures.contactShadow.dispose();
    }
  };

  return {
    root,
    parts,
    materials,
    dispose,
  };
}
