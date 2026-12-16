/**
 * Live Indonesian TV-Style Sportscaster (Komentator Balap) for LOGUNG RACE.
 * Uses browser/Android WebView native SpeechSynthesis (id-ID) with energetic
 * broadcast prosody, smart cooldowns, priority interrupts, and live subtitle output.
 */

export type CommentaryPriority = 'low' | 'normal' | 'high';

export type CommentaryEventType =
  | 'countdown_intro'
  | 'race_go'
  | 'free_roam_start'
  | 'overtake_lead'
  | 'overtake_up'
  | 'overtake_down'
  | 'boost_pad'
  | 'nitro_surge'
  | 'lap_next'
  | 'final_lap'
  | 'collision'
  | 'capsize'
  | 'wrong_way'
  | 'finish_win'
  | 'finish_podium'
  | 'finish_other'
  | 'test_voice';

export interface CommentaryContext {
  boatName?: string;
  rank?: number;
  lap?: number;
  totalLaps?: number;
  trackName?: string;
}

export interface CommentarySubtitleState {
  text: string;
  tone: 'normal' | 'hype' | 'alert';
  active: boolean;
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

const BOAT_SPEECH_OVERRIDES: Record<string, string> = {
  'be your self': 'be yourself',
  'be yourself': 'be yourself',
};

/**
 * Formats a boat name into clean Title Case for broadcast captions so ALL-CAPS
 * catalog/HUD labels are never treated as letter-by-letter acronyms.
 */
export function formatBoatNameForDisplay(rawName?: string): string {
  const cleaned = (rawName ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Speedboat Anda';

  const isAllCaps = cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned);
  if (!isAllCaps) return cleaned;

  return cleaned
    .toLowerCase()
    .replace(/\b([a-z])/g, (ch) => ch.toUpperCase());
}

/**
 * Prepares Indonesian commentary text specifically for SpeechSynthesis (id-ID):
 * - Converts ALL-CAPS tokens (e.g. "SONIC", "BOS MUDA", "GAS", "LAP") to lowercase
 *   so Android/Chrome Indonesian TTS reads them as full words instead of spelling
 *   out individual letters.
 * - Replaces "ke-2" style hyphens with "ke 2" so TTS doesn't read the hyphen.
 * - Applies natural phrasing overrides for multi-word boat names.
 */
export function normalizeTextForIndonesianTts(text: string): string {
  let out = text.replace(/\s+/g, ' ').trim();

  // Replace hyphenated ordinals like "ke-2" -> "ke 2"
  out = out.replace(/\bke-(\d+)\b/gi, 'ke $1');

  // Lowercase every word containing 2+ consecutive uppercase letters so TTS never
  // spells boat names or hype words letter-by-letter (e.g. BOS -> bos, SONIC -> sonic)
  out = out.replace(/\b[A-Z]{2,}[A-Z0-9]*\b/g, (word) => word.toLowerCase());

  // Apply explicit boat name speech overrides (case-insensitive)
  for (const [pattern, replacement] of Object.entries(BOAT_SPEECH_OVERRIDES)) {
    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), replacement);
  }

  return out;
}

export class IndonesianSportscaster {
  private enabled = true;
  private muted = false;
  private volume = 0.95;
  private masterVolume = 0.78;
  private selectedVoice: SpeechSynthesisVoice | null = null;
  private voicesBound = false;

  private lastSpokenAt = 0;
  private lastEventAt = new Map<CommentaryEventType, number>();
  private currentPriority: CommentaryPriority = 'low';
  private isSpeaking = false;

  private currentSubtitle: CommentarySubtitleState = {
    text: '',
    tone: 'normal',
    active: false,
  };
  private subtitleClearTimer: number | null = null;
  private onDuckChange?: (ducking: boolean) => void;

  constructor(onDuckChange?: (ducking: boolean) => void) {
    this.onDuckChange = onDuckChange;
    this.bindVoices();
  }

  private bindVoices(): void {
    if (this.voicesBound || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    this.voicesBound = true;

    const loadVoices = () => {
      try {
        const voices = window.speechSynthesis.getVoices();
        if (!voices || voices.length === 0) return;

        // Priority 1: Authentic Indonesian (id-ID / id)
        const idVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('id'));
        if (idVoices.length > 0) {
          // Prefer Google Bahasa Indonesia or high-quality local Indonesian voice
          this.selectedVoice =
            idVoices.find((v) => /google|ardi|damayanti|gadis|indonesia/i.test(v.name)) ??
            idVoices[0];
          return;
        }

        // Priority 2: Malay fallback (closely intelligible pronunciation if OS lacks id-ID pack)
        const msVoice = voices.find((v) => v.lang.toLowerCase().startsWith('ms'));
        if (msVoice) {
          this.selectedVoice = msVoice;
        }
      } catch {
        // Ignore browser voice enumeration issues
      }
    };

    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
  }

  public setConfig(opts: { enabled: boolean; volume: number; masterVolume: number }): void {
    this.enabled = opts.enabled;
    this.volume = Math.max(0, Math.min(1, opts.volume));
    this.masterVolume = Math.max(0, Math.min(1, opts.masterVolume));
    if (!this.enabled) {
      this.stop();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stop();
    }
  }

  public getSubtitle(): CommentarySubtitleState {
    return this.currentSubtitle;
  }

  public stop(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel failures
      }
    }
    this.isSpeaking = false;
    this.onDuckChange?.(false);
    if (this.subtitleClearTimer !== null) {
      window.clearTimeout(this.subtitleClearTimer);
      this.subtitleClearTimer = null;
    }
    this.currentSubtitle = { text: '', tone: 'normal', active: false };
  }

  public trigger(event: CommentaryEventType, ctx: CommentaryContext = {}): void {
    if (!this.enabled) return;

    const now = performance.now();
    const boat = formatBoatNameForDisplay(ctx.boatName);
    const rank = ctx.rank ?? 1;
    const lap = ctx.lap ?? 1;

    let text = '';
    let priority: CommentaryPriority = 'normal';
    let tone: 'normal' | 'hype' | 'alert' = 'normal';
    let cooldownMs = 5500;
    let rate = 1.12;
    let pitch = 1.08;

    switch (event) {
      case 'countdown_intro':
        priority = 'high';
        tone = 'hype';
        cooldownMs = 1500;
        rate = 1.16;
        pitch = 1.12;
        text = pickRandom([
          `Selamat datang pemirsa di BENDUNG LOGUNG Kudus! ${boat} bersiap di garis start!`,
          `Siaran langsung balap speedboat BENDUNG LOGUNG! ${boat} siap melesat dari garis start!`,
          `Pemirsa, mesin sudah meraung! ${boat} siap bertarung di sirkuit BENDUNG LOGUNG!`,
        ]);
        break;

      case 'race_go':
        priority = 'high';
        tone = 'hype';
        cooldownMs = 1200;
        rate = 1.22;
        pitch = 1.18;
        text = pickRandom([
          `GAS POLL! Balapan resmi dimulai, ${boat} langsung melesat membelah ombak!`,
          `START SEMPURNA! ${boat} langsung tancap gas meninggalkan garis start!`,
          `MULAI! Aksi panas di BENDUNG LOGUNG, ${boat} meluncur cepat di lintasan air!`,
        ]);
        break;

      case 'free_roam_start':
        priority = 'high';
        tone = 'normal';
        cooldownMs = 2000;
        rate = 1.1;
        pitch = 1.06;
        text = `Selamat menikmati jelajah bebas perairan BENDUNG LOGUNG Kudus bersama ${boat}!`;
        break;

      case 'overtake_lead':
        priority = 'normal';
        tone = 'hype';
        cooldownMs = 7000;
        rate = 1.18;
        pitch = 1.16;
        text = pickRandom([
          `LUAR BIASA! ${boat} menyalip dan mengambil alih posisi pertama!`,
          `MANUVER BRILIAN! ${boat} kini memimpin jalannya balapan di BENDUNG LOGUNG!`,
          `HEBAT SEKALI! ${boat} sukses melesat ke posisi terdepan!`,
        ]);
        break;

      case 'overtake_up':
        priority = 'normal';
        tone = 'hype';
        cooldownMs = 6500;
        rate = 1.16;
        pitch = 1.13;
        text = pickRandom([
          `Salip-menyalip sengit! ${boat} naik ke posisi ke-${rank}!`,
          `Aksi memukau! ${boat} melewati rival dan merebut posisi ${rank}!`,
          `Kencang sekali! ${boat} kini merangsek naik ke urutan ${rank}!`,
        ]);
        break;

      case 'overtake_down':
        priority = 'low';
        tone = 'alert';
        cooldownMs = 9000;
        rate = 1.14;
        pitch = 1.04;
        text = pickRandom([
          `Awas! Rival berhasil menyalip, ${boat} turun ke posisi ${rank}! Ayo kejar lagi!`,
          `Persaingan ketat pemirsa! ${boat} digeser ke posisi ${rank}, saatnya membalas!`,
        ]);
        break;

      case 'boost_pad':
        priority = 'low';
        tone = 'hype';
        cooldownMs = 8500;
        rate = 1.18;
        pitch = 1.15;
        text = pickRandom([
          `Bintang nitro berhasil didapat! Tenaga nitro ${boat} bertambah penuh!`,
          `Mantap sekali! ${boat} menabrak bintang nitro, tombol turbo siap dinyalakan!`,
        ]);
        break;

      case 'nitro_surge':
        priority = 'low';
        tone = 'hype';
        cooldownMs = 11000;
        rate = 1.18;
        pitch = 1.14;
        text = pickRandom([
          `NITRO DINYALAKAN! ${boat} menggeber kecepatan penuh membelah gelombang!`,
          `Dorongan turbo maksimal dari ${boat}, ombak langsung terbelah dua!`,
        ]);
        break;

      case 'lap_next':
        priority = 'high';
        tone = 'normal';
        cooldownMs = 3500;
        rate = 1.14;
        pitch = 1.1;
        text = `Memasuki putaran ke-${lap}! ${boat} berada di posisi ke-${rank}, terus pertahankan ritme!`;
        break;

      case 'final_lap':
        priority = 'high';
        tone = 'hype';
        cooldownMs = 3000;
        rate = 1.18;
        pitch = 1.17;
        text = pickRandom([
          `PUTARAN TERAKHIR PEMIRSA! Detik-detik penentuan juara, ayo ${boat} gas pol sampai finis!`,
          `FINAL LAP! Ini dia putaran penentuan di BENDUNG LOGUNG, ${boat} harus tampil habis-habisan!`,
        ]);
        break;

      case 'collision':
        priority = 'low';
        tone = 'alert';
        cooldownMs = 10000;
        rate = 1.14;
        pitch = 1.03;
        text = pickRandom([
          `Waduh! Terjadi senggolan keras di lintasan, tetap jaga kestabilan kemudi!`,
          `Hati-hati! Benturan cukup keras, ayo segera stabilkan laju ${boat}!`,
        ]);
        break;

      case 'capsize':
        priority = 'high';
        tone = 'alert';
        cooldownMs = 5000;
        rate = 1.15;
        pitch = 1.04;
        text = `YA AMPUN! ${boat} terbalik diterjang ombak! Cepat bangkit kembali ke lintasan!`;
        break;

      case 'wrong_way':
        priority = 'normal';
        tone = 'alert';
        cooldownMs = 7500;
        rate = 1.12;
        pitch = 1.02;
        text = `Hati-hati pemirsa, arah salah! Segera putar balik menuju gerbang checkpoint!`;
        break;

      case 'finish_win':
        priority = 'high';
        tone = 'hype';
        cooldownMs = 1500;
        rate = 1.16;
        pitch = 1.18;
        text = pickRandom([
          `FINISH! JUARA PERTAMA! ${boat} keluar sebagai kampiun di BENDUNG LOGUNG Kudus! Luar biasa!`,
          `GARIS FINIS! Kemenangan mutlak untuk ${boat}! Penonton di tribun bersorak meriah!`,
        ]);
        break;

      case 'finish_podium':
        priority = 'high';
        tone = 'hype';
        cooldownMs = 1500;
        rate = 1.14;
        pitch = 1.12;
        text = `FINISH! ${boat} berhasil mengamankan podium posisi ke-${rank}! Balapan yang sangat seru!`;
        break;

      case 'finish_other':
        priority = 'high';
        tone = 'normal';
        cooldownMs = 1500;
        rate = 1.1;
        pitch = 1.05;
        text = `Balapan selesai di posisi ke-${rank}! Jangan menyerah, coba lagi dan rebut juara pertama!`;
        break;

      case 'test_voice':
        priority = 'high';
        tone = 'hype';
        cooldownMs = 800;
        rate = 1.15;
        pitch = 1.12;
        text = `Halo pemirsa! Siaran langsung balap speedboat BENDUNG LOGUNG Kudus bersama ${boat} siap dimulai!`;
        break;
    }

    if (!text) return;

    const prevEventTime = this.lastEventAt.get(event) ?? 0;
    if (now - prevEventTime < cooldownMs) return;

    // Respect global spacing for non-high events so commentary sounds natural and unhurried
    const globalGap = priority === 'high' ? 350 : priority === 'normal' ? 3600 : 5800;
    if (now - this.lastSpokenAt < globalGap && priority !== 'high') return;

    // Don't interrupt an ongoing high/normal utterance with a low-priority line
    if (this.isSpeaking) {
      if (priority === 'low') return;
      if (priority === 'normal' && this.currentPriority === 'high') return;
    }

    this.lastEventAt.set(event, now);
    this.lastSpokenAt = now;
    this.currentPriority = priority;

    this.speak(text, { tone, rate, pitch, interrupt: priority === 'high' || priority === 'normal' });
  }

  private speak(
    text: string,
    opts: { tone: 'normal' | 'hype' | 'alert'; rate: number; pitch: number; interrupt: boolean }
  ): void {
    // Always display live TV broadcast caption while line is active
    this.currentSubtitle = {
      text,
      tone: opts.tone,
      active: true,
    };
    if (this.subtitleClearTimer !== null) {
      window.clearTimeout(this.subtitleClearTimer);
    }
    const fallbackDurationMs = Math.max(3200, Math.min(7200, text.length * 72));
    this.subtitleClearTimer = window.setTimeout(() => {
      this.currentSubtitle = { text: '', tone: 'normal', active: false };
      this.subtitleClearTimer = null;
    }, fallbackDurationMs);

    if (this.muted || this.volume <= 0.01 || this.masterVolume <= 0.01) {
      return;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    try {
      const synth = window.speechSynthesis;
      if (opts.interrupt && (synth.speaking || synth.pending)) {
        synth.cancel();
      }

      const spokenText = normalizeTextForIndonesianTts(text);
      const utter = new SpeechSynthesisUtterance(spokenText);
      utter.lang = 'id-ID';
      if (this.selectedVoice) {
        utter.voice = this.selectedVoice;
      }
      utter.rate = opts.rate;
      utter.pitch = opts.pitch;
      utter.volume = Math.max(0.08, Math.min(1, this.volume * Math.max(0.35, this.masterVolume)));

      utter.onstart = () => {
        this.isSpeaking = true;
        this.onDuckChange?.(true);
      };

      const onFinish = () => {
        this.isSpeaking = false;
        this.onDuckChange?.(false);
        if (this.subtitleClearTimer !== null) {
          window.clearTimeout(this.subtitleClearTimer);
        }
        this.subtitleClearTimer = window.setTimeout(() => {
          this.currentSubtitle = { text: '', tone: 'normal', active: false };
          this.subtitleClearTimer = null;
        }, 1200);
      };

      utter.onend = onFinish;
      utter.onerror = onFinish;

      synth.speak(utter);
    } catch {
      this.isSpeaking = false;
      this.onDuckChange?.(false);
    }
  }

  public dispose(): void {
    this.stop();
  }
}
