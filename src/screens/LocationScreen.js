import { photos, PhotoStrip } from '../components/ui/FieldPhoto';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated, TextInput, ActivityIndicator, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as Colors, PlanType as TypeScale, animateTiming, DURATION, useReducedMotion } from '../theme';
import { EntryPage, ClimateNotice, Link, e } from '../components/ui/Entry';
import { fetchFarmProfile, fetchFarmProfileByCoords } from '../services/climateService';
import { createFarmPlan as createDbFarmPlan } from '../services/database';
import { saveFarmProfile, saveSharedLocation, savePlanId, createFarmPlan as createLocalPlan } from '../services/persistence';
import { ActionButton, BotanicalIcon } from '../components/ui';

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
                <BotanicalIcon name="map-pin" size={16} color={Colors.primaryGreen} />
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

    const busy = loading || geoLoading;
    return (
        <EntryPage navigation={navigation} insets={insets} maxWidth={560}>
            <Animated.View style={[e.stack, { opacity: fadeAnim }]}>
                <View style={e.copy}>
                    <Text style={styles.title} accessibilityRole="header">Where is your farm?</Text>
                    <Text style={e.body}>Your local frost dates determine when to start seeds and plant outside.</Text>
                </View>
                <PhotoStrip source={photos.rows} />
                <View style={e.sheet}>
                    <Text style={e.label}>Farm address or ZIP code</Text>
                    <TextInput accessibilityLabel="Farm address or ZIP code" style={[e.field, inputFocused && styles.focus]}
                        placeholder="Enter farm address or ZIP code" placeholderTextColor={Colors.textMuted}
                        value={address} editable={!busy}
                        onChangeText={t => { setAddress(t); setFarmProfile(null); setError(null); }}
                        onFocus={() => setInputFocused(true)} onBlur={() => setInputFocused(false)}
                        onSubmitEditing={handleAnalyze} returnKeyType="search" autoCapitalize="words" />
                    {busy ? <View style={e.row}>
                        <ActivityIndicator color={Colors.primaryGreen} />
                        <Text style={e.body} accessibilityLiveRegion="polite">{geoLoading ? 'Finding your location…' : 'Looking up climate data…'}</Text>
                    </View> : <>
                        {!farmProfile && address.trim().length >= 3 &&
                            <ActionButton label="Analyze Location" variant="plan" iconRight="arrow-right" onPress={handleAnalyze} fullWidth />}
                        <Link icon="crosshair" style={styles.locate} label="Use my current location" onPress={handleUseCurrentLocation} />
                    </>}
                    {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
                </View>
                {farmProfile && !busy && <>
                    <ClimateNotice profile={farmProfile._raw} />
                    <SiteProfileCard profile={farmProfile} visible />
                    <ActionButton label="Continue to Farm Designer" variant="plan" iconRight="arrow-right" onPress={handleContinue} fullWidth />
                </>}
            </Animated.View>
        </EntryPage>
    );
}

const styles = StyleSheet.create({
    title: { ...TypeScale.metric, color: Colors.textPrimary },
    focus: { borderColor: Colors.focus },
    locate: { minHeight: 48, backgroundColor: Colors.inset },
    error: { ...TypeScale.body, color: Colors.dangerText },
    profileCard: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.borderDecorative, borderRadius: 12, padding: 16 },
    profileCardHeader: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingBottom: 8 },
    profileCardTitle: { ...TypeScale.section, color: Colors.textPrimary },
    profileCardSubtitle: { ...TypeScale.caption, color: Colors.textSecondary, flex: 1 },
    profileRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, minHeight: 36, alignItems: 'center' },
    profileRowBorder: { borderBottomWidth: 1, borderColor: Colors.borderDecorative },
    profileRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    profileLabel: { ...TypeScale.body, color: Colors.textSecondary },
    profileValue: { ...TypeScale.value, color: Colors.textPrimary, textAlign: 'right', flexShrink: 1 },
});
