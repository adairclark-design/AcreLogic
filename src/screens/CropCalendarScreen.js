import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
    View, Text, StyleSheet, ScrollView, TouchableOpacity,
    ActivityIndicator, Platform, useWindowDimensions,
} from 'react-native';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation,
} from '../theme';
import { BotanicalIcon } from '../components/ui';
import { generateBedCalendar } from '../services/calendarGenerator';
import { loadBlocksForPlan, loadBlockBeds } from '../services/persistence';
import GlobalNavBar from '../components/GlobalNavBar';
import cropData from '../data/crops.json';
import { formatSeedVolume } from '../utils/seedVolumeConverter';

// ─── Event type config (botanical WCAG-safe palette) ──────────────────────────
const EVENT_TYPES = {
    seed_start:  { iconName: 'sun',          label: 'Start indoors',  color: Colors.successText, bg: Colors.successBg, border: '#A5C7A6' },
    direct_seed: { iconName: 'droplet',      label: 'Direct sow',     color: '#1B4965', bg: '#E6F0F7', border: '#9ABBD1' },
    buy_starts:  { iconName: 'shopping-bag', label: 'Buy starts',     color: '#5B2C6F', bg: '#F2E9F7', border: '#C9A8DA' },
    transplant:  { iconName: 'move',         label: 'Transplant out', color: Colors.accentText, bg: Colors.accentSoft, border: '#E4B89B' },
    harvest:     { iconName: 'scissors',     label: 'Harvest',        color: Colors.warningText, bg: Colors.warningBg, border: '#E0C08B' },
    cover_crop:  { iconName: 'layers',       label: 'Sow Cover',      color: Colors.textPrimary, bg: Colors.inset, border: '#CFC8B8' },
    scout:       { iconName: 'shield',       label: 'IPM Scout',      color: '#5B2C6F', bg: '#F2E9F7', border: '#C9A8DA' },
};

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
function EventChip({ ev, selectedTray, onTrayChange, chipWidthStyle }) {
    const t = EVENT_TYPES[ev.type] ?? EVENT_TYPES.direct_seed;
    const [trayPickerOpen, setTrayPickerOpen] = useState(false);

    const seedsNeeded = ev.plants ? Math.ceil(ev.plants * 1.2) : 0;
    const computedTraysCount = selectedTray
        ? selectedTray.type === 'pot'
            ? seedsNeeded
            : Math.ceil(seedsNeeded / selectedTray.cells)
        : ev.traysCount;
    const trayUnit = selectedTray?.type === 'pot' ? 'pot' : 'tray';
    const trayUnitPlural = selectedTray?.type === 'pot' ? 'pots' : 'trays';

    return (
        <View style={[styles.chip, chipWidthStyle, { backgroundColor: t.bg, borderColor: t.border }]}>
            <View style={styles.chipTop}>
                <BotanicalIcon name={t.iconName} size={13} color={t.color} />
                <Text style={[styles.chipType, { color: t.color }]} numberOfLines={1}>
                    {t.label}
                </Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                <Text style={[styles.chipCrop, { color: t.color, flexShrink: 1 }]} numberOfLines={2}>
                    {ev.cropName}{ev.cropVariety ? ` · ${ev.cropVariety}` : ''}
                </Text>
                {(ev.type === 'direct_seed' || ev.type === 'transplant') && ev.coverage_fraction !== undefined && (
                    <View style={[styles.fractionBadge, { backgroundColor: 'rgba(28,36,24,0.08)' }]}>
                        <Text style={[styles.fractionBadgeText, { color: t.color }]}>{fractionLabel(ev.coverage_fraction)}</Text>
                    </View>
                )}
            </View>

            {/* Location badge — shows all merged beds when consolidated */}
            {ev.mergedBeds && ev.mergedBeds.length > 1 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3, marginBottom: 4, marginTop: 2 }}>
                    {ev.mergedBeds.map((b, i) => (
                        <View key={i} style={styles.locationBadge}>
                            <Text style={styles.locationText}>
                                {b.blockName.toUpperCase()} · {(b.bed_label || '').replace('Bed ', 'BED ')}
                            </Text>
                        </View>
                    ))}
                    <View style={styles.consolidatedBadge}>
                        <Text style={styles.consolidatedText}>Consolidated</Text>
                    </View>
                </View>
            ) : (
                <View style={styles.locationBadge}>
                    <Text style={styles.locationText}>BLOCK {ev.blockName.toUpperCase()} · BED {(ev.bed_label || '').replace('Bed ', '')}</Text>
                </View>
            )}

            {/* Nursery-rescue / Rebased badges */}
            {ev.rescuedViaNursery && ev.type === 'buy_starts' ? (
                <View style={styles.nurseryBadge}>
                    <Text style={styles.nurseryText}>Nursery only (late)</Text>
                </View>
            ) : ev.wasRebased && (ev.type === 'direct_seed' || ev.type === 'seed_start') ? (
                <View style={styles.rebasedBadge}>
                    <BotanicalIcon name="fast-forward" size={11} color={Colors.warningText} />
                    <Text style={styles.rebasedText}>Shifted to today</Text>
                </View>
            ) : null}

            {/* Volume/Weight of seeds requirement rendering */}
            {ev.type === 'direct_seed' && ev.seed_amount_label && (
                <>
                    <View style={styles.metaRow}>
                        <BotanicalIcon name="package" size={12} color={Colors.textPrimary} />
                        <Text style={styles.chipExtra}>{ev.seed_amount_label}</Text>
                    </View>
                    {ev.seed_amount_oz != null && (
                        <Text style={styles.chipVolume}>
                            {formatSeedVolume(ev.seed_amount_oz, ev.crop_id, ev.crop_category)}
                        </Text>
                    )}
                </>
            )}

            {ev.plants != null && ev.plants > 0 && ev.type !== 'seed_start' && ev.type !== 'harvest' && (
                <View style={styles.metaRow}>
                    <BotanicalIcon name="grid" size={12} color={Colors.textSecondary} />
                    <Text style={styles.chipExtra}>{ev.plants} plants</Text>
                </View>
            )}

            {/* ── Seed Start: Tray Info + Interactive Picker ── */}
            {ev.type === 'seed_start' && selectedTray ? (
                <View style={styles.chipExpanded}>
                    <Text style={styles.chipDetail}>{seedsNeeded} seeds required</Text>

                    <TouchableOpacity
                        onPress={() => setTrayPickerOpen(o => !o)}
                        style={styles.trayPickerRow}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                    >
                        <BotanicalIcon name={selectedTray.iconName ?? 'box'} size={12} color={Colors.textPrimary} />
                        <Text style={styles.trayPickerLabel} numberOfLines={1}>
                            {selectedTray.label}
                        </Text>
                        <BotanicalIcon
                            name={trayPickerOpen ? 'chevron-up' : 'chevron-down'}
                            size={12}
                            color={Colors.textSecondary}
                        />
                    </TouchableOpacity>

                    {trayPickerOpen && (
                        <View style={styles.trayDropdown}>
                            <ScrollView
                                style={styles.trayDropdownScroll}
                                showsVerticalScrollIndicator={true}
                                nestedScrollEnabled={true}
                                keyboardShouldPersistTaps="handled"
                            >
                                {TRAY_OPTIONS.map(opt => {
                                    const isActive = opt.label === selectedTray.label;
                                    return (
                                        <TouchableOpacity
                                            key={opt.label}
                                            onPress={() => { onTrayChange(opt); setTrayPickerOpen(false); }}
                                            style={[styles.trayOption, isActive && styles.trayOptionActive]}
                                            activeOpacity={0.75}
                                        >
                                            <Text style={[styles.trayOptionText, isActive && styles.trayOptionTextActive]}>
                                                {opt.label}
                                            </Text>
                                            <Text style={styles.trayOptionNote}>{opt.note}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>
                        </View>
                    )}

                    {computedTraysCount != null && (
                        <Text style={styles.chipDetail}>
                            Sow {computedTraysCount} {computedTraysCount === 1 ? trayUnit : trayUnitPlural}
                        </Text>
                    )}
                </View>
            ) : null}

            {/* If Harvest entry, show DTM */}
            {ev.type === 'harvest' && ev.dtm && (
                <View style={styles.metaRow}>
                    <BotanicalIcon name="clock" size={12} color={Colors.textSecondary} />
                    <Text style={styles.chipExtra}>{ev.dtm} DTM</Text>
                </View>
            )}

            {ev.jang_config_label && (
                <Text style={styles.chipDetail}>{ev.jang_config_label}</Text>
            )}

            {/* Spacing info — direct seed and transplant only */}
            {(ev.type === 'direct_seed' || ev.type === 'transplant') && (() => {
                const crop = cropData.crops?.find(c => c.id === ev.crop_id);
                if (!crop) return null;
                const rows = crop.rows_per_30in_bed;
                const inRow = crop.in_row_spacing_in;
                const rowSpacing = crop.row_spacing_in;
                if (rows == null && inRow == null && rowSpacing == null) return null;
                const parts = [];
                if (rows != null) parts.push(`${rows} rows`);
                if (inRow != null) parts.push(`${inRow}" in-row`);
                if (rowSpacing != null) parts.push(`${rowSpacing}" row-spacing`);
                return (
                    <Text style={styles.chipDetail}>{parts.join(' · ')}</Text>
                );
            })()}
        </View>
    );
}

function WeekSection({ week, traySelections, onTrayChange, chipWidthStyle }) {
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

    return (
        <View style={styles.weekSection}>
            <View style={styles.weekHeaderRow}>
                <Text style={styles.weekLabel}>{week.weekLabel}</Text>
                {summary ? (
                    <View style={styles.weekHardwareBadge}>
                        <BotanicalIcon name="box" size={11} color="#1B4965" />
                        <Text style={styles.weekHardwareBanner}>PREP: {summary}</Text>
                    </View>
                ) : null}
            </View>
            <View style={styles.chipGrid}>
                {week.events.map((ev) => {
                    const trayKey = `${ev.weekKey}||${ev.cropName}||${ev.type}||${ev.cropVariety ?? ''}`;
                    return (
                        <EventChip
                            key={trayKey}
                            ev={ev}
                            selectedTray={traySelections[trayKey] ?? ev.tray ?? null}
                            onTrayChange={(tray) => onTrayChange(trayKey, tray)}
                            chipWidthStyle={chipWidthStyle}
                        />
                    );
                })}
            </View>
        </View>
    );
}

function MonthSection({ month, traySelections, onTrayChange, chipWidthStyle }) {
    return (
        <View style={styles.monthSection}>
            <View style={styles.monthLabelRow}>
                {month.sectionIcon ? (
                    <BotanicalIcon
                        name={month.sectionIcon}
                        size={18}
                        color={month.isHighlight ? Colors.accentText : Colors.primaryGreen}
                    />
                ) : null}
                <Text style={[styles.monthLabel, month.isHighlight && { color: Colors.accentText }]}>
                    {month.isHighlight ? month.monthLabel : month.monthLabel}
                </Text>
            </View>
            <View style={[styles.monthDivider, month.isHighlight && { backgroundColor: Colors.accentText, opacity: 0.35 }]} />
            {month.weeks.map(w => (
                <WeekSection
                    key={w.weekKey}
                    week={w}
                    traySelections={traySelections}
                    onTrayChange={onTrayChange}
                    chipWidthStyle={chipWidthStyle}
                />
            ))}
        </View>
    );
}

export default function CropCalendarScreen({ navigation, route }) {
    const { width } = useWindowDimensions();
    const { farmProfile = {}, planId, bedSuccessions, fromWorkspace } = route?.params ?? {};
    const chipWidthStyle = width < 640
        ? { width: '100%', minWidth: 0 }
        : width < 1024
            ? { width: Platform.OS === 'web' ? 'calc(50% - 4px)' : '48.5%', minWidth: 0 }
            : { width: Platform.OS === 'web' ? 'calc(16.66% - 7px)' : '48%', minWidth: 140 };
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

    const groupedEvents = groupEvents(filteredEvents);

    return (
        <View style={screenStyles.container}>
            <GlobalNavBar
                navigation={navigation}
                farmProfile={farmProfile}
                planId={planId}
                activeRoute="CropCalendar"
                rightAction={
                    Platform.OS === 'web' ? (
                        <TouchableOpacity
                            style={screenStyles.printBtn}
                            onPress={() => window.print()}
                            accessibilityRole="button"
                            accessibilityLabel="Print calendar"
                        >
                            <BotanicalIcon name="printer" size={18} color={Colors.cream} />
                        </TouchableOpacity>
                    ) : null
                }
            />

            {/* Header + In-Page Navigation Tabs */}
            <View style={screenStyles.subHeader}>
                <View style={screenStyles.titleBlock}>
                    <Text style={screenStyles.stepLabel}>SEASON SCHEDULE</Text>
                    <Text style={screenStyles.heading}>Crop Calendar</Text>
                </View>
                <View style={screenStyles.tabRow}>
                    <TouchableOpacity
                        style={[screenStyles.tabBtn, activeTab === 'planting' && screenStyles.tabBtnActive]}
                        onPress={() => setActiveTab('planting')}
                    >
                        <Text style={[screenStyles.tabText, activeTab === 'planting' && screenStyles.tabTextActive]}>Planting (TP / DS)</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[screenStyles.tabBtn, activeTab === 'harvests' && screenStyles.tabBtnActive]}
                        onPress={() => setActiveTab('harvests')}
                    >
                        <Text style={[screenStyles.tabText, activeTab === 'harvests' && screenStyles.tabTextActive]}>Harvests</Text>
                    </TouchableOpacity>
                </View>
            </View>

            {loading ? (
                <View style={screenStyles.loadingContainer}>
                    <ActivityIndicator color={Colors.primaryGreen} size="large" />
                    <Text style={screenStyles.loadingText}>Loading timeline events...</Text>
                </View>
            ) : groupedEvents.length === 0 ? (
                <View style={screenStyles.loadingContainer}>
                    <View style={screenStyles.emptyIconWrap}>
                        <BotanicalIcon name="calendar" size={28} color={Colors.primaryGreen} />
                    </View>
                    <Text style={screenStyles.emptyTitle}>No Schedule Found</Text>
                    <Text style={screenStyles.loadingText}>Start laying out blocks to populate your timeline.</Text>
                </View>
            ) : (
                <ScrollView
                    contentContainerStyle={styles.container}
                    showsVerticalScrollIndicator={false}
                    dataSet={{ printscroll: 'true' }}
                >
                    {/* Banners */}
                    {events.some(e => e.wasRebased) && (
                        <View style={styles.rebaseBanner}>
                            <BotanicalIcon name="fast-forward" size={14} color={Colors.warningText} />
                            <Text style={styles.rebaseBannerText}>
                                Some planting windows were in the past. Dates have been shifted to start today — harvest and succession rounds adjusted accordingly.
                            </Text>
                        </View>
                    )}

                    {events.some(e => e.rescuedViaNursery) && (
                        <View style={styles.nurseryBanner}>
                            <BotanicalIcon name="shopping-bag" size={14} color="#5B2C6F" />
                            <Text style={styles.nurseryBannerText}>
                                One or more crops can no longer be started from seed because the window has closed before frost. Seed tasks have been replaced with "Buy Starts" timed to your transplant date.
                            </Text>
                        </View>
                    )}

                    {groupedEvents.map(m => (
                        <MonthSection
                            key={m.sectionKey}
                            month={m}
                            traySelections={traySelections}
                            onTrayChange={handleTrayChange}
                            chipWidthStyle={chipWidthStyle}
                        />
                    ))}
                    <View style={{ height: 100 }} />
                </ScrollView>
            )}
        </View>
    );
}

function fractionLabel(f) {
    if (f <= 0.26) return '¼ bed';
    if (f <= 0.51) return '½ bed';
    if (f <= 0.76) return '¾ bed';
    return 'full bed';
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
    fractionBadge: { paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
    fractionBadgeText: { fontFamily: FontFamily.sansBold, fontSize: 10 },
    container: {
        paddingHorizontal: Spacing.md,
        paddingTop: Spacing.lg,
        paddingBottom: 180,
        ...Platform.select({ web: { maxHeight: '100dvh', overflowY: 'scroll' } }),
    },
    monthSection: { marginBottom: Spacing.xl },
    monthLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
    monthLabel: {
        fontFamily: FontFamily.display,
        fontSize: 22,
        lineHeight: 28,
        color: Colors.primaryGreen,
    },
    monthDivider: {
        height: 2,
        backgroundColor: Colors.primaryGreen,
        borderRadius: 1,
        marginBottom: Spacing.sm,
        opacity: 0.2,
    },
    weekSection: { marginBottom: Spacing.sm },
    weekHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 8,
        marginBottom: 6,
        paddingLeft: 2,
    },
    weekLabel: {
        ...TypeScale.eyebrow,
        fontSize: 11,
        color: Colors.textSecondary,
        fontVariant: ['tabular-nums'],
    },
    weekHardwareBadge: {
        flexDirection: 'row', alignItems: 'center', gap: 5,
        backgroundColor: '#E6F0F7',
        paddingHorizontal: 8, paddingVertical: 3,
        borderRadius: Radius.sm,
    },
    weekHardwareBanner: {
        fontFamily: FontFamily.sansBold,
        fontSize: 10,
        color: '#1B4965',
        fontVariant: ['tabular-nums'],
    },
    chipGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
    },
    chip: {
        borderRadius: Radius.sm,
        borderWidth: 1,
        padding: 10,
        ...Elevation.subtle,
    },
    chipTop: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        marginBottom: 3,
    },
    chipType: {
        fontFamily: FontFamily.sansBold,
        fontSize: 10,
        textTransform: 'uppercase',
        letterSpacing: 0.4,
        flex: 1,
    },
    chipCrop: {
        fontFamily: FontFamily.sansBold,
        fontSize: 14,
        lineHeight: 18,
        marginBottom: 4,
    },
    locationBadge: {
        backgroundColor: Colors.primaryGreen,
        alignSelf: 'flex-start',
        paddingHorizontal: 6,
        paddingVertical: 3,
        borderRadius: 4,
        marginBottom: 6,
        marginTop: 2,
    },
    locationText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 10,
        color: Colors.cream,
        letterSpacing: 0.4,
        fontVariant: ['tabular-nums'],
    },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
    chipExtra: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    chipVolume: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        color: '#1B4965',
        fontStyle: 'italic',
        marginTop: 1,
        fontVariant: ['tabular-nums'],
    },
    chipExpanded: { marginTop: 4, gap: 3 },
    chipDetail: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 11,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },

    // ── Tray Picker ──────────────────────────────────────────────────────────
    trayPickerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingVertical: 5,
        paddingHorizontal: 7,
        backgroundColor: Colors.surface,
        borderRadius: 5,
        marginTop: 3,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    trayPickerLabel: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 11,
        color: Colors.textPrimary,
        flex: 1,
    },
    trayDropdown: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.sm,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        marginTop: 3,
        overflow: 'hidden',
        ...Elevation.card,
    },
    trayDropdownScroll: { maxHeight: 120 },
    trayOption: {
        paddingVertical: 7,
        paddingHorizontal: 8,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
    },
    trayOptionActive: { backgroundColor: Colors.selectedBg },
    trayOptionText: { fontFamily: FontFamily.sansSemiBold, fontSize: 11, color: Colors.textPrimary },
    trayOptionTextActive: { fontFamily: FontFamily.sansBold, color: Colors.primaryGreen },
    trayOptionNote: { fontFamily: FontFamily.sansRegular, fontSize: 10, color: Colors.textSecondary, marginTop: 1 },

    nurseryBadge: {
        backgroundColor: '#F2E9F7',
        borderRadius: 3,
        paddingHorizontal: 5,
        paddingVertical: 2,
        marginBottom: 4,
        alignSelf: 'flex-start',
    },
    nurseryText: { fontFamily: FontFamily.sansBold, fontSize: 10, color: '#5B2C6F' },
    rebasedBadge: {
        flexDirection: 'row', alignItems: 'center', gap: 4,
        backgroundColor: Colors.warningBg,
        borderRadius: 3,
        paddingHorizontal: 5,
        paddingVertical: 2,
        marginBottom: 4,
        alignSelf: 'flex-start',
    },
    rebasedText: { fontFamily: FontFamily.sansBold, fontSize: 10, color: Colors.warningText },
    consolidatedBadge: {
        backgroundColor: Colors.selectedBg,
        borderRadius: 3,
        paddingHorizontal: 5,
        paddingVertical: 2,
        alignSelf: 'flex-start',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    consolidatedText: { fontFamily: FontFamily.sansBold, fontSize: 9, color: Colors.primaryGreen, letterSpacing: 0.3 },
    rebaseBanner: {
        flexDirection: 'row', alignItems: 'flex-start', gap: 8,
        backgroundColor: Colors.warningBg,
        borderRadius: Radius.sm,
        borderLeftWidth: 3,
        borderLeftColor: Colors.warningText,
        paddingVertical: 9,
        paddingHorizontal: 12,
        marginBottom: 8,
    },
    rebaseBannerText: { flex: 1, fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.warningText, lineHeight: 17 },
    nurseryBanner: {
        flexDirection: 'row', alignItems: 'flex-start', gap: 8,
        backgroundColor: '#F2E9F7',
        borderRadius: Radius.sm,
        borderLeftWidth: 3,
        borderLeftColor: '#5B2C6F',
        paddingVertical: 9,
        paddingHorizontal: 12,
        marginBottom: 16,
    },
    nurseryBannerText: { flex: 1, fontFamily: FontFamily.sansRegular, fontSize: 12, color: '#5B2C6F', lineHeight: 17 },
});

const screenStyles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.canvas,
    },
    subHeader: {
        backgroundColor: Colors.deepForest,
        paddingHorizontal: Spacing.lg,
        paddingTop: Spacing.sm,
        paddingBottom: Spacing.md,
        gap: Spacing.sm,
    },
    titleBlock: { gap: 2 },
    tabRow: {
        flexDirection: 'row',
        gap: Spacing.sm,
    },
    tabBtn: {
        paddingVertical: 8,
        paddingHorizontal: 16,
        borderRadius: Radius.full,
        backgroundColor: 'rgba(245,245,220,0.14)',
        borderWidth: 1,
        borderColor: 'rgba(245,245,220,0.18)',
    },
    tabBtnActive: {
        backgroundColor: Colors.cream,
        borderColor: Colors.cream,
    },
    tabText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 13,
        color: Colors.textInverseMuted,
    },
    tabTextActive: {
        color: Colors.primaryGreen,
        fontFamily: FontFamily.sansBold,
    },
    printBtn: {
        width: 36, height: 36, borderRadius: 18,
        backgroundColor: 'rgba(245,245,220,0.14)',
        borderWidth: 1, borderColor: 'rgba(245,245,220,0.22)',
        alignItems: 'center', justifyContent: 'center',
    },
    stepLabel: { ...TypeScale.eyebrow, fontSize: 10, color: Colors.warmTan },
    heading: { fontFamily: FontFamily.display, fontSize: 26, lineHeight: 32, color: Colors.cream },
    loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.sm, padding: Spacing.xl },
    emptyIconWrap: {
        width: 58, height: 58, borderRadius: 29,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: Colors.borderDecorative,
        marginBottom: 4,
    },
    emptyTitle: { fontFamily: FontFamily.display, fontSize: 24, color: Colors.primaryGreen },
    loadingText: { fontFamily: FontFamily.sansRegular, fontSize: 14, color: Colors.textSecondary, textAlign: 'center' },
});
