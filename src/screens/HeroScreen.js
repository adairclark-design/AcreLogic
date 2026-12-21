import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as Colors, PlanType as TypeScale, useReducedMotion, useMotionValue, DURATION } from '../theme';
import { FieldPhoto, photos } from '../components/ui/FieldPhoto';
import { LinearGradient } from '../components/LinearGradient';
import { ActionButton, CropPhoto } from '../components/ui';
import { Brand, Link, e } from '../components/ui/Entry';
import { loadFarmPlans, loadSavedPlan, loadSharedLocation } from '../services/persistence';

function hasSavedFamilyDraft() {
    if (typeof localStorage === 'undefined') return false;
    try {
        if (localStorage.getItem('acrelogic_family_planner_planResult')) return true;
        if (localStorage.getItem('acrelogic_family_planner_gardenProfile')) return true;
        const selectedRaw = localStorage.getItem('acrelogic_family_planner_selectedIds');
        if (selectedRaw) {
            const parsed = JSON.parse(selectedRaw);
            if (Array.isArray(parsed) && parsed.length > 0) return true;
        }
        const familyRaw = localStorage.getItem('acrelogic_family_planner_familySize');
        if (familyRaw && parseInt(familyRaw, 10) > 2) return true;
    } catch {
        return false;
    }
    return false;
}

export default function HeroScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    const { width, height } = useWindowDimensions();
    const compact = width < 800;
    const reducedMotion = useReducedMotion();
    const scale = useMotionValue(1, DURATION.lens, 1.038, reducedMotion);
    const [resumeTarget, setResumeTarget] = useState(null);

    const refreshResumeTarget = useCallback(() => {
        const savedFarmPlans = loadFarmPlans();
        if (savedFarmPlans.length === 1) {
            const profile = savedFarmPlans[0].farmProfile ?? loadSavedPlan()?.farmProfile ?? loadSharedLocation();
            if (profile) {
                setResumeTarget({ type: 'dashboard', farmProfile: profile, planId: savedFarmPlans[0].id });
                return;
            }
            setResumeTarget({ type: 'planList' });
            return;
        }
        if (savedFarmPlans.length > 1) {
            setResumeTarget({ type: 'planList' });
            return;
        }
        if (hasSavedFamilyDraft()) {
            setResumeTarget({ type: 'family' });
            return;
        }
        setResumeTarget(null);
    }, []);

    useFocusEffect(useCallback(() => {
        refreshResumeTarget();
    }, [refreshResumeTarget]));

    const start = () => navigation.navigate('RoleSelector');
    const resume = () => {
        if (!resumeTarget) {
            start();
            return;
        }
        if (resumeTarget.type === 'dashboard') {
            navigation.navigate('Dashboard', { farmProfile: resumeTarget.farmProfile, planId: resumeTarget.planId });
            return;
        }
        if (resumeTarget.type === 'planList') {
            navigation.navigate('FarmPlanList');
            return;
        }
        navigation.navigate('FamilyPlanner', { gardenProfile: loadSharedLocation() || undefined });
    };

    const gutter = compact ? 20 : width * 0.07;
    return <ScrollView style={e.page} contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top,
        paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}>
        <View style={[e.head, { paddingHorizontal: compact ? 12 : gutter }]}>
            <Brand small={width < 360 && !!resumeTarget} />
            <View style={e.flex} />
            {resumeTarget && <Link label="Resume plan" icon="rotate-ccw" onPress={resume} />}
        </View>
        <View style={styles.stage}>
            <View style={compact ? { height: Math.min(height * (height < 650 ? 0.25 : 0.35), 340), overflow: 'hidden' } : StyleSheet.absoluteFill}>
                <FieldPhoto source={photos.glass} style={{ transform: [{ scale }] }} />
                {!compact && <LinearGradient colors={[Colors.canvas, Colors.canvas, Colors.transparent]}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} locations={[0, 0.47, 0.77]} style={StyleSheet.absoluteFill} />}
            </View>
            <View style={[compact ? e.stack : e.sections, { marginHorizontal: gutter, paddingVertical: compact ? 18 : 48,
                maxWidth: compact ? undefined : width * 0.39 }]}>
                <Text style={styles.kicker}>Planning for {new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0)}</Text>
                <Text accessibilityRole="header" style={[styles.title, { fontSize: Math.min(width * (compact ? 0.12 : 0.066), 100) }]}>
                    Grow with{'\n'}the seasons.
                </Text>
                <Text style={styles.promise}>Choose your crops and growing space. Get planting dates, seed quantities and harvest estimates for your season.</Text>
                <View style={styles.start}>
                    <ActionButton label="Start a new plan" iconRight="arrow-right" variant="plan" style={styles.button} onPress={start} />
                </View>
                <View style={styles.sample}>
                    <CropPhoto cropId="tomato_heirloom_beefsteak" size={compact ? 46 : 62} />
                    <View style={e.flex}>
                        <Text style={e.label}>Tomatoes · Sample calendar</Text>
                        <Text style={e.caption}>Sow Mar 8  ·  Transplant May 3  ·  Harvest Jul 19</Text>
                    </View>
                </View>
            </View>
        </View>
    </ScrollView>;
}

const styles = StyleSheet.create({
    stage: { flexGrow: 1, justifyContent: 'center', overflow: 'hidden' },
    title: { fontFamily: TypeScale.hero.fontFamily, color: Colors.textPrimary, letterSpacing: -1.6 },
    kicker: { ...TypeScale.action, letterSpacing: 1.8, color: Colors.sun, textTransform: 'uppercase' },
    promise: { ...TypeScale.field, maxWidth: 440, color: Colors.textSecondary },
    start: { alignSelf: 'flex-start' },
    button: { minHeight: 52, paddingHorizontal: 24 },
    sample: { ...e.row, maxWidth: 410, padding: 12, borderRadius: 16, backgroundColor: Colors.surface },
});
