import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as C, PlanType as T } from '../../theme';
import { Link, e } from './Entry';
import BotanicalIcon from './BotanicalIcon';
import CategorySidebar from '../CategorySidebar';

export function Workspace({ children, maxWidth = 1280, style, bottomNav = true }) {
    const { width } = useWindowDimensions();
    const safe = useSafeAreaInsets();
    const gutter = width < 360 ? 12 : width < 768 ? 16 : 32;
    return <KeyboardAvoidingView style={e.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[m.bounds, { maxWidth: maxWidth + gutter * 2, paddingLeft: safe.left + gutter,
            paddingRight: safe.right + gutter, paddingBottom: safe.bottom + (bottomNav && width < 768 ? 58 : 0) }, style]}>
            {children}
        </View>
    </KeyboardAvoidingView>;
}

export function Choice({ selected, label, onPress }) {
    return <Pressable accessibilityRole="button" aria-pressed={selected} accessibilityState={{ selected }} onPress={onPress}
        style={({ hovered, pressed }) => [m.choice, (hovered || pressed) && e.highlight, selected && m.chosen]}>
        <Text style={selected ? m.chosenLabel : e.label}>{label}</Text>
    </Pressable>;
}

export function Expand({ title, open, toggle, children }) {
    return <View style={m.paper}>
        <Pressable accessibilityRole="button" aria-expanded={open} accessibilityState={{ expanded: open }}
            onPress={toggle} style={m.trigger}>
            <Text style={[e.label, e.flex]}>{title}</Text>
            <BotanicalIcon name={open ? 'chevron-up' : 'chevron-down'} color={C.primaryGreen} />
        </Pressable>
        {open && <View style={m.panel}>{children}</View>}
    </View>;
}

// Labels, values and column widths share one order in the table and definition list.
export function Ledger({ labels, widths, rows, cells, rowKey, threshold = 840, alignEnd = [], compact = [], footer }) {
    const [width, setWidth] = useState(0);
    const narrow = width < threshold;
    const cell = (value, i, head = false) => {
        const end = alignEnd.includes(i);
        return <View key={labels[i]} style={narrow ? [m.definition, compact.includes(i) && m.short] :
            [m.cell, { width: widths[i] }, end && m.trailing]}>
            {narrow && <Text style={e.caption}>{labels[i]}</Text>}
            {typeof value === 'object' && value !== null ? value :
                <Text style={[head ? e.label : end ? m.value : e.body, end && !narrow && m.end]}>{value}</Text>}
        </View>;
    };
    return <View style={m.paper} onLayout={ev => setWidth(ev.nativeEvent.layout.width)}>
        {!narrow && <View style={m.head}>{labels.map((label, i) => cell(label, i, true))}</View>}
        {rows.map((item, index) => <View dataSet={{ printrow: true }} key={rowKey(item, index)} style={[m.rule, narrow ? m.record : m.line]}>
            {cells(item, index).map((value, i) => cell(value, i))}
        </View>)}
        {footer}
    </View>;
}

export function Catalog({ query, setQuery, count, category, onCategory, children }) {
    const [open, setOpen] = useState(false);
    const desktop = useWindowDimensions().width >= 960;
    const sidebar = <CategorySidebar activeLabel={category} isMobile={false} onFilterChange={filter => {
        onCategory(filter);
        setOpen(false);
    }} />;
    return <View style={[e.flex, m.catalog]}>
        {desktop && sidebar}
        <View style={[e.flex, m.grid]}>
            <View dataSet={{ inputFrame: true }} style={m.search}>
                <BotanicalIcon name="search" size={16} color={C.textSecondary} />
                <TextInput value={query} onChangeText={setQuery} style={m.input} placeholder="Search crops"
                    autoCorrect={false} placeholderTextColor={C.textMuted} accessibilityLabel="Search crops" />
                {!!query && <Link label="Clear search" iconOnly icon="x" onPress={() => setQuery('')} />}
                <Text style={e.caption}>{count}</Text>
                {!desktop && <Link icon="sliders" label="Categories" iconOnly onPress={() => setOpen(true)} />}
            </View>
            {!desktop && category !== 'All' && <Link label={category} icon="x" onPress={() => onCategory(allCrops)} />}
            {count ? children : <View style={e.sheet}>
                <Text style={e.body}>No crops match these filters.</Text>
                <Link label="Clear filters" onPress={() => { setQuery(''); onCategory(allCrops); }} />
            </View>}
        </View>
        {open && !desktop && <Modal transparent visible onRequestClose={() => setOpen(false)}>
            <View style={m.overlay}>
                <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={() => setOpen(false)} />
                <View style={m.filters} accessibilityViewIsModal>
                    <Link label="Close categories" icon="x" onPress={() => setOpen(false)} />
                    <View style={e.flex}>{sidebar}</View>
                </View>
            </View>
        </Modal>}
    </View>;
}
const allCrops = { label: 'All', filterFn: () => true };

export const m = StyleSheet.create({
    page: { flex: 1, backgroundColor: C.canvas, ...(Platform.OS === 'web' ? { maxHeight: '100dvh', overflow: 'hidden' } : {}) },
    bounds: { flex: 1, width: '100%', alignSelf: 'center' },
    toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 64, paddingVertical: 8 },
    wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
    choice: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderWidth: 1,
        backgroundColor: C.surface, borderRadius: 8, borderColor: C.borderControl, paddingHorizontal: 10 },
    chosen: { backgroundColor: C.selectedBg, borderColor: C.primaryGreen },
    chosenLabel: { ...T.action, color: C.primaryGreen },
    value: { ...T.value, color: C.textPrimary },
    end: { textAlign: 'right' },
    scroll: { gap: 16, paddingBottom: 96 },
    paper: { backgroundColor: C.surface, borderWidth: 1, borderRadius: 18, borderColor: C.borderDecorative, overflow: 'hidden' },
    rule: { borderTopWidth: 1, borderColor: C.borderDecorative },
    head: { flexDirection: 'row', backgroundColor: C.inset, alignItems: 'center', minHeight: 40 },
    line: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 12 },
    cell: { paddingHorizontal: 12, gap: 4 },
    record: { flexDirection: 'row', flexWrap: 'wrap', padding: 16, gap: 12 },
    definition: { width: '100%', gap: 4 },
    short: { width: 'auto', flexBasis: 76, flexGrow: 1, minWidth: 0 },
    trailing: { alignItems: 'flex-end' },
    trigger: { minHeight: 52, paddingHorizontal: 16, gap: 12, flexDirection: 'row', alignItems: 'center' },
    panel: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
    catalog: { flexDirection: 'row', gap: 24 },
    grid: { gap: 12 },
    search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderColor: C.borderControl, borderWidth: 1,
        paddingHorizontal: 12, minHeight: 48, backgroundColor: C.surface, borderRadius: 8 },
    input: { ...T.field, color: C.textPrimary, minHeight: 44, flex: 1, minWidth: 0 },
    overlay: { flex: 1, backgroundColor: C.scrim, justifyContent: 'flex-end' },
    filters: { backgroundColor: C.surface, height: '80%', paddingBottom: 32, alignItems: 'center', borderRadius: 12 },
    note: { ...T.body, color: C.textSecondary, padding: 12, backgroundColor: C.inset, borderRadius: 8 },
});
