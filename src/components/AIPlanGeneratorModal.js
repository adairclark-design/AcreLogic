import { useIsFocused } from '@react-navigation/native';
import { DURATION, EASING, NATIVE_DRIVER } from '../theme';
import BotanicalIcon from './ui/BotanicalIcon';
/**
 * AIPlanGeneratorModal
 * ════════════════════
 * Bottom sheet modal that lets the user specify their CSA size,
 * calls Gemini for an optimized 8-bed plan, then applies it to bedSuccessions.
 *
 * Props:
 *   visible         - boolean
 *   farmProfile     - object
 *   frostFreeDays   - number
 *   onClose         - () => void
 *   onApplyPlan     - (bedSuccessions: object) => void  ← merged plan handed back
 */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity, Modal,
    TextInput, Animated, ActivityIndicator, ScrollView, Platform,
} from 'react-native';
import { Colors, Elevation, FontFamily, Spacing, Radius, Typography, Shadows, animateTiming, useReducedMotion } from '../theme';
import { callAiPlanGenerator } from '../services/aiAdvisorService';
import { getCropsForWindow, getCropById } from '../services/database';
import { getSuccessionCandidatesRanked, autoGenerateSuccessions } from '../services/successionEngine';
import { getCrop, resolveCropId } from '../services/cropCatalog';

const MEMBER_PRESETS = [10, 20, 30, 50, 100];

export default function AIPlanGeneratorModal({ visible, farmProfile, frostFreeDays, onClose, onApplyPlan }) {
    const [memberCount, setMemberCount] = useState(20);
    const [customCount, setCustomCount] = useState('');
    const [phase, setPhase] = useState('idle'); // idle | thinking | mapping | applying | done | error
    const [statusMsg, setStatusMsg] = useState('');
    const [planSummary, setPlanSummary] = useState(null);
    const [errorMsg, setErrorMsg] = useState('');

    const reducedMotion = useReducedMotion();
    const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : 60)).current;
    const opacityAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const focused = useIsFocused();
    const pulseAnim = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (visible) {
            setPhase('idle');
            setPlanSummary(null);
            setErrorMsg('');
            animateTiming(slideAnim, { toValue: 0, duration: DURATION.enter }, reducedMotion);
            animateTiming(opacityAnim, { toValue: 1, duration: DURATION.modal }, reducedMotion);
        } else {
            animateTiming(slideAnim, { toValue: 60, duration: DURATION.accordion }, reducedMotion);
            animateTiming(opacityAnim, { toValue: 0, duration: DURATION.sheet }, reducedMotion);
        }
    }, [visible, reducedMotion]);

    // Pulse only while the progress panel is visible.
    useEffect(() => {
        if (!focused || !visible || reducedMotion) {
            pulseAnim.setValue(1);
            return;
        }
        if (phase === 'thinking' || phase === 'mapping' || phase === 'applying') {
            const pulse = Animated.loop(
                Animated.sequence([
                    Animated.timing(pulseAnim, { toValue: 0.6, duration: DURATION.pulse, useNativeDriver: NATIVE_DRIVER, easing: EASING.standard }),
                    Animated.timing(pulseAnim, { toValue: 1, duration: DURATION.pulse, useNativeDriver: NATIVE_DRIVER, easing: EASING.standard }),
                ])
            );
            pulse.start();
            return () => pulse.stop();
        }
    }, [phase, visible, reducedMotion, pulseAnim, focused]);

    const effectiveMemberCount = customCount ? parseInt(customCount) || memberCount : memberCount;

    const handleGenerate = useCallback(async () => {
        setPhase('thinking');
        setStatusMsg('Asking AI to design your farm plan…');
        setErrorMsg('');

        try {
            // 1. Fetch available crops
            const allCrops = await getCropsForWindow(frostFreeDays, ['cool', 'warm'], ['Cover Crop']);
            const cropSummaries = allCrops.map(c => ({
                name: c.name,
                dtm: c.dtm,
                price: c.wholesale_price_per_lb ?? 2,
                yield_lbs: Math.round((c.yield_lbs_per_100ft ?? 50) * 0.5),
            }));

            // 2. Call Gemini for a crop plan
            const plan = await callAiPlanGenerator(farmProfile, effectiveMemberCount, cropSummaries);

            if (!plan?.beds?.length) throw new Error('AI returned an empty plan');

            setPhase('mapping');
            setStatusMsg('Matching AI suggestions to your crop database…');

            // 3. Map crop names → crop IDs + generate successions per bed
            const newBedSuccessions = {};
            const summary = [];

            for (const bedPlan of plan.beds) {
                const bedNum = bedPlan.bed;
                if (!bedNum || bedNum > 8) continue;

                const successions = [];
                let remainingDays = frostFreeDays;

                for (const cropName of (bedPlan.crops ?? [])) {
                    if (remainingDays < 20) break;

                    // Strict canonical/name match (replaces ambiguous 4-char prefix match)
                    const rawQuery = String(cropName || '').trim();
                    const qLower = rawQuery.toLowerCase();
                    if (!qLower) continue;
                    const escaped = qLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    const wordBoundary = new RegExp(`\\b${escaped}\\b`, 'i');
                    const match =
                        getCrop(resolveCropId(rawQuery)) ||
                        allCrops.find(c => (c.name || '').toLowerCase() === qLower) ||
                        allCrops.find(c => `${c.name || ''} ${c.variety || ''}`.trim().toLowerCase() === qLower) ||
                        allCrops.find(c => wordBoundary.test(c.name || '')) ||
                        null;
                    if (!match) continue;

                    // Use successionEngine to get a dated slot honoring exact canonical crop ID
                    const candidates = await getSuccessionCandidatesRanked(
                        { successions },
                        farmProfile ?? { frost_free_days: frostFreeDays },
                        { maxResults: 1, forceIncludeCropId: match.id }
                    ).catch(() => []);

                    const best = candidates.find(c => resolveCropId(c.crop?.id) === resolveCropId(match.id));
                    if (!best?.fits) continue;

                    const slot = {
                        crop_id: best.crop.id,
                        crop_name: best.crop.name,
                        variety: best.crop.variety,
                        emoji: best.crop.emoji,
                        dtm: best.crop.dtm,
                        harvest_window_days: best.crop.harvest_window_days,
                        feed_class: best.crop.feed_class,
                        category: best.crop.category,
                        start_date: best.start_date,
                        end_date: best.end_date,
                        succession_slot: successions.length + 1,
                        is_auto_generated: true,
                    };
                    successions.push(slot);
                    remainingDays -= (best.crop.dtm ?? 30) + (best.crop.harvest_window_days ?? 0);
                }

                if (successions.length > 0) {
                    newBedSuccessions[bedNum] = successions;
                    summary.push({ bed: bedNum, crops: successions.map(s => s.crop_name) });
                }
            }

            setPhase('done');
            setPlanSummary({ beds: summary, csa_notes: plan.csa_notes ?? '' });
            onApplyPlan(newBedSuccessions);

        } catch (err) {
            console.error('[AIPlanGenerator]', err);
            setPhase('error');
            setErrorMsg(err.message ?? 'Something went wrong');
        }
    }, [farmProfile, frostFreeDays, effectiveMemberCount]);

    const phaseIcons = { thinking: 'cpu', mapping: 'map', applying: 'clipboard' };

    return (
        <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
            <Animated.View style={[styles.scrim, { opacity: opacityAnim }]}>
                <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />
            </Animated.View>
            <Animated.View style={[styles.sheet, { transform: [{ translateY: slideAnim }] }]}>
                {/* Handle */}
                <View style={styles.handle} />

                {/* Header */}
                <View style={styles.header}>
                    <BotanicalIcon name="grid" color={Colors.primaryGreen} />
                    <View style={styles.headerText}>
                        <Text style={styles.title}>AI Plan Generator</Text>
                        <Text style={styles.subtitle}>Plan eight beds for weekly CSA shares</Text>
                    </View>
                    <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close plan generator" style={styles.closeBtn}>
                        <BotanicalIcon name="x" color={Colors.primaryGreen} />
                    </TouchableOpacity>
                </View>

                <ScrollView style={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                    {phase === 'idle' && (
                        <>
                            <Text style={styles.label}>How many CSA members are you planning for?</Text>

                            {/* Preset buttons */}
                            <View style={styles.presets}>
                                {MEMBER_PRESETS.map(n => (
                                    <TouchableOpacity
                                        key={n}
                                        style={[styles.presetBtn, memberCount === n && !customCount && styles.presetBtnActive]}
                                        onPress={() => { setMemberCount(n); setCustomCount(''); }}
                                    >
                                        <Text style={[styles.presetText, memberCount === n && !customCount && styles.presetTextActive]}>{n}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>

                            {/* Custom count input */}
                            <View style={styles.customRow}>
                                <Text style={styles.customLabel}>Custom count</Text>
                                <TextInput
                                    style={styles.customInput} accessibilityLabel="Custom member count"
                                    value={customCount}
                                    onChangeText={setCustomCount}
                                    keyboardType="numeric"
                                    placeholder="e.g. 45"
                                    placeholderTextColor={Colors.mutedText}
                                    maxLength={4}
                                />
                            </View>

                            <View style={styles.infoRow}>
                                <Text style={styles.infoText}>
                                    Plan for {effectiveMemberCount} weekly shares with a mix of crops.
                                </Text>
                            </View>

                            <TouchableOpacity style={[styles.generateBtn, Shadows.button]} onPress={handleGenerate}>
                                <Text style={styles.generateBtnText}>Generate farm plan</Text>
                            </TouchableOpacity>
                        </>
                    )}

                    {(phase === 'thinking' || phase === 'mapping' || phase === 'applying') && (
                        <View style={styles.progressView}>
                            <Animated.View style={{ opacity: pulseAnim }}>
                                <BotanicalIcon name={phaseIcons[phase]} color={Colors.primaryGreen} size={28} />
                            </Animated.View>
                            <ActivityIndicator color={Colors.primaryGreen} size="large" style={{ marginVertical: 12 }} />
                            <Text style={styles.progressMsg}>{statusMsg}</Text>
                            <Text style={styles.progressHint}>This takes 10–20 seconds ·  Powered by Gemini</Text>
                        </View>
                    )}

                    {phase === 'done' && planSummary && (
                        <View style={styles.resultView}>
                            <Text style={styles.resultTitle}>Plan applied</Text>
                            {planSummary.csa_notes ? (
                                <View style={styles.notesCard}>
                                    <Text style={styles.notesText}>"{planSummary.csa_notes}"</Text>
                                </View>
                            ) : null}
                            {planSummary.beds.map(b => (
                                <View key={b.bed} style={styles.resultRow}>
                                    <Text style={styles.resultBedNum}>Bed {b.bed}</Text>
                                    <Text style={styles.resultCrops} numberOfLines={1}>{b.crops.join(' → ')}</Text>
                                </View>
                            ))}
                            <TouchableOpacity style={[styles.doneBtn, Shadows.button]} onPress={onClose}>
                                <Text style={styles.doneBtnText}>View My Plan →</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {phase === 'error' && (
                        <View style={styles.errorView}>
                            <BotanicalIcon name="alert-circle" color={Colors.dangerText} />
                            <Text style={styles.errorTitle}>Plan generation failed</Text>
                            <Text style={styles.errorMsg}>{errorMsg}</Text>
                            <TouchableOpacity style={styles.retryBtn} onPress={() => setPhase('idle')}>
                                <Text style={styles.retryBtnText}>Try Again</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    <View style={{ height: 40 }} />
                </ScrollView>
            </Animated.View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: Colors.scrim, zIndex: 20 },
    sheet: {
        position: 'absolute', bottom: 0, width:"100%", maxWidth:560, alignSelf:"center",
        backgroundColor: Colors.surface,
        borderTopLeftRadius: 16, borderTopRightRadius: 16,
        borderTopWidth: 1, borderColor: Colors.borderDecorative,
        zIndex: 21, paddingBottom: 12, maxHeight: '85%',
        ...Elevation.modal,
    },
    handle: { width: 40, height: 4, backgroundColor: Colors.borderDecorative, borderRadius: 2, alignSelf: 'center', marginTop: 10, marginBottom: 4 },

    header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative, gap: Spacing.sm },
    headerIcon: { fontSize: 28 },
    headerText: { flex: 1, gap: 2 },
    title: { fontFamily: FontFamily.display, fontSize: 20, color: Colors.primaryGreen },
    subtitle: { fontFamily: FontFamily.sansMedium, fontSize: 12, color: Colors.textSecondary },
    closeBtn: { width: 44, height: 44, borderRadius: 8, backgroundColor: Colors.inset, alignItems: 'center', justifyContent: 'center' },
    closeBtnText: { fontSize: 12, color: Colors.primaryGreen },

    body: { paddingHorizontal: Spacing.lg },

    label: { fontSize: Typography.base ?? 15, fontWeight: '600', color: Colors.primaryGreen, marginTop: Spacing.lg, marginBottom: Spacing.sm },

    presets: { flexWrap:"wrap", flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm },
    presetBtn: { minHeight:44, justifyContent:"center", flex: 1, paddingVertical: 10, borderRadius: Radius.sm, backgroundColor: Colors.inset, borderWidth: 1.5, borderColor: Colors.borderControl, alignItems: 'center' },
    presetBtnActive: { backgroundColor: Colors.primaryGreen, borderColor: Colors.primaryGreen },
    presetText: { fontSize: Typography.sm ?? 14, fontWeight: '700', color: Colors.primaryGreen },
    presetTextActive: { color: Colors.textInverse },

    customRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm },
    customLabel: { fontSize: Typography.sm ?? 14, color: Colors.mutedText },
    customInput: { minHeight:44, flex: 1, borderWidth: 1.5, borderColor: Colors.borderControl, borderRadius: Radius.sm, padding: 8, fontSize: 16, color: Colors.primaryGreen, textAlign: 'center' },

    infoRow: { backgroundColor: Colors.inset, borderRadius: Radius.sm, padding: Spacing.sm, marginBottom: Spacing.lg },
    infoText: { fontSize: Typography.xs ?? 11, color: Colors.primaryGreen, lineHeight: 16 },

    generateBtn: { backgroundColor: Colors.primaryGreen, paddingVertical: 16, borderRadius: Radius.md, alignItems: 'center' },
    generateBtnText: { color: Colors.textInverse, fontSize: Typography.md ?? 16, fontWeight: '700', letterSpacing: 1 },

    progressView: { alignItems: 'center', paddingVertical: 40, gap: 6 },
    progressIcon: { fontSize: 48 },
    progressMsg: { fontSize: Typography.base ?? 15, fontWeight: '600', color: Colors.primaryGreen, textAlign: 'center' },
    progressHint: { fontSize: Typography.xs ?? 11, color: Colors.mutedText, marginTop: 4, textAlign: 'center' },

    resultView: { paddingTop: Spacing.lg, gap: Spacing.sm },
    resultTitle: { fontSize: Typography.lg ?? 18, fontWeight: '700', color: Colors.primaryGreen },
    notesCard: { backgroundColor: Colors.inset, borderRadius: Radius.sm, padding: Spacing.sm },
    notesText: { fontSize: Typography.sm ?? 14, color: Colors.primaryGreen, fontStyle: 'italic', lineHeight: 20 },
    resultRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative },
    resultBedNum: { fontSize: Typography.sm ?? 14, fontWeight: '700', color: Colors.burntOrange, width: 44 },
    resultCrops: { flex: 1, fontSize: Typography.sm ?? 14, color: Colors.primaryGreen },
    doneBtn: { backgroundColor: Colors.primaryGreen, paddingVertical: 14, borderRadius: Radius.md, alignItems: 'center', marginTop: Spacing.md },
    doneBtnText: { color: Colors.textInverse, fontSize: Typography.base ?? 15, fontWeight: '700', letterSpacing: 1 },

    errorView: { alignItems: 'center', paddingVertical: 40, gap: 8 },
    errorIcon: { fontSize: 40 },
    errorTitle: { fontSize: Typography.lg ?? 18, fontWeight: '700', color: Colors.dangerText },
    errorMsg: { fontSize: Typography.sm ?? 14, color: Colors.mutedText, textAlign: 'center', paddingHorizontal: 16 },
    retryBtn: { minHeight:44, justifyContent:"center", backgroundColor: Colors.inset, paddingVertical: 10, paddingHorizontal: 24, borderRadius: Radius.full, marginTop: 8 },
    retryBtnText: { color: Colors.primaryGreen, fontWeight: '700' },
});
