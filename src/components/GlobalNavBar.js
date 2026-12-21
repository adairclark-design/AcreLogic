import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Linking,
    Pressable,
    Platform,
    useWindowDimensions,
} from 'react-native';
import { CommonActions, useIsFocused, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as Colors, PlanType as T } from '../theme';
import { Brand, Link, e } from './ui/Entry';
import { ActionMenu, BotanicalIcon } from './ui';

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
    const resolvedActive = ACTIVE_ROUTE_ALIASES[activeRoute] ?? activeRoute;
    const isOverviewActive = activeRoute === 'Dashboard';
    const isGardenHealthActive = activeRoute === 'GardenHealth';
    const isSatelliteActive = activeRoute === 'FarmSatellite';
    const activeLabel =
        isOverviewActive ? 'Overview' :
        isGardenHealthActive ? 'Garden Health' :
        isSatelliteActive ? 'Satellite Map' :
        (NAV_TABS.find((t) => t.route === resolvedActive)?.label ?? 'Menu');
    const navigateTo = (name) => {
        setMenuOpen(false);
        navigation.dispatch(
            CommonActions.navigate({
                name,
                params: { farmProfile: farmProfile ?? null, planId: planId ?? null },
            })
        );
    };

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
            dataSet={{ noprintid: true }}
            style={[
                styles.bottomNavBar,
                {
                    paddingBottom: insets.bottom,
                    paddingLeft: insets.left,
                    paddingRight: insets.right,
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
                        aria-selected={active} accessibilityState={{ selected: active }}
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

    const feedback = () => Linking.openURL('https://tally.so/r/68WBDA');
    const gutter = isPhone ? 4 : 16;
    const menu = [
        { label: 'Overview', icon: 'grid', action: () => navigateTo('Dashboard') },
        ...NAV_TABS.map((tab) => ({ label: tab.label, icon: getTabIcon(tab.route), action: () => navigateTo(tab.route) })),
        { label: 'Garden Health', icon: 'shield', action: () => navigateTo('GardenHealth') },
        { label: 'Satellite Map', icon: 'map', action: () => navigateTo('FarmSatellite') },
        { label: 'Beta Feedback', icon: 'message-square', action: feedback },
    ];
    const tabs = [{ label: 'Overview', route: 'Dashboard' }, ...NAV_TABS];
    return <>
        <View dataSet={{ noprintid: true }} style={[styles.bar, { minHeight: (isPhone ? 52 : 56) + insets.top, paddingTop: insets.top,
            paddingLeft: Math.max(gutter, insets.left), paddingRight: Math.max(gutter, insets.right) }]}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.iconBtn}
                onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('FarmPlanList')}>
                <BotanicalIcon name="arrow-left" color={Colors.textPrimary} />
            </TouchableOpacity>
            <Brand navigation={navigation} small={isPhone || width < 1320} />
            {isCompact ? <Pressable style={[e.line, e.flex]} accessibilityRole="button"
                accessibilityLabel={'Navigation menu, ' + activeLabel} aria-expanded={menuOpen} accessibilityState={{ expanded: menuOpen }}
                onPress={() => setMenuOpen(true)}>
                <Text numberOfLines={1} style={styles.current}>{activeLabel}</Text>
                <BotanicalIcon name="chevron-down" color={Colors.primaryGreen} />
            </Pressable> : <View accessibilityRole="tablist" style={styles.tabs}>
                {tabs.map(({ label, route }) => {
                    const selected = route === resolvedActive;
                    return <Pressable accessibilityRole="tab" aria-selected={selected} accessibilityState={{ selected }} key={route}
                        onPress={() => navigateTo(route)}
                        style={({ pressed, hovered }) => [styles.tab, (pressed || hovered) && e.highlight, selected && styles.selected]}>
                        <Text style={[styles.tabText, selected && styles.selectedText]}>{label}</Text>
                    </Pressable>;
                })}
            </View>}
            {!isPhone && <Link icon="message-square" iconOnly={width < 1500} label="Beta Feedback" onPress={feedback} />}
            {rightAction}
            {!isPhone && !isSatelliteActive && <Link label="Open satellite map" icon="map" iconOnly onPress={() => navigateTo('FarmSatellite')} />}
            {!isPhone && <Link icon="more-horizontal" iconOnly label="More options" onPress={() => setMenuOpen(true)} />}
        </View>
        {menuOpen && <ActionMenu title="Navigation" items={menu} close={() => setMenuOpen(false)} />}
        {bottomNavNode && Platform.OS === 'web' && _createPortal && typeof document !== 'undefined'
            ? _createPortal(bottomNavNode, document.body) : bottomNavNode}
    </>;
}

const styles = StyleSheet.create({
    bar: { flexDirection: 'row', alignItems: 'center', backgroundColor: Colors.canvas,
        borderBottomWidth: 1, borderColor: Colors.borderDecorative, zIndex: 100 },
    iconBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
    current: { ...T.action, color: Colors.textPrimary, flexShrink: 1 },
    tabs: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignSelf: 'stretch' },
    tab: { paddingHorizontal: 10, minHeight: 44, minWidth: 44, borderBottomWidth: 3, borderColor: 'transparent', justifyContent: 'center' },
    tabText: { ...T.action, color: Colors.textSecondary },
    selected: { borderColor: Colors.primaryGreen, backgroundColor: Colors.surface },
    selectedText: { color: Colors.primaryGreen },
    bottomNavBar: { position: Platform.OS === 'web' ? 'fixed' : 'absolute', bottom: 0, left: 0, right: 0,
        flexDirection: 'row', backgroundColor: Colors.surface, borderTopWidth: 1, borderColor: Colors.borderDecorative, zIndex: 95 },
    bottomNavItem: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 },
    bottomNavLabel: { ...T.caption, color: Colors.textSecondary },
    bottomNavLabelActive: { color: Colors.primaryGreen, fontFamily: T.action.fontFamily },
    bottomNavDot: { position: 'absolute', top: 0, height: 3, width: 32, backgroundColor: Colors.primaryGreen },
});
