import { useEffect, useState } from 'react';
import { Download, File, FileText, X } from 'lucide-react';
import type { FileCategory } from '../types/vault';
import {
  categoryLabelEs,
  formatBytes,
  isTextReadable,
} from '../utils/fileClassification';
import { AdaptivePdfViewer } from './AdaptivePdfViewer';

export interface DocumentViewerTarget {
  name: string;
  mimeType: string;
  category: FileCategory;
  size: number;
  sha256?: string;
  bytes: Uint8Array;
}

interface DocumentViewerModalProps {
  target: DocumentViewerTarget | null;
  onClose: () => void;
  onDownload: (target: DocumentViewerTarget) => void;
}

export function DocumentViewerModal({
  target,
  onClose,
  onDownload,
}: DocumentViewerModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [isPdfFullscreen, setIsPdfFullscreen] = useState(false);

  useEffect(() => {
    setIsPdfFullscreen(false);
    if (!target) {
      setBlobUrl(null);
      setTextPreview(null);
      return;
    }

    const copy = new Uint8Array(target.bytes.byteLength);
    copy.set(target.bytes);
    const blob = new Blob([copy.buffer], {
      type: target.mimeType || 'application/octet-stream',
    });
    const url = URL.createObjectURL(blob);
    setBlobUrl(url);

    if (
      target.category === 'document' &&
      isTextReadable(target.name, target.mimeType)
    ) {
      try {
        const decoded = new TextDecoder('utf-8', { fatal: false }).decode(
          target.bytes.slice(0, 200_000)
        );
        setTextPreview(decoded);
      } catch {
        setTextPreview(null);
      }
    } else {
      setTextPreview(null);
    }

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [target]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (isPdfFullscreen) {
          setIsPdfFullscreen(false);
        } else {
          onClose();
        }
      }
    }
    if (target) {
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
  }, [target, isPdfFullscreen, onClose]);

  if (!target) return null;

  const isPdf = target.category === 'pdf';
  const fullscreenActive = isPdf && isPdfFullscreen;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Visor de archivo: ${target.name}`}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-md ${
        fullscreenActive ? 'p-0' : 'p-2 sm:p-6'
      }`}
    >
      <div
        className={`flex flex-col overflow-hidden ${
          fullscreenActive
            ? 'h-screen w-screen max-w-none rounded-none border-0 bg-white dark:bg-slate-950'
            : 'liquid-glass h-[90vh] w-full max-w-5xl rounded-3xl'
        }`}
      >
        {/* Modal Header (hidden in PDF fullscreen so the page owns the entire viewport) */}
        {!fullscreenActive && (
          <div className="flex items-center justify-between gap-4 border-b border-slate-200/70 dark:border-white/10 px-5 sm:px-6 py-3.5 sm:py-4">
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-semibold text-slate-900 dark:text-white">
                {target.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-300 tabular-nums">
                {categoryLabelEs(target.category)} · {formatBytes(target.size)}
                {target.mimeType ? ` · ${target.mimeType}` : ''}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onDownload(target)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/80 dark:border-white/15 bg-white/70 dark:bg-white/10 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/20 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Descargar</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label={`Cerrar visor de ${target.name}`}
                className="rounded-xl p-2 text-slate-500 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Viewer Body */}
        <div
          className={`flex-1 min-h-0 ${
            isPdf
              ? 'overflow-hidden'
              : 'overflow-auto bg-slate-100/70 dark:bg-slate-950/45 p-4 sm:p-6'
          }`}
        >
          {isPdf && blobUrl && (
            <AdaptivePdfViewer
              bytes={target.bytes}
              fallbackUrl={blobUrl}
              fileName={target.name}
              isFullscreen={fullscreenActive}
              onToggleFullscreen={() => setIsPdfFullscreen((v) => !v)}
              onClose={onClose}
            />
          )}

          {target.category === 'video' && blobUrl && (
            <div className="flex h-full items-center justify-center rounded-2xl bg-slate-950/85 p-4">
              <video
                src={blobUrl}
                controls
                className="max-h-full max-w-full rounded-xl shadow-sm"
              />
            </div>
          )}

          {target.category === 'document' && textPreview !== null && (
            <pre className="mx-auto max-w-3xl whitespace-pre-wrap rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/90 dark:bg-slate-950/80 p-6 font-mono text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-slate-100">
              {textPreview}
            </pre>
          )}

          {(target.category === 'other' ||
            (target.category === 'document' && textPreview === null)) && (
            <div className="flex h-full flex-col items-center justify-center text-center px-6">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-200/80 dark:bg-white/10 text-slate-700 dark:text-slate-200">
                {target.category === 'document' ? (
                  <FileText className="h-7 w-7" aria-hidden="true" />
                ) : (
                  <File className="h-7 w-7" aria-hidden="true" />
                )}
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Archivo almacenado con cifrado completo
              </h3>
              <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Este formato ({target.mimeType || 'binario'}) se conserva intacto
                dentro de tu casillero Prometheus. Puedes descargar una copia
                descifrada en cualquier momento.
              </p>
              {target.sha256 && (
                <p className="mt-4 max-w-md truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  SHA-256: {target.sha256}
                </p>
              )}
              <button
                type="button"
                onClick={() => onDownload(target)}
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-white px-5 py-2.5 text-sm font-medium text-white dark:text-slate-950 hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Descargar archivo descifrado</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
