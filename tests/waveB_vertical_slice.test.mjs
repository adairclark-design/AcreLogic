/**
 * Wave B — Representative 6-Screen Vertical Slice Verification
 * Verifies lean Feather icon import, photographic well framing, Fraunces +
 * Plus Jakarta Sans adoption, reduced-motion handling, ResponsiveGrid usage,
 * RevenuePlanner blur-only currency & guardrail, and opaque Satellite HUDs.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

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

console.log('\nWave B — Representative Vertical Slice');

await test('BotanicalIcon self-hosts Feather.ttf from assets/fonts (no node_modules path for Cloudflare Pages)', () => {
    const src = read('src/components/ui/BotanicalIcon.js');
    assert.ok(src.includes("../../../assets/fonts/Feather.ttf"), 'Must load Feather.ttf from assets/fonts');
    assert.equal(src.includes("from '@expo/vector-icons'"), false);
    assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'fonts', 'Feather.ttf')), 'assets/fonts/Feather.ttf must exist');
    const app = read('App.js');
    assert.ok(app.includes("feather: require('./assets/fonts/Feather.ttf')"), 'App.js must preload self-hosted feather font');
});

await test('SharedCropCard uses shared framed photographic well and top-right check badge', async () => {
    const src = read('src/components/SharedCropCard.js');
    const photo = read('src/components/ui/CropPhoto.js');
    assert.ok(src.includes('<CropPhoto cropId={crop.id} wide'));
    assert.ok(photo.includes('backgroundColor: C.photoWell') && photo.includes('borderColor: C.borderDecorative'));
    assert.ok(photo.includes('resizeMode="contain"') && photo.includes('onError='));
    assert.equal((await import('../src/theme/planColors.js')).Colors.photoWell, '#FFFFFF');
    assert.ok(src.includes('selectedBadge'), 'Must render top-right check badge');
    assert.equal(src.includes('chosenOverlay'), false, 'Must remove heavy full-card selection veil');
    assert.ok(src.includes('useReducedMotion()'), 'Must respect reduced motion');
});

await test('Entry & onboarding screens adopt Fraunces/Plus Jakarta Sans and reduced motion', () => {
    const screens = [
        'src/screens/HeroScreen.js',
        'src/screens/RoleSelectScreen.js',
        'src/screens/MarketModeSelectScreen.js',
        'src/screens/ModeSelectScreen.js',
        'src/screens/LocationScreen.js',
    ];
    for (const rel of screens) {
        const src = read(rel);
        assert.ok(src.includes('FontFamily') || src.includes('TypeScale'), `${rel} must use bundled FontFamily/TypeScale`);
        assert.ok(src.includes('useReducedMotion()'), `${rel} must call useReducedMotion()`);
        assert.ok(src.includes('useSafeAreaInsets()'), `${rel} must use useSafeAreaInsets()`);
    }
    const loc = read('src/screens/LocationScreen.js');
    assert.equal(loc.includes('profilePulse'), false, 'LocationScreen must remove pulsing dot');
});

await test('VegetableGridScreen and RevenuePlannerScreen use ResponsiveGrid and bundled typography', () => {
    for (const rel of ['src/screens/VegetableGridScreen.js', 'src/screens/RevenuePlannerScreen.js']) {
        const src = read(rel);
        assert.ok(src.includes('<ResponsiveGrid'), `${rel} must use ResponsiveGrid`);
        assert.ok(src.includes('TypeScale') && src.includes('FontFamily'), `${rel} must use bundled typography`);
    }
});

await test('RevenuePlannerScreen formats currency on blur, flushes draft, and preserves creator guardrail', () => {
    const src = read('src/screens/RevenuePlannerScreen.js');
    assert.ok(src.includes('handleTargetFocus') && src.includes('handleTargetBlur'), 'Must format currency on blur only');
    assert.ok(src.includes('currencyPrefix'), 'Must render separate $ prefix outside TextInput');
    assert.ok(src.includes('flushDraftNow'), 'Must flush draft immediately on blur/step change/unmount');
    assert.ok(src.includes('const [showFineTune, setShowFineTune] = useState(false);'), 'Fine-tune accordion must default collapsed');
    assert.ok(src.includes('const [showOptionalTools, setShowOptionalTools] = useState(false);'), 'Optional tools accordion must default collapsed');
    assert.ok(src.includes('<StepProgressRail'), 'Must render StepProgressRail');
});

await test('FarmSatelliteScreen uses opaque HUD surfaces with zero backdropFilter', () => {
    const src = read('src/screens/FarmSatelliteScreen.js');
    assert.ok(src.includes('Colors.hudSurface'), 'Must use opaque Colors.hudSurface');
    assert.equal(src.includes('backdropFilter'), false, 'Must never add backdropFilter blur over WebGL map');
});

console.log(`\nWave B Summary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);
