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
 *   • Location / Address  (text label only — no climate API calls)
 *
 * Navigation entry point:
 *   DashboardScreen → ⚙️ Settings button → 'EditFarmProfile'
 */
import React, { useState, useRef } from 'react';
import {
    View, Text, StyleSheet, ScrollView, TextInput,
    TouchableOpacity, Platform, Animated, KeyboardAvoidingView,
    Alert,
} from 'react-native';
import { Colors, Typography, Spacing, Radius, Shadows } from '../theme';
import { loadSavedPlan, saveFarmProfile, loadFarmPlans, saveFarmPlan } from '../services/persistence';

// ─── Reusable field component ──────────────────────────────────────────────────
function FormField({ label, icon, value, onChangeText, placeholder, keyboardType = 'default', returnKeyType = 'next', onSubmitEditing, inputRef, autoCapitalize = 'words' }) {
    const [focused, setFocused] = useState(false);
    return (
        <View style={f.fieldWrap}>
            <Text style={f.label}>
                <Text style={f.labelIcon}>{icon}  </Text>
                {label}
            </Text>
            <TextInput
                ref={inputRef}
                style={[f.input, focused && f.inputFocused]}
                value={value}
                onChangeText={onChangeText}
                placeholder={placeholder}
                placeholderTextColor="rgba(45,79,30,0.35)"
                keyboardType={keyboardType}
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
    label: {
        fontSize: 11,
        fontWeight: '800',
        color: Colors.primaryGreen,
        letterSpacing: 0.8,
        textTransform: 'uppercase',
        marginBottom: 6,
    },
    labelIcon: { fontSize: 13 },
    input: {
        backgroundColor: '#FAFAF7',
        borderWidth: 1.5,
        borderColor: 'rgba(45,79,30,0.18)',
        borderRadius: Radius.sm,
        paddingVertical: 13,
        paddingHorizontal: 14,
        fontSize: 15,
        fontWeight: '600',
        color: Colors.darkText,
        ...Shadows.card,
    },
    inputFocused: {
        borderColor: Colors.primaryGreen,
        backgroundColor: '#FFF',
    },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function EditFarmProfileScreen({ navigation, route }) {
    // Seed initial state from route params first, then fall back to persistence
    const initial = (() => {
        if (route?.params?.farmProfile) return route.params.farmProfile;
        const saved = loadSavedPlan();
        return saved?.farmProfile ?? {};
    })();

    const [farmName,     setFarmName]     = useState(initial.farmName     ?? '');
    const [ownerName,    setOwnerName]    = useState(initial.ownerName    ?? '');
    const [employees,    setEmployees]    = useState(
        initial.employees != null ? String(initial.employees) : ''
    );
    const [location,     setLocation]    = useState(
        initial.address ?? initial.location ?? ''
    );
    const [zip, setZip] = useState(
        initial.zip ?? initial.zipCode ?? ''
    );
    const [saveAnim]  = useState(new Animated.Value(1));
    const [saved,     setSaved]           = useState(false);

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
            ownerName: ownerName.trim()  || initial.ownerName  || '',
            employees: employees.trim() !== '' ? parseInt(employees, 10) || 0 : (initial.employees ?? 0),
            address:   location.trim()   || initial.address   || '',
            location:  location.trim()   || initial.location  || '',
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

        // Pulse animation
        setSaved(true);
        Animated.sequence([
            Animated.timing(saveAnim, { toValue: 0.92, duration: 80, useNativeDriver: true }),
            Animated.timing(saveAnim, { toValue: 1,    duration: 180, useNativeDriver: true }),
        ]).start(() => {
            // Short delay so the user sees the "Saved ✓" state, then go back
            setTimeout(() => {
                navigation.goBack();
            }, 600);
        });
    }

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <KeyboardAvoidingView
            style={s.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
            <View style={s.container}>

                {/* ── Header ─────────────────────────────────────────────── */}
                <View style={s.header}>
                    <TouchableOpacity style={s.backBtn} onPress={() => navigation.goBack()}>
                        <Text style={s.backArrow}>‹</Text>
                    </TouchableOpacity>
                    <View style={s.headerText}>
                        <Text style={s.headerSub}>FARM SETTINGS</Text>
                        <Text style={s.headerTitle}>Edit Farm Profile</Text>
                    </View>
                    {/* Save button in header (secondary) */}
                    <TouchableOpacity style={s.headerSaveBtn} onPress={handleSave}>
                        <Text style={s.headerSaveBtnText}>{saved ? 'Saved ✓' : 'Save'}</Text>
                    </TouchableOpacity>
                </View>

                {/* ── Form ───────────────────────────────────────────────── */}
                <ScrollView
                    style={[
                        s.scroll,
                        Platform.OS === 'web' && { overflowY: 'scroll' },
                    ]}
                    contentContainerStyle={s.scrollContent}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    {/* Info banner */}
                    <View style={s.infoBanner}>
                        <Text style={s.infoBannerIcon}>ℹ️</Text>
                        <Text style={s.infoBannerText}>
                            Changes here update your farm identity only. Frost dates and climate
                            data are not recalculated when you edit the location label.
                        </Text>
                    </View>

                    {/* Card wrapper */}
                    <View style={s.card}>
                        <Text style={s.cardTitle}>🏡  Farm Identity</Text>

                        <FormField
                            label="Farm Name"
                            icon="🌾"
                            value={farmName}
                            onChangeText={setFarmName}
                            placeholder="e.g. Sunrise Valley Farm"
                            returnKeyType="next"
                            onSubmitEditing={() => ownerRef.current?.focus()}
                        />

                        <FormField
                            inputRef={ownerRef}
                            label="Owner / Operator Name"
                            icon="👤"
                            value={ownerName}
                            onChangeText={setOwnerName}
                            placeholder="e.g. Jane Smith"
                            returnKeyType="next"
                            onSubmitEditing={() => empRef.current?.focus()}
                        />

                        <FormField
                            inputRef={empRef}
                            label="Employee Count"
                            icon="👥"
                            value={employees}
                            onChangeText={setEmployees}
                            placeholder="e.g. 3"
                            keyboardType="number-pad"
                            returnKeyType="next"
                            onSubmitEditing={() => zipRef.current?.focus()}
                            autoCapitalize="none"
                        />

                        <FormField
                            inputRef={zipRef}
                            label="Farm Zip Code"
                            icon="📮"
                            value={zip}
                            onChangeText={setZip}
                            placeholder="e.g. 97401"
                            keyboardType="number-pad"
                            returnKeyType="next"
                            onSubmitEditing={() => locationRef.current?.focus()}
                            autoCapitalize="none"
                        />

                        <FormField
                            inputRef={locationRef}
                            label="Location / Address"
                            icon="📍"
                            value={location}
                            onChangeText={setLocation}
                            placeholder="e.g. 123 County Road, Willow Creek, CA"
                            returnKeyType="done"
                            onSubmitEditing={handleSave}
                            autoCapitalize="words"
                        />
                    </View>

                    {/* Current climate note — shown only when frost data exists */}
                    {(initial.lastFrostDate || initial.firstFrostDate) && (
                        <View style={s.frostCard}>
                            <Text style={s.frostCardTitle}>❄️  Climate Data (Read-Only)</Text>
                            <Text style={s.frostHint}>
                                These values were pulled from weather APIs during setup. Editing the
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
                                <View style={s.frostRow}>
                                    <Text style={s.frostKey}>Frost-Free Days</Text>
                                    <Text style={s.frostVal}>{initial.frostFreeDays} days</Text>
                                </View>
                            )}
                        </View>
                    )}

                    {/* Primary CTA */}
                    <Animated.View style={{ transform: [{ scale: saveAnim }] }}>
                        <TouchableOpacity
                            style={[s.saveBtn, saved && s.saveBtnDone]}
                            onPress={handleSave}
                            activeOpacity={0.85}
                        >
                            <Text style={s.saveBtnText}>
                                {saved ? '✓  Profile Saved!' : '💾  Save Changes'}
                            </Text>
                        </TouchableOpacity>
                    </Animated.View>

                    <View style={{ height: 48 }} />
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
        backgroundColor: '#F5F2EA',
        ...(Platform.OS === 'web' ? { maxHeight: '100dvh', overflow: 'hidden' } : {}),
    },

    // ── Header
    header: {
        backgroundColor: Colors.primaryGreen,
        flexDirection: 'row',
        alignItems: 'center',
        paddingTop: Platform.OS === 'ios' ? 54 : 16,
        paddingBottom: 14,
        paddingHorizontal: Spacing.md,
        gap: Spacing.sm,
    },
    backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
    backArrow: { fontSize: 28, color: '#FFF8F0', lineHeight: 32 },
    headerText: { flex: 1 },
    headerSub: {
        fontSize: 9,
        fontWeight: '800',
        color: 'rgba(255,248,240,0.55)',
        letterSpacing: 1.5,
    },
    headerTitle: {
        fontSize: 18,
        fontWeight: '800',
        color: '#FFF8F0',
        marginTop: 1,
    },
    headerSaveBtn: {
        backgroundColor: 'rgba(255,248,240,0.18)',
        borderRadius: Radius.full,
        paddingVertical: 7,
        paddingHorizontal: 14,
        borderWidth: 1,
        borderColor: 'rgba(255,248,240,0.3)',
    },
    headerSaveBtnText: {
        fontSize: 12,
        fontWeight: '800',
        color: '#FFF8F0',
    },

    // ── Scroll
    scroll: { flex: 1 },
    scrollContent: {
        padding: Spacing.md,
        paddingTop: Spacing.lg,
    },

    // ── Info banner
    infoBanner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: 'rgba(181,126,220,0.10)',
        borderRadius: Radius.sm,
        padding: 12,
        gap: 10,
        marginBottom: Spacing.md,
        borderWidth: 1,
        borderColor: 'rgba(181,126,220,0.25)',
    },
    infoBannerIcon: { fontSize: 16, marginTop: 1 },
    infoBannerText: {
        flex: 1,
        fontSize: 12,
        color: Colors.mutedText,
        lineHeight: 17,
    },

    // ── Card
    card: {
        backgroundColor: '#FDFCF8',
        borderRadius: Radius.md,
        padding: Spacing.md,
        marginBottom: Spacing.md,
        borderWidth: 1,
        borderColor: 'rgba(45,79,30,0.10)',
        ...Shadows.card,
    },
    cardTitle: {
        fontSize: 13,
        fontWeight: '800',
        color: Colors.primaryGreen,
        marginBottom: Spacing.md,
        letterSpacing: 0.3,
    },

    // ── Frost read-only card
    frostCard: {
        backgroundColor: '#EEF4FF',
        borderRadius: Radius.md,
        padding: Spacing.md,
        marginBottom: Spacing.md,
        borderWidth: 1,
        borderColor: 'rgba(100,130,200,0.22)',
    },
    frostCardTitle: {
        fontSize: 12,
        fontWeight: '800',
        color: '#3F5FAA',
        marginBottom: 6,
        letterSpacing: 0.3,
    },
    frostHint: {
        fontSize: 11,
        color: '#7080A8',
        lineHeight: 16,
        marginBottom: 10,
    },
    frostRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 5,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(100,130,200,0.12)',
    },
    frostKey: { fontSize: 12, color: '#5060A0', fontWeight: '600' },
    frostVal: { fontSize: 12, fontWeight: '800', color: '#3F5FAA' },

    // ── Save CTA
    saveBtn: {
        backgroundColor: Colors.primaryGreen,
        borderRadius: Radius.full,
        paddingVertical: 16,
        alignItems: 'center',
        marginTop: Spacing.sm,
        ...Shadows.button,
    },
    saveBtnDone: {
        backgroundColor: '#388E3C',
    },
    saveBtnText: {
        fontSize: 15,
        fontWeight: '800',
        color: '#FFF8F0',
        letterSpacing: 0.5,
    },
});
