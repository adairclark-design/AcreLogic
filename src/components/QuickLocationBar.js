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
import { PlanColors as Colors, PlanType as T } from '../theme';
import { ClimateNotice } from './ui/Entry';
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
        <View style={styles.wrap}>
            <Text style={styles.eyebrow}>Growing location (optional)</Text>

            {showResolvedChip ? (
                <View style={styles.resolvedRow}>
                    <View style={styles.resolvedIconWrap}>
                        <BotanicalIcon name="check" size={14} color={Colors.textInverse} />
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
                <View style={styles.inputRow}>
                    <View dataSet={{ inputFrame: true }} style={styles.inputBox}>
                        <BotanicalIcon name="map-pin" size={16} color={Colors.primaryGreen} />
                        <TextInput
                            style={styles.input}
                            value={query}
                            onChangeText={handleChangeText}
                            onSubmitEditing={() => resolveQuery(query)}
                            placeholder="ZIP or city, state"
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

            {showResolvedChip && <ClimateNotice profile={profile} />}
            {error ? (
                <Text style={styles.errorText}>{error}</Text>
            ) : null}
        </View>
    );
}

const control = { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' };
const styles = StyleSheet.create({
    wrap: { width: '100%', maxWidth: 640, gap: 8 },
    eyebrow: { ...T.action, color: Colors.textPrimary },
    resolvedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 8, paddingLeft: 12,
        backgroundColor: Colors.selectedBg, minHeight: 56 },
    resolvedIconWrap: { borderRadius: 10, padding: 3, backgroundColor: Colors.primaryGreen },
    resolvedTextCol: { flex: 1 },
    resolvedAddr: { ...T.action, color: Colors.textPrimary },
    resolvedMeta: { ...T.caption, color: Colors.textSecondary },
    changeBtn: control, clearBtn: control, goBtn: control,
    changeBtnText: { ...T.action, color: Colors.primaryGreen },
    inputRow: { flexDirection: 'row', gap: 8 },
    inputBox: { backgroundColor: Colors.surface, minHeight: 48, paddingLeft: 12, paddingRight: 4, gap: 8, flex: 1,
        flexDirection: 'row', alignItems: 'center', borderRadius: 8, borderWidth: 1, borderColor: Colors.borderControl },
    input: { flex: 1, minWidth: 0, minHeight: 44, ...T.field, fontSize: 16, color: Colors.textPrimary },
    goBtnText: { ...T.action, color: Colors.primaryGreen },
    gpsBtn: { ...control, flexDirection: 'row', gap: 8, paddingHorizontal: 12, minHeight: 48, borderRadius: 8,
        borderWidth: 1, borderColor: Colors.borderControl, backgroundColor: Colors.surface },
    gpsBtnText: { ...T.action, color: Colors.primaryGreen },
    errorText: { ...T.body, color: Colors.dangerText },
});
