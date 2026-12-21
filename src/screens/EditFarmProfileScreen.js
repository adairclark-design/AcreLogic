import { photos, PhotoStrip } from '../components/ui/FieldPhoto';
import React, { useState, useRef } from 'react';
import { View, Text, StyleSheet, TextInput, Platform, Animated, KeyboardAvoidingView, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as Colors, PlanType as TypeScale, DURATION, animateTiming, useReducedMotion } from '../theme';
import { BotanicalIcon, ActionButton } from '../components/ui';
import { EntryPage, Link, e } from '../components/ui/Entry';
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
                ref={inputRef} accessibilityLabel={label}
                style={[e.field, tabular && f.tabular, focused && f.inputFocused]}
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
    const [missingName, setMissingName] = useState(false);
    const [saved, setSaved] = useState(false);

    // Refs for keyboard "next" chaining
    const ownerRef    = useRef(null);
    const empRef      = useRef(null);
    const zipRef      = useRef(null);
    const locationRef = useRef(null);

    // ── Save handler ───────────────────────────────────────────────────────────
    function handleSave() {
        if (saved) return;
        const trimmed = farmName.trim();
        if (!trimmed) {
            setMissingName(true);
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
            const activePlanId = route?.params?.planId ?? loadSavedPlan()?.planId ?? null;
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


    const compact = useWindowDimensions().width < 640;
    return <KeyboardAvoidingView style={f.page} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}>
        <EntryPage insets={insets} navigation={navigation} maxWidth={640}
            action={<Link label="Cancel" onPress={() => navigation.goBack()} />}>
            <View style={e.sections}>
                <View style={e.row}>
                    <Text accessibilityRole="header" style={[e.title, e.flex]}>Edit farm profile</Text>
                    <Animated.View style={{ transform: [{ scale: saveAnim }] }}>
                        <ActionButton variant="plan" label={saved ? 'Saved' : 'Save'} onPress={handleSave} />
                    </Animated.View>
                </View>
                <PhotoStrip source={photos.farm} />
                <View style={e.sheet}>
                    <FormField
                        label="Farm Name"
                        icon="tag"
                        value={farmName}
                        onChangeText={text => { setFarmName(text); setMissingName(false); }}
                        placeholder="e.g. Sunrise Valley Farm"
                        returnKeyType="next"
                        onSubmitEditing={() => ownerRef.current?.focus()}
                    />
                    {missingName && <Text style={f.error} accessibilityRole="alert">Enter a farm name before saving.</Text>}
                    <View style={compact ? e.stack : e.columns}>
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
                    </View>
                </View>
                <View style={e.sheet}>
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
                    <Text style={e.caption}>Editing the location label leaves your original climate data unchanged.</Text>
                    {[
                        ['Last spring frost', initial.lastFrostDate],
                        ['First fall frost', initial.firstFrostDate],
                        ['Frost-free days', initial.frostFreeDays],
                    ].map(([label, value]) => value != null && value !== '' && <View key={label} style={e.row}>
                        <Text style={[e.body, e.flex]}>{label}</Text>
                        <Text style={e.label}>{value}</Text>
                    </View>)}
                </View>
                <ActionButton variant="plan" fullWidth icon={saved ? 'check-circle' : 'save'}
                    label={saved ? 'Profile saved' : 'Save changes'} onPress={handleSave} />
            </View>
        </EntryPage>
    </KeyboardAvoidingView>;
}

const f = StyleSheet.create({
    page: { flex: 1, backgroundColor: Colors.canvas },
    fieldWrap: { gap: 8, flexGrow: 1, flexShrink: 1, minWidth: 0 },
    labelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    label: { ...TypeScale.action, color: Colors.textPrimary },
    error: { ...TypeScale.body, color: Colors.dangerText },
    tabular: { fontVariant: ['tabular-nums'] },
    inputFocused: { borderColor: Colors.focus },
});
