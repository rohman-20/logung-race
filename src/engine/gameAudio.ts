/**
 * Procedural Web Audio Engine for LOGUNG RACE by DOLPHIN STUDIO.
 * Features independent Master / Music / Engine / SFX buses, HP-tuned Yamaha
 * outboard engine synthesis, dynamic water spray noise, and electronic racing BGM.
 */
import {
  CommentaryContext,
  CommentaryEventType,
  CommentarySubtitleState,
  IndonesianSportscaster,
} from './sportscaster';

export interface AudioVolumes {
  master: number;
  music: number;
  engine: number;
  sfx: number;
  musicEnabled: boolean;
  commentatorEnabled?: boolean;
  commentatorVolume?: number;
}

export class BoatRaceAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private engineBusGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  // Engine synth nodes
  private engineOscMain: OscillatorNode | null = null;
  private engineOscSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  // Water wake spray noise nodes
  private sprayFilter: BiquadFilterNode | null = null;
  private sprayGain: GainNode | null = null;

  // Procedural Electronic Racing BGM Scheduler
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmMode: 'menu' | 'race' | 'ambient' = 'menu';

  private muted = false;
  private initialized = false;
  private engineHp = 40;
  private isDucking = false;
  private sportscaster: IndonesianSportscaster;
  private volumes: AudioVolumes = {
    master: 0.78,
    music: 0.42,
    engine: 0.85,
    sfx: 0.85,
    musicEnabled: true,
    commentatorEnabled: true,
    commentatorVolume: 0.95,
  };

  constructor() {
    this.sportscaster = new IndonesianSportscaster((ducking) => {
      this.isDucking = ducking;
      this.applyMixGains();
    });
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volumes.master * 0.48;
      master.connect(ctx.destination);
      this.masterGain = master;

      const musicBus = ctx.createGain();
      musicBus.gain.value = this.volumes.musicEnabled ? this.volumes.music * 0.36 : 0;
      musicBus.connect(master);
      this.musicGain = musicBus;

      const engineBus = ctx.createGain();
      engineBus.gain.value = this.volumes.engine;
      engineBus.connect(master);
      this.engineBusGain = engineBus;

      const sfxBus = ctx.createGain();
      sfxBus.gain.value = this.volumes.sfx;
      sfxBus.connect(master);
      this.sfxGain = sfxBus;

      // 2-Stroke Outboard Motor Bed
      const oscMain = ctx.createOscillator();
      oscMain.type = 'sawtooth';
      oscMain.frequency.value = 54;

      const oscSub = ctx.createOscillator();
      oscSub.type = 'triangle';
      oscSub.frequency.value = 27;

      const engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 240;
      engFilter.Q.value = 2.6;

      const engGain = ctx.createGain();
      engGain.gain.value = 0.0;

      oscMain.connect(engFilter);
      oscSub.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(engineBus);

      oscMain.start();
      oscSub.start();

      this.engineOscMain = oscMain;
      this.engineOscSub = oscSub;
      this.engineFilter = engFilter;
      this.engineGain = engGain;

      // Hull Planing & Water Spray Filtered White Noise
      const bufferLen = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufferLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const sprayFilter = ctx.createBiquadFilter();
      sprayFilter.type = 'bandpass';
      sprayFilter.frequency.value = 950;
      sprayFilter.Q.value = 0.7;

      const sprayGain = ctx.createGain();
      sprayGain.gain.value = 0.0;

      noiseSrc.connect(sprayFilter);
      sprayFilter.connect(sprayGain);
      sprayGain.connect(engineBus);
      noiseSrc.start();

      this.sprayFilter = sprayFilter;
      this.sprayGain = sprayGain;
      this.initialized = true;

      this.startBgmLoop();
    } catch {
      // Gracefully ignore audio restrictions
    }
  }

  private applyMixGains(): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const duckMusic = this.isDucking ? 0.48 : 1.0;
    const duckEngine = this.isDucking ? 0.64 : 1.0;

    this.masterGain?.gain.setTargetAtTime(
      this.muted ? 0 : this.volumes.master * 0.48,
      now,
      0.04
    );
    this.musicGain?.gain.setTargetAtTime(
      this.volumes.musicEnabled ? this.volumes.music * 0.36 * duckMusic : 0,
      now,
      0.08
    );
    this.engineBusGain?.gain.setTargetAtTime(
      this.volumes.engine * duckEngine,
      now,
      0.08
    );
    this.sfxGain?.gain.setTargetAtTime(this.volumes.sfx, now, 0.04);
  }

  public setVolumes(v: AudioVolumes): void {
    this.volumes = {
      ...this.volumes,
      ...v,
    };
    this.sportscaster.setConfig({
      enabled: this.volumes.commentatorEnabled ?? true,
      volume: this.volumes.commentatorVolume ?? 0.95,
      masterVolume: this.volumes.master,
    });
    this.applyMixGains();
  }

  public setBgmMode(mode: 'menu' | 'race' | 'ambient'): void {
    this.bgmMode = mode;
  }

  public setEngineClassHp(hp: number): void {
    this.engineHp = Math.max(15, Math.min(90, hp));
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.sportscaster.setMuted(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : this.volumes.master * 0.48,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public speakCommentary(event: CommentaryEventType, ctx?: CommentaryContext): void {
    this.sportscaster.trigger(event, ctx);
  }

  public stopCommentary(): void {
    this.sportscaster.stop();
  }

  public getCommentarySubtitle(): CommentarySubtitleState {
    return this.sportscaster.getSubtitle();
  }

  private startBgmLoop(): void {
    if (this.bgmTimer !== null) return;
    // Electronic Racing Synth Loop (132 BPM -> 113ms 16th note or 227ms 8th note)
    const raceBass = [110, 110, 130.8, 110, 146.8, 146.8, 130.8, 98];
    const raceArp = [440, 523.25, 659.25, 523.25, 587.33, 659.25, 783.99, 659.25];
    const menuChords = [220, 261.63, 329.63, 392.0, 293.66, 349.23, 440, 329.63];

    this.bgmTimer = window.setInterval(() => {
      if (
        !this.initialized ||
        !this.ctx ||
        !this.musicGain ||
        this.muted ||
        !this.volumes.musicEnabled ||
        this.ctx.state !== 'running'
      ) {
        return;
      }

      const now = this.ctx.currentTime;
      const step = this.bgmStep % 8;
      this.bgmStep++;

      if (this.bgmMode === 'race') {
        // Punchy synth bass pulse
        const bass = this.ctx.createOscillator();
        const bassFilter = this.ctx.createBiquadFilter();
        const bg = this.ctx.createGain();
        bass.type = 'sawtooth';
        bass.frequency.setValueAtTime(raceBass[step], now);
        bassFilter.type = 'lowpass';
        bassFilter.frequency.setValueAtTime(420, now);
        bg.gain.setValueAtTime(0.24, now);
        bg.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        bass.connect(bassFilter);
        bassFilter.connect(bg);
        bg.connect(this.musicGain);
        bass.start(now);
        bass.stop(now + 0.21);

        // Bright cyan synth arp on alternating steps
        if (step % 2 === 0 || step === 7) {
          const arp = this.ctx.createOscillator();
          const ag = this.ctx.createGain();
          arp.type = 'triangle';
          arp.frequency.setValueAtTime(raceArp[step], now);
          ag.gain.setValueAtTime(0.12, now);
          ag.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
          arp.connect(ag);
          ag.connect(this.musicGain);
          arp.start(now);
          arp.stop(now + 0.18);
        }
      } else {
        // Smooth melodic ambient pad for Menu / Free Roam / Garage
        if (step % 2 === 0) {
          const pad = this.ctx.createOscillator();
          const pg = this.ctx.createGain();
          pad.type = 'sine';
          pad.frequency.setValueAtTime(menuChords[step], now);
          pg.gain.setValueAtTime(0.001, now);
          pg.gain.linearRampToValueAtTime(0.14, now + 0.08);
          pg.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
          pad.connect(pg);
          pg.connect(this.musicGain);
          pad.start(now);
          pad.stop(now + 0.46);
        }
      }
    }, 230);
  }

  public playDolphinSplash(): void {
    this.unlock();
    if (!this.initialized || !this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const chord = [261.63, 329.63, 392.0, 523.25, 659.25];
    chord.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i < 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      g.gain.setValueAtTime(0.001, now + i * 0.07);
      g.gain.linearRampToValueAtTime(0.16, now + i * 0.07 + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 1.1);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 1.15);
    });
  }

  public playEngineStarter(): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(42, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.28);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.52);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  /**
   * Modulate continuous engine RPM and water spray volume each frame.
   */
  public updateEngine(
    speedRatio: number,
    throttle: number,
    boosting: boolean,
    active: boolean
  ): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.engineOscMain ||
      !this.engineOscSub ||
      !this.engineFilter ||
      !this.engineGain ||
      !this.sprayFilter ||
      !this.sprayGain
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0.0, now, 0.12);
      this.sprayGain.gain.setTargetAtTime(0.0, now, 0.12);
      return;
    }

    // Deeper growl for 60–90 HP engines, lighter high-rev buzz for 15–25 HP
    const hpPitchFactor = 1.18 - ((this.engineHp - 15) / 75) * 0.34;
    const rpmNorm = Math.max(
      0,
      Math.min(1.45, speedRatio * 0.78 + Math.abs(throttle) * 0.35 + (boosting ? 0.28 : 0))
    );
    const mainFreq = (48 + rpmNorm * 138) * hpPitchFactor;
    const subFreq = mainFreq * 0.5;
    const cutoff = 210 + rpmNorm * 1180 + (boosting ? 540 : 0);

    this.engineOscMain.frequency.setTargetAtTime(mainFreq, now, 0.05);
    this.engineOscSub.frequency.setTargetAtTime(subFreq, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.11 + rpmNorm * 0.14, now, 0.06);

    const sprayLevel = Math.min(
      0.24,
      Math.max(0, speedRatio - 0.06) * 0.21 + (boosting ? 0.06 : 0)
    );
    this.sprayFilter.frequency.setTargetAtTime(720 + speedRatio * 1400, now, 0.08);
    this.sprayGain.gain.setTargetAtTime(sprayLevel, now, 0.08);
  }

  public playCountdownTone(isGo: boolean): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isGo ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    if (isGo) {
      osc.frequency.exponentialRampToValueAtTime(1174, now + 0.18);
    }
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.42 : 0.2));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.44 : 0.22));
  }

  public playCheckpoint(): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.setValueAtTime(880, now + 0.07);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playBoostPad(): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.28);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  public playSplashBump(): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playLapFanfare(isFinish: boolean, isVictory = true): void {
    if (!this.initialized || !this.ctx || !this.sfxGain || this.muted) return;
    const notes = isFinish
      ? isVictory
        ? [523.25, 659.25, 783.99, 1046.5]
        : [392.0, 349.23, 311.13, 261.63]
      : [587.33, 783.99, 987.77];
    const now = this.ctx.currentTime;
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      g.gain.setValueAtTime(0.22, now + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.32);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.34);
    });
  }

  public dispose(): void {
    this.sportscaster.dispose();
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    try {
      this.engineOscMain?.stop();
      this.engineOscSub?.stop();
      if (this.ctx) {
        void this.ctx.close();
      }
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.initialized = false;
  }
}
