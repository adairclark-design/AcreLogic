/**
 * Wave A — Design Foundation Verification
 * Validates WCAG 2.1 contrast pairs, bundled local fonts, SafeAreaProvider,
 * backward-compatible theme exports, reduced-motion safety, 8 UI primitives,
 * AppNavigator transitions, GlobalNavBar hierarchy, and PWA baseline injection.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPROVED_CONTRAST_PAIRS as planPairs } from '../src/theme/planColors.js';
import { Colors, APPROVED_CONTRAST_PAIRS } from '../src/theme/colors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function srgbToLinear(c) {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex) {
    const clean = hex.replace('#', '');
    assert.equal(clean.length, 6, `Expected 6-digit hex color, got ${hex}`);
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

function contrastRatio(fg, bg) {
    const l1 = relativeLuminance(fg);
    const l2 = relativeLuminance(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

let passed = 0;
let failed = 0;

async function test(name, fn) {
    try {
        await fn();
        passed++;
        console.log(`  PASS  ${name}`);
    } catch (err) {
        failed++;
        console.error(`  FAIL  ${name}\n        ${err.message}`);
    }
}

console.log('\nWave A — Design Foundation');

await test('WCAG 2.1 contrast: every APPROVED_CONTRAST_PAIRS entry meets its minRatio', () => {
    assert.ok(APPROVED_CONTRAST_PAIRS.length >= 20, 'Expected comprehensive contrast pair list');
    assert.ok(planPairs.filter(p => p.minRatio === 4.5).length >= 119);
    assert.ok(planPairs.filter(p => p.minRatio === 3).length >= 29);
    for (const pair of [...APPROVED_CONTRAST_PAIRS, ...planPairs]) {
        const ratio = contrastRatio(pair.fg, pair.bg);
        assert.ok(
            ratio >= pair.minRatio,
            `${pair.name} (${pair.fg} on ${pair.bg}) contrast ${ratio.toFixed(2)}:1 < ${pair.minRatio}:1`
        );
    }
    // Approved 2026 values, independent of the token definitions.
    const snapshot = {
        primaryGreen:'#00654F', warmTan:'#F2B448', burntOrange:'#944312',
        backgroundGrey:'#EDF1EE', cardBg:'#FFFFFF', darkText:'#152C26', mutedText:'#50635D',
        cream:'#FFFFFF', canvas:'#F5F7F5', focusRing:'#245AC4', softLavender:'#674697',
    };
    for (const [name, expected] of Object.entries(snapshot)) assert.equal(Colors[name], expected, name);
    for (const pair of APPROVED_CONTRAST_PAIRS) {
        assert.match(pair.fg, /^#[0-9a-f]{6}$/i);
        assert.match(pair.bg, /^#[0-9a-f]{6}$/i);
    }
});

await test('All 5 local static TTF font files exist, >10KB, and have valid SFNT magic bytes', () => {
    const fonts = [
        'Fraunces_600SemiBold.ttf',
        'PlusJakartaSans_400Regular.ttf',
        'PlusJakartaSans_500Medium.ttf',
        'PlusJakartaSans_600SemiBold.ttf',
        'PlusJakartaSans_700Bold.ttf',
    ];
    for (const file of fonts) {
        const full = path.join(ROOT, 'assets', 'fonts', file);
        assert.ok(fs.existsSync(full), `Missing bundled font: ${file}`);
        const buf = fs.readFileSync(full);
        assert.ok(buf.length > 10240, `Font file too small (${buf.length} bytes): ${file}`);
        const magic = buf.subarray(0, 4).toString('hex');
        assert.ok(
            magic === '00010000' || magic === '4f54544f',
            `Invalid font magic bytes ${magic} for ${file}`
        );
    }
});

await test('package.json declares expo-font and @expo/vector-icons explicitly', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.ok(pkg.dependencies['expo-font'], 'Missing explicit expo-font dependency');
    assert.ok(pkg.dependencies['@expo/vector-icons'], 'Missing explicit @expo/vector-icons dependency');
});

await test('src/theme/index.js retains legacy exports and re-exports semantic modules', () => {
    const idx = read('src/theme/index.js');
    for (const sym of [
        'Colors', 'APPROVED_CONTRAST_PAIRS',
        'Typography', 'FontFamily', 'TypeScale',
        'Spacing', 'Radius', 'Layout',
        'Shadows', 'Elevation',
        'DURATION', 'EASING', 'NATIVE_DRIVER', 'useReducedMotion', 'animateTiming',
    ]) {
        assert.ok(idx.includes(sym), `src/theme/index.js missing export ${sym}`);
    }
    const typo = read('src/theme/typography.js');
    for (const k of ['regular', 'medium', 'semiBold', 'bold', 'xs', 'sm', 'base', 'md', 'lg', 'xl', 'xxl', 'hero']) {
        assert.ok(new RegExp(`\\b${k}:`).test(typo), `Typography missing legacy key ${k}`);
    }
    assert.ok(typo.includes("fontVariant: ['tabular-nums']"), 'tableValue must enable tabular-nums');
});

await test('src/theme/motion.js honors reduced motion, gates native driver, and bans LayoutAnimation', () => {
    const motion = read('src/theme/motion.js');
    const motionCode = motion.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.ok(motion.includes('AccessibilityInfo.isReduceMotionEnabled'), 'Must query AccessibilityInfo.isReduceMotionEnabled');
    assert.ok(motion.includes("addEventListener?.('reduceMotionChanged'"), 'Must subscribe to reduceMotionChanged');
    assert.ok(motion.includes("Platform.OS !== 'web'"), 'Must gate useNativeDriver by Platform.OS !== web');
    assert.equal(motionCode.includes('LayoutAnimation'), false, 'LayoutAnimation is banned');
});

await test('App.js mounts SafeAreaProvider and loads all 5 fonts non-blockingly', () => {
    const app = read('App.js');
    assert.ok(app.includes('<SafeAreaProvider>'), 'App.js must mount SafeAreaProvider');
    assert.ok(app.includes('useFonts('), 'App.js must call useFonts');
    for (const fontName of [
        'Fraunces_600SemiBold',
        'PlusJakartaSans_400Regular',
        'PlusJakartaSans_500Medium',
        'PlusJakartaSans_600SemiBold',
        'PlusJakartaSans_700Bold',
    ]) {
        assert.ok(app.includes(fontName), `App.js must load ${fontName}`);
    }
    // Must not return null/spinner blocking initial render while fonts load
    assert.equal(/if\s*\(\s*!fontsLoaded\s*\)\s*return/.test(app), false, 'App.js must not block rendering on font load');
});

await test('All 8 shared UI primitives exist and follow measurement/animation rules', () => {
    const barrel = read('src/components/ui/index.js');
    const names = [
        'BotanicalIcon',
        'ScreenContainer',
        'ScreenHeader',
        'ActionButton',
        'SurfaceCard',
        'ResponsiveGrid',
        'StepProgressRail',
        'ConfirmationModal',
    ];
    for (const name of names) {
        const src = read(`src/components/ui/${name}.js`);
        assert.ok(src.length > 100, `Primitive ${name} appears empty`);
        assert.ok(barrel.includes(name), `ui/index.js missing export ${name}`);
        assert.equal(src.includes('LayoutAnimation'), false, `${name} must not use LayoutAnimation`);
    }

    const grid = read('src/components/ui/ResponsiveGrid.js');
    assert.ok(grid.includes('onLayout'), 'ResponsiveGrid must measure actual container width via onLayout');
    assert.equal(grid.includes('Dimensions.get'), false, 'ResponsiveGrid must never use raw Dimensions.get');

    const rail = read('src/components/ui/StepProgressRail.js');
    const railCode = rail.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.ok(railCode.includes('translateX'), 'StepProgressRail must animate left-anchored translateX');
    assert.equal(railCode.includes('scaleX'), false, 'StepProgressRail must not use center-growing scaleX');
    assert.ok(railCode.includes('accessibilityRole="progressbar"'));

    const modal = read('src/components/ui/ConfirmationModal.js');
    assert.ok(modal.includes("event.key === 'Escape'"), 'ConfirmationModal must support Escape key on web');
    assert.ok(modal.includes('onRequestClose={onCancel}'));
});

await test('GlobalNavBar hierarchy, GardenHealth alias, safe-area insets, and compact overflow menu', () => {
    const nav = read('src/components/GlobalNavBar.js');
    assert.ok(nav.includes("GardenHealth: 'VegetableGrid'"), 'Must alias GardenHealth under Crops');
    assert.ok(nav.includes("navigateTo('Dashboard')"), 'Must provide Overview Dashboard shortcut');
    assert.ok(nav.includes('useSafeAreaInsets'), 'Must use useSafeAreaInsets');
    assert.ok(nav.includes('more-horizontal'), 'Must provide compact overflow menu trigger');
    assert.ok(nav.includes("route: 'RevenuePlanner'"));
    assert.ok(nav.includes('planId: planId ?? null'));
    assert.ok(nav.includes('farmProfile: farmProfile ?? null'));
});

await test('AppNavigator uses useReducedMotion and configured transitionSpec', () => {
    const nav = read('src/navigation/AppNavigator.js');
    assert.ok(nav.includes('useReducedMotion()'), 'AppNavigator must call useReducedMotion()');
    assert.ok(nav.includes('animationEnabled: !reducedMotion'));
    assert.ok(nav.includes('transitionSpec:'));
    assert.ok(nav.includes('DURATION.screen'));
});

await test('scripts/pwa-inject.js injects focus-visible and reduced-motion baseline', () => {
    const pwa = read('scripts/pwa-inject.js');
    assert.ok(pwa.includes('AcreLogic Web Baseline'));
    assert.ok(pwa.includes(':focus-visible'));
    assert.ok(pwa.includes('prefers-reduced-motion: reduce'));
    assert.ok(pwa.includes('background-color: ${Colors.canvas}'));
    assert.ok(pwa.includes('outline: 2px solid ${Colors.focus}'));
    const manifest = JSON.parse(read('pwa/manifest.json'));
    assert.equal(manifest.theme_color, '#F5F7F5');
    assert.equal(manifest.background_color, '#F5F7F5');
    for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(ROOT, 'pwa', icon.src)));
});

console.log(`\nWave A Summary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
