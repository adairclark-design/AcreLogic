import React, { useEffect, useRef, useState } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as C, PlanType as T, Elevation, Layout, Radius } from '../../theme';
import BotanicalIcon from './BotanicalIcon';
import { s } from './PlanLayout';

const views = [
    ['cards', 'grid', 'Cards'], ['calendar', 'calendar', 'Calendar'],
    ['seeds', 'shopping-cart', 'Seeds'], ['yield', 'bar-chart-2', 'Yield'],
];

function Tool({ name, label, onPress, visible, primary, buttonRef }) {
    const color = primary ? C.textInverse : C.textPrimary;
    return (
        <Pressable ref={buttonRef} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
            style={({ pressed, hovered }) => [styles.tool, visible && styles.labeled,
                (pressed || hovered) && styles.hover, primary && { backgroundColor: pressed ? C.primaryPressed : hovered ? C.primaryHover : C.primaryGreen }]}>
            {!!name && <BotanicalIcon name={name} size={17} color={color} />}
            {visible && <Text style={[T.action, { color }]}>{label}</Text>}
        </Pressable>
    );
}

export function ActionMenu({ title, items, close }) {
    const insets = useSafeAreaInsets();
    const closeRef = useRef(null);
    useEffect(() => {
        if (Platform.OS !== 'web' || typeof document === 'undefined') return;
        const trigger = document.activeElement;
        const frame = requestAnimationFrame(() => closeRef.current?.focus?.());
        return () => {
            cancelAnimationFrame(frame);
            requestAnimationFrame(() => {
                if (trigger?.isConnected && document.activeElement === document.body) trigger.focus?.();
            });
        };
    }, []);
    useEffect(() => {
        if (Platform.OS !== 'web' || typeof window === 'undefined') return;
        const onKey = e => {
            if (e.key === 'Escape') close();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [close]);
    const { width } = useWindowDimensions();
    const phone = width < Layout.phone;
    return (
        <Modal transparent visible onRequestClose={close}>
            <View style={[styles.scrim, phone && styles.bottom,
                { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
                <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} />
                <View style={[styles.menu, phone && styles.phoneMenu]} accessibilityViewIsModal>
                    <View style={[s.row, { paddingLeft: 12 }]}>
                        <Text accessibilityRole="header" style={[s.title, s.flex]}>{title}</Text>
                        <Tool buttonRef={closeRef} label="Close" name="x" onPress={close} />
                    </View>
                    <ScrollView style={{ flexShrink: 1 }}>
                        {items.map(({ label, icon, action, detail, disabled, danger }) => (
                            <Pressable key={label} disabled={disabled} accessibilityRole="button"
                                accessibilityState={{ disabled: !!disabled }}
                                onPress={() => { close(); action(); }}
                                style={({ pressed, hovered }) => [s.rule, s.row, styles.option, (pressed || hovered) && styles.hover]}>
                                <BotanicalIcon name={icon} color={danger ? C.dangerText : C.primaryGreen} />
                                <View style={s.flex}>
                                    <Text style={[s.value, danger && { color: C.dangerText }, disabled && { color: C.disabledText }]}>{label}</Text>
                                    {!!detail && <Text style={s.caption}>{detail}</Text>}
                                </View>
                            </Pressable>
                        ))}
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
}

export function PlanToolbar({ view, onView, onBack, home, more, exports, year, context, gutter }) {
    const [menu, setMenu] = useState(null);
    const { width, height, fontScale } = useWindowDimensions();
    const phone = width < Layout.phone;
    const hideContext = phone && (height < 560 || fontScale > 1.25);
    const tiny = width < 360 || fontScale > 1.25;
    const extra = [{ label: 'Home', icon: 'home', action: home, detail: hideContext ? context.join(' · ') : null }, ...more];
    if (tiny) extra.unshift({ label: 'Edit plan', action: onBack, icon: 'edit-2' });
    return (
        <View style={styles.chrome}>
            <View style={[styles.line, { paddingHorizontal: gutter, backgroundColor: C.canvas }]}>
                <View style={[styles.inner, styles.actions, phone && styles.mobile]}>
                    {!phone && (
                        <Pressable onPress={home} accessibilityLabel="Home" accessibilityRole="button" style={styles.brand}>
                            <Image source={require('../../../assets/acrelogic-mark.png')} style={styles.mark} />
                            <Text style={[T.wordmark, { color: C.textPrimary }]}>AcreLogic</Text>
                        </Pressable>
                    )}
                    <Tool name="arrow-left" label="Back to crops" onPress={onBack} />
                    <Text accessibilityRole="header" style={[s.flex, phone ? T.section : T.title, { color: C.textPrimary }]}>
                        Planting plan{!phone && year ? ' · ' + year : ''}
                    </Text>
                    {!tiny && <Tool name="edit-2" label="Edit" visible={!phone} onPress={onBack} />}
                    <Tool name={!phone && 'download'} label="Export" primary visible onPress={() => setMenu('Export plan')} />
                    <Tool name="more-horizontal" label="More plan actions" onPress={() => setMenu('Plan actions')} />
                </View>
            </View>
            <View style={[styles.line, { paddingHorizontal: gutter }]}>
                <View style={[styles.inner, styles.wrap]}>
                    <View accessibilityRole="tablist" style={[styles.tabs, phone && styles.mobileTabs]}>
                        {views.map(([id, icon, label]) => {
                            const active = view === id;
                            const color = active ? C.primaryGreen : C.textMuted;
                            return (
                                <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: active }}
                                    onPress={() => onView(id)} style={[styles.tab, phone && styles.mobileTab, active && styles.active]}>
                                    {width >= 960 && <BotanicalIcon name={icon} size={16} color={color} />}
                                    <Text style={[T.action, { color }]}>{label}</Text>
                                </Pressable>
                            );
                        })}
                    </View>
                    {!hideContext && <View style={[styles.context, phone && styles.mobileContext]}>
                        {context.map((text, i) => <Text key={i} style={[s.caption, s.shrink]}>{text}</Text>)}
                    </View>}
                </View>
            </View>
            {menu && <ActionMenu title={menu} items={menu === 'Export plan' ? exports : extra} close={() => setMenu(null)} />}
        </View>
    );
}

const styles = StyleSheet.create({
    chrome: { backgroundColor: C.surface },
    line: { borderBottomColor: C.borderDecorative, borderBottomWidth: 1 },
    inner: { flexDirection: 'row', width: '100%', alignSelf: 'center', maxWidth: Layout.reportMax, alignItems: 'center' },
    actions: { minHeight: 59, gap: 4 },
    mobile: { minHeight: 51, gap: 0 },
    brand: { ...s.inline, minHeight: 44, paddingRight: 20, borderRightWidth: 1, borderRightColor: C.borderDecorative },
    mark: { width: 32, height: 32 },
    tool: { ...s.inline, justifyContent: 'center', minHeight: 44, minWidth: 44, flexShrink: 0, borderRadius: Radius.control },
    labeled: { paddingHorizontal: 10 },
    hover: { backgroundColor: C.inset },
    wrap: { flexWrap: 'wrap', justifyContent: 'space-between' },
    tabs: { flexDirection: 'row', gap: 8 },
    mobileTabs: { width: '100%', gap: 0, flexWrap: 'wrap', justifyContent: 'space-between' },
    tab: { ...s.inline, minHeight: 47, paddingTop: 3, borderBottomWidth: 3, borderBottomColor: 'transparent', justifyContent: 'center', paddingHorizontal: 14 },
    mobileTab: { minHeight: 44, paddingHorizontal: 2, flexGrow: 1, flexShrink: 0 },
    active: { borderBottomColor: C.primaryGreen },
    context: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 32, flexWrap: 'wrap' },
    mobileContext: { width: '100%', justifyContent: 'space-between', gap: 4 },
    scrim: { flex: 1, backgroundColor: C.scrim, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center' },
    bottom: { justifyContent: 'flex-end' },
    menu: { backgroundColor: C.surface, padding: 12, borderRadius: Radius.sheet, width: '100%', maxWidth: 400, maxHeight: '96%', ...Elevation.popover },
    phoneMenu: { maxWidth: 560 },
    option: { minHeight: 52, padding: 12 },
});
