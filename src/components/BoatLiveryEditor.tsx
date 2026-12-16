import { useState } from 'react';
import { Palette, RotateCcw } from 'lucide-react';
import {
  BoatClassSpec,
  BoatCustomLivery,
  DEFAULT_CUSTOM_LIVERY,
  hasCustomLiveryChanges,
  LIVERY_COLOR_PALETTE,
  LIVERY_PATTERN_OPTIONS,
} from '../engine/gameStore';

interface BoatLiveryEditorProps {
  boat: BoatClassSpec;
  livery: BoatCustomLivery;
  onChange: (next: BoatCustomLivery) => void;
  compact?: boolean;
}

type ColorZone = 'primary' | 'secondary' | 'accent';

const ZONE_META: { key: ColorZone; label: string }[] = [
  { key: 'primary', label: 'Utama' },
  { key: 'secondary', label: 'Kombinasi' },
  { key: 'accent', label: 'Aksen' },
];

export function BoatLiveryEditor({
  boat,
  livery,
  onChange,
  compact = false,
}: BoatLiveryEditorProps) {
  const [activeZone, setActiveZone] = useState<ColorZone>('primary');

  const resolvedPrimary = livery.primaryColor || boat.defaultColor;
  const resolvedSecondary = livery.secondaryColor || boat.secondaryColor;
  const resolvedAccent = livery.accentColor || boat.accentColor;

  const activeHex =
    activeZone === 'primary'
      ? resolvedPrimary
      : activeZone === 'secondary'
      ? resolvedSecondary
      : resolvedAccent;

  const activeRaw =
    activeZone === 'primary'
      ? livery.primaryColor
      : activeZone === 'secondary'
      ? livery.secondaryColor
      : livery.accentColor;

  const setZoneColor = (hex: string) => {
    if (activeZone === 'primary') {
      onChange({ ...livery, primaryColor: hex });
    } else if (activeZone === 'secondary') {
      onChange({
        ...livery,
        secondaryColor: hex,
        pattern:
          hex && (livery.pattern === 'solid' || (livery.pattern === 'default' && boat.colorPattern === 'solid'))
            ? 'two_tone'
            : livery.pattern,
      });
    } else {
      onChange({ ...livery, accentColor: hex });
    }
  };

  const isEdited = hasCustomLiveryChanges(livery);

  return (
    <div className={compact ? 'space-y-2.5 text-white' : 'space-y-3.5 text-white'}>
      {/* Header + Reset */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-200">
          <Palette className="h-3.5 w-3.5 text-cyan-400" />
          <span>Edit Livery &amp; Warna</span>
        </div>
        <button
          type="button"
          disabled={!isEdited}
          onClick={() => onChange({ ...DEFAULT_CUSTOM_LIVERY })}
          className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-200 transition-colors hover:border-cyan-400 hover:text-white disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3 text-cyan-400" />
          <span>Reset Asli</span>
        </button>
      </div>

      {/* 1. Livery Pattern Grid */}
      <div>
        <div className="mb-1 text-[10px] font-semibold text-slate-400">
          Corak Livery Lambung
        </div>
        <div className="grid grid-cols-4 gap-1">
          {LIVERY_PATTERN_OPTIONS.map((opt) => {
            const active = livery.pattern === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                title={opt.desc}
                onClick={() => onChange({ ...livery, pattern: opt.id })}
                className={`rounded-lg border px-1.5 py-1.5 text-[10px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'border-cyan-400 bg-cyan-500/20 text-white'
                    : 'border-slate-800 bg-slate-900/90 text-slate-300 hover:border-slate-600 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. 3-Zone Color Tabs (Utama / Kombinasi / Aksen) */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-slate-400">
          <span>Warna Cat</span>
          <span className="font-mono text-[10px] text-slate-300 uppercase">{activeHex}</span>
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-900/95 p-1">
          {ZONE_META.map((z) => {
            const selected = activeZone === z.key;
            const zoneColor =
              z.key === 'primary'
                ? resolvedPrimary
                : z.key === 'secondary'
                ? resolvedSecondary
                : resolvedAccent;
            return (
              <button
                key={z.key}
                type="button"
                onClick={() => setActiveZone(z.key)}
                className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#1459d1] text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/60"
                  style={{ backgroundColor: zoneColor }}
                />
                <span>{z.label}</span>
              </button>
            );
          })}
        </div>

        {/* Swatch Palette + Native Custom Color Picker */}
        <div className="mt-2 grid grid-cols-7 gap-1.5">
          {LIVERY_COLOR_PALETTE.map((sw) => {
            const isSelected = activeHex.toLowerCase() === sw.hex.toLowerCase();
            return (
              <button
                key={sw.hex}
                type="button"
                title={sw.name}
                aria-label={`${activeZone} ${sw.name}`}
                onClick={() => setZoneColor(sw.hex)}
                className={`h-7 w-full rounded-md border-2 transition-transform cursor-pointer ${
                  isSelected
                    ? 'scale-105 border-white ring-1 ring-cyan-400'
                    : 'border-slate-700 hover:scale-105 hover:border-slate-400'
                }`}
                style={{ backgroundColor: sw.hex }}
              />
            );
          })}

          {/* Free Custom Color Wheel Picker */}
          <label
            title="Pilih Warna Bebas"
            className={`relative flex h-7 w-full cursor-pointer items-center justify-center overflow-hidden rounded-md border-2 text-[9px] font-black text-white ${
              activeRaw &&
              !LIVERY_COLOR_PALETTE.some(
                (sw) => sw.hex.toLowerCase() === activeRaw.toLowerCase()
              )
                ? 'border-white ring-1 ring-cyan-400'
                : 'border-slate-600 hover:border-cyan-400'
            }`}
            style={{
              background:
                'conic-gradient(#ef4444, #f59e0b, #22c55e, #38bdf8, #6366f1, #ec4899, #ef4444)',
            }}
          >
            <input
              type="color"
              value={activeHex}
              onChange={(e) => setZoneColor(e.target.value)}
              aria-label="Pilih Warna Bebas"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            <span className="rounded bg-slate-950/70 px-1 leading-none">+</span>
          </label>
        </div>
      </div>

      {/* 3. Custom Hull Text & Race Number */}
      <div className="grid grid-cols-12 gap-1.5">
        <label className="col-span-8 flex flex-col gap-0.5">
          <span className="text-[10px] font-semibold text-slate-400">Tulisan Lambung</span>
          <input
            type="text"
            maxLength={16}
            value={livery.customText}
            onChange={(e) =>
              onChange({
                ...livery,
                customText: e.target.value.slice(0, 16),
              })
            }
            placeholder={boat.name}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] font-bold text-white outline-none placeholder:text-slate-500 focus:border-cyan-400"
          />
        </label>

        <label className="col-span-4 flex flex-col gap-0.5">
          <span className="text-[10px] font-semibold text-slate-400">No. Balap</span>
          <input
            type="text"
            maxLength={3}
            value={livery.raceNumber}
            onChange={(e) =>
              onChange({
                ...livery,
                raceNumber: e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3),
              })
            }
            placeholder="40"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-center font-mono text-[11px] font-black text-amber-300 uppercase outline-none placeholder:text-slate-600 focus:border-cyan-400"
          />
        </label>
      </div>
    </div>
  );
}
