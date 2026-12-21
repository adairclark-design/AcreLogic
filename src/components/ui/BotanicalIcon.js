import React from 'react';
import Feather from '@expo/vector-icons/Feather';
import { Colors } from '../../theme';

export default function BotanicalIcon({
    name,
    size = 18,
    color = Colors.primaryGreen,
    style,
    accessibilityLabel,
}) {
    return (
        <Feather
            name={name}
            size={size}
            color={color}
            style={style}
            accessible={Boolean(accessibilityLabel)}
            accessibilityLabel={accessibilityLabel}
            accessibilityElementsHidden={!accessibilityLabel}
            importantForAccessibility={accessibilityLabel ? 'yes' : 'no'}
        />
    );
}
