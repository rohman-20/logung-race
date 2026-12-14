import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_PLAYERS = 5;
const COUNTDOWN_MS = 3200;
const MAX_CHAT_HISTORY = 24;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const ALLOWED_TIMES = new Set(['morning', 'afternoon', 'sunset', 'night']);
const ALLOWED_WEATHERS = new Set(['sunny', 'cloudy', 'rain']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

type RoomStatus = 'lobby' | 'countdown' | 'racing' | 'finished';

interface BoatTelemetryPayload {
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

interface RoomPlayer {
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
  micOn: boolean;
  speakerOn: boolean;
  lastTelemetry: BoatTelemetryPayload | null;
}

interface RoomChatItem {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  timestamp: number;
}

interface GameRoom {
  code: string;
  name: string;
  isPublic: boolean;
  hostId: string;
  status: RoomStatus;
  trackId: number;
  laps: number;
  timeOfDay: string;
  weather: string;
  players: RoomPlayer[];
  chat: RoomChatItem[];
  countdownStartAt: number | null;
  raceStartAt: number | null;
  createdAt: number;
  updatedAt: number;
  finishSweepTimer: ReturnType<typeof setTimeout> | null;
}

interface ClientSession {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  isAlive: boolean;
  lastTelemetryAt: number;
  lastActionAt: number;
  actionBurstCount: number;
  actionWindowStart: number;
  lastVoiceStateAt: number;
  lastVoiceChunkAt: number;
  voiceSignalCount: number;
  voiceSignalWindowStart: number;
}

const rooms = new Map<string, GameRoom>();
const clients = new Map<string, ClientSession>();

function sanitizeString(input: unknown, maxLen: number, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeRoomCode(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function sanitizeBoatColor(input: unknown, fallback = '#38bdf8'): string {
  if (typeof input === 'string' && HEX_COLOR_RE.test(input.trim())) {
    return input.trim();
  }
  return fallback;
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function serializeRoom(room: GameRoom) {
  return {
    code: room.code,
    name: room.name,
    isPublic: room.isPublic,
    hostId: room.hostId,
    status: room.status,
    trackId: room.trackId,
    laps: room.laps,
    timeOfDay: room.timeOfDay,
    weather: room.weather,
    maxPlayers: MAX_PLAYERS,
    countdownStartAt: room.countdownStartAt,
    raceStartAt: room.raceStartAt,
    serverNow: Date.now(),
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      boatId: p.boatId,
      boatName: p.boatName,
      boatColor: p.boatColor,
      ready: p.ready,
      slotIndex: p.slotIndex,
      connected: p.connected,
      finished: p.finished,
      finishTimeMs: p.finishTimeMs,
      micOn: p.micOn,
      speakerOn: p.speakerOn,
    })),
    chat: room.chat,
  };
}

function getPublicRoomSummaries() {
  const list: Array<{
    code: string;
    name: string;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    trackId: number;
    laps: number;
    timeOfDay: string;
    weather: string;
    status: RoomStatus;
  }> = [];

  for (const room of rooms.values()) {
    if (!room.isPublic) continue;
    if (room.players.length === 0) continue;
    const host = room.players.find((p) => p.id === room.hostId) ?? room.players[0];
    list.push({
      code: room.code,
      name: room.name,
      hostName: host?.name ?? 'Host',
      playerCount: room.players.length,
      maxPlayers: MAX_PLAYERS,
      trackId: room.trackId,
      laps: room.laps,
      timeOfDay: room.timeOfDay,
      weather: room.weather,
      status: room.status,
    });
  }

  // Waiting lobby rooms with open slots first
  list.sort((a, b) => {
    const aOpen = a.status === 'lobby' && a.playerCount < MAX_PLAYERS ? 0 : 1;
    const bOpen = b.status === 'lobby' && b.playerCount < MAX_PLAYERS ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return b.playerCount - a.playerCount;
  });

  return list.slice(0, 30);
}

function broadcastToRoom(
  room: GameRoom,
  payload: Record<string, unknown>,
  excludeClientId?: string
): void {
  const serialized = JSON.stringify(payload);
  for (const player of room.players) {
    if (excludeClientId && player.id === excludeClientId) continue;
    const session = clients.get(player.id);
    if (session && session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(serialized);
    }
  }
}

function reassignSlots(room: GameRoom): void {
  room.players.forEach((p, idx) => {
    p.slotIndex = idx;
  });
}

function clearFinishSweep(room: GameRoom): void {
  if (room.finishSweepTimer) {
    clearTimeout(room.finishSweepTimer);
    room.finishSweepTimer = null;
  }
}

function removeClientFromRoom(client: ClientSession, reason?: string): void {
  if (!client.roomCode) return;
  const room = rooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;

  const idx = room.players.findIndex((p) => p.id === client.id);
  if (idx === -1) return;
  const [removed] = room.players.splice(idx, 1);
  room.updatedAt = Date.now();

  if (room.players.length === 0) {
    clearFinishSweep(room);
    rooms.delete(room.code);
    return;
  }

  if (room.status === 'lobby') {
    reassignSlots(room);
  }

  if (room.hostId === client.id) {
    room.hostId = room.players[0].id;
    room.players[0].ready = true;
  }

  room.chat.push({
    id: crypto.randomUUID(),
    playerId: 'system',
    playerName: 'Sistem',
    text: reason ? `${removed.name} ${reason}` : `${removed.name} keluar dari room.`,
    timestamp: Date.now(),
  });
  if (room.chat.length > MAX_CHAT_HISTORY) {
    room.chat = room.chat.slice(-MAX_CHAT_HISTORY);
  }

  broadcastToRoom(room, {
    type: 'room:state',
    room: serializeRoom(room),
  });
  broadcastToRoom(room, {
    type: 'race:player_left',
    playerId: client.id,
  });

  // If race was active and all remaining players already finished, finalize room
  if (room.status === 'racing' && room.players.every((p) => p.finished)) {
    clearFinishSweep(room);
    room.status = 'finished';
    broadcastToRoom(room, {
      type: 'room:state',
      room: serializeRoom(room),
    });
  }
}

function checkActionRateLimit(client: ClientSession): boolean {
  const now = Date.now();
  if (now - client.actionWindowStart > 4000) {
    client.actionWindowStart = now;
    client.actionBurstCount = 0;
  }
  client.actionBurstCount += 1;
  client.lastActionAt = now;
  return client.actionBurstCount <= 28;
}

function handleClientMessage(client: ClientSession, raw: string): void {
  let msg: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    msg = parsed as Record<string, unknown>;
  } catch {
    return;
  }

  const type = typeof msg.type === 'string' ? msg.type : '';
  if (!type) return;

  // High-frequency race telemetry (up to ~30 Hz)
  if (type === 'race:telemetry') {
    const now = Date.now();
    if (now - client.lastTelemetryAt < 28) return;
    client.lastTelemetryAt = now;

    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    if (!room || (room.status !== 'countdown' && room.status !== 'racing' && room.status !== 'finished')) {
      return;
    }

    const player = room.players.find((p) => p.id === client.id);
    if (!player) return;

    const telemetry: BoatTelemetryPayload = {
      x: clampFinite(msg.x, -2500, 2500, 0),
      z: clampFinite(msg.z, -2500, 2500, 0),
      yaw: clampFinite(msg.yaw, -100, 100, 0),
      vx: clampFinite(msg.vx, -120, 120, 0),
      vz: clampFinite(msg.vz, -120, 120, 0),
      speedForward: clampFinite(msg.speedForward, -40, 120, 0),
      steer: clampFinite(msg.steer, -1.2, 1.2, 0),
      pitch: clampFinite(msg.pitch, -1.5, 1.5, 0),
      roll: clampFinite(msg.roll, -4, 4, 0),
      isBoosting: Boolean(msg.isBoosting),
      isCapsized: Boolean(msg.isCapsized),
      lap: Math.round(clampFinite(msg.lap, 1, 99, 1)),
      totalProgress: clampFinite(msg.totalProgress, -5, 500, 0),
      finished: player.finished || Boolean(msg.finished),
      finishTimeMs: player.finishTimeMs,
    };

    player.lastTelemetry = telemetry;

    broadcastToRoom(
      room,
      {
        type: 'race:telemetry',
        playerId: client.id,
        serverNow: now,
        state: telemetry,
      },
      client.id
    );
    return;
  }

  // Real-time voice signaling (WebRTC offer / answer / ICE) scoped strictly to same room
  if (type === 'voice:signal') {
    const now = Date.now();
    if (now - client.voiceSignalWindowStart > 4000) {
      client.voiceSignalWindowStart = now;
      client.voiceSignalCount = 0;
    }
    client.voiceSignalCount += 1;
    if (client.voiceSignalCount > 180) return;

    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    if (!room) return;

    const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
    const signalType = typeof msg.signalType === 'string' ? msg.signalType : '';
    if (!targetId || targetId === client.id) return;
    if (signalType !== 'offer' && signalType !== 'answer' && signalType !== 'ice') return;

    const targetSession = clients.get(targetId);
    if (!targetSession || targetSession.roomCode !== room.code) return;

    sendJson(targetSession.ws, {
      type: 'voice:signal',
      fromId: client.id,
      signalType,
      payload: msg.payload ?? null,
    });
    return;
  }

  // Real-time voice state sync (mic ON/OFF, speaker ON/OFF, speaking indicator)
  if (type === 'voice:state') {
    const now = Date.now();
    if (now - client.lastVoiceStateAt < 75) return;
    client.lastVoiceStateAt = now;

    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    if (!room) return;
    const player = room.players.find((p) => p.id === client.id);
    if (!player) return;

    if (typeof msg.micOn === 'boolean') {
      player.micOn = msg.micOn;
    }
    if (typeof msg.speakerOn === 'boolean') {
      player.speakerOn = msg.speakerOn;
    }
    const speaking = Boolean(msg.speaking) && player.micOn;

    broadcastToRoom(
      room,
      {
        type: 'voice:state',
        playerId: client.id,
        micOn: player.micOn,
        speakerOn: player.speakerOn,
        speaking,
      },
      client.id
    );
    return;
  }

  // Fallback compact audio chunk relay for strict CGNAT networks when WebRTC ICE cannot connect
  if (type === 'voice:chunk') {
    const now = Date.now();
    if (now - client.lastVoiceChunkAt < 38) return;
    client.lastVoiceChunkAt = now;

    if (!client.roomCode) return;
    const room = rooms.get(client.roomCode);
    if (!room) return;
    const player = room.players.find((p) => p.id === client.id);
    if (!player) return;

    const data = typeof msg.data === 'string' ? msg.data : '';
    if (!data || data.length > 16000) return;
    const sampleRate = Math.round(clampFinite(msg.sampleRate, 8000, 48000, 12000));

    const payload = JSON.stringify({
      type: 'voice:chunk',
      fromId: client.id,
      sampleRate,
      data,
    });

    const requestedTargets = Array.isArray(msg.targetIds)
      ? msg.targetIds.filter((id): id is string => typeof id === 'string' && id !== client.id)
      : null;

    if (requestedTargets && requestedTargets.length > 0) {
      const targetSet = new Set(requestedTargets.slice(0, MAX_PLAYERS));
      for (const p of room.players) {
        if (!targetSet.has(p.id) || p.id === client.id) continue;
        if (!p.speakerOn) continue;
        const targetSession = clients.get(p.id);
        if (targetSession && targetSession.ws.readyState === WebSocket.OPEN) {
          targetSession.ws.send(payload);
        }
      }
    } else {
      for (const p of room.players) {
        if (p.id === client.id || !p.speakerOn) continue;
        const targetSession = clients.get(p.id);
        if (targetSession && targetSession.ws.readyState === WebSocket.OPEN) {
          targetSession.ws.send(payload);
        }
      }
    }
    return;
  }

  if (!checkActionRateLimit(client)) {
    sendJson(client.ws, {
      type: 'error',
      message: 'Terlalu banyak permintaan, tunggu sebentar.',
    });
    return;
  }

  switch (type) {
    case 'rooms:list': {
      sendJson(client.ws, {
        type: 'rooms:list',
        rooms: getPublicRoomSummaries(),
      });
      break;
    }

    case 'room:create': {
      if (client.roomCode) {
        removeClientFromRoom(client);
      }

      const playerName = sanitizeString(msg.playerName, 18, 'Pembalap');
      const roomName = sanitizeString(msg.roomName, 26, `Room ${playerName}`);
      const boatId = sanitizeString(msg.boatId, 32, 'dolphins');
      const boatName = sanitizeString(msg.boatName, 24, 'Dolphins');
      const boatColor = sanitizeBoatColor(msg.boatColor, '#38bdf8');
      const trackId = Math.round(clampFinite(msg.trackId, 1, 100, 1));
      const laps = Math.round(clampFinite(msg.laps, 1, 10, 3));
      const timeOfDay =
        typeof msg.timeOfDay === 'string' && ALLOWED_TIMES.has(msg.timeOfDay)
          ? msg.timeOfDay
          : 'afternoon';
      const weather =
        typeof msg.weather === 'string' && ALLOWED_WEATHERS.has(msg.weather)
          ? msg.weather
          : 'sunny';
      const isPublic = msg.isPublic !== false;

      const code = generateRoomCode();
      const now = Date.now();
      const hostPlayer: RoomPlayer = {
        id: client.id,
        name: playerName,
        boatId,
        boatName,
        boatColor,
        ready: true,
        slotIndex: 0,
        connected: true,
        finished: false,
        finishTimeMs: null,
        micOn: false,
        speakerOn: true,
        lastTelemetry: null,
      };

      const room: GameRoom = {
        code,
        name: roomName,
        isPublic,
        hostId: client.id,
        status: 'lobby',
        trackId,
        laps,
        timeOfDay,
        weather,
        players: [hostPlayer],
        chat: [
          {
            id: crypto.randomUUID(),
            playerId: 'system',
            playerName: 'Sistem',
            text: `Room ${code} dibuat. Undang hingga 5 teman!`,
            timestamp: now,
          },
        ],
        countdownStartAt: null,
        raceStartAt: null,
        createdAt: now,
        updatedAt: now,
        finishSweepTimer: null,
      };

      rooms.set(code, room);
      client.roomCode = code;

      sendJson(client.ws, {
        type: 'room:joined',
        playerId: client.id,
        room: serializeRoom(room),
      });
      break;
    }

    case 'room:join': {
      const code = sanitizeRoomCode(msg.code);
      if (code.length < 4) {
        sendJson(client.ws, {
          type: 'error',
          message: 'Kode room tidak valid.',
        });
        return;
      }

      const room = rooms.get(code);
      if (!room) {
        sendJson(client.ws, {
          type: 'error',
          message: `Room "${code}" tidak ditemukan. Cek kembali kodenya.`,
        });
        return;
      }

      // Already inside this room? Just resync
      if (room.players.some((p) => p.id === client.id)) {
        sendJson(client.ws, {
          type: 'room:joined',
          playerId: client.id,
          room: serializeRoom(room),
        });
        return;
      }

      if (room.status !== 'lobby') {
        sendJson(client.ws, {
          type: 'error',
          message: 'Balapan di room ini sedang berlangsung. Tunggu selesai atau pilih room lain.',
        });
        return;
      }

      if (room.players.length >= MAX_PLAYERS) {
        sendJson(client.ws, {
          type: 'error',
          message: `Room sudah penuh (maksimal ${MAX_PLAYERS} orang).`,
        });
        return;
      }

      if (client.roomCode && client.roomCode !== code) {
        removeClientFromRoom(client);
      }

      const playerName = sanitizeString(msg.playerName, 18, `Pembalap ${room.players.length + 1}`);
      const boatId = sanitizeString(msg.boatId, 32, 'dolphins');
      const boatName = sanitizeString(msg.boatName, 24, 'Dolphins');
      const boatColor = sanitizeBoatColor(msg.boatColor, '#38bdf8');

      const newPlayer: RoomPlayer = {
        id: client.id,
        name: playerName,
        boatId,
        boatName,
        boatColor,
        ready: false,
        slotIndex: room.players.length,
        connected: true,
        finished: false,
        finishTimeMs: null,
        micOn: false,
        speakerOn: true,
        lastTelemetry: null,
      };

      room.players.push(newPlayer);
      reassignSlots(room);
      room.updatedAt = Date.now();
      room.chat.push({
        id: crypto.randomUUID(),
        playerId: 'system',
        playerName: 'Sistem',
        text: `${newPlayer.name} bergabung ke room (${room.players.length}/${MAX_PLAYERS}).`,
        timestamp: Date.now(),
      });
      if (room.chat.length > MAX_CHAT_HISTORY) {
        room.chat = room.chat.slice(-MAX_CHAT_HISTORY);
      }

      client.roomCode = code;

      sendJson(client.ws, {
        type: 'room:joined',
        playerId: client.id,
        room: serializeRoom(room),
      });
      broadcastToRoom(
        room,
        {
          type: 'room:state',
          room: serializeRoom(room),
        },
        client.id
      );
      break;
    }

    case 'room:leave': {
      removeClientFromRoom(client);
      sendJson(client.ws, { type: 'room:left' });
      break;
    }

    case 'room:update_player': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room) return;
      const player = room.players.find((p) => p.id === client.id);
      if (!player) return;

      if (typeof msg.playerName === 'string') {
        player.name = sanitizeString(msg.playerName, 18, player.name);
      }
      if (typeof msg.boatId === 'string') {
        player.boatId = sanitizeString(msg.boatId, 32, player.boatId);
      }
      if (typeof msg.boatName === 'string') {
        player.boatName = sanitizeString(msg.boatName, 24, player.boatName);
      }
      if (typeof msg.boatColor === 'string') {
        player.boatColor = sanitizeBoatColor(msg.boatColor, player.boatColor);
      }
      if (typeof msg.ready === 'boolean' && room.status === 'lobby') {
        player.ready = player.id === room.hostId ? true : msg.ready;
      }

      room.updatedAt = Date.now();
      broadcastToRoom(room, {
        type: 'room:state',
        room: serializeRoom(room),
      });
      break;
    }

    case 'room:update_settings': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.id || room.status !== 'lobby') return;

      if (typeof msg.roomName === 'string') {
        room.name = sanitizeString(msg.roomName, 26, room.name);
      }
      if (typeof msg.isPublic === 'boolean') {
        room.isPublic = msg.isPublic;
      }
      if (typeof msg.trackId === 'number') {
        room.trackId = Math.round(clampFinite(msg.trackId, 1, 100, room.trackId));
      }
      if (typeof msg.laps === 'number') {
        room.laps = Math.round(clampFinite(msg.laps, 1, 10, room.laps));
      }
      if (typeof msg.timeOfDay === 'string' && ALLOWED_TIMES.has(msg.timeOfDay)) {
        room.timeOfDay = msg.timeOfDay;
      }
      if (typeof msg.weather === 'string' && ALLOWED_WEATHERS.has(msg.weather)) {
        room.weather = msg.weather;
      }

      room.updatedAt = Date.now();
      broadcastToRoom(room, {
        type: 'room:state',
        room: serializeRoom(room),
      });
      break;
    }

    case 'room:kick': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.id || room.status !== 'lobby') return;

      const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
      if (!targetId || targetId === client.id) return;
      const targetSession = clients.get(targetId);
      if (!targetSession || targetSession.roomCode !== room.code) return;

      removeClientFromRoom(targetSession, 'dikeluarkan oleh Host.');
      sendJson(targetSession.ws, {
        type: 'room:kicked',
        message: 'Kamu dikeluarkan dari room oleh Host.',
      });
      break;
    }

    case 'room:chat': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room) return;
      const player = room.players.find((p) => p.id === client.id);
      if (!player) return;

      const text = sanitizeString(msg.text, 80, '');
      if (!text) return;

      const entry: RoomChatItem = {
        id: crypto.randomUUID(),
        playerId: player.id,
        playerName: player.name,
        text,
        timestamp: Date.now(),
      };
      room.chat.push(entry);
      if (room.chat.length > MAX_CHAT_HISTORY) {
        room.chat = room.chat.slice(-MAX_CHAT_HISTORY);
      }

      broadcastToRoom(room, {
        type: 'room:chat',
        message: entry,
      });
      break;
    }

    case 'room:start': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.id || room.status !== 'lobby') return;

      const notReadyGuests = room.players.filter((p) => p.id !== room.hostId && !p.ready);
      if (notReadyGuests.length > 0) {
        sendJson(client.ws, {
          type: 'error',
          message: `Menunggu ${notReadyGuests.map((p) => p.name).join(', ')} menekan tombol SIAP.`,
        });
        return;
      }

      clearFinishSweep(room);
      reassignSlots(room);
      const now = Date.now();
      room.status = 'countdown';
      room.countdownStartAt = now;
      room.raceStartAt = now + COUNTDOWN_MS;
      room.updatedAt = now;
      room.players.forEach((p) => {
        p.finished = false;
        p.finishTimeMs = null;
        p.lastTelemetry = null;
      });

      broadcastToRoom(room, {
        type: 'race:start',
        countdownMs: COUNTDOWN_MS,
        serverNow: now,
        room: serializeRoom(room),
      });

      // Transition server room state from countdown -> racing once lights turn green
      const startedCode = room.code;
      const expectedRaceStartAt = room.raceStartAt;
      setTimeout(() => {
        const liveRoom = rooms.get(startedCode);
        if (
          liveRoom &&
          liveRoom.status === 'countdown' &&
          liveRoom.raceStartAt === expectedRaceStartAt
        ) {
          liveRoom.status = 'racing';
          liveRoom.updatedAt = Date.now();
        }
      }, COUNTDOWN_MS);
      break;
    }

    case 'race:finish': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || (room.status !== 'racing' && room.status !== 'countdown' && room.status !== 'finished')) {
        return;
      }
      const player = room.players.find((p) => p.id === client.id);
      if (!player || player.finished) return;

      const now = Date.now();
      const serverElapsed = room.raceStartAt ? Math.max(1000, now - room.raceStartAt) : 1000;
      const clientMs = clampFinite(msg.finishTimeMs, 1000, 3_600_000, serverElapsed);
      // Keep finish time tightly bounded around server authoritative race clock
      const authoritativeMs = Math.round(
        Math.abs(clientMs - serverElapsed) <= 4500 ? clientMs : serverElapsed
      );

      player.finished = true;
      player.finishTimeMs = authoritativeMs;
      if (player.lastTelemetry) {
        player.lastTelemetry.finished = true;
        player.lastTelemetry.finishTimeMs = authoritativeMs;
      }

      broadcastToRoom(room, {
        type: 'race:player_finished',
        playerId: player.id,
        finishTimeMs: authoritativeMs,
        room: serializeRoom(room),
      });

      const allFinished = room.players.every((p) => p.finished);
      if (allFinished) {
        clearFinishSweep(room);
        room.status = 'finished';
        broadcastToRoom(room, {
          type: 'room:state',
          room: serializeRoom(room),
        });
      } else if (!room.finishSweepTimer) {
        // Give remaining racers up to 30s after first finisher before closing standings
        const code = room.code;
        room.finishSweepTimer = setTimeout(() => {
          const liveRoom = rooms.get(code);
          if (!liveRoom || liveRoom.status !== 'racing') return;
          liveRoom.status = 'finished';
          liveRoom.finishSweepTimer = null;
          broadcastToRoom(liveRoom, {
            type: 'room:state',
            room: serializeRoom(liveRoom),
          });
        }, 30_000);
      }
      break;
    }

    case 'room:return_lobby': {
      if (!client.roomCode) return;
      const room = rooms.get(client.roomCode);
      if (!room || room.hostId !== client.id) return;

      clearFinishSweep(room);
      room.status = 'lobby';
      room.countdownStartAt = null;
      room.raceStartAt = null;
      room.updatedAt = Date.now();
      reassignSlots(room);
      room.players.forEach((p) => {
        p.finished = false;
        p.finishTimeMs = null;
        p.lastTelemetry = null;
        p.ready = p.id === room.hostId;
      });

      broadcastToRoom(room, {
        type: 'room:returned_lobby',
        room: serializeRoom(room),
      });
      break;
    }

    default:
      break;
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: rooms.size,
      players: clients.size,
      maxPlayersPerRoom: MAX_PLAYERS,
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({
      rooms: getPublicRoomSummaries(),
      maxPlayersPerRoom: MAX_PLAYERS,
    });
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer, path: '/@vite-hmr' },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 32768,
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url ?? '').split('?')[0];
    if (urlPath === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws) => {
    const id = crypto.randomUUID();
    const now = Date.now();
    const session: ClientSession = {
      id,
      ws,
      roomCode: null,
      isAlive: true,
      lastTelemetryAt: 0,
      lastActionAt: 0,
      actionBurstCount: 0,
      actionWindowStart: now,
      lastVoiceStateAt: 0,
      lastVoiceChunkAt: 0,
      voiceSignalCount: 0,
      voiceSignalWindowStart: now,
    };
    clients.set(id, session);

    sendJson(ws, {
      type: 'welcome',
      playerId: id,
      maxPlayers: MAX_PLAYERS,
      serverNow: Date.now(),
    });

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('message', (data) => {
      const text = typeof data === 'string' ? data : data.toString('utf8');
      handleClientMessage(session, text);
    });

    ws.on('close', () => {
      removeClientFromRoom(session);
      clients.delete(id);
    });

    ws.on('error', () => {
      removeClientFromRoom(session);
      clients.delete(id);
    });
  });

  // Periodic heartbeat to clear ghost sockets & free room slots
  const heartbeatInterval = setInterval(() => {
    for (const session of clients.values()) {
      if (!session.isAlive) {
        session.ws.terminate();
        removeClientFromRoom(session);
        clients.delete(session.id);
        continue;
      }
      session.isAlive = false;
      if (session.ws.readyState === WebSocket.OPEN) {
        session.ws.ping();
      }
    }
  }, 20_000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[LOGUNG RACE] Server listening on http://0.0.0.0:${PORT} (WS /ws, max ${MAX_PLAYERS} players/room)`);
  });
}

void startServer();
