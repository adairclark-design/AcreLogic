import { photos, PhotoPanel } from '../components/ui/FieldPhoto';
import React, { useCallback, useState, useRef } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
    View, Text, StyleSheet,
    Animated
} from 'react-native';
import {
    PlanColors as Colors, PlanType as TypeScale,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { ActionMenu, ActionButton } from '../components/ui';
import { calculateFarmYield, buildWeeklyBoxSchedule, harvestTerm } from '../services/yieldCalculator';
import { generateFullCalendar } from '../services/calendarGenerator';
import { exportPDF, exportCalendarCSV, exportYieldCSV, exportExcel } from '../services/exportService';
import { fetchOrganicPrice } from '../services/climateService';
import { loadBlocksForPlan, loadBlockBeds, loadActualHarvests } from '../services/persistence';
import GlobalNavBar from '../components/GlobalNavBar';
import AIAdvisorWidget from '../components/AIAdvisorWidget';

import { Ledger, Workspace, m } from '../components/ui/Market';
import { Link, e } from '../components/ui/Entry';
import { CropIdentity } from '../components/ui/PlanLayout';

const amount = n => '$' + fmtNum(n);
const range = (low, high) => low === high ? fmtNum(high) : fmtNum(low) + '–' + fmtNum(high);
function output(list) {
    const total = (key, fallback) => list.reduce((sum, est) => sum + (est[key] ?? est[fallback] ?? 0), 0);
    const lbs = range(total('yield_lbs_low', 'estimated_yield_lbs'), total('yield_lbs_high', 'estimated_yield_lbs'));
    const bunches = total('yield_bunches_high', 'estimated_yield_bunches');
    return lbs + ' lb' + (bunches ? ' / ' + range(total('yield_bunches_low', 'estimated_yield_bunches'), bunches) + ' bunches' : '');
}

export default function YieldSummaryScreen({ navigation, route }) {
    const reducedMotion = useReducedMotion();
    const { farmProfile = {}, planId, bedSuccessions: routeSuccs = null } = route?.params ?? {};

    const [menu, setMenu] = useState(false);
    const [failure, setFailure] = useState(null);
    const [beds, setBeds] = useState([]);
    const [yieldData, setYieldData] = useState(null);
    const [calendarEntries, setCalendarEntries] = useState([]);
    const [loading, setLoading] = useState(true);
    const [exporting, setExporting] = useState(false);
    const [csaMemberCount] = useState(20);
    const [csaStartDate] = useState('');
    const [livePrices, setLivePrices] = useState({});
    const [, setActualHarvests] = useState([]);

    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(20)).current;

    useFocusEffect(useCallback(() => {
        setFailure(null);
        setLoading(true);
        computeYield();
    }, [planId]));

    const computeYield = async () => {
        try {
            // MULTI-BLOCK AGGREGATION — strictly scoped to this plan (empty plans stay empty)
            const baseBlocks = planId ? loadBlocksForPlan(planId) : [];

            let allBeds = [];
            if (routeSuccs && Object.keys(routeSuccs).length > 0) {
                allBeds = Object.entries(routeSuccs).map(([num, succs]) => ({
                    bed_number: parseInt(num),
                    block_id: 'legacy_workspace',
                    block_name: 'Workspace',
                    global_id: `Workspace - Bed ${num}`,
                    bed_label: `Bed ${num}`,
                    successions: succs,
                }));
            } else {
                baseBlocks.forEach(block => {
                    const blockBeds = loadBlockBeds(block.id);
                    Object.entries(blockBeds).forEach(([bedNum, bData]) => {
                        const succs = Array.isArray(bData) ? bData : (bData.successions ?? []);
                        if (succs.length > 0) {
                            const bedIdx = parseInt(bedNum) - 1;
                            const bed_length_ft = Array.isArray(block.customBedLengths) && block.customBedLengths.length > 0
                                ? (block.customBedLengths[bedIdx] ?? block.bedLengthFt ?? 100)
                                : (block.bedLengthFt ?? 100);

                            allBeds.push({
                                bed_number: parseInt(bedNum),
                                block_id: block.id,
                                block_name: block.name,
                                global_id: `${block.name} - Bed ${bedNum}`,
                                bed_label: `Bed ${bedNum}`,
                                bed_length_ft,
                                bedLengthFt: bed_length_ft,
                                successions: succs,
                            });
                        }
                    });
                });
            }

            const [yields, calendar] = await Promise.all([
                calculateFarmYield(allBeds, farmProfile),
                generateFullCalendar(allBeds, farmProfile),
            ]);

            setBeds(allBeds);
            setYieldData(yields);
            setCalendarEntries(calendar);
            setActualHarvests(loadActualHarvests(planId ?? null));

            const cropNames = Object.values(yields.byCrop ?? {}).map(c => c.crop_name).filter(Boolean);
            fetchPricesInBackground(cropNames);

            animateTiming(fadeAnim, { toValue: 1, duration: DURATION.hero }, reducedMotion);
            animateTiming(slideAnim, { toValue: 0, duration: DURATION.hero }, reducedMotion);
        } catch (err) {
            setFailure('Could not load yields. Please reopen this plan.');
            fadeAnim.setValue(1);
            slideAnim.setValue(0);
        } finally {
            setLoading(false);
        }
    };

    const fetchPricesInBackground = async (cropNames) => {
        const results = {};
        await Promise.allSettled(
            cropNames.map(async name => {
                try {
                    const data = await fetchOrganicPrice(name);
                    if (data?.price_per_lb) results[name] = data;
                } catch { /* ignore network error */ }
            })
        );
        if (Object.keys(results).length > 0) setLivePrices(results);
    };

    const handleExportPDF = async () => { if (!yieldData) return; setExporting(true); try { await exportPDF(farmProfile, calendarEntries, yieldData, routeSuccs || {}); } catch (e) { setFailure(e.message || 'Export failed. Please try again.'); } finally { setExporting(false); } };
    const handleExportCalendarCSV = async () => { setExporting(true); try { await exportCalendarCSV(calendarEntries); } catch (e) { setFailure(e.message || 'Export failed. Please try again.'); } finally { setExporting(false); } };
    const handleExportYieldCSV = async () => { if (!yieldData) return; setExporting(true); try { await exportYieldCSV(yieldData); } catch (e) { setFailure(e.message || 'Export failed. Please try again.'); } finally { setExporting(false); } };
    const handleExportExcel = async () => { if (!yieldData) return; setExporting(true); try { await exportExcel(farmProfile, calendarEntries, yieldData, routeSuccs || {}, beds); } catch (e) { setFailure(e.message || 'Export failed. Please try again.'); } finally { setExporting(false); } };

    const totals = yieldData?.totals ?? {};
    const topCrops = totals.top_crops_by_revenue ?? [];
    const byBed = yieldData?.byBed ?? {};
    const byCrop = yieldData?.byCrop ?? {};

    const blockRevenues = {};
    if (yieldData?.byBed) {
        Object.values(yieldData.byBed).forEach(bedEstimates => {
            if (!bedEstimates.length) return;
            const bName = bedEstimates[0].block_name || 'My Farm';
            const bRev = bedEstimates.reduce((s, e) => s + (e.gross_revenue_mid ?? 0), 0);
            blockRevenues[bName] = (blockRevenues[bName] || 0) + bRev;
        });
    }
    const sortedBlocks = Object.entries(blockRevenues).sort((a, b) => b[1] - a[1]);
    const maxBlockRevenue = Math.max(...sortedBlocks.map(b => b[1]), 1);

    const allEstimates = Object.values(byBed).flat();
    buildWeeklyBoxSchedule(allEstimates, csaMemberCount, csaStartDate || null);





    const actions = [
        { label: 'Export as PDF', icon: 'file-text', action: handleExportPDF },
        { label: 'Export to Excel', icon: 'bar-chart-2', action: handleExportExcel },
        { label: 'Export tasks (CSV)', icon: 'calendar', action: handleExportCalendarCSV },
        { label: 'Export yield (CSV)', icon: 'download', action: handleExportYieldCSV },
    ];
    const fallbackBeds = beds.length
        ? Object.fromEntries(beds.map((bed, i) => [i + 1, bed.successions]))
        : routeSuccs || {};
    const goForecast = () => navigation.navigate('HarvestForecast', { farmProfile, planId, beds, bedSuccessions: fallbackBeds });
    const sortedBeds = Object.entries(byBed).filter(([, list]) => list.length)
        .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
    return <View style={m.page}>
        <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={planId} activeRoute="YieldSummary" />
        <Workspace maxWidth={1280}>
            <View style={m.toolbar}>
                <Text accessibilityRole="header" style={[e.title, e.flex]}>Season yield</Text>
                <ActionButton variant="plan" icon="download" label={exporting ? 'Exporting…' : 'Export'}
                    disabled={loading || exporting || !yieldData} onPress={() => { setFailure(null); setMenu(true); }} />
            </View>
            {menu && <ActionMenu title="Export farm data" items={actions} close={() => setMenu(false)} />}
            {failure && <Text accessibilityRole="alert" style={m.note}>{failure}</Text>}
            {loading ? <Text style={e.body}>Calculating farm yields…</Text> :
                <Animated.ScrollView style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}
                    contentContainerStyle={styles.scroll}>
                    <PhotoPanel source={photos.crate}>
                        <Text style={e.body}>{farmProfile?.region || farmProfile?.address || 'Farm plan'} · Estimated organic wholesale sales</Text>
                        <Text style={styles.total}>{amount(totals.total_revenue_low)} – {amount(totals.total_revenue_high)}</Text>
                        <Text style={e.label}>{fmtNum(totals.total_yield_lbs)} lb · {amount(totals.total_revenue_mid)} midpoint</Text>
                        <Text style={e.caption}>{calendarEntries.length} actions · About {fmtNum(totals.total_households_served)} families per harvest</Text>
                        <View style={m.wrap}>
                            <Link icon="calendar" label="Harvest forecast" onPress={goForecast} />
                            <Link icon="book-open" label="Field journal" onPress={() => navigation.navigate('FieldJournal', { farmProfile, planId })} />
                            <Link icon="target" label="Revenue goal" onPress={() => navigation.navigate('RevenuePlanner', { farmProfile, planId })} />
                        </View>
                    </PhotoPanel>
                    <Text style={e.title}>Revenue by block</Text>
                    <View style={e.sheet}>
                        {!sortedBlocks.length && <Text style={e.body}>No crops assigned yet.</Text>}
                        {sortedBlocks.map(([name, value]) => <View key={name} style={e.row}>
                            <Text style={[e.label, e.flex]}>{name}</Text>
                            <View style={[e.flex, styles.track]}><View style={[styles.fill, { width: (100 * value / maxBlockRevenue) + '%' }]} /></View>
                            <Text style={m.value}>{amount(value)}</Text>
                        </View>)}
                    </View>
                    <Text style={e.title}>Top crops by revenue</Text>
                    {!topCrops.length ? <Text style={e.body}>Plant crops to see estimates.</Text> :
                        <Ledger compact={[2, 3]} labels={['Crop', 'Harvest', 'Beds', 'Price per lb', 'Revenue range']}
                            widths={['30%', '22%', '9%', '16%', '23%']} alignEnd={[1, 2, 3, 4]} rows={topCrops}
                            rowKey={crop => crop.crop_id} cells={crop => {
                                const live = livePrices[crop.crop_name];
                                return [
                                    <CropIdentity crop={{ cropId: crop.crop_id, cropName: crop.crop_name, variety: crop.crop_variety }} />,
                                    output(allEstimates.filter(est => est.crop_id === crop.crop_id)), crop.bed_slots,
                                    '$' + (live?.price_per_lb ?? crop.price_per_lb ?? 0).toFixed(2) + (live ? ' live' : ' est.'),
                                    <View><Text style={m.value}>{amount(crop.total_revenue_mid)}</Text>
                                        <Text style={e.caption}>{amount(crop.total_revenue_low)}–{amount(crop.total_revenue_high)}</Text></View>,
                                ];
                            }} />}
                    {Object.entries(yieldData?.byBed ?? {}).some(([, list]) => list.length > 0) && <>
                        <Text style={e.title}>Harvest plan by bed</Text>
                        {sortedBeds.map(([id, list]) => <View key={id} style={e.sheet}>
                            <View style={e.row}>
                                <Text style={[e.label, e.flex]}>{id}</Text>
                                <Text style={m.value}>{amount(list.reduce((sum, item) => sum + (item.gross_revenue_mid ?? 0), 0))}</Text>
                            </View>
                            {list.map((est, i) => <View key={i} style={[m.rule, styles.row]}>
                                <View style={e.flex}>
                                    <Text style={e.label}>{[est.crop_name, est.crop_variety, est.coverage_fraction !== undefined && fractionLabel(est.coverage_fraction)].filter(Boolean).join(' · ')}</Text>
                                    <Text style={e.body}>{output([est])}{est.harvest_count > 1 ? ' · ' + est.harvest_count + ' ' + harvestTerm(est.category, est.harvest_count) : ''}</Text>
                                </View>
                                <Text style={m.value}>{amount(est.gross_revenue_mid)}</Text>
                            </View>)}
                        </View>)}
                    </>}
                </Animated.ScrollView>}
        </Workspace>
        {!menu && <AIAdvisorWidget farmProfile={farmProfile} selectedCrops={Object.keys(byCrop).map(id => byCrop[id]?.crop_name).filter(Boolean)} bedSuccessions={routeSuccs} />}
    </View>;
}

function fractionLabel(f) {
    if (f <= 0.26) return '¼ bed';
    if (f <= 0.51) return '½ bed';
    if (f <= 0.76) return '¾ bed';
    return 'full bed';
}

function fmtNum(n) { return Math.round(n ?? 0).toLocaleString(); }

const styles = StyleSheet.create({
    scroll: { gap: 16, paddingBottom: 96 },
    total: { ...TypeScale.metric, color: Colors.primaryGreen },
    row: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingTop: 12 },
    track: { height: 6, borderRadius: 3, backgroundColor: Colors.inset },
    fill: { height: 6, borderRadius: 3, backgroundColor: Colors.primaryGreen },
});
