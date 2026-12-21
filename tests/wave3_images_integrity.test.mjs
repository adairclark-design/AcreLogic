import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const cropsJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/crops.json'), 'utf8')).crops;
const cropImagesSrc = fs.readFileSync(path.join(ROOT, 'src/data/cropImages.js'), 'utf8');
const categoryImagesSrc = fs.readFileSync(path.join(ROOT, 'src/data/categoryImages.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/image_regeneration_manifest.json'), 'utf8'));

function hasValidImageMagic(buf) {
  if (buf.length < 12) return false;
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  // WebP (RIFF....WEBP)
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) return true;
  // GIF
  if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return true;
  return false;
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running Wave 3C — Crop Images Integrity tests...');

test('721/721 crops mapped uniquely in cropImages.js (0 missing, 0 duplicate keys)', () => {
  const re = /^\s*['"]([^'"]+)['"]\s*:\s*require\(/gm;
  const seen = new Set();
  const dups = [];
  let m;
  while ((m = re.exec(cropImagesSrc)) !== null) {
    if (seen.has(m[1])) dups.push(m[1]);
    seen.add(m[1]);
  }
  assert.deepEqual(dups, [], `Duplicate keys found: ${dups.join(', ')}`);
  const missing = cropsJson.map(c => c.id).filter(id => !seen.has(id));
  assert.deepEqual(missing, [], `Missing crop IDs: ${missing.join(', ')}`);
});

test('every require() in cropImages.js and categoryImages.js resolves to a real >2KB image with valid magic bytes', () => {
  const checkFile = (src, label) => {
    const re = /require\(['"](\.\.\/\.\.\/assets\/crops\/[^'"]+)['"]\)/g;
    let m;
    let count = 0;
    while ((m = re.exec(src)) !== null) {
      const fullPath = path.resolve(ROOT, 'src/data', m[1]);
      assert.ok(fs.existsSync(fullPath), `${label}: missing file ${m[1]}`);
      const stat = fs.statSync(fullPath);
      assert.ok(stat.size > 2048, `${label}: tiny file (${stat.size}B) ${m[1]}`);
      const head = fs.readFileSync(fullPath).subarray(0, 16);
      assert.ok(hasValidImageMagic(head), `${label}: invalid image magic bytes in ${m[1]}`);
      count += 1;
    }
    assert.ok(count > 0, `${label}: found 0 require() entries`);
  };
  checkFile(cropImagesSrc, 'cropImages.js');
  checkFile(categoryImagesSrc, 'categoryImages.js');
});

test('zero iCloud conflict "* 2.png" files remain in public/crops/', () => {
  const pubFiles = fs.readdirSync(path.join(ROOT, 'public/crops'));
  const conflicts = pubFiles.filter(f => f.includes(' 2.'));
  assert.deepEqual(conflicts, [], `Conflict files remain: ${conflicts.join(', ')}`);
});

test('Winter Cucurbits uses a distinct asset from Summer Cucurbits', () => {
  const summer = /'Summer Cucurbits':\s*require\(['"]([^'"]+)['"]\)/.exec(categoryImagesSrc)?.[1];
  const winter = /'Winter Cucurbits':\s*require\(['"]([^'"]+)['"]\)/.exec(categoryImagesSrc)?.[1];
  assert.ok(summer && winter, 'Both cucurbit category entries must exist');
  assert.notEqual(summer, winter, 'Winter Cucurbits must use a distinct image from Summer Cucurbits');
});

test('every image_regeneration_manifest.json entry exists in both assets/crops and public/crops with matching sizes', () => {
  assert.ok(manifest.entries.length >= 70, `Expected >= 70 regenerated entries, got ${manifest.entries.length}`);
  for (const e of manifest.entries) {
    const ap = path.join(ROOT, e.assetPath);
    const pp = path.join(ROOT, e.publicPath);
    assert.ok(fs.existsSync(ap), `Missing asset: ${e.assetPath}`);
    assert.ok(fs.existsSync(pp), `Missing public copy: ${e.publicPath}`);
    const as = fs.statSync(ap).size;
    const ps = fs.statSync(pp).size;
    assert.equal(as, ps, `Size mismatch for ${e.cropId}: assets=${as}, public=${ps}`);
    assert.equal(as, e.bytes, `Manifest byte count mismatch for ${e.cropId}`);
    assert.equal(e.width, 640);
    assert.equal(e.height, 640);
  }
});

// Glasshouse field photography is explicitly opt-in. All other IDs must keep
// their original, bounded catalog portrait, regardless of the file extension.
const { fieldPhotoKey } = await import('../src/utils/fieldPhotos.js');
const { matchesCrop } = await import('../src/utils/cropDisplay.js');
test('Glasshouse field references and studio portrait fallback cover every catalog crop', () => {
  const sources = fs.readFileSync(path.join(ROOT, 'src/components/ui/FieldPhoto.js'), 'utf8');
  const catalog = fs.readFileSync(path.join(ROOT, 'src/components/ui/CropPhoto.js'), 'utf8');
  const fieldKeys = new Set(cropsJson.map(c => fieldPhotoKey(c.id)).filter(Boolean));
  assert.deepEqual([...fieldKeys].sort(), ['beans','beet','carrot','lettuce','squash','tomato']);
  for (const key of fieldKeys) {
    assert.ok(sources.includes('glasshouse/' + key + '.webp'));
    const buf = fs.readFileSync(path.join(ROOT, 'assets/glasshouse', key + '.webp'));
    assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
  }
  for (const id of ['leek_giant_musselburgh', 'lavender_hidcote', 'echinacea_purpurea', 'shallots_ambition', 'unknown']) {
    assert.equal(fieldPhotoKey(id), null);
  }
  assert.match(catalog, /wide && styles.portrait/);
  assert.match(catalog, /source=\{source\} resizeMode="contain"/);
  for (const [id, term] of [['carrot_nantes', 'Carrot'], ['tomato_roma', 'Tomato']]) {
    assert.ok(matchesCrop(cropsJson.find(c => c.id === id), term));
    assert.equal(fieldPhotoKey(id), term.toLowerCase());
  }
});

console.log(`\nWave 3C PASSED: ${passed}/${passed} tests`);
