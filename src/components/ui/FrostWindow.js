import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { PlanColors as C } from '../../theme';
import { FieldPhoto, photos } from './FieldPhoto';
import { e, Link } from './Entry';

const DAY = 86400000;
const format = ms => new Date(ms).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const arc = t => 22 * (2 * t - 1) ** 2;
const ticks = Array.from({ length: 41 }, (_, i) => i / 40);

const ArcTicks = React.memo(function ArcTicks({ width }) {
    return ticks.map(x => <View key={x} style={[styles.dot, { left: 8 + x * (width - 20), top: 9 + arc(x) }]} />);
});

export default function FrostWindow({ profile, source = photos.rows, compact }) {
    const start = Date.parse(profile?.last_frost_date || profile?.lastFrostDate);
    const end = Date.parse(profile?.first_frost_date || profile?.firstFrostDate);
    const days = Math.round((end - start) / DAY);
    if (!(days > 0)) return null;
    return <Season key={start + '/' + end} {...{ start, end, days, source, compact }} />;
}

function Season({ start, end, days, source, compact }) {
    const bound = n => Math.min(days, Math.max(0, Math.round(n)));
    const [day, setDay] = useState(() => bound((Date.now() - start) / DAY));
    const [width, measure] = useState(0);
    const frame = useRef(null);
    const target = useRef(day);
    const focused = useIsFocused();
    useEffect(() => () => { cancelAnimationFrame(frame.current); frame.current = null; }, [focused]);
    const scrub = event => {
        if (!focused || !width) return;
        target.current = bound((event.nativeEvent.locationX - 10) / (width - 20) * days);
        if (frame.current == null) frame.current = requestAnimationFrame(() => {
            frame.current = null;
            setDay(target.current);
        });
    };
    const adjust = step => setDay(d => bound(d + step));
    const t = day / days;
    const label = format(start + day * DAY);
    const keyboard = Platform.OS === 'web' ? {
        tabIndex: 0, onKeyDown: event => {
            const step = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: 1, ArrowDown: -1, Home: -days, End: days }[event.key];
            if (step) { event.preventDefault(); adjust(step); }
        },
    } : {};
    return <View style={[styles.panel, !compact && styles.row]}>
        <View style={compact ? styles.strip : styles.scene}>
            <FieldPhoto source={source} />
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: C.sun, opacity: 0.16 * Math.sin(t * Math.PI) }]} />
        </View>
        <View style={[styles.body, !compact && e.flex]}>
            <View style={e.row}>
                <Link icon="chevron-left" iconOnly label="Previous day" disabled={!day} onPress={() => adjust(-1)} />
                <View style={styles.center}>
                    <Text style={e.title}>{label}</Text>
                    <Text style={e.caption}>{day} of {days} days</Text>
                </View>
                <Link icon="chevron-right" iconOnly label="Next day" disabled={day === days} onPress={() => adjust(1)} />
            </View>
            <View accessible accessibilityRole="adjustable" accessibilityLabel="Frost-free window"
                accessibilityValue={{ min: 0, max: days, now: day, text: label }}
                accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                onAccessibilityAction={ev => adjust(ev.nativeEvent.actionName === 'increment' ? 1 : -1)}
                {...keyboard} style={styles.slider} onLayout={ev => measure(ev.nativeEvent.layout.width)}
                onStartShouldSetResponder={() => true} onResponderGrant={scrub} onResponderMove={scrub}>
                <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    <ArcTicks width={width} />
                    <View style={[styles.sun, { transform: [{ translateX: t * (width - 20) }, { translateY: arc(t) }] }]} />
                </View>
            </View>
            <View style={e.row}>
                <Text style={[e.caption, e.flex]}>Last frost · {format(start)}</Text>
                <Text style={[e.caption, e.flex, styles.end]}>First frost · {format(end)}</Text>
            </View>
        </View>
    </View>;
}
const styles = StyleSheet.create({
    panel: { backgroundColor: C.surface, borderRadius: 16, overflow: 'hidden' },
    row: { flexDirection: 'row' },
    scene: { width: '50%' },
    strip: { height: 88 },
    body: { padding: 14 },
    center: { flex: 1, alignItems: 'center' },
    slider: { height: 46, ...Platform.select({ web: { touchAction: 'none', cursor: 'ew-resize' } }) },
    dot: { position: 'absolute', width: 4, height: 4, backgroundColor: C.borderControl, borderRadius: 2 },
    sun: { width: 20, height: 20, borderRadius: 10, backgroundColor: C.sun },
    end: { textAlign: 'right' },
});
