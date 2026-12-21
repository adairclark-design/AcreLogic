import React, { useEffect, useRef, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Animated,
    ImageBackground,
    TextInput,
    ScrollView,
    ActivityIndicator,
    Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from '../components/LinearGradient';
import {
    Colors,
    DURATION,
    Elevation,
    FontFamily,
    Radius,
    Spacing,
    TypeScale,
    animateTiming,
    useReducedMotion,
} from '../theme';
import { fetchFarmProfile, fetchFarmProfileByCoords } from '../services/climateService';
import { createFarmPlan as createDbFarmPlan } from '../services/database';
import { saveFarmProfile, saveSharedLocation, savePlanId, createFarmPlan as createLocalPlan } from '../services/persistence';
import { ActionButton, BotanicalIcon, SurfaceCard } from '../components/ui';

// ─── Site Profile Card ────────────────────────────────────────────────────────
const SiteProfileCard = ({ profile, visible }) => {
    const reducedMotion = useReducedMotion();
    const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : 12)).current;
    const fadeAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

    useEffect(() => {
        if (visible) {
            animateTiming(fadeAnim, { toValue: 1, duration: DURATION.modal }, reducedMotion);
            animateTiming(slideAnim, { toValue: 0, duration: DURATION.modal }, reducedMotion);
        } else {
            animateTiming(fadeAnim, { toValue: 0, duration: DURATION.press }, reducedMotion);
        }
    }, [visible, reducedMotion, fadeAnim, slideAnim]);

    const rows = [
        { label: 'USDA Zone',       value: profile.usdaZone ? `Zone ${profile.usdaZone.toUpperCase()}` : '--', icon: 'thermometer' },
        { label: 'Last Frost',      value: profile.lastFrostDate  ? formatDate(profile.lastFrostDate)  : '--', icon: 'cloud-snow' },
        { label: 'First Frost',     value: profile.firstFrostDate ? formatDate(profile.firstFrostDate) : '--', icon: 'wind' },
        { label: 'Frost-Free Days', value: profile.frostFreeDays ? `${profile.frostFreeDays} days` : '--', icon: 'sun' },
        { label: 'Soil Type',       value: (profile.soilType && profile.soilType !== 'Unknown') ? profile.soilType : '--', icon: 'layers' },
        { label: 'Elevation',       value: profile.elevationFt ? `${profile.elevationFt} ft` : '--', icon: 'compass' },
    ];

    return (
        <Animated.View
            style={[
                styles.profileCard,
                { opacity: fadeAnim, transform: [{ translateY: slideAnim }] },
            ]}
        >
            <View style={styles.profileCardHeader}>
                <BotanicalIcon name="map-pin" size={16} color={Colors.warmTan} />
                <Text style={styles.profileCardTitle}>Site Profile</Text>
                <Text style={styles.profileCardSubtitle} numberOfLines={1}>{profile.address ?? ''}</Text>
            </View>

            {rows.map((row, i) => (
                <View key={row.label} style={[styles.profileRow, i < rows.length - 1 && styles.profileRowBorder]}>
                    <View style={styles.profileRowLeft}>
                        <BotanicalIcon name={row.icon} size={15} color={Colors.textSecondary} />
                        <Text style={styles.profileLabel}>{row.label}</Text>
                    </View>
                    <Text style={styles.profileValue}>{row.value}</Text>
                </View>
            ))}
        </Animated.View>
    );
};

function formatDate(dateStr) {
    if (!dateStr) return '--';
    const d = new Date(`${dateStr}T00:00:00`);
    return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

export default function LocationScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const [address, setAddress] = useState('');
    const [farmProfile, setFarmProfile] = useState(null);
    const [loading, setLoading] = useState(false);
    const [geoLoading, setGeoLoading] = useState(false);
    const [error, setError] = useState(null);
    const [inputFocused, setInputFocused] = useState(false);
    const fadeAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

    useEffect(() => {
        animateTiming(fadeAnim, { toValue: 1, duration: DURATION.screen }, reducedMotion);
    }, [reducedMotion, fadeAnim]);

    const handleAnalyze = async () => {
        if (address.trim().length < 3) return;
        setLoading(true);
        setError(null);
        setFarmProfile(null);
        try {
            const raw = await fetchFarmProfile(address.trim());
            setFarmProfile({
                address: raw.address ?? address,
                frostFreeDays: raw.frost_free_days,
                lastFrostDate: raw.last_frost_date,
                firstFrostDate: raw.first_frost_date,
                usdaZone: raw.usda_zone,
                soilType: raw.soil_type,
                elevationFt: raw.elevation_ft,
                sunExposure: raw.sun_exposure,
                lat: raw.lat,
                lon: raw.lon,
                _raw: raw,
            });
        } catch (err) {
            setError('Unable to retrieve climate data. Check your connection and try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleUseCurrentLocation = () => {
        if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.geolocation) {
            setError('Location services are not available in this browser. Enter an address or zip code instead.');
            return;
        }
        setGeoLoading(true);
        setError(null);
        setFarmProfile(null);
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const { latitude, longitude } = position.coords;
                try {
                    const raw = await fetchFarmProfileByCoords(latitude, longitude);
                    const displayAddr = raw.address ?? `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
                    setAddress(displayAddr);
                    setFarmProfile({
                        address: displayAddr,
                        frostFreeDays: raw.frost_free_days,
                        lastFrostDate: raw.last_frost_date,
                        firstFrostDate: raw.first_frost_date,
                        usdaZone: raw.usda_zone,
                        soilType: raw.soil_type,
                        elevationFt: raw.elevation_ft,
                        sunExposure: raw.sun_exposure,
                        lat: raw.lat ?? latitude,
                        lon: raw.lon ?? longitude,
                        _raw: raw,
                    });
                } catch {
                    setError('Unable to retrieve climate data for your current location. Enter an address or zip code instead.');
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
                    setError('Could not determine your current location. Enter your address or zip code above.');
                }
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
        );
    };

    const handleContinue = async () => {
        saveFarmProfile(farmProfile._raw);
        saveSharedLocation(farmProfile._raw);

        const cityName = farmProfile.address?.split(',')[0]?.trim() ?? 'My Farm';
        const planName = `${cityName} Farm Plan`;

        // Mint ONE canonical plan ID shared across local persistence, DB, and navigation
        const canonicalPlanId = `plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        createLocalPlan(planName, farmProfile._raw, canonicalPlanId);
        savePlanId(canonicalPlanId);

        try {
            await createDbFarmPlan({
                id: canonicalPlanId,
                name: planName,
                address: farmProfile.address,
                lat: farmProfile.lat,
                lon: farmProfile.lon,
                frost_free_days: farmProfile.frostFreeDays,
                last_frost_date: farmProfile.lastFrostDate,
                first_frost_date: farmProfile.firstFrostDate,
                usda_zone: farmProfile.usdaZone,
                soil_type: farmProfile.soilType,
                elevation_ft: farmProfile.elevationFt,
                sun_exposure: farmProfile.sunExposure,
                num_beds: 8,
            });
            navigation.navigate('FarmDesigner', { farmProfile: farmProfile._raw, planId: canonicalPlanId, planName });
        } catch (err) {
            navigation.navigate('FarmDesigner', { farmProfile: farmProfile._raw, planId: canonicalPlanId, planName });
        }
    };

    return (
        <View style={styles.rootContainer}>
            <ScrollView
                contentContainerStyle={[
                    styles.scrollContent,
                    {
                        paddingTop: Math.max(24, insets.top + 16),
                        paddingBottom: Math.max(40, insets.bottom + 24),
                    },
                ]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                style={styles.scrollView}
                bounces
            >
                <Animated.View style={[styles.content, { opacity: fadeAnim }]}>
                    <TouchableOpacity
                        style={styles.backBtn}
                        onPress={() => navigation.goBack()}
                        accessibilityRole="button"
                        accessibilityLabel="Go back"
                    >
                        <BotanicalIcon name="chevron-left" size={20} color={Colors.primaryGreen} />
                        <Text style={styles.backText}>Back</Text>
                    </TouchableOpacity>

                    <SurfaceCard variant="surface" padded={false} style={styles.card}>
                        <View style={styles.imageFrame}>
                            <ImageBackground
                                source={require('../../assets/market-farm-hero.png')}
                                style={styles.heroImage}
                                resizeMode="cover"
                                imageStyle={{ borderRadius: Radius.md - 3 }}
                            >
                                <LinearGradient
                                    colors={['transparent', 'rgba(26,46,15,0.48)']}
                                    style={StyleSheet.absoluteFillObject}
                                />
                            </ImageBackground>
                        </View>

                        <View style={styles.headingBlock}>
                            <Text style={styles.stepLabel}>SITE SETUP</Text>
                            <Text style={styles.heading}>Where is your farm?</Text>
                            <Text style={styles.subheading}>
                                We'll pull your local climate data to build an accurate growing calendar.
                            </Text>
                        </View>

                        <View style={[styles.inputWrapper, inputFocused && styles.inputWrapperFocused]}>
                            <BotanicalIcon name="map-pin" size={18} color={inputFocused ? Colors.primaryGreen : Colors.textSecondary} />
                            <TextInput
                                style={styles.input}
                                placeholder="Enter farm address or zip code"
                                placeholderTextColor={Colors.textSecondary}
                                value={address}
                                onChangeText={(t) => { setAddress(t); setFarmProfile(null); setError(null); }}
                                onFocus={() => setInputFocused(true)}
                                onBlur={() => setInputFocused(false)}
                                onSubmitEditing={handleAnalyze}
                                returnKeyType="search"
                                autoCapitalize="words"
                            />
                        </View>

                        <View style={styles.geoRow}>
                            <TouchableOpacity
                                style={[styles.geoBtn, (loading || geoLoading) && styles.geoBtnDisabled]}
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
                                <Text style={styles.geoBtnText}>
                                    {geoLoading ? 'Finding your location…' : 'Use My Current Location'}
                                </Text>
                            </TouchableOpacity>
                        </View>

                        {address.trim().length >= 3 && !farmProfile && !loading && !geoLoading && (
                            <View style={styles.actionRow}>
                                <ActionButton
                                    label="Analyze Location"
                                    variant="primary"
                                    iconRight="arrow-right"
                                    onPress={handleAnalyze}
                                    fullWidth
                                />
                            </View>
                        )}

                        {loading && (
                            <View style={styles.loadingRow}>
                                <ActivityIndicator color={Colors.primaryGreen} size="small" />
                                <Text style={styles.loadingText}>Fetching climate data…</Text>
                            </View>
                        )}

                        {error && (
                            <View style={styles.errorCard}>
                                <BotanicalIcon name="alert-circle" size={16} color={Colors.dangerText} />
                                <Text style={styles.errorText}>{error}</Text>
                            </View>
                        )}

                        {farmProfile && <SiteProfileCard profile={farmProfile} visible={!!farmProfile} />}

                        {farmProfile && (
                            <View style={styles.actionRow}>
                                <ActionButton
                                    label="Continue to Farm Designer"
                                    variant="accent"
                                    iconRight="arrow-right"
                                    onPress={handleContinue}
                                    fullWidth
                                />
                            </View>
                        )}
                    </SurfaceCard>
                </Animated.View>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    rootContainer: {
        flex: 1,
        width: '100%',
        backgroundColor: Colors.canvas,
        ...Platform.select({ web: { height: '100dvh' } }),
    },
    scrollView: {
        flex: 1,
        ...Platform.select({ web: { overflowY: 'auto', maxHeight: '100dvh' } }),
    },
    scrollContent: {
        flexGrow: 1,
        alignItems: 'center',
        paddingHorizontal: Spacing.md,
    },
    content: {
        width: '100%',
        maxWidth: 560,
        gap: Spacing.md,
    },
    backBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 4,
        minHeight: 40,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: Radius.full,
        backgroundColor: Colors.surface,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    backText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 14,
        color: Colors.primaryGreen,
    },

    card: {
        overflow: 'hidden',
        gap: Spacing.md,
        paddingBottom: Spacing.lg,
        ...Elevation.lifted,
    },
    imageFrame: {
        margin: 14,
        marginBottom: 0,
        borderRadius: Radius.md,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        overflow: 'hidden',
    },
    heroImage: {
        width: '100%',
        height: 196,
    },
    headingBlock: {
        gap: 6,
        paddingHorizontal: Spacing.lg,
    },
    stepLabel: {
        ...TypeScale.eyebrow,
        color: Colors.accentText,
    },
    heading: {
        ...TypeScale.pageTitle,
        color: Colors.primaryGreen,
    },
    subheading: {
        ...TypeScale.body,
        color: Colors.textSecondary,
    },

    inputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        paddingHorizontal: Spacing.md,
        gap: Spacing.sm,
        marginHorizontal: Spacing.lg,
    },
    inputWrapperFocused: {
        borderColor: Colors.primaryGreen,
        backgroundColor: '#FFFFFF',
    },
    input: {
        flex: 1,
        fontFamily: FontFamily.sansRegular,
        fontSize: 16,
        color: Colors.textPrimary,
        paddingVertical: 13,
    },
    geoRow: {
        paddingHorizontal: Spacing.lg,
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
        backgroundColor: Colors.inset,
    },
    geoBtnDisabled: {
        opacity: 0.7,
    },
    geoBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 14,
        color: Colors.primaryGreen,
    },
    actionRow: {
        paddingHorizontal: Spacing.lg,
    },

    profileCard: {
        backgroundColor: Colors.inset,
        borderRadius: Radius.md,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        marginHorizontal: Spacing.lg,
    },
    profileCardHeader: {
        backgroundColor: Colors.primaryGreen,
        paddingVertical: 12,
        paddingHorizontal: Spacing.md,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
    },
    profileCardTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 14,
        color: Colors.cream,
        letterSpacing: 0.4,
    },
    profileCardSubtitle: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: Colors.warmTan,
        marginLeft: 'auto',
        flexShrink: 1,
    },
    profileRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 11,
        paddingHorizontal: Spacing.md,
    },
    profileRowBorder: {
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    profileRowLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
    },
    profileLabel: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 13.5,
        color: Colors.textSecondary,
    },
    profileValue: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13.5,
        color: Colors.primaryGreen,
        fontVariant: ['tabular-nums'],
    },

    loadingRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        paddingVertical: Spacing.xs,
        marginHorizontal: Spacing.lg,
    },
    loadingText: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 13.5,
        color: Colors.primaryGreen,
    },
    errorCard: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        backgroundColor: Colors.dangerBg,
        borderRadius: Radius.sm,
        padding: Spacing.md,
        borderWidth: 1,
        borderColor: Colors.dangerText,
        marginHorizontal: Spacing.lg,
    },
    errorText: {
        flex: 1,
        fontFamily: FontFamily.sansMedium,
        fontSize: 13,
        color: Colors.dangerText,
        lineHeight: 18,
    },
});
