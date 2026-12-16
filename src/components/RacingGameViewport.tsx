import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import * as THREE from 'three';
import { CinematicRendererPipeline } from '../engine/cinematicRenderer';
import { createSpeedboatTextures } from '../engine/liveryTextures';
import {
  createWadukLogungWorld,
  MapLandmark,
  WadukLogungWorld,
} from '../engine/wadukLogungWorld';
import { BoatRaceAudio } from '../engine/gameAudio';
import {
  CAMERA_MODES_ORDER,
  RaceCameraMode,
  RaceControlInput,
  RaceFinishResult,
  RaceHudSnapshot,
  RacePhase,
  RaceStartOptions,
  SpeedboatRaceEngine,
} from '../engine/raceEngine';
import {
  BoatClassSpec,
  BoatCustomLivery,
  BoatUpgradeLevels,
  GameSettings,
} from '../engine/gameStore';
import { OnlineBoatTelemetry } from '../engine/multiplayerClient';

export interface MinimapTrackInfo {
  points: { x: number; z: number }[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  checkpoints: { x: number; z: number }[];
  landmarks: MapLandmark[];
}

export interface TouchControlState {
  steer: number; // -1..+1
  gas: boolean;
  brake: boolean;
  boost: boolean;
}

export interface RacingGameViewportHandle {
  startSession: (opts: RaceStartOptions) => void;
  restartSession: () => void;
  setPhase: (phase: RacePhase) => void;
  togglePause: () => void;
  resetBoat: () => void;
  cycleCamera: () => RaceCameraMode;
  setMuted: (muted: boolean) => void;
  playSplashAudio: () => void;
  applyPlayerBoatConfig: (
    spec: BoatClassSpec,
    upgrades: BoatUpgradeLevels,
    customColorHex?: string,
    customLivery?: BoatCustomLivery
  ) => void;
  setGpsWaypoint: (landmark: MapLandmark | null) => void;
  teleportTo: (x: number, z: number) => void;
  setTouchControls: (patch: Partial<TouchControlState>) => void;
  applyRemoteTelemetry: (playerId: string, state: OnlineBoatTelemetry) => void;
  markRemotePlayerFinished: (playerId: string, finishTimeMs: number) => void;
  removeRemotePlayer: (playerId: string) => void;
}

interface RacingGameViewportProps {
  cameraMode: RaceCameraMode;
  muted: boolean;
  isRotatedLandscape: boolean;
  settings: GameSettings;
  boatSpec: BoatClassSpec;
  boatUpgrades: BoatUpgradeLevels;
  boatCustomColor?: string;
  boatCustomLivery?: BoatCustomLivery;
  onCameraModeChange: (mode: RaceCameraMode) => void;
  onMutedChange: (muted: boolean) => void;
  onHudUpdate: (snapshot: RaceHudSnapshot) => void;
  onTrackReady: (track: MinimapTrackInfo) => void;
  onRaceFinish: (result: RaceFinishResult) => void;
  onOnlineTelemetry?: (telemetry: OnlineBoatTelemetry) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    const lose = gl.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    return /SwiftShader|llvmpipe|Software|Mesa OffScreen|Apple Software/i.test(renderer);
  } catch {
    return false;
  }
}

export const RacingGameViewport = forwardRef<
  RacingGameViewportHandle,
  RacingGameViewportProps
>(function RacingGameViewport(
  {
    cameraMode,
    muted,
    isRotatedLandscape,
    settings,
    boatSpec,
    boatUpgrades,
    boatCustomColor,
    boatCustomLivery,
    onCameraModeChange,
    onMutedChange,
    onHudUpdate,
    onTrackReady,
    onRaceFinish,
    onOnlineTelemetry,
  },
  ref
) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const flareOverlayRef = useRef<SVGSVGElement | null>(null);
  const flareStarRef = useRef<SVGGElement | null>(null);
  const flareStreakRef = useRef<SVGRectElement | null>(null);
  const flareG1Ref = useRef<SVGGElement | null>(null);
  const flareG2Ref = useRef<SVGGElement | null>(null);
  const flareRingRef = useRef<SVGGElement | null>(null);
  const flareG4Ref = useRef<SVGGElement | null>(null);
  const flareG5Ref = useRef<SVGCircleElement | null>(null);
  const flareG6Ref = useRef<SVGGElement | null>(null);
  const engineRef = useRef<SpeedboatRaceEngine | null>(null);
  const worldRef = useRef<WadukLogungWorld | null>(null);
  const audioRef = useRef<BoatRaceAudio | null>(null);
  const sceneObjsRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    cinematic: CinematicRendererPipeline;
    sunLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    fillLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    baseSunOffset: THREE.Vector3;
    isSoftwareGl: boolean;
  } | null>(null);

  const cameraModeRef = useRef<RaceCameraMode>(cameraMode);
  const mutedRef = useRef<boolean>(muted);
  const rotatedRef = useRef<boolean>(isRotatedLandscape);
  const settingsRef = useRef<GameSettings>(settings);
  const onCameraModeChangeRef = useRef(onCameraModeChange);
  const onMutedChangeRef = useRef(onMutedChange);
  const onHudUpdateRef = useRef(onHudUpdate);
  const onTrackReadyRef = useRef(onTrackReady);
  const onRaceFinishRef = useRef(onRaceFinish);
  const onOnlineTelemetryRef = useRef(onOnlineTelemetry);

  cameraModeRef.current = cameraMode;
  mutedRef.current = muted;
  rotatedRef.current = isRotatedLandscape;
  settingsRef.current = settings;
  onCameraModeChangeRef.current = onCameraModeChange;
  onMutedChangeRef.current = onMutedChange;
  onHudUpdateRef.current = onHudUpdate;
  onTrackReadyRef.current = onTrackReady;
  onRaceFinishRef.current = onRaceFinish;
  onOnlineTelemetryRef.current = onOnlineTelemetry;

  const keysRef = useRef<Record<string, boolean>>({});
  const touchRef = useRef<TouchControlState>({
    steer: 0,
    gas: false,
    brake: false,
    boost: false,
  });
  const gyroSteerRef = useRef<number>(0);

  // Sync audio mute
  useEffect(() => {
    audioRef.current?.setMuted(muted);
  }, [muted]);

  // Live-sync Graphics, Weather, Time of Day, Audio Volumes & Vibration when settings change
  useEffect(() => {
    const objs = sceneObjsRef.current;
    const world = worldRef.current;
    const engine = engineRef.current;
    const audio = audioRef.current;

    if (audio) {
      audio.setVolumes({
        master: settings.masterVolume,
        music: settings.musicVolume,
        engine: settings.engineVolume,
        sfx: settings.sfxVolume,
        musicEnabled: settings.musicEnabled,
        commentatorEnabled: settings.commentatorEnabled ?? true,
        commentatorVolume: settings.commentatorVolume ?? 0.95,
      });
    }

    if (objs && world && engine) {
      world.applyEnvironment(
        settings.timeOfDay,
        settings.weather,
        objs.scene,
        objs.sunLight,
        objs.hemiLight,
        objs.fillLight
      );
      objs.baseSunOffset.copy(objs.sunLight.position).normalize().multiplyScalar(220);
      objs.sunLight.target.position.set(0, 0, 0);
      objs.sunLight.target.updateMatrixWorld();
      world.setWaterReflection(settings.waterReflection);
      objs.cinematic.setQuality(settings.graphicsQuality);
      objs.cinematic.applyEnvironment(settings.timeOfDay, settings.weather);
      engine.setNightLights(settings.timeOfDay === 'night' || settings.weather === 'rain');
      engine.syncEnvironment(settings.timeOfDay, settings.weather, world.getSunDirection());
      engine.setVibrationEnabled(settings.vibrationEnabled);

      objs.renderer.toneMappingExposure =
        settings.timeOfDay === 'sunset'
          ? 0.98
          : settings.timeOfDay === 'morning'
          ? 0.95
          : settings.timeOfDay === 'night'
          ? 1.20
          : 0.94;

      if (!objs.isSoftwareGl) {
        const dpr = window.devicePixelRatio || 1;
        const qualScale =
          settings.graphicsQuality === 'low'
            ? Math.min(dpr, 1.0)
            : settings.graphicsQuality === 'medium'
            ? Math.min(dpr, 1.4)
            : settings.graphicsQuality === 'high'
            ? Math.min(dpr, 1.8)
            : Math.min(dpr, 2.0);
        objs.renderer.setPixelRatio(qualScale);
        const container = mountRef.current;
        if (container) {
          const w = container.clientWidth || window.innerWidth;
          const h = container.clientHeight || window.innerHeight;
          if (w >= 32 && h >= 32) {
            objs.cinematic.resize(w, h);
          }
        }
        const shadowsOn = settings.shadowsEnabled && settings.graphicsQuality !== 'low';
        objs.renderer.shadowMap.enabled = shadowsOn;
        objs.sunLight.castShadow = shadowsOn;
        world.setShadowsEnabled(shadowsOn);

        // Subtle grazing sunlight rim light (brighter cool moonlight rim at night for crisp boat/shore contours)
        objs.rimLight.color.set(
          settings.timeOfDay === 'sunset'
            ? '#ffad66'
            : settings.timeOfDay === 'morning'
            ? '#ffe0b2'
            : settings.timeOfDay === 'night'
            ? '#93c0ff'
            : '#bfe4fa'
        );
        objs.rimLight.intensity =
          settings.timeOfDay === 'night'
            ? 0.46
            : settings.weather === 'rain'
            ? 0.14
            : settings.timeOfDay === 'sunset'
            ? 0.22
            : 0.16;
      }
    }
  }, [settings]);

  // Live-sync Player Boat Class / Upgrades / Custom Paint & Livery on exact 3D speedboat
  useEffect(() => {
    engineRef.current?.applyPlayerBoatConfig(
      boatSpec,
      boatUpgrades,
      boatCustomColor,
      boatCustomLivery
    );
  }, [boatSpec, boatUpgrades, boatCustomColor, boatCustomLivery]);

  useImperativeHandle(ref, () => ({
    startSession: (opts: RaceStartOptions) => {
      engineRef.current?.startSession(opts);
      const world = worldRef.current;
      if (world) {
        onTrackReadyRef.current({
          points: [...world.minimapPoints],
          bounds: { ...world.minimapBounds },
          checkpoints: world.checkpoints.map((c) => ({ x: c.position.x, z: c.position.z })),
          landmarks: [...world.landmarks],
        });
      }
      if (engineRef.current) {
        onHudUpdateRef.current(engineRef.current.getHudSnapshot());
      }
    },
    restartSession: () => {
      engineRef.current?.restartCurrentSession();
      if (engineRef.current) {
        onHudUpdateRef.current(engineRef.current.getHudSnapshot());
      }
    },
    setPhase: (phase: RacePhase) => {
      engineRef.current?.setPhase(phase);
      if (engineRef.current) {
        onHudUpdateRef.current(engineRef.current.getHudSnapshot());
      }
    },
    togglePause: () => {
      const eng = engineRef.current;
      if (!eng) return;
      const phase = eng.getPhase();
      if (phase === 'paused') eng.setPaused(false);
      else if (phase === 'racing' || phase === 'countdown') eng.setPaused(true);
      onHudUpdateRef.current(eng.getHudSnapshot());
    },
    resetBoat: () => {
      engineRef.current?.resetPlayerToTrack();
    },
    cycleCamera: () => {
      const idx = CAMERA_MODES_ORDER.indexOf(cameraModeRef.current);
      const next = CAMERA_MODES_ORDER[(idx + 1) % CAMERA_MODES_ORDER.length];
      cameraModeRef.current = next;
      onCameraModeChangeRef.current(next);
      return next;
    },
    setMuted: (m: boolean) => {
      mutedRef.current = m;
      audioRef.current?.setMuted(m);
      onMutedChangeRef.current(m);
    },
    playSplashAudio: () => {
      audioRef.current?.playDolphinSplash();
    },
    applyPlayerBoatConfig: (spec, upgrades, customColorHex, customLivery) => {
      engineRef.current?.applyPlayerBoatConfig(spec, upgrades, customColorHex, customLivery);
    },
    setGpsWaypoint: (landmark) => {
      engineRef.current?.setGpsWaypoint(
        landmark ? { name: landmark.name, x: landmark.waterX, z: landmark.waterZ } : null
      );
    },
    teleportTo: (x, z) => {
      engineRef.current?.teleportPlayerTo(x, z);
    },
    setTouchControls: (patch) => {
      touchRef.current = { ...touchRef.current, ...patch };
    },
    applyRemoteTelemetry: (playerId, state) => {
      engineRef.current?.applyRemoteTelemetry(playerId, state);
    },
    markRemotePlayerFinished: (playerId, finishTimeMs) => {
      engineRef.current?.markRemotePlayerFinished(playerId, finishTimeMs);
    },
    removeRemotePlayer: (playerId) => {
      engineRef.current?.removeRemotePlayer(playerId);
    },
  }));

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    // 1. Full-HD WebGLRenderer (Maximum Photorealistic Sharpness & ACES Filmic Color)
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const initDpr = window.devicePixelRatio || 1;
    const initQuality = settingsRef.current.graphicsQuality;
    const initPixelRatio = isSoftwareGl
      ? 1
      : initQuality === 'low'
      ? Math.min(initDpr, 1.0)
      : initQuality === 'medium'
      ? Math.min(initDpr, 1.4)
      : initQuality === 'high'
      ? Math.min(initDpr, 1.8)
      : Math.min(initDpr, 2.0);
    renderer.setPixelRatio(initPixelRatio);
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl && settingsRef.current.shadowsEnabled;
    if (!isSoftwareGl) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 2. Scene, Fog & Calibrated Outdoor HDR Sky-Dome PMREM Environment + Post-Processing Pipeline
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#6fb8df');
    scene.fog = new THREE.FogExp2('#96cce6', 0.00115);

    // 3. Natural High-Contrast Sunlight with High-Resolution Player-Following PCFSoft Shadows
    const hemiLight = new THREE.HemisphereLight('#c4e8ff', '#214d3a', 0.78);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff4dc', 1.85);
    sunLight.position.set(-145, 185, 125);
    if (!isSoftwareGl) {
      const initShadows = settingsRef.current.shadowsEnabled && initQuality !== 'low';
      sunLight.castShadow = initShadows;
      const maxTex = renderer.capabilities.maxTextureSize;
      const shRes =
        initQuality === 'ultra'
          ? maxTex >= 4096
            ? 4096
            : 2048
          : initQuality === 'high'
          ? 2048
          : 1024;
      sunLight.shadow.mapSize.set(shRes, shRes);
      sunLight.shadow.camera.near = 20;
      sunLight.shadow.camera.far = 480;
      const d = 54;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.00048;
      sunLight.shadow.normalBias = 0.042;
      sunLight.shadow.radius = 2.6;
    }
    scene.add(sunLight);
    scene.add(sunLight.target);

    const fillLight = new THREE.DirectionalLight('#90d0f5', 0.40);
    fillLight.position.set(140, 72, -160);
    scene.add(fillLight);

    // Subtle Grazing Rim Backlight for wet gelcoat & stainless contour highlights
    const rimLight = new THREE.DirectionalLight('#cdeaff', 0.36);
    rimLight.position.set(165, 86, -135);
    scene.add(rimLight);

    const baseSunOffset = new THREE.Vector3(-185, 108, 155).normalize().multiplyScalar(220);

    // 4. Camera (tighter near/far ratio boosts depth precision 2.5x to prevent distant Z-fighting flicker)
    const camera = new THREE.PerspectiveCamera(54, width / height, 0.48, 2800);
    camera.position.set(-15, 7, -235);

    const cinematic = new CinematicRendererPipeline(
      renderer,
      scene,
      camera,
      width,
      height,
      isSoftwareGl,
      initQuality
    );

    sceneObjsRef.current = {
      renderer,
      scene,
      camera,
      cinematic,
      sunLight,
      hemiLight,
      fillLight,
      rimLight,
      baseSunOffset,
      isSoftwareGl,
    };

    // 5. Build Waduk Logung World, 16x Anisotropic Textures, Audio & Race Engine
    const maxAniso = isSoftwareGl ? 1 : Math.min(16, renderer.capabilities.getMaxAnisotropy());
    const playerTextures = createSpeedboatTextures(maxAniso);
    const world = createWadukLogungWorld(isSoftwareGl, maxAniso, 1);
    worldRef.current = world;
    scene.add(world.group);

    world.applyEnvironment(
      settingsRef.current.timeOfDay,
      settingsRef.current.weather,
      scene,
      sunLight,
      hemiLight,
      fillLight
    );
    world.setWaterReflection(settingsRef.current.waterReflection);
    world.setShadowsEnabled(
      !isSoftwareGl && settingsRef.current.shadowsEnabled && initQuality !== 'low'
    );
    cinematic.applyEnvironment(settingsRef.current.timeOfDay, settingsRef.current.weather);
    renderer.toneMappingExposure =
      settingsRef.current.timeOfDay === 'sunset'
        ? 0.98
        : settingsRef.current.timeOfDay === 'morning'
        ? 0.95
        : settingsRef.current.timeOfDay === 'night'
        ? 1.20
        : 0.94;
    rimLight.color.set(settingsRef.current.timeOfDay === 'night' ? '#93c0ff' : '#bfe4fa');
    rimLight.intensity = settingsRef.current.timeOfDay === 'night' ? 0.46 : 0.16;
    baseSunOffset.copy(sunLight.position).normalize().multiplyScalar(220);

    const audio = new BoatRaceAudio();
    audio.setMuted(mutedRef.current);
    audio.setVolumes({
      master: settingsRef.current.masterVolume,
      music: settingsRef.current.musicVolume,
      engine: settingsRef.current.engineVolume,
      sfx: settingsRef.current.sfxVolume,
      musicEnabled: settingsRef.current.musicEnabled,
      commentatorEnabled: settingsRef.current.commentatorEnabled ?? true,
      commentatorVolume: settingsRef.current.commentatorVolume ?? 0.95,
    });
    audioRef.current = audio;

    const engine = new SpeedboatRaceEngine(
      world,
      playerTextures,
      audio,
      isSoftwareGl,
      maxAniso,
      (res) => onRaceFinishRef.current(res),
      (telemetry) => onOnlineTelemetryRef.current?.(telemetry)
    );
    engine.applyPlayerBoatConfig(boatSpec, boatUpgrades, boatCustomColor, boatCustomLivery);
    engine.setNightLights(
      settingsRef.current.timeOfDay === 'night' || settingsRef.current.weather === 'rain'
    );
    engine.syncEnvironment(
      settingsRef.current.timeOfDay,
      settingsRef.current.weather,
      world.getSunDirection()
    );
    engine.setVibrationEnabled(settingsRef.current.vibrationEnabled);
    engineRef.current = engine;
    scene.add(engine.boatsGroup);
    scene.add(engine.sprayMesh);

    onTrackReadyRef.current({
      points: world.minimapPoints,
      bounds: world.minimapBounds,
      checkpoints: world.checkpoints.map((c) => ({ x: c.position.x, z: c.position.z })),
      landmarks: world.landmarks,
    });
    onHudUpdateRef.current(engine.getHudSnapshot());

    // 6. Interactive Garage 360° Pointer Drag on Canvas (works in natural & auto-rotated Landscape)
    let isDraggingGarage = false;
    let lastPointerAxis = 0;
    const onPointerDown = (e: PointerEvent) => {
      if (engine.getPhase() !== 'garage') return;
      isDraggingGarage = true;
      lastPointerAxis = rotatedRef.current ? e.clientY : e.clientX;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingGarage || engine.getPhase() !== 'garage') return;
      const currAxis = rotatedRef.current ? e.clientY : e.clientX;
      const delta = currAxis - lastPointerAxis;
      lastPointerAxis = currAxis;
      engine.rotateGarageCamera(-delta * 0.01);
    };
    const onPointerUp = () => {
      isDraggingGarage = false;
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    // 7. Gyroscope Tilt Listener (for Android / Mobile Gyro Control Mode)
    const onDeviceOrientation = (e: DeviceOrientationEvent) => {
      if (settingsRef.current.controlScheme !== 'gyro') {
        gyroSteerRef.current = 0;
        return;
      }
      // Landscape tilt uses beta; portrait uses gamma — support smoothly
      const rawTilt =
        window.innerWidth > window.innerHeight ? (e.beta ?? 0) : (e.gamma ?? 0);
      const norm = THREE.MathUtils.clamp(-rawTilt / 28, -1, 1);
      gyroSteerRef.current = Math.abs(norm) < 0.08 ? 0 : norm;
    };
    window.addEventListener('deviceorientation', onDeviceOrientation);

    // 8. Desktop Keyboard Controls
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'Space'
      ) {
        e.preventDefault();
      }
      keysRef.current[e.code] = true;

      if (e.repeat) return;

      if (e.code === 'KeyC') {
        const idx = CAMERA_MODES_ORDER.indexOf(cameraModeRef.current);
        const next = CAMERA_MODES_ORDER[(idx + 1) % CAMERA_MODES_ORDER.length];
        cameraModeRef.current = next;
        onCameraModeChangeRef.current(next);
      } else if (e.code === 'KeyR') {
        engine.resetPlayerToTrack();
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        const p = engine.getPhase();
        if (p === 'paused') engine.setPaused(false);
        else if (p === 'racing' || p === 'countdown') engine.setPaused(true);
        onHudUpdateRef.current(engine.getHudSnapshot());
      } else if (e.code === 'KeyM') {
        const nextMuted = !mutedRef.current;
        mutedRef.current = nextMuted;
        audio.setMuted(nextMuted);
        onMutedChangeRef.current(nextMuted);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    const onBlur = () => {
      keysRef.current = {};
      touchRef.current = { steer: 0, gas: false, brake: false, boost: false };
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    // 9. Resize Handling & WebGL Context Recovery (prevents dark/black screen after WhatsApp/tab switch or keyboard resize)
    let isContextLost = false;
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      if (w < 32 || h < 32) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      cinematic.resize(w, h);
    };
    const resizeObs = new ResizeObserver(onResize);
    resizeObs.observe(container);

    const onWebglContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
    };
    const onWebglContextRestored = () => {
      isContextLost = false;
      const cfg = settingsRef.current;
      world.applyEnvironment(cfg.timeOfDay, cfg.weather, scene, sunLight, hemiLight, fillLight);
      world.setWaterReflection(cfg.waterReflection);
      cinematic.setQuality(cfg.graphicsQuality);
      cinematic.applyEnvironment(cfg.timeOfDay, cfg.weather);
      engine.syncEnvironment(cfg.timeOfDay, cfg.weather, world.getSunDirection());
      baseSunOffset.copy(sunLight.position).normalize().multiplyScalar(220);
      onResize();
      const vis = engine.getVisualTelemetry();
      cinematic.render(
        {
          time: vis.time,
          speedRatio: vis.speedRatio,
          isBoosting: vis.isBoosting,
          splashIntensity: vis.splashIntensity,
          cameraMode: cameraModeRef.current,
          sunDirection: world.getSunDirection(),
        },
        0.016
      );
    };
    const onVisibilityChange = () => {
      if (!document.hidden && !isContextLost) {
        onResize();
      }
    };
    renderer.domElement.addEventListener('webglcontextlost', onWebglContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onWebglContextRestored, false);
    document.addEventListener('visibilitychange', onVisibilityChange);

    // 10. Continuous Game Loop with Software-WebGL-Safe Pacing & Optional FPS Cap
    const afterDraw = (fn: () => void) =>
      requestAnimationFrame(() => setTimeout(fn, 0));

    let disposed = false;
    let rafId = 0;
    let lastTime = performance.now();
    let lastRenderTime = lastTime;
    let hudAccum = 0;

    const controlInput: RaceControlInput = {
      throttle: 0,
      brake: 0,
      steer: 0,
      boost: false,
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const fpsLimit = settingsRef.current.fpsLimit;
      const minFrameMs = fpsLimit < 60 ? 1000 / fpsLimit : 0;

      if (!isSoftwareGl && minFrameMs > 0 && now - lastRenderTime < minFrameMs * 0.92) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const rawFrameMs = now - lastTime;
      const dt = Math.min(rawFrameMs / 1000, 0.05);
      lastTime = now;
      lastRenderTime = now;

      const k = keysRef.current;
      const t = touchRef.current;
      const cfg = settingsRef.current;

      const keyGas = k.KeyW || k.ArrowUp ? 1 : 0;
      const keyBrake = k.KeyS || k.ArrowDown ? 1 : 0;
      const keySteer = (k.KeyA || k.ArrowLeft ? 1 : 0) - (k.KeyD || k.ArrowRight ? 1 : 0);
      const keyBoost = Boolean(k.ShiftLeft || k.ShiftRight || k.Space);

      const brakeVal = Math.max(keyBrake, t.brake ? 1 : 0);
      const gasVal =
        brakeVal > 0
          ? 0
          : Math.max(keyGas, t.gas ? 1 : 0, cfg.autoAccelerate ? 1 : 0);

      let rawSteer = keySteer !== 0 ? keySteer : t.steer !== 0 ? t.steer : gyroSteerRef.current;
      if (cfg.invertSteering) rawSteer = -rawSteer;
      controlInput.throttle = gasVal;
      controlInput.brake = brakeVal;
      controlInput.steer = THREE.MathUtils.clamp(rawSteer * cfg.steeringSensitivity, -1, 1);
      controlInput.boost = keyBoost || t.boost;

      try {
        engine.step(dt, controlInput, camera, cameraModeRef.current);

        const activePhase = engine.getPhase();

        // Smoothly follow player with sun shadow frustum (no abrupt 2m snapping jumps that cause shadow flicker)
        if (!isSoftwareGl && sunLight.castShadow && activePhase !== 'paused') {
          const pPos = engine.getPlayerPosition();
          sunLight.target.position.set(pPos.x, 0, pPos.z);
          sunLight.position.set(
            pPos.x + baseSunOffset.x,
            Math.max(36, baseSunOffset.y),
            pPos.z + baseSunOffset.z
          );
          sunLight.target.updateMatrixWorld();
        }

        if (!isContextLost) {
          const vis = engine.getVisualTelemetry();
          cinematic.render(
            {
              time: vis.time,
              speedRatio: vis.speedRatio,
              isBoosting: vis.isBoosting,
              splashIntensity: vis.splashIntensity,
              cameraMode: cameraModeRef.current,
              sunDirection: world.getSunDirection(),
            },
            dt
          );

          // Ultra-smooth, flicker-free optical sun lens flare overlay on monitor
          const flareSvg = flareOverlayRef.current;
          if (flareSvg) {
            const fs = cinematic.getSunFlareState();
            if (fs.postHandled || fs.vis < 0.01) {
              if (flareSvg.style.opacity !== '0') {
                flareSvg.style.opacity = '0';
              }
            } else {
              const sx = fs.x * 1000;
              const sy = (1 - fs.y) * 562.5;
              const ax = 500 - sx;
              const ay = 281.25 - sy;
              flareSvg.style.opacity = String(Math.min(0.28, fs.vis * 0.42));
              flareStarRef.current?.setAttribute(
                'transform',
                `translate(${sx.toFixed(1)},${sy.toFixed(1)})`
              );
              flareStreakRef.current?.setAttribute('x', (sx - 380).toFixed(1));
              flareStreakRef.current?.setAttribute('y', (sy - 7).toFixed(1));
              flareG1Ref.current?.setAttribute(
                'transform',
                `translate(${(sx + ax * 0.38).toFixed(1)},${(sy + ay * 0.38).toFixed(1)})`
              );
              flareG2Ref.current?.setAttribute(
                'transform',
                `translate(${(sx + ax * 0.74).toFixed(1)},${(sy + ay * 0.74).toFixed(1)})`
              );
              flareRingRef.current?.setAttribute(
                'transform',
                `translate(${(sx + ax * 1.24).toFixed(1)},${(sy + ay * 1.24).toFixed(1)})`
              );
              flareG4Ref.current?.setAttribute(
                'transform',
                `translate(${(sx + ax * 1.54).toFixed(1)},${(sy + ay * 1.54).toFixed(1)})`
              );
              flareG5Ref.current?.setAttribute('cx', (sx + ax * 1.82).toFixed(1));
              flareG5Ref.current?.setAttribute('cy', (sy + ay * 1.82).toFixed(1));
              flareG6Ref.current?.setAttribute(
                'transform',
                `translate(${(sx + ax * 2.08).toFixed(1)},${(sy + ay * 2.08).toFixed(1)})`
              );
            }
          }
        }

        // Adaptive React HUD cadence: snappy ~11 Hz in active racing, ultra-light ~3 Hz in menus/garage
        const hudInterval =
          activePhase === 'racing' || activePhase === 'countdown' ? 0.09 : 0.35;
        hudAccum += dt;
        if (hudAccum >= hudInterval) {
          hudAccum = 0;
          onHudUpdateRef.current(engine.getHudSnapshot());
        }
      } catch (err) {
        console.error('[RacingGameViewport] Frame step error:', err);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onWebglContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onWebglContextRestored);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('deviceorientation', onDeviceOrientation);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);

      engine.dispose();
      world.dispose();
      audio.dispose();
      playerTextures.hullSide.texture.dispose();
      playerTextures.sideBodon.texture.dispose();
      playerTextures.foredeck.texture.dispose();
      playerTextures.windshield.texture.dispose();
      playerTextures.outboard.texture.dispose();
      playerTextures.dashboard.texture.dispose();
      playerTextures.contactShadow.dispose();
      cinematic.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // Intentionally initialize WebGL viewport once; live settings/boat configs sync via dedicated effects
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative h-full w-full select-none outline-none touch-none overflow-hidden">
      <div
        ref={mountRef}
        className="h-full w-full select-none outline-none touch-none"
        aria-label="LOGUNG RACE 3D Speedboat Arena by Dolphin Studio"
      />
      <svg
        ref={flareOverlayRef}
        viewBox="0 0 1000 562.5"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0 mix-blend-screen"
      >
        <defs>
          <radialGradient id="lfCoreGrad">
            <stop offset="0%" stopColor="#fff3d1" stopOpacity="0.26" />
            <stop offset="35%" stopColor="#ffd996" stopOpacity="0.11" />
            <stop offset="100%" stopColor="#ffb85c" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="lfStreakGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#5ecbff" stopOpacity="0" />
            <stop offset="28%" stopColor="#72d6ff" stopOpacity="0.12" />
            <stop offset="50%" stopColor="#fff0cc" stopOpacity="0.28" />
            <stop offset="72%" stopColor="#72d6ff" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#5ecbff" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="lfPeachGrad">
            <stop offset="0%" stopColor="#ff9db2" stopOpacity="0.34" />
            <stop offset="70%" stopColor="#ffb470" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#ff9db2" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect ref={flareStreakRef} x="-200" y="-200" width="760" height="14" fill="url(#lfStreakGrad)" />

        <g ref={flareStarRef}>
          <circle r="92" fill="url(#lfCoreGrad)" />
          <polygon points="0,-96 4,-8 96,0 4,8 0,96 -4,8 -96,0 -4,-8" fill="#fff2cf" fillOpacity="0.34" />
          <polygon
            points="0,-78 3,-6 78,0 3,6 0,78 -3,6 -78,0 -3,-6"
            fill="#ffe1a3"
            fillOpacity="0.26"
            transform="rotate(60)"
          />
          <polygon
            points="0,-78 3,-6 78,0 3,6 0,78 -3,6 -78,0 -3,-6"
            fill="#ffe1a3"
            fillOpacity="0.26"
            transform="rotate(120)"
          />
        </g>

        <g ref={flareG1Ref}>
          <polygon
            points="22,0 11,19 -11,19 -22,0 -11,-19 11,-19"
            fill="#ffd97a"
            fillOpacity="0.16"
            stroke="#ffe8a8"
            strokeOpacity="0.28"
            strokeWidth="1.4"
          />
        </g>

        <g ref={flareG2Ref}>
          <polygon
            points="36,0 18,31 -18,31 -36,0 -18,-31 18,-31"
            fill="#e4f29c"
            fillOpacity="0.12"
            stroke="#fff0b0"
            strokeOpacity="0.24"
            strokeWidth="1.6"
          />
        </g>

        <g ref={flareRingRef}>
          <circle r="66" fill="none" stroke="#ff7c66" strokeOpacity="0.22" strokeWidth="4" />
          <circle r="61" fill="none" stroke="#c8f278" strokeOpacity="0.22" strokeWidth="3.5" />
          <circle r="56" fill="none" stroke="#64d2ff" strokeOpacity="0.26" strokeWidth="4" />
        </g>

        <g ref={flareG4Ref}>
          <polygon
            points="30,0 15,26 -15,26 -30,0 -15,-26 15,-26"
            fill="#48e8cb"
            fillOpacity="0.16"
            stroke="#78ffea"
            strokeOpacity="0.30"
            strokeWidth="1.6"
          />
        </g>

        <circle ref={flareG5Ref} cx="-100" cy="-100" r="24" fill="url(#lfPeachGrad)" />

        <g ref={flareG6Ref}>
          <polygon
            points="13,0 6.5,11.2 -6.5,11.2 -13,0 -6.5,-11.2 6.5,-11.2"
            fill="#ffd970"
            fillOpacity="0.24"
            stroke="#fff0a6"
            strokeOpacity="0.36"
            strokeWidth="1.2"
          />
        </g>
      </svg>
    </div>
  );
});
