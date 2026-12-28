import type { AppearancePreferences, WallpaperPresetId } from '../types/vault';
import { DEFAULT_APPEARANCE } from '../utils/appearance';

import bgTolucaNightUrl from '../assets/images/bg_toluca_night_forest_1794598712302.jpg';
import alpineMistUrl from '../assets/images/gallery_alpine_mist_1794594378676.jpg';
import whiteArchUrl from '../assets/images/gallery_white_architecture_1794594379417.jpg';
import ceramicStillUrl from '../assets/images/gallery_ceramic_still_1794594379273.jpg';

export const WALLPAPER_SOURCES: Record<
  Exclude<WallpaperPresetId, 'minimal' | 'custom'>,
  string
> = {
  toluca: bgTolucaNightUrl,
  alpine: alpineMistUrl,
  crystal: whiteArchUrl,
  ceramic: ceramicStillUrl,
};

interface LiquidGlassBackgroundProps {
  prefs?: AppearancePreferences;
}

export function LiquidGlassBackground({
  prefs = DEFAULT_APPEARANCE,
}: LiquidGlassBackgroundProps) {
  const isDark = prefs.theme === 'dark';
  const dimFactor = Math.max(0, Math.min(75, prefs.backdropDim)) / 100;
  const imageUrl =
    prefs.wallpaper === 'custom' && prefs.customWallpaperDataUrl
      ? prefs.customWallpaperDataUrl
      : prefs.wallpaper !== 'minimal' && prefs.wallpaper !== 'custom'
      ? WALLPAPER_SOURCES[prefs.wallpaper]
      : null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-slate-100 dark:bg-slate-950 transition-colors duration-300"
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center scale-[1.01] transition-opacity duration-500"
        />
      ) : (
        <div
          className="h-full w-full"
          style={{
            background: isDark
              ? 'radial-gradient(circle at 20% 15%, rgba(56, 189, 248, 0.14), transparent 45%), radial-gradient(circle at 80% 85%, rgba(100, 116, 139, 0.16), transparent 48%), linear-gradient(160deg, #070c18 0%, #0f172a 55%, #060a14 100%)'
              : 'radial-gradient(circle at 18% 18%, rgba(56, 189, 248, 0.16), transparent 45%), radial-gradient(circle at 84% 78%, rgba(148, 163, 184, 0.22), transparent 50%), linear-gradient(160deg, #ffffff 0%, #f1f5f9 55%, #e2e8f0 100%)',
          }}
        />
      )}

      {/* Adaptive contrast scrim */}
      <div
        className="absolute inset-0 transition-all duration-300"
        style={{
          background: isDark
            ? `linear-gradient(180deg, rgba(6, 10, 20, ${(dimFactor * 1.05).toFixed(2)}) 0%, rgba(15, 23, 42, ${(dimFactor * 0.68).toFixed(2)}) 45%, rgba(6, 10, 20, ${(Math.min(0.88, dimFactor * 1.38)).toFixed(2)}) 100%)`
            : `linear-gradient(180deg, rgba(248, 250, 252, ${(Math.min(0.86, 0.34 + dimFactor * 0.65)).toFixed(2)}) 0%, rgba(255, 255, 255, ${(Math.min(0.82, 0.26 + dimFactor * 0.58)).toFixed(2)}) 50%, rgba(241, 245, 249, ${(Math.min(0.9, 0.42 + dimFactor * 0.6)).toFixed(2)}) 100%)`,
        }}
      />
    </div>
  );
}
