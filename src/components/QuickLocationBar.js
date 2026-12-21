/**
 * QuickLocationBar.js
 * Compact, non-blocking, shared location bar for the unified Quick-Start hub.
 * Auto-resolves 5-digit US ZIP codes, supports one-tap browser GPS, persists
 * resolved climate profiles to `acrelogic_shared_location`, and never blocks
 * users from selecting a planning mode.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Platform,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import {
    Colors,
    Elevation,
    FontFamily,
    Radius,
    Spacing,
    TypeScale,
} from '../theme';
import { BotanicalIcon } from './ui';
import { fetchFarmProfile, fetchFarmProfileByCoords } from '../services/climateService';
import { saveSharedLocation } from '../services/persistence';

export default function QuickLocationBar({
    profile,
    onProfileChange,
    onQueryChange,
    onBusyChange,
    compact = false,
}) {
    const [query, setQuery] = useState(profile?.address || profile?._userInput || '');
    const [editing, setEditing] = useState(!profile);
    const [loading, setLoading] = useState(false);
    const [geoLoading, setGeoLoading] = useState(false);
    const [error, setError] = useState(null);
    const debounceRef = useRef(null);
    const activeReqRef = useRef(0);

    useEffect(() => {
        if (profile && !editing) {
            setQuery(profile.address || profile._userInput || '');
        }
    }, [profile, editing]);

    useEffect(() => {
        onBusyChange?.(loading || geoLoading);
    }, [loading, geoLoading, onBusyChange]);

    useEffect(() => {
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, []);

    const resolveQuery = async (rawQuery) => {
        const trimmed = (rawQuery || '').trim();
        if (trimmed.length < 3) return null;
        const reqId = ++activeReqRef.current;
        setLoading(true);
        setError(null);
        try {
            const raw = await fetchFarmProfile(trimmed);
            if (reqId !== activeReqRef.current) return null;
            const enriched = { ...raw, _userInput: trimmed };
            saveSharedLocation(enriched);
            onProfileChange?.(enriched);
            setQuery(enriched.address || trimmed);
            setEditing(false);
            return enriched;
        } catch {
            if (reqId !== activeReqRef.current) return null;
            setError('Could not find climate data for that location — you can still start planning.');
            return null;
        } finally {
            if (reqId === activeReqRef.current) setLoading(false);
        }
    };

    const handleChangeText = (text) => {
        setQuery(text);
        onQueryChange?.(text);
        setError(null);
        if (debounceRef.current) {
            clearTimeout(debounceRef.current);
            debounceRef.current = null;
        }
        const trimmed = text.trim();
        if (/^\d{5}$/.test(trimmed)) {
            debounceRef.current = setTimeout(() => {
                resolveQuery(trimmed);
            }, 450);
        }
    };

    const handleUseGps = () => {
        if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.geolocation) {
            setError('GPS is unavailable in this browser — enter a ZIP code or city instead.');
            return;
        }
        const reqId = ++activeReqRef.current;
        setGeoLoading(true);
        setError(null);
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const { latitude, longitude } = position.coords;
                try {
                    const raw = await fetchFarmProfileByCoords(latitude, longitude);
                    if (reqId !== activeReqRef.current) return;
                    const displayAddr = raw.address || `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
                    const enriched = {
                        ...raw,
                        address: displayAddr,
                        lat: raw.lat ?? latitude,
                        lon: raw.lon ?? longitude,
                        _userInput: displayAddr,
                    };
                    saveSharedLocation(enriched);
                    onProfileChange?.(enriched);
                    setQuery(displayAddr);
                    setEditing(false);
                } catch {
                    if (reqId === activeReqRef.current) {
                        setError('Unable to load climate data for your GPS position.');
                    }
                } finally {
                    if (reqId === activeReqRef.current) setGeoLoading(false);
                }
            },
            (geoErr) => {
                if (reqId !== activeReqRef.current) return;
                setGeoLoading(false);
                setError(
                    geoErr?.code === 1
                        ? 'Location permission denied — enter a ZIP code instead.'
                        : 'Could not determine your location — enter a ZIP code instead.'
                );
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
        );
    };

    const handleClear = () => {
        activeReqRef.current++;
        if (debounceRef.current) clearTimeout(debounceRef.current);
        setQuery('');
        setError(null);
        setLoading(false);
        setGeoLoading(false);
        saveSharedLocation(null);
        onProfileChange?.(null);
        onQueryChange?.('');
        setEditing(true);
    };

    const showResolvedChip = Boolean(profile) && !editing;
    const displayAddr = profile?.address || profile?._userInput || 'Location set';
    const metaParts = [];
    if (profile?.usda_zone) metaParts.push(`Zone ${profile.usda_zone}`);
    if (profile?.frost_free_days) metaParts.push(`${profile.frost_free_days} frost-free days`);

    return (
        <View style={[styles.wrap, compact && styles.wrapCompact]}>
            <Text style={styles.eyebrow}>LOCATION · OPTIONAL — FOR EXACT FROST &amp; PLANTING DATES</Text>

            {showResolvedChip ? (
                <View style={styles.resolvedRow}>
                    <View style={styles.resolvedIconWrap}>
                        <BotanicalIcon name="check" size={14} color={Colors.cream} />
                    </View>
                    <View style={styles.resolvedTextCol}>
                        <Text style={styles.resolvedAddr} numberOfLines={1}>{displayAddr}</Text>
                        {metaParts.length > 0 ? (
                            <Text style={styles.resolvedMeta} numberOfLines={1}>{metaParts.join(' · ')}</Text>
                        ) : null}
                    </View>
                    <TouchableOpacity
                        style={styles.changeBtn}
                        onPress={() => setEditing(true)}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Change location"
                    >
                        <Text style={styles.changeBtnText}>Change</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.clearBtn}
                        onPress={handleClear}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="Clear location"
                    >
                        <BotanicalIcon name="x" size={16} color={Colors.textSecondary} />
                    </TouchableOpacity>
                </View>
            ) : (
                <View style={[styles.inputRow, compact && styles.inputRowCompact]}>
                    <View style={styles.inputBox}>
                        <BotanicalIcon name="map-pin" size={16} color={Colors.primaryGreen} />
                        <TextInput
                            style={styles.input}
                            value={query}
                            onChangeText={handleChangeText}
                            onSubmitEditing={() => resolveQuery(query)}
                            placeholder="Enter ZIP code or city, state"
                            placeholderTextColor={Colors.textSecondary}
                            returnKeyType="search"
                            autoCapitalize="words"
                            autoCorrect={false}
                            accessibilityLabel="Location ZIP code or city"
                        />
                        {loading ? (
                            <ActivityIndicator size="small" color={Colors.primaryGreen} />
                        ) : query.trim().length >= 3 ? (
                            <TouchableOpacity
                                style={styles.goBtn}
                                onPress={() => resolveQuery(query)}
                                activeOpacity={0.82}
                                accessibilityRole="button"
                                accessibilityLabel="Look up location"
                            >
                                <Text style={styles.goBtnText}>Find</Text>
                            </TouchableOpacity>
                        ) : null}
                    </View>

                    <TouchableOpacity
                        style={[styles.gpsBtn, geoLoading && { opacity: 0.7 }]}
                        onPress={handleUseGps}
                        disabled={geoLoading}
                        activeOpacity={0.82}
                        accessibilityRole="button"
                        accessibilityLabel="Use my current GPS location"
                    >
                        {geoLoading ? (
                            <ActivityIndicator size="small" color={Colors.primaryGreen} />
                        ) : (
                            <>
                                <BotanicalIcon name="crosshair" size={16} color={Colors.primaryGreen} />
                                {!compact && <Text style={styles.gpsBtnText}>GPS</Text>}
                            </>
                        )}
                    </TouchableOpacity>
                </View>
            )}

            {error ? (
                <Text style={styles.errorText}>{error}</Text>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: {
        backgroundColor: 'rgba(253,251,247,0.96)',
        borderRadius: Radius.lg,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        padding: Spacing.md,
        gap: Spacing.xs + 2,
        ...Elevation.lifted,
    },
    wrapCompact: {
        padding: Spacing.sm + 4,
    },
    eyebrow: {
        fontFamily: FontFamily.sansBold,
        fontSize: 10.5,
        letterSpacing: 0.8,
        color: Colors.primaryGreen,
    },
    inputRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.xs + 2,
    },
    inputRowCompact: {
        gap: 6,
    },
    inputBox: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 46,
        backgroundColor: Colors.canvas,
        borderRadius: Radius.md,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        paddingHorizontal: 12,
    },
    input: {
        flex: 1,
        minWidth: 0,
        fontFamily: FontFamily.sansMedium,
        fontSize: 16,
        color: Colors.textPrimary,
        paddingVertical: 10,
        ...Platform.select({ web: { outlineStyle: 'none' } }),
    },
    goBtn: {
        minHeight: 34,
        paddingHorizontal: 12,
        borderRadius: Radius.full,
        backgroundColor: Colors.primaryGreen,
        alignItems: 'center',
        justifyContent: 'center',
    },
    goBtnText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 12,
        color: Colors.cream,
    },
    gpsBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        minWidth: 46,
        minHeight: 46,
        paddingHorizontal: 12,
        borderRadius: Radius.md,
        backgroundColor: Colors.selectedBg,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    gpsBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.primaryGreen,
    },
    resolvedRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 46,
        backgroundColor: Colors.selectedBg,
        borderRadius: Radius.md,
        borderWidth: 1,
        borderColor: 'rgba(45,79,30,0.22)',
        paddingHorizontal: 12,
        paddingVertical: 8,
    },
    resolvedIconWrap: {
        width: 26,
        height: 26,
        borderRadius: 13,
        backgroundColor: Colors.primaryGreen,
        alignItems: 'center',
        justifyContent: 'center',
    },
    resolvedTextCol: {
        flex: 1,
        minWidth: 0,
    },
    resolvedAddr: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 14,
        color: Colors.textPrimary,
    },
    resolvedMeta: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.primaryGreen,
    },
    changeBtn: {
        minHeight: 36,
        paddingHorizontal: 10,
        borderRadius: Radius.full,
        backgroundColor: Colors.surface,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        alignItems: 'center',
        justifyContent: 'center',
    },
    changeBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.primaryGreen,
    },
    clearBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    errorText: {
        ...TypeScale.meta,
        color: Colors.accentText,
        fontSize: 12,
    },
});
