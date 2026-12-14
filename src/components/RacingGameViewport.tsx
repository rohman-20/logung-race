import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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
    customColorHex?: string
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
  const engineRef = useRef<SpeedboatRaceEngine | null>(null);
  const worldRef = useRef<WadukLogungWorld | null>(null);
  const audioRef = useRef<BoatRaceAudio | null>(null);
  const sceneObjsRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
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
      engine.setNightLights(settings.timeOfDay === 'night' || settings.weather === 'rain');
      engine.setVibrationEnabled(settings.vibrationEnabled);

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
        const shadowsOn = settings.shadowsEnabled && settings.graphicsQuality !== 'low';
        objs.renderer.shadowMap.enabled = shadowsOn;
        objs.sunLight.castShadow = shadowsOn;
        world.setShadowsEnabled(shadowsOn);
        objs.renderer.toneMappingExposure =
          settings.timeOfDay === 'sunset'
            ? 0.96
            : settings.timeOfDay === 'morning'
            ? 0.93
            : settings.timeOfDay === 'night'
            ? 1.02
            : 0.92;

        // Subtle grazing sunlight rim light for hull edge separation (without washing out albedo)
        objs.rimLight.color.set(
          settings.timeOfDay === 'sunset'
            ? '#ffad66'
            : settings.timeOfDay === 'morning'
            ? '#ffe0b2'
            : settings.timeOfDay === 'night'
            ? '#5c8ef0'
            : '#bfe4fa'
        );
        objs.rimLight.intensity =
          settings.weather === 'rain'
            ? 0.16
            : settings.timeOfDay === 'sunset'
            ? 0.42
            : settings.timeOfDay === 'night'
            ? 0.24
            : 0.30;
      }
    }
  }, [settings]);

  // Live-sync Player Boat Class / Upgrades / Custom Paint on exact .OBJ speedboat
  useEffect(() => {
    engineRef.current?.applyPlayerBoatConfig(boatSpec, boatUpgrades, boatCustomColor);
  }, [boatSpec, boatUpgrades, boatCustomColor]);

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
    applyPlayerBoatConfig: (spec, upgrades, customColorHex) => {
      engineRef.current?.applyPlayerBoatConfig(spec, upgrades, customColorHex);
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
    renderer.toneMappingExposure = 0.92;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl && settingsRef.current.shadowsEnabled;
    if (!isSoftwareGl) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // 2. Scene, Fog & Calibrated PBR Environment Reflections
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#6fb8df');
    scene.fog = new THREE.FogExp2('#96cce6', 0.00115);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.82;
    roomEnv.dispose();
    pmrem.dispose();

    // 3. Natural High-Contrast Sunlight with Fast 1024x1024 Player-Following Shadows
    const hemiLight = new THREE.HemisphereLight('#c4e8ff', '#214d3a', 0.78);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff4dc', 1.85);
    sunLight.position.set(-145, 185, 125);
    if (!isSoftwareGl) {
      const initShadows = settingsRef.current.shadowsEnabled && initQuality !== 'low';
      sunLight.castShadow = initShadows;
      const shRes = initQuality === 'medium' ? 1024 : 2048;
      sunLight.shadow.mapSize.set(shRes, shRes);
      sunLight.shadow.camera.near = 20;
      sunLight.shadow.camera.far = 480;
      const d = 46;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.00035;
      sunLight.shadow.normalBias = 0.024;
      sunLight.shadow.radius = 1.5;
    }
    scene.add(sunLight);
    scene.add(sunLight.target);

    const fillLight = new THREE.DirectionalLight('#84c8f0', 0.34);
    fillLight.position.set(120, 65, -140);
    scene.add(fillLight);

    // Subtle Grazing Rim Backlight for wet gelcoat & stainless contour highlights
    const rimLight = new THREE.DirectionalLight('#bfe4fa', 0.30);
    rimLight.position.set(145, 78, -115);
    scene.add(rimLight);

    const baseSunOffset = new THREE.Vector3(-145, 185, 125).normalize().multiplyScalar(220);

    // 4. Camera
    const camera = new THREE.PerspectiveCamera(54, width / height, 0.25, 2200);
    camera.position.set(12, 6, -158);

    sceneObjsRef.current = {
      renderer,
      scene,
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
    world.setShadowsEnabled(
      !isSoftwareGl && settingsRef.current.shadowsEnabled && initQuality !== 'low'
    );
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
    engine.applyPlayerBoatConfig(boatSpec, boatUpgrades, boatCustomColor);
    engine.setNightLights(
      settingsRef.current.timeOfDay === 'night' || settingsRef.current.weather === 'rain'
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
      baseSunOffset.copy(sunLight.position).normalize().multiplyScalar(220);
      onResize();
      renderer.render(scene, camera);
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

        // Keep sun shadow frustum centered & texel-snapped around the player's speedboat
        if (!isSoftwareGl && sunLight.castShadow && activePhase !== 'paused') {
          const pPos = engine.getPlayerPosition();
          const snap = 2.0;
          const sx = Math.round(pPos.x / snap) * snap;
          const sz = Math.round(pPos.z / snap) * snap;
          sunLight.target.position.set(sx, 0, sz);
          sunLight.position.set(
            sx + baseSunOffset.x,
            Math.max(36, baseSunOffset.y),
            sz + baseSunOffset.z
          );
          sunLight.target.updateMatrixWorld();
        }

        if (!isContextLost) {
          renderer.render(scene, camera);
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
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // Intentionally initialize WebGL viewport once; live settings/boat configs sync via dedicated effects
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={mountRef}
      className="h-full w-full select-none outline-none touch-none"
      aria-label="LOGUNG RACE 3D Speedboat Arena by Dolphin Studio"
    />
  );
});
