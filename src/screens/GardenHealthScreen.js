import { ScoutPhoto } from '../components/ui/CropPhoto';
import React, { useState, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, Animated, useWindowDimensions, Linking } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
    PlanColors as Colors, PlanType as TypeScale,
    DURATION, animateTiming, useReducedMotion,
} from '../theme';
import { ActionButton } from '../components/ui';
import { loadSavedPlan, loadBlocksForPlan, loadBlockBeds } from '../services/persistence';
import { getCrop } from '../services/cropCatalog';
import { inferZoneFromFrostDates } from '../services/farmUtils';
import GlobalNavBar from '../components/GlobalNavBar';

import { getBadCompanionWarning } from '../services/companionService';
import { Workspace, Expand, m } from '../components/ui/Market';
import { Link, e } from '../components/ui/Entry';

// Compare dated plantings in the same bed. Device-wide rotation snapshots
// use only bed numbers, so they cannot safely identify a block or farm.
function reviewBeds(beds) {
    const conflicts = new Map();
    const repeats = new Map();
    const add = (groups, name, message) => {
        if (!groups.has(name)) groups.set(name, new Set());
        groups.get(name).add(message);
    };
    for (const [bed, entries] of Object.entries(beds)) {
        const dated = entries.filter(entry => entry.start_date && entry.crop_id)
            .sort((a, b) => a.start_date.localeCompare(b.start_date));
        for (let i = 0; i < dated.length; i++) {
            const a = dated[i];
            const name = a.crop_name || getCrop(a.crop_id)?.name || a.crop_id;
            for (const b of dated.slice(i + 1)) {
                if (!a.end_date) continue;
                if (a.end_date <= b.start_date) {
                    if (a.crop_id === b.crop_id && a.start_date.slice(0, 4) !== b.start_date.slice(0, 4)) {
                        add(repeats, bed, name + ' returns after a previous planting in ' + a.start_date.slice(0, 4) + '.');
                    }
                    continue;
                }
                const reason = getBadCompanionWarning(a.crop_id, b.crop_id);
                if (reason) add(conflicts, name, bed + ' · ' + (b.crop_name || getCrop(b.crop_id)?.name || b.crop_id) + ' · ' + reason);
            }
        }
    }
    return { conflicts, repeats };
}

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

    const [review, setReview] = useState(() => reviewBeds({}));
    const split = useWindowDimensions().width >= 920;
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

        try {
            const paramSuccessions = route?.params?.bedSuccessions ?? null;
            if (paramSuccessions && Object.keys(paramSuccessions).length > 0) {
                for (const [num, succs] of Object.entries(paramSuccessions)) {
                    if (Array.isArray(succs) && succs.length > 0) merged['Bed ' + num] = succs;
                }
            } else if (activePlanId) {
                const planBlocks = loadBlocksForPlan(activePlanId);
                for (const [index, block] of planBlocks.entries()) {
                    const duplicate = planBlocks.some(other => other.id !== block.id && other.name === block.name);
                    const label = duplicate ? block.name + ' (' + (index + 1) + ')' : block.name;
                    const blockData = loadBlockBeds(block.id);
                    for (const [num, value] of Object.entries(blockData || {})) {
                        const succs = Array.isArray(value) ? value : (value?.successions ?? []);
                        if (succs.length > 0) merged[label + ' · Bed ' + num] = succs;
                    }
                }
            }
        } catch (e) {
            console.warn('[GardenHealth] Error reading successions:', e);
        }

        setReview(reviewBeds(merged));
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
    }, [activePlanId, route?.params?.bedSuccessions, reducedMotion]));

    const seasonLabel = getCurrentSeason(today(), farmProfile?.last_frost_date, farmProfile?.first_frost_date);
    const zoneLabel = inferZoneFromFrostDates(farmProfile?.first_frost_date, farmProfile?.last_frost_date).replace('_', ' ');


    const journal = initialText => navigation.navigate('FieldJournal', { farmProfile, planId: activePlanId, initialText });
    return <View style={m.page}>
        <GlobalNavBar navigation={navigation} farmProfile={farmProfile} planId={activePlanId} activeRoute="GardenHealth" />
        <Workspace maxWidth={1200}>
            <View style={m.toolbar}>
                <View style={e.flex}>
                    <Text style={e.title} accessibilityRole="header">Garden health</Text>
                    <Text style={e.caption}>{zoneLabel === 'all' ? 'All zones' : zoneLabel} · {seasonLabel === 'any' ? 'All seasons' : seasonLabel}</Text>
                </View>
                <Link label="Log sighting" icon="edit-3" onPress={() => journal('')} />
            </View>
            {loading ? <Text style={e.body}>Loading garden health…</Text> :
                <Animated.ScrollView style={{ opacity: fadeAnim }} contentContainerStyle={m.scroll}>
                    <View style={split ? styles.split : e.stack}>
                        <View style={[e.stack, split && styles.main]}>
                            {[
                                ['Companion planting', review.conflicts, 'No flagged pairs among overlapping, dated plantings in the same bed.'],
                                ['Rotation by bed', review.repeats, 'No repeated crops found across years in the dated bed plans.'],
                            ].map(([title, groups, empty]) => <View key={title} style={e.sheet}>
                                <Text style={styles.heading}>{title}</Text>
                                {groups.size ? Array.from(groups, ([name, messages]) => <View key={name} style={e.copy}>
                                    <Text style={styles.warning}>Review · {name}</Text>
                                    {Array.from(messages, message => <Text style={e.body} key={message}>{message}</Text>)}
                                </View>) : <Text style={e.body}>{empty}</Text>}
                                <Link label="Review farm layout" icon="layout" onPress={() =>
                                    navigation.navigate('FarmDesigner', { farmProfile, planId: activePlanId })} />
                            </View>)}
                            <Text style={e.title}>Scouting queue ({actionQueue.length})</Text>
                            {!actionQueue.length && <Text style={e.body}>No seasonal risk data is available for these crops. Continue regular field scouting.</Text>}
                            {actionQueue.map(q => <View key={q.cropName + q.name} style={e.sheet}>
                                <Text style={e.label}>{q.cropName} · {q.severity} risk</Text>
                                <Text style={e.body}>{q.name} · {q.organic_treatment}</Text>
                                <View style={m.wrap}>
                                    <Link label="Log sighting" icon="edit-3" onPress={() => journal('Spotted ' + q.name + ' on ' + q.cropName + '. ')} />
                                    <Link label="Ask Gemini" icon="external-link" onPress={() => {
                                            const query = encodeURIComponent(`I am an organic farmer in growing zone ${zoneLabel}. I am growing ${q.cropName} and need to manage ${q.name}. What are the most effective organic treatments or preventative measures?`);
                                            Linking.openURL(`https://gemini.google.com/app?q=${query}`);

                                    }} />
                                </View>
                            </View>)}
                        </View>
                        <View style={[e.stack, split && styles.aside]}>
                            <View style={e.sheet}>
                                <Text style={styles.heading}>Pest & Disease IPM Profiles Coming Soon</Text>
                                <Text style={e.body}>The catalog lacks verified risk profiles. An empty queue cannot rule out pests or disease.</Text>
                                <ActionButton label="Log pest observation" variant="plan" onPress={() => journal('[Pest] ')} />
                            </View>
                            <Text style={e.title}>Active crops ({activeCrops.length})</Text>
                            {activeCrops.map(crop => {
                                const risks = [...(crop.pests || []), ...(crop.diseases || [])];
                                return <Expand key={crop.id} title={crop.name + (risks.length ? '' : ' · No data')}
                                    open={expandedCropId === crop.id} toggle={() => setExpandedCropId(id => id === crop.id ? null : crop.id)}>
                                    <ScoutPhoto cropId={crop.id} name={crop.name} />
                                    <Text style={e.caption}>Reference photo · Inspect your own plants before treating.</Text>
                                    {risks.length ? risks.map((risk, i) => <View style={e.copy} key={i}>
                                        <Text style={e.label}>{risk.name}</Text>
                                        <Text style={e.body}>{risk.description}</Text>
                                        <Text style={e.body}>{risk.organic_treatment}</Text>
                                    </View>) : <Text style={e.body}>No verified pest or disease profile for this crop yet.</Text>}
                                </Expand>;
                            })}
                        </View>
                    </View>
                </Animated.ScrollView>}
        </Workspace>
    </View>;
}

const styles = StyleSheet.create({
    heading: { ...TypeScale.section, color: Colors.textPrimary },
    warning: { ...TypeScale.action, color: Colors.warningText },
    split: { flexDirection: 'row', gap: 24 },
    main: { flex: 3 },
    aside: { flex: 2 },
});
