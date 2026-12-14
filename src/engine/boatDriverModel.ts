import * as THREE from 'three';

export interface BoatDriverColorTheme {
  helmetMain: string;
  helmetStripe: string;
  vestMain: string;
  suitColor: string;
  visorColor: string;
}

export interface BoatDriverAssembly {
  root: THREE.Group;
  torsoGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArmGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  setTheme: (theme: Partial<BoatDriverColorTheme>) => void;
  updatePose: (steerInput: number, speedRatio: number, time: number) => void;
  dispose: () => void;
}

/**
 * Builds a seated 3D speedboat racing driver wearing a full-face aerodynamic
 * racing helmet with dark tinted visor, marine racing life vest, and gloved
 * hands gripping the 3-spoke sport steering wheel.
 *
 * Coordinate alignment with Sultan Muda cockpit (boat faces +Z):
 * - Helm bucket seat cushion top: x = 0.35, y = 0.63, z = -0.58
 * - Sport steering wheel center:  x = 0.32, y = 0.74, z = -0.05 (radius 0.165)
 */
export function buildBoatDriverModel(
  theme: BoatDriverColorTheme,
  isSoftwareGl: boolean
): BoatDriverAssembly {
  const root = new THREE.Group();
  root.name = 'Speedboat_Racing_Driver';
  // Seated right on the right-side (starboard, -X when facing +Z) helm bucket seat
  root.position.set(-0.34, 0.63, -0.56);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const cast = !isSoftwareGl;

  // Materials
  const suitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme.suitColor,
      roughness: 0.76,
      metalness: 0.05,
    })
  );
  const vestMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme.vestMain,
      roughness: 0.52,
      metalness: 0.08,
    })
  );
  const vestTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.65,
      metalness: 0.12,
    })
  );
  const gloveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#111827',
      roughness: 0.62,
      metalness: 0.08,
    })
  );
  const helmetMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme.helmetMain,
      roughness: 0.16,
      metalness: 0.35,
    })
  );
  const helmetStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme.helmetStripe,
      roughness: 0.22,
      metalness: 0.2,
    })
  );
  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: theme.visorColor,
      roughness: 0.08,
      metalness: 0.78,
    })
  );
  const boltMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cbd5e1',
      roughness: 0.25,
      metalness: 0.85,
    })
  );

  // =========================================================================
  // 1. Seated Pelvis, Thighs & Lower Legs (resting inside helm footwell)
  // =========================================================================
  const pelvisGeo = trackGeo(new THREE.BoxGeometry(0.31, 0.13, 0.25));
  const pelvis = new THREE.Mesh(pelvisGeo, suitMat);
  pelvis.position.set(0, 0.06, -0.01);
  pelvis.castShadow = cast;
  root.add(pelvis);

  const thighGeo = trackGeo(new THREE.CapsuleGeometry(0.068, 0.28, 6, 12));
  const shinGeo = trackGeo(new THREE.CapsuleGeometry(0.054, 0.28, 6, 12));
  const shoeGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.07, 0.18));

  for (const side of [-1, 1]) {
    const thigh = new THREE.Mesh(thighGeo, suitMat);
    thigh.position.set(side * 0.098, 0.075, 0.17);
    thigh.rotation.x = Math.PI / 2 + 0.12;
    thigh.rotation.z = side * 0.08;
    thigh.castShadow = cast;
    root.add(thigh);

    const shin = new THREE.Mesh(shinGeo, suitMat);
    shin.position.set(side * 0.115, -0.09, 0.34);
    shin.rotation.x = 0.26;
    shin.castShadow = cast;
    root.add(shin);

    const shoe = new THREE.Mesh(shoeGeo, gloveMat);
    shoe.position.set(side * 0.115, -0.24, 0.42);
    root.add(shoe);
  }

  // =========================================================================
  // 2. Upper Torso + Racing Life Jacket (Leans smoothly into turns)
  // =========================================================================
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'Driver_Torso';
  torsoGroup.position.set(0, 0.11, -0.03);
  torsoGroup.rotation.x = 0.14; // Athletic slight forward racing posture
  root.add(torsoGroup);

  // Core racing suit chest
  const chestGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.38, 0.19));
  const chest = new THREE.Mesh(chestGeo, suitMat);
  chest.position.set(0, 0.20, 0);
  chest.castShadow = cast;
  torsoGroup.add(chest);

  // Padded marine buoyancy life jacket (front + back float panels + side straps)
  const vestFrontGeo = trackGeo(new THREE.BoxGeometry(0.34, 0.34, 0.075));
  const vestFront = new THREE.Mesh(vestFrontGeo, vestMat);
  vestFront.position.set(0, 0.21, 0.095);
  vestFront.castShadow = cast;
  torsoGroup.add(vestFront);

  const vestBackGeo = trackGeo(new THREE.BoxGeometry(0.33, 0.35, 0.075));
  const vestBack = new THREE.Mesh(vestBackGeo, vestMat);
  vestBack.position.set(0, 0.21, -0.095);
  vestBack.castShadow = cast;
  torsoGroup.add(vestBack);

  // Life-vest shoulder pads
  const shoulderPadGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.055, 0.24));
  for (const side of [-1, 1]) {
    const sp = new THREE.Mesh(shoulderPadGeo, vestMat);
    sp.position.set(side * 0.115, 0.40, 0);
    sp.castShadow = cast;
    torsoGroup.add(sp);
  }

  // 2 horizontal black safety buckle straps across chest
  const strapGeo = trackGeo(new THREE.BoxGeometry(0.355, 0.028, 0.24));
  for (const sy of [0.14, 0.26]) {
    const strap = new THREE.Mesh(strapGeo, vestTrimMat);
    strap.position.set(0, sy, 0);
    torsoGroup.add(strap);
  }

  // Neck collar & balaclava
  const neckGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.082, 0.10, 12));
  const neck = new THREE.Mesh(neckGeo, vestTrimMat);
  neck.position.set(0, 0.44, 0.01);
  torsoGroup.add(neck);

  // =========================================================================
  // 3. Full-Face Aerodynamic Racing Helmet (Turns proactively into corners!)
  // =========================================================================
  const headGroup = new THREE.Group();
  headGroup.name = 'Driver_Helmet_Group';
  headGroup.position.set(0, 0.56, 0.02);
  torsoGroup.add(headGroup);

  // Main glossy helmet dome shell (slightly elongated fore-aft for moto/boat aero)
  const shellGeo = trackGeo(new THREE.SphereGeometry(0.142, 22, 18));
  const shell = new THREE.Mesh(shellGeo, helmetMat);
  shell.scale.set(0.95, 1.02, 1.12);
  shell.castShadow = cast;
  headGroup.add(shell);

  // Sculpted protruding lower chin guard (full-face racing jaw)
  const chinGeo = trackGeo(new THREE.CylinderGeometry(0.118, 0.102, 0.092, 16, 1, false, -Math.PI * 0.55, Math.PI * 1.1));
  const chin = new THREE.Mesh(chinGeo, helmetMat);
  chin.position.set(0, -0.068, 0.052);
  chin.rotation.x = 0.18;
  chin.castShadow = cast;
  headGroup.add(chin);

  // Chin center vent grille
  const chinVentGeo = trackGeo(new THREE.BoxGeometry(0.062, 0.032, 0.028));
  const chinVent = new THREE.Mesh(chinVentGeo, vestTrimMat);
  chinVent.position.set(0, -0.072, 0.165);
  headGroup.add(chinVent);

  // Glossy dark-tinted wraparound racing visor
  const visorGeo = trackGeo(
    new THREE.SphereGeometry(0.145, 20, 12, -Math.PI * 0.36, Math.PI * 0.72, Math.PI * 0.34, Math.PI * 0.30)
  );
  const visor = new THREE.Mesh(visorGeo, visorMat);
  // Rotate so the spherical patch faces +Z (forward)
  visor.rotation.y = Math.PI / 2;
  visor.scale.set(1.13, 1.0, 0.96);
  visor.position.set(0, 0.004, 0.008);
  headGroup.add(visor);

  // Twin metallic visor pivot mechanisms on left/right temples
  const pivotGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.014, 12));
  for (const side of [-1, 1]) {
    const pv = new THREE.Mesh(pivotGeo, boltMat);
    pv.rotation.z = Math.PI / 2;
    pv.position.set(side * 0.136, -0.005, 0.038);
    headGroup.add(pv);
  }

  // Center racing livery stripe arching over the helmet crown
  const stripeGeo = trackGeo(
    new THREE.TorusGeometry(0.144, 0.014, 8, 20, Math.PI * 0.85)
  );
  const stripe = new THREE.Mesh(stripeGeo, helmetStripeMat);
  stripe.rotation.y = Math.PI / 2;
  stripe.rotation.z = -Math.PI * 0.06;
  stripe.scale.set(1.12, 1.02, 1.0);
  headGroup.add(stripe);

  // Rear aerodynamic helmet spoiler wing (very recognizable from chase camera!)
  const spoilerGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.032, 0.075));
  const spoiler = new THREE.Mesh(spoilerGeo, helmetStripeMat);
  spoiler.position.set(0, 0.058, -0.145);
  spoiler.rotation.x = 0.24;
  spoiler.castShadow = cast;
  headGroup.add(spoiler);

  // =========================================================================
  // 4. Articulated Left & Right Racing Arms gripping the 3-Spoke Steering Wheel
  // =========================================================================
  const upperArmGeo = trackGeo(new THREE.CapsuleGeometry(0.052, 0.22, 6, 12));
  const foreArmGeo = trackGeo(new THREE.CapsuleGeometry(0.044, 0.24, 6, 12));
  const handGeo = trackGeo(new THREE.SphereGeometry(0.045, 10, 10));

  const buildArm = (side: -1 | 1, name: string): THREE.Group => {
    const armGrp = new THREE.Group();
    armGrp.name = name;
    armGrp.position.set(side * 0.20, 0.35, 0.01);

    // Upper arm angling forward & slightly down to elbow
    const upper = new THREE.Mesh(upperArmGeo, suitMat);
    upper.position.set(side * 0.02, -0.08, 0.11);
    upper.rotation.x = 1.02;
    upper.rotation.z = -side * 0.16;
    upper.castShadow = cast;
    armGrp.add(upper);

    // Forearm reaching straight forward to steering wheel rim (9 & 3 o'clock)
    const fore = new THREE.Mesh(foreArmGeo, suitMat);
    fore.position.set(-side * 0.01, -0.15, 0.32);
    fore.rotation.x = Math.PI / 2 + 0.06;
    fore.rotation.y = -side * 0.15;
    fore.castShadow = cast;
    armGrp.add(fore);

    // Gloved racing hand gripping wheel rim
    const hand = new THREE.Mesh(handGeo, gloveMat);
    hand.scale.set(0.95, 0.85, 1.15);
    hand.position.set(-side * 0.038, -0.155, 0.455);
    armGrp.add(hand);

    torsoGroup.add(armGrp);
    return armGrp;
  };

  const leftArmGroup = buildArm(-1, 'Driver_Left_Arm');
  const rightArmGroup = buildArm(1, 'Driver_Right_Arm');

  // Smooth live animation hooked into raceEngine physics step (zero GC)
  const updatePose = (steerInput: number, speedRatio: number, time: number) => {
    const idleBreath = Math.sin(time * 2.8) * 0.012;
    // Lean slightly into the turn & brace back slightly at high speed
    torsoGroup.rotation.z = steerInput * 0.15;
    torsoGroup.rotation.x = 0.14 - Math.min(0.08, speedRatio * 0.06) + idleBreath;

    // Helmet looks into the apex of corners
    headGroup.rotation.y = steerInput * 0.38;
    headGroup.rotation.z = -steerInput * 0.09;
    headGroup.rotation.x = -0.06 + Math.min(0.06, speedRatio * 0.04);

    // Subtle steering arm push-pull matching wheel turn
    leftArmGroup.rotation.x = -steerInput * 0.14;
    rightArmGroup.rotation.x = steerInput * 0.14;
  };

  const setTheme = (next: Partial<BoatDriverColorTheme>) => {
    if (next.helmetMain) helmetMat.color.set(next.helmetMain);
    if (next.helmetStripe) helmetStripeMat.color.set(next.helmetStripe);
    if (next.vestMain) vestMat.color.set(next.vestMain);
    if (next.suitColor) suitMat.color.set(next.suitColor);
    if (next.visorColor) visorMat.color.set(next.visorColor);
  };

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
  };

  return {
    root,
    torsoGroup,
    headGroup,
    leftArmGroup,
    rightArmGroup,
    setTheme,
    updatePose,
    dispose,
  };
}
