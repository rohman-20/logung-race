import { useEffect, useState } from 'react';
import { Play, Waves } from 'lucide-react';
import { requestLandscapeFullscreen } from './LandscapeGuard';

interface SplashScreenProps {
  onStartGame: () => void;
  onTriggerSplashAudio: () => void;
}

export function SplashScreen({
  onStartGame,
  onTriggerSplashAudio,
}: SplashScreenProps) {
  const [stage, setStage] = useState<'studio' | 'title'>('studio');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setStage('title');
    }, 2200);
    return () => window.clearTimeout(timer);
  }, []);

  if (stage === 'studio') {
    return (
      <div
        onClick={() => {
          onTriggerSplashAudio();
          void requestLandscapeFullscreen();
          setStage('title');
        }}
        className="fixed inset-0 z-40 flex cursor-pointer flex-col items-center justify-center bg-[#030816] text-white select-none"
      >
        {/* Radial cyan-blue studio glow */}
        <div
          className="pointer-events-none absolute h-72 w-72 rounded-full opacity-40"
          style={{
            background:
              'radial-gradient(circle, rgba(34,211,238,0.55) 0%, rgba(20,89,209,0.22) 52%, rgba(3,8,22,0) 75%)',
          }}
        />

        {/* Stylized Dolphin Studio Emblem */}
        <div className="relative flex flex-col items-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-cyan-400/50 bg-[#071838] shadow-[0_0_45px_rgba(34,211,238,0.35)] sm:h-24 sm:w-24">
            <svg
              viewBox="0 0 64 64"
              className="h-12 w-12 text-cyan-300 sm:h-14 sm:w-14"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M10 42C16 26 28 16 44 16C48 16 53 18 56 22C50 22 46 25 43 29C47 30 50 32 52 35C44 35 38 38 33 44C30 41 25 39 18 40L12 46L10 42Z"
                fill="currentColor"
              />
              <path
                d="M27 19L33 10L36 18"
                stroke="#38bdf8"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M8 50C16 46 24 54 32 50C40 46 48 54 56 50"
                stroke="#38bdf8"
                strokeWidth="3"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <div className="mt-4 text-center sm:mt-6">
            <div className="text-2xl font-black tracking-[0.28em] text-white sm:text-4xl">
              DOLPHIN STUDIO
            </div>
            <div className="mt-1.5 text-[11px] font-extrabold tracking-[0.42em] text-cyan-400 uppercase sm:text-xs">
              PRESENTS
            </div>
          </div>
        </div>

        <div className="absolute bottom-5 text-[11px] font-semibold tracking-wider text-slate-400 sm:bottom-8">
          Ketuk layar untuk lanjut (Mode Landscape)
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between bg-gradient-to-t from-[#030917]/92 via-[#04122b]/30 to-[#030917]/65 p-4 text-white sm:p-8">
      {/* Top Developer Identity */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5 rounded-lg border border-cyan-500/35 bg-[#051026]/90 px-3 py-1.5 sm:px-3.5 sm:py-2">
          <Waves className="h-4 w-4 text-cyan-400" />
          <div>
            <div className="text-[11px] font-black tracking-[0.2em] text-cyan-300 uppercase">
              DOLPHIN STUDIO
            </div>
            <div className="text-[10px] font-medium text-slate-400">
              BENDUNG LOGUNG · Desa Kandangmas · Kudus
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Landscape Hero Row: Title Left + START GAME CTA Right */}
      <div className="flex flex-row items-end justify-between gap-4">
        <div>
          <div className="inline-block rounded border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-extrabold tracking-[0.22em] text-cyan-300 uppercase sm:px-2.5 sm:py-1 sm:text-[11px]">
            3D SPEEDBOAT RACING SIMULATOR
          </div>
          <h1 className="mt-1.5 text-4xl font-black italic leading-none tracking-tight text-white drop-shadow-md sm:text-6xl lg:text-7xl">
            LOGUNG <span className="text-cyan-400">RACE</span>
          </h1>
          <p className="mt-1.5 text-xs font-extrabold tracking-[0.22em] text-sky-200 uppercase sm:text-sm">
            FEEL THE SPEED. CONQUER THE LAKE.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            onTriggerSplashAudio();
            void requestLandscapeFullscreen();
            onStartGame();
          }}
          className="pointer-events-auto inline-flex shrink-0 items-center gap-2.5 rounded-xl border border-cyan-300/70 bg-[#1459d1] px-6 py-3.5 text-sm font-black tracking-[0.14em] text-white shadow-[0_0_32px_rgba(20,89,209,0.6)] transition-colors hover:bg-[#1e6ef5] sm:px-8 sm:py-4 sm:text-base cursor-pointer"
        >
          <Play className="h-5 w-5 fill-current" />
          <span>START GAME</span>
        </button>
      </div>
    </div>
  );
}
