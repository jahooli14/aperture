// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { findGrowthSpotlight } from '../lib/onThisDay';

const makePhoto = (id: string, upload_date: string) => ({ id, upload_date });

describe('findGrowthSpotlight', () => {
  it('returns null when fewer than 2 photos exist', () => {
    expect(findGrowthSpotlight([], '2026-06-15')).toBeNull();
    expect(findGrowthSpotlight([makePhoto('1', '2026-06-15')], '2026-06-15')).toBeNull();
  });

  it('returns null when total span is less than 7 days', () => {
    const photos = [
      makePhoto('1', '2026-06-10'),
      makePhoto('2', '2026-06-12'),
      makePhoto('3', '2026-06-15'),
    ];
    expect(findGrowthSpotlight(photos, '2026-06-15')).toBeNull();
  });

  it('matches exact 1 year ago today with highest priority', () => {
    const photos = [
      makePhoto('yr', '2025-06-15'),
      makePhoto('mo', '2026-05-15'),
      makePhoto('now', '2026-06-15'),
    ];
    const result = findGrowthSpotlight(photos, '2026-06-15');
    expect(result).not.toBeNull();
    expect(result?.thenPhoto.id).toBe('yr');
    expect(result?.nowPhoto.id).toBe('now');
    expect(result?.headline).toBe('1 year ago today');
  });

  it('matches near 3 months ago within ±2 day tolerance', () => {
    const photos = [
      makePhoto('3mo', '2026-03-14'),
      makePhoto('now', '2026-06-15'),
    ];
    const result = findGrowthSpotlight(photos, '2026-06-15');
    expect(result).not.toBeNull();
    expect(result?.thenPhoto.id).toBe('3mo');
    expect(result?.headline).toBe('3 months ago');
  });

  it('falls back to Day 1 vs. Latest when >= 3 photos span >= 7 days without a month anniversary', () => {
    const photos = [
      makePhoto('latest', '2026-06-25'),
      makePhoto('first', '2026-06-05'),
      makePhoto('mid', '2026-06-15'),
    ];
    const result = findGrowthSpotlight(photos, '2026-06-25');
    expect(result).not.toBeNull();
    expect(result?.thenPhoto.id).toBe('first');
    expect(result?.nowPhoto.id).toBe('latest');
    expect(result?.headline).toBe('Day 1 vs. Latest');
    expect(result?.daysApart).toBe(20);
  });
});
