import React, { useState } from 'react';
import { View, Text } from 'react-native';
import { CropIdentity, DisclosureRow, Field, LedgerRow, MetricRow, Notice, ReportBody, s } from './ui/PlanLayout';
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


function PurchaseRow({ line, width, method, conflict }) {
    const { crop, specs, count, total } = line;
    const oz = seedVolumeOz(crop, specs);
    const volume = oz == null ? null : formatSeedVolume(oz, crop.cropId, crop.category);
    return (
        <>
            <LedgerRow width={width} cells={[
                <CropIdentity crop={crop} />,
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

export default function SeedShoppingList({ crops, sowingIds, ...body }) {
    const [width, setWidth] = useState(0);
    const { groups, specialty, total, packets } = purchaseGroups(crops);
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
                    <MetricRow items={metrics} compact={width < 720} />
                    <View style={[s.sheet, width < 720 && s.compact]}>
                        <Text style={s.heading}>Shopping list</Text>
                        {groups.map(([method, rows]) => (
                            <React.Fragment key={method}>
                                {rows.map(line => (
                                    <PurchaseRow key={line.crop.cropId} line={line} method={method} width={width}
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
                </>
            )}
        </ReportBody>
    );
}
