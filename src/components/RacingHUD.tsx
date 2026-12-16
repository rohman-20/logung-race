import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  CornerUpLeft,
  CornerUpRight,
  Eye,
  EyeOff,
  Headphones,
  Map as MapIcon,
  Maximize2,
  Mic,
  MicOff,
  Move,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Shield,
  Sliders,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { RaceCameraMode, RaceHudSnapshot } from '../engine/raceEngine';
import { VoiceChatSnapshot } from '../engine/voiceChatManager';
import {
  cloneDefaultHudLayout,
  ControlScheme,
  DEFAULT_HUD_LAYOUT,
  GameSettings,
  HudElementKey,
  HudElementStyle,
  SaveProfile,
} from '../engine/gameStore';
import { MinimapTrackInfo, TouchControlState } from './RacingGameViewport';
import { toggleLandscapeFullscreen } from './LandscapeGuard';
import { VirtualSteeringWheel } from './SteeringWheelControl';

interface RacingHUDProps {
  hud: RaceHudSnapshot | null;
  track: MinimapTrackInfo | null;
  profile: SaveProfile;
  cameraMode: RaceCameraMode;
  muted: boolean;
  isRotatedLandscape: boolean;
  onRestartRace: () => void;
  onReturnToMenu: () => void;
  onTogglePause: () => void;
  onOpenPauseSettings: () => void;
  onOpenPauseMap: () => void;
  onResetBoat: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onTouchControlsChange: (patch: Partial<TouchControlState>) => void;
  onUpdateSettings: (next: GameSettings) => void;
  onlineRoomCode?: string | null;
  isOnlineHost?: boolean;
  onReturnToOnlineLobby?: () => void;
  voiceState?: VoiceChatSnapshot;
  onToggleVoiceMic?: () => void;
  onToggleVoiceSpeaker?: () => void;
  onDismissVoiceError?: () => void;
}

const HUD_ELEMENT_META: { key: HudElementKey; label: string }[] = [
  { key: 'map', label: 'Maps' },
  { key: 'topButtons', label: 'Tombol Atas' },
  { key: 'raceInfo', label: 'Info Lap' },
  { key: 'speedometer', label: 'Speedometer' },
  { key: 'steer', label: 'Stir' },
  { key: 'pedals', label: 'Gas / Rem' },
];

function formatRaceTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '--:--.--';
  const clamped = Math.max(0, Math.floor(ms));
  const mins = Math.floor(clamped / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const hundredths = Math.floor((clamped % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(
    hundredths
  ).padStart(2, '0')}`;
}

const CAMERA_LABEL: Record<RaceCameraMode, string> = {
  chase: 'Third Person',
  sport: 'Sport Dekat',
  cockpit: 'Kokpit',
  bow: 'First Person',
  front: 'Depan',
  side: 'Samping',
  drone: 'Drone',
};

function VirtualJoystick({
  opacity,
  scale,
  isRotatedLandscape,
  onSteerChange,
}: {
  opacity: number;
  scale: number;
  isRotatedLandscape: boolean;
  onSteerChange: (val: number) => void;
}) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [knobX, setKnobX] = useState(0);

  const handleMove = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const center = isRotatedLandscape
      ? rect.top + rect.height / 2
      : rect.left + rect.width / 2;
    const span = isRotatedLandscape ? rect.height : rect.width;
    const maxR = span * 0.36;
    const pointerPos = isRotatedLandscape ? clientY : clientX;
    const dx = Math.max(-maxR, Math.min(maxR, pointerPos - center));
    setKnobX(dx / Math.max(0.5, scale));
    // Left = +1, Right = -1
    onSteerChange(-(dx / maxR));
  };

  return (
    <div
      ref={padRef}
      style={{ opacity }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        handleMove(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.buttons === 0 && e.pressure === 0) return;
        handleMove(e.clientX, e.clientY);
      }}
      onPointerUp={() => {
        setKnobX(0);
        onSteerChange(0);
      }}
      onPointerCancel={() => {
        setKnobX(0);
        onSteerChange(0);
      }}
      className="pointer-events-auto relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-cyan-400/70 bg-slate-950/75 touch-none select-none"
    >
      <div className="h-1 w-16 rounded-full bg-slate-700/80" />
      <div
        className="absolute h-12 w-12 rounded-full border-2 border-white bg-[#1459d1] shadow-lg"
        style={{ transform: `translateX(${knobX}px)` }}
      />
    </div>
  );
}

export function RacingHUD({
  hud,
  track,
  profile,
  cameraMode,
  muted,
  isRotatedLandscape,
  onRestartRace,
  onReturnToMenu,
  onTogglePause,
  onOpenPauseSettings,
  onOpenPauseMap,
  onResetBoat,
  onCycleCamera,
  onToggleMute,
  onTouchControlsChange,
  onUpdateSettings,
  onlineRoomCode = null,
  isOnlineHost = false,
  onReturnToOnlineLobby,
  voiceState,
  onToggleVoiceMic,
  onToggleVoiceSpeaker,
  onDismissVoiceError,
}: RacingHUDProps) {
  const [isEditingHud, setIsEditingHud] = useState(false);
  const [editDraft, setEditDraft] = useState<GameSettings>(profile.settings);
  const [selectedHudKey, setSelectedHudKey] = useState<HudElementKey>('steer');
  const [hudPanelCollapsed, setHudPanelCollapsed] = useState(false);
  const [draggingHudKey, setDraggingHudKey] = useState<HudElementKey | null>(null);
  const wasUnpausedRef = useRef(false);
  const dragStateRef = useRef<{
    key: HudElementKey;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  if (!hud) return null;

  const phase = hud.phase;
  const activeSettings: GameSettings = isEditingHud ? editDraft : profile.settings;
  const isActivePlay = phase === 'racing' || phase === 'countdown' || phase === 'paused';

  if (!isActivePlay && phase !== 'finished') return null;

  const getElStyle = (key: HudElementKey): HudElementStyle => ({
    ...DEFAULT_HUD_LAYOUT[key],
    ...(activeSettings.hudLayout?.[key] ?? {}),
  });

  const openHudEditor = () => {
    const clonedLayout = {
      map: { ...DEFAULT_HUD_LAYOUT.map, ...(profile.settings.hudLayout?.map ?? {}) },
      topButtons: { ...DEFAULT_HUD_LAYOUT.topButtons, ...(profile.settings.hudLayout?.topButtons ?? {}) },
      raceInfo: { ...DEFAULT_HUD_LAYOUT.raceInfo, ...(profile.settings.hudLayout?.raceInfo ?? {}) },
      speedometer: { ...DEFAULT_HUD_LAYOUT.speedometer, ...(profile.settings.hudLayout?.speedometer ?? {}) },
      steer: { ...DEFAULT_HUD_LAYOUT.steer, ...(profile.settings.hudLayout?.steer ?? {}) },
      pedals: { ...DEFAULT_HUD_LAYOUT.pedals, ...(profile.settings.hudLayout?.pedals ?? {}) },
    };
    setEditDraft({
      ...profile.settings,
      hudLayout: clonedLayout,
    });
    setSelectedHudKey('map');
    if (phase === 'racing' || phase === 'countdown') {
      wasUnpausedRef.current = true;
      onTogglePause();
    } else {
      wasUnpausedRef.current = false;
    }
    setIsEditingHud(true);
  };

  const closeHudEditor = (save: boolean) => {
    if (save) {
      onUpdateSettings(editDraft);
    }
    setIsEditingHud(false);
    if (wasUnpausedRef.current && phase === 'paused') {
      wasUnpausedRef.current = false;
      onTogglePause();
    }
  };

  const patchElement = (key: HudElementKey, patch: Partial<HudElementStyle>) => {
    setEditDraft((prev) => {
      const current = {
        ...DEFAULT_HUD_LAYOUT[key],
        ...(prev.hudLayout?.[key] ?? {}),
      };
      return {
        ...prev,
        hudLayout: {
          ...cloneDefaultHudLayout(),
          ...(prev.hudLayout ?? {}),
          [key]: { ...current, ...patch },
        },
      };
    });
  };

  const handleElementPointerDown = (key: HudElementKey, e: ReactPointerEvent<HTMLElement>) => {
    if (!isEditingHud) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedHudKey(key);
    setDraggingHudKey(key);
    const curr = getElStyle(key);
    dragStateRef.current = {
      key,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: curr.x,
      origY: curr.y,
    };
  };

  const handleElementPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragStateRef.current;
    if (!isEditingHud || !drag) return;
    e.preventDefault();
    const rawDx = e.clientX - drag.startClientX;
    const rawDy = e.clientY - drag.startClientY;
    const dx = isRotatedLandscape ? rawDy : rawDx;
    const dy = isRotatedLandscape ? -rawDx : rawDy;
    const maxX = Math.max(360, Math.round(window.innerWidth * 0.85));
    const maxY = Math.max(260, Math.round(window.innerHeight * 0.85));
    const nextX = Math.max(-maxX, Math.min(maxX, Math.round(drag.origX + dx)));
    const nextY = Math.max(-maxY, Math.min(maxY, Math.round(drag.origY + dy)));
    patchElement(drag.key, { x: nextX, y: nextY });
  };

  const handleElementPointerUp = () => {
    dragStateRef.current = null;
    setDraggingHudKey(null);
  };

  const editBoxClass = (key: HudElementKey) =>
    isEditingHud
      ? `pointer-events-auto relative cursor-grab active:cursor-grabbing touch-none select-none rounded-xl ring-2 transition-shadow ${
          selectedHudKey === key
            ? 'ring-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.45)] z-40'
            : 'ring-cyan-400/70 ring-offset-1 ring-offset-slate-950/60 z-30'
        }`
      : '';

  const editBadge = (key: HudElementKey, label: string, visible: boolean) =>
    isEditingHud ? (
      <div
        className={`pointer-events-none absolute -top-5 left-0 flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[9px] font-black uppercase shadow ${
          selectedHudKey === key
            ? 'bg-amber-400 text-slate-950'
            : 'bg-cyan-500 text-slate-950'
        }`}
      >
        <Move className="h-2.5 w-2.5" />
        <span>{label}</span>
        {!visible && <span className="ml-0.5 text-rose-900">(MATI)</span>}
      </div>
    ) : null;

  const mapLayout = getElStyle('map');
  const topBtnLayout = getElStyle('topButtons');
  const raceInfoLayout = getElStyle('raceInfo');
  const speedoLayout = getElStyle('speedometer');
  const steerLayout = getElStyle('steer');
  const pedalLayout = getElStyle('pedals');

  // Minimap SVG projection (compact top-left racing circuit map)
  const mapWidth = 116;
  const mapHeight = 92;
  const mapPad = 10;
  const projectMap = (x: number, z: number) => {
    if (!track) return { px: mapWidth / 2, py: mapHeight / 2 };
    const { minX, maxX, minZ, maxZ } = track.bounds;
    const scale = Math.min(
      (mapWidth - mapPad * 2) / Math.max(1, maxX - minX),
      (mapHeight - mapPad * 2) / Math.max(1, maxZ - minZ)
    );
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    return {
      px: mapWidth * 0.5 + (x - cx) * scale,
      py: mapHeight * 0.5 - (z - cz) * scale,
    };
  };

  const trackPathD = track
    ? track.points
        .map((pt, i) => {
          const { px, py } = projectMap(pt.x, pt.z);
          return `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
        })
        .join(' ') + ' Z'
    : '';

  const activeCp =
    track && hud.mode !== 'free_roam'
      ? track.checkpoints[hud.nextCheckpointIndex % track.checkpoints.length]
      : null;
  const activeCpProj = activeCp ? projectMap(activeCp.x, activeCp.z) : null;

  const displaySpeed =
    activeSettings.speedUnit === 'knots' ? hud.speedKnots : hud.speedKmh;
  const displayUnit = activeSettings.speedUnit === 'knots' ? 'KNOT' : 'KM/H';

  const highSpeedRatio =
    phase === 'racing' ? Math.max(0, Math.min(1, (hud.speedKmh - 74) / 42)) : 0;
  const speedRushOpacity = hud.isBoosting
    ? Math.max(0.55, highSpeedRatio * 0.85)
    : highSpeedRatio * 0.38;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-3 sm:p-5">
      {/* High-Speed Peripheral Action Rush & Nitro Rim Glow (purely peripheral, zero center clutter) */}
      {phase === 'racing' && speedRushOpacity > 0.03 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-200"
          style={{
            opacity: speedRushOpacity,
            background: hud.isBoosting
              ? 'radial-gradient(ellipse 70% 66% at 50% 50%, rgba(0,0,0,0) 60%, rgba(14,165,233,0.18) 84%, rgba(251,146,60,0.34) 100%)'
              : 'radial-gradient(ellipse 74% 70% at 50% 50%, rgba(0,0,0,0) 64%, rgba(56,189,248,0.12) 88%, rgba(2,12,28,0.28) 100%)',
          }}
        />
      )}
      {phase === 'racing' && hud.isBoosting && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 opacity-35"
          style={{
            background:
              'repeating-conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0.0) 0deg 6deg, rgba(186,230,253,0.22) 6deg 6.8deg, rgba(255,255,255,0.0) 6.8deg 14deg)',
            maskImage:
              'radial-gradient(ellipse 68% 64% at 50% 50%, transparent 62%, black 98%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 68% 64% at 50% 50%, transparent 62%, black 98%)',
          }}
        />
      )}

      {isEditingHud && (
        <div
          className="pointer-events-none absolute inset-0 z-10 backdrop-blur-[1px]"
          style={{
            backgroundColor: 'rgba(3, 10, 26, 0.56)',
            backgroundImage:
              'linear-gradient(rgba(56,189,248,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.12) 1px, transparent 1px)',
            backgroundSize: '32px 32px',
          }}
        />
      )}

      {/* TOP BAR: Race Telemetry + Maps (Left) & Camera / Map / Audio / Layout / Pause (Right) */}
      <div className="relative z-20 flex items-start justify-between gap-2">
        {isActivePlay && (
          <div className="flex flex-col items-start gap-1.5">
            {/* Compact Top-Left Position & Lap Strip */}
            {(raceInfoLayout.visible || isEditingHud) && (
              <div
                onPointerDown={(e) => handleElementPointerDown('raceInfo', e)}
                onPointerMove={handleElementPointerMove}
                onPointerUp={handleElementPointerUp}
                onPointerCancel={handleElementPointerUp}
                style={{
                  transform: `translate(${raceInfoLayout.x}px, ${raceInfoLayout.y}px) scale(${raceInfoLayout.scale})`,
                  transformOrigin: 'top left',
                  opacity: raceInfoLayout.visible ? raceInfoLayout.opacity : 0.32,
                }}
                className={`pointer-events-auto flex flex-wrap items-stretch gap-1.5 ${editBoxClass('raceInfo')}`}
              >
                {editBadge('raceInfo', 'Info Lap', raceInfoLayout.visible)}
                {/* Position Box (Hidden in Free Roam / Solo Time Trial) */}
                {hud.totalRacers > 1 && (
                  <div className="flex flex-col justify-center rounded-lg border border-cyan-500/40 bg-[#040d21]/88 px-2 py-1 text-white shadow-md">
                    <span className="text-[8px] font-bold tracking-wider text-cyan-400 uppercase leading-none">
                      Posisi
                    </span>
                    <div className="mt-0.5 flex items-baseline gap-0.5 font-mono-tabular">
                      <span className="text-base font-black leading-none text-amber-400 sm:text-lg">
                        {hud.rank}
                      </span>
                      <span className="text-[10px] font-bold text-slate-400">
                        /{hud.totalRacers}
                      </span>
                    </div>
                  </div>
                )}

                {hud.mode === 'online_multiplayer' && onlineRoomCode && (
                  <div className="flex flex-col justify-center rounded-lg border border-emerald-400/50 bg-emerald-950/80 px-2 py-1 text-white shadow-md">
                    <span className="text-[8px] font-black tracking-wider text-emerald-300 uppercase leading-none">
                      ONLINE
                    </span>
                    <span className="mt-0.5 font-mono text-[11px] font-black tracking-wider text-white leading-none">
                      {onlineRoomCode}
                    </span>
                  </div>
                )}

              {/* Mode / Lap / Timer / GPS Bar (Compact) */}
              <div className="flex items-center gap-2 rounded-lg border border-slate-700/90 bg-[#040d21]/88 px-2.5 py-1 text-white shadow-md">
                {hud.mode === 'free_roam' ? (
                  <div>
                    <div className="text-[8px] font-bold tracking-wider text-emerald-400 uppercase leading-none">
                      FREE ROAM · BENDUNG LOGUNG
                    </div>
                    <div className="mt-0.5 text-[10px] font-extrabold text-white">
                      {hud.gpsTargetName ? (
                        <span className="inline-flex items-center gap-1 text-cyan-300">
                          <Navigation className="h-3 w-3" />
                          GPS: {hud.gpsTargetName} ({hud.gpsDistanceMeters} m)
                        </span>
                      ) : (
                        'Klik Map untuk tujuan GPS'
                      )}
                    </div>
                  </div>
                ) : hud.mode === 'challenge' ? (
                  <>
                    <div>
                      <div className="text-[8px] font-bold tracking-wider text-amber-400 uppercase leading-none">
                        Checkpoint
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-xs font-black leading-none sm:text-sm">
                        {hud.checkpointsCleared}/8
                      </div>
                    </div>
                    <div className="h-5 w-px bg-slate-700" />
                    <div>
                      <div className="text-[8px] font-bold tracking-wider text-rose-400 uppercase leading-none">
                        Waktu
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-xs font-black leading-none text-rose-200 sm:text-sm">
                        {formatRaceTime(hud.challengeRemainingMs)}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <div className="text-[8px] font-bold tracking-wider text-slate-400 uppercase leading-none">
                        Putaran
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-xs font-black leading-none sm:text-sm">
                        {hud.lap}
                        <span className="text-[10px] font-semibold text-slate-400">
                          /{hud.mode === 'practice' ? '∞' : hud.totalLaps}
                        </span>
                      </div>
                    </div>
                    <div className="h-5 w-px bg-slate-700" />
                    <div>
                      <div className="text-[8px] font-bold tracking-wider text-slate-400 uppercase leading-none">
                        Waktu
                      </div>
                      <div className="mt-0.5 font-mono-tabular text-[11px] font-bold leading-none text-cyan-200 sm:text-xs">
                        {formatRaceTime(hud.raceTimeMs)}
                      </div>
                    </div>
                  </>
                )}

                {/* Boat Hull Integrity */}
                <div className="hidden h-5 w-px bg-slate-700 md:block" />
                <div className="hidden items-center gap-1 md:flex">
                  <Shield
                    className={`h-3 w-3 ${
                      hud.boatHealth > 60
                        ? 'text-emerald-400'
                        : hud.boatHealth > 30
                        ? 'text-amber-400'
                        : 'text-rose-400'
                    }`}
                  />
                  <span className="font-mono-tabular text-[10px] font-bold text-slate-200">
                    {hud.boatHealth}%
                  </span>
                </div>
              </div>
              </div>
            )}

            {/* Top-Left Live Circuit Mini Map (Movable / Resizable / Clickable to open Full Map) */}
            {(mapLayout.visible || isEditingHud) && (
              <div
                onPointerDown={(e) => handleElementPointerDown('map', e)}
                onPointerMove={handleElementPointerMove}
                onPointerUp={handleElementPointerUp}
                onPointerCancel={handleElementPointerUp}
                style={{
                  transform: `translate(${mapLayout.x}px, ${mapLayout.y}px) scale(${mapLayout.scale})`,
                  transformOrigin: 'top left',
                  opacity: mapLayout.visible ? mapLayout.opacity : 0.32,
                }}
                className={`pointer-events-auto ${editBoxClass('map')}`}
              >
                {editBadge('map', 'Maps', mapLayout.visible)}
                <button
                  type="button"
                  onClick={() => {
                    if (!isEditingHud) onOpenPauseMap();
                  }}
                  title="Klik untuk buka Peta Lengkap BENDUNG LOGUNG"
                  className={`block rounded-lg border border-cyan-500/40 bg-[#040d21]/85 p-1.5 text-left shadow-lg hover:border-cyan-400 cursor-pointer ${
                    isEditingHud ? 'pointer-events-none' : ''
                  }`}
                >
                  <div className="mb-0.5 flex items-center justify-between px-0.5">
                    <span className="text-[8px] font-extrabold tracking-wider text-cyan-300 uppercase">
                      Maps · Logung
                    </span>
                    <span className="text-[8px] font-bold text-slate-400">GPS</span>
                  </div>
                  <svg width={mapWidth} height={mapHeight} className="block">
                    {trackPathD && (
                      <>
                        <path
                          d={trackPathD}
                          fill="none"
                          stroke="#0f3d56"
                          strokeWidth={8}
                          strokeLinejoin="round"
                        />
                        <path
                          d={trackPathD}
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth={1.8}
                          strokeLinejoin="round"
                          strokeOpacity={0.85}
                        />
                      </>
                    )}
                    {activeCpProj && (
                      <circle
                        cx={activeCpProj.px}
                        cy={activeCpProj.py}
                        r={4.2}
                        fill="none"
                        stroke="#facc15"
                        strokeWidth={1.8}
                      />
                    )}
                    {hud.racers.map((r) => {
                      const { px, py } = projectMap(r.x, r.z);
                      return r.isPlayer ? (
                        <circle
                          key={r.id}
                          cx={px}
                          cy={py}
                          r={3.8}
                          fill="#ffffff"
                          stroke="#1459d1"
                          strokeWidth={2}
                        />
                      ) : (
                        <circle
                          key={r.id}
                          cx={px}
                          cy={py}
                          r={2.8}
                          fill={r.color}
                          stroke="#0f172a"
                          strokeWidth={0.9}
                        />
                      );
                    })}
                  </svg>
                </button>
              </div>
            )}

            {/* Compact Live Online Friends Standings (1–5 Players) */}
            {hud.mode === 'online_multiplayer' && !isEditingHud && hud.racers.length > 0 && (
              <div className="pointer-events-none hidden w-40 rounded-lg border border-emerald-500/40 bg-[#040d21]/82 px-2 py-1.5 text-[10px] text-white shadow-md sm:block">
                <div className="mb-1 flex items-center justify-between text-[8px] font-black tracking-wider text-emerald-300 uppercase">
                  <span>Klasemen Live</span>
                  <span>{hud.racers.length}/5</span>
                </div>
                <div className="space-y-0.5">
                  {hud.racers.map((r) => {
                    const peerV = voiceState?.peerVoice[r.id];
                    const isTalking = r.isPlayer
                      ? Boolean(voiceState?.isLocalSpeaking)
                      : Boolean(peerV?.speaking);
                    const isMicActive = r.isPlayer
                      ? Boolean(voiceState?.micOn)
                      : Boolean(peerV?.micOn);
                    return (
                      <div
                        key={r.id}
                        className={`flex items-center justify-between gap-1.5 rounded px-1 py-0.5 ${
                          isTalking
                            ? 'bg-emerald-500/30 font-black text-emerald-100'
                            : r.isPlayer
                            ? 'bg-cyan-500/25 font-black text-white'
                            : 'text-slate-200'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-1">
                          <span className="w-3 font-mono-tabular font-black text-amber-300">
                            {r.rank}
                          </span>
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: r.color }}
                          />
                          <span className="truncate">{r.name}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {isTalking ? (
                            <Mic className="h-2.5 w-2.5 text-emerald-300 animate-pulse" />
                          ) : isMicActive ? (
                            <Mic className="h-2.5 w-2.5 text-cyan-400/75" />
                          ) : null}
                          <span className="font-mono-tabular text-[9px] text-slate-400">
                            {r.finished ? 'FIN' : `L${r.lap}`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Top-Right Action Bar (Customizable Position / Size / Opacity) */}
        {(topBtnLayout.visible || isEditingHud) && (
          <div
            onPointerDown={(e) => handleElementPointerDown('topButtons', e)}
            onPointerMove={handleElementPointerMove}
            onPointerUp={handleElementPointerUp}
            onPointerCancel={handleElementPointerUp}
            style={{
              transform: `translate(${topBtnLayout.x}px, ${topBtnLayout.y}px) scale(${topBtnLayout.scale})`,
              transformOrigin: 'top right',
              opacity: topBtnLayout.visible ? topBtnLayout.opacity : 0.32,
            }}
            className={`pointer-events-auto ml-auto flex flex-wrap items-center justify-end gap-1.5 ${editBoxClass('topButtons')}`}
          >
            {editBadge('topButtons', 'Tombol Atas', topBtnLayout.visible)}
            <div className={`flex flex-wrap items-center justify-end gap-1.5 ${isEditingHud ? 'pointer-events-none' : ''}`}>
            {isActivePlay && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (!isEditingHud) onCycleCamera();
                  }}
                  title="Ganti Kamera (C)"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/90 bg-[#040d21]/90 px-2.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5 text-cyan-400" />
                  <span className="hidden sm:inline">{CAMERA_LABEL[cameraMode]}</span>
                  <kbd className="rounded bg-slate-800 px-1 py-0.5 text-[10px] font-bold text-slate-400">
                    C
                  </kbd>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!isEditingHud) onOpenPauseMap();
                  }}
                  title="Buka Full Map GPS"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700/90 bg-[#040d21]/90 px-2.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <MapIcon className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="hidden md:inline">Map</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!isEditingHud) openHudEditor();
                  }}
                  title="Atur Posisi Maps & Tombol Layar"
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/55 bg-[#0b2349]/95 px-2.5 py-2 text-xs font-bold text-cyan-200 hover:bg-[#1459d1] cursor-pointer"
                >
                  <Sliders className="h-3.5 w-3.5 text-cyan-300" />
                  <span className="hidden md:inline">HUD</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!isEditingHud) onResetBoat();
                  }}
                  title="Reset ke Lintasan (R)"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700/90 bg-[#040d21]/90 px-2.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!isEditingHud) onTogglePause();
                  }}
                  title="Jeda (P / Esc)"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700/90 bg-[#040d21]/90 px-2.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  {phase === 'paused' ? (
                    <Play className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Pause className="h-3.5 w-3.5 text-slate-100" />
                  )}
                </button>
              </>
            )}

            {/* Online Multiplayer Voice Chat Controls: Mik ON/OFF & Suara Teman ON/OFF */}
            {hud.mode === 'online_multiplayer' && voiceState && (
              <>
                <button
                  type="button"
                  disabled={voiceState.micBusy}
                  onClick={() => {
                    if (!isEditingHud) onToggleVoiceMic?.();
                  }}
                  title={
                    voiceState.micOn
                      ? 'Matikan Mikrofon Obrolan Mabar'
                      : 'Hidupkan Mikrofon untuk Berbicara dengan Teman'
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-black transition cursor-pointer disabled:opacity-60 ${
                    voiceState.micOn
                      ? voiceState.isLocalSpeaking
                        ? 'border-emerald-300 bg-emerald-500 text-slate-950 shadow-[0_0_16px_rgba(16,185,129,0.75)]'
                        : 'border-emerald-400/80 bg-emerald-950/90 text-emerald-300 hover:bg-emerald-900'
                      : 'border-rose-500/65 bg-rose-950/85 text-rose-200 hover:bg-rose-900'
                  }`}
                >
                  {voiceState.micOn ? (
                    <Mic className="h-3.5 w-3.5" />
                  ) : (
                    <MicOff className="h-3.5 w-3.5" />
                  )}
                  <span className="text-[11px]">
                    {voiceState.micBusy ? '...' : voiceState.micOn ? 'Mik' : 'Mik'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!isEditingHud) onToggleVoiceSpeaker?.();
                  }}
                  title={
                    voiceState.speakerOn
                      ? 'Matikan Suara Obrolan Teman'
                      : 'Hidupkan Suara Obrolan Teman'
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-black transition cursor-pointer ${
                    voiceState.speakerOn
                      ? 'border-cyan-400/80 bg-cyan-950/90 text-cyan-200 hover:bg-cyan-900'
                      : 'border-rose-500/65 bg-rose-950/85 text-rose-200 hover:bg-rose-900'
                  }`}
                >
                  {voiceState.speakerOn ? (
                    <Headphones className="h-3.5 w-3.5" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" />
                  )}
                  <span className="text-[11px]">
                    {voiceState.speakerOn ? 'Suara' : 'Bisukan'}
                  </span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                if (!isEditingHud) void toggleLandscapeFullscreen();
              }}
              title="Layar Penuh Landscape"
              className="inline-flex items-center justify-center rounded-lg border border-slate-700/90 bg-[#040d21]/90 p-2 text-cyan-300 hover:bg-slate-800 cursor-pointer"
            >
              <Maximize2 className="h-4 w-4" />
            </button>

            {hud.mode !== 'online_multiplayer' && (
              <button
                type="button"
                onClick={() => {
                  if (!isEditingHud) {
                    onUpdateSettings({
                      ...profile.settings,
                      commentatorEnabled: !(profile.settings.commentatorEnabled ?? true),
                    });
                  }
                }}
                title="Toggle Komentator Balap (ID)"
                className="inline-flex items-center justify-center rounded-lg border border-slate-700/90 bg-[#040d21]/90 p-2 text-slate-100 hover:bg-slate-800 cursor-pointer"
              >
                {(profile.settings.commentatorEnabled ?? true) ? (
                  <Mic className="h-4 w-4 text-emerald-400" />
                ) : (
                  <MicOff className="h-4 w-4 text-slate-500" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (!isEditingHud) onToggleMute();
              }}
              title="Toggle Suara Efek Game (M)"
              className="inline-flex items-center justify-center rounded-lg border border-slate-700/90 bg-[#040d21]/90 p-2 text-slate-100 hover:bg-slate-800 cursor-pointer"
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-rose-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-cyan-400" />
              )}
            </button>
            </div>
          </div>
        )}
      </div>

      {/* Inline Voice Permission Error Toast during Online Race */}
      {hud.mode === 'online_multiplayer' && voiceState?.error && (
        <div className="pointer-events-none fixed inset-x-0 top-14 z-40 flex justify-center px-3">
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-amber-400/75 bg-amber-950/92 px-3 py-1.5 text-[11px] font-bold text-amber-100 shadow-xl">
            <span>{voiceState.error}</span>
            <button
              type="button"
              onClick={onDismissVoiceError}
              className="rounded p-0.5 text-amber-300 hover:bg-amber-900 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* TOP-CENTER RACE ALERTS & UPCOMING TURN DIRECTION INDICATOR (pinned high at top edge) */}
      {phase === 'racing' && (
        <div className="pointer-events-none fixed inset-x-0 top-2.5 z-30 flex flex-col items-center gap-1.5 px-3 sm:top-4">
          {hud.isCapsized && (
            <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl border-2 border-amber-400 bg-rose-950/92 px-4 py-1.5 text-white shadow-xl">
              <div className="text-left leading-tight">
                <div className="text-xs font-black tracking-wider text-amber-300 uppercase sm:text-sm">
                  SPEEDBOAT TERBALIK!
                </div>
                <div className="text-[10px] font-medium text-rose-200">
                  Kembali otomatis ke balapan...
                </div>
              </div>
              <button
                type="button"
                onClick={onResetBoat}
                className="rounded-lg bg-amber-400 px-2.5 py-1 text-[10px] font-black tracking-wider text-slate-950 uppercase hover:bg-amber-300 cursor-pointer"
              >
                LANJUT (R)
              </button>
            </div>
          )}

          {!hud.isCapsized && hud.wrongWay && (
            <div className="rounded-xl border-2 border-rose-500 bg-rose-950/92 px-4 py-1.5 text-center shadow-xl">
              <div className="text-xs font-black tracking-wider text-rose-200 uppercase sm:text-sm">
                ARAH SALAH! PUTAR BALIK
              </div>
              <div className="text-[10px] font-medium text-rose-300">
                Tekan R untuk reset ke jalur
              </div>
            </div>
          )}

          {!hud.isCapsized && !hud.wrongWay && hud.startLightState === 'off' && hud.lapBannerText && (
            <div className="rounded-xl border border-cyan-400/80 bg-[#040d21]/92 px-5 py-1.5 text-center shadow-xl">
              <div className="text-sm font-black tracking-wider text-cyan-300 uppercase sm:text-base">
                {hud.lapBannerText}
              </div>
            </div>
          )}

          {!hud.isCapsized && !hud.wrongWay && !hud.lapBannerText && hud.boostBannerTimer > 0 && (
            <div className="flex items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-950/92 px-3.5 py-1.5 text-amber-200 shadow-lg">
              <Zap className="h-3.5 w-3.5 text-amber-300" />
              <span className="text-[11px] font-black tracking-wider uppercase sm:text-xs">
                BINTANG NITRO +40%!
              </span>
            </div>
          )}

          {!hud.isCapsized && !hud.wrongWay && hud.upcomingTurn && (
            <div
              className={`flex items-center gap-2 rounded-xl border-2 px-3.5 py-1.5 shadow-xl backdrop-blur-sm ${
                hud.upcomingTurn.severity === 'sharp'
                  ? 'border-orange-400 bg-orange-950/92 text-amber-100'
                  : 'border-amber-400/90 bg-[#040d21]/90 text-amber-200'
              }`}
            >
              {hud.upcomingTurn.direction === 'left' && (
                <div className="flex items-center gap-0.5 animate-pulse text-amber-300">
                  <CornerUpLeft className="h-5 w-5 stroke-[2.8]" />
                  {hud.upcomingTurn.severity === 'sharp' && (
                    <CornerUpLeft className="-ml-2 h-5 w-5 stroke-[2.8] text-orange-400" />
                  )}
                </div>
              )}

              <div className="text-center leading-tight">
                <div className="text-[11px] font-black tracking-wider uppercase sm:text-xs">
                  {hud.upcomingTurn.severity === 'sharp'
                    ? hud.upcomingTurn.direction === 'left'
                      ? 'TIKUNGAN TAJAM KIRI'
                      : 'TIKUNGAN TAJAM KANAN'
                    : hud.upcomingTurn.direction === 'left'
                    ? 'BELOK KIRI'
                    : 'BELOK KANAN'}
                </div>
                <div className="font-mono-tabular text-[9px] font-bold text-amber-300/90">
                  {hud.upcomingTurn.distanceMeters} m
                </div>
              </div>

              {hud.upcomingTurn.direction === 'right' && (
                <div className="flex items-center gap-0.5 animate-pulse text-amber-300">
                  {hud.upcomingTurn.severity === 'sharp' && (
                    <CornerUpRight className="-mr-2 h-5 w-5 stroke-[2.8] text-orange-400" />
                  )}
                  <CornerUpRight className="h-5 w-5 stroke-[2.8]" />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* OVERHEAD RACING START LIGHTS GANTRY (MERAH - KUNING - HIJAU DI ATAS) */}
      {(phase === 'countdown' || (phase === 'racing' && hud.startLightState === 'green')) &&
        hud.startLightState !== 'off' && (
          <div className="pointer-events-none fixed inset-x-0 top-1.5 z-40 flex flex-col items-center sm:top-2.5">
            {/* Twin metallic ceiling mounting struts */}
            <div className="flex w-36 justify-between px-4 sm:w-44">
              <div className="h-2.5 w-2 rounded-t bg-slate-700 border-x border-slate-500/60" />
              <div className="h-2.5 w-2 rounded-t bg-slate-700 border-x border-slate-500/60" />
            </div>

            {/* Dark overhead gantry housing with Red - Yellow - Green lamps */}
            <div className="flex items-center gap-3 rounded-2xl border-2 border-slate-600/80 bg-[#070d1a]/95 px-4 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.85)] sm:gap-4 sm:px-5 sm:py-3">
              {/* MERAH */}
              <div className="flex flex-col items-center gap-1">
                <div
                  className={`h-9 w-9 rounded-full border-2 transition-all duration-150 sm:h-11 sm:w-11 ${
                    hud.startLightState === 'red'
                      ? 'border-red-200 bg-red-500 shadow-[0_0_24px_8px_rgba(239,68,68,0.85)] scale-105'
                      : 'border-red-950/80 bg-red-950/60'
                  }`}
                />
                <span
                  className={`text-[8px] font-black tracking-widest uppercase ${
                    hud.startLightState === 'red' ? 'text-red-300' : 'text-slate-500'
                  }`}
                >
                  MERAH
                </span>
              </div>

              {/* KUNING */}
              <div className="flex flex-col items-center gap-1">
                <div
                  className={`h-9 w-9 rounded-full border-2 transition-all duration-150 sm:h-11 sm:w-11 ${
                    hud.startLightState === 'yellow'
                      ? 'border-yellow-100 bg-amber-400 shadow-[0_0_24px_8px_rgba(250,204,21,0.85)] scale-105'
                      : 'border-amber-950/80 bg-amber-950/60'
                  }`}
                />
                <span
                  className={`text-[8px] font-black tracking-widest uppercase ${
                    hud.startLightState === 'yellow' ? 'text-amber-200' : 'text-slate-500'
                  }`}
                >
                  KUNING
                </span>
              </div>

              {/* HIJAU */}
              <div className="flex flex-col items-center gap-1">
                <div
                  className={`h-9 w-9 rounded-full border-2 transition-all duration-150 sm:h-11 sm:w-11 ${
                    hud.startLightState === 'green'
                      ? 'border-emerald-100 bg-emerald-400 shadow-[0_0_26px_9px_rgba(34,197,94,0.9)] scale-110'
                      : 'border-emerald-950/80 bg-emerald-950/60'
                  }`}
                />
                <span
                  className={`text-[8px] font-black tracking-widest uppercase ${
                    hud.startLightState === 'green' ? 'text-emerald-300' : 'text-slate-500'
                  }`}
                >
                  HIJAU
                </span>
              </div>
            </div>

            {/* Compact status readout directly beneath overhead gantry */}
            <div
              className={`mt-1.5 rounded-full border px-3.5 py-0.5 text-[11px] font-black tracking-[0.22em] uppercase shadow-lg sm:text-xs ${
                hud.startLightState === 'green'
                  ? 'border-emerald-300/80 bg-emerald-600/90 text-white'
                  : hud.startLightState === 'yellow'
                  ? 'border-amber-300/80 bg-amber-500/90 text-slate-950'
                  : 'border-red-300/75 bg-red-600/90 text-white'
              }`}
            >
              {hud.startLightState === 'green'
                ? 'GAS POLL!'
                : hud.countdownValue >= 3
                ? `${hud.countdownValue} · BERSIAP`
                : `${hud.countdownValue} · SIAPKAN MESIN`}
            </div>
          </div>
        )}

      {/* CENTER SPACER */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center py-1" />

      {/* LIVE INDONESIAN SPORTSCASTER BROADCAST CAPTION BAR */}
      {!isEditingHud &&
        phase !== 'paused' &&
        (profile.settings.commentatorEnabled ?? true) &&
        hud.commentary?.active &&
        hud.commentary.text && (
          <div className="pointer-events-none fixed inset-x-0 bottom-3 z-30 flex justify-center px-4 sm:bottom-5">
            <div
              className={`flex max-w-md items-center gap-2.5 rounded-xl border px-3.5 py-2 shadow-2xl backdrop-blur-md transition-all ${
                hud.commentary.tone === 'hype'
                  ? 'border-cyan-400/75 bg-[#04112b]/90 text-white'
                  : hud.commentary.tone === 'alert'
                  ? 'border-amber-400/80 bg-[#241008]/92 text-amber-50'
                  : 'border-slate-600/80 bg-[#050d1f]/88 text-slate-100'
              }`}
            >
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-rose-600 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-white uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                LIVE
              </span>
              <span className="line-clamp-2 text-[11px] font-bold leading-snug sm:text-xs">
                {hud.commentary.text}
              </span>
            </div>
          </div>
        )}

      {/* COMPACT FLOATING HUD TOUCH-DRAG TOOLBAR (Top-Center & Collapsible so screen stays unobstructed!) */}
      {isEditingHud && (() => {
        const sel = getElStyle(selectedHudKey);
        const selLabel =
          HUD_ELEMENT_META.find((m) => m.key === selectedHudKey)?.label ?? 'HUD';

        return (
          <div className="pointer-events-none fixed inset-x-0 top-2.5 z-50 flex justify-center px-3">
            <div className="pointer-events-auto w-full max-w-lg rounded-2xl border border-amber-400/75 bg-[#050e22]/96 p-2.5 text-white shadow-2xl backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-400 text-slate-950">
                    <Move className="h-3.5 w-3.5" />
                  </span>
                  <div className="leading-tight">
                    <div className="text-[10px] font-black tracking-wider text-amber-300 uppercase">
                      Sentuh &amp; Geser Tombol Layar
                    </div>
                    <div className="text-[10px] font-semibold text-slate-300">
                      {draggingHudKey
                        ? `Menggeser ${selLabel} (X:${sel.x}, Y:${sel.y})`
                        : `Terpilih: ${selLabel} · Seret langsung di layar`}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setHudPanelCollapsed((c) => !c)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[10px] font-bold text-cyan-200 hover:bg-slate-800 cursor-pointer"
                  >
                    {hudPanelCollapsed ? (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        <span>Atur</span>
                      </>
                    ) : (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" />
                        <span>Lipat</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => closeHudEditor(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Batal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => closeHudEditor(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1459d1] px-3 py-1.5 text-[10px] font-black text-white hover:bg-[#1e6ef5] cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Simpan</span>
                  </button>
                </div>
              </div>

              {!hudPanelCollapsed && (
                <div className="mt-2.5 space-y-2 border-t border-slate-800 pt-2 text-[10px]">
                  <div className="grid grid-cols-6 gap-1">
                    {HUD_ELEMENT_META.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setSelectedHudKey(item.key)}
                        className={`rounded-lg border px-1 py-1 text-[9px] font-extrabold cursor-pointer ${
                          selectedHudKey === item.key
                            ? 'border-amber-400 bg-amber-400 text-slate-950'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        ['buttons', 'Tombol'],
                        ['wheel', 'Stir Bulat'],
                        ['joystick', 'Joystick'],
                        ['gyro', 'Gyro'],
                      ] as [ControlScheme, string][]
                    ).map(([m, lbl]) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setEditDraft((d) => ({ ...d, controlScheme: m }))}
                        className={`rounded-lg border px-1.5 py-1 text-[9px] font-extrabold whitespace-nowrap cursor-pointer ${
                          editDraft.controlScheme === m
                            ? 'border-cyan-400 bg-[#1459d1] text-white'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="flex justify-between font-bold text-slate-300">
                        <span>Ukuran</span>
                        <span className="font-mono-tabular text-cyan-300">
                          {Math.round(sel.scale * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={1.5}
                        step={0.05}
                        value={sel.scale}
                        onChange={(e) =>
                          patchElement(selectedHudKey, { scale: Number(e.target.value) })
                        }
                        className="w-full accent-amber-400"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between font-bold text-slate-300">
                        <span>Transparansi</span>
                        <span className="font-mono-tabular text-cyan-300">
                          {Math.round(sel.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={1}
                        step={0.05}
                        value={sel.opacity}
                        onChange={(e) =>
                          patchElement(selectedHudKey, { opacity: Number(e.target.value) })
                        }
                        className="w-full accent-amber-400"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => patchElement(selectedHudKey, { visible: !sel.visible })}
                        className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-bold cursor-pointer ${
                          sel.visible
                            ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                            : 'border-rose-500/50 bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {sel.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                        <span>{sel.visible ? 'Tampil' : 'Sembunyi'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditDraft((d) => ({ ...d, swapTouchSides: !d.swapTouchSides }))
                        }
                        className="inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-[#0b2349] px-2 py-1 font-bold text-cyan-200 hover:bg-[#1459d1] cursor-pointer"
                      >
                        <ArrowLeftRight className="h-3 w-3" />
                        <span>Tukar Sisi</span>
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 font-bold text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editDraft.showTouchControls}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, showTouchControls: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 accent-amber-400"
                        />
                        <span>Tombol Sentuh</span>
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setEditDraft((d) => ({
                            ...d,
                            swapTouchSides: false,
                            hudLayout: cloneDefaultHudLayout(),
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* FULL-STAGE DEAD-CENTER OVERLAYS (Pause Menu, Finish Podium) */}
      {(phase === 'paused' || phase === 'finished') && !isEditingHud && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center p-2 sm:p-4">
        {phase === 'paused' && !isEditingHud && (
          <div className="pointer-events-auto max-h-full w-full max-w-xs overflow-y-auto rounded-2xl border border-cyan-500/40 bg-[#050e22]/96 p-4 text-center text-white shadow-2xl sm:p-6">
            <div className="text-[10px] font-extrabold tracking-[0.22em] text-cyan-400 uppercase">
              LOGUNG RACE · DOLPHIN STUDIO
            </div>
            <h2 className="mt-1 text-xl font-black uppercase">Balapan Dijeda</h2>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="flex items-center justify-center gap-2 rounded-xl bg-[#1459d1] py-2.5 text-xs font-black tracking-wider text-white hover:bg-[#1e6ef5] cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>RESUME</span>
              </button>
              <button
                type="button"
                onClick={openHudEditor}
                className="flex items-center justify-center gap-2 rounded-xl border border-cyan-500/55 bg-[#0b2349] py-2.5 text-xs font-extrabold text-cyan-200 hover:bg-[#1459d1] cursor-pointer"
              >
                <Sliders className="h-3.5 w-3.5 text-cyan-300" />
                <span>ATUR MAPS & TOMBOL LAYAR</span>
              </button>
              {hud.mode !== 'online_multiplayer' && (
                <button
                  type="button"
                  onClick={onRestartRace}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-extrabold text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
                  <span>RESTART</span>
                </button>
              )}
              {hud.mode === 'online_multiplayer' && isOnlineHost && onReturnToOnlineLobby && (
                <button
                  type="button"
                  onClick={onReturnToOnlineLobby}
                  className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/55 bg-emerald-950/75 py-2.5 text-xs font-extrabold text-emerald-200 hover:bg-emerald-900 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-emerald-300" />
                  <span>KEMBALI KE LOBI ROOM</span>
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onOpenPauseSettings}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-extrabold text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <Settings className="h-3.5 w-3.5 text-cyan-400" />
                  <span>SETTINGS</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenPauseMap}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-extrabold text-slate-100 hover:bg-slate-800 cursor-pointer"
                >
                  <MapIcon className="h-3.5 w-3.5 text-emerald-400" />
                  <span>MAP</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onReturnToMenu}
                className="mt-1 rounded-xl border border-slate-800 py-2 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                {hud.mode === 'online_multiplayer' ? 'KELUAR ROOM' : 'MAIN MENU'}
              </button>
            </div>
          </div>
        )}

        {/* FINISH RESULTS & REWARD SCREEN */}
        {phase === 'finished' && (
          <div className="pointer-events-auto max-h-full w-full max-w-md overflow-y-auto rounded-2xl border border-cyan-500/40 bg-[#050e22]/96 p-4 text-white shadow-2xl sm:p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Trophy
                  className={`h-6 w-6 ${
                    hud.rank === 1 ? 'text-amber-400' : 'text-cyan-400'
                  }`}
                />
                <div>
                  <div className="text-[10px] font-extrabold tracking-widest text-cyan-400 uppercase">
                    {hud.eventTitle}
                  </div>
                  <h2 className="text-xl font-black">
                    {hud.mode === 'challenge'
                      ? hud.challengePassed
                        ? 'TANTANGAN BERHASIL!'
                        : 'WAKTU HABIS!'
                      : hud.rank === 1
                      ? 'JUARA 1 BENDUNG LOGUNG!'
                      : `FINISH POSISI #${hud.rank}`}
                  </h2>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <div className="rounded-lg border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 font-mono-tabular text-xs font-black text-amber-300">
                  +{hud.prizeEarned.toLocaleString('id-ID')} Koin
                </div>
                {hud.rank === 1 && hud.racers.length > 1 && (
                  <div className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                    +1 Kemenangan
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 space-y-1.5">
              {hud.racers.map((r) => (
                <div
                  key={r.id}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                    r.isPlayer
                      ? 'border-cyan-500/80 bg-[#0d2754] font-bold text-white'
                      : 'border-slate-800 bg-slate-900/80 text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded font-mono-tabular text-[11px] font-black ${
                        r.rank === 1
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {r.rank}
                    </span>
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: r.color }}
                    />
                    <span>{r.name}</span>
                  </div>
                  <span className="font-mono-tabular text-slate-200">
                    {r.finishTimeMs !== null
                      ? formatRaceTime(r.finishTimeMs)
                      : `Putaran ${r.lap}/${hud.totalLaps}`}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2 text-xs text-slate-300">
              <span>Waktu Total / Lap Terbaik</span>
              <span className="font-mono-tabular font-bold text-cyan-300">
                {formatRaceTime(hud.raceTimeMs)} · {formatRaceTime(hud.bestSessionLapMs)}
              </span>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              {hud.mode === 'online_multiplayer' ? (
                isOnlineHost && onReturnToOnlineLobby ? (
                  <button
                    type="button"
                    onClick={onReturnToOnlineLobby}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Main Lagi (Lobi)</span>
                  </button>
                ) : (
                  <div className="flex items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-950/50 py-2.5 text-[11px] font-bold text-emerald-200">
                    Menunggu Host...
                  </div>
                )
              ) : (
                <button
                  type="button"
                  onClick={onRestartRace}
                  className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1459d1] py-2.5 text-xs font-black text-white hover:bg-[#1e6ef5] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Ulangi</span>
                </button>
              )}
              <button
                type="button"
                onClick={onReturnToMenu}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold text-slate-100 hover:bg-slate-800 cursor-pointer"
              >
                <span>{hud.mode === 'online_multiplayer' ? 'Keluar Room' : 'Menu Utama'}</span>
              </button>
            </div>
          </div>
        )}
        </div>
      )}

      {/* BOTTOM BAR: Customizable Touch Controls + Customizable Speedometer / Nitro */}
      {isActivePlay && (() => {
        const swapped = Boolean(activeSettings.swapTouchSides);
        const showTouch = activeSettings.showTouchControls || isEditingHud;

        const steeringBlock =
          showTouch && (steerLayout.visible || isEditingHud) ? (
            <div
              onPointerDown={(e) => handleElementPointerDown('steer', e)}
              onPointerMove={handleElementPointerMove}
              onPointerUp={handleElementPointerUp}
              onPointerCancel={handleElementPointerUp}
              style={{
                transform: `translate(${steerLayout.x}px, ${steerLayout.y}px) scale(${steerLayout.scale})`,
                transformOrigin: swapped ? 'bottom right' : 'bottom left',
                opacity: steerLayout.visible ? steerLayout.opacity : 0.32,
              }}
              className={`flex items-center gap-2 ${
                isEditingHud ? '' : 'transition-transform duration-75'
              } ${editBoxClass('steer')}`}
            >
              {editBadge('steer', 'Stir', steerLayout.visible)}
              <div className={`flex items-center gap-2 ${isEditingHud ? 'pointer-events-none' : ''}`}>
              {activeSettings.controlScheme === 'wheel' ? (
                <VirtualSteeringWheel
                  opacity={1}
                  isRotatedLandscape={isRotatedLandscape}
                  onSteerChange={(steer) => {
                    if (!isEditingHud) onTouchControlsChange({ steer });
                  }}
                />
              ) : activeSettings.controlScheme === 'joystick' ? (
                <VirtualJoystick
                  opacity={1}
                  scale={steerLayout.scale}
                  isRotatedLandscape={isRotatedLandscape}
                  onSteerChange={(steer) => {
                    if (!isEditingHud) onTouchControlsChange({ steer });
                  }}
                />
              ) : activeSettings.controlScheme === 'gyro' ? (
                <div className="rounded-xl border border-cyan-400/60 bg-slate-950/85 px-3 py-2 text-[11px] font-bold text-cyan-300">
                  GYROSCOPE AKTIF · Miringkan Perangkat
                </div>
              ) : (
                <div className="pointer-events-auto flex items-center gap-2">
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      if (isEditingHud) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      onTouchControlsChange({ steer: 1 });
                    }}
                    onPointerUp={() => {
                      if (!isEditingHud) onTouchControlsChange({ steer: 0 });
                    }}
                    onPointerCancel={() => {
                      if (!isEditingHud) onTouchControlsChange({ steer: 0 });
                    }}
                    className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-cyan-400/70 bg-slate-950/85 text-white active:bg-[#1459d1] touch-none select-none cursor-pointer"
                    aria-label="Belok Kiri"
                  >
                    <ArrowLeft className="h-7 w-7" />
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      if (isEditingHud) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      onTouchControlsChange({ steer: -1 });
                    }}
                    onPointerUp={() => {
                      if (!isEditingHud) onTouchControlsChange({ steer: 0 });
                    }}
                    onPointerCancel={() => {
                      if (!isEditingHud) onTouchControlsChange({ steer: 0 });
                    }}
                    className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-cyan-400/70 bg-slate-950/85 text-white active:bg-[#1459d1] touch-none select-none cursor-pointer"
                    aria-label="Belok Kanan"
                  >
                    <ArrowRight className="h-7 w-7" />
                  </button>
                </div>
              )}
              </div>
            </div>
          ) : null;

        const pedalBlock =
          showTouch && (pedalLayout.visible || isEditingHud) ? (
            <div
              onPointerDown={(e) => handleElementPointerDown('pedals', e)}
              onPointerMove={handleElementPointerMove}
              onPointerUp={handleElementPointerUp}
              onPointerCancel={handleElementPointerUp}
              style={{
                opacity: pedalLayout.visible ? pedalLayout.opacity : 0.32,
                transform: `translate(${pedalLayout.x}px, ${pedalLayout.y}px) scale(${pedalLayout.scale})`,
                transformOrigin: swapped ? 'bottom left' : 'bottom right',
              }}
              className={`pointer-events-auto flex items-end gap-2 touch-none select-none ${
                isEditingHud ? '' : 'transition-transform duration-75'
              } ${editBoxClass('pedals')}`}
            >
              {editBadge('pedals', 'Gas / Rem', pedalLayout.visible)}
              <div className={`flex items-end gap-2 ${isEditingHud ? 'pointer-events-none' : ''}`}>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (isEditingHud) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    onTouchControlsChange({ boost: true });
                  }}
                  onPointerUp={() => {
                    if (!isEditingHud) onTouchControlsChange({ boost: false });
                  }}
                  onPointerCancel={() => {
                    if (!isEditingHud) onTouchControlsChange({ boost: false });
                  }}
                  className={`relative flex h-14 w-16 flex-col items-center justify-center overflow-hidden rounded-xl border-2 text-[11px] font-black transition-all cursor-pointer ${
                    hud.isBoosting
                      ? 'border-cyan-200 bg-amber-400 text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.9)] scale-105'
                      : hud.nitro >= 5
                      ? 'border-amber-400 bg-amber-950/80 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.45)] active:bg-amber-400 active:text-slate-950'
                      : 'border-slate-600/80 bg-slate-900/75 text-slate-400'
                  }`}
                >
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-amber-500/45 to-yellow-300/30 transition-all duration-100"
                    style={{ height: `${Math.max(0, Math.min(100, hud.nitro))}%` }}
                  />
                  <span className="relative z-10 flex items-center gap-0.5 leading-none">
                    <Zap className="h-3.5 w-3.5" />
                    NITRO
                  </span>
                  <span className="relative z-10 mt-0.5 font-mono-tabular text-[9px] font-extrabold leading-none opacity-90">
                    {hud.nitro}%
                  </span>
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    if (isEditingHud) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    onTouchControlsChange({ brake: true });
                  }}
                  onPointerUp={() => {
                    if (!isEditingHud) onTouchControlsChange({ brake: false });
                  }}
                  onPointerCancel={() => {
                    if (!isEditingHud) onTouchControlsChange({ brake: false });
                  }}
                  className="flex h-12 w-16 items-center justify-center rounded-xl border-2 border-rose-500 bg-rose-950/80 text-xs font-black text-rose-200 active:bg-rose-600 cursor-pointer"
                >
                  REM
                </button>
              </div>
              <button
                type="button"
                onPointerDown={(e) => {
                  if (isEditingHud) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onTouchControlsChange({ gas: true });
                }}
                onPointerUp={() => {
                  if (!isEditingHud) onTouchControlsChange({ gas: false });
                }}
                onPointerCancel={() => {
                  if (!isEditingHud) onTouchControlsChange({ gas: false });
                }}
                className="flex h-26 w-16 items-center justify-center rounded-2xl border-2 border-cyan-400 bg-[#1459d1]/90 text-sm font-black text-white active:bg-cyan-400 active:text-slate-950 cursor-pointer"
              >
                GAS
              </button>
              </div>
            </div>
          ) : null;

        return (
          <div className="relative z-20 flex items-end justify-between gap-3">
            {/* Bottom-Left Slot */}
            <div className="flex items-end gap-3">{swapped ? pedalBlock : steeringBlock}</div>

            {/* Bottom Center/Right Customizable Speedometer & Nitro Box */}
            {(speedoLayout.visible || isEditingHud) && (
              <div
                onPointerDown={(e) => handleElementPointerDown('speedometer', e)}
                onPointerMove={handleElementPointerMove}
                onPointerUp={handleElementPointerUp}
                onPointerCancel={handleElementPointerUp}
                style={{
                  transform: `translate(${speedoLayout.x}px, ${speedoLayout.y}px) scale(${speedoLayout.scale})`,
                  transformOrigin: 'bottom center',
                  opacity: speedoLayout.visible ? speedoLayout.opacity : 0.32,
                }}
                className={`flex items-end gap-2.5 ${
                  showTouch ? 'mx-auto sm:mr-2' : 'ml-auto'
                } ${editBoxClass('speedometer')}`}
              >
                {editBadge('speedometer', 'Speedometer', speedoLayout.visible)}
                <div className="w-44 rounded-xl border border-cyan-500/35 bg-[#040d21]/90 px-3 py-2 text-white shadow-lg sm:w-52 sm:px-3.5 sm:py-2.5">
                  <div className="flex items-baseline justify-between">
                    <div className="flex items-baseline gap-1 font-mono-tabular">
                      <span
                        className={`text-3xl font-black leading-none tracking-tight sm:text-4xl ${
                          hud.isBoosting ? 'text-cyan-300' : 'text-white'
                        }`}
                      >
                        {displaySpeed}
                      </span>
                      <span className="text-[11px] font-bold text-slate-400">{displayUnit}</span>
                    </div>
                    <span className="font-mono-tabular text-[11px] font-bold text-cyan-300">
                      {activeSettings.speedUnit === 'knots'
                        ? `${hud.speedKmh} km/h`
                        : `${hud.speedKnots} kn`}
                    </span>
                  </div>

                  {/* Segmented RPM Bar */}
                  <div className="mt-2 flex gap-1">
                    {Array.from({ length: 12 }).map((_, idx) => {
                      const lit = hud.rpmRatio >= (idx + 1) / 12 - 0.04;
                      const barColor =
                        idx >= 9 ? 'bg-rose-500' : idx >= 6 ? 'bg-amber-400' : 'bg-cyan-400';
                      return (
                        <div
                          key={idx}
                          className={`h-1.5 flex-1 rounded-xs ${lit ? barColor : 'bg-slate-800'}`}
                        />
                      );
                    })}
                  </div>

                  {/* Nitro Bar */}
                  <div className="mt-2">
                    <div className="mb-1 flex items-center justify-between text-[10px] font-extrabold tracking-wider uppercase">
                      <span className="inline-flex items-center gap-1 text-cyan-300">
                        <Zap className="h-3 w-3" />
                        Nitro
                      </span>
                      <span className="font-mono-tabular text-slate-300">{hud.nitro}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full transition-[width] duration-75 ${
                          hud.isBoosting ? 'bg-amber-300' : 'bg-cyan-400'
                        }`}
                        style={{ width: `${hud.nitro}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Bottom-Right Slot */}
            {showTouch && <div className="flex items-end">{swapped ? steeringBlock : pedalBlock}</div>}
          </div>
        );
      })()}
    </div>
  );
}
