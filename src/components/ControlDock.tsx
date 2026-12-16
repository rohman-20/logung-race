import { useEffect, useState } from 'react';
import {
  Archive,
  Box,
  ChevronDown,
  ChevronUp,
  Code2,
  Download,
  Eye,
  EyeOff,
  Flag,
  Grid3X3,
  Image as ImageIcon,
  Layers,
  X,
} from 'lucide-react';
import {
  CameraPresetId,
  PartVisibilityItem,
  ShadingMode,
} from './SpeedboatViewport';
import { ModelMeshStats } from '../engine/objExporter';

interface ControlDockProps {
  activeCamera: CameraPresetId;
  onSelectCamera: (preset: CameraPresetId) => void;
  shadingMode: ShadingMode;
  onSelectShading: (mode: ShadingMode) => void;
  explodeFactor: number;
  onChangeExplode: (val: number) => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  parts: PartVisibilityItem[];
  partVisibility: Record<string, boolean>;
  onTogglePart: (id: string) => void;
  onResetParts: () => void;
  stats: ModelMeshStats;
  onDownloadOBJ: () => void;
  onDownloadMTL: () => void;
  onDownloadZip: () => void;
  isExportingZip: boolean;
  lastExportMessage: string | null;
  onOpenCodeInspector: () => void;
  showReferencePhoto: boolean;
  onToggleReferencePhoto: () => void;
  onSwitchToGame?: () => void;
}

const CAMERA_OPTIONS: { id: CameraPresetId; label: string }[] = [
  { id: 'hero', label: '3/4 Haluan' },
  { id: 'side', label: 'Samping' },
  { id: 'top', label: 'Atas' },
  { id: 'stern', label: 'Buritan' },
  { id: 'cockpit', label: 'Kokpit' },
];

const SHADING_OPTIONS: { id: ShadingMode; label: string }[] = [
  { id: 'pbr', label: 'PBR' },
  { id: 'clay', label: 'Clay' },
  { id: 'wireframe', label: 'Wireframe' },
];

export function ControlDock({
  activeCamera,
  onSelectCamera,
  shadingMode,
  onSelectShading,
  explodeFactor,
  onChangeExplode,
  showGrid,
  onToggleGrid,
  parts,
  partVisibility,
  onTogglePart,
  onResetParts,
  stats,
  onDownloadOBJ,
  onDownloadMTL,
  onDownloadZip,
  isExportingZip,
  lastExportMessage,
  onOpenCodeInspector,
  showReferencePhoto,
  onToggleReferencePhoto,
  onSwitchToGame,
}: ControlDockProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [partsMenuOpen, setPartsMenuOpen] = useState(false);

  // Keyboard shortcut 'H' to toggle Zen / Cinema mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const visibleCount = parts.filter((p) => partVisibility[p.id] ?? true).length;

  return (
    <>
      {/* Top Minimal Floating Header (Solid high-contrast surface, zero backdrop-blur over WebGL) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-4 p-4 sm:px-6">
        {/* Left: Clean wordmark + unboxed typographic metadata */}
        <div className="pointer-events-auto rounded-xl border border-slate-300/90 bg-white/95 px-4 py-2.5 shadow-sm">
          <div className="flex items-baseline gap-3">
            <h1 className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              Speedboat 3D Studio
            </h1>
            <span className="hidden sm:inline text-xs font-medium text-slate-500 whitespace-nowrap">
              Objek Speedboat · Tanpa Penumpang · Skala 5.0m
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500 font-mono-tabular">
            <span>{stats.vertices.toLocaleString('id-ID')} vert</span>
            <span aria-hidden="true">·</span>
            <span>{stats.triangles.toLocaleString('id-ID')} tri</span>
            <span aria-hidden="true">·</span>
            <span>{stats.parts} komponen</span>
            <span aria-hidden="true">·</span>
            <span>~{stats.estimatedObjKb} KB .OBJ</span>
          </div>
        </div>

        {/* Right: Mode Switch + Primary Export CTAs + Reference Toggle */}
        <div className="pointer-events-auto flex items-center gap-2">
          {onSwitchToGame && (
            <button
              type="button"
              onClick={onSwitchToGame}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Mainkan Game Balap Speedboat 3D BENDUNG LOGUNG"
            >
              <Flag className="h-3.5 w-3.5" />
              <span>Balap 3D</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleReferencePhoto}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showReferencePhoto
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white/95 text-slate-700 hover:bg-slate-50 hover:text-slate-900'
            }`}
            title="Bandingkan dengan foto speedboat asli"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Foto Asli</span>
          </button>

          <button
            type="button"
            onClick={onOpenCodeInspector}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white/95 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Pratinjau isi file Wavefront .OBJ & .MTL"
          >
            <Code2 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Inspeksi OBJ</span>
          </button>

          <button
            type="button"
            onClick={onDownloadZip}
            disabled={isExportingZip}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white/95 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            title="Unduh paket lengkap .ZIP berisi .OBJ + .MTL + tekstur .PNG"
          >
            <Archive className="h-3.5 w-3.5 text-[#1459d1]" />
            <span>{isExportingZip ? 'Menyiapkan...' : 'Paket .ZIP'}</span>
          </button>

          <button
            type="button"
            onClick={onDownloadOBJ}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1459d1] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#0f47b0] active:bg-[#0b398f] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Unduh langsung file geometri 3D Wavefront .OBJ"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh .OBJ</span>
          </button>
        </div>
      </header>

      {/* Brief non-intrusive export toast confirmation */}
      {lastExportMessage && (
        <div
          role="status"
          className="pointer-events-none fixed top-20 right-4 sm:right-6 z-30 rounded-lg border border-slate-300 bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-md"
        >
          {lastExportMessage}
        </div>
      )}

      {/* Optional Reference Photo Comparison Panel (only shown when user clicks "Foto Asli") */}
      {showReferencePhoto && (
        <aside className="fixed top-20 right-4 sm:right-6 z-20 w-72 sm:w-80 overflow-hidden rounded-xl border border-slate-300 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2">
            <span className="text-xs font-semibold text-slate-800">
              Referensi Asli (Penumpang Dihapus)
            </span>
            <button
              type="button"
              onClick={onToggleReferencePhoto}
              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              aria-label="Tutup foto referensi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="bg-slate-100">
            <img
              src="/assets/aistudio/WhatsApp_Image_2026-12-12_at_22.39.24_164acd31.jpeg"
              alt="Foto referensi speedboat 3D"
              referrerPolicy="no-referrer"
              className="h-44 w-full object-cover"
            />
          </div>
          <div className="px-3 py-2 text-[11px] leading-relaxed text-slate-600">
            Subjek penumpang tidak disertakan. Kokpit, jok sport putih-biru, setir di konsol, rangka stainless, dan mesin Yamaha direkonstruksi utuh.
          </div>
        </aside>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Center Occlusion) */}
      <div
        className="fixed bottom-4 left-1/2 z-20 w-[min(940px,94vw)] -translate-x-1/2 transition-transform duration-200 ease-out"
        style={{
          transform: collapsed ? 'translate(-50%, calc(100% - 28px))' : 'translate(-50%, 0)',
        }}
      >
        {/* Collapse / Expand Handle Tab */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => {
              setPartsMenuOpen(false);
              setCollapsed((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-slate-300 bg-white/95 px-3.5 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
          >
            {collapsed ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                <span>Tampilkan Kontrol</span>
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                <span>Sembunyikan Kontrol</span>
              </>
            )}
          </button>
        </div>

        {/* Components Popover Drawer (opens upward from dock when toggled) */}
        {partsMenuOpen && !collapsed && (
          <div className="mb-2 rounded-xl border border-slate-300 bg-white/98 p-3.5 shadow-lg">
            <div className="mb-2.5 flex items-center justify-between border-b border-slate-200 pb-2">
              <div className="text-xs font-semibold text-slate-800">
                Komponen Objek 3D ({visibleCount}/{parts.length} aktif untuk ekspor OBJ)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onResetParts}
                  className="text-xs font-medium text-[#1459d1] hover:underline cursor-pointer"
                >
                  Tampilkan Semua
                </button>
                <button
                  type="button"
                  onClick={onDownloadMTL}
                  className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Unduh .MTL
                </button>
                <button
                  type="button"
                  onClick={() => setPartsMenuOpen(false)}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
                  aria-label="Tutup daftar komponen"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
              {parts.map((part) => {
                const isVis = partVisibility[part.id] ?? true;
                return (
                  <button
                    key={part.id}
                    type="button"
                    onClick={() => onTogglePart(part.id)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                      isVis
                        ? 'border-slate-300 bg-slate-50 text-slate-800 hover:bg-slate-100'
                        : 'border-slate-200 bg-white text-slate-400 hover:text-slate-600'
                    }`}
                  >
                    <span className="truncate">{part.label}</span>
                    {isVis ? (
                      <Eye className="h-3.5 w-3.5 shrink-0 text-[#1459d1]" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Main Horizontal Control Dock */}
        <div className="rounded-xl border border-slate-300/95 bg-white/95 px-3.5 py-2.5 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Camera Presets */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {CAMERA_OPTIONS.map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => onSelectCamera(cam.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeCamera === cam.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>

            {/* Shading Mode Switch */}
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {SHADING_OPTIONS.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onSelectShading(mode.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    shadingMode === mode.id
                      ? 'bg-[#1459d1] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {/* Exploded View Slider */}
            <div className="flex items-center gap-2.5 min-w-[165px]">
              <label
                htmlFor="explode-slider"
                className="text-xs font-medium text-slate-600 whitespace-nowrap"
              >
                Urai
              </label>
              <input
                id="explode-slider"
                type="range"
                min={0}
                max={100}
                value={Math.round(explodeFactor * 100)}
                onChange={(e) => onChangeExplode(Number(e.target.value) / 100)}
                className="studio-range w-24 sm:w-28"
              />
              <span className="w-8 text-right text-xs text-slate-600 font-mono-tabular">
                {Math.round(explodeFactor * 100)}%
              </span>
            </div>

            {/* Utility Controls: Parts Layer Toggle & Grid Toggle */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPartsMenuOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  partsMenuOpen
                    ? 'border-[#1459d1] bg-blue-50 text-[#1459d1]'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Komponen ({visibleCount})</span>
              </button>

              <button
                type="button"
                onClick={onToggleGrid}
                className={`inline-flex items-center justify-center rounded-lg border p-1.5 transition-colors cursor-pointer ${
                  showGrid
                    ? 'border-slate-300 bg-slate-100 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-400 hover:text-slate-700'
                }`}
                title="Tampilkan / Sembunyikan Grid Lantai"
                aria-label="Toggle floor grid"
              >
                <Grid3X3 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-1.5 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <Box className="h-3 w-3 text-slate-400" />
              Seret untuk putar 360° · Gulir untuk zoom · Klik kanan untuk geser
            </span>
            <span className="hidden sm:inline">
              Kompatibel Blender, Maya, 3ds Max, C4D, Unity &amp; Unreal
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
