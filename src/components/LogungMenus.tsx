import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Award,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Compass,
  Eye,
  EyeOff,
  Flag,
  Gamepad2,
  Gauge,
  Gift,
  Info,
  Lock,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Mic,
  Move,
  Navigation,
  Palette,
  Play,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Timer,
  Trophy,
  Unlock,
  Users,
  Volume2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { OakTreeObjModal } from './OakTreeObjModal';
import { SteeringWheelGraphic } from './SteeringWheelControl';
import {
  formatBoatNameForDisplay,
  normalizeTextForIndonesianTts,
} from '../engine/sportscaster';
import {
  AiDifficulty,
  BOAT_CATALOG,
  BoatCustomLivery,
  BoatUpgradeLevels,
  CAREER_EVENTS,
  CareerEventSpec,
  cloneDefaultHudLayout,
  computeEffectiveStats,
  ControlScheme,
  DEFAULT_HUD_LAYOUT,
  DEFAULT_SETTINGS,
  formatKoin,
  GameMode,
  GameSettings,
  getBoatLivery,
  getBoatSpecById,
  getBoatUpgrades,
  getTodayDateString,
  getTrackById,
  getUpgradeCost,
  GraphicsQuality,
  hasCustomLiveryChanges,
  HudElementKey,
  HudElementStyle,
  SaveProfile,
  TimeOfDay,
  TRACK_CATALOG,
  TrackSpec,
  WeatherType,
} from '../engine/gameStore';
import { getTrackBlueprint } from '../engine/trackBlueprints';
import { MapLandmark } from '../engine/wadukLogungWorld';
import { RaceStartOptions } from '../engine/raceEngine';
import { MinimapTrackInfo } from './RacingGameViewport';
import { toggleLandscapeFullscreen } from './LandscapeGuard';
import { HudTouchLayoutEditor } from './HudTouchLayoutEditor';
import { BoatLiveryEditor } from './BoatLiveryEditor';

export type MenuScreen =
  | 'main'
  | 'online'
  | 'tracks'
  | 'boat_select'
  | 'career'
  | 'quick_race'
  | 'garage'
  | 'map'
  | 'settings'
  | 'about';

interface LogungMenusProps {
  screen: MenuScreen;
  profile: SaveProfile;
  track: MinimapTrackInfo | null;
  playerPos: { x: number; z: number };
  activeGpsLandmarkId: string | null;
  pendingRaceOpts?: RaceStartOptions | null;
  isFromPause?: boolean;
  isRotatedLandscape?: boolean;
  onChangeScreen: (screen: MenuScreen) => void;
  onStartRace: (opts: RaceStartOptions) => void;
  onConfirmStartRace?: (opts: RaceStartOptions) => void;
  onClaimDailyReward: () => void;
  onSelectBoat: (boatId: string) => void;
  onBuyBoat: (boatId: string) => void;
  onSetBoatColor: (boatId: string, colorHex: string) => void;
  onSetBoatLivery?: (boatId: string, livery: BoatCustomLivery) => void;
  onUpgradeBoat: (boatId: string, stat: keyof BoatUpgradeLevels) => void;
  onSelectTrack?: (trackId: number) => void;
  onUnlockTrack?: (trackId: number) => void;
  onUpdateSettings: (next: GameSettings) => void;
  onSelectGpsLandmark: (landmark: MapLandmark | null) => void;
  onTeleportToLandmark: (landmark: MapLandmark) => void;
  onCloseOverlay?: () => void;
}

export function LogungMenus({
  screen,
  profile,
  track,
  playerPos,
  activeGpsLandmarkId,
  pendingRaceOpts,
  isFromPause = false,
  isRotatedLandscape = false,
  onChangeScreen,
  onStartRace,
  onConfirmStartRace,
  onClaimDailyReward,
  onSelectBoat,
  onBuyBoat,
  onSetBoatColor,
  onSetBoatLivery,
  onUpgradeBoat,
  onSelectTrack,
  onUnlockTrack,
  onUpdateSettings,
  onSelectGpsLandmark,
  onTeleportToLandmark,
  onCloseOverlay,
}: LogungMenusProps) {
  const [boatSelectTab, setBoatSelectTab] = useState<'specs' | 'livery'>('specs');
  const [quickDifficulty, setQuickDifficulty] = useState<AiDifficulty>(
    profile.settings.aiDifficulty
  );
  const [quickLaps, setQuickLaps] = useState<number>(3);
  const [trackFilter, setTrackFilter] = useState<
    '1-20' | '21-40' | '41-60' | '61-80' | '81-100' | 'unlocked'
  >('1-20');
  const [settingsTab, setSettingsTab] = useState<'graphics' | 'audio' | 'controls' | 'gameplay'>(
    'graphics'
  );
  const [selectedHudEl, setSelectedHudEl] = useState<HudElementKey>('map');
  const [draftSettings, setDraftSettings] = useState<GameSettings>(profile.settings);
  const [showFullHudEditor, setShowFullHudEditor] = useState(false);
  const [showOakObjModal, setShowOakObjModal] = useState(false);
  const [selectedMapLandmark, setSelectedMapLandmark] = useState<MapLandmark | null>(
    track?.landmarks[0] ?? null
  );
  const boatSliderRef = useRef<HTMLDivElement | null>(null);
  const previewDragRef = useRef<{
    key: HudElementKey;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  useEffect(() => {
    if (screen === 'settings') {
      setDraftSettings(profile.settings);
    }
  }, [screen, profile.settings]);

  const selectedBoat = getBoatSpecById(profile.selectedBoatId);
  const selectedTrack = getTrackById(profile.selectedTrackId);
  const selectedBoatIndex = Math.max(
    0,
    BOAT_CATALOG.findIndex((b) => b.id === selectedBoat.id)
  );
  const canClaimDaily = profile.dailyRewardLastDate !== getTodayDateString();

  // Keep the active speedboat card centered inside the horizontal slider
  useEffect(() => {
    if (screen !== 'boat_select') return;
    const container = boatSliderRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(
      `[data-boat-id="${selectedBoat.id}"]`
    );
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [screen, selectedBoat.id]);

  // Keyboard Left / Right arrow sliding in Pre-Start Speedboat Selector
  useEffect(() => {
    if (screen !== 'boat_select') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevIdx = (selectedBoatIndex - 1 + BOAT_CATALOG.length) % BOAT_CATALOG.length;
        onSelectBoat(BOAT_CATALOG[prevIdx].id);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIdx = (selectedBoatIndex + 1) % BOAT_CATALOG.length;
        onSelectBoat(BOAT_CATALOG[nextIdx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, selectedBoatIndex, onSelectBoat]);

  // Escape key returns to previous menu / closes overlay on any submenu
  useEffect(() => {
    if (screen === 'main') return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isFromPause && onCloseOverlay) {
          onCloseOverlay();
        } else {
          onChangeScreen('main');
        }
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [screen, isFromPause, onCloseOverlay, onChangeScreen]);

  // =========================================================================
  // 1. MAIN MENU (Over live 3D speedboat cruising Waduk Logung)
  // =========================================================================
  if (screen === 'main') {
    return (
      <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-2.5 sm:p-4">
        {/* Top Bar: Identity + Currency + Daily Reward + Fullscreen + Studio .OBJ */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-[#050e22]/92 px-3 py-1.5 text-white shadow-xl sm:gap-2.5 sm:px-3.5 sm:py-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1459d1] text-xs font-black italic text-white sm:h-9 sm:w-9 sm:text-sm">
              LR
            </div>
            <div>
              <div className="text-sm font-black italic leading-none tracking-tight sm:text-lg">
                LOGUNG <span className="text-cyan-400">RACE</span>
              </div>
              <div className="mt-0.5 text-[8px] font-bold tracking-[0.18em] text-slate-400 uppercase sm:text-[10px]">
                DEVELOPED BY DOLPHIN STUDIO
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 sm:gap-2">
            {canClaimDaily && (
              <button
                type="button"
                onClick={onClaimDailyReward}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/70 bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-black text-amber-300 hover:bg-amber-500/30 sm:px-3 sm:py-2 sm:text-xs cursor-pointer"
              >
                <Gift className="h-3.5 w-3.5" />
                <span>+1.500 Koin</span>
              </button>
            )}

            <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#050e22]/92 px-2.5 py-1.5 text-[11px] text-white sm:gap-2.5 sm:px-3 sm:py-2 sm:text-xs">
              <span className="inline-flex items-center gap-1 font-mono-tabular font-black text-amber-300">
                <Coins className="h-3.5 w-3.5 text-amber-400" />
                {formatKoin(profile.currency)}
              </span>
              <span className="text-slate-600">|</span>
              <span className="inline-flex items-center gap-1 font-bold text-cyan-300">
                <Trophy className="h-3.5 w-3.5" />
                {profile.wins} Menang
              </span>
            </div>

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setShowOakObjModal(true)}
              title="Preview & Download Model 3D Pohon Oak (.OBJ)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/60 bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-black text-emerald-200 hover:bg-emerald-500/30 sm:px-3 sm:py-2 sm:text-xs cursor-pointer"
            >
              <Box className="h-3.5 w-3.5" />
              <span>3D Pohon .OBJ</span>
            </button>

            <button
              type="button"
              onClick={() => void toggleLandscapeFullscreen()}
              title="Layar Penuh Landscape"
              className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-[#050e22]/92 p-1.5 text-cyan-300 hover:bg-slate-800 sm:p-2 cursor-pointer"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Center-Left Main Navigation Panel (All options fit fully inside box — zero scrolling needed) */}
        <div className="my-1.5 flex min-h-0 flex-1 flex-row items-center justify-between gap-3">
          <div className="pointer-events-auto flex w-full max-w-[400px] flex-col gap-1.5 rounded-2xl border border-cyan-500/35 bg-[#040c1d]/92 p-2.5 text-white shadow-2xl sm:max-w-[436px] sm:gap-2 sm:p-3.5">
            {/* Row 1: Primary PLAY CTA */}
            <button
              type="button"
              onClick={() => {
                onUpdateSettings({
                  ...profile.settings,
                  timeOfDay: selectedTrack.timeOfDay,
                  weather: selectedTrack.weather,
                });
                onStartRace({
                  mode: 'quick_race',
                  laps: selectedTrack.laps,
                  difficulty: selectedTrack.difficulty,
                  trackId: selectedTrack.id,
                  eventTitle: `Track #${selectedTrack.id} · ${selectedTrack.name}`,
                  rewardFirst: selectedTrack.rewardFirst,
                  rewardSecond: selectedTrack.rewardSecond,
                  rewardThird: selectedTrack.rewardThird,
                });
              }}
              className="flex w-full items-center justify-between rounded-xl bg-[#1459d1] px-3.5 py-2 text-xs font-black tracking-wider text-white shadow-lg hover:bg-[#1d6bf3] sm:px-4 sm:py-2.5 sm:text-sm cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Play className="h-4 w-4 fill-current" />
                PLAY · TRACK #{selectedTrack.id}
              </span>
              <span className="rounded bg-white/15 px-2 py-0.5 text-[10px] font-bold text-cyan-100">
                {selectedTrack.laps} LAP
              </span>
            </button>

            {/* Row 2: Featured Multiplayer & 100 Tracks side-by-side */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onChangeScreen('online')}
                className="flex items-center justify-between gap-1 rounded-xl border border-emerald-400/65 bg-emerald-500/20 px-2.5 py-2 text-[11px] font-black tracking-wide text-emerald-200 shadow hover:bg-emerald-500/30 sm:px-3 sm:text-xs cursor-pointer"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                  <span className="truncate">MABAR ONLINE</span>
                </span>
                <span className="shrink-0 rounded bg-emerald-400/25 px-1.5 py-0.5 font-mono-tabular text-[9px] font-black text-emerald-100">
                  5 ORG
                </span>
              </button>

              <button
                type="button"
                onClick={() => onChangeScreen('tracks')}
                className="flex items-center justify-between gap-1 rounded-xl border border-amber-400/55 bg-amber-500/15 px-2.5 py-2 text-[11px] font-black tracking-wide text-amber-200 hover:bg-amber-500/25 sm:px-3 sm:text-xs cursor-pointer"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Flag className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span className="truncate">100 TRACK</span>
                </span>
                <span className="shrink-0 rounded bg-amber-400/20 px-1.5 py-0.5 font-mono-tabular text-[9px] font-black text-amber-200">
                  {profile.unlockedTrackIds.length}/100
                </span>
              </button>
            </div>

            {/* Row 3 & 4: All 6 Game Modes in a clean 3x2 grid */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => onChangeScreen('career')}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-900/90 px-2 py-2 text-[10px] font-extrabold text-slate-100 hover:border-cyan-400/60 hover:bg-slate-800 sm:text-[11px] cursor-pointer"
              >
                <Trophy className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate">CAREER</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeScreen('quick_race')}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-900/90 px-2 py-2 text-[10px] font-extrabold text-slate-100 hover:border-cyan-400/60 hover:bg-slate-800 sm:text-[11px] cursor-pointer"
              >
                <Flag className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                <span className="truncate">MODE BALAP</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onStartRace({
                    mode: 'free_roam',
                    laps: 1,
                    difficulty: 'normal',
                    eventTitle: 'Free Roam · Jelajah BENDUNG LOGUNG',
                  })
                }
                className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-900/90 px-2 py-2 text-[10px] font-extrabold text-slate-100 hover:border-cyan-400/60 hover:bg-slate-800 sm:text-[11px] cursor-pointer"
              >
                <Compass className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="truncate">FREE ROAM</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onStartRace({
                    mode: 'time_trial',
                    laps: 3,
                    difficulty: 'normal',
                    eventTitle: 'Time Trial · Rekor Lap',
                  })
                }
                className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-900/90 px-2 py-2 text-[10px] font-extrabold text-slate-100 hover:border-cyan-400/60 hover:bg-slate-800 sm:text-[11px] cursor-pointer"
              >
                <Timer className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                <span className="truncate">TIME TRIAL</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onStartRace({
                    mode: 'challenge',
                    laps: 1,
                    difficulty: 'hard',
                    eventTitle: 'Challenge · 8 Checkpoint Sprint',
                  })
                }
                className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-900/90 px-2 py-2 text-[10px] font-extrabold text-slate-100 hover:border-cyan-400/60 hover:bg-slate-800 sm:text-[11px] cursor-pointer"
              >
                <Zap className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span className="truncate">CHALLENGE</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onStartRace({
                    mode: 'practice',
                    laps: 99,
                    difficulty: 'easy',
                    eventTitle: 'Practice · Latihan Kemudi',
                  })
                }
                className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-900/90 px-2 py-2 text-[10px] font-extrabold text-slate-100 hover:border-cyan-400/60 hover:bg-slate-800 sm:text-[11px] cursor-pointer"
              >
                <Gamepad2 className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                <span className="truncate">PRACTICE</span>
              </button>
            </div>

            <div className="h-px bg-slate-800/90" />

            {/* Row 5: Garage, Map, Settings & About in one crisp 4-column row */}
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => onChangeScreen('garage')}
                className="flex items-center justify-center gap-1 rounded-lg border border-cyan-500/45 bg-[#0b2349] px-1.5 py-2 text-[10px] font-extrabold text-cyan-200 hover:bg-[#12366e] sm:text-[11px] cursor-pointer"
              >
                <Wrench className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                <span className="truncate">GARAGE</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeScreen('map')}
                className="flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-2 text-[10px] font-extrabold text-slate-100 hover:bg-slate-800 sm:text-[11px] cursor-pointer"
              >
                <MapIcon className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="truncate">MAP</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftSettings(profile.settings);
                  onChangeScreen('settings');
                }}
                className="flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-2 text-[10px] font-extrabold text-slate-100 hover:bg-slate-800 sm:text-[11px] cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                <span className="truncate">SETTINGS</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeScreen('about')}
                className="flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-2 text-[10px] font-extrabold text-slate-100 hover:bg-slate-800 sm:text-[11px] cursor-pointer"
              >
                <Info className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                <span className="truncate">ABOUT</span>
              </button>
            </div>
          </div>

          {/* Right Bottom Active Boat Badge */}
          <div className="pointer-events-auto hidden self-end rounded-xl border border-slate-700/80 bg-[#050e22]/90 px-4 py-3 text-right text-white shadow-xl md:block">
            <div className="text-[10px] font-bold tracking-widest text-cyan-400 uppercase">
              Speedboat Aktif
            </div>
            <div className="mt-0.5 text-base font-black text-white">
              {selectedBoat.name} · {selectedBoat.engineHp} HP
            </div>
            <div className="text-[11px] text-slate-400">
              {selectedBoat.category} · Cuaca: {profile.settings.weather.toUpperCase()} /{' '}
              {profile.settings.timeOfDay.toUpperCase()}
            </div>
          </div>
        </div>

        {/* Bottom Tagline Footer */}
        <div className="flex items-center justify-between text-[11px] font-bold tracking-wider text-slate-300">
          <span>FEEL THE SPEED. CONQUER THE LAKE.</span>
          <span className="hidden sm:inline">
            BENDUNG LOGUNG · DESA KANDANGMAS · KUDUS, JAWA TENGAH
          </span>
        </div>

        {showOakObjModal && <OakTreeObjModal onClose={() => setShowOakObjModal(false)} />}
      </div>
    );
  }

  // =========================================================================
  // 1A. 100 TRACKS SELECTOR (Unlock with Win Requirement + Race Coins)
  // =========================================================================
  if (screen === 'tracks') {
    const filteredTracks: TrackSpec[] = TRACK_CATALOG.filter((t) => {
      if (trackFilter === 'unlocked') return profile.unlockedTrackIds.includes(t.id);
      if (trackFilter === '1-20') return t.id >= 1 && t.id <= 20;
      if (trackFilter === '21-40') return t.id >= 21 && t.id <= 40;
      if (trackFilter === '41-60') return t.id >= 41 && t.id <= 60;
      if (trackFilter === '61-80') return t.id >= 61 && t.id <= 80;
      return t.id >= 81 && t.id <= 100;
    });

    const tierColorMap: Record<TrackSpec['tier'], string> = {
      Pemula: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      Amatir: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
      Pro: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
      Master: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      Legenda: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    };

    const launchTrack = (t: TrackSpec) => {
      onSelectTrack?.(t.id);
      onUpdateSettings({
        ...profile.settings,
        timeOfDay: t.timeOfDay,
        weather: t.weather,
      });
      onStartRace({
        mode: 'quick_race',
        laps: t.laps,
        difficulty: t.difficulty,
        trackId: t.id,
        eventTitle: `Track #${t.id} · ${t.name}`,
        rewardFirst: t.rewardFirst,
        rewardSecond: t.rewardSecond,
        rewardThird: t.rewardThird,
      });
    };

    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#030816]/86 p-2 text-white sm:p-4">
        <div className="flex h-full max-h-[640px] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-cyan-500/40 bg-[#061026] shadow-2xl">
          {/* Header */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5 sm:px-6 sm:py-3.5">
            <div>
              <div className="text-[10px] font-extrabold tracking-[0.22em] text-cyan-400 uppercase">
                SIRKUIT 100 LEVEL · BENDUNG LOGUNG
              </div>
              <h2 className="text-lg font-black sm:text-xl">
                Pilih & Buka Track ({profile.unlockedTrackIds.length}/100 Terbuka)
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2.5 rounded-lg border border-slate-700 bg-[#091836] px-3 py-1.5 text-xs">
                <span className="inline-flex items-center gap-1 font-mono-tabular font-black text-amber-300">
                  <Coins className="h-3.5 w-3.5 text-amber-400" />
                  {formatKoin(profile.currency)}
                </span>
                <span className="text-slate-600">|</span>
                <span className="inline-flex items-center gap-1 font-bold text-cyan-300">
                  <Trophy className="h-3.5 w-3.5" />
                  {profile.wins} Menang
                </span>
              </div>
              <button
                type="button"
                onClick={() => onChangeScreen('main')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Kembali</span>
              </button>
            </div>
          </div>

          {/* Info strip + Tier range filter */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#040b1a] px-4 py-2 sm:px-6 sm:py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['1-20', '1–20 Pemula'],
                  ['21-40', '21–40 Amatir'],
                  ['41-60', '41–60 Pro'],
                  ['61-80', '61–80 Master'],
                  ['81-100', '81–100 Legenda'],
                  ['unlocked', `Terbuka (${profile.unlockedTrackIds.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTrackFilter(key)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer ${
                    trackFilter === key
                      ? 'border-cyan-400 bg-[#1459d1] text-white'
                      : 'border-slate-800 bg-slate-900/90 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="text-[10px] font-semibold text-slate-400">
              Menangkan lomba untuk naikkan Nilai Kemenangan & kumpulkan Koin pembuka track
            </div>
          </div>

          {/* Track Grid */}
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 sm:grid-cols-2 lg:grid-cols-3 sm:p-5">
            {filteredTracks.map((t) => {
              const unlocked = profile.unlockedTrackIds.includes(t.id);
              const completed = profile.completedTrackIds.includes(t.id);
              const isSelected = profile.selectedTrackId === t.id;
              const winsMet = profile.wins >= t.requiredWins;
              const coinsMet = profile.currency >= t.unlockCost;
              const canUnlock = !unlocked && winsMet && coinsMet;
              const bp = getTrackBlueprint(t.id);
              let minPx = Infinity;
              let maxPx = -Infinity;
              let minPz = Infinity;
              let maxPz = -Infinity;
              for (const pt of bp.previewPoints) {
                if (pt.x < minPx) minPx = pt.x;
                if (pt.x > maxPx) maxPx = pt.x;
                if (pt.z < minPz) minPz = pt.z;
                if (pt.z > maxPz) maxPz = pt.z;
              }
              const span = Math.max(1, maxPx - minPx, maxPz - minPz);
              const padX = (span - (maxPx - minPx)) * 0.5;
              const padZ = (span - (maxPz - minPz)) * 0.5;
              const normPts = bp.previewPoints.map((pt) => ({
                sx: 12 + ((pt.x - minPx + padX) / span) * 76,
                sy: 88 - ((pt.z - minPz + padZ) / span) * 76,
              }));
              const svgRoutePoints = normPts
                .map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`)
                .join(' ');
              const startPt = normPts[0];

              return (
                <div
                  key={t.id}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                    unlocked
                      ? isSelected
                        ? 'border-cyan-400 bg-[#0d244c]'
                        : 'border-slate-700/90 bg-[#0b1834]'
                      : canUnlock
                      ? 'border-amber-400/70 bg-[#1a1a2e]'
                      : 'border-slate-800/90 bg-[#081226]/90 opacity-90'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-cyan-500/20 px-2 py-0.5 font-mono-tabular text-[11px] font-black text-cyan-300">
                          TRACK #{t.id}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${tierColorMap[t.tier]}`}
                        >
                          {t.tier}
                        </span>
                      </div>
                      {completed ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-black text-emerald-300">
                          <Award className="h-3 w-3" /> MENANG
                        </span>
                      ) : unlocked ? (
                        <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                          <Unlock className="h-3 w-3" /> TERBUKA
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-400">
                          <Lock className="h-3 w-3" /> TERKUNCI
                        </span>
                      )}
                    </div>

                    {/* Unique Track Route SVG Mini-Preview + Archetype & Obstacles */}
                    <div className="mt-2 flex items-center gap-2.5">
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-cyan-500/30 bg-[#041022] p-1">
                        <svg viewBox="0 0 100 100" className="h-full w-full">
                          <polygon
                            points={svgRoutePoints}
                            fill="rgba(14, 165, 233, 0.14)"
                            stroke={unlocked ? '#38bdf8' : '#64748b'}
                            strokeWidth="6.5"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                          />
                          {startPt && (
                            <circle
                              cx={startPt.sx}
                              cy={startPt.sy}
                              r="6"
                              fill="#fde047"
                              stroke="#0f172a"
                              strokeWidth="2"
                            />
                          )}
                        </svg>
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-black text-white">{t.name}</h3>
                        <div className="mt-0.5 truncate text-[10px] font-bold text-cyan-300">
                          Jalur: {bp.archetypeName} · {bp.directionLabel}
                        </div>
                        <div className="mt-0.5 truncate text-[10px] font-semibold text-amber-300">
                          Rintangan: {bp.obstacleThemeLabel} ({bp.obstacles.length})
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400">
                          {t.subtitle} · AI {t.difficulty.toUpperCase()}
                        </div>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-[11px]">
                      <span className="text-slate-400">Hadiah Juara 1</span>
                      <span className="inline-flex items-center gap-1 font-mono-tabular font-black text-amber-300">
                        <Coins className="h-3 w-3 text-amber-400" />
                        +{formatKoin(t.rewardFirst)}
                      </span>
                    </div>

                    {!unlocked && (
                      <div className="mt-2 space-y-1 text-[10px]">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Syarat Kemenangan</span>
                          <span
                            className={`inline-flex items-center gap-1 font-mono-tabular font-extrabold ${
                              winsMet ? 'text-emerald-300' : 'text-amber-300'
                            }`}
                          >
                            {winsMet && <Check className="h-3 w-3" />}
                            {profile.wins} / {t.requiredWins} Menang
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Biaya Buka Track</span>
                          <span
                            className={`inline-flex items-center gap-1 font-mono-tabular font-extrabold ${
                              coinsMet ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {coinsMet && <Check className="h-3 w-3" />}
                            {formatKoin(t.unlockCost)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-3">
                    {unlocked ? (
                      <button
                        type="button"
                        onClick={() => launchTrack(t)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1459d1] py-2 text-xs font-black text-white hover:bg-[#1e6ef5] cursor-pointer"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>BALAP TRACK #{t.id}</span>
                      </button>
                    ) : canUnlock ? (
                      <button
                        type="button"
                        onClick={() => onUnlockTrack?.(t.id)}
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 py-2 text-xs font-black text-slate-950 hover:bg-amber-400 cursor-pointer"
                      >
                        <Unlock className="h-3.5 w-3.5" />
                        <span>BUKA ({formatKoin(t.unlockCost)})</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/90 py-2 text-[11px] font-bold text-slate-500"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>
                          {!winsMet
                            ? `Butuh ${t.requiredWins} Kemenangan`
                            : `Koin Kurang (${formatKoin(t.unlockCost)})`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 1B. PRE-START SLIDING SPEEDBOAT SELECTOR ("Pilihan Speedboat Bergeser")
  // =========================================================================
  if (screen === 'boat_select') {
    const upgrades = getBoatUpgrades(profile, selectedBoat.id);
    const effStats = computeEffectiveStats(selectedBoat, upgrades);
    const estKmh = Math.round((19.0 + (effStats.topSpeed / 100) * 14.5) * 3.6);
    const selectedLivery = getBoatLivery(profile, selectedBoat.id);
    const isCustomLivery = hasCustomLiveryChanges(selectedLivery);
    const resolvedPrimary = selectedLivery.primaryColor || selectedBoat.defaultColor;
    const resolvedSecondary = selectedLivery.secondaryColor || selectedBoat.secondaryColor;
    const resolvedAccent = selectedLivery.accentColor || selectedBoat.accentColor;
    const activeRaceOpts: RaceStartOptions = pendingRaceOpts ?? {
      mode: 'quick_race',
      laps: 3,
      difficulty: profile.settings.aiDifficulty,
      eventTitle: 'Quick Race · BENDUNG LOGUNG',
    };

    const handleLiveryChange = (nextLivery: BoatCustomLivery) => {
      if (onSetBoatLivery) {
        onSetBoatLivery(selectedBoat.id, nextLivery);
      } else {
        onSetBoatColor(selectedBoat.id, nextLivery.primaryColor);
      }
    };

    const handleSlideStep = (dir: -1 | 1) => {
      const nextIdx = (selectedBoatIndex + dir + BOAT_CATALOG.length) % BOAT_CATALOG.length;
      onSelectBoat(BOAT_CATALOG[nextIdx].id);
    };

    const launchNow = () => {
      if (onConfirmStartRace) {
        onConfirmStartRace(activeRaceOpts);
      } else {
        onStartRace(activeRaceOpts);
      }
    };

    const specBars = [
      { label: 'Top Speed', value: effStats.topSpeed, suffix: `${estKmh} km/h` },
      { label: 'Akselerasi', value: effStats.acceleration, suffix: `${Math.round(effStats.acceleration)}` },
      { label: 'Handling', value: effStats.handling, suffix: `${Math.round(effStats.handling)}` },
      { label: 'Stabilitas', value: effStats.stability, suffix: `${Math.round(effStats.stability)}` },
      { label: 'Nitro', value: effStats.nitro, suffix: `${Math.round(effStats.nitro)}` },
    ];

    return (
      <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-2.5 sm:p-4">
        {/* TOP ROW: Back Button + Event Title + Livery Toggle (Left) & Compact Specs/Livery Card (Right) */}
        <div className="flex items-start justify-between gap-2">
          <div className="pointer-events-auto flex flex-col items-start gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => onChangeScreen('main')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#050e22]/92 px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-slate-800 sm:px-3 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4 text-cyan-400" />
                <span>Kembali</span>
              </button>
              <div className="rounded-lg border border-cyan-500/35 bg-[#050e22]/90 px-2.5 py-1 text-white sm:px-3 sm:py-1.5">
                <div className="text-[10px] font-bold text-cyan-400">
                  Pilih Speedboat ({selectedBoatIndex + 1}/{BOAT_CATALOG.length})
                </div>
                <div className="max-w-[175px] truncate text-xs font-black text-white sm:max-w-none">
                  {activeRaceOpts.eventTitle}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setBoatSelectTab((prev) => (prev === 'livery' ? 'specs' : 'livery'))
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-extrabold whitespace-nowrap transition-colors sm:px-3 cursor-pointer ${
                  boatSelectTab === 'livery'
                    ? 'border-cyan-400 bg-[#1459d1] text-white shadow-lg'
                    : 'border-cyan-500/45 bg-[#050e22]/92 text-cyan-200 hover:border-cyan-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Palette className="h-3.5 w-3.5" />
                <span>{boatSelectTab === 'livery' ? 'Lihat Spek' : 'Edit Livery'}</span>
              </button>
            </div>
            <div className="px-1 text-[10px] font-semibold text-slate-200 drop-shadow">
              Geser pilihan di bawah atau seret layar untuk putar 3D
            </div>
          </div>

          {/* Right Panel: Compact Boat Specs / Live Livery & Color Customizer */}
          <div
            className={`pointer-events-auto flex max-h-[calc(100vh-114px)] flex-col overflow-hidden rounded-xl border border-cyan-500/40 bg-[#050e22]/94 text-white shadow-2xl transition-[width] duration-200 ${
              boatSelectTab === 'livery'
                ? 'w-[268px] sm:w-[318px]'
                : 'w-[228px] sm:w-[280px]'
            }`}
          >
            {/* Card Header + Active Swatch Preview */}
            <div className="shrink-0 border-b border-slate-800/90 px-3 pt-2.5 pb-2 sm:px-3.5 sm:pt-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-black leading-tight text-white sm:text-base">
                    {selectedLivery.customText.trim() || selectedBoat.name}
                  </h2>
                  <div className="mt-0.5 truncate text-[10px] font-semibold text-cyan-300">
                    {selectedBoat.engineHp} HP · {selectedBoat.weightKg} kg ·{' '}
                    {isCustomLivery ? 'Custom Livery' : selectedBoat.colorLabel}
                  </div>
                </div>
                <div className="flex h-5 w-11 shrink-0 overflow-hidden rounded border border-slate-600">
                  <span className="flex-1" style={{ backgroundColor: resolvedPrimary }} />
                  <span className="flex-1" style={{ backgroundColor: resolvedSecondary }} />
                  <span className="w-2.5" style={{ backgroundColor: resolvedAccent }} />
                </div>
              </div>

              {/* Segmented Tab Bar: Spek vs Edit Livery */}
              <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-slate-900/95 p-0.5">
                <button
                  type="button"
                  onClick={() => setBoatSelectTab('specs')}
                  className={`flex items-center justify-center gap-1 rounded-md py-1 text-[10px] font-extrabold whitespace-nowrap transition-colors cursor-pointer ${
                    boatSelectTab === 'specs'
                      ? 'bg-[#1459d1] text-white shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Gauge className="h-3 w-3" />
                  <span>Spek</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBoatSelectTab('livery')}
                  className={`flex items-center justify-center gap-1 rounded-md py-1 text-[10px] font-extrabold whitespace-nowrap transition-colors cursor-pointer ${
                    boatSelectTab === 'livery'
                      ? 'bg-[#1459d1] text-white shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Palette className="h-3 w-3" />
                  <span>Edit Livery</span>
                </button>
              </div>
            </div>

            {/* Card Body: Specs OR Livery Editor */}
            <div className="flex-1 overflow-y-auto px-3 py-2.5 sm:px-3.5 sm:py-3">
              {boatSelectTab === 'specs' ? (
                <>
                  <div className="space-y-1.5">
                    {specBars.map((bar) => (
                      <div key={bar.label}>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-semibold text-slate-300">{bar.label}</span>
                          <span className="font-mono-tabular font-bold text-white">
                            {bar.suffix}
                          </span>
                        </div>
                        <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full bg-cyan-400 transition-[width] duration-200"
                            style={{ width: `${Math.min(100, bar.value)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <p className="mt-2 hidden text-[10px] leading-snug text-slate-400 sm:block">
                    {selectedBoat.description}
                  </p>
                </>
              ) : (
                <BoatLiveryEditor
                  boat={selectedBoat}
                  livery={selectedLivery}
                  onChange={handleLiveryChange}
                  compact
                />
              )}
            </div>
          </div>
        </div>

        {/* BOTTOM BAR: Sliding Speedboat Selector Carousel + START BALAPAN Button */}
        <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-cyan-500/35 bg-[#040d21]/92 p-2 text-white shadow-2xl sm:gap-2.5 sm:p-2.5">
          {/* Slide Left Arrow */}
          <button
            type="button"
            onClick={() => handleSlideStep(-1)}
            aria-label="Speedboat Sebelumnya"
            className="flex h-12 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-cyan-300 hover:border-cyan-400 hover:bg-slate-800 sm:h-14 sm:w-10 cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>

          {/* Horizontal Sliding Strip of All Speedboats */}
          <div
            ref={boatSliderRef}
            className="flex flex-1 items-stretch gap-2 overflow-x-auto scroll-smooth snap-x snap-mandatory py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {BOAT_CATALOG.map((boat) => {
              const active = boat.id === selectedBoat.id;
              const boatLivery = getBoatLivery(profile, boat.id);
              const boatCustom = hasCustomLiveryChanges(boatLivery);
              const cPrimary = boatLivery.primaryColor || boat.defaultColor;
              const cSecondary = boatLivery.secondaryColor || boat.secondaryColor;
              const cAccent = boatLivery.accentColor || boat.tertiaryColor || boat.accentColor;
              const showSecond =
                boatLivery.pattern !== 'solid' &&
                (boatCustom || boat.colorPattern !== 'solid');
              const showThird =
                boatLivery.pattern === 'tri_tone' ||
                boatLivery.pattern === 'racing_stripe' ||
                boatLivery.pattern === 'flame' ||
                (!boatCustom && boat.colorPattern === 'tri_tone' && Boolean(boat.tertiaryColor));

              return (
                <button
                  key={boat.id}
                  type="button"
                  data-boat-id={boat.id}
                  onClick={() => onSelectBoat(boat.id)}
                  className={`snap-center shrink-0 w-[132px] sm:w-[148px] flex flex-col justify-between rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer ${
                    active
                      ? 'border-cyan-400 bg-[#0d2754] shadow-lg ring-1 ring-cyan-400/60'
                      : 'border-slate-800 bg-slate-900/85 text-slate-300 hover:border-slate-600 hover:bg-slate-800/90'
                  }`}
                >
                  {/* Multi-color Hull Swatch Bar (reflects custom livery) */}
                  <div className="flex h-2 w-full overflow-hidden rounded-xs border border-slate-700/80">
                    <span className="flex-1" style={{ backgroundColor: cPrimary }} />
                    {showSecond && (
                      <span className="flex-1" style={{ backgroundColor: cSecondary }} />
                    )}
                    {showThird && (
                      <span className="w-4" style={{ backgroundColor: cAccent }} />
                    )}
                  </div>
                  <div className="mt-1.5">
                    <div
                      className={`truncate text-xs font-black leading-tight ${
                        active ? 'text-white' : 'text-slate-100'
                      }`}
                    >
                      {boatLivery.customText.trim() || boat.name}
                    </div>
                    <div className="mt-0.5 truncate text-[10px] font-medium text-slate-400">
                      {boat.engineHp} HP · {boatCustom ? 'Custom' : boat.colorLabel}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Slide Right Arrow */}
          <button
            type="button"
            onClick={() => handleSlideStep(1)}
            aria-label="Speedboat Berikutnya"
            className="flex h-12 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-cyan-300 hover:border-cyan-400 hover:bg-slate-800 sm:h-14 sm:w-10 cursor-pointer"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          {/* Primary Start Race Button */}
          <button
            type="button"
            onClick={launchNow}
            className="flex h-12 shrink-0 items-center gap-2 rounded-xl bg-[#1459d1] px-4 text-xs font-black tracking-wide text-white shadow-lg hover:bg-[#1e6ef5] sm:h-14 sm:px-5 sm:text-sm cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>START</span>
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. CAREER MODE EVENTS
  // =========================================================================
  if (screen === 'career') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#030816]/82 p-2 text-white sm:p-4">
        <div className="flex h-full max-h-[620px] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-cyan-500/40 bg-[#061026] shadow-2xl">
          <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3 sm:px-6 sm:py-4">
            <div>
              <div className="text-[10px] font-extrabold tracking-[0.22em] text-cyan-400 uppercase">
                DOLPHIN STUDIO · CAREER MODE
              </div>
              <h2 className="text-lg font-black sm:text-xl">Kompetisi BENDUNG LOGUNG</h2>
            </div>
            <button
              type="button"
              onClick={() => onChangeScreen('main')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Kembali</span>
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-6">
            {CAREER_EVENTS.map((ev: CareerEventSpec, idx: number) => {
              const completed = profile.completedCareerIds.includes(ev.id);
              const careerTrackId = idx + 1;
              const bp = getTrackBlueprint(careerTrackId);
              return (
                <div
                  key={ev.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-800 bg-[#0b1834] p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-cyan-500/20 px-2 py-0.5 font-mono-tabular text-[10px] font-black text-cyan-300">
                        EVENT #{idx + 1}
                      </span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        {bp.archetypeName} · {bp.obstacleThemeLabel}
                      </span>
                      {completed && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                          <Award className="h-3 w-3" /> SELESAI
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-black text-white">{ev.title}</h3>
                    <p className="text-xs text-slate-400">{ev.subtitle}</p>
                    <div className="mt-1.5 text-[11px] font-bold text-amber-300">
                      Hadiah Juara 1: {formatKoin(ev.rewardFirst)} · Juara 2:{' '}
                      {formatKoin(ev.rewardSecond)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateSettings({
                        ...profile.settings,
                        timeOfDay: ev.timeOfDay,
                        weather: ev.weather,
                      });
                      onStartRace({
                        mode: 'career',
                        laps: ev.laps,
                        difficulty: ev.difficulty,
                        eventId: ev.id,
                        trackId: careerTrackId,
                        eventTitle: ev.title,
                        rewardFirst: ev.rewardFirst,
                        rewardSecond: ev.rewardSecond,
                        rewardThird: ev.rewardThird,
                      });
                    }}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#1459d1] px-5 py-2.5 text-xs font-black text-white hover:bg-[#1d6bf3] cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>BALAP</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. QUICK RACE / CHAMPIONSHIP CONFIGURATOR
  // =========================================================================
  if (screen === 'quick_race') {
    const startConfigured = (mode: GameMode, title: string) => {
      onStartRace({
        mode,
        laps: quickLaps,
        difficulty: quickDifficulty,
        eventTitle: title,
        rewardFirst: mode === 'championship' ? 5000 : 2500,
        rewardSecond: mode === 'championship' ? 3000 : 1500,
        rewardThird: mode === 'championship' ? 1800 : 900,
      });
    };

    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#030816]/82 p-2 text-white sm:p-4">
        <div className="flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-cyan-500/40 bg-[#061026] shadow-2xl">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 sm:px-6 sm:py-4">
            <div>
              <div className="text-[10px] font-extrabold tracking-[0.2em] text-cyan-400 uppercase">
                KONFIGURASI BALAPAN
              </div>
              <h2 className="text-lg font-black sm:text-xl">Quick Race & Championship</h2>
            </div>
            <button
              type="button"
              onClick={() => onChangeScreen('main')}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4 text-cyan-400" />
              <span>Kembali</span>
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-5">
            <div>
              <label className="text-xs font-bold text-slate-300 uppercase">
                Tingkat Kesulitan AI
              </label>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {(['easy', 'normal', 'hard', 'expert'] as AiDifficulty[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setQuickDifficulty(d)}
                    className={`rounded-lg border py-2 text-xs font-extrabold uppercase cursor-pointer ${
                      quickDifficulty === d
                        ? 'border-cyan-400 bg-[#1459d1] text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-300 uppercase">
                Jumlah Putaran (Lap)
              </label>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {[1, 2, 3].map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setQuickLaps(l)}
                    className={`rounded-lg border py-2 text-xs font-extrabold cursor-pointer ${
                      quickLaps === l
                        ? 'border-cyan-400 bg-[#1459d1] text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {l} Putaran
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => startConfigured('quick_race', 'Quick Race · BENDUNG LOGUNG')}
                className="flex items-center justify-center gap-2 rounded-xl bg-[#1459d1] py-2.5 text-xs font-black text-white hover:bg-[#1d6bf3] cursor-pointer sm:py-3"
              >
                <Flag className="h-4 w-4" />
                <span>QUICK RACE</span>
              </button>
              <button
                type="button"
                onClick={() => startConfigured('championship', 'Championship Cup Kudus')}
                className="flex items-center justify-center gap-2 rounded-xl border border-amber-400/70 bg-amber-500/20 py-2.5 text-xs font-black text-amber-300 hover:bg-amber-500/30 cursor-pointer sm:py-3"
              >
                <Trophy className="h-4 w-4" />
                <span>CHAMPIONSHIP</span>
              </button>
            </div>
          </div>

          <div className="shrink-0 border-t border-slate-800 bg-[#050d20] px-4 py-2.5 sm:px-6 sm:py-3">
            <button
              type="button"
              onClick={() => onChangeScreen('main')}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4 text-cyan-400" />
              <span>Kembali ke Menu Utama</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 4. 3D GARAGE & CUSTOMIZATION (Live 360° boat on left, controls on right!)
  // =========================================================================
  if (screen === 'garage') {
    const upgrades = getBoatUpgrades(profile, selectedBoat.id);
    const effStats = computeEffectiveStats(selectedBoat, upgrades);
    const isUnlocked = profile.unlockedBoatIds.includes(selectedBoat.id);

    const statRows: { key: keyof BoatUpgradeLevels; label: string; value: number }[] = [
      { key: 'topSpeed', label: 'Top Speed', value: effStats.topSpeed },
      { key: 'acceleration', label: 'Akselerasi', value: effStats.acceleration },
      { key: 'handling', label: 'Handling', value: effStats.handling },
      { key: 'stability', label: 'Stabilitas', value: effStats.stability },
      { key: 'nitro', label: 'Nitro Boost', value: effStats.nitro },
    ];

    return (
      <div className="pointer-events-none fixed inset-0 z-30 flex flex-row items-stretch justify-between p-3 sm:p-5">
        {/* Left Top Back + Hint */}
        <div className="pointer-events-auto flex flex-col items-start gap-2">
          <button
            type="button"
            onClick={() => onChangeScreen('main')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/50 bg-[#050e22]/94 px-3.5 py-2 text-xs font-extrabold text-white shadow-lg hover:bg-slate-800 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4 text-cyan-400" />
            <span>Kembali</span>
          </button>
          <div className="rounded-lg border border-cyan-500/35 bg-[#050e22]/86 px-3 py-1.5 text-[10px] font-semibold text-cyan-200 sm:text-[11px]">
            Geser layar untuk putar 360°
          </div>
        </div>

        {/* Right Garage Panel (Always side-by-side in Landscape!) */}
        <div className="pointer-events-auto flex max-h-full w-[310px] flex-col overflow-hidden rounded-2xl border border-cyan-500/40 bg-[#050e22]/94 text-white shadow-2xl sm:w-[385px]">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 px-4 py-3 sm:px-5 sm:py-3.5">
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold tracking-[0.2em] text-cyan-400 uppercase">
                GARASI DOLPHIN STUDIO
              </div>
              <div className="truncate text-base font-black">{selectedBoat.name}</div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <div className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-1 font-mono-tabular text-xs font-black text-amber-300">
                <Coins className="h-3.5 w-3.5 text-amber-400" />
                {formatKoin(profile.currency)}
              </div>
              <button
                type="button"
                onClick={() => onChangeScreen('main')}
                className="inline-flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
                title="Kembali ke Menu Utama"
              >
                <ChevronLeft className="h-3.5 w-3.5 text-cyan-400" />
                <span>Kembali</span>
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {/* Boat Selector (9 Speedboats · 40 HP Class) */}
            <div>
              <div className="mb-1.5 text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
                Pilih Speedboat (Kelas 40 HP)
              </div>
              <div className="space-y-1.5">
                {BOAT_CATALOG.map((b) => {
                  const owned = profile.unlockedBoatIds.includes(b.id);
                  const active = b.id === selectedBoat.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onSelectBoat(b.id)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                        active
                          ? 'border-cyan-400 bg-[#0d2754] text-white'
                          : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <div>
                        <div className="font-black">
                          {b.name}{' '}
                          <span className="font-mono-tabular text-cyan-300">{b.engineHp} HP</span>
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {b.category} · {b.weightKg} kg
                        </div>
                      </div>
                      {owned ? (
                        <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                          {active ? 'DIPAKAI' : 'MILIK'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-amber-300">
                          <Lock className="h-3 w-3" /> {formatKoin(b.price)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-300">
              {selectedBoat.description}
            </p>

            {/* Buy Boat CTA if locked */}
            {!isUnlocked && (
              <button
                type="button"
                disabled={profile.currency < selectedBoat.price}
                onClick={() => onBuyBoat(selectedBoat.id)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:opacity-45 cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                <span>BELI SPEEDBOAT ({formatKoin(selectedBoat.price)})</span>
              </button>
            )}

            {/* Custom Livery & Paint Editor */}
            {isUnlocked && (
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <BoatLiveryEditor
                  boat={selectedBoat}
                  livery={getBoatLivery(profile, selectedBoat.id)}
                  onChange={(nextLivery) => {
                    if (onSetBoatLivery) {
                      onSetBoatLivery(selectedBoat.id, nextLivery);
                    } else {
                      onSetBoatColor(selectedBoat.id, nextLivery.primaryColor);
                    }
                  }}
                />
              </div>
            )}

            {/* Performance Stats & Upgrades */}
            <div>
              <div className="mb-2 text-[10px] font-extrabold tracking-widest text-slate-400 uppercase">
                Performa & Upgrade Mesin
              </div>
              <div className="space-y-2.5">
                {statRows.map((row) => {
                  const lvl = upgrades[row.key];
                  const cost = getUpgradeCost(lvl);
                  const canUpgrade = isUnlocked && lvl < 5 && profile.currency >= cost;
                  return (
                    <div key={row.key}>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-200">
                          {row.label}{' '}
                          <span className="text-cyan-400">Lv.{lvl}/5</span>
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tabular font-bold text-white">
                            {Math.round(row.value)}
                          </span>
                          {isUnlocked && (
                            <button
                              type="button"
                              disabled={!canUpgrade}
                              onClick={() => onUpgradeBoat(selectedBoat.id, row.key)}
                              className="rounded bg-[#1459d1] px-2 py-0.5 text-[10px] font-black text-white hover:bg-[#1e6ef5] disabled:bg-slate-800 disabled:text-slate-500 cursor-pointer"
                            >
                              {lvl >= 5 ? 'MAX' : `+ ${formatKoin(cost)}`}
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full bg-cyan-400"
                          style={{ width: `${row.value}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="border-t border-slate-800 p-4">
            <button
              type="button"
              onClick={() =>
                onStartRace({
                  mode: 'quick_race',
                  laps: 3,
                  difficulty: profile.settings.aiDifficulty,
                  eventTitle: `Uji Balap · ${selectedBoat.name}`,
                })
              }
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1459d1] py-3 text-xs font-black tracking-wider text-white hover:bg-[#1d6bf3] cursor-pointer"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>TURUN KE BENDUNG LOGUNG</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 5. FULL INTERACTIVE MAP & GPS NAVIGATOR
  // =========================================================================
  if (screen === 'map') {
    if (!track) {
      return (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#030816]/86 p-2 text-white sm:p-4">
          <div className="flex w-full max-w-md flex-col overflow-hidden rounded-2xl border border-cyan-500/40 bg-[#061026] shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3">
              <h2 className="text-base font-black">Peta BENDUNG LOGUNG</h2>
              <button
                type="button"
                onClick={() => (isFromPause && onCloseOverlay ? onCloseOverlay() : onChangeScreen('main'))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4 text-cyan-400" />
                <span>Kembali</span>
              </button>
            </div>
            <div className="p-5 text-center text-xs text-slate-300">
              Sedang memuat data peta sirkuit BENDUNG LOGUNG...
            </div>
          </div>
        </div>
      );
    }
    const mapW = 460;
    const mapH = 360;
    const pad = 34;
    const { minX, maxX, minZ, maxZ } = track.bounds;
    const scale = Math.min(
      (mapW - pad * 2) / Math.max(1, maxX - minX),
      (mapH - pad * 2) / Math.max(1, maxZ - minZ)
    );
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const proj = (x: number, z: number) => ({
      px: mapW * 0.5 + (x - cx) * scale,
      py: mapH * 0.5 - (z - cz) * scale,
    });
    const pathD =
      track.points
        .map((p, i) => {
          const { px, py } = proj(p.x, p.z);
          return `${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`;
        })
        .join(' ') + ' Z';
    const playerProj = proj(playerPos.x, playerPos.z);

    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#030816]/86 p-2 text-white sm:p-4">
        <div className="flex h-full max-h-[640px] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-cyan-500/40 bg-[#061026] shadow-2xl">
          <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-4 py-3 sm:px-6 sm:py-4">
            <div>
              <div className="text-[10px] font-extrabold tracking-[0.22em] text-cyan-400 uppercase">
                PETA INTERAKTIF & GPS BENDUNG LOGUNG
              </div>
              <h2 className="text-base font-black sm:text-lg">
                Desa Kandangmas, Kabupaten Kudus · Rekonstruksi Sirkuit 3D
              </h2>
            </div>
            <button
              type="button"
              onClick={() => (isFromPause && onCloseOverlay ? onCloseOverlay() : onChangeScreen('main'))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Kembali</span>
            </button>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-12 sm:p-5">
            {/* Interactive SVG Reservoir Map */}
            <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#041426] p-3 md:col-span-7">
              <svg viewBox={`0 0 ${mapW} ${mapH}`} className="h-auto w-full max-w-[460px]">
                <path
                  d={pathD}
                  fill="none"
                  stroke="#0b3a54"
                  strokeWidth={26}
                  strokeLinejoin="round"
                />
                <path
                  d={pathD}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth={3}
                  strokeDasharray="6 4"
                  strokeLinejoin="round"
                />

                {/* Landmarks */}
                {track.landmarks.map((lm) => {
                  const pt = proj(lm.x, lm.z);
                  const isSel = selectedMapLandmark?.id === lm.id;
                  const isGps = activeGpsLandmarkId === lm.id;
                  return (
                    <g
                      key={lm.id}
                      transform={`translate(${pt.px}, ${pt.py})`}
                      onClick={() => setSelectedMapLandmark(lm)}
                      className="cursor-pointer"
                    >
                      <circle
                        r={isSel ? 11 : 8}
                        fill={isGps ? '#facc15' : isSel ? '#22d3ee' : '#1459d1'}
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                      <text
                        y={-14}
                        textAnchor="middle"
                        fill="#e2e8f0"
                        fontSize="10"
                        fontWeight="800"
                      >
                        {lm.name.split(' ')[0]}
                      </text>
                    </g>
                  );
                })}

                {/* Player live position */}
                <g transform={`translate(${playerProj.px}, ${playerProj.py})`}>
                  <circle r={6} fill="#ffffff" stroke="#22d3ee" strokeWidth={2.5} />
                </g>
              </svg>
              <div className="mt-2 text-[10px] text-slate-400">
                Catatan: Peta merupakan rekonstruksi artistik kawasan wisata BENDUNG LOGUNG Kudus.
              </div>
            </div>

            {/* Landmark List & GPS Waypoint Actions */}
            <div className="flex flex-col justify-between space-y-3 md:col-span-5">
              <div className="space-y-1.5 overflow-y-auto pr-1">
                {track.landmarks.map((lm) => {
                  const isSel = selectedMapLandmark?.id === lm.id;
                  const isGps = activeGpsLandmarkId === lm.id;
                  return (
                    <button
                      key={lm.id}
                      type="button"
                      onClick={() => setSelectedMapLandmark(lm)}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs cursor-pointer ${
                        isSel
                          ? 'border-cyan-400 bg-[#0d2754] text-white'
                          : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-bold">
                        <MapPin className="h-3.5 w-3.5 text-cyan-400" />
                        {lm.name}
                      </span>
                      {isGps && (
                        <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-slate-950">
                          GPS
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedMapLandmark && (
                <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5">
                  <div className="text-sm font-black text-white">
                    {selectedMapLandmark.name}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {selectedMapLandmark.description}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (activeGpsLandmarkId === selectedMapLandmark.id) {
                          onSelectGpsLandmark(null);
                        } else {
                          onSelectGpsLandmark(selectedMapLandmark);
                        }
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1459d1] py-2 text-xs font-extrabold text-white hover:bg-[#1e6ef5] cursor-pointer"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      <span>
                        {activeGpsLandmarkId === selectedMapLandmark.id
                          ? 'Hapus GPS'
                          : 'Set GPS'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onTeleportToLandmark(selectedMapLandmark)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/60 bg-emerald-600/20 py-2 text-xs font-extrabold text-emerald-300 hover:bg-emerald-600/30 cursor-pointer"
                    >
                      <Compass className="h-3.5 w-3.5" />
                      <span>Jelajah Ke Sini</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 6. COMPLETE SETTINGS PANEL (Graphics/Weather, Audio, Controls, Gameplay)
  // =========================================================================
  if (screen === 'settings') {
    const closeBack = () =>
      isFromPause && onCloseOverlay ? onCloseOverlay() : onChangeScreen('main');

    const saveAndClose = () => {
      onUpdateSettings(draftSettings);
      closeBack();
    };

    return (
      <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#030816]/86 p-2 text-white sm:p-4">
        <div className="flex h-[94%] max-h-[760px] w-[96%] max-w-4xl flex-col overflow-hidden rounded-2xl border border-cyan-500/45 bg-[#061026] shadow-2xl">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 px-4 py-2 sm:px-6 sm:py-3">
            <div>
              <div className="text-[9px] font-extrabold tracking-[0.22em] text-cyan-400 uppercase sm:text-[10px]">
                PENGATURAN LOGUNG RACE
              </div>
              <h2 className="text-sm font-black sm:text-lg">Grafis, Cuaca, Audio & Kontrol</h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={closeBack}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Kembali</span>
              </button>
              <button
                type="button"
                onClick={saveAndClose}
                className="inline-flex items-center gap-1 rounded-lg bg-[#1459d1] px-3.5 py-1.5 text-xs font-black text-white hover:bg-[#1e6ef5] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                <span>OK</span>
              </button>
            </div>
          </div>

          {/* Settings Tabs */}
          <div className="grid shrink-0 grid-cols-4 gap-1.5 border-b border-slate-800 bg-[#040b1a] px-3 py-1.5 sm:px-5 sm:py-2">
            {(
              [
                ['graphics', 'Grafis', Sun],
                ['audio', 'Audio', Volume2],
                ['controls', 'Kontrol', Gamepad2],
                ['gameplay', 'Gameplay', Sliders],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSettingsTab(id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-extrabold sm:py-2 sm:text-xs cursor-pointer ${
                  settingsTab === id
                    ? 'bg-[#1459d1] text-white'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Tab Body */}
          <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs sm:p-5">
            {settingsTab === 'graphics' && (
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="rounded-xl border border-slate-800 bg-[#08152f] p-3">
                  <div className="mb-2 text-[11px] font-bold text-slate-300 uppercase">
                    Kualitas Grafis (Preset Optimasi)
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() =>
                          setDraftSettings((s) => ({ ...s, graphicsQuality: q }))
                        }
                        className={`rounded-lg border py-2 text-[11px] font-extrabold uppercase cursor-pointer ${
                          draftSettings.graphicsQuality === q
                            ? 'border-cyan-400 bg-[#1459d1] text-white'
                            : 'border-slate-700 bg-slate-900 text-slate-300'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#08152f] p-3">
                  <div className="mb-2 text-[11px] font-bold text-slate-300 uppercase">
                    Waktu (Siklus Siang & Malam)
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        ['morning', 'Pagi'],
                        ['afternoon', 'Siang'],
                        ['sunset', 'Senja'],
                        ['night', 'Malam'],
                      ] as [TimeOfDay, string][]
                    ).map(([t, lbl]) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setDraftSettings((s) => ({ ...s, timeOfDay: t }))}
                        className={`rounded-lg border py-2 text-[11px] font-extrabold cursor-pointer ${
                          draftSettings.timeOfDay === t
                            ? 'border-cyan-400 bg-[#1459d1] text-white'
                            : 'border-slate-700 bg-slate-900 text-slate-300'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#08152f] p-3">
                  <div className="mb-2 text-[11px] font-bold text-slate-300 uppercase">
                    Cuaca BENDUNG LOGUNG
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['sunny', 'Cerah'],
                        ['cloudy', 'Berawan'],
                        ['rain', 'Hujan & Ombak'],
                      ] as [WeatherType, string][]
                    ).map(([w, lbl]) => (
                      <button
                        key={w}
                        type="button"
                        onClick={() => setDraftSettings((s) => ({ ...s, weather: w }))}
                        className={`rounded-lg border py-2 text-[11px] font-extrabold cursor-pointer ${
                          draftSettings.weather === w
                            ? 'border-cyan-400 bg-[#1459d1] text-white'
                            : 'border-slate-700 bg-slate-900 text-slate-300'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-800 bg-[#08152f] p-3">
                  <div>
                    <div className="mb-2 text-[11px] font-bold text-slate-300 uppercase">
                      FPS Limit
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {([30, 45, 60] as const).map((fps) => (
                        <button
                          key={fps}
                          type="button"
                          onClick={() => setDraftSettings((s) => ({ ...s, fpsLimit: fps }))}
                          className={`rounded-lg border py-1.5 font-mono-tabular text-[11px] font-bold cursor-pointer ${
                            draftSettings.fpsLimit === fps
                              ? 'border-cyan-400 bg-[#1459d1] text-white'
                              : 'border-slate-700 bg-slate-900 text-slate-300'
                          }`}
                        >
                          {fps}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center justify-between self-end rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 cursor-pointer">
                    <span className="text-[11px] font-bold">Bayangan 3D</span>
                    <input
                      type="checkbox"
                      checked={draftSettings.shadowsEnabled}
                      onChange={(e) =>
                        setDraftSettings((s) => ({ ...s, shadowsEnabled: e.target.checked }))
                      }
                      className="h-4 w-4 accent-cyan-400"
                    />
                  </label>
                </div>
              </div>
            )}

            {settingsTab === 'audio' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#08152f] px-4 py-2.5 cursor-pointer">
                    <span className="font-bold">Musik Latar Balapan (BGM)</span>
                    <input
                      type="checkbox"
                      checked={draftSettings.musicEnabled}
                      onChange={(e) =>
                        setDraftSettings((s) => ({ ...s, musicEnabled: e.target.checked }))
                      }
                      className="h-4 w-4 accent-cyan-400"
                    />
                  </label>

                  <label className="flex items-center justify-between rounded-xl border border-cyan-500/40 bg-[#08152f] px-4 py-2.5 cursor-pointer">
                    <span className="inline-flex items-center gap-2 font-bold text-cyan-200">
                      <Mic className="h-4 w-4 text-cyan-400" />
                      Komentator Balap (ID)
                    </span>
                    <input
                      type="checkbox"
                      checked={draftSettings.commentatorEnabled ?? true}
                      onChange={(e) =>
                        setDraftSettings((s) => ({
                          ...s,
                          commentatorEnabled: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-cyan-400"
                    />
                  </label>
                </div>

                <div className="rounded-xl border border-cyan-500/30 bg-[#08152f] p-3">
                  <div className="mb-1.5 flex items-center justify-between gap-2 font-bold">
                    <span className="inline-flex items-center gap-1.5 text-cyan-200">
                      <Mic className="h-3.5 w-3.5 text-cyan-400" />
                      Volume Komentator (Sportscaster)
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-cyan-300">
                        {Math.round((draftSettings.commentatorVolume ?? 0.95) * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
                          try {
                            window.speechSynthesis.cancel();
                            const boatLabel = formatBoatNameForDisplay(selectedBoat.name);
                            const utter = new SpeechSynthesisUtterance(
                              normalizeTextForIndonesianTts(
                                `Halo pemirsa! Siaran langsung balap speedboat BENDUNG LOGUNG Kudus bersama ${boatLabel} siap dimulai! Gas poll!`
                              )
                            );
                            utter.lang = 'id-ID';
                            const voices = window.speechSynthesis.getVoices();
                            const idVoice =
                              voices.find((v) => v.lang.toLowerCase().startsWith('id')) ??
                              voices.find((v) => v.lang.toLowerCase().startsWith('ms'));
                            if (idVoice) utter.voice = idVoice;
                            utter.rate = 1.15;
                            utter.pitch = 1.12;
                            utter.volume = Math.max(
                              0.1,
                              Math.min(
                                1,
                                (draftSettings.commentatorVolume ?? 0.95) *
                                  Math.max(0.35, draftSettings.masterVolume)
                              )
                            );
                            window.speechSynthesis.speak(utter);
                          } catch {
                            // Ignore synthesis restrictions
                          }
                        }}
                        className="rounded-lg border border-cyan-400/60 bg-cyan-600/30 px-2.5 py-1 text-[10px] font-black text-cyan-100 hover:bg-cyan-500/40 cursor-pointer"
                      >
                        Tes Suara
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draftSettings.commentatorVolume ?? 0.95}
                    onChange={(e) =>
                      setDraftSettings((s) => ({
                        ...s,
                        commentatorVolume: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ['masterVolume', 'Master Volume'],
                      ['musicVolume', 'Music Volume'],
                      ['engineVolume', 'Engine & Water Volume'],
                      ['sfxVolume', 'Race SFX Volume'],
                    ] as const
                  ).map(([key, label]) => (
                    <div
                      key={key}
                      className="rounded-xl border border-slate-800 bg-[#08152f] p-3"
                    >
                      <div className="mb-1.5 flex justify-between font-bold">
                        <span>{label}</span>
                        <span className="font-mono-tabular text-cyan-300">
                          {Math.round(draftSettings[key] * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={draftSettings[key]}
                        onChange={(e) =>
                          setDraftSettings((s) => ({
                            ...s,
                            [key]: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-cyan-400"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {settingsTab === 'controls' && (
              <div className="space-y-3">
                {/* Full In-Race HUD & Button Layout Editor (Maps, Top Buttons, Info Lap, Speedometer, Stir, Gas/Rem) */}
                {(() => {
                  const hudItems: { key: HudElementKey; label: string }[] = [
                    { key: 'map', label: 'Maps' },
                    { key: 'topButtons', label: 'Tombol Atas' },
                    { key: 'raceInfo', label: 'Info Lap' },
                    { key: 'speedometer', label: 'Speedometer' },
                    { key: 'steer', label: 'Stir' },
                    { key: 'pedals', label: 'Gas / Rem' },
                  ];

                  const getEl = (key: HudElementKey): HudElementStyle => ({
                    ...DEFAULT_HUD_LAYOUT[key],
                    ...(draftSettings.hudLayout?.[key] ?? {}),
                  });

                  const patchEl = (key: HudElementKey, patch: Partial<HudElementStyle>) => {
                    setDraftSettings((s) => {
                      const curr = {
                        ...DEFAULT_HUD_LAYOUT[key],
                        ...(s.hudLayout?.[key] ?? {}),
                      };
                      return {
                        ...s,
                        hudLayout: {
                          ...cloneDefaultHudLayout(),
                          ...(s.hudLayout ?? {}),
                          [key]: { ...curr, ...patch },
                        },
                      };
                    });
                  };

                  const sel = getEl(selectedHudEl);
                  const selLabel =
                    hudItems.find((i) => i.key === selectedHudEl)?.label ?? 'Maps';
                  const mapEl = getEl('map');
                  const topEl = getEl('topButtons');
                  const infoEl = getEl('raceInfo');
                  const speedEl = getEl('speedometer');
                  const steerEl = getEl('steer');
                  const pedalEl = getEl('pedals');
                  const swapped = draftSettings.swapTouchSides;

                  const startPreviewDrag = (
                    key: HudElementKey,
                    e: ReactPointerEvent<HTMLElement>
                  ) => {
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setSelectedHudEl(key);
                    const curr = getEl(key);
                    previewDragRef.current = {
                      key,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origX: curr.x,
                      origY: curr.y,
                    };
                  };

                  const movePreviewDrag = (e: ReactPointerEvent<HTMLElement>) => {
                    const drag = previewDragRef.current;
                    if (!drag) return;
                    e.preventDefault();
                    const rawDx = e.clientX - drag.startClientX;
                    const rawDy = e.clientY - drag.startClientY;
                    const dx = (isRotatedLandscape ? rawDy : rawDx) / 0.3;
                    const dy = (isRotatedLandscape ? -rawDx : rawDy) / 0.3;
                    const nextX = Math.max(-420, Math.min(420, Math.round(drag.origX + dx)));
                    const nextY = Math.max(-320, Math.min(320, Math.round(drag.origY + dy)));
                    patchEl(drag.key, { x: nextX, y: nextY });
                  };

                  const endPreviewDrag = () => {
                    previewDragRef.current = null;
                  };

                  return (
                    <>
                    {showFullHudEditor && (
                      <HudTouchLayoutEditor
                        settings={draftSettings}
                        isRotatedLandscape={isRotatedLandscape}
                        onCancel={() => setShowFullHudEditor(false)}
                        onSave={(updated) => {
                          setDraftSettings(updated);
                          onUpdateSettings(updated);
                          setShowFullHudEditor(false);
                        }}
                      />
                    )}
                    <div className="grid grid-cols-2 gap-3">
                      {/* Left Column: Control Scheme + Interactive Touch-Drag Preview */}
                      <div className="flex flex-col gap-2.5 rounded-xl border border-cyan-500/35 bg-[#040c1d] p-2.5">
                        <div>
                          <div className="mb-1 text-[10px] font-extrabold tracking-wider text-cyan-400 uppercase">
                            Metode Kontrol Sentuh (Android / Layar Sentuh)
                          </div>
                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                            {(
                              [
                                ['buttons', 'Tombol'],
                                ['wheel', 'Stir Bulat'],
                                ['joystick', 'Joystick'],
                                ['gyro', 'Gyro Tilt'],
                              ] as [ControlScheme, string][]
                            ).map(([m, lbl]) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() =>
                                  setDraftSettings((s) => ({ ...s, controlScheme: m }))
                                }
                                className={`rounded-lg border py-1.5 px-1 text-[11px] font-extrabold whitespace-nowrap cursor-pointer ${
                                  draftSettings.controlScheme === m
                                    ? 'border-cyan-400 bg-[#1459d1] text-white'
                                    : 'border-slate-700 bg-slate-900 text-slate-300'
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setShowFullHudEditor(true)}
                          className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/80 bg-gradient-to-r from-amber-500/25 via-cyan-500/25 to-blue-600/35 px-3 py-2 text-[11px] font-black tracking-wide text-amber-200 hover:brightness-125 cursor-pointer shadow"
                        >
                          <Move className="h-3.5 w-3.5 text-amber-300" />
                          <span>ATUR POSISI LAYAR PENUH (SENTUH &amp; GESER)</span>
                        </button>

                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[10px] font-extrabold tracking-wider text-amber-300 uppercase">
                            Sentuh &amp; Geser Elemen
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setDraftSettings((s) => ({
                                  ...s,
                                  swapTouchSides: !s.swapTouchSides,
                                }))
                              }
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                                swapped
                                  ? 'border-cyan-400 bg-[#1459d1] text-white'
                                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              <ArrowLeftRight className="h-3 w-3" />
                              <span>Tukar Sisi</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDraftSettings((s) => ({
                                  ...s,
                                  swapTouchSides: false,
                                  hudLayout: cloneDefaultHudLayout(),
                                }))
                              }
                              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Reset</span>
                            </button>
                          </div>
                        </div>

                        {/* Element Picker */}
                        <div className="grid grid-cols-3 gap-1">
                          {hudItems.map((item) => (
                            <button
                              key={item.key}
                              type="button"
                              onClick={() => setSelectedHudEl(item.key)}
                              className={`rounded-lg border px-1.5 py-1 text-[10px] font-extrabold cursor-pointer ${
                                selectedHudEl === item.key
                                  ? 'border-amber-400 bg-amber-400 text-slate-950'
                                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>

                        {/* Interactive Touch-Drag Mini-Preview of Full Race Screen */}
                        <div className="relative h-32 w-full overflow-hidden rounded-lg border border-slate-800 bg-gradient-to-b from-[#0b2349] via-[#0a2f63] to-[#062145] touch-none select-none">
                          <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[9px] font-bold tracking-wider text-cyan-200/35 uppercase">
                            Sentuh &amp; Geser Tombol Di Sini
                          </div>

                          {/* Info Lap */}
                          <div
                            onPointerDown={(e) => startPreviewDrag('raceInfo', e)}
                            onPointerMove={movePreviewDrag}
                            onPointerUp={endPreviewDrag}
                            onPointerCancel={endPreviewDrag}
                            style={{
                              opacity: infoEl.visible ? infoEl.opacity : 0.25,
                              transform: `translate(${infoEl.x * 0.3}px, ${infoEl.y * 0.3}px) scale(${infoEl.scale * 0.6})`,
                              transformOrigin: 'top left',
                            }}
                            className={`absolute top-1.5 left-1.5 rounded border px-1.5 py-0.5 text-[9px] font-black text-white touch-none cursor-grab active:cursor-grabbing ${
                              selectedHudEl === 'raceInfo'
                                ? 'border-amber-400 bg-amber-500/30 ring-2 ring-amber-400 z-20'
                                : 'border-cyan-400/60 bg-slate-950/85 z-10'
                            }`}
                          >
                            POS 1/4 · LAP 1/3
                          </div>

                          {/* Mini Maps */}
                          <div
                            onPointerDown={(e) => startPreviewDrag('map', e)}
                            onPointerMove={movePreviewDrag}
                            onPointerUp={endPreviewDrag}
                            onPointerCancel={endPreviewDrag}
                            style={{
                              opacity: mapEl.visible ? mapEl.opacity : 0.25,
                              transform: `translate(${mapEl.x * 0.3}px, ${mapEl.y * 0.3}px) scale(${mapEl.scale * 0.6})`,
                              transformOrigin: 'top left',
                            }}
                            className={`absolute top-7 left-1.5 flex h-12 w-14 flex-col items-center justify-center rounded border text-[9px] font-black text-cyan-200 touch-none cursor-grab active:cursor-grabbing ${
                              selectedHudEl === 'map'
                                ? 'border-amber-400 bg-amber-500/25 ring-2 ring-amber-400 z-20'
                                : 'border-cyan-400/60 bg-slate-950/85 z-10'
                            }`}
                          >
                            <MapIcon className="h-3.5 w-3.5 text-cyan-300 pointer-events-none" />
                            <span className="pointer-events-none">MAPS</span>
                          </div>

                          {/* Top Action Buttons */}
                          <div
                            onPointerDown={(e) => startPreviewDrag('topButtons', e)}
                            onPointerMove={movePreviewDrag}
                            onPointerUp={endPreviewDrag}
                            onPointerCancel={endPreviewDrag}
                            style={{
                              opacity: topEl.visible ? topEl.opacity : 0.25,
                              transform: `translate(${topEl.x * 0.3}px, ${topEl.y * 0.3}px) scale(${topEl.scale * 0.6})`,
                              transformOrigin: 'top right',
                            }}
                            className={`absolute top-1.5 right-1.5 flex items-center gap-1 rounded border px-1.5 py-0.5 text-[8px] font-black text-slate-100 touch-none cursor-grab active:cursor-grabbing ${
                              selectedHudEl === 'topButtons'
                                ? 'border-amber-400 bg-amber-500/25 ring-2 ring-amber-400 z-20'
                                : 'border-slate-600 bg-slate-950/85 z-10'
                            }`}
                          >
                            <span>CAM</span>
                            <span>MAP</span>
                            <span>HUD</span>
                            <span>||</span>
                          </div>

                          {/* Speedometer */}
                          <div
                            onPointerDown={(e) => startPreviewDrag('speedometer', e)}
                            onPointerMove={movePreviewDrag}
                            onPointerUp={endPreviewDrag}
                            onPointerCancel={endPreviewDrag}
                            style={{
                              opacity: speedEl.visible ? speedEl.opacity : 0.25,
                              transform: `translate(calc(-50% + ${speedEl.x * 0.3}px), ${speedEl.y * 0.3}px) scale(${speedEl.scale * 0.6})`,
                              transformOrigin: 'bottom center',
                            }}
                            className={`absolute bottom-1.5 left-1/2 rounded border px-2.5 py-0.5 text-center text-[9px] font-black text-white touch-none cursor-grab active:cursor-grabbing ${
                              selectedHudEl === 'speedometer'
                                ? 'border-amber-400 bg-amber-500/25 ring-2 ring-amber-400 z-20'
                                : 'border-cyan-400/60 bg-slate-950/85 z-10'
                            }`}
                          >
                            <div className="font-mono-tabular text-[10px] pointer-events-none">92 KM/H</div>
                            <div className="text-[7px] text-cyan-300 pointer-events-none">NITRO</div>
                          </div>

                          {/* Stir */}
                          <div
                            onPointerDown={(e) => startPreviewDrag('steer', e)}
                            onPointerMove={movePreviewDrag}
                            onPointerUp={endPreviewDrag}
                            onPointerCancel={endPreviewDrag}
                            style={{
                              opacity: steerEl.visible ? steerEl.opacity : 0.25,
                              transform: `translate(${steerEl.x * 0.3}px, ${steerEl.y * 0.3}px) scale(${steerEl.scale * 0.52})`,
                              transformOrigin: swapped ? 'bottom right' : 'bottom left',
                            }}
                            className={`absolute bottom-1.5 ${swapped ? 'right-1.5' : 'left-1.5'} flex items-center gap-1 rounded-lg p-0.5 touch-none cursor-grab active:cursor-grabbing ${
                              selectedHudEl === 'steer' ? 'ring-2 ring-amber-400 z-20' : 'z-10'
                            }`}
                          >
                            {draftSettings.controlScheme === 'wheel' ? (
                              <div className="pointer-events-none flex h-14 w-14 items-center justify-center rounded-full bg-slate-950/60 p-1">
                                <SteeringWheelGraphic className="h-full w-full" />
                              </div>
                            ) : draftSettings.controlScheme === 'joystick' ? (
                              <div className="pointer-events-none flex h-12 w-12 items-center justify-center rounded-full border-2 border-cyan-400 bg-slate-950/80">
                                <div className="h-5 w-5 rounded-full border border-white bg-[#1459d1]" />
                              </div>
                            ) : draftSettings.controlScheme === 'gyro' ? (
                              <div className="pointer-events-none rounded-lg border border-cyan-400 bg-slate-950/85 px-2 py-1 text-[10px] font-black text-cyan-300">
                                GYRO
                              </div>
                            ) : (
                              <>
                                <div className="pointer-events-none flex h-10 w-10 items-center justify-center rounded-xl border-2 border-cyan-400 bg-slate-950/85 text-white">
                                  <ArrowLeft className="h-4 w-4" />
                                </div>
                                <div className="pointer-events-none flex h-10 w-10 items-center justify-center rounded-xl border-2 border-cyan-400 bg-slate-950/85 text-white">
                                  <ArrowRight className="h-4 w-4" />
                                </div>
                              </>
                            )}
                          </div>

                          {/* Gas / Rem / Nitro */}
                          <div
                            onPointerDown={(e) => startPreviewDrag('pedals', e)}
                            onPointerMove={movePreviewDrag}
                            onPointerUp={endPreviewDrag}
                            onPointerCancel={endPreviewDrag}
                            style={{
                              opacity: pedalEl.visible ? pedalEl.opacity : 0.25,
                              transform: `translate(${pedalEl.x * 0.3}px, ${pedalEl.y * 0.3}px) scale(${pedalEl.scale * 0.52})`,
                              transformOrigin: swapped ? 'bottom left' : 'bottom right',
                            }}
                            className={`absolute bottom-1.5 ${swapped ? 'left-1.5' : 'right-1.5'} flex items-end gap-1 rounded-lg p-0.5 touch-none cursor-grab active:cursor-grabbing ${
                              selectedHudEl === 'pedals' ? 'ring-2 ring-amber-400 z-20' : 'z-10'
                            }`}
                          >
                            <div className="pointer-events-none flex flex-col gap-1">
                              <div className="flex h-6 w-10 items-center justify-center rounded-lg border-2 border-amber-400 bg-amber-500/30 text-[8px] font-black text-amber-200">
                                NITRO
                              </div>
                              <div className="flex h-6 w-10 items-center justify-center rounded-lg border-2 border-rose-500 bg-rose-950/80 text-[8px] font-black text-rose-200">
                                REM
                              </div>
                            </div>
                            <div className="pointer-events-none flex h-[52px] w-10 items-center justify-center rounded-xl border-2 border-cyan-400 bg-[#1459d1]/90 text-[10px] font-black text-white">
                              GAS
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Right Column: Sliders + Toggles */}
                      <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-800 bg-[#08152f] p-2.5">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-black text-amber-300">
                              Atur: {selLabel}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => patchEl(selectedHudEl, { visible: !sel.visible })}
                                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                                  sel.visible
                                    ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                                    : 'border-rose-500/50 bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {sel.visible ? (
                                  <>
                                    <Eye className="h-3 w-3" />
                                    <span>Tampil</span>
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="h-3 w-3" />
                                    <span>Sembunyi</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  patchEl(selectedHudEl, { ...DEFAULT_HUD_LAYOUT[selectedHudEl] })
                                }
                                className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
                              >
                                Reset
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <div className="flex justify-between text-[10px] font-bold text-slate-300">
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
                                  patchEl(selectedHudEl, { scale: Number(e.target.value) })
                                }
                                className="w-full accent-cyan-400"
                              />
                            </div>
                            <div>
                              <div className="flex justify-between text-[10px] font-bold text-slate-300">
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
                                  patchEl(selectedHudEl, { opacity: Number(e.target.value) })
                                }
                                className="w-full accent-cyan-400"
                              />
                            </div>
                            <div>
                              <div className="flex justify-between text-[10px] font-bold text-slate-300">
                                <span>Posisi X</span>
                                <span className="font-mono-tabular text-cyan-300">{sel.x} px</span>
                              </div>
                              <input
                                type="range"
                                min={-600}
                                max={600}
                                step={5}
                                value={sel.x}
                                onChange={(e) =>
                                  patchEl(selectedHudEl, { x: Number(e.target.value) })
                                }
                                className="w-full accent-cyan-400"
                              />
                            </div>
                            <div>
                              <div className="flex justify-between text-[10px] font-bold text-slate-300">
                                <span>Posisi Y</span>
                                <span className="font-mono-tabular text-cyan-300">{sel.y} px</span>
                              </div>
                              <input
                                type="range"
                                min={-400}
                                max={400}
                                step={5}
                                value={sel.y}
                                onChange={(e) =>
                                  patchEl(selectedHudEl, { y: Number(e.target.value) })
                                }
                                className="w-full accent-cyan-400"
                              />
                            </div>
                          </div>

                          <div>
                            <div className="flex justify-between text-[10px] font-bold text-slate-300">
                              <span>Sensitivitas Kemudi</span>
                              <span className="font-mono-tabular text-cyan-300">
                                {draftSettings.steeringSensitivity.toFixed(1)}x
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.5}
                              max={1.8}
                              step={0.1}
                              value={draftSettings.steeringSensitivity}
                              onChange={(e) =>
                                setDraftSettings((s) => ({
                                  ...s,
                                  steeringSensitivity: Number(e.target.value),
                                }))
                              }
                              className="w-full accent-cyan-400"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <label className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] cursor-pointer">
                            <span className="font-bold">Kontrol Sentuh</span>
                            <input
                              type="checkbox"
                              checked={draftSettings.showTouchControls}
                              onChange={(e) =>
                                setDraftSettings((s) => ({
                                  ...s,
                                  showTouchControls: e.target.checked,
                                }))
                              }
                              className="h-3.5 w-3.5 accent-cyan-400"
                            />
                          </label>
                          <label className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] cursor-pointer">
                            <span className="font-bold">Auto-Gas</span>
                            <input
                              type="checkbox"
                              checked={draftSettings.autoAccelerate}
                              onChange={(e) =>
                                setDraftSettings((s) => ({
                                  ...s,
                                  autoAccelerate: e.target.checked,
                                }))
                              }
                              className="h-3.5 w-3.5 accent-cyan-400"
                            />
                          </label>
                          <label className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] cursor-pointer">
                            <span className="font-bold">Balik Kemudi</span>
                            <input
                              type="checkbox"
                              checked={draftSettings.invertSteering}
                              onChange={(e) =>
                                setDraftSettings((s) => ({
                                  ...s,
                                  invertSteering: e.target.checked,
                                }))
                              }
                              className="h-3.5 w-3.5 accent-cyan-400"
                            />
                          </label>
                          <label className="flex items-center justify-between rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] cursor-pointer">
                            <span className="font-bold">Getaran</span>
                            <input
                              type="checkbox"
                              checked={draftSettings.vibrationEnabled}
                              onChange={(e) =>
                                setDraftSettings((s) => ({
                                  ...s,
                                  vibrationEnabled: e.target.checked,
                                }))
                              }
                              className="h-3.5 w-3.5 accent-cyan-400"
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                    </>
                  );
                })()}
              </div>
            )}

            {settingsTab === 'gameplay' && (
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="rounded-xl border border-slate-800 bg-[#08152f] p-3.5">
                  <div className="mb-2 text-[11px] font-bold text-slate-300 uppercase">
                    Kesulitan AI Default
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {(['easy', 'normal', 'hard', 'expert'] as AiDifficulty[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() =>
                          setDraftSettings((s) => ({ ...s, aiDifficulty: d }))
                        }
                        className={`rounded-lg border py-2.5 text-xs font-extrabold uppercase cursor-pointer ${
                          draftSettings.aiDifficulty === d
                            ? 'border-cyan-400 bg-[#1459d1] text-white'
                            : 'border-slate-700 bg-slate-900 text-slate-300'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#08152f] p-3.5">
                  <div className="mb-2 text-[11px] font-bold text-slate-300 uppercase">
                    Satuan Kecepatan HUD
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftSettings((s) => ({ ...s, speedUnit: 'kmh' }))}
                      className={`flex items-center justify-center gap-2 rounded-lg border py-2.5 text-xs font-extrabold cursor-pointer ${
                        draftSettings.speedUnit === 'kmh'
                          ? 'border-cyan-400 bg-[#1459d1] text-white'
                          : 'border-slate-700 bg-slate-900 text-slate-300'
                      }`}
                    >
                      <Gauge className="h-4 w-4" />
                      <span>KM/H</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftSettings((s) => ({ ...s, speedUnit: 'knots' }))}
                      className={`flex items-center justify-center gap-2 rounded-lg border py-2.5 text-xs font-extrabold cursor-pointer ${
                        draftSettings.speedUnit === 'knots'
                          ? 'border-cyan-400 bg-[#1459d1] text-white'
                          : 'border-slate-700 bg-slate-900 text-slate-300'
                      }`}
                    >
                      <Gauge className="h-4 w-4" />
                      <span>KNOTS</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* OK / KEMBALI / RESET Sticky Footer */}
          <div className="flex shrink-0 items-center justify-between border-t border-slate-800 bg-[#050d20] px-4 py-2.5 sm:px-6 sm:py-3">
            <button
              type="button"
              onClick={() =>
                setDraftSettings({
                  ...DEFAULT_SETTINGS,
                  hudLayout: cloneDefaultHudLayout(),
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>RESET</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeBack}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-4 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>KEMBALI</span>
              </button>
              <button
                type="button"
                onClick={saveAndClose}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1459d1] px-5 py-1.5 text-xs font-black text-white hover:bg-[#1e6ef5] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                <span>OK</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 7. ABOUT & CREDITS (DOLPHIN STUDIO)
  // =========================================================================
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#030816]/86 p-2 text-white sm:p-4">
      <div className="flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-2xl border border-cyan-500/40 bg-[#061026] shadow-2xl">
        {/* Sticky Header with Always-Visible Kembali Button */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 px-4 py-2.5 sm:px-5 sm:py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-400/50 bg-[#0c234d] text-cyan-300">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="text-[9px] font-extrabold tracking-[0.2em] text-cyan-400 uppercase">
                TENTANG GAME
              </div>
              <h2 className="text-sm font-black italic leading-tight tracking-tight sm:text-base">
                LOGUNG <span className="text-cyan-400">RACE</span>
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => (isFromPause && onCloseOverlay ? onCloseOverlay() : onChangeScreen('main'))}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4 text-cyan-400" />
            <span>Kembali</span>
          </button>
        </div>

        {/* Compact Scrollable Body */}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 text-center sm:px-5 sm:py-4">
          <div className="text-[10px] font-extrabold tracking-[0.22em] text-cyan-300 uppercase">
            3D SPEEDBOAT RACING SIMULATOR
          </div>
          <p className="mt-0.5 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
            FEEL THE SPEED. CONQUER THE LAKE.
          </p>

          <div className="mt-3 space-y-1.5 rounded-xl border border-slate-800 bg-[#091632] p-3 text-xs sm:p-3.5">
            <div>
              <span className="text-slate-400">Developed by: </span>
              <strong className="text-white">DOLPHIN STUDIO</strong>
            </div>
            <div>
              <span className="text-slate-400">Location: </span>
              <strong className="text-white">
                Desa Kandangmas, Kudus, Central Java, Indonesia
              </strong>
            </div>
            <div>
              <span className="text-slate-400">Speedboat 3D Asset: </span>
              <strong className="text-cyan-300">Logung Speedboat (Yamaha 40 Enduro)</strong>
            </div>
            <div>
              <span className="text-slate-400">Special Thanks: </span>
              <strong className="text-white">BENDUNG LOGUNG Kudus</strong>
            </div>
            <div className="pt-1 text-[10px] text-slate-400">
              Copyright © Dolphin Studio. All Rights Reserved.
            </div>
          </div>
        </div>

        {/* Sticky Footer with Always-Visible Kembali Button */}
        <div className="shrink-0 border-t border-slate-800 bg-[#050d20] px-4 py-2.5 sm:px-5 sm:py-3">
          <button
            type="button"
            onClick={() => (isFromPause && onCloseOverlay ? onCloseOverlay() : onChangeScreen('main'))}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1459d1] py-2 text-xs font-black tracking-wider text-white hover:bg-[#1e6ef5] cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>KEMBALI KE MENU UTAMA</span>
          </button>
        </div>
      </div>
    </div>
  );
}
