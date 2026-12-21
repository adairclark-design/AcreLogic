import React, { useState } from 'react';
import { photos } from './ui/FieldPhoto';
import { DURATION, PlanColors as C, useMotionValue } from '../theme';
import { BotanicalIcon } from './ui';
import { Animated, Pressable, View, Text } from 'react-native';
import { CropIdentity, DisclosureRow, Field, LedgerRow, ReportLedger, Notice, ReportBody, s } from './ui/PlanLayout';
import { purchaseGroups, sum } from '../utils/planPurchases';
import cropData from '../data/crops.json';
import { formatSeedVolume } from '../utils/seedVolumeConverter';

// Fast lookup: crop id → raw crops.json record (built once at module load)
const CROP_RAW = Object.fromEntries(
    (cropData.crops ?? []).map(c => [c.id, c])
);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(n) {
    return `$${n.toFixed(2)}`;
}

function packetsLabel(n) {
    return n === 1 ? '1 packet' : `${n} packets`;
}

/**
 * Compute seed weight in ounces for the shopping list context.
 * Uses seed_oz_per_100ft from crops.json scaled by linearFeetNeeded.
 * Includes the same 20% attrition buffer used everywhere else.
 * Returns null if data is missing or the crop is a special purchase.
 */
function seedVolumeOz(crop, specs) {
    if (specs.isSpecial) return null;
    const raw = CROP_RAW[crop.cropId];
    const ozPer100ft = raw?.seed_oz_per_100ft ?? null;
    if (!ozPer100ft) return null;
    const linearFt = crop.linearFeetNeeded ?? null;
    if (!linearFt) return null;
    return ozPer100ft * (linearFt / 100) * 1.20; // 20% buffer
}


function PurchaseRow({ line, width, method, conflict, purchased, setPurchased }) {
    const checked = purchased.has(line.crop.cropId);
    const confirmation = useMotionValue(checked ? 1 : 0, DURATION.check, checked ? 1 : 0);
    const scale = confirmation.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 1.18, 1] });
    const toggle = () => setPurchased(previous => {
        const result = new Set(previous);
        if (checked) result.delete(line.crop.cropId);
        else result.add(line.crop.cropId);
        return result;
    });
    const { crop, specs, count, total } = line;
    const oz = seedVolumeOz(crop, specs);
    const volume = oz == null ? null : formatSeedVolume(oz, crop.cropId, crop.category);
    return (
        <>
            <LedgerRow width={width} cells={[
                <View style={[s.row, { gap: 4 }]}>
                    <Pressable accessibilityRole="checkbox" accessibilityLabel={'Purchased ' + crop.cropName}
                        aria-checked={checked} accessibilityState={{ checked }} onPress={toggle}
                        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                        <Animated.View style={{ transform: [{ scale }] }}>
                            <BotanicalIcon name={checked ? 'check-square' : 'square'} size={21}
                                color={checked ? C.primaryGreen : C.borderControl} />
                        </Animated.View>
                    </Pressable>
                    <View style={s.flex}><CropIdentity crop={crop} /></View>
                </View>,
                <Field label={method} end={width < 720 && width >= 328}
                    value={specs.isSpecial ? count + ' ' + specs.unit : packetsLabel(count)} />,
                <Field label={specs.isSpecial ? 'Per unit' : 'Per packet'}
                    value={specs.isSpecial ? fmt(specs.price) : '≈ ' + specs.seedsPerPacket + ' ' + specs.unit}>
                    {!!volume && <Text style={s.caption}>{volume}</Text>}
                </Field>,
                <Field label="Estimated cost" value={fmt(total)} end={width >= 328} />,
            ]} />
            {conflict && <View style={s.extra}>
                <Notice warning>The calendar shows sowing for {crop.cropName}. This list prices {specs.unit}. Confirm the planting method before ordering.</Notice>
            </View>}
        </>
    );
}

export default function SeedShoppingList({ crops, sowingIds, purchased, setPurchased, ...body }) {
    const [width, setWidth] = useState(0);
    const { groups, specialty, total, packets } = purchaseGroups(crops);
    const lines = groups.flatMap(([, rows]) => rows);
    const done = lines.filter(({ crop }) => purchased.has(crop.cropId)).length;
    const metrics = [
        ['Estimated purchase cost', fmt(total * 0.8) + '–' + fmt(total * 1.2)],
        ['Seed packets', packets],
    ];
    if (specialty.length === 1) {
        const { crop, specs, count } = specialty[0];
        metrics.push([crop.cropName + ' · ' + specs.unit, count]);
    } else if (specialty.length) {
        metrics.push(['Specialty purchases', specialty.length]);
    }
    return (
        <ReportBody {...body} view="seeds" onLayout={e => setWidth(e.nativeEvent.layout.width)}>
            {!groups.length ? <Notice>No seed or start purchases in this plan.</Notice> : (
                <>
                    <ReportLedger photo={photos.pinch} width={width} metrics={metrics}
                        progress={<Text style={s.value} accessibilityLiveRegion="polite">{done} of {lines.length} items purchased</Text>}>
                    <View style={[s.sheet, width < 720 && s.compact]}>
                        <Text style={s.heading}>Shopping list</Text>
                        {groups.map(([method, rows]) => (
                            <React.Fragment key={method}>
                                {rows.map(line => (
                                    <PurchaseRow key={line.crop.cropId} line={line} method={method} width={width}
                                        purchased={purchased} setPurchased={setPurchased}
                                        conflict={line.specs.isSpecial && sowingIds?.has(line.crop.cropId)} />
                                ))}
                                {rows.length > 1 && <View style={[s.rule, s.entry]}>
                                    <Text style={[s.caption, s.flex]}>{method} subtotal</Text>
                                    <Text style={s.value}>{fmt(sum(rows))}</Text>
                                </View>}
                            </React.Fragment>
                        ))}
                        <View style={[s.rule, s.entry]}>
                            <Text style={[s.body, s.flex]}>Before price variation</Text>
                            <Text style={s.value}>{fmt(total)}</Text>
                        </View>
                        <DisclosureRow title="How costs are estimated">
                            <Text style={s.body}>The range allows for 20% variation around estimated national prices. Packet counts exclude bulbs, sets and other starts. Seed quantities include an allowance for losses and germination.</Text>
                            <Text style={s.body}>Sow direct seeds in the ground. For indoor starts, use your planting dates or buy nursery transplants.</Text>
                        </DisclosureRow>
                    </View>
                    </ReportLedger>
                </>
            )}
        </ReportBody>
    );
}
