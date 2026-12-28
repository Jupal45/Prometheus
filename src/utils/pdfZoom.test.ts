import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PDF_MAX_SCALE,
  PDF_MIN_SCALE,
  clampPdfScale,
  computePinchScale,
  computeWheelZoomScale,
  formatZoomPercent,
  stepPdfScale,
  touchDistance,
} from './pdfZoom.ts';

test('clampPdfScale enforces min and max bounds', () => {
  assert.equal(clampPdfScale(0.1), PDF_MIN_SCALE);
  assert.equal(clampPdfScale(10), PDF_MAX_SCALE);
  assert.equal(clampPdfScale(1.23456), 1.235);
  assert.equal(clampPdfScale(Number.NaN), 1);
});

test('touchDistance calculates Euclidean finger separation', () => {
  assert.equal(
    touchDistance({ clientX: 0, clientY: 0 }, { clientX: 3, clientY: 4 }),
    5
  );
});

test('computePinchScale scales proportionally and clamps safely', () => {
  assert.equal(computePinchScale(1, 100, 150), 1.5);
  assert.equal(computePinchScale(1.5, 200, 100), 0.75);
  assert.equal(computePinchScale(2, 50, 400), PDF_MAX_SCALE);
  assert.equal(computePinchScale(1, 0, 100), 1);
});

test('computeWheelZoomScale zooms in on negative deltaY and out on positive', () => {
  assert.ok(computeWheelZoomScale(1, -20) > 1);
  assert.ok(computeWheelZoomScale(1, 20) < 1);
  assert.equal(computeWheelZoomScale(1.2, 0), 1.2);
});

test('stepPdfScale and formatZoomPercent behave predictably', () => {
  assert.equal(stepPdfScale(1, 'in'), 1.2);
  assert.equal(stepPdfScale(1, 'out'), 0.8);
  assert.equal(formatZoomPercent(1.456), '146%');
});
