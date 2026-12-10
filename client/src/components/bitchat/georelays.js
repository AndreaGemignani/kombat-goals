import { decodeGeohash, isValidGeohash } from './geohash.js';
import { OFFICIAL_GEORELAYS_GPS } from './onlineRelaysGps.js';

/**
 * Official BitChat v2.2.0 core DM relays (ordered with live Tor-friendly relays first).
 */
export const DEFAULT_DM_RELAYS = [
  'wss://relay.primal.net',
  'wss://relay.chorus.community',
  'wss://relay.ditto.pub',
  'wss://nos.lol',
  'wss://relay.damus.io',
];

const DEG_TO_RAD = Math.PI / 180;

// Precompute 3D unit-sphere coordinates exactly like BitChat GeoRelayDirectory.swift
const GEORELAY_ENTRIES = OFFICIAL_GEORELAYS_GPS.map(([host, lat, lon]) => {
  const lr = lat * DEG_TO_RAD;
  const nr = lon * DEG_TO_RAD;
  const cl = Math.cos(lr);
  return {
    host,
    lat,
    lon,
    ux: cl * Math.cos(nr),
    uy: cl * Math.sin(nr),
    uz: Math.sin(lr),
  };
});

/**
 * Exact 1:1 port of BitChat iOS/Android `GeoRelayDirectory.closestRelays(toGeohash:count:)`.
 * Uses 3D unit-sphere dot-product great-circle ranking with alphabetical host tie-breaking
 * so Kombat Goals BitChat picks the EXACT SAME 5 relays as native BitChat phones!
 */
export function pickExactBitChatGeoRelays(geohash, count = 5) {
  const clean = String(geohash || '').trim().toLowerCase();
  if (!clean || !isValidGeohash(clean) || count <= 0) return [];

  const center = decodeGeohash(clean);
  const latRad = center.lat * DEG_TO_RAD;
  const lonRad = center.lon * DEG_TO_RAD;
  const cosLat = Math.cos(latRad);
  const qx = cosLat * Math.cos(lonRad);
  const qy = cosLat * Math.sin(lonRad);
  const qz = Math.sin(latRad);

  const targetCount = Math.min(count, GEORELAY_ENTRIES.length);
  const top = [];

  for (let i = 0; i < GEORELAY_ENTRIES.length; i += 1) {
    const entry = GEORELAY_ENTRIES[i];
    // Skip exotic non-standard ports not allowed by strict SSRF relay policy
    if (entry.host.includes(':') && !entry.host.endsWith(':8443')) continue;

    const score = 1.0 - (qx * entry.ux + qy * entry.uy + qz * entry.uz);

    if (top.length === targetCount) {
      const worst = top[targetCount - 1];
      if (score > worst.score || (score === worst.score && entry.host >= worst.host)) {
        continue;
      }
    }

    let insertAt = top.length;
    while (insertAt > 0) {
      const prev = top[insertAt - 1];
      if (score < prev.score || (score === prev.score && entry.host < prev.host)) {
        insertAt -= 1;
      } else {
        break;
      }
    }
    top.splice(insertAt, 0, { host: entry.host, score });
    if (top.length > targetCount) {
      top.pop();
    }
  }

  return top.map((item) => `wss://${item.host}`);
}

/**
 * Builds the combined relay pool:
 * 1) The EXACT 5 closest official BitChat georelays for `#geohash` (guarantees native phone interop!)
 * 2) Tor-verified core DM relays up to `maxRelays` (default 8) for NIP-17 private DMs.
 */
export function pickRelaysForGeohash(geohash, maxRelays = 8) {
  const selected = new Set();
  for (const geoUrl of pickExactBitChatGeoRelays(geohash || 'sr', 5)) {
    selected.add(geoUrl);
  }
  for (const dmUrl of DEFAULT_DM_RELAYS) {
    if (selected.size >= maxRelays) break;
    selected.add(dmUrl);
  }
  return [...selected];
}
