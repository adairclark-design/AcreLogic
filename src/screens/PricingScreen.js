import { photos, PhotoStrip } from '../components/ui/FieldPhoto';
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, PlanType as TypeScale } from '../theme';
import { BETA_MODE, LIMITS, TIER } from '../services/tierLimits';
import { BotanicalIcon, ActionButton } from '../components/ui';
import { EntryPage, e } from '../components/ui/Entry';
import { Choice, m } from '../components/ui/Market';

const SEASON_PASS_PRICE = 49.99;
const PREMIUM_MONTHLY = 9.99;
const plans = [
    { key:TIER.FREE, name:'Free', price:0, audience:'Small gardens' },
    { key:TIER.BASIC, name:'Basic', price:3.99, audience:'Larger gardens' },
    { key:TIER.PREMIUM, name:'Premium', price:PREMIUM_MONTHLY, audience:'Market farms' },
];
const features = [
    ['Family members', 'maxFamilyMembers'],
    ['Crops per plan', 'maxCropsSelected'],
    ['Garden area', 'maxAcrePlot'],
    ['Planting quantities', 'included'],
    ['Soil volume calculator', 'included'],
    ['PDF and print exports', 'exportEnabled'],
    ['Succession scheduling', 'successionPlanningEnabled'],
    ['AI bed layout', 'aiLayoutEnabled'],
    ['Satellite mapping', 'satelliteMappingEnabled'],
    ['Revenue and yield tracking', 'revenueTrackingEnabled'],
    ['Full Farm Designer', 'designer'],
];

function Allowance({ plan, feature }) {
    const [label, key] = feature;
    const value = key === 'included' ? true : key === 'designer' ? plan.key === TIER.PREMIUM : LIMITS[plan.key][key];
    const copy = value === Infinity ? 'Unlimited' : key === 'maxAcrePlot' ? value + ' acre'
        : typeof value === 'boolean' ? (value ? 'Included' : 'Unavailable') : 'Up to ' + value;
    return <View accessible accessibilityLabel={plan.name + ', ' + label + ', ' + copy} style={s.allowance}>
        {typeof value === 'boolean'
            ? <BotanicalIcon name={value ? 'check' : 'minus'} color={value ? Colors.successText : Colors.textMuted} />
            : <Text style={s.value}>{copy}</Text>}
    </View>;
}

function Price({ plan, season }) {
    const annual = season && plan.key === TIER.PREMIUM;
    return <View style={s.price}>
        <Text style={s.name} accessibilityRole="header">{plan.name}</Text>
        <Text style={e.caption}>{plan.audience}</Text>
        <Text style={s.amount}>${annual ? SEASON_PASS_PRICE : plan.price}</Text>
        <Text style={e.caption}>{annual ? '12 months, one payment' : !plan.price ? 'Always free'
            : season ? 'Monthly only' : 'Per month'}</Text>
    </View>;
}

export default function PricingScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    const wide = useWindowDimensions().width - insets.left - insets.right >= 800;
    const [season, setSeason] = useState(false);
    useFocusEffect(useCallback(() => {
        try {
            const pending = typeof localStorage !== 'undefined' && localStorage.getItem('acrelogic_pending_tier');
            if (pending === TIER.BASIC || pending === TIER.PREMIUM) navigation.replace('Success');
        } catch {}
    }, [navigation]));

    const leave = () => navigation.canGoBack() ? navigation.goBack() : navigation.replace('RoleSelector');
    return <EntryPage navigation={navigation} back={leave} insets={insets} maxWidth={960}>
        <View style={e.stack}>
            <PhotoStrip source={photos.farm} />
                <View style={wide ? e.row : e.copy}>
                <View style={[e.copy, wide && e.flex]}>
                    <Text style={s.heading} accessibilityRole="header">Compare plans</Text>
                    <Text style={e.body}>{BETA_MODE
                        ? 'Premium is free during beta. Checkout is disabled. Prices below are a preview.'
                        : 'Checkout is unavailable. You can still compare the plans.'}</Text>
                </View>
                <View style={m.wrap}>
                    <Choice label="Monthly" selected={!season} onPress={() => setSeason(false)} />
                    <Choice label="Season pass" selected={season} onPress={() => setSeason(true)} />
                </View>
            </View>
            {season && <Text accessibilityLiveRegion="polite" style={s.notice}>
                The Premium season pass saves ${(PREMIUM_MONTHLY * 12 - SEASON_PASS_PRICE).toFixed(2)} over 12 monthly payments. It works out to ${(SEASON_PASS_PRICE / 12).toFixed(2)} a month and does not renew automatically.
            </Text>}
            {wide ? <View style={s.paper}>
                <View style={s.head}>
                    <View style={s.first}><Text style={e.label}>Plan allowances</Text></View>
                    {plans.map(plan => <View key={plan.key} style={e.flex}><Price plan={plan} season={season} /></View>)}
                </View>
                {features.map(feature => <View key={feature[1]} style={s.line}>
                    <View style={s.first}><Text style={e.body}>{feature[0]}</Text></View>
                    {plans.map(plan => <Allowance key={plan.key} plan={plan} feature={feature} />)}
                </View>)}
            </View> : plans.map(plan => <View key={plan.key} style={s.paper}>
                <Price plan={plan} season={season} />
                {features.map(feature => <View key={feature[1]} style={s.line}>
                    <Text style={[e.body,s.mobileLabel]}>{feature[0]}</Text>
                    <Allowance feature={feature} plan={plan} />
                </View>)}
            </View>)}
            <View style={wide ? e.row : e.stack}>
                <View style={[m.wrap,wide && e.flex]}>
                    <View style={e.line}><BotanicalIcon name="check" color={Colors.successText} /><Text style={e.caption}>Included</Text></View>
                    <View style={e.line}><BotanicalIcon name="minus" color={Colors.textMuted} /><Text style={e.caption}>Unavailable</Text></View>
                </View>
                <ActionButton label="Return to planning" variant="plan" icon="arrow-right" onPress={leave} />
            </View>
        </View>
    </EntryPage>;
}

const s = StyleSheet.create({
    heading:{...TypeScale.metric,color:Colors.textPrimary},
    paper:{backgroundColor:Colors.surface,borderRadius:12,overflow:'hidden',borderWidth:1,borderColor:Colors.borderDecorative},
    notice:{...TypeScale.body,color:Colors.successText,backgroundColor:Colors.successBg,padding:12,borderRadius:8},
    head:{flexDirection:'row',alignItems:'center',backgroundColor:Colors.inset},
    first:{flex:1.45,paddingHorizontal:16},
    price:{gap:4,padding:16,alignItems:'center',backgroundColor:Colors.inset},
    name:{...TypeScale.section,color:Colors.textPrimary},
    amount:{...TypeScale.metric,color:Colors.primaryGreen,marginTop:4},
    line:{flexDirection:'row',alignItems:'center',borderTopWidth:1,borderColor:Colors.borderDecorative,minHeight:38,paddingVertical:7},
    mobileLabel:{flex:1.4,paddingLeft:12},
    allowance:{alignItems:'center',flex:1,paddingHorizontal:4},
    value:{...TypeScale.value,color:Colors.textPrimary,textAlign:'center'},
});
