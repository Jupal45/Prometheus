export type FileCategory =
  | 'image'
  | 'pdf'
  | 'document'
  | 'archive'
  | 'audio'
  | 'video'
  | 'password'
  | 'other';

export interface VaultFileMeta {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  category: FileCategory;
  createdAt: number;
  folderId: string | null;
  sha256: string;
  encryptedWithFolder?: boolean;
}

export interface FolderLockConfig {
  saltB64: string;
  iterations: number;
  verifierB64: string;
  updatedAt: number;
}

export interface VaultFolder {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  lock?: FolderLockConfig;
}

export interface MusicPlaylist {
  id: string;
  name: string;
  createdAt: number;
  trackIds: string[];
}

export type PasswordCategory = 'personal' | 'work' | 'finance' | 'social' | 'other';

export interface PasswordEntryPayload {
  title: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  category: PasswordCategory;
  updatedAt: number;
}

export interface PasswordEntryItem extends PasswordEntryPayload {
  fileId: string;
  createdAt: number;
  sha256: string;
}

export interface VaultManifest {
  version: number;
  files: VaultFileMeta[];
  folders: VaultFolder[];
  playlists: MusicPlaylist[];
}

export interface VaultSecurityConfig {
  version: number;
  saltB64: string;
  iterations: number;
  phase1HashB64: string;
  phase2HashB64: string;
  phase3HashB64: string;
  phase3Prompt: string;
  decoySaltB64?: string;
  decoyPhase3HashB64?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ZipEntryItem {
  path: string;
  name: string;
  size: number;
  compressedSize: number;
  isDir: boolean;
  category: FileCategory;
  mimeType: string;
}

export type AppSection = 'gallery' | 'archives' | 'passwords' | 'music' | 'settings';
export type SettingsTab = 'security' | 'appearance';
export type GalleryFilter = 'all' | 'image' | 'document' | 'archive';

export type WallpaperPresetId = 'toluca' | 'alpine' | 'crystal' | 'ceramic' | 'minimal' | 'custom';
export type ThemeMode = 'dark' | 'light';
export type AccentPreset = 'sky' | 'emerald' | 'amber' | 'violet' | 'slate';
export type GlassBlurLevel = 'subtle' | 'medium' | 'intense';
export type GlassOpacityLevel = 'light' | 'balanced' | 'solid';
export type GalleryDensity = 'comfortable' | 'compact';

export interface AppearancePreferences {
  theme: ThemeMode;
  wallpaper: WallpaperPresetId;
  customWallpaperDataUrl: string | null;
  backdropDim: number; // 0 to 75
  accent: AccentPreset;
  glassBlur: GlassBlurLevel;
  glassOpacity: GlassOpacityLevel;
  galleryDensity: GalleryDensity;
}
