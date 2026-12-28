import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileUp,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  PasswordCategory,
  PasswordEntryItem,
  PasswordEntryPayload,
} from '../types/vault';
import {
  PASSWORD_CATEGORIES,
  generateStrongPassword,
  normalizeSafeUrl,
  parseImportedPasswordsFile,
  passwordCategoryLabelEs,
} from '../utils/passwordEntries';

interface PasswordsViewProps {
  entries: PasswordEntryItem[];
  loading: boolean;
  onSaveEntry: (payload: PasswordEntryPayload, existingFileId?: string) => Promise<void>;
  onDeleteEntry: (fileId: string) => Promise<void>;
  onImportEntries: (payloads: PasswordEntryPayload[]) => Promise<void>;
}

const EMPTY_FORM: PasswordEntryPayload = {
  title: '',
  username: '',
  password: '',
  url: '',
  notes: '',
  category: 'personal',
  updatedAt: 0,
};

export function PasswordsView({
  entries,
  loading,
  onSaveEntry,
  onDeleteEntry,
  onImportEntries,
}: PasswordsViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [categoryFilter, setCategoryFilter] = useState<'all' | PasswordCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PasswordEntryPayload>(EMPTY_FORM);
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [feedback, setFeedback] = useState('');

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.username.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
      );
    });
  }, [entries, categoryFilter, searchQuery]);

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopy = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setFeedback(`${label} copiado`);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 1800);
      window.setTimeout(() => setFeedback(''), 2200);
    } catch {
      setFeedback('No se pudo copiar al portapapeles.');
    }
  };

  const openNewForm = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, updatedAt: Date.now() });
    setShowFormPassword(true);
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (entry: PasswordEntryItem) => {
    setEditingId(entry.fileId);
    setForm({
      title: entry.title,
      username: entry.username,
      password: entry.password,
      url: entry.url,
      notes: entry.notes,
      category: entry.category,
      updatedAt: entry.updatedAt,
    });
    setShowFormPassword(false);
    setFormError('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError('Escribe un nombre para identificar esta clave.');
      return;
    }
    if (!form.password.trim()) {
      setFormError('Escribe o genera la contraseña antes de guardarla.');
      return;
    }

    setSubmitting(true);
    setFormError('');
    try {
      await onSaveEntry(
        {
          ...form,
          title: form.title.trim(),
          username: form.username.trim(),
          url: form.url.trim(),
          notes: form.notes.trim(),
          updatedAt: Date.now(),
        },
        editingId ?? undefined
      );
      setFormOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'No se pudo cifrar la contraseña.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseImportedPasswordsFile(file.name, text);
      if (parsed.length === 0) {
        setFeedback('No se encontraron contraseñas válidas en ese archivo.');
        return;
      }
      await onImportEntries(parsed);
      setFeedback(
        `${parsed.length} ${parsed.length === 1 ? 'clave cifrada e importada' : 'claves cifradas e importadas'}`
      );
      window.setTimeout(() => setFeedback(''), 3000);
    } catch {
      setFeedback('No se pudo leer el archivo. Usa formato CSV o JSON.');
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pb-28 pt-4">
      <div className="liquid-glass rounded-3xl p-5 sm:p-8">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-slate-200/70 dark:border-white/10 pb-5">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Claves
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Cada contraseña que escribes o importas se cifra siempre por defecto con AES-256-GCM.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFileImport}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300/80 dark:border-white/15 bg-white/70 dark:bg-white/5 px-4 py-2 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <FileUp className="h-4 w-4" />
              <span>Importar CSV / JSON</span>
            </button>
            <button
              type="button"
              onClick={openNewForm}
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 dark:bg-white px-4 py-2 text-xs sm:text-sm font-medium text-white dark:text-slate-950 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Importar contraseña</span>
            </button>
          </div>
        </div>

        {/* Inline add/edit form */}
        {formOpen && (
          <form
            onSubmit={handleSubmit}
            className="mt-6 rounded-2xl border border-slate-200/80 dark:border-white/15 bg-white/80 dark:bg-slate-900/70 p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 accent-text" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {editingId ? 'Editar contraseña cifrada' : 'Guardar nueva contraseña'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar formulario"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Servicio o título *
                </span>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="Ej. Correo principal, Banco, GitHub"
                  className="w-full rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/90 dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Categoría
                </span>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, category: e.target.value as PasswordCategory }))
                  }
                  className="w-full rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/90 dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                >
                  {PASSWORD_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Usuario o correo
                </span>
                <input
                  type="text"
                  value={form.username}
                  onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                  placeholder="usuario@ejemplo.com"
                  autoComplete="off"
                  className="w-full rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/90 dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Sitio web (opcional)
                </span>
                <input
                  type="text"
                  value={form.url}
                  onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                  placeholder="https://ejemplo.com"
                  className="w-full rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/90 dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Contraseña *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForm((f) => ({ ...f, password: generateStrongPassword({ length: 18 }) }));
                    setShowFormPassword(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium accent-text hover:opacity-80 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Generar segura</span>
                </button>
              </div>
              <div className="relative">
                <input
                  type={showFormPassword ? 'text' : 'password'}
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="Escribe tu contraseña..."
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/90 dark:bg-slate-950/70 pl-3.5 pr-11 py-2.5 font-mono text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
                />
                <button
                  type="button"
                  onClick={() => setShowFormPassword((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  aria-label={showFormPassword ? 'Ocultar' : 'Mostrar'}
                >
                  {showFormPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Notas privadas (opcional)
              </span>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Preguntas de recuperación, detalles adicionales..."
                className="w-full rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/90 dark:bg-slate-950/70 px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50 resize-none"
              />
            </label>

            {formError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {formError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Se guarda cifrada en tu navegador como archivo .clave
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-full px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-slate-900 dark:bg-white px-5 py-2 text-xs font-medium text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Cifrando…' : editingId ? 'Actualizar clave' : 'Cifrar y guardar'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Filter & Search bar */}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`rounded-full px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-medium'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10'
              }`}
            >
              Todas · {entries.length}
            </button>
            {PASSWORD_CATEGORIES.map((cat) => {
              const count = entries.filter((e) => e.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`rounded-full px-3 py-1.5 text-xs transition-colors cursor-pointer ${
                    categoryFilter === cat.id
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950 font-medium'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10'
                  }`}
                >
                  {cat.label}
                  {count > 0 ? ` · ${count}` : ''}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar clave o usuario…"
              className="w-full rounded-full border border-slate-300/80 dark:border-white/15 bg-white/70 dark:bg-white/5 pl-8 pr-3.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400/40"
            />
          </div>
        </div>

        {feedback && (
          <p className="mt-3 text-xs font-medium accent-text">{feedback}</p>
        )}

        {/* Entries list */}
        <div className="mt-5">
          {loading ? (
            <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Descifrando claves locales…
            </p>
          ) : filteredEntries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <KeyRound className="h-9 w-9 text-slate-400 dark:text-slate-500 mb-3" />
              <p className="font-display text-base font-medium text-slate-800 dark:text-slate-100">
                {entries.length === 0
                  ? 'Aún no hay contraseñas guardadas'
                  : 'Ninguna clave coincide con tu búsqueda'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                Escribe una contraseña manualmente o importa un archivo CSV/JSON. Todas se cifran siempre por defecto.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-white/10">
              {filteredEntries.map((entry) => {
                const isRevealed = revealedIds.has(entry.fileId);
                const safeHref = normalizeSafeUrl(entry.url);

                return (
                  <div
                    key={entry.fileId}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                          {entry.title}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          · {passwordCategoryLabelEs(entry.category)} · Cifrada
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {entry.username && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(`u:${entry.fileId}`, entry.username, 'Usuario')
                            }
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            title="Copiar usuario"
                          >
                            <span className="truncate max-w-[220px]">{entry.username}</span>
                            {copiedKey === `u:${entry.fileId}` ? (
                              <Check className="h-3 w-3 text-emerald-500" />
                            ) : (
                              <Copy className="h-3 w-3 opacity-60" />
                            )}
                          </button>
                        )}

                        <span className="font-mono text-slate-800 dark:text-slate-200">
                          {isRevealed ? entry.password : '••••••••••••'}
                        </span>

                        {safeHref && (
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 accent-text hover:underline"
                          >
                            <span>Abrir</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>

                      {entry.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                          {entry.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleReveal(entry.fileId)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/10 bg-white/60 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/10 cursor-pointer"
                        aria-label={isRevealed ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        title={isRevealed ? 'Ocultar' : 'Mostrar'}
                      >
                        {isRevealed ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(`p:${entry.fileId}`, entry.password, 'Contraseña')
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/10 bg-white/60 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/10 cursor-pointer"
                        aria-label="Copiar contraseña"
                        title="Copiar contraseña"
                      >
                        {copiedKey === `p:${entry.fileId}` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditForm(entry)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/10 bg-white/60 dark:bg-white/5 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/10 cursor-pointer"
                        aria-label="Editar clave"
                        title="Editar"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void onDeleteEntry(entry.fileId)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/10 bg-white/60 dark:bg-white/5 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        aria-label="Eliminar clave"
                        title="Eliminar"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
