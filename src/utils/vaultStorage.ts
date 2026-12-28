import type {
  VaultFileMeta,
  VaultFolder,
  VaultManifest,
  VaultSecurityConfig,
} from '../types/vault';
import {
  base64ToBytes,
  bytesToBase64,
  computeSha256Hex,
  createSecurityConfig,
  decryptBytes,
  decryptJson,
  deriveDecoyAesKey,
  deriveMasterAesKey,
  derivePhaseVerifier,
  encryptBytes,
  encryptJson,
  generateRandomBytes,
  verifyPhase3Role,
  verifySinglePhase,
} from './crypto';
import {
  buildDecoyPdfBytes,
  DECOY_DOCUMENTS,
  DECOY_FOLDER_NAMES,
  DECOY_PASSWORDS,
} from './decoySeed';
import { classifyFile, guessMimeType } from './fileClassification';
import { CREDENTIAL_MIME, encodePasswordPayload, sanitizeCredentialFilename } from './passwordEntries';
import {
  buildCalmAmbientWav,
  buildSamplePdfBytes,
  buildSampleZipBytes,
} from './syntheticSeedAssets';
import { DEMO_CREDENTIALS } from './vaultState';

// Generated gallery assets imported statically so Vite bundles them reliably
import alpineMistUrl from '../assets/images/gallery_alpine_mist_1794594378676.jpg';
import whiteArchUrl from '../assets/images/gallery_white_architecture_1794594379417.jpg';
import ceramicStillUrl from '../assets/images/gallery_ceramic_still_1794594379273.jpg';

const DB_NAME = 'prometheus_vault_v1';
const DB_VERSION = 1;
const STORE_META = 'meta';
const STORE_BLOBS = 'blobs';

const KEY_SECURITY_CONFIG = 'security_config';
const KEY_ENCRYPTED_MANIFEST = 'encrypted_manifest';
const KEY_ENCRYPTED_DECOY_MANIFEST = 'encrypted_decoy_manifest';

interface EncryptedBlobRecord {
  id: string;
  ivB64: string;
  ciphertext: ArrayBuffer;
}

interface EncryptedManifestRecord {
  ivB64: string;
  ciphertext: ArrayBuffer;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openVaultDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
    req.onblocked = () => {
      dbPromise = null;
      reject(new Error('Base de datos IndexedDB bloqueada'));
    };
  });
  return dbPromise;
}

async function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(storeName: string, value: unknown, key?: string): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = key !== undefined ? store.put(value, key) : store.put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function idbDeleteByPrefix(storeName: string, prefix: string): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        if (typeof cursor.key === 'string' && cursor.key.startsWith(prefix)) {
          cursor.delete();
        }
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getSecurityConfig(): Promise<VaultSecurityConfig | null> {
  const cfg = await idbGet<VaultSecurityConfig>(STORE_META, KEY_SECURITY_CONFIG);
  return cfg ?? null;
}

export async function saveSecurityConfig(config: VaultSecurityConfig): Promise<void> {
  await idbPut(STORE_META, config, KEY_SECURITY_CONFIG);
}

export async function saveManifest(
  key: CryptoKey,
  manifest: VaultManifest
): Promise<void> {
  const encrypted = await encryptJson(key, manifest);
  await idbPut(STORE_META, encrypted, KEY_ENCRYPTED_MANIFEST);
}

export async function loadManifest(key: CryptoKey): Promise<VaultManifest> {
  const record = await idbGet<EncryptedManifestRecord>(
    STORE_META,
    KEY_ENCRYPTED_MANIFEST
  );
  if (!record) {
    return {
      version: 1,
      files: [],
      folders: [],
      playlists: [],
    };
  }
  return decryptJson<VaultManifest>(key, record.ivB64, record.ciphertext);
}

export async function saveDecoyManifest(
  decoyKey: CryptoKey,
  manifest: VaultManifest
): Promise<void> {
  const encrypted = await encryptJson(decoyKey, manifest);
  await idbPut(STORE_META, encrypted, KEY_ENCRYPTED_DECOY_MANIFEST);
}

export async function loadDecoyManifest(
  decoyKey: CryptoKey
): Promise<VaultManifest | null> {
  const record = await idbGet<EncryptedManifestRecord>(
    STORE_META,
    KEY_ENCRYPTED_DECOY_MANIFEST
  );
  if (!record) return null;
  return decryptJson<VaultManifest>(decoyKey, record.ivB64, record.ciphertext);
}

export async function ensureDecoyVaultPopulated(
  decoyKey: CryptoKey
): Promise<VaultManifest> {
  const existing = await loadDecoyManifest(decoyKey);
  if (existing) return existing;

  const folders: VaultFolder[] = DECOY_FOLDER_NAMES.map((name) => ({
    id: `decoy_folder_${globalThis.crypto.randomUUID()}`,
    name,
    description: 'Notas generales',
    createdAt: Date.now() - 86400000 * 30,
  }));

  const folderByName = new Map(folders.map((f) => [f.name, f.id]));
  const files: VaultFileMeta[] = [];
  const encoder = new TextEncoder();

  for (const doc of DECOY_DOCUMENTS) {
    const folderId = doc.folderName ? folderByName.get(doc.folderName) ?? null : null;
    const meta = await storeEncryptedFile(
      decoyKey,
      doc.name,
      encoder.encode(doc.content),
      doc.mimeType,
      folderId,
      { idPrefix: 'decoy_' }
    );
    files.push(meta);
  }

  const pdfMeta = await storeEncryptedFile(
    decoyKey,
    'Inventario_cajas_mudanza.pdf',
    buildDecoyPdfBytes(),
    'application/pdf',
    null,
    { idPrefix: 'decoy_' }
  );
  files.push(pdfMeta);

  for (const entry of DECOY_PASSWORDS) {
    const meta = await storeEncryptedFile(
      decoyKey,
      sanitizeCredentialFilename(entry.title),
      encodePasswordPayload(entry),
      CREDENTIAL_MIME,
      null,
      { idPrefix: 'decoy_' }
    );
    files.push(meta);
  }

  const manifest: VaultManifest = {
    version: 1,
    files,
    folders,
    playlists: [
      {
        id: 'decoy-playlist',
        name: 'Música guardada',
        createdAt: Date.now(),
        trackIds: [],
      },
    ],
  };

  await saveDecoyManifest(decoyKey, manifest);
  return manifest;
}

export async function verifyVaultPhase(
  phase: 1 | 2 | 3,
  candidate: string
): Promise<boolean> {
  const cfg = await getSecurityConfig();
  if (!cfg) return false;
  if (phase === 3) {
    const role = await verifyPhase3Role(cfg, candidate);
    return role !== 'invalid';
  }
  return verifySinglePhase(cfg, phase, candidate);
}

export async function unlockVaultWithThreePhases(
  phase1Password: string,
  phase2Pin: string,
  phase3Key: string
): Promise<{
  key: CryptoKey;
  manifest: VaultManifest;
  config: VaultSecurityConfig;
  isDecoy: boolean;
}> {
  const cfg = await getSecurityConfig();
  if (!cfg) {
    throw new Error('No existe un casillero configurado.');
  }

  const [ok1, ok2, role] = await Promise.all([
    verifySinglePhase(cfg, 1, phase1Password),
    verifySinglePhase(cfg, 2, phase2Pin),
    verifyPhase3Role(cfg, phase3Key),
  ]);

  if (!ok1 || !ok2 || role === 'invalid') {
    throw new Error('Las credenciales de acceso no coinciden.');
  }

  if (role === 'decoy' && cfg.decoySaltB64) {
    const decoySalt = base64ToBytes(cfg.decoySaltB64);
    const decoyKey = await deriveDecoyAesKey(
      phase1Password,
      phase2Pin,
      phase3Key,
      decoySalt,
      cfg.iterations
    );
    const manifest = await ensureDecoyVaultPopulated(decoyKey);
    return { key: decoyKey, manifest, config: cfg, isDecoy: true };
  }

  const salt = base64ToBytes(cfg.saltB64);
  const key = await deriveMasterAesKey(
    phase1Password,
    phase2Pin,
    phase3Key,
    salt,
    cfg.iterations
  );
  const manifest = await loadManifest(key);
  return { key, manifest, config: cfg, isDecoy: false };
}

export async function setDecoyKeyInConfig(options: {
  phase1Password: string;
  phase2Pin: string;
  decoyPhase3Key: string;
}): Promise<VaultSecurityConfig> {
  const cfg = await getSecurityConfig();
  if (!cfg) {
    throw new Error('No existe un casillero configurado.');
  }

  const [ok1, ok2, isRealP3] = await Promise.all([
    verifySinglePhase(cfg, 1, options.phase1Password),
    verifySinglePhase(cfg, 2, options.phase2Pin),
    verifySinglePhase(cfg, 3, options.decoyPhase3Key),
  ]);
  if (!ok1 || !ok2) {
    throw new Error('La contraseña maestra o el PIN no coinciden.');
  }
  if (isRealP3) {
    throw new Error('La clave alternativa debe ser diferente a la llave personal real.');
  }

  // Wipe previous decoy blobs so re-setting cleanly isolates under new key
  await idbDeleteByPrefix(STORE_BLOBS, 'decoy_');
  await idbDelete(STORE_META, KEY_ENCRYPTED_DECOY_MANIFEST);

  const normalizedDecoy = options.decoyPhase3Key.trim().toLowerCase();
  const dSalt = generateRandomBytes(16);
  const [decoyPhase3HashB64, decoyKey] = await Promise.all([
    derivePhaseVerifier(normalizedDecoy, dSalt, 'decoy_phase3', cfg.iterations),
    deriveDecoyAesKey(
      options.phase1Password,
      options.phase2Pin,
      normalizedDecoy,
      dSalt,
      cfg.iterations
    ),
  ]);

  const updated: VaultSecurityConfig = {
    ...cfg,
    decoySaltB64: bytesToBase64(dSalt),
    decoyPhase3HashB64,
    updatedAt: Date.now(),
  };

  await saveSecurityConfig(updated);
  await ensureDecoyVaultPopulated(decoyKey);
  return updated;
}

export async function clearDecoyKeyInConfig(): Promise<VaultSecurityConfig> {
  const cfg = await getSecurityConfig();
  if (!cfg) {
    throw new Error('No existe un casillero configurado.');
  }
  await idbDeleteByPrefix(STORE_BLOBS, 'decoy_');
  await idbDelete(STORE_META, KEY_ENCRYPTED_DECOY_MANIFEST);
  const { decoySaltB64: _ds, decoyPhase3HashB64: _dh, ...rest } = cfg;
  const updated: VaultSecurityConfig = {
    ...rest,
    updatedAt: Date.now(),
  };
  await saveSecurityConfig(updated);
  return updated;
}

export async function storeEncryptedFile(
  key: CryptoKey,
  name: string,
  bytes: Uint8Array,
  mimeTypeInput: string,
  folderId: string | null = null,
  options?: { idPrefix?: string; encryptedWithFolder?: boolean }
): Promise<VaultFileMeta> {
  const id = `${options?.idPrefix ?? ''}${globalThis.crypto.randomUUID()}`;
  const mimeType = guessMimeType(name, mimeTypeInput);
  const category = classifyFile(name, mimeType);
  const sha256 = await computeSha256Hex(bytes);
  const { ivB64, ciphertext } = await encryptBytes(key, bytes);

  const blobRecord: EncryptedBlobRecord = {
    id,
    ivB64,
    ciphertext,
  };
  await idbPut(STORE_BLOBS, blobRecord);

  return {
    id,
    name,
    size: bytes.byteLength,
    mimeType,
    category,
    createdAt: Date.now(),
    folderId,
    sha256,
    ...(options?.encryptedWithFolder ? { encryptedWithFolder: true } : {}),
  };
}

export async function reEncryptFileWithKey(
  fileId: string,
  fromKey: CryptoKey,
  toKey: CryptoKey
): Promise<void> {
  const plaintext = await readDecryptedFile(fromKey, fileId);
  const { ivB64, ciphertext } = await encryptBytes(toKey, plaintext);
  await idbPut(STORE_BLOBS, { id: fileId, ivB64, ciphertext } as EncryptedBlobRecord);
}

export async function readDecryptedFile(
  key: CryptoKey,
  fileId: string
): Promise<Uint8Array> {
  const record = await idbGet<EncryptedBlobRecord>(STORE_BLOBS, fileId);
  if (!record) {
    throw new Error('Archivo cifrado no encontrado en el casillero.');
  }
  return decryptBytes(key, record.ivB64, record.ciphertext);
}

export async function removeEncryptedFile(fileId: string): Promise<void> {
  await idbDelete(STORE_BLOBS, fileId);
}

async function fetchAssetBytes(url: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export async function createNewVault(options: {
  phase1Password: string;
  phase2Pin: string;
  phase3Key: string;
  phase3Prompt: string;
  decoyPhase3Key?: string;
  seedStarterContent: boolean;
}): Promise<{
  key: CryptoKey;
  manifest: VaultManifest;
  config: VaultSecurityConfig;
  isDecoy: boolean;
}> {
  const { config, masterKey, decoyKey } = await createSecurityConfig(
    options.phase1Password,
    options.phase2Pin,
    options.phase3Key,
    options.phase3Prompt,
    undefined,
    options.decoyPhase3Key
  );

  await idbPut(STORE_META, config, KEY_SECURITY_CONFIG);

  if (decoyKey) {
    await ensureDecoyVaultPopulated(decoyKey);
  }

  const files: VaultFileMeta[] = [];
  const folders: VaultFolder[] = [];
  const trackIds: string[] = [];

  if (options.seedStarterContent) {
    const [alpineBytes, archBytes, ceramicBytes] = await Promise.all([
      fetchAssetBytes(alpineMistUrl),
      fetchAssetBytes(whiteArchUrl),
      fetchAssetBytes(ceramicStillUrl),
    ]);

    if (alpineBytes) {
      files.push(
        await storeEncryptedFile(
          masterKey,
          'Bruma en Lago Alpino.jpg',
          alpineBytes,
          'image/jpeg'
        )
      );
    }
    if (archBytes) {
      files.push(
        await storeEncryptedFile(
          masterKey,
          'Pabellón Cristal Blanco.jpg',
          archBytes,
          'image/jpeg'
        )
      );
    }
    if (ceramicBytes) {
      files.push(
        await storeEncryptedFile(
          masterKey,
          'Porcelana y Esfera.jpg',
          ceramicBytes,
          'image/jpeg'
        )
      );
    }

    // Valid PDF
    const pdfBytes = buildSamplePdfBytes();
    files.push(
      await storeEncryptedFile(
        masterKey,
        'Manual de Privacidad Prometheus.pdf',
        pdfBytes,
        'application/pdf'
      )
    );

    // Valid ZIP archive containing nested files
    const zipBytes = await buildSampleZipBytes(alpineBytes ?? undefined);
    files.push(
      await storeEncryptedFile(
        masterKey,
        'Bitácora y Fotos del Viaje.zip',
        zipBytes,
        'application/zip'
      )
    );

    // Custom Archivero (Folder) with nested private document
    const personalFolder: VaultFolder = {
      id: globalThis.crypto.randomUUID(),
      name: 'Documentos Personales',
      description: 'Notas y respaldos privados dentro de este archivero',
      createdAt: Date.now(),
    };
    folders.push(personalFolder);

    const noteBytes = new TextEncoder().encode(
      'Notas privadas\n\nEste archivo está guardado únicamente en el interior del archivero "Documentos Personales".\nAl abrir un archivero en Prometheus solo se muestran los archivos en su interior.'
    );
    files.push(
      await storeEncryptedFile(
        masterKey,
        'Notas_Privadas.txt',
        noteBytes,
        'text/plain',
        personalFolder.id
      )
    );

    // Ambient Music Tracks
    const track1 = await storeEncryptedFile(
      masterKey,
      'Bruma Matinal — Piano Sereno.wav',
      buildCalmAmbientWav([220, 277.18, 329.63, 440], 9),
      'audio/wav'
    );
    const track2 = await storeEncryptedFile(
      masterKey,
      'Cristal de Nieve — Armónicos.wav',
      buildCalmAmbientWav([261.63, 329.63, 392.0, 523.25], 9),
      'audio/wav'
    );
    const track3 = await storeEncryptedFile(
      masterKey,
      'Horizonte Calmo — Atmósfera.wav',
      buildCalmAmbientWav([196.0, 246.94, 293.66, 392.0], 9),
      'audio/wav'
    );
    files.push(track1, track2, track3);
    trackIds.push(track1.id, track2.id, track3.id);
  }

  const manifest: VaultManifest = {
    version: 1,
    files,
    folders,
    playlists: [
      {
        id: 'default-serene',
        name: 'Calma Personal',
        createdAt: Date.now(),
        trackIds,
      },
    ],
  };

  await saveManifest(masterKey, manifest);
  return { key: masterKey, manifest, config, isDecoy: false };
}

export async function createOrUnlockDemoVault(
  seedStarterContent = false
): Promise<{
  key: CryptoKey;
  manifest: VaultManifest;
  config: VaultSecurityConfig;
  isDecoy: boolean;
}> {
  const existing = await getSecurityConfig();
  if (existing) {
    try {
      return await unlockVaultWithThreePhases(
        DEMO_CREDENTIALS.phase1Password,
        DEMO_CREDENTIALS.phase2Pin,
        DEMO_CREDENTIALS.phase3Key
      );
    } catch {
      await wipeEntireVault();
    }
  }
  return createNewVault({
    phase1Password: DEMO_CREDENTIALS.phase1Password,
    phase2Pin: DEMO_CREDENTIALS.phase2Pin,
    phase3Key: DEMO_CREDENTIALS.phase3Key,
    phase3Prompt: DEMO_CREDENTIALS.phase3Prompt,
    seedStarterContent,
  });
}

export async function wipeEntireVault(): Promise<void> {
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
    tx.objectStore(STORE_META).clear();
    tx.objectStore(STORE_BLOBS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
