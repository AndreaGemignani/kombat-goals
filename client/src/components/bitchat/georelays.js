import { decodeGeohash, haversineKm } from './geohash.js';

/**
 * Official BitChat v2.2.0 default DM relays + Tor-verified georelays
 * from permissionlesstech/bitchat (NostrRelayManager.swift & relays/online_relays_gps.csv).
 * Ordered with live Tor-friendly relays first so Strict Tor gets immediate multi-relay delivery.
 */
export const DEFAULT_DM_RELAYS = [
  'wss://relay.primal.net',
  'wss://relay.chorus.community',
  'wss://relay.ditto.pub',
  'wss://nos.lol',
  'wss://relay.damus.io',
];

export const CURATED_GEORELAYS = [
  { url: 'wss://relay.primal.net', lat: 43.65, lon: -79.38, region: 'Global / BitChat Core (Tor OK)' },
  { url: 'wss://relay.chorus.community', lat: 50.11, lon: 8.68, region: 'EU-DE / BitChat Geo (Tor OK)' },
  { url: 'wss://relay.ditto.pub', lat: 43.65, lon: -79.38, region: 'NA-CA / BitChat Geo (Tor OK)' },
  { url: 'wss://nos.lol', lat: 50.11, lon: 8.68, region: 'EU-DE / BitChat Core' },
  { url: 'wss://relay.damus.io', lat: 43.65, lon: -79.38, region: 'Global / BitChat Core' },
  { url: 'wss://offchain.pub', lat: 39.16, lon: -94.57, region: 'US / BitChat Core' },
  { url: 'wss://nostr.pbfs.io', lat: 50.47, lon: 12.37, region: 'EU-DE' },
  { url: 'wss://relay.wisp.talk', lat: 49.45, lon: 11.07, region: 'EU-DE' },
  { url: 'wss://relay.edufeed.org', lat: 49.45, lon: 11.07, region: 'EU-DE' },
  { url: 'wss://relay.gorrdy.cz', lat: 50.11, lon: 8.68, region: 'EU-CZ' },
  { url: 'wss://relay.satsmarkt.club', lat: 52.37, lon: 4.9, region: 'EU-NL' },
  { url: 'wss://relay.reckless.plebeian.app', lat: 51.51, lon: -0.13, region: 'EU-UK' },
  { url: 'wss://relay.veganostr.com', lat: 60.17, lon: 24.94, region: 'EU-FI' },
];

/**
 * Picks nearest georelays to a geohash while preserving Tor-verified BitChat core relays
 * for reliable DM + Geohash cross-delivery even under Strict Tor.
 */
export function pickRelaysForGeohash(geohash, maxRelays = 5) {
  const { lat, lon } = decodeGeohash(geohash || 'sr');
  const sorted = [...CURATED_GEORELAYS]
    .map((r) => ({ ...r, distKm: haversineKm(lat, lon, r.lat, r.lon) }))
    .sort((a, b) => a.distKm - b.distKm);

  const selected = new Set();
  for (const core of DEFAULT_DM_RELAYS.slice(0, 4)) {
    selected.add(core);
  }
  for (const r of sorted) {
    if (selected.size >= maxRelays) break;
    selected.add(r.url);
  }
  return [...selected];
}
