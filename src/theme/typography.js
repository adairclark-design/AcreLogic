// AcreLogic Design System — Typography
// Preserves legacy Typography keys and adds bundled Fraunces + Plus Jakarta Sans scale.
export const Typography = {
    // Weights
    regular: '400',
    medium: '500',
    semiBold: '600',
    bold: '700',

    // Sizes
    xs: 11,
    sm: 13,
    base: 15,
    md: 17,
    lg: 20,
    xl: 24,
    xxl: 32,
    hero: 42,
};

export const FontFamily = {
    display: 'Fraunces_600SemiBold',
    sansRegular: 'PlusJakartaSans_400Regular',
    sansMedium: 'PlusJakartaSans_500Medium',
    sansSemiBold: 'PlusJakartaSans_600SemiBold',
    sansBold: 'PlusJakartaSans_700Bold',
};

export const TypeScale = {
    hero: {
        fontFamily: FontFamily.display,
        fontSize: 48,
        lineHeight: 54,
        letterSpacing: -0.8,
    },
    pageTitle: {
        fontFamily: FontFamily.display,
        fontSize: 32,
        lineHeight: 38,
        letterSpacing: -0.4,
    },
    pageTitleMobile: {
        fontFamily: FontFamily.display,
        fontSize: 26,
        lineHeight: 32,
        letterSpacing: -0.3,
    },
    sectionHeading: {
        fontFamily: FontFamily.sansBold,
        fontSize: 19,
        lineHeight: 26,
        letterSpacing: -0.2,
    },
    cardTitle: {
        fontFamily: FontFamily.sansBold,
        fontSize: 16,
        lineHeight: 22,
        letterSpacing: -0.1,
    },
    body: {
        fontFamily: FontFamily.sansRegular,
        fontSize: 15,
        lineHeight: 22,
        letterSpacing: 0,
    },
    control: {
        fontFamily: FontFamily.sansSemiBold,
        fontSize: 14,
        lineHeight: 20,
        letterSpacing: 0.1,
    },
    tableValue: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 14,
        lineHeight: 20,
        fontVariant: ['tabular-nums'],
    },
    meta: {
        fontFamily: FontFamily.sansMedium,
        fontSize: 12,
        lineHeight: 17,
        letterSpacing: 0.1,
    },
    eyebrow: {
        fontFamily: FontFamily.sansBold,
        fontSize: 11,
        lineHeight: 14,
        letterSpacing: 1.4,
        textTransform: 'uppercase',
    },
};

// Roll these roles out by workflow while older consumers retain their type scale.
const face = (fontSize, lineHeight, fontFamily = FontFamily.sansRegular) => ({
    fontSize, lineHeight, fontFamily,
});
export const PlanType = {
    hero: face(40, 48, FontFamily.display),
    wordmark: face(24, 30, FontFamily.display),
    metric: { ...face(30, 36, FontFamily.display), letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    title: { ...face(21, 27, FontFamily.display), letterSpacing: -0.4 },
    section: face(16, 24, FontFamily.sansSemiBold),
    field: face(16, 24),
    body: face(14, 20),
    action: face(14, 20, FontFamily.sansSemiBold),
    value: { ...face(14, 20, FontFamily.sansSemiBold), fontVariant: ['tabular-nums'] },
    caption: face(12, 17, FontFamily.sansMedium),
};
