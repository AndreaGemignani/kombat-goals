import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DM_CLEAR_PREFIX,
  DM_PANIC_PREFIX,
  EVENT_KIND_GEOHASH_MSG,
  EVENT_KIND_GEOHASH_PRESENCE,
  EVENT_KIND_GIFT_WRAP,
  GIFT_WRAP_LOOKBACK_SEC,
  advanceRatchetToDay,
  createDeletionEvent,
  createGeohashMessageEvent,
  createGeohashPanicEvent,
  createGeohashPresenceEvent,
  createGiftWrappedDm,
  createRatchetInvite,
  decryptBackupBundle,
  decryptRatchetPayload,
  encryptBackupBundle,
  encryptRatchetPayload,
  formatCountdownHhMm,
  generateIdentity,
  getLocalDayKey,
  getUtcDayIndex,
  identityFromSecret,
  msUntilNext2359,
  parseContactInviteOrNpub,
  parseGeohashEvent,
  shortFingerprint,
  unwrapGiftWrappedDm,
} from './bitchatCrypto.js';
import {
  GEOHASH_PRECISIONS,
  GEOHASH_PRESETS,
  encodeGeohash,
  normalizeGeohash,
} from './geohash.js';
import { DEFAULT_DM_RELAYS, pickExactBitChatGeoRelays, pickRelaysForGeohash } from './georelays.js';
import { BitChatTransport } from './bitchatTransport.js';
import { getStoredToken } from '../../lib/api.js';
import '../../styles/bitchat.css';

const STORAGE_KEY = 'kombat_bitchat_state_v1';
const RATCHET_HELLO_PREFIX = '__kg_ratchet_hello__:';

function loadStoredState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

function purgeStoredState() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

function formatShortTime(unixSec) {
  try {
    return new Date(unixSec * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '--:--';
  }
}

function getDefaultAnonNick(identity) {
  return `anon_${String(identity?.pkHex || '0000').slice(0, 4)}`;
}

export default function BitChatApp({ onNotify }) {
  const initialStored = useMemo(() => loadStoredState(), []);

  // Identity (100% independent of Kombat Goals account!)
  const [identity, setIdentity] = useState(() => {
    if (initialStored?.skHex) {
      try {
        return identityFromSecret(initialStored.skHex);
      } catch {}
    }
    return generateIdentity();
  });

  const [nickname, setNickname] = useState(() => {
    if (initialStored?.nickname) return String(initialStored.nickname).slice(0, 24);
    return getDefaultAnonNick(identity);
  });

  // Stealth Mode (RAM-only) vs Everyday Mode (local browser storage + Auto-Wipe 23:59)
  const [stealthMode, setStealthMode] = useState(() => Boolean(initialStored?.stealthMode));

  // Contacts: { [pkHex]: { pkHex, npub, nick, mode: 'ratchet'|'nip17', ratchet, unread } }
  const [contacts, setContacts] = useState(() => initialStored?.contacts || {});
  // Pending Ratchet Invites awaiting peer's first encrypted handshake
  const [pendingInvites, setPendingInvites] = useState(() => initialStored?.pendingInvites || []);
  // Local messages (wiped automatically every day at 23:59!)
  const [dmMessages, setDmMessages] = useState(() => {
    // If browser was closed past 23:59 on a previous day, enforce wipe immediately on boot!
    const todayKey = getLocalDayKey();
    if (initialStored?.lastWipeDay && initialStored.lastWipeDay !== todayKey) {
      return {};
    }
    return initialStored?.dmMessages || {};
  });
  const [lastWipeDay, setLastWipeDay] = useState(() => getLocalDayKey());
  // Unix timestamp (sec) of the last 23:59 daily wipe so next-morning relay replays never resurrect yesterday's chat!
  const [globalWipeAtSec, setGlobalWipeAtSec] = useState(() => {
    const todayKey = getLocalDayKey();
    if (initialStored?.lastWipeDay && initialStored.lastWipeDay !== todayKey) {
      // A midnight/23:59 boundary passed while browser was closed -> watermark at start of today (00:00 local)
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      return Math.floor(startOfToday.getTime() / 1000);
    }
    return Number(initialStored?.globalWipeAtSec || 0);
  });

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState('dm'); // 'dm' | 'geo' | 'identity'
  const [selectedPeerPk, setSelectedPeerPk] = useState(() => {
    const keys = Object.keys(initialStored?.contacts || {});
    return keys[0] || null;
  });
  const [dmInput, setDmInput] = useState('');
  const [geoInput, setGeoInput] = useState('');

  // Geohash Room state
  const [geohash, setGeohash] = useState(() => initialStored?.geohash || 'sr');
  const [geoDraft, setGeoDraft] = useState(() => initialStored?.geohash || 'sr');
  const [geoPrecision, setGeoPrecision] = useState(5);
  const [geoMessages, setGeoMessages] = useState([]);
  const [geoPeers, setGeoPeers] = useState({}); // pkHex -> { pkHex, npub, nick, lastSeenMs }
  const [gpsBusy, setGpsBusy] = useState(false);

  // Relays & Tor transport status
  const [customRelays, setCustomRelays] = useState(() => initialStored?.customRelays || []);
  const [newRelayUrl, setNewRelayUrl] = useState('');
  const [netStatus, setNetStatus] = useState({
    wsConnected: false,
    torInstalled: false,
    torReady: false,
    torBootstrapPct: 0,
    strictTor: true,
    relays: {},
  });

  // Modals / Panels
  const [inviteModal, setInviteModal] = useState(null); // { inviteCode, inviteId }
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [addContactRaw, setAddContactRaw] = useState('');
  const [addContactNick, setAddContactNick] = useState('');
  const [addContactError, setAddContactError] = useState('');

  // Identity / Backup panels
  const [showNsec, setShowNsec] = useState(false);
  const [importNsecDraft, setImportNsecDraft] = useState('');
  const [backupPass, setBackupPass] = useState('');
  const [importBackupDraft, setImportBackupDraft] = useState('');

  // 23:59 Auto-Wipe countdown (Panic Wipe is immediate 1-tap with ZERO confirmation!)
  const [wipeCountdown, setWipeCountdown] = useState(() => formatCountdownHhMm(msUntilNext2359()));

  // Track our published Kind 20000 event IDs in RAM so Panic Wipe can also send NIP-09 Kind 5 deletion
  const sentGeoEventIdsRef = useRef([]);
  // Monotonic wipe watermarks so slower Tor relays never replay pre-panic messages back onto a wiped screen!
  const geoWipedAtRef = useRef({});
  const dmWipedAtRef = useRef({});

  // Delivery acknowledgements: eventId -> Set<relayUrl> count
  const [ackCounts, setAckCounts] = useState({});

  // Zero-Knowledge Telegram DM Alert state (stores ONLY manageToken locally; server sees ONLY pubkeyHex!)
  const [tgManageToken, setTgManageToken] = useState(() => initialStored?.tgManageToken || '');
  const [tgAlertState, setTgAlertState] = useState({
    loading: false,
    active: false,
    botKind: null,
    hasAccountTelegram: false,
    accountBots: [],
    arcadeBotConfigured: false,
    arcadeBotUsername: null,
    watcherRelaysOpen: 0,
    watcherRelaysTotal: 3,
  });
  const [tgPairInfo, setTgPairInfo] = useState(null); // { pairCode, deepLink, botUsername }
  const [tgBusy, setTgBusy] = useState(false);

  // Refs for fresh state inside WebSocket callbacks
  const transportRef = useRef(null);
  const identityRef = useRef(identity);
  const contactsRef = useRef(contacts);
  const pendingInvitesRef = useRef(pendingInvites);
  const selectedPeerRef = useRef(selectedPeerPk);
  const geohashRef = useRef(geohash);
  const globalWipeAtRef = useRef(globalWipeAtSec);
  const tgManageTokenRef = useRef(tgManageToken);
  const dmScrollRef = useRef(null);
  const geoScrollRef = useRef(null);

  identityRef.current = identity;
  contactsRef.current = contacts;
  pendingInvitesRef.current = pendingInvites;
  selectedPeerRef.current = selectedPeerPk;
  geohashRef.current = geohash;
  globalWipeAtRef.current = globalWipeAtSec;
  tgManageTokenRef.current = tgManageToken;

  const notify = useCallback(
    (msg, type = 'info') => {
      if (typeof onNotify === 'function') {
        onNotify(msg, type);
      }
    },
    [onNotify]
  );

  // Persist locally ONLY when NOT in Stealth Mode (NEVER sent to Kombat Goals server!)
  useEffect(() => {
    if (stealthMode) {
      purgeStoredState();
      return;
    }
    try {
      const toStore = {
        skHex: identity.skHex,
        nickname,
        stealthMode: false,
        contacts,
        pendingInvites: pendingInvites.slice(-10),
        dmMessages,
        geohash,
        customRelays,
        lastWipeDay,
        globalWipeAtSec,
        tgManageToken,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
    } catch {}
  }, [
    stealthMode,
    identity.skHex,
    nickname,
    contacts,
    pendingInvites,
    dmMessages,
    geohash,
    customRelays,
    lastWipeDay,
    globalWipeAtSec,
    tgManageToken,
  ]);

  // Fetch Zero-Knowledge Telegram Alert status for current pubkey
  const fetchTgAlertStatus = useCallback(async (pkHex, manageTok) => {
    if (!pkHex) return;
    try {
      const headers = {};
      const jwt = getStoredToken();
      if (jwt) headers.Authorization = `Bearer ${jwt}`;
      if (manageTok) headers['X-BitChat-Manage'] = manageTok;
      const res = await fetch(`/api/bitchat/alerts/status?pubkey=${encodeURIComponent(pkHex)}`, { headers });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok) {
        setTgAlertState({
          loading: false,
          active: Boolean(data.active),
          botKind: data.botKind || null,
          hasAccountTelegram: Boolean(data.hasAccountTelegram),
          accountBots: Array.isArray(data.accountBots) ? data.accountBots : [],
          arcadeBotConfigured: Boolean(data.arcadeBotConfigured),
          arcadeBotUsername: data.arcadeBotUsername || null,
          watcherRelaysOpen: Number(data.watcherRelaysOpen || 0),
          watcherRelaysTotal: Number(data.watcherRelaysTotal || 3),
        });
        if (data.active) {
          setTgPairInfo(null);
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    fetchTgAlertStatus(identity.pkHex, tgManageToken);
  }, [identity.pkHex, tgManageToken, fetchTgAlertStatus]);

  // Poll every 3s while waiting for anonymous Telegram `/start bitchat_BC-...` confirmation
  useEffect(() => {
    if (!tgPairInfo) return;
    const timer = setInterval(() => {
      fetchTgAlertStatus(identityRef.current.pkHex, tgManageTokenRef.current);
    }, 3000);
    return () => clearInterval(timer);
  }, [tgPairInfo, fetchTgAlertStatus]);

  const disableTgAlertsForIdentity = useCallback(async (pkHex, manageTok) => {
    if (!pkHex || !manageTok) return;
    try {
      await fetch('/api/bitchat/alerts/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pubkeyHex: pkHex, manageToken: manageTok }),
      });
    } catch {}
  }, []);

  const handleEnableAccountTgAlerts = async (botKind) => {
    setTgBusy(true);
    try {
      const headers = { 'Content-Type': 'application/json' };
      const jwt = getStoredToken();
      if (jwt) headers.Authorization = `Bearer ${jwt}`;
      const res = await fetch('/api/bitchat/alerts/enable-account', {
        method: 'POST',
        headers,
        body: JSON.stringify({ pubkeyHex: identity.pkHex, botKind }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Attivazione fallita');
      setTgManageToken(data.manageToken || '');
      setTgPairInfo(null);
      await fetchTgAlertStatus(identity.pkHex, data.manageToken);
      notify(`🔔 Avvisi Telegram DM attivati su ${data.label || 'Telegram'}!`, 'success');
    } catch (err) {
      notify(err?.message || 'Errore attivazione avvisi Telegram', 'error');
    } finally {
      setTgBusy(false);
    }
  };

  const handleStartAnonTgPair = async () => {
    setTgBusy(true);
    try {
      const res = await fetch('/api/bitchat/alerts/start-pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pubkeyHex: identity.pkHex }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Errore generazione link Telegram');
      setTgManageToken(data.manageToken || '');
      setTgPairInfo({
        pairCode: data.pairCode,
        deepLink: data.deepLink,
        botUsername: data.botUsername,
      });
      notify('✈ Apri il link Telegram e premi Avvia per completare il collegamento anonimo!', 'info');
    } catch (err) {
      notify(err?.message || 'Errore avvio collegamento Telegram', 'error');
    } finally {
      setTgBusy(false);
    }
  };

  const handleDisableTgAlerts = async () => {
    setTgBusy(true);
    try {
      await disableTgAlertsForIdentity(identity.pkHex, tgManageToken);
      setTgManageToken('');
      setTgPairInfo(null);
      setTgAlertState((prev) => ({ ...prev, active: false, botKind: null }));
      notify('🔕 Avvisi Telegram DM disattivati.', 'info');
    } finally {
      setTgBusy(false);
    }
  };

  const handleSendTestTgAlert = async () => {
    setTgBusy(true);
    try {
      const res = await fetch('/api/bitchat/alerts/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pubkeyHex: identity.pkHex, manageToken: tgManageToken }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Invio test fallito');
      notify('🔔 Notifica di test inviata su Telegram!', 'success');
    } catch (err) {
      notify(err?.message || 'Errore test Telegram', 'error');
    } finally {
      setTgBusy(false);
    }
  };

  // Exact 5 official BitChat georelays for `#geohash` (1:1 match with iOS/Android BitChat!)
  const exactGeoRelays = useMemo(() => pickExactBitChatGeoRelays(geohash, 5), [geohash]);

  // Active relay list (5 exact BitChat georelays + core DM relays + custom relays, max 9)
  const activeRelays = useMemo(() => {
    const base = pickRelaysForGeohash(geohash, 8);
    const merged = [...new Set([...base, ...customRelays])].slice(0, 9);
    return merged.length > 0 ? merged : DEFAULT_DM_RELAYS;
  }, [geohash, customRelays]);

  // Helper to append a message to a peer thread (deduplicated)
  const appendDmMessage = useCallback((peerPk, msgObj) => {
    setDmMessages((prev) => {
      const list = prev[peerPk] || [];
      if (msgObj.id && list.some((m) => m.id === msgObj.id)) return prev;
      const next = [...list, msgObj].sort((a, b) => a.createdAt - b.createdAt).slice(-200);
      return { ...prev, [peerPk]: next };
    });
  }, []);

  // Handle incoming Nostr events from /ws-bitchat Blind Proxy
  const handleIncomingRelayEvent = useCallback(
    async ({ subId, event }) => {
      if (!event || typeof event !== 'object') return;

      // 1) NIP-17 / NIP-59 Gift Wrap Private DM (Kind 1059)
      if (event.kind === EVENT_KIND_GIFT_WRAP) {
        let rumor;
        try {
          rumor = unwrapGiftWrappedDm(event, identityRef.current.skHex);
        } catch {
          return; // Not decryptable by us or invalid signature
        }

        const senderPk = rumor.senderPubkey;
        if (!senderPk || senderPk === identityRef.current.pkHex) return;

        // Silently drop relay replays from BEFORE the latest 23:59 daily wipe (keeps next-morning chat 100% clean!)
        if (globalWipeAtRef.current > 0 && rumor.createdAt <= globalWipeAtRef.current) {
          return;
        }

        let contact = contactsRef.current[senderPk] || null;
        let decryptedText = rumor.content;
        let isRatchet = false;
        let ratchetDay = null;
        let ratchetError = null;
        let ratchetExpired = false;
        let updatedRatchet = contact?.ratchet || null;

        // Check if message carries Daily HKDF Ratchet inner layer
        if (rumor.content.startsWith('kg-ratchet:v1:')) {
          isRatchet = true;

          // Case A: Known ratchet contact
          if (contact?.ratchet) {
            const dec = await decryptRatchetPayload(contact.ratchet, rumor.content);
            if (dec.ok) {
              decryptedText = dec.plaintext;
              ratchetDay = dec.day;
              updatedRatchet = dec.ratchet;
            } else {
              ratchetError = dec.error;
              ratchetExpired = Boolean(dec.expired);
              updatedRatchet = dec.ratchet || contact.ratchet;
            }
          } else {
            // Case B: Auto-match against Alice's Pending Ratchet Invites!
            let matchedInvite = null;
            let matchedDec = null;
            for (const inv of pendingInvitesRef.current) {
              const dec = await decryptRatchetPayload(inv.ratchet, rumor.content);
              if (dec.ok) {
                matchedInvite = inv;
                matchedDec = dec;
                break;
              }
            }
            if (matchedInvite && matchedDec) {
              decryptedText = matchedDec.plaintext;
              ratchetDay = matchedDec.day;
              updatedRatchet = matchedDec.ratchet;
              // Remove matched pending invite
              setPendingInvites((prev) => prev.filter((p) => p.inviteId !== matchedInvite.inviteId));
            } else {
              ratchetError = '🔒 Messaggio Daily Ratchet ricevuto senza invito condiviso.';
            }
          }
        }

        // Check if this is an authenticated Remote DM Clear signal (`__kg_dm_clear__:v1:...`)
        // Wipes chat messages for BOTH peers while keeping the contact & Daily Ratchet connected!
        if (!ratchetError && decryptedText.startsWith(DM_CLEAR_PREFIX)) {
          const ageSec = Math.abs(Math.floor(Date.now() / 1000) - rumor.createdAt);
          if (ageSec <= 300) {
            dmWipedAtRef.current[senderPk] = Math.max(dmWipedAtRef.current[senderPk] || 0, rumor.createdAt);
            setDmMessages((prev) => ({ ...prev, [senderPk]: [] }));
            setContacts((prev) =>
              prev[senderPk]
                ? {
                    ...prev,
                    [senderPk]: {
                      ...prev[senderPk],
                      ratchet: updatedRatchet || prev[senderPk].ratchet,
                      unread: 0,
                    },
                  }
                : prev
            );
            notify('🧹 Chat privata svuotata per entrambi (collegamento mantenuto).', 'info');
          }
          return;
        }

        // Check if this is an authenticated Remote DM Panic Wipe signal (`__kg_panic_wipe__:v1:...`)
        if (!ratchetError && decryptedText.startsWith(DM_PANIC_PREFIX)) {
          const ageSec = Math.abs(Math.floor(Date.now() / 1000) - rumor.createdAt);
          if (ageSec <= 300) {
            dmWipedAtRef.current[senderPk] = Math.max(dmWipedAtRef.current[senderPk] || 0, rumor.createdAt);
            setDmMessages((prev) => ({ ...prev, [senderPk]: [] }));
            if (updatedRatchet) {
              try {
                const purged = await advanceRatchetToDay(
                  updatedRatchet,
                  Math.max(updatedRatchet.day, getUtcDayIndex()),
                  { purgeGrace: true }
                );
                setContacts((prev) =>
                  prev[senderPk] ? { ...prev, [senderPk]: { ...prev[senderPk], ratchet: purged, unread: 0 } } : prev
                );
              } catch {}
            }
            notify('🔥 Panic Mode globale: chat privata azzerata per tutti.', 'warning');
          }
          return;
        }

        // Silently drop expired past-day Ratchet ciphertexts replayed by relays after Forward Secrecy rotation
        if (ratchetExpired) {
          return;
        }

        // Ignore slower-relay replays older than the latest remote DM panic watermark
        if (dmWipedAtRef.current[senderPk] && rumor.createdAt <= dmWipedAtRef.current[senderPk]) {
          return;
        }

        // Check if this is an automatic silent handshake hello (`__kg_ratchet_hello__:nick`)
        let helloNick = null;
        if (!ratchetError && decryptedText.startsWith(RATCHET_HELLO_PREFIX)) {
          helloNick = decryptedText.slice(RATCHET_HELLO_PREFIX.length).trim().slice(0, 24);
        }

        // Upsert contact cleanly
        const peerNpub = parseContactInviteOrNpub(senderPk).npub;
        setContacts((prev) => {
          const existing = prev[senderPk];
          const nextUnread = selectedPeerRef.current === senderPk ? 0 : (existing?.unread || 0) + (helloNick ? 0 : 1);
          return {
            ...prev,
            [senderPk]: {
              pkHex: senderPk,
              npub: peerNpub,
              nick: helloNick || existing?.nick || `peer_${senderPk.slice(0, 5)}`,
              mode: updatedRatchet ? 'ratchet' : existing?.mode || 'nip17',
              ratchet: updatedRatchet || existing?.ratchet || null,
              unread: nextUnread,
            },
          };
        });

        if (helloNick !== null) {
          appendDmMessage(senderPk, {
            id: `hello-${rumor.id}`,
            mine: false,
            system: true,
            createdAt: rumor.createdAt,
            text: `🛡️ Handshake Daily HKDF Ratchet completato con ${helloNick || shortFingerprint(senderPk)} (Giorno #${ratchetDay ?? getUtcDayIndex()})`,
          });
          notify(`🛡️ Contatto BitChat collegato: ${helloNick || shortFingerprint(senderPk)}`, 'success');
          return;
        }

        appendDmMessage(senderPk, {
          id: rumor.id,
          mine: false,
          createdAt: rumor.createdAt,
          wrapCreatedAt: rumor.wrapCreatedAt,
          isRatchet,
          ratchetDay,
          error: Boolean(ratchetError),
          text: ratchetError || decryptedText,
        });
        return;
      }

      // 2) BitChat Geohash Ephemeral Message (Kind 20000) & Presence Heartbeat (Kind 20001)
      if (
        (event.kind === EVENT_KIND_GEOHASH_MSG || event.kind === EVENT_KIND_GEOHASH_PRESENCE) &&
        subId.startsWith('geo-')
      ) {
        const parsed = parseGeohashEvent(event);
        if (!parsed || parsed.geohash !== geohashRef.current) return;

        // Global Room Panic Wipe signal (`Kind 20000` with `["t", "kg-room-panic"]`):
        // immediately clears the Geohash room for EVERY Kombat Goals BitChat participant!
        if (parsed.isRoomPanic) {
          const ageSec = Math.abs(Math.floor(Date.now() / 1000) - parsed.createdAt);
          if (ageSec <= 300) {
            geoWipedAtRef.current[parsed.geohash] = Math.max(
              geoWipedAtRef.current[parsed.geohash] || 0,
              parsed.createdAt
            );
            setGeoMessages([]);
            setGeoPeers({});
            if (parsed.pubkey !== identityRef.current.pkHex) {
              notify(`🔥 Panic Mode globale: stanza #${parsed.geohash} azzerata per tutti.`, 'warning');
            }
          }
          return;
        }

        // Ignore slower-relay replays older than the room's panic watermark
        if (geoWipedAtRef.current[parsed.geohash] && parsed.createdAt <= geoWipedAtRef.current[parsed.geohash]) {
          return;
        }

        // Track active peer presence
        setGeoPeers((prev) => ({
          ...prev,
          [parsed.pubkey]: {
            pkHex: parsed.pubkey,
            npub: parsed.npub,
            nick:
              parsed.kind === EVENT_KIND_GEOHASH_MSG
                ? parsed.nickname
                : prev[parsed.pubkey]?.nick || shortFingerprint(parsed.pubkey),
            lastSeenMs: Date.now(),
          },
        }));

        if (parsed.kind === EVENT_KIND_GEOHASH_MSG && parsed.content.trim()) {
          setGeoMessages((prev) => {
            if (prev.some((m) => m.id === parsed.id)) return prev;
            const next = [
              ...prev,
              {
                ...parsed,
                mine: parsed.pubkey === identityRef.current.pkHex,
              },
            ]
              .sort((a, b) => a.createdAt - b.createdAt)
              .slice(-200);
            return next;
          });
        }
      }
    },
    [appendDmMessage, notify]
  );

  // Enforce startup Ratchet hygiene: immediately purge any expired grace keys if browser was closed overnight
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const entries = Object.entries(contactsRef.current || {});
      if (entries.length === 0) return;
      const todayUtc = getUtcDayIndex();
      let changed = false;
      const next = {};
      for (const [pk, c] of entries) {
        if (c?.ratchet) {
          try {
            const advanced = await advanceRatchetToDay(c.ratchet, Math.max(c.ratchet.day, todayUtc));
            if (
              advanced.day !== c.ratchet.day ||
              advanced.prevKeyB64 !== c.ratchet.prevKeyB64
            ) {
              changed = true;
            }
            next[pk] = { ...c, ratchet: advanced };
          } catch {
            next[pk] = c;
          }
        } else {
          next[pk] = c;
        }
      }
      if (!cancelled && changed) {
        setContacts(next);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Initialize anonymous /ws-bitchat transport once on mount
  useEffect(() => {
    const transport = new BitChatTransport({
      onStatus: (st) => setNetStatus(st),
      onEvent: (payload) => {
        handleIncomingRelayEvent(payload).catch(() => {});
      },
      onOk: ({ eventId, accepted }) => {
        if (!accepted || !eventId) return;
        setAckCounts((prev) => ({ ...prev, [eventId]: (prev[eventId] || 0) + 1 }));
      },
      onError: (err) => {
        if (err?.message) {
          notify(`BitChat Proxy: ${err.message}`, 'warning');
        }
      },
    });
    transportRef.current = transport;
    transport.start();

    return () => {
      transport.close();
      transportRef.current = null;
    };
  }, [handleIncomingRelayEvent, notify]);

  // Keep upstream relay pool synchronized
  useEffect(() => {
    transportRef.current?.connectRelays(activeRelays);
  }, [activeRelays]);

  // Subscribe to NIP-59 Gift Wraps for our identity (72h lookback to cover -48h timestamp fuzzing!)
  useEffect(() => {
    const tr = transportRef.current;
    if (!tr || !identity?.pkHex) return;
    const since = Math.floor(Date.now() / 1000) - GIFT_WRAP_LOOKBACK_SEC;
    tr.subscribe('dm-inbox', [
      {
        kinds: [EVENT_KIND_GIFT_WRAP],
        '#p': [identity.pkHex],
        since,
        limit: 120,
      },
    ]);
    return () => {
      tr.unsubscribe('dm-inbox');
    };
  }, [identity.pkHex]);

  // Subscribe to active Geohash room (`Kind 20000` & `Kind 20001`)
  useEffect(() => {
    const tr = transportRef.current;
    if (!tr || !geohash) return;
    setGeoMessages([
      {
        id: `sys-join-${geohash}-${Date.now()}`,
        system: true,
        createdAt: Math.floor(Date.now() / 1000),
        text: `📡 Connesso alla stanza BitChat Geohash #${geohash} (Kind 20000 effimero). Comandi: /nick <nome>, /who, /clear, /panic`,
      },
    ]);
    setGeoPeers({});
    const subId = `geo-${geohash}`;
    const since = Math.floor(Date.now() / 1000) - 3600;
    tr.subscribe(subId, [
      {
        kinds: [EVENT_KIND_GEOHASH_MSG, EVENT_KIND_GEOHASH_PRESENCE],
        '#g': [geohash],
        since,
        limit: 80,
      },
    ]);
    return () => {
      tr.unsubscribe(subId);
    };
  }, [geohash]);

  // Send BitChat Kind 20001 presence heartbeat every 90s while viewing Geohash tab
  useEffect(() => {
    if (activeTab !== 'geo' || !geohash) return;
    const sendPresence = () => {
      try {
        const ev = createGeohashPresenceEvent(identityRef.current.skHex, geohash);
        transportRef.current?.publish(ev);
      } catch {}
    };
    const initial = setTimeout(sendPresence, 2000);
    const timer = setInterval(sendPresence, 90000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [activeTab, geohash]);

  // Auto-Wipe Scheduler at 23:59 local time (wipes local chat history + purges old Ratchet grace keys)
  const executeDailyAutoWipe = useCallback(async () => {
    const todayUtc = getUtcDayIndex();
    const wipeNowSec = Math.floor(Date.now() / 1000);
    globalWipeAtRef.current = wipeNowSec;
    setGlobalWipeAtSec(wipeNowSec);
    setDmMessages({});
    setGeoMessages([]);
    setLastWipeDay(getLocalDayKey());

    // Advance & purge previous-day grace key on every Ratchet contact!
    const current = contactsRef.current;
    const nextContacts = {};
    for (const [pk, c] of Object.entries(current)) {
      if (c.ratchet) {
        try {
          const advanced = await advanceRatchetToDay(c.ratchet, Math.max(c.ratchet.day, todayUtc), {
            purgeGrace: true,
          });
          nextContacts[pk] = { ...c, ratchet: advanced };
        } catch {
          nextContacts[pk] = c;
        }
      } else {
        nextContacts[pk] = c;
      }
    }
    setContacts(nextContacts);
    notify('🕛 Auto-Wipe 23:59 completato: cronologia e vecchie chiavi distrutte.', 'info');
  }, [notify]);

  useEffect(() => {
    const updateTick = () => setWipeCountdown(formatCountdownHhMm(msUntilNext2359()));
    updateTick();
    const tickTimer = setInterval(updateTick, 30000);
    const delayMs = msUntilNext2359();
    const wipeTimer = setTimeout(() => {
      executeDailyAutoWipe().catch(() => {});
    }, delayMs + 500);
    return () => {
      clearInterval(tickTimer);
      clearTimeout(wipeTimer);
    };
  }, [lastWipeDay, executeDailyAutoWipe]);

  // Auto-scroll messages
  useEffect(() => {
    if (dmScrollRef.current) {
      dmScrollRef.current.scrollTop = dmScrollRef.current.scrollHeight;
    }
  }, [dmMessages, selectedPeerPk]);

  useEffect(() => {
    if (geoScrollRef.current) {
      geoScrollRef.current.scrollTop = geoScrollRef.current.scrollHeight;
    }
  }, [geoMessages]);

  // ---- Immediate 1-Tap Global Panic Wipe (NO confirmation!) ----
  // Broadcasts room panic to #geohash + authenticated DM panic to all contacts,
  // sends NIP-09 Kind 5 deletion for published session events, and instantly wipes local device.
  const executePanicWipe = useCallback(() => {
    const oldIdentity = identityRef.current;
    const oldGeo = geohashRef.current;
    const oldContacts = Object.values(contactsRef.current || {});
    const oldGeoIds = [...sentGeoEventIdsRef.current];
    sentGeoEventIdsRef.current = [];
    const tr = transportRef.current;

    // 1) Broadcast signed Global Room Panic (`Kind 20000` + `["t", "kg-room-panic"]`) to #geohash
    if (tr && oldIdentity?.skHex) {
      try {
        if (oldGeo) {
          const geoPanicEv = createGeohashPanicEvent(oldIdentity.skHex, oldGeo);
          tr.publish(geoPanicEv);
        }
        const delEv = createDeletionEvent(oldIdentity.skHex, oldGeoIds);
        if (delEv) tr.publish(delEv);
      } catch {}

      // 2) Broadcast authenticated encrypted DM Panic Wipe to every private DM contact
      if (oldContacts.length > 0) {
        const panicBody = `${DM_PANIC_PREFIX}${Date.now()}`;
        const nowSec = Math.floor(Date.now() / 1000);
        Promise.all(
          oldContacts.map(async (peer) => {
            try {
              let wireContent = panicBody;
              if (peer.ratchet) {
                const enc = await encryptRatchetPayload(peer.ratchet, panicBody);
                wireContent = enc.payload;
              }
              const wrap = createGiftWrappedDm(oldIdentity.skHex, peer.pkHex, wireContent, {
                realTimestampSec: nowSec,
              });
              tr.publish(wrap);
            } catch {}
          })
        ).catch(() => {});
      }
    }

    // 3) Instant 0ms local crypto-shredding, unregister old Telegram pubkey alert & rotate identity
    if (oldIdentity?.pkHex && tgManageTokenRef.current) {
      disableTgAlertsForIdentity(oldIdentity.pkHex, tgManageTokenRef.current);
    }
    if (oldGeo) {
      geoWipedAtRef.current[oldGeo] = Math.floor(Date.now() / 1000);
    }
    purgeStoredState();
    const fresh = generateIdentity();
    setIdentity(fresh);
    setNickname(getDefaultAnonNick(fresh));
    setTgManageToken('');
    setTgPairInfo(null);
    setTgAlertState((prev) => ({ ...prev, active: false, botKind: null }));
    setContacts({});
    setPendingInvites([]);
    setDmMessages({});
    setGeoMessages([]);
    setGeoPeers({});
    setSelectedPeerPk(null);
    setInviteModal(null);
    setAddContactOpen(false);
    setShowNsec(false);
    setDmInput('');
    setGeoInput('');
    notify('🔥 PANIC WIPE GLOBALE eseguito: stanza e chat azzerate per tutti + nuova identità.', 'warning');
  }, [notify]);

  // ---- Toggle Strict Tor & Stealth Mode ----
  const toggleStrictTor = () => {
    const next = !netStatus.strictTor;
    transportRef.current?.setStrictTor(next);
    notify(
      next
        ? '🧅 Strict Tor ATTIVO: bloccata qualsiasi connessione fuori dalla rete Tor.'
        : '🌐 Fallback Datacenter consentito per relay che bloccano nodi di uscita Tor.',
      'info'
    );
  };

  const toggleStealthMode = () => {
    const next = !stealthMode;
    setStealthMode(next);
    if (next) {
      purgeStoredState();
      notify('👻 Stealth Mode ATTIVO: storage browser cancellato, tutto vive solo in RAM.', 'info');
    } else {
      notify('💾 Modalità Locale attiva: identità/contatti salvati sul dispositivo (Auto-Wipe chat alle 23:59).', 'info');
    }
  };

  // ---- Create Daily HKDF Ratchet Invite ----
  const handleGenerateInvite = () => {
    const { inviteId, inviteCode, ratchet } = createRatchetInvite(identity, nickname);
    setPendingInvites((prev) => [...prev.slice(-9), { inviteId, ratchet, createdAt: Date.now() }]);
    setInviteModal({ inviteId, inviteCode });
    setAddContactOpen(false);
  };

  // ---- Add Contact (either Daily Ratchet invite `kgbc1:...` or standard BitChat `npub1...`) ----
  const handleAddContactSubmit = async (e) => {
    e.preventDefault();
    setAddContactError('');
    try {
      const parsed = parseContactInviteOrNpub(addContactRaw);
      if (parsed.pkHex === identity.pkHex) {
        setAddContactError('Non puoi aggiungere la tua stessa chiave pubblica.');
        return;
      }

      let readyRatchet = parsed.ratchet;
      if (readyRatchet) {
        const today = getUtcDayIndex();
        readyRatchet = await advanceRatchetToDay(readyRatchet, Math.max(readyRatchet.day, today));
      }

      const finalNick =
        addContactNick.trim().slice(0, 24) || parsed.nick || `peer_${parsed.pkHex.slice(0, 5)}`;

      setContacts((prev) => ({
        ...prev,
        [parsed.pkHex]: {
          pkHex: parsed.pkHex,
          npub: parsed.npub,
          nick: finalNick,
          mode: readyRatchet ? 'ratchet' : 'nip17',
          ratchet: readyRatchet,
          unread: 0,
        },
      }));
      setSelectedPeerPk(parsed.pkHex);
      setAddContactRaw('');
      setAddContactNick('');
      setAddContactOpen(false);

      // If this was a Ratchet invite, immediately send encrypted silent handshake hello so peer auto-links us!
      if (readyRatchet) {
        const enc = await encryptRatchetPayload(readyRatchet, `${RATCHET_HELLO_PREFIX}${nickname}`);
        setContacts((prev) =>
          prev[parsed.pkHex] ? { ...prev, [parsed.pkHex]: { ...prev[parsed.pkHex], ratchet: enc.ratchet } } : prev
        );
        const wrap = createGiftWrappedDm(identity.skHex, parsed.pkHex, enc.payload);
        transportRef.current?.publish(wrap);
        appendDmMessage(parsed.pkHex, {
          id: `sys-linked-${Date.now()}`,
          system: true,
          createdAt: Math.floor(Date.now() / 1000),
          text: `🛡️ Chat cifrata con Daily HKDF Ratchet + NIP-17/59 (-48h) attivata con ${finalNick}.`,
        });
      } else {
        appendDmMessage(parsed.pkHex, {
          id: `sys-nip17-${Date.now()}`,
          system: true,
          createdAt: Math.floor(Date.now() / 1000),
          text: `🔐 Chat NIP-17 / NIP-44 v2 / NIP-59 (-48h) compatibile BitChat avviata con ${finalNick}.`,
        });
      }
      notify(`Contatto ${finalNick} aggiunto!`, 'success');
    } catch (err) {
      setAddContactError(err?.message || 'Formato non valido.');
    }
  };

  // ---- Clear Private DM for BOTH peers (keeps contact, identity & Daily Ratchet intact!) ----
  const handleClearDmForBoth = useCallback(
    async (peerPk) => {
      if (!peerPk) return;
      const peer = contactsRef.current[peerPk];
      const nowSec = Math.floor(Date.now() / 1000);
      dmWipedAtRef.current[peerPk] = nowSec;
      setDmMessages((prev) => ({ ...prev, [peerPk]: [] }));

      if (peer && transportRef.current && identityRef.current?.skHex) {
        try {
          let wireContent = `${DM_CLEAR_PREFIX}${Date.now()}`;
          if (peer.ratchet) {
            const enc = await encryptRatchetPayload(peer.ratchet, wireContent);
            wireContent = enc.payload;
            setContacts((prev) =>
              prev[peerPk] ? { ...prev, [peerPk]: { ...prev[peerPk], ratchet: enc.ratchet } } : prev
            );
          }
          const wrap = createGiftWrappedDm(identityRef.current.skHex, peer.pkHex, wireContent, {
            realTimestampSec: nowSec,
          });
          transportRef.current.publish(wrap);
        } catch {}
      }
      notify('🧹 Chat pulita per entrambi (collegamento mantenuto).', 'info');
    },
    [notify]
  );

  // ---- Clear active Geohash room for all Kombat Goals BitChat users (keeps identity & contacts!) ----
  const handleClearGeoForAll = useCallback(() => {
    const activeGeo = geohashRef.current;
    const nowSec = Math.floor(Date.now() / 1000);
    if (activeGeo) {
      geoWipedAtRef.current[activeGeo] = nowSec;
    }
    setGeoMessages([]);
    if (activeGeo && transportRef.current && identityRef.current?.skHex) {
      try {
        const roomClearEv = createGeohashPanicEvent(identityRef.current.skHex, activeGeo);
        transportRef.current.publish(roomClearEv);
      } catch {}
    }
    notify(`🧹 Stanza #${activeGeo} pulita per tutti.`, 'info');
  }, [notify]);

  // ---- Send Private DM (NIP-17/59 -48h + optional Daily HKDF Ratchet) ----
  const handleSendDm = async (e) => {
    e.preventDefault();
    const raw = dmInput.trim();
    if (!raw || !selectedPeerPk) return;

    // Built-in IRC commands
    if (raw === '/panic') {
      setDmInput('');
      executePanicWipe();
      return;
    }
    if (raw === '/clear') {
      setDmInput('');
      handleClearDmForBoth(selectedPeerPk);
      return;
    }
    if (raw.startsWith('/nick ')) {
      const nextNick = raw.slice(6).trim().slice(0, 24);
      if (nextNick) {
        setNickname(nextNick);
        notify(`Nickname aggiornato a ${nextNick}`, 'info');
      }
      setDmInput('');
      return;
    }

    const peer = contacts[selectedPeerPk];
    if (!peer) return;

    setDmInput('');
    try {
      let wireContent = raw;
      let isRatchet = false;
      let ratchetDay = null;

      if (peer.ratchet) {
        const enc = await encryptRatchetPayload(peer.ratchet, raw);
        wireContent = enc.payload;
        isRatchet = true;
        ratchetDay = enc.day;
        setContacts((prev) =>
          prev[selectedPeerPk]
            ? { ...prev, [selectedPeerPk]: { ...prev[selectedPeerPk], ratchet: enc.ratchet } }
            : prev
        );
      }

      const nowSec = Math.floor(Date.now() / 1000);
      const wrap = createGiftWrappedDm(identity.skHex, peer.pkHex, wireContent, { realTimestampSec: nowSec });
      const sent = transportRef.current?.publish(wrap);

      appendDmMessage(peer.pkHex, {
        id: wrap.id,
        mine: true,
        createdAt: nowSec,
        wrapCreatedAt: wrap.created_at,
        isRatchet,
        ratchetDay,
        text: raw,
        offlineWarn: !sent,
      });
    } catch (err) {
      notify(err?.message || 'Errore cifratura messaggio', 'error');
    }
  };

  // ---- Force purge previous-day Ratchet grace key manually ----
  const handleForceRotatePeer = async (peerPk) => {
    const peer = contacts[peerPk];
    if (!peer?.ratchet) return;
    try {
      const next = await advanceRatchetToDay(peer.ratchet, Math.max(peer.ratchet.day, getUtcDayIndex()), {
        purgeGrace: true,
      });
      setContacts((prev) => ({ ...prev, [peerPk]: { ...prev[peerPk], ratchet: next } }));
      appendDmMessage(peerPk, {
        id: `sys-rot-${Date.now()}`,
        system: true,
        createdAt: Math.floor(Date.now() / 1000),
        text: `🔄 Chiave di grazia del giorno precedente distrutta. Chiave attiva: Giorno #${next.day}.`,
      });
    } catch {}
  };

  // ---- Send Geohash Ephemeral Message (Kind 20000) ----
  const handleSendGeo = (e) => {
    e.preventDefault();
    const raw = geoInput.trim();
    if (!raw) return;

    if (raw === '/panic') {
      setGeoInput('');
      executePanicWipe();
      return;
    }
    if (raw === '/clear') {
      setGeoInput('');
      handleClearGeoForAll();
      return;
    }
    if (raw === '/who') {
      setGeoInput('');
      const names = Object.values(geoPeers).map((p) => p.nick);
      setGeoMessages((prev) => [
        ...prev,
        {
          id: `sys-who-${Date.now()}`,
          system: true,
          createdAt: Math.floor(Date.now() / 1000),
          text:
            names.length > 0
              ? `👥 Peer attivi in #${geohash} (${names.length}): ${names.join(', ')}`
              : `👥 Nessun altro peer rilevato recentemente in #${geohash}.`,
        },
      ]);
      return;
    }
    if (raw.startsWith('/nick ')) {
      const nextNick = raw.slice(6).trim().slice(0, 24);
      if (nextNick) {
        setNickname(nextNick);
        setGeoMessages((prev) => [
          ...prev,
          {
            id: `sys-nick-${Date.now()}`,
            system: true,
            createdAt: Math.floor(Date.now() / 1000),
            text: `🏷 Nickname impostato su @${nextNick}`,
          },
        ]);
      }
      setGeoInput('');
      return;
    }
    if (raw.startsWith('/geo ')) {
      const nextGeo = normalizeGeohash(raw.slice(5));
      setGeohash(nextGeo);
      setGeoDraft(nextGeo);
      setGeoInput('');
      return;
    }

    setGeoInput('');
    try {
      const ev = createGeohashMessageEvent(identity.skHex, geohash, raw, { nickname });
      transportRef.current?.publish(ev);
      sentGeoEventIdsRef.current = [...sentGeoEventIdsRef.current.slice(-49), ev.id];
      setGeoMessages((prev) => [
        ...prev,
        {
          id: ev.id,
          mine: true,
          pubkey: identity.pkHex,
          npub: identity.npub,
          nickname,
          geohash,
          content: raw,
          createdAt: ev.created_at,
        },
      ]);
    } catch (err) {
      notify(err?.message || 'Errore invio Geohash', 'error');
    }
  };

  // ---- Local-only Browser GPS -> Geohash ----
  const handleUseLocalGps = () => {
    if (!navigator.geolocation) {
      notify('Geolocalizzazione non supportata dal browser.', 'warning');
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const hash = encodeGeohash(pos.coords.latitude, pos.coords.longitude, geoPrecision);
        setGeohash(hash);
        setGeoDraft(hash);
        setGpsBusy(false);
        notify(`📍 Stanza Geohash calcolata localmente: #${hash}`, 'success');
      },
      () => {
        setGpsBusy(false);
        notify('Permesso GPS negato o non disponibile.', 'warning');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  // ---- Jump from Geohash Peer directly to Private DM ----
  const openDmWithGeoPeer = (peer) => {
    if (!peer || peer.pkHex === identity.pkHex) return;
    setContacts((prev) => ({
      ...prev,
      [peer.pkHex]: prev[peer.pkHex] || {
        pkHex: peer.pkHex,
        npub: peer.npub,
        nick: peer.nick || shortFingerprint(peer.pkHex),
        mode: 'nip17',
        ratchet: null,
        unread: 0,
      },
    }));
    setSelectedPeerPk(peer.pkHex);
    setActiveTab('dm');
  };

  // ---- Identity & Encrypted Backup Actions ----
  const handleCopy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(`📋 ${label} copiato!`, 'success');
    } catch {
      notify('Seleziona e copia manualmente il testo.', 'info');
    }
  };

  const handleImportNsec = () => {
    try {
      const next = identityFromSecret(importNsecDraft);
      if (tgManageTokenRef.current && identity.pkHex !== next.pkHex) {
        disableTgAlertsForIdentity(identity.pkHex, tgManageTokenRef.current);
        setTgManageToken('');
        setTgPairInfo(null);
      }
      setIdentity(next);
      setImportNsecDraft('');
      transportRef.current?.clearSeenCache();
      notify('🔑 Identità Nostr/BitChat importata localmente!', 'success');
    } catch (err) {
      notify(err?.message || 'Chiave nsec non valida', 'error');
    }
  };

  const handleExportBackup = async () => {
    try {
      const bundle = await encryptBackupBundle(
        {
          skHex: identity.skHex,
          nickname,
          contacts,
          customRelays,
          geohash,
        },
        backupPass
      );
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bitchat-backup-${getLocalDayKey()}.bitchat.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify('💾 Backup cifrato PBKDF2/AES-GCM esportato!', 'success');
    } catch (err) {
      notify(err?.message || 'Errore export backup', 'error');
    }
  };

  const handleImportBackup = async () => {
    try {
      const parsed = JSON.parse(importBackupDraft);
      const data = await decryptBackupBundle(parsed, backupPass);
      if (!data?.skHex) throw new Error('Backup privo di identità');
      const restoredId = identityFromSecret(data.skHex);
      setIdentity(restoredId);
      if (data.nickname) setNickname(String(data.nickname).slice(0, 24));
      if (data.contacts && typeof data.contacts === 'object') setContacts(data.contacts);
      if (Array.isArray(data.customRelays)) setCustomRelays(data.customRelays);
      if (data.geohash) {
        const g = normalizeGeohash(data.geohash);
        setGeohash(g);
        setGeoDraft(g);
      }
      setImportBackupDraft('');
      transportRef.current?.clearSeenCache();
      notify('✅ Backup BitChat ripristinato con successo!', 'success');
    } catch (err) {
      notify(err?.message || 'Errore ripristino backup', 'error');
    }
  };

  const handleAddCustomRelay = (e) => {
    e.preventDefault();
    const cleaned = newRelayUrl.trim();
    if (!cleaned.startsWith('wss://')) {
      notify('Inserisci un URL relay cifrato wss://...', 'warning');
      return;
    }
    setCustomRelays((prev) => [...new Set([...prev, cleaned])].slice(0, 3));
    setNewRelayUrl('');
  };

  // ---- Derived Telemetry Badges ----
  const relayEntries = Object.entries(netStatus.relays || {});
  const openRelays = relayEntries.filter(([, r]) => r.state === 'open');
  const torOpenRelays = openRelays.filter(([, r]) => r.transport === 'tor');
  const openGeoRelayCount = exactGeoRelays.filter((u) => netStatus.relays?.[u]?.state === 'open').length;
  const totalUnread = Object.values(contacts).reduce((sum, c) => sum + (c.unread || 0), 0);

  let netBadgeClass = 'offline';
  let netBadgeText = '🔴 PROXY OFFLINE';
  if (netStatus.wsConnected) {
    if (netStatus.torReady && torOpenRelays.length > 0) {
      netBadgeClass = 'tor-on';
      netBadgeText = `🧅 TOR ATTIVO (${torOpenRelays.length}/${relayEntries.length})`;
    } else if (netStatus.torInstalled && !netStatus.torReady) {
      netBadgeClass = 'tor-boot';
      netBadgeText = `⏳ AVVIO TOR ${netStatus.torBootstrapPct}%`;
    } else if (openRelays.length > 0) {
      netBadgeClass = 'proxy-direct';
      netBadgeText = `🌐 PROXY DATACENTER (${openRelays.length}/${relayEntries.length})`;
    } else if (netStatus.torReady) {
      netBadgeClass = 'tor-on';
      netBadgeText = `🧅 TOR PRONTO (connessione relay...)`;
    } else {
      netBadgeClass = 'tor-boot';
      netBadgeText = netStatus.strictTor ? '🧅 IN ATTESA TOR...' : '⏳ CONNESSIONE RELAY...';
    }
  }

  const selectedPeer = selectedPeerPk ? contacts[selectedPeerPk] : null;
  const activeDmThread = selectedPeerPk ? dmMessages[selectedPeerPk] || [] : [];
  const activeGeoPeerList = Object.values(geoPeers).filter((p) => Date.now() - p.lastSeenMs < 10 * 60 * 1000);

  return (
    <div className="bc-root">
      {/* =================================================================
          TOP PRIVACY & TOR TELEMETRY BAR
         ================================================================= */}
      <div className="bc-privacy-bar">
        <div className="bc-status-group">
          <span className={`bc-badge ${netBadgeClass}`}>{netBadgeText}</span>
          <button
            type="button"
            className={`bc-toggle-btn ${netStatus.strictTor ? 'active' : ''}`}
            onClick={toggleStrictTor}
            title="Se attivo, blocca qualsiasi connessione diretta fuori da Tor"
          >
            🧅 Strict Tor: {netStatus.strictTor ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            className={`bc-toggle-btn ${stealthMode ? 'stealth-on' : 'active'}`}
            onClick={toggleStealthMode}
            title="Stealth = solo RAM (0 dati sul browser). Locale = salva contatti sul dispositivo con Wipe chat alle 23:59"
          >
            {stealthMode ? '👻 STEALTH (RAM)' : '💾 LOCALE'}
          </button>
          <button
            type="button"
            className={`bc-toggle-btn ${tgAlertState.active ? 'active' : ''}`}
            onClick={() => setActiveTab('identity')}
            title="Configura avvisi Telegram Zero-Knowledge per i DM privati (senza contenuto)"
          >
            {tgAlertState.active ? '🔔 TG ON' : '🔕 TG OFF'}
          </button>
          <span className="bc-badge wipe-pill" title="Azzeramento automatico cronologia locale e rotazione chiavi alle 23:59">
            🕛 Wipe 23:59 ({wipeCountdown})
          </span>
        </div>

        <button
          type="button"
          className="bc-panic-btn"
          onClick={executePanicWipe}
          title="1-tap immediato (senza conferma): azzera la stanza per tutti e distrugge chiavi/chat locali"
        >
          🔥 PANIC WIPE
        </button>
      </div>

      {/* =================================================================
          SUB-NAVIGATION TABS
         ================================================================= */}
      <div className="bc-tabs">
        <button
          type="button"
          className={`bc-tab ${activeTab === 'dm' ? 'active' : ''}`}
          onClick={() => setActiveTab('dm')}
        >
          <span>🔐 DM Privati</span>
          {totalUnread > 0 && <span className="bc-unread-dot">{totalUnread}</span>}
        </button>
        <button
          type="button"
          className={`bc-tab ${activeTab === 'geo' ? 'active' : ''}`}
          onClick={() => setActiveTab('geo')}
        >
          <span>📡 Geohash #{geohash}</span>
        </button>
        <button
          type="button"
          className={`bc-tab ${activeTab === 'identity' ? 'active' : ''}`}
          onClick={() => setActiveTab('identity')}
        >
          <span>🧅 Identità & Relay</span>
        </button>
      </div>

      {/* =================================================================
          MAIN STAGE
         ================================================================= */}
      <div className="bc-stage">
        {/* ---------------------------------------------------------------
            TAB 1: PRIVATE E2EE DMs (NIP-17/59 -48h + DAILY HKDF RATCHET)
           --------------------------------------------------------------- */}
        {activeTab === 'dm' && (
          <div className={`bc-dm-layout ${selectedPeer ? 'has-selection' : ''}`}>
            <aside className="bc-sidebar">
              <div className="bc-sidebar-actions">
                <button type="button" className="bc-btn" onClick={handleGenerateInvite}>
                  🛡️ + Invito
                </button>
                <button
                  type="button"
                  className="bc-btn secondary"
                  onClick={() => {
                    setAddContactOpen((v) => !v);
                    setInviteModal(null);
                    setAddContactError('');
                  }}
                >
                  ➕ Contatto
                </button>
              </div>

              {inviteModal && (
                <div className="bc-panel-box">
                  <div className="bc-panel-title">
                    <span>🛡️ Invito Daily Ratchet</span>
                    <button
                      type="button"
                      className="bc-contact-del"
                      onClick={() => setInviteModal(null)}
                      aria-label="Chiudi"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="bc-help-text">
                    Invia questo codice una sola volta all'altra persona: appena lo incolla in BitChat Lab, le vostre
                    chiavi si sincronizzano automaticamente con rotazione giornaliera HKDF.
                  </div>
                  <div className="bc-code-box">{inviteModal.inviteCode}</div>
                  <button
                    type="button"
                    className="bc-btn"
                    onClick={() => handleCopy(inviteModal.inviteCode, 'Codice invito Ratchet')}
                  >
                    📋 Copia Invito
                  </button>
                </div>
              )}

              {addContactOpen && (
                <form className="bc-panel-box" onSubmit={handleAddContactSubmit}>
                  <div className="bc-panel-title">
                    <span>➕ Nuovo Contatto</span>
                    <button
                      type="button"
                      className="bc-contact-del"
                      onClick={() => setAddContactOpen(false)}
                      aria-label="Chiudi"
                    >
                      ✕
                    </button>
                  </div>
                  <input
                    className="bc-input"
                    placeholder="Nome contatto (opzionale)"
                    value={addContactNick}
                    onChange={(e) => setAddContactNick(e.target.value)}
                    maxLength={24}
                  />
                  <textarea
                    className="bc-textarea"
                    placeholder="Incolla invito kgbc1:... (Daily Ratchet) oppure npub1... (BitChat nativo)"
                    value={addContactRaw}
                    onChange={(e) => setAddContactRaw(e.target.value)}
                    required
                  />
                  {addContactError && <div style={{ color: '#fda4af', fontSize: '0.66rem' }}>{addContactError}</div>}
                  <button type="submit" className="bc-btn">
                    🔐 Collega Contatto
                  </button>
                </form>
              )}

              <div className="bc-contact-list">
                {Object.values(contacts).length === 0 ? (
                  <div className="bc-help-text" style={{ padding: '14px 8px', textAlign: 'center' }}>
                    Nessun contatto ancora.
                    <br />
                    Crea un <strong>🛡️ + Invito</strong> per una chat con Daily Ratchet oppure aggiungi un{' '}
                    <code>npub1...</code> di BitChat!
                  </div>
                ) : (
                  Object.values(contacts).map((c) => (
                    <div
                      key={c.pkHex}
                      role="button"
                      tabIndex={0}
                      className={`bc-contact-item ${selectedPeerPk === c.pkHex ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedPeerPk(c.pkHex);
                        setContacts((prev) => ({
                          ...prev,
                          [c.pkHex]: { ...prev[c.pkHex], unread: 0 },
                        }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedPeerPk(c.pkHex);
                        }
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="bc-contact-name">
                          {c.nick} {c.unread > 0 && <span className="bc-unread-dot">{c.unread}</span>}
                        </div>
                        <div className="bc-contact-meta">
                          <span>{c.ratchet ? `🛡️ Ratchet D#${c.ratchet.day}` : '🔐 NIP-17'}</span>
                          <span>• {shortFingerprint(c.pkHex)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="bc-contact-del"
                        title="Elimina contatto e chiave ratchet"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setContacts((prev) => {
                            const copy = { ...prev };
                            delete copy[c.pkHex];
                            return copy;
                          });
                          setDmMessages((prev) => {
                            const copy = { ...prev };
                            delete copy[c.pkHex];
                            return copy;
                          });
                          if (selectedPeerPk === c.pkHex) setSelectedPeerPk(null);
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))
                )}
              </div>
            </aside>

            <section className="bc-chat-col">
              {selectedPeer ? (
                <>
                  <div className="bc-chat-head">
                    <div style={{ minWidth: 0 }}>
                      <div className="bc-chat-title">
                        <button
                          type="button"
                          className="bc-btn secondary"
                          style={{ padding: '3px 6px', fontSize: '0.62rem' }}
                          onClick={() => setSelectedPeerPk(null)}
                        >
                          ← Lista
                        </button>
                        <span>{selectedPeer.nick}</span>
                        <span className="bc-badge tor-on" style={{ fontSize: '0.58rem' }}>
                          {selectedPeer.ratchet ? `🛡️ RATCHET D#${selectedPeer.ratchet.day}` : '🔐 NIP-17/59'}
                        </span>
                      </div>
                      <div className="bc-chat-sub">
                        Gift Wrap NIP-59 • Orario fuzzed -48h • {shortFingerprint(selectedPeer.pkHex)}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 5 }}>
                      {selectedPeer.ratchet && (
                        <button
                          type="button"
                          className="bc-btn secondary"
                          title="Distruggi subito eventuale chiave di grazia del giorno precedente"
                          onClick={() => handleForceRotatePeer(selectedPeer.pkHex)}
                        >
                          🔄 Purge
                        </button>
                      )}
                      <button
                        type="button"
                        className="bc-btn secondary"
                        title="Pulisci messaggi di questa chat per ENTRAMBI (mantiene il contatto collegato)"
                        onClick={() => handleClearDmForBoth(selectedPeer.pkHex)}
                      >
                        🧹
                      </button>
                    </div>
                  </div>

                  <div className="bc-messages" ref={dmScrollRef}>
                    {activeDmThread.length === 0 ? (
                      <div className="bc-empty-state">
                        <div style={{ fontSize: '1.5rem' }}>🔐</div>
                        <div style={{ fontSize: '0.74rem', color: '#ecfdf5' }}>
                          Canale E2EE pronto con <strong>{selectedPeer.nick}</strong>
                        </div>
                        <div className="bc-help-text" style={{ maxWidth: 360 }}>
                          Ogni messaggio è cifrato nel tuo browser (NIP-44 v2 + NIP-59 Gift Wrap con timestamp
                          casuale fino a 48h nel passato
                          {selectedPeer.ratchet ? ' + Daily HKDF Ratchet' : ''}). Nessun testo in chiaro passa mai da
                          Kombat Goals.
                        </div>
                      </div>
                    ) : (
                      activeDmThread.map((m) => (
                        <div
                          key={m.id}
                          className={`bc-msg ${m.system ? 'system' : m.mine ? 'mine' : ''} ${m.error ? 'error-msg' : ''}`}
                        >
                          {!m.system && (
                            <div className="bc-msg-head">
                              <span>{m.mine ? `@${nickname}` : `@${selectedPeer.nick}`}</span>
                              <span>
                                {m.isRatchet ? `🛡️ D#${m.ratchetDay ?? ''}` : '🔐 NIP-17'} • {formatShortTime(m.createdAt)}
                              </span>
                            </div>
                          )}
                          <div className="bc-msg-body">{m.text}</div>
                          {!m.system && (
                            <div className="bc-msg-foot">
                              <span>wrap -48h fuzz</span>
                              {m.mine && ackCounts[m.id] > 0 && <span>✓ {ackCounts[m.id]} relay</span>}
                              {m.offlineWarn && <span style={{ color: '#fda4af' }}>⚠ proxy offline</span>}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <form className="bc-composer" onSubmit={handleSendDm}>
                    <input
                      className="bc-input"
                      placeholder="Scrivi messaggio E2EE... (/clear, /panic)"
                      value={dmInput}
                      onChange={(e) => setDmInput(e.target.value)}
                      maxLength={2000}
                    />
                    <button type="submit" className="bc-btn" disabled={!dmInput.trim()}>
                      INVIA ➤
                    </button>
                  </form>
                </>
              ) : (
                <div className="bc-empty-state">
                  <div style={{ fontSize: '1.8rem' }}>🛡️</div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#ecfdf5' }}>
                    BitChat Private E2EE (NIP-17 + Daily HKDF Ratchet)
                  </div>
                  <div className="bc-help-text" style={{ maxWidth: 420 }}>
                    Seleziona un contatto oppure clicca <strong>🛡️ + Invito</strong> per creare una chat privata con
                    rotazione automatica giornaliera delle chiavi (Forward Secrecy) e orari mascherati fino a 48 ore.
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                    <button type="button" className="bc-btn" onClick={handleGenerateInvite}>
                      🛡️ Genera Invito Ratchet
                    </button>
                    <button
                      type="button"
                      className="bc-btn secondary"
                      onClick={() => {
                        setAddContactOpen(true);
                        setInviteModal(null);
                      }}
                    >
                      ➕ Incolla Invito / npub
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ---------------------------------------------------------------
            TAB 2: GEOHASH PUBLIC EPHEMERAL ROOMS (Kind 20000 / 20001)
           --------------------------------------------------------------- */}
        {activeTab === 'geo' && (
          <div className="bc-chat-col" style={{ flex: 1 }}>
            <div className="bc-geo-bar">
              <div className="bc-geo-row">
                <form
                  style={{ display: 'flex', gap: 5, alignItems: 'center', flex: '1 1 180px' }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const g = normalizeGeohash(geoDraft);
                    setGeohash(g);
                    setGeoDraft(g);
                  }}
                >
                  <span style={{ color: '#4ade80', fontWeight: 700, fontSize: '0.78rem' }}>#</span>
                  <input
                    className="bc-input"
                    style={{ padding: '5px 8px', maxWidth: 130 }}
                    value={geoDraft}
                    onChange={(e) => setGeoDraft(e.target.value)}
                    placeholder="sr, u0n..."
                    maxLength={8}
                  />
                  <button type="submit" className="bc-btn">
                    Entra
                  </button>
                </form>

                <select
                  className="bc-input"
                  style={{ flex: '0 0 auto', width: 'auto', padding: '5px 6px', fontSize: '0.68rem' }}
                  value={geoPrecision}
                  onChange={(e) => setGeoPrecision(Number(e.target.value))}
                  aria-label="Precisione GPS"
                >
                  {GEOHASH_PRECISIONS.map((p) => (
                    <option key={p.level} value={p.level}>
                      {p.labelIt}
                    </option>
                  ))}
                </select>

                <button type="button" className="bc-btn secondary" onClick={handleUseLocalGps} disabled={gpsBusy}>
                  {gpsBusy ? '⏳ GPS...' : '📍 GPS Locale'}
                </button>

                <button
                  type="button"
                  className="bc-btn secondary"
                  title="Pulisci la stanza Geohash per tutti (mantiene identità e contatti)"
                  onClick={handleClearGeoForAll}
                >
                  🧹 Pulisci
                </button>
              </div>

              <div className="bc-geo-row">
                {GEOHASH_PRESETS.map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    className={`bc-chip ${geohash === p.code ? 'active' : ''}`}
                    onClick={() => {
                      setGeohash(p.code);
                      setGeoDraft(p.code);
                    }}
                  >
                    #{p.code} {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bc-peers-strip">
              <span
                className={`bc-badge ${openGeoRelayCount > 0 ? 'tor-on' : 'tor-boot'}`}
                style={{ fontSize: '0.6rem', padding: '1px 6px' }}
                title={`Georelay ufficiali BitChat per #${geohash}: ${exactGeoRelays.join(', ')}`}
              >
                📡 GeoRelay #{geohash}: {openGeoRelayCount}/{exactGeoRelays.length}
              </span>
              <span style={{ color: '#6ee7b7', whiteSpace: 'nowrap' }}>
                👥 Attivi ({activeGeoPeerList.length}):
              </span>
              {activeGeoPeerList.length === 0 ? (
                <span style={{ color: '#64748b' }}>nessun segnale recente in #{geohash}</span>
              ) : (
                activeGeoPeerList.map((peer) => (
                  <button
                    key={peer.pkHex}
                    type="button"
                    className="bc-peer-pill"
                    title="Clicca per avviare DM cifrato NIP-17 con questo utente"
                    onClick={() => openDmWithGeoPeer(peer)}
                  >
                    @{peer.nick}
                  </button>
                ))
              )}
            </div>

            <div className="bc-messages" ref={geoScrollRef}>
              {geoMessages.map((m) => (
                <div key={m.id} className={`bc-msg ${m.system ? 'system' : m.mine ? 'mine' : ''}`}>
                  {!m.system && (
                    <div className="bc-msg-head">
                      <button
                        type="button"
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          color: m.mine ? '#86efac' : '#7dd3fc',
                          cursor: m.mine ? 'default' : 'pointer',
                          font: 'inherit',
                          fontWeight: 700,
                        }}
                        onClick={() =>
                          !m.mine &&
                          openDmWithGeoPeer({ pkHex: m.pubkey, npub: m.npub, nick: m.nickname })
                        }
                        title={m.mine ? 'Tu' : 'Clicca per inviare un DM cifrato'}
                      >
                        @{m.nickname} {m.teleported ? '🌀' : ''}
                      </button>
                      <span>{formatShortTime(m.createdAt)}</span>
                    </div>
                  )}
                  <div className="bc-msg-body">{m.system ? m.text : m.content}</div>
                </div>
              ))}
            </div>

            <form className="bc-composer" onSubmit={handleSendGeo}>
              <input
                className="bc-input"
                placeholder={`Scrivi in #${geohash} (pubblico effimero)... /nick /who /geo /panic`}
                value={geoInput}
                onChange={(e) => setGeoInput(e.target.value)}
                maxLength={1000}
              />
              <button type="submit" className="bc-btn" disabled={!geoInput.trim()}>
                INVIA ➤
              </button>
            </form>
          </div>
        )}

        {/* ---------------------------------------------------------------
            TAB 3: IDENTITY, TOR CIRCUIT DIAGNOSTICS & ENCRYPTED BACKUP
           --------------------------------------------------------------- */}
        {activeTab === 'identity' && (
          <div className="bc-settings-scroll">
            <div className="bc-card">
              <div className="bc-card-title">
                <span>🪪 Identità Anonima BitChat / Nostr (Solo sul tuo dispositivo)</span>
                <span className="bc-badge tor-on">{identity.fingerprint}</span>
              </div>

              <div className="bc-geo-row">
                <label style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Nickname chat:</label>
                <input
                  className="bc-input"
                  style={{ maxWidth: 200, padding: '5px 8px' }}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value.slice(0, 24))}
                  maxLength={24}
                />
                <button
                  type="button"
                  className="bc-btn secondary"
                  onClick={() => handleCopy(identity.npub, 'Chiave pubblica npub')}
                >
                  📋 Copia npub
                </button>
              </div>

              <div className="bc-code-box">{identity.npub}</div>

              <div className="bc-geo-row">
                <button type="button" className="bc-btn secondary" onClick={() => setShowNsec((v) => !v)}>
                  {showNsec ? '🙈 Nascondi nsec' : '👁 Mostra chiave privata (nsec)'}
                </button>
                <button
                  type="button"
                  className="bc-btn danger"
                  onClick={() => {
                    if (tgManageTokenRef.current) {
                      disableTgAlertsForIdentity(identity.pkHex, tgManageTokenRef.current);
                      setTgManageToken('');
                      setTgPairInfo(null);
                    }
                    const fresh = generateIdentity();
                    setIdentity(fresh);
                    setNickname(getDefaultAnonNick(fresh));
                    transportRef.current?.clearSeenCache();
                    notify('🔑 Nuova identità anonima generata!', 'info');
                  }}
                >
                  🎲 Rigenera Identità
                </button>
              </div>

              {showNsec && (
                <div className="bc-code-box" style={{ borderColor: '#f43f5e', color: '#fda4af' }}>
                  {identity.nsec}
                </div>
              )}

              <div className="bc-geo-row">
                <input
                  className="bc-input"
                  placeholder="Importa chiave privata esistente (nsec1... o 64 hex)"
                  value={importNsecDraft}
                  onChange={(e) => setImportNsecDraft(e.target.value)}
                  type="password"
                />
                <button
                  type="button"
                  className="bc-btn"
                  disabled={!importNsecDraft.trim()}
                  onClick={handleImportNsec}
                >
                  Importa nsec
                </button>
              </div>
            </div>

            <div className="bc-card">
              <div className="bc-card-title">
                <span>🔔 Notifiche Telegram per DM Privati (Zero-Knowledge)</span>
                <span className={`bc-badge ${tgAlertState.active ? 'tor-on' : 'offline'}`}>
                  {tgAlertState.active
                    ? `ATTIVE (${tgAlertState.botKind === 'kompai' ? 'Kompai' : 'Telegram'})`
                    : 'DISATTIVE'}
                </span>
              </div>
              <div className="bc-help-text">
                Ricevi un avviso neutro su Telegram anche a <strong>browser chiuso</strong> quando arriva un nuovo DM
                privato. Il server osserva solo la tua chiave pubblica <code>npub</code> per i pacchetti cifrati{' '}
                <code>Kind 1059</code>: <strong>non conosce mai mittente né contenuto</strong>. Al 🔥 Panic Wipe
                l'avviso viene rimosso automaticamente.
              </div>

              {tgAlertState.active ? (
                <div className="bc-geo-row">
                  <button
                    type="button"
                    className="bc-btn"
                    disabled={tgBusy}
                    onClick={handleSendTestTgAlert}
                  >
                    🔔 Invia Notifica Test
                  </button>
                  <button
                    type="button"
                    className="bc-btn danger"
                    disabled={tgBusy}
                    onClick={handleDisableTgAlerts}
                  >
                    🔕 Disattiva Avvisi
                  </button>
                  <span className="bc-help-text">
                    Watcher relay DM: {tgAlertState.watcherRelaysOpen}/{tgAlertState.watcherRelaysTotal} aperti
                  </span>
                </div>
              ) : (
                <>
                  <div className="bc-geo-row">
                    {tgAlertState.accountBots.map((bot) => (
                      <button
                        key={bot.botKind}
                        type="button"
                        className="bc-btn"
                        disabled={tgBusy}
                        onClick={() => handleEnableAccountTgAlerts(bot.botKind)}
                      >
                        🔔 Attiva 1-Click ({bot.label})
                      </button>
                    ))}
                    {tgAlertState.arcadeBotConfigured && (
                      <button
                        type="button"
                        className={`bc-btn ${tgAlertState.accountBots.length > 0 ? 'secondary' : ''}`}
                        disabled={tgBusy}
                        onClick={handleStartAnonTgPair}
                      >
                        ✈ Collega Telegram Anonimo
                      </button>
                    )}
                  </div>

                  {tgPairInfo && (
                    <div className="bc-panel-box" style={{ margin: 0 }}>
                      <div className="bc-panel-title">
                        <span>✈ Completa collegamento su Telegram</span>
                        <button
                          type="button"
                          className="bc-contact-del"
                          onClick={() => setTgPairInfo(null)}
                        >
                          ✕
                        </button>
                      </div>
                      <div className="bc-help-text">
                        1) Clicca il pulsante qui sotto per aprire <strong>@{tgPairInfo.botUsername}</strong> su
                        Telegram e premi <strong>Avvia</strong> (codice: <code>{tgPairInfo.pairCode}</code>).
                        <br />
                        2) Questa pagina rileverà l'attivazione automaticamente in 3 secondi.
                      </div>
                      <div className="bc-geo-row">
                        <a
                          href={tgPairInfo.deepLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bc-btn"
                          style={{ textDecoration: 'none' }}
                        >
                          ✈ Apri @{tgPairInfo.botUsername}
                        </a>
                        <button
                          type="button"
                          className="bc-btn secondary"
                          onClick={() => fetchTgAlertStatus(identity.pkHex, tgManageToken)}
                        >
                          🔄 Verifica ora
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="bc-card">
              <div className="bc-card-title">
                <span>🧅 Blind Proxy Tor & Relay Pool ({openRelays.length}/{relayEntries.length} aperti)</span>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="bc-btn secondary"
                    style={{ padding: '3px 7px', fontSize: '0.62rem' }}
                    onClick={() => {
                      transportRef.current?.reconnectAll();
                      notify('🔄 Rotazione circuiti Tor in corso...', 'info');
                    }}
                  >
                    🔄 Ruota Circuiti Tor
                  </button>
                  <span className={`bc-badge ${netStatus.torReady ? 'tor-on' : 'tor-boot'}`}>
                    {netStatus.torInstalled
                      ? netStatus.torReady
                        ? 'Tor Daemon: 100%'
                        : `Tor Bootstrap: ${netStatus.torBootstrapPct}%`
                      : 'Tor non installato (dev locale)'}
                  </span>
                </div>
              </div>
              <div className="bc-help-text">
                Il proxy <code>/ws-bitchat</code> non riceve mai token Kombat Goals, non logga IP né contenuti e assegna
                un circuito Tor isolato (RFC 1929) per ogni singolo relay.
              </div>

              {relayEntries.map(([url, info]) => (
                <div key={url} className="bc-relay-row">
                  <span style={{ color: '#ecfdf5', wordBreak: 'break-all' }}>{url}</span>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span
                      className={`bc-badge ${
                        info.state === 'open'
                          ? info.transport === 'tor'
                            ? 'tor-on'
                            : 'proxy-direct'
                          : info.state === 'waiting_tor' || info.state === 'connecting'
                            ? 'tor-boot'
                            : 'offline'
                      }`}
                    >
                      {info.transport === 'tor' ? '🧅 TOR' : '🌐 DIRECT'} • {info.state}
                    </span>
                    {customRelays.includes(url) && (
                      <button
                        type="button"
                        className="bc-contact-del"
                        onClick={() => setCustomRelays((prev) => prev.filter((r) => r !== url))}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              ))}

              <form className="bc-geo-row" onSubmit={handleAddCustomRelay}>
                <input
                  className="bc-input"
                  placeholder="Aggiungi relay personalizzato wss://..."
                  value={newRelayUrl}
                  onChange={(e) => setNewRelayUrl(e.target.value)}
                />
                <button type="submit" className="bc-btn">
                  + Relay
                </button>
              </form>
            </div>

            <div className="bc-card">
              <div className="bc-card-title">
                <span>💾 Backup Cifrato Locale (PBKDF2-SHA256 + AES-256-GCM)</span>
              </div>
              <div className="bc-help-text">
                Esporta identità, contatti e chiavi Ratchet correnti in un file cifrato sul tuo dispositivo (mai sul
                server).
              </div>
              <div className="bc-geo-row">
                <input
                  className="bc-input"
                  type="password"
                  placeholder="Passphrase di cifratura (min. 6 caratteri)"
                  value={backupPass}
                  onChange={(e) => setBackupPass(e.target.value)}
                />
                <button
                  type="button"
                  className="bc-btn"
                  disabled={backupPass.length < 6}
                  onClick={handleExportBackup}
                >
                  ⬇ Esporta .bitchat.json
                </button>
              </div>
              <textarea
                className="bc-textarea"
                placeholder="Per ripristinare, incolla qui il contenuto del file .bitchat.json e inserisci la passphrase sopra"
                value={importBackupDraft}
                onChange={(e) => setImportBackupDraft(e.target.value)}
              />
              <button
                type="button"
                className="bc-btn secondary"
                disabled={!importBackupDraft.trim() || backupPass.length < 6}
                onClick={handleImportBackup}
              >
                ⬆ Ripristina Backup Cifrato
              </button>
            </div>

            <div className="bc-card">
              <div className="bc-card-title">
                <span>🛡️ Garanzie di Sicurezza Attive</span>
              </div>
              <div className="bc-help-text">
                • <strong>Crittografia 100% Client-Side:</strong> <code>nsec</code>, messaggi in chiaro e chiavi Ratchet
                non lasciano mai il browser.
                <br />• <strong>NIP-17 / NIP-44 v2 / NIP-59:</strong> mittente cifrato dentro il Seal, busta esterna con
                chiave effimera usa-e-getta e timestamp casuale fino a <strong>48 ore nel passato</strong>.
                <br />• <strong>Daily HKDF Ratchet + Wipe 23:59:</strong> chiavi unidirezionali giornaliere — un furto
                chiave domani non può decifrare i giorni passati; la cronologia si azzera automaticamente alle 23:59.
                <br />• <strong>Blind Proxy Tor:</strong> IP nascosto ai relay dietro circuiti Tor isolati; nessuna
                tabella sul database Neon.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
