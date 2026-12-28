export const PDF_MIN_SCALE = 0.5;
export const PDF_MAX_SCALE = 4;
export const PDF_ZOOM_STEP = 0.2;

export function clampPdfScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Number(Math.min(PDF_MAX_SCALE, Math.max(PDF_MIN_SCALE, scale)).toFixed(3));
}

export function touchDistance(
  p1: { clientX: number; clientY: number },
  p2: { clientX: number; clientY: number }
): number {
  return Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY);
}

export function computePinchScale(
  startScale: number,
  startDistance: number,
  currentDistance: number
): number {
  if (!Number.isFinite(startDistance) || startDistance <= 0) {
    return clampPdfScale(startScale);
  }
  const ratio = currentDistance / startDistance;
  return clampPdfScale(startScale * ratio);
}

export function computeWheelZoomScale(
  currentScale: number,
  deltaY: number
): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) {
    return clampPdfScale(currentScale);
  }
  // Trackpad pinch emits small deltaY with ctrlKey; smooth exponential factor.
  const factor = Math.exp(-deltaY * 0.008);
  return clampPdfScale(currentScale * factor);
}

export function stepPdfScale(currentScale: number, direction: 'in' | 'out'): number {
  const delta = direction === 'in' ? PDF_ZOOM_STEP : -PDF_ZOOM_STEP;
  return clampPdfScale(Number((currentScale + delta).toFixed(2)));
}

export function formatZoomPercent(scale: number): string {
  return `${Math.round(clampPdfScale(scale) * 100)}%`;
}
