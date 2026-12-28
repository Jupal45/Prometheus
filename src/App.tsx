import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import { Upload } from 'lucide-react';
import type {
  AppSection,
  AppearancePreferences,
  GalleryFilter,
  MusicPlaylist,
  PasswordEntryItem,
  PasswordEntryPayload,
  SettingsTab,
  VaultFileMeta,
  VaultFolder,
  VaultManifest,
  VaultSecurityConfig,
} from './types/vault';
import {
  applyAppearanceToDocument,
  loadAppearancePreferences,
  saveAppearancePreferences,
} from './utils/appearance';
import {
  base64ToBytes,
  createFolderLockConfig,
  createSecurityConfig,
  deriveFolderAesKey,
  verifyFolderPassword,
} from './utils/crypto';
import { isZipArchive } from './utils/fileClassification';
import { buildVaultBackupZip, parseVaultBackupZip } from './utils/backup';
import {
  CREDENTIAL_MIME,
  decodePasswordPayload,
  encodePasswordPayload,
  sanitizeCredentialFilename,
} from './utils/passwordEntries';
import { getNextTrackIndex } from './utils/vaultState';
import {
  clearDecoyKeyInConfig,
  createOrUnlockDemoVault,
  getSecurityConfig,
  readDecryptedFile,
  reEncryptFileWithKey,
  removeEncryptedFile,
  saveDecoyManifest,
  saveManifest,
  saveSecurityConfig,
  setDecoyKeyInConfig,
  storeEncryptedFile,
  wipeEntireVault,
} from './utils/vaultStorage';
import { LiquidGlassBackground } from './components/LiquidGlassBackground';
import { IntroSplash } from './components/IntroSplash';
import { AuthGate } from './components/AuthGate';
import { TopNav } from './components/TopNav';
import { GalleryGrid } from './components/GalleryGrid';
import { ArchiveView } from './components/ArchiveView';
import {
  FullscreenPhotoViewer,
  type FullscreenImageItem,
} from './components/FullscreenPhotoViewer';
import {
  DocumentViewerModal,
  type DocumentViewerTarget,
} from './components/DocumentViewerModal';
import {
  MusicPlaylistView,
  type ActiveAudioTrack,
} from './components/MusicPlaylistView';
import { MiniAudioPlayer } from './components/MiniAudioPlayer';
import { SecurityView } from './components/SecurityView';
import { AppearanceView } from './components/AppearanceView';
import { PasswordsView } from './components/PasswordsView';
import {
  FolderLockModal,
  type FolderLockModalMode,
} from './components/FolderLockModal';

type OpenArchiveState =
  | { kind: 'zip'; file: VaultFileMeta; bytes: Uint8Array }
  | { kind: 'folder'; folder: VaultFolder };

interface FolderLockModalState {
  mode: FolderLockModalMode;
  folder: VaultFolder;
  openAfter?: boolean;
}

export default function App() {
  const [initializing, setInitializing] = useState(true);
  const [showSplash, setShowSplash] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') !== '1';
  });
  const [appearance, setAppearance] = useState<AppearancePreferences>(() => {
    const loaded = loadAppearancePreferences();
    applyAppearanceToDocument(loaded);
    return loaded;
  });
  const [securityConfig, setSecurityConfig] =
    useState<VaultSecurityConfig | null>(null);
  const [masterKey, setMasterKey] = useState<CryptoKey | null>(null);
  const [isDecoySession, setIsDecoySession] = useState(false);
  const [manifest, setManifest] = useState<VaultManifest | null>(null);

  const [activeSection, setActiveSection] = useState<AppSection>('gallery');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('security');
  const [galleryFilter, setGalleryFilter] = useState<GalleryFilter>('all');
  const [openArchive, setOpenArchive] = useState<OpenArchiveState | null>(null);

  const [unlockedFolderKeys, setUnlockedFolderKeys] = useState<
    Record<string, CryptoKey>
  >({});
  const [folderLockModal, setFolderLockModal] =
    useState<FolderLockModalState | null>(null);

  const [passwordEntries, setPasswordEntries] = useState<PasswordEntryItem[]>([]);
  const [passwordsLoading, setPasswordsLoading] = useState(false);

  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const thumbnailsRef = useRef<Record<string, string>>({});

  // Fullscreen photo viewer state
  const [fullscreenImages, setFullscreenImages] = useState<
    FullscreenImageItem[]
  >([]);
  const [fullscreenIndex, setFullscreenIndex] = useState<number>(0);

  // Document / PDF / binary viewer modal state
  const [docTarget, setDocTarget] = useState<DocumentViewerTarget | null>(null);

  // Drag-and-drop and file picker state
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImportTargetRef = useRef<{
    folderId: string | null;
    playlistId: string | null;
  }>({ folderId: null, playlistId: null });

  // Music player state
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const [activePlaylistId, setActivePlaylistId] = useState<string>('');
  const [currentTrack, setCurrentTrack] = useState<ActiveAudioTrack | null>(
    null
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [volume, setVolume] = useState(0.85);

  const revokeAllThumbnails = useCallback(() => {
    Object.values(thumbnailsRef.current).forEach((url) =>
      URL.revokeObjectURL(url)
    );
    thumbnailsRef.current = {};
    setThumbnails({});
  }, []);

  // Boot check + ?autostart=1 support
  useEffect(() => {
    let active = true;
    async function boot() {
      try {
        const params = new URLSearchParams(window.location.search);
        const autostart = params.get('autostart') === '1';
        if (autostart) {
          const unlocked = await createOrUnlockDemoVault();
          if (!active) return;
          setSecurityConfig(unlocked.config);
          setMasterKey(unlocked.key);
          setManifest(unlocked.manifest);
          setActivePlaylistId(unlocked.manifest.playlists[0]?.id || '');
        } else {
          const existing = await getSecurityConfig();
          if (!active) return;
          setSecurityConfig(existing);
        }
      } catch {
        if (active) setSecurityConfig(null);
      } finally {
        if (active) setInitializing(false);
      }
    }
    boot();
    const splashTimer = showSplash
      ? window.setTimeout(() => {
          if (active) setShowSplash(false);
        }, 1450)
      : undefined;
    return () => {
      active = false;
      if (splashTimer !== undefined) window.clearTimeout(splashTimer);
    };
  }, []);

  // Sync appearance preferences to document root and localStorage
  useEffect(() => {
    applyAppearanceToDocument(appearance);
    saveAppearancePreferences(appearance);
  }, [appearance]);

  const persistManifest = useCallback(
    async (key: CryptoKey, nextManifest: VaultManifest) => {
      if (isDecoySession) {
        await saveDecoyManifest(key, nextManifest);
      } else {
        await saveManifest(key, nextManifest);
      }
    },
    [isDecoySession]
  );

  const getKeyForFile = useCallback(
    (file: VaultFileMeta): CryptoKey | null => {
      if (file.encryptedWithFolder && file.folderId) {
        return unlockedFolderKeys[file.folderId] ?? null;
      }
      return masterKey;
    },
    [masterKey, unlockedFolderKeys]
  );

  const unlockedFolderIds = useMemo(
    () => new Set(Object.keys(unlockedFolderKeys)),
    [unlockedFolderKeys]
  );

  // Decrypt image thumbnails lazily when manifest, masterKey, or unlocked folder keys change
  useEffect(() => {
    if (!masterKey || !manifest) return;
    let cancelled = false;

    async function decryptMissingThumbnails() {
      if (!masterKey || !manifest) return;
      const mediaFiles = manifest.files.filter(
        (f) => f.category === 'image' || f.category === 'video'
      );
      const nextMap: Record<string, string> = { ...thumbnailsRef.current };
      let updated = false;

      for (const file of mediaFiles) {
        if (cancelled) return;
        if (nextMap[file.id]) continue;
        const fileKey = getKeyForFile(file);
        if (!fileKey) continue; // Skip locked folder media until unlocked
        try {
          const bytes = await readDecryptedFile(fileKey, file.id);
          if (cancelled) return;
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          const blob = new Blob([copy.buffer], { type: file.mimeType });
          nextMap[file.id] = URL.createObjectURL(blob);
          updated = true;
        } catch {
          // Ignore individual unreadable entry
        }
      }

      if (updated && !cancelled) {
        thumbnailsRef.current = nextMap;
        setThumbnails({ ...nextMap });
      }
    }

    decryptMissingThumbnails();

    return () => {
      cancelled = true;
    };
  }, [getKeyForFile, manifest, masterKey]);

  // Decrypt password entries when viewing Claves
  useEffect(() => {
    if (!masterKey || !manifest || activeSection !== 'passwords') return;
    let cancelled = false;

    async function loadPasswords() {
      if (!masterKey || !manifest) return;
      setPasswordsLoading(true);
      try {
        const metas = manifest.files.filter((f) => f.category === 'password');
        const next: PasswordEntryItem[] = [];
        for (const meta of metas) {
          if (cancelled) return;
          try {
            const bytes = await readDecryptedFile(masterKey, meta.id);
            const payload = decodePasswordPayload(bytes);
            next.push({
              ...payload,
              fileId: meta.id,
              createdAt: meta.createdAt,
              sha256: meta.sha256,
            });
          } catch {
            // Skip unreadable entry
          }
        }
        next.sort((a, b) => b.updatedAt - a.updatedAt);
        if (!cancelled) setPasswordEntries(next);
      } finally {
        if (!cancelled) setPasswordsLoading(false);
      }
    }

    void loadPasswords();

    return () => {
      cancelled = true;
    };
  }, [activeSection, manifest, masterKey]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      revokeAllThumbnails();
    };
  }, [revokeAllThumbnails]);

  const handleLockVault = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = '';
    }
    if (currentTrack?.url) {
      URL.revokeObjectURL(currentTrack.url);
    }
    setCurrentTrack(null);
    setIsPlaying(false);
    setFullscreenImages([]);
    setDocTarget(null);
    setOpenArchive(null);
    setFolderLockModal(null);
    setUnlockedFolderKeys({});
    setPasswordEntries([]);
    setActiveSection('gallery');
    setGalleryFilter('all');
    setIsDecoySession(false);
    revokeAllThumbnails();
    setMasterKey(null);
    setManifest(null);
  }, [currentTrack, revokeAllThumbnails]);

  const audioFiles = useMemo(
    () => (manifest ? manifest.files.filter((f) => f.category === 'audio') : []),
    [manifest]
  );

  const playVaultAudioFile = useCallback(
    async (file: VaultFileMeta) => {
      if (!masterKey) return;
      try {
        const bytes = await readDecryptedFile(masterKey, file.id);
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const blob = new Blob([copy.buffer], { type: file.mimeType });
        const url = URL.createObjectURL(blob);

        setCurrentTrack((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return { id: file.id, name: file.name, url };
        });

        const audio = audioElRef.current;
        if (audio) {
          audio.src = url;
          audio.volume = volume;
          await audio.play();
          setIsPlaying(true);
        }
      } catch {
        setImportNotice('No se pudo reproducir la pista de audio.');
      }
    },
    [masterKey, volume]
  );

  const playExternalAudioBytes = useCallback(
    async (name: string, mimeType: string, bytes: Uint8Array) => {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], { type: mimeType || 'audio/mpeg' });
      const url = URL.createObjectURL(blob);
      setCurrentTrack((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { id: `zip-${name}`, name, url };
      });
      const audio = audioElRef.current;
      if (audio) {
        audio.src = url;
        audio.volume = volume;
        await audio.play().catch(() => {});
        setIsPlaying(true);
      }
    },
    [volume]
  );

  const handleNextOrPrevTrack = useCallback(
    (direction: 'next' | 'prev') => {
      if (!manifest) return;
      const activePl =
        manifest.playlists.find((p) => p.id === activePlaylistId) ??
        manifest.playlists[0];
      const tracks = activePl
        ? audioFiles.filter((f) => activePl.trackIds.includes(f.id))
        : audioFiles;
      if (tracks.length === 0) return;
      const curIdx = currentTrack
        ? tracks.findIndex((t) => t.id === currentTrack.id)
        : -1;
      const nextIdx = getNextTrackIndex(
        curIdx < 0 ? 0 : curIdx,
        tracks.length,
        direction,
        shuffle
      );
      if (nextIdx >= 0 && tracks[nextIdx]) {
        playVaultAudioFile(tracks[nextIdx]);
      }
    },
    [activePlaylistId, audioFiles, currentTrack, manifest, playVaultAudioFile, shuffle]
  );

  // Open a file from the vault
  const handleOpenVaultFile = useCallback(
    async (file: VaultFileMeta) => {
      if (!masterKey || !manifest) return;
      const fileKey = getKeyForFile(file);
      if (!fileKey) {
        const folder = manifest.folders.find((fl) => fl.id === file.folderId);
        if (folder?.lock) {
          setFolderLockModal({ mode: 'unlock', folder });
        }
        return;
      }

      // 1. Photos & Videos -> edge-to-edge full screen gallery
      if (file.category === 'image' || file.category === 'video') {
        const isMedia = (f: VaultFileMeta) =>
          f.category === 'image' || f.category === 'video';
        const scopeFiles =
          openArchive?.kind === 'folder'
            ? manifest.files.filter(
                (f) => f.folderId === openArchive.folder.id && isMedia(f)
              )
            : manifest.files.filter((f) => f.folderId === null && isMedia(f));

        const items: FullscreenImageItem[] = [];
        let startIdx = 0;
        for (const media of scopeFiles) {
          let url = thumbnailsRef.current[media.id];
          if (!url) {
            const mediaKey = getKeyForFile(media);
            if (!mediaKey) continue;
            const bytes = await readDecryptedFile(mediaKey, media.id);
            const copy = new Uint8Array(bytes.byteLength);
            copy.set(bytes);
            url = URL.createObjectURL(
              new Blob([copy.buffer], { type: media.mimeType })
            );
            thumbnailsRef.current[media.id] = url;
            setThumbnails({ ...thumbnailsRef.current });
          }
          if (media.id === file.id) startIdx = items.length;
          items.push({
            id: media.id,
            name: media.name,
            url,
            kind: media.category === 'video' ? 'video' : 'image',
          });
        }
        setFullscreenImages(items);
        setFullscreenIndex(startIdx);
        return;
      }

      // 2. ZIP / Archive -> exclusively display files inside it
      if (file.category === 'archive' && isZipArchive(file.name, file.mimeType)) {
        const bytes = await readDecryptedFile(fileKey, file.id);
        setOpenArchive({ kind: 'zip', file, bytes });
        return;
      }

      // 3. Audio -> play in custom music player
      if (file.category === 'audio') {
        await playVaultAudioFile(file);
        return;
      }

      // 4. Encrypted password files open inside Claves section
      if (file.category === 'password') {
        setOpenArchive(null);
        setActiveSection('passwords');
        return;
      }

      // 5. PDF, Document, Video, or any other arbitrary format -> clean modal viewer
      const bytes = await readDecryptedFile(fileKey, file.id);
      setDocTarget({
        name: file.name,
        mimeType: file.mimeType,
        category: file.category,
        size: file.size,
        sha256: file.sha256,
        bytes,
      });
    },
    [getKeyForFile, manifest, masterKey, openArchive, playVaultAudioFile]
  );

  // Import files (any format)
  const importSelectedFiles = useCallback(
    async (fileList: FileList | File[]) => {
      if (!masterKey || !manifest) return;
      const filesArr = Array.from(fileList);
      if (filesArr.length === 0) return;

      const targetFolderId = pendingImportTargetRef.current.folderId;
      const targetPlaylistId = pendingImportTargetRef.current.playlistId;
      pendingImportTargetRef.current = { folderId: null, playlistId: null };

      const targetFolder = targetFolderId
        ? manifest.folders.find((fl) => fl.id === targetFolderId)
        : undefined;
      const folderKey =
        targetFolder?.lock && targetFolderId
          ? unlockedFolderKeys[targetFolderId]
          : undefined;

      if (targetFolder?.lock && !folderKey) {
        setFolderLockModal({ mode: 'unlock', folder: targetFolder });
        return;
      }

      const encryptionKey = folderKey ?? masterKey;
      const encryptWithFolder = Boolean(folderKey);

      setIsImporting(true);
      setImportNotice(null);
      try {
        const addedMeta: VaultFileMeta[] = [];
        for (const f of filesArr) {
          const buf = await f.arrayBuffer();
          const bytes = new Uint8Array(buf);
          const meta = await storeEncryptedFile(
            encryptionKey,
            f.name,
            bytes,
            f.type || 'application/octet-stream',
            targetFolderId,
            encryptWithFolder ? { encryptedWithFolder: true } : undefined
          );
          addedMeta.push(meta);
        }

        const addedAudioIds = addedMeta
          .filter((m) => m.category === 'audio')
          .map((m) => m.id);

        const nextPlaylists = manifest.playlists.map((pl, idx) => {
          const shouldAppend =
            (targetPlaylistId && pl.id === targetPlaylistId) ||
            (!targetPlaylistId && idx === 0);
          if (!shouldAppend || addedAudioIds.length === 0) return pl;
          return {
            ...pl,
            trackIds: [...pl.trackIds, ...addedAudioIds],
          };
        });

        const nextManifest: VaultManifest = {
          ...manifest,
          files: [...addedMeta, ...manifest.files],
          playlists: nextPlaylists,
        };
        await persistManifest(masterKey, nextManifest);
        setManifest(nextManifest);

        if (targetPlaylistId && addedAudioIds.length === 0) {
          setImportNotice(
            'Archivo guardado en tu casillero. Para añadirlo a la playlist selecciona archivos de audio (.mp3, .wav, .m4a, .ogg).'
          );
        } else {
          setImportNotice(
            addedMeta.length === 1
              ? `"${addedMeta[0].name}" cifrado y guardado en tu casillero.`
              : `${addedMeta.length} archivos cifrados y guardados en tu casillero.`
          );
        }
      } catch {
        setImportNotice('Ocurrió un error al cifrar e importar los archivos.');
      } finally {
        setIsImporting(false);
      }
    },
    [manifest, masterKey, persistManifest, unlockedFolderKeys]
  );

  function triggerFilePicker(options?: {
    folderId?: string | null;
    playlistId?: string | null;
    acceptAudio?: boolean;
  }) {
    pendingImportTargetRef.current = {
      folderId: options?.folderId ?? null,
      playlistId: options?.playlistId ?? null,
    };
    if (fileInputRef.current) {
      // Remove accept restriction so mobile & desktop file managers ("Mis archivos")
      // always show .mp3 alongside all other audio and file formats without hiding them behind MP4-only filters.
      fileInputRef.current.removeAttribute('accept');
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }

  async function handleCreateFolder(name: string) {
    if (!masterKey || !manifest) return;
    const newFolder: VaultFolder = {
      id: `${isDecoySession ? 'decoy_folder_' : ''}${globalThis.crypto.randomUUID()}`,
      name,
      description: 'Archivero privado cifrado',
      createdAt: Date.now(),
    };
    const nextManifest: VaultManifest = {
      ...manifest,
      folders: [newFolder, ...manifest.folders],
    };
    await persistManifest(masterKey, nextManifest);
    setManifest(nextManifest);
  }

  function handleOpenFolder(folder: VaultFolder) {
    if (folder.lock && !unlockedFolderKeys[folder.id]) {
      setFolderLockModal({ mode: 'unlock', folder, openAfter: true });
      return;
    }
    setOpenArchive({ kind: 'folder', folder });
  }

  function handleLockFolderNow(folder: VaultFolder) {
    setUnlockedFolderKeys((prev) => {
      const next = { ...prev };
      delete next[folder.id];
      return next;
    });
    // Revoke decrypted thumbnails belonging to that folder
    if (manifest) {
      const nextThumbs = { ...thumbnailsRef.current };
      let changed = false;
      for (const f of manifest.files) {
        if (f.folderId === folder.id && nextThumbs[f.id]) {
          URL.revokeObjectURL(nextThumbs[f.id]);
          delete nextThumbs[f.id];
          changed = true;
        }
      }
      if (changed) {
        thumbnailsRef.current = nextThumbs;
        setThumbnails({ ...nextThumbs });
      }
    }
    if (openArchive?.kind === 'folder' && openArchive.folder.id === folder.id) {
      setOpenArchive(null);
    }
    setImportNotice(`Archivero «${folder.name}» bloqueado nuevamente.`);
  }

  async function handleFolderLockConfirm(password: string) {
    if (!masterKey || !manifest || !folderLockModal) return;
    const { mode, folder, openAfter } = folderLockModal;

    if (mode === 'unlock') {
      if (!folder.lock) return;
      const valid = await verifyFolderPassword(folder.lock, password);
      if (!valid) throw new Error('Contraseña incorrecta para este archivero.');
      const salt = base64ToBytes(folder.lock.saltB64);
      const folderKey = await deriveFolderAesKey(password, salt, folder.lock.iterations);
      setUnlockedFolderKeys((prev) => ({ ...prev, [folder.id]: folderKey }));
      if (openAfter) {
        setOpenArchive({ kind: 'folder', folder });
      }
      return;
    }

    if (mode === 'enable') {
      const { lock, folderKey } = await createFolderLockConfig(password);
      const insideFiles = manifest.files.filter((f) => f.folderId === folder.id);
      for (const f of insideFiles) {
        if (!f.encryptedWithFolder) {
          await reEncryptFileWithKey(f.id, masterKey, folderKey);
        }
      }
      const updatedFolder: VaultFolder = { ...folder, lock };
      const nextManifest: VaultManifest = {
        ...manifest,
        folders: manifest.folders.map((fl) => (fl.id === folder.id ? updatedFolder : fl)),
        files: manifest.files.map((f) =>
          f.folderId === folder.id ? { ...f, encryptedWithFolder: true } : f
        ),
      };
      await persistManifest(masterKey, nextManifest);
      setManifest(nextManifest);
      setUnlockedFolderKeys((prev) => ({ ...prev, [folder.id]: folderKey }));
      if (openArchive?.kind === 'folder' && openArchive.folder.id === folder.id) {
        setOpenArchive({ kind: 'folder', folder: updatedFolder });
      }
      setImportNotice(`Cifrado con contraseña activado en «${folder.name}».`);
      return;
    }

    // mode === 'disable'
    if (!folder.lock) return;
    const valid = await verifyFolderPassword(folder.lock, password);
    if (!valid) throw new Error('Contraseña incorrecta. No se pudo desactivar el cifrado.');
    const salt = base64ToBytes(folder.lock.saltB64);
    const folderKey = await deriveFolderAesKey(password, salt, folder.lock.iterations);
    const insideFiles = manifest.files.filter((f) => f.folderId === folder.id);
    for (const f of insideFiles) {
      if (f.encryptedWithFolder) {
        await reEncryptFileWithKey(f.id, folderKey, masterKey);
      }
    }
    const { lock: _removed, ...restFolder } = folder;
    const updatedFolder: VaultFolder = { ...restFolder };
    const nextManifest: VaultManifest = {
      ...manifest,
      folders: manifest.folders.map((fl) => (fl.id === folder.id ? updatedFolder : fl)),
      files: manifest.files.map((f) =>
        f.folderId === folder.id ? { ...f, encryptedWithFolder: undefined } : f
      ),
    };
    await persistManifest(masterKey, nextManifest);
    setManifest(nextManifest);
    setUnlockedFolderKeys((prev) => {
      const next = { ...prev };
      delete next[folder.id];
      return next;
    });
    if (openArchive?.kind === 'folder' && openArchive.folder.id === folder.id) {
      setOpenArchive({ kind: 'folder', folder: updatedFolder });
    }
    setImportNotice(`Contraseña desactivada en «${folder.name}».`);
  }

  async function handleSavePasswordEntry(
    payload: PasswordEntryPayload,
    existingFileId?: string
  ) {
    if (!masterKey || !manifest) return;
    const bytes = encodePasswordPayload(payload);
    const meta = await storeEncryptedFile(
      masterKey,
      sanitizeCredentialFilename(payload.title),
      bytes,
      CREDENTIAL_MIME,
      null,
      isDecoySession ? { idPrefix: 'decoy_' } : undefined
    );

    if (existingFileId) {
      await removeEncryptedFile(existingFileId);
    }

    const nextManifest: VaultManifest = {
      ...manifest,
      files: [
        meta,
        ...manifest.files.filter((f) => f.id !== existingFileId),
      ],
    };
    await persistManifest(masterKey, nextManifest);
    setManifest(nextManifest);
  }

  async function handleDeletePasswordEntry(fileId: string) {
    if (!masterKey || !manifest) return;
    await removeEncryptedFile(fileId);
    const nextManifest: VaultManifest = {
      ...manifest,
      files: manifest.files.filter((f) => f.id !== fileId),
    };
    await persistManifest(masterKey, nextManifest);
    setManifest(nextManifest);
  }

  async function handleImportPasswordEntries(payloads: PasswordEntryPayload[]) {
    if (!masterKey || !manifest || payloads.length === 0) return;
    const added: VaultFileMeta[] = [];
    for (const payload of payloads) {
      const meta = await storeEncryptedFile(
        masterKey,
        sanitizeCredentialFilename(payload.title),
        encodePasswordPayload(payload),
        CREDENTIAL_MIME,
        null,
        isDecoySession ? { idPrefix: 'decoy_' } : undefined
      );
      added.push(meta);
    }
    const nextManifest: VaultManifest = {
      ...manifest,
      files: [...added, ...manifest.files],
    };
    await persistManifest(masterKey, nextManifest);
    setManifest(nextManifest);
  }

  async function handleDeleteFile(file: VaultFileMeta) {
    if (!masterKey || !manifest) return;
    await removeEncryptedFile(file.id);
    if (thumbnailsRef.current[file.id]) {
      URL.revokeObjectURL(thumbnailsRef.current[file.id]);
      delete thumbnailsRef.current[file.id];
      setThumbnails({ ...thumbnailsRef.current });
    }
    if (currentTrack?.id === file.id) {
      audioElRef.current?.pause();
      if (currentTrack.url) URL.revokeObjectURL(currentTrack.url);
      setCurrentTrack(null);
      setIsPlaying(false);
    }
    const nextManifest: VaultManifest = {
      ...manifest,
      files: manifest.files.filter((f) => f.id !== file.id),
      playlists: manifest.playlists.map((pl) => ({
        ...pl,
        trackIds: pl.trackIds.filter((tid) => tid !== file.id),
      })),
    };
    await persistManifest(masterKey, nextManifest);
    setManifest(nextManifest);
  }

  async function handleDeleteFolder(folder: VaultFolder) {
    if (!masterKey || !manifest) return;
    const insideFiles = manifest.files.filter((f) => f.folderId === folder.id);
    for (const f of insideFiles) {
      await removeEncryptedFile(f.id);
    }
    setUnlockedFolderKeys((prev) => {
      const next = { ...prev };
      delete next[folder.id];
      return next;
    });
    const nextManifest: VaultManifest = {
      ...manifest,
      folders: manifest.folders.filter((fl) => fl.id !== folder.id),
      files: manifest.files.filter((f) => f.folderId !== folder.id),
    };
    await persistManifest(masterKey, nextManifest);
    setManifest(nextManifest);
    if (openArchive?.kind === 'folder' && openArchive.folder.id === folder.id) {
      setOpenArchive(null);
    }
  }

  async function handleCreatePlaylist(name: string) {
    if (!masterKey || !manifest) return;
    const newPl: MusicPlaylist = {
      id: globalThis.crypto.randomUUID(),
      name,
      createdAt: Date.now(),
      trackIds: [],
    };
    const nextManifest: VaultManifest = {
      ...manifest,
      playlists: [...manifest.playlists, newPl],
    };
    await persistManifest(masterKey, nextManifest);
    setManifest(nextManifest);
    setActivePlaylistId(newPl.id);
  }

  async function handleDeletePlaylist(playlistId: string) {
    if (!masterKey || !manifest || manifest.playlists.length <= 1) return;
    const remaining = manifest.playlists.filter((p) => p.id !== playlistId);
    const nextManifest: VaultManifest = {
      ...manifest,
      playlists: remaining,
    };
    await persistManifest(masterKey, nextManifest);
    setManifest(nextManifest);
    if (activePlaylistId === playlistId) {
      setActivePlaylistId(remaining[0]?.id || '');
    }
  }

  async function handleToggleTrackInPlaylist(playlistId: string, trackId: string) {
    if (!masterKey || !manifest) return;
    const nextPlaylists = manifest.playlists.map((pl) => {
      if (pl.id !== playlistId) return pl;
      const exists = pl.trackIds.includes(trackId);
      return {
        ...pl,
        trackIds: exists
          ? pl.trackIds.filter((id) => id !== trackId)
          : [...pl.trackIds, trackId],
      };
    });
    const nextManifest: VaultManifest = {
      ...manifest,
      playlists: nextPlaylists,
    };
    await persistManifest(masterKey, nextManifest);
    setManifest(nextManifest);
  }

  async function handleUpdateCredentials(params: {
    phase1Password: string;
    phase2Pin: string;
    phase3Key: string;
    phase3Prompt: string;
  }) {
    if (!masterKey || !manifest) return;
    // Decrypt all existing files in memory before re-encrypting under new 3-phase key
    const { config: freshConfig, masterKey: freshKey } = await createSecurityConfig(
      params.phase1Password,
      params.phase2Pin,
      params.phase3Key,
      params.phase3Prompt
    );

    // Re-encrypt only files protected by the master key; leave folder-locked blobs untouched
    for (const file of manifest.files) {
      if (file.encryptedWithFolder) continue;
      await reEncryptFileWithKey(file.id, masterKey, freshKey);
    }

    await saveSecurityConfig(freshConfig);
    await persistManifest(freshKey, manifest);
    setSecurityConfig(freshConfig);
    setMasterKey(freshKey);
  }

  async function handleExportBackup() {
    if (!masterKey || !manifest) return;
    const zipBytes = await buildVaultBackupZip(manifest, (fileId) => {
      const meta = manifest.files.find((f) => f.id === fileId);
      const key = meta ? getKeyForFile(meta) : masterKey;
      if (!key) {
        return Promise.reject(new Error('Carpeta bloqueada'));
      }
      return readDecryptedFile(key, fileId);
    });
    const copy = new Uint8Array(zipBytes.byteLength);
    copy.set(zipBytes);
    const blob = new Blob([copy.buffer], { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Prometheus-Respaldo-${dateStamp}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function handleRestoreBackup(file: File): Promise<number> {
    if (!masterKey || !manifest) return 0;
    const buf = await file.arrayBuffer();
    const parsed = await parseVaultBackupZip(new Uint8Array(buf));

    const existingFolderIds = new Set(manifest.folders.map((f) => f.id));
    const folderIdMap: Record<string, string> = {};
    const mergedFolders: VaultFolder[] = [...manifest.folders];

    for (const folder of parsed.folders) {
      if (existingFolderIds.has(folder.id)) {
        folderIdMap[folder.id] = folder.id;
      } else {
        const newId = globalThis.crypto.randomUUID();
        folderIdMap[folder.id] = newId;
        mergedFolders.push({ ...folder, id: newId });
      }
    }

    const oldToNewFileId: Record<string, string> = {};
    const restoredMetas: VaultFileMeta[] = [];

    for (const item of parsed.files) {
      const targetFolder = item.entry.folderId
        ? folderIdMap[item.entry.folderId] ?? null
        : null;
      const stored = await storeEncryptedFile(
        masterKey,
        item.entry.name,
        item.bytes,
        item.entry.mimeType,
        targetFolder
      );
      oldToNewFileId[item.entry.originalId] = stored.id;
      restoredMetas.push(stored);
    }

    const mergedPlaylists: MusicPlaylist[] = [...manifest.playlists];
    for (const pl of parsed.playlists) {
      const mappedTracks = pl.trackIds
        .map((id) => oldToNewFileId[id])
        .filter(Boolean);
      const existingIdx = mergedPlaylists.findIndex(
        (cur) => cur.name.toLowerCase() === pl.name.toLowerCase()
      );
      if (existingIdx >= 0) {
        const cur = mergedPlaylists[existingIdx];
        const unique = Array.from(new Set([...cur.trackIds, ...mappedTracks]));
        mergedPlaylists[existingIdx] = { ...cur, trackIds: unique };
      } else {
        mergedPlaylists.push({
          id: globalThis.crypto.randomUUID(),
          name: pl.name,
          createdAt: pl.createdAt || Date.now(),
          trackIds: mappedTracks,
        });
      }
    }

    const nextManifest: VaultManifest = {
      version: 1,
      files: [...restoredMetas, ...manifest.files],
      folders: mergedFolders,
      playlists: mergedPlaylists,
    };

    await persistManifest(masterKey, nextManifest);
    setManifest(nextManifest);
    return restoredMetas.length;
  }

  async function handleSetDecoyKey(params: {
    phase1Password: string;
    phase2Pin: string;
    decoyPhase3Key: string;
  }) {
    const updated = await setDecoyKeyInConfig(params);
    setSecurityConfig(updated);
  }

  async function handleClearDecoyKey() {
    const updated = await clearDecoyKeyInConfig();
    setSecurityConfig(updated);
  }

  async function handleWipeAndReset() {
    handleLockVault();
    await wipeEntireVault();
    setSecurityConfig(null);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDraggingOver(false);
    if (!masterKey) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      pendingImportTargetRef.current = {
        folderId: openArchive?.kind === 'folder' ? openArchive.folder.id : null,
        playlistId:
          activeSection === 'music' ? activePlaylistId || null : null,
      };
      importSelectedFiles(e.dataTransfer.files);
    }
  }

  if (showSplash || initializing) {
    return (
      <>
        <LiquidGlassBackground prefs={appearance} />
        <IntroSplash />
      </>
    );
  }

  // Locked or Initial Setup Gate
  if (!masterKey || !manifest) {
    return (
      <>
        <LiquidGlassBackground prefs={appearance} />
        <AuthGate
          existingConfig={securityConfig}
          onUnlockSuccess={({
            key,
            manifest: unlockedManifest,
            config,
            isDecoy,
          }) => {
            setSecurityConfig(config);
            setMasterKey(key);
            setIsDecoySession(isDecoy);
            setManifest(unlockedManifest);
            setActivePlaylistId(unlockedManifest.playlists[0]?.id || '');
          }}
          onVaultReset={() => {
            setSecurityConfig(null);
            setMasterKey(null);
            setIsDecoySession(false);
            setManifest(null);
          }}
        />
      </>
    );
  }

  return (
    <>
      <LiquidGlassBackground prefs={appearance} />
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDraggingOver(false);
        }}
        onDrop={handleDrop}
        className="relative z-10 min-h-screen text-slate-900 dark:text-slate-100"
      >

      {/* Hidden universal file input accepting ANY file format */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            importSelectedFiles(e.target.files);
          }
        }}
      />

      {/* Persistent audio element */}
      <audio
        ref={audioElRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => {
          if (repeat && audioElRef.current) {
            audioElRef.current.currentTime = 0;
            audioElRef.current.play().catch(() => {});
          } else {
            handleNextOrPrevTrack('next');
          }
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
      />

      <TopNav
        activeSection={activeSection}
        onSelectSection={(section) => {
          setActiveSection(section);
          setOpenArchive(null);
        }}
        onTriggerImport={() =>
          triggerFilePicker({
            folderId:
              openArchive?.kind === 'folder' ? openArchive.folder.id : null,
            playlistId:
              activeSection === 'music' ? activePlaylistId || null : null,
          })
        }
      />

      {/* Subtle import confirmation toast */}
      {(importNotice || isImporting) && (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-8">
          <div className="liquid-glass-subtle flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
            <span>
              {isImporting
                ? 'Cifrando y guardando archivos en tu casillero...'
                : importNotice}
            </span>
            {!isImporting && (
              <button
                type="button"
                onClick={() => setImportNotice(null)}
                className="text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white font-medium cursor-pointer"
              >
                Ocultar
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="pb-24">
        {openArchive ? (
          <ArchiveView
            mode={openArchive.kind}
            zipFile={openArchive.kind === 'zip' ? openArchive.file : undefined}
            zipBytes={openArchive.kind === 'zip' ? openArchive.bytes : undefined}
            folder={openArchive.kind === 'folder' ? openArchive.folder : undefined}
            folderFiles={
              openArchive.kind === 'folder'
                ? manifest.files.filter(
                    (f) => f.folderId === openArchive.folder.id
                  )
                : []
            }
            decryptedThumbnails={thumbnails}
            onBack={() => setOpenArchive(null)}
            onOpenFullscreenImages={(imgs, idx) => {
              setFullscreenImages(imgs);
              setFullscreenIndex(idx);
            }}
            onOpenDocument={(target) => setDocTarget(target)}
            onPlayExternalAudio={playExternalAudioBytes}
            onOpenVaultFile={handleOpenVaultFile}
            onImportIntoFolder={(folderId) => triggerFilePicker({ folderId })}
            onDeleteVaultFile={handleDeleteFile}
            onToggleFolderLock={(folder) =>
              setFolderLockModal({
                mode: folder.lock ? 'disable' : 'enable',
                folder,
              })
            }
            onLockFolderNow={handleLockFolderNow}
          />
        ) : activeSection === 'passwords' ? (
          <PasswordsView
            entries={passwordEntries}
            loading={passwordsLoading}
            onSaveEntry={handleSavePasswordEntry}
            onDeleteEntry={handleDeletePasswordEntry}
            onImportEntries={handleImportPasswordEntries}
          />
        ) : activeSection === 'music' ? (
          <MusicPlaylistView
            audioFiles={audioFiles}
            playlists={manifest.playlists}
            activePlaylistId={activePlaylistId}
            currentTrack={currentTrack}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            shuffle={shuffle}
            repeat={repeat}
            volume={volume}
            onSelectPlaylist={setActivePlaylistId}
            onCreatePlaylist={handleCreatePlaylist}
            onDeletePlaylist={handleDeletePlaylist}
            onToggleTrackInPlaylist={handleToggleTrackInPlaylist}
            onPlayTrack={playVaultAudioFile}
            onTogglePlayPause={() => {
              const audio = audioElRef.current;
              if (!audio) return;
              if (audio.paused) {
                audio.play().catch(() => {});
              } else {
                audio.pause();
              }
            }}
            onPrevTrack={() => handleNextOrPrevTrack('prev')}
            onNextTrack={() => handleNextOrPrevTrack('next')}
            onSeek={(t) => {
              if (audioElRef.current) {
                audioElRef.current.currentTime = t;
                setCurrentTime(t);
              }
            }}
            onToggleShuffle={() => setShuffle((s) => !s)}
            onToggleRepeat={() => setRepeat((r) => !r)}
            onChangeVolume={(val) => {
              setVolume(val);
              if (audioElRef.current) audioElRef.current.volume = val;
            }}
            onImportMusic={(playlistId) =>
              triggerFilePicker({ playlistId, acceptAudio: true })
            }
            onDeleteAudioFile={handleDeleteFile}
          />
        ) : activeSection === 'settings' && securityConfig ? (
          <div className="mx-auto max-w-4xl px-4 py-8 sm:px-8 pb-28">
            <div className="mb-6 flex items-center justify-between gap-4">
              <div className="liquid-glass-pill-bar inline-flex items-center gap-1 rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => setSettingsTab('security')}
                  className={`rounded-lg px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    settingsTab === 'security'
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  Seguridad
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsTab('appearance')}
                  className={`rounded-lg px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    settingsTab === 'appearance'
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  Apariencia
                </button>
              </div>
            </div>

            {settingsTab === 'security' ? (
              <SecurityView
                manifest={manifest}
                config={securityConfig}
                isDecoySession={isDecoySession}
                onLockVault={handleLockVault}
                onExportBackup={handleExportBackup}
                onRestoreBackup={handleRestoreBackup}
                onUpdateCredentials={handleUpdateCredentials}
                onSetDecoyKey={!isDecoySession ? handleSetDecoyKey : undefined}
                onClearDecoyKey={!isDecoySession ? handleClearDecoyKey : undefined}
                onWipeVault={handleWipeAndReset}
              />
            ) : (
              <div className="liquid-glass rounded-3xl p-6 sm:p-8">
                <div className="mb-6">
                  <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    Apariencia e interfaz
                  </h1>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    Personaliza el fondo de pantalla, el tema y el estilo de cristal de Prometheus.
                  </p>
                </div>
                <AppearanceView
                  prefs={appearance}
                  onChange={setAppearance}
                />
              </div>
            )}
          </div>
        ) : (
          <GalleryGrid
            files={manifest.files}
            folders={manifest.folders}
            decryptedThumbnails={thumbnails}
            unlockedFolderIds={unlockedFolderIds}
            galleryDensity={appearance.galleryDensity}
            activeFilter={galleryFilter}
            archivesOnlySection={activeSection === 'archives'}
            onChangeFilter={setGalleryFilter}
            onOpenFile={handleOpenVaultFile}
            onOpenFolder={handleOpenFolder}
            onRequestToggleFolderLock={(folder) =>
              setFolderLockModal({
                mode: folder.lock ? 'disable' : 'enable',
                folder,
              })
            }
            onCreateFolder={handleCreateFolder}
            onDeleteFile={handleDeleteFile}
            onDeleteFolder={handleDeleteFolder}
            onTriggerImport={() => triggerFilePicker()}
            onLockVault={handleLockVault}
          />
        )}
      </main>

      {/* Drag & Drop Liquid Glass Overlay */}
      {isDraggingOver && (
        <div
          onDragLeave={() => setIsDraggingOver(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xl"
        >
          <div className="liquid-glass flex flex-col items-center rounded-3xl px-10 py-12 text-center">
            <Upload className="mb-3 h-8 w-8 text-sky-300" aria-hidden="true" />
            <p className="font-display text-lg font-semibold text-white">
              Suelta tus archivos aquí
            </p>
            <p className="mt-1 text-xs text-slate-300">
              Se cifrarán con AES-256-GCM dentro de Prometheus
            </p>
          </div>
        </div>
      )}

      {/* Edge-to-Edge Fullscreen Photo Viewer */}
      {fullscreenImages.length > 0 && (
        <FullscreenPhotoViewer
          images={fullscreenImages}
          currentIndex={fullscreenIndex}
          onChangeIndex={setFullscreenIndex}
          onClose={() => setFullscreenImages([])}
          onDownload={(item) => {
            const a = document.createElement('a');
            a.href = item.url;
            a.download = item.name;
            a.click();
          }}
        />
      )}

      {/* Document / PDF / Video / Unknown Format Modal */}
      <DocumentViewerModal
        target={docTarget}
        onClose={() => setDocTarget(null)}
        onDownload={(target) => {
          const copy = new Uint8Array(target.bytes.byteLength);
          copy.set(target.bytes);
          const blob = new Blob([copy.buffer], {
            type: target.mimeType || 'application/octet-stream',
          });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = target.name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }}
      />

      {/* Persistent Mini Audio Player when browsing outside Música */}
      {activeSection !== 'music' && fullscreenImages.length === 0 && (
        <MiniAudioPlayer
          track={currentTrack}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          onTogglePlayPause={() => {
            const audio = audioElRef.current;
            if (!audio) return;
            if (audio.paused) audio.play().catch(() => {});
            else audio.pause();
          }}
          onPrev={() => handleNextOrPrevTrack('prev')}
          onNext={() => handleNextOrPrevTrack('next')}
          onOpenMusicView={() => {
            setOpenArchive(null);
            setActiveSection('music');
          }}
          onClosePlayer={() => {
            audioElRef.current?.pause();
            if (currentTrack?.url) URL.revokeObjectURL(currentTrack.url);
            setCurrentTrack(null);
            setIsPlaying(false);
          }}
        />
      )}

      {/* Per-folder AES-256-GCM lock / unlock modal */}
      {folderLockModal && (
        <FolderLockModal
          mode={folderLockModal.mode}
          folder={folderLockModal.folder}
          onClose={() => setFolderLockModal(null)}
          onConfirm={handleFolderLockConfirm}
        />
      )}
      </div>
    </>
  );
}
