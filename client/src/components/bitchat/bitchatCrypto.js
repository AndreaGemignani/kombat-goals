import {
  finalizeEvent,
  generateSecretKey,
  getPublicKey,
  verifyEvent,
} from 'nostr-tools';
import { decode as nip19Decode, npubEncode, nsecEncode } from 'nostr-tools/nip19';
import { unwrapEvent, wrapEvent } from 'nostr-tools/nip59';

/**
 * 100% Client-Side BitChat v2.2.0 Cryptography & Daily HKDF Ratchet Engine.
 * - Standard BitChat NIP-17 / NIP-44 v2 / NIP-59 Gift Wrap (Kind 1059) with 48h timestamp fuzzing.
 * - Standard BitChat Geohash Ephemeral Messages (Kind 20000) & Presence (Kind 20001).
 * - Daily HKDF-SHA256 Ratchet + AES-256-GCM inner encryption for true daily Forward Secrecy
 *   on private Kombat Lab chats (one-time invite handshake, automatic daily key advancement).
 * - Zero private keys or plaintext ever leave the browser.
 */

export const EVENT_KIND_DM_RUMOR = 14;
export const EVENT_KIND_SEAL = 13;
export const EVENT_KIND_GIFT_WRAP = 1059;
export const EVENT_KIND_DELETION = 5;
export const EVENT_KIND_GEOHASH_MSG = 20000;
export const EVENT_KIND_GEOHASH_PRESENCE = 20001;

export const RATCHET_PREFIX = 'kg-ratchet:v1:';
export const INVITE_PREFIX = 'kgbc1:';
export const GEO_PANIC_TAG = 'kg-room-panic';
export const DM_PANIC_PREFIX = '__kg_panic_wipe__:v1:';
export const DM_CLEAR_PREFIX = '__kg_dm_clear__:v1:';
export const ROOM_PACKET_PREFIX = '__kg_room__:v1:';
export const GIFT_WRAP_LOOKBACK_SEC = 3 * 24 * 60 * 60; // 72h (> 48h NIP-59 fuzzing window)
export const RATCHET_GRACE_MS = 3 * 60 * 60 * 1000; // 3h midnight boundary grace window

const utf8Enc = new TextEncoder();
const utf8Dec = new TextDecoder();

// =========================================================================
// Pure Byte / Hex / Base64URL Helpers (Browser + Node 24 compatible)
// =========================================================================

export function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex) {
  const clean = String(hex || '').trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(clean) || clean.length % 2 !== 0) {
    throw new Error('Esadecimale non valido');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(b64u) {
  const padded = String(b64u || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(String(b64u || '').length / 4) * 4, '=');
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function randomBytes(len) {
  const buf = new Uint8Array(len);
  globalThis.crypto.getRandomValues(buf);
  return buf;
}

// =========================================================================
// Identity Management (secp256k1 + NIP-19 npub / nsec)
// =========================================================================

export function shortFingerprint(pkHex) {
  const clean = String(pkHex || '').toLowerCase();
  if (clean.length < 12) return clean;
  return `${clean.slice(0, 6)}:${clean.slice(-4)}`;
}

export function buildIdentityFromSecretBytes(skBytes) {
  if (!(skBytes instanceof Uint8Array) || skBytes.length !== 32) {
    throw new Error('Chiave segreta deve essere di 32 byte');
  }
  const skHex = bytesToHex(skBytes);
  const pkHex = getPublicKey(skBytes);
  return {
    skHex,
    pkHex,
    npub: npubEncode(pkHex),
    nsec: nsecEncode(skBytes),
    fingerprint: shortFingerprint(pkHex),
  };
}

export function generateIdentity() {
  const skBytes = generateSecretKey();
  return buildIdentityFromSecretBytes(skBytes);
}

export function identityFromSecret(nsecOrHex) {
  const raw = String(nsecOrHex || '').trim();
  if (!raw) throw new Error('Inserisci una chiave nsec1... o esadecimale');
  if (raw.toLowerCase().startsWith('nsec1')) {
    const decoded = nip19Decode(raw);
    if (decoded.type !== 'nsec' || !(decoded.data instanceof Uint8Array)) {
      throw new Error('Chiave nsec non valida');
    }
    return buildIdentityFromSecretBytes(decoded.data);
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return buildIdentityFromSecretBytes(hexToBytes(raw));
  }
  throw new Error('Formato chiave privata non riconosciuto (usa nsec1... o 64 hex)');
}

export function parsePublicKey(npubOrHex) {
  const raw = String(npubOrHex || '').trim();
  if (!raw) throw new Error('Chiave pubblica mancante');
  if (raw.toLowerCase().startsWith('npub1')) {
    const decoded = nip19Decode(raw);
    if (decoded.type !== 'npub' || typeof decoded.data !== 'string') {
      throw new Error('Formato npub non valido');
    }
    return { pkHex: decoded.data.toLowerCase(), npub: npubEncode(decoded.data.toLowerCase()) };
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    const pkHex = raw.toLowerCase();
    return { pkHex, npub: npubEncode(pkHex) };
  }
  throw new Error('Chiave pubblica non valida (usa npub1... o 64 hex)');
}

// =========================================================================
// BitChat NIP-17 / NIP-44 v2 / NIP-59 Gift Wrap (48h past timestamp fuzzing)
// =========================================================================

export function createGiftWrappedDm(senderSkHex, recipientPkHex, content, { realTimestampSec, replyToId } = {}) {
  const skBytes = hexToBytes(senderSkHex);
  const targetPk = String(recipientPkHex || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(targetPk)) {
    throw new Error('Destinatario pubkey non valido');
  }

  const tags = [['p', targetPk]];
  if (replyToId) {
    tags.push(['e', String(replyToId)]);
  }

  const rumorTemplate = {
    kind: EVENT_KIND_DM_RUMOR,
    created_at: Number.isFinite(realTimestampSec) ? Math.floor(realTimestampSec) : Math.floor(Date.now() / 1000),
    tags,
    content: String(content || ''),
  };

  // wrapEvent internally builds unsigned rumor -> NIP-44 v2 Seal (kind 13, -48h fuzzed) ->
  // ephemeral-key NIP-44 v2 Gift Wrap (kind 1059, -48h fuzzed, tag [["p", targetPk]]).
  const giftWrap = wrapEvent(rumorTemplate, skBytes, targetPk);
  return giftWrap;
}

export function unwrapGiftWrappedDm(giftWrapEvent, recipientSkHex) {
  if (!giftWrapEvent || giftWrapEvent.kind !== EVENT_KIND_GIFT_WRAP) {
    throw new Error('Evento non è un Gift Wrap NIP-59 (kind 1059)');
  }
  if (!verifyEvent(giftWrapEvent)) {
    throw new Error('Firma Gift Wrap non valida');
  }
  const skBytes = hexToBytes(recipientSkHex);
  const rumor = unwrapEvent(giftWrapEvent, skBytes);
  return {
    id: rumor.id || giftWrapEvent.id,
    kind: rumor.kind,
    senderPubkey: String(rumor.pubkey || '').toLowerCase(),
    createdAt: Number(rumor.created_at || Math.floor(Date.now() / 1000)),
    content: String(rumor.content || ''),
    tags: Array.isArray(rumor.tags) ? rumor.tags : [],
    wrapId: giftWrapEvent.id,
    wrapCreatedAt: giftWrapEvent.created_at,
  };
}

// =========================================================================
// Daily HKDF-SHA256 Ratchet (True Daily Forward Secrecy for Private Chats)
// =========================================================================

export function getUtcDayIndex(nowMs = Date.now()) {
  return Math.floor(nowMs / 86400000);
}

async function hkdfStepDayKey(currentKeyBytes, targetDayIndex) {
  const subtle = globalThis.crypto.subtle;
  const baseKey = await subtle.importKey('raw', currentKeyBytes, 'HKDF', false, ['deriveBits']);
  const derived = await subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: utf8Enc.encode('kombat-bitchat-daily-ratchet-salt-v1'),
      info: utf8Enc.encode(`day:${targetDayIndex}`),
    },
    baseKey,
    256
  );
  return new Uint8Array(derived);
}

/**
 * Creates a Daily HKDF Ratchet Private Room invite (`kgbc1:...`, v2).
 * Works seamlessly for 2-person private DMs AND small private E2EE groups (3, 4, 5+ people):
 * anyone pasting the same invite joins the exact same encrypted room and auto-syncs roster!
 * When exporting an invite for an existing room on day D, only day D's key is exported
 * (past days' keys are never exposed -> full Forward Secrecy!).
 */
export function createRatchetInvite(
  identity,
  nickname = '',
  nowMs = Date.now(),
  { roomName = '', existingRoomId = null, existingRatchet = null, existingPeers = [] } = {}
) {
  const day = existingRatchet ? existingRatchet.day : getUtcDayIndex(nowMs);
  const keyB64 = existingRatchet ? existingRatchet.keyB64 : bytesToBase64Url(randomBytes(32));
  const roomId = existingRoomId || bytesToHex(randomBytes(6));
  const cleanName = String(roomName || '').trim().slice(0, 28) || `Stanza #${roomId.slice(0, 4)}`;

  const peerSet = new Set([identity.pkHex]);
  for (const pk of existingPeers || []) {
    if (typeof pk === 'string' && /^[0-9a-f]{64}$/i.test(pk)) {
      peerSet.add(pk.toLowerCase());
    }
    if (peerSet.size >= 12) break;
  }

  // Use v: 1 for full backward compatibility with any cached client while carrying v2 multi-member fields (roomId, name, peers)
  const payload = {
    v: 1,
    id: roomId,
    roomId,
    name: cleanName,
    npub: identity.npub,
    nick: String(nickname || '').trim().slice(0, 24),
    peers: [...peerSet],
    key: keyB64,
    day,
  };
  const inviteCode = `${INVITE_PREFIX}${bytesToBase64Url(utf8Enc.encode(JSON.stringify(payload)))}`;
  const ratchet = existingRatchet
    ? { ...existingRatchet }
    : {
        version: 1,
        day,
        keyB64,
        prevDay: null,
        prevKeyB64: null,
        prevExpiresAt: 0,
      };
  return { roomId, inviteId: roomId, roomName: cleanName, inviteCode, ratchet };
}

/**
 * Encodes / parses structured E2EE private room packets (encrypted inside Daily HKDF Ratchet + NIP-59).
 */
export function encodeRoomPacket(packet) {
  return `${ROOM_PACKET_PREFIX}${JSON.stringify(packet)}`;
}

export function parseRoomPacket(rawText) {
  const str = String(rawText || '');
  if (!str.startsWith(ROOM_PACKET_PREFIX)) return null;
  try {
    const obj = JSON.parse(str.slice(ROOM_PACKET_PREFIX.length));
    if (!obj || typeof obj !== 'object' || typeof obj.t !== 'string' || typeof obj.r !== 'string') {
      return null;
    }
    return obj;
  } catch {
    return null;
  }
}

/**
 * Parses either a Kombat BitChat Private Room / Daily Ratchet invite (`kgbc1:...`, v1 or v2)
 * OR a standard `npub1...` (1:1 BitChat native NIP-17 contact).
 */
export function parseContactInviteOrNpub(rawInput) {
  const raw = String(rawInput || '').trim();
  if (!raw) throw new Error('Incolla un codice invito kgbc1:... o un npub1...');

  // Extract kgbc1:... even if pasted with surrounding text or line breaks from WhatsApp/Telegram!
  const lowerIdx = raw.toLowerCase().indexOf(INVITE_PREFIX);
  if (lowerIdx !== -1) {
    const afterPrefix = raw.slice(lowerIdx + INVITE_PREFIX.length);
    const lines = afterPrefix.split(/\r?\n/);
    const firstLine = lines[0].trim();
    const firstParts = firstLine.split(/\s+/);
    let encoded = firstParts[0].replace(/[^A-Za-z0-9_+\-/=]/g, '');
    // If first line had no trailing words, continue joining wrapped base64url continuation lines
    if (firstParts.length === 1) {
      for (let i = 1; i < lines.length; i += 1) {
        const seg = lines[i].trim();
        if (!seg || !/^[A-Za-z0-9_+\-/=]+$/.test(seg)) break;
        encoded += seg;
      }
    }
    if (!encoded) {
      throw new Error('Codice invito BitChat incompleto: riprova a copiarlo per intero.');
    }
    let data;
    try {
      data = JSON.parse(utf8Dec.decode(base64UrlToBytes(encoded)));
    } catch {
      throw new Error('Codice invito BitChat corrotto o troncato: copialo usando il pulsante "Copia Invito".');
    }
    const parsedDay = Number(data?.day);
    if (
      !data ||
      (data.v !== undefined && data.v !== 1 && data.v !== 2) ||
      !data.npub ||
      !data.key ||
      !Number.isInteger(parsedDay)
    ) {
      throw new Error('Campi mancanti nel codice invito Ratchet');
    }
    const { pkHex, npub } = parsePublicKey(data.npub);
    const keyBytes = base64UrlToBytes(String(data.key).replace(/\s+/g, ''));
    if (keyBytes.length !== 32) {
      throw new Error('Chiave Ratchet nell invito non valida');
    }
    const roomId =
      typeof data.roomId === 'string' && data.roomId.trim()
        ? data.roomId.trim().slice(0, 24)
        : typeof data.id === 'string' && data.id.trim()
          ? data.id.trim().slice(0, 24)
          : pkHex.slice(0, 12);

    const peers = new Set([pkHex]);
    if (Array.isArray(data.peers)) {
      for (const p of data.peers) {
        if (typeof p === 'string' && /^[0-9a-f]{64}$/i.test(p)) {
          peers.add(p.toLowerCase());
        }
        if (peers.size >= 12) break;
      }
    }

    const nick = String(data.nick || '').trim().slice(0, 24);
    const roomName = String(data.name || '').trim().slice(0, 28) || nick || `Stanza #${roomId.slice(0, 4)}`;

    return {
      mode: 'ratchet',
      roomId,
      inviteId: roomId,
      roomName,
      pkHex,
      npub,
      nick,
      peers: [...peers],
      ratchet: {
        version: 1,
        day: parsedDay,
        keyB64: String(data.key).replace(/\s+/g, ''),
        prevDay: null,
        prevKeyB64: null,
        prevExpiresAt: 0,
      },
    };
  }

  // Also extract npub1... cleanly if pasted with extra whitespace/text
  const npubMatch = /npub1[02-9ac-hj-np-z]{20,}/i.exec(raw);
  const { pkHex, npub } = parsePublicKey(npubMatch ? npubMatch[0] : raw.replace(/\s+/g, ''));
  return {
    mode: 'nip17',
    roomId: null,
    roomName: '',
    pkHex,
    npub,
    nick: '',
    peers: [pkHex],
    ratchet: null,
  };
}

/**
 * Advances a Daily HKDF Ratchet forward to `targetDay` in a strictly one-way manner.
 * Old keys are destroyed permanently (only 1 immediate previous day key may remain
 * briefly during the short midnight grace window unless `purgeGrace` is true).
 */
export async function advanceRatchetToDay(
  ratchet,
  targetDay,
  { nowMs = Date.now(), graceMs = RATCHET_GRACE_MS, purgeGrace = false } = {}
) {
  if (!ratchet || !ratchet.keyB64 || !Number.isInteger(ratchet.day)) {
    throw new Error('Stato ratchet non valido');
  }

  let currentDay = ratchet.day;
  let currentKey = base64UrlToBytes(ratchet.keyB64);
  let prevDay = ratchet.prevDay ?? null;
  let prevKeyB64 = ratchet.prevKeyB64 ?? null;
  let prevExpiresAt = Number(ratchet.prevExpiresAt || 0);

  if (targetDay > currentDay) {
    const steps = targetDay - currentDay;
    if (steps > 3650) {
      throw new Error('Salto giorni ratchet troppo ampio');
    }
    let lastDayBeforeTarget = null;
    let lastKeyBeforeTarget = null;
    for (let d = currentDay + 1; d <= targetDay; d += 1) {
      if (d === targetDay) {
        lastDayBeforeTarget = d - 1;
        lastKeyBeforeTarget = currentKey;
      }
      const nextKey = await hkdfStepDayKey(currentKey, d);
      // Zero previous buffer in memory if not retained for short grace
      if (d < targetDay) {
        currentKey.fill(0);
      }
      currentKey = nextKey;
    }
    currentDay = targetDay;

    if (!purgeGrace && steps === 1 && graceMs > 0 && lastKeyBeforeTarget) {
      prevDay = lastDayBeforeTarget;
      prevKeyB64 = bytesToBase64Url(lastKeyBeforeTarget);
      prevExpiresAt = nowMs + graceMs;
      lastKeyBeforeTarget.fill(0);
    } else {
      if (lastKeyBeforeTarget) lastKeyBeforeTarget.fill(0);
      prevDay = null;
      prevKeyB64 = null;
      prevExpiresAt = 0;
    }
  }

  // Expire or explicitly purge grace key (e.g., at 23:59 Auto-Wipe!)
  if (purgeGrace || (prevKeyB64 && nowMs > prevExpiresAt)) {
    prevDay = null;
    prevKeyB64 = null;
    prevExpiresAt = 0;
  }

  const nextKeyB64 = bytesToBase64Url(currentKey);
  currentKey.fill(0);

  return {
    version: 1,
    day: currentDay,
    keyB64: nextKeyB64,
    prevDay,
    prevKeyB64,
    prevExpiresAt,
  };
}

export async function encryptRatchetPayload(ratchet, plaintext, { nowMs = Date.now() } = {}) {
  const today = getUtcDayIndex(nowMs);
  const updated = await advanceRatchetToDay(ratchet, Math.max(ratchet.day, today), { nowMs });
  const keyBytes = base64UrlToBytes(updated.keyB64);
  const aesKey = await globalThis.crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']);
  keyBytes.fill(0);

  const iv = randomBytes(12);
  const aad = utf8Enc.encode(`${RATCHET_PREFIX}${updated.day}`);
  const ctBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: aad },
    aesKey,
    utf8Enc.encode(String(plaintext || ''))
  );

  const payload = `${RATCHET_PREFIX}${updated.day}:${bytesToBase64Url(iv)}:${bytesToBase64Url(new Uint8Array(ctBuf))}`;
  return { payload, day: updated.day, ratchet: updated };
}

export async function decryptRatchetPayload(ratchet, rawContent, { nowMs = Date.now() } = {}) {
  const str = String(rawContent || '');
  if (!str.startsWith(RATCHET_PREFIX)) {
    return { ok: true, isRatchet: false, plaintext: str, ratchet };
  }
  if (!ratchet) {
    return {
      ok: false,
      isRatchet: true,
      error: 'Messaggio protetto da Daily Ratchet: importa l invito condiviso con questo contatto per leggerlo.',
      ratchet: null,
    };
  }

  const rest = str.slice(RATCHET_PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 3) {
    return { ok: false, isRatchet: true, error: 'Payload Ratchet malformato.', ratchet };
  }

  const msgDay = Number(parts[0]);
  if (!Number.isInteger(msgDay) || msgDay < 0) {
    return { ok: false, isRatchet: true, error: 'Indice giorno Ratchet non valido.', ratchet };
  }

  let updated = ratchet;
  if (msgDay > updated.day) {
    updated = await advanceRatchetToDay(updated, msgDay, { nowMs });
  } else {
    // Also clean expired grace key if time passed
    updated = await advanceRatchetToDay(updated, updated.day, { nowMs });
  }

  let keyB64ToUse = null;
  if (msgDay === updated.day) {
    keyB64ToUse = updated.keyB64;
  } else if (msgDay === updated.prevDay && updated.prevKeyB64 && nowMs <= updated.prevExpiresAt) {
    keyB64ToUse = updated.prevKeyB64;
  } else {
    return {
      ok: false,
      isRatchet: true,
      expired: true,
      error: '🔒 Chiave del giorno precedente già distrutta (Forward Secrecy attiva).',
      ratchet: updated,
    };
  }

  try {
    const keyBytes = base64UrlToBytes(keyB64ToUse);
    const aesKey = await globalThis.crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt']);
    keyBytes.fill(0);
    const iv = base64UrlToBytes(parts[1]);
    const ct = base64UrlToBytes(parts[2]);
    const aad = utf8Enc.encode(`${RATCHET_PREFIX}${msgDay}`);
    const ptBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: aad },
      aesKey,
      ct
    );
    return {
      ok: true,
      isRatchet: true,
      day: msgDay,
      plaintext: utf8Dec.decode(ptBuf),
      ratchet: updated,
    };
  } catch {
    return {
      ok: false,
      isRatchet: true,
      error: 'Decifratura Ratchet fallita (chiave diversa o messaggio alterato).',
      ratchet: updated,
    };
  }
}

// =========================================================================
// BitChat Geohash Ephemeral Events (Kind 20000 & Kind 20001)
// =========================================================================

export function createGeohashMessageEvent(senderSkHex, geohash, content, { nickname = '', teleported = false } = {}) {
  const skBytes = hexToBytes(senderSkHex);
  const cleanGeo = String(geohash || 'sr').trim().toLowerCase();
  const tags = [['g', cleanGeo]];
  const cleanNick = String(nickname || '').trim().slice(0, 24);
  if (cleanNick) tags.push(['n', cleanNick]);
  if (teleported) tags.push(['t', 'teleport']);

  return finalizeEvent(
    {
      kind: EVENT_KIND_GEOHASH_MSG,
      created_at: Math.floor(Date.now() / 1000),
      tags,
      content: String(content || '').slice(0, 2000),
    },
    skBytes
  );
}

export function createGeohashPresenceEvent(senderSkHex, geohash) {
  const skBytes = hexToBytes(senderSkHex);
  const cleanGeo = String(geohash || 'sr').trim().toLowerCase();
  return finalizeEvent(
    {
      kind: EVENT_KIND_GEOHASH_PRESENCE,
      created_at: Math.floor(Date.now() / 1000),
      tags: [['g', cleanGeo]],
      content: '',
    },
    skBytes
  );
}

/**
 * Signed ephemeral Kind 20000 global room-wipe signal for Kombat Goals BitChat peers.
 * Uses empty content so native BitChat phone apps cleanly ignore it without showing noise.
 */
export function createGeohashPanicEvent(senderSkHex, geohash) {
  const skBytes = hexToBytes(senderSkHex);
  const cleanGeo = String(geohash || 'sr').trim().toLowerCase();
  return finalizeEvent(
    {
      kind: EVENT_KIND_GEOHASH_MSG,
      created_at: Math.floor(Date.now() / 1000),
      tags: [
        ['g', cleanGeo],
        ['t', GEO_PANIC_TAG],
      ],
      content: '',
    },
    skBytes
  );
}

/**
 * NIP-09 Event Deletion Request (Kind 5) asking compliant Nostr relays to purge published event IDs.
 */
export function createDeletionEvent(senderSkHex, eventIds = []) {
  const cleanIds = (eventIds || []).filter((id) => typeof id === 'string' && /^[0-9a-f]{64}$/i.test(id)).slice(-50);
  if (cleanIds.length === 0) return null;
  const skBytes = hexToBytes(senderSkHex);
  return finalizeEvent(
    {
      kind: EVENT_KIND_DELETION,
      created_at: Math.floor(Date.now() / 1000),
      tags: cleanIds.map((id) => ['e', id]),
      content: '',
    },
    skBytes
  );
}

export function parseGeohashEvent(ev) {
  if (!ev || (ev.kind !== EVENT_KIND_GEOHASH_MSG && ev.kind !== EVENT_KIND_GEOHASH_PRESENCE)) {
    return null;
  }
  if (!verifyEvent(ev)) return null;
  const tags = Array.isArray(ev.tags) ? ev.tags : [];
  const geoTag = tags.find((t) => Array.isArray(t) && t[0] === 'g' && t[1]);
  const nickTag = tags.find((t) => Array.isArray(t) && t[0] === 'n' && t[1]);
  const teleportTag = tags.find((t) => Array.isArray(t) && t[0] === 't' && t[1] === 'teleport');
  const panicTag = tags.find((t) => Array.isArray(t) && t[0] === 't' && t[1] === GEO_PANIC_TAG);
  if (!geoTag) return null;

  return {
    id: ev.id,
    kind: ev.kind,
    geohash: String(geoTag[1]).toLowerCase(),
    pubkey: String(ev.pubkey || '').toLowerCase(),
    npub: npubEncode(String(ev.pubkey || '').toLowerCase()),
    nickname: nickTag ? String(nickTag[1]).slice(0, 24) : shortFingerprint(ev.pubkey),
    teleported: Boolean(teleportTag),
    isRoomPanic: Boolean(panicTag && ev.kind === EVENT_KIND_GEOHASH_MSG),
    content: String(ev.content || ''),
    createdAt: Number(ev.created_at || Math.floor(Date.now() / 1000)),
  };
}

// =========================================================================
// Encrypted Local Backup (PBKDF2-SHA256 210k + AES-256-GCM)
// =========================================================================

export async function encryptBackupBundle(dataObj, passphrase) {
  const pass = String(passphrase || '');
  if (pass.length < 6) throw new Error('Usa una passphrase di almeno 6 caratteri');
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const baseKey = await globalThis.crypto.subtle.importKey('raw', utf8Enc.encode(pass), 'PBKDF2', false, [
    'deriveKey',
  ]);
  const aesKey = await globalThis.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const ctBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    utf8Enc.encode(JSON.stringify(dataObj))
  );
  return {
    format: 'kombat-bitchat-backup-v1',
    kdf: 'PBKDF2-SHA256-210000',
    salt: bytesToBase64Url(salt),
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(new Uint8Array(ctBuf)),
    exportedAt: new Date().toISOString(),
  };
}

export async function decryptBackupBundle(bundle, passphrase) {
  if (!bundle || bundle.format !== 'kombat-bitchat-backup-v1') {
    throw new Error('Formato file di backup non riconosciuto');
  }
  const pass = String(passphrase || '');
  const salt = base64UrlToBytes(bundle.salt);
  const iv = base64UrlToBytes(bundle.iv);
  const ct = base64UrlToBytes(bundle.ciphertext);
  const baseKey = await globalThis.crypto.subtle.importKey('raw', utf8Enc.encode(pass), 'PBKDF2', false, [
    'deriveKey',
  ]);
  const aesKey = await globalThis.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  try {
    const ptBuf = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ct);
    return JSON.parse(utf8Dec.decode(ptBuf));
  } catch {
    throw new Error('Passphrase errata o backup danneggiato');
  }
}

// =========================================================================
// 23:59 Local Daily Auto-Wipe Scheduler Helper
// =========================================================================

export function getLocalDayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function msUntilNext2359(now = new Date()) {
  const target = new Date(now);
  target.setHours(23, 59, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  return Math.max(1000, target.getTime() - now.getTime());
}

export function formatCountdownHhMm(ms) {
  const totalMin = Math.max(0, Math.ceil(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}
