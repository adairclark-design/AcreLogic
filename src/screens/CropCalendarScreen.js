import FrostWindow from '../components/ui/FrostWindow';
import { useWindowDimensions } from 'react-native';
import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { View, Text, StyleSheet, ScrollView, Platform } from 'react-native';
import { PlanColors as Colors, PlanType as TypeScale } from '../theme';
import { Choice, Ledger, Workspace, m } from '../components/ui/Market';
import { Link, e } from '../components/ui/Entry';
import { ActionMenu } from '../components/ui';
import { CropIdentity, Operation } from '../components/ui/PlanLayout';
import { generateBedCalendar } from '../services/calendarGenerator';
import { loadBlocksForPlan, loadBlockBeds } from '../services/persistence';
import GlobalNavBar from '../components/GlobalNavBar';
import cropData from '../data/crops.json';
import { formatSeedVolume } from '../utils/seedVolumeConverter';

const operation = { seed_start: 'indoor', direct_seed: 'sow', buy_starts: 'buy_starts', transplant: 'transplant', harvest: 'harvest' };
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function parseISO(d) {
    if (!d) return null;
    if (d instanceof Date) return d;
    if (d.length <= 10) {
        const [y, m, day] = d.split('-').map(Number);
        return new Date(y, m - 1, day);
    }
    return new Date(d);
}

function startOfWeek(d) {
    const x = new Date(d), day = x.getDay();
    x.setDate(x.getDate() - (day === 0 ? 6 : day - 1));
    return x;
}

function isoDate(d) { return d.toISOString().split('T')[0]; }
function weekLabel(d) { return `Week of ${MONTH_NAMES[d.getMonth()].slice(0, 3)} ${d.getDate()}`; }

function groupEvents(events) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const msPerDay = 1000 * 60 * 60 * 24;

    const mm = new Map();

    for (const ev of events) {
        if (!ev.date) continue;
        const diffDaysVal = Math.round((ev.date - today) / msPerDay);

        let sectionKey, sectionLabel, weekKey, weekLbl, sectionIcon;

        if (diffDaysVal < 0) {
            sectionKey   = '00_overdue';
            sectionLabel = 'OVERDUE / ACT NOW';
            sectionIcon  = 'alert-triangle';
            weekKey      = '00_w';
            weekLbl      = 'Past Due Events';
        } else if (diffDaysVal <= 7) {
            sectionKey   = '01_this_week';
            sectionLabel = 'THIS WEEK';
            sectionIcon  = 'map-pin';
            weekKey      = '01_w';
            weekLbl      = 'Next 7 days';
        } else if (diffDaysVal <= 14) {
            sectionKey   = '02_next_week';
            sectionLabel = 'NEXT WEEK';
            sectionIcon  = 'calendar';
            weekKey      = '02_w';
            weekLbl      = '8 to 14 days out';
        } else {
            sectionKey   = ev.monthKey;
            sectionLabel = ev.monthLabel;
            sectionIcon  = null;
            weekKey      = ev.weekKey;
            weekLbl      = ev.weekLabel;
        }

        if (!mm.has(sectionKey)) {
            mm.set(sectionKey, { monthLabel: sectionLabel, sectionKey, sectionIcon, wm: new Map() });
        }
        const m = mm.get(sectionKey);
        if (!m.wm.has(weekKey)) {
            m.wm.set(weekKey, { weekLabel: weekLbl, weekKey, events: [] });
        }
        m.wm.get(weekKey).events.push(ev);
    }

    return [...mm.values()]
        .sort((a, b) => a.sectionKey.localeCompare(b.sectionKey))
        .map(m => ({
            monthLabel:  m.monthLabel,
            sectionKey:  m.sectionKey,
            sectionIcon: m.sectionIcon,
            isHighlight: m.sectionKey.startsWith('0'),
            weeks: [...m.wm.values()].sort((a, b) => a.weekKey.localeCompare(b.weekKey)),
        }));
}

// ─── Farm Trays ───────────────────────────────────────────────────────────────
function recommendTrayFarm(cropData) {
    if (!cropData) return null;
    const cat = cropData.category ?? '';
    if (cat === 'Cucurbit')
        return { type: 'tray', cells: 50, label: '50-cell flat' };
    if (['Nightshade', 'Specialty', 'Fruit'].includes(cat))
        return { type: 'tray', cells: 72, label: '72-cell flat' };
    if (['Allium'].includes(cat))
        return { type: 'tray', cells: 288, label: '288-cell flat' };
    return { type: 'tray', cells: 128, label: '128-cell flat' };
}

function traysNeeded(plants, tray) {
    const seedsToSow = Math.ceil(plants * 1.20); // 20% buffer for germ and pest loss
    return tray.type === 'pot' ? seedsToSow : Math.ceil(seedsToSow / (tray.cells ?? 128));
}

/**
 * consolidateWeeklyEvents
 * ───────────────────────────────────────────────────────────────────
 * Merges events that share the same week + event type + crop name + variety
 * into a single consolidated card with summed seed/plant counts.
 * Preserves a `mergedBeds` array so the card can list all source locations.
 */
function consolidateWeeklyEvents(events) {
    // Key: weekKey || type || cropName || variety (all 4 must match)
    const keyFor = ev =>
        `${ev.weekKey}||${ev.type}||${ev.cropName}||${ev.cropVariety ?? ''}`;

    const groups = new Map();

    for (const ev of events) {
        const key = keyFor(ev);
        if (!groups.has(key)) {
            // First occurrence — seed the group with a copy and start mergedBeds list
            groups.set(key, {
                ...ev,
                mergedBeds: [{ blockName: ev.blockName, bed_label: ev.bed_label }],
            });
        } else {
            const g = groups.get(key);
            // Sum numeric fields
            g.plants         = (g.plants ?? 0)         + (ev.plants ?? 0);
            g.totalSeeds     = (g.totalSeeds ?? 0)     + (ev.totalSeeds ?? 0);
            g.seed_amount_oz = (g.seed_amount_oz ?? 0) + (ev.seed_amount_oz ?? 0);
            // Use the earliest event date so the card sorts to the right slot
            if (ev.date < g.date) g.date = ev.date;
            // Propagate boolean flags with OR
            g.wasRebased        = g.wasRebased        || ev.wasRebased;
            g.rescuedViaNursery = g.rescuedViaNursery || ev.rescuedViaNursery;
            // Track each source bed
            g.mergedBeds.push({ blockName: ev.blockName, bed_label: ev.bed_label });
        }
    }

    // After merging, recalculate tray counts with the summed plant count
    return [...groups.values()].map(ev => {
        if (ev.type === 'seed_start' && ev.tray && ev.plants) {
            ev.traysCount = traysNeeded(ev.plants, ev.tray);
        }
        return ev;
    });
}

// ─── Tray Options (full commercial market garden menu) ────────────────────────
const TRAY_OPTIONS = [
    { type: 'pot',   cells: 1,   label: '4" Pots',                 iconName: 'box', note: 'Tomatoes, peppers, cucurbits' },
    { type: 'tray',  cells: 32,  label: '32-cell flat',            iconName: 'grid', note: 'Large starts, brassicas' },
    { type: 'tray',  cells: 50,  label: '50-cell flat',            iconName: 'grid', note: 'Cucurbits, squash' },
    { type: 'tray',  cells: 72,  label: '72-cell flat',            iconName: 'grid', note: 'Nightshades, standard' },
    { type: 'tray',  cells: 98,  label: '98-cell flat',            iconName: 'grid', note: 'Mid-size brassicas, kale' },
    { type: 'tray',  cells: 128, label: '128-cell flat',           iconName: 'grid', note: 'Lettuce, most crops' },
    { type: 'tray',  cells: 144, label: '144-cell flat',           iconName: 'grid', note: 'Herbs, medium crops' },
    { type: 'tray',  cells: 200, label: '200-cell flat',           iconName: 'grid', note: 'Basil, specialty greens' },
    { type: 'tray',  cells: 288, label: '288-cell flat',           iconName: 'grid', note: 'Alliums, onions, leeks' },
    { type: 'tray',  cells: 512, label: '512-cell flat',           iconName: 'grid', note: 'Micro starts, fine seeding' },
    { type: 'paper', cells: 264, label: 'Paper Pot (2" spacing)',  iconName: 'layers', note: 'Onions, scallions, spinach' },
    { type: 'paper', cells: 132, label: 'Paper Pot (4" spacing)',  iconName: 'layers', note: 'Salanova, beets, chard' },
    { type: 'paper', cells: 88,  label: 'Paper Pot (6" spacing)',  iconName: 'layers', note: 'Turnips, kohlrabi, larger' },
];

// ─── Components ───────────────────────────────────────────────────────────────

function Amount({ ev, selectedTray, onTrayChange }) {
    const [trayPickerOpen, setTrayPickerOpen] = useState(false);

    const seedsNeeded = ev.plants ? Math.ceil(ev.plants * 1.2) : 0;
    const computedTraysCount = selectedTray
        ? selectedTray.type === 'pot'
            ? seedsNeeded
            : Math.ceil(seedsNeeded / selectedTray.cells)
        : ev.traysCount;
    const trayUnit = selectedTray?.type === 'pot' ? 'pot' : 'tray';
    const trayUnitPlural = selectedTray?.type === 'pot' ? 'pots' : 'trays';


    const crop = ['direct_seed', 'transplant'].includes(ev.type) && cropData.crops?.find(c => c.id === ev.crop_id);
    const notes = [
        ev.type === 'direct_seed' && ev.seed_amount_label,
        ev.type === 'direct_seed' && ev.seed_amount_oz != null && formatSeedVolume(ev.seed_amount_oz, ev.crop_id, ev.crop_category),
        ev.type === 'harvest' && ev.dtm && ev.dtm + ' days to maturity',
        ev.plants > 0 && !['harvest', 'seed_start'].includes(ev.type) && ev.plants + ' plants',
        ev.type === 'seed_start' && seedsNeeded + ' seeds required',
        ev.jang_config_label,
        crop && crop.rows_per_30in_bed != null && crop.rows_per_30in_bed + ' rows',
        crop && crop.in_row_spacing_in != null && crop.in_row_spacing_in + '″ in-row',
        crop && crop.row_spacing_in != null && crop.row_spacing_in + '″ between rows',
    ].filter(Boolean);
    return <View style={e.copy}>
        <Text style={e.body}>{notes.join(' · ') || '—'}</Text>
        {ev.type === 'seed_start' && selectedTray && <>
            <Link icon="grid" label={selectedTray.label} onPress={() => setTrayPickerOpen(true)} />
            <Text style={e.label}>Sow {computedTraysCount} {computedTraysCount === 1 ? trayUnit : trayUnitPlural}</Text>
            {trayPickerOpen && <ActionMenu title="Choose a tray" close={() => setTrayPickerOpen(false)}
                items={TRAY_OPTIONS.map(opt => ({ label: opt.label, detail: opt.note,
                    icon: opt.label === selectedTray.label ? 'check' : opt.iconName, action: () => onTrayChange(opt) }))} />}
        </>}
    </View>;
}

function WeekSection({ week, traySelections, onTrayChange }) {
    const getWeeklyTraySummary = () => {
        const counts = {};
        week.events.forEach(ev => {
            if (ev.type === 'seed_start') {
                const trayKey = `${ev.weekKey}||${ev.cropName}||${ev.type}||${ev.cropVariety ?? ''}`;
                const chosenTray = traySelections[trayKey] ?? ev.tray;
                if (!chosenTray) return;

                const seedsNeeded = ev.plants ? Math.ceil(ev.plants * 1.2) : 0;
                const count = chosenTray.type === 'pot'
                    ? seedsNeeded
                    : Math.ceil(seedsNeeded / (chosenTray.cells || 128));

                if (counts[chosenTray.label]) {
                    counts[chosenTray.label] += count;
                } else {
                    counts[chosenTray.label] = count;
                }
            }
        });

        return Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .map(([label, qty]) => `${qty} × ${label}`)
            .join('  |  ');
    };

    const summary = getWeeklyTraySummary();


    return <View style={e.copy}>
        <Text dataSet={{ printheading: true }} style={e.label}>{week.weekLabel}</Text>
        {!!summary && <Text style={e.body}>{summary}</Text>}
        <Ledger compact={[0, 1]} rows={week.events} labels={['Date', 'Operation', 'Crop', 'Block and bed', 'Quantity and spacing']}
            widths={['12%', '17%', '24%', '19%', '28%']} rowKey={(ev, i) => ev.crop_id + '-' + i}
            cells={ev => {
                const key = [ev.weekKey, ev.cropName, ev.type, ev.cropVariety ?? ''].join('||');
                return [
                    ev.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
                    <View style={e.copy}>
                        {operation[ev.type] ? <Operation type={operation[ev.type]} /> : <Text style={e.label}>Sow cover</Text>}
                        {ev.rescuedViaNursery && ev.type === 'buy_starts' ? <Text style={e.caption}>Nursery only (late)</Text>
                            : ev.wasRebased && ['direct_seed', 'seed_start'].includes(ev.type) && <Text style={e.caption}>Shifted to today</Text>}
                    </View>,
                    <CropIdentity crop={{ cropId: ev.crop_id, cropName: ev.cropName, variety: ev.cropVariety }} />,
                    <View style={e.copy}>
                        {(ev.mergedBeds || [ev]).map((bed, i) => <Text key={i} style={e.body}>{bed.blockName} · {bed.bed_label}</Text>)}
                        {ev.mergedBeds?.length > 1 && <Text style={e.caption}>Consolidated</Text>}
                        {['direct_seed', 'transplant'].includes(ev.type) && ev.coverage_fraction !== undefined && <Text style={e.caption}>{fractionLabel(ev.coverage_fraction)}</Text>}
                    </View>,
                    <Amount ev={ev} selectedTray={traySelections[key] ?? ev.tray} onTrayChange={tray => onTrayChange(key, tray)} />,
                ];
            }} />
    </View>;
}

export default function CropCalendarScreen({ navigation, route }) {
    const { farmProfile = {}, planId, bedSuccessions, fromWorkspace } = route?.params ?? {};
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('planting'); // 'planting' | 'harvests'
    // ── Lifted tray selections: keyed by weekKey||cropName||type||variety ──────
    const [traySelections, setTraySelections] = useState({});
    const handleTrayChange = useCallback((key, tray) => {
        setTraySelections(prev => ({ ...prev, [key]: tray }));
    }, []);

    useFocusEffect(useCallback(() => {
        loadAndProcessEvents();
    }, [planId]));

    const loadAndProcessEvents = async () => {
        try {
            let allSuccessionsData = [];

            if (fromWorkspace && bedSuccessions) {
                // Called from generic workspace or older component
                allSuccessionsData = Object.entries(bedSuccessions).map(([bedNum, succs]) => ({
                    blockName: route?.params?.blockName || 'Current Block',
                    bed_number: parseInt(bedNum),
                    successions: succs
                }));
            } else {
                // The intended path via MegaMenuBar. Load all blocks!
                const allBlocks = loadBlocksForPlan(planId);
                const activeBlocks = planId ? allBlocks.filter(b => b.planId === planId) : allBlocks;
                
                for (const block of activeBlocks) {
                    const blockBeds = loadBlockBeds(block.id);
                    if (!blockBeds) continue;
                    
                    for (const [bedNumStr, bedData] of Object.entries(blockBeds)) {
                        if (bedData && Array.isArray(bedData.successions)) {
                            // Resolve per-bed length: prefer customBedLengths[idx] for tapered
                            // fields, then block scalar, then 100ft default.
                            const bedIdx = parseInt(bedNumStr) - 1; // customBedLengths is 0-indexed
                            const bedLengthFt = Array.isArray(block.customBedLengths) && block.customBedLengths.length > 0
                                ? (block.customBedLengths[bedIdx] ?? block.bedLengthFt ?? 100)
                                : (block.bedLengthFt ?? 100);

                            allSuccessionsData.push({
                                blockName: block.name || `Block ${block.id.slice(0, 4)}`,
                                bed_number: parseInt(bedNumStr),
                                bedLengthFt,
                                successions: bedData.successions
                            });
                        }
                    }
                }
            }

            // Standardize and generate event fragments
            let fullEventsList = [];
            for (const item of allSuccessionsData) {
                // Pass dynamic bedLengthFt into the generator for accurate plant count/seed weight math
                const entries = await generateBedCalendar(item.bed_number, item.successions, farmProfile, item.bedLengthFt || 50);
                
                for (const entry of entries) {
                    const dateObj = parseISO(entry.entry_date);
                    if (!dateObj) continue;
                    
                    const ws = startOfWeek(dateObj);
                    
                    fullEventsList.push({
                        ...entry,
                        date: dateObj,
                        type: entry.plan_entry_type,
                        blockName: item.blockName,
                        weekKey: isoDate(ws),
                        monthKey: `${ws.getFullYear()}-${String(ws.getMonth()).padStart(2, '0')}`,
                        monthLabel: `${MONTH_NAMES[ws.getMonth()]} ${ws.getFullYear()}`,
                        weekLabel: weekLabel(ws),
                        plants: entry.plant_count,
                        cropName: entry.crop_name,
                        cropVariety: entry.crop_variety,
                        dtm: entry.dtm || null,
                        seed_amount_label: entry.seed_amount_label,
                    });
                }
            }

            // Post-process Tray calculations on fullEventsList
            
            fullEventsList.forEach(ev => {
                if (ev.type === 'seed_start') {
                    const dbCrop = cropData.crops?.find(c => c.id === ev.crop_id);
                    if (dbCrop) {
                        ev.tray = recommendTrayFarm(dbCrop);
                        if (ev.plants && ev.tray) ev.traysCount = traysNeeded(ev.plants, ev.tray);
                    }
                }
            });

            // ─ Consolidate same-crop, same-week events into one card ───────────
            fullEventsList = consolidateWeeklyEvents(fullEventsList);

            fullEventsList.sort((a, b) => a.date - b.date);
            setEvents(fullEventsList);
        } catch (e) {
            console.error('CropCalendar load error', e);
        } finally {
            setLoading(false);
        }
    };

    // Filter by active tab BEFORE grouping week/month
    const filteredEvents = events.filter(e => {
        if (activeTab === 'harvests') {
            return e.type === 'harvest';
        } else if (activeTab === 'planting') {
            // Include starting, transplanting, direct sow, and cover crop
            return ['seed_start', 'direct_seed', 'buy_starts', 'transplant', 'cover_crop'].includes(e.type);
        }
        return true; 
    });

    const phone = useWindowDimensions().width < 720;
    const groupedEvents = groupEvents(filteredEvents);


    const list = [<FrostWindow key="season" profile={farmProfile} compact={phone} />];
    const sticky = [];
    const changes = [
        events.some(ev => ev.wasRebased) && 'Late plantings moved to today. Harvest and succession dates shifted too.',
        activeTab === 'planting' && events.some(ev => ev.rescuedViaNursery) && 'For missed sowing dates, buy starts near transplant time.',
    ].filter(Boolean);
    if (changes.length) list.push(<Text key="dates" style={m.note}>{changes.join(' ')}</Text>);
    groupedEvents.forEach(month => {
        sticky.push(list.length);
        list.push(<View key={month.sectionKey} style={styles.month} dataSet={{ printheading: true }}><Text style={styles.heading}>{month.monthLabel}</Text></View>);
        month.weeks.forEach(week => list.push(<WeekSection key={month.sectionKey + week.weekKey} week={week}
            traySelections={traySelections} onTrayChange={handleTrayChange} />));
    });
    return <View style={m.page}>
        <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={planId} activeRoute="CropCalendar"
            rightAction={Platform.OS === 'web' && <Link label="Print calendar" iconOnly icon="printer" onPress={() => window.print()} />} />
        <Workspace>
            <View style={m.toolbar}>
                <Text style={[e.title, e.flex]} accessibilityRole="header">Crop calendar</Text>
            </View>
            <View style={[m.wrap, styles.tabs]}>
                <Choice selected={activeTab === 'planting'} label="Planting (TP / DS)" onPress={() => setActiveTab('planting')} />
                <Choice selected={activeTab === 'harvests'} label="Harvests" onPress={() => setActiveTab('harvests')} />
            </View>
            {loading ? <Text style={e.body}>Loading events…</Text> : !groupedEvents.length ?
                <Text style={m.note}>No scheduled events here. Add crops to your beds or switch calendar views.</Text> :
                <ScrollView key={activeTab} stickyHeaderIndices={sticky} dataSet={{ printscroll: 'true' }} contentContainerStyle={m.scroll}>{list}</ScrollView>}
        </Workspace>
    </View>;
}

function fractionLabel(f) {
    if (f <= 0.26) return '¼ bed';
    if (f <= 0.51) return '½ bed';
    if (f <= 0.76) return '¾ bed';
    return 'full bed';
}

const styles = StyleSheet.create({
    tabs: { paddingBottom: 12 },
    month: { minHeight: 40, backgroundColor: Colors.canvas, justifyContent: 'center', borderBottomWidth: 1, borderColor: Colors.borderDecorative },
    heading: { ...TypeScale.section, color: Colors.primaryGreen },
});
