import * as THREE from 'three';
import {
  createRivalTextureBundle,
  RivalLiverySpec,
  SpeedboatTextureBundle,
} from './liveryTextures';
import { buildSpeedboatModel, SpeedboatAssembly } from './speedboatModel';
import {
  BoatDriverAssembly,
  BoatDriverColorTheme,
  buildBoatDriverModel,
} from './boatDriverModel';
import { StartLightState, WadukLogungWorld, waveHeightAt } from './wadukLogungWorld';
import { BoatRaceAudio } from './gameAudio';
import {
  AiDifficulty,
  BOAT_CATALOG,
  BoatClassSpec,
  BoatCustomLivery,
  BoatUpgradeLevels,
  computeEffectiveStats,
  GameMode,
  getBoatSpecById,
  hasCustomLiveryChanges,
  PAINT_SWATCHES,
  TimeOfDay,
  WeatherType,
} from './gameStore';
import { OnlineBoatTelemetry, OnlinePlayerInfo } from './multiplayerClient';
import { createVolumetricSprayTexture } from './ultraTextures';

export type RacePhase = 'splash' | 'menu' | 'garage' | 'countdown' | 'racing' | 'paused' | 'finished';

export type RaceCameraMode =
  | 'chase'
  | 'sport'
  | 'cockpit'
  | 'bow'
  | 'front'
  | 'side'
  | 'drone';

export const CAMERA_MODES_ORDER: RaceCameraMode[] = [
  'chase',
  'sport',
  'cockpit',
  'bow',
  'front',
  'side',
  'drone',
];

export interface RaceControlInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  boost: boolean;
}

export interface OnlineRaceStartConfig {
  roomCode: string;
  localPlayerId: string;
  localPlayerName: string;
  localSlotIndex: number;
  countdownSeconds?: number;
  remotePlayers: OnlinePlayerInfo[];
}

export interface RaceStartOptions {
  mode: GameMode;
  laps: number;
  difficulty: AiDifficulty;
  eventId?: string;
  trackId?: number;
  eventTitle?: string;
  rewardFirst?: number;
  rewardSecond?: number;
  rewardThird?: number;
  onlineConfig?: OnlineRaceStartConfig;
}

export interface RaceFinishResult {
  mode: GameMode;
  eventId?: string;
  trackId?: number;
  rank: number;
  totalRacers: number;
  totalTimeMs: number;
  bestLapMs: number | null;
  prizeMoney: number;
  challengePassed: boolean;
}

export interface RacerHudItem {
  id: string;
  name: string;
  color: string;
  isPlayer: boolean;
  rank: number;
  x: number;
  z: number;
  yaw: number;
  lap: number;
  finished: boolean;
  finishTimeMs: number | null;
}

export interface RaceHudSnapshot {
  phase: RacePhase;
  mode: GameMode;
  eventTitle: string;
  countdownValue: number; // 3, 2, 1, 0 (GAS!)
  startLightState: StartLightState;
  speedKmh: number;
  speedKnots: number;
  rpmRatio: number; // 0..1
  nitro: number; // 0..100
  boatHealth: number; // 0..100
  isBoosting: boolean;
  rank: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  raceTimeMs: number;
  currentLapTimeMs: number;
  challengeRemainingMs: number | null;
  checkpointsCleared: number;
  bestSessionLapMs: number | null;
  nextCheckpointIndex: number;
  wrongWay: boolean;
  isCapsized: boolean;
  upcomingTurn: {
    direction: 'left' | 'right';
    severity: 'normal' | 'sharp';
    distanceMeters: number;
  } | null;
  boostBannerTimer: number;
  lapBannerText: string | null;
  gpsDistanceMeters: number | null;
  gpsTargetName: string | null;
  prizeEarned: number;
  challengePassed: boolean;
  commentary: {
    text: string;
    tone: 'normal' | 'hype' | 'alert';
    active: boolean;
  };
  racers: RacerHudItem[];
}

interface BoatAgent {
  id: string;
  name: string;
  color: string;
  isPlayer: boolean;
  assembly: SpeedboatAssembly;
  driver: BoatDriverAssembly;
  wrapper: THREE.Group;
  tiltGroup: THREE.Group;
  propeller: THREE.Object3D | null;
  outboardPivot: THREE.Object3D | null;
  steeringWheel: THREE.Object3D | null;
  headlightGlow: THREE.Mesh | null;
  wakeMesh: THREE.Mesh;
  wakeUniforms: {
    uTime: { value: number };
    uSpeed: { value: number };
    uRpm: { value: number };
    uSteer: { value: number };
    uBoost: { value: number };
    uNight: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
  };
  boatShadowMesh: THREE.Mesh;
  boatShadowMat: THREE.MeshBasicMaterial;

  // Performance tuning
  topSpeedMs: number;
  accelPower: number;
  handlingRate: number;
  stabilityFactor: number;
  nitroDrainRate: number;
  nitroRefillRate: number;

  // Physics state
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  angularVel: number;
  speedForward: number;
  steerVisual: number;
  pitchVisual: number;
  rollVisual: number;
  nitro: number;
  health: number;
  boostPadTimer: number;
  isBoosting: boolean;
  bumpCooldown: number;
  capsizeTimer: number;
  capsizeDir: number;
  capsizeCooldown: number;

  // Track & progress state
  closestSampleIdx: number;
  nextCheckpoint: number;
  checkpointsCleared: number;
  lap: number;
  lapStartMs: number;
  bestLapMs: number | null;
  finished: boolean;
  finishTimeMs: number | null;
  totalProgress: number;

  // AI parameters
  aiSkill: number;
  aiLaneOffset: number;
  aiLaneTarget: number;
  aiLaneTimer: number;
  aiBaseTopSpeed: number;
}

interface OnlineRemoteBoat {
  playerId: string;
  boatId: string;
  slotIndex: number;
  agent: BoatAgent;
  textures: SpeedboatTextureBundle;
  nameSprite: THREE.Sprite;
  nameTexture: THREE.CanvasTexture;
  targetPos: THREE.Vector3;
  targetVel: THREE.Vector3;
  targetYaw: number;
  targetPitch: number;
  targetRoll: number;
  targetSteer: number;
  targetSpeed: number;
  targetBoosting: boolean;
  targetCapsized: boolean;
  hasReceivedPacket: boolean;
  lastPacketAt: number;
}

interface SprayParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
}

const RIVAL_SPECS: (RivalLiverySpec & { skill: number; lane: number; topSpeed: number })[] = [
  {
    id: 'rival_matrix',
    name: 'Matrix',
    primaryColor: '#dc2626',
    secondaryColor: '#f8fafc',
    darkColor: '#991b1b',
    accentColor: '#fecaca',
    hullTextColor: '#ffffff',
    hullTextStroke: '#7f1d1d',
    colorPattern: 'two_tone',
    numberLabel: '65',
    skill: 0.96,
    lane: -6.5,
    topSpeed: 26.8,
  },
  {
    id: 'rival_baru_trans',
    name: 'Baru Trans',
    primaryColor: '#1e3a8a',
    secondaryColor: '#111827',
    darkColor: '#060a14',
    accentColor: '#38bdf8',
    hullTextColor: '#ffffff',
    hullTextStroke: '#020617',
    colorPattern: 'two_tone',
    numberLabel: '80',
    skill: 0.91,
    lane: 6.5,
    topSpeed: 25.8,
  },
  {
    id: 'rival_zelmira',
    name: 'Zelmira',
    primaryColor: '#e11d48',
    secondaryColor: '#be123c',
    darkColor: '#881337',
    accentColor: '#fda4af',
    hullTextColor: '#ffffff',
    hullTextStroke: '#4c0519',
    colorPattern: 'solid',
    numberLabel: '60',
    skill: 0.87,
    lane: -2.2,
    topSpeed: 24.9,
  },
];

const DIFFICULTY_MULTIPLIER: Record<AiDifficulty, number> = {
  easy: 0.84,
  normal: 0.96,
  hard: 1.05,
  expert: 1.13,
};

export class SpeedboatRaceEngine {
  public readonly boatsGroup = new THREE.Group();
  public readonly sprayMesh: THREE.InstancedMesh;

  private readonly world: WadukLogungWorld;
  private readonly basePlayerTextures: SpeedboatTextureBundle;
  private readonly audio: BoatRaceAudio;
  private readonly isSoftwareGl: boolean;
  private readonly maxAnisotropy: number;
  private readonly agents: BoatAgent[] = [];
  private readonly onlineRemotes = new Map<string, OnlineRemoteBoat>();
  private readonly extraTexturesToDispose: SpeedboatTextureBundle[] = [];
  private customPlayerTextureBundle: SpeedboatTextureBundle | null = null;
  private localOnlineSlotIndex = 0;
  private localOnlineDisplayName: string | null = null;
  private onlineTelemetryAccum = 0;

  private phase: RacePhase = 'splash';
  private activeMode: GameMode = 'quick_race';
  private activeLaps = 3;
  private activeDifficulty: AiDifficulty = 'normal';
  private activeEventId: string | undefined;
  private activeTrackId: number | undefined;
  private activeEventTitle = 'Balap Cepat BENDUNG LOGUNG';
  private activeRewards = { first: 2500, second: 1500, third: 900 };
  private challengeLimitMs = 68000;
  private prizeEarned = 0;
  private challengePassed = false;
  private onRaceFinish?: (result: RaceFinishResult) => void;
  private onOnlineTelemetry?: (telemetry: OnlineBoatTelemetry) => void;

  private countdownTimer = 0;
  private lastCountdownInt = 4;
  private startLightGreenTimer = 0;
  private startLightState: StartLightState = 'off';
  private raceElapsedMs = 0;
  private boostBannerTimer = 0;
  private lapBannerText: string | null = null;
  private lapBannerTimer = 0;
  private wrongWay = false;
  private vibrationEnabled = true;

  // GPS Waypoint for Free Roam / Full Map
  private gpsTarget: { name: string; x: number; z: number } | null = null;

  // Garage interactive orbit angle
  private garageOrbitAngle = 0.65;
  private garageAutoSpin = true;

  // Night headlight spotlight attached to player bow
  private readonly bowSpotLight: THREE.SpotLight;
  private readonly bowSpotTarget = new THREE.Object3D();

  // Zero-GC Spray Particle Ring Buffer
  private readonly particles: SprayParticle[] = [];
  private particleCursor = 0;
  private readonly sprayDummy = new THREE.Object3D();
  private readonly sprayGeo: THREE.BufferGeometry;
  private readonly sprayTex: THREE.CanvasTexture;
  private readonly sprayMat: THREE.MeshLambertMaterial;
  private readonly wakeGeo: THREE.BufferGeometry;
  private readonly wakeMats: THREE.ShaderMaterial[] = [];
  private readonly boatShadowGeo: THREE.BufferGeometry;
  private readonly boatShadowTex: THREE.CanvasTexture;
  private readonly boatShadowMats: THREE.MeshBasicMaterial[] = [];
  private isNightLights = false;

  // Zero-GC scratch vectors
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly tmpCamTarget = new THREE.Vector3();
  private readonly tmpLookTarget = new THREE.Vector3();

  private simTime = 0;
  private cameraPosSmooth = new THREE.Vector3(0, 12, -165);
  private cameraLookSmooth = new THREE.Vector3(0, 2, -135);
  private cameraInitialized = false;
  private cameraRollSmooth = 0;
  private cameraSteerLead = 0;
  private cameraShakeEnergy = 0;
  private finishOrbitAngle = 0;
  private lastTrackedRank = 1;
  private rankChangeGraceTimer = 0;
  private wasPlayerBoosting = false;
  private wasWrongWay = false;

  constructor(
    world: WadukLogungWorld,
    playerTextures: SpeedboatTextureBundle,
    audio: BoatRaceAudio,
    isSoftwareGl: boolean,
    maxAnisotropy: number,
    onRaceFinish?: (result: RaceFinishResult) => void,
    onOnlineTelemetry?: (telemetry: OnlineBoatTelemetry) => void
  ) {
    this.world = world;
    this.basePlayerTextures = playerTextures;
    this.audio = audio;
    this.isSoftwareGl = isSoftwareGl;
    this.maxAnisotropy = maxAnisotropy;
    this.onRaceFinish = onRaceFinish;
    this.onOnlineTelemetry = onOnlineTelemetry;
    this.boatsGroup.name = 'Race_Fleet_Speedboats';
    this.wakeGeo = this.createPropellerWakeGeometry(isSoftwareGl);
    this.boatShadowGeo = new THREE.PlaneGeometry(3.6, 7.2);
    this.boatShadowGeo.rotateX(-Math.PI / 2);
    this.boatShadowTex = this.createBoatShadowTexture();

    // 1. Spawn Player's exact .OBJ Speedboat + Helmeted Driver on Right Seat
    const playerAssembly = buildSpeedboatModel(playerTextures, isSoftwareGl, false);
    this.agents.push(
      this.createAgent({
        id: 'player_boat',
        name: 'Logung Racing 40',
        color: '#f8fafc',
        isPlayer: true,
        assembly: playerAssembly,
        driverTheme: {
          helmetMain: '#1459d1',
          helmetStripe: '#f8fafc',
          vestMain: '#0ea5e9',
          suitColor: '#0f172a',
          visorColor: '#091526',
        },
        skill: 1,
        lane: 2.2,
        topSpeed: 27.6,
      })
    );

    // Powerful wide-beam bow headlight for clear Night & Rain visibility
    this.bowSpotLight = new THREE.SpotLight('#eef6ff', 0, 165, Math.PI / 3.4, 0.62, 0.72);
    this.bowSpotLight.position.set(0, 1.35, 2.35);
    this.bowSpotTarget.position.set(0, -0.45, 36);
    this.agents[0].tiltGroup.add(this.bowSpotLight);
    this.agents[0].tiltGroup.add(this.bowSpotTarget);
    this.bowSpotLight.target = this.bowSpotTarget;

    // 2. Spawn 3 AI Rivals using the exact same .OBJ Speedboat hull + hull-matched seats & drivers
    RIVAL_SPECS.forEach((spec) => {
      const rivalTextures = createRivalTextureBundle(playerTextures, spec, maxAnisotropy);
      this.extraTexturesToDispose.push(rivalTextures);
      const rivalAssembly = buildSpeedboatModel(rivalTextures, isSoftwareGl, false);

      const rivalSecondary = spec.secondaryColor ?? spec.darkColor;
      const rMats = rivalAssembly.materials;
      if (rMats.whiteVinylMat instanceof THREE.MeshStandardMaterial) {
        rMats.whiteVinylMat.color.set(spec.primaryColor);
      }
      if (rMats.blueVinylMat instanceof THREE.MeshStandardMaterial) {
        rMats.blueVinylMat.color.set(rivalSecondary);
      }

      this.agents.push(
        this.createAgent({
          id: spec.id,
          name: spec.name,
          color: spec.primaryColor,
          isPlayer: false,
          assembly: rivalAssembly,
          driverTheme: {
            helmetMain: spec.primaryColor,
            helmetStripe: spec.colorPattern === 'solid' ? spec.accentColor : rivalSecondary,
            vestMain: spec.primaryColor,
            suitColor: spec.colorPattern === 'solid' ? spec.darkColor : rivalSecondary,
            visorColor: '#0a0f1c',
          },
          skill: spec.skill,
          lane: spec.lane,
          topSpeed: spec.topSpeed,
        })
      );
    });

    // 3. Build Volumetric Sunlit Liquid Water-Spray & Rooster-Tail Mist Pool (3-plane crossed puffs)
    const maxParticles = isSoftwareGl ? 110 : 320;
    this.sprayGeo = this.createVolumetricSprayGeometry();
    this.sprayTex = createVolumetricSprayTexture();
    this.sprayMat = new THREE.MeshLambertMaterial({
      map: this.sprayTex,
      color: '#f4fbff',
      emissive: '#bde8fb',
      emissiveIntensity: 0.16,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      alphaTest: 0.02,
      side: THREE.DoubleSide,
    });
    this.sprayMesh = new THREE.InstancedMesh(this.sprayGeo, this.sprayMat, maxParticles);
    this.sprayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sprayMesh.frustumCulled = false;
    this.sprayMesh.renderOrder = 3;
    this.sprayMesh.name = 'Water_Wake_Spray_Pool';

    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        size: 0.1,
      });
      this.sprayDummy.position.set(0, -50, 0);
      this.sprayDummy.scale.setScalar(0.001);
      this.sprayDummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, this.sprayDummy.matrix);
    }
    this.sprayMesh.instanceMatrix.needsUpdate = true;

    this.placeGridLineup();
  }

  private createAgent(opts: {
    id: string;
    name: string;
    color: string;
    isPlayer: boolean;
    assembly: SpeedboatAssembly;
    driverTheme: BoatDriverColorTheme;
    skill: number;
    lane: number;
    topSpeed: number;
  }): BoatAgent {
    const wrapper = new THREE.Group();
    wrapper.name = `Racer_${opts.id}`;
    const tiltGroup = new THREE.Group();
    tiltGroup.add(opts.assembly.root);

    const driver = buildBoatDriverModel(opts.driverTheme, this.isSoftwareGl);
    tiltGroup.add(driver.root);

    // Subtle bow running light orb (glows during Night/Rain)
    const lightOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 10, 10),
      new THREE.MeshBasicMaterial({ color: '#e0f2fe' })
    );
    lightOrb.position.set(0, 1.05, 2.38);
    lightOrb.visible = false;
    tiltGroup.add(lightOrb);

    wrapper.add(tiltGroup);

    // 3D Animated Propeller-Churning Wake & Diverging V-Wave Mesh behind the outboard motor
    const { material: wakeMat, uniforms: wakeUniforms } = this.createPropellerWakeMaterial();
    this.wakeMats.push(wakeMat);
    const wakeMesh = new THREE.Mesh(this.wakeGeo, wakeMat);
    wakeMesh.name = `Propeller_Wake_Wave_${opts.id}`;
    wakeMesh.position.set(0, 0.16, 0);
    wakeMesh.frustumCulled = false;
    wakeMesh.renderOrder = 2;
    wrapper.add(wakeMesh);

    // Dynamic Light-Following Waterline Contact & Projected Speedboat Shadow on Water Surface
    const boatShadowMat = new THREE.MeshBasicMaterial({
      map: this.boatShadowTex,
      color: new THREE.Color('#02131f'),
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.boatShadowMats.push(boatShadowMat);
    const boatShadowMesh = new THREE.Mesh(this.boatShadowGeo, boatShadowMat);
    boatShadowMesh.name = `Boat_Light_Shadow_${opts.id}`;
    boatShadowMesh.position.set(0, 0.08, -0.15);
    boatShadowMesh.renderOrder = 1;
    boatShadowMesh.frustumCulled = false;
    wrapper.add(boatShadowMesh);

    this.boatsGroup.add(wrapper);

    const propeller = opts.assembly.root.getObjectByName('Outboard_Propeller_3Blade') ?? null;
    const outboardPivot = opts.assembly.root.getObjectByName('Yamaha_40_Enduro_Assembly') ?? null;
    const steeringWheel = opts.assembly.root.getObjectByName('Sport_Steering_Wheel_Assembly') ?? null;

    return {
      id: opts.id,
      name: opts.name,
      color: opts.color,
      isPlayer: opts.isPlayer,
      assembly: opts.assembly,
      driver,
      wrapper,
      tiltGroup,
      propeller,
      outboardPivot,
      steeringWheel,
      headlightGlow: lightOrb,
      wakeMesh,
      wakeUniforms,
      boatShadowMesh,
      boatShadowMat,

      topSpeedMs: opts.topSpeed,
      accelPower: 16.5,
      handlingRate: 1.92,
      stabilityFactor: 1.0,
      nitroDrainRate: 28,
      nitroRefillRate: 7.5,

      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      yaw: 0,
      angularVel: 0,
      speedForward: 0,
      steerVisual: 0,
      pitchVisual: 0,
      rollVisual: 0,
      nitro: 100,
      health: 100,
      boostPadTimer: 0,
      isBoosting: false,
      bumpCooldown: 0,
      capsizeTimer: 0,
      capsizeDir: 1,
      capsizeCooldown: 0,

      closestSampleIdx: 0,
      nextCheckpoint: 1,
      checkpointsCleared: 0,
      lap: 1,
      lapStartMs: 0,
      bestLapMs: null,
      finished: false,
      finishTimeMs: null,
      totalProgress: 0,

      aiSkill: opts.skill,
      aiLaneOffset: opts.lane,
      aiLaneTarget: opts.lane,
      aiLaneTimer: 1.5,
      aiBaseTopSpeed: opts.topSpeed,
    };
  }

  /**
   * Live-applies the player's selected Boat Class (15–90 HP), Upgrades, and Custom Paint
   * directly onto our exact .OBJ Speedboat model!
   */
  public applyPlayerBoatConfig(
    spec: BoatClassSpec,
    upgrades: BoatUpgradeLevels,
    customColorHex?: string,
    customLivery?: BoatCustomLivery
  ): void {
    const player = this.agents[0];
    if (!player) return;

    const eff = computeEffectiveStats(spec, upgrades);
    // Map 50..100 stat scale to realistic exciting water speeds (21..33.5 m/s = 75..120 km/h)
    player.topSpeedMs = 19.0 + (eff.topSpeed / 100) * 14.5;
    player.accelPower = 12.0 + (eff.acceleration / 100) * 10.5;
    player.handlingRate = 1.55 + (eff.handling / 100) * 0.65;
    player.stabilityFactor = 0.8 + (eff.stability / 100) * 0.4;
    player.nitroDrainRate = 34 - (eff.nitro / 100) * 12;
    player.nitroRefillRate = 6.0 + (eff.nitro / 100) * 4.5;

    const customNameClean = customLivery?.customText?.trim() ?? '';
    const displayHullName = customNameClean.length > 0 ? customNameClean : spec.name;
    player.name = displayHullName;

    this.audio.setEngineClassHp(spec.engineHp);

    // Resolve active livery & colors (customLivery takes priority over legacy customColorHex)
    const liveryEdited = hasCustomLiveryChanges(customLivery);
    const legacyColor = customColorHex?.trim() ?? '';
    const rawPrimary = customLivery?.primaryColor?.trim() || legacyColor;
    const rawSecondary = customLivery?.secondaryColor?.trim() || '';
    const rawAccent = customLivery?.accentColor?.trim() || '';
    const hasPrimaryOverride = rawPrimary.length > 0;
    const hasSecondaryOverride = rawSecondary.length > 0;
    const hasAccentOverride = rawAccent.length > 0;

    const activeColor = hasPrimaryOverride ? rawPrimary : spec.defaultColor;
    const activeSecondary = hasSecondaryOverride
      ? rawSecondary
      : hasPrimaryOverride && !liveryEdited
      ? PAINT_SWATCHES.find((s) => s.primary.toLowerCase() === activeColor.toLowerCase())?.dark ??
        spec.secondaryColor
      : spec.secondaryColor;
    const activeAccent = hasAccentOverride
      ? rawAccent
      : hasPrimaryOverride && !liveryEdited
      ? PAINT_SWATCHES.find((s) => s.primary.toLowerCase() === activeColor.toLowerCase())?.accent ??
        spec.accentColor
      : spec.accentColor;

    // Derive darkened shade for gelcoat depth & driver suit
    const darkTmp = new THREE.Color(activeColor);
    const activeLuminance = darkTmp.r * 0.299 + darkTmp.g * 0.587 + darkTmp.b * 0.114;
    const isLightPrimary = activeLuminance > 0.66;
    const computedDark = `#${darkTmp.clone().multiplyScalar(0.56).getHexString()}`;
    const swatch = hasPrimaryOverride
      ? PAINT_SWATCHES.find((s) => s.primary.toLowerCase() === activeColor.toLowerCase())
      : undefined;
    const activeDark = hasPrimaryOverride ? (swatch?.dark ?? computedDark) : spec.darkColor;

    if (this.customPlayerTextureBundle) {
      this.customPlayerTextureBundle.hullSide.texture.dispose();
      this.customPlayerTextureBundle.sideBodon.texture.dispose();
      this.customPlayerTextureBundle.foredeck.texture.dispose();
      if (
        this.customPlayerTextureBundle.windshield.texture !==
        this.basePlayerTextures.windshield.texture
      ) {
        this.customPlayerTextureBundle.windshield.texture.dispose();
      }
      this.customPlayerTextureBundle = null;
    }

    const chosenPattern = customLivery?.pattern ?? 'default';
    const isDolphinsPhotoLivery =
      spec.id === 'dolphins' && !liveryEdited && !hasPrimaryOverride;
    const resolvedLiveryPattern =
      chosenPattern !== 'default'
        ? chosenPattern
        : hasPrimaryOverride && !liveryEdited
        ? 'solid'
        : spec.colorPattern;

    const raceNumberClean = customLivery?.raceNumber?.trim() ?? '';
    const customBundle = createRivalTextureBundle(
      this.basePlayerTextures,
      {
        id: spec.id,
        name: displayHullName,
        primaryColor: activeColor,
        secondaryColor: activeSecondary,
        tertiaryColor: hasSecondaryOverride ? activeDark : spec.tertiaryColor,
        darkColor: activeDark,
        accentColor: activeAccent,
        hullTextColor:
          hasPrimaryOverride || liveryEdited
            ? isLightPrimary
              ? '#0f172a'
              : '#ffffff'
            : spec.hullTextColor,
        hullTextStroke:
          hasPrimaryOverride || liveryEdited
            ? isLightPrimary
              ? '#ffffff'
              : '#0f172a'
            : spec.hullTextStroke,
        colorPattern:
          resolvedLiveryPattern === 'solid' ||
          resolvedLiveryPattern === 'two_tone' ||
          resolvedLiveryPattern === 'tri_tone'
            ? resolvedLiveryPattern
            : 'two_tone',
        liveryPattern: resolvedLiveryPattern,
        customLivery: isDolphinsPhotoLivery ? 'dolphins_photo' : undefined,
        numberLabel: raceNumberClean || String(spec.engineHp),
        showRaceNumber: raceNumberClean.length > 0,
      },
      this.maxAnisotropy
    );
    this.customPlayerTextureBundle = customBundle;

    player.color = activeColor;
    const seatPrimary = isDolphinsPhotoLivery ? '#f8fafc' : activeColor;
    const seatSecondary = isDolphinsPhotoLivery
      ? '#38bdf8'
      : resolvedLiveryPattern === 'solid'
      ? activeDark
      : activeSecondary;
    const driverSuitColor = isDolphinsPhotoLivery
      ? '#0284c7'
      : resolvedLiveryPattern === 'carbon_sport'
      ? '#0f172a'
      : resolvedLiveryPattern === 'solid'
      ? activeDark
      : activeSecondary;
    const driverStripeColor = isDolphinsPhotoLivery ? '#f8fafc' : activeAccent;

    const mats = player.assembly.materials;
    if (mats.hullLiveryMat instanceof THREE.MeshStandardMaterial) {
      mats.hullLiveryMat.map = customBundle.hullSide.texture;
      mats.hullLiveryMat.needsUpdate = true;
    }
    if (mats.sideBodonMat instanceof THREE.MeshStandardMaterial) {
      mats.sideBodonMat.map = customBundle.sideBodon.texture;
      mats.sideBodonMat.needsUpdate = true;
    }
    if (mats.foredeckMat instanceof THREE.MeshStandardMaterial) {
      mats.foredeckMat.map = customBundle.foredeck.texture;
      mats.foredeckMat.needsUpdate = true;
    }
    if (mats.windshieldGlassMat instanceof THREE.MeshStandardMaterial) {
      mats.windshieldGlassMat.map = customBundle.windshield.texture;
      mats.windshieldGlassMat.needsUpdate = true;
    }
    // Sync front bucket seats & rear bench seat colors to the hull body color
    if (mats.whiteVinylMat instanceof THREE.MeshStandardMaterial) {
      mats.whiteVinylMat.color.set(seatPrimary);
      mats.whiteVinylMat.needsUpdate = true;
    }
    if (mats.blueVinylMat instanceof THREE.MeshStandardMaterial) {
      mats.blueVinylMat.color.set(seatSecondary);
      mats.blueVinylMat.needsUpdate = true;
    }
    // Sync racing driver helmet, life vest, and suit colors to the hull body color
    player.driver.setTheme({
      helmetMain: activeColor,
      helmetStripe: driverStripeColor,
      vestMain: activeColor,
      suitColor: driverSuitColor,
    });
  }

  private currentSunDir = new THREE.Vector3(-0.5, 0.72, 0.48).normalize();
  private currentSunColor = new THREE.Color('#fff5dc');

  public setNightLights(enabled: boolean): void {
    this.isNightLights = enabled;
    this.bowSpotLight.intensity = enabled ? 185 : 0;
    this.agents.forEach((a) => {
      if (a.headlightGlow) a.headlightGlow.visible = enabled;
      a.wakeUniforms.uNight.value = enabled ? 1.0 : 0.0;
    });
    this.onlineRemotes.forEach((r) => {
      if (r.agent.headlightGlow) r.agent.headlightGlow.visible = enabled;
      r.agent.wakeUniforms.uNight.value = enabled ? 1.0 : 0.0;
    });
  }

  public syncEnvironment(
    timeOfDay: TimeOfDay,
    weather: WeatherType,
    sunDir: THREE.Vector3
  ): void {
    this.currentSunDir.copy(sunDir).normalize();
    const sunScale = weather === 'rain' ? 0.35 : weather === 'cloudy' ? 0.62 : 1.0;

    if (timeOfDay === 'sunset') {
      this.currentSunColor.set('#ff9e58').multiplyScalar(sunScale);
      this.sprayMat.color.set('#ffe4cc');
      this.sprayMat.emissive.set('#f59a5c');
      this.sprayMat.emissiveIntensity = weather === 'rain' ? 0.10 : 0.24;
    } else if (timeOfDay === 'morning') {
      this.currentSunColor.set('#ffe4b8').multiplyScalar(sunScale);
      this.sprayMat.color.set('#fff8ee');
      this.sprayMat.emissive.set('#d4e8f5');
      this.sprayMat.emissiveIntensity = weather === 'rain' ? 0.10 : 0.20;
    } else if (timeOfDay === 'night') {
      this.currentSunColor.set('#9ec2fa').multiplyScalar(sunScale * 0.75);
      this.sprayMat.color.set('#90b0d4');
      this.sprayMat.emissive.set('#365a8a');
      this.sprayMat.emissiveIntensity = 0.22;
    } else {
      this.currentSunColor.set('#fff5dc').multiplyScalar(sunScale);
      this.sprayMat.color.set(weather === 'rain' ? '#cfe0ea' : '#f4fbff');
      this.sprayMat.emissive.set(weather === 'rain' ? '#7a9ab0' : '#bde8fb');
      this.sprayMat.emissiveIntensity = weather === 'rain' ? 0.09 : 0.18;
    }

    this.agents.forEach((a) => {
      a.wakeUniforms.uSunDir.value.copy(this.currentSunDir);
      a.wakeUniforms.uSunColor.value.copy(this.currentSunColor);
    });
    this.onlineRemotes.forEach((r) => {
      r.agent.wakeUniforms.uSunDir.value.copy(this.currentSunDir);
      r.agent.wakeUniforms.uSunColor.value.copy(this.currentSunColor);
    });
  }

  private createPlayerNameSprite(playerName: string, accentHex: string): {
    sprite: THREE.Sprite;
    texture: THREE.CanvasTexture;
  } {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 84;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Rounded dark pill with crisp marine cyan/color accent border
    const padX = 14;
    const padY = 14;
    const w = canvas.width - padX * 2;
    const h = canvas.height - padY * 2;
    const r = 24;

    ctx.beginPath();
    ctx.moveTo(padX + r, padY);
    ctx.lineTo(padX + w - r, padY);
    ctx.quadraticCurveTo(padX + w, padY, padX + w, padY + r);
    ctx.lineTo(padX + w, padY + h - r);
    ctx.quadraticCurveTo(padX + w, padY + h, padX + w - r, padY + h);
    ctx.lineTo(padX + r, padY + h);
    ctx.quadraticCurveTo(padX, padY + h, padX, padY + h - r);
    ctx.lineTo(padX, padY + r);
    ctx.quadraticCurveTo(padX, padY, padX + r, padY);
    ctx.closePath();

    ctx.fillStyle = 'rgba(4, 13, 33, 0.86)';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = accentHex || '#38bdf8';
    ctx.stroke();

    // Color dot indicator
    ctx.beginPath();
    ctx.arc(padX + 26, canvas.height / 2, 9, 0, Math.PI * 2);
    ctx.fillStyle = accentHex || '#38bdf8';
    ctx.fill();

    // Player name text
    ctx.font = '900 28px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    const label = playerName.trim().slice(0, 14) || 'Pembalap';
    ctx.fillText(label, padX + 46, canvas.height / 2 + 1, w - 62);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;

    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(0, 2.75, 0.25);
    sprite.scale.set(4.1, 1.08, 1);
    sprite.renderOrder = 8;
    return { sprite, texture };
  }

  private disposeOnlineRemoteEntry(remote: OnlineRemoteBoat): void {
    this.boatsGroup.remove(remote.agent.wrapper);
    remote.agent.assembly.dispose();
    remote.agent.driver.dispose();
    const wakeMat = remote.agent.wakeMesh.material as THREE.ShaderMaterial;
    const wakeIdx = this.wakeMats.indexOf(wakeMat);
    if (wakeIdx !== -1) this.wakeMats.splice(wakeIdx, 1);
    wakeMat.dispose();
    const shIdx = this.boatShadowMats.indexOf(remote.agent.boatShadowMat);
    if (shIdx !== -1) this.boatShadowMats.splice(shIdx, 1);
    remote.agent.boatShadowMat.dispose();
    remote.textures.hullSide.texture.dispose();
    remote.textures.sideBodon.texture.dispose();
    remote.textures.foredeck.texture.dispose();
    if (remote.textures.windshield.texture !== this.basePlayerTextures.windshield.texture) {
      remote.textures.windshield.texture.dispose();
    }
    remote.nameTexture.dispose();
    remote.nameSprite.material.dispose();
  }

  public clearOnlineRemotePlayers(): void {
    this.onlineRemotes.forEach((remote) => {
      this.disposeOnlineRemoteEntry(remote);
    });
    this.onlineRemotes.clear();
  }

  private spawnOnlineRemotePlayers(remotePlayers: OnlinePlayerInfo[]): void {
    this.clearOnlineRemotePlayers();

    for (const info of remotePlayers) {
      const catalogSpec = getBoatSpecById(info.boatId) ?? BOAT_CATALOG[0];
      const activeColor = info.boatColor || catalogSpec.defaultColor;
      const hasCustomOverride =
        activeColor.toLowerCase() !== catalogSpec.defaultColor.toLowerCase();
      const swatch = hasCustomOverride
        ? PAINT_SWATCHES.find((s) => s.primary.toLowerCase() === activeColor.toLowerCase())
        : undefined;
      const isLightPrimary = activeColor.toLowerCase() === '#f8fafc';
      const isDolphinsPhoto = !hasCustomOverride && catalogSpec.id === 'dolphins';

      const texBundle = createRivalTextureBundle(
        this.basePlayerTextures,
        {
          id: catalogSpec.id,
          name: catalogSpec.name,
          primaryColor: activeColor,
          secondaryColor: hasCustomOverride
            ? swatch?.dark ?? catalogSpec.secondaryColor
            : catalogSpec.secondaryColor,
          tertiaryColor: catalogSpec.tertiaryColor,
          darkColor: swatch?.dark ?? catalogSpec.darkColor,
          accentColor: swatch?.accent ?? catalogSpec.accentColor,
          hullTextColor: hasCustomOverride
            ? isLightPrimary
              ? '#0f172a'
              : '#ffffff'
            : catalogSpec.hullTextColor,
          hullTextStroke: hasCustomOverride
            ? isLightPrimary
              ? '#ffffff'
              : '#0f172a'
            : catalogSpec.hullTextStroke,
          colorPattern: hasCustomOverride ? 'solid' : catalogSpec.colorPattern,
          customLivery: isDolphinsPhoto ? 'dolphins_photo' : undefined,
          numberLabel: String(catalogSpec.engineHp),
        },
        this.maxAnisotropy
      );

      const assembly = buildSpeedboatModel(texBundle, this.isSoftwareGl, false);
      const seatPrimary = isDolphinsPhoto ? '#f8fafc' : activeColor;
      const seatSecondary = isDolphinsPhoto
        ? '#38bdf8'
        : hasCustomOverride
        ? swatch?.dark ?? catalogSpec.darkColor
        : catalogSpec.secondaryColor;
      const mats = assembly.materials;
      if (mats.whiteVinylMat instanceof THREE.MeshStandardMaterial) {
        mats.whiteVinylMat.color.set(seatPrimary);
      }
      if (mats.blueVinylMat instanceof THREE.MeshStandardMaterial) {
        mats.blueVinylMat.color.set(seatSecondary);
      }

      const agent = this.createAgent({
        id: info.id,
        name: info.name,
        color: activeColor,
        isPlayer: false,
        assembly,
        driverTheme: {
          helmetMain: activeColor,
          helmetStripe: isDolphinsPhoto ? '#f8fafc' : catalogSpec.accentColor,
          vestMain: activeColor,
          suitColor: isDolphinsPhoto ? '#0284c7' : catalogSpec.darkColor,
          visorColor: '#0a0f1c',
        },
        skill: 1,
        lane: 0,
        topSpeed: 28,
      });

      if (agent.headlightGlow) agent.headlightGlow.visible = this.isNightLights;
      agent.wakeUniforms.uNight.value = this.isNightLights ? 1.0 : 0.0;

      const { sprite, texture } = this.createPlayerNameSprite(info.name, activeColor);
      agent.wrapper.add(sprite);

      this.onlineRemotes.set(info.id, {
        playerId: info.id,
        boatId: catalogSpec.id,
        slotIndex: info.slotIndex,
        agent,
        textures: texBundle,
        nameSprite: sprite,
        nameTexture: texture,
        targetPos: new THREE.Vector3(),
        targetVel: new THREE.Vector3(),
        targetYaw: 0,
        targetPitch: 0,
        targetRoll: 0,
        targetSteer: 0,
        targetSpeed: 0,
        targetBoosting: false,
        targetCapsized: false,
        hasReceivedPacket: false,
        lastPacketAt: performance.now(),
      });
    }
  }

  public applyRemoteTelemetry(playerId: string, state: OnlineBoatTelemetry): void {
    const remote = this.onlineRemotes.get(playerId);
    if (!remote) return;
    if (
      !Number.isFinite(state.x) ||
      !Number.isFinite(state.z) ||
      !Number.isFinite(state.yaw)
    ) {
      return;
    }
    remote.targetPos.set(state.x, 0, state.z);
    remote.targetVel.set(
      Number.isFinite(state.vx) ? state.vx : 0,
      0,
      Number.isFinite(state.vz) ? state.vz : 0
    );
    remote.targetYaw = state.yaw;
    remote.targetPitch = Number.isFinite(state.pitch) ? state.pitch : 0;
    remote.targetRoll = Number.isFinite(state.roll) ? state.roll : 0;
    remote.targetSteer = Number.isFinite(state.steer) ? state.steer : 0;
    remote.targetSpeed = Number.isFinite(state.speedForward) ? state.speedForward : 0;
    remote.targetBoosting = Boolean(state.isBoosting);
    remote.targetCapsized = Boolean(state.isCapsized);
    remote.agent.lap = Number.isFinite(state.lap) ? state.lap : remote.agent.lap;
    remote.agent.totalProgress = Number.isFinite(state.totalProgress)
      ? state.totalProgress
      : remote.agent.totalProgress;
    if (state.finished && !remote.agent.finished) {
      remote.agent.finished = true;
      if (state.finishTimeMs !== null && Number.isFinite(state.finishTimeMs)) {
        remote.agent.finishTimeMs = state.finishTimeMs;
      }
    }
    if (!remote.hasReceivedPacket) {
      remote.hasReceivedPacket = true;
      remote.agent.pos.copy(remote.targetPos);
      remote.agent.yaw = remote.targetYaw;
    }
    remote.lastPacketAt = performance.now();
  }

  public markRemotePlayerFinished(playerId: string, finishTimeMs: number): void {
    const remote = this.onlineRemotes.get(playerId);
    if (!remote) return;
    remote.agent.finished = true;
    remote.agent.finishTimeMs = finishTimeMs;
    remote.agent.totalProgress = this.activeLaps + 100 - finishTimeMs * 0.00001;
  }

  public removeRemotePlayer(playerId: string): void {
    const remote = this.onlineRemotes.get(playerId);
    if (!remote) return;
    this.disposeOnlineRemoteEntry(remote);
    this.onlineRemotes.delete(playerId);
  }

  /**
   * Builds a subdivided 3D wake ribbon mesh extending behind the rear outboard propeller.
   * UV.x in [0..1] spans port-to-starboard; UV.y in [0..1] spans from propeller stern to wake tail.
   */
  private createPropellerWakeGeometry(isSoftwareGl: boolean): THREE.BufferGeometry {
    const segX = isSoftwareGl ? 14 : 20;
    const segZ = isSoftwareGl ? 22 : 30;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iz = 0; iz <= segZ; iz++) {
      const v = iz / segZ; // 0 = right behind propeller, 1 = far wake tail
      const halfW = 0.85 + Math.pow(v, 0.88) * 4.75;
      const z = -2.48 - v * 20.5;
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        const xNorm = u * 2 - 1;
        positions.push(xNorm * halfW, 0, z);
        uvs.push(u, v);
      }
    }

    const row = segX + 1;
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * row + ix;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * GPU-animated 3D propeller-wash boil, rooster-tail wave crest, and twin diverging
   * Kelvin V-wake waves driven continuously by engine spin RPM, speed, steering & nitro.
   */
  private createPropellerWakeMaterial(): {
    material: THREE.ShaderMaterial;
    uniforms: BoatAgent['wakeUniforms'];
  } {
    const uniforms: BoatAgent['wakeUniforms'] = {
      uTime: { value: 0 },
      uSpeed: { value: 0 },
      uRpm: { value: 0.28 },
      uSteer: { value: 0 },
      uBoost: { value: 0 },
      uNight: { value: this.isNightLights ? 1.0 : 0.0 },
      uSunDir: { value: this.currentSunDir.clone() },
      uSunColor: { value: this.currentSunColor.clone() },
    };

    const material = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uSpeed;
        uniform float uRpm;
        uniform float uSteer;
        uniform float uBoost;

        varying vec2 vUv;
        varying float vWaveH;
        varying float vPropJet;
        varying float vRidge;
        varying float vIdleRing;
        varying vec3 vWorldPos;

        void main() {
          vUv = uv;
          float u = uv.x;
          float v = uv.y;
          float xNorm = u * 2.0 - 1.0;
          float absX = abs(xNorm);

          // Wake trails further and wider as speedboat speed & RPM build
          float activeLen = mix(0.26, 1.0, clamp(uSpeed * 0.92 + uBoost * 0.28, 0.0, 1.0));
          float halfW = (0.85 + pow(v, 0.88) * 4.75) * mix(0.58, 1.0, activeLen);
          float zPos = -2.48 - v * 20.5 * activeLen;

          // Curve wake tail naturally with turn radius
          float curveX = uSteer * v * v * (4.1 * activeLen);
          float xPos = xNorm * halfW + curveX;

          // 1. Central boiling propeller jet & rooster-tail arch directly behind outboard motor
          float flowRate = 10.5 + uRpm * 14.5 + uBoost * 8.0;
          float propJetMask = exp(-xNorm * xNorm * 12.5) * smoothstep(0.0, 0.055, v) * exp(-v * 2.25);
          float propChurn = sin(v * 42.0 - uTime * flowRate + sin(xNorm * 8.0) * 1.2) * 0.5 + 0.5;
          float propWave = propJetMask * (0.20 + uSpeed * 0.42 + uBoost * 0.24) * (0.55 + 0.45 * propChurn);

          // 2. Twin diverging Kelvin V-wake wave crests rolling outward from stern
          float ridgeCenter = 0.20 + v * 0.56;
          float ridgeDist = abs(absX - ridgeCenter);
          float ridgeMask = exp(-ridgeDist * ridgeDist * 26.0) * smoothstep(0.0, 0.09, v) * (1.0 - v * 0.78);
          float ridgeSwell = sin(v * 28.0 - absX * 11.0 - uTime * (6.5 + uSpeed * 11.5)) * 0.5 + 0.5;
          float vWakeWave = ridgeMask * (0.14 + uSpeed * 0.34 + uBoost * 0.14) * (0.52 + 0.48 * ridgeSwell);

          // 3. Concentric spinning-propeller ripple rings right behind motor (visible even at idle/low speed)
          float rProp = length(vec2(xNorm * 1.35, v * 5.2));
          float ringWave = sin(rProp * 16.0 - uTime * (8.0 + uRpm * 10.0)) * 0.5 + 0.5;
          float idleMask = exp(-rProp * 1.55) * smoothstep(0.0, 0.04, v);
          float idleWave = idleMask * ringWave * (0.10 + uRpm * 0.12);

          float totalH = propWave + vWakeWave + idleWave;
          vWaveH = totalH;
          vPropJet = propJetMask * (0.5 + 0.5 * propChurn);
          vRidge = ridgeMask * (0.55 + 0.45 * ridgeSwell);
          vIdleRing = idleMask * ringWave;

          vec3 transformed = vec3(xPos, totalH, zPos);
          vec4 wp = modelMatrix * vec4(transformed, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uSpeed;
        uniform float uRpm;
        uniform float uBoost;
        uniform float uNight;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;

        varying vec2 vUv;
        varying float vWaveH;
        varying float vPropJet;
        varying float vRidge;
        varying float vIdleRing;
        varying vec3 vWorldPos;

        // Lightweight procedural churning water-foam turbulence
        float foamNoise(vec2 p) {
          float n1 = sin(p.x * 3.7 + p.y * 2.9) * cos(p.x * 2.3 - p.y * 4.1);
          float n2 = sin(p.x * 8.1 - p.y * 6.7 + n1 * 1.6) * 0.5;
          float n3 = cos(p.x * 14.3 + p.y * 12.1 - n2 * 1.4) * 0.25;
          return clamp(0.52 + 0.34 * n1 + 0.22 * n2 + 0.16 * n3, 0.0, 1.0);
        }

        void main() {
          float u = vUv.x;
          float v = vUv.y;
          float xNorm = u * 2.0 - 1.0;
          float absX = abs(xNorm);

          float flow = uTime * (2.6 + uRpm * 3.8 + uBoost * 1.8);
          // Counter-swirling vortex distortion right behind the spinning 3-blade propeller
          float swirl = sin(v * 18.0 - flow * 2.4) * exp(-absX * 3.0) * 0.28;
          vec2 fUv1 = vec2((xNorm + swirl) * 3.8, v * 9.5 - flow);
          vec2 fUv2 = vec2((xNorm - swirl * 0.7) * 7.2, v * 16.0 - flow * 1.45);
          float turb = foamNoise(fUv1) * 0.62 + foamNoise(fUv2) * 0.38;

          // Central aerated prop-wash foam stream
          float centerFoam = exp(-xNorm * xNorm * 9.5) * smoothstep(0.0, 0.05, v) * pow(1.0 - v, 0.95);
          // Outward-curling V-wake whitewater ridges
          float ridgeFoam = vRidge * (0.65 + 0.65 * turb);
          // Concentric spinning motor ripple foam right behind stern
          float propRings = vIdleRing * (0.55 + 0.45 * turb);
          // Aerated turquoise wake trough between the twin V-arms
          float innerTrough = smoothstep(0.92, 0.15, absX) * smoothstep(0.0, 0.08, v) * pow(1.0 - v, 1.15);

          float energy = clamp(0.32 + uSpeed * 0.78 + uBoost * 0.32, 0.32, 1.35);
          float whiteMask = clamp(
            (centerFoam * (0.62 + 0.68 * turb) + ridgeFoam * 0.95 + propRings * 0.72 + vPropJet * 0.75) * energy,
            0.0,
            1.0
          );
          float crispCrest = smoothstep(0.28, 0.78, whiteMask);

          // Day vs Night natural marine water & foam palette + sun-tinted aerated crests
          vec3 aquaDay = vec3(0.14, 0.56, 0.68);
          vec3 aquaNight = vec3(0.06, 0.19, 0.30);
          vec3 foamDay = mix(vec3(0.92, 0.98, 1.0), uSunColor * 1.08, 0.34);
          vec3 foamNight = vec3(0.56, 0.72, 0.88);
          vec3 boostTint = vec3(0.66, 0.96, 1.0);

          vec3 baseAqua = mix(aquaDay, aquaNight, uNight);
          vec3 crestFoam = mix(foamDay, foamNight, uNight);
          crestFoam = mix(crestFoam, boostTint, uBoost * 0.28);

          vec3 color = mix(baseAqua, crestFoam, crispCrest);

          // Directional sunlight specular shimmer & backlit foam sparkle on churning wave peaks
          vec3 vDir = normalize(cameraPosition - vWorldPos);
          vec3 hVec = normalize(uSunDir + vDir);
          vec3 approxN = normalize(vec3((turb - 0.5) * 0.65, 1.0, (vWaveH - 0.18) * 0.8));
          float sunGlint = pow(max(dot(approxN, hVec), 0.0), 42.0) * smoothstep(0.12, 0.62, whiteMask);
          float backScatter = pow(max(dot(-vDir, uSunDir), 0.0), 3.0) * smoothstep(0.20, 0.55, vWaveH);
          color += uSunColor * (sunGlint * 0.68 + backScatter * 0.26);

          // Smooth feathered fade on all borders (zero hard edges)
          float edgeX = smoothstep(1.0, 0.68, absX);
          float startFade = smoothstep(0.0, 0.045, v);
          float tailFade = smoothstep(1.0, 0.32, v);

          float alpha = (innerTrough * 0.34 * clamp(0.25 + uSpeed * 0.85, 0.0, 1.0) + whiteMask * 0.86)
            * edgeX * startFade * tailFade;
          alpha = clamp(alpha, 0.0, 0.94);

          if (alpha < 0.015) discard;
          gl_FragColor = vec4(color, alpha);
        }
      `,
    });

    return { material, uniforms };
  }

  public setVibrationEnabled(enabled: boolean): void {
    this.vibrationEnabled = enabled;
  }

  public setPhase(phase: RacePhase): void {
    this.phase = phase;
    if (phase === 'splash' || phase === 'menu') {
      this.clearOnlineRemotePlayers();
      this.localOnlineDisplayName = null;
      this.audio.stopCommentary();
      this.audio.setBgmMode('menu');
      this.audio.updateEngine(0, 0, false, false);
      this.setRivalsVisible(true);
      this.placeGridLineup();
    } else if (phase === 'garage') {
      this.clearOnlineRemotePlayers();
      this.localOnlineDisplayName = null;
      this.audio.stopCommentary();
      this.audio.setBgmMode('ambient');
      this.audio.updateEngine(0, 0, false, false);
      this.setRivalsVisible(false);
      this.placeGarageShowcase();
    }
  }

  public rotateGarageCamera(deltaYaw: number): void {
    this.garageAutoSpin = false;
    this.garageOrbitAngle += deltaYaw;
  }

  public setGpsWaypoint(landmark: { name: string; x: number; z: number } | null): void {
    this.gpsTarget = landmark;
    if (landmark) {
      this.world.setGpsWaypoint(landmark.x, landmark.z);
    } else {
      this.world.setGpsWaypoint(null, null);
    }
  }

  public teleportPlayerTo(x: number, z: number): void {
    const player = this.agents[0];
    const closest = this.world.findClosestTrackSample(x, z);
    player.pos.set(x, 0, z);
    player.vel.set(0, 0, 0);
    player.speedForward = 0;
    player.closestSampleIdx = closest.index;
    player.yaw = Math.atan2(closest.sample.tangent.x, closest.sample.tangent.z);
    player.wrapper.position.set(x, -0.18, z);
    player.wrapper.rotation.set(0, player.yaw, 0);
    this.cameraInitialized = false;
  }

  private setRivalsVisible(visible: boolean): void {
    for (let i = 1; i < this.agents.length; i++) {
      this.agents[i].wrapper.visible = visible;
    }
  }

  private placeGarageShowcase(): void {
    const player = this.agents[0];
    const s = this.world.samples[0];
    player.pos.copy(s.pos);
    player.pos.y = 0;
    player.vel.set(0, 0, 0);
    player.speedForward = 0;
    player.yaw = Math.atan2(s.tangent.x, s.tangent.z);
    player.wrapper.position.set(player.pos.x, -0.16, player.pos.z);
    player.wrapper.rotation.set(0, player.yaw, 0);
    player.tiltGroup.rotation.set(0, 0, 0);
    player.driver.root.visible = true;
    // Frame 3/4 Starboard flank immediately so the hull color combination & hull name stand out cleanly
    this.garageOrbitAngle = 1.25;
    this.garageAutoSpin = true;
  }

  public placeGridLineup(): void {
    const nSamples = this.world.samples.length;
    // Line up racing speedboats SIDE-BY-SIDE in one clean straight row right at the Start Line!
    const startLineIdx = (nSamples - 2) % nSamples;
    const startLineSample = this.world.samples[startLineIdx];
    const sideBySideLanes = [-4.2, 4.2, -12.2, 12.2];
    const maxOnlineSpread = Math.min(10.6, Math.max(7.0, startLineSample.halfWidth * 0.52));
    // Center-out 5-lane lineup so Host & Friends start in open center water well clear of piers & hills
    const onlineFiveLanes = [
      0,
      -maxOnlineSpread * 0.5,
      maxOnlineSpread * 0.5,
      -maxOnlineSpread,
      maxOnlineSpread,
    ];
    const isOnline = this.activeMode === 'online_multiplayer';

    const resetAgentAtLane = (a: BoatAgent, lateral: number) => {
      const safeLateral = Number.isFinite(lateral) ? lateral : 0;
      a.pos
        .copy(startLineSample.pos)
        .addScaledVector(startLineSample.right, safeLateral);
      a.pos.y = 0;
      a.vel.set(0, 0, 0);
      a.yaw = Math.atan2(startLineSample.tangent.x, startLineSample.tangent.z);
      a.angularVel = 0;
      a.speedForward = 0;
      a.steerVisual = 0;
      a.pitchVisual = 0;
      a.rollVisual = 0;
      a.nitro = 40;
      a.health = 100;
      a.boostPadTimer = 0;
      a.isBoosting = false;
      a.bumpCooldown = 0;
      a.capsizeTimer = 0;
      a.capsizeDir = 1;
      a.capsizeCooldown = 0;

      a.closestSampleIdx = startLineIdx;
      a.nextCheckpoint = 1;
      a.checkpointsCleared = 0;
      a.lap = 1;
      a.lapStartMs = 0;
      a.bestLapMs = null;
      a.finished = false;
      a.finishTimeMs = null;
      a.totalProgress = -2 / nSamples;

      a.wrapper.position.set(a.pos.x, -0.18, a.pos.z);
      a.wrapper.rotation.set(0, a.yaw, 0);
      a.tiltGroup.rotation.set(0, 0, 0);
    };

    const safeLocalSlot = Number.isFinite(this.localOnlineSlotIndex)
      ? Math.abs(Math.floor(this.localOnlineSlotIndex)) % onlineFiveLanes.length
      : 0;

    this.agents.forEach((a, i) => {
      const lateral =
        isOnline && i === 0
          ? onlineFiveLanes[safeLocalSlot]
          : sideBySideLanes[i % sideBySideLanes.length];
      resetAgentAtLane(a, lateral);
    });

    if (isOnline) {
      this.onlineRemotes.forEach((remote) => {
        const safeRemoteSlot = Number.isFinite(remote.slotIndex)
          ? Math.abs(Math.floor(remote.slotIndex)) % onlineFiveLanes.length
          : 1;
        const lateral = onlineFiveLanes[safeRemoteSlot];
        resetAgentAtLane(remote.agent, lateral);
        remote.targetPos.copy(remote.agent.pos);
        remote.targetVel.set(0, 0, 0);
        remote.targetYaw = remote.agent.yaw;
        remote.targetPitch = 0;
        remote.targetRoll = 0;
        remote.targetSteer = 0;
        remote.targetSpeed = 0;
        remote.targetBoosting = false;
        remote.targetCapsized = false;
        remote.hasReceivedPacket = false;
      });
    }

    for (let i = 0; i < this.world.boostPads.length; i++) {
      this.world.boostPads[i].cooldown = 0;
      this.world.boostPads[i].mesh.visible = true;
    }

    this.raceElapsedMs = 0;
    this.boostBannerTimer = 0;
    this.lapBannerText = null;
    this.lapBannerTimer = 0;
    this.wrongWay = false;
    this.prizeEarned = 0;
    this.challengePassed = false;
    this.cameraInitialized = false;

    for (let i = 0; i < this.particles.length; i++) {
      this.particles[i].active = false;
      this.sprayDummy.position.set(0, -50, 0);
      this.sprayDummy.scale.setScalar(0.001);
      this.sprayDummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, this.sprayDummy.matrix);
    }
    this.sprayMesh.instanceMatrix.needsUpdate = true;
  }

  public loadTrack(trackId: number): void {
    const clamped = Math.max(1, Math.min(100, Math.round(trackId)));
    if (this.world.activeTrackId !== clamped) {
      this.world.loadTrack(clamped);
    }
    this.placeGridLineup();
  }

  public startSession(opts: RaceStartOptions): void {
    this.audio.unlock();
    this.activeMode = opts.mode;
    this.activeLaps = opts.laps;
    this.activeDifficulty = opts.difficulty;
    this.activeEventId = opts.eventId;

    // Resolve unique track blueprint ID: explicit trackId, Career event track, or active track
    const careerTrackMap: Record<string, number> = {
      career_1_sunrise: 1,
      career_2_dam_sprint: 2,
      career_3_sunset_cup: 3,
      career_4_monsoon: 4,
      career_5_night_finals: 5,
    };
    const resolvedTrackId =
      opts.trackId ??
      (opts.eventId && careerTrackMap[opts.eventId] ? careerTrackMap[opts.eventId] : this.world.activeTrackId);

    this.activeTrackId = resolvedTrackId;
    if (this.world.activeTrackId !== resolvedTrackId) {
      this.world.loadTrack(resolvedTrackId);
    }

    this.activeEventTitle = opts.eventTitle ?? this.getModeDefaultTitle(opts.mode);
    this.activeRewards = {
      first: opts.rewardFirst ?? 2500,
      second: opts.rewardSecond ?? 1500,
      third: opts.rewardThird ?? 900,
    };

    const isOnline = opts.mode === 'online_multiplayer' && Boolean(opts.onlineConfig);
    const isSoloMode =
      opts.mode === 'free_roam' ||
      opts.mode === 'time_trial' ||
      opts.mode === 'challenge' ||
      opts.mode === 'practice';

    if (isOnline && opts.onlineConfig) {
      this.localOnlineSlotIndex = opts.onlineConfig.localSlotIndex;
      this.localOnlineDisplayName = opts.onlineConfig.localPlayerName;
      this.onlineTelemetryAccum = 0;
      this.setRivalsVisible(false);
      this.spawnOnlineRemotePlayers(opts.onlineConfig.remotePlayers);
    } else {
      this.localOnlineSlotIndex = 0;
      this.localOnlineDisplayName = null;
      this.clearOnlineRemotePlayers();
      this.setRivalsVisible(!isSoloMode);
    }
    this.placeGridLineup();

    // Scale AI rival speed according to difficulty, track number (1..100), & player's boat tier
    if (!isOnline) {
      const diffMult = DIFFICULTY_MULTIPLIER[this.activeDifficulty];
      const trackBonus = resolvedTrackId ? 1 + Math.min(0.14, (resolvedTrackId - 1) * 0.0014) : 1;
      const playerRefSpeed = this.agents[0].topSpeedMs;
      for (let i = 1; i < this.agents.length; i++) {
        const spec = RIVAL_SPECS[i - 1];
        this.agents[i].aiBaseTopSpeed = Math.max(
          21,
          playerRefSpeed * (0.93 + (spec.skill - 0.87) * 0.7) * diffMult * trackBonus
        );
        this.agents[i].topSpeedMs = this.agents[i].aiBaseTopSpeed;
      }
    }

    this.audio.playEngineStarter();
    this.lastTrackedRank = isOnline
      ? 1 + this.onlineRemotes.size
      : isSoloMode
      ? 1
      : this.agents.length;
    this.rankChangeGraceTimer = 3.8;
    this.wasPlayerBoosting = false;
    this.wasWrongWay = false;
    const playerBoatName = this.agents[0].name;

    if (opts.mode === 'free_roam' || opts.mode === 'practice') {
      this.phase = 'racing';
      this.countdownTimer = 0;
      this.startLightGreenTimer = 0;
      this.startLightState = 'off';
      this.world.setStartLightState('off');
      this.audio.setBgmMode('ambient');
      this.lapBannerText =
        opts.mode === 'free_roam'
          ? 'JELAJAH BEBAS BENDUNG LOGUNG'
          : 'MODE LATIHAN SPEEDBOAT';
      this.lapBannerTimer = 2.4;
      this.audio.speakCommentary('free_roam_start', { boatName: playerBoatName });
    } else {
      this.phase = 'countdown';
      this.countdownTimer = opts.onlineConfig?.countdownSeconds ?? 3.2;
      this.lastCountdownInt = 4;
      this.startLightGreenTimer = 0;
      this.startLightState = 'red';
      this.world.setStartLightState('red');
      this.cameraInitialized = false;
      this.cameraRollSmooth = 0;
      this.cameraSteerLead = 0;
      this.cameraShakeEnergy = 0;
      this.finishOrbitAngle = 0.55;
      this.audio.setBgmMode('race');
      this.audio.speakCommentary('countdown_intro', { boatName: playerBoatName });
    }
  }

  private getModeDefaultTitle(mode: GameMode): string {
    switch (mode) {
      case 'career':
        return 'Career Mode · BENDUNG LOGUNG';
      case 'championship':
        return 'Championship Cup Kudus';
      case 'time_trial':
        return 'Time Trial · Rekor Waktu';
      case 'free_roam':
        return 'Free Roam · Jelajah BENDUNG LOGUNG';
      case 'challenge':
        return 'Challenge · Sprint 8 Checkpoint';
      case 'practice':
        return 'Practice · Latihan Kemudi';
      case 'online_multiplayer':
        return 'Mabar Online · BENDUNG LOGUNG';
      default:
        return 'Quick Race · BENDUNG LOGUNG';
    }
  }

  public restartCurrentSession(): void {
    this.startSession({
      mode: this.activeMode,
      laps: this.activeLaps,
      difficulty: this.activeDifficulty,
      eventId: this.activeEventId,
      eventTitle: this.activeEventTitle,
      rewardFirst: this.activeRewards.first,
      rewardSecond: this.activeRewards.second,
      rewardThird: this.activeRewards.third,
    });
  }

  public setPaused(paused: boolean): void {
    if (paused && (this.phase === 'racing' || this.phase === 'countdown')) {
      this.phase = 'paused';
      this.audio.stopCommentary();
      this.audio.updateEngine(0, 0, false, false);
    } else if (!paused && this.phase === 'paused') {
      this.phase = this.countdownTimer > 0 ? 'countdown' : 'racing';
    }
  }

  public getPhase(): RacePhase {
    return this.phase;
  }

  public getPlayerPosition(): THREE.Vector3 {
    return this.agents[0].pos;
  }

  public resetPlayerToTrack(): void {
    if (this.phase !== 'racing') return;
    const player = this.agents[0];
    const sample = this.world.samples[player.closestSampleIdx];
    const wasCapsized = player.capsizeTimer > 0;
    player.pos.copy(sample.pos);
    player.pos.y = 0;
    player.yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
    player.angularVel = 0;
    player.capsizeTimer = 0;
    player.capsizeCooldown = 2.4;
    player.rollVisual = 0;
    player.pitchVisual = 0;
    player.tiltGroup.rotation.set(0, 0, 0);
    if (wasCapsized) {
      // Immediately launch back into the race at cruising momentum!
      const launchSpeed = 13.0;
      player.vel.set(sample.tangent.x * launchSpeed, 0, sample.tangent.z * launchSpeed);
      player.speedForward = launchSpeed;
    } else {
      player.vel.set(0, 0, 0);
      player.speedForward = 0;
    }
  }

  public step(
    dtRaw: number,
    input: RaceControlInput,
    camera: THREE.PerspectiveCamera,
    cameraMode: RaceCameraMode
  ): void {
    const dt = Math.min(dtRaw, 0.05);
    this.simTime += dt;

    if (this.phase === 'paused') {
      this.audio.updateEngine(0, 0, false, false);
      return;
    }

    if (this.boostBannerTimer > 0) this.boostBannerTimer = Math.max(0, this.boostBannerTimer - dt);
    if (this.lapBannerTimer > 0) {
      this.lapBannerTimer = Math.max(0, this.lapBannerTimer - dt);
      if (this.lapBannerTimer <= 0) this.lapBannerText = null;
    }

    // Countdown sequence + Overhead Red -> Yellow -> Green Start Lights
    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const countInt = Math.ceil(this.countdownTimer);
      if (countInt < this.lastCountdownInt && countInt >= 1 && countInt <= 3) {
        this.lastCountdownInt = countInt;
        this.audio.playCountdownTone(false);
      }
      const nextLight: StartLightState = countInt >= 3 ? 'red' : 'yellow';
      if (nextLight !== this.startLightState) {
        this.startLightState = nextLight;
        this.world.setStartLightState(nextLight);
      }
      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        this.startLightGreenTimer = 1.9;
        this.startLightState = 'green';
        this.world.setStartLightState('green');
        this.audio.playCountdownTone(true);
        this.audio.speakCommentary('race_go', { boatName: this.agents[0].name });
        this.lapBannerText =
          this.activeMode === 'challenge'
            ? 'TANTANGAN! LEWATI 8 CHECKPOINT!'
            : `GAS! PUTARAN 1 / ${this.activeLaps}`;
        this.lapBannerTimer = 2.0;
      }
    } else if (this.phase === 'racing') {
      if (this.startLightGreenTimer > 0) {
        this.startLightGreenTimer = Math.max(0, this.startLightGreenTimer - dt);
        if (this.startLightGreenTimer <= 0 && this.startLightState !== 'off') {
          this.startLightState = 'off';
          this.world.setStartLightState('off');
        }
      }
      this.raceElapsedMs += dt * 1000;
      if (this.activeMode === 'challenge' && this.raceElapsedMs >= this.challengeLimitMs) {
        this.finishSession(false);
      }
    } else if (this.startLightState !== 'off') {
      this.startLightGreenTimer = 0;
      this.startLightState = 'off';
      this.world.setStartLightState('off');
    }

    const player = this.agents[0];
    const showRaceBeacon =
      this.phase === 'racing' &&
      this.activeMode !== 'free_roam' &&
      this.activeMode !== 'practice';
    this.world.update(this.simTime, dt, player.nextCheckpoint, showRaceBeacon, player.pos);

    const isOnline = this.activeMode === 'online_multiplayer';
    const isSolo =
      this.activeMode === 'free_roam' ||
      this.activeMode === 'time_trial' ||
      this.activeMode === 'challenge' ||
      this.activeMode === 'practice';

    // Step boats
    if (this.phase === 'splash' || this.phase === 'menu') {
      // Keep all 4 racing speedboats lined up abreast right at the Start Line gently bobbing on the lake!
      for (let i = 0; i < this.agents.length; i++) {
        this.updateIdleBob(this.agents[i], dt);
      }
    } else if (this.phase === 'garage') {
      this.updateIdleBob(player, dt);
      if (this.garageAutoSpin) {
        this.garageOrbitAngle += dt * 0.35;
      }
    } else {
      for (let i = 0; i < this.agents.length; i++) {
        const a = this.agents[i];
        if (!a.isPlayer && (isSolo || isOnline)) continue;

        if (this.phase === 'racing' || (this.phase === 'finished' && !a.isPlayer)) {
          if (a.capsizeCooldown > 0) a.capsizeCooldown = Math.max(0, a.capsizeCooldown - dt);
          if (a.capsizeTimer > 0) {
            this.stepCapsizeRecovery(a, dt);
          } else {
            if (a.isPlayer && !a.finished) {
              this.stepBoatPhysics(a, input, dt, true);
            } else {
              const aiInput = this.computeAiInput(a, dt);
              this.stepBoatPhysics(a, aiInput, dt, false);
            }
            this.checkBoostPads(a);
            this.checkFloatingLogCollisions(a);
          }
          if (this.activeMode !== 'free_roam') {
            this.updateProgressAndCheckpoints(a);
          }
        } else if (this.phase === 'finished' && a.isPlayer) {
          const coastInput = this.computeAiInput(a, dt);
          coastInput.throttle *= 0.45;
          coastInput.boost = false;
          this.stepBoatPhysics(a, coastInput, dt, false);
        } else {
          this.updateIdleBob(a, dt);
        }
      }

      if (isOnline) {
        this.stepOnlineRemoteBoats(dt);
        this.onlineTelemetryAccum += dt;
        if (this.onlineTelemetryAccum >= 0.05) {
          this.onlineTelemetryAccum = 0;
          this.onOnlineTelemetry?.({
            x: Number(player.pos.x.toFixed(2)),
            z: Number(player.pos.z.toFixed(2)),
            yaw: Number(player.yaw.toFixed(3)),
            vx: Number(player.vel.x.toFixed(2)),
            vz: Number(player.vel.z.toFixed(2)),
            speedForward: Number(player.speedForward.toFixed(2)),
            steer: Number(player.steerVisual.toFixed(2)),
            pitch: Number(player.pitchVisual.toFixed(3)),
            roll: Number(player.rollVisual.toFixed(3)),
            isBoosting: player.isBoosting,
            isCapsized: player.capsizeTimer > 0,
            lap: player.lap,
            totalProgress: Number(player.totalProgress.toFixed(4)),
            finished: player.finished,
            finishTimeMs: player.finishTimeMs !== null ? Math.round(player.finishTimeMs) : null,
          });
        }
      }
    }

    // Boat-to-boat collision when rivals or online friends are active
    if (this.phase === 'racing') {
      if (isOnline) {
        this.resolveOnlinePlayerCollisions();
      } else if (!isSolo) {
        this.resolveBoatCollisions();
      }
    }

    // Live Indonesian Sportscaster triggers (overtakes, nitro surge, wrong way)
    if (this.phase === 'racing') {
      if (this.rankChangeGraceTimer > 0) {
        this.rankChangeGraceTimer = Math.max(0, this.rankChangeGraceTimer - dt);
      }

      if (!isSolo) {
        let currentRank = 1;
        if (isOnline) {
          this.onlineRemotes.forEach((remote) => {
            if (remote.agent.totalProgress > player.totalProgress) {
              currentRank++;
            }
          });
        } else {
          for (let i = 1; i < this.agents.length; i++) {
            if (this.agents[i].totalProgress > player.totalProgress) {
              currentRank++;
            }
          }
        }
        if (this.rankChangeGraceTimer <= 0 && currentRank !== this.lastTrackedRank) {
          if (currentRank === 1 && this.lastTrackedRank > 1) {
            this.audio.speakCommentary('overtake_lead', {
              boatName: player.name,
              rank: 1,
            });
          } else if (currentRank < this.lastTrackedRank) {
            this.audio.speakCommentary('overtake_up', {
              boatName: player.name,
              rank: currentRank,
            });
          } else if (currentRank > this.lastTrackedRank) {
            this.audio.speakCommentary('overtake_down', {
              boatName: player.name,
              rank: currentRank,
            });
          }
        }
        this.lastTrackedRank = currentRank;
      }

      if (player.isBoosting && !this.wasPlayerBoosting && player.nitro > 18) {
        this.audio.speakCommentary('nitro_surge', { boatName: player.name });
      }
      this.wasPlayerBoosting = player.isBoosting;

      if (this.wrongWay && !this.wasWrongWay && this.activeMode !== 'free_roam') {
        this.audio.speakCommentary('wrong_way', { boatName: player.name });
      }
      this.wasWrongWay = this.wrongWay;
    }

    // Engine Audio Modulation
    if (this.phase === 'racing' || this.phase === 'countdown') {
      const speedRatio = Math.abs(player.speedForward) / player.topSpeedMs;
      const activeThrottle = this.phase === 'countdown' ? input.throttle * 0.45 : input.throttle;
      this.audio.updateEngine(speedRatio, activeThrottle, player.isBoosting, true);
    } else {
      this.audio.updateEngine(0, 0, false, false);
    }

    this.updateSprayParticles(dt);
    this.updateCamera(camera, cameraMode, dt);
  }

  private computeAiInput(a: BoatAgent, dt: number): RaceControlInput {
    const nSamples = this.world.samples.length;
    a.aiLaneTimer -= dt;
    if (a.aiLaneTimer <= 0) {
      a.aiLaneTimer = 2.4 + Math.random() * 2.8;
      const maxLane = this.world.samples[a.closestSampleIdx].halfWidth * 0.52;
      a.aiLaneTarget = (Math.random() * 2 - 1) * maxLane;
    }
    a.aiLaneOffset = THREE.MathUtils.lerp(a.aiLaneOffset, a.aiLaneTarget, dt * 0.9);

    // Subtle AI obstacle dodging when a floating wooden log sits directly ahead in its lane
    const fwdX = Math.sin(a.yaw);
    const fwdZ = Math.cos(a.yaw);
    const rightX = Math.cos(a.yaw);
    const rightZ = -Math.sin(a.yaw);
    for (let i = 0; i < this.world.floatingLogs.length; i++) {
      const log = this.world.floatingLogs[i];
      const dx = log.position.x - a.pos.x;
      const dz = log.position.z - a.pos.z;
      const aheadDist = dx * fwdX + dz * fwdZ;
      if (aheadDist > 2 && aheadDist < 24) {
        const latDist = dx * rightX + dz * rightZ;
        if (Math.abs(latDist) < log.halfLength + 2.4) {
          a.aiLaneOffset += (latDist >= 0 ? -1 : 1) * dt * 11.5;
        }
      }
    }

    const lookIdx = (a.closestSampleIdx + 9) % nSamples;
    const lookSample = this.world.samples[lookIdx];
    this.tmpTarget
      .copy(lookSample.pos)
      .addScaledVector(lookSample.right, a.aiLaneOffset);

    const dx = this.tmpTarget.x - a.pos.x;
    const dz = this.tmpTarget.z - a.pos.z;
    const desiredYaw = Math.atan2(dx, dz);

    let yawDiff = desiredYaw - a.yaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

    const steer = THREE.MathUtils.clamp(yawDiff * 1.95, -1, 1);

    const player = this.agents[0];
    const gap = player.totalProgress - a.totalProgress;
    let paceFactor = a.aiSkill;
    if (this.phase === 'racing') {
      if (gap > 0.14) paceFactor = Math.min(1.08, paceFactor + 0.09);
      else if (gap < -0.18) paceFactor = Math.max(0.75, paceFactor - 0.11);
    }

    const cornerThrottle = Math.abs(yawDiff) > 0.55 ? 0.72 : 1.0;
    const throttle = THREE.MathUtils.clamp(paceFactor * cornerThrottle, 0.55, 1.0);
    const boost =
      this.phase === 'racing' && a.nitro > 68 && Math.abs(yawDiff) < 0.18 && gap > 0.03;

    return { throttle, brake: 0, steer, boost };
  }

  private stepBoatPhysics(
    a: BoatAgent,
    input: RaceControlInput,
    dt: number,
    allowDamageAndAlerts: boolean
  ): void {
    if (a.bumpCooldown > 0) a.bumpCooldown -= dt;
    if (a.boostPadTimer > 0) a.boostPadTimer = Math.max(0, a.boostPadTimer - dt);

    const manualBoost = input.boost && a.nitro > 1;
    if (manualBoost) {
      a.nitro = Math.max(0, a.nitro - dt * a.nitroDrainRate);
    } else if (!a.isPlayer) {
      a.nitro = Math.min(100, a.nitro + dt * 2.2);
    }
    a.isBoosting = manualBoost;

    const sinY = Math.sin(a.yaw);
    const cosY = Math.cos(a.yaw);
    this.tmpFwd.set(sinY, 0, cosY);
    this.tmpRight.set(cosY, 0, -sinY);

    let vFwd = a.vel.x * this.tmpFwd.x + a.vel.z * this.tmpFwd.z;
    let vLat = a.vel.x * this.tmpRight.x + a.vel.z * this.tmpRight.z;

    const boostBonus = a.isBoosting ? 1.26 : 1.0;
    const effectiveTop = a.topSpeedMs * boostBonus;
    const effectiveThrottle = manualBoost ? Math.max(input.throttle, 1.0) : input.throttle;
    const thrustAccel = (a.isBoosting ? a.accelPower * 1.52 : a.accelPower) * effectiveThrottle;
    const brakeAccel = input.brake * 15.0;

    vFwd += thrustAccel * dt;
    if (input.brake > 0) {
      if (vFwd > 0.5) {
        vFwd = Math.max(0, vFwd - brakeAccel * dt);
      } else {
        vFwd = Math.max(-6.5, vFwd - brakeAccel * 0.55 * dt);
      }
    }

    const dragCoeff = (a.isBoosting ? a.accelPower * 1.52 : a.accelPower) / (effectiveTop * effectiveTop);
    const waterDrag = dragCoeff * vFwd * Math.abs(vFwd) + vFwd * 0.24;
    vFwd -= waterDrag * dt;

    const speedFactor = THREE.MathUtils.clamp(Math.abs(vFwd) / 7.5, 0.28, 1.0);
    const highSpeedStability = 1.0 - THREE.MathUtils.clamp((vFwd - 18) / 30, 0, 0.25);
    const reverseSign = vFwd < -0.4 ? -1 : 1;
    const targetAngVel =
      input.steer * a.handlingRate * speedFactor * highSpeedStability * reverseSign;
    a.angularVel = THREE.MathUtils.lerp(a.angularVel, targetAngVel, Math.min(1, dt * 6.8));
    a.yaw += a.angularVel * dt;

    const latGrip = (a.isBoosting ? 3.4 : 4.2) * a.stabilityFactor;
    vLat *= Math.exp(-latGrip * dt);

    const nSin = Math.sin(a.yaw);
    const nCos = Math.cos(a.yaw);
    a.vel.set(nSin * vFwd + nCos * vLat, 0, nCos * vFwd - nSin * vLat);
    a.pos.x += a.vel.x * dt;
    a.pos.z += a.vel.z * dt;
    a.speedForward = vFwd;

    const closest = this.world.findClosestTrackSample(a.pos.x, a.pos.z, a.closestSampleIdx);
    a.closestSampleIdx = closest.index;

    // Free Roam permits cruising freely across the entire open Waduk Logung lake up to real shorelines
    const absLat = Math.abs(closest.lateralOffset);
    const groundY = this.world.groundHeightAt(a.pos.x, a.pos.z);

    if (this.activeMode === 'free_roam') {
      // Keep boats bouncing cleanly off the sloped white limestone dam (-X) & horizontal spillway (+X) waterline on the South shore
      const damWaterlineZ = -432 + (a.pos.x + 48) * 0.033;
      const hitDamWall = a.pos.x > -340 && a.pos.x < 168 && a.pos.z < damWaterlineZ;
      if (hitDamWall) {
        a.pos.z = damWaterlineZ + 1.2;
        if (a.vel.z < 0) {
          a.vel.z = -a.vel.z * 0.35 + 1.5;
        }
        a.vel.multiplyScalar(0.84);
        if (allowDamageAndAlerts && a.isPlayer && a.bumpCooldown <= 0) {
          this.audio.playSplashBump();
          a.bumpCooldown = 0.45;
        }
      } else if (groundY > -0.5) {
        const eps = 1.8;
        const gx =
          this.world.groundHeightAt(a.pos.x + eps, a.pos.z) -
          this.world.groundHeightAt(a.pos.x - eps, a.pos.z);
        const gz =
          this.world.groundHeightAt(a.pos.x, a.pos.z + eps) -
          this.world.groundHeightAt(a.pos.x, a.pos.z - eps);
        const gLen = Math.hypot(gx, gz);
        const sign = closest.lateralOffset >= 0 ? 1 : -1;
        const nx = gLen > 1e-4 ? -gx / gLen : -closest.sample.right.x * sign;
        const nz = gLen > 1e-4 ? -gz / gLen : -closest.sample.right.z * sign;

        a.pos.x += nx * 1.4;
        a.pos.z += nz * 1.4;

        const intoShoreDot = -(a.vel.x * nx + a.vel.z * nz);
        if (intoShoreDot > 0) {
          a.vel.x += nx * intoShoreDot * 1.35;
          a.vel.z += nz * intoShoreDot * 1.35;
        }
        a.vel.multiplyScalar(0.84);

        if (allowDamageAndAlerts && a.isPlayer && a.bumpCooldown <= 0) {
          this.audio.playSplashBump();
          a.health = Math.max(15, a.health - Math.min(9, Math.round(Math.abs(vFwd) * 0.35)));
          if (this.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(45);
          }
          a.bumpCooldown = 0.45;
        }
        if (intoShoreDot > 9.5 && a.capsizeCooldown <= 0) {
          this.triggerCapsize(a, -sign);
        }
      }
    } else {
      const channelAllowance = closest.sample.halfWidth - 1.0;
      if (absLat > channelAllowance || groundY > -0.5) {
        const sign = closest.lateralOffset >= 0 ? 1 : -1;
        const clampLat = Math.min(absLat, channelAllowance);
        a.pos.x = closest.sample.pos.x + closest.sample.right.x * sign * clampLat;
        a.pos.z = closest.sample.pos.z + closest.sample.right.z * sign * clampLat;

        const outwardDot =
          a.vel.x * (closest.sample.right.x * sign) + a.vel.z * (closest.sample.right.z * sign);
        if (outwardDot > 0) {
          a.vel.x -= closest.sample.right.x * sign * outwardDot * 1.35;
          a.vel.z -= closest.sample.right.z * sign * outwardDot * 1.35;
        }
        a.vel.multiplyScalar(0.84);

        if (allowDamageAndAlerts && a.isPlayer && a.bumpCooldown <= 0) {
          this.audio.playSplashBump();
          a.health = Math.max(15, a.health - Math.min(9, Math.round(Math.abs(vFwd) * 0.35)));
          if (this.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(45);
          }
          a.bumpCooldown = 0.45;
        }

        // Hard slam into the shoreline bank flips the speedboat briefly before quick auto-recovery
        if (outwardDot > 9.5 && a.capsizeCooldown <= 0) {
          this.triggerCapsize(a, -sign);
        }
      }
    }

    if (allowDamageAndAlerts && a.isPlayer) {
      if (this.activeMode === 'free_roam' || this.activeMode === 'practice') {
        this.wrongWay = false;
      } else {
        const headingDot = nSin * closest.sample.tangent.x + nCos * closest.sample.tangent.z;
        this.wrongWay = headingDot < -0.35 && a.speedForward > 2.5;
      }
    }

    const waveAmp = this.world.getWaveAmplitude();
    const wCenter = waveHeightAt(a.pos.x, a.pos.z, this.simTime, waveAmp);
    const wBow = waveHeightAt(a.pos.x + nSin * 2.3, a.pos.z + nCos * 2.3, this.simTime, waveAmp);
    const wPort = waveHeightAt(a.pos.x + nCos * 0.95, a.pos.z - nSin * 0.95, this.simTime, waveAmp);
    const wStbd = waveHeightAt(a.pos.x - nCos * 0.95, a.pos.z + nSin * 0.95, this.simTime, waveAmp);
    const waveSlopePitch = THREE.MathUtils.clamp((wCenter - wBow) * 0.24, -0.18, 0.18);
    const waveSlopeRoll = THREE.MathUtils.clamp((wStbd - wPort) * 0.16, -0.14, 0.14);

    const planingNorm = THREE.MathUtils.clamp(vFwd / 26, 0, 1.25);
    const targetPitch = -0.068 * planingNorm - (a.isBoosting ? 0.035 : 0) + waveSlopePitch;
    const targetRoll = THREE.MathUtils.clamp(
      (-input.steer * 0.22 * planingNorm) / a.stabilityFactor + waveSlopeRoll,
      -0.30,
      0.30
    );

    a.pitchVisual = THREE.MathUtils.lerp(a.pitchVisual, targetPitch, Math.min(1, dt * 7.5));
    a.rollVisual = THREE.MathUtils.lerp(a.rollVisual, targetRoll, Math.min(1, dt * 6.5));
    a.steerVisual = THREE.MathUtils.lerp(a.steerVisual, input.steer, Math.min(1, dt * 10));

    const floatY = wCenter - 0.16 + planingNorm * 0.15;
    a.wrapper.position.set(a.pos.x, floatY, a.pos.z);
    a.wrapper.rotation.set(0, a.yaw, 0);
    a.tiltGroup.rotation.set(a.pitchVisual, 0, a.rollVisual);

    if (a.propeller) {
      a.propeller.rotation.z += dt * (8 + Math.abs(vFwd) * 2.4 + (a.isBoosting ? 18 : 0));
    }
    if (a.outboardPivot) {
      a.outboardPivot.rotation.y = -a.steerVisual * 0.36;
    }
    if (a.steeringWheel) {
      a.steeringWheel.rotation.z = -a.steerVisual * 1.35;
    }
    a.driver.updatePose(a.steerVisual, planingNorm, this.simTime);

    // Update 3D propeller-churning wake & diverging V-waves directly on the water surface
    const rpmNorm = THREE.MathUtils.clamp(
      0.28 + Math.max(0, vFwd) / 26 + input.throttle * 0.45 + (a.isBoosting ? 0.45 : 0),
      0.24,
      1.6
    );
    a.wakeMesh.position.y = wCenter + 0.07 - floatY;
    a.wakeUniforms.uTime.value = this.simTime;
    a.wakeUniforms.uSpeed.value = THREE.MathUtils.lerp(
      a.wakeUniforms.uSpeed.value,
      THREE.MathUtils.clamp(Math.max(0, vFwd) / 25, 0, 1.35),
      Math.min(1, dt * 6.0)
    );
    a.wakeUniforms.uRpm.value = THREE.MathUtils.lerp(
      a.wakeUniforms.uRpm.value,
      rpmNorm,
      Math.min(1, dt * 7.5)
    );
    a.wakeUniforms.uSteer.value = THREE.MathUtils.lerp(
      a.wakeUniforms.uSteer.value,
      a.steerVisual,
      Math.min(1, dt * 4.5)
    );
    a.wakeUniforms.uBoost.value = THREE.MathUtils.lerp(
      a.wakeUniforms.uBoost.value,
      a.isBoosting ? 1.0 : 0.0,
      Math.min(1, dt * 7.0)
    );
    this.updateBoatWaterShadow(a, wCenter, floatY);

    // Propeller rooster-tail & stern churning foam spray (active as soon as motor revs up!)
    if (vFwd > 1.2 || input.throttle > 0.15) {
      const rate = a.isBoosting ? 3 : vFwd > 8 ? 2 : 1;
      for (let s = 0; s < rate; s++) {
        const sternX = a.pos.x - nSin * 2.88;
        const sternZ = a.pos.z - nCos * 2.88;
        const propKick = Math.max(2.6, vFwd * 0.34 + 3.2 + (a.isBoosting ? 4.0 : 0));
        const swirlSpread = (Math.random() - 0.5) * (1.2 + planingNorm * 1.4);
        this.spawnSpray(
          sternX + nCos * (Math.random() - 0.5) * 0.42,
          wCenter + 0.18,
          sternZ - nSin * (Math.random() - 0.5) * 0.42,
          -nSin * propKick + nCos * swirlSpread,
          1.35 + planingNorm * 2.65 + (a.isBoosting ? 1.1 : 0) + Math.random() * 1.1,
          -nCos * propKick - nSin * swirlSpread,
          0.48 + Math.random() * 0.42,
          0.34 + planingNorm * 0.46 + (a.isBoosting ? 0.14 : 0)
        );

        if (vFwd > 4.2 && s < 2) {
          const sideSign = Math.random() > 0.5 ? 1 : -1;
          const sideX = a.pos.x - nSin * 1.45 + nCos * sideSign * 1.02;
          const sideZ = a.pos.z - nCos * 1.45 - nSin * sideSign * 1.02;
          this.spawnSpray(
            sideX,
            wCenter + 0.14,
            sideZ,
            nCos * sideSign * (2.0 + planingNorm * 2.5) - nSin * 1.2,
            0.55 + Math.random() * 0.75,
            -nSin * sideSign * (2.0 + planingNorm * 2.5) - nCos * 1.2,
            0.55 + Math.random() * 0.45,
            0.42 + planingNorm * 0.48
          );
        }
      }

      // Extra bow wave-crest spray burst when slicing through a rolling wave peak
      if (vFwd > 5.0 && wBow > 0.22 * waveAmp && Math.random() < 0.55) {
        const bowSide = Math.random() > 0.5 ? 1 : -1;
        this.spawnSpray(
          a.pos.x + nSin * 1.75 + nCos * bowSide * 0.72,
          floatY + 0.32,
          a.pos.z + nCos * 1.75 - nSin * bowSide * 0.72,
          nCos * bowSide * (2.6 + planingNorm * 2.4),
          1.2 + planingNorm * 1.6,
          -nSin * bowSide * (2.6 + planingNorm * 2.4),
          0.52 + Math.random() * 0.32,
          0.48 + planingNorm * 0.38
        );
      }
    }
  }

  private updateIdleBob(a: BoatAgent, dt: number): void {
    const waveAmp = this.world.getWaveAmplitude();
    const nSin = Math.sin(a.yaw);
    const nCos = Math.cos(a.yaw);
    const w = waveHeightAt(a.pos.x, a.pos.z, this.simTime, waveAmp);
    const wBow = waveHeightAt(a.pos.x + nSin * 2.2, a.pos.z + nCos * 2.2, this.simTime, waveAmp);
    const wPort = waveHeightAt(a.pos.x + nCos * 0.95, a.pos.z - nSin * 0.95, this.simTime, waveAmp);
    const wStbd = waveHeightAt(a.pos.x - nCos * 0.95, a.pos.z + nSin * 0.95, this.simTime, waveAmp);
    const idleFloatY = w - 0.16;
    a.wrapper.position.set(a.pos.x, idleFloatY, a.pos.z);
    a.wrapper.rotation.set(0, a.yaw, 0);
    a.tiltGroup.rotation.set(
      THREE.MathUtils.clamp((w - wBow) * 0.22, -0.14, 0.14),
      0,
      THREE.MathUtils.clamp((wStbd - wPort) * 0.18, -0.14, 0.14)
    );
    if (a.propeller) {
      a.propeller.rotation.z += dt * 4.5;
    }
    a.wakeMesh.position.y = w + 0.07 - idleFloatY;
    a.wakeUniforms.uTime.value = this.simTime;
    a.wakeUniforms.uSpeed.value = THREE.MathUtils.lerp(a.wakeUniforms.uSpeed.value, 0.08, Math.min(1, dt * 4));
    a.wakeUniforms.uRpm.value = THREE.MathUtils.lerp(a.wakeUniforms.uRpm.value, 0.36, Math.min(1, dt * 4));
    a.wakeUniforms.uSteer.value = THREE.MathUtils.lerp(a.wakeUniforms.uSteer.value, 0, Math.min(1, dt * 4));
    a.wakeUniforms.uBoost.value = THREE.MathUtils.lerp(a.wakeUniforms.uBoost.value, 0, Math.min(1, dt * 4));
    a.driver.updatePose(0, 0, this.simTime);
    this.updateBoatWaterShadow(a, w, idleFloatY);
  }

  private createBoatShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 512);

    // Draw soft layered speedboat silhouette (flipped vertically so +Z bow aligns with boat front and -Z outboard at stern)
    const layers: { blur: number; alpha: number; scaleX: number; scaleY: number }[] = [
      { blur: 28, alpha: 0.34, scaleX: 1.04, scaleY: 1.03 },
      { blur: 15, alpha: 0.56, scaleX: 0.94, scaleY: 0.95 },
      { blur: 6, alpha: 0.78, scaleX: 0.80, scaleY: 0.84 },
    ];

    for (const layer of layers) {
      ctx.save();
      ctx.translate(128, 256);
      ctx.scale(layer.scaleX, -layer.scaleY);
      ctx.filter = `blur(${layer.blur}px)`;
      ctx.fillStyle = `rgba(0, 0, 0, ${layer.alpha})`;
      ctx.beginPath();
      // Pointed speedboat bow at top (y = -200) -> flared beam mid-hull -> tapered stern (y = +172)
      ctx.moveTo(0, -206);
      ctx.bezierCurveTo(38, -172, 74, -84, 76, 18);
      ctx.bezierCurveTo(76, 108, 66, 152, 54, 174);
      ctx.lineTo(22, 178);
      // Yamaha outboard motor silhouette protruding at transom
      ctx.lineTo(20, 214);
      ctx.lineTo(-20, 214);
      ctx.lineTo(-22, 178);
      ctx.lineTo(-54, 174);
      ctx.bezierCurveTo(-66, 152, -76, 108, -76, 18);
      ctx.bezierCurveTo(-74, -84, -38, -172, 0, -206);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private updateBoatWaterShadow(a: BoatAgent, waterY: number, boatFloatY: number): void {
    const sunDir = this.world.getSunDirection();
    const shadowStrength = this.world.getShadowOpacity();
    const realShadows = this.world.areRealShadowsActive();

    // Project opposite sun direction onto horizontal water plane (long shadows at morning/sunset, tight at noon)
    const invElev = THREE.MathUtils.clamp(1.0 / Math.max(0.24, sunDir.y), 0.75, 3.2);
    const worldCastX = -sunDir.x * invElev;
    const worldCastZ = -sunDir.z * invElev;

    // Transform horizontal world cast direction into boat's local coordinates (boat +Z = forward, +X = port)
    const sinY = Math.sin(a.yaw);
    const cosY = Math.cos(a.yaw);
    const localCastX = worldCastX * cosY - worldCastZ * sinY;
    const localCastZ = worldCastX * sinY + worldCastZ * cosY;

    const airHeight = Math.max(0, boatFloatY - (waterY - 0.16));
    const liftFade = THREE.MathUtils.clamp(1.0 - airHeight * 0.36, 0.38, 1.0);
    const yOnWater = waterY + 0.045 - boatFloatY;

    if (realShadows) {
      // Real 3D ShadowMap already projects full hull+bimini+driver silhouette on waterShadowCatcher.
      // Pair it with a subtle light-biased waterline occlusion core directly beneath the hull chine!
      const shift = 0.42 + airHeight * 0.55;
      a.boatShadowMesh.position.set(
        THREE.MathUtils.clamp(localCastX * shift, -1.2, 1.2),
        yOnWater,
        -0.12 + THREE.MathUtils.clamp(localCastZ * shift, -1.2, 1.2)
      );
      a.boatShadowMesh.scale.set(
        0.96 + Math.abs(localCastX) * 0.08 + airHeight * 0.14,
        1,
        0.94 + Math.abs(localCastZ) * 0.06 + airHeight * 0.10
      );
      a.boatShadowMat.opacity = THREE.MathUtils.clamp(
        (0.26 + shadowStrength * 0.36) * liftFade,
        0.10,
        0.48
      );
    } else {
      // Fallback Full Directional Projected Shadow (for Software WebGL / Low quality where shadowMap is disabled)
      const castHeight = 1.15 + airHeight;
      const ox = THREE.MathUtils.clamp(localCastX * castHeight, -4.6, 4.6);
      const oz = THREE.MathUtils.clamp(localCastZ * castHeight, -4.6, 4.6);
      a.boatShadowMesh.position.set(ox, yOnWater, -0.15 + oz);
      a.boatShadowMesh.scale.set(
        1.0 + Math.abs(localCastX) * 0.34 + airHeight * 0.16,
        1,
        1.0 + Math.abs(localCastZ) * 0.24 + airHeight * 0.12
      );
      a.boatShadowMat.opacity = THREE.MathUtils.clamp(shadowStrength * 0.92 * liftFade, 0.12, 0.56);
    }
  }

  private checkBoostPads(a: BoatAgent): void {
    for (let i = 0; i < this.world.boostPads.length; i++) {
      const star = this.world.boostPads[i];
      if (star.cooldown > 0) continue;
      const dx = a.pos.x - star.position.x;
      const dz = a.pos.z - star.position.z;
      if (dx * dx + dz * dz < star.radius * star.radius) {
        star.cooldown = 6.5;
        star.mesh.visible = false;
        a.nitro = Math.min(100, a.nitro + 40);
        if (a.isPlayer) {
          this.boostBannerTimer = 1.4;
          this.cameraShakeEnergy = Math.min(1, this.cameraShakeEnergy + 0.35);
          this.audio.playBoostPad();
          this.audio.speakCommentary('boost_pad', { boatName: a.name });
        }
      }
    }
  }

  private checkFloatingLogCollisions(a: BoatAgent): void {
    const logs = this.world.floatingLogs;
    const boatRadius = 1.68;

    for (let i = 0; i < logs.length; i++) {
      const log = logs[i];
      const dx = a.pos.x - log.position.x;
      const dz = a.pos.z - log.position.z;
      const maxCheck = log.halfLength + log.radius + boatRadius + 0.5;
      if (dx * dx + dz * dz > maxCheck * maxCheck) continue;

      // Project boat onto the wooden log's rotated local X axis (log length spans local X)
      const axisX = Math.cos(log.yaw);
      const axisZ = -Math.sin(log.yaw);
      const proj = THREE.MathUtils.clamp(dx * axisX + dz * axisZ, -log.halfLength, log.halfLength);
      const closestX = log.position.x + axisX * proj;
      const closestZ = log.position.z + axisZ * proj;

      const rx = a.pos.x - closestX;
      const rz = a.pos.z - closestZ;
      const distSq = rx * rx + rz * rz;
      const minSep = boatRadius + log.radius;

      if (distSq < minSep * minSep && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const nx = rx / dist;
        const nz = rz / dist;
        const overlap = minSep - dist + 0.12;

        // Push boat cleanly off the floating timber obstacle
        a.pos.x += nx * overlap;
        a.pos.z += nz * overlap;

        // Realistic water-log impact bounce, speed slowdown & hull jolt
        const impactDot = a.vel.x * nx + a.vel.z * nz;
        if (impactDot < 0) {
          a.vel.x -= nx * impactDot * 1.45;
          a.vel.z -= nz * impactDot * 1.45;
        }
        a.vel.multiplyScalar(0.68);
        a.vel.x += nx * 3.4;
        a.vel.z += nz * 3.4;
        a.pitchVisual = THREE.MathUtils.clamp(a.pitchVisual - 0.14, -0.26, 0.22);
        a.rollVisual = THREE.MathUtils.clamp(a.rollVisual + (proj >= 0 ? -0.18 : 0.18), -0.32, 0.32);

        if (a.bumpCooldown <= 0) {
          a.bumpCooldown = 0.55;
          // Big splash burst when slamming into a floating log
          for (let s = 0; s < 7; s++) {
            this.spawnSpray(
              closestX + (Math.random() - 0.5) * 1.2,
              0.35,
              closestZ + (Math.random() - 0.5) * 1.2,
              nx * (3.5 + Math.random() * 3.2) + (Math.random() - 0.5) * 3.5,
              2.2 + Math.random() * 2.4,
              nz * (3.5 + Math.random() * 3.2) + (Math.random() - 0.5) * 3.5,
              0.55 + Math.random() * 0.35,
              0.55 + Math.random() * 0.35
            );
          }

          if (a.isPlayer) {
            this.audio.playSplashBump();
            this.cameraShakeEnergy = Math.min(1, this.cameraShakeEnergy + 0.85);
            a.health = Math.max(15, a.health - 7);
            if (this.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
              navigator.vibrate(55);
            }
          }
        }

        // Hitting a floating wooden log at speed flips the speedboat upside-down briefly before quick recovery!
        const hitSpeed = Math.hypot(a.vel.x, a.vel.z);
        if (hitSpeed > 5.0 && a.capsizeCooldown <= 0) {
          this.triggerCapsize(a, proj >= 0 ? -1 : 1);
          break;
        }
      }
    }
  }

  private triggerCapsize(a: BoatAgent, flipDir: number): void {
    if (a.capsizeTimer > 0 || a.capsizeCooldown > 0) return;
    a.capsizeTimer = 1.45;
    a.capsizeDir = flipDir >= 0 ? 1 : -1;
    a.capsizeCooldown = 2.75;
    a.isBoosting = false;
    a.vel.multiplyScalar(0.36);

    // Big dramatic capsize splash eruption
    for (let s = 0; s < 12; s++) {
      const ang = (s / 12) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 2.6 + Math.random() * 3.8;
      this.spawnSpray(
        a.pos.x + Math.cos(ang) * 1.1,
        0.35,
        a.pos.z + Math.sin(ang) * 1.1,
        Math.cos(ang) * spd,
        2.6 + Math.random() * 2.5,
        Math.sin(ang) * spd,
        0.65 + Math.random() * 0.35,
        0.58 + Math.random() * 0.36
      );
    }

    if (a.isPlayer) {
      this.audio.playSplashBump();
      this.audio.speakCommentary('capsize', { boatName: a.name });
      if (this.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([70, 35, 50]);
      }
    }
  }

  private stepCapsizeRecovery(a: BoatAgent, dt: number): void {
    const TOTAL = 1.45;
    const prevTimer = a.capsizeTimer;
    a.capsizeTimer = Math.max(0, a.capsizeTimer - dt);
    const elapsed = TOTAL - a.capsizeTimer;

    // Gentle drift & water damping while overturned
    a.vel.multiplyScalar(Math.exp(-3.4 * dt));
    a.pos.x += a.vel.x * dt;
    a.pos.z += a.vel.z * dt;
    a.speedForward = Math.hypot(a.vel.x, a.vel.z) * 0.4;

    const closest = this.world.findClosestTrackSample(a.pos.x, a.pos.z, a.closestSampleIdx);
    a.closestSampleIdx = closest.index;
    const targetYaw = Math.atan2(closest.sample.tangent.x, closest.sample.tangent.z);

    let roll = 0;
    let pitch = 0;
    let jumpY = 0;

    if (elapsed < 0.48) {
      // Phase 1: Dramatic airborne flip 0 -> 180 deg upside-down
      const p = elapsed / 0.48;
      const easeOut = p * (2 - p);
      roll = a.capsizeDir * Math.PI * easeOut;
      pitch = -0.30 * Math.sin(p * Math.PI);
      jumpY = Math.sin(p * Math.PI) * 1.15;
    } else if (elapsed < 0.98) {
      // Phase 2: Visibly upside-down bobbing on the foaming water
      roll = a.capsizeDir * Math.PI + Math.sin(this.simTime * 5.6) * 0.11;
      pitch = Math.cos(this.simTime * 4.2) * 0.08;
      jumpY = -0.08;
    } else {
      // Phase 3: Snappy self-righting roll back into the race & aligning cleanly onto navigable water
      const p = THREE.MathUtils.clamp((elapsed - 0.98) / (TOTAL - 0.98), 0, 1);
      const ease = p * p * (3 - 2 * p);
      roll = a.capsizeDir * Math.PI * (1 - ease);
      pitch = 0.08 * Math.sin(p * Math.PI);
      jumpY = Math.sin(p * Math.PI) * 0.46;

      // Gently align heading & keep boat inside safe clear water channel
      const dYaw = Math.atan2(Math.sin(targetYaw - a.yaw), Math.cos(targetYaw - a.yaw));
      a.yaw += dYaw * Math.min(1, dt * 8.5);
      const safeMaxLat = closest.sample.halfWidth * 0.58;
      if (Math.abs(closest.lateralOffset) > safeMaxLat) {
        const sign = closest.lateralOffset >= 0 ? 1 : -1;
        const safeX = closest.sample.pos.x + closest.sample.right.x * sign * safeMaxLat;
        const safeZ = closest.sample.pos.z + closest.sample.right.z * sign * safeMaxLat;
        a.pos.x = THREE.MathUtils.lerp(a.pos.x, safeX, Math.min(1, dt * 6));
        a.pos.z = THREE.MathUtils.lerp(a.pos.z, safeZ, Math.min(1, dt * 6));
      }
    }

    const waveAmp = this.world.getWaveAmplitude();
    const wCenter = waveHeightAt(a.pos.x, a.pos.z, this.simTime, waveAmp);
    const baseFloatY = wCenter - 0.14 + jumpY;

    a.wrapper.position.set(a.pos.x, baseFloatY, a.pos.z);
    a.wrapper.rotation.set(0, a.yaw, 0);
    a.tiltGroup.rotation.set(pitch, 0, roll);
    a.wakeMesh.position.y = wCenter + 0.07 - baseFloatY;
    a.wakeUniforms.uTime.value = this.simTime;
    a.wakeUniforms.uSpeed.value = THREE.MathUtils.lerp(a.wakeUniforms.uSpeed.value, 0.12, Math.min(1, dt * 6));
    a.wakeUniforms.uRpm.value = THREE.MathUtils.lerp(a.wakeUniforms.uRpm.value, 0.35, Math.min(1, dt * 6));
    a.wakeUniforms.uBoost.value = 0;
    this.updateBoatWaterShadow(a, wCenter, baseFloatY);

    // Right as recovery completes, surge smoothly back into the race!
    if (a.capsizeTimer <= 0 && prevTimer > 0) {
      a.rollVisual = 0;
      a.pitchVisual = 0;
      a.tiltGroup.rotation.set(0, 0, 0);
      a.yaw = targetYaw;
      const launchSpeed = 12.5;
      a.vel.set(closest.sample.tangent.x * launchSpeed, 0, closest.sample.tangent.z * launchSpeed);
      a.speedForward = launchSpeed;
      a.angularVel = 0;

      // Crisp recovery splash ring as hull slams back upright onto the water
      for (let s = 0; s < 6; s++) {
        const ang = (s / 6) * Math.PI * 2;
        this.spawnSpray(
          a.pos.x + Math.cos(ang) * 1.0,
          wCenter + 0.2,
          a.pos.z + Math.sin(ang) * 1.0,
          Math.cos(ang) * 2.8,
          1.6 + Math.random() * 1.2,
          Math.sin(ang) * 2.8,
          0.45,
          0.42
        );
      }
    }
  }

  private updateProgressAndCheckpoints(a: BoatAgent): void {
    const checkpoints = this.world.checkpoints;
    const targetCp = checkpoints[a.nextCheckpoint];
    const dx = a.pos.x - targetCp.position.x;
    const dz = a.pos.z - targetCp.position.z;
    const distToGate = Math.hypot(dx, dz);

    if (distToGate < targetCp.halfWidth + 8.5) {
      a.checkpointsCleared += 1;

      if (this.activeMode === 'challenge' && a.isPlayer) {
        this.audio.playCheckpoint();
        if (a.checkpointsCleared >= checkpoints.length) {
          a.finished = true;
          a.finishTimeMs = this.raceElapsedMs;
          this.finishSession(true);
          return;
        }
        this.lapBannerText = `CHECKPOINT ${a.checkpointsCleared} / ${checkpoints.length}`;
        this.lapBannerTimer = 1.1;
      } else if (targetCp.isFinishLine) {
        const lapDuration = this.raceElapsedMs - a.lapStartMs;
        if (a.bestLapMs === null || lapDuration < a.bestLapMs) {
          a.bestLapMs = lapDuration;
        }
        a.lapStartMs = this.raceElapsedMs;

        if (this.activeMode === 'practice') {
          a.lap += 1;
          this.audio.playLapFanfare(false);
          this.lapBannerText = `LAP SELESAI · ${(lapDuration / 1000).toFixed(1)}d`;
          this.lapBannerTimer = 2.0;
        } else if (a.lap >= this.activeLaps) {
          if (!a.finished) {
            a.finished = true;
            a.finishTimeMs = this.raceElapsedMs;
            if (a.isPlayer) {
              this.finishSession(true);
            }
          }
        } else {
          a.lap += 1;
          if (a.isPlayer) {
            this.audio.playLapFanfare(false);
            const isFinalLap = a.lap === this.activeLaps;
            this.lapBannerText = isFinalLap
              ? 'PUTARAN TERAKHIR!'
              : `PUTARAN ${a.lap} / ${this.activeLaps}`;
            this.lapBannerTimer = 2.2;
            this.audio.speakCommentary(isFinalLap ? 'final_lap' : 'lap_next', {
              boatName: a.name,
              lap: a.lap,
              totalLaps: this.activeLaps,
              rank: this.lastTrackedRank,
            });
          }
        }
      } else if (a.isPlayer) {
        this.audio.playCheckpoint();
      }

      a.nextCheckpoint = (a.nextCheckpoint + 1) % checkpoints.length;
    }

    const nSamples = this.world.samples.length;
    const passedCheckpoints = a.nextCheckpoint === 0 ? checkpoints.length - 1 : a.nextCheckpoint - 1;
    let frac = a.closestSampleIdx / nSamples;
    if (passedCheckpoints === 0 && frac > 0.75) {
      frac -= 1.0;
    }
    a.totalProgress = a.lap - 1 + Math.max(passedCheckpoints / checkpoints.length - 0.12, frac);
    if (a.finished && a.finishTimeMs !== null) {
      a.totalProgress = this.activeLaps + 100 - a.finishTimeMs * 0.00001;
    }
  }

  private finishSession(challengePassed: boolean): void {
    this.phase = 'finished';
    this.challengePassed = challengePassed;

    const player = this.agents[0];
    const totalMs = Math.round(player.finishTimeMs ?? this.raceElapsedMs);
    const activeRacers: BoatAgent[] =
      this.activeMode === 'online_multiplayer'
        ? [player, ...Array.from(this.onlineRemotes.values()).map((r) => r.agent)]
        : this.activeMode === 'time_trial' || this.activeMode === 'challenge'
        ? [player]
        : [...this.agents];
    const sorted = [...activeRacers].sort((a, b) => b.totalProgress - a.totalProgress);
    const rank = sorted.findIndex((r) => r.isPlayer) + 1;

    let prize = 500;
    if (this.activeMode === 'challenge') {
      prize = challengePassed ? 3000 : 400;
    } else if (this.activeMode === 'time_trial') {
      prize = 1500;
    } else {
      if (rank === 1) prize = this.activeRewards.first;
      else if (rank === 2) prize = this.activeRewards.second;
      else if (rank === 3) prize = this.activeRewards.third;
      else prize = 500;
    }

    this.prizeEarned = prize;
    const isVictory = this.activeMode === 'challenge' ? challengePassed : rank <= 2;
    this.audio.playLapFanfare(true, isVictory);
    this.audio.setBgmMode('menu');
    const finishEvent =
      (this.activeMode === 'challenge' && !challengePassed) || rank > 3
        ? 'finish_other'
        : rank === 1
        ? 'finish_win'
        : 'finish_podium';
    this.audio.speakCommentary(finishEvent, { boatName: player.name, rank });

    this.onRaceFinish?.({
      mode: this.activeMode,
      eventId: this.activeEventId,
      trackId: this.activeTrackId,
      rank,
      totalRacers: activeRacers.length,
      totalTimeMs: totalMs,
      bestLapMs: player.bestLapMs ? Math.round(player.bestLapMs) : null,
      prizeMoney: prize,
      challengePassed,
    });
  }

  private resolveBoatCollisions(): void {
    const minSep = 3.1;
    for (let i = 0; i < this.agents.length; i++) {
      for (let j = i + 1; j < this.agents.length; j++) {
        const a = this.agents[i];
        const b = this.agents[j];
        if (a.capsizeTimer > 0 || b.capsizeTimer > 0) continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > 0.0001 && distSq < minSep * minSep) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const relClosing = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
          const overlap = (minSep - dist) * 0.55;

          a.pos.x -= nx * overlap;
          a.pos.z -= nz * overlap;
          b.pos.x += nx * overlap;
          b.pos.z += nz * overlap;

          const impulse = 3.2;
          a.vel.x -= nx * impulse;
          a.vel.z -= nz * impulse;
          b.vel.x += nx * impulse;
          b.vel.z += nz * impulse;

          if ((a.isPlayer || b.isPlayer) && a.bumpCooldown <= 0 && b.bumpCooldown <= 0) {
            this.audio.playSplashBump();
            this.audio.speakCommentary('collision', {
              boatName: this.agents[0].name,
            });
            if (a.isPlayer) a.health = Math.max(15, a.health - 4);
            if (b.isPlayer) b.health = Math.max(15, b.health - 4);
            if (this.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
              navigator.vibrate(35);
            }
            a.bumpCooldown = 0.35;
            b.bumpCooldown = 0.35;
          }

          // Hard boat-to-boat collision flips the impacted boat(s) briefly before instant return!
          if (relClosing < -4.2) {
            if (a.capsizeCooldown <= 0) this.triggerCapsize(a, -1);
            if (b.capsizeCooldown <= 0) this.triggerCapsize(b, 1);
          }
        }
      }
    }
  }

  private stepOnlineRemoteBoats(dt: number): void {
    const now = performance.now();
    const waveAmp = this.world.getWaveAmplitude();

    this.onlineRemotes.forEach((remote) => {
      const a = remote.agent;
      if (!remote.hasReceivedPacket) {
        this.updateIdleBob(a, dt);
        return;
      }

      const ageSec = Math.min(0.26, Math.max(0, (now - remote.lastPacketAt) / 1000));
      const predX = remote.targetPos.x + remote.targetVel.x * ageSec;
      const predZ = remote.targetPos.z + remote.targetVel.z * ageSec;
      const distSq = (predX - a.pos.x) ** 2 + (predZ - a.pos.z) ** 2;

      if (distSq > 48 * 48) {
        a.pos.set(predX, 0, predZ);
        a.yaw = remote.targetYaw;
      } else {
        const posAlpha = 1 - Math.exp(-12.5 * dt);
        a.pos.x = THREE.MathUtils.lerp(a.pos.x, predX, posAlpha);
        a.pos.z = THREE.MathUtils.lerp(a.pos.z, predZ, posAlpha);
        const dYaw = Math.atan2(
          Math.sin(remote.targetYaw - a.yaw),
          Math.cos(remote.targetYaw - a.yaw)
        );
        a.yaw += dYaw * (1 - Math.exp(-13.5 * dt));
      }

      a.vel.copy(remote.targetVel);
      a.speedForward = THREE.MathUtils.lerp(a.speedForward, remote.targetSpeed, Math.min(1, dt * 10));
      a.steerVisual = THREE.MathUtils.lerp(a.steerVisual, remote.targetSteer, Math.min(1, dt * 10));
      a.pitchVisual = THREE.MathUtils.lerp(a.pitchVisual, remote.targetPitch, Math.min(1, dt * 10));
      a.rollVisual = THREE.MathUtils.lerp(
        a.rollVisual,
        remote.targetCapsized ? Math.PI : remote.targetRoll,
        Math.min(1, dt * 10)
      );
      a.isBoosting = remote.targetBoosting;

      const planingNorm = THREE.MathUtils.clamp(a.speedForward / 26, 0, 1.25);
      const wCenter = waveHeightAt(a.pos.x, a.pos.z, this.simTime, waveAmp);
      const floatY = wCenter - 0.16 + planingNorm * 0.15;

      a.wrapper.position.set(a.pos.x, floatY, a.pos.z);
      a.wrapper.rotation.set(0, a.yaw, 0);
      a.tiltGroup.rotation.set(a.pitchVisual, 0, a.rollVisual);

      if (a.propeller) {
        a.propeller.rotation.z += dt * (6 + Math.abs(a.speedForward) * 2.4 + (a.isBoosting ? 18 : 0));
      }
      if (a.outboardPivot) {
        a.outboardPivot.rotation.y = -a.steerVisual * 0.36;
      }
      if (a.steeringWheel) {
        a.steeringWheel.rotation.z = -a.steerVisual * 1.35;
      }
      a.driver.updatePose(a.steerVisual, planingNorm, this.simTime);

      const rpmNorm = THREE.MathUtils.clamp(
        0.28 + Math.max(0, a.speedForward) / 24 + (a.isBoosting ? 0.45 : 0),
        0.24,
        1.55
      );
      a.wakeMesh.position.y = wCenter + 0.07 - floatY;
      a.wakeUniforms.uTime.value = this.simTime;
      a.wakeUniforms.uSpeed.value = THREE.MathUtils.lerp(
        a.wakeUniforms.uSpeed.value,
        THREE.MathUtils.clamp(Math.max(0, a.speedForward) / 25, 0, 1.35),
        Math.min(1, dt * 6)
      );
      a.wakeUniforms.uRpm.value = THREE.MathUtils.lerp(a.wakeUniforms.uRpm.value, rpmNorm, Math.min(1, dt * 7));
      a.wakeUniforms.uSteer.value = THREE.MathUtils.lerp(
        a.wakeUniforms.uSteer.value,
        a.steerVisual,
        Math.min(1, dt * 5)
      );
      a.wakeUniforms.uBoost.value = THREE.MathUtils.lerp(
        a.wakeUniforms.uBoost.value,
        a.isBoosting ? 1.0 : 0.0,
        Math.min(1, dt * 7)
      );
      this.updateBoatWaterShadow(a, wCenter, floatY);

      if (a.speedForward > 3.0) {
        const nSin = Math.sin(a.yaw);
        const nCos = Math.cos(a.yaw);
        const sternX = a.pos.x - nSin * 2.88;
        const sternZ = a.pos.z - nCos * 2.88;
        const propKick = Math.max(2.6, a.speedForward * 0.32 + 3.0 + (a.isBoosting ? 3.8 : 0));
        this.spawnSpray(
          sternX + nCos * (Math.random() - 0.5) * 0.4,
          wCenter + 0.18,
          sternZ - nSin * (Math.random() - 0.5) * 0.4,
          -nSin * propKick,
          1.3 + planingNorm * 2.2,
          -nCos * propKick,
          0.42 + Math.random() * 0.32,
          0.32 + planingNorm * 0.4
        );
      }
    });
  }

  private resolveOnlinePlayerCollisions(): void {
    const player = this.agents[0];
    if (player.capsizeTimer > 0) return;
    const minSep = 3.0;

    this.onlineRemotes.forEach((remote) => {
      const b = remote.agent;
      const dx = player.pos.x - b.pos.x;
      const dz = player.pos.z - b.pos.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > 0.0001 && distSq < minSep * minSep) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minSep - dist;
        player.pos.x += nx * overlap * 0.72;
        player.pos.z += nz * overlap * 0.72;
        player.vel.x += nx * 2.6;
        player.vel.z += nz * 2.6;

        if (player.bumpCooldown <= 0) {
          this.audio.playSplashBump();
          player.health = Math.max(20, player.health - 3);
          if (this.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(30);
          }
          player.bumpCooldown = 0.42;
        }
      }
    });
  }

  private spawnSpray(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.life = life;
    p.size = size;
  }

  /**
   * Builds a 3-plane crossed volumetric mist puff geometry so spray & rooster-tail bursts
   * read as lush, soft, sunlit liquid clouds from every camera angle (zero faceted rocks!).
   */
  private createVolumetricSprayGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const r = 0.72;
    const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];

    angles.forEach((ang, planeIdx) => {
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const baseV = planeIdx * 4;
      const corners: [number, number][] = [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ];
      const quadUvs: [number, number][] = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ];
      for (let i = 0; i < 4; i++) {
        const [lx, ly] = corners[i];
        positions.push(lx * ca, ly, lx * sa);
        normals.push(0, 1, 0);
        uvs.push(quadUvs[i][0], quadUvs[i][1]);
      }
      indices.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private updateSprayParticles(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.sprayDummy.position.set(0, -50, 0);
        this.sprayDummy.scale.setScalar(0.001);
        this.sprayDummy.updateMatrix();
        this.sprayMesh.setMatrixAt(i, this.sprayDummy.matrix);
        continue;
      }

      p.vy -= 5.6 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.06, p.y + p.vy * dt);
      p.z += p.vz * dt;
      p.vx *= 0.955;
      p.vz *= 0.955;

      const t = p.age / p.life;
      // Expanding fine mist cloud that billows smoothly and evaporates cleanly
      const scale = p.size * (0.55 + t * 1.65) * Math.pow(1 - t, 0.72);
      this.sprayDummy.position.set(p.x, p.y, p.z);
      this.sprayDummy.rotation.set(t * 0.6, i * 1.13 + t * 1.8, t * 0.45);
      this.sprayDummy.scale.setScalar(Math.max(0.01, scale));
      this.sprayDummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, this.sprayDummy.matrix);
    }
    this.sprayMesh.instanceMatrix.needsUpdate = true;
  }

  public getVisualTelemetry(): {
    time: number;
    speedRatio: number;
    isBoosting: boolean;
    splashIntensity: number;
  } {
    const player = this.agents[0];
    if (!player) {
      return { time: this.simTime, speedRatio: 0, isBoosting: false, splashIntensity: 0 };
    }
    const speedRatio = THREE.MathUtils.clamp(
      Math.abs(player.speedForward) / Math.max(12, player.topSpeedMs),
      0,
      1.35
    );
    const inActiveDrive = this.phase === 'racing' || this.phase === 'countdown';
    const turnCut = Math.abs(player.steerVisual);
    const splashIntensity = inActiveDrive
      ? THREE.MathUtils.clamp(
          Math.max(0, speedRatio - 0.55) * 0.85 +
            turnCut * speedRatio * 0.55 +
            (player.isBoosting ? 0.45 : 0),
          0,
          1
        )
      : 0;
    return {
      time: this.simTime,
      speedRatio: inActiveDrive ? speedRatio : 0,
      isBoosting: inActiveDrive && player.isBoosting,
      splashIntensity,
    };
  }

  private updateCamera(
    camera: THREE.PerspectiveCamera,
    mode: RaceCameraMode,
    dt: number
  ): void {
    const player = this.agents[0];
    const sinY = Math.sin(player.yaw);
    const cosY = Math.cos(player.yaw);
    this.cameraShakeEnergy = Math.max(0, this.cameraShakeEnergy - dt * 2.4);

    // 1. Cinematic Sweeping Helicopter Showcase Camera (Splash & Main Menu)
    if (this.phase === 'splash' || this.phase === 'menu') {
      player.driver.root.visible = true;
      const startMid = this.world.samples[(this.world.samples.length - 2) % this.world.samples.length];
      const sway = Math.sin(this.simTime * 0.26) * 14.5;
      const dolly = Math.cos(this.simTime * 0.19) * 3.8;
      const elev = 3.1 + Math.sin(this.simTime * 0.34) * 1.15;
      this.tmpCamTarget.set(
        startMid.pos.x - sinY * (18.2 + dolly) + startMid.right.x * sway,
        elev,
        startMid.pos.z - cosY * (18.2 + dolly) + startMid.right.z * sway
      );
      this.tmpLookTarget.set(
        startMid.pos.x + sinY * 14 - startMid.right.x * (sway * 0.15),
        4.4 + Math.sin(this.simTime * 0.22) * 0.45,
        startMid.pos.z + cosY * 14 - startMid.right.z * (sway * 0.15)
      );
      camera.fov = THREE.MathUtils.lerp(camera.fov, 50 + Math.sin(this.simTime * 0.2) * 2.5, dt * 3);
      camera.updateProjectionMatrix();
      camera.position.lerp(this.tmpCamTarget, Math.min(1, dt * 3.5));
      camera.lookAt(this.tmpLookTarget);
      // Gentle aerial helicopter bank
      const menuRoll = -Math.cos(this.simTime * 0.26) * 0.022;
      this.cameraRollSmooth = THREE.MathUtils.lerp(this.cameraRollSmooth, menuRoll, Math.min(1, dt * 3));
      camera.rotateZ(this.cameraRollSmooth);
      return;
    }

    // 2. Interactive 360° Cinematic Garage Turntable Camera
    if (this.phase === 'garage') {
      player.driver.root.visible = true;
      const r = 7.2 + Math.sin(this.simTime * 0.45) * 0.22;
      const ang = player.yaw + this.garageOrbitAngle;
      this.tmpCamTarget.set(
        player.pos.x + Math.sin(ang) * r,
        2.35 + Math.sin(this.simTime * 0.6) * 0.14,
        player.pos.z + Math.cos(ang) * r
      );
      this.tmpLookTarget.set(player.pos.x, 0.92, player.pos.z);
      camera.fov = THREE.MathUtils.lerp(camera.fov, 43, dt * 4);
      camera.updateProjectionMatrix();
      camera.position.lerp(this.tmpCamTarget, Math.min(1, dt * 6));
      camera.lookAt(this.tmpLookTarget);
      return;
    }

    // 2B. Pre-Race Cinematic Crane Fly-In Sweep (Countdown 3-2-1 -> locks cleanly behind stern on GAS!)
    if (this.phase === 'countdown') {
      player.driver.root.visible = true;
      const progress = THREE.MathUtils.clamp(1 - this.countdownTimer / 3.2, 0, 1);
      // Smooth cubic ease-in-out sweep from front-starboard low hero shot -> behind stern racing slot
      const eased =
        progress < 0.5
          ? 4 * progress * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 3) / 2;
      const sweepAngle = THREE.MathUtils.lerp(Math.PI * 0.72, 0, eased);
      const radius = THREE.MathUtils.lerp(13.2, 10.6, eased);
      const camElev = THREE.MathUtils.lerp(2.15, 3.15, eased) + Math.sin(eased * Math.PI) * 1.45;

      // Orbit around boat from front-right (+yaw + sweepAngle) back to trailing stern (-sinY, -cosY)
      const backX = -Math.sin(player.yaw + sweepAngle);
      const backZ = -Math.cos(player.yaw + sweepAngle);
      const targetCamX = player.pos.x + backX * radius;
      const targetCamZ = player.pos.z + backZ * radius;
      const groundClearY = Math.max(0, this.world.groundHeightAt(targetCamX, targetCamZ)) + 1.65;
      this.tmpCamTarget.set(
        targetCamX,
        Math.max(1.6, groundClearY, player.wrapper.position.y + camElev),
        targetCamZ
      );
      const lookFwd = THREE.MathUtils.lerp(2.5, 24.0, eased * eased);
      this.tmpLookTarget.set(
        player.pos.x + sinY * lookFwd,
        player.wrapper.position.y + THREE.MathUtils.lerp(1.25, 3.05, eased),
        player.pos.z + cosY * lookFwd
      );

      if (
        !this.cameraInitialized ||
        !Number.isFinite(this.cameraPosSmooth.x) ||
        !Number.isFinite(this.cameraLookSmooth.x)
      ) {
        this.cameraPosSmooth.copy(this.tmpCamTarget);
        this.cameraLookSmooth.copy(this.tmpLookTarget);
        this.cameraInitialized = true;
      } else {
        this.cameraPosSmooth.lerp(this.tmpCamTarget, 1 - Math.exp(-8.5 * dt));
        this.cameraLookSmooth.lerp(this.tmpLookTarget, 1 - Math.exp(-10.0 * dt));
      }

      camera.position.copy(this.cameraPosSmooth);
      camera.lookAt(this.cameraLookSmooth);
      const sweepRoll = Math.sin(eased * Math.PI) * 0.042;
      this.cameraRollSmooth = THREE.MathUtils.lerp(this.cameraRollSmooth, sweepRoll, Math.min(1, dt * 6));
      camera.rotateZ(this.cameraRollSmooth);

      const targetFov = THREE.MathUtils.lerp(44, 54, eased);
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 6));
      camera.updateProjectionMatrix();
      return;
    }

    // 2C. Victory Finish-Line Slow-Orbit Hero Camera
    if (this.phase === 'finished') {
      player.driver.root.visible = true;
      this.finishOrbitAngle += dt * 0.42;
      const orbAng = player.yaw + Math.PI * 0.28 + this.finishOrbitAngle;
      const orbRadius = 9.4 + Math.sin(this.finishOrbitAngle * 1.4) * 1.1;
      const orbHeight = 2.4 + Math.sin(this.finishOrbitAngle * 0.9) * 0.65;
      this.tmpCamTarget.set(
        player.pos.x + Math.sin(orbAng) * orbRadius,
        Math.max(1.5, player.wrapper.position.y + orbHeight),
        player.pos.z + Math.cos(orbAng) * orbRadius
      );
      this.tmpLookTarget.set(
        player.pos.x + sinY * 1.2,
        player.wrapper.position.y + 1.15,
        player.pos.z + cosY * 1.2
      );
      this.cameraPosSmooth.lerp(this.tmpCamTarget, 1 - Math.exp(-3.4 * dt));
      this.cameraLookSmooth.lerp(this.tmpLookTarget, 1 - Math.exp(-5.0 * dt));
      camera.position.copy(this.cameraPosSmooth);
      camera.lookAt(this.cameraLookSmooth);
      this.cameraRollSmooth = THREE.MathUtils.lerp(this.cameraRollSmooth, -0.024, Math.min(1, dt * 3));
      camera.rotateZ(this.cameraRollSmooth);
      camera.fov = THREE.MathUtils.lerp(camera.fov, 45, Math.min(1, dt * 3.5));
      camera.updateProjectionMatrix();
      return;
    }

    const speedRatio = THREE.MathUtils.clamp(player.speedForward / 27.6, 0, 1.35);
    player.driver.root.visible = mode !== 'cockpit' && mode !== 'bow';

    // Smooth corner steering lead & layered harmonic micro-vibration for high-speed water feel
    const steerFactor = THREE.MathUtils.clamp(player.rollVisual * 2.2, -1, 1);
    this.cameraSteerLead = THREE.MathUtils.lerp(
      this.cameraSteerLead,
      steerFactor,
      1 - Math.exp(-5.2 * dt)
    );
    const boostVib = player.isBoosting ? 0.085 : speedRatio > 0.85 ? 0.022 : 0;
    const impactVib = this.cameraShakeEnergy * 0.24;
    const totalVib = boostVib + impactVib;
    const vibX =
      totalVib > 0
        ? (Math.sin(this.simTime * 47.0) * 0.6 + Math.cos(this.simTime * 71.0) * 0.4) * totalVib
        : 0;
    const vibY =
      totalVib > 0
        ? (Math.cos(this.simTime * 53.0) * 0.65 + Math.sin(this.simTime * 83.0) * 0.35) * totalVib * 0.72
        : 0;

    // 3. Cockpit Right-Helm First-Person View
    if (mode === 'cockpit') {
      this.tmpCamTarget.set(
        player.wrapper.position.x - cosY * 0.34 - sinY * 0.52 + vibX * 0.28,
        player.wrapper.position.y + 1.48 + vibY * 0.28,
        player.wrapper.position.z + sinY * 0.34 - cosY * 0.52
      );
      this.tmpLookTarget.set(
        player.wrapper.position.x - cosY * 0.34 + sinY * 26,
        player.wrapper.position.y + 1.25 - player.pitchVisual * 12,
        player.wrapper.position.z + sinY * 0.34 + cosY * 26
      );
      camera.position.copy(this.tmpCamTarget);
      camera.lookAt(this.tmpLookTarget);
      camera.rotateZ(player.rollVisual * 0.42);
      const targetFov = 68 + speedRatio * 11 + (player.isBoosting ? 9 : 0);
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 6));
      camera.updateProjectionMatrix();
      return;
    }

    // 4. First-Person Bow Deck View
    if (mode === 'bow') {
      this.tmpCamTarget.set(
        player.wrapper.position.x + sinY * 1.45 + vibX * 0.25,
        player.wrapper.position.y + 1.32 + vibY * 0.25,
        player.wrapper.position.z + cosY * 1.45
      );
      this.tmpLookTarget.set(
        player.wrapper.position.x + sinY * 32,
        player.wrapper.position.y + 1.15,
        player.wrapper.position.z + cosY * 32
      );
      camera.position.copy(this.tmpCamTarget);
      camera.lookAt(this.tmpLookTarget);
      camera.rotateZ(player.rollVisual * 0.35);
      camera.fov = THREE.MathUtils.lerp(
        camera.fov,
        72 + speedRatio * 11 + (player.isBoosting ? 8 : 0),
        Math.min(1, dt * 6)
      );
      camera.updateProjectionMatrix();
      return;
    }

    let targetRoll = 0;

    // 5. Front Look-Back View (shows driver & speedboat bow tearing through spray!)
    if (mode === 'front') {
      this.tmpCamTarget.set(
        player.pos.x + sinY * 8.0 + vibX * 0.5,
        Math.max(1.5, player.wrapper.position.y + 2.45 + vibY * 0.5),
        player.pos.z + cosY * 8.0
      );
      this.tmpLookTarget.set(player.pos.x, player.wrapper.position.y + 1.1, player.pos.z);
    } else if (mode === 'side') {
      // 6. Side Action Broadcast View (dynamic low tracking shot)
      const sideSway = Math.sin(this.simTime * 0.7) * 1.4;
      this.tmpCamTarget.set(
        player.pos.x - cosY * (9.4 + speedRatio * 1.2) - sinY * (0.8 + sideSway),
        Math.max(1.8, player.wrapper.position.y + 2.7 + Math.sin(this.simTime * 0.9) * 0.35),
        player.pos.z + sinY * (9.4 + speedRatio * 1.2) - cosY * (0.8 + sideSway)
      );
      this.tmpLookTarget.set(
        player.pos.x + sinY * 5.2,
        player.wrapper.position.y + 1.05,
        player.pos.z + cosY * 5.2
      );
      targetRoll = -0.025;
    } else if (mode === 'drone') {
      // 7. Sweeping Cinema Helicopter / Broadcast Aerial Camera
      const sweep = Math.sin(this.simTime * 0.38);
      const backD = 18.5 + Math.cos(this.simTime * 0.28) * 4.5 + speedRatio * 3.5;
      const sideD = sweep * 13.5;
      const altD = 13.5 + Math.cos(this.simTime * 0.32) * 3.2;
      this.tmpCamTarget.set(
        player.pos.x - sinY * backD - cosY * sideD,
        Math.max(10.5, player.wrapper.position.y + altD),
        player.pos.z - cosY * backD + sinY * sideD
      );
      this.tmpLookTarget.set(
        player.pos.x + sinY * 14,
        player.wrapper.position.y + 1.4,
        player.pos.z + cosY * 14
      );
      targetRoll = -sweep * 0.04;
    } else {
      // Chase (Third Person) or Sport Close — dynamic cinematic water-skimming angle with corner swing & banking roll
      const boostPull = player.isBoosting ? 1.45 : 0;
      const backDist =
        (mode === 'sport' ? 7.2 + speedRatio * 1.5 : 10.3 + speedRatio * 2.2) + boostPull;
      const height = mode === 'sport' ? 2.15 : 3.05;
      const lookAhead = mode === 'sport' ? 21 : 25;

      // Subtle cinematic lateral swing toward the outside of the turn + apex look-ahead
      const sideSwing = -this.cameraSteerLead * (mode === 'sport' ? 1.35 : 1.75);
      const apexLead = this.cameraSteerLead * (mode === 'sport' ? 2.4 : 3.1);

      this.tmpCamTarget.set(
        player.pos.x - sinY * backDist + cosY * sideSwing + vibX,
        Math.max(1.45, player.wrapper.position.y + height - speedRatio * 0.18 + vibY),
        player.pos.z - cosY * backDist - sinY * sideSwing
      );
      this.tmpLookTarget.set(
        player.pos.x + sinY * lookAhead + cosY * apexLead,
        player.wrapper.position.y + 2.85,
        player.pos.z + cosY * lookAhead - sinY * apexLead
      );
      // Dynamic cinematic horizon banking roll into turns (±3.2°)
      targetRoll = -this.cameraSteerLead * (mode === 'sport' ? 0.056 : 0.044) * (0.35 + speedRatio * 0.65);
    }

    if (!this.cameraInitialized) {
      this.cameraPosSmooth.copy(this.tmpCamTarget);
      this.cameraLookSmooth.copy(this.tmpLookTarget);
      this.cameraInitialized = true;
    } else {
      const followRate = 1 - Math.exp(-(mode === 'drone' ? 4.2 : 7.6) * dt);
      this.cameraPosSmooth.lerp(this.tmpCamTarget, followRate);
      this.cameraLookSmooth.lerp(this.tmpLookTarget, 1 - Math.exp(-10.5 * dt));
    }

    camera.position.copy(this.cameraPosSmooth);
    camera.lookAt(this.cameraLookSmooth);

    this.cameraRollSmooth = THREE.MathUtils.lerp(
      this.cameraRollSmooth,
      targetRoll,
      1 - Math.exp(-6.5 * dt)
    );
    if (Math.abs(this.cameraRollSmooth) > 0.0005) {
      camera.rotateZ(this.cameraRollSmooth);
    }

    const baseFov = mode === 'sport' ? 57 : mode === 'drone' ? 49 : 53;
    const targetFov = baseFov + speedRatio * 10.5 + (player.isBoosting ? 11 : 0);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 5.8));
      camera.updateProjectionMatrix();
    }
  }

  public getHudSnapshot(): RaceHudSnapshot {
    const player = this.agents[0];
    const isOnline = this.activeMode === 'online_multiplayer';
    const isSolo =
      this.activeMode === 'free_roam' ||
      this.activeMode === 'time_trial' ||
      this.activeMode === 'challenge' ||
      this.activeMode === 'practice';
    const activeAgents: BoatAgent[] = isOnline
      ? [player, ...Array.from(this.onlineRemotes.values()).map((r) => r.agent)]
      : isSolo
      ? [player]
      : this.agents;
    const sorted = [...activeAgents].sort((a, b) => b.totalProgress - a.totalProgress);

    const racers: RacerHudItem[] = sorted.map((a, idx) => ({
      id: a.id,
      name: a.isPlayer && this.localOnlineDisplayName ? this.localOnlineDisplayName : a.name,
      color: a.color,
      isPlayer: a.isPlayer,
      rank: idx + 1,
      x: a.pos.x,
      z: a.pos.z,
      yaw: a.yaw,
      lap: a.lap,
      finished: a.finished,
      finishTimeMs: a.finishTimeMs,
    }));

    const playerRank = racers.find((r) => r.isPlayer)?.rank ?? 1;
    const speedKmh = Math.max(0, Math.round(Math.abs(player.speedForward) * 3.6));
    const speedKnots = Math.round(speedKmh * 0.539957);
    const rpmRatio = THREE.MathUtils.clamp(
      Math.abs(player.speedForward) / (player.topSpeedMs * 1.1) + (player.isBoosting ? 0.2 : 0),
      0.08,
      1
    );

    const gpsDistanceMeters = this.gpsTarget
      ? Math.round(Math.hypot(player.pos.x - this.gpsTarget.x, player.pos.z - this.gpsTarget.z))
      : null;

    // Detect upcoming track curve ahead of the player for overhead turn direction indicator
    let upcomingTurn: RaceHudSnapshot['upcomingTurn'] = null;
    if (this.phase === 'racing' && !this.wrongWay && this.activeMode !== 'free_roam') {
      const samples = this.world.samples;
      const nS = samples.length;
      const i0 = player.closestSampleIdx;
      const sNow = samples[i0];
      const sNear = samples[(i0 + 7) % nS];
      const sMid = samples[(i0 + 15) % nS];
      const sFar = samples[(i0 + 23) % nS];

      const yaw0 = Math.atan2(sNow.tangent.x, sNow.tangent.z);
      const yawNear = Math.atan2(sNear.tangent.x, sNear.tangent.z);
      const yawMid = Math.atan2(sMid.tangent.x, sMid.tangent.z);
      const yawFar = Math.atan2(sFar.tangent.x, sFar.tangent.z);

      const dMid = Math.atan2(Math.sin(yawMid - yaw0), Math.cos(yawMid - yaw0));
      const dAhead = Math.atan2(Math.sin(yawFar - yawNear), Math.cos(yawFar - yawNear));
      const strongerDelta = Math.abs(dMid) >= Math.abs(dAhead) ? dMid : dAhead;
      const absTurn = Math.abs(strongerDelta);

      if (absTurn >= 0.34) {
        const segLen = this.world.totalLength / nS;
        const distSamples = Math.abs(dMid) >= Math.abs(dAhead) ? 10 : 16;
        upcomingTurn = {
          // +deltaYaw turns counter-clockwise (+X) = LEFT; -deltaYaw = RIGHT
          direction: strongerDelta > 0 ? 'left' : 'right',
          severity: absTurn >= 0.78 ? 'sharp' : 'normal',
          distanceMeters: Math.max(15, Math.round((distSamples * segLen) / 5) * 5),
        };
      }
    }

    return {
      phase: this.phase,
      mode: this.activeMode,
      eventTitle: this.activeEventTitle,
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      startLightState: this.startLightState,
      speedKmh,
      speedKnots,
      rpmRatio,
      nitro: Math.round(player.nitro),
      boatHealth: Math.round(player.health),
      isBoosting: player.isBoosting,
      rank: playerRank,
      totalRacers: activeAgents.length,
      lap: player.lap,
      totalLaps: this.activeLaps,
      raceTimeMs: this.raceElapsedMs,
      currentLapTimeMs: Math.max(0, this.raceElapsedMs - player.lapStartMs),
      challengeRemainingMs:
        this.activeMode === 'challenge'
          ? Math.max(0, this.challengeLimitMs - this.raceElapsedMs)
          : null,
      checkpointsCleared: player.checkpointsCleared,
      bestSessionLapMs: player.bestLapMs,
      nextCheckpointIndex: player.nextCheckpoint,
      wrongWay: this.wrongWay,
      isCapsized: player.capsizeTimer > 0,
      upcomingTurn,
      boostBannerTimer: this.boostBannerTimer,
      lapBannerText: this.lapBannerText,
      gpsDistanceMeters,
      gpsTargetName: this.gpsTarget?.name ?? null,
      prizeEarned: this.prizeEarned,
      challengePassed: this.challengePassed,
      commentary: this.audio.getCommentarySubtitle(),
      racers,
    };
  }

  public dispose(): void {
    this.clearOnlineRemotePlayers();
    this.agents.forEach((a) => {
      a.assembly.dispose();
      a.driver.dispose();
    });
    if (this.customPlayerTextureBundle) {
      this.customPlayerTextureBundle.hullSide.texture.dispose();
      this.customPlayerTextureBundle.sideBodon.texture.dispose();
      this.customPlayerTextureBundle.foredeck.texture.dispose();
      if (
        this.customPlayerTextureBundle.windshield.texture !==
        this.basePlayerTextures.windshield.texture
      ) {
        this.customPlayerTextureBundle.windshield.texture.dispose();
      }
    }
    this.extraTexturesToDispose.forEach((b) => {
      b.hullSide.texture.dispose();
      b.sideBodon.texture.dispose();
      b.foredeck.texture.dispose();
      if (b.windshield.texture !== this.basePlayerTextures.windshield.texture) {
        b.windshield.texture.dispose();
      }
    });
    this.sprayGeo.dispose();
    this.sprayTex.dispose();
    this.sprayMat.dispose();
    this.wakeGeo.dispose();
    this.wakeMats.forEach((m) => m.dispose());
    this.boatShadowGeo.dispose();
    this.boatShadowTex.dispose();
    this.boatShadowMats.forEach((m) => m.dispose());
  }
}
