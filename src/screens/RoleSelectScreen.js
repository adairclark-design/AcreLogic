import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Modal, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as Colors, PlanType as TypeScale, animateTiming, DURATION, useReducedMotion } from '../theme';
import { EntryPage, DraftChoices, Link, ModeTile, e } from '../components/ui/Entry';
import { useFocusEffect } from '@react-navigation/native';
import QuickLocationBar from '../components/QuickLocationBar';
import { createFarmPlan as createDbFarmPlan } from '../services/database';
import {
    createFarmPlan as createLocalPlan,
    loadFarmPlans,
    loadSharedLocation,
    saveFarmProfile,
    savePlanId,
} from '../services/persistence';

const FAMILY_PLANNER_KEYS = [
    'acrelogic_family_planner_selectedIds',
    'acrelogic_family_planner_planResult',
    'acrelogic_family_planner_excludedIds',
    'acrelogic_family_planner_familySize',
    'acrelogic_family_planner_gardenProfile',
    'acrelogic_family_planner_coveragePct',
];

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
        const excludedRaw = localStorage.getItem('acrelogic_family_planner_excludedIds');
        if (excludedRaw) {
            const parsed = JSON.parse(excludedRaw);
            if (Array.isArray(parsed) && parsed.length > 0) return true;
        }
        const familyRaw = localStorage.getItem('acrelogic_family_planner_familySize');
        if (familyRaw && parseInt(familyRaw, 10) > 2) return true;
    } catch {
        return false;
    }
    return false;
}

function clearFamilyDraftKeys() {
    if (typeof localStorage === 'undefined') return;
    FAMILY_PLANNER_KEYS.forEach((key) => {
        try { localStorage.removeItem(key); } catch {}
    });
}

export default function RoleSelectScreen({ navigation }) {
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const isDesktop = width >= 900;
    const isCompact = width < 480;

    const [activeTab, setActiveTab] = useState('home'); // 'home' | 'market'
    const [sharedProfile, setSharedProfile] = useState(() => loadSharedLocation());
    const [savedFarmPlans, setSavedFarmPlans] = useState([]);
    const [hasFamilyDraft, setHasFamilyDraft] = useState(false);
    const [familyModalVisible, setFamilyModalVisible] = useState(false);
    const [creatingFarmPlan, setCreatingFarmPlan] = useState(false);

    const fadeAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : 12)).current;

    useEffect(() => {
        if (reducedMotion) {
            fadeAnim.setValue(1);
            slideAnim.setValue(0);
            return;
        }
        animateTiming(fadeAnim, { toValue: 1, duration: DURATION.screen }, false);
        animateTiming(slideAnim, { toValue: 0, duration: DURATION.screen }, false);
    }, [reducedMotion, fadeAnim, slideAnim]);

    useFocusEffect(
        useCallback(() => {
            const loc = loadSharedLocation();
            if (loc) setSharedProfile(loc);
            try {
                const plans = loadFarmPlans();
                setSavedFarmPlans(Array.isArray(plans) ? plans : []);
            } catch {
                setSavedFarmPlans([]);
            }
            setHasFamilyDraft(hasSavedFamilyDraft());
        }, [])
    );

    const handleLaunchFamily = () => {
        if (hasSavedFamilyDraft()) {
            setFamilyModalVisible(true);
            return;
        }
        navigation.navigate('FamilyPlanner', {
            initialProfile: sharedProfile ?? null,
            skipLocationStep: true,
        });
    };

    const handleKeepExisting = () => {
        setFamilyModalVisible(false);
        navigation.navigate('FamilyPlanner', {
            initialProfile: sharedProfile ?? null,
            skipLocationStep: true,
        });
    };

    const handleStartFresh = () => {
        setFamilyModalVisible(false);
        clearFamilyDraftKeys();
        setHasFamilyDraft(false);
        navigation.navigate('FamilyPlanner', {
            freshStart: Date.now(),
            initialProfile: sharedProfile ?? null,
            skipLocationStep: true,
        });
    };

    const handleCancelModal = () => {
        setFamilyModalVisible(false);
    };

    const handleLaunchGardenSpace = () => {
        navigation.navigate('GardenSpacePlanner', {
            initialProfile: sharedProfile ?? null,
            skipLocationStep: true,
        });
    };

    const handleLaunchRevenue = () => {
        navigation.navigate('RevenuePlanner', {
            farmProfile: sharedProfile ?? null,
        });
    };

    const handleLaunchFarmDesigner = async () => {
        if (savedFarmPlans.length > 0) {
            navigation.navigate('FarmPlanList');
            return;
        }
        if (sharedProfile && !creatingFarmPlan) {
            setCreatingFarmPlan(true);
            try {
                saveFarmProfile(sharedProfile);
                const cityName = sharedProfile.address?.split(',')[0]?.trim() || 'My Farm';
                const planName = `${cityName} Farm Plan`;
                const canonicalPlanId = `plan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
                createLocalPlan(planName, sharedProfile, canonicalPlanId);
                savePlanId(canonicalPlanId);
                try {
                    await createDbFarmPlan({
                        id: canonicalPlanId,
                        name: planName,
                        address: sharedProfile.address,
                        lat: sharedProfile.lat,
                        lon: sharedProfile.lon,
                        frost_free_days: sharedProfile.frost_free_days,
                        last_frost_date: sharedProfile.last_frost_date,
                        first_frost_date: sharedProfile.first_frost_date,
                        usda_zone: sharedProfile.usda_zone,
                        soil_type: sharedProfile.soil_type,
                        elevation_ft: sharedProfile.elevation_ft,
                        sun_exposure: sharedProfile.sun_exposure,
                        num_beds: 8,
                    });
                } catch {}
                navigation.navigate('FarmDesigner', {
                    farmProfile: sharedProfile,
                    planId: canonicalPlanId,
                    planName,
                });
            } finally {
                setCreatingFarmPlan(false);
            }
            return;
        }
        navigation.navigate('Location');
    };

    const mostRecentPlan = savedFarmPlans.reduce((latest, plan) =>
        !latest || (plan.lastActivity || '') > (latest.lastActivity || '') ? plan : latest, null);
    const showResumeStrip = Boolean(mostRecentPlan) || hasFamilyDraft;

    const groups = [
        { key: 'home', name: 'Home gardener', modes: [
            ['users', 'Feed My Family', 'Plan seed quantities and planting dates for your household.', 'Free', handleLaunchFamily],
            ['layout', 'Plan My Garden', 'Fit crops and raised beds into the space you have.', 'Free', handleLaunchGardenSpace],
        ] },
        { key: 'market', name: 'Market farmer', modes: [
            ['target', 'Revenue Goal', 'Calculate how many plants you need to meet a sales target.', 'Beta', handleLaunchRevenue],
            ['map', 'Full Farm Designer', 'Map your fields, schedule beds and track harvests.', 'Pro', handleLaunchFarmDesigner],
        ] },
    ];
    const stacked = width < 600;
    return (
        <EntryPage insets={insets} navigation={navigation}>
            <Animated.View style={[e.sections, { opacity: fadeAnim, transform: [{ translateY: slideAnim }] }]}>
                <Text accessibilityRole="header" style={[isDesktop ? TypeScale.hero : TypeScale.metric, styles.heading]}>
                    Choose your plan
                </Text>
                {showResumeStrip && <View style={styles.resume}>
                    <Text style={e.label}>Resume</Text>
                    {mostRecentPlan && <Link icon="map" label={mostRecentPlan.name || 'Saved Farm Plan'}
                        onPress={() => navigation.navigate('FarmDesigner', {
                            farmProfile: mostRecentPlan.farmProfile ?? sharedProfile ?? null,
                            planId: mostRecentPlan.id, planName: mostRecentPlan.name,
                        })} />}
                    {hasFamilyDraft && <Link icon="users" label="Feed My Family draft" onPress={handleKeepExisting} />}
                </View>}
                <QuickLocationBar profile={sharedProfile} onProfileChange={setSharedProfile} compact={isCompact} />
                {!isDesktop && <View style={styles.switcher} accessibilityRole="tablist">
                    {groups.map(({ key, name }) => <TouchableOpacity key={key} accessibilityRole="tab"
                        aria-selected={activeTab === key} accessibilityState={{ selected: activeTab === key }} onPress={() => setActiveTab(key)}
                        style={[styles.tab, activeTab === key && styles.selected]}>
                        <Text style={activeTab === key ? styles.on : e.label}>{name}</Text>
                    </TouchableOpacity>)}
                </View>}
                <View style={isDesktop && e.columns}>
                    {groups.filter(g => isDesktop || g.key === activeTab).map(({ key, name, modes }) =>
                        <View key={key} style={[e.stack, isDesktop && e.flex]}>
                            {isDesktop && <Text style={styles.group}>{name}</Text>}
                            <View style={stacked ? e.stack : e.columns}>
                                {modes.map(([icon, title, subtitle, badge, onPress]) => (
                                    <ModeTile key={icon} {...{ icon, title, subtitle, badge, onPress, stacked }}
                                        disabled={icon === 'map' && creatingFarmPlan} />
                                ))}
                            </View>
                        </View>
                    )}
                </View>
            </Animated.View>
            <Modal transparent visible={familyModalVisible} animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={handleCancelModal}>
                <DraftChoices keep={{ label: 'Keep Existing', onPress: handleKeepExisting }}
                    fresh={{ label: 'Start Fresh', onPress: handleStartFresh }}
                    cancel={{ label: 'Cancel', onPress: handleCancelModal }} />
            </Modal>
        </EntryPage>
    );
}

const styles = StyleSheet.create({
    heading: { color: Colors.deepForest, letterSpacing: -0.6 },
    group: { ...TypeScale.section, color: Colors.textSecondary },
    resume: { backgroundColor: Colors.selectedBg, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center',
        paddingHorizontal: 12, paddingVertical: 6, columnGap: 8, borderRadius: 8 },
    switcher: { flexDirection: 'row', borderBottomWidth: 1, borderColor: Colors.borderDecorative },
    tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderBottomWidth: 3, borderColor: 'transparent' },
    selected: { borderColor: Colors.primaryGreen },
    on: { ...TypeScale.action, color: Colors.primaryGreen },
});
