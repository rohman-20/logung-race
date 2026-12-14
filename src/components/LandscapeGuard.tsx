import { useEffect, useState } from 'react';

/**
 * Attempts to enter Fullscreen mode and lock screen orientation to Landscape
 * (supported on Android Chrome / Edge / PWA browsers).
 */
export async function requestLandscapeFullscreen(): Promise<void> {
  try {
    const docEl = document.documentElement;
    if (!document.fullscreenElement && docEl.requestFullscreen) {
      await docEl.requestFullscreen();
    }
  } catch {
    // Ignore if browser or iframe restricts fullscreen
  }

  try {
    const orient = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orient && typeof orient.lock === 'function') {
      await orient.lock('landscape');
    }
  } catch {
    // Ignore if device/browser does not support orientation lock
  }
}

export async function toggleLandscapeFullscreen(): Promise<boolean> {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return false;
    }
    await requestLandscapeFullscreen();
    return Boolean(document.fullscreenElement);
  } catch {
    return false;
  }
}

/**
 * Detects whether the current viewport is taller than it is wide (Portrait).
 * When true, the game stage automatically rotates 90 degrees clockwise into a
 * true widescreen Landscape frame (width = 100dvh, height = 100dvw) so the game
 * is ALWAYS played in Landscape even on locked-portrait phones or iframes!
 */
export function useAutoLandscape(): {
  isRotatedLandscape: boolean;
  stageStyle: React.CSSProperties;
} {
  const [dims, setDims] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const update = () => {
      setDims({ w: window.innerWidth, h: window.innerHeight });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  const isRotatedLandscape = dims.h > dims.w;

  const stageStyle: React.CSSProperties = isRotatedLandscape
    ? {
        position: 'fixed',
        top: '50%',
        left: '50%',
        width: `${dims.h}px`,
        height: `${dims.w}px`,
        transform: 'translate(-50%, -50%) rotate(90deg)',
        transformOrigin: 'center center',
      }
    : {
        position: 'relative',
        width: '100vw',
        height: '100dvh',
      };

  return { isRotatedLandscape, stageStyle };
}
