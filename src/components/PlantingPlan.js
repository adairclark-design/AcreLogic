import React, { useRef } from 'react';
import { Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Layout, PlanColors as C, PlanType as T } from '../theme';
import { PlanToolbar, ResponsiveGrid, ScreenContainer } from './ui';
import { Notice, ReportBody, s } from './ui/PlanLayout';
import ActionCalendar, { extractEvents } from './ActionCalendar';
import SeedShoppingList from './SeedShoppingList';
import YieldForecast from './YieldForecast';
import PlanCropCard, { seasonAxis } from './PlanCropCard';

export default function PlantingPlan({
    crops, plan, calendarCrops = crops, calendarProfile, priceProfile, beds,
    view, onView, onBack, onHome, onLocation, onReset, exports, onRemove, undo, onUndo,
}) {
    const { width } = useWindowDimensions();
    const offsets = useRef({});
    const [purchased, setPurchased] = React.useState(new Set());
    const gutter = width < 360 ? 12 : width < Layout.phone ? 16 : width < Layout.compactNav ? 32 : 48;
    const year = String(calendarProfile?.last_frost_date || '').match(/^[0-9]{4}/)?.[0];
    const address = calendarProfile?.address;
    const zip = calendarProfile?.zip || calendarProfile?.zipCode || address?.match(/\b\d{5}\b/)?.[0];
    const context = [
        zip || address, 'Family of ' + plan.familySize, crops.length + (crops.length === 1 ? ' crop' : ' crops'),
        plan.coveragePct != null && plan.coveragePct !== 100 && plan.coveragePct + '% goal',
        beds != null && beds + (beds === 1 ? ' bed' : ' beds'), width < Layout.phone && year,
    ].filter(Boolean);
    const more = [
        { icon: 'map-pin', label: 'Edit location', action: onLocation, detail: address },
        { icon: 'message-square', label: 'Beta feedback', action: () => Linking.openURL('https://tally.so/r/68WBDA') },
    ];
    if (onReset) more.push({ icon: 'rotate-ccw', label: 'Start over', danger: true, action: onReset });
    const intro = (
        <>
            {!calendarProfile && view !== 'calendar' && <Notice>Add a location for exact planting dates.</Notice>}
            {!!plan.unsupportedCrops?.length && <Notice warning>No quantity data for {plan.unsupportedCrops.join(', ')}.</Notice>}
            {!crops.length && <Notice>Edit your plan to choose crops.</Notice>}
        </>
    );
    const axis = view === 'cards' ? seasonAxis(crops) : null;
    const sowingIds = view === 'seeds' && calendarProfile
        ? new Set(extractEvents(calendarCrops, calendarProfile.first_frost_date)
            .filter(e => e.type === 'indoor' || e.type === 'sow').map(e => e.cropId))
        : null;
    return (
        <ScreenContainer backgroundColor={C.canvas} edges={['top','bottom','left','right']}>
            <PlanToolbar {...{ view, onView, onBack, more, exports, year, context, gutter }} home={onHome} />
            <View style={[s.flex, { paddingHorizontal: gutter }]}>
                {view === 'calendar' ? (
                    <ActionCalendar crops={calendarCrops} gardenProfile={calendarProfile} intro={intro} offsets={offsets} />
                ) : view === 'seeds' ? (
                    <SeedShoppingList purchased={purchased} setPurchased={setPurchased} crops={crops} sowingIds={sowingIds} intro={intro} offsets={offsets} />
                ) : view === 'yield' ? (
                    <YieldForecast crops={crops} gardenProfile={priceProfile} intro={intro} offsets={offsets} />
                ) : (
                    <ReportBody view="cards" intro={intro} offsets={offsets}>
                        <ResponsiveGrid items={crops} keyExtractor={item => item.cropId}
                            minItemWidth={390} maxColumns={Math.max(1, Math.min(crops.length, 3))}
                            gap={16} style={crops.length === 1 && styles.single}
                            renderItem={(item, itemWidth) => <PlanCropCard item={item} axis={axis} width={itemWidth}
                                spacePlan={beds != null} onRemove={onRemove} />} />
                        {beds != null && <Notice>There are {beds} beds available. Assign the crops to beds to check what fits.</Notice>}
                        <Notice>Estimates use average household consumption and typical backyard yields. Sun, weather, soil, seed age and family preferences affect results. Crops marked [est.] use similar varieties.</Notice>
                    </ReportBody>
                )}
            </View>
            {!!undo && <View style={styles.toast} accessibilityLiveRegion="polite">
                <Text style={[s.flex, T.body, { color: C.textPrimary }]}>Removed {undo.name}</Text>
                <Pressable accessibilityRole="button" onPress={onUndo} style={styles.undo}>
                    <Text style={[T.action, { color: C.textPrimary }]}>Undo</Text>
                </Pressable>
            </View>}
        </ScreenContainer>
    );
}

const styles = StyleSheet.create({
    single: { width: '100%', maxWidth: 640, alignSelf: 'center' },
    toast: { ...s.row, paddingHorizontal: 16, backgroundColor: C.deepForest },
    undo: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
});
