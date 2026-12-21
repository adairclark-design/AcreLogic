/**
 * BedDesignerSetupScreen.js
 * ═════════════════════════
 * Pre-flight form for the standalone Bed Designer sandbox.
 * User enters space dimensions and orientation, then taps
 * "Open Designer" to launch VisualBedLayout in sandbox mode.
 */
import React, { useState } from 'react';
import { View, Text, TextInput, useWindowDimensions, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { loadBedLayout } from '../services/persistence';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanColors as Colors, PlanType as TypeScale } from '../theme';
import { ActionButton, BotanicalIcon } from '../components/ui';
import { EntryPage, e } from '../components/ui/Entry';
import { Expand, Choice, m } from '../components/ui/Market';
import { FieldDiagram } from '../components/ui/Spatial';
const HOW_IT_WORKS = [
    { icon: 'plus-circle', text: 'Use Add bed to add beds with custom dimensions and orientation' },
    { icon: 'move',        text: 'Drag beds anywhere within your space boundary' },
    { icon: 'layers',      text: 'Tap a bed, choose Assign Crops, and paint each cell with a crop' },
    { icon: 'calendar',    text: 'Export your design to the Family Planting Plan' },
];

export default function BedDesignerSetupScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    const [lengthFt, setLengthFt] = useState('40');
    const [widthFt,  setWidthFt]  = useState('30');
    const [orientation, setOrientation] = useState('NS');
    const [error, setError] = useState('');

    const [saved, setSaved] = useState(null);
    useFocusEffect(React.useCallback(() => {
        const layout = loadBedLayout();
        setSaved(layout?.beds?.length ? layout : null);
    }, []));

    function handleOpen(resume = false) {
        if (resume && saved?.spaceJson) {
            navigation.navigate('VisualBedLayout', { spaceJson: saved.spaceJson, orientation: saved.orientation ?? 'NS' });
            return;
        }
        const l = parseFloat(lengthFt);
        const w = parseFloat(widthFt);
        if (!Number.isFinite(l * w) || l <= 0 || w <= 0) {
            setError('Please enter valid dimensions (greater than 0).');
            return;
        }
        setError('');

        // Build a minimal spaceResult-compatible object.
        // No beds are pre-calculated — the sandbox starts empty.
        const spaceResult = {
            spaceLengthFt: l,
            spaceWidthFt:  w,
            bedLengthFt:   8,
            bedWidthFt:    4,
            pathwayWidthFt: 2,
            nsPathwayCount: 0,
            ewPathwayCount: 0,
            mainPathWidthFt: 0,
            equidistant: false,
            colGroups: [],
            rowGroups: [],
            bedsAcrossWidth: 0,
            bedsAlongLength: 0,
            totalBeds: 0,
            isSandbox: true,
        };

        navigation.navigate('VisualBedLayout', {
            spaceJson: JSON.stringify(spaceResult),
            orientation,
            clearOnLoad: !resume,
        });
    }

    const parsedL = parseFloat(lengthFt);
    const parsedW = parseFloat(widthFt);
    const hasArea = parsedL > 0 && parsedW > 0;
    const sqFt = hasArea ? parsedL * parsedW : 0;

    const [help, setHelp] = useState(false);
    const wide = useWindowDimensions().width >= 960;
    return <EntryPage navigation={navigation} insets={insets} maxWidth={1100}>
        <View style={wide ? s.split : e.stack}>
            <View style={[e.stack, wide && s.form]}>
                <Text style={e.title} accessibilityRole="header">Design your garden</Text>
                <Text style={e.body}>Set the garden boundary. You’ll add beds in the designer.</Text>
                <View style={e.row}>
                    {[['Length', lengthFt, setLengthFt], ['Width', widthFt, setWidthFt]].map(([label, val, update]) =>
                        <View style={[e.copy, e.flex]} key={label}>
                            <Text style={e.label}>{label} (ft)</Text>
                            <TextInput style={e.field} keyboardType="decimal-pad" value={val} onChangeText={update} accessibilityLabel={label+' in feet'} />
                        </View>)}
                </View>
                <Text style={e.label}>Orientation</Text>
                <View style={m.wrap}>
                    {['NS', 'EW'].map(dir => <Choice key={dir} label={dir === 'NS' ? 'North–south' : 'East–west'}
                        selected={orientation === dir} onPress={() => setOrientation(dir)} />)}
                </View>
                {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
                {saved && <>
                    <ActionButton variant="plan" label="Resume saved layout" icon="rotate-ccw" onPress={() => handleOpen(true)} />
                    <Text style={e.caption}>Your saved layout stays intact until you edit a new garden.</Text>
                </>}
                <ActionButton variant="plan" label={saved ? 'Open empty garden' : 'Open designer'} icon="arrow-right" onPress={() => handleOpen(false)} />
                <Expand title="How it works" open={help} toggle={() => setHelp(!help)}>
                    {HOW_IT_WORKS.map(item => <View style={e.row} key={item.icon}>
                        <BotanicalIcon name={item.icon} color={Colors.primaryGreen} /><Text style={[e.body, e.flex]}>{item.text}</Text>
                    </View>)}
                </Expand>
            </View>
            <View style={[e.sheet,s.preview,wide && e.flex]}>
                <Text style={e.title}>Empty garden · {hasArea ? sqFt.toLocaleString() + ' ft²' : 'Enter dimensions'}</Text>
                <FieldDiagram empty eastWest={orientation === 'EW'} block={{ blockLengthFt:parsedL, blockWidthFt:parsedW }} height={wide ? 320 : 160} />
            </View>
        </View>
    </EntryPage>;
}
const s = StyleSheet.create({
    preview: { backgroundColor:Colors.surface },
    split: { flexDirection:'row', gap:24, alignItems:'flex-start' },
    form: { width:560 },
    error: { ...TypeScale.body, color:Colors.dangerText },
});
