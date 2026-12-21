import { FieldPhoto } from './FieldPhoto';
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PlanColors as C, PlanType as T, Radius, Layout } from '../../theme';
import { formatVarietyLabel } from '../../utils/cropDisplay';
import CropPhoto from './CropPhoto';
import BotanicalIcon from './BotanicalIcon';

export const operations = {
    indoor: ['home', 'Start indoors', C.indoors],
    sow: ['droplet', 'Direct sow', C.direct],
    buy_starts: ['shopping-bag', 'Buy starts', C.buy],
    transplant: ['sun', 'Transplant', C.transplant],
    harvest: ['scissors', 'Harvest', C.harvest],
};

export function Operation({ type, round }) {
    const [icon, label, color] = operations[type];
    return (
        <View style={s.inline}>
            <BotanicalIcon name={icon} color={color} size={16} />
            <Text style={[T.action, s.shrink, { color }]}>{label}{round ? ' · ' + round : ''}</Text>
        </View>
    );
}

export function CropIdentity({ crop, size = 44, large, children }) {
    const variety = formatVarietyLabel(crop.variety);
    return (
        <View style={s.row}>
            <CropPhoto cropId={crop.cropId} size={size} />
            <View style={s.flex}>
                <Text style={large ? s.title : s.value}>{crop.cropName}</Text>
                {!!variety && <Text style={large ? s.body : s.caption}>{variety}</Text>}
                {children}
            </View>
        </View>
    );
}

export function DisclosureRow({ title, children }) {
    const [open, setOpen] = useState(false);
    return (
        <View style={s.rule}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
                onPress={() => setOpen(!open)} style={s.trigger}>
                <Text style={[T.action, s.flex, { color: C.primaryGreen }]}>{title}</Text>
                <BotanicalIcon name={open ? 'chevron-up' : 'chevron-down'} color={C.primaryGreen} size={16} />
            </Pressable>
            {open && <View style={s.extra}>{children}</View>}
        </View>
    );
}

export function Notice({ children, warning = false }) {
    const color = warning ? C.warningText : C.textSecondary;
    return (
        <View style={[s.notice, warning && s.warning]}>
            <BotanicalIcon name={warning ? 'alert-triangle' : 'info'} color={color} size={16} />
            <Text style={[s.flex, T.body, { color }]}>{children}</Text>
        </View>
    );
}

export function MetricRow({ items, compact }) {
    return (
        <View style={[s.metrics, compact && s.tight]}>
            {items.map(([label, value]) => (
                <View key={label} style={s.shrink}>
                    <Text style={s.caption}>{label}</Text>
                    <Text style={[compact ? s.title : s.metric, s.number]}>{value}</Text>
                </View>
            ))}
        </View>
    );
}

export function Field({ label, value, end, children }) {
    return (
        <View style={s.shrink}>
            <Text style={[s.caption, end && s.end]}>{label}</Text>
            <Text style={[s.value, end && s.end]}>{value}</Text>
            {children}
        </View>
    );
}

export function LedgerRow({ width, cells }) {
    const compact = width < 720;
    const stack = width < 328;
    return (
        <View style={[s.rule, s.entry, compact && s.wrap]}>
            {cells.map((cell, i) => (
                <View key={i} style={stack || (compact && i === 0) ? s.full : compact ? s.half : { flex: i === 0 ? 34 : 22 }}>
                    {cell}
                </View>
            ))}
        </View>
    );
}

// A single scroller per report. Restore after the measured child grid is ready.
export function ReportBody({ children, intro, onLayout, offsets, view }) {
    const [width, setWidth] = useState(0);
    const scroll = useRef(null);
    const restore = useRef(offsets?.current[view] || 0);
    return (
        <ScrollView ref={scroll} style={s.flex} contentContainerStyle={s.content}
            scrollEventThrottle={32}
            onScroll={offsets ? e => { offsets.current[view] = e.nativeEvent.contentOffset.y; } : undefined}
            onContentSizeChange={(_, h) => {
                if (restore.current && h > restore.current) {
                    scroll.current?.scrollTo({ y: restore.current, animated: false });
                    restore.current = 0;
                }
            }}
            onLayout={event => {
                setWidth(event.nativeEvent.layout.width);
                onLayout?.(event);
            }}>
            <View style={[s.bound, { paddingTop: width < 360 ? 12 : 16 }]}>
                {intro}
                {children}
            </View>
        </ScrollView>
    );
}

export const s = StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    shrink: { flexShrink: 1, minWidth: 0 },
    content: { paddingBottom: 32 },
    bound: { width: '100%', maxWidth: Layout.reportMax, alignSelf: 'center', gap: 16 },
    row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
    inline: { flexDirection: 'row', gap: 8, alignItems: 'center', flexShrink: 1 },
    sheet: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderDecorative, borderRadius: Radius.card, paddingHorizontal: 24 },
    compact: { paddingHorizontal: 16 },
    rule: { borderTopColor: C.borderDecorative, borderTopWidth: 1 },
    trigger: { minHeight: 44, flexDirection: 'row', gap: 8, alignItems: 'center' },
    extra: { paddingBottom: 16, gap: 8 },
    title: { ...T.title, color: C.textPrimary },
    heading: { ...T.section, color: C.textPrimary, paddingVertical: 16 },
    body: { ...T.body, color: C.textSecondary },
    caption: { ...T.caption, color: C.textMuted },
    value: { ...T.value, color: C.textPrimary },
    end: { textAlign: 'right' },
    metric: { ...T.metric, color: C.textPrimary },
    number: { fontVariant: ['tabular-nums'], marginTop: 4 },
    metrics: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24, rowGap: 20 },
    tight: { columnGap: 14, paddingBottom: 0 },
    notice: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', maxWidth: 780, paddingVertical: 8 },
    warning: { backgroundColor: C.warningBg, paddingHorizontal: 12, borderRadius: Radius.control },
    entry: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16 },
    wrap: { flexWrap: 'wrap' },
    full: { width: '100%' },
    half: { flexBasis: '46%', flexGrow: 1, minWidth: 0 },
});

export function ReportLedger({ photo, metrics, width, children, progress }) {
    const stack = width < 1080;
    return <View style={{ flexDirection: stack ? 'column' : 'row', gap: 16, alignItems: 'flex-start' }}>
        <View style={{ width: stack ? '100%' : '31%', backgroundColor: C.inset, borderRadius: Radius.card, overflow: 'hidden' }}>
            <View style={{ height: stack ? 108 : 270 }}><FieldPhoto source={photo} /></View>
            <View style={{ padding: stack ? 14 : 24, gap: 14 }}>
                <MetricRow items={metrics} compact={stack} />
                {progress}
            </View>
        </View>
        <View style={[stack ? s.full : s.flex, { gap: 12 }]}>{children}</View>
    </View>;
}
