import { useState } from 'react';
import { Lock, LockOpen, ShieldCheck, X } from 'lucide-react';
import type { VaultFolder } from '../types/vault';
import { validateFolderPassword } from '../utils/vaultState';

export type FolderLockModalMode = 'unlock' | 'enable' | 'disable';

interface FolderLockModalProps {
  mode: FolderLockModalMode;
  folder: VaultFolder;
  onClose: () => void;
  onConfirm: (password: string) => Promise<void>;
}

export function FolderLockModal({
  mode,
  folder,
  onClose,
  onConfirm,
}: FolderLockModalProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const title =
    mode === 'unlock'
      ? `Desbloquear «${folder.name}»`
      : mode === 'enable'
      ? `Cifrar «${folder.name}»`
      : `Desactivar contraseña en «${folder.name}»`;

  const description =
    mode === 'unlock'
      ? 'Este archivero está protegido con contraseña propia. Escríbela para ver su interior.'
      : mode === 'enable'
      ? 'Todos los archivos dentro de este archivero se cifrarán con una clave independiente AES-256-GCM.'
      : 'Escribe la contraseña actual del archivero para devolver sus archivos al cifrado general del casillero.';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'enable') {
      const check = validateFolderPassword(password);
      if (!check.valid) {
        setError(check.error ?? 'Contraseña de carpeta inválida.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }
    } else if (!password.trim()) {
      setError('Escribe la contraseña de este archivero.');
      return;
    }

    setBusy(true);
    try {
      await onConfirm(password);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'La contraseña no coincide.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="liquid-glass w-full max-w-md rounded-3xl p-6 sm:p-7">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl accent-soft-bg accent-text">
              {mode === 'disable' ? (
                <LockOpen className="h-4 w-4" />
              ) : mode === 'enable' ? (
                <ShieldCheck className="h-4 w-4" />
              ) : (
                <Lock className="h-4 w-4" />
              )}
            </div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white leading-snug">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {description}
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {mode === 'enable' ? 'Nueva contraseña de carpeta' : 'Contraseña del archivero'}
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              autoComplete="off"
              placeholder="••••••••"
              className="w-full rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/85 dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-400/50"
            />
          </label>

          {mode === 'enable' && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Confirmar contraseña
              </span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="off"
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/85 dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-400/50"
              />
            </label>
          )}

          {error && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-slate-900 dark:bg-white px-5 py-2 text-xs font-medium text-white dark:text-slate-950 hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {busy
                ? 'Procesando…'
                : mode === 'unlock'
                ? 'Desbloquear'
                : mode === 'enable'
                ? 'Activar cifrado'
                : 'Desactivar cifrado'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
