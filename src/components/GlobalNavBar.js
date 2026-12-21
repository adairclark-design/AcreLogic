import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Linking,
    ScrollView,
    Modal,
    Platform,
    useWindowDimensions,
} from 'react-native';
import { CommonActions } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Elevation, FontFamily, Layout, Radius, Spacing } from '../theme';
import HomeLogoButton from './HomeLogoButton';
import { BotanicalIcon } from './ui';

const NAV_TABS = [
    { label: 'Farm Layout', route: 'FarmDesigner' },
    { label: 'Crops', route: 'VegetableGrid' },
    { label: 'Seeds', route: 'SeedOrder' },
    { label: 'Calendar', route: 'CropCalendar' },
    { label: 'Journal', route: 'FieldJournal' },
    { label: 'Yield', route: 'YieldSummary' },
    { label: 'Revenue Goal', route: 'RevenuePlanner' },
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
    GardenHealth: 'VegetableGrid',
};

export default function GlobalNavBar({ navigation, farmProfile, planId, activeRoute, rightAction }) {
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const [menuOpen, setMenuOpen] = useState(false);

    const isCompact = width < 1180;
    const isNarrowDesktop = width < 1320;
    const resolvedActive = ACTIVE_ROUTE_ALIASES[activeRoute] ?? activeRoute;
    const isOverviewActive = activeRoute === 'Dashboard';
    const topPad = Platform.OS === 'web' ? Math.max(12, insets.top) : Math.max(44, insets.top);

    const navigateTo = (name) => {
        setMenuOpen(false);
        navigation.dispatch(
            CommonActions.navigate({
                name,
                params: { farmProfile: farmProfile ?? null, planId: planId ?? null },
            })
        );
    };

    const tabLinks = NAV_TABS.map((tab) => {
        const isActive = tab.route === resolvedActive;
        return (
            <TouchableOpacity
                key={tab.label}
                style={[styles.navLinkWrap, isActive && styles.navLinkActive]}
                onPress={() => navigateTo(tab.route)}
                activeOpacity={isActive ? 0.88 : 0.72}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
            >
                <Text
                    style={[styles.navLinkText, isActive && styles.navLinkTextActive]}
                    numberOfLines={1}
                >
                    {tab.label}
                </Text>
            </TouchableOpacity>
        );
    });

    return (
        <View
            style={[
                styles.topNavContainer,
                { paddingTop: topPad },
                isCompact && styles.topNavCompact,
            ]}
        >
            {/* Left — back chevron returns to previous screen */}
            <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => {
                    if (navigation.canGoBack()) {
                        navigation.goBack();
                    } else {
                        navigation.navigate('FarmPlanList');
                    }
                }}
                accessibilityRole="button"
                accessibilityLabel="Go back"
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
                <BotanicalIcon name="chevron-left" size={22} color={Colors.cream} />
            </TouchableOpacity>

            {/* Brand home button */}
            <HomeLogoButton navigation={navigation} />

            {/* Desktop Overview shortcut */}
            {!isCompact && (
                <TouchableOpacity
                    style={[styles.overviewBtn, isOverviewActive && styles.overviewBtnActive]}
                    onPress={() => navigateTo('Dashboard')}
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Overview dashboard"
                    accessibilityState={{ selected: isOverviewActive }}
                >
                    <BotanicalIcon
                        name="grid"
                        size={14}
                        color={isOverviewActive ? Colors.deepForest : Colors.cream}
                    />
                    <Text
                        style={[
                            styles.overviewBtnText,
                            isOverviewActive && styles.overviewBtnTextActive,
                        ]}
                    >
                        Overview
                    </Text>
                </TouchableOpacity>
            )}

            {/* Responsive nav links */}
            {isCompact ? (
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.compactScroll}
                    contentContainerStyle={styles.compactLinks}
                >
                    {tabLinks}
                </ScrollView>
            ) : (
                <View style={[styles.topNavLinks, isNarrowDesktop && styles.topNavLinksNarrow]}>{tabLinks}</View>
            )}

            {/* Desktop utilities */}
            {!isCompact ? (
                <View style={styles.utilitiesRow}>
                    <TouchableOpacity
                        style={styles.feedbackBtn}
                        onPress={() => Linking.openURL('https://tally.so/r/68WBDA')}
                        activeOpacity={0.78}
                        accessibilityRole="link"
                        accessibilityLabel="Beta feedback"
                    >
                        <BotanicalIcon name="message-square" size={13} color={Colors.cream} />
                        <Text style={styles.feedbackBtnText}>Beta Feedback</Text>
                    </TouchableOpacity>

                    {rightAction ? (
                        rightAction
                    ) : (
                        <TouchableOpacity
                            style={styles.iconBtn}
                            onPress={() => navigateTo('FarmSatellite')}
                            activeOpacity={0.78}
                            accessibilityRole="button"
                            accessibilityLabel="Open satellite map"
                        >
                            <BotanicalIcon name="map" size={18} color={Colors.cream} />
                        </TouchableOpacity>
                    )}
                </View>
            ) : (
                <View style={styles.utilitiesRow}>
                    {rightAction ? rightAction : null}
                    <TouchableOpacity
                        style={styles.iconBtn}
                        onPress={() => setMenuOpen(true)}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel="More options"
                        accessibilityState={{ expanded: menuOpen }}
                    >
                        <BotanicalIcon name="more-horizontal" size={20} color={Colors.cream} />
                    </TouchableOpacity>
                </View>
            )}

            {/* Compact overflow menu */}
            <Modal
                transparent
                visible={menuOpen}
                animationType="fade"
                onRequestClose={() => setMenuOpen(false)}
            >
                <TouchableOpacity
                    style={styles.menuOverlay}
                    activeOpacity={1}
                    onPress={() => setMenuOpen(false)}
                    accessibilityLabel="Close menu"
                >
                    <View
                        style={[styles.menuCard, { top: topPad + 48 }]}
                        onStartShouldSetResponder={() => true}
                    >
                        <TouchableOpacity
                            style={styles.menuItem}
                            onPress={() => navigateTo('Dashboard')}
                            accessibilityRole="menuitem"
                        >
                            <BotanicalIcon name="grid" size={16} color={Colors.primaryGreen} />
                            <Text style={styles.menuItemText}>Overview Dashboard</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={styles.menuItem}
                            onPress={() => navigateTo('FarmSatellite')}
                            accessibilityRole="menuitem"
                        >
                            <BotanicalIcon name="map" size={16} color={Colors.primaryGreen} />
                            <Text style={styles.menuItemText}>Satellite Map</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.menuItem, styles.menuItemLast]}
                            onPress={() => {
                                setMenuOpen(false);
                                Linking.openURL('https://tally.so/r/68WBDA');
                            }}
                            accessibilityRole="menuitem"
                        >
                            <BotanicalIcon name="message-square" size={16} color={Colors.primaryGreen} />
                            <Text style={styles.menuItemText}>Beta Feedback</Text>
                        </TouchableOpacity>
                    </View>
                </TouchableOpacity>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    topNavContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: Spacing.xl,
        paddingBottom: 10,
        backgroundColor: Colors.primaryGreen,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(210,180,140,0.2)',
        gap: 14,
        zIndex: 100,
    },
    topNavCompact: {
        paddingHorizontal: 10,
        gap: 6,
    },
    iconBtn: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    overviewBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: Radius.full,
        backgroundColor: 'rgba(245,245,220,0.12)',
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.18)',
    },
    overviewBtnActive: {
        backgroundColor: Colors.cream,
        borderColor: Colors.cream,
    },
    overviewBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.cream,
    },
    overviewBtnTextActive: {
        color: Colors.deepForest,
    },
    topNavLinks: {
        flex: 1,
        flexDirection: 'row',
        gap: 22,
        justifyContent: 'center',
        alignItems: 'center',
        minWidth: 0,
    },
    topNavLinksNarrow: {
        gap: 14,
    },
    compactScroll: {
        flex: 1,
        minWidth: 0,
        flexShrink: 1,
    },
    compactLinks: {
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center',
        paddingHorizontal: 2,
    },
    navLinkWrap: {
        paddingVertical: 6,
        borderBottomWidth: 2,
        borderBottomColor: 'transparent',
    },
    navLinkActive: {
        borderBottomColor: Colors.warmTan,
    },
    navLinkText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: 'rgba(245,245,220,0.78)',
    },
    navLinkTextActive: {
        fontFamily: FontFamily.sansBold,
        color: Colors.cream,
    },
    utilitiesRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        flexShrink: 0,
    },
    feedbackBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: 'rgba(245,245,220,0.14)',
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.2)',
        paddingHorizontal: 11,
        paddingVertical: 6,
        borderRadius: Radius.full,
    },
    feedbackBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12,
        color: Colors.cream,
    },
    menuOverlay: {
        flex: 1,
        backgroundColor: 'rgba(26,46,15,0.24)',
    },
    menuCard: {
        position: 'absolute',
        right: 12,
        minWidth: 210,
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        paddingVertical: 6,
        ...Elevation.lifted,
    },
    menuItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    menuItemLast: {
        borderBottomWidth: 0,
    },
    menuItemText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 14,
        color: Colors.textPrimary,
    },
});
