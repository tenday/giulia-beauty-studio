/**
 * GIULIA BEAUTY STUDIO — Digital Fidelity Card Engine
 * Persisted cleanly inside studio_settings (`fidelity_config` + `fidelity_cards`)
 * so it works seamlessly on both local JSON store and production MySQL with zero migrations.
 */

const crypto = require('crypto');

const FIDELITY_CONFIG_KEY = 'fidelity_config';
const FIDELITY_CARDS_KEY = 'fidelity_cards';

const DEFAULT_FIDELITY_CONFIG = Object.freeze({
  enabled: true,
  stamps_required: 10,
  reward_title: '20% di Sconto o Nail Art Omaggio',
  reward_description:
    'Accumula 1 timbro per ogni appuntamento completato in studio: al raggiungimento della soglia scegli il 20% di sconto sul tuo trattamento oppure una Nail Art omaggio!',
  auto_stamp_on_complete: true,
  welcome_stamps: 0,
  card_subtitle: 'Club Esclusivo Clienti',
  geofence_lat: 45.6033,
  geofence_lng: 9.6152,
  geofence_message: 'Sei vicina a Giulia Beauty Studio ♡ Controlla i tuoi timbri o prenota il prossimo trattamento!',
});

function normalizeFidelityConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const stampsRequired = Math.max(
    3,
    Math.min(30, Number.parseInt(String(src.stamps_required ?? DEFAULT_FIDELITY_CONFIG.stamps_required), 10) || 10)
  );
  const welcomeStamps = Math.max(
    0,
    Math.min(stampsRequired - 1, Number.parseInt(String(src.welcome_stamps ?? 0), 10) || 0)
  );
  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : DEFAULT_FIDELITY_CONFIG.enabled,
    stamps_required: stampsRequired,
    reward_title: String(src.reward_title || DEFAULT_FIDELITY_CONFIG.reward_title).trim().slice(0, 120),
    reward_description: String(src.reward_description || DEFAULT_FIDELITY_CONFIG.reward_description).trim().slice(0, 420),
    auto_stamp_on_complete:
      src.auto_stamp_on_complete !== undefined
        ? Boolean(src.auto_stamp_on_complete)
        : DEFAULT_FIDELITY_CONFIG.auto_stamp_on_complete,
    welcome_stamps: welcomeStamps,
    card_subtitle: String(src.card_subtitle || DEFAULT_FIDELITY_CONFIG.card_subtitle).trim().slice(0, 80),
    geofence_lat: Number(src.geofence_lat || DEFAULT_FIDELITY_CONFIG.geofence_lat),
    geofence_lng: Number(src.geofence_lng || DEFAULT_FIDELITY_CONFIG.geofence_lng),
    geofence_message: String(src.geofence_message || DEFAULT_FIDELITY_CONFIG.geofence_message).trim().slice(0, 200),
  };
}

function normalizePhoneDigits(phone) {
  let clean = String(phone || '').replace(/[^\d]/g, '');
  if (clean.startsWith('00')) clean = clean.slice(2);
  if (clean.startsWith('39') && clean.length >= 11) clean = clean.slice(2);
  return clean;
}

function generateCardToken() {
  return `gbs_fid_${crypto.randomBytes(12).toString('hex')}`;
}

function generateShortCode(clientId) {
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `GBS-F${String(clientId || 0).padStart(3, '0')}-${rand}`;
}

function extractFirstName(fullName) {
  const parts = String(fullName || 'Cliente').trim().split(/\s+/);
  return parts[0] || 'Cliente';
}

function normalizeCardsMap(raw) {
  const src = raw && typeof raw === 'object' && raw.by_client && typeof raw.by_client === 'object'
    ? raw.by_client
    : raw && typeof raw === 'object'
    ? raw
    : {};
  const clean = {};
  for (const [k, v] of Object.entries(src)) {
    const cid = Number.parseInt(k, 10) || 0;
    if (cid <= 0 || !v || typeof v !== 'object') continue;
    clean[String(cid)] = {
      client_id: cid,
      token: String(v.token || generateCardToken()),
      code: String(v.code || generateShortCode(cid)),
      stamps: Math.max(0, Number.parseInt(String(v.stamps ?? 0), 10) || 0),
      total_stamps_earned: Math.max(0, Number.parseInt(String(v.total_stamps_earned ?? 0), 10) || 0),
      rewards_redeemed: Math.max(0, Number.parseInt(String(v.rewards_redeemed ?? 0), 10) || 0),
      stamped_appt_ids: Array.isArray(v.stamped_appt_ids)
        ? Array.from(new Set(v.stamped_appt_ids.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0))).slice(-200)
        : [],
      history: Array.isArray(v.history) ? v.history.slice(0, 25) : [],
      created_at: String(v.created_at || new Date().toISOString()),
      updated_at: String(v.updated_at || new Date().toISOString()),
    };
  }
  return clean;
}

async function getFidelityConfig(store) {
  const raw = await store.getStudioSetting(FIDELITY_CONFIG_KEY);
  return normalizeFidelityConfig(raw);
}

async function saveFidelityConfig(store, patch) {
  const current = await getFidelityConfig(store);
  const next = normalizeFidelityConfig({ ...current, ...(patch || {}) });
  await store.saveStudioSetting(FIDELITY_CONFIG_KEY, next);
  return next;
}

async function getCardsMap(store) {
  const raw = await store.getStudioSetting(FIDELITY_CARDS_KEY);
  return normalizeCardsMap(raw);
}

async function saveCardsMap(store, mapObj) {
  await store.saveStudioSetting(FIDELITY_CARDS_KEY, { by_client: mapObj });
  return mapObj;
}

function ensureClientCardInMap(cardsMap, clientId, config, nowStr) {
  const key = String(clientId);
  if (cardsMap[key]) return { card: cardsMap[key], created: false };
  const initialStamps = Math.max(0, Number(config.welcome_stamps || 0));
  const card = {
    client_id: Number(clientId),
    token: generateCardToken(),
    code: generateShortCode(clientId),
    stamps: initialStamps,
    total_stamps_earned: initialStamps,
    rewards_redeemed: 0,
    stamped_appt_ids: [],
    history: initialStamps > 0
      ? [
          {
            id: `ev_${Date.now()}`,
            type: 'stamp',
            delta: initialStamps,
            note: 'Timbri di benvenuto Club Fedeltà',
            at: nowStr,
          },
        ]
      : [],
    created_at: nowStr,
    updated_at: nowStr,
  };
  cardsMap[key] = card;
  return { card, created: true };
}

async function ensureClientFidelityCard(store, clientId, nowStr) {
  const cid = Number.parseInt(String(clientId || '0'), 10) || 0;
  if (cid <= 0) {
    const err = new Error('ID cliente non valido.');
    err.status = 422;
    throw err;
  }
  const [config, cardsMap] = await Promise.all([getFidelityConfig(store), getCardsMap(store)]);
  const { card, created } = ensureClientCardInMap(cardsMap, cid, config, nowStr);
  if (created) {
    await saveCardsMap(store, cardsMap);
  }
  return { config, card };
}

async function mutateClientFidelity(store, { clientId, action, delta = 1, note = '', appointmentId = 0, nowStr }) {
  const cid = Number.parseInt(String(clientId || '0'), 10) || 0;
  if (cid <= 0) {
    const err = new Error('ID cliente non valido.');
    err.status = 422;
    throw err;
  }
  const [config, cardsMap] = await Promise.all([getFidelityConfig(store), getCardsMap(store)]);
  const { card } = ensureClientCardInMap(cardsMap, cid, config, nowStr);
  const safeNote = String(note || '').trim().slice(0, 180);
  const apptId = Number(appointmentId || 0);

  if (action === 'auto_stamp') {
    if (!config.enabled || !config.auto_stamp_on_complete) {
      return { skipped: true, reason: 'AUTO_STAMP_DISABLED', card, config };
    }
    if (apptId > 0 && card.stamped_appt_ids.includes(apptId)) {
      return { skipped: true, reason: 'ALREADY_STAMPED', card, config };
    }
    card.stamps += 1;
    card.total_stamps_earned += 1;
    if (apptId > 0) {
      card.stamped_appt_ids = Array.from(new Set([...card.stamped_appt_ids, apptId])).slice(-200);
    }
    card.history.unshift({
      id: `ev_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      type: 'stamp',
      delta: 1,
      note: safeNote || 'Appuntamento completato in studio',
      appointment_id: apptId || undefined,
      at: nowStr,
    });
    card.history = card.history.slice(0, 25);
    card.updated_at = nowStr;
    await saveCardsMap(store, cardsMap);
    return { skipped: false, card, config };
  }

  if (action === 'add_stamp') {
    const inc = Math.max(1, Math.min(20, Number.parseInt(String(delta || '1'), 10) || 1));
    card.stamps += inc;
    card.total_stamps_earned += inc;
    card.history.unshift({
      id: `ev_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      type: 'stamp',
      delta: inc,
      note: safeNote || (inc === 1 ? 'Timbro aggiunto in studio' : `+${inc} timbri aggiunti in studio`),
      at: nowStr,
    });
    card.history = card.history.slice(0, 25);
    card.updated_at = nowStr;
    await saveCardsMap(store, cardsMap);
    return { card, config };
  }

  if (action === 'remove_stamp') {
    if (card.stamps <= 0) {
      const err = new Error('La cliente ha già 0 timbri attivi.');
      err.status = 422;
      throw err;
    }
    card.stamps = Math.max(0, card.stamps - 1);
    card.history.unshift({
      id: `ev_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      type: 'adjust',
      delta: -1,
      note: safeNote || 'Rettifica timbro (-1)',
      at: nowStr,
    });
    card.history = card.history.slice(0, 25);
    card.updated_at = nowStr;
    await saveCardsMap(store, cardsMap);
    return { card, config };
  }

  if (action === 'redeem') {
    const reqStamps = config.stamps_required;
    if (card.stamps < reqStamps) {
      const err = new Error(`Servono almeno ${reqStamps} timbri per riscattare il premio (attuali: ${card.stamps}).`);
      err.status = 422;
      throw err;
    }
    card.stamps -= reqStamps;
    card.rewards_redeemed += 1;
    card.history.unshift({
      id: `ev_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      type: 'redeem',
      delta: -reqStamps,
      note: safeNote || `Premio riscattato: ${config.reward_title}`,
      at: nowStr,
    });
    card.history = card.history.slice(0, 25);
    card.updated_at = nowStr;
    await saveCardsMap(store, cardsMap);
    return { card, config };
  }

  await saveCardsMap(store, cardsMap);
  return { card, config };
}

async function buildAdminFidelityPayload(store, origin) {
  const [config, cardsMap, clients] = await Promise.all([
    getFidelityConfig(store),
    getCardsMap(store),
    store.listClients(''),
  ]);

  const cleanOrigin = String(origin || 'https://giuliabeautystudio.com').replace(/\/+$/, '');
  const list = (clients || []).map((c) => {
    const cid = Number(c.id);
    const card = cardsMap[String(cid)] || null;
    const stamps = card ? card.stamps : 0;
    const reqStamps = config.stamps_required;
    const rewardReady = stamps >= reqStamps;
    return {
      client_id: cid,
      client_name: c.full_name || c.name || 'Cliente',
      client_phone: c.phone || '',
      client_email: c.email || '',
      total_visits: Number(c.appointments_count || c.total_visits || 0),
      has_card: Boolean(card),
      token: card ? card.token : '',
      code: card ? card.code : '',
      card_url: card ? `${cleanOrigin}/fidelity.html?c=${encodeURIComponent(card.token)}` : '',
      stamps,
      stamps_required: reqStamps,
      remaining: Math.max(0, reqStamps - stamps),
      reward_ready: rewardReady,
      total_stamps_earned: card ? card.total_stamps_earned : 0,
      rewards_redeemed: card ? card.rewards_redeemed : 0,
      history: card ? card.history.slice(0, 8) : [],
      updated_at: card ? card.updated_at : '',
    };
  });

  // Sort: reward ready first, then highest stamps, then alphabetical
  list.sort((a, b) => {
    if (a.reward_ready !== b.reward_ready) return a.reward_ready ? -1 : 1;
    if (b.stamps !== a.stamps) return b.stamps - a.stamps;
    if (b.total_stamps_earned !== a.total_stamps_earned) return b.total_stamps_earned - a.total_stamps_earned;
    return String(a.client_name).localeCompare(String(b.client_name), 'it');
  });

  const stats = {
    total_clients: list.length,
    active_cards: list.filter((x) => x.has_card).length,
    total_stamps: list.reduce((sum, x) => sum + x.stamps, 0),
    rewards_ready: list.filter((x) => x.reward_ready).length,
    total_redeemed: list.reduce((sum, x) => sum + x.rewards_redeemed, 0),
  };

  return { config, stats, cards: list };
}

async function getPublicFidelityCard(store, { token = '', code = '' }) {
  const cleanToken = String(token || '').trim();
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanToken && !cleanCode) return null;

  const [config, cardsMap, clients] = await Promise.all([
    getFidelityConfig(store),
    getCardsMap(store),
    store.listClients(''),
  ]);

  const foundCard = Object.values(cardsMap).find(
    (card) => (cleanToken && card.token === cleanToken) || (cleanCode && card.code.toUpperCase() === cleanCode)
  );
  if (!foundCard) return null;

  const client = (clients || []).find((c) => Number(c.id) === Number(foundCard.client_id));
  const reqStamps = config.stamps_required;

  return {
    config: {
      enabled: config.enabled,
      stamps_required: reqStamps,
      reward_title: config.reward_title,
      reward_description: config.reward_description,
      card_subtitle: config.card_subtitle,
    },
    card: {
      first_name: extractFirstName(client ? (client.full_name || client.name) : 'Cliente'),
      code: foundCard.code,
      token: foundCard.token,
      stamps: foundCard.stamps,
      stamps_required: reqStamps,
      remaining: Math.max(0, reqStamps - foundCard.stamps),
      reward_ready: foundCard.stamps >= reqStamps,
      total_stamps_earned: foundCard.total_stamps_earned,
      rewards_redeemed: foundCard.rewards_redeemed,
      history: (foundCard.history || []).slice(0, 12).map((ev) => ({
        type: ev.type,
        delta: ev.delta,
        note: ev.note,
        at: ev.at,
      })),
    },
  };
}

async function lookupPublicFidelityByPhone(store, { phone, nowStr }) {
  const digits = normalizePhoneDigits(phone);
  if (digits.length < 7) {
    const err = new Error('Inserisci un numero di telefono valido.');
    err.status = 422;
    throw err;
  }

  const clients = await store.listClients('');
  const matched = (clients || []).find((c) => {
    const cDigits = normalizePhoneDigits(c.phone || c.phone_normalized || '');
    return cDigits && (cDigits === digits || cDigits.endsWith(digits) || digits.endsWith(cDigits));
  });

  if (!matched) {
    return {
      found: false,
      message: 'Non risulti ancora registrata nel Club Fedeltà: prenota il tuo primo trattamento per attivare subito la tua tessera!',
    };
  }

  const { config, card } = await ensureClientFidelityCard(store, matched.id, nowStr);
  const reqStamps = config.stamps_required;
  return {
    found: true,
    first_name: extractFirstName(matched.full_name || matched.name),
    code: card.code,
    token: card.token,
    card_url: `/fidelity.html?c=${encodeURIComponent(card.token)}`,
    stamps: card.stamps,
    stamps_required: reqStamps,
    remaining: Math.max(0, reqStamps - card.stamps),
    reward_ready: card.stamps >= reqStamps,
    reward_title: config.reward_title,
  };
}

module.exports = {
  getFidelityConfig,
  saveFidelityConfig,
  ensureClientFidelityCard,
  mutateClientFidelity,
  buildAdminFidelityPayload,
  getPublicFidelityCard,
  lookupPublicFidelityByPhone,
};
