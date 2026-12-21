import React, { useState, useCallback, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, Animated, Platform, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as Colors, PlanType as TypeScale, DURATION, animateTiming, useReducedMotion } from '../theme';
import { EntryPage, Link, ModeTile, e } from '../components/ui/Entry';
import {
    loadSavedPlan, loadFarmPlans, deleteFarmPlan, loadBlocksForPlan,
    exportAllDataJson, importAllDataJson,
} from '../services/persistence';

function PlanRow({ plan, compact, onPress, onDelete }) {
    const dateStr = plan.lastActivity
        ? new Date(plan.lastActivity).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        : '—';

    const loc = plan.farmProfile?.address ?? plan.farmProfile?.city ?? plan.farmProfile?._userInput ?? null;

    const blocks = plan.blockCount > 0 ? plan.blockCount + (plan.blockCount === 1 ? ' block' : ' blocks') : 'No blocks yet';
    const details = [plan.isDefault && 'Default', blocks, plan.lastActivity && dateStr].filter(Boolean).join(' · ');
    return <View style={styles.row}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Open ' + plan.name}
            onPress={() => onPress(plan)} onLongPress={() => onDelete(plan)} delayLongPress={600}
            style={[e.row, e.flex, { minHeight: compact ? 68 : 56 }]}>
            <View style={e.flex}>
                <Text style={e.label}>{plan.name}</Text>
                {!!loc && <Text style={e.caption}>{loc}</Text>}
                {compact && <Text style={e.caption}>{details}</Text>}
            </View>
            {!compact && <Text style={e.body}>{details}</Text>}
            <Text style={styles.open}>Open</Text>
        </TouchableOpacity>
        <Link label={'Delete ' + plan.name} icon="trash-2" iconOnly danger onPress={() => onDelete(plan)} />
    </View>;
}

export default function FarmPlanListScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();
    const [plans, setPlans] = useState([]);
    const [feedback, setFeedback] = useState('');
    const compact = useWindowDimensions().width < 640;
    const headerFade  = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
    const headerSlide = useRef(new Animated.Value(reducedMotion ? 0 : -14)).current;

    useFocusEffect(useCallback(() => {
        setPlans(loadFarmPlans());
    }, []));

    useEffect(() => {
        if (reducedMotion) {
            headerFade.setValue(1);
            headerSlide.setValue(0);
            return;
        }
        animateTiming(headerFade,  { toValue: 1, duration: DURATION.hero }, reducedMotion);
        animateTiming(headerSlide, { toValue: 0, duration: DURATION.hero }, reducedMotion);
    }, [headerFade, headerSlide, reducedMotion]);

    const handleOpenPlan = (plan) => {
        loadBlocksForPlan(plan.id);
        navigation.navigate('FarmDesigner', {
            farmProfile: plan.farmProfile,
            planId: plan.id,
            planName: plan.name,
        });
    };

    const handleNewPlan = () => {
        // Navigate to Location → when Location completes, it will land in FarmDesigner
        // We pass a flag so LocationScreen knows to create a new plan after completion
        navigation.navigate('Location', { createNewPlan: true });
    };

    const handleDeletePlan = (plan) => {
        const msg = `Delete "${plan.name}"?\n\nThis will remove all ${plan.blockCount} blocks and crop plans inside it. This cannot be undone.`;
        if (Platform.OS === 'web') {
            if (!window.confirm(msg)) return;
            deleteFarmPlan(plan.id);
            setPlans(loadFarmPlans());
        } else {
            Alert.alert('Delete Farm Plan?', msg, [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () => {
                        deleteFarmPlan(plan.id);
                        setPlans(loadFarmPlans());
                    },
                },
            ]);
        }
    };

    const handleExportBackup = () => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') return;
        const json = exportAllDataJson();
        if (!json) return setFeedback('Could not export the backup.');
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const dateSlug = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = `acrelogic-backup-${dateSlug}.json`;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 15000);
    };

    const handleImportBackup = () => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') return;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json,.json';
        input.onchange = async (e) => {
            const file = e.target?.files?.[0];
            if (!file) return;
            try {
                const text = await file.text();
                if (!window.confirm('Restore ' + file.name + ' on this device? Matching AcreLogic records will be overwritten.')) return;
                const res = importAllDataJson(text);
                if (!res.ok) {
                    setFeedback(res.error || 'Could not import backup.');
                    return;
                }
                setPlans(loadFarmPlans());
                setFeedback(`Imported ${res.count} saved items.`);
            } catch (err) {
                setFeedback(String(err?.message || 'Could not read file.'));
            }
        };
        input.click();
    };

    const activeId = loadSavedPlan()?.planId;
    const ordered = [...plans].sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId));
    return <EntryPage insets={insets} navigation={navigation} maxWidth={1040}>
        <Animated.View style={[e.sections, { opacity: headerFade, transform: [{ translateY: headerSlide }] }]}>
            <Text accessibilityRole="header" style={styles.title}>Farm plans</Text>
            <View style={compact ? e.stack : e.columns}>
                <ModeTile title="Revenue Goal" icon="target" subtitle="Plan crops for a sales target." stacked={compact}
                    onPress={() => navigation.navigate('RevenuePlanner')} />
                <ModeTile title="New Farm Plan" icon="plus" subtitle="Set a location and lay out your fields." stacked={compact}
                    onPress={handleNewPlan} />
            </View>
            <View style={e.copy}>
                <Text style={e.title}>Saved plans ({plans.length})</Text>
                <View style={styles.list}>
                    {plans.length === 0 && <Text style={[e.body, styles.empty]}>Plans you create on this device will appear here.</Text>}
                    {ordered.map(plan => <PlanRow key={plan.id} plan={plan} compact={compact}
                        onPress={handleOpenPlan} onDelete={handleDeletePlan} />)}
                </View>
            </View>
            {Platform.OS === 'web' && <View style={e.copy}>
                <Text style={e.label}>Device backup</Text>
                <Text style={e.caption}>Save all local AcreLogic data in a JSON file or restore it on this device.</Text>
                <View style={styles.tools}>
                    <Link icon="download" label="Export backup" onPress={handleExportBackup} />
                    <Link icon="upload" label="Restore backup" onPress={handleImportBackup} />
                </View>
                {!!feedback && <Text accessibilityLiveRegion="polite" style={e.body}>{feedback}</Text>}
            </View>}
        </Animated.View>
    </EntryPage>;
}

const styles = StyleSheet.create({
    title: { ...TypeScale.metric, color: Colors.textPrimary },
    open: { ...TypeScale.action, color: Colors.primaryGreen },
    list: { backgroundColor: Colors.surface, borderWidth: 1, borderRadius: 12, borderColor: Colors.borderDecorative, paddingHorizontal: 12 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderColor: Colors.borderDecorative, paddingVertical: 4 },
    empty: { paddingVertical: 16 },
    tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
});
