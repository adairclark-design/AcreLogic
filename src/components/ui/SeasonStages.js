import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { PlanColors as C, DURATION, animateTiming, useReducedMotion } from '../../theme';
import { FieldPhoto, photos } from './FieldPhoto';
import { Link, e } from './Entry';

const stages = [['Sprout', photos.sprout], ['Young', photos.young], ['Flower', photos.flower], ['Fruit', photos.fruit]];

export default function SeasonStages() {
    const [open, setOpen] = useState(false);
    const [playing, play] = useState(false);
    const [current, show] = useState(0);
    const [next, select] = useState(0);
    const [loaded, ready] = useState(null);
    const [failed, fail] = useState(false);
    const opacity = useRef(new Animated.Value(0)).current;
    const reduced = useReducedMotion();
    const focused = useIsFocused();

    useEffect(() => {
        if (!focused) { select(current); setOpen(false); }
        if (!focused || reduced || !open || failed) play(false);
        if (!playing || reduced || !focused || !open || failed || current !== next) return;
        if (current === stages.length - 1) { play(false); return; }
        const timer = setTimeout(() => select(current + 1), current ? DURATION.stageHold - DURATION.dissolve : DURATION.stageHold);
        return () => clearTimeout(timer);
    }, [playing, current, next, focused, reduced, open, failed]);

    useEffect(() => {
        if (!open || !focused || current === next || loaded !== next) return;
        const animation = animateTiming(opacity, { toValue: 1, duration: DURATION.dissolve }, reduced, ({ finished }) => {
            if (finished) show(next);
        });
        return () => { animation?.stop(); opacity.setValue(0); };
    }, [open, focused, current, next, loaded, reduced, opacity]);

    function choose(index, auto = false) {
        play(auto);
        fail(false);
        if (index !== next) ready(null);
        select(index);
    }
    return <View style={e.sheet}>
        <View style={e.row}>
            <Text style={[e.label, e.flex]}>Tomato growth · Reference</Text>
            <Link label={open ? 'Hide stages' : 'View stages'} onPress={() => { choose(current); setOpen(!open); }} />
        </View>
        {open && <>
            <View style={styles.frame}>
                <FieldPhoto source={stages[current][1]} onError={() => fail(true)} />
                {next !== current && <FieldPhoto key={next} source={stages[next][1]} style={{ opacity }}
                    onLoad={() => ready(next)} onError={() => { fail(true); select(current); }} />}
            </View>
            <View style={styles.controls}>
                {stages.map(([label], i) => <Pressable key={label} accessibilityRole="button"
                    accessibilityState={{ selected: current === i }} style={[styles.tab, current === i && e.highlight]}
                    onPress={() => choose(i)}><Text style={e.label}>{label}</Text></Pressable>)}
                {!reduced && <Link icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play stages'}
                    onPress={() => playing ? choose(current) : choose(current === 3 ? 0 : current, true)} />}
            </View>
            <Text style={e.caption}>{failed ? 'Photo unavailable.' : 'Illustrative stages only. Record observed changes in your field journal.'}</Text>
        </>}
    </View>;
}
const styles = StyleSheet.create({
    frame: { overflow: 'hidden', height: 220, borderRadius: 12 },
    controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
    tab: { flexGrow: 1, minHeight: 44, borderRadius: 10, paddingHorizontal: 8, justifyContent: 'center', alignItems: 'center' },
});
