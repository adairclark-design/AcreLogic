/**
 * LinearGradient web shim
 * Metro uses this file instead of expo-linear-gradient when building for web.
 * Implements the same API using a CSS linear-gradient div.
 */
import { Colors } from '../theme/colors';
import React from 'react';
import { View } from 'react-native';

export function LinearGradient({ colors = [], locations, start, end, style, children, ...props }) {
    // Convert colors array to CSS gradient direction + stops
    const angle = start && end
        ? Math.atan2(end.y - start.y, end.x - start.x) * (180 / Math.PI) + 90
        : 180;
    const stops = colors.map((color, idx) => {
        const safeColor = color === 'transparent' ? Colors.transparent : color;
        if (Array.isArray(locations) && typeof locations[idx] === 'number' && Number.isFinite(locations[idx])) {
            const pct = Math.max(0, Math.min(100, locations[idx] * 100));
            return `${safeColor} ${pct}%`;
        }
        return safeColor;
    });
    const gradient = `linear-gradient(${angle}deg, ${stops.join(', ')})`;

    return (
        <View
            style={[style, { backgroundImage: gradient }]}
            {...props}
        >
            {children}
        </View>
    );
}

export default LinearGradient;
