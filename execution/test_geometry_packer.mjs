/**
 * test_geometry_packer.mjs
 *
 * Deterministic scratch test for the geometryPacker packBeds() function.
 *
 * Run from the AcreLogic project root:
 *   node execution/test_geometry_packer.mjs
 *
 * The test uses a synthetic tapering quadrilateral (~1 acre) that resembles
 * a real irregularly-shaped farm field.  Expected: both orientations yield
 * some beds; the winner is printed with a GeoJSON FeatureCollection for
 * spot-checking in geojson.io.
 */

import * as turf from '@turf/turf';

// ─── Inline packBeds (copy of util so the test is self-contained) ─────────────

const LENGTH_STEP_FT  = 5;
const MIN_BED_LENGTH_FT = 10;
const FT_PER_DEG_LAT  = 364000;

function ftToLonDeg(ft, latDeg) {
  return ft / (FT_PER_DEG_LAT * Math.cos((latDeg * Math.PI) / 180));
}
function ftToLatDeg(ft) {
  return ft / FT_PER_DEG_LAT;
}

function packOrientation(boundary, bedWidthFt, bedLengthFt, pathWidthFt, orientation, refLat) {
  const bbox = turf.bbox(boundary);

  if (orientation === 'NS') {
    const bedWidthDeg  = ftToLonDeg(bedWidthFt, refLat);
    const pathLonDeg   = ftToLonDeg(pathWidthFt, refLat);
    const pathLatDeg   = ftToLatDeg(pathWidthFt);
    const colPitch     = bedWidthDeg + pathLonDeg;
    const maxLenDeg    = ftToLatDeg(bedLengthFt);
    const stepDeg      = ftToLatDeg(LENGTH_STEP_FT);
    const minDeg       = ftToLatDeg(MIN_BED_LENGTH_FT);
    const beds = [];
    let idx = 0;

    for (let lon = bbox[0]; lon + bedWidthDeg <= bbox[2]; lon += colPitch) {
      let lat = bbox[1];
      while (lat + minDeg <= bbox[3]) {
        const maxLen = Math.min(maxLenDeg, bbox[3] - lat);
        let tryLen = maxLen;
        let accepted = null;
        while (tryLen >= minDeg) {
          const c = turf.polygon([[
            [lon, lat], [lon + bedWidthDeg, lat],
            [lon + bedWidthDeg, lat + tryLen], [lon, lat + tryLen], [lon, lat],
          ]], { orientation, bedIndex: idx, bedLengthFt: Math.round(tryLen / ftToLatDeg(1)) });
          const bb = turf.bbox(boundary); const cb = turf.bbox(c);
          if (cb[0] < bb[0] || cb[1] < bb[1] || cb[2] > bb[2] || cb[3] > bb[3]) break;
          if (turf.booleanContains(boundary, c)) { accepted = c; break; }
          tryLen -= stepDeg;
        }
        if (accepted) {
          beds.push(accepted);
          idx++;
          const len = turf.bbox(accepted)[3] - turf.bbox(accepted)[1];
          lat += len + pathLatDeg;
        } else {
          lat += stepDeg;
        }
      }
    }
    return beds;
  } else {
    // EW
    const bedWidthDeg  = ftToLatDeg(bedWidthFt);
    const pathLatDeg   = ftToLatDeg(pathWidthFt);
    const pathLonDeg   = ftToLonDeg(pathWidthFt, refLat);
    const rowPitch     = bedWidthDeg + pathLatDeg;
    const maxLenDeg    = ftToLonDeg(bedLengthFt, refLat);
    const stepDeg      = ftToLonDeg(LENGTH_STEP_FT, refLat);
    const minDeg       = ftToLonDeg(MIN_BED_LENGTH_FT, refLat);
    const beds = [];
    let idx = 0;

    for (let lat = bbox[1]; lat + bedWidthDeg <= bbox[3]; lat += rowPitch) {
      let lon = bbox[0];
      while (lon + minDeg <= bbox[2]) {
        const maxLen = Math.min(maxLenDeg, bbox[2] - lon);
        let tryLen = maxLen;
        let accepted = null;
        while (tryLen >= minDeg) {
          const c = turf.polygon([[
            [lon, lat], [lon + tryLen, lat],
            [lon + tryLen, lat + bedWidthDeg], [lon, lat + bedWidthDeg], [lon, lat],
          ]], { orientation, bedIndex: idx, bedLengthFt: Math.round(tryLen / ftToLonDeg(1, refLat)) });
          const bb = turf.bbox(boundary); const cb = turf.bbox(c);
          if (cb[0] < bb[0] || cb[1] < bb[1] || cb[2] > bb[2] || cb[3] > bb[3]) break;
          if (turf.booleanContains(boundary, c)) { accepted = c; break; }
          tryLen -= stepDeg;
        }
        if (accepted) {
          beds.push(accepted);
          idx++;
          const len = turf.bbox(accepted)[2] - turf.bbox(accepted)[0];
          lon += len + pathLonDeg;
        } else {
          lon += stepDeg;
        }
      }
    }
    return beds;
  }
}

function packBeds(boundaryGeoJSON, { bedLengthFt, bedWidthFt, pathWidthFt }) {
  const boundary = boundaryGeoJSON.type === 'Feature' ? boundaryGeoJSON : turf.feature(boundaryGeoJSON);
  const centroid = turf.centroid(boundary);
  const refLat   = centroid.geometry.coordinates[1];

  const ns = packOrientation(boundary, bedWidthFt, bedLengthFt, pathWidthFt, 'NS', refLat);
  const ew = packOrientation(boundary, bedWidthFt, bedLengthFt, pathWidthFt, 'EW', refLat);

  const winner      = ns.length >= ew.length ? ns : ew;
  const orientation = ns.length >= ew.length ? 'NS' : 'EW';
  return { beds: winner, orientation, count: winner.length };
}

// ─── Synthetic test boundary ──────────────────────────────────────────────────
// A trapezoid ~200 ft wide at the south, tapering to ~120 ft at the north,
// ~300 ft tall — roughly 0.75 acres.  Centred on a US farm-country coordinate.

const BASE_LON = -93.5;
const BASE_LAT =  41.0;
const FT = 1 / 364000; // 1 ft in lat degrees (approx)
const FT_LON = FT / Math.cos(BASE_LAT * Math.PI / 180);

// SW → SE → NE (narrow) → NW (narrow) → close
const taperedField = turf.polygon([[
  [BASE_LON,              BASE_LAT],               // SW
  [BASE_LON + 200*FT_LON, BASE_LAT],               // SE
  [BASE_LON + 160*FT_LON, BASE_LAT + 300*FT],      // NE (narrower)
  [BASE_LON + 40*FT_LON,  BASE_LAT + 300*FT],      // NW (narrower)
  [BASE_LON,              BASE_LAT],               // close
]]);

// ─── Run ──────────────────────────────────────────────────────────────────────

const OPTIONS = { bedLengthFt: 100, bedWidthFt: 4, pathWidthFt: 2 };

console.log('=== Geometry Packer Test ===');
console.log('Boundary: tapering trapezoid ~0.75 acres');
console.log('Options:', OPTIONS);
console.log('');

const result = packBeds(taperedField, OPTIONS);

console.log(`Winner orientation : ${result.orientation}`);
console.log(`Total beds placed  : ${result.count}`);
console.log('');

// Validate every bed is truly inside the boundary
let allInside = true;
for (const bed of result.beds) {
  if (!turf.booleanContains(taperedField, bed)) {
    console.error(`❌ Bed ${bed.properties.bedIndex} is NOT contained — packer bug!`);
    allInside = false;
  }
}
if (allInside) {
  console.log('✅ All beds pass booleanContains check.');
}

// Show shortened beds
const shortened = result.beds.filter(b => b.properties.bedLengthFt < OPTIONS.bedLengthFt);
console.log(`Beds shortened     : ${shortened.length} / ${result.count}`);
if (shortened.length > 0) {
  const lengths = shortened.map(b => b.properties.bedLengthFt);
  console.log('  Shortened lengths (ft):', [...new Set(lengths)].sort((a,b)=>a-b).join(', '));
}

// Emit GeoJSON for visual verification
const collection = turf.featureCollection([taperedField, ...result.beds]);
const geojsonPath = new URL('../.tmp/packer_test_output.geojson', import.meta.url);
import { writeFileSync, mkdirSync } from 'fs';
mkdirSync(new URL('../.tmp/', import.meta.url), { recursive: true });
writeFileSync(geojsonPath, JSON.stringify(collection, null, 2));
console.log(`\nGeoJSON written to: .tmp/packer_test_output.geojson`);
console.log('Paste contents at https://geojson.io to inspect visually.');
