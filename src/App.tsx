import { useCallback, useEffect, useRef, useState } from 'react';
import {
  MinimapTrackInfo,
  RacingGameViewport,
  RacingGameViewportHandle,
  TouchControlState,
} from './components/RacingGameViewport';
import { RacingHUD } from './components/RacingHUD';
import { SplashScreen } from './components/SplashScreen';
import { LogungMenus, MenuScreen } from './components/LogungMenus';
import { OnlineMultiplayerLobby } from './components/OnlineMultiplayerLobby';
import { useAutoLandscape } from './components/LandscapeGuard';
import { OfflineIndicator } from './components/PWAInstallButton';
import {
  RaceCameraMode,
  RaceFinishResult,
  RaceHudSnapshot,
  RaceStartOptions,
} from './engine/raceEngine';
import {
  BOAT_CATALOG,
  BoatCustomLivery,
  BoatUpgradeLevels,
  GameSettings,
  getBoatLivery,
  getBoatSpecById,
  getBoatUpgrades,
  getTodayDateString,
  getTrackById,
  getUpgradeCost,
  loadProfile,
  saveProfile,
  SaveProfile,
  TimeOfDay,
  WeatherType,
} from './engine/gameStore';
import { MapLandmark } from './engine/wadukLogungWorld';
import {
  OnlineBoatTelemetry,
  OnlineConnectionStatus,
  OnlineMultiplayerClient,
  OnlineRaceStartEvent,
  OnlineRoomState,
  PublicRoomSummary,
} from './engine/multiplayerClient';
import { VoiceChatManager, VoiceChatSnapshot } from './engine/voiceChatManager';

function readRoomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('room') ?? '';
    return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  } catch {
    return '';
  }
}

export default function App() {
  const [profile, setProfile] = useState<SaveProfile>(() => loadProfile());
  const { isRotatedLandscape, stageStyle } = useAutoLandscape();

  // Persist save profile automatically on every change
  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  // --- LOGUNG RACE Game Flow State ---
  const gameRef = useRef<RacingGameViewportHandle | null>(null);
  const [inviteRoomCode] = useState<string>(() => readRoomCodeFromUrl());
  const [showSplash, setShowSplash] = useState<boolean>(true);
  const [menuScreen, setMenuScreen] = useState<MenuScreen | null>('main');
  const [pendingRaceOpts, setPendingRaceOpts] = useState<RaceStartOptions | null>(null);
  const [pauseModal, setPauseModal] = useState<'settings' | 'map' | null>(null);
  const [activeGpsLandmarkId, setActiveGpsLandmarkId] = useState<string | null>(null);

  const [raceHud, setRaceHud] = useState<RaceHudSnapshot | null>(null);
  const [trackInfo, setTrackInfo] = useState<MinimapTrackInfo | null>(null);
  const [cameraMode, setCameraMode] = useState<RaceCameraMode>('chase');
  const [muted, setMuted] = useState<boolean>(false);

  // --- Online Multiplayer (Max 5 Players) State ---
  const mpClientRef = useRef<OnlineMultiplayerClient | null>(null);
  const [mpStatus, setMpStatus] = useState<OnlineConnectionStatus>('disconnected');
  const [mpPlayerId, setMpPlayerId] = useState<string | null>(null);
  const [mpRoom, setMpRoom] = useState<OnlineRoomState | null>(null);
  const [mpPublicRooms, setMpPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [mpError, setMpError] = useState<string | null>(null);

  // --- Online Voice Chat (Mic & Friend Audio ON/OFF, persists Lobby <-> Race) ---
  const voiceManagerRef = useRef<VoiceChatManager | null>(null);
  const [voiceState, setVoiceState] = useState<VoiceChatSnapshot>({
    micOn: false,
    speakerOn: true,
    micBusy: false,
    isLocalSpeaking: false,
    peerVoice: {},
    error: null,
  });

  const selectedBoat = getBoatSpecById(profile.selectedBoatId);
  const selectedUpgrades = getBoatUpgrades(profile, selectedBoat.id);
  const selectedCustomColor = profile.boatColors[selectedBoat.id];
  const selectedCustomLivery = getBoatLivery(profile, selectedBoat.id);
  const activeBoatColor =
    selectedCustomLivery.primaryColor || selectedCustomColor || selectedBoat.defaultColor;

  const mpPlayerIdRef = useRef<string | null>(null);
  mpPlayerIdRef.current = mpPlayerId;

  const startOnlineRaceFromServer = useCallback((evt: OnlineRaceStartEvent) => {
    const room = evt.room;
    const localId = mpPlayerIdRef.current ?? mpClientRef.current?.getPlayerId() ?? '';
    const localPlayer = room.players.find((p) => p.id === localId);
    const remotePlayers = room.players.filter((p) => p.id !== localId);
    const trackSpec = getTrackById(room.trackId);

    // Synchronize weather and time of day across all 5 players
    setProfile((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        timeOfDay: room.timeOfDay,
        weather: room.weather,
      },
    }));

    setShowSplash(false);
    setMenuScreen(null);
    setPendingRaceOpts(null);
    setPauseModal(null);
    setMpError(null);
    voiceManagerRef.current?.unlockAudio();

    const countdownSec = Math.max(1.5, Math.min(4.0, evt.countdownMs / 1000));
    gameRef.current?.startSession({
      mode: 'online_multiplayer',
      laps: room.laps,
      difficulty: 'normal',
      trackId: room.trackId,
      eventTitle: `Online · ${room.name} (Track #${trackSpec.id})`,
      rewardFirst: Math.max(2500, trackSpec.rewardFirst),
      rewardSecond: Math.max(1600, trackSpec.rewardSecond),
      rewardThird: Math.max(1000, trackSpec.rewardThird),
      onlineConfig: {
        roomCode: room.code,
        localPlayerId: localId,
        localPlayerName: localPlayer?.name ?? 'Kamu',
        localSlotIndex: localPlayer?.slotIndex ?? 0,
        countdownSeconds: countdownSec,
        remotePlayers,
      },
    });
  }, []);

  // Initialize OnlineMultiplayerClient + VoiceChatManager singletons
  useEffect(() => {
    let clientRefLocal: OnlineMultiplayerClient | null = null;
    const voiceManager = new VoiceChatManager(
      {
        sendSignal: (targetId, signalType, payload) => {
          clientRefLocal?.sendVoiceSignal(targetId, signalType, payload);
        },
        sendState: (micOn, speakerOn, speaking) => {
          clientRefLocal?.sendVoiceState(micOn, speakerOn, speaking);
        },
        sendChunk: (targetIds, sampleRate, data) => {
          clientRefLocal?.sendVoiceChunk(targetIds, sampleRate, data);
        },
      },
      (snapshot) => setVoiceState(snapshot)
    );
    voiceManagerRef.current = voiceManager;

    const client = new OnlineMultiplayerClient({
      onStatusChange: (status) => setMpStatus(status),
      onWelcome: (id) => setMpPlayerId(id),
      onPublicRooms: (list) => setMpPublicRooms(list),
      onRoomUpdate: (room) => setMpRoom(room),
      onRaceStart: (evt) => startOnlineRaceFromServer(evt),
      onRemoteTelemetry: (playerId, state) => {
        gameRef.current?.applyRemoteTelemetry(playerId, state);
      },
      onPlayerFinished: (playerId, finishTimeMs) => {
        gameRef.current?.markRemotePlayerFinished(playerId, finishTimeMs);
      },
      onPlayerLeft: (playerId) => {
        gameRef.current?.removeRemotePlayer(playerId);
      },
      onReturnedLobby: (room) => {
        setMpRoom(room);
        setPauseModal(null);
        setMenuScreen('online');
        gameRef.current?.setPhase('menu');
      },
      onKicked: (message) => {
        setMpError(message);
        setMpRoom(null);
        setPauseModal(null);
        setMenuScreen('online');
        gameRef.current?.setPhase('menu');
      },
      onError: (message) => setMpError(message),
      onVoiceSignal: (fromId, signalType, payload) => {
        void voiceManager.handleSignal(fromId, signalType, payload);
      },
      onVoiceState: (playerId, state) => {
        voiceManager.handlePeerVoiceState(playerId, state);
      },
      onVoiceChunk: (fromId, sampleRate, data) => {
        voiceManager.handleVoiceChunk(fromId, sampleRate, data);
      },
    });

    clientRefLocal = client;
    mpClientRef.current = client;
    return () => {
      voiceManager.dispose();
      voiceManagerRef.current = null;
      client.disconnect();
      mpClientRef.current = null;
    };
  }, [startOnlineRaceFromServer]);

  // Keep voice chat peer mesh synchronized with active online room (Lobby + Race)
  useEffect(() => {
    if (!mpRoom || !mpPlayerId) {
      voiceManagerRef.current?.leaveRoom();
      return;
    }
    voiceManagerRef.current?.syncPeers(mpPlayerId, mpRoom.players);
  }, [mpRoom, mpPlayerId]);

  // Connect automatically when opening Online Multiplayer screen
  useEffect(() => {
    if (menuScreen === 'online') {
      mpClientRef.current?.connect();
      mpClientRef.current?.requestPublicRooms();
    }
  }, [menuScreen]);

  // Keep player's selected boat/color synced inside the active online room lobby
  useEffect(() => {
    if (!mpRoom || mpRoom.status !== 'lobby') return;
    mpClientRef.current?.updatePlayer({
      playerName: profile.playerName,
      boatId: selectedBoat.id,
      boatName: selectedBoat.name,
      boatColor: activeBoatColor,
    });
  }, [mpRoom?.code, mpRoom?.status, profile.playerName, selectedBoat.id, selectedBoat.name, activeBoatColor]);

  const handleFinishSplash = useCallback(() => {
    setShowSplash(false);
    if (inviteRoomCode) {
      setMenuScreen('online');
    } else {
      setMenuScreen('main');
    }
    gameRef.current?.setPhase('menu');
  }, [inviteRoomCode]);

  const handleChangeMenuScreen = useCallback((next: MenuScreen) => {
    setMenuScreen(next);
    if (next === 'garage' || next === 'boat_select') {
      gameRef.current?.setPhase('garage');
    } else if (next === 'main' || next === 'online') {
      setPendingRaceOpts(null);
      gameRef.current?.setPhase('menu');
    }
  }, []);

  const handleConfirmStartRace = useCallback((opts: RaceStartOptions) => {
    setShowSplash(false);
    setMenuScreen(null);
    setPendingRaceOpts(null);
    setPauseModal(null);
    gameRef.current?.startSession(opts);
  }, []);

  const handleStartRace = useCallback(
    (opts: RaceStartOptions) => {
      if (menuScreen === 'garage') {
        handleConfirmStartRace(opts);
        return;
      }
      setShowSplash(false);
      setPauseModal(null);
      setPendingRaceOpts(opts);
      setMenuScreen('boat_select');
      gameRef.current?.setPhase('garage');
    },
    [menuScreen, handleConfirmStartRace]
  );

  const handleRestartRace = useCallback(() => {
    setPauseModal(null);
    gameRef.current?.restartSession();
  }, []);

  const handleReturnToMenu = useCallback(() => {
    setPauseModal(null);
    if (raceHud?.mode === 'online_multiplayer') {
      mpClientRef.current?.leaveRoom();
      setMenuScreen('online');
      gameRef.current?.setPhase('menu');
      return;
    }
    setMenuScreen('main');
    gameRef.current?.setPhase('menu');
  }, [raceHud?.mode]);

  const handleReturnToOnlineLobby = useCallback(() => {
    setPauseModal(null);
    mpClientRef.current?.returnToLobby();
  }, []);

  const handleTogglePause = useCallback(() => {
    setPauseModal(null);
    gameRef.current?.togglePause();
  }, []);

  const handleOpenPauseSettings = useCallback(() => {
    if (raceHud?.phase === 'racing' || raceHud?.phase === 'countdown') {
      gameRef.current?.togglePause();
    }
    setPauseModal('settings');
  }, [raceHud?.phase]);

  const handleOpenPauseMap = useCallback(() => {
    if (raceHud?.phase === 'racing' || raceHud?.phase === 'countdown') {
      gameRef.current?.togglePause();
    }
    setPauseModal('map');
  }, [raceHud?.phase]);

  const handleResetBoat = useCallback(() => {
    gameRef.current?.resetBoat();
  }, []);

  const handleCycleCamera = useCallback(() => {
    gameRef.current?.cycleCamera();
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      gameRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleTouchControlsChange = useCallback((patch: Partial<TouchControlState>) => {
    gameRef.current?.setTouchControls(patch);
  }, []);

  const handleOnlineTelemetry = useCallback((telemetry: OnlineBoatTelemetry) => {
    mpClientRef.current?.sendTelemetry(telemetry);
  }, []);

  const handleRaceFinish = useCallback((res: RaceFinishResult) => {
    if (res.mode === 'online_multiplayer') {
      mpClientRef.current?.sendRaceFinish(res.totalTimeMs);
    }

    setProfile((prev) => {
      const completedCareerIds =
        res.mode === 'career' && res.eventId && res.rank <= 3
          ? Array.from(new Set([...prev.completedCareerIds, res.eventId]))
          : prev.completedCareerIds;
      const completedTrackIds =
        res.trackId && res.rank === 1
          ? Array.from(new Set([...prev.completedTrackIds, res.trackId])).sort((a, b) => a - b)
          : prev.completedTrackIds;
      const bestLapMs =
        res.bestLapMs !== null && (prev.bestLapMs === null || res.bestLapMs < prev.bestLapMs)
          ? res.bestLapMs
          : prev.bestLapMs;
      const bestRaceMs =
        res.mode !== 'challenge' &&
        (prev.bestRaceMs === null || res.totalTimeMs < prev.bestRaceMs)
          ? res.totalTimeMs
          : prev.bestRaceMs;

      return {
        ...prev,
        currency: prev.currency + res.prizeMoney,
        completedCareerIds,
        completedTrackIds,
        bestLapMs,
        bestRaceMs,
        wins: prev.wins + (res.rank === 1 && res.totalRacers > 1 ? 1 : 0),
        racesCompleted: prev.racesCompleted + 1,
      };
    });
  }, []);

  const handleClaimDailyReward = useCallback(() => {
    const today = getTodayDateString();
    setProfile((prev) => {
      if (prev.dailyRewardLastDate === today) return prev;
      return {
        ...prev,
        currency: prev.currency + 1500,
        dailyRewardLastDate: today,
      };
    });
  }, []);

  const handleUpdatePlayerName = useCallback((nextName: string) => {
    const clean = nextName.trim().slice(0, 18);
    if (!clean) return;
    setProfile((prev) => ({
      ...prev,
      playerName: clean,
    }));
  }, []);

  const handleSelectBoat = useCallback((boatId: string) => {
    setProfile((prev) => ({
      ...prev,
      selectedBoatId: boatId,
    }));
  }, []);

  const handleBuyBoat = useCallback((boatId: string) => {
    const spec = BOAT_CATALOG.find((b) => b.id === boatId);
    if (!spec) return;
    setProfile((prev) => {
      if (prev.unlockedBoatIds.includes(boatId) || prev.currency < spec.price) return prev;
      return {
        ...prev,
        currency: prev.currency - spec.price,
        unlockedBoatIds: [...prev.unlockedBoatIds, boatId],
        selectedBoatId: boatId,
      };
    });
  }, []);

  const handleSetBoatColor = useCallback((boatId: string, colorHex: string) => {
    setProfile((prev) => {
      const currentLivery = getBoatLivery(prev, boatId);
      return {
        ...prev,
        boatColors: {
          ...prev.boatColors,
          [boatId]: colorHex,
        },
        boatLiveries: {
          ...prev.boatLiveries,
          [boatId]: {
            ...currentLivery,
            primaryColor: colorHex,
          },
        },
      };
    });
  }, []);

  const handleSetBoatLivery = useCallback((boatId: string, nextLivery: BoatCustomLivery) => {
    setProfile((prev) => ({
      ...prev,
      boatColors: {
        ...prev.boatColors,
        [boatId]: nextLivery.primaryColor,
      },
      boatLiveries: {
        ...prev.boatLiveries,
        [boatId]: nextLivery,
      },
    }));
  }, []);

  const handleUpgradeBoat = useCallback(
    (boatId: string, stat: keyof BoatUpgradeLevels) => {
      setProfile((prev) => {
        const curr = getBoatUpgrades(prev, boatId);
        const lvl = curr[stat];
        const cost = getUpgradeCost(lvl);
        if (lvl >= 5 || prev.currency < cost) return prev;
        return {
          ...prev,
          currency: prev.currency - cost,
          boatUpgrades: {
            ...prev.boatUpgrades,
            [boatId]: {
              ...curr,
              [stat]: lvl + 1,
            },
          },
        };
      });
    },
    []
  );

  const handleSelectTrack = useCallback((trackId: number) => {
    setProfile((prev) => {
      if (!prev.unlockedTrackIds.includes(trackId)) return prev;
      return {
        ...prev,
        selectedTrackId: trackId,
      };
    });
  }, []);

  const handleUnlockTrack = useCallback((trackId: number) => {
    const spec = getTrackById(trackId);
    setProfile((prev) => {
      if (prev.unlockedTrackIds.includes(spec.id)) return prev;
      if (prev.wins < spec.requiredWins || prev.currency < spec.unlockCost) return prev;
      return {
        ...prev,
        currency: prev.currency - spec.unlockCost,
        unlockedTrackIds: [...prev.unlockedTrackIds, spec.id].sort((a, b) => a - b),
        selectedTrackId: spec.id,
      };
    });
  }, []);

  const handleUpdateSettings = useCallback((nextSettings: GameSettings) => {
    setProfile((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
  }, []);

  const handleSelectGpsLandmark = useCallback((lm: MapLandmark | null) => {
    setActiveGpsLandmarkId(lm?.id ?? null);
    gameRef.current?.setGpsWaypoint(lm);
  }, []);

  const handleTeleportToLandmark = useCallback(
    (lm: MapLandmark) => {
      setActiveGpsLandmarkId(lm.id);
      setMenuScreen(null);
      setPauseModal(null);
      gameRef.current?.setGpsWaypoint(lm);
      if (raceHud?.phase === 'menu' || raceHud?.phase === 'splash') {
        gameRef.current?.startSession({
          mode: 'free_roam',
          laps: 1,
          difficulty: 'normal',
          eventTitle: `Jelajah · ${lm.name}`,
        });
      } else if (raceHud?.phase === 'paused') {
        gameRef.current?.togglePause();
      }
      gameRef.current?.teleportTo(lm.waterX, lm.waterZ);
    },
    [raceHud?.phase]
  );

  const handleCreateOnlineRoom = useCallback(
    (opts: {
      roomName: string;
      isPublic: boolean;
      trackId: number;
      laps: number;
      timeOfDay: TimeOfDay;
      weather: WeatherType;
    }) => {
      setMpError(null);
      voiceManagerRef.current?.unlockAudio();
      mpClientRef.current?.createRoom({
        ...opts,
        playerName: profile.playerName,
        boatId: selectedBoat.id,
        boatName: selectedBoat.name,
        boatColor: activeBoatColor,
      });
    },
    [profile.playerName, selectedBoat.id, selectedBoat.name, activeBoatColor]
  );

  const handleJoinOnlineRoom = useCallback(
    (code: string) => {
      setMpError(null);
      voiceManagerRef.current?.unlockAudio();
      mpClientRef.current?.joinRoom({
        code,
        playerName: profile.playerName,
        boatId: selectedBoat.id,
        boatName: selectedBoat.name,
        boatColor: activeBoatColor,
      });
    },
    [profile.playerName, selectedBoat.id, selectedBoat.name, activeBoatColor]
  );

  const handleToggleVoiceMic = useCallback(() => {
    void voiceManagerRef.current?.toggleMic();
  }, []);

  const handleToggleVoiceSpeaker = useCallback(() => {
    voiceManagerRef.current?.toggleSpeaker();
  }, []);

  const handleDismissVoiceError = useCallback(() => {
    voiceManagerRef.current?.clearError();
  }, []);

  const playerPos = raceHud?.racers.find((r) => r.isPlayer) ?? { x: 0, z: -145 };
  const isOnlineHost = Boolean(mpRoom && mpPlayerId && mpRoom.hostId === mpPlayerId);

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#030816]">
      <main style={stageStyle} className="overflow-hidden bg-[#030816]">
        <RacingGameViewport
          ref={gameRef}
          cameraMode={cameraMode}
          muted={muted}
          isRotatedLandscape={isRotatedLandscape}
          settings={profile.settings}
          boatSpec={selectedBoat}
          boatUpgrades={selectedUpgrades}
          boatCustomColor={selectedCustomColor}
          boatCustomLivery={selectedCustomLivery}
          onCameraModeChange={setCameraMode}
          onMutedChange={setMuted}
          onHudUpdate={setRaceHud}
          onTrackReady={setTrackInfo}
          onRaceFinish={handleRaceFinish}
          onOnlineTelemetry={handleOnlineTelemetry}
        />

        {/* Subtle Cinema Optical Vignette (deepens edge contrast without dimming center action) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            background:
              'radial-gradient(ellipse 84% 80% at 50% 48%, rgba(2,6,18,0) 56%, rgba(2,6,18,0.22) 84%, rgba(2,6,18,0.48) 100%)',
          }}
        />

        {/* Animated Anamorphic 2.39:1 Cinema Letterbox Bars (active during Countdown Fly-In & Victory Orbit) */}
        {(() => {
          const isCinemaMoment =
            !showSplash &&
            !menuScreen &&
            (raceHud?.phase === 'countdown' || raceHud?.phase === 'finished');
          return (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-black/92 transition-all duration-700 ease-out"
                style={{ height: isCinemaMoment ? '7.5%' : '0%' }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-black/92 transition-all duration-700 ease-out"
                style={{ height: isCinemaMoment ? '7.5%' : '0%' }}
              />
            </>
          );
        })()}

        {/* 1. DOLPHIN STUDIO Splash Screen */}
        {showSplash && (
          <SplashScreen
            onStartGame={handleFinishSplash}
            onTriggerSplashAudio={() => gameRef.current?.playSplashAudio()}
          />
        )}

        {/* 2A. Online Multiplayer Lobby (Max 5 Players) */}
        {!showSplash && menuScreen === 'online' && (
          <OnlineMultiplayerLobby
            profile={profile}
            connectionStatus={mpStatus}
            localPlayerId={mpPlayerId}
            room={mpRoom}
            publicRooms={mpPublicRooms}
            initialJoinCode={inviteRoomCode}
            errorBanner={mpError}
            onDismissError={() => setMpError(null)}
            onBackToMain={() => {
              mpClientRef.current?.leaveRoom();
              handleChangeMenuScreen('main');
            }}
            onUpdatePlayerName={handleUpdatePlayerName}
            onSelectBoat={handleSelectBoat}
            onRefreshPublicRooms={() => mpClientRef.current?.requestPublicRooms()}
            onCreateRoom={handleCreateOnlineRoom}
            onJoinRoom={handleJoinOnlineRoom}
            onLeaveRoom={() => {
              mpClientRef.current?.leaveRoom();
              mpClientRef.current?.requestPublicRooms();
            }}
            onToggleReady={(ready) => mpClientRef.current?.updatePlayer({ ready })}
            onUpdateRoomSettings={(patch) => mpClientRef.current?.updateRoomSettings(patch)}
            onKickPlayer={(targetId) => mpClientRef.current?.kickPlayer(targetId)}
            onSendChat={(text) => mpClientRef.current?.sendChat(text)}
            onStartRace={() => {
              setMpError(null);
              voiceManagerRef.current?.unlockAudio();
              mpClientRef.current?.startRace();
            }}
            onSetCustomServerUrl={(url) => mpClientRef.current?.setCustomServerUrl(url)}
            voiceState={voiceState}
            onToggleVoiceMic={handleToggleVoiceMic}
            onToggleVoiceSpeaker={handleToggleVoiceSpeaker}
            onDismissVoiceError={handleDismissVoiceError}
          />
        )}

        {/* 2B. Main Menu / Pre-Start Boat Select / Career / Quick Race / 3D Garage / Map / Settings / About */}
        {!showSplash && menuScreen && menuScreen !== 'online' && (
          <LogungMenus
            screen={menuScreen}
            profile={profile}
            track={trackInfo}
            playerPos={playerPos}
            activeGpsLandmarkId={activeGpsLandmarkId}
            pendingRaceOpts={pendingRaceOpts}
            isRotatedLandscape={isRotatedLandscape}
            onChangeScreen={handleChangeMenuScreen}
            onStartRace={handleStartRace}
            onConfirmStartRace={handleConfirmStartRace}
            onClaimDailyReward={handleClaimDailyReward}
            onSelectBoat={handleSelectBoat}
            onBuyBoat={handleBuyBoat}
            onSetBoatColor={handleSetBoatColor}
            onSetBoatLivery={handleSetBoatLivery}
            onUpgradeBoat={handleUpgradeBoat}
            onSelectTrack={handleSelectTrack}
            onUnlockTrack={handleUnlockTrack}
            onUpdateSettings={handleUpdateSettings}
            onSelectGpsLandmark={handleSelectGpsLandmark}
            onTeleportToLandmark={handleTeleportToLandmark}
          />
        )}

        {/* 3. Active In-Race HUD, Android Touch Controls, Pause & Finish Results */}
        {!showSplash && !menuScreen && (
          <RacingHUD
            hud={raceHud}
            track={trackInfo}
            profile={profile}
            cameraMode={cameraMode}
            muted={muted}
            isRotatedLandscape={isRotatedLandscape}
            onlineRoomCode={mpRoom?.code ?? null}
            isOnlineHost={isOnlineHost}
            onReturnToOnlineLobby={handleReturnToOnlineLobby}
            voiceState={voiceState}
            onToggleVoiceMic={handleToggleVoiceMic}
            onToggleVoiceSpeaker={handleToggleVoiceSpeaker}
            onDismissVoiceError={handleDismissVoiceError}
            onRestartRace={handleRestartRace}
            onReturnToMenu={handleReturnToMenu}
            onTogglePause={handleTogglePause}
            onOpenPauseSettings={handleOpenPauseSettings}
            onOpenPauseMap={handleOpenPauseMap}
            onResetBoat={handleResetBoat}
            onCycleCamera={handleCycleCamera}
            onToggleMute={handleToggleMute}
            onTouchControlsChange={handleTouchControlsChange}
            onUpdateSettings={handleUpdateSettings}
          />
        )}

        {/* 4. In-Game Pause Sub-Modals (Settings / Interactive Full Map) */}
        {pauseModal && (
          <LogungMenus
            screen={pauseModal}
            profile={profile}
            track={trackInfo}
            playerPos={playerPos}
            activeGpsLandmarkId={activeGpsLandmarkId}
            isFromPause
            isRotatedLandscape={isRotatedLandscape}
            onChangeScreen={handleChangeMenuScreen}
            onStartRace={handleStartRace}
            onClaimDailyReward={handleClaimDailyReward}
            onSelectBoat={handleSelectBoat}
            onBuyBoat={handleBuyBoat}
            onSetBoatColor={handleSetBoatColor}
            onSetBoatLivery={handleSetBoatLivery}
            onUpgradeBoat={handleUpgradeBoat}
            onSelectTrack={handleSelectTrack}
            onUnlockTrack={handleUnlockTrack}
            onUpdateSettings={handleUpdateSettings}
            onSelectGpsLandmark={handleSelectGpsLandmark}
            onTeleportToLandmark={handleTeleportToLandmark}
            onCloseOverlay={() => setPauseModal(null)}
          />
        )}
        <OfflineIndicator />
      </main>
    </div>
  );
}
