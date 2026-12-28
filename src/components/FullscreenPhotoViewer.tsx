import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatDuration } from '../utils/fileClassification';

export interface FullscreenImageItem {
  id: string;
  name: string;
  url: string;
  kind?: 'image' | 'video';
}

interface FullscreenPhotoViewerProps {
  images: FullscreenImageItem[];
  currentIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
  onDownload: (item: FullscreenImageItem) => void;
}

const SLIDE_GAP_PX = 24;
const SETTLE_DURATION_MS = 320;
const SETTLE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const FLICK_VELOCITY_THRESHOLD = 0.35; // px/ms
const SPEED_OPTIONS = [1, 1.25, 1.5, 2];

export function FullscreenPhotoViewer({
  images,
  currentIndex,
  onChangeIndex,
  onClose,
  onDownload,
}: FullscreenPhotoViewerProps) {
  const current = images[currentIndex];
  const isVideo = current?.kind === 'video';

  const [coverScreen, setCoverScreen] = useState(true);
  // Start clean with zero UI overlay on videos until the user clicks/taps
  const [controlsVisible, setControlsVisible] = useState(() => !isVideo);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  // Active video playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoEnded, setVideoEnded] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);

  // Carousel drag / settle state
  const [offsetX, setOffsetX] = useState(0);
  const [transitionMode, setTransitionMode] = useState<'none' | 'settle'>('none');

  const isSettlingRef = useRef(false);
  const settleTimerRef = useRef<number | null>(null);
  const activeVideoRef = useRef<HTMLVideoElement | null>(null);
  const wasVideoRef = useRef(isVideo);

  const gestureRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    velocityX: number;
    axis: 'none' | 'x' | 'y';
    moved: boolean;
    latestOffset: number;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastTime: 0,
    velocityX: 0,
    axis: 'none',
    moved: false,
    latestOffset: 0,
  });

  const wheelTimerRef = useRef<number | null>(null);
  const wheelAccumRef = useRef(0);
  const wheelLockedRef = useRef(false);

  const stride = viewportWidth + SLIDE_GAP_PX;

  // Keep viewport width synced on resize / orientation change
  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // When switching between a photo and a video, hide all UI chrome when landing on a video
  useEffect(() => {
    if (isVideo && !wasVideoRef.current) {
      setControlsVisible(false);
    } else if (!isVideo && wasVideoRef.current) {
      setControlsVisible(true);
    }
    wasVideoRef.current = isVideo;
  }, [isVideo]);

  // Reset transient carousel offset and playback metadata on index change
  useLayoutEffect(() => {
    setTransitionMode('none');
    setOffsetX(0);
    isSettlingRef.current = false;
    setVideoTime(0);
    setVideoDuration(0);
    setVideoEnded(false);
    setIsPlaying(false);
  }, [currentIndex]);

  // Start the active video automatically and apply muted/speed settings
  useEffect(() => {
    const video = activeVideoRef.current;
    if (!video || !isVideo) return;
    video.muted = isMuted;
    video.playbackRate = playbackRate;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setIsPlaying(false);
      });
    }
  }, [currentIndex, isVideo]);

  useEffect(() => {
    const video = activeVideoRef.current;
    if (!video || !isVideo) return;
    video.muted = isMuted;
  }, [isMuted, isVideo]);

  useEffect(() => {
    const video = activeVideoRef.current;
    if (!video || !isVideo) return;
    video.playbackRate = playbackRate;
  }, [playbackRate, isVideo]);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current !== null) window.clearTimeout(settleTimerRef.current);
      if (wheelTimerRef.current !== null) window.clearTimeout(wheelTimerRef.current);
    };
  }, []);

  const togglePlayPause = useCallback(() => {
    const video = activeVideoRef.current;
    if (!video || !isVideo) return;
    if (video.ended || videoEnded) {
      video.currentTime = 0;
      setVideoEnded(false);
      void video.play().catch(() => {});
      return;
    }
    if (video.paused) {
      void video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [isVideo, videoEnded]);

  const seekBy = useCallback(
    (seconds: number) => {
      const video = activeVideoRef.current;
      if (!video || !isVideo) return;
      const max = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : videoDuration;
      const next = Math.max(0, max > 0 ? Math.min(max, video.currentTime + seconds) : video.currentTime + seconds);
      video.currentTime = next;
      setVideoTime(next);
      setVideoEnded(false);
    },
    [isVideo, videoDuration]
  );

  const handleSeek = useCallback((nextTime: number) => {
    const video = activeVideoRef.current;
    if (!video) return;
    video.currentTime = nextTime;
    setVideoTime(nextTime);
    setVideoEnded(false);
  }, []);

  const cycleSpeed = useCallback(() => {
    setPlaybackRate((prev) => {
      const idx = SPEED_OPTIONS.indexOf(prev);
      return SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    });
  }, []);

  const animateToIndex = useCallback(
    (delta: -1 | 0 | 1) => {
      if (settleTimerRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }

      const targetIndex = currentIndex + delta;
      if (delta === 0 || targetIndex < 0 || targetIndex >= images.length) {
        isSettlingRef.current = true;
        setTransitionMode('settle');
        setOffsetX(0);
        settleTimerRef.current = window.setTimeout(() => {
          setTransitionMode('none');
          isSettlingRef.current = false;
          settleTimerRef.current = null;
        }, SETTLE_DURATION_MS);
        return;
      }

      isSettlingRef.current = true;
      setTransitionMode('settle');
      setOffsetX(delta === 1 ? -stride : stride);

      settleTimerRef.current = window.setTimeout(() => {
        settleTimerRef.current = null;
        onChangeIndex(targetIndex);
      }, SETTLE_DURATION_MS);
    },
    [currentIndex, images.length, onChangeIndex, stride]
  );

  const goNext = useCallback(() => {
    if (isSettlingRef.current || images.length <= 1) return;
    if (currentIndex < images.length - 1) animateToIndex(1);
    else animateToIndex(0);
  }, [animateToIndex, currentIndex, images.length]);

  const goPrev = useCallback(() => {
    if (isSettlingRef.current || images.length <= 1) return;
    if (currentIndex > 0) animateToIndex(-1);
    else animateToIndex(0);
  }, [animateToIndex, currentIndex, images.length]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        goNext();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      } else if (e.key === ' ' && isVideo) {
        e.preventDefault();
        togglePlayPause();
      } else if ((e.key === 'm' || e.key === 'M') && isVideo) {
        setIsMuted((m) => !m);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [goNext, goPrev, isVideo, onClose, togglePlayPause]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isSettlingRef.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const now = performance.now();
    gestureRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: now,
      velocityX: 0,
      axis: 'none',
      moved: false,
      latestOffset: 0,
    };
    setTransitionMode('none');
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;

    if (!g.moved && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      g.moved = true;
    }

    if (g.axis === 'none' && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      g.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if (g.axis === 'x') {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }
    }

    if (g.axis !== 'x') return;

    const now = performance.now();
    const dt = now - g.lastTime;
    if (dt > 0) {
      const instVelocity = (e.clientX - g.lastX) / dt;
      g.velocityX = g.velocityX * 0.4 + instVelocity * 0.6;
    }
    g.lastX = e.clientX;
    g.lastTime = now;

    const atStartEdge = currentIndex === 0 && dx > 0;
    const atEndEdge = currentIndex === images.length - 1 && dx < 0;
    const visualOffset =
      images.length <= 1 || atStartEdge || atEndEdge ? dx * 0.28 : dx;

    g.latestOffset = visualOffset;
    setOffsetX(visualOffset);
  };

  const finishGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g.active || g.pointerId !== e.pointerId) return;
    g.active = false;
    g.pointerId = null;

    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (!g.moved) {
      setControlsVisible((v) => !v);
      setOffsetX(0);
      return;
    }

    if (g.axis !== 'x' || images.length <= 1) {
      animateToIndex(0);
      return;
    }

    const dx = g.latestOffset;
    const vx = g.velocityX;
    const distanceThreshold = Math.min(180, viewportWidth * 0.22);

    const shouldGoNext =
      currentIndex < images.length - 1 &&
      (dx < -distanceThreshold || (vx < -FLICK_VELOCITY_THRESHOLD && dx < -24));
    const shouldGoPrev =
      currentIndex > 0 &&
      (dx > distanceThreshold || (vx > FLICK_VELOCITY_THRESHOLD && dx > 24));

    if (shouldGoNext) animateToIndex(1);
    else if (shouldGoPrev) animateToIndex(-1);
    else animateToIndex(0);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (images.length <= 1 || isSettlingRef.current || wheelLockedRef.current) {
      return;
    }
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || Math.abs(e.deltaX) < 3) {
      return;
    }

    e.preventDefault();
    wheelAccumRef.current -= e.deltaX;
    const raw = wheelAccumRef.current;
    const atStartEdge = currentIndex === 0 && raw > 0;
    const atEndEdge = currentIndex === images.length - 1 && raw < 0;
    setTransitionMode('none');
    setOffsetX(atStartEdge || atEndEdge ? raw * 0.24 : raw * 0.9);

    if (wheelTimerRef.current !== null) {
      window.clearTimeout(wheelTimerRef.current);
    }

    const commitThreshold = Math.min(160, viewportWidth * 0.18);
    if (Math.abs(raw) > commitThreshold) {
      wheelLockedRef.current = true;
      wheelAccumRef.current = 0;
      if (raw < 0 && currentIndex < images.length - 1) animateToIndex(1);
      else if (raw > 0 && currentIndex > 0) animateToIndex(-1);
      else animateToIndex(0);
      window.setTimeout(() => {
        wheelLockedRef.current = false;
      }, SETTLE_DURATION_MS + 100);
      return;
    }

    wheelTimerRef.current = window.setTimeout(() => {
      wheelTimerRef.current = null;
      const finalDelta = wheelAccumRef.current;
      wheelAccumRef.current = 0;
      if (finalDelta < -56 && currentIndex < images.length - 1) animateToIndex(1);
      else if (finalDelta > 56 && currentIndex > 0) animateToIndex(-1);
      else animateToIndex(0);
    }, 110);
  };

  if (!current) return null;

  const prevItem = currentIndex > 0 ? images[currentIndex - 1] : null;
  const nextItem =
    currentIndex < images.length - 1 ? images[currentIndex + 1] : null;

  const mediaClass = `h-screen w-screen block select-none ${
    coverScreen ? 'object-cover' : 'object-contain bg-black'
  }`;

  const stopBubble = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const renderSlide = (
    item: FullscreenImageItem,
    role: 'prev' | 'current' | 'next'
  ) => {
    const isActive = role === 'current';
    const xPos = role === 'prev' ? -stride : role === 'next' ? stride : 0;

    return (
      <div
        key={`${role}-${item.id}`}
        style={{
          transform: `translate3d(${xPos}px, 0, 0)`,
        }}
        className="absolute inset-0 h-screen w-screen overflow-hidden bg-black"
      >
        {item.kind === 'video' ? (
          <video
            ref={isActive ? activeVideoRef : undefined}
            src={isActive ? item.url : `${item.url}#t=0.1`}
            playsInline
            muted={isActive ? isMuted : true}
            preload={isActive ? 'auto' : 'metadata'}
            onPlay={isActive ? () => { setIsPlaying(true); setVideoEnded(false); } : undefined}
            onPause={isActive ? () => setIsPlaying(false) : undefined}
            onEnded={isActive ? () => { setIsPlaying(false); setVideoEnded(true); } : undefined}
            onTimeUpdate={isActive ? (e) => setVideoTime(e.currentTarget.currentTime) : undefined}
            onLoadedMetadata={
              isActive
                ? (e) => {
                    const d = e.currentTarget.duration;
                    if (Number.isFinite(d) && d > 0) setVideoDuration(d);
                  }
                : undefined
            }
            onDurationChange={
              isActive
                ? (e) => {
                    const d = e.currentTarget.duration;
                    if (Number.isFinite(d) && d > 0) setVideoDuration(d);
                  }
                : undefined
            }
            className={`${mediaClass} pointer-events-none`}
          />
        ) : (
          <img
            src={item.url}
            alt={item.name}
            draggable={false}
            referrerPolicy="no-referrer"
            className={`${mediaClass} pointer-events-none`}
          />
        )}
      </div>
    );
  };

  const progressPct =
    videoDuration > 0 ? Math.min(100, Math.max(0, (videoTime / videoDuration) * 100)) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Visor de pantalla completa: ${current.name}`}
      onWheel={handleWheel}
      className="fixed inset-0 z-50 h-screen w-screen overflow-hidden bg-black select-none"
    >
      {/* Apple-style 3-slide hardware-accelerated horizontal carousel */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishGesture}
        onPointerCancel={finishGesture}
        className={`relative h-screen w-screen touch-pan-y overflow-hidden ${
          isVideo ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div
          style={{
            transform: `translate3d(${offsetX}px, 0, 0)`,
            transition:
              transitionMode === 'settle'
                ? `transform ${SETTLE_DURATION_MS}ms ${SETTLE_EASING}`
                : 'none',
            willChange: 'transform',
          }}
          className="relative h-screen w-screen"
        >
          {prevItem && renderSlide(prevItem, 'prev')}
          {renderSlide(current, 'current')}
          {nextItem && renderSlide(nextItem, 'next')}
        </div>
      </div>

      {/* Top-right floating glass controls — hidden on videos until tapped */}
      <div
        onPointerDown={stopBubble}
        onClick={stopBubble}
        className={`fixed top-5 right-5 z-20 flex items-center gap-2 transition-opacity duration-200 ${
          controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <button
          type="button"
          onClick={() => setCoverScreen((prev) => !prev)}
          aria-label={
            coverScreen
              ? isVideo
                ? 'Ajustar video completo dentro de la pantalla'
                : 'Ajustar imagen completa dentro de la pantalla'
              : isVideo
              ? 'Cubrir toda la pantalla con el video'
              : 'Cubrir toda la pantalla con la imagen'
          }
          className="liquid-glass inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-white/25 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
        >
          {coverScreen ? (
            <>
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="whitespace-nowrap">Ajustar</span>
            </>
          ) : (
            <>
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="whitespace-nowrap">Cubrir pantalla</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => onDownload(current)}
          aria-label={`Descargar ${current.name}`}
          className="liquid-glass inline-flex items-center justify-center rounded-xl p-2 text-slate-900 dark:text-slate-100 hover:bg-white/25 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label={isVideo ? 'Cerrar visor de video' : 'Cerrar visor de foto'}
          className="liquid-glass inline-flex items-center justify-center rounded-xl p-2 text-slate-950 dark:text-white hover:bg-white/25 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Custom center Play/Pause button for videos (tappable, reliable on touch & mouse) */}
      {isVideo && (
        <div
          className={`fixed inset-0 z-10 flex items-center justify-center pointer-events-none transition-opacity duration-200 ${
            controlsVisible ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <button
            type="button"
            onPointerDown={stopBubble}
            onPointerUp={stopBubble}
            onClick={(e) => {
              e.stopPropagation();
              togglePlayPause();
            }}
            aria-label={isPlaying ? 'Pausar video' : videoEnded ? 'Volver a reproducir' : 'Reproducir video'}
            className={`flex h-16 w-16 items-center justify-center rounded-full bg-slate-950/60 border border-white/20 text-white backdrop-blur-xl shadow-2xl transition-transform active:scale-95 hover:bg-slate-900/75 cursor-pointer ${
              controlsVisible ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            {isPlaying ? (
              <Pause className="h-7 w-7 fill-current" aria-hidden="true" />
            ) : videoEnded ? (
              <RotateCcw className="h-6 w-6" aria-hidden="true" />
            ) : (
              <Play className="h-7 w-7 fill-current translate-x-[2px]" aria-hidden="true" />
            )}
          </button>
        </div>
      )}

      {/* Custom sleek bottom playback bar for videos (NO filename island) */}
      {isVideo && (
        <div
          onPointerDown={stopBubble}
          onPointerMove={stopBubble}
          onPointerUp={stopBubble}
          onClick={stopBubble}
          className={`fixed bottom-5 left-1/2 z-20 flex w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 flex-col gap-2 rounded-2xl bg-slate-950/65 border border-white/15 px-4 py-3 text-white backdrop-blur-xl shadow-2xl transition-opacity duration-200 ${
            controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Interactive timeline scrubber */}
          <div className="flex items-center gap-3">
            <span className="w-10 text-left font-mono text-[11px] text-slate-200 tabular-nums shrink-0">
              {formatDuration(videoTime)}
            </span>
            <div className="relative flex-1 flex items-center h-6">
              <div className="pointer-events-none absolute inset-x-0 h-1 rounded-full bg-white/25 overflow-hidden">
                <div
                  className="h-full rounded-full bg-white transition-[width] duration-75"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={videoDuration > 0 ? videoDuration : 1}
                step={0.05}
                value={Math.min(videoTime, videoDuration > 0 ? videoDuration : 1)}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Posición del video"
                className="relative z-10 w-full h-6 opacity-0 cursor-pointer"
              />
              <div
                className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-white shadow-md"
                style={{ left: `${progressPct}%` }}
              />
            </div>
            <span className="w-10 text-right font-mono text-[11px] text-slate-300 tabular-nums shrink-0">
              {formatDuration(videoDuration)}
            </span>
          </div>

          {/* Interactive playback buttons row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4 fill-current translate-x-[1px]" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={() => seekBy(-10)}
                aria-label="Retroceder 10 segundos"
                className="hidden sm:flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-slate-200 hover:bg-white/15 transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">10</span>
              </button>

              <button
                type="button"
                onClick={() => seekBy(10)}
                aria-label="Adelantar 10 segundos"
                className="hidden sm:flex h-8 items-center gap-1 rounded-lg px-2 text-xs text-slate-200 hover:bg-white/15 transition-colors cursor-pointer"
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">10</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={cycleSpeed}
                aria-label={`Velocidad de reproducción ${playbackRate}x`}
                className="h-8 rounded-lg px-2.5 text-xs font-medium tabular-nums text-slate-200 hover:bg-white/15 transition-colors cursor-pointer"
              >
                {playbackRate}×
              </button>

              <button
                type="button"
                onClick={() => setIsMuted((m) => !m)}
                aria-label={isMuted ? 'Activar sonido' : 'Silenciar video'}
                className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/15 transition-colors cursor-pointer"
              >
                {isMuted ? (
                  <VolumeX className="h-4 w-4 text-rose-300" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom floating filename island — photos ONLY (removed completely on videos) */}
      {!isVideo && (
        <div
          onPointerDown={stopBubble}
          onClick={stopBubble}
          className={`fixed bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-4 rounded-2xl liquid-glass px-4 py-2.5 transition-opacity duration-200 ${
            controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {images.length > 1 && (
            <button
              type="button"
              onClick={goPrev}
              disabled={currentIndex === 0}
              aria-label="Anterior"
              className="rounded-lg p-1.5 text-slate-700 dark:text-slate-200 hover:bg-white/15 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 max-w-[260px] sm:max-w-md">
            <span className="truncate font-medium text-slate-900 dark:text-white">
              {current.name}
            </span>
            {images.length > 1 && (
              <>
                <span
                  aria-hidden="true"
                  className="text-slate-400 dark:text-slate-500"
                >
                  ·
                </span>
                <span className="tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  {currentIndex + 1} / {images.length}
                </span>
              </>
            )}
          </div>

          {images.length > 1 && (
            <button
              type="button"
              onClick={goNext}
              disabled={currentIndex === images.length - 1}
              aria-label="Siguiente"
              className="rounded-lg p-1.5 text-slate-700 dark:text-slate-200 hover:bg-white/15 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
