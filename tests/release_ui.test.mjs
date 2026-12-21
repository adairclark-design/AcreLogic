import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { Colors } from '../src/theme/colors.js';
import { BETA_MODE, TIER, getActiveTier, LIMITS } from '../src/services/tierLimits.js';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const glyphs = require('@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Feather.json');
const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(resolve(root, file), 'utf8');
const files = ['App.js', ...['src/screens', 'src/components', 'src/navigation'].flatMap(dir =>
    readdirSync(join(root,dir), {recursive:true}).filter(name => name.endsWith('.js')).map(name => join(dir, name)))];
const literal = /#[\da-f]{3,8}\b|\b(?:rgb|hsl)a?\s*\(|\p{Extended_Pictographic}/iu;
const issues = [];
for (const file of files) {
    function check(node, value) {
        if (literal.test(value)) issues.push(file + ' line ' + node.loc.start.line + ' · raw color or emoji');
    }
    const ast = babel.parseSync(read(file), { configFile:false, babelrc:false, parserOpts:{ plugins:['jsx'] } });
    babel.traverse(ast, {
        StringLiteral({node}) { check(node, node.value); },
        TemplateElement({node}) { check(node, node.value.cooked || ''); },
        JSXText({node}) { check(node,node.value); },
        JSXOpeningElement({node}) {
            if (node.name.name !== 'BotanicalIcon') return;
            const icon = node.attributes.find(a => a.name?.name === 'name')?.value?.value;
            if (icon && !(icon in glyphs)) issues.push(file + ' · unknown Feather icon ' + icon);
        },
        MemberExpression({node}) {
            if (!['Colors','PlanColors','C'].includes(node.object.name) || node.computed) return;
            if (!Object.hasOwn(Colors,node.property.name)) issues.push(file + ' · missing token ' + node.property.name);
        },
    });
}
assert.deepEqual(issues, []);
assert.equal(BETA_MODE, true);
assert.equal(getActiveTier(), TIER.PREMIUM);
assert.equal(LIMITS[getActiveTier()].maxAcrePlot, Infinity);
assert.equal(LIMITS[getActiveTier()].maxCropsSelected, Infinity);
for (const screen of ['Pricing','Success']) {
    const source = read('src/screens/' + screen + 'Screen.js');
    assert.doesNotMatch(source, /buy\.stripe\.com|setActiveTier\(|localStorage\.setItem\(|Linking\.openURL\(/);
}
assert.match(read('src/screens/PricingScreen.js'), /LIMITS\[plan\.key\]\[key\]/);

// Verify every named import from ../services/persistence in src/screens/*.js exists.
const persistenceExports = new Set();
const persistenceAst = babel.parseSync(read('src/services/persistence.js'), { configFile: false, babelrc: false });
babel.traverse(persistenceAst, {
    ExportNamedDeclaration({ node }) {
        if (node.declaration?.id?.name) persistenceExports.add(node.declaration.id.name);
        if (node.declaration?.declarations) {
            for (const decl of node.declaration.declarations) {
                if (decl.id?.name) persistenceExports.add(decl.id.name);
            }
        }
        for (const spec of node.specifiers || []) {
            if (spec.exported?.name) persistenceExports.add(spec.exported.name);
        }
    },
});
const missingPersistenceImports = [];
for (const file of files.filter(f => f.startsWith('src/screens/'))) {
    const ast = babel.parseSync(read(file), { configFile: false, babelrc: false, parserOpts: { plugins: ['jsx'] } });
    babel.traverse(ast, {
        ImportDeclaration({ node }) {
            if (node.source.value !== '../services/persistence') return;
            for (const spec of node.specifiers) {
                if (spec.type === 'ImportSpecifier' && !persistenceExports.has(spec.imported.name)) {
                    missingPersistenceImports.push(`${file} · missing persistence export ${spec.imported.name}`);
                }
            }
        },
    });
}
assert.deepEqual(missingPersistenceImports, []);

console.log('UI audit passed for ' + files.length + ' files and beta access');

