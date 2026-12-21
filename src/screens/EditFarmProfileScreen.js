/**
 * EditFarmProfileScreen.js
 * ════════════════════════
 * Lets the farmer update their core identity fields without starting
 * a new project. Changes are written directly to localStorage via
 * saveFarmProfile() and surfaced immediately on return to Dashboard.
 *
 * Fields:
 *   • Farm Name
 *   • Owner / Operator Name
 *   • Employee Count
 *   • Farm Zip Code
 *   • Location / Address  (text label only — no climate API calls)
 */
import React, { useState, useRef } from 'react';
import {
    View, Text, StyleSheet, ScrollView, TextInput,
    TouchableOpacity, Platform, Animated, KeyboardAvoidingView,
    Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation, Layout,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { BotanicalIcon, ActionButton, SurfaceCard } from '../components/ui';
import { loadSavedPlan, saveFarmProfile, loadFarmPlans, saveFarmPlan } from '../services/persistence';

// ─── Reusable field component ──────────────────────────────────────────────────
function FormField({
    label,
    icon,
    value,
    onChangeText,
    placeholder,
    keyboardType = 'default',
    inputMode = 'text',
    returnKeyType = 'next',
    onSubmitEditing,
    inputRef,
    autoCapitalize = 'words',
    tabular = false,
}) {
    const [focused, setFocused] = useState(false);
    return (
        <View style={f.fieldWrap}>
            <View style={f.labelRow}>
                <BotanicalIcon name={icon} size={13} color={Colors.textSecondary} />
                <Text style={f.label}>{label}</Text>
            </View>
            <TextInput
                ref={inputRef}
                style={[f.input, tabular && f.tabular, focused && f.inputFocused]}
                value={value}
                onChangeText={onChangeText}
                placeholder={placeholder}
                placeholderTextColor={Colors.textSecondary}
                keyboardType={keyboardType}
                inputMode={inputMode}
                returnKeyType={returnKeyType}
                onSubmitEditing={onSubmitEditing}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                autoCapitalize={autoCapitalize}
                autoCorrect={false}
            />
        </View>
    );
}

const f = StyleSheet.create({
    fieldWrap: { marginBottom: Spacing.md },
    labelRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginBottom: 6,
    },
    label: {
        ...TypeScale.eyebrow,
        color: Colors.textSecondary,
        letterSpacing: 1,
    },
    input: {
        backgroundColor: Colors.canvas,
        borderWidth: 1.5,
        borderColor: Colors.borderControl,
        borderRadius: Radius.sm,
        paddingVertical: 12,
        paddingHorizontal: 14,
        fontFamily: FontFamily.sansMedium,
        fontSize: 16,
        color: Colors.textPrimary,
    },
    tabular: {
        fontVariant: ['tabular-nums'],
    },
    inputFocused: {
        borderColor: Colors.focusRing,
        backgroundColor: Colors.surface,
    },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function EditFarmProfileScreen({ navigation, route }) {
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();

    // Seed initial state from route params first, then fall back to persistence
    const initial = (() => {
        if (route?.params?.farmProfile) return route.params.farmProfile;
        const saved = loadSavedPlan();
        return saved?.farmProfile ?? {};
    })();

    const [farmName,  setFarmName]  = useState(initial.farmName  ?? '');
    const [ownerName, setOwnerName] = useState(initial.ownerName ?? '');
    const [employees, setEmployees] = useState(
        initial.employees != null ? String(initial.employees) : ''
    );
    const [location, setLocation] = useState(
        initial.address ?? initial.location ?? ''
    );
    const [zip, setZip] = useState(
        initial.zip ?? initial.zipCode ?? ''
    );
    const saveAnim = useRef(new Animated.Value(1)).current;
    const [saved, setSaved] = useState(false);

    // Refs for keyboard "next" chaining
    const ownerRef    = useRef(null);
    const empRef      = useRef(null);
    const zipRef      = useRef(null);
    const locationRef = useRef(null);

    // ── Save handler ───────────────────────────────────────────────────────────
    function handleSave() {
        const trimmed = farmName.trim();
        if (!trimmed) {
            Alert.alert('Farm Name Required', 'Please enter a name for your farm before saving.');
            return;
        }

        // Merge edits into the existing profile so climate/frost data is preserved
        const updatedProfile = {
            ...initial,
            farmName:  trimmed,
            ownerName: ownerName.trim() || initial.ownerName || '',
            employees: employees.trim() !== '' ? parseInt(employees, 10) || 0 : (initial.employees ?? 0),
            address:   location.trim()  || initial.address   || '',
            location:  location.trim()  || initial.location  || '',
            zip:       zip.trim().replace(/\D/g, '').slice(0, 5) || initial.zip || initial.zipCode || '',
        };

        saveFarmProfile(updatedProfile);

        // Keep matching named farm plan record in sync so FarmPlanList/Satellite stay consistent
        try {
            const activePlanId = loadSavedPlan()?.planId ?? null;
            if (activePlanId) {
                const plans = loadFarmPlans();
                const match = plans.find(p => p.id === activePlanId);
                if (match) {
                    saveFarmPlan({
                        ...match,
                        name: trimmed,
                        farmProfile: updatedProfile,
                    });
                }
            }
        } catch (e) {
            console.warn('[EditFarmProfile] Failed to sync farm plan record:', e);
        }

        setSaved(true);
        if (reducedMotion) {
            setTimeout(() => navigation.goBack(), 400);
            return;
        }
        animateTiming(saveAnim, { toValue: 0.96, duration: DURATION.press }, reducedMotion, () => {
            animateTiming(saveAnim, { toValue: 1, duration: DURATION.select }, reducedMotion, () => {
                setTimeout(() => {
                    navigation.goBack();
                }, 450);
            });
        });
    }

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <KeyboardAvoidingView
            style={s.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
        >
            <View style={s.container}>
                {/* ── Header ─────────────────────────────────────────────── */}
                <View style={[s.header, { paddingTop: Math.max(insets.top, 14) + Spacing.sm }]}>
                    <TouchableOpacity
                        style={s.backBtn}
                        onPress={() => navigation.goBack()}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel="Go back"
                    >
                        <BotanicalIcon name="chevron-left" size={22} color={Colors.cream} />
                    </TouchableOpacity>
                    <View style={s.headerText}>
                        <Text style={s.headerSub}>FARM SETTINGS</Text>
                        <Text style={s.headerTitle}>Edit Farm Profile</Text>
                    </View>
                    <TouchableOpacity
                        style={[s.headerSaveBtn, saved && s.headerSaveBtnSaved]}
                        onPress={handleSave}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel={saved ? 'Saved' : 'Save farm profile'}
                    >
                        {saved ? <BotanicalIcon name="check" size={14} color={Colors.cream} /> : null}
                        <Text style={s.headerSaveBtnText}>{saved ? 'Saved' : 'Save'}</Text>
                    </TouchableOpacity>
                </View>

                {/* ── Form ───────────────────────────────────────────────── */}
                <ScrollView
                    style={[
                        s.scroll,
                        Platform.OS === 'web' && { overflowY: 'auto' },
                    ]}
                    contentContainerStyle={[
                        s.scrollContent,
                        { paddingBottom: Math.max(insets.bottom, Spacing.lg) + Spacing.xl },
                    ]}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <View style={s.inner}>
                        {/* Info banner */}
                        <View style={s.infoBanner}>
                            <BotanicalIcon name="info" size={16} color={Colors.primaryGreen} style={s.infoIcon} />
                            <Text style={s.infoBannerText}>
                                Changes here update your farm identity only. Frost dates and climate
                                data are not recalculated when you edit the location label.
                            </Text>
                        </View>

                        {/* Card wrapper */}
                        <SurfaceCard style={s.card}>
                            <View style={s.cardHeaderRow}>
                                <View style={s.cardIconWrap}>
                                    <BotanicalIcon name="home" size={17} color={Colors.primaryGreen} />
                                </View>
                                <Text style={s.cardTitle}>Farm Identity</Text>
                            </View>

                            <FormField
                                label="Farm Name"
                                icon="tag"
                                value={farmName}
                                onChangeText={setFarmName}
                                placeholder="e.g. Sunrise Valley Farm"
                                returnKeyType="next"
                                onSubmitEditing={() => ownerRef.current?.focus()}
                            />

                            <FormField
                                inputRef={ownerRef}
                                label="Owner / Operator Name"
                                icon="user"
                                value={ownerName}
                                onChangeText={setOwnerName}
                                placeholder="e.g. Jane Smith"
                                returnKeyType="next"
                                onSubmitEditing={() => empRef.current?.focus()}
                            />

                            <FormField
                                inputRef={empRef}
                                label="Employee Count"
                                icon="users"
                                value={employees}
                                onChangeText={setEmployees}
                                placeholder="e.g. 3"
                                keyboardType="number-pad"
                                inputMode="numeric"
                                returnKeyType="next"
                                onSubmitEditing={() => zipRef.current?.focus()}
                                autoCapitalize="none"
                                tabular
                            />

                            <FormField
                                inputRef={zipRef}
                                label="Farm Zip Code"
                                icon="hash"
                                value={zip}
                                onChangeText={setZip}
                                placeholder="e.g. 97401"
                                keyboardType="number-pad"
                                inputMode="numeric"
                                returnKeyType="next"
                                onSubmitEditing={() => locationRef.current?.focus()}
                                autoCapitalize="none"
                                tabular
                            />

                            <FormField
                                inputRef={locationRef}
                                label="Location / Address"
                                icon="map-pin"
                                value={location}
                                onChangeText={setLocation}
                                placeholder="e.g. 123 County Road, Willow Creek, CA"
                                returnKeyType="done"
                                onSubmitEditing={handleSave}
                                autoCapitalize="words"
                            />
                        </SurfaceCard>

                        {/* Current climate note — shown only when frost data exists */}
                        {(initial.lastFrostDate || initial.firstFrostDate) && (
                            <SurfaceCard variant="inset" style={s.frostCard}>
                                <View style={s.cardHeaderRow}>
                                    <BotanicalIcon name="cloud-snow" size={16} color={Colors.primaryGreen} />
                                    <Text style={s.frostCardTitle}>Climate Data (Read-Only)</Text>
                                </View>
                                <Text style={s.frostHint}>
                                    These values were pulled from weather data during setup. Editing the
                                    location label above does not change them.
                                </Text>
                                {initial.lastFrostDate && (
                                    <View style={s.frostRow}>
                                        <Text style={s.frostKey}>Last Spring Frost</Text>
                                        <Text style={s.frostVal}>{initial.lastFrostDate}</Text>
                                    </View>
                                )}
                                {initial.firstFrostDate && (
                                    <View style={s.frostRow}>
                                        <Text style={s.frostKey}>First Fall Frost</Text>
                                        <Text style={s.frostVal}>{initial.firstFrostDate}</Text>
                                    </View>
                                )}
                                {initial.frostFreeDays && (
                                    <View style={[s.frostRow, s.frostRowLast]}>
                                        <Text style={s.frostKey}>Frost-Free Days</Text>
                                        <Text style={s.frostVal}>{initial.frostFreeDays} days</Text>
                                    </View>
                                )}
                            </SurfaceCard>
                        )}

                        {/* Primary CTA */}
                        <Animated.View style={{ transform: [{ scale: saveAnim }] }}>
                            <ActionButton
                                label={saved ? 'Profile Saved' : 'Save Changes'}
                                icon={saved ? 'check-circle' : 'save'}
                                variant="primary"
                                onPress={handleSave}
                                fullWidth
                                style={saved ? s.saveBtnDone : undefined}
                            />
                        </Animated.View>
                    </View>
                </ScrollView>
            </View>
        </KeyboardAvoidingView>
    );
}

// ─── Styles ────────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
    flex: { flex: 1 },
    container: {
        flex: 1,
        backgroundColor: Colors.canvas,
        ...(Platform.OS === 'web' ? { maxHeight: '100dvh', overflow: 'hidden' } : {}),
    },

    // ── Header
    header: {
        backgroundColor: Colors.primaryGreen,
        flexDirection: 'row',
        alignItems: 'center',
        paddingBottom: Spacing.md,
        paddingHorizontal: Spacing.lg,
        gap: Spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: Colors.deepForest,
    },
    backBtn: {
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(245,245,220,0.12)',
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.22)',
    },
    headerText: { flex: 1 },
    headerSub: {
        ...TypeScale.eyebrow,
        color: Colors.warmTan,
        fontSize: 10,
    },
    headerTitle: {
        fontFamily: FontFamily.display,
        fontSize: 22,
        lineHeight: 28,
        color: Colors.cream,
        marginTop: 1,
    },
    headerSaveBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(245,245,220,0.14)',
        borderRadius: Radius.full,
        paddingVertical: 8,
        paddingHorizontal: 14,
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.28)',
    },
    headerSaveBtnSaved: {
        backgroundColor: Colors.successText,
        borderColor: Colors.successBg,
    },
    headerSaveBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.cream,
    },

    // ── Scroll
    scroll: { flex: 1 },
    scrollContent: {
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.lg,
    },
    inner: {
        width: '100%',
        maxWidth: Layout.narrowMaxWidth,
        alignSelf: 'center',
        gap: Spacing.md,
    },

    // ── Info banner
    infoBanner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: Colors.inset,
        borderRadius: Radius.md,
        padding: Spacing.md,
        gap: Spacing.sm,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    infoIcon: { marginTop: 2 },
    infoBannerText: {
        flex: 1,
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
        lineHeight: 19,
    },

    // ── Cards
    card: {
        padding: Spacing.lg,
        ...Elevation.card,
    },
    cardHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        marginBottom: Spacing.md,
    },
    cardIconWrap: {
        width: 34,
        height: 34,
        borderRadius: 17,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cardTitle: {
        ...TypeScale.sectionHeading,
        fontSize: 17,
        color: Colors.textPrimary,
    },

    // ── Frost read-only card
    frostCard: {
        padding: Spacing.lg,
    },
    frostCardTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 14,
        color: Colors.primaryGreen,
    },
    frostHint: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
        lineHeight: 18,
        marginBottom: Spacing.sm,
    },
    frostRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    frostRowLast: {
        borderBottomWidth: 0,
    },
    frostKey: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 13,
        color: Colors.textSecondary,
    },
    frostVal: {
        fontFamily: FontFamily.sansBold,
        fontSize: 13,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },

    saveBtnDone: {
        backgroundColor: Colors.successText,
        borderColor: Colors.successText,
    },
});
