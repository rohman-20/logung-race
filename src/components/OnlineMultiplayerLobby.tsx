import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Globe,
  Headphones,
  Link2,
  Lock,
  Mic,
  MicOff,
  Play,
  RefreshCw,
  Send,
  Server,
  UserMinus,
  Users,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  BOAT_CATALOG,
  getBoatSpecById,
  getTrackById,
  SaveProfile,
  TimeOfDay,
  TRACK_CATALOG,
  WeatherType,
} from '../engine/gameStore';
import {
  getInviteShareUrl,
  getSavedCustomServerUrl,
  ONLINE_MAX_PLAYERS,
  OnlineConnectionStatus,
  OnlineRoomState,
  PublicRoomSummary,
} from '../engine/multiplayerClient';
import { VoiceChatSnapshot } from '../engine/voiceChatManager';

interface OnlineMultiplayerLobbyProps {
  profile: SaveProfile;
  connectionStatus: OnlineConnectionStatus;
  localPlayerId: string | null;
  room: OnlineRoomState | null;
  publicRooms: PublicRoomSummary[];
  initialJoinCode?: string;
  errorBanner: string | null;
  onDismissError: () => void;
  onBackToMain: () => void;
  onUpdatePlayerName: (name: string) => void;
  onSelectBoat: (boatId: string) => void;
  onRefreshPublicRooms: () => void;
  onCreateRoom: (opts: {
    roomName: string;
    isPublic: boolean;
    trackId: number;
    laps: number;
    timeOfDay: TimeOfDay;
    weather: WeatherType;
  }) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onUpdateRoomSettings: (patch: {
    trackId?: number;
    laps?: number;
    timeOfDay?: TimeOfDay;
    weather?: WeatherType;
    isPublic?: boolean;
  }) => void;
  onKickPlayer: (targetId: string) => void;
  onSendChat: (text: string) => void;
  onStartRace: () => void;
  onSetCustomServerUrl: (url: string) => void;
  voiceState: VoiceChatSnapshot;
  onToggleVoiceMic: () => void;
  onToggleVoiceSpeaker: () => void;
  onDismissVoiceError: () => void;
}

const TIME_LABELS: Record<TimeOfDay, string> = {
  morning: 'Pagi',
  afternoon: 'Siang',
  sunset: 'Sore',
  night: 'Malam',
};

const WEATHER_LABELS: Record<WeatherType, string> = {
  sunny: 'Cerah',
  cloudy: 'Mendung',
  rain: 'Hujan',
};

const QUICK_CHATS = ['Siap gas!', 'Ayo mulai!', 'Tunggu bentar', 'Ganti track!'];

export function OnlineMultiplayerLobby({
  profile,
  connectionStatus,
  localPlayerId,
  room,
  publicRooms,
  initialJoinCode = '',
  errorBanner,
  onDismissError,
  onBackToMain,
  onUpdatePlayerName,
  onSelectBoat,
  onRefreshPublicRooms,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onUpdateRoomSettings,
  onKickPlayer,
  onSendChat,
  onStartRace,
  onSetCustomServerUrl,
  voiceState,
  onToggleVoiceMic,
  onToggleVoiceSpeaker,
  onDismissVoiceError,
}: OnlineMultiplayerLobbyProps) {
  const [nameDraft, setNameDraft] = useState(profile.playerName);
  const [joinCode, setJoinCode] = useState(initialJoinCode.toUpperCase());
  const [roomName, setRoomName] = useState(`Balap ${profile.playerName}`);
  const [isPublic, setIsPublic] = useState(true);
  const [createTrackId, setCreateTrackId] = useState(profile.selectedTrackId || 1);
  const [createLaps, setCreateLaps] = useState(3);
  const [createTime, setCreateTime] = useState<TimeOfDay>('afternoon');
  const [createWeather, setCreateWeather] = useState<WeatherType>('sunny');

  const [chatText, setChatText] = useState('');
  const [copiedMode, setCopiedMode] = useState<'code' | 'link' | null>(null);
  const [showServerPanel, setShowServerPanel] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(() => getSavedCustomServerUrl());
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNameDraft(profile.playerName);
  }, [profile.playerName]);

  useEffect(() => {
    if (initialJoinCode) {
      setJoinCode(initialJoinCode.toUpperCase());
    }
  }, [initialJoinCode]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [room?.chat.length]);

  const activeBoat = getBoatSpecById(profile.selectedBoatId);
  const isConnected = connectionStatus === 'connected';
  const isHost = Boolean(room && localPlayerId && room.hostId === localPlayerId);
  const localMember = room?.players.find((p) => p.id === localPlayerId) ?? null;

  const commitName = () => {
    const trimmed = nameDraft.trim().slice(0, 18);
    if (trimmed && trimmed !== profile.playerName) {
      onUpdatePlayerName(trimmed);
    } else {
      setNameDraft(profile.playerName);
    }
  };

  const handleCopy = async (kind: 'code' | 'link') => {
    if (!room) return;
    const text = kind === 'code' ? room.code : getInviteShareUrl(room.code);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(kind);
      setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      // Fallback copy via hidden textarea
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedMode(kind);
        setTimeout(() => setCopiedMode(null), 2000);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const handleSendChatSubmit = () => {
    const clean = chatText.trim();
    if (!clean) return;
    onSendChat(clean);
    setChatText('');
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex flex-col bg-[#05142d]/68 p-3 text-white backdrop-blur-[3px] sm:p-5">
      {/* Top Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 pb-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (room) onLeaveRoom();
              else onBackToMain();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-extrabold text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-cyan-400" />
            <span>{room ? 'Kembali · Keluar Room' : 'Kembali'}</span>
          </button>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-black italic tracking-tight sm:text-base">
                MABAR <span className="text-cyan-400">ONLINE</span>
              </span>
              <span className="rounded bg-cyan-500/20 px-2 py-0.5 text-[10px] font-black text-cyan-300">
                MAKS {ONLINE_MAX_PLAYERS} PEMAIN
              </span>
            </div>
            <div className="text-[10px] font-semibold text-slate-400">
              Balapan speedboat real-time bareng teman di BENDUNG LOGUNG
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold ${
              isConnected
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-amber-500/50 bg-amber-500/15 text-amber-300'
            }`}
          >
            {isConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>
              {connectionStatus === 'connected'
                ? 'Terhubung'
                : connectionStatus === 'reconnecting'
                ? 'Menyambung ulang...'
                : 'Menghubungkan...'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowServerPanel((v) => !v)}
            title="Atur Alamat Server (untuk Android APK)"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            <Server className="h-3.5 w-3.5 text-cyan-400" />
            <span className="hidden sm:inline">Server</span>
          </button>
        </div>
      </div>

      {/* Optional Custom Server URL panel (useful when running inside Android Studio APK) */}
      {showServerPanel && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-cyan-500/40 bg-[#071530] px-3 py-2 text-xs">
          <span className="font-bold text-cyan-300">Server Online (Opsional untuk APK):</span>
          <input
            type="text"
            value={serverUrlDraft}
            onChange={(e) => setServerUrlDraft(e.target.value)}
            placeholder="Kosongkan untuk server otomatis, atau isi https://..."
            className="min-w-[210px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white outline-none focus:border-cyan-400"
          />
          <button
            type="button"
            onClick={() => {
              onSetCustomServerUrl(serverUrlDraft);
              setShowServerPanel(false);
            }}
            className="rounded-lg bg-cyan-500 px-3 py-1 text-xs font-black text-slate-950 hover:bg-cyan-400 cursor-pointer"
          >
            Simpan
          </button>
        </div>
      )}

      {/* Error Toast */}
      {errorBanner && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-rose-500/60 bg-rose-950/75 px-3 py-2 text-xs font-bold text-rose-200">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="rounded p-0.5 text-rose-300 hover:bg-rose-900 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW A: ONLINE HUB (Create Room, Join by Code, Browse Public Rooms) */}
      {/* =================================================================== */}
      {!room && (
        <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
          {/* Pilot Identity + Active Speedboat Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#061229] px-3 py-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Nama Pilot:
              </span>
              <input
                type="text"
                maxLength={18}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitName();
                }}
                className="w-40 rounded-lg border border-cyan-500/45 bg-slate-950 px-2.5 py-1 text-xs font-extrabold text-white outline-none focus:border-cyan-400"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto">
              <span className="shrink-0 text-[11px] font-bold text-slate-400">Kapal:</span>
              <select
                value={activeBoat.id}
                onChange={(e) => onSelectBoat(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-extrabold text-cyan-300 outline-none focus:border-cyan-400"
              >
                {BOAT_CATALOG.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.engineHp} HP)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-12">
            {/* Left: Join via Room Code + Create New Room */}
            <div className="flex flex-col gap-3 md:col-span-6">
              {/* Join Room by Code */}
              <div className="rounded-2xl border border-cyan-500/35 bg-[#061229] p-3.5">
                <div className="text-xs font-black uppercase tracking-wider text-cyan-300">
                  Gabung Pakai Kode Room Teman
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) =>
                      setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && joinCode.length >= 4) {
                        commitName();
                        onJoinRoom(joinCode);
                      }
                    }}
                    placeholder="CONTOH: A7K9P2"
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm font-black tracking-[0.22em] text-white uppercase outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    disabled={!isConnected || joinCode.length < 4}
                    onClick={() => {
                      commitName();
                      onJoinRoom(joinCode);
                    }}
                    className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-cyan-400 disabled:opacity-45 cursor-pointer"
                  >
                    GABUNG
                  </button>
                </div>
              </div>

              {/* Create New Room */}
              <div className="rounded-2xl border border-slate-800 bg-[#061229] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                    Buat Room Baru (Maks 5 Orang)
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsPublic((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-black cursor-pointer ${
                      isPublic
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    {isPublic ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                    <span>{isPublic ? 'PUBLIK' : 'PRIVAT (KODE)'}</span>
                  </button>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                  <label className="col-span-2 flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-slate-400">Nama Room</span>
                    <input
                      type="text"
                      maxLength={26}
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white outline-none focus:border-cyan-400"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-slate-400">Track (1–100)</span>
                    <select
                      value={createTrackId}
                      onChange={(e) => setCreateTrackId(Number(e.target.value))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-bold text-white outline-none"
                    >
                      {TRACK_CATALOG.map((t) => (
                        <option key={t.id} value={t.id}>
                          #{t.id} · {t.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-slate-400">Putaran (Lap)</span>
                    <select
                      value={createLaps}
                      onChange={(e) => setCreateLaps(Number(e.target.value))}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-bold text-white outline-none"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n} Lap
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-slate-400">Waktu</span>
                    <select
                      value={createTime}
                      onChange={(e) => setCreateTime(e.target.value as TimeOfDay)}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-bold text-white outline-none"
                    >
                      {(['morning', 'afternoon', 'sunset', 'night'] as TimeOfDay[]).map((t) => (
                        <option key={t} value={t}>
                          {TIME_LABELS[t]}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-slate-400">Cuaca</span>
                    <select
                      value={createWeather}
                      onChange={(e) => setCreateWeather(e.target.value as WeatherType)}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-bold text-white outline-none"
                    >
                      {(['sunny', 'cloudy', 'rain'] as WeatherType[]).map((w) => (
                        <option key={w} value={w}>
                          {WEATHER_LABELS[w]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <button
                  type="button"
                  disabled={!isConnected}
                  onClick={() => {
                    commitName();
                    onCreateRoom({
                      roomName: roomName.trim() || `Room ${profile.playerName}`,
                      isPublic,
                      trackId: createTrackId,
                      laps: createLaps,
                      timeOfDay: createTime,
                      weather: createWeather,
                    });
                  }}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1459d1] py-2.5 text-xs font-black tracking-wider text-white shadow-lg hover:bg-[#1e6ef5] disabled:opacity-45 cursor-pointer"
                >
                  <Users className="h-4 w-4" />
                  <span>BUAT ROOM MABAR</span>
                </button>
              </div>
            </div>

            {/* Right: Public Rooms Browser */}
            <div className="flex min-h-[200px] flex-col rounded-2xl border border-slate-800 bg-[#061229] p-3.5 md:col-span-6">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                  Room Publik Aktif ({publicRooms.length})
                </span>
                <button
                  type="button"
                  onClick={onRefreshPublicRooms}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Segarkan</span>
                </button>
              </div>

              <div className="mt-2.5 flex-1 space-y-2 overflow-y-auto pr-1">
                {publicRooms.length === 0 ? (
                  <div className="flex h-full min-h-[140px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-700/80 p-4 text-center text-xs text-slate-400">
                    <Users className="mb-1.5 h-6 w-6 text-slate-600" />
                    <div className="font-bold text-slate-300">Belum ada room publik yang terbuka</div>
                    <div className="mt-0.5 text-[11px]">
                      Klik &ldquo;Buat Room Mabar&rdquo; lalu bagikan kodenya ke 4 temanmu!
                    </div>
                  </div>
                ) : (
                  publicRooms.map((item) => {
                    const track = getTrackById(item.trackId);
                    const full = item.playerCount >= item.maxPlayers;
                    const busy = item.status !== 'lobby';
                    return (
                      <div
                        key={item.code}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-700/80 bg-slate-950/75 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-black text-white">
                              {item.name}
                            </span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                              {item.code}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-slate-400">
                            Host: {item.hostName} · Track #{track.id} · {item.laps} Lap ·{' '}
                            {TIME_LABELS[item.timeOfDay]} / {WEATHER_LABELS[item.weather]}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`rounded-lg px-2 py-1 font-mono text-[11px] font-black ${
                              full
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {item.playerCount}/{item.maxPlayers}
                          </span>
                          <button
                            type="button"
                            disabled={!isConnected || full || busy}
                            onClick={() => {
                              commitName();
                              onJoinRoom(item.code);
                            }}
                            className="rounded-lg bg-cyan-500 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 cursor-pointer"
                          >
                            {busy ? 'BALAPAN' : full ? 'PENUH' : 'GABUNG'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* VIEW B: ACTIVE ROOM LOBBY (5 Slots, Invite Code, Settings & Chat)   */}
      {/* =================================================================== */}
      {room && (
        <div className="mt-2.5 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto">
          {/* Room Code & Share Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/45 bg-[#071836] px-3.5 py-2.5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-black text-white">{room.name}</span>
                <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                  {room.isPublic ? 'Publik' : 'Privat'}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-cyan-300">
                Bagikan kode atau link ke teman (maksimal {room.maxPlayers} orang)
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="rounded-lg border border-cyan-400/60 bg-slate-950 px-3 py-1 font-mono text-base font-black tracking-[0.22em] text-amber-300">
                {room.code}
              </div>
              <button
                type="button"
                onClick={() => void handleCopy('code')}
                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-extrabold text-cyan-200 hover:bg-cyan-500/25 cursor-pointer"
              >
                {copiedMode === 'code' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedMode === 'code' ? 'Tersalin!' : 'Salin Kode'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopy('link')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                {copiedMode === 'link' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Link2 className="h-3.5 w-3.5 text-cyan-400" />
                )}
                <span>{copiedMode === 'link' ? 'Link Disalin!' : 'Salin Link'}</span>
              </button>
            </div>
          </div>

          {/* Real-Time Voice Chat Control Bar (Mik ON/OFF & Suara Teman ON/OFF) */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-[#061a2e]/95 px-3.5 py-2">
            <div className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                  voiceState.isLocalSpeaking
                    ? 'bg-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.75)]'
                    : voiceState.micOn
                    ? 'bg-emerald-500/25 text-emerald-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {voiceState.micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
              </span>
              <div className="leading-tight">
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-emerald-300">
                  <span>Obrolan Suara Mabar</span>
                  {voiceState.isLocalSpeaking && (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-500/25 px-1.5 py-0.5 text-[9px] font-black text-emerald-200">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                      BICARA
                    </span>
                  )}
                </div>
                <div className="text-[10px] font-medium text-slate-300">
                  {voiceState.micOn ? 'Mik aktif · teman bisa mendengar kamu' : 'Mik mati · tekan Mik untuk berbicara'}{' '}
                  · {voiceState.speakerOn ? 'Suara teman aktif' : 'Suara teman dimatikan'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={voiceState.micBusy}
                onClick={onToggleVoiceMic}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-black transition cursor-pointer disabled:opacity-60 ${
                  voiceState.micOn
                    ? voiceState.isLocalSpeaking
                      ? 'border-emerald-300 bg-emerald-500 text-slate-950 shadow-[0_0_16px_rgba(16,185,129,0.65)]'
                      : 'border-emerald-400/80 bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/35'
                    : 'border-rose-500/60 bg-rose-950/65 text-rose-200 hover:bg-rose-900/70'
                }`}
              >
                {voiceState.micOn ? (
                  <Mic className="h-3.5 w-3.5" />
                ) : (
                  <MicOff className="h-3.5 w-3.5" />
                )}
                <span>
                  {voiceState.micBusy
                    ? 'Membuka Mik...'
                    : voiceState.micOn
                    ? 'Mik: ON'
                    : 'Mik: OFF'}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleVoiceSpeaker}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-black transition cursor-pointer ${
                  voiceState.speakerOn
                    ? 'border-cyan-400/75 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30'
                    : 'border-rose-500/60 bg-rose-950/65 text-rose-200 hover:bg-rose-900/70'
                }`}
              >
                {voiceState.speakerOn ? (
                  <Headphones className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
                <span>{voiceState.speakerOn ? 'Suara: ON' : 'Suara: OFF'}</span>
              </button>
            </div>
          </div>

          {voiceState.error && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/60 bg-amber-950/75 px-3 py-1.5 text-[11px] font-bold text-amber-200">
              <span>{voiceState.error}</span>
              <button
                type="button"
                onClick={onDismissVoiceError}
                className="rounded p-0.5 text-amber-300 hover:bg-amber-900 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="grid min-h-0 flex-1 grid-cols-1 gap-2.5 md:grid-cols-12">
            {/* Left Column: 5 Player Slots + Boat Picker */}
            <div className="flex flex-col gap-2.5 md:col-span-7">
              <div className="rounded-2xl border border-slate-800 bg-[#061229] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-cyan-300">
                    Grid Start ({room.players.length} / {room.maxPlayers} Pemain)
                  </span>
                  <span className="text-[10px] font-bold text-slate-400">
                    5 Jalur Sejajar di Garis Start
                  </span>
                </div>

                <div className="space-y-1.5">
                  {Array.from({ length: ONLINE_MAX_PLAYERS }).map((_, slotIdx) => {
                    const member = room.players[slotIdx];
                    if (!member) {
                      return (
                        <div
                          key={`empty_${slotIdx}`}
                          className="flex items-center justify-between rounded-xl border border-dashed border-slate-700/80 bg-slate-950/35 px-3 py-2 text-xs text-slate-500"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-5 w-5 items-center justify-center rounded bg-slate-900 font-mono text-[10px] font-bold text-slate-600">
                              {slotIdx + 1}
                            </span>
                            <span>Slot #{slotIdx + 1} · Menunggu teman bergabung...</span>
                          </div>
                        </div>
                      );
                    }

                    const isSelf = member.id === localPlayerId;
                    const isRoomHost = member.id === room.hostId;
                    const peerVoice = voiceState.peerVoice[member.id];
                    const memberMicOn = isSelf
                      ? voiceState.micOn
                      : peerVoice
                      ? peerVoice.micOn
                      : Boolean(member.micOn);
                    const memberSpeakerOn = isSelf
                      ? voiceState.speakerOn
                      : peerVoice
                      ? peerVoice.speakerOn
                      : member.speakerOn !== false;
                    const memberSpeaking = isSelf
                      ? voiceState.isLocalSpeaking
                      : Boolean(peerVoice?.speaking);

                    return (
                      <div
                        key={member.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition ${
                          memberSpeaking
                            ? 'border-emerald-400 bg-emerald-950/45 shadow-[0_0_12px_rgba(16,185,129,0.28)]'
                            : isSelf
                            ? 'border-cyan-400/70 bg-[#0d2652]'
                            : 'border-slate-700/80 bg-slate-950/75'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-800 font-mono text-[10px] font-black text-cyan-300">
                            {slotIdx + 1}
                          </span>
                          <span
                            className="h-3 w-3 shrink-0 rounded-full border border-white/40"
                            style={{ backgroundColor: member.boatColor }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate font-black text-white">{member.name}</span>
                              {isSelf && (
                                <span className="rounded bg-cyan-500/25 px-1.5 py-0.5 text-[9px] font-black text-cyan-200">
                                  KAMU
                                </span>
                              )}
                              {isRoomHost && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                                  <Crown className="h-2.5 w-2.5" />
                                  HOST
                                </span>
                              )}
                            </div>
                            <div className="truncate text-[10px] text-slate-300">
                              Speedboat: {member.boatName}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {/* Live Voice Status Badge */}
                          {memberSpeaking ? (
                            <span
                              title="Sedang berbicara"
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-1.5 py-0.5 text-[9px] font-black text-slate-950 animate-pulse"
                            >
                              <Mic className="h-3 w-3" />
                              <span>BICARA</span>
                            </span>
                          ) : memberMicOn ? (
                            <span
                              title="Mik Aktif"
                              className="inline-flex items-center justify-center rounded-lg bg-emerald-500/20 p-1 text-emerald-300"
                            >
                              <Mic className="h-3 w-3" />
                            </span>
                          ) : (
                            <span
                              title="Mik Mati"
                              className="inline-flex items-center justify-center rounded-lg bg-slate-800/80 p-1 text-slate-500"
                            >
                              <MicOff className="h-3 w-3" />
                            </span>
                          )}

                          {!memberSpeakerOn && (
                            <span
                              title="Suara Teman Dimatikan"
                              className="inline-flex items-center justify-center rounded-lg bg-rose-500/20 p-1 text-rose-300"
                            >
                              <VolumeX className="h-3 w-3" />
                            </span>
                          )}

                          <span
                            className={`rounded-lg px-2 py-0.5 text-[10px] font-black ${
                              member.ready || isRoomHost
                                ? 'bg-emerald-500/25 text-emerald-300'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {isRoomHost ? 'HOST' : member.ready ? 'SIAP' : 'BELUM'}
                          </span>
                          {isHost && !isSelf && (
                            <button
                              type="button"
                              onClick={() => onKickPlayer(member.id)}
                              title={`Keluarkan ${member.name}`}
                              className="rounded-lg border border-rose-500/40 bg-rose-950/60 p-1 text-rose-300 hover:bg-rose-900 cursor-pointer"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Boat Quick-Picker Inside Lobby */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#061229] px-3 py-2 text-xs">
                <span className="font-bold text-slate-300">Speedboat Kamu:</span>
                <select
                  value={activeBoat.id}
                  onChange={(e) => onSelectBoat(e.target.value)}
                  className="rounded-lg border border-cyan-500/50 bg-slate-950 px-2.5 py-1 text-xs font-extrabold text-cyan-300 outline-none"
                >
                  {BOAT_CATALOG.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} · {b.engineHp} HP ({b.colorLabel})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Right Column: Race Config + Lobby Chat + Start/Ready CTA */}
            <div className="flex flex-col gap-2.5 md:col-span-5">
              {/* Race Settings */}
              <div className="rounded-2xl border border-slate-800 bg-[#061229] p-3 text-xs">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-black uppercase tracking-wider text-amber-300">
                    Pengaturan Balapan
                  </span>
                  {!isHost && (
                    <span className="text-[10px] font-bold text-slate-400">Diatur Host</span>
                  )}
                </div>

                {isHost ? (
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={room.trackId}
                      onChange={(e) =>
                        onUpdateRoomSettings({ trackId: Number(e.target.value) })
                      }
                      className="col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-bold text-white outline-none"
                    >
                      {TRACK_CATALOG.map((t) => (
                        <option key={t.id} value={t.id}>
                          Track #{t.id} · {t.name}
                        </option>
                      ))}
                    </select>

                    <select
                      value={room.laps}
                      onChange={(e) => onUpdateRoomSettings({ laps: Number(e.target.value) })}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-bold text-white outline-none"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n}>
                          {n} Lap
                        </option>
                      ))}
                    </select>

                    <select
                      value={room.timeOfDay}
                      onChange={(e) =>
                        onUpdateRoomSettings({ timeOfDay: e.target.value as TimeOfDay })
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-bold text-white outline-none"
                    >
                      {(['morning', 'afternoon', 'sunset', 'night'] as TimeOfDay[]).map((t) => (
                        <option key={t} value={t}>
                          {TIME_LABELS[t]}
                        </option>
                      ))}
                    </select>

                    <select
                      value={room.weather}
                      onChange={(e) =>
                        onUpdateRoomSettings({ weather: e.target.value as WeatherType })
                      }
                      className="col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-bold text-white outline-none"
                    >
                      {(['sunny', 'cloudy', 'rain'] as WeatherType[]).map((w) => (
                        <option key={w} value={w}>
                          Cuaca: {WEATHER_LABELS[w]}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1 text-[11px] text-slate-200">
                    <div className="font-bold text-white">
                      Track #{room.trackId} · {getTrackById(room.trackId).name}
                    </div>
                    <div className="text-slate-400">
                      {room.laps} Lap · {TIME_LABELS[room.timeOfDay]} ·{' '}
                      {WEATHER_LABELS[room.weather]}
                    </div>
                  </div>
                )}
              </div>

              {/* Lobby Chat */}
              <div className="flex min-h-[120px] flex-1 flex-col rounded-2xl border border-slate-800 bg-[#061229] p-3">
                <div className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  Obrolan Lobi
                </div>
                <div className="max-h-28 flex-1 space-y-1 overflow-y-auto pr-1 text-[11px]">
                  {room.chat.map((c) => (
                    <div key={c.id} className="leading-snug">
                      {c.playerId === 'system' ? (
                        <span className="italic text-cyan-300/90">{c.text}</span>
                      ) : (
                        <>
                          <span className="font-black text-amber-300">{c.playerName}: </span>
                          <span className="text-slate-200">{c.text}</span>
                        </>
                      )}
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>

                <div className="mt-1.5 flex flex-wrap gap-1">
                  {QUICK_CHATS.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => onSendChat(phrase)}
                      className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 hover:border-cyan-400 hover:text-white cursor-pointer"
                    >
                      {phrase}
                    </button>
                  ))}
                </div>

                <div className="mt-1.5 flex gap-1.5">
                  <input
                    type="text"
                    maxLength={80}
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSendChatSubmit();
                    }}
                    placeholder="Kirim pesan ke teman..."
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white outline-none focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={handleSendChatSubmit}
                    className="rounded-lg bg-slate-800 px-2.5 py-1 text-cyan-300 hover:bg-slate-700 cursor-pointer"
                    aria-label="Kirim pesan"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Start / Ready Primary Action */}
              {isHost ? (
                <button
                  type="button"
                  onClick={onStartRace}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-black tracking-wider text-slate-950 shadow-lg hover:bg-emerald-400 cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    MULAI BALAPAN ({room.players.length}/{room.maxPlayers} PEMAIN)
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onToggleReady(!localMember?.ready)}
                  className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-black tracking-wider shadow-lg cursor-pointer ${
                    localMember?.ready
                      ? 'border border-amber-400/70 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                      : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  }`}
                >
                  <Check className="h-4 w-4" />
                  <span>{localMember?.ready ? 'SIAP · MENUNGGU HOST' : 'KLIK SIAP BALAP!'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
