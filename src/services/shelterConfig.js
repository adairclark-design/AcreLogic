/**
 * shelterConfig.js
 * ════════════════
 * Single authoritative source of truth for season-extension shelter offsets.
 * Eliminates the historical 7/21 vs 14/42 double-extension mismatch between
 * BedWorkspaceScreen, BlockDetailScreen, and successionEngine.
 *
 * Zero React Native imports so both Expo/Metro and Node ESM tests import directly.
 */
import { addLocalDays } from '../utils/dateUtils.js';

export const SHELTER_CONFIG = Object.freeze({
    none:       Object.freeze({ springOffsetDays: 0,   fallExtensionDays: 0,  totalExtensionDays: 0,  label: 'Open Field',  shortBadge: '🌿 Season',   extBadge: '' }),
    rowCover:   Object.freeze({ springOffsetDays: -7,  fallExtensionDays: 7,  totalExtensionDays: 14, label: 'Row Cover',   shortBadge: '☔ +14d',     extBadge: '+14d' }),
    greenhouse: Object.freeze({ springOffsetDays: -21, fallExtensionDays: 21, totalExtensionDays: 42, label: 'Greenhouse',  shortBadge: '🏡 +42d',     extBadge: '+42d' }),
});

export function getShelterConfig(shelterType) {
    return SHELTER_CONFIG[shelterType ?? 'none'] ?? SHELTER_CONFIG.none;
}

export function getShelterSpringOffset(shelterType) {
    return getShelterConfig(shelterType).springOffsetDays;
}

export function getShelterFallExtension(shelterType) {
    return getShelterConfig(shelterType).fallExtensionDays;
}

/**
 * Returns a profile with shelter frost-window extension applied at most ONCE.
 * Stamps `_shelterApplied` so downstream successionEngine never double-extends.
 * Handles null frost dates cleanly (frost-free climates) without fabricating dates.
 */
export function buildEffectiveProfile(profile, shelterType = 'none', activeYear = null) {
    if (!profile) return profile;
    const normalizedType = SHELTER_CONFIG[shelterType] ? shelterType : 'none';
    if (profile._shelterApplied === normalizedType) return profile;

    const cfg = getShelterConfig(normalizedType);
    const shiftDate = (iso, days) => {
        if (!iso || typeof iso !== 'string') return iso ?? null;
        const baseIso = activeYear ? `${activeYear}-${iso.slice(5, 10)}` : iso.slice(0, 10);
        return addLocalDays(baseIso, days) ?? iso;
    };

    const isFrostFree = Boolean(
        profile.is_frost_free === true ||
        profile.climate_state === 'frost_free' ||
        (profile.last_frost_date == null && profile.first_frost_date == null)
    );

    return {
        ...profile,
        frost_free_days: isFrostFree
            ? (profile.frost_free_days ?? 365)
            : (profile.frost_free_days ?? 170) + cfg.totalExtensionDays,
        last_frost_date: isFrostFree ? null : shiftDate(profile.last_frost_date, cfg.springOffsetDays),
        first_frost_date: isFrostFree ? null : shiftDate(profile.first_frost_date, cfg.fallExtensionDays),
        _shelterApplied: normalizedType,
    };
}
