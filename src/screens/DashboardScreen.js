import FrostWindow from '../components/ui/FrostWindow';
import { photos } from '../components/ui/FieldPhoto';
import React, {
    useState, useCallback, useRef,
} from 'react';
import {
    View, Text, StyleSheet, ScrollView, TouchableOpacity,
    Animated, useWindowDimensions,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
    PlanColors as Colors, PlanType as TypeScale,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { BotanicalIcon, ActionButton, CropPhoto } from '../components/ui';
import { loadSavedPlan, loadBlocksForPlan, loadBlockBeds, saveJournalEntry, loadFarmPlans } from '../services/persistence';
import { generateFullCalendar } from '../services/calendarGenerator';
import { getActiveCrops } from '../services/growthStageService';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Link, e } from '../components/ui/Entry';
import GlobalNavBar from '../components/GlobalNavBar';

// ─── Constants ────────────────────────────────────────────────────────────────
const ACTION_META = {
    buy_starts:   { iconName: 'shopping-bag', textColor: Colors.buy, label: 'Buy starts' },
    direct_seed:  { iconName: 'droplet',     textColor: Colors.successText, label: 'Seed' },
    seed_start:   { iconName: 'sun',         textColor: Colors.primaryGreen, label: 'Seed Indoors' },
    transplant:   { iconName: 'move',        textColor: Colors.warningText, label: 'Transplant' },
    harvest:      { iconName: 'scissors',    textColor: Colors.accentText, label: 'Harvest' },
    cover_crop:   { iconName: 'layers',      textColor: Colors.textPrimary, label: 'Cover Crop' },
    scout:        { iconName: 'search',      textColor: Colors.infoText, label: 'Scout' },
    DEFAULT:      { iconName: 'clipboard',   textColor: Colors.textSecondary, label: 'Task' },
};

function today() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
}

function formatDayLabel(iso) {
    const d = new Date(iso);
    const diff = Math.round((d - today()) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff < 7) return d.toLocaleDateString('en-US', { weekday: 'long' });
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatShortDate(iso) {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ─── Stage Progress Bar ────────────────────────────────────────────────────────
function StageBar({ pct, urgent }) {
    const clamped = Math.min(pct, 100);
    const color = urgent
        ? Colors.dangerText
        : pct > 85
            ? Colors.warningText
            : pct > 60
                ? Colors.successText
                : Colors.primaryGreen;
    return (
        <View style={bar.track}>
            <View style={[bar.fill, { width: `${clamped}%`, backgroundColor: color }]} />
        </View>
    );
}

const bar = StyleSheet.create({
    track: { height: 6, backgroundColor: Colors.inset, borderRadius: 3, overflow: 'hidden', marginTop: 6 },
    fill: { height: 6, borderRadius: 3 },
});


// The growth service also supplies older clients with a leading pictogram.
function stageText(value) {
    return value?.replace(/^[\uD83C-\uD83E][\uDC00-\uDFFF]\s+/, '');
}

function GrowingNowCard({ item }) {
    const { bedNum, succession, stage } = item;
    return <View style={[e.copy, styles.growing]}>
        <View style={e.row}>
            <CropPhoto cropId={succession.crop_id} />
            <View style={e.flex}>
                <Text style={e.label}>{succession.crop_name ?? succession.crop_id}</Text>
                <Text style={e.caption}>Bed {bedNum} · Day {stage.daysInGround}{succession.dtm ? ' of ' + succession.dtm : ''}</Text>
            </View>
            <Text style={[styles.stage, stage.urgent && styles.urgent]}>{stageText(stage.badge)}</Text>
        </View>
        <StageBar pct={stage.pct} urgent={stage.urgent} />
        <Text style={e.body}>{stageText(stage.tip)}</Text>
    </View>;
}

// ─── Task completion persistence ─────────────────────────────────────────────
const DONE_TASKS_KEY = 'acrelogic_dashboard_tasks_done';

function loadDoneTasks() {
    try {
        if (typeof localStorage === 'undefined') return {};
        const raw = localStorage.getItem(DONE_TASKS_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch { return {}; }
}

function persistDoneTasks(map) {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(DONE_TASKS_KEY, JSON.stringify(map));
    } catch { /* ignore storage errors */ }
}

function getTaskKey(planId, entry) {
    const type = entry.action ?? entry.plan_entry_type ?? 'task';
    const name = entry.scout_title ? entry.scout_title : (entry.crop_name ?? '');
    return `${planId ?? 'default'}::${entry.entry_date ?? ''}::${type}::${name}::${entry.bed_number ?? ''}`;
}


function TaskRow({ entry, done, onToggle, compact }) {
    const meta = ACTION_META[entry.action] ?? ACTION_META[entry.plan_entry_type] ?? ACTION_META.DEFAULT;
    const label = entry.scout_title || entry.crop_name || 'Task';
    const date = onToggle ? formatDayLabel(entry.entry_date) : formatShortDate(entry.entry_date);
    const bed = entry.bed_number != null ? 'Bed ' + entry.bed_number : 'General';
    const content = <>
        {onToggle && <BotanicalIcon name={done ? 'check-square' : 'square'} size={20}
            color={done ? Colors.primaryGreen : Colors.textSecondary} />}
        {!compact && <View style={styles.action}>
            <BotanicalIcon name={meta.iconName} color={meta.textColor} size={16} />
            <Text style={[TypeScale.action, { color: meta.textColor }]}>{meta.label}</Text>
        </View>}
        <View style={e.flex}>
            <Text style={[e.label, done && styles.done]}>{label}</Text>
            {compact && <Text style={e.caption}>{meta.label} · {bed}</Text>}
        </View>
        {!compact && <Text style={styles.bed}>{bed}</Text>}
        <Text style={[e.body, !compact && styles.date]}>{date}</Text>
    </>;
    return onToggle ? <TouchableOpacity accessibilityRole="checkbox" aria-checked={done} accessibilityState={{ checked: done }}
        accessibilityLabel={[meta.label, label, bed, date].join(', ')} onPress={onToggle} style={styles.task}>
        {content}
    </TouchableOpacity> : <View style={styles.task}>{content}</View>;
}

export default function DashboardScreen({ navigation, route }) {
    const reducedMotion = useReducedMotion();
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const available = width - insets.left - insets.right;
    const split = available >= 1060;
    const compact = available < 720;
    const [expanded, setExpanded] = useState(false);
    const [showAllCrops, setShowAllCrops] = useState(false);
    const [farmProfile, setFarmProfile] = useState(route?.params?.farmProfile ?? null);
    const [bedSuccessions, setBedSuccessions] = useState(route?.params?.bedSuccessions ?? null);
    const [calendarEntries, setCalendarEntries] = useState([]);
    const [activeCrops, setActiveCrops] = useState([]);
    const [doneTasks, setDoneTasks] = useState(() => loadDoneTasks());
    const [loading, setLoading] = useState(true);
    const fadeAnim = useRef(new Animated.Value(0)).current;

    const activePlanId = route?.params?.planId ?? loadSavedPlan()?.planId ?? null;
    const validFarmPlan = activePlanId ? loadFarmPlans().find(p => p.id === activePlanId) ?? null : null;

    const handleToggleTask = useCallback((entry) => {
        const key = getTaskKey(activePlanId, entry);
        setDoneTasks(prev => {
            const wasDone = Boolean(prev[key]);
            const next = { ...prev };
            if (wasDone) {
                delete next[key];
            } else {
                next[key] = new Date().toISOString();
                const meta = ACTION_META[entry.action] ?? ACTION_META[entry.plan_entry_type] ?? ACTION_META.DEFAULT;
                const taskTitle = entry.scout_title ? entry.scout_title : (entry.crop_name ?? 'Task');
                const bedTag = entry.bed_number != null ? `Bed ${entry.bed_number}` : 'General';
                try {
                    saveJournalEntry({
                        planId: activePlanId,
                        bedTag,
                        text: `Completed: ${meta.label} — ${taskTitle} (${bedTag})`,
                        date: next[key],
                    });
                } catch { /* non-fatal */ }
            }
            persistDoneTasks(next);
            return next;
        });
    }, [activePlanId]);

    useFocusEffect(useCallback(() => {
        let active = true;
        const stop = () => {
            active = false;
            fadeAnim.stopAnimation();
        };
        // ── Step 1: Get farm profile ─────────────────────────────────────────
        let fp = route?.params?.farmProfile ?? null;
        if (!fp) {
            const saved = loadSavedPlan();
            fp = saved?.farmProfile ?? null;
        }
        setFarmProfile(fp);

        // ── Step 2: Aggregate successions strictly for the active plan ───────
        const merged = {};
        let virtualBedCounter = 1;

        try {
            const paramSuccessions = route?.params?.bedSuccessions ?? null;
            if (paramSuccessions && Object.keys(paramSuccessions).length > 0) {
                for (const [, succs] of Object.entries(paramSuccessions)) {
                    if (Array.isArray(succs) && succs.length > 0) {
                        merged[String(virtualBedCounter++)] = succs;
                    }
                }
            } else if (activePlanId) {
                const planBlocks = loadBlocksForPlan(activePlanId);
                for (const block of planBlocks) {
                    const blockData = loadBlockBeds(block.id);
                    for (const [, value] of Object.entries(blockData || {})) {
                        const succs = Array.isArray(value)
                            ? value
                            : (value?.successions ?? []);
                        if (succs.length > 0) {
                            merged[String(virtualBedCounter++)] = succs;
                        }
                    }
                }
            }
        } catch (e) {
            console.warn('[Dashboard] Error reading successions:', e);
        }

        setBedSuccessions(merged);

        // ── Step 3: Nothing to show? ─────────────────────────────────────────
        if (Object.keys(merged).length === 0) {
            setLoading(false);
            setCalendarEntries([]);
            setActiveCrops([]);
            animateTiming(fadeAnim, { toValue: 1, duration: DURATION.fade }, reducedMotion);
            return stop;
        }

        // ── Step 4: Build calendar + active crops from merged data ────────────
        (async () => {
            try {
                const allBeds = Object.entries(merged).map(([num, succs]) => ({
                    bed_number: parseInt(num),
                    successions: succs ?? [],
                }));
                const entries = await generateFullCalendar(allBeds, fp);
                if (!active) return;
                setCalendarEntries(entries);
                setActiveCrops(getActiveCrops(merged, today()));
            } catch (e) {
                console.warn('[Dashboard] Calendar generation failed:', e);
            } finally {
                if (active) {
                    setLoading(false);
                    animateTiming(fadeAnim, { toValue: 1, duration: DURATION.hero }, reducedMotion);
                }
            }
        })();
        return stop;
    }, [activePlanId, fadeAnim, reducedMotion]));

    // ── Derived data ──────────────────────────────────────────────────────────
    const now = today();
    const weekEnd = new Date(now); weekEnd.setDate(now.getDate() + 7);
    const twoWeekEnd = new Date(now); twoWeekEnd.setDate(now.getDate() + 14);

    const thisWeekEntries = calendarEntries.filter(e => {
        if (!e.entry_date) return false;
        const d = new Date(e.entry_date);
        return d >= now && d <= weekEnd;
    });

    const comingUpEntries = calendarEntries.filter(e => {
        if (!e.entry_date) return false;
        const d = new Date(e.entry_date);
        return d > weekEnd && d <= twoWeekEnd;
    }).slice(0, 10);

    const farmName = farmProfile?.farmName ?? farmProfile?.address ?? 'Your Farm';
    const zipLabel = farmProfile?.zip ?? farmProfile?.zipCode ?? null;
    const todayLabel = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    const hasAnyCrops = Object.keys(bedSuccessions ?? {}).length > 0;

    const completed = thisWeekEntries.filter(entry => doneTasks[getTaskKey(activePlanId, entry)]).length;
    const visibleEntries = expanded ? thisWeekEntries : thisWeekEntries.slice(0, 8);
    const calendar = () => navigation.navigate('CropCalendar', { planId: activePlanId, farmProfile, bedSuccessions, fromWorkspace: !!route?.params?.bedSuccessions });
    return <View style={styles.page}>
        <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={activePlanId} activeRoute="Dashboard" />
        <ScrollView contentContainerStyle={{ paddingLeft: insets.left + (compact ? 16 : 32),
            paddingRight: insets.right + (compact ? 16 : 32), paddingTop: compact ? 16 : 24,
            paddingBottom: insets.bottom + (width < 768 ? 88 : 32) }}>
            <Animated.View style={[styles.bounds, { opacity: fadeAnim }]}>
                <View style={e.row}>
                    <View style={e.flex}>
                        <Text accessibilityRole="header" style={compact ? e.title : styles.title}>{farmName}</Text>
                        <Text style={e.caption}>{[todayLabel, zipLabel && 'ZIP ' + zipLabel].filter(Boolean).join(' · ')}</Text>
                    </View>
                    <Link label="Edit farm profile" icon="edit-2" iconOnly onPress={() => navigation.navigate('EditFarmProfile', { farmProfile, planId: activePlanId })} />
                    <Link label="My Farm" icon="layout" iconOnly={width < 480}
                        onPress={() => navigation.navigate('FarmDesigner', { farmProfile, planId: activePlanId })} />
                </View>
                <FrostWindow profile={farmProfile} source={photos.farm} compact={compact} />
                {loading ? <Text style={e.body}>Loading your season…</Text>
                    : !hasAnyCrops ? <View style={e.sheet}>
                        <Text style={e.title}>No crops planned yet</Text>
                        <Text style={e.body}>Schedule crops in your beds to see weekly tasks, growth stages and upcoming harvests.</Text>
                        <View style={styles.start}>
                            <ActionButton
                                variant="plan"
                                label="Start Planning"
                                iconRight="arrow-right"
                                onPress={() => validFarmPlan
                                    ? navigation.navigate('FarmDesigner', {
                                        farmProfile: validFarmPlan.farmProfile ?? farmProfile,
                                        planId: validFarmPlan.id,
                                        planName: validFarmPlan.name,
                                    })
                                    : navigation.navigate('RoleSelector')
                                }
                            />
                        </View>
                    </View> : <View style={[e.sections, split && styles.split]}>
                        <View style={[e.sections, split && e.flex]}>
                            <View style={e.sheet}>
                                <View style={e.row}>
                                    <Text style={[e.title, e.flex]}>This Week</Text>
                                    <Text style={styles.counter} accessibilityLiveRegion="polite">{completed} / {thisWeekEntries.length} done</Text>
                                </View>
                                <View>
                                    {!thisWeekEntries.length && <Text style={e.body}>No tasks scheduled this week.</Text>}
                                    {visibleEntries.map((entry, i) => {
                                        const key = getTaskKey(activePlanId, entry);
                                        return <TaskRow key={key + i} entry={entry} compact={compact} done={Boolean(doneTasks[key])}
                                            onToggle={() => handleToggleTask(entry)} />;
                                    })}
                                </View>
                                <View style={styles.links}>
                                    {thisWeekEntries.length > 8 && <Link label={expanded ? 'Show fewer' : 'Show all tasks'}
                                        onPress={() => setExpanded(v => !v)} />}
                                    <Link icon="calendar" label="Full calendar" onPress={calendar} />
                                </View>
                            </View>
                            {!!comingUpEntries.length && <View style={e.sheet}>
                                <Text style={e.title}>Next week ({comingUpEntries.length})</Text>
                                <View>{comingUpEntries.map((entry, i) => <TaskRow key={i} entry={entry} compact={compact} />)}</View>
                            </View>}
                        </View>
                        <View style={[e.sections, split && styles.aside]}>
                            <View style={e.sheet}>
                                <Text style={e.title}>Growing Now ({activeCrops.length})</Text>
                                {activeCrops.length ? activeCrops.slice(0, showAllCrops ? undefined : 12).map((item, i) => <GrowingNowCard key={i} item={item} />)
                                    : <Text style={e.body}>No crops are in the ground yet.</Text>}
                                {activeCrops.length > 12 && <Link label={showAllCrops ? 'Show fewer' : 'Show all crops'}
                                    onPress={() => setShowAllCrops(v => !v)} />}
                            </View>
                            <TouchableOpacity style={[e.sheet, e.row]} accessibilityRole="button"
                                onPress={() => navigation.navigate('GardenHealth', { farmProfile, planId: activePlanId, bedSuccessions: route?.params?.bedSuccessions })}>
                                <BotanicalIcon name="shield" color={Colors.primaryGreen} />
                                <View style={e.flex}>
                                    <Text style={e.label}>Garden Health Hub</Text>
                                    <Text style={e.caption}>Pest and disease risks for active crops</Text>
                                </View>
                                <BotanicalIcon name="arrow-right" color={Colors.primaryGreen} />
                            </TouchableOpacity>
                        </View>
                    </View>}
            </Animated.View>
        </ScrollView>
    </View>;
}

const styles = StyleSheet.create({
    page: { flex: 1, backgroundColor: Colors.canvas },
    bounds: { alignSelf: 'center', width: '100%', maxWidth: 1280, gap: 24 },
    title: { ...TypeScale.metric, color: Colors.textPrimary },
    start: { alignSelf: 'flex-start' },
    split: { flexDirection: 'row' },
    aside: { width: '34.375%' },
    counter: { ...TypeScale.value, color: Colors.primaryGreen },
    task: { minHeight: 48, paddingVertical: 8, gap: 12, flexDirection: 'row', alignItems: 'center',
        borderTopWidth: 1, borderColor: Colors.borderDecorative },
    action: { width: 132, flexDirection: 'row', alignItems: 'center', gap: 8 },
    done: { color: Colors.textSecondary, textDecorationLine: 'line-through' },
    date: { width: 92, textAlign: 'right' },
    bed: { ...TypeScale.body, width: 72, color: Colors.textSecondary },
    links: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' },
    growing: { borderTopWidth: 1, borderColor: Colors.borderDecorative, paddingTop: 12 },
    stage: { ...TypeScale.action, color: Colors.primaryGreen, maxWidth: '40%' },
    urgent: { color: Colors.dangerText },
});
