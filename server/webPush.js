import crypto from 'node:crypto';
import { db } from './db.js';

// ============================================================================
// KOMBAT GOALS — ZERO-DEPENDENCY NATIVE WEB PUSH ENGINE (RFC 8291 + RFC 8292)
// Pure Node.js `node:crypto` VAPID ES256 + aes128gcm encryption.
// Works natively with Apple APNs (iOS 16.4+ PWA), Google FCM (Chrome/Android)
// and Mozilla Autopush (Firefox) at €0 cost and zero external packages!
// ============================================================================

let vapidState = {
  publicKey: null,
  privateKeyObj: null,
  subject: process.env.VAPID_SUBJECT || 'mailto:alerts@kombat-goals.app',
};

function toBase64Url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function fromBase64Url(str) {
  return Buffer.from(String(str || ''), 'base64url');
}

export function generateVapidKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const pubJwk = publicKey.export({ format: 'jwk' });
  const rawPub = Buffer.concat([
    Buffer.from([0x04]),
    fromBase64Url(pubJwk.x),
    fromBase64Url(pubJwk.y),
  ]);
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  return {
    publicKey: toBase64Url(rawPub),
    privatePem,
    privateKeyObj: privateKey,
  };
}

function loadPrivateKeyFromEnvOrPem(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  if (clean.includes('BEGIN PRIVATE KEY') || clean.includes('BEGIN EC PRIVATE KEY')) {
    return crypto.createPrivateKey(clean);
  }
  // Support raw base64url 32-byte VAPID private key (standard `web-push` format) paired with VAPID_PUBLIC_KEY
  const pubRaw = fromBase64Url(process.env.VAPID_PUBLIC_KEY || '');
  if (pubRaw.length === 65 && pubRaw[0] === 0x04) {
    const jwk = {
      kty: 'EC',
      crv: 'P-256',
      x: toBase64Url(pubRaw.subarray(1, 33)),
      y: toBase64Url(pubRaw.subarray(33, 65)),
      d: clean,
    };
    return crypto.createPrivateKey({ key: jwk, format: 'jwk' });
  }
  return null;
}

export async function initWebPush() {
  try {
    if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
      const privObj = loadPrivateKeyFromEnvOrPem(process.env.VAPID_PRIVATE_KEY);
      if (privObj) {
        vapidState = {
          publicKey: process.env.VAPID_PUBLIC_KEY.trim(),
          privateKeyObj: privObj,
          subject: process.env.VAPID_SUBJECT || 'mailto:alerts@kombat-goals.app',
        };
        return true;
      }
    }

    const pubRow = await db.get("SELECT value FROM app_settings WHERE key = 'vapid_public_key'");
    const privRow = await db.get("SELECT value FROM app_settings WHERE key = 'vapid_private_pem'");
    if (pubRow?.value && privRow?.value) {
      vapidState = {
        publicKey: pubRow.value,
        privateKeyObj: crypto.createPrivateKey(privRow.value),
        subject: process.env.VAPID_SUBJECT || 'mailto:alerts@kombat-goals.app',
      };
      return true;
    }

    const generated = generateVapidKeyPair();
    await db.run(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      ['vapid_public_key', generated.publicKey]
    ).catch(async () => {
      await db.run('DELETE FROM app_settings WHERE key = ?', ['vapid_public_key']);
      await db.run('INSERT INTO app_settings (key, value) VALUES (?, ?)', ['vapid_public_key', generated.publicKey]);
    });
    await db.run(
      'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      ['vapid_private_pem', generated.privatePem]
    ).catch(async () => {
      await db.run('DELETE FROM app_settings WHERE key = ?', ['vapid_private_pem']);
      await db.run('INSERT INTO app_settings (key, value) VALUES (?, ?)', ['vapid_private_pem', generated.privatePem]);
    });

    vapidState = {
      publicKey: generated.publicKey,
      privateKeyObj: generated.privateKeyObj,
      subject: process.env.VAPID_SUBJECT || 'mailto:alerts@kombat-goals.app',
    };
    console.log('[PUSH] Generated and persisted permanent VAPID P-256 keypair');
    return true;
  } catch (err) {
    console.error('[PUSH] Failed to initialize VAPID:', err.message);
    return false;
  }
}

export function getVapidPublicKey() {
  return vapidState.publicKey || null;
}

export function buildVapidAuthHeader(endpoint, customVapid = vapidState) {
  if (!customVapid?.publicKey || !customVapid?.privateKeyObj) {
    throw new Error('VAPID keys not initialized');
  }
  const url = new URL(endpoint);
  const aud = `${url.protocol}//${url.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;

  const headerB64 = toBase64Url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const payloadB64 = toBase64Url(JSON.stringify({ aud, exp, sub: customVapid.subject }));
  const signingInput = `${headerB64}.${payloadB64}`;

  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key: customVapid.privateKeyObj,
    dsaEncoding: 'ieee-p1363',
  });
  const jwt = `${signingInput}.${toBase64Url(signature)}`;
  return `vapid t=${jwt}, k=${customVapid.publicKey}`;
}

// RFC 8291 (aes128gcm) encryption for Web Push payload
export function encryptWebPushPayload(payloadObj, p256dhB64Url, authB64Url) {
  const plaintext = Buffer.from(typeof payloadObj === 'string' ? payloadObj : JSON.stringify(payloadObj), 'utf8');
  const uaPublic = fromBase64Url(p256dhB64Url);
  const authSecret = fromBase64Url(authB64Url);

  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error('Invalid subscription p256dh public key');
  }
  if (authSecret.length !== 16) {
    throw new Error('Invalid subscription auth secret');
  }

  const asEcdh = crypto.createECDH('prime256v1');
  asEcdh.generateKeys();
  const asPublic = asEcdh.getPublicKey(); // 65 bytes uncompressed
  const sharedSecret = asEcdh.computeSecret(uaPublic);

  const salt = crypto.randomBytes(16);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPublic, asPublic]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));

  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12));

  const record = Buffer.concat([plaintext, Buffer.from([0x02])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([cipher.update(record), cipher.final(), cipher.getAuthTag()]);

  const rsBuf = Buffer.alloc(4);
  rsBuf.writeUInt32BE(4096, 0);
  const header = Buffer.concat([salt, rsBuf, Buffer.from([asPublic.length]), asPublic]);
  return Buffer.concat([header, encrypted]);
}

export async function savePushSubscription(userId, sub) {
  const endpoint = String(sub?.endpoint || '').trim();
  const p256dh = String(sub?.keys?.p256dh || '').trim();
  const auth = String(sub?.keys?.auth || '').trim();
  if (!endpoint || !p256dh || !auth) {
    throw new Error('Dati iscrizione notifiche push incompleti.');
  }
  try {
    new URL(endpoint);
  } catch {
    throw new Error('Endpoint push non valido.');
  }

  const existing = await db.get('SELECT id FROM push_subscriptions WHERE endpoint = ?', [endpoint]);
  if (existing) {
    await db.run('UPDATE push_subscriptions SET user_id = ?, p256dh = ?, auth = ? WHERE id = ?', [
      userId,
      p256dh,
      auth,
      existing.id,
    ]);
  } else {
    await db.run(
      'INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)',
      [userId, endpoint, p256dh, auth]
    );
  }
  return { ok: true };
}

export async function removePushSubscription(userId, endpoint = null) {
  if (endpoint) {
    await db.run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', [userId, endpoint]);
  } else {
    await db.run('DELETE FROM push_subscriptions WHERE user_id = ?', [userId]);
  }
  return { ok: true };
}

export async function getUserPushCount(userId) {
  const row = await db.get('SELECT COUNT(*) as cnt FROM push_subscriptions WHERE user_id = ?', [userId]);
  return Number(row?.cnt || 0);
}

export async function sendPushToUser(userId, payload, customFetch = fetch) {
  if (!vapidState.publicKey || !vapidState.privateKeyObj) return { sent: 0 };
  let subs = [];
  try {
    subs = await db.all('SELECT * FROM push_subscriptions WHERE user_id = ?', [userId]);
  } catch {
    return { sent: 0 };
  }
  if (!subs.length) return { sent: 0 };

  let sent = 0;
  for (const sub of subs) {
    try {
      const body = encryptWebPushPayload(
        {
          title: payload.title || 'KOMBAT GOALS',
          body: payload.body || '',
          url: payload.url || '/',
          tag: payload.tag || 'kombat-goals',
        },
        sub.p256dh,
        sub.auth
      );
      const authHeader = buildVapidAuthHeader(sub.endpoint);
      const res = await customFetch(sub.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Encoding': 'aes128gcm',
          TTL: '86400',
          Urgency: payload.urgency || 'normal',
          Authorization: authHeader,
        },
        body,
      });
      if (res.status >= 200 && res.status < 300) {
        sent += 1;
      } else if (res.status === 404 || res.status === 410) {
        // Subscription expired or revoked by browser -> clean up automatically
        await db.run('DELETE FROM push_subscriptions WHERE id = ?', [sub.id]).catch(() => {});
      }
    } catch {
      // Never crash game logic on transient network/push errors
    }
  }
  return { sent };
}
