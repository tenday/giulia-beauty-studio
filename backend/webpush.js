/**
 * GIULIA BEAUTY STUDIO — Web Push Notifications (VAPID)
 * Sends native push notifications to installed PWA / Home Screen devices (iOS 16.4+, Android, Desktop)
 * whenever a new public booking arrives from the website.
 */

const crypto = require('crypto');

let webpush = null;
try {
  webpush = require('web-push');
} catch {
  webpush = null;
}

const VAPID_SETTING_KEY = 'web_push_vapid';
const SUBS_SETTING_KEY = 'web_push_subscriptions';
const MAX_SUBSCRIPTIONS = 25;

function hashEndpoint(endpoint) {
  return crypto.createHash('sha256').update(String(endpoint || '')).digest('hex').slice(0, 16);
}

function normalizeSubscription(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const endpoint = String(raw.endpoint || '').trim();
  const keys = raw.keys && typeof raw.keys === 'object' ? raw.keys : {};
  const p256dh = String(keys.p256dh || '').trim();
  const auth = String(keys.auth || '').trim();
  if (!endpoint || !/^https:\/\//i.test(endpoint) || !p256dh || !auth) return null;
  return {
    endpoint,
    keys: { p256dh, auth },
  };
}

function normalizeSubscriptionsStore(raw) {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw && raw.items) ? raw.items : [];
  const seen = new Set();
  const clean = [];
  for (const item of list) {
    const sub = normalizeSubscription(item && item.subscription ? item.subscription : item);
    if (!sub || seen.has(sub.endpoint)) continue;
    seen.add(sub.endpoint);
    clean.push({
      endpoint: sub.endpoint,
      keys: sub.keys,
      label: String(item.label || '').trim().slice(0, 80),
      user_agent: String(item.user_agent || '').trim().slice(0, 180),
      created_at: String(item.created_at || new Date().toISOString()),
      updated_at: String(item.updated_at || new Date().toISOString()),
    });
  }
  return clean.slice(-MAX_SUBSCRIPTIONS);
}

async function getOrCreateVapidConfig(store) {
  if (!webpush) {
    return { enabled: false, reason: 'web-push package not installed' };
  }

  const envPub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubj = String(process.env.VAPID_SUBJECT || 'mailto:info@giuliabeautystudio.com').trim();

  if (envPub && envPriv) {
    return {
      enabled: true,
      publicKey: envPub,
      privateKey: envPriv,
      subject: envSubj,
      source: 'env',
    };
  }

  let stored = null;
  try {
    stored = await store.getStudioSetting(VAPID_SETTING_KEY);
  } catch {
    stored = null;
  }

  if (stored && stored.publicKey && stored.privateKey) {
    return {
      enabled: true,
      publicKey: String(stored.publicKey),
      privateKey: String(stored.privateKey),
      subject: String(stored.subject || envSubj),
      source: 'db',
    };
  }

  const generated = webpush.generateVAPIDKeys();
  const record = {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject: envSubj,
    created_at: new Date().toISOString(),
  };
  await store.saveStudioSetting(VAPID_SETTING_KEY, record);
  return {
    enabled: true,
    publicKey: record.publicKey,
    privateKey: record.privateKey,
    subject: record.subject,
    source: 'db',
  };
}

async function listPushSubscriptions(store) {
  const raw = await store.getStudioSetting(SUBS_SETTING_KEY);
  return normalizeSubscriptionsStore(raw);
}

async function upsertPushSubscription(store, { subscription, label = '', userAgent = '' }) {
  const cleanSub = normalizeSubscription(subscription);
  if (!cleanSub) {
    const err = new Error('Sottoscrizione push non valida (endpoint HTTPS e chiavi p256dh/auth obbligatori).');
    err.status = 400;
    throw err;
  }

  const items = await listPushSubscriptions(store);
  const nowIso = new Date().toISOString();
  const existingIdx = items.findIndex((i) => i.endpoint === cleanSub.endpoint);
  const safeLabel = String(label || '').trim().slice(0, 80) || inferDeviceLabel(userAgent);
  const record = {
    endpoint: cleanSub.endpoint,
    keys: cleanSub.keys,
    label: safeLabel,
    user_agent: String(userAgent || '').trim().slice(0, 180),
    created_at: existingIdx >= 0 ? items[existingIdx].created_at : nowIso,
    updated_at: nowIso,
  };

  if (existingIdx >= 0) {
    items[existingIdx] = record;
  } else {
    items.push(record);
  }

  const trimmed = items.slice(-MAX_SUBSCRIPTIONS);
  await store.saveStudioSetting(SUBS_SETTING_KEY, { items: trimmed });
  return {
    endpoint_hash: hashEndpoint(record.endpoint),
    label: record.label,
    total: trimmed.length,
  };
}

async function removePushSubscription(store, endpoint) {
  const target = String(endpoint || '').trim();
  const items = await listPushSubscriptions(store);
  const next = target ? items.filter((i) => i.endpoint !== target) : items;
  if (next.length !== items.length) {
    await store.saveStudioSetting(SUBS_SETTING_KEY, { items: next });
  }
  return { removed: items.length - next.length, total: next.length };
}

function inferDeviceLabel(ua = '') {
  const s = String(ua || '');
  if (/iPhone/i.test(s)) return 'iPhone';
  if (/iPad/i.test(s)) return 'iPad';
  if (/Android/i.test(s)) return 'Android';
  if (/Macintosh|Mac OS/i.test(s)) return 'Mac';
  if (/Windows/i.test(s)) return 'Windows PC';
  return 'Dispositivo';
}

async function sendPushToAll(store, payload, { onlyEndpoint = '' } = {}) {
  const cfg = await getOrCreateVapidConfig(store);
  if (!cfg.enabled) {
    return { sent: 0, failed: 0, pruned: 0, total: 0, disabled: true };
  }

  const items = await listPushSubscriptions(store);
  const targets = onlyEndpoint
    ? items.filter((i) => i.endpoint === onlyEndpoint)
    : items;

  if (!targets.length) {
    return { sent: 0, failed: 0, pruned: 0, total: 0 };
  }

  if (process.env.GBS_DISABLE_PUSH === '1') {
    return { sent: targets.length, failed: 0, pruned: 0, total: targets.length, dryRun: true };
  }

  webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
  const body = JSON.stringify(payload || {});

  let sent = 0;
  let failed = 0;
  const expiredEndpoints = new Set();

  await Promise.all(
    targets.map(async (item) => {
      try {
        await webpush.sendNotification(
          { endpoint: item.endpoint, keys: item.keys },
          body,
          { TTL: 86400, urgency: 'high' }
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const code = Number(err && err.statusCode);
        if (code === 404 || code === 410) {
          expiredEndpoints.add(item.endpoint);
        }
      }
    })
  );

  if (expiredEndpoints.size > 0) {
    const surviving = items.filter((i) => !expiredEndpoints.has(i.endpoint));
    await store.saveStudioSetting(SUBS_SETTING_KEY, { items: surviving });
  }

  return {
    sent,
    failed,
    pruned: expiredEndpoints.size,
    total: targets.length,
  };
}

function formatItShortDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) return String(isoDate || '');
  const months = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
  const [, m, d] = String(isoDate).split('-').map(Number);
  return `${d} ${months[(m || 1) - 1] || ''}`.trim();
}

async function notifyAdminsNewPublicBooking(store, booking) {
  const id = Number(booking.appointmentId || booking.id || 0);
  const isVoucher = booking.mode === 'voucher';
  const clientName = String(booking.clientName || 'Nuova cliente').trim();
  const services = String(booking.servicesSummary || 'Trattamento').trim();
  const dateLabel = formatItShortDate(booking.appointmentDate);
  const timeLabel = String(booking.startTime || '').slice(0, 5);
  const priceNum = Number(booking.totalPrice || 0);
  const priceText = priceNum > 0 ? ` (€ ${priceNum.toFixed(2).replace('.', ',')})` : '';

  const title = isVoucher
    ? 'Nuova richiesta Voucher ✨'
    : 'Nuova prenotazione dal sito ✨';

  const body = isVoucher
    ? `${clientName} — ${services}${priceText}`
    : `${clientName} · ${dateLabel} ore ${timeLabel} — ${services}${priceText}`;

  return sendPushToAll(store, {
    title,
    body,
    icon: '/assets/icon-192.png',
    badge: '/assets/icon-192.png',
    tag: id > 0 ? `gbs-booking-${id}` : `gbs-booking-${Date.now()}`,
    url: id > 0 ? `/agenda.html?view=inbox&booking=${id}` : '/agenda.html?view=inbox',
    bookingId: id,
    timestamp: Date.now(),
  });
}

module.exports = {
  hashEndpoint,
  getOrCreateVapidConfig,
  listPushSubscriptions,
  upsertPushSubscription,
  removePushSubscription,
  sendPushToAll,
  notifyAdminsNewPublicBooking,
};
