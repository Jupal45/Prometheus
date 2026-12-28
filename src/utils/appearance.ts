import type {
  AccentPreset,
  AppearancePreferences,
  GlassBlurLevel,
  GlassOpacityLevel,
} from '../types/vault';

export const APPEARANCE_STORAGE_KEY = 'prometheus_appearance_v1';

export const DEFAULT_APPEARANCE: AppearancePreferences = {
  theme: 'dark',
  wallpaper: 'toluca',
  customWallpaperDataUrl: null,
  backdropDim: 34,
  accent: 'sky',
  glassBlur: 'intense',
  glassOpacity: 'balanced',
  galleryDensity: 'comfortable',
};

export const ACCENT_TOKENS: Record<
  AccentPreset,
  { label: string; dark: string; light: string; softDark: string; softLight: string; ring: string; swatch: string }
> = {
  sky: {
    label: 'Cielo',
    dark: '#38bdf8',
    light: '#0284c7',
    softDark: 'rgba(56, 189, 248, 0.16)',
    softLight: 'rgba(2, 132, 199, 0.1)',
    ring: '#38bdf8',
    swatch: '#38bdf8',
  },
  emerald: {
    label: 'Bosque',
    dark: '#34d399',
    light: '#059669',
    softDark: 'rgba(52, 211, 153, 0.16)',
    softLight: 'rgba(5, 150, 105, 0.1)',
    ring: '#34d399',
    swatch: '#10b981',
  },
  amber: {
    label: 'Ámbar',
    dark: '#fbbf24',
    light: '#d97706',
    softDark: 'rgba(251, 191, 36, 0.16)',
    softLight: 'rgba(217, 119, 6, 0.1)',
    ring: '#fbbf24',
    swatch: '#f59e0b',
  },
  violet: {
    label: 'Lavanda',
    dark: '#a78bfa',
    light: '#7c3aed',
    softDark: 'rgba(167, 139, 250, 0.16)',
    softLight: 'rgba(124, 58, 237, 0.1)',
    ring: '#a78bfa',
    swatch: '#8b5cf6',
  },
  slate: {
    label: 'Grafito',
    dark: '#e2e8f0',
    light: '#0f172a',
    softDark: 'rgba(226, 232, 240, 0.14)',
    softLight: 'rgba(15, 23, 42, 0.08)',
    ring: '#94a3b8',
    swatch: '#64748b',
  },
};

export const BLUR_PX: Record<GlassBlurLevel, { main: number; subtle: number }> = {
  subtle: { main: 12, subtle: 8 },
  medium: { main: 20, subtle: 14 },
  intense: { main: 28, subtle: 20 },
};

export const OPACITY_ALPHA: Record<
  GlassOpacityLevel,
  {
    darkTop: number;
    darkBot: number;
    darkSubtle: number;
    lightTop: number;
    lightBot: number;
    lightSubtle: number;
  }
> = {
  light: {
    darkTop: 0.56,
    darkBot: 0.46,
    darkSubtle: 0.48,
    lightTop: 0.72,
    lightBot: 0.62,
    lightSubtle: 0.66,
  },
  balanced: {
    darkTop: 0.78,
    darkBot: 0.7,
    darkSubtle: 0.66,
    lightTop: 0.9,
    lightBot: 0.82,
    lightSubtle: 0.84,
  },
  solid: {
    darkTop: 0.92,
    darkBot: 0.86,
    darkSubtle: 0.84,
    lightTop: 0.97,
    lightBot: 0.93,
    lightSubtle: 0.94,
  },
};

export function sanitizeAppearance(raw: unknown): AppearancePreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_APPEARANCE };
  const input = raw as Partial<AppearancePreferences>;
  const theme = input.theme === 'light' || input.theme === 'dark' ? input.theme : DEFAULT_APPEARANCE.theme;
  const wallpaper =
    input.wallpaper === 'toluca' ||
    input.wallpaper === 'alpine' ||
    input.wallpaper === 'crystal' ||
    input.wallpaper === 'ceramic' ||
    input.wallpaper === 'minimal' ||
    input.wallpaper === 'custom'
      ? input.wallpaper
      : DEFAULT_APPEARANCE.wallpaper;
  const accent =
    input.accent === 'sky' ||
    input.accent === 'emerald' ||
    input.accent === 'amber' ||
    input.accent === 'violet' ||
    input.accent === 'slate'
      ? input.accent
      : DEFAULT_APPEARANCE.accent;
  const glassBlur =
    input.glassBlur === 'subtle' || input.glassBlur === 'medium' || input.glassBlur === 'intense'
      ? input.glassBlur
      : DEFAULT_APPEARANCE.glassBlur;
  const glassOpacity =
    input.glassOpacity === 'light' || input.glassOpacity === 'balanced' || input.glassOpacity === 'solid'
      ? input.glassOpacity
      : DEFAULT_APPEARANCE.glassOpacity;
  const galleryDensity =
    input.galleryDensity === 'comfortable' || input.galleryDensity === 'compact'
      ? input.galleryDensity
      : DEFAULT_APPEARANCE.galleryDensity;
  const backdropDim =
    typeof input.backdropDim === 'number' && Number.isFinite(input.backdropDim)
      ? Math.max(0, Math.min(75, Math.round(input.backdropDim)))
      : DEFAULT_APPEARANCE.backdropDim;
  const customWallpaperDataUrl =
    typeof input.customWallpaperDataUrl === 'string' &&
    input.customWallpaperDataUrl.startsWith('data:image/')
      ? input.customWallpaperDataUrl
      : null;

  return {
    theme,
    wallpaper: wallpaper === 'custom' && !customWallpaperDataUrl ? 'toluca' : wallpaper,
    customWallpaperDataUrl,
    backdropDim,
    accent,
    glassBlur,
    glassOpacity,
    galleryDensity,
  };
}

export function loadAppearancePreferences(): AppearancePreferences {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APPEARANCE };
    return sanitizeAppearance(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}

export function saveAppearancePreferences(prefs: AppearancePreferences): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Fallback without custom image if quota exceeded
    try {
      const stripped = {
        ...prefs,
        customWallpaperDataUrl: null,
        wallpaper: prefs.wallpaper === 'custom' ? 'toluca' : prefs.wallpaper,
      };
      localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(stripped));
    } catch {
      // Ignore storage errors in restricted environments
    }
  }
}

export function applyAppearanceToDocument(prefs: AppearancePreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (prefs.theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const blur = BLUR_PX[prefs.glassBlur];
  const opacity = OPACITY_ALPHA[prefs.glassOpacity];
  const accent = ACCENT_TOKENS[prefs.accent];

  root.style.setProperty('--glass-blur', `${blur.main}px`);
  root.style.setProperty('--glass-blur-subtle', `${blur.subtle}px`);
  root.style.setProperty(
    '--glass-bg-top',
    prefs.theme === 'dark'
      ? `rgba(15, 23, 42, ${opacity.darkTop})`
      : `rgba(255, 255, 255, ${opacity.lightTop})`
  );
  root.style.setProperty(
    '--glass-bg-bot',
    prefs.theme === 'dark'
      ? `rgba(9, 14, 28, ${opacity.darkBot})`
      : `rgba(248, 250, 252, ${opacity.lightBot})`
  );
  root.style.setProperty(
    '--glass-bg-subtle',
    prefs.theme === 'dark'
      ? `rgba(15, 23, 42, ${opacity.darkSubtle})`
      : `rgba(255, 255, 255, ${opacity.lightSubtle})`
  );
  root.style.setProperty(
    '--glass-border',
    prefs.theme === 'dark' ? 'rgba(255, 255, 255, 0.13)' : 'rgba(255, 255, 255, 0.65)'
  );
  root.style.setProperty(
    '--glass-inset',
    prefs.theme === 'dark' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.95)'
  );
  root.style.setProperty(
    '--glass-shadow',
    prefs.theme === 'dark' ? 'rgba(2, 6, 23, 0.68)' : 'rgba(15, 23, 42, 0.16)'
  );
  root.style.setProperty(
    '--prometheus-accent',
    prefs.theme === 'dark' ? accent.dark : accent.light
  );
  root.style.setProperty(
    '--prometheus-accent-soft',
    prefs.theme === 'dark' ? accent.softDark : accent.softLight
  );
}
