import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GraphicsQuality, TimeOfDay, WeatherType } from './gameStore';

export interface CinematicVisualInput {
  time: number;
  speedRatio: number; // 0..1+
  isBoosting: boolean;
  splashIntensity: number; // 0..1
  cameraMode: string;
  sunDirection?: THREE.Vector3;
}

/**
 * Maximum Photorealism Filmic Post-Processing Pass:
 * 1. Real Refractive Camera-Lens Water Droplets (high-speed bow spray & tropical rain refraction + specular rims)
 * 2. Screen-Space Optical Sun Corona & Subtle Anamorphic Horizon Lens Glare
 * 3. Adaptive Contrast Micro-Sharpening (CAS-style 4K crispness on ripples, hills & boat decals)
 * 4. Subtle High-Speed Peripheral Chromatic Dispersion
 * 5. Cinema Filmic S-Curve + Split-Tone Atmospheric Grading + Anti-Banding Film Dither
 * Runs in linear HDR space right before OutputPass (ACESFilmic + sRGB).
 */
const PhotorealFilmicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uTime: { value: 0 },
    uSpeedRatio: { value: 0 },
    uBoost: { value: 0 },
    uSplash: { value: 0 },
    uRain: { value: 0 },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.11 },
    uWarmth: { value: 0.03 },
    uShadowTint: { value: new THREE.Color('#0c1f2e') },
    uHighlightTint: { value: new THREE.Color('#fff6e8') },
    uVignette: { value: 0.20 },
    uSharpen: { value: 0.30 },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.7) },
    uSunVis: { value: 0.0 },
    uSunFlareColor: { value: new THREE.Color('#ffebc2') },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uTime;
    uniform float uSpeedRatio;
    uniform float uBoost;
    uniform float uSplash;
    uniform float uRain;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uWarmth;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uVignette;
    uniform float uSharpen;
    uniform vec2 uSunScreenPos;
    uniform float uSunVis;
    uniform vec3 uSunFlareColor;

    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    // Regular hexagonal cinema aperture bokeh SDF with subtle optical edge brightening
    float hexBokeh(vec2 p, float radius, float soft) {
      vec2 q = abs(p);
      float d = max(q.x * 0.8660254 + q.y * 0.5, q.y);
      float fill = 1.0 - smoothstep(radius - soft, radius + soft, d);
      float rim = smoothstep(radius * 0.55, radius * 0.94, d) * fill;
      return fill * (0.48 + 0.78 * rim);
    }

    void main() {
      vec2 uv = vUv;
      vec2 center = uv - 0.5;
      float dist = length(center);
      float aspect = uResolution.x / max(uResolution.y, 1.0);

      // 1. True Refractive Water Droplets on Camera Lens (high-speed spray or tropical rain)
      float wetLens = clamp(uSplash * 0.92 + uRain * 0.72, 0.0, 1.0);
      float dropletRimGlow = 0.0;
      if (wetLens > 0.05) {
        vec2 gridScale = vec2(11.0 * aspect * 0.6, 7.5);
        vec2 dropUv = uv * gridScale;
        // Gentle gravity slide during rain
        dropUv.y += uTime * (0.18 + uRain * 0.45);
        vec2 cell = floor(dropUv);
        vec2 f = fract(dropUv) - 0.5;
        float rnd = hash12(cell + floor(uTime * 0.35) * 0.07);
        if (rnd > mix(0.89, 0.77, wetLens)) {
          float jitterX = (fract(rnd * 41.7) - 0.5) * 0.38;
          float jitterY = (fract(rnd * 23.1) - 0.5) * 0.38;
          vec2 dVec = f - vec2(jitterX, jitterY);
          dVec.y *= 0.78; // slightly teardrop-elongated
          float r = 0.08 + fract(rnd * 17.3) * 0.13;
          float d = length(dVec);
          float edgeMask = smoothstep(0.14, 0.58, dist + uRain * 0.28);
          float inside = smoothstep(r, r * 0.22, d) * edgeMask * wetLens;
          if (inside > 0.005) {
            // Physically bend UV inward like a convex liquid micro-lens!
            uv -= normalize(dVec + vec2(0.0001)) * inside * 0.011;
            float rim = smoothstep(r, r * 0.74, d) - smoothstep(r * 0.74, r * 0.46, d);
            float topGlint = smoothstep(0.0, 0.8, -dVec.y / max(r, 0.01));
            dropletRimGlow = (rim * 0.65 + inside * topGlint * 0.35) * edgeMask * wetLens;
          }
        }
      }

      // 2. Subtle high-speed / nitro optical lens chromatic aberration along viewport edges
      float caStrength = (0.00045 + uSpeedRatio * 0.0010 + uBoost * 0.0022) * smoothstep(0.20, 0.84, dist);
      vec2 caOffset = center * caStrength;
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));

      vec3 col;
      if (caStrength > 0.0001) {
        col.r = texture2D(tDiffuse, clamp(uv + caOffset, 0.001, 0.999)).r;
        col.g = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).g;
        col.b = texture2D(tDiffuse, clamp(uv - caOffset, 0.001, 0.999)).b;
      } else {
        col = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb;
      }

      // 3. Adaptive Contrast Sharpening (CAS-style unsharp micro-clarity so textures, stone, wood & ripples pop crisply)
      if (uSharpen > 0.01) {
        vec3 n = texture2D(tDiffuse, clamp(uv + vec2(0.0, texel.y), 0.001, 0.999)).rgb;
        vec3 s = texture2D(tDiffuse, clamp(uv - vec2(0.0, texel.y), 0.001, 0.999)).rgb;
        vec3 e = texture2D(tDiffuse, clamp(uv + vec2(texel.x, 0.0), 0.001, 0.999)).rgb;
        vec3 w = texture2D(tDiffuse, clamp(uv - vec2(texel.x, 0.0), 0.001, 0.999)).rgb;
        vec3 avg = (n + s + e + w) * 0.25;
        vec3 detail = col - avg;
        // Adaptive clamp protects edges from halos while crisping fine terrain, stone, wood & water textures
        col += clamp(detail, vec3(-0.14), vec3(0.14)) * uSharpen;
        col = max(col, vec3(0.0));
      }

      // Add crisp specular skylight glint on refractive lens droplets
      if (dropletRimGlow > 0.001) {
        col += mix(vec3(0.22, 0.30, 0.36), uSunFlareColor * 0.36, 0.45) * dropletRimGlow;
      }

      // 4. Soft Filmic Highlight Compression Knee (eliminates harsh blown-out whites on sky, limestone & water)
      vec3 overBright = max(vec3(0.0), col - vec3(0.82));
      col = col - overBright * (overBright / (overBright + vec3(0.65))) * 0.58;

      // 5. Subtle, Eye-Comfortable Cinema Optical Sun Lens Flare on Monitor
      if (uSunVis > 0.005) {
        vec2 toSun = vUv - uSunScreenPos;
        vec2 toSunAsp = vec2(toSun.x * aspect, toSun.y);
        float sunDist = length(toSunAsp);
        float sunAngle = atan(toSunAsp.y, toSunAsp.x);

        // Optical reflection axis from sun through monitor center (0.5, 0.5)
        vec2 axis = vec2(0.5) - uSunScreenPos;

        // 5a. Very gentle solar aureole + delicate 6-blade aperture starburst (no blinding center blob)
        float coreHalo = exp(-sunDist * 8.0) * 0.065 + exp(-sunDist * 2.8) * 0.025;
        float starRot = sunAngle + uSunScreenPos.x * 0.55 + uSunScreenPos.y * 0.35;
        float spike6 = pow(abs(cos(starRot * 3.0)), 28.0);
        float spikeSub = pow(abs(cos(starRot * 6.0 + 0.52)), 42.0) * 0.38;
        float starburst = (spike6 + spikeSub) * exp(-sunDist * 4.4) * smoothstep(0.012, 0.045, sunDist) * 0.16;

        // 5b. Subtle Anamorphic Horizontal Lens Streak (soft translucent warm-to-cyan shimmer)
        float streakTight = exp(-abs(toSun.y) * 64.0) * exp(-abs(toSun.x) * 2.4);
        float streakWide = exp(-abs(toSun.y) * 18.0) * exp(-abs(toSun.x) * 3.8);
        vec3 streakCol = mix(uSunFlareColor * 0.92, vec3(0.42, 0.78, 0.98), smoothstep(0.08, 0.44, abs(toSun.x))) *
                         (streakTight * 0.15 + streakWide * 0.04);

        // 5c. Faint Prismatic Spectral Corona Arc near the sun
        float arcR = exp(-pow((sunDist - 0.19) * 26.0, 2.0));
        float arcG = exp(-pow((sunDist - 0.178) * 28.0, 2.0));
        float arcB = exp(-pow((sunDist - 0.166) * 26.0, 2.0));
        vec3 sunRainbowArc = vec3(arcR * 0.95, arcG * 0.85, arcB * 1.05) * 0.032;

        // 5d. Delicate Multi-Element Optical Lens Ghosts marching diagonally across the monitor
        vec2 g1Pos = uSunScreenPos + axis * 0.38;
        vec2 g1P = vec2((vUv.x - g1Pos.x) * aspect, vUv.y - g1Pos.y);
        float g1 = hexBokeh(g1P, 0.040, 0.014);

        vec2 g2Pos = uSunScreenPos + axis * 0.74;
        vec2 g2P = vec2((vUv.x - g2Pos.x) * aspect, vUv.y - g2Pos.y);
        float g2 = hexBokeh(g2P, 0.064, 0.016);

        vec2 g3Pos = uSunScreenPos + axis * 1.24;
        vec2 g3P = vec2((vUv.x - g3Pos.x) * aspect, vUv.y - g3Pos.y);
        float g3D = length(g3P);
        float rRing = exp(-pow((g3D - 0.122) * 36.0, 2.0));
        float gRing = exp(-pow((g3D - 0.112) * 38.0, 2.0));
        float bRing = exp(-pow((g3D - 0.102) * 36.0, 2.0));
        vec3 rainbowHalo = vec3(rRing * 1.0, gRing * 0.88, bRing * 1.12) * 0.11;

        vec2 g4Pos = uSunScreenPos + axis * 1.54;
        vec2 g4P = vec2((vUv.x - g4Pos.x) * aspect, vUv.y - g4Pos.y);
        float g4 = hexBokeh(g4P, 0.054, 0.010);

        vec2 g5Pos = uSunScreenPos + axis * 1.82;
        vec2 g5P = vec2((vUv.x - g5Pos.x) * aspect, vUv.y - g5Pos.y);
        float g5 = exp(-dot(g5P, g5P) * 145.0);

        vec2 g6Pos = uSunScreenPos + axis * 2.08;
        vec2 g6P = vec2((vUv.x - g6Pos.x) * aspect, vUv.y - g6Pos.y);
        float g6 = hexBokeh(g6P, 0.022, 0.006);

        vec2 g7Pos = uSunScreenPos + axis * 2.32;
        vec2 g7P = vec2((vUv.x - g7Pos.x) * aspect, vUv.y - g7Pos.y);
        float g7D = length(g7P);
        float g7Ring = exp(-pow((g7D - 0.155) * 24.0, 2.0));

        vec2 g8Pos = uSunScreenPos - axis * 0.28;
        vec2 g8P = vec2((vUv.x - g8Pos.x) * aspect, vUv.y - g8Pos.y);
        float g8 = hexBokeh(g8P, 0.020, 0.007);

        vec3 flareCol = vec3(0.0);
        flareCol += uSunFlareColor * (coreHalo + starburst);
        flareCol += streakCol + sunRainbowArc;
        flareCol += mix(uSunFlareColor, vec3(1.0, 0.84, 0.45), 0.45) * g1 * 0.075;
        flareCol += mix(uSunFlareColor, vec3(0.88, 0.94, 0.62), 0.35) * g2 * 0.070;
        flareCol += rainbowHalo;
        flareCol += vec3(0.34, 0.88, 0.78) * g4 * 0.095;
        flareCol += mix(uSunFlareColor, vec3(0.96, 0.54, 0.66), 0.52) * g5 * 0.075;
        flareCol += vec3(0.98, 0.84, 0.46) * g6 * 0.105;
        flareCol += mix(uSunFlareColor, vec3(0.48, 0.76, 0.96), 0.55) * g7Ring * 0.055;
        flareCol += vec3(0.62, 0.90, 0.96) * g8 * 0.065;

        // Eye-comfort limiter: attenuate flare over already-bright sky/sun pixels & enforce soft luminance cap
        float bgLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        float safeMask = 1.0 - smoothstep(0.48, 1.05, bgLuma) * 0.58;
        flareCol *= uSunVis * safeMask;
        flareCol = flareCol / (vec3(1.0) + flareCol * 2.2);
        col += flareCol;
      }

      // 6. Photorealistic Split-Tone Filmic Color Grading (deep marine shadows + comfortable natural highlights)
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = 1.0 - smoothstep(0.0, 0.38, lum);
      float highMask = smoothstep(0.48, 1.35, lum);

      // Balanced midtone contrast S-curve in linear HDR space
      col = mix(vec3(0.18), col, uContrast);
      col = max(col, vec3(0.0));

      // Split-tone atmospheric tinting
      col = mix(col, col * (0.88 + uShadowTint * 0.40), shadowMask * 0.30);
      col = mix(col, col * uHighlightTint, highMask * 0.16);

      // Subtle color-temperature warmth shift (sunset golden / morning sunlit / night cool)
      col.r *= 1.0 + uWarmth * 0.42;
      col.b *= 1.0 - uWarmth * 0.36;

      // Natural perceptual vibrance/saturation (protects skin/sky from clipping)
      float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float currSat = (maxC - minC) / max(maxC, 0.001);
      float adaptiveSat = mix(uSaturation, 1.0 + (uSaturation - 1.0) * 0.55, smoothstep(0.45, 0.9, currSat));
      col = mix(vec3(l2), col, adaptiveSat);

      // 6. Subtle optical cinema lens vignette (tightens gently at extreme boost speeds)
      float vigStrength = uVignette + uBoost * 0.09 + uSpeedRatio * 0.035;
      float vig = 1.0 - smoothstep(0.48, 1.10, dist * 1.16) * vigStrength;
      col *= vig;

      // Ultra-fine triangular filmic dither to eliminate 8-bit sky gradient banding completely
      float grain = (hash12(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) * 0.0042;
      col = max(col + vec3(grain), vec3(0.0));

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

interface SkyIblPalette {
  zenith: string;
  midSky: string;
  horizon: string;
  ground: string;
  waterBounce: string;
  sunColor: string;
  sunDir: [number, number, number];
  sunStrength: number;
  cloudTint: string;
  cloudCoverage: number;
  envIntensity: number;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  contrast: number;
  saturation: number;
  warmth: number;
  shadowTint: string;
  highlightTint: string;
  vignette: number;
  sunFlareColor: string;
  sunFlareStrength: number;
  rainLevel: number;
}

function getOutdoorPalette(timeOfDay: TimeOfDay, weather: WeatherType): SkyIblPalette {
  const p: SkyIblPalette = {
    zenith: '#1452a6',
    midSky: '#3b88cc',
    horizon: '#a3c8de',
    ground: '#1d452e',
    waterBounce: '#0e4858',
    sunColor: '#f5e8cc',
    sunDir: [-185, 108, 155],
    sunStrength: 1.05,
    cloudTint: '#dce6f0',
    cloudCoverage: 0.46,
    envIntensity: 0.48,
    bloomStrength: 0.04,
    bloomThreshold: 1.60,
    bloomRadius: 0.30,
    contrast: 1.08,
    saturation: 1.13,
    warmth: 0.02,
    shadowTint: '#0d2638',
    highlightTint: '#f5efe4',
    vignette: 0.20,
    sunFlareColor: '#f5dfb2',
    sunFlareStrength: 0.48,
    rainLevel: 0.0,
  };

  if (timeOfDay === 'morning') {
    p.zenith = '#1e66a8';
    p.midSky = '#619bc7';
    p.horizon = '#dec8ab';
    p.ground = '#244a33';
    p.waterBounce = '#16525e';
    p.sunColor = '#f2d39c';
    p.sunDir = [210, 86, 135];
    p.sunStrength = 1.15;
    p.cloudTint = '#e6d8c4';
    p.envIntensity = 0.46;
    p.bloomStrength = 0.05;
    p.bloomThreshold = 1.56;
    p.bloomRadius = 0.32;
    p.contrast = 1.07;
    p.saturation = 1.13;
    p.warmth = 0.06;
    p.shadowTint = '#122e42';
    p.highlightTint = '#f5e7cf';
    p.vignette = 0.21;
    p.sunFlareColor = '#f2cc8f';
    p.sunFlareStrength = 0.52;
  } else if (timeOfDay === 'sunset') {
    // Reddish-crimson tropical dusk over Gunung Muria & Bendung Logung
    p.zenith = '#2c1d4a';
    p.midSky = '#a83c4c';
    p.horizon = '#e85d46';
    p.ground = '#2e2b30';
    p.waterBounce = '#4f2c38';
    p.sunColor = '#ff8a58';
    p.sunDir = [-235, 52, 95];
    p.sunStrength = 1.35;
    p.cloudTint = '#f08672';
    p.envIntensity = 0.50;
    p.bloomStrength = 0.08;
    p.bloomThreshold = 1.44;
    p.bloomRadius = 0.38;
    p.contrast = 1.09;
    p.saturation = 1.15;
    p.warmth = 0.10;
    p.shadowTint = '#221536';
    p.highlightTint = '#f5c2b0';
    p.vignette = 0.23;
    p.sunFlareColor = '#ff7e52';
    p.sunFlareStrength = 0.56;
  } else if (timeOfDay === 'night') {
    p.zenith = '#0b1938';
    p.midSky = '#1b3668';
    p.horizon = '#355c96';
    p.ground = '#182c42';
    p.waterBounce = '#13314f';
    p.sunColor = '#bdd8ff';
    p.sunDir = [165, 120, 175];
    p.sunStrength = 1.35;
    p.cloudTint = '#466596';
    p.envIntensity = 0.64;
    p.bloomStrength = 0.20;
    p.bloomThreshold = 0.98;
    p.bloomRadius = 0.44;
    p.contrast = 1.09;
    p.saturation = 1.08;
    p.warmth = -0.08;
    p.shadowTint = '#0b1e3d';
    p.highlightTint = '#cbe0fa';
    p.vignette = 0.24;
    p.sunFlareColor = '#a6c8f5';
    p.sunFlareStrength = 0.32;
  }

  if (weather === 'cloudy') {
    p.sunStrength *= 0.34;
    p.cloudCoverage = 0.84;
    p.envIntensity *= 0.86;
    p.bloomStrength *= 0.62;
    p.saturation *= 0.90;
    p.contrast *= 0.99;
    p.sunFlareStrength *= 0.30;
    if (timeOfDay !== 'night') {
      p.zenith = '#5f798f';
      p.midSky = '#88a0b2';
      p.horizon = '#b6c7d2';
    }
  } else if (weather === 'rain') {
    p.sunStrength *= 0.18;
    p.cloudCoverage = 0.96;
    p.envIntensity *= 0.76;
    p.bloomStrength *= 0.56;
    p.saturation *= 0.85;
    p.contrast = 1.09;
    p.vignette += 0.07;
    p.sunFlareStrength = 0.0;
    p.rainLevel = 0.92;
    if (timeOfDay !== 'night') {
      p.zenith = '#384b5c';
      p.midSky = '#546878';
      p.horizon = '#7a8f9f';
    }
  }

  return p;
}

export class CinematicRendererPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;

  private readonly pmrem: THREE.PMREMGenerator;
  private readonly iblScene: THREE.Scene;
  private readonly iblUniforms: {
    uZenith: { value: THREE.Color };
    uMidSky: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGround: { value: THREE.Color };
    uWaterBounce: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunStrength: { value: number };
    uCloudTint: { value: THREE.Color };
    uCloudCoverage: { value: number };
  };
  private readonly iblGeo: THREE.BufferGeometry;
  private readonly iblMat: THREE.ShaderMaterial;
  private currentEnvRT: THREE.WebGLRenderTarget | null = null;

  private composer: EffectComposer | null = null;
  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private postEnabled = false;
  private baseBloomStrength = 0.22;
  private baseSharpen = 0.30;
  private sunFlareMax = 0.48;
  private sunFlareColorHex = '#f5dfb2';
  private smoothSunVis = 0;
  private sunScreenX = 0.5;
  private sunScreenY = 0.75;
  private smoothSunX = 0.5;
  private smoothSunY = 0.75;
  private hasSunLock = false;

  // Zero-GC scratch vectors for optical sun projection
  private readonly tmpSunWorld = new THREE.Vector3();
  private readonly tmpSunNdc = new THREE.Vector3();
  private readonly tmpCamFwd = new THREE.Vector3();
  private readonly cachedSunDir = new THREE.Vector3(-185, 108, 155).normalize();

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    isSoftwareGl: boolean,
    quality: GraphicsQuality
  ) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.isSoftwareGl = isSoftwareGl;

    // 1. Procedural HDR Outdoor Tropical Sky-Dome + Gunung Muria Silhouette IBL Scene
    //    Runs on BOTH GPU and Software WebGL so PBR chrome, glass & water reflections match 100%!
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileCubemapShader();

    this.iblScene = new THREE.Scene();
    this.iblUniforms = {
      uZenith: { value: new THREE.Color('#145ec2') },
      uMidSky: { value: new THREE.Color('#469fe8') },
      uHorizon: { value: new THREE.Color('#c5e5f8') },
      uGround: { value: new THREE.Color('#204c33') },
      uWaterBounce: { value: new THREE.Color('#115669') },
      uSunColor: { value: new THREE.Color('#fff5dc') },
      uSunDir: { value: new THREE.Vector3(-185, 108, 155).normalize() },
      uSunStrength: { value: 2.3 },
      uCloudTint: { value: new THREE.Color('#ffffff') },
      uCloudCoverage: { value: 0.46 },
    };

    this.iblGeo = new THREE.SphereGeometry(20, 40, 28);
    this.iblMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.iblUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uZenith;
        uniform vec3 uMidSky;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        uniform vec3 uWaterBounce;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uSunStrength;
        uniform vec3 uCloudTint;
        uniform float uCloudCoverage;
        varying vec3 vDir;

        void main() {
          vec3 d = normalize(vDir);
          float y = d.y;

          vec3 col;
          if (y >= 0.0) {
            float t1 = smoothstep(0.0, 0.26, y);
            float t2 = smoothstep(0.18, 0.86, y);
            col = mix(uHorizon, uMidSky, t1);
            col = mix(col, uZenith, t2);

            // Soft bright HDR tropical cumulus cloud banks so hull gelcoat & chrome reflect crisp clouds
            float c1 = sin(d.x * 5.2 + d.z * 3.8) * cos(d.z * 4.4 - d.x * 2.7);
            float c2 = sin(d.x * 10.5 - d.z * 8.2 + 1.4) * 0.5;
            float c3 = cos(d.x * 18.0 + d.z * 14.0) * 0.22;
            float cloudMask = smoothstep(0.16, 0.66, 0.5 + (c1 + c2 + c3) * 0.40) *
                              smoothstep(0.04, 0.24, y) * (1.0 - smoothstep(0.56, 0.94, y));
            col = mix(col, uCloudTint * 1.10, cloudMask * uCloudCoverage * 0.58);

            // Subtle distant Gunung Muria volcanic skyline silhouette along northern horizon (+Z)
            float northArc = smoothstep(-0.15, 0.72, d.z);
            float ridgeH = (0.04 + 0.075 * northArc + 0.025 * sin(d.x * 9.0 + d.z * 5.0)) * (0.55 + 0.45 * northArc);
            float hillMask = 1.0 - smoothstep(ridgeH - 0.015, ridgeH + 0.02, y);
            col = mix(col, mix(uGround * 1.05, uHorizon * 0.62, 0.45), hillMask * 0.78);

            // Soft HDR solar reflection disc (gentle natural highlights without bright mirror glare)
            vec3 sDir = normalize(uSunDir);
            float sunDot = max(dot(d, sDir), 0.0);
            float halo = pow(sunDot, 11.0) * 0.12 + pow(sunDot, 52.0) * 0.22;
            float disc = pow(sunDot, 320.0) * uSunStrength;
            col += uSunColor * (halo + disc);
          } else {
            // Lower hemisphere: forested shoreline hills near horizon + deep emerald reservoir bounce below
            float tG = smoothstep(0.0, -0.34, y);
            col = mix(uHorizon * 0.70, uGround * 0.92, smoothstep(0.0, -0.13, y));
            col = mix(col, uWaterBounce * 0.88, tG);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.iblScene.add(new THREE.Mesh(this.iblGeo, this.iblMat));

    // Direct native hardware MSAA rendering avoids WebGL2 HalfFloat MSAA / Bloom / CAS temporal flickering
    void width;
    void height;
    void quality;
    this.postEnabled = false;
  }

  public setQuality(_quality: GraphicsQuality): void {
    this.postEnabled = false;
  }

  public applyEnvironment(timeOfDay: TimeOfDay, weather: WeatherType): void {
    const pal = getOutdoorPalette(timeOfDay, weather);

    this.iblUniforms.uZenith.value.set(pal.zenith);
    this.iblUniforms.uMidSky.value.set(pal.midSky);
    this.iblUniforms.uHorizon.value.set(pal.horizon);
    this.iblUniforms.uGround.value.set(pal.ground);
    this.iblUniforms.uWaterBounce.value.set(pal.waterBounce);
    this.iblUniforms.uSunColor.value.set(pal.sunColor);
    this.iblUniforms.uSunDir.value.set(pal.sunDir[0], pal.sunDir[1], pal.sunDir[2]).normalize();
    this.cachedSunDir.copy(this.iblUniforms.uSunDir.value);
    this.iblUniforms.uSunStrength.value = pal.sunStrength;
    this.iblUniforms.uCloudTint.value.set(pal.cloudTint);
    this.iblUniforms.uCloudCoverage.value = pal.cloudCoverage;

    // Generate live outdoor HDR PMREM environment map for ultra-realistic sky/sun/lake reflections
    const nextEnvRT = this.pmrem.fromScene(this.iblScene, 0.028);
    if (this.currentEnvRT) {
      this.currentEnvRT.dispose();
    }
    this.currentEnvRT = nextEnvRT;
    this.scene.environment = nextEnvRT.texture;
    this.scene.environmentIntensity = pal.envIntensity;

    this.baseBloomStrength = pal.bloomStrength;
    this.sunFlareMax = pal.sunFlareStrength;
    this.sunFlareColorHex = pal.sunFlareColor;

    if (this.bloomPass) {
      this.bloomPass.strength = pal.bloomStrength;
      this.bloomPass.threshold = pal.bloomThreshold;
      this.bloomPass.radius = pal.bloomRadius;
    }
    if (this.gradePass) {
      const u = this.gradePass.uniforms;
      u.uContrast.value = pal.contrast;
      u.uSaturation.value = pal.saturation;
      u.uWarmth.value = pal.warmth;
      u.uShadowTint.value.set(pal.shadowTint);
      u.uHighlightTint.value.set(pal.highlightTint);
      u.uVignette.value = pal.vignette;
      u.uSunFlareColor.value.set(pal.sunFlareColor);
      u.uRain.value = pal.rainLevel;
    }
  }

  public resize(width: number, height: number): void {
    if (!this.composer || !this.gradePass || !this.bloomPass) return;
    const pixelRatio = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(
      Math.max(1, Math.floor(width * 0.5)),
      Math.max(1, Math.floor(height * 0.5))
    );
    this.gradePass.uniforms.uResolution.value.set(
      Math.max(1, Math.floor(width * pixelRatio)),
      Math.max(1, Math.floor(height * pixelRatio))
    );
  }

  public isPostEnabled(): boolean {
    return false;
  }

  public getSunFlareState(): {
    x: number;
    y: number;
    vis: number;
    color: string;
    postHandled: boolean;
  } {
    return {
      x: this.smoothSunX,
      y: this.smoothSunY,
      vis: this.smoothSunVis,
      color: this.sunFlareColorHex,
      postHandled: false,
    };
  }

  public render(input: CinematicVisualInput, dt: number): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const visDamp = 1.0 - Math.exp(-safeDt * 3.2);
    const posDamp = 1.0 - Math.exp(-safeDt * 6.5);

    // Project distant solar disc into screen UV space with silky low-pass damping (zero wave-bounce flicker)
    const sunDir = input.sunDirection ?? this.cachedSunDir;
    this.camera.getWorldDirection(this.tmpCamFwd);
    const sunAlign = this.tmpCamFwd.dot(sunDir);
    let targetSunVis = 0;
    if (sunAlign > 0.14 && this.sunFlareMax > 0.01) {
      this.tmpSunWorld.copy(this.camera.position).addScaledVector(sunDir, 1400);
      this.tmpSunNdc.copy(this.tmpSunWorld).project(this.camera);
      const sx = this.tmpSunNdc.x * 0.5 + 0.5;
      const sy = this.tmpSunNdc.y * 0.5 + 0.5;
      this.sunScreenX = sx;
      this.sunScreenY = sy;

      if (!this.hasSunLock) {
        this.smoothSunX = sx;
        this.smoothSunY = sy;
        this.hasSunLock = true;
      } else {
        this.smoothSunX += (sx - this.smoothSunX) * posDamp;
        this.smoothSunY += (sy - this.smoothSunY) * posDamp;
      }

      const edgeDistX = Math.max(0, Math.abs(sx - 0.5) - 0.5);
      const edgeDistY = Math.max(0, Math.abs(sy - 0.5) - 0.5);
      const offscreenDist = Math.max(edgeDistX, edgeDistY);
      const offscreenFade = 1.0 - THREE.MathUtils.smoothstep(offscreenDist, 0.0, 0.42);
      targetSunVis = THREE.MathUtils.smoothstep(sunAlign, 0.16, 0.72) * offscreenFade * this.sunFlareMax;
    } else {
      this.hasSunLock = false;
    }
    this.smoothSunVis += (targetSunVis - this.smoothSunVis) * visDamp;

    // Rock-solid direct native MSAA render (zero HalfFloat FBO / Bloom / Sharpen temporal flickering)
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    if (this.currentEnvRT) {
      this.currentEnvRT.dispose();
      this.currentEnvRT = null;
    }
    this.iblGeo.dispose();
    this.iblMat.dispose();
    this.pmrem.dispose();
    this.bloomPass?.dispose();
    this.renderTarget?.dispose();
    this.composer?.dispose();
  }
}
