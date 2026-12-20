/**
 * geometryPacker.js
 *
 * Pure geometry utility for packing rectangular growing beds inside an
 * arbitrary boundary polygon with obstacle/exclusion zone support.
 * Uses Turf v7 APIs (FeatureCollection wrappers for intersect/difference).
 *
 * Dependencies: @turf/turf (^7.3.5)
 */

import * as turf from '@turf/turf';

// ─── Constants ────────────────────────────────────────────────────────────────

/** Increment (feet) by which bed length is reduced or skipped on misses */
const LENGTH_STEP_FT = 5;

/** Beds shorter than this are discarded */
const MIN_BED_LENGTH_FT = 10;

/** Approximate conversion: 1 degree of latitude ≈ 364,000 ft at mid-latitudes. */
const FT_PER_DEG_LAT = 364000;

/** Area-difference tolerance (square meters) for containment & obstacle checks */
const AREA_TOLERANCE_SQM = 1e-4;

/** Square meters → square feet conversion factor */
const SQM_TO_SQFT = 10.7639104167;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function ftToLonDeg(ft, latDeg) {
  const ftPerDegLon = FT_PER_DEG_LAT * Math.cos((latDeg * Math.PI) / 180);
  return ft / ftPerDegLon;
}

function ftToLatDeg(ft) {
  return ft / FT_PER_DEG_LAT;
}

function normalizeToFeature(geomOrFeature) {
  if (!geomOrFeature) return null;
  return geomOrFeature.type === 'Feature'
    ? geomOrFeature
    : turf.feature(geomOrFeature);
}

/**
 * Pre-buffer obstacle exclusion polygons once before packing.
 * Accepts array of `{ geometry, bufferFt = 0 }` or raw GeoJSON features/polygons.
 */
export function prepareBufferedObstacles(obstacles = []) {
  if (!Array.isArray(obstacles) || obstacles.length === 0) return [];
  const buffered = [];
  for (const obs of obstacles) {
    if (!obs) continue;
    const rawGeom = obs.geometry?.type === 'Polygon' || obs.geometry?.type === 'MultiPolygon'
      ? obs.geometry
      : (obs.type === 'Polygon' || obs.type === 'MultiPolygon' ? obs : null);
    if (!rawGeom) continue;

    const feat = turf.feature(rawGeom);
    const bufferFt = Math.max(0, Number(obs.bufferFt) || 0);
    let finalFeat = feat;
    if (bufferFt > 0) {
      const bufferKm = (bufferFt * 0.3048) / 1000;
      const buf = turf.buffer(feat, bufferKm, { units: 'kilometers' });
      if (buf && buf.geometry) finalFeat = buf;
    }
    buffered.push({
      feature: finalFeat,
      bbox: turf.bbox(finalFeat),
    });
  }
  return buffered;
}

function bboxesOverlap(a, b) {
  return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
}

function bboxInside(inner, outer) {
  return (
    inner[0] >= outer[0] - 1e-12 &&
    inner[1] >= outer[1] - 1e-12 &&
    inner[2] <= outer[2] + 1e-12 &&
    inner[3] <= outer[3] + 1e-12
  );
}

/**
 * True area-difference containment check (Turf v7).
 * Unlike turf.booleanContains / turf.booleanWithin (which only check outer vertices
 * in Turf 7.3.5), subtracting `boundary` from `candidate` catches concave boundary
 * intrusions AND interior polygon holes.
 *
 * @param {Feature<Polygon>} candidate
 * @param {Feature<Polygon>} boundary
 * @param {Array<Feature|object>} bufferedObstacles - pre-buffered obstacle entries or raw Features
 * @param {number[]} [boundaryBbox] - optional precomputed boundary bbox
 */
export function isPolygonContainedInBoundary(
  candidate,
  boundary,
  bufferedObstacles = [],
  boundaryBbox = null
) {
  if (!candidate || !boundary) return false;
  const candFeat = normalizeToFeature(candidate);
  const boundFeat = normalizeToFeature(boundary);
  const boundBox = boundaryBbox || turf.bbox(boundFeat);
  const candBox = turf.bbox(candFeat);

  if (!bboxInside(candBox, boundBox)) return false;

  // Area-difference containment: any piece of candidate outside boundary fails.
  try {
    const outside = turf.difference(turf.featureCollection([candFeat, boundFeat]));
    if (outside && turf.area(outside) > AREA_TOLERANCE_SQM) {
      return false;
    }
  } catch {
    // Conservative fallback if topology throws on degenerate geometry
    if (!turf.booleanContains(boundFeat, candFeat)) return false;
  }

  // Obstacle exclusion check
  for (const entry of bufferedObstacles) {
    const obsFeat = entry?.feature ? entry.feature : normalizeToFeature(entry);
    if (!obsFeat) continue;
    const obsBox = entry?.bbox || turf.bbox(obsFeat);
    if (!bboxesOverlap(candBox, obsBox)) continue;

    if (turf.booleanIntersects(candFeat, obsFeat)) {
      try {
        const overlap = turf.intersect(turf.featureCollection([candFeat, obsFeat]));
        if (overlap && turf.area(overlap) > AREA_TOLERANCE_SQM) {
          return false;
        }
      } catch {
        return false;
      }
    }
  }

  return true;
}

/**
 * Compute net tillable area (square feet) = boundary area minus buffered obstacles.
 */
export function computeNetTillableSqFt(boundaryGeoJSON, obstacles = []) {
  if (!boundaryGeoJSON) return 0;
  const boundFeat = normalizeToFeature(boundaryGeoJSON);
  if (!boundFeat || !boundFeat.geometry) return 0;

  let remaining = boundFeat;
  const prepared = prepareBufferedObstacles(obstacles);
  for (const { feature: obsFeat } of prepared) {
    try {
      const diff = turf.difference(turf.featureCollection([remaining, obsFeat]));
      if (!diff) return 0;
      remaining = diff;
    } catch {
      // Skip malformed obstacle without crashing readout
    }
  }

  const areaSqM = Math.max(0, turf.area(remaining));
  return Math.round(areaSqM * SQM_TO_SQFT);
}

function makeBedRect(swLon, swLat, widthDeg, lengthDeg, properties = {}) {
  return turf.polygon(
    [
      [
        [swLon, swLat],
        [swLon + widthDeg, swLat],
        [swLon + widthDeg, swLat + lengthDeg],
        [swLon, swLat + lengthDeg],
        [swLon, swLat],
      ],
    ],
    properties
  );
}

// ─── Core grid packer ─────────────────────────────────────────────────────────

function packOrientation(
  boundary,
  boundaryBbox,
  bufferedObstacles,
  bedWidthFt,
  bedLengthFt,
  pathWidthFt,
  orientation,
  refLat,
  phaseOffset = { acrossFrac: 0, alongFrac: 0 },
  deadlineMs = Infinity
) {
  const isNS = orientation === 'NS';
  const beds = [];
  let bedIndex = 0;
  let evalCount = 0;
  let truncatedByBudget = false;
  let totalBedFt = 0;

  const checkBudget = () => {
    evalCount += 1;
    if (evalCount % 25 === 0 && Date.now() > deadlineMs) {
      truncatedByBudget = true;
      return true;
    }
    return false;
  };

  if (isNS) {
    const bedWidthDeg = ftToLonDeg(bedWidthFt, refLat);
    const bedLengthDeg = ftToLatDeg(bedLengthFt);
    const pathWidthDeg = ftToLonDeg(pathWidthFt, refLat);
    const pathLengthDeg = ftToLatDeg(pathWidthFt);
    const colPitchDeg = bedWidthDeg + pathWidthDeg;
    const stepDeg = ftToLatDeg(LENGTH_STEP_FT);
    const minDeg = ftToLatDeg(MIN_BED_LENGTH_FT);

    const lonStart = boundaryBbox[0] + phaseOffset.acrossFrac * colPitchDeg;
    const latBaseStart = boundaryBbox[1] + phaseOffset.alongFrac * Math.min(bedLengthDeg, stepDeg * 4);

    for (let lon = lonStart; lon + bedWidthDeg <= boundaryBbox[2] + 1e-12; lon += colPitchDeg) {
      if (truncatedByBudget) break;
      let lat = latBaseStart;
      while (lat + minDeg <= boundaryBbox[3] + 1e-12) {
        const maxLen = Math.min(bedLengthDeg, boundaryBbox[3] - lat);
        let accepted = null;
        let acceptedLenDeg = 0;
        let tryLen = maxLen;

        while (tryLen >= minDeg) {
          if (checkBudget()) break;
          const candidate = makeBedRect(lon, lat, bedWidthDeg, tryLen, {
            orientation,
            bedIndex,
            bedWidthFt,
            bedLengthFt,
          });
          if (isPolygonContainedInBoundary(candidate, boundary, bufferedObstacles, boundaryBbox)) {
            accepted = candidate;
            acceptedLenDeg = tryLen;
            break;
          }
          tryLen -= stepDeg;
        }

        if (truncatedByBudget) break;

        if (accepted) {
          const actualLengthFt = Math.round(acceptedLenDeg * FT_PER_DEG_LAT * 10) / 10;
          accepted.properties.lengthFt = actualLengthFt;
          beds.push(accepted);
          totalBedFt += actualLengthFt;
          bedIndex += 1;
          lat += acceptedLenDeg + pathLengthDeg;
        } else {
          // Fixed NS miss increment: advance by 5 ft stepDeg (NOT cellLengthDeg + stepDeg!)
          lat += stepDeg;
        }
      }
    }
  } else {
    const bedWidthDeg = ftToLatDeg(bedWidthFt);
    const bedLengthDeg = ftToLonDeg(bedLengthFt, refLat);
    const pathLatDeg = ftToLatDeg(pathWidthFt);
    const pathLonDeg = ftToLonDeg(pathWidthFt, refLat);
    const rowPitchDeg = bedWidthDeg + pathLatDeg;
    const colStepDeg = ftToLonDeg(LENGTH_STEP_FT, refLat);
    const minLonDeg = ftToLonDeg(MIN_BED_LENGTH_FT, refLat);
    const ftPerDegLon = FT_PER_DEG_LAT * Math.cos((refLat * Math.PI) / 180);

    const latStart = boundaryBbox[1] + phaseOffset.acrossFrac * rowPitchDeg;
    const lonBaseStart = boundaryBbox[0] + phaseOffset.alongFrac * Math.min(bedLengthDeg, colStepDeg * 4);

    for (let lat = latStart; lat + bedWidthDeg <= boundaryBbox[3] + 1e-12; lat += rowPitchDeg) {
      if (truncatedByBudget) break;
      let lon = lonBaseStart;
      while (lon + minLonDeg <= boundaryBbox[2] + 1e-12) {
        const maxLen = Math.min(bedLengthDeg, boundaryBbox[2] - lon);
        let accepted = null;
        let acceptedLenDeg = 0;
        let tryLen = maxLen;

        while (tryLen >= minLonDeg) {
          if (checkBudget()) break;
          const candidate = makeBedRect(lon, lat, tryLen, bedWidthDeg, {
            orientation,
            bedIndex,
            bedWidthFt,
            bedLengthFt,
          });
          if (isPolygonContainedInBoundary(candidate, boundary, bufferedObstacles, boundaryBbox)) {
            accepted = candidate;
            acceptedLenDeg = tryLen;
            break;
          }
          tryLen -= colStepDeg;
        }

        if (truncatedByBudget) break;

        if (accepted) {
          const actualLengthFt = Math.round(acceptedLenDeg * ftPerDegLon * 10) / 10;
          accepted.properties.lengthFt = actualLengthFt;
          beds.push(accepted);
          totalBedFt += actualLengthFt;
          bedIndex += 1;
          lon += acceptedLenDeg + pathLonDeg;
        } else {
          lon += colStepDeg;
        }
      }
    }
  }

  return { beds, totalBedFt, truncatedByBudget };
}

function isBetterLayout(candidate, best) {
  if (!best) return true;
  if (candidate.beds.length !== best.beds.length) {
    return candidate.beds.length > best.beds.length;
  }
  return candidate.totalBedFt > best.totalBedFt;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Pack rectangular growing beds into an irregular boundary polygon while
 * honoring obstacle exclusion zones and an optional bounded maximize pass.
 */
export function packBeds(boundaryGeoJSON, options = {}) {
  const {
    bedLengthFt,
    bedWidthFt,
    pathWidthFt,
    preferredOrientation = 'Auto',
    obstacles = [],
    maximize = false,
    maxComputeMs = 250,
  } = options;

  if (!boundaryGeoJSON) throw new Error('packBeds: boundaryGeoJSON is required');
  if (!bedLengthFt || !bedWidthFt || !pathWidthFt) {
    throw new Error('packBeds: bedLengthFt, bedWidthFt, and pathWidthFt are all required');
  }

  const boundary = normalizeToFeature(boundaryGeoJSON);
  const boundaryBbox = turf.bbox(boundary);
  const bufferedObstacles = prepareBufferedObstacles(obstacles);
  const centroid = turf.centroid(boundary);
  const refLat = centroid.geometry.coordinates[1];

  const startMs = Date.now();
  const budgetMs = Number.isFinite(Number(maxComputeMs)) && Number(maxComputeMs) > 0
    ? Number(maxComputeMs)
    : 250;
  const deadlineMs = startMs + budgetMs;

  const phaseOffsets = maximize
    ? [
        { acrossFrac: 0, alongFrac: 0 },
        { acrossFrac: 0.5, alongFrac: 0 },
        { acrossFrac: 0, alongFrac: 0.5 },
        { acrossFrac: 0.5, alongFrac: 0.5 },
      ]
    : [{ acrossFrac: 0, alongFrac: 0 }];

  const runBestForOrientation = (orientation) => {
    let best = null;
    let truncated = false;
    for (const phase of phaseOffsets) {
      if (Date.now() > deadlineMs && best !== null) {
        truncated = true;
        break;
      }
      const res = packOrientation(
        boundary,
        boundaryBbox,
        bufferedObstacles,
        bedWidthFt,
        bedLengthFt,
        pathWidthFt,
        orientation,
        refLat,
        phase,
        deadlineMs
      );
      if (res.truncatedByBudget) truncated = true;
      if (isBetterLayout(res, best)) best = res;
    }
    return { ...best, truncatedByBudget: truncated };
  };

  if (preferredOrientation === 'NS') {
    const res = runBestForOrientation('NS');
    return {
      beds: res.beds,
      orientation: 'NS',
      count: res.beds.length,
      totalBedFt: Math.round(res.totalBedFt * 10) / 10,
      truncatedByBudget: res.truncatedByBudget,
    };
  }

  if (preferredOrientation === 'EW') {
    const res = runBestForOrientation('EW');
    return {
      beds: res.beds,
      orientation: 'EW',
      count: res.beds.length,
      totalBedFt: Math.round(res.totalBedFt * 10) / 10,
      truncatedByBudget: res.truncatedByBudget,
    };
  }

  const nsRes = runBestForOrientation('NS');
  const ewRes = runBestForOrientation('EW');
  const nsWins = isBetterLayout(nsRes, ewRes);
  const winner = nsWins ? nsRes : ewRes;

  return {
    beds: winner.beds,
    orientation: nsWins ? 'NS' : 'EW',
    count: winner.beds.length,
    totalBedFt: Math.round(winner.totalBedFt * 10) / 10,
    truncatedByBudget: Boolean(nsRes.truncatedByBudget || ewRes.truncatedByBudget),
  };
}

// Explicit alias matching Wave 3 module contract
export const packBedsInPolygon = packBeds;
