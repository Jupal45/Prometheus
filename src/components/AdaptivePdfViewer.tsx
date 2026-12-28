import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Minus,
  Moon,
  Plus,
  Scan,
  Sun,
  X,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  clampPdfScale,
  computePinchScale,
  computeWheelZoomScale,
  formatZoomPercent,
  stepPdfScale,
  touchDistance,
} from '../utils/pdfZoom';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type PdfReadingTheme = 'night' | 'sepia' | 'original';

interface AdaptivePdfViewerProps {
  bytes: Uint8Array;
  fallbackUrl: string;
  fileName: string;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onClose?: () => void;
}

const MAX_CANVAS_PIXELS = 16_777_216;

export function AdaptivePdfViewer({
  bytes,
  fallbackUrl,
  fileName,
  isFullscreen = false,
  onToggleFullscreen,
  onClose,
}: AdaptivePdfViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pageWrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const wheelCommitTimerRef = useRef<number | null>(null);

  // Track active scale without triggering re-renders mid-pinch
  const effectiveScaleRef = useRef<number>(1);
  const renderedScaleRef = useRef<number>(1);
  const fitScaleRef = useRef<number>(1);
  const pinchStateRef = useRef<{
    active: boolean;
    startDist: number;
    startScale: number;
    lastScale: number;
    midXRatio: number;
    midYRatio: number;
  }>({
    active: false,
    startDist: 0,
    startScale: 1,
    lastScale: 1,
    midXRatio: 0.5,
    midYRatio: 0.5,
  });
  const wheelPendingScaleRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoomMode, setZoomMode] = useState<'fit' | 'manual'>('fit');
  const [manualScale, setManualScale] = useState(1);
  const [displayScale, setDisplayScale] = useState(1);
  const [containerWidth, setContainerWidth] = useState(0);
  const [readingTheme, setReadingTheme] = useState<PdfReadingTheme>('night');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const clearPreviewTransform = useCallback(() => {
    const wrapper = pageWrapperRef.current;
    if (!wrapper) return;
    wrapper.style.transform = '';
    wrapper.style.transformOrigin = '';
    wrapper.style.willChange = '';
  }, []);

  const applyPreviewScale = useCallback((targetScale: number) => {
    const wrapper = pageWrapperRef.current;
    if (!wrapper) return;
    const base = renderedScaleRef.current || 1;
    const ratio = targetScale / base;
    wrapper.style.willChange = 'transform';
    wrapper.style.transformOrigin = 'center top';
    wrapper.style.transform = `scale(${ratio})`;
  }, []);

  // Load PDF document via pdf.js
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    setPageNumber(1);
    setZoomMode('fit');
    clearPreviewTransform();

    const dataCopy = new Uint8Array(bytes.byteLength);
    dataCopy.set(bytes);

    const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
    loadingTask.promise
      .then((doc) => {
        if (!active) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setLoading(false);
      });

    return () => {
      active = false;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
      void loadingTask.destroy();
    };
  }, [bytes, clearPreviewTransform]);

  // Track container width for adaptive fit-to-width reading
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const padding = isFullscreen ? 24 : 32;
      setContainerWidth(Math.max(240, el.clientWidth - padding));
    };
    updateWidth();

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isFullscreen]);

  // Render active page at crisp DPR (with pixel-budget cap for high zoom)
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current || containerWidth <= 0) return;

    let cancelled = false;

    const renderPage = async () => {
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
          renderTaskRef.current = null;
        }

        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const maxFitScale = isFullscreen ? 2.8 : 2.2;
        const fitScale = clampPdfScale(
          Math.min(maxFitScale, containerWidth / baseViewport.width)
        );
        fitScaleRef.current = fitScale;

        const scale = zoomMode === 'fit' ? fitScale : clampPdfScale(manualScale);
        effectiveScaleRef.current = scale;

        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
        const rawPixels = viewport.width * viewport.height * rawDpr * rawDpr;
        const dpr =
          rawPixels > MAX_CANVAS_PIXELS
            ? Math.max(1, Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height)))
            : rawDpr;

        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({
          canvas,
          canvasContext: ctx,
          viewport,
        });
        renderTaskRef.current = task;
        await task.promise;
        if (cancelled) return;
        renderTaskRef.current = null;
        renderedScaleRef.current = scale;
        setDisplayScale(scale);
        clearPreviewTransform();
      } catch (err) {
        if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
          if (!cancelled) setError(true);
        }
      }
    };

    void renderPage();

    return () => {
      cancelled = true;
    };
  }, [
    pdfDoc,
    pageNumber,
    containerWidth,
    zoomMode,
    manualScale,
    isFullscreen,
    clearPreviewTransform,
  ]);

  // Two-finger pinch-to-zoom + Ctrl/Cmd wheel trackpad pinch on reading stage
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const commitScrollAroundMidpoint = (
      prevScale: number,
      nextScale: number,
      midXRatio: number,
      midYRatio: number
    ) => {
      if (prevScale <= 0) return;
      const ratio = nextScale / prevScale;
      requestAnimationFrame(() => {
        if (!el) return;
        const targetLeft =
          (el.scrollLeft + el.clientWidth * midXRatio) * ratio -
          el.clientWidth * midXRatio;
        const targetTop =
          (el.scrollTop + el.clientHeight * midYRatio) * ratio -
          el.clientHeight * midYRatio;
        el.scrollLeft = Math.max(0, targetLeft);
        el.scrollTop = Math.max(0, targetTop);
      });
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dist = touchDistance(e.touches[0], e.touches[1]);
        const rect = el.getBoundingClientRect();
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        pinchStateRef.current = {
          active: true,
          startDist: dist,
          startScale: effectiveScaleRef.current,
          lastScale: effectiveScaleRef.current,
          midXRatio: rect.width > 0 ? Math.min(1, Math.max(0, (midX - rect.left) / rect.width)) : 0.5,
          midYRatio: rect.height > 0 ? Math.min(1, Math.max(0, (midY - rect.top) / rect.height)) : 0.5,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStateRef.current.active) {
        e.preventDefault();
        const dist = touchDistance(e.touches[0], e.touches[1]);
        const nextScale = computePinchScale(
          pinchStateRef.current.startScale,
          pinchStateRef.current.startDist,
          dist
        );
        pinchStateRef.current.lastScale = nextScale;
        effectiveScaleRef.current = nextScale;
        applyPreviewScale(nextScale);
        setDisplayScale(nextScale);
      }
    };

    const endPinch = () => {
      if (!pinchStateRef.current.active) return;
      const { startScale, lastScale, midXRatio, midYRatio } = pinchStateRef.current;
      pinchStateRef.current.active = false;
      if (Math.abs(lastScale - startScale) > 0.01) {
        setZoomMode('manual');
        setManualScale(lastScale);
        commitScrollAroundMidpoint(startScale, lastScale, midXRatio, midYRatio);
      } else {
        clearPreviewTransform();
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const base = wheelPendingScaleRef.current ?? effectiveScaleRef.current;
      const nextScale = computeWheelZoomScale(base, e.deltaY);
      wheelPendingScaleRef.current = nextScale;
      effectiveScaleRef.current = nextScale;
      applyPreviewScale(nextScale);
      setDisplayScale(nextScale);

      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
      }
      wheelCommitTimerRef.current = window.setTimeout(() => {
        wheelCommitTimerRef.current = null;
        const finalScale = wheelPendingScaleRef.current;
        wheelPendingScaleRef.current = null;
        if (finalScale !== null) {
          setZoomMode('manual');
          setManualScale(finalScale);
        }
      }, 110);
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', endPinch, { passive: true });
    el.addEventListener('touchcancel', endPinch, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', endPinch);
      el.removeEventListener('touchcancel', endPinch);
      el.removeEventListener('wheel', onWheel);
      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
        wheelCommitTimerRef.current = null;
      }
    };
  }, [applyPreviewScale, clearPreviewTransform]);

  const goPrev = useCallback(() => {
    setPageNumber((p) => Math.max(1, p - 1));
  }, []);

  const goNext = useCallback(() => {
    setPageNumber((p) => Math.min(numPages, p + 1));
  }, [numPages]);

  const zoomOut = useCallback(() => {
    const next = stepPdfScale(effectiveScaleRef.current, 'out');
    effectiveScaleRef.current = next;
    setZoomMode('manual');
    setManualScale(next);
    setDisplayScale(next);
  }, []);

  const zoomIn = useCallback(() => {
    const next = stepPdfScale(effectiveScaleRef.current, 'in');
    effectiveScaleRef.current = next;
    setZoomMode('manual');
    setManualScale(next);
    setDisplayScale(next);
  }, []);

  const resetFit = useCallback(() => {
    clearPreviewTransform();
    effectiveScaleRef.current = fitScaleRef.current;
    setZoomMode('fit');
    setDisplayScale(fitScaleRef.current);
  }, [clearPreviewTransform]);

  const handleToggleDoubleZoom = useCallback(() => {
    if (zoomMode === 'manual' && effectiveScaleRef.current > fitScaleRef.current * 1.15) {
      resetFit();
    } else {
      const target = clampPdfScale(Math.max(1.75, fitScaleRef.current * 1.65));
      effectiveScaleRef.current = target;
      setZoomMode('manual');
      setManualScale(target);
      setDisplayScale(target);
    }
  }, [resetFit, zoomMode]);

  const handleCanvasTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLCanvasElement>) => {
      if (e.touches.length > 0 || pinchStateRef.current.active) return;
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        lastTapRef.current = 0;
        handleToggleDoubleZoom();
      } else {
        lastTapRef.current = now;
      }
    },
    [handleToggleDoubleZoom]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
      else if ((e.key === 'f' || e.key === 'F') && onToggleFullscreen) {
        e.preventDefault();
        onToggleFullscreen();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        zoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        resetFit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goPrev, goNext, onToggleFullscreen, zoomIn, zoomOut, resetFit]);

  const canvasFilter =
    readingTheme === 'night'
      ? 'invert(0.9) hue-rotate(180deg) brightness(0.95) contrast(0.95)'
      : readingTheme === 'sepia'
      ? 'sepia(0.28) brightness(0.97) contrast(0.96)'
      : 'none';

  const stageBg =
    readingTheme === 'night'
      ? 'bg-slate-950/95'
      : readingTheme === 'sepia'
      ? 'bg-[#efe7d6]'
      : 'bg-slate-200/80 dark:bg-slate-900/80';

  if (error) {
    return (
      <div className="flex h-full w-full flex-col">
        <div className="flex items-center justify-between gap-2 px-4 py-2 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200/70 dark:border-white/10">
          <span className="truncate">
            Mostrando vista integrada del navegador para {fileName}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleFullscreen && (
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                {isFullscreen ? (
                  <Minimize className="h-3.5 w-3.5" />
                ) : (
                  <Maximize className="h-3.5 w-3.5" />
                )}
              </button>
            )}
            {isFullscreen && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label={`Cerrar visor de ${fileName}`}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        <iframe
          src={fallbackUrl}
          title={fileName}
          className="h-full w-full flex-1 bg-white"
        />
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col min-h-0">
      {/* Calm adaptive toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2.5 border-b border-slate-200/70 dark:border-white/10 bg-white/85 dark:bg-slate-950/80 backdrop-blur-md text-slate-700 dark:text-slate-200">
        {/* Optional compact title when fullscreen */}
        <div className="flex items-center gap-2 min-w-0">
          {isFullscreen && (
            <span className="hidden lg:inline-block max-w-[180px] truncate text-xs font-medium text-slate-800 dark:text-slate-200 pr-2 border-r border-slate-300/70 dark:border-white/15">
              {fileName}
            </span>
          )}
          {/* Page navigation */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={goPrev}
              disabled={pageNumber <= 1 || loading}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/10 bg-white/70 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 transition-colors cursor-pointer"
              aria-label="Página anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-1.5 px-1 text-xs tabular-nums">
              <input
                type="number"
                min={1}
                max={Math.max(1, numPages)}
                value={pageNumber}
                onChange={(e) => {
                  const next = parseInt(e.target.value, 10);
                  if (Number.isFinite(next)) {
                    setPageNumber(Math.max(1, Math.min(numPages || 1, next)));
                  }
                }}
                className="w-11 rounded-md border border-slate-300/70 dark:border-white/15 bg-white/80 dark:bg-slate-900/80 px-1.5 py-1 text-center text-xs text-slate-900 dark:text-white focus:outline-none"
                aria-label="Número de página"
              />
              <span className="text-slate-500 dark:text-slate-400">
                / {numPages || '—'}
              </span>
            </div>
            <button
              type="button"
              onClick={goNext}
              disabled={pageNumber >= numPages || loading}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/10 bg-white/70 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 transition-colors cursor-pointer"
              aria-label="Página siguiente"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Zoom & Fit controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={zoomOut}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/10 bg-white/70 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Alejar"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetFit}
            title="Ajustar al ancho de pantalla"
            aria-label="Ajustar zoom"
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 h-8 text-xs border tabular-nums transition-colors cursor-pointer ${
              zoomMode === 'fit'
                ? 'accent-soft-bg accent-text border-current/25 font-medium'
                : 'border-slate-300/70 dark:border-white/10 bg-white/70 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10'
            }`}
          >
            <Scan className="h-3 w-3" />
            <span>
              {zoomMode === 'fit' ? 'Ajustar' : formatZoomPercent(displayScale)}
            </span>
          </button>
          <button
            type="button"
            onClick={zoomIn}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/10 bg-white/70 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Acercar"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Calm reading themes & Fullscreen toggle */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-300/70 dark:border-white/10 bg-slate-100/80 dark:bg-white/5 p-0.5">
            <button
              type="button"
              onClick={() => setReadingTheme('night')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors cursor-pointer ${
                readingTheme === 'night'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Lectura nocturna"
            >
              <Moon className="h-3 w-3" />
              <span className="hidden sm:inline">Noche</span>
            </button>
            <button
              type="button"
              onClick={() => setReadingTheme('sepia')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors cursor-pointer ${
                readingTheme === 'sepia'
                  ? 'bg-[#e7dcc4] text-slate-900 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Lectura sepia"
            >
              <BookOpen className="h-3 w-3" />
              <span className="hidden sm:inline">Sepia</span>
            </button>
            <button
              type="button"
              onClick={() => setReadingTheme('original')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors cursor-pointer ${
                readingTheme === 'original'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Colores originales"
            >
              <Sun className="h-3 w-3" />
              <span className="hidden sm:inline">Original</span>
            </button>
          </div>

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title={
                isFullscreen
                  ? 'Salir de pantalla completa (F)'
                  : 'Pantalla completa (F)'
              }
              aria-label={
                isFullscreen
                  ? 'Salir de pantalla completa'
                  : 'Ver PDF en pantalla completa'
              }
              className={`inline-flex items-center gap-1.5 h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                isFullscreen
                  ? 'accent-soft-bg accent-text border-current/25'
                  : 'border-slate-300/70 dark:border-white/10 bg-white/70 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10'
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Salir</span>
                </>
              ) : (
                <>
                  <Maximize className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Pantalla completa</span>
                </>
              )}
            </button>
          )}

          {isFullscreen && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={`Cerrar visor de ${fileName}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300/70 dark:border-white/10 bg-white/70 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable, pinch-zoomable reading stage */}
      <div
        ref={containerRef}
        style={{ touchAction: 'pan-x pan-y' }}
        className={`flex-1 min-h-0 overflow-auto ${
          isFullscreen ? 'p-2 sm:p-4' : 'p-4 sm:p-6'
        } flex flex-col transition-colors duration-300 ${stageBg}`}
      >
        {loading ? (
          <p className="my-auto text-sm text-slate-500 dark:text-slate-400">
            Preparando lectura adaptativa…
          </p>
        ) : (
          <div
            ref={pageWrapperRef}
            className="m-auto rounded-xl overflow-hidden shadow-2xl shrink-0"
          >
            <canvas
              ref={canvasRef}
              onDoubleClick={handleToggleDoubleZoom}
              onTouchEnd={handleCanvasTouchEnd}
              className="block select-none"
              style={{ filter: canvasFilter }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
