import { TimeOfDay, WeatherType } from './gameStore';

export const ONLINE_MAX_PLAYERS = 5;

export type OnlineConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';
export type OnlineRoomStatus = 'lobby' | 'countdown' | 'racing' | 'finished';

export interface OnlineBoatTelemetry {
  x: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  speedForward: number;
  steer: number;
  pitch: number;
  roll: number;
  isBoosting: boolean;
  isCapsized: boolean;
  lap: number;
  totalProgress: number;
  finished: boolean;
  finishTimeMs: number | null;
}

export interface OnlinePlayerInfo {
  id: string;
  name: string;
  boatId: string;
  boatName: string;
  boatColor: string;
  ready: boolean;
  slotIndex: number;
  connected: boolean;
  finished: boolean;
  finishTimeMs: number | null;
  micOn?: boolean;
  speakerOn?: boolean;
}

export interface OnlineChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  timestamp: number;
}

export interface OnlineRoomState {
  code: string;
  name: string;
  isPublic: boolean;
  hostId: string;
  status: OnlineRoomStatus;
  trackId: number;
  laps: number;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  maxPlayers: number;
  countdownStartAt: number | null;
  raceStartAt: number | null;
  serverNow: number;
  players: OnlinePlayerInfo[];
  chat: OnlineChatMessage[];
}

export interface PublicRoomSummary {
  code: string;
  name: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  trackId: number;
  laps: number;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  status: OnlineRoomStatus;
}

export interface OnlineRaceStartEvent {
  countdownMs: number;
  serverNow: number;
  room: OnlineRoomState;
}

export interface OnlineClientCallbacks {
  onStatusChange?: (status: OnlineConnectionStatus) => void;
  onWelcome?: (playerId: string) => void;
  onPublicRooms?: (rooms: PublicRoomSummary[]) => void;
  onRoomUpdate?: (room: OnlineRoomState | null) => void;
  onChatMessage?: (message: OnlineChatMessage) => void;
  onRaceStart?: (evt: OnlineRaceStartEvent) => void;
  onRemoteTelemetry?: (playerId: string, state: OnlineBoatTelemetry) => void;
  onPlayerFinished?: (playerId: string, finishTimeMs: number, room: OnlineRoomState) => void;
  onPlayerLeft?: (playerId: string) => void;
  onReturnedLobby?: (room: OnlineRoomState) => void;
  onKicked?: (message: string) => void;
  onError?: (message: string) => void;
  onVoiceSignal?: (fromId: string, signalType: 'offer' | 'answer' | 'ice', payload: unknown) => void;
  onVoiceState?: (playerId: string, state: { micOn: boolean; speakerOn: boolean; speaking: boolean }) => void;
  onVoiceChunk?: (fromId: string, sampleRate: number, data: string) => void;
}

const CUSTOM_SERVER_STORAGE_KEY = 'logung_race_online_server_url_v1';

export function getSavedCustomServerUrl(): string {
  try {
    return window.localStorage.getItem(CUSTOM_SERVER_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveCustomServerUrl(url: string): void {
  try {
    const cleaned = url.trim();
    if (!cleaned) {
      window.localStorage.removeItem(CUSTOM_SERVER_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CUSTOM_SERVER_STORAGE_KEY, cleaned);
    }
  } catch {
    // ignore storage errors
  }
}

const DEFAULT_APK_SERVER_URL =
  'https://ais-pre-pbgwadjmiyj5j5cbzm3iqy-710753729238.asia-northeast1.run.app';

function isNativeCapacitorOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const loc = window.location;
  if (loc.protocol === 'capacitor:' || loc.protocol === 'ionic:' || loc.protocol === 'file:') {
    return true;
  }
  return loc.hostname === 'localhost' && loc.port === '';
}

export function resolveWebSocketUrl(customBaseUrl?: string): string {
  const override = (customBaseUrl ?? getSavedCustomServerUrl()).trim();
  const envUrl =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
          ?.VITE_MULTIPLAYER_SERVER_URL
      : undefined;

  const apkFallback = isNativeCapacitorOrigin() ? DEFAULT_APK_SERVER_URL : '';
  const chosenBase = override || (typeof envUrl === 'string' ? envUrl.trim() : '') || apkFallback;
  if (chosenBase) {
    try {
      const normalized = /^https?:\/\/|^wss?:\/\//i.test(chosenBase)
        ? chosenBase
        : `https://${chosenBase}`;
      const u = new URL(normalized);
      const wsProto = u.protocol === 'http:' || u.protocol === 'ws:' ? 'ws:' : 'wss:';
      return `${wsProto}//${u.host}/ws`;
    } catch {
      // fall through to window.location
    }
  }

  const loc = window.location;
  const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${loc.host}/ws`;
}

export function getInviteShareUrl(roomCode: string): string {
  const customBase = getSavedCustomServerUrl().trim();
  if (customBase && /^https?:\/\//i.test(customBase)) {
    const base = customBase.replace(/\/+$/, '');
    return `${base}/?room=${encodeURIComponent(roomCode)}`;
  }
  if (isNativeCapacitorOrigin()) {
    return `${DEFAULT_APK_SERVER_URL}/?room=${encodeURIComponent(roomCode)}`;
  }
  const loc = window.location;
  if (loc.protocol === 'http:' || loc.protocol === 'https:') {
    return `${loc.origin}/?room=${encodeURIComponent(roomCode)}`;
  }
  return roomCode;
}

export class OnlineMultiplayerClient {
  private ws: WebSocket | null = null;
  private status: OnlineConnectionStatus = 'disconnected';
  private playerId: string | null = null;
  private currentRoom: OnlineRoomState | null = null;
  private callbacks: OnlineClientCallbacks;
  private shouldReconnect = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private customServerUrl: string;
  private pendingQueue: Record<string, unknown>[] = [];

  constructor(callbacks: OnlineClientCallbacks) {
    this.callbacks = callbacks;
    this.customServerUrl = getSavedCustomServerUrl();
  }

  public updateCallbacks(callbacks: OnlineClientCallbacks): void {
    this.callbacks = callbacks;
  }

  public getPlayerId(): string | null {
    return this.playerId;
  }

  public getStatus(): OnlineConnectionStatus {
    return this.status;
  }

  public getRoom(): OnlineRoomState | null {
    return this.currentRoom;
  }

  public setCustomServerUrl(url: string): void {
    this.customServerUrl = url.trim();
    saveCustomServerUrl(this.customServerUrl);
    if (this.shouldReconnect || this.ws) {
      this.disconnect();
      this.connect();
    }
  }

  private setStatus(next: OnlineConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.callbacks.onStatusChange?.(next);
  }

  public connect(): void {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    this.shouldReconnect = true;
    this.clearReconnectTimer();
    this.setStatus(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    const url = resolveWebSocketUrl(this.customServerUrl);
    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.callbacks.onError?.('Alamat server online tidak valid.');
      this.setStatus('disconnected');
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket) return;
      this.reconnectAttempts = 0;
      this.setStatus('connected');
      while (this.pendingQueue.length > 0 && socket.readyState === WebSocket.OPEN) {
        const next = this.pendingQueue.shift();
        if (next) socket.send(JSON.stringify(next));
      }
      this.requestPublicRooms();
    };

    socket.onmessage = (event) => {
      if (this.ws !== socket) return;
      if (typeof event.data !== 'string') return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(event.data) as Record<string, unknown>;
      } catch {
        return;
      }
      this.handleServerMessage(msg);
    };

    socket.onclose = () => {
      if (this.ws !== socket) return;
      this.ws = null;
      if (this.shouldReconnect) {
        this.scheduleReconnect();
      } else {
        this.setStatus('disconnected');
      }
    };

    socket.onerror = () => {
      // onclose handles reconnect cleanly
    };
  }

  public disconnect(): void {
    this.shouldReconnect = false;
    this.clearReconnectTimer();
    this.pendingQueue = [];
    this.currentRoom = null;
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      try {
        sock.close();
      } catch {
        // ignore close errors
      }
    }
    this.setStatus('disconnected');
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    this.reconnectAttempts += 1;
    const delayMs = Math.min(8000, 900 * Math.pow(1.45, Math.min(this.reconnectAttempts, 6)));
    this.setStatus('reconnecting');
    this.reconnectTimer = setTimeout(() => {
      if (this.shouldReconnect) {
        this.connect();
      }
    }, delayMs);
  }

  private send(payload: Record<string, unknown>, queueIfOffline = true): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return;
    }
    if (queueIfOffline) {
      this.pendingQueue.push(payload);
      if (this.pendingQueue.length > 10) this.pendingQueue.shift();
      this.connect();
    }
  }

  private handleServerMessage(msg: Record<string, unknown>): void {
    const type = typeof msg.type === 'string' ? msg.type : '';
    switch (type) {
      case 'welcome': {
        if (typeof msg.playerId === 'string') {
          this.playerId = msg.playerId;
          this.callbacks.onWelcome?.(msg.playerId);
        }
        break;
      }

      case 'rooms:list': {
        const list = Array.isArray(msg.rooms) ? (msg.rooms as PublicRoomSummary[]) : [];
        this.callbacks.onPublicRooms?.(list);
        break;
      }

      case 'room:joined': {
        if (typeof msg.playerId === 'string') {
          this.playerId = msg.playerId;
          this.callbacks.onWelcome?.(msg.playerId);
        }
        if (msg.room && typeof msg.room === 'object') {
          this.currentRoom = msg.room as OnlineRoomState;
          this.callbacks.onRoomUpdate?.(this.currentRoom);
        }
        break;
      }

      case 'room:state': {
        if (msg.room && typeof msg.room === 'object') {
          this.currentRoom = msg.room as OnlineRoomState;
          this.callbacks.onRoomUpdate?.(this.currentRoom);
        }
        break;
      }

      case 'room:left': {
        this.currentRoom = null;
        this.callbacks.onRoomUpdate?.(null);
        break;
      }

      case 'room:kicked': {
        this.currentRoom = null;
        this.callbacks.onRoomUpdate?.(null);
        this.callbacks.onKicked?.(
          typeof msg.message === 'string' ? msg.message : 'Kamu dikeluarkan dari room.'
        );
        break;
      }

      case 'room:chat': {
        if (msg.message && typeof msg.message === 'object') {
          const entry = msg.message as OnlineChatMessage;
          if (this.currentRoom) {
            this.currentRoom = {
              ...this.currentRoom,
              chat: [...this.currentRoom.chat, entry].slice(-24),
            };
            this.callbacks.onRoomUpdate?.(this.currentRoom);
          }
          this.callbacks.onChatMessage?.(entry);
        }
        break;
      }

      case 'race:start': {
        if (msg.room && typeof msg.room === 'object') {
          const room = msg.room as OnlineRoomState;
          this.currentRoom = room;
          this.callbacks.onRoomUpdate?.(room);
          this.callbacks.onRaceStart?.({
            countdownMs: typeof msg.countdownMs === 'number' ? msg.countdownMs : 3200,
            serverNow: typeof msg.serverNow === 'number' ? msg.serverNow : Date.now(),
            room,
          });
        }
        break;
      }

      case 'race:telemetry': {
        if (typeof msg.playerId === 'string' && msg.state && typeof msg.state === 'object') {
          this.callbacks.onRemoteTelemetry?.(msg.playerId, msg.state as OnlineBoatTelemetry);
        }
        break;
      }

      case 'race:player_finished': {
        if (
          typeof msg.playerId === 'string' &&
          typeof msg.finishTimeMs === 'number' &&
          msg.room &&
          typeof msg.room === 'object'
        ) {
          const room = msg.room as OnlineRoomState;
          this.currentRoom = room;
          this.callbacks.onRoomUpdate?.(room);
          this.callbacks.onPlayerFinished?.(msg.playerId, msg.finishTimeMs, room);
        }
        break;
      }

      case 'race:player_left': {
        if (typeof msg.playerId === 'string') {
          this.callbacks.onPlayerLeft?.(msg.playerId);
        }
        break;
      }

      case 'room:returned_lobby': {
        if (msg.room && typeof msg.room === 'object') {
          const room = msg.room as OnlineRoomState;
          this.currentRoom = room;
          this.callbacks.onRoomUpdate?.(room);
          this.callbacks.onReturnedLobby?.(room);
        }
        break;
      }

      case 'voice:signal': {
        if (
          typeof msg.fromId === 'string' &&
          (msg.signalType === 'offer' || msg.signalType === 'answer' || msg.signalType === 'ice')
        ) {
          this.callbacks.onVoiceSignal?.(msg.fromId, msg.signalType, msg.payload);
        }
        break;
      }

      case 'voice:state': {
        if (typeof msg.playerId === 'string') {
          this.callbacks.onVoiceState?.(msg.playerId, {
            micOn: Boolean(msg.micOn),
            speakerOn: msg.speakerOn !== false,
            speaking: Boolean(msg.speaking),
          });
        }
        break;
      }

      case 'voice:chunk': {
        if (
          typeof msg.fromId === 'string' &&
          typeof msg.data === 'string' &&
          typeof msg.sampleRate === 'number'
        ) {
          this.callbacks.onVoiceChunk?.(msg.fromId, msg.sampleRate, msg.data);
        }
        break;
      }

      case 'error': {
        if (typeof msg.message === 'string') {
          this.callbacks.onError?.(msg.message);
        }
        break;
      }

      default:
        break;
    }
  }

  public requestPublicRooms(): void {
    this.send({ type: 'rooms:list' }, false);
  }

  public createRoom(opts: {
    playerName: string;
    roomName: string;
    isPublic: boolean;
    boatId: string;
    boatName: string;
    boatColor: string;
    trackId: number;
    laps: number;
    timeOfDay: TimeOfDay;
    weather: WeatherType;
  }): void {
    this.send({
      type: 'room:create',
      ...opts,
    });
  }

  public joinRoom(opts: {
    code: string;
    playerName: string;
    boatId: string;
    boatName: string;
    boatColor: string;
  }): void {
    this.send({
      type: 'room:join',
      ...opts,
    });
  }

  public leaveRoom(): void {
    this.currentRoom = null;
    this.send({ type: 'room:leave' }, false);
    this.callbacks.onRoomUpdate?.(null);
  }

  public updatePlayer(patch: {
    playerName?: string;
    boatId?: string;
    boatName?: string;
    boatColor?: string;
    ready?: boolean;
  }): void {
    this.send({ type: 'room:update_player', ...patch }, false);
  }

  public updateRoomSettings(patch: {
    roomName?: string;
    isPublic?: boolean;
    trackId?: number;
    laps?: number;
    timeOfDay?: TimeOfDay;
    weather?: WeatherType;
  }): void {
    this.send({ type: 'room:update_settings', ...patch }, false);
  }

  public kickPlayer(targetId: string): void {
    this.send({ type: 'room:kick', targetId }, false);
  }

  public sendChat(text: string): void {
    this.send({ type: 'room:chat', text }, false);
  }

  public startRace(): void {
    this.send({ type: 'room:start' }, false);
  }

  public returnToLobby(): void {
    this.send({ type: 'room:return_lobby' }, false);
  }

  public sendTelemetry(state: OnlineBoatTelemetry): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'race:telemetry',
        ...state,
      })
    );
  }

  public sendRaceFinish(finishTimeMs: number): void {
    this.send({ type: 'race:finish', finishTimeMs }, false);
  }

  public sendVoiceSignal(
    targetId: string,
    signalType: 'offer' | 'answer' | 'ice',
    payload: unknown
  ): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'voice:signal',
        targetId,
        signalType,
        payload,
      })
    );
  }

  public sendVoiceState(micOn: boolean, speakerOn: boolean, speaking: boolean): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'voice:state',
        micOn,
        speakerOn,
        speaking,
      })
    );
  }

  public sendVoiceChunk(targetIds: string[], sampleRate: number, data: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'voice:chunk',
        targetIds,
        sampleRate,
        data,
      })
    );
  }
}
