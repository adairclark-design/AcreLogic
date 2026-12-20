/**
 * dateUtils.js
 * ════════════
 * Pure local calendar date arithmetic using integer UTC day numbers.
 * Immune to DST shifts, UTC-midnight timezone offsets, leap-day errors,
 * and Southern Hemisphere year-boundary crossings.
 *
 * Zero React Native imports so both Expo/Metro and Node ESM tests import directly.
 */
const MS_PER_DAY = 86400000;

/**
 * Parse 'YYYY-MM-DD' into a pure calendar integer triple { y, m, d }.
 * Returns null if invalid (including impossible dates like 2026-02-29).
 */
export function parseLocalDate(str) {
    if (typeof str !== 'string') return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const check = new Date(Date.UTC(y, m - 1, d));
    if (
        check.getUTCFullYear() !== y ||
        check.getUTCMonth() + 1 !== m ||
        check.getUTCDate() !== d
    ) {
        return null;
    }
    return { y, m, d };
}

export function toDayNumber(dateObj) {
    return Math.floor(Date.UTC(dateObj.y, dateObj.m - 1, dateObj.d) / MS_PER_DAY);
}

export function fromDayNumber(dayNum) {
    const dt = new Date(dayNum * MS_PER_DAY);
    return {
        y: dt.getUTCFullYear(),
        m: dt.getUTCMonth() + 1,
        d: dt.getUTCDate(),
    };
}

export function formatLocalDate(dateObj) {
    if (!dateObj) return null;
    const y = String(dateObj.y).padStart(4, '0');
    const m = String(dateObj.m).padStart(2, '0');
    const d = String(dateObj.d).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function addLocalDays(dateStr, days) {
    const parsed = typeof dateStr === 'string' ? parseLocalDate(dateStr) : dateStr;
    if (!parsed || !Number.isFinite(days)) return null;
    return formatLocalDate(fromDayNumber(toDayNumber(parsed) + Math.trunc(days)));
}

export function diffLocalDays(startStr, endStr) {
    const a = typeof startStr === 'string' ? parseLocalDate(startStr) : startStr;
    const b = typeof endStr === 'string' ? parseLocalDate(endStr) : endStr;
    if (!a || !b) return null;
    return toDayNumber(b) - toDayNumber(a);
}

export function todayLocalIso(now = new Date()) {
    const dt = now instanceof Date ? now : new Date(now);
    if (Number.isNaN(dt.getTime())) return null;
    return formatLocalDate({
        y: dt.getFullYear(),
        m: dt.getMonth() + 1,
        d: dt.getDate(),
    });
}
