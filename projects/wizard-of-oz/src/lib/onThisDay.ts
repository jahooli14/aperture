import { formatDuration, parseLocalDate } from './dateUtils';

export interface GrowthSpotlight<T extends { upload_date: string } = { upload_date: string }> {
  thenPhoto: T;
  nowPhoto: T;
  headline: string;
  sublabel: string;
  daysApart: number;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function daysBetween(olderDateStr: string, newerDateStr: string): number {
  const older = parseLocalDate(olderDateStr).getTime();
  const newer = parseLocalDate(newerDateStr).getTime();
  return Math.round((newer - older) / MS_PER_DAY);
}

/**
 * Subtracts `months` whole calendar months from a YYYY-MM-DD date string,
 * clamping the day to the target month's length (e.g. Mar 31 - 1 mo = Feb 28).
 */
function subtractCalendarMonths(dateStr: string, months: number): string {
  const base = parseLocalDate(dateStr);
  const year = base.getFullYear();
  const month = base.getMonth() - months;
  const day = base.getDate();

  const targetMonthStart = new Date(year, month, 1);
  const targetYear = targetMonthStart.getFullYear();
  const targetMonth = targetMonthStart.getMonth();
  const lastDayOfTarget = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(day, lastDayOfTarget);

  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

interface MilestoneTarget {
  monthsAgo: number;
  exactLabel: string;
  nearLabel: string;
}

const MILESTONE_TARGETS: MilestoneTarget[] = [
  { monthsAgo: 12, exactLabel: '1 year ago today', nearLabel: '1 year ago' },
  { monthsAgo: 6, exactLabel: '6 months ago today', nearLabel: '6 months ago' },
  { monthsAgo: 3, exactLabel: '3 months ago today', nearLabel: '3 months ago' },
  { monthsAgo: 1, exactLabel: '1 month ago today', nearLabel: '1 month ago' },
];

const NEAR_MATCH_TOLERANCE_DAYS = 2;

/**
 * Finds the most emotionally resonant "then vs. now" comparison against the
 * latest photo:
 *  1. Exact or near (±2 days) match for 1 year, 6 months, 3 months, or 1 month ago.
 *  2. Fallback to "Day 1 vs. Latest" when >= 7 days apart and >= 3 photos exist.
 *
 * Returns `null` if fewer than 2 photos or the total span is < 7 days.
 */
export function findGrowthSpotlight<T extends { upload_date: string }>(
  photos: T[],
  todayDateStr: string
): GrowthSpotlight<T> | null {
  if (photos.length < 2) return null;

  const sorted = [...photos].sort((a, b) => a.upload_date.localeCompare(b.upload_date));
  const earliest = sorted[0];
  const latest = sorted[sorted.length - 1];

  const totalSpanDays = daysBetween(earliest.upload_date, latest.upload_date);
  if (totalSpanDays < 7) return null;

  const candidates = sorted.slice(0, -1).filter((p) => p.upload_date < latest.upload_date);

  for (const milestone of MILESTONE_TARGETS) {
    const targetDateStr = subtractCalendarMonths(todayDateStr, milestone.monthsAgo);

    let bestPhoto: T | null = null;
    let bestOffset = Infinity;

    for (const candidate of candidates) {
      const offset = Math.abs(daysBetween(candidate.upload_date, targetDateStr));
      if (offset <= NEAR_MATCH_TOLERANCE_DAYS && offset < bestOffset) {
        bestOffset = offset;
        bestPhoto = candidate;
      }
    }

    if (bestPhoto) {
      const apart = daysBetween(bestPhoto.upload_date, latest.upload_date);
      if (apart >= 7) {
        return {
          thenPhoto: bestPhoto,
          nowPhoto: latest,
          headline: bestOffset === 0 ? milestone.exactLabel : milestone.nearLabel,
          sublabel: `${formatDuration(apart)} of growth`,
          daysApart: apart,
        };
      }
    }
  }

  if (photos.length >= 3) {
    return {
      thenPhoto: earliest,
      nowPhoto: latest,
      headline: 'Day 1 vs. Latest',
      sublabel: `${formatDuration(totalSpanDays)} of growth`,
      daysApart: totalSpanDays,
    };
  }

  return null;
}
