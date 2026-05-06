/**
 * geometryPacker.js
 *
 * Pure geometry utility for packing rectangular growing beds inside an
 * arbitrary boundary polygon.  No UI, no state — just math.
 *
 * Dependencies: @turf/turf  (already in AcreLogic package.json)
 *
 * Exported API
 * ─────────────
 * packBeds(boundaryGeoJSON, options) → { beds: Feature[], orientation: string, count: number }
 *
 * Algorithm
 * ─────────
 * 1. Try both orientations (N/S beds run north-south; E/W beds run east-west).
 * 2. For each orientation build a uniform grid of candidate bed rectangles that
 *    covers the bounding box of the boundary.
 * 3. For each candidate check turf.booleanContains(boundary, bed).
 *    • If the full-length bed is contained → accept it.
 *    • If not, step the bed length down by LENGTH_STEP_FT until it fits or
 *      reaches MIN_BED_LENGTH_FT, then skip.
 * 4. Return the orientation that yields the higher bed count.
 */

import * as turf from '@turf/turf';

// ─── Constants ────────────────────────────────────────────────────────────────

/** Increment (feet) by which bed length is reduced when it intersects an edge */
const LENGTH_STEP_FT = 5;

/** Beds shorter than this are discarded */
const MIN_BED_LENGTH_FT = 10;

/**
 * Approximate conversion: 1 degree of latitude ≈ 364,000 ft at mid-latitudes.
 * We derive a lon conversion from the boundary centroid latitude.
 */
const FT_PER_DEG_LAT = 364000;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Convert feet → degrees longitude at a given latitude.
 * @param {number} ft
 * @param {number} latDeg - reference latitude in degrees
 */
function ftToLonDeg(ft, latDeg) {
  const ftPerDegLon = FT_PER_DEG_LAT * Math.cos((latDeg * Math.PI) / 180);
  return ft / ftPerDegLon;
}

/**
 * Convert feet → degrees latitude.
 */
function ftToLatDeg(ft) {
  return ft / FT_PER_DEG_LAT;
}

/**
 * Build a rectangular GeoJSON Polygon bed.
 *
 * @param {number} swLon  - south-west corner longitude
 * @param {number} swLat  - south-west corner latitude
 * @param {number} widthDeg  - east-west extent in degrees
 * @param {number} lengthDeg - north-south extent in degrees
 * @param {object} properties - arbitrary properties to attach
 */
function makeBedRect(swLon, swLat, widthDeg, lengthDeg, properties = {}) {
  return turf.polygon(
    [
      [
        [swLon, swLat],
        [swLon + widthDeg, swLat],
        [swLon + widthDeg, swLat + lengthDeg],
        [swLon, swLat + lengthDeg],
        [swLon, swLat], // close ring
      ],
    ],
    properties
  );
}

/**
 * Try to fit a bed at a given grid position, stepping down its primary
 * dimension when it doesn't fit.
 *
 * @param {Feature<Polygon>} boundary   - the farm boundary
 * @param {number} swLon
 * @param {number} swLat
 * @param {number} widthDeg             - fixed dimension (bed width + path, converted)
 * @param {number} maxLengthDeg         - starting primary dimension
 * @param {number} stepLengthDeg        - reduction step
 * @param {number} minLengthDeg         - give-up threshold
 * @param {object} props                - properties forwarded to GeoJSON feature
 * @returns {Feature<Polygon>|null} a fitting bed or null
 */
function fitBed(
  boundary,
  swLon,
  swLat,
  widthDeg,
  maxLengthDeg,
  stepLengthDeg,
  minLengthDeg,
  props
) {
  let currentLength = maxLengthDeg;

  while (currentLength >= minLengthDeg) {
    const candidate = makeBedRect(swLon, swLat, widthDeg, currentLength, {
      ...props,
      lengthDeg: currentLength,
    });

    // Quick bounding-box pre-check to skip obviously-outside candidates fast.
    const bboxBoundary = turf.bbox(boundary);
    const bboxBed = turf.bbox(candidate);
    if (
      bboxBed[0] < bboxBoundary[0] ||
      bboxBed[1] < bboxBoundary[1] ||
      bboxBed[2] > bboxBoundary[2] ||
      bboxBed[3] > bboxBoundary[3]
    ) {
      return null; // entire column/row is OOB — no point stepping
    }

    if (turf.booleanContains(boundary, candidate)) {
      return candidate;
    }

    currentLength -= stepLengthDeg;
  }

  return null;
}

// ─── Core grid packer ─────────────────────────────────────────────────────────

/**
 * Pack beds for a single orientation.
 *
 * @param {Feature<Polygon>} boundary
 * @param {number} bedWidthFt
 * @param {number} bedLengthFt     - full (un-shortened) bed length
 * @param {number} pathWidthFt
 * @param {'NS'|'EW'} orientation
 * @param {number} refLat          - centroid latitude for lon conversion
 * @returns {Feature<Polygon>[]}
 */
function packOrientation(
  boundary,
  bedWidthFt,
  bedLengthFt,
  pathWidthFt,
  orientation,
  refLat
) {
  const bbox = turf.bbox(boundary); // [minLon, minLat, maxLon, maxLat]

  // For NS orientation: beds run north-south (long axis = lat), rows run E-W.
  // For EW orientation: beds run east-west  (long axis = lon), rows run N-S.
  // We always label the cell's "width" as the across-row dimension and
  // "length" as the along-row (primary, steppable) dimension.

  const isNS = orientation === 'NS';

  // Cell pitch: width-of-bed + path on one side
  // (path is shared between adjacent beds — we put it on the east/north side)
  const cellWidthFt = bedWidthFt + pathWidthFt;
  const cellLengthFt = bedLengthFt; // max length, will be stepped if needed

  // Convert to degrees
  const cellWidthDeg = isNS
    ? ftToLonDeg(cellWidthFt, refLat)  // columns advance east
    : ftToLatDeg(cellWidthFt);         // rows advance north

  const cellLengthDeg = isNS
    ? ftToLatDeg(cellLengthFt)         // bed grows north
    : ftToLonDeg(cellLengthFt, refLat); // bed grows east

  const stepDeg = isNS
    ? ftToLatDeg(LENGTH_STEP_FT)
    : ftToLonDeg(LENGTH_STEP_FT, refLat);

  const minDeg = isNS
    ? ftToLatDeg(MIN_BED_LENGTH_FT)
    : ftToLonDeg(MIN_BED_LENGTH_FT, refLat);

  const beds = [];
  let bedIndex = 0;

  if (isNS) {
    // Sweep west→east for columns, south→north for bed starts
    const lonStart = bbox[0];
    const lonEnd = bbox[2];
    const latStart = bbox[1];
    const latEnd = bbox[3];

    for (let lon = lonStart; lon + ftToLonDeg(bedWidthFt, refLat) <= lonEnd; lon += cellWidthDeg) {
      for (let lat = latStart; lat + minDeg <= latEnd; lat += cellLengthDeg + stepDeg) {
        const bed = fitBed(
          boundary,
          lon,
          lat,
          ftToLonDeg(bedWidthFt, refLat), // fixed width
          Math.min(cellLengthDeg, latEnd - lat), // don't exceed bbox
          stepDeg,
          minDeg,
          {
            orientation,
            bedIndex: bedIndex,
            bedWidthFt,
            bedLengthFt,
          }
        );

        if (bed) {
          beds.push(bed);
          bedIndex++;
          // Advance lat past this accepted bed + path
          const acceptedLength = bed.properties.lengthDeg;
          lat = lat + acceptedLength + ftToLatDeg(pathWidthFt) - cellLengthDeg - stepDeg;
          // (the for-loop will add cellLengthDeg + stepDeg back on next iter)
        }
      }
    }
  } else {
    // EW: Sweep south→north for rows, west→east for bed starts
    const lonStart = bbox[0];
    const lonEnd = bbox[2];
    const latStart = bbox[1];
    const latEnd = bbox[3];

    for (let lat = latStart; lat + ftToLatDeg(bedWidthFt) <= latEnd; lat += cellWidthDeg) {
      for (let lon = lonStart; lon + minDeg <= lonEnd; lon += cellLengthDeg + stepDeg) {
        const bed = fitBed(
          boundary,
          lon,
          lat,
          Math.min(cellLengthDeg, lonEnd - lon), // fixed length (primary, steppable)
          ftToLatDeg(bedWidthFt), // wait — width is latitude extent for EW
          stepDeg,
          minDeg,
          {
            orientation,
            bedIndex: bedIndex,
            bedWidthFt,
            bedLengthFt,
          }
        );

        // NOTE: For EW orientation the "width" and "length" roles flip.
        // Re-implement fitBed call with correct axis assignment.
        // We'll use the dedicated EW helper below instead.
        void bed; // discard above — see ewFitBed below
        break;
      }
      break;
    }

    // ── EW grid (correct axis) ──────────────────────────────────────
    const bedWidthDeg = ftToLatDeg(bedWidthFt);
    const bedLengthDeg = ftToLonDeg(bedLengthFt, refLat); // primary
    const pathLatDeg = ftToLatDeg(pathWidthFt);
    const pathLonDeg = ftToLonDeg(pathWidthFt, refLat);
    const rowPitchDeg = bedWidthDeg + pathLatDeg;
    const colStepDeg = ftToLonDeg(LENGTH_STEP_FT, refLat);
    const minLonDeg = ftToLonDeg(MIN_BED_LENGTH_FT, refLat);

    for (let lat = bbox[1]; lat + bedWidthDeg <= bbox[3]; lat += rowPitchDeg) {
      let lon = bbox[0];
      while (lon + minLonDeg <= bbox[2]) {
        const maxLen = Math.min(bedLengthDeg, bbox[2] - lon);
        // Try fitting with decreasing east-west extent
        let accepted = null;
        let tryLen = maxLen;
        while (tryLen >= minLonDeg) {
          const candidate = turf.polygon(
            [
              [
                [lon, lat],
                [lon + tryLen, lat],
                [lon + tryLen, lat + bedWidthDeg],
                [lon, lat + bedWidthDeg],
                [lon, lat],
              ],
            ],
            { orientation, bedIndex, bedWidthFt, bedLengthFt }
          );
          // Quick bbox pre-check
          const bb = turf.bbox(boundary);
          const cb = turf.bbox(candidate);
          if (cb[0] < bb[0] || cb[1] < bb[1] || cb[2] > bb[2] || cb[3] > bb[3]) {
            break; // OOB column
          }
          if (turf.booleanContains(boundary, candidate)) {
            accepted = candidate;
            break;
          }
          tryLen -= colStepDeg;
        }

        if (accepted) {
          beds.push(accepted);
          bedIndex++;
          lon += turf.bbox(accepted)[2] - turf.bbox(accepted)[0] + pathLonDeg;
        } else {
          lon += colStepDeg; // skip forward
        }
      }
    }
  }

  return beds;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Pack rectangular growing beds into an irregular boundary polygon.
 *
 * @param {Feature<Polygon>|Polygon} boundaryGeoJSON
 *   The farm boundary. Must be a GeoJSON Polygon or Feature<Polygon>.
 *
 * @param {object} options
 * @param {number} options.bedLengthFt         - nominal (max) bed length in feet
 * @param {number} options.bedWidthFt          - bed width in feet
 * @param {number} options.pathWidthFt         - path between beds in feet
 * @param {'NS'|'EW'|'Auto'} [options.preferredOrientation='Auto']
 *   'NS' → force north-south only; 'EW' → force east-west only;
 *   'Auto' (or omitted) → calculate both and return the winner.
 *
 * @returns {{ beds: Feature<Polygon>[], orientation: 'NS'|'EW', count: number }}
 */
export function packBeds(boundaryGeoJSON, options) {
  const { bedLengthFt, bedWidthFt, pathWidthFt, preferredOrientation = 'Auto' } = options;

  if (!boundaryGeoJSON) throw new Error('packBeds: boundaryGeoJSON is required');
  if (!bedLengthFt || !bedWidthFt || !pathWidthFt) {
    throw new Error('packBeds: bedLengthFt, bedWidthFt, and pathWidthFt are all required');
  }

  // Normalise to Feature
  const boundary =
    boundaryGeoJSON.type === 'Feature'
      ? boundaryGeoJSON
      : turf.feature(boundaryGeoJSON);

  // Centroid latitude for lon↔ft conversion
  const centroid = turf.centroid(boundary);
  const refLat = centroid.geometry.coordinates[1];

  if (preferredOrientation === 'NS') {
    const beds = packOrientation(boundary, bedWidthFt, bedLengthFt, pathWidthFt, 'NS', refLat);
    return { beds, orientation: 'NS', count: beds.length };
  }

  if (preferredOrientation === 'EW') {
    const beds = packOrientation(boundary, bedWidthFt, bedLengthFt, pathWidthFt, 'EW', refLat);
    return { beds, orientation: 'EW', count: beds.length };
  }

  // 'Auto' — calculate both and return the winner
  const nsResult = packOrientation(boundary, bedWidthFt, bedLengthFt, pathWidthFt, 'NS', refLat);
  const ewResult = packOrientation(boundary, bedWidthFt, bedLengthFt, pathWidthFt, 'EW', refLat);

  const winner = nsResult.length >= ewResult.length ? nsResult : ewResult;
  const orientation = nsResult.length >= ewResult.length ? 'NS' : 'EW';

  return {
    beds: winner,
    orientation,
    count: winner.length,
  };
}
