export type GameMode =
  | 'career'
  | 'quick_race'
  | 'championship'
  | 'time_trial'
  | 'free_roam'
  | 'challenge'
  | 'practice'
  | 'online_multiplayer';

export type AiDifficulty = 'easy' | 'normal' | 'hard' | 'expert';
export type TimeOfDay = 'morning' | 'afternoon' | 'sunset' | 'night';
export type WeatherType = 'sunny' | 'cloudy' | 'rain';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type ControlScheme = 'buttons' | 'wheel' | 'joystick' | 'gyro';
export type SpeedUnit = 'kmh' | 'knots';

export interface BoatUpgradeLevels {
  topSpeed: number; // 0..5
  acceleration: number; // 0..5
  handling: number; // 0..5
  stability: number; // 0..5
  nitro: number; // 0..5
}

export type HullColorPattern = 'solid' | 'two_tone' | 'tri_tone';

export type BoatLiveryPattern =
  | 'default'
  | 'solid'
  | 'two_tone'
  | 'tri_tone'
  | 'racing_stripe'
  | 'flame'
  | 'checkered'
  | 'carbon_sport';

export interface BoatCustomLivery {
  pattern: BoatLiveryPattern;
  primaryColor: string; // '' = default boat color
  secondaryColor: string; // '' = default secondary color
  accentColor: string; // '' = default accent color
  customText: string; // '' = boat default name
  raceNumber: string; // '' = hidden, or up to 3 chars e.g. '40', '07'
}

export interface BoatClassSpec {
  id: string;
  name: string;
  category: string;
  engineHp: number;
  price: number;
  defaultColor: string;
  secondaryColor: string;
  tertiaryColor?: string;
  accentColor: string;
  darkColor: string;
  hullTextColor: string;
  hullTextStroke: string;
  colorPattern: HullColorPattern;
  colorLabel: string;
  isDefaultPlain?: boolean;
  description: string;
  // Base performance stats (1..100 scale for UI, mapped to real physics)
  baseTopSpeed: number;
  baseAcceleration: number;
  baseHandling: number;
  baseStability: number;
  baseNitro: number;
  weightKg: number;
}

export type TrackTier = 'Pemula' | 'Amatir' | 'Pro' | 'Master' | 'Legenda';

export interface TrackSpec {
  id: number; // 1..100
  name: string;
  subtitle: string;
  tier: TrackTier;
  laps: number;
  difficulty: AiDifficulty;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  requiredWins: number;
  unlockCost: number;
  rewardFirst: number;
  rewardSecond: number;
  rewardThird: number;
}

export interface CareerEventSpec {
  id: string;
  title: string;
  subtitle: string;
  mode: GameMode;
  laps: number;
  difficulty: AiDifficulty;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  rewardFirst: number;
  rewardSecond: number;
  rewardThird: number;
  targetTimeSec?: number;
  requiredHp?: number;
}

export type HudElementKey =
  | 'map'
  | 'topButtons'
  | 'raceInfo'
  | 'speedometer'
  | 'steer'
  | 'pedals';

export interface HudElementStyle {
  x: number; // horizontal offset in px
  y: number; // vertical offset in px
  scale: number; // 0.60..1.50
  opacity: number; // 0.20..1.0
  visible: boolean;
}

export type HudLayoutConfig = Record<HudElementKey, HudElementStyle>;

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  fpsLimit: 30 | 45 | 60;
  waterReflection: boolean;
  shadowsEnabled: boolean;
  timeOfDay: TimeOfDay;
  weather: WeatherType;

  masterVolume: number; // 0..1
  musicVolume: number; // 0..1
  engineVolume: number; // 0..1
  sfxVolume: number; // 0..1
  musicEnabled: boolean;
  commentatorEnabled: boolean;
  commentatorVolume: number; // 0..1

  controlScheme: ControlScheme;
  showTouchControls: boolean;
  steeringSensitivity: number; // 0.5..1.8
  buttonOpacity: number; // 0.25..1
  buttonScale: number; // 0.70..1.45
  swapTouchSides: boolean;
  steerOffsetX: number; // -30..140 px
  steerOffsetY: number; // 0..150 px
  pedalOffsetX: number; // -30..140 px
  pedalOffsetY: number; // 0..150 px
  hudLayout: HudLayoutConfig;
  invertSteering: boolean;
  autoAccelerate: boolean;
  vibrationEnabled: boolean;

  aiDifficulty: AiDifficulty;
  speedUnit: SpeedUnit;
}

export interface SaveProfile {
  playerName: string;
  currency: number;
  dailyRewardLastDate: string | null;
  unlockedBoatIds: string[];
  selectedBoatId: string;
  boatColors: Record<string, string>;
  boatLiveries: Record<string, BoatCustomLivery>;
  boatUpgrades: Record<string, BoatUpgradeLevels>;
  completedCareerIds: string[];
  unlockedTrackIds: number[];
  selectedTrackId: number;
  completedTrackIds: number[];
  achievements: string[];
  bestLapMs: number | null;
  bestRaceMs: number | null;
  wins: number;
  racesCompleted: number;
  settings: GameSettings;
}

export const BOAT_CATALOG: BoatClassSpec[] = [
  {
    id: 'dolphins',
    name: 'Dolphins',
    category: 'Agility Racing',
    engineHp: 40,
    price: 0,
    defaultColor: '#38bdf8',
    secondaryColor: '#f8fafc',
    accentColor: '#e0f2fe',
    darkColor: '#0284c7',
    hullTextColor: '#ffffff',
    hullTextStroke: '#0369a1',
    colorPattern: 'two_tone',
    colorLabel: 'Biru Muda · Putih',
    description: 'Speedboat 40 HP warna biru muda kombinasi putih ikonik Dolphins dengan emblem lumba-lumba haluan dan kontrol tikungan presisi.',
    baseTopSpeed: 84,
    baseAcceleration: 83,
    baseHandling: 89,
    baseStability: 86,
    baseNitro: 80,
    weightKg: 405,
  },
  {
    id: 'captain_young',
    name: 'Captain Young',
    category: 'Endurance Racing',
    engineHp: 40,
    price: 0,
    defaultColor: '#1e3a8a',
    secondaryColor: '#172554',
    accentColor: '#60a5fa',
    darkColor: '#0b1536',
    hullTextColor: '#ffffff',
    hullTextStroke: '#09122b',
    colorPattern: 'solid',
    colorLabel: 'Biru Tua',
    description: 'Lambung 40 HP biru tua berkarakter tangguh dengan stabilitas tinggi saat membelah ombak kencang.',
    baseTopSpeed: 87,
    baseAcceleration: 81,
    baseHandling: 82,
    baseStability: 91,
    baseNitro: 83,
    weightKg: 435,
  },
  {
    id: 'champion',
    name: 'Champion',
    category: 'Pro Championship',
    engineHp: 40,
    price: 0,
    defaultColor: '#f8fafc',
    secondaryColor: '#38bdf8',
    accentColor: '#0ea5e9',
    darkColor: '#0284c7',
    hullTextColor: '#0369a1',
    hullTextStroke: '#ffffff',
    colorPattern: 'two_tone',
    colorLabel: 'Putih · Biru Muda',
    description: 'Perpaduan putih mutiara dan biru muda 40 HP dengan keseimbangan kecepatan puncak dan akselerasi juara.',
    baseTopSpeed: 91,
    baseAcceleration: 89,
    baseHandling: 85,
    baseStability: 85,
    baseNitro: 88,
    weightKg: 420,
  },
  {
    id: 'indonesia',
    name: 'Indonesia',
    category: 'National Racing',
    engineHp: 40,
    price: 0,
    defaultColor: '#29b6f6',
    secondaryColor: '#0288d1',
    accentColor: '#e0f7fa',
    darkColor: '#01579b',
    hullTextColor: '#ffffff',
    hullTextStroke: '#0c4a6e',
    colorPattern: 'solid',
    colorLabel: 'Biru Muda',
    description: 'Speedboat 40 HP biru muda cerah dengan handling seimbang dan respons gas cepat di setiap checkpoint.',
    baseTopSpeed: 88,
    baseAcceleration: 87,
    baseHandling: 88,
    baseStability: 87,
    baseNitro: 85,
    weightKg: 415,
  },
  {
    id: 'matrix',
    name: 'Matrix',
    category: 'Sprint Turbo',
    engineHp: 40,
    price: 0,
    defaultColor: '#dc2626',
    secondaryColor: '#f8fafc',
    accentColor: '#fecaca',
    darkColor: '#991b1b',
    hullTextColor: '#ffffff',
    hullTextStroke: '#7f1d1d',
    colorPattern: 'two_tone',
    colorLabel: 'Merah · Putih',
    description: 'Kombinasi merah-putih 40 HP agresif dengan ledakan akselerasi dan dorongan nitro ekstra di trek lurus.',
    baseTopSpeed: 92,
    baseAcceleration: 93,
    baseHandling: 82,
    baseStability: 81,
    baseNitro: 91,
    weightKg: 425,
  },
  {
    id: 'sultan_muda',
    name: 'Sultan Muda',
    category: 'Elite Racing',
    engineHp: 40,
    price: 0,
    defaultColor: '#1d4ed8',
    secondaryColor: '#f8fafc',
    accentColor: '#93c5fd',
    darkColor: '#1e3a8a',
    hullTextColor: '#ffffff',
    hullTextStroke: '#0f172a',
    colorPattern: 'two_tone',
    colorLabel: 'Biru Tua · Putih',
    description: 'Ikon balap biru tua kombinasi putih bermesin 40 HP dengan top speed tinggi dan kendali mantap.',
    baseTopSpeed: 94,
    baseAcceleration: 90,
    baseHandling: 86,
    baseStability: 88,
    baseNitro: 92,
    weightKg: 440,
  },
  {
    id: 'zelmira',
    name: 'Zelmira',
    category: 'Light Sport',
    engineHp: 40,
    price: 0,
    defaultColor: '#e11d48',
    secondaryColor: '#be123c',
    accentColor: '#fda4af',
    darkColor: '#881337',
    hullTextColor: '#ffffff',
    hullTextStroke: '#4c0519',
    colorPattern: 'solid',
    colorLabel: 'Merah',
    description: 'Speedboat 40 HP merah menyala berbobot ringan yang sangat lincah di tikungan tajam Teluk Muria.',
    baseTopSpeed: 90,
    baseAcceleration: 91,
    baseHandling: 91,
    baseStability: 82,
    baseNitro: 87,
    weightKg: 398,
  },
  {
    id: 'be_yourself',
    name: 'Be Your self',
    category: 'Custom Tri-Tone',
    engineHp: 40,
    price: 0,
    defaultColor: '#f8fafc',
    secondaryColor: '#1d4ed8',
    tertiaryColor: '#111827',
    accentColor: '#38bdf8',
    darkColor: '#0f172a',
    hullTextColor: '#0f172a',
    hullTextStroke: '#ffffff',
    colorPattern: 'tri_tone',
    colorLabel: 'Putih · Biru · Hitam',
    description: 'Desain tiga warna putih, biru, dan hitam 40 HP yang aerodinamis dengan performa serba bisa di segala cuaca.',
    baseTopSpeed: 93,
    baseAcceleration: 89,
    baseHandling: 87,
    baseStability: 89,
    baseNitro: 89,
    weightKg: 432,
  },
  {
    id: 'baru_trans',
    name: 'Baru Trans',
    category: 'Heavy Apex',
    engineHp: 40,
    price: 0,
    defaultColor: '#1e3a8a',
    secondaryColor: '#111827',
    accentColor: '#38bdf8',
    darkColor: '#060a14',
    hullTextColor: '#ffffff',
    hullTextStroke: '#020617',
    colorPattern: 'two_tone',
    colorLabel: 'Biru Tua · Hitam',
    description: 'Speedboat balap 40 HP berbalut biru tua dan hitam pekat untuk kecepatan maksimal dan stabilitas tinggi.',
    baseTopSpeed: 96,
    baseAcceleration: 92,
    baseHandling: 84,
    baseStability: 92,
    baseNitro: 94,
    weightKg: 452,
  },
  {
    id: 'ducati_corse',
    name: 'Ducati Corse',
    category: 'Corse Racing',
    engineHp: 40,
    price: 0,
    defaultColor: '#f97316',
    secondaryColor: '#ea580c',
    accentColor: '#fed7aa',
    darkColor: '#9a3412',
    hullTextColor: '#ffffff',
    hullTextStroke: '#7c2d12',
    colorPattern: 'solid',
    colorLabel: 'Orange',
    description: 'Speedboat balap 40 HP warna orange khas Ducati Corse dengan akselerasi responsif dan kelincahan tinggi di setiap tikungan.',
    baseTopSpeed: 95,
    baseAcceleration: 94,
    baseHandling: 90,
    baseStability: 88,
    baseNitro: 93,
    weightKg: 412,
  },
  {
    id: 'sonic',
    name: 'Sonic',
    category: 'Velocity Sprint',
    engineHp: 40,
    price: 0,
    defaultColor: '#172e7a',
    secondaryColor: '#0f1f56',
    accentColor: '#38bdf8',
    darkColor: '#091338',
    hullTextColor: '#ffffff',
    hullTextStroke: '#070f2b',
    colorPattern: 'solid',
    colorLabel: 'Biru Tua',
    description: 'Speedboat 40 HP biru tua berkecepatan tinggi dengan dorongan akselerasi spontan dan garis aerodinamis tajam.',
    baseTopSpeed: 96,
    baseAcceleration: 95,
    baseHandling: 89,
    baseStability: 86,
    baseNitro: 94,
    weightKg: 404,
  },
  {
    id: 'bos_muda',
    name: 'Bos Muda',
    category: 'Executive Sport',
    engineHp: 40,
    price: 0,
    defaultColor: '#dc2626',
    secondaryColor: '#f8fafc',
    accentColor: '#fecaca',
    darkColor: '#991b1b',
    hullTextColor: '#ffffff',
    hullTextStroke: '#7f1d1d',
    colorPattern: 'two_tone',
    colorLabel: 'Merah · Putih',
    description: 'Speedboat 40 HP kombinasi merah gagah dan putih bersih dengan tenaga mantap serta kendali penuh di trek lurus maupun tikungan.',
    baseTopSpeed: 94,
    baseAcceleration: 92,
    baseHandling: 88,
    baseStability: 90,
    baseNitro: 91,
    weightKg: 422,
  },
  {
    id: 'kalimasodo',
    name: 'Kalimasodo',
    category: 'Legend Heritage',
    engineHp: 40,
    price: 0,
    defaultColor: '#1d4ed8',
    secondaryColor: '#dc2626',
    accentColor: '#93c5fd',
    darkColor: '#1e3a8a',
    hullTextColor: '#ffffff',
    hullTextStroke: '#0f172a',
    colorPattern: 'two_tone',
    colorLabel: 'Biru · Merah',
    description: 'Speedboat 40 HP kombinasi biru dan merah yang garang dengan kestabilan kuat di ombak besar dan top speed impresif.',
    baseTopSpeed: 95,
    baseAcceleration: 91,
    baseHandling: 87,
    baseStability: 92,
    baseNitro: 92,
    weightKg: 430,
  },
  {
    id: 'kuromi',
    name: 'Kuromi',
    category: 'Street Style',
    engineHp: 40,
    price: 0,
    defaultColor: '#7e22ce',
    secondaryColor: '#581c87',
    accentColor: '#e9d5ff',
    darkColor: '#3b0764',
    hullTextColor: '#ffffff',
    hullTextStroke: '#2e1065',
    colorPattern: 'solid',
    colorLabel: 'Ungu',
    description: 'Speedboat 40 HP ungu nyentrik berbobot ringan yang sangat gesit bermanuver dan cepat keluar dari setiap tikungan.',
    baseTopSpeed: 91,
    baseAcceleration: 93,
    baseHandling: 94,
    baseStability: 85,
    baseNitro: 90,
    weightKg: 396,
  },
  {
    id: 'sekar_tanjung',
    name: 'Sekar Tanjung',
    category: 'Classic Elegance',
    engineHp: 40,
    price: 0,
    defaultColor: '#f8fafc',
    secondaryColor: '#eab308',
    accentColor: '#fde047',
    darkColor: '#a16207',
    hullTextColor: '#854d0e',
    hullTextStroke: '#ffffff',
    colorPattern: 'two_tone',
    colorLabel: 'Putih · Kuning',
    description: 'Speedboat 40 HP kombinasi putih elegan dan kuning keemasan dengan keseimbangan stabilitas, akselerasi, dan manuver halus.',
    baseTopSpeed: 92,
    baseAcceleration: 90,
    baseHandling: 90,
    baseStability: 91,
    baseNitro: 89,
    weightKg: 418,
  },
];

export const PAINT_SWATCHES: { name: string; primary: string; dark: string; accent: string }[] = [
  { name: 'Warna Asli', primary: '', dark: '#0f172a', accent: '#38bdf8' },
  { name: 'Orange Corse', primary: '#f97316', dark: '#9a3412', accent: '#fed7aa' },
  { name: 'Ungu Kuromi', primary: '#7e22ce', dark: '#3b0764', accent: '#e9d5ff' },
  { name: 'Kuning Emas', primary: '#eab308', dark: '#a16207', accent: '#fef08a' },
  { name: 'Biru Muda', primary: '#38bdf8', dark: '#0369a1', accent: '#e0f2fe' },
  { name: 'Biru Tua', primary: '#1e3a8a', dark: '#0b1536', accent: '#60a5fa' },
  { name: 'Putih Mutiara', primary: '#f8fafc', dark: '#cbd5e1', accent: '#38bdf8' },
  { name: 'Merah Balap', primary: '#dc2626', dark: '#7f1d1d', accent: '#fca5a5' },
  { name: 'Hitam Carbon', primary: '#111827', dark: '#020617', accent: '#38bdf8' },
];

export const LIVERY_PATTERN_OPTIONS: {
  id: BoatLiveryPattern;
  label: string;
  desc: string;
}[] = [
  { id: 'default', label: 'Bawaan', desc: 'Corak asli pabrikan speedboat' },
  { id: 'solid', label: 'Polos', desc: 'Cat gelcoat kilap 1 warna penuh' },
  { id: 'two_tone', label: 'Ombak', desc: 'Kombinasi 2 warna lengkung balap' },
  { id: 'tri_tone', label: 'Tri-Tone', desc: 'Tiga lapisan warna agresif' },
  { id: 'racing_stripe', label: 'Garis Balap', desc: 'Garis diagonal ganda & kap balap' },
  { id: 'flame', label: 'Petir', desc: 'Kilatan tajam melesat dari haluan' },
  { id: 'checkered', label: 'Catur GP', desc: 'Bendera finis di sisi buritan' },
  { id: 'carbon_sport', label: 'Karbon', desc: 'Serat karbon gelap dengan lis tajam' },
];

export const LIVERY_COLOR_PALETTE: { name: string; hex: string }[] = [
  { name: 'Biru Muda', hex: '#38bdf8' },
  { name: 'Biru Tua', hex: '#1d4ed8' },
  { name: 'Putih Mutiara', hex: '#f8fafc' },
  { name: 'Merah Balap', hex: '#dc2626' },
  { name: 'Orange Corse', hex: '#f97316' },
  { name: 'Kuning Emas', hex: '#eab308' },
  { name: 'Hijau Neon', hex: '#22c55e' },
  { name: 'Toska Laut', hex: '#14b8a6' },
  { name: 'Ungu Kuromi', hex: '#7e22ce' },
  { name: 'Pink Sport', hex: '#ec4899' },
  { name: 'Abu Titanium', hex: '#475569' },
  { name: 'Hitam Carbon', hex: '#111827' },
];

export const DEFAULT_CUSTOM_LIVERY: BoatCustomLivery = {
  pattern: 'default',
  primaryColor: '',
  secondaryColor: '',
  accentColor: '',
  customText: '',
  raceNumber: '',
};

export function getBoatLivery(profile: SaveProfile, boatId: string): BoatCustomLivery {
  const saved = profile.boatLiveries?.[boatId];
  if (saved) {
    return {
      ...DEFAULT_CUSTOM_LIVERY,
      ...saved,
    };
  }
  const legacyColor = profile.boatColors?.[boatId] ?? '';
  if (legacyColor) {
    return {
      ...DEFAULT_CUSTOM_LIVERY,
      pattern: 'solid',
      primaryColor: legacyColor,
    };
  }
  return { ...DEFAULT_CUSTOM_LIVERY };
}

export function hasCustomLiveryChanges(livery?: BoatCustomLivery | null): boolean {
  if (!livery) return false;
  return (
    livery.pattern !== 'default' ||
    livery.primaryColor.trim().length > 0 ||
    livery.secondaryColor.trim().length > 0 ||
    livery.accentColor.trim().length > 0 ||
    livery.customText.trim().length > 0 ||
    livery.raceNumber.trim().length > 0
  );
}

export const CAREER_EVENTS: CareerEventSpec[] = [
  {
    id: 'career_1_sunrise',
    title: 'Piala Pagi Kandangmas',
    subtitle: '2 Putaran · Kabut Pagi · Pemula',
    mode: 'career',
    laps: 2,
    difficulty: 'easy',
    timeOfDay: 'morning',
    weather: 'sunny',
    rewardFirst: 2200,
    rewardSecond: 1300,
    rewardThird: 750,
  },
  {
    id: 'career_2_dam_sprint',
    title: 'Sprint BENDUNG LOGUNG',
    subtitle: '3 Putaran · Siang Cerah · Normal',
    mode: 'career',
    laps: 3,
    difficulty: 'normal',
    timeOfDay: 'afternoon',
    weather: 'sunny',
    rewardFirst: 3600,
    rewardSecond: 2100,
    rewardThird: 1200,
  },
  {
    id: 'career_3_sunset_cup',
    title: 'Kejuaraan Senja Muria',
    subtitle: '3 Putaran · Matahari Terbenam · Menantang',
    mode: 'career',
    laps: 3,
    difficulty: 'hard',
    timeOfDay: 'sunset',
    weather: 'cloudy',
    rewardFirst: 5200,
    rewardSecond: 3100,
    rewardThird: 1800,
  },
  {
    id: 'career_4_monsoon',
    title: 'Tantangan Hujan Tropis',
    subtitle: '3 Putaran · Hujan & Ombak · Hard',
    mode: 'career',
    laps: 3,
    difficulty: 'hard',
    timeOfDay: 'afternoon',
    weather: 'rain',
    rewardFirst: 6800,
    rewardSecond: 4000,
    rewardThird: 2400,
  },
  {
    id: 'career_5_night_finals',
    title: 'Grand Final Malam Kudus',
    subtitle: '3 Putaran · Malam Berbintang · Expert',
    mode: 'career',
    laps: 3,
    difficulty: 'expert',
    timeOfDay: 'night',
    weather: 'sunny',
    rewardFirst: 9500,
    rewardSecond: 5800,
    rewardThird: 3400,
  },
];

const TRACK_ZONES = [
  'Teluk Kandangmas',
  'BENDUNG LOGUNG Utama',
  'Lembah Gunung Muria',
  'Perairan Tengah BENDUNG LOGUNG',
  'Dermaga Wisata Timur',
  'Tanjung Angin Utara',
  'Selat Ombak Kudus',
  'Muara Sungai Logung',
  'Lintasan Tribun Utama',
  'Arena Grand Final Muria',
];

const TRACK_STYLES = [
  'Sprint',
  'Sirkuit',
  'Tantangan',
  'Kejuaraan',
  'Piala',
  'Maraton',
  'Grand Prix',
  'Derby',
  'Duel',
  'Seri Utama',
];

const TIME_CYCLE: TimeOfDay[] = ['morning', 'afternoon', 'sunset', 'night'];
const WEATHER_CYCLE: WeatherType[] = ['sunny', 'sunny', 'cloudy', 'rain'];

const TIME_LABEL_ID: Record<TimeOfDay, string> = {
  morning: 'Pagi',
  afternoon: 'Siang',
  sunset: 'Senja',
  night: 'Malam',
};

const WEATHER_LABEL_ID: Record<WeatherType, string> = {
  sunny: 'Cerah',
  cloudy: 'Berawan',
  rain: 'Hujan',
};

export const TRACK_CATALOG: TrackSpec[] = Array.from({ length: 100 }, (_, idx) => {
  const id = idx + 1;
  const tier: TrackTier =
    id <= 20
      ? 'Pemula'
      : id <= 40
      ? 'Amatir'
      : id <= 60
      ? 'Pro'
      : id <= 80
      ? 'Master'
      : 'Legenda';

  const difficulty: AiDifficulty =
    id <= 20 ? 'easy' : id <= 45 ? 'normal' : id <= 75 ? 'hard' : 'expert';

  const laps = id <= 10 ? 2 : id <= 70 ? (id % 5 === 0 ? 4 : 3) : id % 4 === 0 ? 4 : 3;
  const timeOfDay = TIME_CYCLE[idx % TIME_CYCLE.length];
  const weather = WEATHER_CYCLE[(idx + Math.floor(idx / 4)) % WEATHER_CYCLE.length];

  const zone = TRACK_ZONES[idx % TRACK_ZONES.length];
  const style = TRACK_STYLES[Math.floor(idx / 10) % TRACK_STYLES.length];
  const name = id === 100 ? 'Grand Final Legenda Logung' : `${style} ${zone}`;

  // Track 1 is unlocked by default; Track 2..100 require wins + coins earned from races
  const requiredWins = id === 1 ? 0 : id - 1;
  const unlockCost = id === 1 ? 0 : Math.round((500 + (id - 1) * 350) / 100) * 100;

  const rewardFirst = Math.round((1500 + (id - 1) * 380) / 50) * 50;
  const rewardSecond = Math.round((rewardFirst * 0.62) / 50) * 50;
  const rewardThird = Math.round((rewardFirst * 0.36) / 50) * 50;

  return {
    id,
    name,
    subtitle: `${laps} Putaran · ${TIME_LABEL_ID[timeOfDay]} · ${WEATHER_LABEL_ID[weather]}`,
    tier,
    laps,
    difficulty,
    timeOfDay,
    weather,
    requiredWins,
    unlockCost,
    rewardFirst,
    rewardSecond,
    rewardThird,
  };
});

export function getTrackById(id: number): TrackSpec {
  return TRACK_CATALOG.find((t) => t.id === id) ?? TRACK_CATALOG[0];
}

export function formatKoin(val: number): string {
  return `${val.toLocaleString('id-ID')} Koin`;
}

export const DEFAULT_UPGRADES: BoatUpgradeLevels = {
  topSpeed: 0,
  acceleration: 0,
  handling: 0,
  stability: 0,
  nitro: 0,
};

function isTouchDeviceDefault(): boolean {
  if (typeof window === 'undefined') return false;
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}

export const DEFAULT_HUD_LAYOUT: HudLayoutConfig = {
  map: { x: 0, y: 0, scale: 1.0, opacity: 0.92, visible: true },
  topButtons: { x: 0, y: 0, scale: 1.0, opacity: 0.95, visible: true },
  raceInfo: { x: 0, y: 0, scale: 1.0, opacity: 0.95, visible: true },
  speedometer: { x: 0, y: 0, scale: 1.0, opacity: 0.95, visible: true },
  steer: { x: 0, y: 0, scale: 1.0, opacity: 0.85, visible: true },
  pedals: { x: 0, y: 0, scale: 1.0, opacity: 0.85, visible: true },
};

export function cloneDefaultHudLayout(): HudLayoutConfig {
  return {
    map: { ...DEFAULT_HUD_LAYOUT.map },
    topButtons: { ...DEFAULT_HUD_LAYOUT.topButtons },
    raceInfo: { ...DEFAULT_HUD_LAYOUT.raceInfo },
    speedometer: { ...DEFAULT_HUD_LAYOUT.speedometer },
    steer: { ...DEFAULT_HUD_LAYOUT.steer },
    pedals: { ...DEFAULT_HUD_LAYOUT.pedals },
  };
}

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsQuality: 'ultra',
  fpsLimit: 60,
  waterReflection: true,
  shadowsEnabled: true,
  timeOfDay: 'afternoon',
  weather: 'sunny',

  masterVolume: 0.78,
  musicVolume: 0.42,
  engineVolume: 0.85,
  sfxVolume: 0.85,
  musicEnabled: true,
  commentatorEnabled: true,
  commentatorVolume: 0.95,

  controlScheme: 'buttons',
  showTouchControls: isTouchDeviceDefault(),
  steeringSensitivity: 1.0,
  buttonOpacity: 0.82,
  buttonScale: 1.0,
  swapTouchSides: false,
  steerOffsetX: 0,
  steerOffsetY: 0,
  pedalOffsetX: 0,
  pedalOffsetY: 0,
  hudLayout: cloneDefaultHudLayout(),
  invertSteering: false,
  autoAccelerate: false,
  vibrationEnabled: true,

  aiDifficulty: 'normal',
  speedUnit: 'kmh',
};

const PROFILE_STORAGE_KEY = 'logung_race_dolphin_studio_profile_v2';

export function getDefaultProfile(): SaveProfile {
  const randSuffix = Math.floor(100 + Math.random() * 899);
  return {
    playerName: `Kapten ${randSuffix}`,
    currency: 2500,
    dailyRewardLastDate: null,
    unlockedBoatIds: BOAT_CATALOG.map((b) => b.id),
    selectedBoatId: BOAT_CATALOG[0].id,
    boatColors: {},
    boatLiveries: {},
    boatUpgrades: {},
    completedCareerIds: [],
    unlockedTrackIds: [1],
    selectedTrackId: 1,
    completedTrackIds: [],
    achievements: [],
    bestLapMs: null,
    bestRaceMs: null,
    wins: 0,
    racesCompleted: 0,
    settings: {
      ...DEFAULT_SETTINGS,
      hudLayout: cloneDefaultHudLayout(),
    },
  };
}

export function loadProfile(): SaveProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return getDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<SaveProfile>;
    const def = getDefaultProfile();
    const allBoatIds = BOAT_CATALOG.map((b) => b.id);
    const validSelected =
      parsed.selectedBoatId && allBoatIds.includes(parsed.selectedBoatId)
        ? parsed.selectedBoatId
        : allBoatIds[0];
    const unlockedTrackIds = Array.from(
      new Set([
        1,
        ...(Array.isArray(parsed.unlockedTrackIds)
          ? parsed.unlockedTrackIds.filter((id) => Number.isInteger(id) && id >= 1 && id <= 100)
          : []),
      ])
    ).sort((a, b) => a - b);
    const selectedTrackId =
      typeof parsed.selectedTrackId === 'number' && unlockedTrackIds.includes(parsed.selectedTrackId)
        ? parsed.selectedTrackId
        : 1;
    const completedTrackIds = Array.isArray(parsed.completedTrackIds)
      ? Array.from(
          new Set(
            parsed.completedTrackIds.filter((id) => Number.isInteger(id) && id >= 1 && id <= 100)
          )
        ).sort((a, b) => a - b)
      : [];

    const rawLayout = parsed.settings?.hudLayout;
    const hydratedLayout: HudLayoutConfig = {
      map: { ...DEFAULT_HUD_LAYOUT.map, ...(rawLayout?.map ?? {}) },
      topButtons: { ...DEFAULT_HUD_LAYOUT.topButtons, ...(rawLayout?.topButtons ?? {}) },
      raceInfo: { ...DEFAULT_HUD_LAYOUT.raceInfo, ...(rawLayout?.raceInfo ?? {}) },
      speedometer: { ...DEFAULT_HUD_LAYOUT.speedometer, ...(rawLayout?.speedometer ?? {}) },
      steer: { ...DEFAULT_HUD_LAYOUT.steer, ...(rawLayout?.steer ?? {}) },
      pedals: { ...DEFAULT_HUD_LAYOUT.pedals, ...(rawLayout?.pedals ?? {}) },
    };

    return {
      ...def,
      ...parsed,
      playerName:
        typeof parsed.playerName === 'string' && parsed.playerName.trim().length > 0
          ? parsed.playerName.trim().slice(0, 18)
          : def.playerName,
      selectedBoatId: validSelected,
      unlockedBoatIds: Array.from(new Set([...allBoatIds, ...(parsed.unlockedBoatIds ?? [])])),
      boatColors: parsed.boatColors ?? {},
      boatLiveries: parsed.boatLiveries ?? {},
      boatUpgrades: parsed.boatUpgrades ?? {},
      completedCareerIds: Array.isArray(parsed.completedCareerIds) ? parsed.completedCareerIds : [],
      unlockedTrackIds,
      selectedTrackId,
      completedTrackIds,
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
        hudLayout: hydratedLayout,
      },
    };
  } catch {
    return getDefaultProfile();
  }
}

export function saveProfile(profile: SaveProfile): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function getBoatSpecById(id: string): BoatClassSpec {
  return BOAT_CATALOG.find((b) => b.id === id) ?? BOAT_CATALOG[0];
}

export function getBoatUpgrades(profile: SaveProfile, boatId: string): BoatUpgradeLevels {
  return {
    ...DEFAULT_UPGRADES,
    ...(profile.boatUpgrades[boatId] ?? {}),
  };
}

export function getUpgradeCost(currentLevel: number): number {
  return 900 + currentLevel * 750;
}

export function computeEffectiveStats(spec: BoatClassSpec, upg: BoatUpgradeLevels) {
  return {
    topSpeed: Math.min(100, spec.baseTopSpeed + upg.topSpeed * 3.5),
    acceleration: Math.min(100, spec.baseAcceleration + upg.acceleration * 3.5),
    handling: Math.min(100, spec.baseHandling + upg.handling * 3.2),
    stability: Math.min(100, spec.baseStability + upg.stability * 3.0),
    nitro: Math.min(100, spec.baseNitro + upg.nitro * 3.6),
  };
}

export function getTodayDateString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}
