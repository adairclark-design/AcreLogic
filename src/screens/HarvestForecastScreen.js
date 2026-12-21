import { photos, PhotoPanel } from '../components/ui/FieldPhoto';
import React, { useState, useRef, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
    View, Text, StyleSheet,
    Animated,
} from 'react-native';
import {
    PlanColors as Colors, PlanType as TypeScale,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { ActionButton } from '../components/ui';
import { calculateFarmYield, buildMonthlyForecast } from '../services/yieldCalculator';
import GlobalNavBar from '../components/GlobalNavBar';
import { Workspace, Expand, Ledger, m } from '../components/ui/Market';
import { e } from '../components/ui/Entry';
import { CropIdentity } from '../components/ui/PlanLayout';

const EMPTY = {};
function fmtNum(n) {
    return n?.toLocaleString?.() ?? String(n ?? 0);
}

export default function HarvestForecastScreen({ navigation, route }) {
    const reducedMotion = useReducedMotion();

    const { farmProfile = EMPTY, bedSuccessions = EMPTY, beds } = route?.params ?? {};

    const [months, setMonths] = useState([]);
    const [loading, setLoading] = useState(true);
    const [expanded, setExpanded] = useState({});

    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(18)).current;

    const buildForecast = useCallback(async () => {
        setLoading(true);
        try {
            const allBeds = beds ?? Object.entries(bedSuccessions).map(([num, succs]) => ({
                bed_number: parseInt(num),
                successions: succs,
            }));
            const yieldData = await calculateFarmYield(allBeds, farmProfile);
            const allEstimates = Object.values(yieldData.byBed ?? {}).flat();
            const monthData = buildMonthlyForecast(allEstimates);
            setMonths(monthData);
            if (monthData.length > 0) {
                setExpanded(prev => (Object.keys(prev).length > 0 ? prev : { [monthData[0].month_key]: true }));
            }
            animateTiming(fadeAnim, { toValue: 1, duration: DURATION.hero }, reducedMotion);
            animateTiming(slideAnim, { toValue: 0, duration: DURATION.hero }, reducedMotion);
        } catch (e) {
            console.error('[HarvestForecast]', e);
        } finally {
            setLoading(false);
        }
    }, [beds, bedSuccessions, farmProfile, fadeAnim, slideAnim, reducedMotion]);

    useFocusEffect(useCallback(() => {
        buildForecast();
    }, [buildForecast]));

    const maxRevenue = Math.max(...months.map(m => m.total_revenue), 1);
    const totalSeasonLbs = months.reduce((s, m) => s + m.total_lbs, 0);
    const totalSeasonRevenue = months.reduce((s, m) => s + m.total_revenue, 0);

    const toggle = (key) => setExpanded(prev => ({ ...prev, [key]: !prev[key] }));

    const zipLabel = farmProfile?.zip ?? farmProfile?.zipCode ?? null;
    const todayLabel = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });


    return <View style={m.page}>
        <GlobalNavBar navigation={navigation} farmProfile={farmProfile}
            planId={route?.params?.planId ?? farmProfile?.planId ?? null} activeRoute="YieldSummary" />
        <Workspace maxWidth={1200}>
            <View style={m.toolbar}>
                <View style={e.flex}>
                    <Text accessibilityRole="header" style={e.title}>Harvest forecast</Text>
                    <Text style={e.caption}>{[todayLabel, zipLabel && 'ZIP ' + zipLabel].filter(Boolean).join(' · ')}</Text>
                </View>
            </View>
            {loading ? <Text style={e.body}>Building your forecast…</Text> : !months.length ?
                <View style={e.sheet}>
                    <Text style={e.label}>No forecast yet</Text>
                    <Text style={e.body}>Assign crops to beds to see projected harvests.</Text>
                    <ActionButton variant="plan" label="Back to workspace" onPress={() => navigation.goBack()} />
                </View> :
                <Animated.ScrollView style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }} contentContainerStyle={m.scroll}>
                    <PhotoPanel source={photos.crate}>
                        <Text style={e.body}>Estimated season total</Text>
                        <Text style={styles.total}>{fmtNum(totalSeasonLbs)} lb · ${fmtNum(totalSeasonRevenue)}</Text>
                        <Text style={e.caption}>{months.length} active {months.length === 1 ? 'month' : 'months'} · {months.reduce((sum, month) => sum + month.harvest_count, 0)} harvests</Text>
                        {months.map(month => <View style={e.row} key={month.month_key}>
                            <Text style={styles.month}>{month.month_label}</Text>
                            <View style={[e.flex, styles.track]}><View style={[styles.bar, { width: (100 * month.total_revenue / maxRevenue) + '%' }]} /></View>
                            <Text style={m.value}>${fmtNum(month.total_revenue)}</Text>
                        </View>)}
                    </PhotoPanel>
                    {months.map(month => <Expand key={month.month_key} open={!!expanded[month.month_key]} toggle={() => toggle(month.month_key)}
                        title={month.month_label + ' · ' + fmtNum(month.total_lbs) + ' lb · ' + month.harvest_count + (month.harvest_count === 1 ? ' harvest' : ' harvests')}>
                        {month.crop_breakdown.map(crop => <View style={e.row} key={crop.name}>
                            <Text style={[e.label, e.flex]}>{crop.name}</Text>
                            <Text style={e.body}>{crop.cuts} {crop.cuts === 1 ? 'harvest' : 'harvests'} · {fmtNum(crop.lbs)} lb</Text>
                        </View>)}
                        <Ledger compact={[3, 4]} labels={['Week of', 'Crop', 'Bed and succession', 'Harvest', 'Quantity']}
                            widths={['16%', '30%', '26%', '14%', '14%']} alignEnd={[3, 4]}
                            rows={month.weeks.flatMap(w => w.items.map(item => ({ ...item, date: w.week_label })))}
                            rowKey={(_, i) => i} cells={item => [item.date,
                                <CropIdentity crop={{ cropId: item.crop_id, cropName: item.crop_name, variety: item.variety }} />,
                                [item.bed, item.succession && 'Round ' + item.succession].filter(Boolean).join(' · ') || '—',
                                item.cut_number + ' of ' + item.harvest_count, fmtNum(item.lbs_this_harvest) + ' lb']} />
                    </Expand>)}
                </Animated.ScrollView>}
        </Workspace>
    </View>;
}

const styles = StyleSheet.create({
    total: { ...TypeScale.metric, color: Colors.primaryGreen },
    month: { ...TypeScale.caption, width: 108, color: Colors.textSecondary },
    track: { height: 8, borderRadius: 4, backgroundColor: Colors.inset },
    bar: { height: 8, borderRadius: 4, backgroundColor: Colors.primaryGreen },
});
