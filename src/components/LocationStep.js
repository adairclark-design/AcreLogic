import { DURATION } from '../theme';
/**
 * LocationStep.js
 * ───────────────
 * Full-screen location entry step shared by FamilyPlannerScreen (Feed My Family)
 * and GardenSpacePlannerScreen (Plan My Garden).
 *
 * Props
 *   title      — main heading, e.g. "Where is your garden?"
 *   subtitle   — subheading shown below the title
 *   onDone(profile|null) — called with fetched profile OR null when user skips
 *   onBack()   — back button handler
 */
import React, { useRef, useState } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity,
    TextInput, ScrollView, ActivityIndicator,
    Animated, Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Elevation, FontFamily, Shadows, Spacing, Radius, Typography, animateTiming, useReducedMotion } from '../theme';
import { BotanicalIcon } from './ui';
import { fetchFarmProfile, fetchFarmProfileByCoords } from '../services/climateService';

// ─── Site Profile Card (mirrors LocationScreen.js) ───────────────────────────
function SiteProfileCard({ profile }) {
    const reducedMotion = useReducedMotion();
    const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : 12)).current;
    const fadeAnim  = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

    React.useEffect(() => {
        animateTiming(fadeAnim, { toValue: 1, duration: DURATION.modal }, reducedMotion);
        animateTiming(slideAnim, { toValue: 0, duration: DURATION.modal }, reducedMotion);
    }, [reducedMotion]);

    const rows = [
        { label: 'USDA Zone',        value: profile.usda_zone   ? `Zone ${profile.usda_zone.toUpperCase()}` : '--', icon: 'thermometer' },
        { label: 'Last Frost',        value: profile.last_frost_date  ?? '--', icon: 'cloud-snow' },
        { label: 'First Frost',       value: profile.first_frost_date ?? '--', icon: 'wind' },
        { label: 'Frost-Free Days',   value: profile.frost_free_days  ? `${profile.frost_free_days} days` : '--', icon: 'sun' },
    ];

    return (
        <Animated.View
            style={[
                ls.profileCard,
                { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
            ]}
        >
            <View style={ls.profileCardHeader}>
                <BotanicalIcon name="map-pin" size={15} color={Colors.textInverse} />
                <Text style={ls.profileCardTitle}>Site Profile</Text>
                <Text style={ls.profileCardSubtitle} numberOfLines={1}>
                    {profile.address ?? profile.city ?? ''}
                </Text>
            </View>
            {rows.map((row, i) => (
                <View key={i} style={[ls.profileRow, i < rows.length - 1 && ls.profileRowBorder]}>
                    <View style={ls.profileRowLeft}>
                        <BotanicalIcon name={row.icon} size={14} color={Colors.textSecondary} />
                        <Text style={ls.profileLabel}>{row.label}</Text>
                    </View>
                    <Text style={ls.profileValue}>{row.value}</Text>
                </View>
            ))}
        </Animated.View>
    );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function LocationStep({
    title    = 'Where is your garden?',
    subtitle = "We'll pull your local frost dates to calculate exact planting, seeding, and harvest dates.",
    onDone,
    onBack,
}) {
    const insets = useSafeAreaInsets();
    const [address,      setAddress]      = useState('');
    const [loading,      setLoading]      = useState(false);
    const [geoLoading,   setGeoLoading]   = useState(false);
    const [error,        setError]        = useState(null);
    const [profile,      setProfile]      = useState(null);
    const [inputFocused, setInputFocused] = useState(false);

    const handleAnalyze = async () => {
        if (address.trim().length < 3) return;
        setLoading(true);
        setError(null);
        setProfile(null);
        try {
            const raw = await fetchFarmProfile(address.trim());
            setProfile(raw);
        } catch {
            setError('Unable to retrieve climate data. Check your connection or try a different zip code.');
        } finally {
            setLoading(false);
        }
    };

    const handleUseCurrentLocation = () => {
        if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.geolocation) {
            setError('Location services are not available in this browser. Enter a zip code or city instead.');
            return;
        }
        setGeoLoading(true);
        setError(null);
        setProfile(null);
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const { latitude, longitude } = position.coords;
                try {
                    const raw = await fetchFarmProfileByCoords(latitude, longitude);
                    const displayAddr = raw.address ?? `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
                    setAddress(displayAddr);
                    setProfile({ ...raw, address: displayAddr, lat: raw.lat ?? latitude, lon: raw.lon ?? longitude });
                } catch {
                    setError('Unable to retrieve climate data for your current location. Enter a zip code instead.');
                } finally {
                    setGeoLoading(false);
                }
            },
            (geoErr) => {
                setGeoLoading(false);
                if (geoErr?.code === 1) {
                    setError('Location permission denied. Enable location access or enter your zip code above.');
                } else if (geoErr?.code === 3) {
                    setError('Location request timed out. Try again or enter your zip code above.');
                } else {
                    setError('Could not determine your current location. Enter a zip code or city instead.');
                }
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
        );
    };

    const handleContinue = () => {
        // Embed the user's original typed input so downstream components
        // (e.g. YieldForecast) can extract a zip code for regional pricing.
        onDone({ ...profile, _userInput: address.trim() || profile?.address || '' });
    };

    const handleSkip = () => {
        onDone(null);
    };

    return (
        <ScrollView
            contentContainerStyle={[
                ls.scroll,
                { paddingBottom: Math.max(48, insets.bottom + 32) },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={Platform.OS === 'web' ? { overflowY: 'auto', flex: 1 } : { flex: 1 }}
        >
            {/* Heading */}
            <View style={ls.headingBlock}>
                <Text style={ls.stepTag}>Location</Text>
                <Text style={ls.title}>{title}</Text>
                <Text style={ls.subtitle}>{subtitle}</Text>
            </View>

            {/* Address input */}
            <View style={[ls.inputWrapper, inputFocused && ls.inputWrapperFocused]}>
                <BotanicalIcon name="map-pin" size={16} color={inputFocused ? Colors.primaryGreen : Colors.textSecondary} />
                <TextInput
                    style={ls.input}
                    placeholder="Enter zip code or city, state"
                    placeholderTextColor={Colors.mutedText}
                    value={address}
                    onChangeText={t => { setAddress(t); setProfile(null); setError(null); }}
                    onFocus={() => setInputFocused(true)}
                    onBlur={() => setInputFocused(false)}
                    onSubmitEditing={handleAnalyze}
                    returnKeyType="search"
                    autoCapitalize="words"
                />
            </View>

            <TouchableOpacity
                style={[ls.geoBtn, (loading || geoLoading) && ls.geoBtnDisabled]}
                onPress={handleUseCurrentLocation}
                disabled={loading || geoLoading}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Use my current location"
            >
                {geoLoading ? (
                    <ActivityIndicator color={Colors.primaryGreen} size="small" />
                ) : (
                    <BotanicalIcon name="crosshair" size={16} color={Colors.primaryGreen} />
                )}
                <Text style={ls.geoBtnText}>
                    {geoLoading ? 'Finding your location…' : 'Use My Current Location'}
                </Text>
            </TouchableOpacity>

            {/* Analyze button */}
            {address.length >= 3 && !profile && !loading && !geoLoading && (
                <TouchableOpacity style={ls.analyzeBtn} onPress={handleAnalyze}>
                    <Text style={ls.analyzeBtnText}>Analyze Location →</Text>
                </TouchableOpacity>
            )}

            {/* Loading */}
            {loading && (
                <View style={ls.loadingRow}>
                    <ActivityIndicator color={Colors.primaryGreen} size="small" />
                    <Text style={ls.loadingText}>Fetching climate data…</Text>
                </View>
            )}

            {/* Error */}
            {error && (
                <View style={ls.errorCard}>
                    <Text style={ls.errorText}>{error}</Text>
                </View>
            )}

            {/* Profile card */}
            {profile && <SiteProfileCard profile={profile} />}

            {/* Continue (after profile loaded) */}
            {profile && (
                <TouchableOpacity style={[ls.continueBtn, Shadows.button]} onPress={handleContinue}>
                    <Text style={ls.continueBtnText}>Continue →</Text>
                </TouchableOpacity>
            )}

            {/* Skip */}
            <TouchableOpacity style={ls.skipBtn} onPress={handleSkip}>
                <Text style={ls.skipText}>Skip for now →</Text>
            </TouchableOpacity>
        </ScrollView>
    );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const ls = StyleSheet.create({
    scroll: {
        flexGrow: 1,
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.lg,
        paddingBottom: 48,
        gap: Spacing.md,
    },

    // Heading
    headingBlock: { gap: Spacing.sm, marginBottom: 4 },
    stepTag: {
        fontSize: Typography.xs,
        fontWeight: Typography.bold,
        color: Colors.burntOrange,
        letterSpacing: 2,
    },
    title: {
        fontSize: Typography.xl,
        fontWeight: Typography.bold,
        color: Colors.primaryGreen,
        lineHeight: 30,
    },
    subtitle: {
        fontSize: Typography.sm,
        color: Colors.mutedText,
        lineHeight: 20,
    },

    // Input
    inputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.white,
        borderRadius: Radius.md,
        borderWidth: 2,
        borderColor: 'transparent',
        paddingHorizontal: Spacing.md,
        paddingVertical: 4,
        gap: Spacing.sm,
    },
    inputWrapperFocused: { borderColor: Colors.primaryGreen },
    inputIcon: { fontSize: 16 },
    input: {
        flex: 1,
        fontSize: 16,
        color: Colors.darkText,
        paddingVertical: 12,
        ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : {}),
    },
    geoBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: Spacing.sm,
        minHeight: 44,
        paddingVertical: 10,
        paddingHorizontal: Spacing.md,
        borderRadius: Radius.md,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        backgroundColor: Colors.surface,
    },
    geoBtnDisabled: {
        opacity: 0.7,
    },
    geoBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 14,
        color: Colors.primaryGreen,
    },

    // Analyze
    analyzeBtn: {
        alignSelf: 'flex-end',
        backgroundColor: Colors.primaryGreen,
        paddingVertical: 10,
        paddingHorizontal: Spacing.lg,
        borderRadius: Radius.full,
    },
    analyzeBtnText: {
        color: Colors.cream,
        fontWeight: Typography.bold,
        fontSize: Typography.sm,
        letterSpacing: 1,
    },

    // Loading / Error
    loadingRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        paddingVertical: Spacing.xs ?? 4,
    },
    loadingText: { fontSize: Typography.sm, color: Colors.primaryGreen, fontStyle: 'italic' },
    errorCard: {
        backgroundColor: Colors.warningBg,
        borderRadius: Radius.sm,
        padding: Spacing.md,
        borderWidth: 1,
        borderColor: Colors.burntOrange,
    },
    errorText: { fontSize: Typography.sm, color: Colors.burntOrange, lineHeight: 18 },

    // Site profile card
    profileCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.lg,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    profileCardHeader: {
        backgroundColor: Colors.primaryGreen,
        padding: Spacing.md,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
    },
    profileCardTitle: {
        fontFamily: FontFamily.sansBold,
        color: Colors.cream,
        fontSize: 15,
        letterSpacing: 0.4,
    },
    profileCardSubtitle: {
        fontFamily: FontFamily.sansMedium,
        color: Colors.textInverse,
        fontSize: 12,
        marginLeft: 'auto',
        maxWidth: 180,
    },
    profileRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: Spacing.md,
    },
    profileRowBorder: {
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    profileRowLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    profileLabel: { fontFamily: FontFamily.sansMedium, fontSize: 13.5, color: Colors.textSecondary },
    profileValue: { fontFamily: FontFamily.sansSemiBold, fontSize: 13.5, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },

    // Continue
    continueBtn: {
        backgroundColor: Colors.primaryGreen,
        paddingVertical: 16,
        borderRadius: Radius.md,
        alignItems: 'center',
    },
    continueBtnText: {
        color: Colors.cream,
        fontSize: Typography.md,
        fontWeight: Typography.bold,
        letterSpacing: 2,
    },

    // Skip
    skipBtn: {
        alignItems: 'center',
        paddingVertical: 14,
    },
    skipText: {
        fontSize: Typography.sm,
        color: Colors.mutedText,
        fontWeight: Typography.medium,
        letterSpacing: 0.5,
    },
});
