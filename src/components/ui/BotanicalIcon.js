import React from 'react';
import createIconSet from '@expo/vector-icons/build/createIconSet';
import glyphMap from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Feather.json';
import { Colors } from '../../theme';

// Load Feather.ttf from assets/fonts (not node_modules/) so Cloudflare Pages serves it as font/ttf.
const FeatherIcon = createIconSet(
    glyphMap,
    'feather',
    require('../../../assets/fonts/Feather.ttf')
);

export default function BotanicalIcon({
    name,
    size = 18,
    color = Colors.primaryGreen,
    style,
    accessibilityLabel,
}) {
    return (
        <FeatherIcon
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
