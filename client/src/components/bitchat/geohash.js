/**
 * Pure Base32 Geohash encoder/decoder + Haversine distance utility.
 * 100% client-side (coordinates never leave the browser).
 */

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';
const BASE32_SET = new Set(BASE32.split(''));

export const GEOHASH_PRECISIONS = [
  { level: 2, labelIt: 'Regione (~630 km)', labelEn: 'Region (~630 km)' },
  { level: 4, labelIt: 'Provincia (~20 km)', labelEn: 'Area (~20 km)' },
  { level: 5, labelIt: 'Città (~5 km)', labelEn: 'City (~5 km)' },
  { level: 6, labelIt: 'Quartiere (~1.2 km)', labelEn: 'District (~1.2 km)' },
];

export const GEOHASH_PRESETS = [
  { code: 'sr', label: 'Italia (Centro-Sud)', lat: 42.5, lon: 12.5 },
  { code: 'u0n', label: 'Milano / Nord', lat: 45.46, lon: 9.19 },
  { code: 'sr2y', label: 'Roma', lat: 41.9, lon: 12.5 },
  { code: 'srb1', label: 'Firenze / Toscana', lat: 43.77, lon: 11.25 },
  { code: 'srbj', label: 'Bologna / Emilia', lat: 44.49, lon: 11.34 },
  { code: 'u', label: 'Europa / Globale', lat: 48.0, lon: 10.0 },
];

export function isValidGeohash(hash) {
  if (typeof hash !== 'string') return false;
  const clean = hash.trim().toLowerCase();
  if (clean.length < 1 || clean.length > 9) return false;
  for (let i = 0; i < clean.length; i += 1) {
    if (!BASE32_SET.has(clean[i])) return false;
  }
  return true;
}

export function normalizeGeohash(hash) {
  const clean = String(hash || '')
    .trim()
    .toLowerCase()
    .replace(/[^0-9bcdefghjkmnpqrstuvwxyz]/g, '')
    .slice(0, 8);
  return clean || 'sr';
}

export function encodeGeohash(lat, lon, precision = 5) {
  let idx = 0;
  let bit = 0;
  let evenBit = true;
  let geohash = '';

  let latMin = -90;
  let latMax = 90;
  let lonMin = -180;
  let lonMax = 180;

  const p = Math.max(1, Math.min(9, Number(precision) || 5));

  while (geohash.length < p) {
    if (evenBit) {
      const lonMid = (lonMin + lonMax) / 2;
      if (lon >= lonMid) {
        idx = idx * 2 + 1;
        lonMin = lonMid;
      } else {
        idx = idx * 2;
        lonMax = lonMid;
      }
    } else {
      const latMid = (latMin + latMax) / 2;
      if (lat >= latMid) {
        idx = idx * 2 + 1;
        latMin = latMid;
      } else {
        idx = idx * 2;
        latMax = latMid;
      }
    }
    evenBit = !evenBit;
    bit += 1;

    if (bit === 5) {
      geohash += BASE32[idx];
      bit = 0;
      idx = 0;
    }
  }
  return geohash;
}

export function decodeGeohash(hash) {
  const clean = String(hash || '').trim().toLowerCase();
  let evenBit = true;
  let latMin = -90;
  let latMax = 90;
  let lonMin = -180;
  let lonMax = 180;

  for (let i = 0; i < clean.length; i += 1) {
    const cd = BASE32.indexOf(clean[i]);
    if (cd === -1) break;
    for (let n = 4; n >= 0; n -= 1) {
      const mask = 1 << n;
      if (evenBit) {
        const mid = (lonMin + lonMax) / 2;
        if (cd & mask) lonMin = mid;
        else lonMax = mid;
      } else {
        const mid = (latMin + latMax) / 2;
        if (cd & mask) latMin = mid;
        else latMax = mid;
      }
      evenBit = !evenBit;
    }
  }

  return {
    lat: (latMin + latMax) / 2,
    lon: (lonMin + lonMax) / 2,
    bounds: { latMin, latMax, lonMin, lonMax },
  };
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
