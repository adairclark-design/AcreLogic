import React, { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Platform, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as Colors, PlanType as TypeScale, animateTiming, DURATION, useReducedMotion } from '../theme';
import { EntryPage, DraftChoices, Link, ModeTile, e } from '../components/ui/Entry';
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
        const planResult = localStorage.getItem('acrelogic_family_planner_planResult');
        if (planResult) return true;
        const gardenProfile = localStorage.getItem('acrelogic_family_planner_gardenProfile');
        if (gardenProfile) return true;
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
    FAMILY_PLANNER_KEYS.forEach(key => {
        try { localStorage.removeItem(key); } catch {}
    });
}

const MODES = [
    {
        key: 'family',
        icon: 'users',
        title: 'Feed My Family',
        subtitle: 'Plan seed quantities and planting dates for your household.',
        badge: 'Free',
        route: 'FamilyPlanner',
        enabled: true,
    },
    {
        key: 'garden',
        icon: 'layout',
        title: 'Plan My Garden',
        subtitle: 'Fit crops and raised beds into the space you have.',
        badge: 'Free',
        route: 'GardenSpacePlanner',
        enabled: true,
    },
];

export default function ModeSelectScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const headerFade = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const headerSlide = useRef(new Animated.Value(reducedMotion ? 0 : -10)).current;
    const [pendingFamilyRoute, setPendingFamilyRoute] = useState(null);

    useEffect(() => {
        if (reducedMotion) {
            headerFade.setValue(1);
            headerSlide.setValue(0);
            return;
        }
        animateTiming(headerFade, { toValue: 1, duration: DURATION.screen }, false);
        animateTiming(headerSlide, { toValue: 0, duration: DURATION.screen }, false);
    }, [reducedMotion, headerFade, headerSlide]);

    const handleCardPress = (mode) => {
        // When starting Feed My Family, confirm before clearing any saved or partial plan.
        if (mode.key === 'family' && hasSavedFamilyDraft()) {
            setPendingFamilyRoute(mode.route);
            return;
        }
        navigation.navigate(mode.route);
    };

    const handleKeepExisting = () => {
        const route = pendingFamilyRoute || 'FamilyPlanner';
        setPendingFamilyRoute(null);
        navigation.navigate(route);
    };

    const handleStartFresh = () => {
        const route = pendingFamilyRoute || 'FamilyPlanner';
        setPendingFamilyRoute(null);
        clearFamilyDraftKeys();
        navigation.navigate(route, { freshStart: Date.now() });
    };

    const handleCancelModal = () => {
        setPendingFamilyRoute(null);
    };

    const stacked = useWindowDimensions().width < 600;
    return (
        <EntryPage navigation={navigation} insets={insets} maxWidth={880}>
            <Animated.View style={[e.sections, { opacity: headerFade, transform: [{ translateY: headerSlide }] }]}>
                <Text accessibilityRole="header" style={[TypeScale.metric, { color: Colors.textPrimary }]}>Plan your garden</Text>
                <View style={stacked ? e.stack : e.columns}>
                    {MODES.map(mode => <ModeTile key={mode.key} {...mode} stacked={stacked} onPress={() => handleCardPress(mode)} />)}
                </View>
                <Text style={e.caption}>All plans start free during beta. Switch planning modes anytime.</Text>
                {typeof __DEV__ !== 'undefined' && __DEV__ && Platform.OS === 'web' &&
                    <Link label="Dev Testing Tools" onPress={() => { window.location.href = window.location.pathname + '?dev=1'; }} />}
            </Animated.View>
            <Modal transparent visible={!!pendingFamilyRoute} animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={handleCancelModal}>
                <DraftChoices keep={{ label: 'Keep Existing', onPress: handleKeepExisting }}
                    fresh={{ label: 'Start Fresh', onPress: handleStartFresh }}
                    cancel={{ label: 'Cancel', onPress: handleCancelModal }} />
            </Modal>
        </EntryPage>
    );
}
