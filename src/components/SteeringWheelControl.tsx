import { useRef, useState } from 'react';

const MAX_WHEEL_DEG = 135;

/**
 * Crisp 3-spoke marine sport steering wheel SVG used across the live HUD,
 * Settings mini-preview, and Full-Screen HUD Layout Editor.
 */
export function SteeringWheelGraphic({
  angleDeg = 0,
  active = false,
  className = 'h-full w-full',
}: {
  angleDeg?: number;
  active?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 120 120"
      className={className}
      style={{
        transform: `rotate(${angleDeg}deg)`,
        transition: active ? 'none' : 'transform 150ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="wheelRimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#334155" />
          <stop offset="50%" stopColor="#0f172a" />
          <stop offset="100%" stopColor="#1e293b" />
        </linearGradient>
        <linearGradient id="wheelSpokeGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#cbd5e1" />
          <stop offset="55%" stopColor="#64748b" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <radialGradient id="wheelHubGrad" cx="42%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#1459d1" />
          <stop offset="100%" stopColor="#071a3d" />
        </radialGradient>
      </defs>

      {/* Outer Sport Grip Rim */}
      <circle
        cx="60"
        cy="60"
        r="50"
        fill="none"
        stroke="url(#wheelRimGrad)"
        strokeWidth="14"
      />
      {/* Metallic Rim Edge Highlight */}
      <circle
        cx="60"
        cy="60"
        r="56.5"
        fill="none"
        stroke={active ? '#38bdf8' : 'rgba(148,163,184,0.55)'}
        strokeWidth="1.6"
      />
      <circle
        cx="60"
        cy="60"
        r="43"
        fill="none"
        stroke={active ? 'rgba(56,189,248,0.8)' : 'rgba(148,163,184,0.35)'}
        strokeWidth="1.4"
      />

      {/* Ergonomic Textured Side Grip Pads (9 & 3 o'clock) */}
      <path
        d="M 11 45 A 50 50 0 0 0 11 75"
        fill="none"
        stroke="#475569"
        strokeWidth="15"
        strokeLinecap="round"
        opacity="0.45"
      />
      <path
        d="M 109 45 A 50 50 0 0 1 109 75"
        fill="none"
        stroke="#475569"
        strokeWidth="15"
        strokeLinecap="round"
        opacity="0.45"
      />

      {/* 12-o'clock Top-Center Racing Alignment Stripe */}
      <rect
        x="56"
        y="3.5"
        width="8"
        height="13"
        rx="2.5"
        fill={active ? '#fbbf24' : '#f59e0b'}
        stroke="#0f172a"
        strokeWidth="1.2"
      />

      {/* 3 Brushed-Aluminum Sport Spokes (Left, Right, Bottom) */}
      <path
        d="M 17 53 L 45 55 L 45 65 L 17 67 Z"
        fill="url(#wheelSpokeGrad)"
        stroke="#0f172a"
        strokeWidth="1.2"
      />
      <path
        d="M 103 53 L 75 55 L 75 65 L 103 67 Z"
        fill="url(#wheelSpokeGrad)"
        stroke="#0f172a"
        strokeWidth="1.2"
      />
      <path
        d="M 52 74 L 68 74 L 66 103 L 54 103 Z"
        fill="url(#wheelSpokeGrad)"
        stroke="#0f172a"
        strokeWidth="1.2"
      />

      {/* Racing Spoke Cutout Slots */}
      <circle cx="30" cy="60" r="2.8" fill="#091326" />
      <circle cx="90" cy="60" r="2.8" fill="#091326" />
      <circle cx="60" cy="89" r="3.2" fill="#091326" />

      {/* Center Hub Cap */}
      <circle
        cx="60"
        cy="60"
        r="17"
        fill="#0b1830"
        stroke="#94a3b8"
        strokeWidth="2.2"
      />
      <circle
        cx="60"
        cy="60"
        r="12"
        fill="url(#wheelHubGrad)"
        stroke={active ? '#bae6fd' : '#38bdf8'}
        strokeWidth="1.4"
      />
      {/* Hub Directional Arrow */}
      <path d="M 60 52 L 65 62 L 60 59.5 L 55 62 Z" fill="#ffffff" />
    </svg>
  );
}

/**
 * Multi-touch Android/Mobile Circular Steering Wheel ("Stir Bulat").
 * Supports both natural circular rim turning and thumb drag across the wheel,
 * with full CSS-rotated landscape compensation and smooth self-centering.
 */
export function VirtualSteeringWheel({
  opacity,
  isRotatedLandscape,
  onSteerChange,
}: {
  opacity: number;
  isRotatedLandscape: boolean;
  onSteerChange: (val: number) => void;
}) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const lastAngleRef = useRef<number | null>(null);
  const lastLocalXRef = useRef<number>(0);
  const accumDegRef = useRef<number>(0);

  const [angleDeg, setAngleDeg] = useState(0);
  const [dragging, setDragging] = useState(false);

  const toLocalCoords = (clientX: number, clientY: number) => {
    const el = wheelRef.current;
    if (!el) return { lx: 0, ly: 0, radius: 56 };
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const sx = clientX - cx;
    const sy = clientY - cy;
    // Stage is rotated +90deg clockwise in portrait->landscape fallback:
    // screen +Y corresponds to local +X, and screen +X corresponds to local -Y.
    const lx = isRotatedLandscape ? sy : sx;
    const ly = isRotatedLandscape ? -sx : sy;
    const radius = Math.min(rect.width, rect.height) * 0.5;
    return { lx, ly, radius };
  };

  const applyWheelDeg = (nextDeg: number) => {
    const clamped = Math.max(-MAX_WHEEL_DEG, Math.min(MAX_WHEEL_DEG, nextDeg));
    accumDegRef.current = clamped;
    setAngleDeg(clamped);
    // Clockwise (+deg) steers Right (-1); Counter-clockwise (-deg) steers Left (+1)
    onSteerChange(-(clamped / MAX_WHEEL_DEG));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;
    setDragging(true);

    const { lx, ly } = toLocalCoords(e.clientX, e.clientY);
    const dist = Math.hypot(lx, ly);
    lastAngleRef.current = dist >= 14 ? Math.atan2(ly, lx) : null;
    lastLocalXRef.current = lx;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    const { lx, ly, radius } = toLocalCoords(e.clientX, e.clientY);
    const dist = Math.hypot(lx, ly);

    if (dist >= 14) {
      const curAngle = Math.atan2(ly, lx);
      if (lastAngleRef.current !== null) {
        let deltaRad = curAngle - lastAngleRef.current;
        if (deltaRad > Math.PI) deltaRad -= Math.PI * 2;
        if (deltaRad < -Math.PI) deltaRad += Math.PI * 2;
        // 1.15x ergonomic gain makes quick thumb turns feel effortless on phones
        const deltaDeg = ((deltaRad * 180) / Math.PI) * 1.15;
        applyWheelDeg(accumDegRef.current + deltaDeg);
      }
      lastAngleRef.current = curAngle;
    } else {
      // Smooth horizontal thumb-slide fallback when finger passes through hub center
      const dx = lx - lastLocalXRef.current;
      const degPerPx = MAX_WHEEL_DEG / Math.max(24, radius * 0.72);
      applyWheelDeg(accumDegRef.current + dx * degPerPx);
      lastAngleRef.current = null;
    }
    lastLocalXRef.current = lx;
  };

  const releaseWheel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    lastAngleRef.current = null;
    accumDegRef.current = 0;
    setDragging(false);
    setAngleDeg(0);
    onSteerChange(0);
  };

  const steerPct = Math.round((angleDeg / MAX_WHEEL_DEG) * 100);

  return (
    <div
      ref={wheelRef}
      style={{ opacity }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={releaseWheel}
      onPointerCancel={releaseWheel}
      role="slider"
      aria-label="Stir Bulat"
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={steerPct}
      className={`pointer-events-auto relative flex h-32 w-32 items-center justify-center rounded-full touch-none select-none cursor-grab active:cursor-grabbing sm:h-36 sm:w-36 ${
        dragging
          ? 'bg-slate-950/65 shadow-[0_0_24px_rgba(56,189,248,0.45)]'
          : 'bg-slate-950/50 shadow-[0_8px_22px_rgba(2,6,23,0.65)]'
      }`}
    >
      {/* Subtle Top Angle Reference Tick */}
      <div className="pointer-events-none absolute -top-1 left-1/2 h-2 w-1 -translate-x-1/2 rounded-full bg-cyan-300/85" />
      <SteeringWheelGraphic
        angleDeg={angleDeg}
        active={dragging}
        className="pointer-events-none h-[92%] w-[92%]"
      />
    </div>
  );
}
