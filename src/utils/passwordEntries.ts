import type { PasswordCategory, PasswordEntryPayload } from '../types/vault';

export const CREDENTIAL_MIME = 'application/vnd.prometheus.credential+json';

export const PASSWORD_CATEGORIES: { id: PasswordCategory; label: string }[] = [
  { id: 'personal', label: 'Personal' },
  { id: 'work', label: 'Trabajo' },
  { id: 'finance', label: 'Bancos' },
  { id: 'social', label: 'Redes' },
  { id: 'other', label: 'Otro' },
];

export function passwordCategoryLabelEs(category: PasswordCategory): string {
  return (
    PASSWORD_CATEGORIES.find((c) => c.id === category)?.label ?? 'Personal'
  );
}

export function sanitizeCredentialFilename(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return `${cleaned || 'clave'}.clave`;
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeSafeUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function generateStrongPassword(options?: {
  length?: number;
  uppercase?: boolean;
  numbers?: boolean;
  symbols?: boolean;
}): string {
  const length = Math.max(8, Math.min(48, options?.length ?? 18));
  const useUpper = options?.uppercase ?? true;
  const useNumbers = options?.numbers ?? true;
  const useSymbols = options?.symbols ?? true;

  const lowerChars = 'abcdefghijkmnopqrstuvwxyz';
  const upperChars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const numberChars = '23456789';
  const symbolChars = '!@#$%^&*-_+=?';

  let alphabet = lowerChars;
  const required: string[] = [];

  const pickChar = (set: string) => {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return set[buf[0] % set.length];
  };

  required.push(pickChar(lowerChars));
  if (useUpper) {
    alphabet += upperChars;
    required.push(pickChar(upperChars));
  }
  if (useNumbers) {
    alphabet += numberChars;
    required.push(pickChar(numberChars));
  }
  if (useSymbols) {
    alphabet += symbolChars;
    required.push(pickChar(symbolChars));
  }

  const chars = [...required];
  while (chars.length < length) {
    chars.push(pickChar(alphabet));
  }

  // Fisher-Yates shuffle using CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export function encodePasswordPayload(payload: PasswordEntryPayload): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(payload));
}

export function decodePasswordPayload(bytes: Uint8Array): PasswordEntryPayload {
  const raw = JSON.parse(new TextDecoder().decode(bytes)) as Partial<PasswordEntryPayload>;
  const category: PasswordCategory =
    raw.category === 'work' ||
    raw.category === 'finance' ||
    raw.category === 'social' ||
    raw.category === 'other'
      ? raw.category
      : 'personal';

  return {
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Sin título',
    username: typeof raw.username === 'string' ? raw.username : '',
    password: typeof raw.password === 'string' ? raw.password : '',
    url: typeof raw.url === 'string' ? raw.url : '',
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    category,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseImportedPasswordsFile(
  filename: string,
  text: string
): PasswordEntryPayload[] {
  const lower = filename.toLowerCase();
  const now = Date.now();

  if (lower.endsWith('.json') || text.trim().startsWith('[') || text.trim().startsWith('{')) {
    const parsed = JSON.parse(text) as unknown;
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { entries?: unknown[] }).entries)
      ? (parsed as { entries: unknown[] }).entries
      : [parsed];

    return list
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item): PasswordEntryPayload => {
        const category: PasswordCategory =
          item.category === 'work' ||
          item.category === 'finance' ||
          item.category === 'social' ||
          item.category === 'other'
            ? item.category
            : 'personal';
        return {
          title: String(item.title || item.name || item.service || 'Cuenta importada').trim(),
          username: String(item.username || item.user || item.email || '').trim(),
          password: String(item.password || item.pass || ''),
          url: String(item.url || item.website || '').trim(),
          notes: String(item.notes || item.note || '').trim(),
          category,
          updatedAt: now,
        };
      })
      .filter((e) => e.password.length > 0 || e.username.length > 0);
  }

  // CSV parsing (supports Chrome / Firefox / generic name,url,username,password,note)
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const headerCols = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const hasHeader =
    headerCols.includes('password') ||
    headerCols.includes('contraseña') ||
    headerCols.includes('username') ||
    headerCols.includes('usuario');

  const startIdx = hasHeader ? 1 : 0;
  const idxOf = (names: string[], fallback: number) => {
    if (!hasHeader) return fallback;
    const found = headerCols.findIndex((c) => names.some((n) => c.includes(n)));
    return found >= 0 ? found : -1;
  };

  const titleIdx = idxOf(['name', 'title', 'servicio', 'sitio'], 0);
  const urlIdx = idxOf(['url', 'website', 'web'], 1);
  const userIdx = idxOf(['username', 'user', 'email', 'usuario', 'correo'], 2);
  const passIdx = idxOf(['password', 'contraseña', 'clave', 'pass'], 3);
  const noteIdx = idxOf(['note', 'nota', 'comment'], 4);

  const entries: PasswordEntryPayload[] = [];
  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const password = passIdx >= 0 ? cols[passIdx] ?? '' : '';
    const username = userIdx >= 0 ? cols[userIdx] ?? '' : '';
    if (!password && !username) continue;
    entries.push({
      title: (titleIdx >= 0 ? cols[titleIdx] : '') || 'Cuenta importada',
      url: urlIdx >= 0 ? cols[urlIdx] ?? '' : '',
      username,
      password,
      notes: noteIdx >= 0 ? cols[noteIdx] ?? '' : '',
      category: 'personal',
      updatedAt: now,
    });
  }
  return entries;
}
