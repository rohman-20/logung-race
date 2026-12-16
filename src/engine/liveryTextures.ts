import * as THREE from 'three';

export interface SpeedboatTextureBundle {
  hullSide: { texture: THREE.CanvasTexture; canvas: HTMLCanvasElement; filename: string };
  sideBodon: { texture: THREE.CanvasTexture; canvas: HTMLCanvasElement; filename: string };
  foredeck: { texture: THREE.CanvasTexture; canvas: HTMLCanvasElement; filename: string };
  windshield: { texture: THREE.CanvasTexture; canvas: HTMLCanvasElement; filename: string };
  outboard: { texture: THREE.CanvasTexture; canvas: HTMLCanvasElement; filename: string };
  dashboard: { texture: THREE.CanvasTexture; canvas: HTMLCanvasElement; filename: string };
  contactShadow: THREE.CanvasTexture;
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Paints one clean glossy pearl-white fiberglass hull side band (zero livery/text).
 */
function paintHullSideBand(
  ctx: CanvasRenderingContext2D,
  w: number,
  bandH: number,
  offsetY: number
) {
  ctx.save();
  ctx.translate(0, offsetY);
  ctx.beginPath();
  ctx.rect(0, 0, w, bandH);
  ctx.clip();

  // Clean pearl-white marine fiberglass gelcoat with subtle vertical sheen
  const baseGrad = ctx.createLinearGradient(0, 0, 0, bandH);
  baseGrad.addColorStop(0, '#ffffff');
  baseGrad.addColorStop(0.55, '#f6f8fb');
  baseGrad.addColorStop(0.84, '#ebeef4');
  baseGrad.addColorStop(1, '#dce3ec');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, bandH);

  // Subtle horizontal contour reflection highlight along upper hull shoulder
  const glossGrad = ctx.createLinearGradient(0, bandH * 0.08, 0, bandH * 0.30);
  glossGrad.addColorStop(0, 'rgba(255,255,255,0)');
  glossGrad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  glossGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glossGrad;
  ctx.fillRect(0, bandH * 0.08, w, bandH * 0.22);

  ctx.restore();
}

/**
 * Paints one clean sculpted upper side body ("bodon kanan / kiri") band
 * in plain pearl-white marine gelcoat (zero livery/badges).
 */
function paintSideBodonBand(
  ctx: CanvasRenderingContext2D,
  w: number,
  bandH: number,
  offsetY: number
) {
  ctx.save();
  ctx.translate(0, offsetY);
  ctx.beginPath();
  ctx.rect(0, 0, w, bandH);
  ctx.clip();

  // Clean pearl-white fiberglass gelcoat
  const whiteGrad = ctx.createLinearGradient(0, 0, 0, bandH);
  whiteGrad.addColorStop(0, '#eef2f7');
  whiteGrad.addColorStop(0.42, '#ffffff');
  whiteGrad.addColorStop(0.78, '#f1f5f9');
  whiteGrad.addColorStop(1, '#e2e8f0');
  ctx.fillStyle = whiteGrad;
  ctx.fillRect(0, 0, w, bandH);

  // Subtle shoulder crest specular sheen
  const crestHighlight = ctx.createLinearGradient(0, bandH * 0.44, 0, bandH * 0.64);
  crestHighlight.addColorStop(0, 'rgba(255, 255, 255, 0)');
  crestHighlight.addColorStop(0.5, 'rgba(255, 255, 255, 0.5)');
  crestHighlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = crestHighlight;
  ctx.fillRect(0, bandH * 0.44, w, bandH * 0.20);

  ctx.restore();
}

/**
 * Combined 2048x1024 UV atlas for Port & Starboard sculpted side bodies ("bodon"):
 * - Top half (canvas y=0..512 -> UV v=0.5..1.0): Starboard (+X)
 * - Bottom half (canvas y=512..1024 -> UV v=0.0..0.5): Port (-X)
 */
function buildSideBodonCanvas(): HTMLCanvasElement {
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  paintSideBodonBand(ctx, w, 512, 0);
  paintSideBodonBand(ctx, w, 512, 512);

  return canvas;
}

/**
 * Combined 2048x2048 UV atlas for both hull sides:
 * - Top half (canvas y=0..1024 -> UV v=0.5..1.0): Starboard (+X)
 * - Bottom half (canvas y=1024..2048 -> UV v=0.0..0.5): Port (-X)
 */
function buildHullSideCanvas(): HTMLCanvasElement {
  const w = 2048;
  const h = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  paintHullSideBand(ctx, w, 1024, 0);
  paintHullSideBand(ctx, w, 1024, 1024);

  return canvas;
}

/**
 * Clean pearl-white fiberglass foredeck texture with recessed anchor hatch seam
 * and detailed teak non-slip bow step pad (no livery graphics).
 */
function buildForedeckCanvas(): HTMLCanvasElement {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, size, 0, 0);
  grad.addColorStop(0, '#ebeff5');
  grad.addColorStop(0.5, '#f6f8fb');
  grad.addColorStop(1, '#ffffff');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Center crown highlight along bow ridge
  const ridgeGrad = ctx.createLinearGradient(size * 0.24, 0, size * 0.76, 0);
  ridgeGrad.addColorStop(0, 'rgba(255,255,255,0)');
  ridgeGrad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  ridgeGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = ridgeGrad;
  ctx.fillRect(size * 0.24, 0, size * 0.52, size);

  // Subtle recessed anchor locker hatch seam lines
  ctx.save();
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(size * 0.37, size * 0.37, size * 0.26, size * 0.20, 18);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(size * 0.374, size * 0.374, size * 0.252, size * 0.192, 16);
  ctx.stroke();
  ctx.restore();

  // Detailed tan teak non-slip bow step pad near bow tip
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(size * 0.43, size * 0.14);
  ctx.lineTo(size * 0.57, size * 0.14);
  ctx.lineTo(size * 0.62, size * 0.34);
  ctx.lineTo(size * 0.38, size * 0.34);
  ctx.closePath();
  const teakGrad = ctx.createLinearGradient(size * 0.38, size * 0.14, size * 0.62, size * 0.34);
  teakGrad.addColorStop(0, '#deb26d');
  teakGrad.addColorStop(0.5, '#cf9d52');
  teakGrad.addColorStop(1, '#bd893e');
  ctx.fillStyle = teakGrad;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#8a5f24';
  ctx.stroke();

  // Teak caulking deck seams
  ctx.strokeStyle = 'rgba(62, 39, 10, 0.5)';
  ctx.lineWidth = 3;
  for (let y = size * 0.165; y < size * 0.33; y += 14) {
    ctx.beginPath();
    ctx.moveTo(size * 0.405, y);
    ctx.lineTo(size * 0.595, y);
    ctx.stroke();
  }
  ctx.restore();

  return canvas;
}

/**
 * Glossy jet-black smoked racing windshield texture with bold white "DOLPHIN STUDIO"
 * decal shared across every speedboat.
 */
function buildWindshieldCanvas(): HTMLCanvasElement {
  const w = 2048;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Deep glossy jet-black / smoked navy-charcoal acrylic base
  const glassGrad = ctx.createLinearGradient(0, 0, 0, h);
  glassGrad.addColorStop(0, '#05080f');
  glassGrad.addColorStop(0.35, '#0a111f');
  glassGrad.addColorStop(0.75, '#070c16');
  glassGrad.addColorStop(1, '#04070c');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle smoked-acrylic horizon sheen across curved wings
  const sheenGrad = ctx.createLinearGradient(0, h * 0.08, 0, h * 0.42);
  sheenGrad.addColorStop(0, 'rgba(148, 184, 232, 0.11)');
  sheenGrad.addColorStop(0.5, 'rgba(203, 213, 225, 0.05)');
  sheenGrad.addColorStop(1, 'rgba(148, 184, 232, 0)');
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(0, h * 0.06, w, h * 0.36);

  // Subtle dark-tinted perimeter frit gradient at bottom deck bond line
  const fritGrad = ctx.createLinearGradient(0, h * 0.86, 0, h);
  fritGrad.addColorStop(0, 'rgba(3, 6, 12, 0)');
  fritGrad.addColorStop(1, 'rgba(3, 6, 12, 0.92)');
  ctx.fillStyle = fritGrad;
  ctx.fillRect(0, h * 0.86, w, h * 0.14);

  // Bold white slanted "DOLPHIN STUDIO" windshield lettering reading cleanly left-to-right from the front 3/4 view
  ctx.save();
  ctx.translate(w * 0.5, h * 0.60);
  ctx.scale(-1, 1);
  ctx.font = 'italic 900 94px "Plus Jakarta Sans", "Arial Black", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#070c16';
  ctx.strokeText('DOLPHIN STUDIO', 0, 0, w * 0.44);

  ctx.shadowColor = 'transparent';
  const textGrad = ctx.createLinearGradient(0, -48, 0, 48);
  textGrad.addColorStop(0, '#ffffff');
  textGrad.addColorStop(0.65, '#f1f5f9');
  textGrad.addColorStop(1, '#cbd5e1');
  ctx.fillStyle = textGrad;
  ctx.fillText('DOLPHIN STUDIO', 0, 0, w * 0.44);

  // Crisp subtle accent racing bar underneath "DOLPHIN STUDIO"
  const measuredW = Math.min(w * 0.42, ctx.measureText('DOLPHIN STUDIO').width);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.92)';
  ctx.fillRect(-measuredW * 0.44, 54, measuredW * 0.88, 6);
  ctx.restore();

  return canvas;
}

/**
 * High-resolution 2048x1024 Yamaha E40JMH / 40 Enduro outboard cowling UV atlas
 * matching the attached reference photo:
 * - Zone A (x: 0..1536, y: 0..512,   UV u:0..0.75, v:0.5..1.0): Port (-X) flank (front left, rear right)
 * - Zone B (x: 0..1536, y: 512..1024, UV u:0..0.75, v:0.0..0.5): Starboard (+X) flank (rear left, front right)
 * - Zone C Top (x: 1536..2048, y: 0..512, UV u:0.75..1.0, v:0.5..1.0): Rear (-Z) face with intake recess + bold "40"
 * - Zone C Bot (x: 1536..2048, y: 512..1024, UV u:0.75..1.0, v:0.0..0.5): Clean Yamaha metallic slate-gray top/front
 */
function buildOutboardCanvas(): HTMLCanvasElement {
  const w = 2048;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base Yamaha E40JMH metallic marine blue-gray paint
  const paintBase = (x0: number, y0: number, bw: number, bh: number) => {
    const grad = ctx.createLinearGradient(x0, y0, x0, y0 + bh);
    grad.addColorStop(0, '#727d8b');
    grad.addColorStop(0.28, '#636e7c');
    grad.addColorStop(0.76, '#545e6b');
    grad.addColorStop(1, '#46505c');
    ctx.fillStyle = grad;
    ctx.fillRect(x0, y0, bw, bh);
  };

  paintBase(0, 0, w, h);

  // Helper: Yamaha three-tuning-forks circular emblem
  const drawTuningForkEmblem = (cx: number, cy: number, r: number) => {
    ctx.save();
    ctx.translate(cx, cy);

    // Outer white ring
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = '#242a32';
    ctx.fill();
    ctx.lineWidth = r * 0.14;
    ctx.strokeStyle = '#f8fafc';
    ctx.stroke();

    // Inner thin ring
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
    ctx.lineWidth = r * 0.05;
    ctx.strokeStyle = '#e2e8f0';
    ctx.stroke();

    // 3 crossed tuning forks at 120-degree intervals
    for (let k = 0; k < 3; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI * 2) / 3);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = r * 0.10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, r * 0.72);
      ctx.lineTo(0, -r * 0.20);
      ctx.stroke();

      // Twin fork prongs
      ctx.lineWidth = r * 0.075;
      ctx.beginPath();
      ctx.moveTo(-r * 0.14, -r * 0.70);
      ctx.lineTo(-r * 0.14, -r * 0.22);
      ctx.quadraticCurveTo(0, -r * 0.10, r * 0.14, -r * 0.22);
      ctx.lineTo(r * 0.14, -r * 0.70);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };

  // Paint one flank panel (Port: rearOnRight=true matches photo; Starboard: rearOnRight=false)
  const paintFlank = (offsetY: number, rearOnRight: boolean) => {
    const fw = 1536;
    const fh = 512;
    ctx.save();
    ctx.translate(0, offsetY);
    ctx.beginPath();
    ctx.rect(0, 0, fw, fh);
    ctx.clip();

    paintBase(0, 0, fw, fh);

    // Subtle vertical metallic specular sheen across the flat-sided Yamaha cowling
    const sheen = ctx.createLinearGradient(0, 0, fw, 0);
    sheen.addColorStop(0, 'rgba(255,255,255,0.03)');
    sheen.addColorStop(0.35, 'rgba(255,255,255,0.11)');
    sheen.addColorStop(0.75, 'rgba(255,255,255,0.05)');
    sheen.addColorStop(1, 'rgba(15,23,42,0.12)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, fw, fh);

    // Mirrored graphic shapes (dark charcoal graphic block + gold-lined crimson Enduro wedge)
    ctx.save();
    if (!rearOnRight) {
      ctx.translate(fw, 0);
      ctx.scale(-1, 1);
    }

    // Dark charcoal-slate main Yamaha decal trapezoid (inset slightly from front & rear corners)
    const darkGrad = ctx.createLinearGradient(0, 0, 0, fh);
    darkGrad.addColorStop(0, '#3a414b');
    darkGrad.addColorStop(0.55, '#2d333c');
    darkGrad.addColorStop(1, '#232830');
    ctx.fillStyle = darkGrad;
    ctx.beginPath();
    ctx.moveTo(fw * 0.08, fh * 0.04);
    ctx.lineTo(fw * 0.79, fh * 0.04);
    ctx.lineTo(fw * 0.84, fh * 0.94);
    ctx.lineTo(fw * 0.04, fh * 0.94);
    ctx.closePath();
    ctx.fill();

    // Signature thin warm metallic gold pinstripe directly above the crimson Enduro stripe
    ctx.fillStyle = '#c89d52';
    ctx.beginPath();
    ctx.moveTo(fw * 0.06, fh * 0.62);
    ctx.lineTo(fw * 0.80, fh * 0.56);
    ctx.lineTo(fw * 0.80, fh * 0.595);
    ctx.lineTo(fw * 0.06, fh * 0.65);
    ctx.closePath();
    ctx.fill();

    // Iconic bold crimson-red Yamaha Enduro racing bar tapering cleanly toward front
    const redGrad = ctx.createLinearGradient(0, fh * 0.58, 0, fh * 0.84);
    redGrad.addColorStop(0, '#dc2626');
    redGrad.addColorStop(0.55, '#c41e26');
    redGrad.addColorStop(1, '#991b1b');
    ctx.fillStyle = redGrad;
    ctx.beginPath();
    ctx.moveTo(fw * 0.05, fh * 0.65);
    ctx.lineTo(fw * 0.80, fh * 0.595);
    ctx.lineTo(fw * 0.80, fh * 0.825);
    ctx.lineTo(fw * 0.04, fh * 0.825);
    ctx.closePath();
    ctx.fill();

    // Subtle beveled rear panel seam line separating side decal from rear "40" cheek
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(fw * 0.82, 0);
    ctx.lineTo(fw * 0.86, fh);
    ctx.stroke();

    // Subtle dark vertical intake accent near upper rear corner cheek (visible in side photo)
    ctx.fillStyle = '#151920';
    ctx.beginPath();
    ctx.roundRect(fw * 0.88, fh * 0.09, fw * 0.095, fh * 0.24, 8);
    ctx.fill();

    ctx.restore(); // End mirrored graphics

    // Upright, non-mirrored "[Tuning Forks] YAMAHA" lettering on upper dark flank
    const logoCenterX = rearOnRight ? fw * 0.46 : fw * 0.54;
    const logoY = fh * 0.34;
    drawTuningForkEmblem(logoCenterX - 255, logoY, 48);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 104px "Plus Jakarta Sans", Impact, Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('YAMAHA', logoCenterX - 190, logoY + 4);

    // Crisp italic white "Enduro" badge seated inside the red racing stripe near the rear side
    const enduroX = rearOnRight ? fw * 0.66 : fw * 0.34;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 800 56px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Enduro', enduroX, fh * 0.72);

    // Crisp white "40" on the beveled rear cheek right below the rear intake recess (as in photo)
    const fortyX = rearOnRight ? fw * 0.92 : fw * 0.08;
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 76px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('40', fortyX, fh * 0.52);

    ctx.restore();
  };

  // Zone A (Top, Port -X: rear on viewer's LEFT) & Zone B (Bottom, Starboard +X: rear on viewer's RIGHT)
  paintFlank(0, false);
  paintFlank(512, true);

  // Zone C Top (x: 1536..2048, y: 0..512): Rear (-Z) cowling face with dark intake recess + bold "40"
  ctx.save();
  ctx.translate(1536, 0);
  paintBase(0, 0, 512, 512);

  // Recessed black air-intake / tilt carry handle pocket near upper center
  ctx.fillStyle = '#12161d';
  ctx.beginPath();
  ctx.roundRect(108, 48, 296, 118, 16);
  ctx.fill();
  ctx.strokeStyle = '#333b47';
  ctx.lineWidth = 8;
  ctx.stroke();

  // Horizontal louvered grille slats inside rear intake pocket
  ctx.fillStyle = '#252b35';
  for (let s = 0; s < 3; s++) {
    ctx.fillRect(128, 72 + s * 28, 256, 10);
  }

  // Bold white "40" centered cleanly on the rear face
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 132px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('40', 256, 276);

  // Subtle crimson Enduro accent bar wrapping across the lower rear face
  ctx.fillStyle = '#c41e26';
  ctx.fillRect(96, 368, 320, 34);
  ctx.fillStyle = '#c89d52';
  ctx.fillRect(96, 358, 320, 8);
  ctx.restore();

  // Zone C Bottom (x: 1536..2048, y: 512..1024): Clean metallic Yamaha slate-gray top cap & front face
  ctx.save();
  ctx.translate(1536, 512);
  paintBase(0, 0, 512, 512);
  const topHighlight = ctx.createRadialGradient(256, 256, 20, 256, 256, 240);
  topHighlight.addColorStop(0, 'rgba(255,255,255,0.12)');
  topHighlight.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = topHighlight;
  ctx.fillRect(0, 0, 512, 512);
  ctx.restore();

  return canvas;
}

/**
 * High-detail marine carbon-fiber dashboard gauge dial faces
 * (paired with 3D physical chrome bezels & needles in speedboatModel.ts)
 */
function buildDashboardCanvas(): HTMLCanvasElement {
  const w = 1024;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#121822';
  ctx.fillRect(0, 0, w, h);

  // Subtle diagonal carbon-weave pattern
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 3;
  for (let i = -h; i < w + h; i += 10) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + h, h);
    ctx.stroke();
  }

  const drawGaugeFace = (
    cx: number,
    cy: number,
    r: number,
    label: string,
    needleAngle: number,
    redStart: number
  ) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#070b12';
    ctx.fill();

    // Inner calibration ticks
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI * 0.75 + (i / 16) * Math.PI * 1.5;
      const major = i % 2 === 0;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - (major ? 22 : 13)), cy + Math.sin(a) * (r - (major ? 22 : 13)));
      ctx.lineTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
      ctx.strokeStyle = i >= redStart ? '#ef4444' : '#e2e8f0';
      ctx.lineWidth = major ? 4 : 2;
      ctx.stroke();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + r * 0.48);

    // Orange marine needle
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(needleAngle) * 14, cy - Math.sin(needleAngle) * 14);
    ctx.lineTo(cx + Math.cos(needleAngle) * (r - 22), cy + Math.sin(needleAngle) * (r - 22));
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fillStyle = '#cbd5e1';
    ctx.fill();
  };

  drawGaugeFace(220, 192, 92, 'RPM x100', Math.PI * 0.85, 13);
  drawGaugeFace(465, 192, 92, 'KNOTS', Math.PI * 0.78, 14);
  drawGaugeFace(690, 192, 66, 'FUEL', Math.PI * 1.85, 17);

  // Digital depth/voltage LCD readout screen on right
  ctx.fillStyle = '#07222b';
  ctx.beginPath();
  ctx.roundRect(800, 118, 180, 148, 12);
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('12.8 V', 890, 170);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText('TRIM 04°', 890, 212);

  return canvas;
}

/**
 * Soft studio elliptical contact shadow beneath the hull keel
 */
function buildContactShadowTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.06,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.45)');
  grad.addColorStop(0.45, 'rgba(15, 23, 42, 0.22)');
  grad.addColorStop(0.78, 'rgba(15, 23, 42, 0.05)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createSpeedboatTextures(maxAnisotropy: number): SpeedboatTextureBundle {
  const hullCanvas = buildHullSideCanvas();
  const sideBodonCanvas = buildSideBodonCanvas();
  const deckCanvas = buildForedeckCanvas();
  const windshieldCanvas = buildWindshieldCanvas();
  const outboardCanvas = buildOutboardCanvas();
  const dashCanvas = buildDashboardCanvas();

  return {
    hullSide: {
      texture: finalizeColorTexture(hullCanvas, maxAnisotropy),
      canvas: hullCanvas,
      filename: 'speedboat_hull.png',
    },
    sideBodon: {
      texture: finalizeColorTexture(sideBodonCanvas, maxAnisotropy),
      canvas: sideBodonCanvas,
      filename: 'speedboat_bodon.png',
    },
    foredeck: {
      texture: finalizeColorTexture(deckCanvas, maxAnisotropy),
      canvas: deckCanvas,
      filename: 'speedboat_deck.png',
    },
    windshield: {
      texture: finalizeColorTexture(windshieldCanvas, maxAnisotropy),
      canvas: windshieldCanvas,
      filename: 'speedboat_windshield.png',
    },
    outboard: {
      texture: finalizeColorTexture(outboardCanvas, maxAnisotropy),
      canvas: outboardCanvas,
      filename: 'yamaha_outboard.png',
    },
    dashboard: {
      texture: finalizeColorTexture(dashCanvas, maxAnisotropy),
      canvas: dashCanvas,
      filename: 'helm_dashboard.png',
    },
    contactShadow: buildContactShadowTexture(),
  };
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG texture'));
    }, 'image/png');
  });
}

export interface RivalLiverySpec {
  id: string;
  name: string;
  primaryColor: string;
  secondaryColor?: string;
  tertiaryColor?: string;
  darkColor: string;
  accentColor: string;
  hullTextColor?: string;
  hullTextStroke?: string;
  colorPattern?: 'solid' | 'two_tone' | 'tri_tone';
  liveryPattern?:
    | 'solid'
    | 'two_tone'
    | 'tri_tone'
    | 'racing_stripe'
    | 'flame'
    | 'checkered'
    | 'carbon_sport';
  customLivery?: 'dolphins_photo';
  numberLabel: string;
  showRaceNumber?: boolean;
}

/**
 * High-resolution livery for the "DOLPHINS" Waduk Logung speedboat (Biru Muda kombinasi Putih):
 * - Hull sides: Vibrant sky-blue (biru muda) upper flank + sweeping pearl-white lower/stern wave +
 *   twin light-blue diagonal stern slashes + crisp white "DOLPHINS" lettering with deep sky-blue outline.
 * - Upper side bodon: Bright sky-blue outer flank + crisp pearl-white top rim/stern shoulder +
 *   white italic "Fortis Fortuna Adiuvat" rear flank motto.
 * - Foredeck: Vibrant sky-blue bow nose & edges + sculpted pearl-white inner deck +
 *   circular white-and-light-blue leaping dolphin medallion crest.
 */
function buildDolphinsPhotoLiveryBundle(
  base: SpeedboatTextureBundle,
  maxAnisotropy: number
): SpeedboatTextureBundle {
  // 1. HULL SIDES (2048x1024 — top half Starboard +X, bottom half Port -X)
  const w = 2048;
  const h = 1024;
  const bandH = 512;
  const hullCanvas = document.createElement('canvas');
  hullCanvas.width = w;
  hullCanvas.height = h;
  const ctx = hullCanvas.getContext('2d')!;

  const paintDolphinsHullBand = (offsetY: number, isStarboard: boolean) => {
    ctx.save();
    ctx.translate(0, offsetY);
    ctx.beginPath();
    ctx.rect(0, 0, w, bandH);
    ctx.clip();

    // sternToBowFrac: 0 = STERN, 1 = BOW on both flanks
    const xPos = (sternToBowFrac: number) =>
      isStarboard ? sternToBowFrac * w : (1 - sternToBowFrac) * w;

    // A. Vibrant glossy Sky-Blue (Biru Muda) upper/forward fiberglass gelcoat base
    const skyHullGrad = ctx.createLinearGradient(0, 0, 0, bandH);
    skyHullGrad.addColorStop(0, '#62d4ff');
    skyHullGrad.addColorStop(0.28, '#38bdf8');
    skyHullGrad.addColorStop(0.7, '#22aceb');
    skyHullGrad.addColorStop(1, '#0ea5e9');
    ctx.fillStyle = skyHullGrad;
    ctx.fillRect(0, 0, w, bandH);

    // Subtle crisp pearl-white sheer hairline right underneath the rub-rail
    const sheerGrad = ctx.createLinearGradient(0, 0, 0, bandH * 0.06);
    sheenStop(sheerGrad);
    ctx.fillStyle = sheerGrad;
    ctx.fillRect(0, 0, w, bandH * 0.06);

    // B. Sweeping glossy pearl-white lower-chine to stern flank wave panel
    const whiteGrad = ctx.createLinearGradient(0, bandH * 0.14, 0, bandH);
    whiteGrad.addColorStop(0, '#ffffff');
    whiteGrad.addColorStop(0.45, '#f8fafc');
    whiteGrad.addColorStop(0.82, '#eef5fb');
    whiteGrad.addColorStop(1, '#e0ecf7');

    ctx.beginPath();
    ctx.moveTo(xPos(0.0), bandH * 0.15);
    ctx.bezierCurveTo(
      xPos(0.18),
      bandH * 0.25,
      xPos(0.38),
      bandH * 0.44,
      xPos(0.58),
      bandH * 0.66
    );
    ctx.bezierCurveTo(
      xPos(0.7),
      bandH * 0.79,
      xPos(0.8),
      bandH * 0.92,
      xPos(0.86),
      bandH
    );
    ctx.lineTo(xPos(0.0), bandH);
    ctx.closePath();
    ctx.fillStyle = whiteGrad;
    ctx.fill();

    // Crisp ocean sky-blue separation contour hugging the upper curve of the white swoosh
    ctx.beginPath();
    ctx.moveTo(xPos(0.0), bandH * 0.15);
    ctx.bezierCurveTo(
      xPos(0.18),
      bandH * 0.25,
      xPos(0.38),
      bandH * 0.44,
      xPos(0.58),
      bandH * 0.66
    );
    ctx.bezierCurveTo(
      xPos(0.7),
      bandH * 0.79,
      xPos(0.8),
      bandH * 0.92,
      xPos(0.86),
      bandH
    );
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Crisp white pinstripe floating slightly above the main swoosh toward the stern
    ctx.beginPath();
    ctx.moveTo(xPos(0.0), bandH * 0.085);
    ctx.bezierCurveTo(
      xPos(0.16),
      bandH * 0.155,
      xPos(0.32),
      bandH * 0.28,
      xPos(0.46),
      bandH * 0.42
    );
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = 5;
    ctx.stroke();

    // C. Twin sharp light-blue diagonal racing slashes across the pearl-white stern flank
    ctx.beginPath();
    ctx.moveTo(xPos(0.025), bandH * 0.17);
    ctx.lineTo(xPos(0.068), bandH * 0.20);
    ctx.lineTo(xPos(0.185), bandH * 1.0);
    ctx.lineTo(xPos(0.135), bandH * 1.0);
    ctx.closePath();
    ctx.fillStyle = '#38bdf8';
    ctx.fill();

    // Secondary thinner icy-blue slash near the rear transom corner
    ctx.beginPath();
    ctx.moveTo(xPos(0.0), bandH * 0.44);
    ctx.lineTo(xPos(0.018), bandH * 0.48);
    ctx.lineTo(xPos(0.075), bandH * 1.0);
    ctx.lineTo(xPos(0.042), bandH * 1.0);
    ctx.closePath();
    ctx.fillStyle = '#7dd3fc';
    ctx.fill();

    // Crisp pearl-white bow chine edge highlight near the bow waterline tip
    ctx.beginPath();
    ctx.moveTo(xPos(0.91), bandH);
    ctx.quadraticCurveTo(xPos(0.96), bandH * 0.9, xPos(1.0), bandH * 0.78);
    ctx.lineTo(xPos(1.0), bandH);
    ctx.closePath();
    ctx.fillStyle = '#f8fafc';
    ctx.fill();

    // Glossy marine gelcoat shoulder reflection sheen
    const gloss = ctx.createLinearGradient(0, bandH * 0.08, 0, bandH * 0.34);
    gloss.addColorStop(0, 'rgba(255,255,255,0)');
    gloss.addColorStop(0.45, 'rgba(255,255,255,0.24)');
    gloss.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gloss;
    ctx.fillRect(0, bandH * 0.08, w, bandH * 0.26);

    // D. Iconic Bold Pearl-White "DOLPHINS" Lettering with Crisp Sky-Blue Racing Outline
    ctx.save();
    const textCenterX = xPos(0.445);
    const textCenterY = bandH * 0.54;
    ctx.translate(textCenterX, textCenterY);
    // Un-mirror X so text reads cleanly left-to-right on both Starboard (+X) and Port (-X)
    ctx.scale(-1, 1);
    // Tilt gently upward toward the stern parallel to the sweeping white wave
    ctx.rotate(isStarboard ? -0.095 : 0.095);

    const fontSize = 158;
    ctx.font = `italic 900 ${fontSize}px "Plus Jakarta Sans", "Arial Black", Impact, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    // Subtle ocean-blue drop shadow for crisp separation on water
    ctx.shadowColor = 'rgba(3, 105, 161, 0.45)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = -3;
    ctx.shadowOffsetY = 6;

    // Bold ocean sky-blue racing outline
    ctx.lineWidth = 24;
    ctx.strokeStyle = '#0369a1';
    ctx.strokeText('DOLPHINS', 0, 0, w * 0.44);

    // Glossy pure white to icy-white vertical gradient fill
    ctx.shadowColor = 'transparent';
    const letterGrad = ctx.createLinearGradient(0, -fontSize * 0.55, 0, fontSize * 0.52);
    letterGrad.addColorStop(0, '#ffffff');
    letterGrad.addColorStop(0.55, '#f0f9ff');
    letterGrad.addColorStop(1, '#dbeafe');
    ctx.fillStyle = letterGrad;
    ctx.fillText('DOLPHINS', 0, 0, w * 0.44);

    // Crisp sky-blue inner trim highlight
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.strokeText('DOLPHINS', 0, -1, w * 0.44);

    ctx.restore();
    ctx.restore();
  };

  function sheenStop(g: CanvasGradient) {
    g.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    g.addColorStop(0.5, 'rgba(224, 242, 254, 0.4)');
    g.addColorStop(1, 'rgba(56, 189, 248, 0)');
  }

  paintDolphinsHullBand(0, true);
  paintDolphinsHullBand(bandH, false);

  // 2. UPPER SIDE BODON (2048x1024 — Starboard top half, Port bottom half)
  // sFrac=0 (outer bottom edge touching rub-rail) -> y=bandH; sFrac=0.55 (top crest) -> y=0.45*bandH;
  // sFrac=1.0 (inner cockpit rim) -> y=0.
  const bodonW = 2048;
  const bodonH = 1024;
  const bodonBandH = 512;
  const bodonCanvas = document.createElement('canvas');
  bodonCanvas.width = bodonW;
  bodonCanvas.height = bodonH;
  const bCtx = bodonCanvas.getContext('2d')!;

  const paintDolphinsBodonBand = (offsetY: number, isStarboard: boolean) => {
    bCtx.save();
    bCtx.translate(0, offsetY);
    bCtx.beginPath();
    bCtx.rect(0, 0, bodonW, bodonBandH);
    bCtx.clip();

    // frac: 0 = STERN, 1 = FRONT (behind windshield)
    const bxPos = (sternToFrontFrac: number) =>
      isStarboard ? sternToFrontFrac * bodonW : (1 - sternToFrontFrac) * bodonW;

    // Inner cockpit wall & upper gunwale rim in crisp pearl white (y=0..0.44*bodonBandH)
    const innerWhite = bCtx.createLinearGradient(0, 0, 0, bodonBandH * 0.48);
    innerWhite.addColorStop(0, '#f1f5f9');
    innerWhite.addColorStop(0.6, '#f8fafc');
    innerWhite.addColorStop(1, '#ffffff');
    bCtx.fillStyle = innerWhite;
    bCtx.fillRect(0, 0, bodonW, bodonBandH * 0.48);

    // Vibrant glossy Sky Blue (Biru Muda) outer flank (y=0.43*bodonBandH..bodonBandH)
    const skyBlueGrad = bCtx.createLinearGradient(0, bodonBandH * 0.42, 0, bodonBandH);
    skyBlueGrad.addColorStop(0, '#67d7ff');
    skyBlueGrad.addColorStop(0.28, '#38bdf8');
    skyBlueGrad.addColorStop(0.72, '#22aceb');
    skyBlueGrad.addColorStop(1, '#0ea5e9');
    bCtx.fillStyle = skyBlueGrad;
    bCtx.fillRect(0, bodonBandH * 0.42, bodonW, bodonBandH * 0.58);

    // Sleek crisp white stern quarter corner wedge
    bCtx.beginPath();
    bCtx.moveTo(bxPos(0.0), bodonBandH * 0.34);
    bCtx.lineTo(bxPos(0.11), bodonBandH * 0.42);
    bCtx.lineTo(bxPos(0.0), bodonBandH * 0.56);
    bCtx.closePath();
    bCtx.fillStyle = '#ffffff';
    bCtx.fill();

    // Subtle specular crest sheen along the curved sky-blue gunwale shoulder
    const crestSheen = bCtx.createLinearGradient(0, bodonBandH * 0.44, 0, bodonBandH * 0.66);
    crestSheen.addColorStop(0, 'rgba(255,255,255,0.38)');
    crestSheen.addColorStop(0.45, 'rgba(255,255,255,0.16)');
    crestSheen.addColorStop(1, 'rgba(255,255,255,0)');
    bCtx.fillStyle = crestSheen;
    bCtx.fillRect(0, bodonBandH * 0.44, bodonW, bodonBandH * 0.22);

    // Crisp white italic script motto "Fortis Fortuna Adiuvat" on the rear sky-blue flank
    bCtx.save();
    const mottoX = bxPos(0.27);
    const mottoY = bodonBandH * 0.72;
    bCtx.translate(mottoX, mottoY);
    bCtx.scale(-1, 1);
    bCtx.font = 'italic 700 48px Georgia, "Times New Roman", serif';
    bCtx.textAlign = 'center';
    bCtx.textBaseline = 'middle';
    bCtx.shadowColor = 'rgba(2, 132, 199, 0.45)';
    bCtx.shadowBlur = 6;
    bCtx.shadowOffsetX = -1;
    bCtx.shadowOffsetY = 2;
    bCtx.fillStyle = '#ffffff';
    bCtx.fillText('Fortis Fortuna Adiuvat', 0, 0, bodonW * 0.38);
    bCtx.restore();

    bCtx.restore();
  };

  paintDolphinsBodonBand(0, true);
  paintDolphinsBodonBand(bodonBandH, false);

  // 3. FOREDECK (1024x1024 — y=0 is BOW TIP, y=1024 is WINDSHIELD BASE)
  const deckSize = 1024;
  const deckCanvas = document.createElement('canvas');
  deckCanvas.width = deckSize;
  deckCanvas.height = deckSize;
  const dCtx = deckCanvas.getContext('2d')!;

  // Vibrant sky-blue outer foredeck & bow nose
  const deckBlueGrad = dCtx.createLinearGradient(0, 0, 0, deckSize);
  deckBlueGrad.addColorStop(0, '#62d4ff');
  deckBlueGrad.addColorStop(0.4, '#38bdf8');
  deckBlueGrad.addColorStop(1, '#1ea8e8');
  dCtx.fillStyle = deckBlueGrad;
  dCtx.fillRect(0, 0, deckSize, deckSize);

  // Sculpted pearl-white inner foredeck insert curving gracefully inside the sky-blue bow borders
  dCtx.save();
  dCtx.beginPath();
  dCtx.moveTo(512, 165);
  dCtx.bezierCurveTo(645, 195, 765, 360, 845, 720);
  dCtx.lineTo(880, 1024);
  dCtx.lineTo(144, 1024);
  dCtx.lineTo(179, 720);
  dCtx.bezierCurveTo(259, 360, 379, 195, 512, 165);
  dCtx.closePath();

  const innerDeckGrad = dCtx.createLinearGradient(0, 165, 0, 1024);
  innerDeckGrad.addColorStop(0, '#ffffff');
  innerDeckGrad.addColorStop(0.55, '#f8fafc');
  innerDeckGrad.addColorStop(1, '#eef5fb');
  dCtx.fillStyle = innerDeckGrad;
  dCtx.fill();

  // Crisp light-blue contour border framing the white center bow deck
  dCtx.lineWidth = 10;
  dCtx.strokeStyle = '#0284c7';
  dCtx.stroke();
  dCtx.lineWidth = 4;
  dCtx.strokeStyle = '#bae6fd';
  dCtx.stroke();
  dCtx.restore();

  // Circular White-and-Light-Blue Leaping Dolphin Medallion Emblem on the bow deck
  dCtx.save();
  const cx = 512;
  const cy = 470;
  const r = 178;

  // White circular badge disc
  dCtx.beginPath();
  dCtx.arc(cx, cy, r, 0, Math.PI * 2);
  dCtx.fillStyle = '#ffffff';
  dCtx.fill();

  // Bold sky-blue outer ring + thin crisp ocean-blue inner ring
  dCtx.lineWidth = 16;
  dCtx.strokeStyle = '#38bdf8';
  dCtx.stroke();
  dCtx.beginPath();
  dCtx.arc(cx, cy, r - 18, 0, Math.PI * 2);
  dCtx.lineWidth = 5;
  dCtx.strokeStyle = '#0284c7';
  dCtx.stroke();

  // Inner soft aquatic sky-blue gradient backdrop inside medallion
  dCtx.save();
  dCtx.beginPath();
  dCtx.arc(cx, cy, r - 22, 0, Math.PI * 2);
  dCtx.clip();

  const badgeBg = dCtx.createRadialGradient(cx, cy - 30, 12, cx, cy, r);
  badgeBg.addColorStop(0, '#ffffff');
  badgeBg.addColorStop(0.7, '#e0f2fe');
  badgeBg.addColorStop(1, '#bae6fd');
  dCtx.fillStyle = badgeBg;
  dCtx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Sweeping light-blue wave curl across the lower third of the circular emblem
  dCtx.beginPath();
  dCtx.moveTo(cx - r, cy + 48);
  dCtx.bezierCurveTo(cx - 75, cy + 12, cx - 10, cy + 92, cx + 65, cy + 48);
  dCtx.bezierCurveTo(cx + 115, cy + 18, cx + 150, cy + 54, cx + r, cy + 36);
  dCtx.lineTo(cx + r, cy + r);
  dCtx.lineTo(cx - r, cy + r);
  dCtx.closePath();
  const waveGrad = dCtx.createLinearGradient(0, cy + 20, 0, cy + r);
  waveGrad.addColorStop(0, '#38bdf8');
  waveGrad.addColorStop(1, '#0284c7');
  dCtx.fillStyle = waveGrad;
  dCtx.fill();

  // Stylized leaping dolphin silhouette arcing gracefully over the wave
  dCtx.save();
  dCtx.translate(cx, cy - 8);
  dCtx.beginPath();
  // Head & rostrum (pointing upper-left) -> arched back -> dorsal fin -> tail flukes (lower-right)
  dCtx.moveTo(-114, 10);
  dCtx.quadraticCurveTo(-96, -4, -76, -12); // rostrum top
  dCtx.bezierCurveTo(-52, -56, 22, -74, 78, -32); // forehead & arched back
  dCtx.quadraticCurveTo(106, -12, 118, 22); // tail stock upper
  dCtx.quadraticCurveTo(140, 12, 146, 30); // upper fluke tip
  dCtx.quadraticCurveTo(126, 34, 114, 42); // fluke notch
  dCtx.quadraticCurveTo(128, 56, 112, 68); // lower fluke tip
  dCtx.quadraticCurveTo(96, 48, 86, 32); // tail stock lower
  dCtx.bezierCurveTo(56, 0, -2, -16, -44, 8); // sleek curved belly
  dCtx.quadraticCurveTo(-56, 28, -42, 42); // pectoral fin front
  dCtx.quadraticCurveTo(-72, 34, -74, 14); // pectoral fin back
  dCtx.quadraticCurveTo(-94, 18, -114, 10); // lower jaw
  dCtx.closePath();

  const dolphinGrad = dCtx.createLinearGradient(-110, -70, 120, 60);
  dolphinGrad.addColorStop(0, '#0284c7');
  dolphinGrad.addColorStop(0.5, '#0ea5e9');
  dolphinGrad.addColorStop(1, '#38bdf8');
  dCtx.fillStyle = dolphinGrad;
  dCtx.fill();
  dCtx.lineWidth = 4;
  dCtx.strokeStyle = '#0369a1';
  dCtx.stroke();

  // Dorsal fin rising cleanly from arched back
  dCtx.beginPath();
  dCtx.moveTo(6, -54);
  dCtx.quadraticCurveTo(36, -92, 54, -84);
  dCtx.quadraticCurveTo(42, -56, 46, -44);
  dCtx.closePath();
  dCtx.fillStyle = '#0284c7';
  dCtx.fill();

  // Bright pearl-white dolphin belly & eye highlight
  dCtx.beginPath();
  dCtx.moveTo(-78, 8);
  dCtx.bezierCurveTo(-36, -14, 34, -10, 74, 18);
  dCtx.bezierCurveTo(42, 0, -8, -8, -50, 12);
  dCtx.closePath();
  dCtx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  dCtx.fill();

  dCtx.beginPath();
  dCtx.arc(-62, -16, 4.5, 0, Math.PI * 2);
  dCtx.fillStyle = '#ffffff';
  dCtx.fill();
  dCtx.restore(); // end dolphin

  dCtx.restore(); // end medallion clip
  dCtx.restore(); // end medallion

  // Subtle center ridge gloss sheen across the crowned bow deck
  const ridgeGloss = dCtx.createLinearGradient(deckSize * 0.25, 0, deckSize * 0.75, 0);
  ridgeGloss.addColorStop(0, 'rgba(255,255,255,0)');
  ridgeGloss.addColorStop(0.5, 'rgba(255,255,255,0.24)');
  ridgeGloss.addColorStop(1, 'rgba(255,255,255,0)');
  dCtx.fillStyle = ridgeGloss;
  dCtx.fillRect(deckSize * 0.25, 0, deckSize * 0.5, deckSize);

  return {
    hullSide: {
      texture: finalizeColorTexture(hullCanvas, maxAnisotropy),
      canvas: hullCanvas,
      filename: 'dolphins_hull.png',
    },
    sideBodon: {
      texture: finalizeColorTexture(bodonCanvas, maxAnisotropy),
      canvas: bodonCanvas,
      filename: 'dolphins_bodon.png',
    },
    foredeck: {
      texture: finalizeColorTexture(deckCanvas, maxAnisotropy),
      canvas: deckCanvas,
      filename: 'dolphins_deck.png',
    },
    windshield: base.windshield,
    outboard: base.outboard,
    dashboard: base.dashboard,
    contactShadow: base.contactShadow,
  };
}

/**
 * Generates a high-resolution custom hull, sculpted side bodon, and foredeck texture bundle
 * supporting solid, two-tone, and tri-tone color combinations plus crisp speedboat name
 * lettering painted directly on both Starboard (+X) and Port (-X) hull flanks.
 */
export function createRivalTextureBundle(
  base: SpeedboatTextureBundle,
  spec: RivalLiverySpec,
  maxAnisotropy: number
): SpeedboatTextureBundle {
  if (spec.customLivery === 'dolphins_photo') {
    return buildDolphinsPhotoLiveryBundle(base, maxAnisotropy);
  }

  const w = 1536;
  const h = 768;
  const bandH = 384;
  const hullCanvas = document.createElement('canvas');
  hullCanvas.width = w;
  hullCanvas.height = h;
  const ctx = hullCanvas.getContext('2d')!;

  const pattern = spec.liveryPattern ?? spec.colorPattern ?? 'solid';
  const primary = spec.primaryColor;
  const secondary = spec.secondaryColor ?? spec.darkColor;
  const tertiary = spec.tertiaryColor ?? '#111827';
  const textFill = spec.hullTextColor ?? '#ffffff';
  const textStroke = spec.hullTextStroke ?? '#0f172a';

  const paintBand = (offsetY: number, isStarboard: boolean) => {
    ctx.save();
    ctx.translate(0, offsetY);
    ctx.beginPath();
    ctx.rect(0, 0, w, bandH);
    ctx.clip();

    // 1. Base glossy marine gelcoat fill
    const grad = ctx.createLinearGradient(0, 0, 0, bandH);
    grad.addColorStop(0, primary);
    grad.addColorStop(0.72, primary);
    grad.addColorStop(1, pattern === 'solid' ? spec.darkColor : primary);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, bandH);

    // Helper: orient diagonal racing sweeps consistently from stern -> bow on both flanks
    const xPos = (sternToBowFrac: number) =>
      isStarboard ? sternToBowFrac * w : (1 - sternToBowFrac) * w;

    if (pattern === 'two_tone') {
      // Sweeping athletic lower-chine & aft combination band in secondaryColor
      ctx.beginPath();
      ctx.moveTo(xPos(0), bandH * 0.48);
      ctx.bezierCurveTo(
        xPos(0.28),
        bandH * 0.56,
        xPos(0.62),
        bandH * 0.72,
        xPos(1.0),
        bandH * 0.52
      );
      ctx.lineTo(xPos(1.0), bandH);
      ctx.lineTo(xPos(0), bandH);
      ctx.closePath();
      ctx.fillStyle = secondary;
      ctx.fill();

      // Sleek upper accent racing stripe echoing secondaryColor near bow sheer
      ctx.beginPath();
      ctx.moveTo(xPos(0.02), bandH * 0.42);
      ctx.bezierCurveTo(
        xPos(0.3),
        bandH * 0.5,
        xPos(0.64),
        bandH * 0.65,
        xPos(0.98),
        bandH * 0.45
      );
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 10;
      ctx.stroke();

      // Subtle hairline trim separator
      ctx.beginPath();
      ctx.moveTo(xPos(0), bandH * 0.48);
      ctx.bezierCurveTo(
        xPos(0.28),
        bandH * 0.56,
        xPos(0.62),
        bandH * 0.72,
        xPos(1.0),
        bandH * 0.52
      );
      ctx.strokeStyle = spec.accentColor;
      ctx.lineWidth = 5;
      ctx.stroke();
    } else if (pattern === 'tri_tone') {
      // Mid-hull dynamic racing band in secondaryColor (Blue)
      ctx.beginPath();
      ctx.moveTo(xPos(0), bandH * 0.42);
      ctx.bezierCurveTo(
        xPos(0.3),
        bandH * 0.54,
        xPos(0.66),
        bandH * 0.64,
        xPos(1.0),
        bandH * 0.44
      );
      ctx.lineTo(xPos(1.0), bandH * 0.72);
      ctx.bezierCurveTo(
        xPos(0.64),
        bandH * 0.84,
        xPos(0.28),
        bandH * 0.76,
        xPos(0),
        bandH * 0.68
      );
      ctx.closePath();
      ctx.fillStyle = secondary;
      ctx.fill();

      // Bold lower chine & stern accent wedge in tertiaryColor (Black)
      ctx.beginPath();
      ctx.moveTo(xPos(0), bandH * 0.66);
      ctx.bezierCurveTo(
        xPos(0.32),
        bandH * 0.74,
        xPos(0.66),
        bandH * 0.82,
        xPos(1.0),
        bandH * 0.69
      );
      ctx.lineTo(xPos(1.0), bandH);
      ctx.lineTo(xPos(0), bandH);
      ctx.closePath();
      ctx.fillStyle = tertiary;
      ctx.fill();

      // Crisp upper black speed pinstripe near sheer
      ctx.beginPath();
      ctx.moveTo(xPos(0.05), bandH * 0.1);
      ctx.lineTo(xPos(0.95), bandH * 0.1);
      ctx.strokeStyle = tertiary;
      ctx.lineWidth = 8;
      ctx.stroke();
    } else if (pattern === 'racing_stripe') {
      // Twin aggressive diagonal racing slashes sweeping from stern toward bow
      ctx.beginPath();
      ctx.moveTo(xPos(0.0), bandH * 0.72);
      ctx.lineTo(xPos(0.16), bandH * 0.08);
      ctx.lineTo(xPos(0.28), bandH * 0.08);
      ctx.lineTo(xPos(0.11), bandH * 1.0);
      ctx.lineTo(xPos(0.0), bandH * 1.0);
      ctx.closePath();
      ctx.fillStyle = secondary;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(xPos(0.22), bandH * 1.0);
      ctx.lineTo(xPos(0.36), bandH * 0.08);
      ctx.lineTo(xPos(0.415), bandH * 0.08);
      ctx.lineTo(xPos(0.28), bandH * 1.0);
      ctx.closePath();
      ctx.fillStyle = spec.accentColor;
      ctx.fill();

      // Forward bow speed spear + twin horizontal lower racing stripes
      ctx.beginPath();
      ctx.moveTo(xPos(0.68), bandH * 0.82);
      ctx.lineTo(xPos(1.0), bandH * 0.64);
      ctx.lineTo(xPos(1.0), bandH * 1.0);
      ctx.lineTo(xPos(0.58), bandH * 1.0);
      ctx.closePath();
      ctx.fillStyle = secondary;
      ctx.fill();

      ctx.fillStyle = spec.accentColor;
      ctx.fillRect(0, bandH * 0.85, w, bandH * 0.055);
    } else if (pattern === 'flame') {
      // Aerodynamic racing lightning / flame streaks surging backward from bow
      ctx.beginPath();
      ctx.moveTo(xPos(1.0), bandH * 0.18);
      ctx.lineTo(xPos(0.66), bandH * 0.28);
      ctx.lineTo(xPos(0.76), bandH * 0.42);
      ctx.lineTo(xPos(0.38), bandH * 0.52);
      ctx.lineTo(xPos(0.52), bandH * 0.68);
      ctx.lineTo(xPos(0.08), bandH * 0.80);
      ctx.lineTo(xPos(0.22), bandH * 0.96);
      ctx.lineTo(xPos(0.0), bandH * 1.0);
      ctx.lineTo(xPos(1.0), bandH * 1.0);
      ctx.closePath();
      ctx.fillStyle = secondary;
      ctx.fill();

      // Bright glowing accent lightning rim edge
      ctx.beginPath();
      ctx.moveTo(xPos(1.0), bandH * 0.18);
      ctx.lineTo(xPos(0.66), bandH * 0.28);
      ctx.lineTo(xPos(0.76), bandH * 0.42);
      ctx.lineTo(xPos(0.38), bandH * 0.52);
      ctx.lineTo(xPos(0.52), bandH * 0.68);
      ctx.lineTo(xPos(0.08), bandH * 0.80);
      ctx.strokeStyle = spec.accentColor;
      ctx.lineWidth = 11;
      ctx.lineJoin = 'miter';
      ctx.stroke();

      // Secondary upper spear accent near bow
      ctx.beginPath();
      ctx.moveTo(xPos(0.98), bandH * 0.08);
      ctx.lineTo(xPos(0.76), bandH * 0.15);
      ctx.lineTo(xPos(0.82), bandH * 0.21);
      ctx.lineTo(xPos(0.60), bandH * 0.26);
      ctx.strokeStyle = spec.accentColor;
      ctx.lineWidth = 6;
      ctx.stroke();
    } else if (pattern === 'checkered') {
      // Sweeping lower racing belt in secondaryColor
      ctx.beginPath();
      ctx.moveTo(xPos(0.0), bandH * 0.52);
      ctx.bezierCurveTo(
        xPos(0.35),
        bandH * 0.60,
        xPos(0.68),
        bandH * 0.72,
        xPos(1.0),
        bandH * 0.64
      );
      ctx.lineTo(xPos(1.0), bandH);
      ctx.lineTo(xPos(0.0), bandH);
      ctx.closePath();
      ctx.fillStyle = secondary;
      ctx.fill();

      // Motorsport checkered flag grid along rear stern flank
      const cell = 38;
      const cols = 9;
      const rows = Math.ceil(bandH / cell);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if ((r + c) % 2 !== 0) continue;
          const sternFrac = (c * cell) / w;
          const alpha = Math.max(0.18, 1 - c / cols);
          ctx.fillStyle = c % 4 === 0 && r === 0 ? spec.accentColor : secondary;
          ctx.globalAlpha = alpha * 0.92;
          const rx = isStarboard ? sternFrac * w : w - (sternFrac * w + cell);
          ctx.fillRect(rx, r * cell, cell, cell);
        }
      }
      ctx.globalAlpha = 1;

      // Crisp accent trim ribbon above lower belt
      ctx.beginPath();
      ctx.moveTo(xPos(0.0), bandH * 0.52);
      ctx.bezierCurveTo(
        xPos(0.35),
        bandH * 0.60,
        xPos(0.68),
        bandH * 0.72,
        xPos(1.0),
        bandH * 0.64
      );
      ctx.strokeStyle = spec.accentColor;
      ctx.lineWidth = 8;
      ctx.stroke();
    } else if (pattern === 'carbon_sport') {
      // Dark carbon-fiber lower hull armor wedge
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(xPos(0.0), bandH * 0.36);
      ctx.lineTo(xPos(0.45), bandH * 0.58);
      ctx.lineTo(xPos(1.0), bandH * 0.76);
      ctx.lineTo(xPos(1.0), bandH);
      ctx.lineTo(xPos(0.0), bandH);
      ctx.closePath();
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.clip();

      // Diagonal carbon weave lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 4;
      for (let sx = -bandH; sx < w + bandH; sx += 18) {
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx + bandH, bandH);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      for (let sx = -bandH; sx < w + bandH; sx += 18) {
        ctx.beginPath();
        ctx.moveTo(sx + bandH, 0);
        ctx.lineTo(sx, bandH);
        ctx.stroke();
      }
      ctx.restore();

      // Secondary slash + razor-sharp neon accent border
      ctx.beginPath();
      ctx.moveTo(xPos(0.0), bandH * 0.36);
      ctx.lineTo(xPos(0.45), bandH * 0.58);
      ctx.lineTo(xPos(1.0), bandH * 0.76);
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 18;
      ctx.stroke();
      ctx.strokeStyle = spec.accentColor;
      ctx.lineWidth = 6;
      ctx.stroke();
    }

    // Subtle specular sheen along upper hull shoulder
    const sheen = ctx.createLinearGradient(0, bandH * 0.06, 0, bandH * 0.28);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0.22)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, bandH * 0.06, w, bandH * 0.22);

    // 2. Bold Speedboat Name painted directly on both hull flanks (un-mirrored left-to-right on Starboard & Port)
    const displayName = spec.name.trim();
    if (displayName.length > 0) {
      ctx.save();
      const textCenterX = w * 0.5;
      const textCenterY = bandH * 0.4;
      const fontSize = displayName.length > 10 ? 96 : 112;
      // Both Starboard (u=t) and Port (u=1-t) map u=0 to viewer's RIGHT and u=1 to viewer's LEFT;
      // mirroring X in canvas space makes the rendered 3D text read cleanly left-to-right on both sides.
      ctx.translate(textCenterX, textCenterY);
      ctx.scale(-1, 1);
      ctx.font = `italic 900 ${fontSize}px "Plus Jakarta Sans", "Arial Black", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Crisp athletic shadow & contrasting border for instant readability on water
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.shadowColor = 'rgba(2, 6, 23, 0.45)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetX = -3;
      ctx.shadowOffsetY = 5;

      ctx.lineWidth = 14;
      ctx.strokeStyle = textStroke;
      ctx.strokeText(displayName.toUpperCase(), 0, 0, w * 0.56);

      ctx.shadowColor = 'transparent';
      ctx.fillStyle = textFill;
      ctx.fillText(displayName.toUpperCase(), 0, 0, w * 0.56);

      // Subtle glossy racing accent bar underneath the hull name
      const measuredW = Math.min(w * 0.52, ctx.measureText(displayName.toUpperCase()).width);
      ctx.fillStyle = spec.accentColor;
      ctx.fillRect(-measuredW * 0.46, fontSize * 0.52, measuredW * 0.92, 7);
      ctx.restore();
    }

    // 3. Optional Race Number Badge near stern flank (un-mirrored for both sides)
    const raceNum = spec.showRaceNumber ? spec.numberLabel.trim() : '';
    if (raceNum.length > 0) {
      ctx.save();
      const numX = xPos(0.14);
      const numY = bandH * 0.48;
      ctx.translate(numX, numY);
      ctx.scale(-1, 1);

      // Slanted motorsport number plate backdrop
      ctx.beginPath();
      ctx.moveTo(-78, -56);
      ctx.lineTo(94, -56);
      ctx.lineTo(78, 56);
      ctx.lineTo(-94, 56);
      ctx.closePath();
      ctx.fillStyle = 'rgba(6, 12, 24, 0.82)';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = spec.accentColor;
      ctx.stroke();

      ctx.font = 'italic 900 76px "Plus Jakarta Sans", Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(raceNum.toUpperCase(), 0, 3, 150);
      ctx.restore();
    }

    ctx.restore();
  };

  paintBand(0, true);
  paintBand(bandH, false);

  // Sculpted upper side body ("bodon") painted in matching hull color combination
  const bodonCanvas = document.createElement('canvas');
  bodonCanvas.width = 512;
  bodonCanvas.height = 256;
  const bCtx = bodonCanvas.getContext('2d')!;
  const bodonBase =
    pattern === 'solid'
      ? primary
      : pattern === 'carbon_sport'
      ? '#0f172a'
      : secondary;
  const bGrad = bCtx.createLinearGradient(0, 0, 0, 256);
  bGrad.addColorStop(0, bodonBase);
  bGrad.addColorStop(0.55, bodonBase);
  bGrad.addColorStop(1, pattern === 'tri_tone' ? tertiary : spec.darkColor);
  bCtx.fillStyle = bGrad;
  bCtx.fillRect(0, 0, 512, 256);
  // Crisp highlight racing line on bodon crest
  bCtx.fillStyle = pattern === 'carbon_sport' || pattern === 'flame' ? spec.accentColor : primary;
  bCtx.fillRect(0, 108, 512, 22);
  if (pattern === 'tri_tone' || pattern === 'racing_stripe') {
    bCtx.fillStyle = pattern === 'tri_tone' ? tertiary : spec.accentColor;
    bCtx.fillRect(0, 134, 512, 14);
  }

  // Matching painted foredeck with symmetrical racing stripes & teak bow non-slip step pad
  const deckCanvas = document.createElement('canvas');
  deckCanvas.width = 512;
  deckCanvas.height = 512;
  const dCtx = deckCanvas.getContext('2d')!;
  const dGrad = dCtx.createLinearGradient(0, 512, 0, 0);
  dGrad.addColorStop(0, primary);
  dGrad.addColorStop(1, primary);
  dCtx.fillStyle = dGrad;
  dCtx.fillRect(0, 0, 512, 512);

  if (pattern === 'two_tone' || pattern === 'tri_tone' || pattern === 'checkered') {
    dCtx.fillStyle = secondary;
    dCtx.beginPath();
    dCtx.moveTo(118, 512);
    dCtx.lineTo(176, 512);
    dCtx.lineTo(222, 185);
    dCtx.lineTo(192, 185);
    dCtx.closePath();
    dCtx.fill();

    dCtx.beginPath();
    dCtx.moveTo(394, 512);
    dCtx.lineTo(336, 512);
    dCtx.lineTo(290, 185);
    dCtx.lineTo(320, 185);
    dCtx.closePath();
    dCtx.fill();
  } else if (pattern === 'racing_stripe') {
    // Classic twin center racing stripes bordered by accent pinstripes
    dCtx.fillStyle = secondary;
    dCtx.fillRect(190, 182, 54, 330);
    dCtx.fillRect(268, 182, 54, 330);
    dCtx.fillStyle = spec.accentColor;
    dCtx.fillRect(180, 182, 8, 330);
    dCtx.fillRect(324, 182, 8, 330);
  } else if (pattern === 'flame') {
    // Bold V-shaped lightning spear pointing to the bow
    dCtx.fillStyle = secondary;
    dCtx.beginPath();
    dCtx.moveTo(256, 178);
    dCtx.lineTo(368, 512);
    dCtx.lineTo(298, 512);
    dCtx.lineTo(256, 332);
    dCtx.lineTo(214, 512);
    dCtx.lineTo(144, 512);
    dCtx.closePath();
    dCtx.fill();
    dCtx.strokeStyle = spec.accentColor;
    dCtx.lineWidth = 6;
    dCtx.stroke();
  } else if (pattern === 'carbon_sport') {
    // Center matte carbon hood panel with bright accent side trims
    dCtx.fillStyle = '#0f172a';
    dCtx.beginPath();
    dCtx.moveTo(212, 180);
    dCtx.lineTo(300, 180);
    dCtx.lineTo(362, 512);
    dCtx.lineTo(150, 512);
    dCtx.closePath();
    dCtx.fill();
    dCtx.strokeStyle = spec.accentColor;
    dCtx.lineWidth = 7;
    dCtx.stroke();
  }
  if (pattern === 'tri_tone') {
    dCtx.fillStyle = tertiary;
    dCtx.fillRect(242, 185, 28, 327);
  }

  // Detailed teak bow step pad
  dCtx.fillStyle = '#cf9d52';
  dCtx.beginPath();
  dCtx.moveTo(220, 72);
  dCtx.lineTo(292, 72);
  dCtx.lineTo(318, 174);
  dCtx.lineTo(194, 174);
  dCtx.closePath();
  dCtx.fill();
  dCtx.strokeStyle = '#8a5f24';
  dCtx.lineWidth = 4;
  dCtx.stroke();

  return {
    hullSide: {
      texture: finalizeColorTexture(hullCanvas, maxAnisotropy),
      canvas: hullCanvas,
      filename: `${spec.id}_hull.png`,
    },
    sideBodon: {
      texture: finalizeColorTexture(bodonCanvas, maxAnisotropy),
      canvas: bodonCanvas,
      filename: `${spec.id}_bodon.png`,
    },
    foredeck: {
      texture: finalizeColorTexture(deckCanvas, maxAnisotropy),
      canvas: deckCanvas,
      filename: `${spec.id}_deck.png`,
    },
    windshield: base.windshield,
    outboard: base.outboard,
    dashboard: base.dashboard,
    contactShadow: base.contactShadow,
  };
}

