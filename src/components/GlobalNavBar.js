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
import { CommonActions, useIsFocused, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Elevation, FontFamily, Layout, Radius, Spacing } from '../theme';
import HomeLogoButton from './HomeLogoButton';
import { BotanicalIcon } from './ui';

let _createPortal = null;
if (Platform.OS === 'web') {
    try {
        _createPortal = require('react-dom')?.createPortal ?? null;
    } catch {
        _createPortal = null;
    }
}

const HIDE_BOTTOM_NAV_ROUTES = new Set([
    'FarmSatellite',
    'BedWorkspace',
    'BlockSetupWizard',
    'BlockDetail',
    'BedMap',
    'VisualBedLayout',
    'FarmCanvas',
]);

const BOTTOM_NAV_ITEMS = [
    { key: 'Dashboard', label: 'Overview', icon: 'grid', route: 'Dashboard' },
    { key: 'FarmDesigner', label: 'Farm', icon: 'layout', route: 'FarmDesigner' },
    { key: 'VegetableGrid', label: 'Crops', icon: 'feather', route: 'VegetableGrid' },
    { key: 'CropCalendar', label: 'Schedule', icon: 'calendar', route: 'CropCalendar' },
    { key: 'More', label: 'More', icon: 'more-horizontal', route: null },
];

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
    const isFocused = useIsFocused();
    let currentRouteName = activeRoute;
    try {
        // eslint-disable-next-line react-hooks/rules-of-hooks
        const r = useRoute();
        if (r?.name) currentRouteName = r.name;
    } catch {}
    const [menuOpen, setMenuOpen] = useState(false);

    const isPhone = width < 768;
    const isCompact = width < 1180;
    const isNarrowDesktop = width < 1320;
    const resolvedActive = ACTIVE_ROUTE_ALIASES[activeRoute] ?? activeRoute;
    const isOverviewActive = activeRoute === 'Dashboard';
    const isGardenHealthActive = activeRoute === 'GardenHealth';
    const isSatelliteActive = activeRoute === 'FarmSatellite';
    const activeLabel =
        isOverviewActive ? 'Overview' :
        isGardenHealthActive ? 'Garden Health' :
        isSatelliteActive ? 'Satellite Map' :
        (NAV_TABS.find((t) => t.route === resolvedActive)?.label ?? 'Menu');
    const topPad = Platform.OS === 'web' ? Math.max(12, insets.top) : Math.max(44, insets.top);
    const padLeft = isCompact ? Math.max(10, insets.left) : Math.max(Spacing.xl, insets.left);
    const padRight = isCompact ? Math.max(10, insets.right) : Math.max(Spacing.xl, insets.right);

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

    const getTabIcon = (route) => {
        switch (route) {
            case 'FarmDesigner': return 'layout';
            case 'VegetableGrid': return 'feather';
            case 'SeedOrder': return 'shopping-bag';
            case 'CropCalendar': return 'calendar';
            case 'FieldJournal': return 'book-open';
            case 'YieldSummary': return 'bar-chart-2';
            case 'RevenuePlanner': return 'dollar-sign';
            default: return 'circle';
        }
    };

    const showBottomNav = isFocused && isPhone
        && !HIDE_BOTTOM_NAV_ROUTES.has(activeRoute)
        && !HIDE_BOTTOM_NAV_ROUTES.has(currentRouteName);
    const isBottomItemActive = (itemKey) => {
        if (itemKey === 'Dashboard') return isOverviewActive;
        if (itemKey === 'FarmDesigner') return resolvedActive === 'FarmDesigner' && !isSatelliteActive;
        if (itemKey === 'VegetableGrid') return resolvedActive === 'VegetableGrid' && !isGardenHealthActive;
        if (itemKey === 'CropCalendar') return resolvedActive === 'CropCalendar';
        if (itemKey === 'More') {
            return isGardenHealthActive || isSatelliteActive || ['SeedOrder', 'FieldJournal', 'YieldSummary', 'RevenuePlanner'].includes(resolvedActive);
        }
        return false;
    };

    const bottomNavNode = showBottomNav ? (
        <View
            style={[
                styles.bottomNavBar,
                {
                    paddingBottom: Math.max(6, insets.bottom),
                    paddingLeft: Math.max(6, insets.left),
                    paddingRight: Math.max(6, insets.right),
                },
            ]}
            accessibilityRole="tablist"
        >
            {BOTTOM_NAV_ITEMS.map((item) => {
                const active = isBottomItemActive(item.key);
                return (
                    <TouchableOpacity
                        key={item.key}
                        style={styles.bottomNavItem}
                        onPress={() => (item.route ? navigateTo(item.route) : setMenuOpen(true))}
                        activeOpacity={0.78}
                        accessibilityRole="tab"
                        accessibilityLabel={item.label}
                        accessibilityState={{ selected: active }}
                    >
                        <BotanicalIcon
                            name={item.icon}
                            size={20}
                            color={active ? Colors.primaryGreen : Colors.textSecondary}
                        />
                        <Text
                            style={[styles.bottomNavLabel, active && styles.bottomNavLabelActive]}
                            numberOfLines={1}
                        >
                            {item.label}
                        </Text>
                        {active && <View style={styles.bottomNavDot} />}
                    </TouchableOpacity>
                );
            })}
        </View>
    ) : null;

    return (
        <>
        <View
            style={[
                styles.topNavContainer,
                { paddingTop: topPad, paddingLeft: padLeft, paddingRight: padRight },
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
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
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
            {isPhone ? (
                <View style={styles.phoneRouteWrap}>
                    <TouchableOpacity
                        style={styles.phoneRoutePill}
                        onPress={() => setMenuOpen(true)}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel={`Current section: ${activeLabel}. Open navigation menu`}
                        accessibilityState={{ expanded: menuOpen }}
                    >
                        <Text style={styles.phoneRouteText} numberOfLines={1}>{activeLabel}</Text>
                        <BotanicalIcon name="chevron-down" size={14} color={Colors.cream} />
                    </TouchableOpacity>
                </View>
            ) : isCompact ? (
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
                    {!isPhone && rightAction ? rightAction : null}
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

            {/* Compact / Phone overflow route menu */}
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
                        style={[
                            styles.menuCard,
                            { top: topPad + 52, right: Math.max(12, insets.right) },
                        ]}
                        onStartShouldSetResponder={() => true}
                    >
                        <ScrollView
                            style={styles.menuScroll}
                            showsVerticalScrollIndicator={false}
                            bounces={false}
                        >
                            <TouchableOpacity
                                style={[styles.menuItem, isOverviewActive && styles.menuItemActive]}
                                onPress={() => navigateTo('Dashboard')}
                                accessibilityRole="menuitem"
                            >
                                <BotanicalIcon name="grid" size={16} color={Colors.primaryGreen} />
                                <Text style={[styles.menuItemText, isOverviewActive && styles.menuItemTextActive]}>Overview Dashboard</Text>
                            </TouchableOpacity>

                            {NAV_TABS.map((tab) => {
                                const isActive = tab.route === resolvedActive && !isOverviewActive && !isGardenHealthActive && !isSatelliteActive;
                                return (
                                    <TouchableOpacity
                                        key={tab.route}
                                        style={[styles.menuItem, isActive && styles.menuItemActive]}
                                        onPress={() => navigateTo(tab.route)}
                                        accessibilityRole="menuitem"
                                    >
                                        <BotanicalIcon name={getTabIcon(tab.route)} size={16} color={Colors.primaryGreen} />
                                        <Text style={[styles.menuItemText, isActive && styles.menuItemTextActive]}>{tab.label}</Text>
                                    </TouchableOpacity>
                                );
                            })}

                            <TouchableOpacity
                                style={[styles.menuItem, isGardenHealthActive && styles.menuItemActive]}
                                onPress={() => navigateTo('GardenHealth')}
                                accessibilityRole="menuitem"
                            >
                                <BotanicalIcon name="heart" size={16} color={Colors.primaryGreen} />
                                <Text style={[styles.menuItemText, isGardenHealthActive && styles.menuItemTextActive]}>Garden Health</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.menuItem, isSatelliteActive && styles.menuItemActive]}
                                onPress={() => navigateTo('FarmSatellite')}
                                accessibilityRole="menuitem"
                            >
                                <BotanicalIcon name="map" size={16} color={Colors.primaryGreen} />
                                <Text style={[styles.menuItemText, isSatelliteActive && styles.menuItemTextActive]}>Satellite Map</Text>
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
                        </ScrollView>
                    </View>
                </TouchableOpacity>
            </Modal>
        </View>
        {bottomNavNode && Platform.OS === 'web' && _createPortal && typeof document !== 'undefined'
            ? _createPortal(bottomNavNode, document.body)
            : bottomNavNode}
        </>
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
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
    },
    phoneRouteWrap: {
        flex: 1,
        minWidth: 0,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 4,
    },
    phoneRoutePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        maxWidth: '100%',
        minHeight: 38,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: Radius.full,
        backgroundColor: 'rgba(245,245,220,0.14)',
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.22)',
    },
    phoneRouteText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.cream,
        flexShrink: 1,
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
        minWidth: 220,
        maxWidth: '88%',
        maxHeight: '75%',
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        paddingVertical: 6,
        overflow: 'hidden',
        ...Elevation.lifted,
    },
    menuScroll: {
        flexGrow: 0,
    },
    menuItem: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 46,
        paddingHorizontal: 16,
        paddingVertical: 11,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    menuItemActive: {
        backgroundColor: Colors.selectedBg,
    },
    menuItemLast: {
        borderBottomWidth: 0,
    },
    menuItemText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 14,
        color: Colors.textPrimary,
    },
    menuItemTextActive: {
        fontFamily: FontFamily.sansBold,
        color: Colors.primaryGreen,
    },
    bottomNavBar: {
        position: Platform.OS === 'web' ? 'fixed' : 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        minHeight: 58,
        paddingTop: 6,
        backgroundColor: Colors.surface,
        borderTopWidth: 1,
        borderTopColor: Colors.borderDecorative,
        zIndex: 95,
        ...Elevation.lifted,
    },
    bottomNavItem: {
        flex: 1,
        minHeight: 48,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        paddingHorizontal: 2,
    },
    bottomNavLabel: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.textSecondary,
    },
    bottomNavLabelActive: {
        fontFamily: FontFamily.sansBold,
        color: Colors.primaryGreen,
    },
    bottomNavDot: {
        position: 'absolute',
        top: 2,
        width: 20,
        height: 3,
        borderRadius: 2,
        backgroundColor: Colors.primaryGreen,
    },
});
