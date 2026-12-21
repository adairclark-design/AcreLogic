import React from 'react';
import { Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { PlanColors as C, PlanType as T } from '../../theme';
import { photos, FieldPhoto } from './FieldPhoto';
import BotanicalIcon from './BotanicalIcon';
import ActionButton from './ActionButton';

export function Brand({ navigation, small }) {
    const mark = <>
        <Image accessible={false} source={require('../../../assets/acrelogic-mark.png')} style={e.mark} />
        {!small && <Text style={e.wordmark}>AcreLogic</Text>}
    </>;
    return navigation ? (
        <Pressable accessibilityLabel="AcreLogic home" accessibilityRole="button" style={e.line}
            onPress={() => navigation.navigate('Hero')}>{mark}</Pressable>
    ) : <View style={e.line}>{mark}</View>;
}

export function Link({ label, icon, onPress, danger, iconOnly, disabled, style }) {
    const color = danger ? C.dangerText : disabled ? C.disabledText : C.primaryGreen;
    return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
        onPress={onPress} style={({ pressed, hovered }) => [e.link, (pressed || hovered) && e.highlight, style]}>
        {icon && <BotanicalIcon name={icon} color={color} />}
        {!iconOnly && <Text style={[T.action, { color, flexShrink: 1 }]}>{label}</Text>}
    </Pressable>;
}

export function EntryPage({ insets, navigation, children, action, maxWidth = 1280, center, back }) {
    const { width } = useWindowDimensions();
    const gutter = width < 600 ? 16 : 32;
    return <View style={[e.page, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <StatusBar barStyle="light-content" backgroundColor={C.canvas} />
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{
            flexGrow: 1, paddingHorizontal: gutter, paddingBottom: insets.bottom + 24,
        }}>
            <View style={[e.bounds, { maxWidth: Math.max(1040, maxWidth) }]}>
                <View style={e.head}>
                    {navigation && <Link label="Back" icon="arrow-left" iconOnly onPress={back || (() => navigation.goBack())} />}
                    <Brand navigation={navigation} small={!!action && width < (navigation ? 370 : 350)} />
                    <View style={e.flex} />
                    {action}
                </View>
            </View>
            <View style={[e.bounds, { maxWidth, paddingTop: width < 600 ? 16 : 40 }, center && e.center]}>
                {children}
            </View>
        </ScrollView>
    </View>;
}

export function ClimateNotice({ profile }) {
    const message = profile?._is_fallback
        ? 'Local data unavailable. These estimates use Portland, Oregon climate data. Try again when connected.'
        : profile?._stale ? 'Using previously saved climate data. Try again when connected.' : null;
    return message ? <Text accessibilityRole="alert" style={e.notice}>{message}</Text> : null;
}

export function ModeTile({ title, subtitle, icon, badge, onPress, disabled, stacked }) {
    const source = { users: photos.hands, layout: photos.beds, target: photos.crate, map: photos.farm, plus: photos.farm }[icon];
    return <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button"
        style={({ hovered, pressed }) => [e.tile, !stacked && e.flex, stacked && e.compact,
            (hovered || pressed) && e.activeTile]}>
        <View style={stacked ? { width: '29%' } : { height: 184 }}>
            <FieldPhoto source={source} />
        </View>
        <View style={[e.copy, { padding: stacked ? 12 : 18 }, stacked && e.flex]}>
            <View style={e.row}>
                {!!badge && <Text style={e.tag}>{badge}</Text>}
                <View style={e.flex} />
                <BotanicalIcon name="arrow-up-right" color={C.primaryGreen} />
            </View>
            <Text style={e.title}>{title}</Text>
            <Text style={e.body}>{subtitle}</Text>
        </View>
    </Pressable>;
}

export function DraftChoices({ keep, fresh, cancel }) {
    return <View style={e.overlay}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={cancel.onPress} />
        <View style={e.dialog} accessibilityViewIsModal>
            <ScrollView contentContainerStyle={e.stack}>
                <Text accessibilityRole="header" style={e.title}>Continue your family plan?</Text>
                <Text style={e.body}>Starting fresh clears the family plan saved on this device.</Text>
                <ActionButton {...keep} variant="plan" fullWidth />
                <Link {...fresh} danger />
                <Link {...cancel} />
            </ScrollView>
        </View>
    </View>;
}

export const e = StyleSheet.create({
    page: { flex: 1, backgroundColor: C.canvas },
    bounds: { width: '100%', alignSelf: 'center' },
    center: { flexGrow: 1, justifyContent: 'center', paddingBottom: 48 },
    head: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderColor: C.borderDecorative },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 44, minHeight: 44, justifyContent: 'center' },
    mark: { width: 32, height: 32 },
    wordmark: { ...T.wordmark, color: C.textPrimary },
    flex: { flex: 1, minWidth: 0 },
    link: { maxWidth: '100%', minWidth: 44, minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center',
        flexDirection: 'row', gap: 8, borderRadius: 8 },
    highlight: { backgroundColor: C.inset },
    stack: { gap: 16 },
    sections: { gap: 24 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    columns: { flexDirection: 'row', gap: 16 },
    tile: { borderWidth: 1, borderColor: C.borderDecorative, borderRadius: 18, overflow: 'hidden', backgroundColor: C.surface },
    compact: { flexDirection: 'row' },
    activeTile: { backgroundColor: C.selectedBg, borderColor: C.primaryGreen },
    symbol: { width: 40, height: 40, borderRadius: 8, backgroundColor: C.selectedBg, alignItems: 'center', justifyContent: 'center' },
    tag: { ...T.caption, color: C.sun },
    copy: { gap: 6 },
    title: { ...T.title, color: C.textPrimary },
    body: { ...T.body, color: C.textSecondary },
    notice: { ...T.body, color: C.warningText, backgroundColor: C.warningBg, padding: 12, borderRadius: 8 },
    caption: { ...T.caption, color: C.textMuted },
    label: { ...T.action, color: C.textPrimary },
    field: { ...T.field, color: C.textPrimary, borderWidth: 1, borderRadius: 8, borderColor: C.borderControl,
        minHeight: 48, paddingHorizontal: 12, backgroundColor: C.surface },
    sheet: { backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.borderDecorative, padding: 16, gap: 16 },
    overlay: { flex: 1, padding: 24, justifyContent: 'center', alignItems: 'center', backgroundColor: C.scrim },
    dialog: { backgroundColor: C.surface, padding: 20, borderRadius: 12, maxWidth: 400, width: '100%', maxHeight: '100%' },
});
