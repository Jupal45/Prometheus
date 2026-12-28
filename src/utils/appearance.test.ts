import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_APPEARANCE, sanitizeAppearance } from './appearance.ts';

test('sanitizeAppearance returns defaults for invalid inputs', () => {
  assert.deepEqual(sanitizeAppearance(null), DEFAULT_APPEARANCE);
  assert.deepEqual(sanitizeAppearance('invalid'), DEFAULT_APPEARANCE);
});

test('sanitizeAppearance clamps backdropDim and validates custom wallpaper data URLs', () => {
  const res = sanitizeAppearance({
    theme: 'light',
    wallpaper: 'custom',
    customWallpaperDataUrl: 'javascript:alert(1)',
    backdropDim: 120,
    accent: 'emerald',
    glassBlur: 'subtle',
    glassOpacity: 'solid',
    galleryDensity: 'compact',
  });
  assert.equal(res.theme, 'light');
  assert.equal(res.wallpaper, 'toluca'); // Falls back because custom URL was unsafe
  assert.equal(res.customWallpaperDataUrl, null);
  assert.equal(res.backdropDim, 75);
  assert.equal(res.accent, 'emerald');
  assert.equal(res.glassBlur, 'subtle');
  assert.equal(res.glassOpacity, 'solid');
  assert.equal(res.galleryDensity, 'compact');
});

test('sanitizeAppearance accepts valid image data URLs and lower bounds', () => {
  const res = sanitizeAppearance({
    wallpaper: 'custom',
    customWallpaperDataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    backdropDim: -10,
  });
  assert.equal(res.wallpaper, 'custom');
  assert.equal(res.backdropDim, 0);
});
