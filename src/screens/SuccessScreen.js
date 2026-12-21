import { photos, PhotoStrip } from '../components/ui/FieldPhoto';
import React, { useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, PlanType as TypeScale } from '../theme';
import { BETA_MODE, getActiveTier, TIER } from '../services/tierLimits';
import { ActionButton, BotanicalIcon } from '../components/ui';
import { EntryPage, Link, e } from '../components/ui/Entry';

export default function SuccessScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    // A return URL and a pending marker are never proof of payment.
    useEffect(() => {
        try {
            if (typeof localStorage !== 'undefined') localStorage.removeItem('acrelogic_pending_tier');
        } catch {}
    }, []);
    const betaAccess = BETA_MODE && getActiveTier() === TIER.PREMIUM;
    const continuePlanning = () => navigation.reset({ index: 0, routes: [{ name: 'RoleSelector' }] });
    return <EntryPage insets={insets} center maxWidth={480}>
        <View style={[e.sheet,s.card]}>
            <View style={e.symbol}><BotanicalIcon name={betaAccess ? 'check' : 'info'} color={Colors.primaryGreen} /></View>
            <Text accessibilityRole="header" style={s.title}>{betaAccess ? 'Beta access is active' : 'Payment unconfirmed'}</Text>
            <Text style={e.body}>{betaAccess
                ? 'Premium tools are free during beta, including unlimited acreage and crops. No subscription is required.'
                : 'We couldn’t verify a payment. Your access hasn’t changed. You can keep planning or review plan details.'}</Text>
            <ActionButton fullWidth style={s.action} label="Continue to quick start" variant="plan" icon="arrow-right" onPress={continuePlanning} />
            <PhotoStrip source={photos.beds} />
                <Link label="Review plans" onPress={() => navigation.replace('Pricing')} />
        </View>
    </EntryPage>;
}

const s = StyleSheet.create({
    card:{padding:24,gap:16},
    title:{...TypeScale.metric,color:Colors.textPrimary},
    action:{minHeight:48},
});
