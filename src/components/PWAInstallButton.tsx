import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Ignore clipboard permission denials inside sandboxed iframes
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        title="Install ke HP Android / Buat APK"
        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/60 bg-emerald-600/25 px-2.5 py-1.5 text-[11px] font-black text-emerald-200 hover:bg-emerald-500/35 sm:px-3 sm:py-2 sm:text-xs cursor-pointer transition"
      >
        <Download className="h-3.5 w-3.5 text-emerald-300" />
        <span>{isInstallable ? 'Install App' : 'Install / APK'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-cyan-500/40 bg-[#050e22] p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black tracking-tight text-white">
                    Install Android &amp; Build APK
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    LOGUNG RACE siap dimainkan fullscreen offline di HP
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                aria-label="Tutup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs leading-relaxed text-slate-200">
              {isIOS ? (
                <div className="rounded-xl border border-slate-700/80 bg-slate-900/70 p-3">
                  <div className="font-bold text-cyan-300">Install di iPhone / iPad (Safari)</div>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-slate-300">
                    <li>
                      Ketuk tombol <strong>Bagikan (Share)</strong> di toolbar bawah Safari.
                    </li>
                    <li>
                      Pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
                    </li>
                    <li>Buka ikon <strong>Logung Race</strong> langsung dari beranda.</li>
                  </ol>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/35 p-3">
                  <div className="font-bold text-emerald-300">
                    1. Install Langsung di HP Android (Seperti Aplikasi)
                  </div>
                  <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-slate-200">
                    <li>Buka URL game ini langsung di browser <strong>Google Chrome</strong> Android.</li>
                    <li>
                      Ketuk menu titik tiga (<strong>⋮</strong>) di pojok kanan atas lalu pilih{' '}
                      <strong>Install aplikasi / Tambahkan ke layar utama</strong>.
                    </li>
                    <li>
                      Ikon <strong>Logung Race</strong> akan terpasang fullscreen landscape &amp; bisa dimainkan offline.
                    </li>
                  </ol>
                </div>
              )}

              <div className="rounded-xl border border-cyan-500/35 bg-slate-900/75 p-3">
                <div className="font-bold text-cyan-300">
                  2. Export ke File .APK Android
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-300">
                  <li>
                    <strong>Cara Cepat (Tanpa Android Studio):</strong> Publish game ini, salin URL-nya, buka{' '}
                    <span className="font-semibold text-white">pwabuilder.com</span>, lalu pilih{' '}
                    <strong>Package for Stores → Android</strong> untuk mengunduh file <code>.apk</code>.
                  </li>
                  <li>
                    <strong>Cara Android Studio:</strong> Folder proyek <code>android/</code> sudah siap pakai — cukup export proyek ini lalu buka folder <code>android</code> di Android Studio dan klik <strong>Build → Build APK(s)</strong>.
                  </li>
                </ul>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-cyan-500/50 bg-cyan-600/25 px-3 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/35 cursor-pointer"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedUrl ? 'URL Tersalin' : 'Salin URL Game'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="pointer-events-none fixed bottom-3 left-3 z-50 flex items-center gap-2 rounded-lg border border-amber-400/50 bg-amber-600/90 px-3 py-1.5 text-[11px] font-bold text-white shadow-lg">
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      Mode Offline — Game berjalan dari penyimpanan lokal
    </div>
  );
};
