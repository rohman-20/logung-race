import { useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Map as MapIcon,
  Move,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  cloneDefaultHudLayout,
  ControlScheme,
  DEFAULT_HUD_LAYOUT,
  GameSettings,
  HudElementKey,
  HudElementStyle,
} from '../engine/gameStore';
import { SteeringWheelGraphic } from './SteeringWheelControl';

interface HudTouchLayoutEditorProps {
  settings: GameSettings;
  isRotatedLandscape: boolean;
  onSave: (next: GameSettings) => void;
  onCancel: () => void;
}

const ELEMENTS: { key: HudElementKey; label: string }[] = [
  { key: 'steer', label: 'Stir' },
  { key: 'pedals', label: 'Gas / Rem' },
  { key: 'speedometer', label: 'Speedometer' },
  { key: 'map', label: 'Maps' },
  { key: 'raceInfo', label: 'Info Lap' },
  { key: 'topButtons', label: 'Tombol Atas' },
];

export function HudTouchLayoutEditor({
  settings,
  isRotatedLandscape,
  onSave,
  onCancel,
}: HudTouchLayoutEditorProps) {
  const [draft, setDraft] = useState<GameSettings>(() => ({
    ...settings,
    hudLayout: {
      map: { ...DEFAULT_HUD_LAYOUT.map, ...(settings.hudLayout?.map ?? {}) },
      topButtons: { ...DEFAULT_HUD_LAYOUT.topButtons, ...(settings.hudLayout?.topButtons ?? {}) },
      raceInfo: { ...DEFAULT_HUD_LAYOUT.raceInfo, ...(settings.hudLayout?.raceInfo ?? {}) },
      speedometer: {
        ...DEFAULT_HUD_LAYOUT.speedometer,
        ...(settings.hudLayout?.speedometer ?? {}),
      },
      steer: { ...DEFAULT_HUD_LAYOUT.steer, ...(settings.hudLayout?.steer ?? {}) },
      pedals: { ...DEFAULT_HUD_LAYOUT.pedals, ...(settings.hudLayout?.pedals ?? {}) },
    },
  }));
  const [selectedKey, setSelectedKey] = useState<HudElementKey>('steer');
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [draggingKey, setDraggingKey] = useState<HudElementKey | null>(null);

  const dragRef = useRef<{
    key: HudElementKey;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const getEl = (key: HudElementKey): HudElementStyle => ({
    ...DEFAULT_HUD_LAYOUT[key],
    ...(draft.hudLayout?.[key] ?? {}),
  });

  const patchEl = (key: HudElementKey, patch: Partial<HudElementStyle>) => {
    setDraft((prev) => {
      const curr = {
        ...DEFAULT_HUD_LAYOUT[key],
        ...(prev.hudLayout?.[key] ?? {}),
      };
      return {
        ...prev,
        hudLayout: {
          ...cloneDefaultHudLayout(),
          ...(prev.hudLayout ?? {}),
          [key]: { ...curr, ...patch },
        },
      };
    });
  };

  const handlePointerDown = (key: HudElementKey, e: ReactPointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedKey(key);
    setDraggingKey(key);
    const curr = getEl(key);
    dragRef.current = {
      key,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: curr.x,
      origY: curr.y,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.preventDefault();
    const rawDx = e.clientX - drag.startClientX;
    const rawDy = e.clientY - drag.startClientY;
    const dx = isRotatedLandscape ? rawDy : rawDx;
    const dy = isRotatedLandscape ? -rawDx : rawDy;
    const maxX = Math.max(360, Math.round(window.innerWidth * 0.85));
    const maxY = Math.max(260, Math.round(window.innerHeight * 0.85));
    const nextX = Math.max(-maxX, Math.min(maxX, Math.round(drag.origX + dx)));
    const nextY = Math.max(-maxY, Math.min(maxY, Math.round(drag.origY + dy)));
    patchEl(drag.key, { x: nextX, y: nextY });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setDraggingKey(null);
  };

  const boxClass = (key: HudElementKey) =>
    `pointer-events-auto relative cursor-grab active:cursor-grabbing touch-none select-none rounded-xl ring-2 ${
      selectedKey === key
        ? 'ring-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.5)] z-40'
        : 'ring-cyan-400/75 ring-offset-1 ring-offset-slate-950/60 z-30'
    }`;

  const badge = (key: HudElementKey, label: string, visible: boolean) => (
    <div
      className={`pointer-events-none absolute -top-5 left-0 flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[9px] font-black uppercase shadow ${
        selectedKey === key ? 'bg-amber-400 text-slate-950' : 'bg-cyan-400 text-slate-950'
      }`}
    >
      <Move className="h-2.5 w-2.5" />
      <span>{label}</span>
      {!visible && <span className="ml-0.5 text-rose-900">(MATI)</span>}
    </div>
  );

  const infoEl = getEl('raceInfo');
  const mapEl = getEl('map');
  const topEl = getEl('topButtons');
  const speedoEl = getEl('speedometer');
  const steerEl = getEl('steer');
  const pedalEl = getEl('pedals');
  const sel = getEl(selectedKey);
  const selLabel = ELEMENTS.find((e) => e.key === selectedKey)?.label ?? 'HUD';
  const swapped = Boolean(draft.swapTouchSides);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between p-3 sm:p-5 select-none touch-none"
      style={{
        backgroundColor: 'rgba(3, 10, 26, 0.82)',
        backgroundImage:
          'linear-gradient(rgba(56,189,248,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(56,189,248,0.12) 1px, transparent 1px)',
        backgroundSize: '32px 32px',
      }}
    >
      {/* COMPACT FLOATING EDITOR TOOLBAR AT TOP-CENTER (Collapsible so entire screen is free to drag!) */}
      <div className="pointer-events-none fixed inset-x-0 top-2.5 z-50 flex justify-center px-3">
        <div className="pointer-events-auto w-full max-w-lg rounded-2xl border border-amber-400/70 bg-[#050e22]/95 p-2.5 text-white shadow-2xl backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-400 text-slate-950">
                <Move className="h-3.5 w-3.5" />
              </span>
              <div className="leading-tight">
                <div className="text-[11px] font-black tracking-wide text-amber-300 uppercase">
                  Sentuh &amp; Geser Tombol
                </div>
                <div className="text-[10px] font-semibold text-slate-300">
                  {draggingKey
                    ? `Menggeser ${selLabel} (${sel.x}, ${sel.y})`
                    : `Terpilih: ${selLabel} · Seret langsung di layar`}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPanelCollapsed((c) => !c)}
                title={panelCollapsed ? 'Tampilkan Pengaturan' : 'Perkecil Panel'}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[10px] font-bold text-cyan-200 hover:bg-slate-800 cursor-pointer"
              >
                {panelCollapsed ? (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    <span>Atur</span>
                  </>
                ) : (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    <span>Lipat</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>Batal</span>
              </button>
              <button
                type="button"
                onClick={() => onSave(draft)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#1459d1] px-3 py-1.5 text-[10px] font-black text-white hover:bg-[#1e6ef5] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Simpan</span>
              </button>
            </div>
          </div>

          {!panelCollapsed && (
            <div className="mt-2.5 space-y-2 border-t border-slate-800 pt-2">
              <div className="grid grid-cols-6 gap-1">
                {ELEMENTS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setSelectedKey(item.key)}
                    className={`rounded-lg border px-1 py-1 text-[9px] font-extrabold cursor-pointer ${
                      selectedKey === item.key
                        ? 'border-amber-400 bg-amber-400 text-slate-950'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ['buttons', 'Tombol'],
                    ['wheel', 'Stir Bulat'],
                    ['joystick', 'Joystick'],
                    ['gyro', 'Gyro'],
                  ] as [ControlScheme, string][]
                ).map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, controlScheme: m }))}
                    className={`rounded-lg border px-1.5 py-1 text-[9px] font-extrabold whitespace-nowrap cursor-pointer ${
                      draft.controlScheme === m
                        ? 'border-cyan-400 bg-[#1459d1] text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-[10px]">
                <div>
                  <div className="flex justify-between font-bold text-slate-300">
                    <span>Ukuran</span>
                    <span className="font-mono-tabular text-cyan-300">
                      {Math.round(sel.scale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={1.5}
                    step={0.05}
                    value={sel.scale}
                    onChange={(e) => patchEl(selectedKey, { scale: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </div>
                <div>
                  <div className="flex justify-between font-bold text-slate-300">
                    <span>Transparansi</span>
                    <span className="font-mono-tabular text-cyan-300">
                      {Math.round(sel.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={sel.opacity}
                    onChange={(e) => patchEl(selectedKey, { opacity: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => patchEl(selectedKey, { visible: !sel.visible })}
                    className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-bold cursor-pointer ${
                      sel.visible
                        ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                        : 'border-rose-500/50 bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {sel.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    <span>{sel.visible ? 'Tampil' : 'Sembunyi'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((d) => ({ ...d, swapTouchSides: !d.swapTouchSides }))
                    }
                    className="inline-flex items-center gap-1 rounded border border-cyan-500/50 bg-[#0b2349] px-2 py-1 font-bold text-cyan-200 hover:bg-[#1459d1] cursor-pointer"
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                    <span>Tukar Sisi</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      swapTouchSides: false,
                      hudLayout: cloneDefaultHudLayout(),
                    }))
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-bold text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset Semua</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* TOP ROW DRAGGABLE ELEMENTS (1:1 REAL GAME SCALE) */}
      <div className="relative z-20 flex items-start justify-between gap-2">
        <div className="flex flex-col items-start gap-1.5">
          {/* Info Lap */}
          <div
            onPointerDown={(e) => handlePointerDown('raceInfo', e)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              transform: `translate(${infoEl.x}px, ${infoEl.y}px) scale(${infoEl.scale})`,
              transformOrigin: 'top left',
              opacity: infoEl.visible ? infoEl.opacity : 0.32,
            }}
            className={`flex items-stretch gap-1.5 ${boxClass('raceInfo')}`}
          >
            {badge('raceInfo', 'Info Lap', infoEl.visible)}
            <div className="pointer-events-none flex flex-col justify-center rounded-lg border border-cyan-500/40 bg-[#040d21]/90 px-2 py-1 text-white">
              <span className="text-[8px] font-bold text-cyan-400 uppercase leading-none">
                Posisi
              </span>
              <span className="mt-0.5 font-mono-tabular text-base font-black leading-none text-amber-400">
                1/4
              </span>
            </div>
            <div className="pointer-events-none flex items-center gap-2 rounded-lg border border-slate-700 bg-[#040d21]/90 px-2.5 py-1 text-white">
              <div>
                <div className="text-[8px] font-bold text-slate-400 uppercase leading-none">
                  Putaran
                </div>
                <div className="mt-0.5 font-mono-tabular text-xs font-black leading-none">
                  1/3
                </div>
              </div>
              <div className="h-5 w-px bg-slate-700" />
              <div>
                <div className="text-[8px] font-bold text-slate-400 uppercase leading-none">
                  Waktu
                </div>
                <div className="mt-0.5 font-mono-tabular text-[11px] font-bold leading-none text-cyan-200">
                  00:42.15
                </div>
              </div>
            </div>
          </div>

          {/* Maps */}
          <div
            onPointerDown={(e) => handlePointerDown('map', e)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{
              transform: `translate(${mapEl.x}px, ${mapEl.y}px) scale(${mapEl.scale})`,
              transformOrigin: 'top left',
              opacity: mapEl.visible ? mapEl.opacity : 0.32,
            }}
            className={boxClass('map')}
          >
            {badge('map', 'Maps', mapEl.visible)}
            <div className="pointer-events-none flex h-[112px] w-[128px] flex-col items-center justify-center rounded-lg border border-cyan-500/40 bg-[#040d21]/90 text-cyan-200 shadow-lg">
              <MapIcon className="h-6 w-6 text-cyan-300" />
              <span className="mt-1 text-[10px] font-black tracking-wider uppercase">
                Maps · Logung
              </span>
            </div>
          </div>
        </div>

        {/* Tombol Atas */}
        <div
          onPointerDown={(e) => handlePointerDown('topButtons', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            transform: `translate(${topEl.x}px, ${topEl.y}px) scale(${topEl.scale})`,
            transformOrigin: 'top right',
            opacity: topEl.visible ? topEl.opacity : 0.32,
          }}
          className={`flex items-center gap-1.5 ${boxClass('topButtons')}`}
        >
          {badge('topButtons', 'Tombol Atas', topEl.visible)}
          <div className="pointer-events-none flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#040d21]/90 px-2.5 py-2 text-[11px] font-extrabold text-slate-100">
            <span className="text-cyan-300">CAM</span>
            <span>·</span>
            <span className="text-emerald-300">MAP</span>
            <span>·</span>
            <span>HUD</span>
            <span>·</span>
            <span>||</span>
          </div>
        </div>
      </div>

      {/* BOTTOM ROW DRAGGABLE ELEMENTS (1:1 REAL GAME SCALE) */}
      <div className="relative z-20 flex items-end justify-between gap-3">
        {/* Bottom-Left Slot */}
        <div className="flex items-end gap-3">
          {swapped ? (
            <div
              onPointerDown={(e) => handlePointerDown('pedals', e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                transform: `translate(${pedalEl.x}px, ${pedalEl.y}px) scale(${pedalEl.scale})`,
                transformOrigin: 'bottom left',
                opacity: pedalEl.visible ? pedalEl.opacity : 0.32,
              }}
              className={`flex items-end gap-2 ${boxClass('pedals')}`}
            >
              {badge('pedals', 'Gas / Rem', pedalEl.visible)}
              <div className="pointer-events-none flex flex-col gap-2">
                <div className="flex h-12 w-16 items-center justify-center rounded-xl border-2 border-amber-400 bg-amber-500/25 text-xs font-black text-amber-200">
                  NITRO
                </div>
                <div className="flex h-12 w-16 items-center justify-center rounded-xl border-2 border-rose-500 bg-rose-950/80 text-xs font-black text-rose-200">
                  REM
                </div>
              </div>
              <div className="pointer-events-none flex h-26 w-16 items-center justify-center rounded-2xl border-2 border-cyan-400 bg-[#1459d1]/90 text-sm font-black text-white">
                GAS
              </div>
            </div>
          ) : (
            <div
              onPointerDown={(e) => handlePointerDown('steer', e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                transform: `translate(${steerEl.x}px, ${steerEl.y}px) scale(${steerEl.scale})`,
                transformOrigin: 'bottom left',
                opacity: steerEl.visible ? steerEl.opacity : 0.32,
              }}
              className={`flex items-center gap-2 ${boxClass('steer')}`}
            >
              {badge('steer', 'Stir', steerEl.visible)}
              <div className="pointer-events-none flex items-center gap-2">
                {draft.controlScheme === 'wheel' ? (
                  <div className="flex h-32 w-32 items-center justify-center rounded-full bg-slate-950/60 p-1.5 sm:h-36 sm:w-36">
                    <SteeringWheelGraphic className="h-full w-full" />
                  </div>
                ) : draft.controlScheme === 'joystick' ? (
                  <div className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-cyan-400/80 bg-slate-950/85">
                    <div className="h-12 w-12 rounded-full border-2 border-white bg-[#1459d1]" />
                  </div>
                ) : draft.controlScheme === 'gyro' ? (
                  <div className="rounded-xl border border-cyan-400/70 bg-slate-950/90 px-3 py-2 text-[11px] font-bold text-cyan-300">
                    GYROSCOPE AKTIF
                  </div>
                ) : (
                  <>
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-cyan-400/80 bg-slate-950/85 text-white">
                      <ArrowLeft className="h-7 w-7" />
                    </div>
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-cyan-400/80 bg-slate-950/85 text-white">
                      <ArrowRight className="h-7 w-7" />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Speedometer */}
        <div
          onPointerDown={(e) => handlePointerDown('speedometer', e)}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          style={{
            transform: `translate(${speedoEl.x}px, ${speedoEl.y}px) scale(${speedoEl.scale})`,
            transformOrigin: 'bottom center',
            opacity: speedoEl.visible ? speedoEl.opacity : 0.32,
          }}
          className={`mx-auto ${boxClass('speedometer')}`}
        >
          {badge('speedometer', 'Speedometer', speedoEl.visible)}
          <div className="pointer-events-none w-44 rounded-xl border border-cyan-500/40 bg-[#040d21]/92 px-3 py-2 text-white shadow-lg sm:w-52">
            <div className="flex items-baseline justify-between">
              <div className="flex items-baseline gap-1 font-mono-tabular">
                <span className="text-3xl font-black leading-none text-white">94</span>
                <span className="text-[11px] font-bold text-slate-400">KM/H</span>
              </div>
              <span className="font-mono-tabular text-[11px] font-bold text-cyan-300">51 kn</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full w-3/4 bg-gradient-to-r from-cyan-400 to-amber-400" />
            </div>
          </div>
        </div>

        {/* Bottom-Right Slot */}
        <div className="flex items-end gap-3">
          {swapped ? (
            <div
              onPointerDown={(e) => handlePointerDown('steer', e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                transform: `translate(${steerEl.x}px, ${steerEl.y}px) scale(${steerEl.scale})`,
                transformOrigin: 'bottom right',
                opacity: steerEl.visible ? steerEl.opacity : 0.32,
              }}
              className={`flex items-center gap-2 ${boxClass('steer')}`}
            >
              {badge('steer', 'Stir', steerEl.visible)}
              <div className="pointer-events-none flex items-center gap-2">
                {draft.controlScheme === 'wheel' ? (
                  <div className="flex h-32 w-32 items-center justify-center rounded-full bg-slate-950/60 p-1.5 sm:h-36 sm:w-36">
                    <SteeringWheelGraphic className="h-full w-full" />
                  </div>
                ) : draft.controlScheme === 'joystick' ? (
                  <div className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-cyan-400/80 bg-slate-950/85">
                    <div className="h-12 w-12 rounded-full border-2 border-white bg-[#1459d1]" />
                  </div>
                ) : draft.controlScheme === 'gyro' ? (
                  <div className="rounded-xl border border-cyan-400/70 bg-slate-950/90 px-3 py-2 text-[11px] font-bold text-cyan-300">
                    GYROSCOPE AKTIF
                  </div>
                ) : (
                  <>
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-cyan-400/80 bg-slate-950/85 text-white">
                      <ArrowLeft className="h-7 w-7" />
                    </div>
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl border-2 border-cyan-400/80 bg-slate-950/85 text-white">
                      <ArrowRight className="h-7 w-7" />
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div
              onPointerDown={(e) => handlePointerDown('pedals', e)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{
                transform: `translate(${pedalEl.x}px, ${pedalEl.y}px) scale(${pedalEl.scale})`,
                transformOrigin: 'bottom right',
                opacity: pedalEl.visible ? pedalEl.opacity : 0.32,
              }}
              className={`flex items-end gap-2 ${boxClass('pedals')}`}
            >
              {badge('pedals', 'Gas / Rem', pedalEl.visible)}
              <div className="pointer-events-none flex flex-col gap-2">
                <div className="flex h-12 w-16 items-center justify-center rounded-xl border-2 border-amber-400 bg-amber-500/25 text-xs font-black text-amber-200">
                  NITRO
                </div>
                <div className="flex h-12 w-16 items-center justify-center rounded-xl border-2 border-rose-500 bg-rose-950/80 text-xs font-black text-rose-200">
                  REM
                </div>
              </div>
              <div className="pointer-events-none flex h-26 w-16 items-center justify-center rounded-2xl border-2 border-cyan-400 bg-[#1459d1]/90 text-sm font-black text-white">
                GAS
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
