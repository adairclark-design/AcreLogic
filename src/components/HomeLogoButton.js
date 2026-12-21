import React from 'react';
import { Image, Text, TouchableOpacity } from 'react-native';
import { Colors } from '../theme';
import { e } from './ui/Entry';

export default function HomeLogoButton({ navigation, color = Colors.textPrimary, onPress }) {
    return <TouchableOpacity style={e.line} accessibilityRole="button" accessibilityLabel="AcreLogic home"
        onPress={onPress ?? (() => navigation.navigate('Hero'))}>
        <Image accessible={false} style={e.mark} source={require('../../assets/acrelogic-mark.png')} />
        <Text style={[e.wordmark,{ color }]}>AcreLogic</Text>
    </TouchableOpacity>;
}
