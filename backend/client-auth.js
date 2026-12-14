/**
 * GIULIA BEAUTY STUDIO — Client Account Registration, Login & Session Auth
 * Keeps Fidelity Cards & appointment history strictly personal and authenticated.
 * Persisted cleanly inside studio_settings (`client_accounts`, `client_sessions`, `client_reset_otps`).
 */

const crypto = require('crypto');
const {
  hashPassword,
  verifyPassword,
  hashSessionToken,
  parseCookies,
  normalizePhone,
} = require('./helpers');
const {
  getFidelityConfig,
  ensureClientFidelityCard,
} = require('./fidelity');

const CLIENT_SESSION_COOKIE = 'gbs_client_session';
const CLIENT_SESSION_TTL_DAYS = 30;
const ACCOUNTS_KEY = 'client_accounts';
const SESSIONS_KEY = 'client_sessions';
const OTPS_KEY = 'client_reset_otps';

function normalizeEmail(raw) {
  return String(raw || '').trim().toLowerCase();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

function normalizePhoneTail(phone) {
  let d = String(phone || '').replace(/[^\d]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('39') && d.length >= 11) d = d.slice(2);
  return d;
}

function extractFirstName(fullName) {
  const parts = String(fullName || 'Cliente').trim().split(/\s+/);
  return parts[0] || 'Cliente';
}

async function loadAccounts(store) {
  const raw = await store.getStudioSetting(ACCOUNTS_KEY);
  const items = Array.isArray(raw && raw.items) ? raw.items : [];
  return items.filter((a) => a && a.client_id && a.email && a.password_hash);
}

async function saveAccounts(store, items) {
  await store.saveStudioSetting(ACCOUNTS_KEY, { items });
}

async function loadSessions(store) {
  const raw = await store.getStudioSetting(SESSIONS_KEY);
  const now = Date.now();
  const items = Array.isArray(raw && raw.items) ? raw.items : [];
  return items.filter((s) => s && s.token_hash && s.account_id && Number(s.expires_at || 0) > now);
}

async function saveSessions(store, items) {
  await store.saveStudioSetting(SESSIONS_KEY, { items: items.slice(-600) });
}

async function createClientSession(store, accountId) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const expiresAt = now + CLIENT_SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

  const sessions = await loadSessions(store);
  sessions.push({
    token_hash: tokenHash,
    account_id: String(accountId),
    created_at: now,
    expires_at: expiresAt,
  });
  await saveSessions(store, sessions);
  return { rawToken, expiresAt };
}

function setClientSessionCookie(res, rawToken) {
  const maxAge = CLIENT_SESSION_TTL_DAYS * 24 * 60 * 60;
  const isSecure = String(process.env.COOKIE_SECURE || '').toLowerCase() === 'true' || process.env.NODE_ENV === 'production';
  const parts = [
    `${CLIENT_SESSION_COOKIE}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (isSecure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

function clearClientSessionCookie(res) {
  const isSecure = String(process.env.COOKIE_SECURE || '').toLowerCase() === 'true' || process.env.NODE_ENV === 'production';
  const parts = [
    `${CLIENT_SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isSecure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

async function buildAuthenticatedClientPayload(store, account, nowStr) {
  const clients = await store.listClients('');
  const client = (clients || []).find((c) => Number(c.id) === Number(account.client_id));
  if (!client) return null;

  const { config, card } = await ensureClientFidelityCard(store, client.id, nowStr);
  const appts = await store.listAppointments({
    startDate: '',
    endDate: '',
    status: '',
    clientId: Number(client.id),
  });

  const sortedAppts = (appts || [])
    .filter((a) => a.status !== 'cancelled')
    .slice()
    .sort((a, b) => {
      const da = `${a.appointment_date || ''} ${a.start_time || ''}`;
      const db = `${b.appointment_date || ''} ${b.start_time || ''}`;
      return db.localeCompare(da);
    })
    .slice(0, 20)
    .map((a) => ({
      id: Number(a.id),
      booking_code: a.booking_code || '',
      appointment_date: a.appointment_date || '',
      start_time: String(a.start_time || '').slice(0, 5),
      duration_minutes: Number(a.duration_minutes || 60),
      services_summary: a.services_summary || 'Trattamento',
      total_price: Number(a.total_price || 0),
      status: a.status || 'confirmed',
      operator_name: a.operator_name || 'Giulia',
    }));

  const fullName = client.full_name || client.name || 'Cliente';
  const reqStamps = config.stamps_required;

  return {
    authenticated: true,
    client: {
      id: Number(client.id),
      full_name: fullName,
      first_name: extractFirstName(fullName),
      phone: client.phone || '',
      email: client.email || account.email,
    },
    config: {
      enabled: config.enabled,
      stamps_required: reqStamps,
      reward_title: config.reward_title,
      reward_description: config.reward_description,
      card_subtitle: config.card_subtitle,
    },
    card: {
      first_name: extractFirstName(fullName),
      code: card.code,
      token: card.token,
      stamps: card.stamps,
      stamps_required: reqStamps,
      remaining: Math.max(0, reqStamps - card.stamps),
      reward_ready: card.stamps >= reqStamps,
      total_stamps_earned: card.total_stamps_earned,
      rewards_redeemed: card.rewards_redeemed,
      history: (card.history || []).slice(0, 15).map((ev) => ({
        type: ev.type,
        delta: ev.delta,
        note: ev.note,
        at: ev.at,
      })),
    },
    appointments: sortedAppts,
  };
}

async function resolveClientSession(store, req, nowStr) {
  const cookies = parseCookies(req);
  const rawToken = String(cookies[CLIENT_SESSION_COOKIE] || '').trim();
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const sessions = await loadSessions(store);
  const session = sessions.find((s) => s.token_hash === tokenHash);
  if (!session) return null;

  const accounts = await loadAccounts(store);
  const account = accounts.find((a) => String(a.id) === String(session.account_id));
  if (!account) return null;

  return buildAuthenticatedClientPayload(store, account, nowStr);
}

async function registerClientAccount(store, {
  fullName,
  phone,
  email,
  password,
  privacyAccepted,
  marketingConsent,
  privacyVersion,
  nowStr,
  ipHash,
}) {
  const cleanName = String(fullName || '').trim().slice(0, 120);
  const cleanPhone = String(phone || '').trim().slice(0, 32);
  const cleanEmail = normalizeEmail(email);
  const cleanPwd = String(password || '');
  const phoneTail = normalizePhoneTail(cleanPhone);

  if (cleanName.length < 2) {
    const err = new Error('Inserisci il tuo nome e cognome.');
    err.status = 422;
    throw err;
  }
  if (phoneTail.length < 7) {
    const err = new Error('Inserisci un numero di telefono valido.');
    err.status = 422;
    throw err;
  }
  if (!isValidEmail(cleanEmail)) {
    const err = new Error('Inserisci un indirizzo email valido.');
    err.status = 422;
    throw err;
  }
  if (cleanPwd.length < 6) {
    const err = new Error('La password deve contenere almeno 6 caratteri.');
    err.status = 422;
    throw err;
  }
  if (!privacyAccepted) {
    const err = new Error('Per registrarti devi accettare l’Informativa Privacy GDPR.');
    err.status = 422;
    throw err;
  }

  const accounts = await loadAccounts(store);
  const duplicate = accounts.find(
    (a) => normalizeEmail(a.email) === cleanEmail || (a.phone_tail && a.phone_tail === phoneTail)
  );
  if (duplicate) {
    const err = new Error('Esiste già un account registrato con questa email o questo numero di telefono. Accedi oppure recupera la password.');
    err.status = 409;
    err.code = 'ACCOUNT_EXISTS';
    throw err;
  }

  // Link to existing CRM client if phone or email already exists (preserves existing stamps & bookings!)
  const clients = await store.listClients('');
  let existingClient = (clients || []).find((c) => {
    const cTail = normalizePhoneTail(c.phone || c.phone_normalized || '');
    const cEmail = normalizeEmail(c.email || '');
    return (cTail && cTail === phoneTail) || (cEmail && cEmail === cleanEmail);
  });

  let clientId = 0;
  if (existingClient) {
    clientId = Number(existingClient.id);
    if (!existingClient.email || !existingClient.privacy_accepted) {
      await store.saveClient({
        id: clientId,
        fullName: existingClient.full_name || cleanName,
        phoneRaw: existingClient.phone || cleanPhone,
        phoneNorm: normalizePhone(existingClient.phone || cleanPhone),
        email: existingClient.email || cleanEmail,
        birthDate: existingClient.birth_date || null,
        allergiesNotes: existingClient.allergies_notes || '',
        preferencesNotes: existingClient.preferences_notes || '',
        privacyAccepted: true,
        marketingConsent: Boolean(existingClient.marketing_consent || marketingConsent),
        privacyVersion,
        nowStr,
        ipHash,
      });
    }
  } else {
    const created = await store.saveClient({
      id: 0,
      fullName: cleanName,
      phoneRaw: cleanPhone,
      phoneNorm: normalizePhone(cleanPhone),
      email: cleanEmail,
      birthDate: null,
      allergiesNotes: '',
      preferencesNotes: '',
      privacyAccepted: true,
      marketingConsent: Boolean(marketingConsent),
      privacyVersion,
      nowStr,
      ipHash,
    });
    clientId = Number(created && created.id ? created.id : created);
  }

  const account = {
    id: `ca_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    client_id: clientId,
    email: cleanEmail,
    phone_tail: phoneTail,
    password_hash: hashPassword(cleanPwd),
    created_at: nowStr,
    updated_at: nowStr,
  };
  accounts.push(account);
  await saveAccounts(store, accounts);

  const { rawToken } = await createClientSession(store, account.id);
  const payload = await buildAuthenticatedClientPayload(store, account, nowStr);
  return { rawToken, payload };
}

async function loginClientAccount(store, { identifier, password, nowStr }) {
  const rawId = String(identifier || '').trim();
  const cleanPwd = String(password || '');
  if (!rawId || !cleanPwd) {
    const err = new Error('Inserisci email (o telefono) e password.');
    err.status = 422;
    throw err;
  }

  const accounts = await loadAccounts(store);
  const isEmailInput = rawId.includes('@');
  const needleEmail = normalizeEmail(rawId);
  const needlePhone = normalizePhoneTail(rawId);

  const account = accounts.find((a) =>
    isEmailInput
      ? normalizeEmail(a.email) === needleEmail
      : needlePhone.length >= 7 && a.phone_tail === needlePhone
  );

  if (!account || !verifyPassword(cleanPwd, account.password_hash)) {
    const err = new Error('Credenziali non valide. Controlla email/telefono e password.');
    err.status = 401;
    err.code = 'INVALID_CREDENTIALS';
    throw err;
  }

  const { rawToken } = await createClientSession(store, account.id);
  const payload = await buildAuthenticatedClientPayload(store, account, nowStr);
  return { rawToken, payload };
}

async function logoutClientSession(store, req) {
  const cookies = parseCookies(req);
  const rawToken = String(cookies[CLIENT_SESSION_COOKIE] || '').trim();
  if (!rawToken) return;
  const tokenHash = hashSessionToken(rawToken);
  const sessions = await loadSessions(store);
  const next = sessions.filter((s) => s.token_hash !== tokenHash);
  if (next.length !== sessions.length) {
    await saveSessions(store, next);
  }
}

async function requestClientPasswordReset(store, { email }) {
  const cleanEmail = normalizeEmail(email);
  if (!isValidEmail(cleanEmail)) {
    const err = new Error('Inserisci un indirizzo email valido.');
    err.status = 422;
    throw err;
  }
  const accounts = await loadAccounts(store);
  const account = accounts.find((a) => normalizeEmail(a.email) === cleanEmail);
  if (!account) {
    // Do not leak account existence
    return { issued: false, email: cleanEmail };
  }

  const code = String(crypto.randomInt(100000, 999999));
  const raw = await store.getStudioSetting(OTPS_KEY);
  const now = Date.now();
  const list = (Array.isArray(raw && raw.items) ? raw.items : []).filter(
    (x) => x && Number(x.expires_at || 0) > now && normalizeEmail(x.email) !== cleanEmail
  );
  list.push({
    email: cleanEmail,
    account_id: account.id,
    code_hash: hashSessionToken(code),
    expires_at: now + 15 * 60 * 1000,
  });
  await store.saveStudioSetting(OTPS_KEY, { items: list.slice(-100) });
  return { issued: true, email: cleanEmail, code };
}

async function confirmClientPasswordReset(store, { email, code, newPassword, nowStr }) {
  const cleanEmail = normalizeEmail(email);
  const cleanCode = String(code || '').trim();
  const cleanPwd = String(newPassword || '');
  if (!isValidEmail(cleanEmail) || !/^\d{6}$/.test(cleanCode)) {
    const err = new Error('Inserisci l’email e il codice di 6 cifre ricevuto via mail.');
    err.status = 422;
    throw err;
  }
  if (cleanPwd.length < 6) {
    const err = new Error('La nuova password deve contenere almeno 6 caratteri.');
    err.status = 422;
    throw err;
  }

  const raw = await store.getStudioSetting(OTPS_KEY);
  const now = Date.now();
  const list = (Array.isArray(raw && raw.items) ? raw.items : []).filter((x) => x && Number(x.expires_at || 0) > now);
  const codeHash = hashSessionToken(cleanCode);
  const match = list.find((x) => normalizeEmail(x.email) === cleanEmail && x.code_hash === codeHash);
  if (!match) {
    const err = new Error('Codice non valido o scaduto. Richiedi un nuovo codice.');
    err.status = 400;
    throw err;
  }

  const accounts = await loadAccounts(store);
  const acc = accounts.find((a) => String(a.id) === String(match.account_id));
  if (!acc) {
    const err = new Error('Account non trovato.');
    err.status = 404;
    throw err;
  }
  acc.password_hash = hashPassword(cleanPwd);
  acc.updated_at = nowStr;
  await saveAccounts(store, accounts);
  await store.saveStudioSetting(OTPS_KEY, {
    items: list.filter((x) => normalizeEmail(x.email) !== cleanEmail),
  });

  const { rawToken } = await createClientSession(store, acc.id);
  const payload = await buildAuthenticatedClientPayload(store, acc, nowStr);
  return { rawToken, payload };
}

module.exports = {
  CLIENT_SESSION_COOKIE,
  setClientSessionCookie,
  clearClientSessionCookie,
  resolveClientSession,
  registerClientAccount,
  loginClientAccount,
  logoutClientSession,
  requestClientPasswordReset,
  confirmClientPasswordReset,
};
