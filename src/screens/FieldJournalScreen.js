import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
    View, Text, StyleSheet, ScrollView, Modal,
    TextInput, Animated, Platform, Alert, KeyboardAvoidingView, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    PlanColors as Colors, PlanType as TypeScale,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { ActionButton, BotanicalIcon } from '../components/ui';
import { loadJournalEntries, saveJournalEntry, deleteJournalEntry, updateJournalEntryDate, saveActualHarvest, updateActualHarvestDate, loadBlocksForPlan, loadBlockBeds } from '../services/persistence';
import GlobalNavBar from '../components/GlobalNavBar';
import { Choice, Workspace, m } from '../components/ui/Market';
import { Link, e } from '../components/ui/Entry';

function formatDate(isoString) {
    if (!isoString) return '';
    const d = new Date(isoString);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatTime(isoString) {
    if (!isoString) return '';
    const d = new Date(isoString);
    return isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

// ─── Entry Card ───────────────────────────────────────────────────────────────
const EntryCard = ({ entry, onDelete, onUpdateDate }) => {
    const [editing, setEditing] = useState(false);
    const confirmDelete = () => {
        if (Platform.OS === 'web') {
            if (window.confirm('Delete this journal entry?')) onDelete(entry.id);
        } else {
            Alert.alert('Delete Entry', 'This cannot be undone.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => onDelete(entry.id) },
            ]);
        }
    };

    const dateValue = entry.date?.split('T')[0] || '';
    return <View style={e.sheet}>
        <View style={e.row}>
            <View style={e.symbol}>
                <BotanicalIcon name={entry.harvestId ? 'shopping-bag' : 'book-open'} size={18} />
            </View>
            <View style={e.flex}>
                <Text style={e.label}>{entry.bedTag || 'General'}</Text>
                <Text style={e.caption}>{formatDate(entry.date)} · {formatTime(entry.date)}</Text>
            </View>
            {Platform.OS === 'web' && <Link label={editing ? 'Close date editor' : 'Edit note date'}
                icon={editing ? 'x' : 'calendar'} iconOnly onPress={() => setEditing(value => !value)} />}
            <Link label="Delete entry" icon="trash-2" iconOnly danger onPress={confirmDelete} />
        </View>
        {editing && Platform.OS === 'web' && <input type="date" aria-label="Change note date"
            style={StyleSheet.flatten(styles.date)} value={dateValue}
            onChange={event => { if (event.target.value) onUpdateDate(entry.id, event.target.value); }} />}
        <Text style={e.body} selectable>{entry.text}</Text>
    </View>;
};

export default function FieldJournalScreen({ navigation, route }) {
    const reducedMotion = useReducedMotion();
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const isMobile = width < 768;
    const [filters, setFilters] = useState(false);
    const drafts = useRef(new Map());
    const planId = route?.params?.planId ?? null;
    const [entries, setEntries] = useState([]);
    const [blocks, setBlocks] = useState([]);
    const [activeBlockId, setActiveBlockId] = useState(null);
    const [activeQuadrant, setActiveQuadrant] = useState('All');
    const [activeBedNum, setActiveBedNum] = useState('General');

    const [showForm, setShowForm] = useState(false);
    const [newText, setNewText] = useState('');
    const [saving, setSaving] = useState(false);
    const [entryType, setEntryType] = useState('note');
    const [harvestCrop, setHarvestCrop] = useState('');
    const [harvestLbs, setHarvestLbs] = useState('');
    const [harvestUnit, setHarvestUnit] = useState('lbs');
    const [hasIssue, setHasIssue] = useState(null);
    const [issueCategories, setIssueCategories] = useState([]);
    const [issueNote, setIssueNote] = useState('');
    const [entryDate, setEntryDate] = useState(() => new Date().toISOString().split('T')[0]);
    const [selectedQuickTag, setSelectedQuickTag] = useState(null);
    const [isListening, setIsListening] = useState(false);
    const recognitionRef = useRef(null);

    const hasSpeechRecognition =
        Platform.OS === 'web' &&
        typeof window !== 'undefined' &&
        Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

    const formAnim = useRef(new Animated.Value(0)).current;
    const fadeAnim = useRef(new Animated.Value(0)).current;

    useFocusEffect(useCallback(() => {
        const loadedEntries = loadJournalEntries(planId);
        setEntries(loadedEntries);

        const loadedBlocks = loadBlocksForPlan(planId);
        setBlocks(loadedBlocks);
        setActiveBlockId(prev => {
            if (prev === 'ALL') return 'ALL';
            if (loadedBlocks.length === 0) return 'ALL';
            if (prev && loadedBlocks.some(b => b.id === prev)) return prev;
            return 'ALL';
        });

        // Consume one-shot navigation prefill params (e.g. from Dashboard / Bed view)
        const initialText = route?.params?.initialText;
        const initialBedTag = route?.params?.initialBedTag;
        if (initialText || initialBedTag) {
            if (initialText) {
                setNewText(String(initialText));
                setEntryType('note');
                setShowForm(true);
                animateTiming(formAnim, { toValue: 1, duration: DURATION.modal }, reducedMotion);
            }
            if (initialBedTag && typeof initialBedTag === 'string') {
                const parts = initialBedTag.split(' - ');
                if (parts.length === 2) {
                    const matchedBlock = loadedBlocks.find(b => b.name === parts[0]);
                    if (matchedBlock) {
                        setActiveBlockId(matchedBlock.id);
                        if (parts[1] === 'General') {
                            setActiveBedNum('General');
                        } else if (parts[1].startsWith('Bed ')) {
                            const bedN = parseInt(parts[1].replace('Bed ', ''), 10);
                            if (Number.isFinite(bedN)) setActiveBedNum(bedN);
                        }
                    }
                } else if (initialBedTag.startsWith('Bed ')) {
                    const bedN = parseInt(initialBedTag.replace('Bed ', ''), 10);
                    if (Number.isFinite(bedN)) setActiveBedNum(bedN);
                }
            }
            navigation?.setParams?.({ initialText: undefined, initialBedTag: undefined });
        }

        animateTiming(fadeAnim, { toValue: 1, duration: DURATION.hero }, reducedMotion);
    }, [planId, route?.params?.initialText, route?.params?.initialBedTag, navigation, reducedMotion]));

    const activeBlock = blocks.find(b => b.id === activeBlockId) || null;
    const currentBlockName = activeBlock?.name || 'Legacy Workspace';
    const numBeds = activeBlock?.bedCount || 8;

    let quadrants = ['All'];
    if (activeBlock?.bisectingRoad?.enabled) {
        if (activeBlock.bisectingRoad.orientation === 'EW') quadrants = ['All', 'North', 'South'];
        if (activeBlock.bisectingRoad.orientation === 'NS') quadrants = ['All', 'West', 'East'];
    }

    useEffect(() => {
        if (!quadrants.includes(activeQuadrant)) setActiveQuadrant('All');
    }, [activeBlockId]);

    const midPoint = Math.ceil(numBeds / 2);
    let bedList = [];
    if (activeQuadrant === 'North' || activeQuadrant === 'West') {
        for (let i = 1; i <= midPoint; i++) bedList.push(i);
    } else if (activeQuadrant === 'South' || activeQuadrant === 'East') {
        for (let i = midPoint + 1; i <= numBeds; i++) bedList.push(i);
    } else {
        for (let i = 1; i <= numBeds; i++) bedList.push(i);
    }

    const currentBedTag = activeBedNum === 'General'
        ? `${currentBlockName} - General`
        : `${currentBlockName} - Bed ${activeBedNum}`;

    const draftKey = JSON.stringify([planId, activeBlockId, activeBedNum]);
    const filteredEntries = activeBlockId === 'ALL'
        ? [...entries].sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt))
        : entries.filter(e => {
            if (activeBedNum === 'General') {
                if (e.bedTag?.startsWith(currentBlockName + ' - ') || e.bedTag?.startsWith(currentBlockName + ' — ') ||
                    e.bedTag?.startsWith(activeBlockId + ' Bed ')) return true;
                if (!activeBlock && (e.bedTag === 'General' || (e.bedTag && e.bedTag.startsWith('Bed ')))) return true;
                return false;
            }
            if ([currentBedTag, currentBlockName + ' — Bed ' + activeBedNum, activeBlockId + ' Bed ' + activeBedNum].includes(e.bedTag)) return true;
            if (!activeBlock && e.bedTag === `Bed ${activeBedNum}`) return true;
            return false;
        });

    const openForm = () => {
        setShowForm(true);
        const draft = drafts.current.get(draftKey);
        if (draft) {
            setNewText(draft.newText);
            setEntryType(draft.entryType);
            setHarvestCrop(draft.harvestCrop);
            setHarvestLbs(draft.harvestLbs);
            setHarvestUnit(draft.harvestUnit);
            setHasIssue(draft.hasIssue);
            setIssueCategories(draft.issueCategories);
            setIssueNote(draft.issueNote);
            setSelectedQuickTag(draft.selectedQuickTag);
            setEntryDate(draft.entryDate);
            animateTiming(formAnim, { toValue: 1, duration: DURATION.modal }, reducedMotion);
            return;
        }
        setNewText('');
        setEntryType('note');
        setHarvestCrop('');
        setHarvestLbs('');
        setHarvestUnit('lbs');
        setHasIssue(null);
        setIssueCategories([]);
        setIssueNote('');
        setSelectedQuickTag(null);
        setEntryDate(new Date().toISOString().split('T')[0]);
        animateTiming(formAnim, { toValue: 1, duration: DURATION.modal }, reducedMotion);
    };

    const stopDictation = useCallback(() => {
        try {
            if (recognitionRef.current) {
                recognitionRef.current.stop();
                recognitionRef.current = null;
            }
        } catch { /* ignore */ }
        setIsListening(false);
    }, []);

    const toggleDictation = useCallback(() => {
        if (!hasSpeechRecognition) return;
        if (isListening) {
            stopDictation();
            return;
        }
        try {
            const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
            const rec = new SpeechRec();
            rec.lang = 'en-US';
            rec.interimResults = false;
            rec.maxAlternatives = 1;
            rec.onresult = (event) => {
                const transcript = event?.results?.[0]?.[0]?.transcript?.trim();
                if (transcript) {
                    setNewText(prev => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
                }
            };
            rec.onerror = () => setIsListening(false);
            rec.onend = () => {
                recognitionRef.current = null;
                setIsListening(false);
            };
            recognitionRef.current = rec;
            setIsListening(true);
            rec.start();
        } catch {
            setIsListening(false);
        }
    }, [hasSpeechRecognition, isListening, stopDictation]);

    const handleQuickTag = (tag) => {
        setSelectedQuickTag(prev => {
            const next = prev === tag ? null : tag;
            if (next) {
                setNewText(txt => {
                    const stripped = txt.replace(/^\[(Pest|Irrigation|Harvest|Frost|Weeding)\]\s*/i, '');
                    return `[${next}] ${stripped}`;
                });
            }
            return next;
        });
    };

    const closeForm = () => {
        stopDictation();
        animateTiming(formAnim, { toValue: 0, duration: DURATION.modal }, reducedMotion, () => setShowForm(false));
    };

    useEffect(() => () => stopDictation(), [stopDictation]);

    const handleSave = useCallback(() => {
        setSaving(true);
        try {
            const nowTime = new Date().toISOString().split('T')[1];
            const finalISODate = `${entryDate}T${nowTime}`;

            if (entryType === 'harvest') {
                const crop = harvestCrop.trim();
                const lbs = parseFloat(harvestLbs);
                if (!crop || isNaN(lbs) || lbs <= 0) return;

                const bedLogNum = activeBedNum === 'General' ? 0 : parseInt(activeBedNum);
                const actualHarvestEntry = saveActualHarvest({
                    planId,
                    bedNum: bedLogNum,
                    cropName: crop,
                    actualLbs: lbs,
                    harvestUnit,
                    hasIssue: hasIssue === true,
                    issueCategories: hasIssue === true ? issueCategories : [],
                    issueNote: hasIssue === true ? issueNote : '',
                    date: finalISODate,
                });

                const issueSuffix = hasIssue === true && issueCategories.length > 0
                    ? ` · Issue: ${issueCategories.join(', ')}` : '';
                const text = `Harvest logged: ${lbs} ${harvestUnit} of ${crop}${issueSuffix}`;

                const journalEntry = saveJournalEntry({
                    planId,
                    bedTag: currentBedTag,
                    text,
                    date: finalISODate,
                    harvestId: actualHarvestEntry?.id,
                });
                if (journalEntry) setEntries(prev => [journalEntry, ...prev]);
            } else {
                const text = newText.trim();
                if (!text) return;
                const entry = saveJournalEntry({ planId, bedTag: currentBedTag, text, date: finalISODate });
                if (entry) setEntries(prev => [entry, ...prev]);
            }
            drafts.current.delete(draftKey);
            closeForm();
        } finally {
            setSaving(false);
        }
    }, [newText, planId, draftKey, currentBedTag, entryType, harvestCrop, harvestLbs, harvestUnit, hasIssue, issueCategories, issueNote, activeBedNum, entryDate]);

    const handleUpdateDate = useCallback((id, newDateStr) => {
        if (!newDateStr) return;
        setEntries(prev => {
            const next = [...prev];
            const idx = next.findIndex(e => e.id === id);
            if (idx >= 0) {
                const oldTime = next[idx].date.split('T')[1];
                const newISODate = `${newDateStr}T${oldTime}`;

                next[idx].date = newISODate;
                updateJournalEntryDate(id, newISODate);

                if (next[idx].harvestId) {
                    updateActualHarvestDate(next[idx].harvestId, newISODate);
                }
            }
            return next.sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt));
        });
    }, []);

    const handleDelete = useCallback((id) => {
        deleteJournalEntry(id);
        setEntries(prev => prev.filter(e => e.id !== id));
    }, []);

    const formScale = formAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] });
    const formOpacity = formAnim;

    const ISSUE_OPTIONS = [
        { id: 'Fungus', label: 'Fungus / Disease', iconName: 'alert-circle' },
        { id: 'Insect', label: 'Insect Pressure', iconName: 'shield' },
        { id: 'Poor Germination', label: 'Poor Germination', iconName: 'sun' },
        { id: 'Irrigation', label: 'Irrigation Problem', iconName: 'droplet' },
        { id: 'Heat', label: 'Heat / Frost', iconName: 'thermometer' },
    ];

    const QUICK_NOTE_TAGS = ['Pest', 'Irrigation', 'Harvest', 'Frost', 'Weeding'];


    const cancel = () => {
        drafts.current.set(draftKey, { newText, entryType, harvestCrop, harvestLbs, harvestUnit,
            hasIssue, issueCategories, issueNote, selectedQuickTag, entryDate });
        closeForm();
    };
    const filterList = <ScrollView contentContainerStyle={m.scroll}>
        <Text style={e.label}>Block</Text>
        <Choice label="All entries" selected={activeBlockId === 'ALL'} onPress={() => {
            setActiveBlockId('ALL'); setActiveBedNum('General'); setFilters(false);
        }} />
        {blocks.map(block => <Choice key={block.id} label={block.name} selected={activeBlockId === block.id}
            onPress={() => { setActiveBlockId(block.id); setActiveQuadrant('All'); setActiveBedNum('General'); }} />)}
        {!blocks.length && <Text style={e.caption}>No blocks configured.</Text>}
        {activeBlockId !== 'ALL' && <>
            {quadrants.length > 1 && <View style={m.wrap}>{quadrants.map(q =>
                <Choice key={q} label={q} selected={activeQuadrant === q}
                    onPress={() => { setActiveQuadrant(q); setActiveBedNum('General'); }} />)}</View>}
            <Text style={e.label}>Beds</Text>
            <Choice label="Block general" selected={activeBedNum === 'General'} onPress={() => {
                setActiveBedNum('General'); setFilters(false);
            }} />
            <View style={m.wrap}>{bedList.map(n => <Choice key={n} label={'Bed ' + n} selected={activeBedNum === n}
                onPress={() => { setActiveBedNum(n); setFilters(false); }} />)}</View>
        </>}
    </ScrollView>;
    const log = <ActionButton label="Log entry" icon="plus" variant="plan" onPress={openForm} style={styles.log} />;
    const sections = new Map();
    [...filteredEntries].sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt)).forEach(entry => {
        const month = new Date(entry.date || entry.createdAt).toLocaleString('default', { month: 'long', year: 'numeric' });
        if (!sections.has(month)) sections.set(month, []);
        sections.get(month).push(entry);
    });
    const cropNames = showForm && activeBedNum !== 'General' ? (() => {
        const bed = loadBlockBeds(activeBlockId)?.[activeBedNum];
        const successions = Array.isArray(bed) ? bed : bed?.successions || [];
        const now = Date.now();
        return [...new Set([...successions].sort((a, b) => Math.abs(new Date(a.start_date) - now) -
            Math.abs(new Date(b.start_date) - now)).map(s => s.crop_name).filter(Boolean))];
    })() : [];
    return <View style={m.page}>
        <GlobalNavBar navigation={navigation} farmProfile={route?.params?.farmProfile ?? {}} planId={route?.params?.planId ?? null} activeRoute="FieldJournal" />
        <Workspace>
            <View style={m.toolbar}>
                <View style={e.flex}>
                    <Text style={e.title} accessibilityRole="header">Field journal</Text>
                    <Text style={e.caption}>{activeBlockId === 'ALL' ? 'All entries' : currentBedTag} · {filteredEntries.length} notes</Text>
                </View>
                {isMobile ? <Link label="Filter" icon="sliders" onPress={() => setFilters(true)} /> : log}
            </View>
            <View style={styles.split}>
                {!isMobile && <View style={styles.sidebar}>{filterList}</View>}
                <Animated.ScrollView style={[e.flex, { opacity: fadeAnim }]} contentContainerStyle={m.scroll}>
                    {!filteredEntries.length && <View style={e.sheet}>
                        <Text style={e.label}>No notes here yet</Text>
                        <Text style={e.body}>Record observations, pest sightings and harvests for this bed.</Text>
                        <Link label="Add first note" icon="plus" onPress={openForm} />
                    </View>}
                    {Array.from(sections, ([label, notes]) => <View key={label} style={e.stack}>
                        <Text style={styles.month}>{label}</Text>
                        {notes.map(entry => <EntryCard key={entry.id} entry={entry} onDelete={handleDelete} onUpdateDate={handleUpdateDate} />)}
                    </View>)}
                </Animated.ScrollView>
            </View>
            {isMobile && !showForm && <View style={styles.fab}>{log}</View>}
        </Workspace>
        {filters && <Modal transparent visible onRequestClose={() => setFilters(false)}>
            <View style={m.overlay}>
                <View style={styles.filterSheet}>
                    <Link label="Done" icon="check" onPress={() => setFilters(false)} />
                    {filterList}
                </View>
            </View>
        </Modal>}
        {showForm && <Modal transparent visible onRequestClose={cancel}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                style={[styles.scrim, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
                <Animated.View style={[styles.editor, { opacity: formOpacity, transform: [{ scale: formScale }] }]}>
                    <View style={e.row}>
                        <Text style={[e.label, e.flex]}>Add to {currentBedTag}</Text>
                        <Link label="Cancel" onPress={cancel} />
                    </View>
                    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={e.stack}>
                        <View style={m.wrap}>
                            <Choice label="Note" selected={entryType === 'note'} onPress={() => setEntryType('note')} />
                            <Choice label="Log harvest" selected={entryType === 'harvest'} onPress={() => setEntryType('harvest')} />
                        </View>
                        {Platform.OS === 'web' ? <input type="date" aria-label="Entry date" value={entryDate}
                            style={StyleSheet.flatten(styles.date)} onChange={event => setEntryDate(event.target.value)} />
                            : <TextInput style={e.field} accessibilityLabel="Entry date" value={entryDate} onChangeText={setEntryDate} placeholder="YYYY-MM-DD" />}
                        {entryType === 'note' ? <>
                            <View style={m.wrap}>{QUICK_NOTE_TAGS.map(tag => <Choice key={tag} label={tag}
                                selected={selectedQuickTag === tag} onPress={() => handleQuickTag(tag)} />)}</View>
                            <TextInput multiline autoFocus style={[e.field, styles.notes]} value={newText} onChangeText={setNewText}
                                placeholder="What did you observe?" accessibilityLabel="Field note" placeholderTextColor={Colors.textMuted} />
                            {hasSpeechRecognition && <Link icon={isListening ? 'mic-off' : 'mic'} onPress={toggleDictation}
                                label={isListening ? 'Stop voice dictation' : 'Start voice dictation'} />}
                        </> : <>
                            <TextInput style={e.field} value={harvestCrop} onChangeText={setHarvestCrop}
                                accessibilityLabel="Crop name" placeholder="Crop name" placeholderTextColor={Colors.textMuted} />
                            {!!cropNames.length && <View style={m.wrap}>{cropNames.map(name => <Choice key={name} label={name}
                                selected={harvestCrop === name} onPress={() => setHarvestCrop(name)} />)}</View>}
                            <TextInput style={e.field} value={harvestLbs} onChangeText={setHarvestLbs} keyboardType="decimal-pad"
                                accessibilityLabel="Harvest quantity" placeholder="Quantity" placeholderTextColor={Colors.textMuted} />
                            <View style={m.wrap}>{['lbs', 'bunches', 'flats', 'pints', 'half-pints', 'quarts'].map(u =>
                                <Choice key={u} label={u} selected={u === harvestUnit} onPress={() => setHarvestUnit(u)} />)}</View>
                            <Text style={e.label}>Issue with this harvest?</Text>
                            <View style={m.wrap}>{[false, true].map(v => <Choice key={String(v)} label={v ? 'Yes' : 'No'} selected={hasIssue === v}
                                onPress={() => { setHasIssue(v); if (!v) { setIssueCategories([]); setIssueNote(''); } }} />)}</View>
                            {hasIssue && <>
                                <View style={m.wrap}>{ISSUE_OPTIONS.map(opt => {
                                    const active = issueCategories.includes(opt.id);
                                    return <Choice key={opt.id} label={opt.label} selected={active}
                                        onPress={() => setIssueCategories(prev => active ? prev.filter(id => id !== opt.id) : [...prev, opt.id])} />;
                                })}</View>
                                <TextInput style={e.field} value={issueNote} onChangeText={setIssueNote}
                                    accessibilityLabel="Describe the issue" placeholder="Describe the issue" placeholderTextColor={Colors.textMuted} />
                            </>}
                        </>}
                    </ScrollView>
                    <ActionButton label="Save entry" variant="plan" fullWidth onPress={handleSave} loading={saving}
                        disabled={!entryDate || (entryType === 'note' ? !newText.trim() : !harvestCrop.trim() || !(parseFloat(harvestLbs) > 0))} />
                </Animated.View>
            </KeyboardAvoidingView>
        </Modal>}
    </View>;
}

const styles = StyleSheet.create({
    split: { flex: 1, flexDirection: 'row', gap: 24 },
    sidebar: { width: 240 },
    log: { minHeight: 48 },
    month: { ...TypeScale.section, color: Colors.primaryGreen },
    fab: { alignSelf: 'flex-end', paddingVertical: 16 },
    editor: { width: '100%', maxWidth: 560, maxHeight: '100%', borderRadius: 12, backgroundColor: Colors.surface, padding: 16, gap: 12 },
    filterSheet: { height: '80%', padding: 16, backgroundColor: Colors.surface, borderRadius: 12 },
    scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.scrim, paddingHorizontal: 12 },
    date: { fontSize: 16, minHeight: 44, width: 166, borderWidth: 1, borderColor: Colors.borderControl, borderRadius: 8, color: Colors.textPrimary, backgroundColor: Colors.surface },
    notes: { minHeight: 112, paddingTop: 12, textAlignVertical: 'top' },
});
