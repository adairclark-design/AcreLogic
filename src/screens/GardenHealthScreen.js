import React, { useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Animated, Platform, Linking } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
    Colors, FontFamily, TypeScale, Spacing, Radius, Elevation,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { BotanicalIcon, ActionButton } from '../components/ui';
import { loadSavedPlan, loadBlocksForPlan, loadBlockBeds } from '../services/persistence';
import { getCrop } from '../services/cropCatalog';
import { inferZoneFromFrostDates } from '../services/farmUtils';
import GlobalNavBar from '../components/GlobalNavBar';

function today() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
}

function getCurrentSeason(date, lastFrostIso, firstFrostIso) {
    if (!lastFrostIso || !firstFrostIso) return 'any';
    try {
        const now = date.getTime();
        const lf = new Date(lastFrostIso).getTime();
        const ff = new Date(firstFrostIso).getTime();

        const springEnd = lf + (45 * 86400000);
        const fallStart = ff - (45 * 86400000);

        if (now < springEnd) return 'spring';
        if (now > fallStart) return 'fall';
        return 'summer';
    } catch (e) {
        return 'any';
    }
}

function isRiskSeasonRelevant(pestSeason, currentSeason) {
    if (!pestSeason || pestSeason === 'any') return true;
    if (pestSeason === 'cool_wet') return currentSeason === 'spring' || currentSeason === 'fall';
    return pestSeason === currentSeason;
}

export default function GardenHealthScreen({ navigation, route }) {
    const reducedMotion = useReducedMotion();
    const [farmProfile, setFarmProfile] = useState(route?.params?.farmProfile ?? null);
    const [loading, setLoading] = useState(true);
    const [activeCrops, setActiveCrops] = useState([]);
    const [actionQueue, setActionQueue] = useState([]);

    const [expandedCropId, setExpandedCropId] = useState(null);
    const fadeAnim = useRef(new Animated.Value(0)).current;

    const activePlanId = route?.params?.planId ?? loadSavedPlan()?.planId ?? null;

    useFocusEffect(useCallback(() => {
        let fp = route?.params?.farmProfile ?? null;
        if (!fp) {
            const saved = loadSavedPlan();
            fp = saved?.farmProfile ?? null;
        }
        setFarmProfile(fp);

        // Load successions strictly for the active plan
        const merged = {};
        let virtualBedCounter = 1;

        try {
            const paramSuccessions = route?.params?.bedSuccessions ?? null;
            if (paramSuccessions && Object.keys(paramSuccessions).length > 0) {
                for (const [, succs] of Object.entries(paramSuccessions)) {
                    if (Array.isArray(succs) && succs.length > 0) merged[String(virtualBedCounter++)] = succs;
                }
            } else if (activePlanId) {
                const planBlocks = loadBlocksForPlan(activePlanId);
                for (const block of planBlocks) {
                    const blockData = loadBlockBeds(block.id);
                    for (const [, value] of Object.entries(blockData || {})) {
                        const succs = Array.isArray(value) ? value : (value?.successions ?? []);
                        if (succs.length > 0) merged[String(virtualBedCounter++)] = succs;
                    }
                }
            }
        } catch (e) {
            console.warn('[GardenHealth] Error reading successions:', e);
        }

        // Process active crops
        const now = today().getTime();
        const activeIds = new Set();
        const activeFullCrops = [];

        Object.values(merged).forEach(succList => {
            succList.forEach(succ => {
                if (succ.start_date) {
                    const startT = new Date(succ.start_date).getTime();
                    if (startT <= now + (30 * 86400000)) {
                        if (!activeIds.has(succ.crop_id)) {
                            activeIds.add(succ.crop_id);
                            const c = getCrop(succ.crop_id);
                            if (c && c.name) activeFullCrops.push(c);
                        }
                    }
                }
            });
        });

        activeFullCrops.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setActiveCrops(activeFullCrops);

        // Action Queue logic
        const userZone = inferZoneFromFrostDates(fp?.first_frost_date, fp?.last_frost_date);
        const userSeason = getCurrentSeason(today(), fp?.last_frost_date, fp?.first_frost_date);

        const queue = [];
        activeFullCrops.forEach(crop => {
            ['pests', 'diseases'].forEach(type => {
                (crop[type] || []).forEach(risk => {
                    if (risk.zone_relevance && !risk.zone_relevance.includes('all') && !risk.zone_relevance.includes(userZone)) return;
                    if (risk.severity === 'low') return;
                    if (!isRiskSeasonRelevant(risk.season, userSeason)) return;

                    queue.push({
                        cropId: crop.id,
                        cropName: crop.name,
                        type,
                        ...risk,
                    });
                });
            });
        });

        // Dedup and sort
        const deduped = [];
        const seen = new Set();
        queue.forEach(q => {
            const key = `${q.cropName}-${q.name}`;
            if (!seen.has(key)) {
                seen.add(key);
                deduped.push(q);
            }
        });

        deduped.sort((a, b) => {
            if (a.severity === 'high' && b.severity !== 'high') return -1;
            if (b.severity === 'high' && a.severity !== 'high') return 1;
            return a.cropName.localeCompare(b.cropName);
        });

        setActionQueue(deduped);
        setLoading(false);
        animateTiming(fadeAnim, { toValue: 1, duration: DURATION.hero }, reducedMotion);
    }, [activePlanId, reducedMotion]));

    if (loading) {
        return (
            <View style={s.container}>
                <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={activePlanId} activeRoute="GardenHealth" />
                <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                    <Text style={s.loadingText}>Loading Garden Health...</Text>
                </View>
            </View>
        );
    }

    const seasonLabel = getCurrentSeason(today(), farmProfile?.last_frost_date, farmProfile?.first_frost_date);
    const zoneLabel = inferZoneFromFrostDates(farmProfile?.first_frost_date, farmProfile?.last_frost_date).replace('_', ' ');

    return (
        <View style={s.container}>
            <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={activePlanId} activeRoute="GardenHealth" />
            {/* ── Light Editorial Page Header ── */}
            <View style={s.pageHeader}>
                <View style={s.pageMetaRow}>
                    <View style={s.metaChip}>
                        <Text style={s.metaChipText}>{zoneLabel.toUpperCase()}</Text>
                    </View>
                    <View style={s.metaChip}>
                        <Text style={s.metaChipText}>{seasonLabel.toUpperCase()} SEASON</Text>
                    </View>
                </View>
                <Text style={s.headerTitle}>Garden Health Hub</Text>
            </View>

            <Animated.ScrollView
                style={[{ opacity: fadeAnim, flex: 1 }, Platform.OS === 'web' && { overflowY: 'scroll' }]}
                contentContainerStyle={s.scroll}
                showsVerticalScrollIndicator={false}
            >
                {/* ── IPM Data Coverage Notice ── */}
                <View style={s.ipmNotice}>
                    <View style={s.ipmNoticeHeader}>
                        <BotanicalIcon name="info" size={16} color={Colors.warningText} />
                        <Text style={s.ipmNoticeTitle}>Pest & Disease IPM Profiles Coming Soon</Text>
                    </View>
                    <Text style={s.ipmNoticeText}>
                        Our crop catalog does not yet include verified pest and disease risk profiles. An empty Action Queue does not mean zero pest or disease risk — continue routine field scouting and log sightings below.
                    </Text>
                </View>

                {/* ── Action Queue ── */}
                <View style={s.sectionHeader}>
                    <BotanicalIcon name="target" size={17} color={Colors.primaryGreen} />
                    <Text style={s.sectionTitle}>Action Queue ({actionQueue.length})</Text>
                </View>
                <Text style={s.sectionDesc}>High/Medium risks peaking in your zone this season.</Text>

                {actionQueue.length === 0 ? (
                    <View style={s.emptyBox}>
                        <BotanicalIcon name="clipboard" size={24} color={Colors.textSecondary} />
                        <Text style={s.emptyMsg}>No pest or disease risk data is available yet for your active crops. Scout beds regularly.</Text>
                    </View>
                ) : (
                    <View style={s.queueList}>
                        {actionQueue.slice(0, 5).map((q, i) => (
                            <View key={i} style={[s.qCard, q.severity === 'high' ? s.qCardHigh : s.qCardMed]}>
                                <View style={s.qTop}>
                                    <View style={[s.dot, q.severity === 'high' ? s.dotHigh : s.dotMed]} />
                                    <Text style={s.qCrop}>{q.cropName}</Text>
                                    <View style={s.qBadge}><Text style={s.qBadgeText}>{q.severity.toUpperCase()}</Text></View>
                                </View>
                                <Text style={s.qName}>Scout for: {q.name}</Text>
                                <Text style={s.qTreat}>Treatment: {q.organic_treatment}</Text>

                                <View style={s.qActionRow}>
                                    <TouchableOpacity
                                        style={s.qActionBtn}
                                        onPress={() => navigation.navigate('FieldJournal', {
                                            farmProfile,
                                            initialText: `Spotted ${q.name} on ${q.cropName}. `,
                                        })}
                                        activeOpacity={0.75}
                                        accessibilityRole="button"
                                    >
                                        <BotanicalIcon name="edit-3" size={13} color={Colors.primaryGreen} />
                                        <Text style={s.qActionBtnText}>Log Sighting</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={s.qActionBtnSecondary}
                                        onPress={() => {
                                            const query = encodeURIComponent(`I am an organic farmer in growing zone ${zoneLabel}. I am growing ${q.cropName} and need to manage ${q.name}. What are the most effective organic treatments or preventative measures?`);
                                            Linking.openURL(`https://gemini.google.com/app?q=${query}`);
                                        }}
                                        activeOpacity={0.75}
                                        accessibilityRole="button"
                                    >
                                        <BotanicalIcon name="external-link" size={13} color={Colors.accentText} />
                                        <Text style={s.qActionBtnSecondaryText}>Ask Gemini</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        ))}
                    </View>
                )}

                {/* ── By Crop Details ── */}
                <View style={s.sectionHeader}>
                    <BotanicalIcon name="layers" size={17} color={Colors.primaryGreen} />
                    <Text style={s.sectionTitle}>Crop Intelligence</Text>
                </View>
                <Text style={s.sectionDesc}>IPM profiles for everything planned in your beds.</Text>

                <View style={s.cropList}>
                    {activeCrops.map(crop => {
                        const hasRisks = (crop.pests?.length > 0) || (crop.diseases?.length > 0);
                        const isExpanded = expandedCropId === crop.id;
                        return (
                            <View key={crop.id} style={s.cropCard}>
                                <TouchableOpacity
                                    style={s.cropTouch}
                                    disabled={!hasRisks}
                                    onPress={() => setExpandedCropId(isExpanded ? null : crop.id)}
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                >
                                    <Text style={s.cropName}>{crop.name}</Text>
                                    {!hasRisks ? (
                                        <Text style={s.noRiskText}>No data</Text>
                                    ) : (
                                        <BotanicalIcon
                                            name={isExpanded ? 'chevron-down' : 'chevron-right'}
                                            size={16}
                                            color={Colors.textSecondary}
                                        />
                                    )}
                                </TouchableOpacity>

                                {isExpanded && (
                                    <View style={s.cropBody}>
                                        {['pests', 'diseases'].map(type => (
                                            (crop[type] || []).map((r, ri) => (
                                                <View key={`${type}-${ri}`} style={s.detailRow}>
                                                    <Text style={s.detailName}>• {r.name}</Text>
                                                    <Text style={s.detailDesc}>{r.description}</Text>
                                                    <Text style={s.detailTreat}>{r.organic_treatment}</Text>
                                                </View>
                                            ))
                                        ))}
                                    </View>
                                )}
                            </View>
                        );
                    })}
                </View>

                {/* ── CTA ── */}
                <View style={s.ctaWrap}>
                    <ActionButton
                        label="Log Pest Observation"
                        iconRight="arrow-right"
                        onPress={() => navigation.navigate('FieldJournal', { farmProfile })}
                    />
                </View>

                <View style={{ height: 60 }} />
            </Animated.ScrollView>
        </View>
    );
}

const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: Colors.canvas },
    loadingText: { fontFamily: FontFamily.sansMedium, fontSize: 14, color: Colors.textSecondary },
    pageHeader: {
        backgroundColor: Colors.canvas,
        paddingTop: Spacing.md,
        paddingBottom: Spacing.md,
        paddingHorizontal: Spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: Colors.borderDecorative,
        gap: 6,
    },
    pageMetaRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 6,
    },
    metaChip: {
        backgroundColor: Colors.selectedBg,
        borderWidth: 1,
        borderColor: Colors.selectedBorder,
        borderRadius: Radius.full,
        paddingHorizontal: 9,
        paddingVertical: 3,
    },
    metaChipText: {
        ...TypeScale.eyebrow,
        fontSize: 10.5,
        color: Colors.primaryGreen,
    },
    headerTitle: {
        fontFamily: FontFamily.display,
        fontSize: 26,
        lineHeight: 32,
        color: Colors.primaryGreen,
    },

    scroll: { paddingTop: Spacing.md, paddingHorizontal: Spacing.md },
    ipmNotice: {
        backgroundColor: Colors.warningBg,
        borderRadius: Radius.md,
        borderWidth: 1,
        borderColor: 'rgba(138,75,0,0.28)',
        padding: 14,
        marginBottom: 8,
        gap: 6,
    },
    ipmNoticeHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    ipmNoticeTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 13,
        color: Colors.warningText,
        flex: 1,
    },
    ipmNoticeText: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textPrimary,
        lineHeight: 19,
    },

    sectionHeader: { flexDirection: 'row', alignItems: 'center', marginTop: Spacing.lg, gap: 8 },
    sectionTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 17,
        color: Colors.textPrimary,
        fontVariant: ['tabular-nums'],
    },
    sectionDesc: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
        marginTop: 3,
        marginBottom: 12,
        marginLeft: 25,
    },

    emptyBox: {
        backgroundColor: Colors.inset,
        borderRadius: Radius.md,
        padding: 22,
        alignItems: 'center',
        gap: 8,
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
    },
    emptyMsg: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 13,
        color: Colors.textSecondary,
        textAlign: 'center',
        lineHeight: 19,
    },

    queueList: { gap: 10 },
    qCard: {
        backgroundColor: Colors.surface,
        padding: 14,
        borderRadius: Radius.md,
        borderWidth: 1,
        ...Elevation.card,
    },
    qCardHigh: { borderColor: Colors.dangerText, backgroundColor: Colors.dangerBg },
    qCardMed: { borderColor: Colors.warningText, backgroundColor: Colors.warningBg },
    qTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    dotHigh: { backgroundColor: Colors.dangerText },
    dotMed: { backgroundColor: Colors.warningText },
    qCrop: { fontFamily: FontFamily.sansBold, fontSize: 15, color: Colors.primaryGreen, flex: 1 },
    qBadge: { backgroundColor: 'rgba(28,36,24,0.08)', paddingHorizontal: 7, paddingVertical: 2, borderRadius: Radius.sm },
    qBadgeText: { fontFamily: FontFamily.sansBold, fontSize: 10, color: Colors.textPrimary },
    qName: { fontFamily: FontFamily.sansSemiBold, fontSize: 13, color: Colors.textPrimary },
    qTreat: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.successText, fontStyle: 'italic', marginTop: 4 },

    qActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
    qActionBtn: {
        flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
        backgroundColor: Colors.selectedBg, paddingVertical: 9, borderRadius: Radius.sm,
        borderWidth: 1, borderColor: Colors.borderDecorative, minHeight: 40,
    },
    qActionBtnText: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.primaryGreen },
    qActionBtnSecondary: {
        flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
        backgroundColor: Colors.accentSoft, paddingVertical: 9, borderRadius: Radius.sm,
        borderWidth: 1, borderColor: 'rgba(153,64,0,0.25)', minHeight: 40,
    },
    qActionBtnSecondaryText: { fontFamily: FontFamily.sansBold, fontSize: 12, color: Colors.accentText },

    cropList: { gap: 8 },
    cropCard: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.md,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: Colors.borderDecorative,
        ...Elevation.subtle,
    },
    cropTouch: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        padding: 14, minHeight: 48,
    },
    cropName: { fontFamily: FontFamily.sansSemiBold, fontSize: 15, color: Colors.primaryGreen },
    noRiskText: { fontFamily: FontFamily.sansMedium, fontSize: 12, color: Colors.textSecondary, fontStyle: 'italic' },
    cropBody: { backgroundColor: Colors.inset, padding: 14, paddingTop: 4, gap: 12 },
    detailRow: { borderTopWidth: 1, borderTopColor: Colors.borderDecorative, paddingTop: 8 },
    detailName: { fontFamily: FontFamily.sansBold, fontSize: 13, color: Colors.textPrimary },
    detailDesc: { fontFamily: FontFamily.sansRegular, fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
    detailTreat: { fontFamily: FontFamily.sansRegular, fontSize: 12, fontStyle: 'italic', color: Colors.successText, marginTop: 4 },

    ctaWrap: { marginTop: 28, alignItems: 'center' },
});
