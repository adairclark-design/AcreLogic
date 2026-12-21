import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as Colors, PlanType as TypeScale, useReducedMotion, animateTiming, DURATION } from '../theme';
import { ActionButton, CropPhoto } from '../components/ui';
import { EntryPage, Link, e } from '../components/ui/Entry';
import { loadFarmPlans, loadSavedPlan, loadSharedLocation } from '../services/persistence';

const example = [['Start indoors', 'Jan 31'], ['Transplant', 'Mar 28'], ['Harvest', 'Jul 6–20']];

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
    const { width } = useWindowDimensions();
    const compact = width < 800;
    const reducedMotion = useReducedMotion();
    const opacity = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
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

    useEffect(() => {
        animateTiming(opacity, { toValue: 1, duration: DURATION.screen }, reducedMotion);
    }, [opacity, reducedMotion]);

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

    return <EntryPage maxWidth={1120} insets={insets} center={!compact}
        action={resumeTarget ? <Link label="Resume plan" icon="rotate-ccw" onPress={resume} /> : null}>
        <Animated.View style={[compact ? e.sections : styles.split, { opacity }]}>
            <View style={[compact ? e.stack : e.sections, !compact && styles.intro]}>
                <Text accessibilityRole="header" style={[compact ? styles.mobile : TypeScale.hero, styles.title]}>
                    Know what to plant{compact && width >= 450 ? ' ' : '\n'}and when.
                </Text>
                <Text style={styles.promise}>Choose your crops and growing space. Get a planting calendar, seed quantities and harvest estimates for your local season.</Text>
                <View style={styles.start}>
                    <ActionButton label="Start a new plan" iconRight="arrow-right" variant="plan" onPress={start} />
                </View>
            </View>
            <View style={compact ? styles.preview : styles.art}>
                <Image accessible={false} source={require('../../assets/hero-garden-v3.png')}
                    resizeMode="cover" style={[styles.photo, { height: compact ? Math.min(width * 0.38, 240) : 340 }]} />
                <View style={styles.example}>
                    <View style={e.row}>
                        <CropPhoto cropId="leek_giant_musselburgh" size={48} />
                        <View style={e.flex}>
                            <Text style={e.caption}>Sample schedule</Text>
                            <Text style={e.label}>Giant Musselburgh leeks</Text>
                        </View>
                    </View>
                    <View style={styles.dates}>
                        {example.map(([label, date]) => <View key={label} style={e.flex}>
                            <Text style={e.caption}>{label}</Text>
                            <Text style={styles.date}>{date}</Text>
                        </View>)}
                    </View>
                </View>
            </View>
        </Animated.View>
    </EntryPage>;
}

const styles = StyleSheet.create({
    split: { flexDirection: 'row', alignItems: 'center' },
    intro: { width: '55%', paddingRight: 48 },
    mobile: { ...TypeScale.metric, fontFamily: TypeScale.hero.fontFamily },
    title: { color: Colors.deepForest, letterSpacing: -0.8 },
    promise: { ...TypeScale.field, maxWidth: 420, color: Colors.textSecondary },
    start: { alignSelf: 'flex-start' },
    preview: { borderRadius: 12, overflow: 'hidden', backgroundColor: Colors.surface },
    art: { width: '45%', borderRadius: 12, overflow: 'hidden', backgroundColor: Colors.surface },
    photo: { width: '100%' },
    example: { padding: 16, gap: 16, borderWidth: 1, borderTopWidth: 0, borderColor: Colors.borderDecorative,
        borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
    dates: { flexDirection: 'row', gap: 4, paddingTop: 12, borderTopWidth: 1, borderColor: Colors.borderDecorative },
    date: { ...TypeScale.value, color: Colors.primaryGreen },
});
