// AcreLogic Design System — Color Palette & WCAG Contrast Pairs
// Preserves all legacy keys for unmigrated screens while adding WCAG AA semantic tokens.
export const Colors = {
    // ── Legacy brand & screen keys (preserved unchanged for backward compatibility) ──
    primaryGreen: '#2D4F1E',
    warmTan: '#D2B48C',
    softLavender: '#B57EDC',
    burntOrange: '#CC5500',
    backgroundGrey: '#E5E4E2',
    cream: '#F5F5DC',
    white: '#FFFFFF',
    darkText: '#1A1A1A',
    mutedText: '#6B6B6B',
    cardBg: '#FAF6F0',
    overlayDark: 'rgba(20, 35, 10, 0.62)',
    overlayLight: 'rgba(210, 180, 140, 0.18)',

    // ── Semantic surfaces ──
    canvas: '#F6F3EB',
    surface: '#FDFBF7',
    inset: '#EFEAE0',
    deepForest: '#1A2E0F',
    hudSurface: '#182A11',

    // ── Semantic ink ──
    textPrimary: '#1C2418',
    textSecondary: '#5A6454',
    textMuted: '#5A6454',
    textInverse: '#FFFFFF',
    textInverseMuted: 'rgba(245,245,220,0.82)',

    // ── Accents & interactive states ──
    accentText: '#994000',
    accentBg: '#994000',
    accentSoft: '#FDF2EC',
    selectedBg: '#EAF3E6',
    selectedBorder: '#2D4F1E',
    disabledBg: '#E6E2D8',
    disabledText: '#5A6454',

    // ── Status tokens ──
    successText: '#235327',
    successBg: '#E8F3E8',
    warningText: '#8A4B00',
    warningBg: '#FDF3E3',
    dangerText: '#9E1F1F',
    dangerBg: '#FCEBEB',

    // ── Borders & focus ──
    borderDecorative: 'rgba(45,79,30,0.12)',
    borderControl: '#7E8778',
    focusRing: '#2D4F1E',
};

export const APPROVED_CONTRAST_PAIRS = [
    { name: 'textPrimary on canvas', fg: Colors.textPrimary, bg: Colors.canvas, minRatio: 4.5 },
    { name: 'textPrimary on surface', fg: Colors.textPrimary, bg: Colors.surface, minRatio: 4.5 },
    { name: 'textPrimary on inset', fg: Colors.textPrimary, bg: Colors.inset, minRatio: 4.5 },
    { name: 'textPrimary on selectedBg', fg: Colors.textPrimary, bg: Colors.selectedBg, minRatio: 4.5 },
    { name: 'textSecondary on canvas', fg: Colors.textSecondary, bg: Colors.canvas, minRatio: 4.5 },
    { name: 'textSecondary on surface', fg: Colors.textSecondary, bg: Colors.surface, minRatio: 4.5 },
    { name: 'textSecondary on inset', fg: Colors.textSecondary, bg: Colors.inset, minRatio: 4.5 },
    { name: 'textSecondary on selectedBg', fg: Colors.textSecondary, bg: Colors.selectedBg, minRatio: 4.5 },
    { name: 'primaryGreen on canvas', fg: Colors.primaryGreen, bg: Colors.canvas, minRatio: 4.5 },
    { name: 'primaryGreen on surface', fg: Colors.primaryGreen, bg: Colors.surface, minRatio: 4.5 },
    { name: 'primaryGreen on inset', fg: Colors.primaryGreen, bg: Colors.inset, minRatio: 4.5 },
    { name: 'primaryGreen on selectedBg', fg: Colors.primaryGreen, bg: Colors.selectedBg, minRatio: 4.5 },
    { name: 'accentText on canvas', fg: Colors.accentText, bg: Colors.canvas, minRatio: 4.5 },
    { name: 'accentText on surface', fg: Colors.accentText, bg: Colors.surface, minRatio: 4.5 },
    { name: 'accentText on inset', fg: Colors.accentText, bg: Colors.inset, minRatio: 4.5 },
    { name: 'accentText on accentSoft', fg: Colors.accentText, bg: Colors.accentSoft, minRatio: 4.5 },
    { name: 'textInverse on accentBg', fg: Colors.textInverse, bg: Colors.accentBg, minRatio: 4.5 },
    { name: 'textInverse on primaryGreen', fg: Colors.textInverse, bg: Colors.primaryGreen, minRatio: 4.5 },
    { name: 'textInverse on deepForest', fg: Colors.textInverse, bg: Colors.deepForest, minRatio: 4.5 },
    { name: 'cream on primaryGreen', fg: Colors.cream, bg: Colors.primaryGreen, minRatio: 4.5 },
    { name: 'cream on deepForest', fg: Colors.cream, bg: Colors.deepForest, minRatio: 4.5 },
    { name: 'cream on hudSurface', fg: Colors.cream, bg: Colors.hudSurface, minRatio: 4.5 },
    { name: 'successText on successBg', fg: Colors.successText, bg: Colors.successBg, minRatio: 4.5 },
    { name: 'warningText on warningBg', fg: Colors.warningText, bg: Colors.warningBg, minRatio: 4.5 },
    { name: 'dangerText on dangerBg', fg: Colors.dangerText, bg: Colors.dangerBg, minRatio: 4.5 },
    { name: 'disabledText on disabledBg', fg: Colors.disabledText, bg: Colors.disabledBg, minRatio: 4.5 },
    { name: 'borderControl on surface', fg: Colors.borderControl, bg: Colors.surface, minRatio: 3.0 },
    { name: 'borderControl on canvas', fg: Colors.borderControl, bg: Colors.canvas, minRatio: 3.0 },
];
