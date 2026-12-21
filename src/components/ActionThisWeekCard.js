import { DURATION } from '../theme';
/**
 * ActionThisWeekCard
 * ══════════════════
 * Dismissible banner shown at the top of BedWorkspaceScreen that shows
 * farm tasks due in the next 7 days, derived from calendarEntries.
 *
 * Actions are grouped by day and color-coded by type:
 */
import React, { useState, useRef, useEffect } from 'react';
import {
    View, Text, StyleSheet, TouchableOpacity,
    ScrollView, Animated, Platform,
} from 'react-native';
import { Colors, Elevation, FontFamily, Spacing, Radius, animateTiming, useReducedMotion } from '../theme';
import { BotanicalIcon } from './ui';

const ACTION_META = {
    SEED: { icon: 'feather', color: Colors.successBg, text: Colors.successText, label: 'Seed' },
    TRANSPLANT: { icon: 'sun', color: Colors.warningBg, text: Colors.warningText, label: 'Transplant' },
    HARVEST: { icon: 'scissors', color: Colors.accentSoft, text: Colors.accentText, label: 'Harvest' },
    TURN: { icon: 'refresh-cw', color: Colors.infoBg, text: Colors.infoText, label: 'Bed Turn' },
    DEFAULT: { icon: 'clipboard', color: Colors.inset, text: Colors.textPrimary, label: 'Task' },
};

const DISMISS_KEY = 'acrelogic_week_card_dismissed';

function getDismissedWeek() {
    try {
        if (typeof localStorage === 'undefined') return null;
        return localStorage.getItem(DISMISS_KEY);
    } catch { return null; }
}

function setDismissedWeek(weekStart) {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(DISMISS_KEY, weekStart);
    } catch { }
}

function getThisWeekStart() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    // Roll back to Monday
    const day = d.getDay();
    d.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
    return d.toISOString().split('T')[0];
}

function formatDayLabel(iso) {
    const d = new Date(iso);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

export default function ActionThisWeekCard({ calendarEntries = [] }) {
    const reducedMotion = useReducedMotion();
    const [visible, setVisible] = useState(false);
    const slideAnim = useRef(new Animated.Value(reducedMotion ? 0 : -16)).current;
    const opacityAnim = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;

    // Filter entries for the next 7 days
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const weekEnd = new Date(now); weekEnd.setDate(now.getDate() + 7);

    const weekActions = calendarEntries
        .filter(e => {
            if (!e.action_date) return false;
            const d = new Date(e.action_date);
            return d >= now && d <= weekEnd;
        })
        .sort((a, b) => new Date(a.action_date) - new Date(b.action_date));

    // Group by date
    const byDay = {};
    for (const e of weekActions) {
        const d = e.action_date.split('T')[0];
        if (!byDay[d]) byDay[d] = [];
        byDay[d].push(e);
    }
    const days = Object.entries(byDay).slice(0, 5); // max 5 days

    const weekStart = getThisWeekStart();
    const dismissed = getDismissedWeek() === weekStart;

    useEffect(() => {
        if (weekActions.length === 0 || dismissed) {
            setVisible(false);
            return;
        }
        setVisible(true);
        animateTiming(slideAnim, { toValue: 0, duration: DURATION.modal }, reducedMotion);
        animateTiming(opacityAnim, { toValue: 1, duration: DURATION.modal }, reducedMotion);
    }, [calendarEntries, reducedMotion]);

    const handleDismiss = () => {
        setDismissedWeek(weekStart);
        animateTiming(slideAnim, { toValue: -16, duration: DURATION.accordion }, reducedMotion);
        animateTiming(opacityAnim, { toValue: 0, duration: DURATION.sheet }, reducedMotion, () => setVisible(false));
    };

    if (!visible || days.length === 0) return null;

    return (
        <Animated.View style={[
            styles.card,
            { opacity: opacityAnim, transform: [{ translateY: slideAnim }] },
        ]}>
            {/* Header */}
            <View style={styles.header}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <BotanicalIcon name="calendar" size={14} color={Colors.primaryGreen} />
                    <Text style={styles.headerTitle}>This Week on the Farm</Text>
                </View>
                <TouchableOpacity style={styles.dismissBtn} onPress={handleDismiss}>
                    <BotanicalIcon name="check" size={12} color={Colors.primaryGreen} />
                    <Text style={styles.dismissText}>Done</Text>
                </TouchableOpacity>
            </View>

            {/* Task scroll */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
                {days.map(([dateStr, entries]) => (
                    <View key={dateStr} style={styles.dayCol}>
                        <Text style={styles.dayLabel}>{formatDayLabel(dateStr)}</Text>
                        {entries.slice(0, 4).map((entry, i) => {
                            const meta = ACTION_META[entry.action_type] ?? ACTION_META.DEFAULT;
                            return (
                                <View key={i} style={[styles.taskPill, { backgroundColor: meta.color }]}>
                                    <BotanicalIcon name={meta.icon} color={meta.text} size={16} />
                                    <View style={styles.taskText}>
                                        <Text style={[styles.taskType, { color: meta.text }]}>{meta.label}</Text>
                                        <Text style={styles.taskCrop} numberOfLines={1}>{entry.crop_name ?? ''}</Text>
                                        {entry.bed_number && (
                                            <Text style={styles.taskBed}>Bed {entry.bed_number}</Text>
                                        )}
                                    </View>
                                </View>
                            );
                        })}
                        {entries.length > 4 && (
                            <Text style={styles.moreText}>+{entries.length - 4} more</Text>
                        )}
                    </View>
                ))}
                {/* Week summary at the end */}
                <View style={styles.summaryCol}>
                    <Text style={styles.summaryNum}>{weekActions.length}</Text>
                    <Text style={styles.summaryLabel}>tasks{'\n'}this week</Text>
                </View>
            </ScrollView>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    card: {
        backgroundColor: Colors.surface,
        borderRadius: Radius.md, marginHorizontal: Spacing.md,
        marginTop: Spacing.sm, overflow: 'hidden',
        borderWidth: 1, borderColor: Colors.borderDecorative,
        ...Elevation.card,
    },
    header: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm,
        borderBottomWidth: 1, borderBottomColor: Colors.borderDecorative,
        backgroundColor: Colors.inset,
    },
    headerTitle: { fontFamily: FontFamily.sansBold, fontSize: 13, color: Colors.primaryGreen },
    dismissBtn: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
        minHeight: 40, minWidth: 44,
        paddingVertical: 8, paddingHorizontal: 14,
        borderRadius: Radius.full, backgroundColor: Colors.selectedBg,
        borderWidth: 1, borderColor: Colors.selectedBorder,
    },
    dismissText: { fontFamily: FontFamily.sansBold, fontSize: 11, color: Colors.primaryGreen },

    scrollContent: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, gap: Spacing.sm },

    dayCol: { gap: 5, minWidth: 116, maxWidth: 140 },
    dayLabel: { fontFamily: FontFamily.sansBold, fontSize: 11.5, color: Colors.primaryGreen, marginBottom: 2 },

    taskPill: {
        flexDirection: 'row', alignItems: 'flex-start', gap: 5,
        borderRadius: Radius.sm, padding: 6,
    },
    taskIcon: { fontSize: 14, marginTop: 1 },
    taskText: { flex: 1, gap: 1 },
    taskType: { fontFamily: FontFamily.sansBold, fontSize: 9.5, letterSpacing: 0.3 },
    taskCrop: { fontFamily: FontFamily.sansSemiBold, fontSize: 12, color: Colors.textPrimary },
    taskBed: { fontFamily: FontFamily.sansMedium, fontSize: 10, color: Colors.textSecondary },

    moreText: { fontFamily: FontFamily.sansMedium, fontSize: 10, color: Colors.textSecondary, fontStyle: 'italic', paddingLeft: 6 },

    summaryCol: {
        minWidth: 74, alignItems: 'center', justifyContent: 'center',
        backgroundColor: Colors.primaryGreen, borderRadius: Radius.sm, padding: Spacing.sm,
    },
    summaryNum: { fontFamily: FontFamily.sansBold, fontSize: 28, color: Colors.cream, lineHeight: 30, fontVariant: ['tabular-nums'] },
    summaryLabel: { fontFamily: FontFamily.sansMedium, fontSize: 10, color: Colors.textInverse, textAlign: 'center', lineHeight: 13 },
});
