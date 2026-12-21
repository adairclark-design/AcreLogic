import React, { useState } from 'react';
import { Animated, View, Text, StyleSheet, Pressable } from 'react-native';
import { PlanColors as C, PlanType as T, DURATION, useMotionValue } from '../theme';
import { formatVarietyLabel } from '../utils/cropDisplay';
import { cropAccent } from './ui/FieldPhoto';
import { BotanicalIcon, ConfirmationModal, CropPhoto } from './ui';
import { DisclosureRow, Notice, Operation, s } from './ui/PlanLayout';

const DAY = 86400000;
const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const time = date => date ? Date.parse(date) : NaN;
const short = value => typeof value === 'string'
    ? value.replace(/January|February|March|April|June|July|August|September|October|November|December/g, name => name.slice(0, 3))
        .replace(/([A-Z][a-z]{2}) (\d+)–\1 (\d+)/g, '$1 $2–$3')
    : value;

// Use UTC for proportional day ranges, independent of daylight saving changes.
export function seasonAxis(crops) {
    const dates = crops.flatMap(c => [
        c.indoorSeedDateRaw, c.directSowDateRaw, c.transplantDateRaw, c.harvestStartDateRaw, c.harvestEndDateRaw,
    ]).map(time).filter(Number.isFinite);
    if (!dates.length) return null;
    const first = new Date(Math.min(...dates));
    const last = new Date(Math.max(...dates));
    const start = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1);
    const end = Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 1);
    const ticks = [];
    const d = new Date(start);
    while (d.getTime() < end) {
        const year = d.getUTCFullYear();
        const month = d.getUTCMonth();
        const next = Date.UTC(year, month + 1, 1);
        ticks.push({ label: months[month], length: (next - d.getTime()) / DAY });
        d.setTime(next);
    }
    return { start, span: end - start, ticks };
}

function SeasonStrip({ axis, item, width }) {
    const reveal = useMotionValue(1, DURATION.timeline);
    if (!axis) return null;
    const indoor = time(item.indoorSeedDateRaw);
    const sow = time(item.directSowDateRaw);
    const transplant = time(item.transplantDateRaw);
    const harvest = time(item.harvestStartDateRaw);
    const end = time(item.harvestEndDateRaw);
    const outside = Number.isFinite(sow) ? sow : transplant;
    const segments = [
        [indoor, transplant, C.indoors],
        [outside, harvest, C.primaryGreen],
        [sow, sow + DAY, C.direct],
        [transplant, transplant + DAY, C.transplant],
        [harvest, end + DAY, C.harvest],
    ].filter(([a,b]) => Number.isFinite(a) && b > a);
    if (!segments.length) return null;
    const stride = Math.max(1, Math.ceil(axis.ticks.length * 35 / Math.max(1, width - 40)));
    const percent = n => (100 * n / axis.span) + '%';
    return (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.axis}>
            <View style={styles.ticks}>
                {axis.ticks.map((tick, i) => i % stride === 0 && (
                    <Text key={i} style={[s.caption, styles.tick, {
                        flex: axis.ticks.slice(i, i + stride).reduce((n, t) => n + t.length, 0),
                    }]}>{tick.label}</Text>
                ))}
            </View>
            <Animated.View style={[styles.track, { opacity: reveal }]}>
                {segments.map(([a,b,color]) => <View key={color} style={[styles.segment, {
                    left: percent(a - axis.start), width: percent(b - a), backgroundColor: color,
                }]} />)}
            </Animated.View>
        </View>
    );
}

function Fact({ label, value }) {
    if (value == null || value === '') return null;
    return (
        <View style={styles.fact}>
            <Text style={[s.body, s.shrink]}>{label}</Text>
            <Text style={[s.value, s.end, s.shrink]}>{value}</Text>
        </View>
    );
}

export default function PlanCropCard({ item, axis, width, onRemove, spacePlan }) {
    const [confirm, setConfirm] = useState(false);
    const compact = width < 360;
    const [group, color] = cropAccent(item);
    const variety = formatVarietyLabel(item.variety);
    const labels = { indoor: ['Start indoors', C.indoors], sow: ['Direct sow', C.direct],
        transplant: ['Transplant', C.transplant], harvest: ['Harvest', C.harvest] };
    const count = spacePlan ? item.plantsNeeded ?? item.seedsToStart : item.seedsToStart;
    const metrics = item.isFlower
        ? [['Stems/wk', item.stemsPerWeek], ['Season', item.weeksSeason + ' wks'], ['Plants', item.seedsToStart]]
        : [['Season goal', item.targetLbs + ' lb'], [item.seedType === 'TP' ? 'Transplants' : 'Plants', count]];
    if (item.dtm && !item.isFlower) metrics.push(['Maturity', item.dtm + ' days']);
    const method = item.recommendBuyStarts ? 'Buy starts' : item.seedType === 'DS' ? 'Direct sow' : 'Start indoors';
    const dates = [
        ['indoor', item.indoorSeedDate, item.todayIndoorDate],
        ['sow', item.directSowDate, item.todayDirectSowDate],
        ['transplant', item.transplantDate, item.todayTransplantDate],
        ['harvest', item.harvestWindowDisplay, item.todayHarvestWindowDisplay],
    ];
    const alternate = dates.filter(([, date, today]) => today && today !== date);
    const rounds = item.successionDates || [];
    return (
        <View style={styles.card}>
            <View>
                <CropPhoto cropId={item.cropId} wide banner height={width >= 390 ? 114 : 138} />
                {!!onRemove && <Pressable accessibilityRole="button" accessibilityLabel={'Remove ' + item.cropName}
                    style={styles.remove} onPress={() => setConfirm(true)}>
                    <BotanicalIcon name="trash-2" color={C.textPrimary} size={16} />
                </Pressable>}
            </View>
            <View style={styles.content}>
                <View style={[s.row, styles.header]}>
                    <View style={s.flex}>
                        <Text style={styles.name}>{item.cropName}</Text>
                        {!!variety && <Text style={s.caption}>{variety}</Text>}
                    </View>
                    {!!group && <Text style={[styles.group, { color }]}>{group}</Text>}
                </View>
                <View style={styles.stats}>
                    {metrics.map(([label, value], i) => (
                        <View key={label} style={[s.flex, styles.stat, i > 0 && styles.divider]}>
                            <Text style={s.caption}>{label}</Text>
                            <Text style={[compact ? T.value : T.section, styles.figure]}>{value}</Text>
                        </View>
                    ))}
                </View>
                <View style={styles.schedule}>
                    <SeasonStrip item={item} axis={axis} width={width} />
                    {item.recommendBuyStarts && <Notice warning>Buy nursery starts for transplanting.</Notice>}
                    <View style={styles.dates}>
                        {dates.map(([type, date]) => !!date && (
                            <Text style={[T.action, s.shrink, { color: labels[type][1] }]} key={type}>
                                {labels[type][0]}  <Text style={s.value}>{short(date)}</Text>
                            </Text>
                        ))}
                    </View>
                    {!item.indoorSeedDate && item.seedType === 'TP' && !!item.seedStartWeeks &&
                        <Fact label="Start indoors" value={item.seedStartWeeks + ' wks before last frost'} />}
                    {!!item.lateStartCaveat && <Notice warning>{item.lateStartCaveat}</Notice>}
                </View>
                <DisclosureRow title="Spacing & growing details">
                    {!!alternate.length && <View style={s.extra}>
                        <Text style={s.value}>If starting today</Text>
                        {alternate.map(([type, , date]) => (
                            <View key={type} style={styles.fact}>
                                <Operation type={type} />
                                <Text style={[s.value, s.shrink]}>{short(date)}</Text>
                            </View>
                        ))}
                    </View>}
                    {item.needsSuccession && <View style={s.extra}>
                        <Text style={s.value}>{rounds.length ? 'Succession · ' + (rounds.length + 1) + ' rounds' : 'Succession schedule'}</Text>
                        {!!item.successionNote && <Text style={s.body}>{item.successionNote}</Text>}
                        {!!rounds.length && <Fact label="Round 1" value={short(item.directSowDate)} />}
                        {rounds.map(d => {
                            const shifted = item.todaySuccessionDates?.find(td => td.round === d.round);
                            return (
                                <View key={d.round}>
                                    <Fact label={'Round ' + d.round} value={short(d.dateDisplay)} />
                                    {item.isLateStart && !!item.todaySuccessionDates &&
                                        <Fact label="If starting today" value={short(shifted?.dateDisplay) || 'Too close to frost'} />}
                                </View>
                            );
                        })}
                    </View>}
                    {!!item.seedType && <Fact label="Starting method" value={method} />}
                    {!!item.inRowSpacingIn && <Fact label="In-row spacing" value={item.inRowSpacingIn + ' in'} />}
                    {!!item.rowSpacingIn && <Fact label="Row spacing" value={item.rowSpacingIn + ' in'} />}
                    {item.isFlower && !!item.dtm && <Fact label="Maturity" value={item.dtm + ' days'} />}
                    {!!item.inGroundDays && <Fact label="In ground" value={item.inGroundDays + ' days'} />}
                    <Fact label="Harvest" value={item.harvestStyle || item.harvestMethod} />
                    {item.yieldLow != null && item.yieldHigh != null &&
                        <Fact label="Expected yield" value={item.yieldLow + '–' + item.yieldHigh + ' lb'} />}
                    {item.headCountLow != null && <Fact label="Heads" value={item.headCountLow + '–' + item.headCountHigh + ' · ' + item.headWeightLb + ' lb avg'} />}
                    <Fact label="Season" value={item.season} />
                    {!!item.consumptionNotes && <Text style={s.body}>{item.consumptionNotes}</Text>}
                </DisclosureRow>
            </View>
            {confirm && <ConfirmationModal visible title={'Remove ' + item.cropName + '?'}
                message="This hides the crop from the plan views. You can undo this after removal."
                secondaryLabel="Remove" onSecondary={() => onRemove(item.cropId, item.cropName)}
                onCancel={() => setConfirm(false)} />}
        </View>
    );
}

const styles = StyleSheet.create({
    card: { flexGrow: 1, backgroundColor: C.surface, borderRadius: 18, overflow: 'hidden' },
    content: { flexGrow: 1, paddingHorizontal: 16 },
    header: { paddingVertical: 6 },
    name: { ...T.title, fontSize: 26, lineHeight: 31, color: C.textPrimary },
    group: { ...T.action, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', maxWidth: '40%' },
    remove: { position: 'absolute', top: 10, right: 10, borderRadius: 22, backgroundColor: C.canvas,
        width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
    stats: { flexDirection: 'row', borderRadius: 8, backgroundColor: C.inset },
    stat: { paddingHorizontal: 8, paddingVertical: 6 },
    divider: { borderLeftWidth: 1, borderLeftColor: C.canvas },
    figure: { marginTop: 1, color: C.textPrimary, fontVariant: ['tabular-nums'] },
    schedule: { flexGrow: 1, paddingBottom: 7, justifyContent: 'center' },
    dates: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, justifyContent: 'space-between' },
    fact: { minHeight: 36, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
    axis: { marginVertical: 6 },
    ticks: { flexDirection: 'row' },
    tick: { textAlign: 'center' },
    track: { height: 6, marginTop: 6, backgroundColor: C.inset, borderRadius: 4, overflow: 'hidden' },
    segment: { position: 'absolute', height: 6, minWidth: 3 },
});
