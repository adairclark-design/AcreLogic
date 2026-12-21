import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
    View, Text, StyleSheet, ScrollView, TouchableOpacity,
    TextInput, Animated, Platform, Alert, KeyboardAvoidingView, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { BotanicalIcon, ActionButton } from '../components/ui';
import { loadJournalEntries, saveJournalEntry, deleteJournalEntry, updateJournalEntryDate, saveActualHarvest, updateActualHarvestDate, loadBlocksForPlan, loadBlockBeds } from '../services/persistence';
import GlobalNavBar from '../components/GlobalNavBar';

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
const EntryCard = ({ entry, onDelete, onUpdateDate, reducedMotion }) => {
    const scaleAnim = useRef(new Animated.Value(1)).current;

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

    const handlePressIn = () => animateTiming(scaleAnim, { toValue: 0.985, duration: DURATION.press }, reducedMotion);
    const handlePressOut = () => animateTiming(scaleAnim, { toValue: 1, duration: DURATION.press }, reducedMotion);

    let tagColor = Colors.textSecondary;
    let bgStyle = { backgroundColor: Colors.inset };

    if (entry.bedTag && !entry.bedTag.endsWith('General')) {
        tagColor = Colors.accentText;
        bgStyle = { backgroundColor: Colors.accentSoft };
    }

    const dateValue = entry.date ? entry.date.split('T')[0] : '';

    return (
        <Animated.View style={[styles.entryCard, { transform: [{ scale: scaleAnim }] }]}>
            <View style={styles.entryHeader}>
                <View style={styles.entryMeta}>
                    {Platform.OS === 'web' ? (
                        <div style={{ position: 'relative', display: 'inline-block' }}>
                            <input
                                type="date"
                                value={dateValue}
                                onChange={(e) => onUpdateDate(entry.id, e.target.value)}
                                style={{
                                    position: 'absolute',
                                    opacity: 0,
                                    width: '100%',
                                    height: '100%',
                                    cursor: 'pointer',
                                }}
                            />
                            <Text style={[styles.entryDate, { textDecorationLine: 'underline', textDecorationStyle: 'dotted' }]}>{formatDate(entry.date)}</Text>
                        </div>
                    ) : (
                        <Text style={styles.entryDate}>{formatDate(entry.date)}</Text>
                    )}
                    <Text style={styles.entryTime}>{formatTime(entry.date)}</Text>
                </View>
                {entry.bedTag && (
                    <View style={[styles.bedTag, bgStyle]}>
                        <Text style={[styles.bedTagText, { color: tagColor }]}>{entry.bedTag}</Text>
                    </View>
                )}
                <TouchableOpacity
                    style={styles.deleteBtn}
                    onPress={confirmDelete}
                    onPressIn={handlePressIn}
                    onPressOut={handlePressOut}
                    accessibilityRole="button"
                    accessibilityLabel="Delete entry"
                >
                    <BotanicalIcon name="trash-2" size={14} color={Colors.dangerText} />
                </TouchableOpacity>
            </View>
            <Text style={styles.entryText}>{entry.text}</Text>
        </Animated.View>
    );
};

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function FieldJournalScreen({ navigation, route }) {
    const reducedMotion = useReducedMotion();
    const { width } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const isMobile = width < 768;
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
        const loadedEntries = loadJournalEntries();
        setEntries(loadedEntries);

        const planId = route?.params?.planId;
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
    }, [route?.params?.planId, route?.params?.initialText, route?.params?.initialBedTag, navigation, reducedMotion]));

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

    const filteredEntries = activeBlockId === 'ALL'
        ? [...entries].sort((a, b) => new Date(b.date || b.createdAt) - new Date(a.date || a.createdAt))
        : entries.filter(e => {
            if (activeBedNum === 'General') {
                if (e.bedTag && e.bedTag.startsWith(currentBlockName)) return true;
                if (!activeBlock && (e.bedTag === 'General' || (e.bedTag && e.bedTag.startsWith('Bed ')))) return true;
                return false;
            }
            if (e.bedTag === currentBedTag) return true;
            if (!activeBlock && e.bedTag === `Bed ${activeBedNum}`) return true;
            return false;
        });

    const openForm = () => {
        setShowForm(true);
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
                    bedTag: currentBedTag,
                    text,
                    date: finalISODate,
                    harvestId: actualHarvestEntry?.id,
                });
                if (journalEntry) setEntries(prev => [journalEntry, ...prev]);
            } else {
                const text = newText.trim();
                if (!text) return;
                const entry = saveJournalEntry({ bedTag: currentBedTag, text, date: finalISODate });
                if (entry) setEntries(prev => [entry, ...prev]);
            }
            closeForm();
        } finally {
            setSaving(false);
        }
    }, [newText, currentBedTag, entryType, harvestCrop, harvestLbs, harvestUnit, hasIssue, issueCategories, issueNote, activeBedNum, entryDate]);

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

    return (
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <GlobalNavBar navigation={navigation} farmProfile={route?.params?.farmProfile ?? {}} planId={route?.params?.planId ?? null} activeRoute="FieldJournal" />

            {/* Block & Quadrant Nav Header */}
            <View style={styles.header}>
                <View style={styles.titleRow}>
                    <Text style={styles.pageEyebrow}>FIELD LOG</Text>
                    <Text style={styles.pageTitle}>Field Journal</Text>
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.blockTabsScroll} contentContainerStyle={styles.blockTabsContainer}>
                    <TouchableOpacity
                        key="ALL"
                        style={[styles.blockTabBtn, activeBlockId === 'ALL' && styles.blockTabBtnActive]}
                        onPress={() => { setActiveBlockId('ALL'); setActiveBedNum('General'); }}
                    >
                        <Text style={[styles.blockTabBtnText, activeBlockId === 'ALL' && styles.blockTabBtnTextActive]}>ALL</Text>
                    </TouchableOpacity>
                    {blocks.map(b => (
                        <TouchableOpacity
                            key={b.id}
                            style={[styles.blockTabBtn, activeBlockId === b.id && styles.blockTabBtnActive]}
                            onPress={() => { setActiveBlockId(b.id); setActiveBedNum('General'); }}
                        >
                            <Text style={[styles.blockTabBtnText, activeBlockId === b.id && styles.blockTabBtnTextActive]}>
                                {b.name}
                            </Text>
                        </TouchableOpacity>
                    ))}
                    {blocks.length === 0 && (
                        <Text style={styles.noBlocksText}>No blocks configured.</Text>
                    )}
                </ScrollView>

                {quadrants.length > 1 && (
                    <View style={styles.quadrantTabsContainer}>
                        {quadrants.map(q => (
                            <TouchableOpacity
                                key={q}
                                style={[styles.quadrantTabBtn, activeQuadrant === q && styles.quadrantTabBtnActive]}
                                onPress={() => { setActiveQuadrant(q); setActiveBedNum('General'); }}
                            >
                                <Text style={[styles.quadrantTabBtnText, activeQuadrant === q && styles.quadrantTabBtnTextActive]}>{q}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                )}
            </View>

            {/* Split Pane View (collapses sidebar to horizontal chip strip on <768px) */}
            <View style={[styles.splitPane, isMobile && styles.splitPaneMobile]}>
                {activeBlockId !== 'ALL' && (
                    isMobile ? (
                        <View style={styles.bedChipBar}>
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={styles.bedChipRow}
                            >
                                <TouchableOpacity
                                    style={[styles.bedChip, activeBedNum === 'General' && styles.bedChipActive]}
                                    onPress={() => setActiveBedNum('General')}
                                    accessibilityRole="button"
                                >
                                    <Text style={[styles.bedChipText, activeBedNum === 'General' && styles.bedChipTextActive]}>
                                        General
                                    </Text>
                                </TouchableOpacity>
                                {bedList.map(num => (
                                    <TouchableOpacity
                                        key={num}
                                        style={[styles.bedChip, activeBedNum === num && styles.bedChipActive]}
                                        onPress={() => setActiveBedNum(num)}
                                        accessibilityRole="button"
                                    >
                                        <Text style={[styles.bedChipText, activeBedNum === num && styles.bedChipTextActive]}>
                                            Bed {num}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </ScrollView>
                        </View>
                    ) : (
                        <View style={styles.sidebar}>
                            <View style={styles.bedListHeader}>
                                <Text style={styles.sidebarSectionTitle}>{currentBlockName.toUpperCase()}</Text>
                            </View>
                            <ScrollView
                                style={styles.bedListScroll}
                                showsVerticalScrollIndicator={false}
                                contentContainerStyle={{ paddingBottom: 250 }}
                            >
                                <TouchableOpacity
                                    style={[styles.bedBtn, activeBedNum === 'General' && styles.bedBtnActive]}
                                    onPress={() => setActiveBedNum('General')}
                                >
                                    <Text style={[styles.bedBtnText, activeBedNum === 'General' && styles.bedBtnTextActive]}>Block General</Text>
                                </TouchableOpacity>

                                {bedList.map(num => (
                                    <TouchableOpacity
                                        key={num}
                                        style={[styles.bedBtn, activeBedNum === num && styles.bedBtnActive]}
                                        onPress={() => setActiveBedNum(num)}
                                    >
                                        <Text style={[styles.bedBtnText, activeBedNum === num && styles.bedBtnTextActive]}>Bed {num}</Text>
                                    </TouchableOpacity>
                                ))}
                            </ScrollView>
                        </View>
                    )
                )}

                <View style={[styles.mainArea, Platform.OS === 'web' && { overflowY: 'hidden' }]}>
                    <View style={styles.mainHeader}>
                        <Text style={styles.mainHeaderText}>
                            {activeBlockId === 'ALL' ? 'All Entries — Newest First' : `Viewing: ${currentBedTag}`}
                        </Text>

                        {!showForm && (
                            <TouchableOpacity style={styles.addBtnSmall} onPress={openForm} accessibilityRole="button">
                                <BotanicalIcon name="plus" size={14} color={Colors.cream} />
                                <Text style={styles.addBtnSmallText}>New Entry</Text>
                            </TouchableOpacity>
                        )}
                    </View>

                    <Animated.ScrollView
                        style={[{ flex: 1, opacity: fadeAnim }, Platform.OS === 'web' && { overflowY: 'scroll' }]}
                        contentContainerStyle={[styles.listContent, { paddingBottom: 250 }]}
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                    >
                        {filteredEntries.length === 0 ? (
                            <View style={styles.emptyView}>
                                <View style={styles.emptyIconWrap}>
                                    <BotanicalIcon name="book-open" size={28} color={Colors.primaryGreen} />
                                </View>
                                <Text style={styles.emptyTitle}>No notes for this bed</Text>
                                <Text style={styles.emptySubtitle}>Log observations, pest tracking, and daily harvest amounts.</Text>
                                {!showForm && (
                                    <ActionButton
                                        label="Add First Note"
                                        icon="plus"
                                        onPress={openForm}
                                        style={styles.emptyAddBtn}
                                    />
                                )}
                            </View>
                        ) : (() => {
                            if (activeBlockId === 'ALL' || activeBedNum !== 'General') {
                                return filteredEntries.map(entry => (
                                    <EntryCard key={entry.id} entry={entry} onDelete={handleDelete} onUpdateDate={handleUpdateDate} reducedMotion={reducedMotion} />
                                ));
                            }
                            const monthSections = [];
                            const seenKeys = {};
                            for (const e of filteredEntries) {
                                const label = new Date(e.date || e.createdAt).toLocaleString('default', { month: 'long', year: 'numeric' });
                                if (!seenKeys[label]) { seenKeys[label] = true; monthSections.push({ label, entries: [] }); }
                                monthSections[monthSections.length - 1].entries.push(e);
                            }
                            return monthSections.map(section => (
                                <View key={section.label} style={{ width: '100%' }}>
                                    <Text style={styles.monthHeader}>{section.label}</Text>
                                    <View style={styles.listContentFlat}>
                                        {section.entries.map(entry => (
                                            <EntryCard key={entry.id} entry={entry} onDelete={handleDelete} onUpdateDate={handleUpdateDate} reducedMotion={reducedMotion} />
                                        ))}
                                    </View>
                                </View>
                            ));
                        })()}
                        <View style={{ height: showForm ? 400 : 100 }} />
                    </Animated.ScrollView>
                </View>
            </View>

            {/* Centered Modal form */}
            {showForm && (
                <KeyboardAvoidingView
                    style={styles.formOverlay}
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                >
                    <Animated.View style={[
                        styles.form,
                        { opacity: formOpacity, transform: [{ scale: formScale }] },
                    ]}>
                        <View style={styles.formContentOuter}>
                            <View style={styles.formHeaderRow}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.formTitle}>Add to {currentBedTag}</Text>
                                    <View style={styles.datePickerWrap}>
                                        <Text style={styles.datePickerLabel}>Date:</Text>
                                        {Platform.OS === 'web' ? (
                                            <input
                                                type="date"
                                                value={entryDate}
                                                onChange={e => setEntryDate(e.target.value)}
                                                style={{ border: 'none', background: 'transparent', outline: 'none', color: Colors.textSecondary, fontSize: 16, fontWeight: '600', cursor: 'pointer' }}
                                            />
                                        ) : (
                                            <TextInput
                                                style={styles.nativeDateInput}
                                                value={entryDate}
                                                onChangeText={setEntryDate}
                                                placeholder="YYYY-MM-DD"
                                                placeholderTextColor={Colors.textSecondary}
                                                accessibilityLabel="Entry date YYYY-MM-DD"
                                            />
                                        )}
                                    </View>
                                </View>
                                <TouchableOpacity
                                    style={styles.closeX}
                                    onPress={closeForm}
                                    accessibilityRole="button"
                                    accessibilityLabel="Close form"
                                >
                                    <BotanicalIcon name="x" size={18} color={Colors.textSecondary} />
                                </TouchableOpacity>
                            </View>

                            <View style={styles.typeRow}>
                                <TouchableOpacity style={[styles.typeBtn, entryType === 'note' && styles.typeBtnActive]} onPress={() => setEntryType('note')}>
                                    <BotanicalIcon name="book-open" size={14} color={entryType === 'note' ? Colors.cream : Colors.primaryGreen} />
                                    <Text style={[styles.typeBtnText, entryType === 'note' && styles.typeBtnTextActive]}>Note</Text>
                                </TouchableOpacity>
                                <TouchableOpacity style={[styles.typeBtn, entryType === 'harvest' && styles.typeBtnActive]} onPress={() => setEntryType('harvest')}>
                                    <BotanicalIcon name="package" size={14} color={entryType === 'harvest' ? Colors.cream : Colors.primaryGreen} />
                                    <Text style={[styles.typeBtnText, entryType === 'harvest' && styles.typeBtnTextActive]}>Log Harvest</Text>
                                </TouchableOpacity>
                            </View>

                            <ScrollView style={styles.formBodyScroll} contentContainerStyle={styles.formBodyScrollContent} keyboardShouldPersistTaps="handled">
                                {entryType === 'harvest' ? (
                                    <View style={styles.harvestForm}>
                                        <TextInput
                                            style={styles.harvestInput}
                                            value={harvestCrop}
                                            onChangeText={setHarvestCrop}
                                            placeholder="Crop name (e.g. Arugula)"
                                            placeholderTextColor={Colors.textSecondary}
                                            autoFocus
                                        />
                                        {(() => {
                                            if (activeBedNum === 'General') return null;
                                            const bedData = loadBlockBeds(activeBlockId) || {};
                                            const successions = bedData[activeBedNum]?.successions || [];
                                            const now = Date.now();
                                            const cropNames = [...new Set(
                                                [...successions]
                                                    .sort((a, b) => Math.abs(new Date(a.start_date || 0) - now) - Math.abs(new Date(b.start_date || 0) - now))
                                                    .map(s => s.crop_name)
                                                    .filter(Boolean)
                                            )];
                                            if (!cropNames.length) return null;
                                            return (
                                                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.cropChipScroll} contentContainerStyle={styles.cropChipRow}>
                                                    {cropNames.map(name => (
                                                        <TouchableOpacity key={name} style={[styles.cropChip, harvestCrop === name && styles.cropChipActive]} onPress={() => setHarvestCrop(name)}>
                                                            <Text style={[styles.cropChipText, harvestCrop === name && styles.cropChipTextActive]}>{name}</Text>
                                                        </TouchableOpacity>
                                                    ))}
                                                </ScrollView>
                                            );
                                        })()}
                                        <View style={styles.lbsRow}>
                                            <TextInput
                                                style={[styles.harvestInput, styles.lbsInput]}
                                                value={harvestLbs}
                                                onChangeText={setHarvestLbs}
                                                placeholder="Weight"
                                                placeholderTextColor={Colors.textSecondary}
                                                keyboardType="decimal-pad"
                                            />
                                        </View>
                                        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.unitChipScroll} contentContainerStyle={styles.unitChipRow}>
                                            {['lbs', 'bunches', 'flats', 'pints', 'half-pints', 'quarts'].map(u => (
                                                <TouchableOpacity
                                                    key={u}
                                                    style={[styles.unitChip, harvestUnit === u && styles.unitChipActive]}
                                                    onPress={() => setHarvestUnit(u)}
                                                >
                                                    <Text style={[styles.unitChipText, harvestUnit === u && styles.unitChipTextActive]}>{u}</Text>
                                                </TouchableOpacity>
                                            ))}
                                        </ScrollView>

                                        <View style={styles.issueSection}>
                                            <Text style={styles.issueQuestion}>Issue with this harvest?</Text>
                                            <View style={styles.issueYNRow}>
                                                {[{ v: false, label: 'No' }, { v: true, label: 'Yes' }].map(opt => (
                                                    <TouchableOpacity
                                                        key={String(opt.v)}
                                                        style={[styles.issueYNBtn, hasIssue === opt.v && (opt.v ? styles.issueYNBtnYes : styles.issueYNBtnNo)]}
                                                        onPress={() => { setHasIssue(opt.v); if (!opt.v) { setIssueCategories([]); setIssueNote(''); } }}
                                                    >
                                                        <Text style={[styles.issueYNText, hasIssue === opt.v && styles.issueYNTextActive]}>{opt.label}</Text>
                                                    </TouchableOpacity>
                                                ))}
                                            </View>
                                            {hasIssue === true && (
                                                <View style={styles.issueCategoryWrap}>
                                                    <View style={styles.issueCategoryChips}>
                                                        {ISSUE_OPTIONS.map(opt => {
                                                            const active = issueCategories.includes(opt.id);
                                                            return (
                                                                <TouchableOpacity key={opt.id} style={[styles.issueChip, active && styles.issueChipActive]} onPress={() => setIssueCategories(p => active ? p.filter(x => x !== opt.id) : [...p, opt.id])}>
                                                                    <BotanicalIcon name={opt.iconName} size={11} color={Colors.dangerText} />
                                                                    <Text style={[styles.issueChipText, active && styles.issueChipTextActive]}>{opt.label}</Text>
                                                                </TouchableOpacity>
                                                            );
                                                        })}
                                                    </View>
                                                    <TextInput style={styles.issueNoteInput} value={issueNote} onChangeText={setIssueNote} placeholder="Describe the issue" placeholderTextColor={Colors.textSecondary} />
                                                </View>
                                            )}
                                        </View>
                                    </View>
                                ) : (
                                    <View style={styles.noteSection}>
                                        <View style={styles.quickTagRow}>
                                            {QUICK_NOTE_TAGS.map(tag => {
                                                const active = selectedQuickTag === tag;
                                                return (
                                                    <TouchableOpacity
                                                        key={tag}
                                                        style={[styles.quickTagChip, active && styles.quickTagChipActive]}
                                                        onPress={() => handleQuickTag(tag)}
                                                        accessibilityRole="button"
                                                        accessibilityState={{ selected: active }}
                                                    >
                                                        <Text style={[styles.quickTagText, active && styles.quickTagTextActive]}>
                                                            {tag}
                                                        </Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>
                                        <TextInput
                                            style={styles.noteInput}
                                            value={newText}
                                            onChangeText={setNewText}
                                            placeholder="Observe pests, growth, soil conditions..."
                                            placeholderTextColor={Colors.textSecondary}
                                            multiline
                                            autoFocus
                                        />
                                        {hasSpeechRecognition && (
                                            <TouchableOpacity
                                                style={[styles.dictationBtn, isListening && styles.dictationBtnActive]}
                                                onPress={toggleDictation}
                                                accessibilityRole="button"
                                                accessibilityLabel={isListening ? 'Stop voice dictation' : 'Start voice dictation'}
                                            >
                                                <BotanicalIcon
                                                    name={isListening ? 'mic-off' : 'mic'}
                                                    size={15}
                                                    color={isListening ? Colors.cream : Colors.primaryGreen}
                                                />
                                                <Text style={[styles.dictationBtnText, isListening && styles.dictationBtnTextActive]}>
                                                    {isListening ? 'Listening… Tap to stop' : 'Dictate Note'}
                                                </Text>
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                )}
                            </ScrollView>

                            <ActionButton
                                label={`Save to ${currentBedTag}`}
                                onPress={handleSave}
                                disabled={(entryType === 'note' ? !newText.trim() : (!harvestCrop.trim() || !harvestLbs)) || saving}
                                loading={saving}
                                fullWidth
                                style={styles.saveBtn}
                            />
                        </View>
                    </Animated.View>
                </KeyboardAvoidingView>
            )}

            {/* Mobile floating + Log Note FAB */}
            {isMobile && !showForm && (
                <TouchableOpacity
                    style={[styles.mobileFab, { bottom: Math.max(74, insets.bottom + 74) }]}
                    onPress={openForm}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel="Log Note"
                >
                    <BotanicalIcon name="plus" size={16} color={Colors.cream} />
                    <Text style={styles.mobileFabText}>Log Note</Text>
                </TouchableOpacity>
            )}
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.canvas, ...Platform.select({ web: { height: '100dvh', overflow: 'hidden' } }) },
    header: {
        paddingTop: Spacing.sm, paddingHorizontal: Spacing.lg, paddingBottom: 4,
        backgroundColor: Colors.deepForest,
    },
    titleRow: { paddingBottom: 8 },
    pageEyebrow: { ...TypeScale.eyebrow, fontSize: 10, color: Colors.warmTan },
    pageTitle: { fontFamily: FontFamily.display, fontSize: 26, lineHeight: 32, color: Colors.cream },

    blockTabsScroll: { maxHeight: 46, marginBottom: Spacing.xs },
    blockTabsContainer: { gap: Spacing.sm, paddingBottom: Spacing.xs },
    blockTabBtn: {
        paddingVertical: 7, paddingHorizontal: 15,
        backgroundColor: 'rgba(245,245,220,0.12)',
        borderRadius: Radius.full,
        borderWidth: 1, borderColor: 'rgba(245,245,220,0.16)',
    },
    blockTabBtnActive: { backgroundColor: Colors.cream, borderColor: Colors.cream },
    blockTabBtnText: { color: Colors.textInverseMuted, fontFamily: FontFamily.sansSemiBold, fontSize: 13 },
    blockTabBtnTextActive: { color: Colors.primaryGreen, fontFamily: FontFamily.sansBold },
    noBlocksText: { paddingHorizontal: Spacing.md, fontFamily: FontFamily.sansRegular, fontSize: 13, color: Colors.textInverseMuted, fontStyle: 'italic', alignSelf: 'center' },

    quadrantTabsContainer: { flexDirection: 'row', gap: Spacing.sm, paddingBottom: Spacing.sm, paddingHorizontal: 4 },
    quadrantTabBtn: { paddingVertical: 5, paddingHorizontal: 12, borderRadius: Radius.full, borderWidth: 1, borderColor: 'rgba(245,245,220,0.22)', backgroundColor: 'rgba(0,0,0,0.14)' },
    quadrantTabBtnActive: { backgroundColor: Colors.warmTan, borderColor: Colors.warmTan },
    quadrantTabBtnText: { color: Colors.textInverseMuted, fontFamily: FontFamily.sansSemiBold, fontSize: 11 },
    quadrantTabBtnTextActive: { color: Colors.textPrimary, fontFamily: FontFamily.sansBold },

    splitPane: { flex: 1, flexDirection: 'row' },
    splitPaneMobile: { flexDirection: 'column' },

    bedChipBar: {
        backgroundColor: Colors.inset,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        paddingVertical: 8,
    },
    bedChipRow: {
        paddingHorizontal: Spacing.md,
        gap: 6,
        alignItems: 'center',
    },
    bedChip: {
        paddingVertical: 7,
        paddingHorizontal: 13,
        minHeight: 36,
        justifyContent: 'center',
        borderRadius: Radius.full,
        backgroundColor: Colors.surface,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    bedChipActive: {
        backgroundColor: Colors.primaryGreen,
        borderColor: Colors.primaryGreen,
    },
    bedChipText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12.5,
        color: Colors.primaryGreen,
    },
    bedChipTextActive: {
        color: Colors.cream,
    },

    sidebar: {
        width: Platform.OS === 'web' ? 236 : 148,
        backgroundColor: Colors.inset,
        borderRightWidth: 1,
        borderRightColor: Colors.borderDecorative,
        display: 'flex',
        flexDirection: 'column',
        ...Platform.select({ web: { height: 'calc(100dvh - 150px)' } }),
    },
    sidebarSectionTitle: {
        ...TypeScale.eyebrow,
        fontSize: 10,
        color: Colors.textSecondary,
        paddingHorizontal: Spacing.md, paddingTop: Spacing.md, paddingBottom: 6,
    },

    bedListHeader: { backgroundColor: 'transparent' },
    bedListScroll: { flex: 1 },
    bedBtn: { paddingVertical: 12, paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative },
    bedBtnActive: { backgroundColor: Colors.surface, borderLeftWidth: 3, borderLeftColor: Colors.accentBg, paddingLeft: Spacing.md - 3 },
    bedBtnText: { fontFamily: FontFamily.sansMedium, fontSize: 13, color: Colors.textPrimary },
    bedBtnTextActive: { fontFamily: FontFamily.sansBold, color: Colors.primaryGreen },

    mainArea: { flex: 1, backgroundColor: Colors.canvas },
    mainHeader: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        paddingVertical: 10, paddingHorizontal: Spacing.md,
        backgroundColor: Colors.surface,
        borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative,
    },
    mainHeaderText: { fontFamily: FontFamily.sansBold, fontSize: 13, color: Colors.accentText },
    addBtnSmall: {
        flexDirection: 'row', alignItems: 'center', gap: 5,
        backgroundColor: Colors.primaryGreen,
        paddingVertical: 7, paddingHorizontal: 13,
        borderRadius: Radius.full,
        minHeight: 34,
    },
    addBtnSmallText: { color: Colors.cream, fontFamily: FontFamily.sansBold, fontSize: 12 },

    listContent: { padding: Spacing.md, gap: Spacing.sm, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
    listContentFlat: { gap: Spacing.sm, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
    monthHeader: {
        ...TypeScale.eyebrow,
        fontSize: 11,
        color: Colors.textSecondary,
        marginTop: Spacing.md, marginBottom: 8,
        paddingBottom: 4, borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative,
        width: '100%',
    },
    emptyView: { alignItems: 'center', paddingVertical: 64, gap: 10, width: '100%' },
    emptyIconWrap: {
        width: 58, height: 58, borderRadius: 29,
        backgroundColor: Colors.selectedBg,
        alignItems: 'center', justifyContent: 'center',
        borderWidth: 1, borderColor: Colors.borderDecorative,
    },
    emptyTitle: { fontFamily: FontFamily.display, fontSize: 24, color: Colors.primaryGreen },
    emptySubtitle: { fontFamily: FontFamily.sansRegular, fontSize: 14, color: Colors.textSecondary, textAlign: 'center', paddingHorizontal: 24, lineHeight: 20 },
    emptyAddBtn: { marginTop: 6 },

    entryCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.md, padding: 12, gap: Spacing.xs,
        borderWidth: 1, borderColor: Colors.borderDecorative,
        minWidth: 280, maxWidth: '100%', flexGrow: 1,
        ...Elevation.card,
    },
    entryHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    entryMeta: { flex: 1, gap: 1 },
    entryDate: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.primaryGreen, fontVariant: ['tabular-nums'] },
    entryTime: { fontFamily: FontFamily.sansMedium, fontSize: 10, color: Colors.textSecondary, fontVariant: ['tabular-nums'] },
    bedTag: { paddingVertical: 3, paddingHorizontal: 9, borderRadius: Radius.full },
    bedTagText: { fontFamily: FontFamily.sansBold, fontSize: 11 },
    deleteBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: Colors.dangerBg, alignItems: 'center', justifyContent: 'center' },
    entryText: { fontFamily: FontFamily.sansRegular, fontSize: 13, color: Colors.textPrimary, lineHeight: 19 },

    formOverlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.overlayDark, zIndex: 100 },
    form: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.lg,
        borderWidth: 1, borderColor: Colors.borderDecorative,
        width: '92%', maxWidth: 600,
        maxHeight: '88%',
        overflow: 'hidden',
        ...Elevation.modal,
        ...Platform.select({ web: { maxHeight: '88dvh', display: 'flex', flexDirection: 'column' } }),
    },
    formContentOuter: { paddingBottom: Spacing.lg, paddingTop: Spacing.lg, paddingHorizontal: Spacing.lg, width: '100%', flexShrink: 1 },
    formHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.sm },
    formTitle: { fontFamily: FontFamily.display, fontSize: 20, color: Colors.primaryGreen, marginBottom: 2 },
    datePickerWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
    datePickerLabel: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.textSecondary },
    nativeDateInput: {
        borderWidth: 1,
        borderColor: Colors.borderControl,
        borderRadius: Radius.sm,
        paddingHorizontal: 8,
        paddingVertical: 4,
        fontFamily: FontFamily.sansMedium,
        fontSize: 16,
        color: Colors.textPrimary,
        backgroundColor: Colors.white,
        minWidth: 132,
        fontVariant: ['tabular-nums'],
    },
    closeX: { width: 40, height: 40, borderRadius: 20, backgroundColor: Colors.inset, alignItems: 'center', justifyContent: 'center' },

    noteSection: { gap: Spacing.sm },
    quickTagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    quickTagChip: {
        paddingVertical: 6,
        paddingHorizontal: 12,
        minHeight: 36,
        justifyContent: 'center',
        borderRadius: Radius.full,
        backgroundColor: Colors.inset,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    quickTagChipActive: {
        backgroundColor: Colors.primaryGreen,
        borderColor: Colors.primaryGreen,
    },
    quickTagText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12.5,
        color: Colors.primaryGreen,
    },
    quickTagTextActive: {
        color: Colors.cream,
    },
    dictationBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        minHeight: 40,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: Radius.sm,
        borderWidth: 1,
        borderColor: Colors.borderControl,
        backgroundColor: Colors.selectedBg,
        alignSelf: 'flex-start',
    },
    dictationBtnActive: {
        backgroundColor: Colors.dangerText,
        borderColor: Colors.dangerText,
    },
    dictationBtnText: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 12.5,
        color: Colors.primaryGreen,
    },
    dictationBtnTextActive: {
        color: Colors.cream,
    },
    noteInput: {
        borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm, padding: Spacing.sm,
        fontFamily: FontFamily.sansRegular, fontSize: 16, color: Colors.textPrimary,
        minHeight: 120, textAlignVertical: 'top',
        backgroundColor: Colors.white,
    },
    saveBtn: { marginTop: Spacing.md },

    mobileFab: {
        position: Platform.OS === 'web' ? 'fixed' : 'absolute',
        right: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: Colors.primaryGreen,
        borderRadius: Radius.full,
        paddingVertical: 12,
        paddingHorizontal: 18,
        minHeight: 46,
        zIndex: 50,
        ...Elevation.lifted,
    },
    mobileFabText: {
        fontFamily: FontFamily.sansBold,
        fontSize: 14,
        color: Colors.cream,
    },

    typeRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm },
    typeBtn: {
        flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
        paddingVertical: 10, borderRadius: Radius.sm,
        borderWidth: 1.5, borderColor: Colors.borderDecorative,
        backgroundColor: Colors.inset,
        minHeight: 42,
    },
    typeBtnActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    typeBtnText: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.primaryGreen },
    typeBtnTextActive: { color: Colors.cream },

    formBodyScroll: { flexShrink: 1, maxHeight: 420, ...Platform.select({ web: { maxHeight: '55dvh', overflowY: 'scroll' } }) },
    formBodyScrollContent: { gap: Spacing.sm, paddingBottom: 20 },
    harvestForm: { gap: Spacing.sm },
    harvestInput: {
        borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm,
        padding: 10, fontFamily: FontFamily.sansRegular, fontSize: 16, color: Colors.textPrimary,
        backgroundColor: Colors.white,
        fontVariant: ['tabular-nums'],
    },
    lbsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
    lbsInput: { flex: 1 },
    unitChipScroll: { marginTop: 2 },
    unitChipRow: { flexDirection: 'row', gap: 6, paddingVertical: 2 },
    unitChip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.borderDecorative, backgroundColor: Colors.inset },
    unitChipActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    unitChipText: { fontFamily: FontFamily.sansBold, fontSize: 11, color: Colors.primaryGreen },
    unitChipTextActive: { color: Colors.cream },

    issueSection: { borderTopWidth: 1, borderTopColor: Colors.borderDecorative, paddingTop: Spacing.sm, marginTop: Spacing.sm, gap: Spacing.xs },
    issueQuestion: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.primaryGreen },
    issueYNRow: { flexDirection: 'row', gap: Spacing.sm },
    issueYNBtn: { flex: 1, paddingVertical: 9, borderRadius: Radius.sm, borderWidth: 1.5, borderColor: Colors.borderDecorative, alignItems: 'center', backgroundColor: Colors.inset },
    issueYNBtnNo:  { backgroundColor: Colors.successBg, borderColor: Colors.successText },
    issueYNBtnYes: { backgroundColor: Colors.dangerBg, borderColor: Colors.dangerText },
    issueYNText: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.textSecondary },
    issueYNTextActive: { color: Colors.textPrimary },

    issueCategoryWrap: { gap: Spacing.xs, marginTop: 4 },
    issueCategoryChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    issueChip: {
        flexDirection: 'row', alignItems: 'center', gap: 4,
        paddingVertical: 6, paddingHorizontal: 10, borderRadius: Radius.full,
        borderWidth: 1.5, borderColor: 'rgba(158,31,31,0.3)', backgroundColor: Colors.dangerBg,
    },
    issueChipActive: { backgroundColor: '#F5CACA', borderColor: Colors.dangerText },
    issueChipText: { fontFamily: FontFamily.sansBold, fontSize: 11, color: Colors.dangerText },
    issueChipTextActive: { color: Colors.dangerText },

    cropChipScroll: { marginTop: 2 },
    cropChipRow: { flexDirection: 'row', gap: 6, paddingVertical: 2 },
    cropChip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.borderDecorative, backgroundColor: Colors.inset },
    cropChipActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    cropChipText: { fontFamily: FontFamily.sansBold, fontSize: 11, color: Colors.primaryGreen },
    cropChipTextActive: { color: Colors.cream },
    issueNoteInput: {
        borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm,
        padding: 9, fontFamily: FontFamily.sansRegular, fontSize: 16, color: Colors.textPrimary,
        minHeight: 46, textAlignVertical: 'top', backgroundColor: Colors.dangerBg, marginTop: 4,
    },
});
