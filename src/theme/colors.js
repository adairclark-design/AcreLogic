// One palette for the app and legacy component props.
import { Colors as palette, APPROVED_CONTRAST_PAIRS as pairs } from './planColors.js';

export const Colors = Object.freeze({
    ...palette,
    white: palette.surface,
    cream: palette.textInverse,
    cardBg: palette.surface,
    backgroundGrey: palette.inset,
    darkText: palette.textPrimary,
    mutedText: palette.textMuted,
    selectedBorder: palette.primaryGreen,
    focusRing: palette.focus,
    burntOrange: palette.accentBg,
    warmTan: palette.sun,
    softLavender: palette.buy,
    textInverseMuted: palette.textInverse,
    overlayDark: palette.scrim,
    overlayLight: palette.selectedBg,
});

const aliases = [
    ['cream', 'primaryGreen'], ['textPrimary', 'deepForest'], ['textPrimary', 'hudSurface'],
    ['darkText', 'cardBg'], ['mutedText', 'backgroundGrey'], ['mutedText', 'surface'],
    ['warmTan', 'deepForest'], ['softLavender', 'white'], ['white', 'burntOrange'],
    ['textInverseMuted', 'primaryGreen'], ['textSecondary', 'deepForest'],
    ['focusRing', 'cardBg', 3], ['selectedBorder', 'backgroundGrey', 3],
];
export const APPROVED_CONTRAST_PAIRS = Object.freeze([
    ...pairs,
    ...aliases.map(([fg, bg, minRatio = 4.5]) => ({
        name: fg + ' on ' + bg, fg: Colors[fg], bg: Colors[bg], minRatio,
    })),
]);
