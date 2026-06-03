import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Linking } from 'react-native';
import { CommonActions } from '@react-navigation/native';
import { Colors, Spacing } from '../theme';
import HomeLogoButton from './HomeLogoButton';

const NAV_TABS = [
    { label: 'Farm Layout', route: 'FarmDesigner' },
    { label: 'Crops', route: 'VegetableGrid' },
    { label: 'Seeds', route: 'SeedOrder' },
    { label: 'Calendar', route: 'CropCalendar' },
    { label: 'Journal', route: 'FieldJournal' },
    { label: 'Yield', route: 'YieldSummary' },
];

// Screens that are sub-features of a primary tab route.
// If activeRoute matches an alias, the parent tab highlights as active.
const ACTIVE_ROUTE_ALIASES = {
    FarmSatellite: 'FarmDesigner',
    BedWorkspace: 'FarmDesigner',
    BlockDetail: 'FarmDesigner',
    BlockSetupWizard: 'FarmDesigner',
    FarmCanvas: 'FarmDesigner',
    HarvestForecast: 'YieldSummary',
};

export default function GlobalNavBar({ navigation, farmProfile, planId, activeRoute, rightAction }) {
    const resolvedActive = ACTIVE_ROUTE_ALIASES[activeRoute] ?? activeRoute;
    return (
        <View style={styles.topNavContainer}>
            {/* Left — back chevron correctly returns to previous screen (FarmPlanList or Dashboard) */}
            <TouchableOpacity style={styles.backBtn} onPress={() => {
                if (navigation.canGoBack()) {
                    navigation.goBack();
                } else {
                    navigation.navigate('FarmPlanList');
                }
            }}>
                <Text style={styles.backArrow}>‹</Text>
            </TouchableOpacity>

            {/* Center logo */}
            <HomeLogoButton navigation={navigation} />

            {/* Page title */}
            <Text style={styles.navTitle}>Farm Management</Text>

            {/* Nav links */}
            <View style={styles.topNavLinks}>
                {NAV_TABS.map((tab) => {
                    // isActive governs the styling (highlights the tab even if on a nested alias page)
                    const isActive = tab.route === resolvedActive;
                    // isStrictlyActive governs the routing (only true if we are exactly on the root tab page)
                    const isStrictlyActive = tab.route === activeRoute;

                    return (
                        <TouchableOpacity
                            key={tab.label}
                            style={[styles.navLinkWrap, isActive && styles.navLinkActive]}
                            onPress={() => {
                                // Always navigate to the root tab route.
                                // We use CommonActions.navigate to forcefully jump to the tab, 
                                // avoiding React Navigation 'same-route' silences.
                                navigation.dispatch(
                                    CommonActions.navigate({
                                        name: tab.route,
                                        params: { farmProfile, planId }
                                    })
                                );
                            }}
                            activeOpacity={isActive ? 0.85 : 0.7}
                        >
                            <Text style={[styles.navLinkText, isActive && styles.navLinkTextActive]}>{tab.label}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>

            {/* Beta Feedback Button */}
            <TouchableOpacity
                style={styles.feedbackBtn}
                onPress={() => Linking.openURL('https://tally.so/r/68WBDA')}
                activeOpacity={0.7}
            >
                <Text style={styles.feedbackBtnText}>Beta Feedback</Text>
            </TouchableOpacity>

            {/* Right Action slot (e.g. Print Button) or default Satellite Icon */}
            {rightAction ? rightAction : (
                <TouchableOpacity
                    style={styles.droneIconBtn}
                    onPress={() => navigation.navigate('FarmSatellite', { farmProfile, planId })}
                    activeOpacity={0.7}
                >
                    <Text style={styles.droneIcon}>🛰️</Text>
                </TouchableOpacity>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    topNavContainer: {
        flexDirection: 'row', alignItems: 'center',
        paddingHorizontal: Spacing.xl, paddingTop: 44, paddingBottom: Spacing.sm,
        backgroundColor: Colors.primaryGreen,
        gap: 16,
        zIndex: 100,
    },
    backBtn: { padding: 4 },
    backArrow: { fontSize: 28, fontWeight: 'bold', color: Colors.cream, lineHeight: 30 },
    navTitle: { fontSize: 13, fontWeight: '800', color: 'rgba(255,255,255,0.65)', letterSpacing: 0.5 },

    topNavLinks: { flex: 1, flexDirection: 'row', gap: 28, justifyContent: 'center' },
    navLinkWrap: { paddingBottom: 4, borderBottomWidth: 2, borderBottomColor: 'transparent' },
    navLinkActive: { borderBottomColor: Colors.cream },
    navLinkText: { fontSize: 13, fontWeight: '700', color: 'rgba(255,255,255,0.55)' },
    navLinkTextActive: { color: Colors.cream },

    droneIconBtn: { padding: 6 },
    droneIcon: { fontSize: 18, color: Colors.cream },

    feedbackBtn: { 
        backgroundColor: 'rgba(255,255,255,0.15)', 
        paddingHorizontal: 12, 
        paddingVertical: 6, 
        borderRadius: 12,
        marginRight: 8
    },
    feedbackBtnText: { 
        fontSize: 12, 
        fontWeight: '700', 
        color: Colors.cream 
    },
});
