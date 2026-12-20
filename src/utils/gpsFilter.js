/**
 * gpsFilter.js
 * ════════════
 * Accuracy-gated GPS boundary tracing & corner pin averaging utility.
 * Explicitly designed for APPROXIMATE field boundaries — never implies
 * bed-scale precision from consumer mobile GPS fixes.
 *
 * Zero React Native imports; uses bundled @turf/turf v7.
 */
import * as turf from '@turf/turf';

const SQM_TO_SQFT = 10.7639104167;
const M_TO_FT = 3.28084;

function isValidCoord(lat, lon) {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 && lat <= 90 &&
    lon >= -180 && lon <= 180
  );
}

function distanceMeters(a, b) {
  return turf.distance(
    turf.point([a.lon, a.lat]),
    turf.point([b.lon, b.lat]),
    { units: 'meters' }
  );
}

/**
 * Create a stateful GPS walk/pin-drop boundary tracker.
 */
export function createGpsTracker(opts = {}) {
  const {
    warnAccuracyM = 8,
    rejectAccuracyM = 15,
    maxFixAgeMs = 5000,
    minMoveM = 2.0,
    accuracyStepFactor = 0.75,
    stationaryRadiusM = 3.0,
    stationaryWindowSize = 5,
  } = opts;

  let rawTrack = [];
  let acceptedPoints = [];
  let paused = false;
  let worstAcceptedAccuracyM = 0;
  let rejectedCount = 0;
  let driftRejectedCount = 0;

  function recordAccepted(point) {
    acceptedPoints.push(point);
    if (point.accuracy > worstAcceptedAccuracyM) {
      worstAcceptedAccuracyM = point.accuracy;
    }
  }

  function isStationaryDrift(fix) {
    if (acceptedPoints.length === 0) return false;
    const anchor = acceptedPoints[acceptedPoints.length - 1];
    const recent = rawTrack
      .filter(r => !r.paused && r.accuracy <= rejectAccuracyM)
      .slice(-stationaryWindowSize);
    if (recent.length < stationaryWindowSize) return false;
    const threshold = Math.max(stationaryRadiusM, fix.accuracy * 0.6);
    return recent.every(r => distanceMeters(r, anchor) <= threshold);
  }

  function ingestFix(rawFix = {}, nowMs = Date.now()) {
    const lat = Number(rawFix.lat);
    const lon = Number(rawFix.lon);
    const accuracy = Number(rawFix.accuracy);
    const timestamp = Number.isFinite(Number(rawFix.timestamp))
      ? Number(rawFix.timestamp)
      : nowMs;

    if (!isValidCoord(lat, lon) || !Number.isFinite(accuracy) || accuracy <= 0) {
      rejectedCount += 1;
      return { status: 'rejected_invalid', accuracyWarning: true, accepted: false };
    }

    const ageMs = nowMs - timestamp;
    if (ageMs > maxFixAgeMs) {
      rejectedCount += 1;
      return { status: 'rejected_stale', ageMs, accuracyWarning: true, accepted: false };
    }

    if (accuracy > rejectAccuracyM) {
      rejectedCount += 1;
      return { status: 'rejected_accuracy', accuracy, accuracyWarning: true, accepted: false };
    }

    const accuracyWarning = accuracy > warnAccuracyM;
    const fix = { lat, lon, accuracy, timestamp, paused };
    rawTrack.push(fix);

    if (paused) {
      return { status: 'paused', accuracy, accuracyWarning, accepted: false };
    }

    if (acceptedPoints.length === 0) {
      recordAccepted({ lat, lon, accuracy, timestamp, source: 'walk' });
      return { status: 'accepted_first', accuracy, accuracyWarning, accepted: true, point: acceptedPoints[0] };
    }

    if (isStationaryDrift(fix)) {
      driftRejectedCount += 1;
      return { status: 'suppressed_drift', accuracy, accuracyWarning, accepted: false };
    }

    const last = acceptedPoints[acceptedPoints.length - 1];
    const moveM = distanceMeters(last, fix);
    const effectiveMinMoveM = Math.max(minMoveM, accuracy * accuracyStepFactor);

    if (moveM < effectiveMinMoveM) {
      driftRejectedCount += 1;
      return {
        status: 'suppressed_drift',
        moveM,
        effectiveMinMoveM,
        accuracy,
        accuracyWarning,
        accepted: false,
      };
    }

    const pt = { lat, lon, accuracy, timestamp, source: 'walk' };
    recordAccepted(pt);
    return { status: 'accepted', moveM, effectiveMinMoveM, accuracy, accuracyWarning, accepted: true, point: pt };
  }

  /**
   * Average up to the last 3 valid fixes (inverse-variance weighted by 1/accuracy^2)
   * and commit a single corner vertex.
   */
  function dropCornerPin(recentFixes) {
    const source = Array.isArray(recentFixes) && recentFixes.length > 0
      ? recentFixes
      : rawTrack.filter(r => r.accuracy <= rejectAccuracyM).slice(-3);

    const valid = source
      .map(f => ({
        lat: Number(f?.lat),
        lon: Number(f?.lon),
        accuracy: Number(f?.accuracy),
        timestamp: Number.isFinite(Number(f?.timestamp)) ? Number(f.timestamp) : Date.now(),
      }))
      .filter(f => isValidCoord(f.lat, f.lon) && Number.isFinite(f.accuracy) && f.accuracy > 0 && f.accuracy <= rejectAccuracyM)
      .slice(-3);

    if (valid.length === 0) {
      return { ok: false, reason: 'No accurate GPS fix available (accuracy must be ≤ 15 m).' };
    }

    let wSum = 0;
    let latSum = 0;
    let lonSum = 0;
    let minAcc = Infinity;
    for (const f of valid) {
      const w = 1 / (f.accuracy * f.accuracy);
      wSum += w;
      latSum += f.lat * w;
      lonSum += f.lon * w;
      if (f.accuracy < minAcc) minAcc = f.accuracy;
    }

    const avgAccuracy = Math.sqrt(1 / wSum);
    const point = {
      lat: latSum / wSum,
      lon: lonSum / wSum,
      accuracy: Math.max(minAcc * 0.6, avgAccuracy),
      timestamp: valid[valid.length - 1].timestamp,
      source: 'corner_pin',
      sampleCount: valid.length,
    };
    recordAccepted(point);
    return {
      ok: true,
      point,
      sampleCount: valid.length,
      accuracyWarning: point.accuracy > warnAccuracyM,
    };
  }

  function finalizePolygon({ simplifyToleranceDeg = 0.00001 } = {}) {
    if (acceptedPoints.length < 3) {
      return {
        ok: false,
        reason: `Need at least 3 corner/track points (currently ${acceptedPoints.length}).`,
      };
    }

    const ring = acceptedPoints.map(p => [p.lon, p.lat]);
    ring.push([ring[0][0], ring[0][1]]);

    let poly = turf.polygon([ring]);
    try {
      const simplified = turf.simplify(poly, {
        tolerance: simplifyToleranceDeg,
        highQuality: true,
      });
      if (
        simplified?.geometry?.type === 'Polygon' &&
        simplified.geometry.coordinates?.[0]?.length >= 4
      ) {
        poly = simplified;
      }
    } catch {
      // Keep unsimplified closed ring if simplify throws
    }

    const kinks = turf.kinks(poly);
    const hasSelfIntersection = Array.isArray(kinks?.features) && kinks.features.length > 0;
    const areaSqFt = Math.round(turf.area(poly) * SQM_TO_SQFT);
    const averageAccuracyM = acceptedPoints.reduce((s, p) => s + p.accuracy, 0) / acceptedPoints.length;
    const uncertaintyFt = Math.round(worstAcceptedAccuracyM * M_TO_FT);

    return {
      ok: true,
      polygon: poly,
      areaSqFt,
      pointCount: acceptedPoints.length,
      rawPointCount: rawTrack.length,
      rejectedCount,
      driftRejectedCount,
      worstAccuracyM: Math.round(worstAcceptedAccuracyM * 10) / 10,
      averageAccuracyM: Math.round(averageAccuracyM * 10) / 10,
      hasSelfIntersection,
      isApproximateFieldBoundaryOnly: true,
      accuracyDisclosure: `Approximate field boundary (±${uncertaintyFt} ft GPS uncertainty). Not for bed-scale placement — refine corners manually before saving.`,
    };
  }

  return {
    ingestFix,
    dropCornerPin,
    finalizePolygon,
    pause: () => { paused = true; },
    resume: () => { paused = false; },
    isPaused: () => paused,
    undoLastPoint: () => {
      const removed = acceptedPoints.pop() || null;
      worstAcceptedAccuracyM = acceptedPoints.reduce((m, p) => Math.max(m, p.accuracy), 0);
      return removed;
    },
    reset: () => {
      rawTrack = [];
      acceptedPoints = [];
      paused = false;
      worstAcceptedAccuracyM = 0;
      rejectedCount = 0;
      driftRejectedCount = 0;
    },
    getState: () => ({
      acceptedPoints: [...acceptedPoints],
      rawTrack: [...rawTrack],
      paused,
      worstAcceptedAccuracyM,
      rejectedCount,
      driftRejectedCount,
    }),
  };
}
