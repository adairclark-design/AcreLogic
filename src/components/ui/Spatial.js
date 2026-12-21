import React, { useState } from 'react';
import { View, Text, StyleSheet, Modal, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as C } from '../../theme';
import { e, Link } from './Entry';

export function FieldDiagram({ block, beds = {}, height = 144, eastWest = true, empty = false }) {
    const [width, measure] = useState(0);
    const count = empty ? 0 : Math.max(0, Math.floor(Number(block.bedCount) || 0));
    const length = Number(block.bedLengthFt) || 0;
    const breadth = Number(block.bedWidthFt) || 2.5;
    const path = Number(block.pathwayWidthFt) || 0;
    const road = block.bisectingRoad;
    const divider = road?.enabled ? Number(road.widthFt) || 0 : 0;
    const across = road?.orientation === 'NS' ? divider : 0;
    const span = Math.max(Number(block.blockWidthFt) || 0, count * breadth + Math.max(count - 1, 0) * path + across);
    const run = Math.max(Number(block.blockLengthFt) || 0, length, ...(block.customBedLengths || []));
    const w = eastWest ? run : span;
    const h = eastWest ? span : run;
    const scale = Math.min((width - 24) / w, (height - 24) / h);
    const valid = width > 24 && w > 0 && h > 0 && Number.isFinite(scale) && scale > 0;
    // Bound preview work for very large fields. The form and saved counts remain exact.
    const stride = Math.max(1, Math.ceil(count / 300));
    return <View style={[s.diagram, { height }]} onLayout={event => measure(event.nativeEvent.layout.width)}
        accessible accessibilityLabel={empty ? 'Empty garden boundary' : count + ' beds, planned beds shown in green'}>
        {valid && <View style={[s.bounds, { width: w * scale, height: h * scale }]}>
            {Array.from({ length: Math.ceil(count / stride) }, (_, i) => {
                const n = i * stride;
                const offset = (n * (breadth + path) + (n >= Math.ceil(count / 2) ? across : 0)) * scale;
                const thick = Math.max(1, breadth * scale);
                const long = (block.customBedLengths?.[n] ?? length) * scale;
                const planted = !!(beds[n+1]?.successions ?? beds[n+1])?.length;
                return <View key={n} style={[s.strip, planted && s.planted, eastWest ?
                    { top: offset, width: long, height: thick } : { left: offset, width: thick, height: long }]} />;
            })}
        </View>}
    </View>;
}

export function Inspector({ title, children, close }) {
    const safe = useSafeAreaInsets();
    return <Modal visible transparent onRequestClose={close}>
        <KeyboardAvoidingView style={[s.scrim, { paddingTop: safe.top + 12 }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={[s.sheet, { paddingBottom: safe.bottom + 12 }]} accessibilityViewIsModal>
                <View style={e.row}><Text style={[e.title, e.flex]}>{title}</Text><Link label="Close" iconOnly icon="x" onPress={close} /></View>
                <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={e.stack}>{children}</ScrollView>
            </View>
        </KeyboardAvoidingView>
    </Modal>;
}

const s = StyleSheet.create({
    diagram: { alignItems:'center', justifyContent:'center', borderRadius:8, backgroundColor:C.inset },
    bounds: { overflow:'hidden', borderColor:C.borderControl, borderWidth:StyleSheet.hairlineWidth, backgroundColor:C.surface },
    strip: { position:'absolute', backgroundColor:C.borderControl },
    planted: { backgroundColor:C.primaryGreen, borderLeftWidth:4, borderColor:C.deepForest },
    scrim: { flex:1, backgroundColor:C.scrim, alignItems:'center', justifyContent:'flex-end' },
    sheet: { width:'100%', maxWidth:560, maxHeight:'96%', backgroundColor:C.surface, paddingHorizontal:16, paddingTop:8, borderTopLeftRadius:12, borderTopRightRadius:12, gap:12 },
});
