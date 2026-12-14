import { OnlinePlayerInfo } from './multiplayerClient';

export type VoiceSignalType = 'offer' | 'answer' | 'ice';

export interface PeerVoiceStatus {
  micOn: boolean;
  speakerOn: boolean;
  speaking: boolean;
  connected: boolean;
  mode: 'webrtc' | 'relay' | 'connecting';
}

export interface VoiceChatSnapshot {
  micOn: boolean;
  speakerOn: boolean;
  micBusy: boolean;
  isLocalSpeaking: boolean;
  peerVoice: Record<string, PeerVoiceStatus>;
  error: string | null;
}

export interface VoiceTransport {
  sendSignal: (targetId: string, signalType: VoiceSignalType, payload: unknown) => void;
  sendState: (micOn: boolean, speakerOn: boolean, speaking: boolean) => void;
  sendChunk: (targetIds: string[], sampleRate: number, data: string) => void;
}

interface PeerEntry {
  peerId: string;
  pc: RTCPeerConnection | null;
  audioSender: RTCRtpSender | null;
  audioEl: HTMLAudioElement | null;
  pendingIce: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  rtcConnected: boolean;
  rtcFailed: boolean;
  createdAt: number;
  micOn: boolean;
  speakerOn: boolean;
  speaking: boolean;
  speakingTimeout: ReturnType<typeof setTimeout> | null;
  nextPlayTime: number;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
};

const RELAY_SAMPLE_RATE = 12000;
const RELAY_FRAME_SAMPLES = 1024; // ~85ms at 12kHz
const RELAY_GRACE_MS = 3500;

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.length;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array | null {
  try {
    const binary = atob(b64);
    const len = binary.length;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export class VoiceChatManager {
  private transport: VoiceTransport;
  private onChange: (snapshot: VoiceChatSnapshot) => void;

  private localId: string | null = null;
  private micOn = false;
  private speakerOn = true;
  private micBusy = false;
  private isLocalSpeaking = false;
  private error: string | null = null;

  private localStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private speakerGain: GainNode | null = null;

  private micSourceNode: MediaStreamAudioSourceNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private micProcessor: ScriptProcessorNode | null = null;
  private micMuteSink: GainNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;
  private speakingPollTimer: ReturnType<typeof setInterval> | null = null;

  private relayBuffer: number[] = [];
  private lastVoiceActivityAt = 0;
  private lastStateBroadcastAt = 0;

  private peers = new Map<string, PeerEntry>();
  private disposed = false;

  constructor(transport: VoiceTransport, onChange: (snapshot: VoiceChatSnapshot) => void) {
    this.transport = transport;
    this.onChange = onChange;
  }

  public getSnapshot(): VoiceChatSnapshot {
    const peerVoice: Record<string, PeerVoiceStatus> = {};
    for (const [id, peer] of this.peers.entries()) {
      const relayActive =
        !peer.rtcConnected &&
        (peer.rtcFailed || Date.now() - peer.createdAt >= RELAY_GRACE_MS);
      peerVoice[id] = {
        micOn: peer.micOn,
        speakerOn: peer.speakerOn,
        speaking: peer.speaking && peer.micOn,
        connected: peer.rtcConnected || relayActive,
        mode: peer.rtcConnected ? 'webrtc' : relayActive ? 'relay' : 'connecting',
      };
    }
    return {
      micOn: this.micOn,
      speakerOn: this.speakerOn,
      micBusy: this.micBusy,
      isLocalSpeaking: this.isLocalSpeaking && this.micOn,
      peerVoice,
      error: this.error,
    };
  }

  private emit(): void {
    if (this.disposed) return;
    this.onChange(this.getSnapshot());
  }

  public clearError(): void {
    if (this.error !== null) {
      this.error = null;
      this.emit();
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return null;

    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      try {
        this.audioCtx = new AudioCtxCtor();
        this.speakerGain = this.audioCtx.createGain();
        this.speakerGain.gain.value = this.speakerOn ? 1 : 0;
        this.speakerGain.connect(this.audioCtx.destination);
      } catch {
        return null;
      }
    }
    return this.audioCtx;
  }

  public unlockAudio(): void {
    const ctx = this.ensureAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (this.speakerOn) {
      for (const peer of this.peers.values()) {
        if (peer.audioEl && peer.audioEl.paused) {
          peer.audioEl.play().catch(() => {});
        }
      }
    }
  }

  public async toggleMic(): Promise<void> {
    if (this.micBusy) return;
    await this.setMicEnabled(!this.micOn);
  }

  public async setMicEnabled(enabled: boolean): Promise<void> {
    if (this.disposed || this.micBusy) return;
    this.unlockAudio();

    if (!enabled) {
      this.stopLocalMicrophone();
      this.micOn = false;
      this.isLocalSpeaking = false;
      this.error = null;
      this.syncLocalTrackToAllPeers(null);
      this.broadcastLocalVoiceState(true);
      this.emit();
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      this.error = 'Mikrofon tidak didukung di browser ini (butuh koneksi HTTPS).';
      this.emit();
      return;
    }

    this.micBusy = true;
    this.error = null;
    this.emit();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });

      if (this.disposed) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      this.localStream = stream;
      this.micOn = true;
      this.micBusy = false;

      const audioTrack = stream.getAudioTracks()[0] ?? null;
      if (audioTrack) {
        audioTrack.enabled = true;
        audioTrack.onended = () => {
          if (this.micOn) {
            this.stopLocalMicrophone();
            this.micOn = false;
            this.isLocalSpeaking = false;
            this.syncLocalTrackToAllPeers(null);
            this.broadcastLocalVoiceState(true);
            this.emit();
          }
        };
      }

      this.syncLocalTrackToAllPeers(audioTrack);
      this.startLocalAudioProcessing(stream);
      this.broadcastLocalVoiceState(true);
      this.emit();
    } catch (err) {
      this.micBusy = false;
      this.micOn = false;
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        this.error = 'Izin mikrofon ditolak. Aktifkan izin mik di browser/HP lalu coba lagi.';
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        this.error = 'Mikrofon tidak terdeteksi di perangkat ini.';
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        this.error = 'Mikrofon sedang dipakai aplikasi lain.';
      } else {
        this.error = 'Gagal menyalakan mikrofon. Pastikan izin audio aktif.';
      }
      this.emit();
    }
  }

  public toggleSpeaker(): void {
    this.setSpeakerEnabled(!this.speakerOn);
  }

  public setSpeakerEnabled(enabled: boolean): void {
    this.speakerOn = enabled;
    this.unlockAudio();

    if (this.speakerGain && this.audioCtx) {
      this.speakerGain.gain.setTargetAtTime(enabled ? 1 : 0, this.audioCtx.currentTime, 0.015);
    }

    for (const peer of this.peers.values()) {
      if (peer.audioEl) {
        peer.audioEl.muted = !enabled;
        peer.audioEl.volume = enabled ? 1 : 0;
        if (enabled && peer.audioEl.paused) {
          peer.audioEl.play().catch(() => {});
        }
      }
    }

    this.broadcastLocalVoiceState(true);
    this.emit();
  }

  private syncLocalTrackToAllPeers(track: MediaStreamTrack | null): void {
    for (const peer of this.peers.values()) {
      if (peer.audioSender) {
        peer.audioSender.replaceTrack(track).catch(() => {});
      }
    }
  }

  private startLocalAudioProcessing(stream: MediaStream): void {
    this.stopLocalAudioProcessing();
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    try {
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.45;
      source.connect(analyser);

      this.micSourceNode = source;
      this.micAnalyser = analyser;
      this.analyserData = new Uint8Array(analyser.fftSize);

      // Compact fallback PCM capture (only transmits to peers without active WebRTC connection)
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      const muteSink = ctx.createGain();
      muteSink.gain.value = 0;

      const inputRate = ctx.sampleRate || 48000;
      const ratio = Math.max(1, inputRate / RELAY_SAMPLE_RATE);

      processor.onaudioprocess = (ev) => {
        if (!this.micOn || this.disposed) return;

        const relayTargets = this.getRelayTargetPeerIds();
        if (relayTargets.length === 0) {
          this.relayBuffer.length = 0;
          return;
        }

        const input = ev.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < input.length; i += 4) {
          const s = input[i];
          sumSq += s * s;
        }
        const rms = Math.sqrt(sumSq / Math.max(1, input.length / 4));
        const now = Date.now();
        if (rms > 0.011) {
          this.lastVoiceActivityAt = now;
        }
        // Only send chunks while speaking (+360ms tail so word endings are smooth)
        if (now - this.lastVoiceActivityAt > 360) {
          this.relayBuffer.length = 0;
          return;
        }

        for (let pos = 0; pos < input.length; pos += ratio) {
          const idx = Math.floor(pos);
          const sample = Math.max(-1, Math.min(1, input[idx]));
          this.relayBuffer.push(Math.round(sample * 127));
        }

        while (this.relayBuffer.length >= RELAY_FRAME_SAMPLES) {
          const frame = this.relayBuffer.splice(0, RELAY_FRAME_SAMPLES);
          const bytes = new Uint8Array(frame.length);
          for (let i = 0; i < frame.length; i++) {
            bytes[i] = frame[i] & 0xff;
          }
          const b64 = uint8ToBase64(bytes);
          this.transport.sendChunk(relayTargets, RELAY_SAMPLE_RATE, b64);
        }
      };

      source.connect(processor);
      processor.connect(muteSink);
      muteSink.connect(ctx.destination);

      this.micProcessor = processor;
      this.micMuteSink = muteSink;

      this.speakingPollTimer = setInterval(() => {
        if (!this.micOn || !this.micAnalyser || !this.analyserData) return;
        this.micAnalyser.getByteTimeDomainData(this.analyserData);
        let sumSq = 0;
        for (let i = 0; i < this.analyserData.length; i++) {
          const norm = (this.analyserData[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / this.analyserData.length);
        const now = Date.now();
        if (rms > 0.016) {
          this.lastVoiceActivityAt = now;
        }
        const speakingNow = now - this.lastVoiceActivityAt < 320;
        if (speakingNow !== this.isLocalSpeaking) {
          this.isLocalSpeaking = speakingNow;
          this.broadcastLocalVoiceState(true);
          this.emit();
        }
      }, 110);
    } catch {
      // Web Audio processing failed; WebRTC track still works directly
    }
  }

  private stopLocalAudioProcessing(): void {
    if (this.speakingPollTimer) {
      clearInterval(this.speakingPollTimer);
      this.speakingPollTimer = null;
    }
    if (this.micProcessor) {
      this.micProcessor.onaudioprocess = null;
      try {
        this.micProcessor.disconnect();
      } catch {
        // ignore
      }
      this.micProcessor = null;
    }
    if (this.micMuteSink) {
      try {
        this.micMuteSink.disconnect();
      } catch {
        // ignore
      }
      this.micMuteSink = null;
    }
    if (this.micAnalyser) {
      try {
        this.micAnalyser.disconnect();
      } catch {
        // ignore
      }
      this.micAnalyser = null;
    }
    if (this.micSourceNode) {
      try {
        this.micSourceNode.disconnect();
      } catch {
        // ignore
      }
      this.micSourceNode = null;
    }
    this.analyserData = null;
    this.relayBuffer.length = 0;
  }

  private stopLocalMicrophone(): void {
    this.stopLocalAudioProcessing();
    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => {
        track.onended = null;
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      this.localStream = null;
    }
  }

  private getRelayTargetPeerIds(): string[] {
    const now = Date.now();
    const targets: string[] = [];
    for (const [peerId, peer] of this.peers.entries()) {
      if (peer.rtcConnected) continue;
      if (!peer.speakerOn) continue;
      if (peer.rtcFailed || !peer.pc || now - peer.createdAt >= RELAY_GRACE_MS) {
        targets.push(peerId);
      }
    }
    return targets;
  }

  private broadcastLocalVoiceState(force = false): void {
    if (!this.localId) return;
    const now = Date.now();
    if (!force && now - this.lastStateBroadcastAt < 100) return;
    this.lastStateBroadcastAt = now;
    this.transport.sendState(this.micOn, this.speakerOn, this.isLocalSpeaking && this.micOn);
  }

  public syncPeers(localId: string | null, players: OnlinePlayerInfo[]): void {
    if (this.disposed) return;

    if (!localId) {
      this.leaveRoom();
      return;
    }

    const joinedNewSession = this.localId !== localId;
    this.localId = localId;

    const remotePlayers = players.filter((p) => p.id !== localId);
    const activeIds = new Set(remotePlayers.map((p) => p.id));

    // Remove peers that left the room
    let changed = false;
    for (const peerId of Array.from(this.peers.keys())) {
      if (!activeIds.has(peerId)) {
        this.closePeer(peerId);
        changed = true;
      }
    }

    // Add newly arrived peers & sync initial mic/speaker flags from room snapshot
    let addedNewPeer = false;
    for (const p of remotePlayers) {
      const existing = this.peers.get(p.id);
      if (existing) {
        if (typeof p.micOn === 'boolean' && existing.micOn !== p.micOn) {
          existing.micOn = p.micOn;
          if (!p.micOn) existing.speaking = false;
          changed = true;
        }
        if (typeof p.speakerOn === 'boolean' && existing.speakerOn !== p.speakerOn) {
          existing.speakerOn = p.speakerOn;
          changed = true;
        }
      } else {
        this.createPeer(p.id, Boolean(p.micOn), p.speakerOn !== false);
        addedNewPeer = true;
        changed = true;
      }
    }

    if (joinedNewSession || addedNewPeer) {
      this.broadcastLocalVoiceState(true);
    }

    if (changed) {
      this.emit();
    }
  }

  private createPeer(peerId: string, initialMicOn: boolean, initialSpeakerOn: boolean): PeerEntry {
    const entry: PeerEntry = {
      peerId,
      pc: null,
      audioSender: null,
      audioEl: null,
      pendingIce: [],
      remoteDescSet: false,
      rtcConnected: false,
      rtcFailed: false,
      createdAt: Date.now(),
      micOn: initialMicOn,
      speakerOn: initialSpeakerOn,
      speaking: false,
      speakingTimeout: null,
      nextPlayTime: 0,
    };
    this.peers.set(peerId, entry);

    if (typeof RTCPeerConnection === 'undefined') {
      entry.rtcFailed = true;
      return entry;
    }

    let pc: RTCPeerConnection;
    try {
      pc = new RTCPeerConnection(RTC_CONFIG);
    } catch {
      entry.rtcFailed = true;
      return entry;
    }
    entry.pc = pc;

    const isInitiator = this.localId !== null && this.localId < peerId;
    const localTrack = this.localStream?.getAudioTracks()[0] ?? null;

    if (isInitiator) {
      const transceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });
      entry.audioSender = transceiver.sender;
      if (localTrack) {
        transceiver.sender.replaceTrack(localTrack).catch(() => {});
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.transport.sendSignal(peerId, 'ice', event.candidate.toJSON());
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      this.attachRemoteAudioStream(entry, stream);
    };

    const handleConnectionStateChange = () => {
      const connState = pc.connectionState;
      const iceState = pc.iceConnectionState;
      const isConnected =
        connState === 'connected' || iceState === 'connected' || iceState === 'completed';
      const isFailed =
        connState === 'failed' || iceState === 'failed' || iceState === 'disconnected';

      if (entry.rtcConnected !== isConnected || (isFailed && !entry.rtcFailed)) {
        entry.rtcConnected = isConnected;
        if (isFailed) {
          entry.rtcFailed = true;
        }
        this.emit();
      }
    };

    pc.onconnectionstatechange = handleConnectionStateChange;
    pc.oniceconnectionstatechange = handleConnectionStateChange;

    if (isInitiator) {
      pc.createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => {
          if (pc.localDescription) {
            this.transport.sendSignal(peerId, 'offer', pc.localDescription.toJSON());
          }
        })
        .catch(() => {
          entry.rtcFailed = true;
          this.emit();
        });
    }

    return entry;
  }

  private attachRemoteAudioStream(entry: PeerEntry, stream: MediaStream): void {
    if (typeof document === 'undefined') return;
    if (!entry.audioEl) {
      const el = document.createElement('audio');
      el.autoplay = true;
      el.setAttribute('playsinline', 'true');
      el.muted = !this.speakerOn;
      el.volume = this.speakerOn ? 1 : 0;
      el.style.display = 'none';
      document.body.appendChild(el);
      entry.audioEl = el;
    }
    entry.audioEl.srcObject = stream;
    entry.audioEl.muted = !this.speakerOn;
    entry.audioEl.volume = this.speakerOn ? 1 : 0;
    if (this.speakerOn) {
      entry.audioEl.play().catch(() => {});
    }
  }

  public async handleSignal(
    fromId: string,
    signalType: VoiceSignalType,
    payload: unknown
  ): Promise<void> {
    if (this.disposed || !this.localId || fromId === this.localId) return;

    let entry = this.peers.get(fromId);
    if (!entry) {
      entry = this.createPeer(fromId, false, true);
    }
    const pc = entry.pc;
    if (!pc) return;

    try {
      if (signalType === 'offer' && payload && typeof payload === 'object') {
        const desc = payload as RTCSessionDescriptionInit;
        await pc.setRemoteDescription(new RTCSessionDescription(desc));
        entry.remoteDescSet = true;

        // Ensure sendrecv transceiver so responder can also send mic without renegotiation
        let audioTransceiver = pc
          .getTransceivers()
          .find((t) => t.receiver.track?.kind === 'audio' || t.sender.track?.kind === 'audio');
        if (!audioTransceiver) {
          audioTransceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });
        } else {
          try {
            audioTransceiver.direction = 'sendrecv';
          } catch {
            // ignore
          }
        }
        entry.audioSender = audioTransceiver.sender;

        const localTrack = this.localStream?.getAudioTracks()[0] ?? null;
        if (localTrack) {
          await audioTransceiver.sender.replaceTrack(localTrack);
        }

        await this.flushPendingIce(entry);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (pc.localDescription) {
          this.transport.sendSignal(fromId, 'answer', pc.localDescription.toJSON());
        }
      } else if (signalType === 'answer' && payload && typeof payload === 'object') {
        if (pc.signalingState === 'have-local-offer') {
          const desc = payload as RTCSessionDescriptionInit;
          await pc.setRemoteDescription(new RTCSessionDescription(desc));
          entry.remoteDescSet = true;
          await this.flushPendingIce(entry);
        }
      } else if (signalType === 'ice' && payload && typeof payload === 'object') {
        const candidateInit = payload as RTCIceCandidateInit;
        if (entry.remoteDescSet) {
          await pc.addIceCandidate(new RTCIceCandidate(candidateInit));
        } else {
          entry.pendingIce.push(candidateInit);
        }
      }
    } catch {
      entry.rtcFailed = true;
      this.emit();
    }
  }

  private async flushPendingIce(entry: PeerEntry): Promise<void> {
    if (!entry.pc || entry.pendingIce.length === 0) return;
    const queued = entry.pendingIce.splice(0, entry.pendingIce.length);
    for (const candidate of queued) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }

  public handlePeerVoiceState(
    playerId: string,
    state: { micOn: boolean; speakerOn: boolean; speaking: boolean }
  ): void {
    if (this.disposed || playerId === this.localId) return;
    let entry = this.peers.get(playerId);
    if (!entry) {
      entry = this.createPeer(playerId, state.micOn, state.speakerOn);
    }
    entry.micOn = state.micOn;
    entry.speakerOn = state.speakerOn;
    entry.speaking = state.speaking && state.micOn;
    if (entry.speakingTimeout) {
      clearTimeout(entry.speakingTimeout);
      entry.speakingTimeout = null;
    }
    if (entry.speaking) {
      entry.speakingTimeout = setTimeout(() => {
        entry.speaking = false;
        entry.speakingTimeout = null;
        this.emit();
      }, 2400);
    }
    this.emit();
  }

  public handleVoiceChunk(fromId: string, sampleRate: number, base64Data: string): void {
    if (this.disposed || !this.speakerOn || fromId === this.localId) return;
    const entry = this.peers.get(fromId);
    if (!entry) return;
    // If direct WebRTC audio is already active, skip fallback chunk to avoid double audio
    if (entry.rtcConnected) return;

    const bytes = base64ToUint8(base64Data);
    if (!bytes || bytes.length === 0) return;

    const ctx = this.ensureAudioContext();
    if (!ctx || !this.speakerGain) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    try {
      const safeRate = Math.max(8000, Math.min(48000, sampleRate || RELAY_SAMPLE_RATE));
      const buffer = ctx.createBuffer(1, bytes.length, safeRate);
      const channel = buffer.getChannelData(0);
      for (let i = 0; i < bytes.length; i++) {
        const signed = bytes[i] > 127 ? bytes[i] - 256 : bytes[i];
        channel[i] = signed / 127;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.speakerGain);

      const now = ctx.currentTime;
      if (entry.nextPlayTime < now + 0.015 || entry.nextPlayTime > now + 0.45) {
        entry.nextPlayTime = now + 0.04;
      }
      source.start(entry.nextPlayTime);
      entry.nextPlayTime += buffer.duration;

      if (!entry.speaking || !entry.micOn) {
        entry.micOn = true;
        entry.speaking = true;
        this.emit();
      }
      if (entry.speakingTimeout) {
        clearTimeout(entry.speakingTimeout);
      }
      entry.speakingTimeout = setTimeout(() => {
        entry.speaking = false;
        entry.speakingTimeout = null;
        this.emit();
      }, 450);
    } catch {
      // ignore corrupted chunk
    }
  }

  private closePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.peers.delete(peerId);

    if (entry.speakingTimeout) {
      clearTimeout(entry.speakingTimeout);
      entry.speakingTimeout = null;
    }
    if (entry.pc) {
      entry.pc.onicecandidate = null;
      entry.pc.ontrack = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.oniceconnectionstatechange = null;
      try {
        entry.pc.close();
      } catch {
        // ignore
      }
      entry.pc = null;
    }
    if (entry.audioEl) {
      try {
        entry.audioEl.pause();
        entry.audioEl.srcObject = null;
        entry.audioEl.remove();
      } catch {
        // ignore
      }
      entry.audioEl = null;
    }
  }

  public leaveRoom(): void {
    const hadMicOrPeers = this.micOn || this.peers.size > 0 || this.localId !== null;
    for (const peerId of Array.from(this.peers.keys())) {
      this.closePeer(peerId);
    }
    this.stopLocalMicrophone();
    this.localId = null;
    this.micOn = false;
    this.micBusy = false;
    this.isLocalSpeaking = false;
    this.error = null;
    if (hadMicOrPeers) {
      this.emit();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.leaveRoom();
    if (this.audioCtx) {
      try {
        void this.audioCtx.close();
      } catch {
        // ignore
      }
      this.audioCtx = null;
      this.speakerGain = null;
    }
  }
}
