import { useRef, useState } from 'react';
import { ImagePlus, Moon, RotateCcw, Sun } from 'lucide-react';
import type {
  AccentPreset,
  AppearancePreferences,
  GalleryDensity,
  GlassBlurLevel,
  GlassOpacityLevel,
  WallpaperPresetId,
} from '../types/vault';
import { ACCENT_TOKENS, DEFAULT_APPEARANCE } from '../utils/appearance';
import { WALLPAPER_SOURCES } from './LiquidGlassBackground';

interface AppearanceViewProps {
  prefs: AppearancePreferences;
  onChange: (next: AppearancePreferences) => void;
}

const WALLPAPER_OPTIONS: { id: WallpaperPresetId; label: string }[] = [
  { id: 'toluca', label: 'Toluca noche' },
  { id: 'alpine', label: 'Lago alpino' },
  { id: 'crystal', label: 'Cristal' },
  { id: 'ceramic', label: 'Cerámica' },
  { id: 'minimal', label: 'Minimalista' },
];

const BLUR_OPTIONS: { id: GlassBlurLevel; label: string }[] = [
  { id: 'subtle', label: 'Suave' },
  { id: 'medium', label: 'Medio' },
  { id: 'intense', label: 'Intenso' },
];

const OPACITY_OPTIONS: { id: GlassOpacityLevel; label: string }[] = [
  { id: 'light', label: 'Translúcido' },
  { id: 'balanced', label: 'Equilibrado' },
  { id: 'solid', label: 'Sólido' },
];

const DENSITY_OPTIONS: { id: GalleryDensity; label: string }[] = [
  { id: 'comfortable', label: 'Cómoda' },
  { id: 'compact', label: 'Compacta' },
];

const ACCENT_LIST: AccentPreset[] = ['sky', 'emerald', 'amber', 'violet', 'slate'];

async function resizeImageToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo cargar la imagen.'));
      el.src = objectUrl;
    });

    const maxDim = 1920;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo procesar la imagen.');
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function AppearanceView({ prefs, onChange }: AppearanceViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState('');

  const handleUploadWallpaper = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError('');

    try {
      if (!file.type.startsWith('image/')) {
        setUploadError('Selecciona una imagen válida (JPG, PNG o WebP).');
        return;
      }
      const dataUrl = await resizeImageToDataUrl(file);
      onChange({
        ...prefs,
        wallpaper: 'custom',
        customWallpaperDataUrl: dataUrl,
      });
    } catch {
      setUploadError('No se pudo aplicar esa imagen como fondo.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Tema y acento */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Tema de la interfaz
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onChange({ ...prefs, theme: 'dark' })}
              className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-medium transition-all cursor-pointer ${
                prefs.theme === 'dark'
                  ? 'border-sky-400/70 bg-slate-900 text-white shadow-sm'
                  : 'border-slate-300/70 dark:border-white/10 bg-white/50 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-white/10'
              }`}
            >
              <Moon className="h-4 w-4" />
              <span>Oscuro</span>
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...prefs, theme: 'light' })}
              className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-sm font-medium transition-all cursor-pointer ${
                prefs.theme === 'light'
                  ? 'border-sky-500/70 bg-white text-slate-900 shadow-sm'
                  : 'border-slate-300/70 dark:border-white/10 bg-white/50 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-white/10'
              }`}
            >
              <Sun className="h-4 w-4" />
              <span>Claro</span>
            </button>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Color de acento
          </h3>
          <div className="flex flex-wrap items-center gap-2.5">
            {ACCENT_LIST.map((preset) => {
              const token = ACCENT_TOKENS[preset];
              const active = prefs.accent === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange({ ...prefs, accent: preset })}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? 'border-slate-900 dark:border-white bg-white/90 dark:bg-white/15 text-slate-900 dark:text-white'
                      : 'border-slate-300/70 dark:border-white/10 bg-white/50 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-white/10'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: token.swatch }}
                  />
                  <span>{token.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Fondo de pantalla */}
      <section className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Fondo de pantalla
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Elige un paisaje o carga una imagen desde tu dispositivo.
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadWallpaper}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-300/80 dark:border-white/15 bg-white/70 dark:bg-white/5 px-3.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/10 cursor-pointer"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            <span>Subir imagen propia</span>
          </button>
        </div>

        {uploadError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{uploadError}</p>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
          {WALLPAPER_OPTIONS.map((opt) => {
            const active = prefs.wallpaper === opt.id;
            const imgSrc = opt.id !== 'minimal' && opt.id !== 'custom' ? WALLPAPER_SOURCES[opt.id] : null;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...prefs, wallpaper: opt.id })}
                className={`group relative overflow-hidden rounded-2xl border aspect-[4/3] text-left transition-all cursor-pointer ${
                  active
                    ? 'border-sky-400 ring-2 ring-sky-400/40'
                    : 'border-slate-300/70 dark:border-white/15 hover:border-slate-400 dark:hover:border-white/30'
                }`}
              >
                {imgSrc ? (
                  <img
                    src={imgSrc}
                    alt={opt.label}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full bg-gradient-to-br from-slate-200 via-slate-100 to-white dark:from-slate-900 dark:via-slate-800 dark:to-slate-950" />
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 to-transparent px-2.5 py-2">
                  <span className="text-[11px] font-medium text-white">{opt.label}</span>
                </div>
              </button>
            );
          })}

          {prefs.customWallpaperDataUrl && (
            <button
              type="button"
              onClick={() => onChange({ ...prefs, wallpaper: 'custom' })}
              className={`group relative overflow-hidden rounded-2xl border aspect-[4/3] text-left transition-all cursor-pointer ${
                prefs.wallpaper === 'custom'
                  ? 'border-sky-400 ring-2 ring-sky-400/40'
                  : 'border-slate-300/70 dark:border-white/15'
              }`}
            >
              <img
                src={prefs.customWallpaperDataUrl}
                alt="Fondo propio"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 to-transparent px-2.5 py-2">
                <span className="text-[11px] font-medium text-white">Propio</span>
              </div>
            </button>
          )}
        </div>
      </section>

      {/* Cristal líquido */}
      <section className="space-y-4 pt-2 border-t border-slate-200/70 dark:border-white/10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Desenfoque de cristal
            </span>
            <div className="flex items-center gap-1 rounded-xl border border-slate-300/70 dark:border-white/10 bg-white/50 dark:bg-white/5 p-1">
              {BLUR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ ...prefs, glassBlur: opt.id })}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-[11px] sm:text-xs whitespace-nowrap transition-colors cursor-pointer ${
                    prefs.glassBlur === opt.id
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-medium'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Opacidad de paneles
            </span>
            <div className="flex items-center gap-1 rounded-xl border border-slate-300/70 dark:border-white/10 bg-white/50 dark:bg-white/5 p-1">
              {OPACITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ ...prefs, glassOpacity: opt.id })}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-[11px] sm:text-xs whitespace-nowrap transition-colors cursor-pointer ${
                    prefs.glassOpacity === opt.id
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-medium'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Densidad de galería
            </span>
            <div className="flex items-center gap-1 rounded-xl border border-slate-300/70 dark:border-white/10 bg-white/50 dark:bg-white/5 p-1">
              {DENSITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ ...prefs, galleryDensity: opt.id })}
                  className={`flex-1 rounded-lg px-2 py-1.5 text-[11px] sm:text-xs whitespace-nowrap transition-colors cursor-pointer ${
                    prefs.galleryDensity === opt.id
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-medium'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Oscurecimiento del fondo
            </span>
            <span className="tabular-nums text-slate-500 dark:text-slate-400">
              {prefs.backdropDim}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={75}
            step={1}
            value={prefs.backdropDim}
            onChange={(e) => onChange({ ...prefs, backdropDim: Number(e.target.value) })}
            className="w-full accent-sky-500 cursor-pointer"
          />
        </div>
      </section>

      <div className="flex justify-end pt-2 border-t border-slate-200/70 dark:border-white/10">
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_APPEARANCE })}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300/70 dark:border-white/15 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Restablecer aspecto</span>
        </button>
      </div>
    </div>
  );
}
