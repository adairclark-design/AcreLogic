import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as turf from '@turf/turf';
import {
  packBeds,
  packBedsInPolygon,
  isPolygonContainedInBoundary,
  computeNetTillableSqFt,
  prepareBufferedObstacles,
} from '../src/utils/geometryPacker.js';
import { createGpsTracker } from '../src/utils/gpsFilter.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const satSrc = fs.readFileSync(path.join(ROOT, 'src/screens/FarmSatelliteScreen.js'), 'utf8');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running Wave 3B — Satellite Geometry, Obstacles & GPS Filter tests...');

const FT_LAT = 1 / 364000;
const REF_LAT = 45.0;
const FT_LON = 1 / (364000 * Math.cos((REF_LAT * Math.PI) / 180));
const baseLon = -122.7;
const baseLat = 45.0;
const pt = (xFt, yFt) => [baseLon + xFt * FT_LON, baseLat + yFt * FT_LAT];

// 1. Concave U-shaped polygon rejects candidate whose 4 corners are inside!
test('area-difference containment rejects bed crossing concave U-cutout even with all 4 corners inside', () => {
  // U-shape: outer 200x100 ft, notch cut out from x=60..140, y=20..100
  const uShape = turf.polygon([[
    pt(0, 0), pt(200, 0), pt(200, 100), pt(140, 100),
    pt(140, 20), pt(60, 20), pt(60, 100), pt(0, 100),
    pt(0, 0),
  ]]);

  // Bed spanning across the U cutout: corners at (40,60), (160,60), (160,70), (40,70)
  // All 4 corners ARE inside the two arms of the U!
  const bridgingBed = turf.polygon([[
    pt(40, 60), pt(160, 60), pt(160, 70), pt(40, 70), pt(40, 60),
  ]]);

  assert.equal(isPolygonContainedInBoundary(bridgingBed, uShape), false, 'Must reject bed bridging concave notch');

  // Bed safely inside left arm
  const validBed = turf.polygon([[
    pt(10, 10), pt(14, 10), pt(14, 90), pt(10, 90), pt(10, 10),
  ]]);
  assert.equal(isPolygonContainedInBoundary(validBed, uShape), true, 'Must accept bed fully inside left arm');
});

// 2. Interior hole rejects bed covering the hole
test('area-difference containment rejects bed covering interior polygon hole', () => {
  const withHole = turf.polygon([
    [pt(0, 0), pt(200, 0), pt(200, 200), pt(0, 200), pt(0, 0)],
    [pt(80, 80), pt(120, 80), pt(120, 120), pt(80, 120), pt(80, 80)],
  ]);

  const coveringHole = turf.polygon([[
    pt(60, 60), pt(140, 60), pt(140, 140), pt(60, 140), pt(60, 60),
  ]]);

  assert.equal(isPolygonContainedInBoundary(coveringHole, withHole), false, 'Must reject bed covering interior hole');
});

// 3. packBeds honors obstacles + bufferFt and computes net tillable sq ft
test('packBeds excludes buffered obstacles and computeNetTillableSqFt matches expected area', () => {
  const field = turf.polygon([[
    pt(0, 0), pt(200, 0), pt(200, 120), pt(0, 120), pt(0, 0),
  ]]);
  const pond = {
    id: 'obs_1',
    type: 'Pond',
    bufferFt: 5,
    geometry: {
      type: 'Polygon',
      coordinates: [[pt(80, 40), pt(120, 40), pt(120, 80), pt(80, 80), pt(80, 40)]],
    },
  };

  const grossSqFt = Math.round(turf.area(field) * 10.7639104167);
  const netSqFt = computeNetTillableSqFt(field, [pond]);
  assert.ok(netSqFt < grossSqFt - 2000, `Net (${netSqFt}) should be significantly less than gross (${grossSqFt})`);
  assert.ok(netSqFt > 19000, `Net (${netSqFt}) should be near ~21,500 sq ft`);

  const result = packBedsInPolygon(field, {
    bedLengthFt: 50,
    bedWidthFt: 3,
    pathWidthFt: 2,
    preferredOrientation: 'Auto',
    obstacles: [pond],
    maxComputeMs: 1000,
  });

  assert.ok(result.count > 0, 'Should pack beds around obstacle');
  const bufObs = prepareBufferedObstacles([pond])[0].feature;
  for (const bed of result.beds) {
    const inter = turf.intersect(turf.featureCollection([bed, bufObs]));
    const overlapArea = inter ? turf.area(inter) : 0;
    assert.ok(overlapArea <= 1e-4, `Packed bed intersects buffered obstacle by ${overlapArea} sq m`);
  }
});

// 4. NS miss increment fix + bounded maximize
test('NS packer does not skip 105ft on misses on irregular fields and supports maximize', () => {
  // Narrow L-shaped field extending north with empty SW corner (triggers NS miss!)
  const lField = turf.polygon([[
    pt(50, 0), pt(120, 0), pt(120, 180), pt(0, 180), pt(0, 110), pt(50, 110), pt(50, 0),
  ]]);

  const ns = packBeds(lField, {
    bedLengthFt: 60,
    bedWidthFt: 3,
    pathWidthFt: 2,
    preferredOrientation: 'NS',
    maxComputeMs: 1000,
  });
  const nsMax = packBeds(lField, {
    bedLengthFt: 60,
    bedWidthFt: 3,
    pathWidthFt: 2,
    preferredOrientation: 'NS',
    maximize: true,
    maxComputeMs: 1000,
  });

  // West arm (x=0..50, y=110..180) sits ABOVE an empty region (y=0..110).
  // Old buggy NS loop skipped 105ft and missed the west arm!
  assert.ok(ns.count >= 25, `Expected NS packer to fill both arms (>=25 beds), got ${ns.count}`);
  assert.ok(nsMax.count >= ns.count, 'maximize: true must never perform worse than default');
});

// 5. GPS tracker accuracy, staleness, drift suppression, pause/resume, corner pin, disclosure
test('gpsFilter enforces accuracy/staleness gates, drift suppression, pause/resume, corner pins, and disclosure', () => {
  const tracker = createGpsTracker({ warnAccuracyM: 8, rejectAccuracyM: 15, maxFixAgeMs: 5000 });
  const now = 1_700_000_000_000;

  // Poor accuracy rejected
  assert.equal(tracker.ingestFix({ lat: 45.0, lon: -122.7, accuracy: 22, timestamp: now }, now).status, 'rejected_accuracy');
  // Stale fix rejected
  assert.equal(tracker.ingestFix({ lat: 45.0, lon: -122.7, accuracy: 5, timestamp: now - 8000 }, now).status, 'rejected_stale');
  // First valid fix accepted
  assert.equal(tracker.ingestFix({ lat: 45.0, lon: -122.7, accuracy: 4, timestamp: now }, now).status, 'accepted_first');
  // Stationary drift suppressed
  for (let i = 1; i <= 6; i++) {
    const r = tracker.ingestFix({ lat: 45.0 + i * 0.000002, lon: -122.7, accuracy: 4, timestamp: now + i * 1000 }, now + i * 1000);
    assert.equal(r.status, 'suppressed_drift');
  }
  // Paused fixes do not append
  tracker.pause();
  assert.equal(tracker.ingestFix({ lat: 45.001, lon: -122.7, accuracy: 4, timestamp: now + 10000 }, now + 10000).status, 'paused');
  tracker.resume();

  // Valid corner pins far enough apart
  const pin1 = tracker.dropCornerPin([
    { lat: 45.0005, lon: -122.7, accuracy: 5, timestamp: now + 11000 },
    { lat: 45.00051, lon: -122.70001, accuracy: 6, timestamp: now + 11500 },
  ]);
  assert.equal(pin1.ok, true);
  assert.equal(pin1.sampleCount, 2);

  const pin2 = tracker.dropCornerPin([
    { lat: 45.0005, lon: -122.6993, accuracy: 9, timestamp: now + 12000 },
  ]);
  assert.equal(pin2.ok, true);

  const fin = tracker.finalizePolygon();
  assert.equal(fin.ok, true);
  assert.equal(fin.isApproximateFieldBoundaryOnly, true);
  assert.ok(fin.accuracyDisclosure.includes('Approximate field boundary'));
  assert.ok(fin.areaSqFt > 0);
  assert.equal(fin.worstAccuracyM, 9);
});

// 6. Static invariants on FarmSatelliteScreen.js
test('FarmSatelliteScreen removes Turf CDN, window.turf, 2-arg turf.intersect, and native browser dialogs', () => {
  assert.equal(satSrc.includes('TURF_CDN'), false, 'TURF_CDN must be removed');
  assert.equal(satSrc.includes('window.turf'), false, 'window.turf must be removed');
  assert.equal(/window\.(alert|confirm|prompt)\s*\(/.test(satSrc), false, 'window.alert/confirm/prompt must be removed');
  assert.equal(/turf\.intersect\(\s*(?!turf\.featureCollection)[^,]+,/.test(satSrc), false, 'All turf.intersect calls must use Turf v7 featureCollection wrapper');
  assert.ok(satSrc.includes('const currentSnap = buildSnap();'), 'handleUndo/handleRedo must use buildSnap()');
  assert.ok(satSrc.includes('isPolygonContainedInBoundary('), 'Must use area-difference containment check');
  assert.ok(satSrc.includes('computeNetTillableSqFt('), 'Must compute Net Tillable area');
  assert.ok(satSrc.includes('createGpsTracker('), 'Must integrate createGpsTracker');
  assert.ok(satSrc.includes('Approximate field boundary') || satSrc.includes('accuracyDisclosure'), 'Must display GPS accuracy disclosure');
});

console.log(`\nWave 3B PASSED: ${passed}/${passed} tests`);
