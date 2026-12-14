/**
 * GIULIA BEAUTY STUDIO — ADMIN AGENDA & CRM LOGIC
 */

const API_BASE = 'api';

const CAL_HOUR_PX_DEFAULT = 96; // 96px per ora -> 24px = 15 min, zero sovrapposizioni verticali
const CAL_HOUR_PX_OPTIONS = [64, 96, 128];

function getInitialCalHourPx() {
  try {
    const raw = Number(localStorage.getItem('gb_cal_hour_px'));
    if (CAL_HOUR_PX_OPTIONS.includes(raw)) return raw;
  } catch {}
  return CAL_HOUR_PX_DEFAULT;
}

const STATE = {
  admin: null,
  activeView: 'agenda',
  calMode: 'week', // 'week' | 'day' | 'list'
  calHourPx: getInitialCalHourPx(),
  anchorDate: new Date(),
  statusFilter: '',
  operatorFilter: 0,
  appointments: [],
  tomorrowAppointments: [],
  clients: [],
  operators: [],
  absences: [],
  suppliers: [],
  products: [],
  movements: [],
  messageTemplates: [],
  messageLogs: [],
  whatsappSettings: null,
  automationRuns: [],
  giftCards: [],
  giftCardsSummary: null,
  promotions: [],
  promoEditorItems: [],
  selectedApptPromoId: 0,
  catalogCategories: [],
  catalogServices: [],
  catalogStructured: [],
  catalogActive: [],
  paymentSettings: null,
  paymentWebhookUrl: '',
  paymentPaypalWebhookUrl: '',
  paymentSummary: null,
  paymentTransactions: [],
  paymentMethodFilter: '',
  currentEditingAppt: null,
  adminUsers: [],
  privacyVersion: 'v2.0-2026-11',
  studioCosts: {
    monthly_rent: 400,
    monthly_utilities: 0,
    monthly_other_fixed: 0,
    monthly_fixed_total: 400,
    profitability_coeff_pct: 67,
    tax_rate_pct: 15,
    monthly_inps: 0,
    effective_tax_rate_pct: 10.05,
    notes: 'Affitto mensile indicativo circa 400 €',
  },
  backupStatus: null,
  inboxItems: [],
  inboxCounts: { total: 0, unread: 0, pending: 0, website: 0, badge: 0 },
  inboxFilter: 'all',
  insights: null,
  geminiEnabled: false,
  aiProvider: 'local',
  aiChatHistory: [],
  inactiveDaysFilter: 30,
  clientPickerMode: 'existing', // 'existing' | 'new'
  selectedCatalogIds: new Set(),
  currentDossierClient: null,
  morphoManager: null,
};

const DAYS_IT = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
const MONTHS_IT = [
  'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
  'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'
];

const STATUS_LABELS = {
  pending: 'In Attesa',
  confirmed: 'Confermato',
  completed: 'Completato',
  cancelled: 'Annullato',
};

const PAYMENT_STATUS_LABELS = {
  unpaid: 'Da saldare',
  partial: 'Acconto',
  paid: 'Pagato',
  refunded: 'Rimborsato',
};

const PAYMENT_METHOD_LABELS = {
  studio: 'In Studio',
  contanti: 'Contanti',
  pos: 'POS / Carta Studio',
  satispay: 'Satispay',
  bonifico: 'Bonifico',
  gift_card: 'Gift Card',
  stripe_online: 'Stripe Online',
  paypal_online: 'PayPal Online',
  carta: 'Carta',
};

function renderCalendarPayPillHtml(appt, { compact = false } = {}) {
  if (!appt || appt.status === 'cancelled') return '';
  const ps = appt.payment_status || 'unpaid';
  const paid = Number(appt.paid_amount || 0);
  if (ps === 'paid') {
    return `<span class="cal-pay-pill is-paid">✓ Pagato</span>`;
  }
  if (ps === 'partial') {
    return `<span class="cal-pay-pill is-partial">◐ ${formatPromoEuroAmount(paid)}€</span>`;
  }
  if (ps === 'refunded') {
    return `<span class="cal-pay-pill is-refunded">↩ Rimb.</span>`;
  }
  if (compact) return '';
  return `<span class="cal-pay-pill is-unpaid">Da saldare</span>`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toIsoDate(dt) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTomorrowIso() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toIsoDate(d);
}

function formatShortItDate(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr || '';
  const [, m, d] = isoStr.split('-').map(Number);
  return `${d} ${MONTHS_IT[m - 1].slice(0, 3)}`;
}

function getDaysUntilBirthday(birthDateIso) {
  if (!birthDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(String(birthDateIso))) return null;
  const [, bm, bd] = String(birthDateIso).split('-').map(Number);
  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let nextBday = new Date(now.getFullYear(), bm - 1, bd);
  if (nextBday < todayMidnight) {
    nextBday = new Date(now.getFullYear() + 1, bm - 1, bd);
  }
  return Math.round((nextBday - todayMidnight) / (1000 * 60 * 60 * 24));
}

function formatWaNumber(phone) {
  let clean = String(phone || '').replace(/[^\d]/g, '');
  if (!clean) return '';
  if (clean.startsWith('00')) clean = clean.slice(2);
  return clean.startsWith('39') ? clean : `39${clean}`;
}

function isIosInAppOrStandalone() {
  const ua = navigator.userAgent || '';
  const isInApp = /FBAN|FBAV|Instagram|Line|TikTok|BytedanceWebview|Snapchat/i.test(ua);
  const isStandalone =
    window.navigator.standalone === true ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
  return isInApp || isStandalone;
}

function preopenWhatsAppWindow() {
  if (isIosInAppOrStandalone()) return null;
  try {
    const win = window.open('', '_blank');
    if (win) {
      try {
        win.document.title = 'Apertura WhatsApp…';
        win.document.body.innerHTML =
          '<div style="font-family:-apple-system,BlinkMacSystemFont,Montserrat,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#fdf8f7;color:#4a1d24;text-align:center;padding:24px;"><div><p style="font-size:1.1rem;font-weight:600;margin:0 0 8px;">📲 Apertura WhatsApp in corso…</p><p style="font-size:0.9rem;opacity:0.75;margin:0;">Attendi un istante</p></div></div>';
      } catch (_) {}
      return win;
    }
  } catch (_) {}
  return null;
}

function closePreopenedWhatsAppWindow(win) {
  if (!win) return;
  try {
    if (!win.closed) win.close();
  } catch (_) {}
}

function hideWhatsAppReadyBanner() {
  const banner = document.getElementById('gbsWaReadyBanner');
  if (banner) {
    banner.hidden = true;
    banner.innerHTML = '';
  }
}

function showWhatsAppReadyBanner(targetUrl, { recipientName = '', recipientPhone = '' } = {}) {
  const banner = document.getElementById('gbsWaReadyBanner');
  if (!banner || !targetUrl) return;
  let previewMsg = '';
  try {
    previewMsg = new URL(targetUrl).searchParams.get('text') || '';
  } catch (_) {}
  const labelTarget = recipientName || recipientPhone || 'la cliente';
  banner.innerHTML = `
    <div class="gbs-wa-ready-card">
      <div class="gbs-wa-ready-info">
        <strong>📲 WhatsApp pronto per ${escapeHtml(labelTarget)}</strong>
        <span>Il browser ha bloccato l’apertura automatica: tocca il pulsante qui sotto per aprire WhatsApp.</span>
      </div>
      <div class="gbs-wa-ready-actions">
        <a href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener" class="btn-primary-admin gbs-wa-ready-open-link">📲 Apri WhatsApp Ora</a>
        ${previewMsg ? '<button type="button" class="btn-outline-sm gbs-wa-ready-copy-btn">📋 Copia Testo</button>' : ''}
        <button type="button" class="btn-ghost-admin gbs-wa-ready-close-btn" aria-label="Chiudi">✕</button>
      </div>
    </div>
  `;
  banner.hidden = false;

  const openLink = banner.querySelector('.gbs-wa-ready-open-link');
  openLink?.addEventListener('click', (e) => {
    if (isIosInAppOrStandalone()) {
      e.preventDefault();
      window.location.assign(targetUrl);
    }
    setTimeout(hideWhatsAppReadyBanner, 600);
  });
  banner.querySelector('.gbs-wa-ready-copy-btn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(previewMsg);
      showAgendaToast('Messaggio WhatsApp copiato negli appunti ✓');
    } catch {
      showAgendaToast('Copia manuale non disponibile su questo browser', 'error');
    }
  });
  banner.querySelector('.gbs-wa-ready-close-btn')?.addEventListener('click', hideWhatsAppReadyBanner);
}

function openWhatsAppTargetUrl(targetUrl, { preOpenedWindow = null, recipientName = '', recipientPhone = '' } = {}) {
  if (!targetUrl) {
    closePreopenedWhatsAppWindow(preOpenedWindow);
    return false;
  }
  if (preOpenedWindow && !preOpenedWindow.closed) {
    try {
      preOpenedWindow.opener = null;
      preOpenedWindow.location.replace(targetUrl);
      hideWhatsAppReadyBanner();
      return true;
    } catch (_) {
      closePreopenedWhatsAppWindow(preOpenedWindow);
    }
  }
  if (!isIosInAppOrStandalone()) {
    let win = null;
    try {
      win = window.open(targetUrl, '_blank');
    } catch (_) {
      win = null;
    }
    if (win) {
      try {
        win.opener = null;
      } catch (_) {}
      hideWhatsAppReadyBanner();
      return true;
    }
  }
  showWhatsAppReadyBanner(targetUrl, { recipientName, recipientPhone });
  return false;
}

document.addEventListener('click', (e) => {
  const waAnchor = e.target.closest('a[href^="https://wa.me/"]');
  if (!waAnchor) return;
  if (isIosInAppOrStandalone()) {
    e.preventDefault();
    window.location.assign(waAnchor.href);
  }
});

function renderMessageTemplate(code, vars = {}) {
  const found = (STATE.messageTemplates || []).find((t) => t.code === code);
  const fallbacks = {
    reminder_tomorrow:
      'Ciao {nome} ♡ Ti ricordiamo il tuo appuntamento da *Giulia Beauty Studio* (Via Principe Amedeo 17, Verdellino) per domani *{data}* alle *{ora}* con {operatore} ({trattamenti}). A domani!',
    birthday_wishes:
      'Tanti Auguri di Buon Compleanno {nome} ♡🎂 Da *Giulia Beauty Studio* ti auguriamo una giornata splendida! Ti aspettiamo presto in studio!',
    winback_inactive:
      'Ciao {nome} ♡ È da un po\' ({giorni_assenza} giorni) che non ci vediamo da *Giulia Beauty Studio*! Quando hai voglia di concederti una coccola o un ritocco, scrivimi pure qui.',
    privacy_sign:
      'Ciao {nome} ♡ Completa la firma Privacy GDPR dal telefono qui: {link}\nCodice OTP: *{otp}*',
    booking_confirmed:
      'Ciao {nome} ♡ Il tuo appuntamento da *Giulia Beauty Studio* del *{data}* alle *{ora}* con {operatore} ({trattamenti}) è confermato! A presto.',
    gift_card:
      'Ciao {nome}! ♡ Ecco la tua *Gift Card Giulia Beauty Studio*{da_parte}: *{regalo}*{scadenza}.\n{dedica}\n🔑 Codice Univoco: *{codice}*\n📍 Via Principe Amedeo 17, Verdellino (BG) • Prenota su +39 331 504 5135',
    promo_monthly:
      'Ciao {nome} ♡ Questo mese da *Giulia Beauty Studio* c’è una promo speciale per te:\n✨ *{promo_titolo}* a *{promo_prezzo}* {promo_sconto}\n{promo_descrizione}\n\n📍 Via Principe Amedeo 17, Verdellino (BG) • Prenota su giuliabeautystudio.com o scrivici qui!',
  };
  let text = found?.body_template || fallbacks[code] || '';
  for (const [k, v] of Object.entries(vars)) {
    text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v ?? ''));
  }
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

async function sendWhatsAppSemiautomatic({
  clientId = null,
  appointmentId = null,
  recipientPhone = '',
  recipientName = '',
  templateCode = null,
  vars = {},
  messageText = '',
  triggerSource = 'manual',
  silentToast = false,
  preOpenedWindow,
}) {
  const preWin = preOpenedWindow !== undefined ? preOpenedWindow : preopenWhatsAppWindow();
  let res;
  try {
    res = await apiFetch('admin/whatsapp/send', {
      method: 'POST',
      body: JSON.stringify({
        client_id: clientId || undefined,
        appointment_id: appointmentId || undefined,
        recipient_phone: recipientPhone || '',
        recipient_name: recipientName || '',
        template_code: templateCode || undefined,
        vars,
        message_text: messageText || undefined,
        trigger_source: triggerSource,
      }),
    });
  } catch (err) {
    closePreopenedWhatsAppWindow(preWin);
    throw err;
  }

  const targetUrl = res.wa_url || res.fallback_url;
  if (targetUrl) {
    const opened = openWhatsAppTargetUrl(targetUrl, {
      preOpenedWindow: preWin,
      recipientName,
      recipientPhone,
    });
    if (!silentToast) {
      showAgendaToast(
        opened
          ? `📲 Apro WhatsApp per ${recipientName || recipientPhone}`
          : `📲 WhatsApp pronto: tocca "Apri WhatsApp Ora"`
      );
    }
  } else {
    closePreopenedWhatsAppWindow(preWin);
  }

  await loadMessagesData();
  if (STATE.activeView === 'messages') {
    renderMessagesView();
  }
  return res;
}

const sendWhatsAppViaBusinessOrFallback = sendWhatsAppSemiautomatic;

function getTomorrowReminderTemplatePayload(appt) {
  const dateLabel = formatShortItDate(appt.appointment_date);
  const vars = {
    nome: appt.client_name,
    data: dateLabel,
    ora: appt.start_time,
    trattamenti: appt.services_summary,
    servizi: appt.services_summary,
    operatore: appt.operator_name || 'Giulia',
  };
  return {
    vars,
    messageText: renderMessageTemplate('reminder_tomorrow', vars),
  };
}

function buildTomorrowReminderUrl(appt) {
  const waNum = formatWaNumber(appt.client_phone);
  const { messageText } = getTomorrowReminderTemplatePayload(appt);
  return `https://wa.me/${waNum}?text=${encodeURIComponent(messageText)}`;
}

function buildBirthdayWishUrl(client) {
  const waNum = formatWaNumber(client.phone);
  const msg = renderMessageTemplate('birthday_wishes', { nome: client.full_name });
  return `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`;
}

function parseIsoDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function getMondayOfWeek(dt) {
  const copy = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function parseIsoDateLocal(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoStr))) return null;
  const [y, m, d] = String(isoStr).split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addMonthsClamped(dt, deltaMonths) {
  const targetFirst = new Date(dt.getFullYear(), dt.getMonth() + deltaMonths, 1);
  const lastDay = new Date(targetFirst.getFullYear(), targetFirst.getMonth() + 1, 0).getDate();
  return new Date(targetFirst.getFullYear(), targetFirst.getMonth(), Math.min(dt.getDate(), lastDay));
}

function getMonthCalendarGridDates(year, month) {
  const firstOfMonth = new Date(year, month, 1);
  const lastOfMonth = new Date(year, month + 1, 0);
  const startOffset = (firstOfMonth.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const totalCells = Math.ceil((startOffset + lastOfMonth.getDate()) / 7) * 7;
  const gridStart = new Date(year, month, 1 - startOffset);
  const days = [];
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    days.push(d);
  }
  return days;
}

function syncCalModePills() {
  document.querySelectorAll('.mode-pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.calmode === STATE.calMode);
  });
}

function inferApiLoaderMeta(endpoint, method = 'GET') {
  const path = String(endpoint || '').split('?')[0];
  const upperMethod = String(method || 'GET').toUpperCase();
  const isMutation = upperMethod !== 'GET' && upperMethod !== 'HEAD';

  if (path === 'auth/me') return { label: 'Verifica sessione…', blocking: false, delayMs: 120 };
  if (path === 'auth/login') return { label: 'Accesso area studio…', blocking: true, delayMs: 0 };
  if (path === 'auth/logout') return { label: 'Disconnessione…', blocking: true, delayMs: 0 };
  if (path === 'admin/ai-chat') return { label: 'Analisi AI Studio in corso…', blocking: true, delayMs: 0 };
  if (path.startsWith('admin/whatsapp/')) {
    return { label: 'Preparazione messaggio WhatsApp…', blocking: true, delayMs: 0 };
  }
  if (path.includes('/privacy-request')) return { label: 'Generazione link Firma OTP…', blocking: true, delayMs: 0 };
  if (path.startsWith('admin/morpho') || path.includes('/morpho')) {
    return {
      label: isMutation ? 'Aggiornamento scheda morfologica…' : 'Caricamento schede morfologiche…',
      blocking: isMutation,
      delayMs: isMutation ? 0 : 60,
    };
  }
  if (path === 'admin/gift-cards') {
    return {
      label: isMutation ? 'Salvataggio Gift Card…' : 'Caricamento Gift Card…',
      blocking: isMutation,
      delayMs: isMutation ? 0 : 80,
    };
  }
  if (path === 'admin/appointments') {
    return {
      label: isMutation ? 'Aggiornamento agenda…' : 'Caricamento appuntamenti…',
      blocking: isMutation,
      delayMs: isMutation ? 0 : 60,
    };
  }
  if (path === 'admin/clients') {
    const hasId = String(endpoint || '').includes('id=');
    return {
      label: isMutation ? 'Salvataggio scheda cliente…' : hasId ? 'Apertura dossier cliente…' : 'Caricamento clienti…',
      blocking: isMutation || hasId,
      delayMs: isMutation ? 0 : hasId ? 0 : 70,
    };
  }
  if (isMutation) {
    return { label: 'Salvataggio in corso…', blocking: true, delayMs: 0 };
  }
  return { label: 'Sincronizzazione dati studio…', blocking: false, delayMs: 80 };
}

async function apiFetch(endpoint, options = {}) {
  const { loaderLabel, loaderBlocking, loaderDelayMs, silentLoader, ...fetchOptions } = options || {};
  const method = String(fetchOptions.method || 'GET').toUpperCase();
  const inferred = inferApiLoaderMeta(endpoint, method);

  const runRequest = async () => {
    const res = await fetch(`${API_BASE}/${endpoint}`, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(fetchOptions.headers || {}),
      },
      ...fetchOptions,
    });

    const data = await res.json().catch(() => ({ ok: false, error: 'Risposta non valida dal server.' }));
    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || `Errore HTTP ${res.status}`);
      err.code = data.code;
      err.status = res.status;
      throw err;
    }
    return data;
  };

  if (silentLoader || !window.GBSLoader) {
    return runRequest();
  }

  return window.GBSLoader.track(runRequest, {
    label: loaderLabel ?? inferred.label,
    blocking: loaderBlocking !== undefined ? loaderBlocking : inferred.blocking,
    delayMs: loaderDelayMs !== undefined ? loaderDelayMs : inferred.delayMs,
  });
}

/* ==========================================================================
   AUTHENTICATION & INITIALIZATION
   ========================================================================== */
async function checkAuth() {
  const loginForm = document.getElementById('loginForm');
  const workspace = document.getElementById('adminWorkspace');
  const checkingGate = document.getElementById('authCheckingOverlay');

  let authData;
  try {
    authData = await apiFetch('auth/me', { method: 'GET' });
  } catch (err) {
    if (workspace) {
      window.location.replace('admin.html');
      return;
    }
    const alertEl = document.getElementById('loginAlert');
    if (alertEl) {
      alertEl.hidden = false;
      alertEl.textContent = err.message;
    }
    return;
  }

  if (!authData.authenticated) {
    if (workspace) {
      window.location.replace('admin.html');
    }
    return;
  }

  if (loginForm && !workspace) {
    window.location.replace('agenda.html');
    return;
  }

  STATE.admin = authData.admin;
  const welcomeEl = document.getElementById('adminWelcomeLabel');
  if (welcomeEl) {
    welcomeEl.textContent = `Ciao ${authData.admin.display_name || 'Giulia'} • Agenda & Database Clienti`;
  }
  if (checkingGate) checkingGate.hidden = true;
  if (workspace) workspace.hidden = false;

  try {
    await refreshAllData();
    startAgendaAutoRefresh();
  } catch (err) {
    console.error('[Giulia Beauty Studio] Errore caricamento dati gestionale:', err);
    if (err.status === 401 && workspace) {
      window.location.replace('admin.html');
    }
  }
}

async function refreshAllData() {
  await Promise.all([
    loadClients(),
    loadOperators(),
    loadAppointments(),
    loadTomorrowReminders(),
    loadInventoryData(),
    loadMessagesData(),
    loadGiftCards(),
    loadPromotions(),
    loadCatalogData(),
    loadPaymentsData(),
    loadAdminUsers(),
    loadInsights(),
    loadBackupStatus(),
    loadInboxData({ silentLoader: true }),
    loadFidelityAdminData({ silentLoader: true }),
  ]);
  updateKpis();
  renderSmartAssistBar();
  renderCalendar();
  renderClientsTable();
  renderInventoryView();
  renderMessagesView();
  renderGiftCardsView();
  renderPromotionsView();
  renderCatalogView();
  renderInsightsView();
  renderSettingsView();
  renderInboxView();
  renderFidelityView();
  CAL_UI.lastCalendarSyncAt = Date.now();
  CAL_UI.lastCalendarSyncLabel = formatSyncClockLabel(new Date());
  updateAutoRefreshBadgeUi('idle');
  initAdminPushNotifications();
  initAdminInstagramGallery();
  initFidelityAdminControls();
  if (!window.__GBS_INITIAL_VIEW_APPLIED__) {
    window.__GBS_INITIAL_VIEW_APPLIED__ = true;
    try {
      const params = new URLSearchParams(window.location.search);
      const reqView = params.get('view');
      if (reqView === 'inbox') {
        switchAdminView('inbox');
      }
    } catch {}
  }
}

async function loadOperators({ silentLoader = false } = {}) {
  const data = await apiFetch('admin/operators', { method: 'GET', silentLoader });
  STATE.operators = data.operators || [];
  STATE.absences = data.absences || [];
  populateOperatorDropdowns();
}

function populateOperatorDropdowns() {
  const calSel = document.getElementById('calOperatorFilter');
  const apptSel = document.getElementById('apptOperatorSelect');
  const absSel = document.getElementById('absOperatorSelect');
  const blockSel = document.getElementById('blockOperatorSelect');
  if (calSel) {
    calSel.innerHTML = `<option value="0">Tutti gli operatori</option>${STATE.operators
      .map((o) => `<option value="${o.id}">${escapeHtml(o.name)}</option>`)
      .join('')}`;
    calSel.value = String(STATE.operatorFilter || 0);
  }
  const activeOps = STATE.operators.filter((o) => Number(o.active) !== 0);
  const opsList = activeOps.length > 0 ? activeOps : STATE.operators;
  if (apptSel) {
    apptSel.innerHTML = opsList
      .map((o) => `<option value="${o.id}">${escapeHtml(o.name)} (${escapeHtml(o.role || 'Staff')})</option>`)
      .join('');
  }
  if (absSel) {
    absSel.innerHTML = STATE.operators
      .map((o) => `<option value="${o.id}">${escapeHtml(o.name)}</option>`)
      .join('');
  }
  if (blockSel) {
    blockSel.innerHTML = opsList
      .map((o) => `<option value="${o.id}">${escapeHtml(o.name)}</option>`)
      .join('');
  }
}

async function loadInventoryData() {
  const data = await apiFetch('admin/inventory', { method: 'GET' });
  STATE.suppliers = data.suppliers || [];
  STATE.products = data.products || [];
  STATE.movements = data.movements || [];
}

async function loadMessagesData() {
  const data = await apiFetch('admin/messages', { method: 'GET' });
  STATE.messageTemplates = data.templates || [];
  STATE.messageLogs = data.logs || [];
  if (data.whatsapp_status) STATE.whatsappSettings = data.whatsapp_status;
}

async function loadGiftCards() {
  const data = await apiFetch('admin/gift-cards', { method: 'GET' });
  STATE.giftCards = data.gift_cards || [];
  STATE.giftCardsSummary = data.summary || null;
}

function getPromotionComputedStatus(promo, todayIso = toIsoDate(new Date())) {
  if (!promo || Number(promo.active) !== 1) return 'inactive';
  if (promo.valid_from && String(promo.valid_from) > todayIso) return 'scheduled';
  if (promo.valid_until && String(promo.valid_until) < todayIso) return 'expired';
  return 'active';
}

function getActivePromotionsList() {
  const todayIso = toIsoDate(new Date());
  return (STATE.promotions || []).filter((p) => getPromotionComputedStatus(p, todayIso) === 'active');
}

function isAppointmentPromo(appt) {
  if (!appt) return false;
  const parsed = parseAppointmentServices(appt);
  if (parsed.some((s) => s && (s.is_promotion || Number(s.promo_id) > 0))) return true;
  return /^promo:/i.test(String(appt.services_summary || '').trim());
}

function getRomeToday() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Rome',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return toIsoDate(new Date());
  }
}

function formatPromoEuroAmount(val) {
  const num = Math.round((Number(val) || 0) * 100) / 100;
  return Math.abs(num % 1) < 0.005 ? String(Math.round(num)) : num.toFixed(2).replace(/\.00$/, '');
}

function isPromoEligibleOnDate(promo, targetDate = '') {
  if (!promo || Number(promo.active) !== 1) return false;
  const ref = String(targetDate || '').trim() || getRomeToday();
  if (promo.valid_from && ref < String(promo.valid_from)) return false;
  if (promo.valid_until && ref > String(promo.valid_until)) return false;
  return true;
}

function getPromoIncludedCatalogIdSet(promo, boxEl = null) {
  const catalogBox = boxEl || document.getElementById('apptCatalogPicker');
  const rawIds = (promo?.services || [])
    .map((s) => String(s?.id || '').trim())
    .filter(Boolean);
  if (!catalogBox) return new Set(rawIds);
  const availableIds = new Set(
    Array.from(catalogBox.querySelectorAll('input[type="checkbox"]')).map((cb) => String(cb.value))
  );
  return new Set(rawIds.filter((id) => availableIds.has(id)));
}

function getAppointmentEligiblePromos(targetDate = '', ensurePromoId = 0) {
  const refDate = String(targetDate || '').trim();
  const list = (STATE.promotions || []).filter((p) => isPromoEligibleOnDate(p, refDate));
  const ensureId = Number(ensurePromoId || 0);
  if (ensureId > 0 && !list.some((p) => Number(p.id) === ensureId)) {
    const extraPromo = (STATE.promotions || []).find((p) => Number(p.id) === ensureId);
    if (extraPromo) list.push(extraPromo);
  }
  return list;
}

function findBestMatchingPromoForCheckedIds(checkedIds, targetDate = '', summaryText = '', boxEl = null) {
  const eligible = getAppointmentEligiblePromos(targetDate, 0);
  const idsSet = checkedIds instanceof Set ? checkedIds : new Set(checkedIds || []);
  const normSummary = String(summaryText || '').trim().toLowerCase();
  const candidates = [];

  eligible.forEach((promo) => {
    const includedIds = getPromoIncludedCatalogIdSet(promo, boxEl);
    let matches = false;
    if (includedIds.size > 0 && idsSet.size > 0) {
      matches = Array.from(includedIds).every((id) => idsSet.has(id));
    } else if (idsSet.size === 0 && normSummary && Array.isArray(promo.services) && promo.services.length > 0) {
      const names = promo.services.map((s) => String(s?.name || '').trim().toLowerCase()).filter(Boolean);
      matches = names.length > 0 && names.every((n) => normSummary.includes(n));
    }
    if (!matches) return;

    const origRef = Number(promo.original_price || 0) > 0
      ? Number(promo.original_price)
      : (promo.services || []).reduce((sum, s) => sum + Number(s?.price || 0), 0);
    const savings = Math.max(0, origRef - Number(promo.promo_price || 0));
    candidates.push({
      promo,
      savings,
      count: Math.max(includedIds.size, (promo.services || []).length),
      sortOrder: Number(promo.sort_order || 999),
    });
  });

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => (b.savings - a.savings) || (b.count - a.count) || (a.sortOrder - b.sortOrder));
  return candidates[0].promo;
}

function computePromoCombinedQuote(promo, checkedCbs = [], boxEl = null) {
  const includedIds = getPromoIncludedCatalogIdSet(promo, boxEl);
  const extraCbs = checkedCbs.filter((c) => !includedIds.has(String(c.value)));
  const extraPrice = Math.round(extraCbs.reduce((s, c) => s + Number(c.dataset.price || 0), 0) * 100) / 100;
  const extraDur = extraCbs.reduce((s, c) => s + Number(c.dataset.duration || 0), 0);
  const promoPrice = Math.round(Number(promo?.promo_price || 0) * 100) / 100;
  const promoDur = Math.max(10, Number(promo?.duration_minutes || 60));
  const totalPrice = Math.round((promoPrice + extraPrice) * 100) / 100;
  const totalDuration = Math.max(10, promoDur + extraDur);
  const summary = extraCbs.length > 0
    ? `Promo: ${promo.title} + ${extraCbs.map((c) => c.dataset.name).join(' + ')}`
    : `Promo: ${promo.title}`;
  const catalogSum = Math.round(checkedCbs.reduce((s, c) => s + Number(c.dataset.price || 0), 0) * 100) / 100;
  const origWithExtras = Math.round((Number(promo?.original_price || 0) + extraPrice) * 100) / 100;
  const baselineOrig = Math.max(catalogSum, origWithExtras);
  const savings = Math.round(Math.max(0, baselineOrig - totalPrice) * 100) / 100;
  return {
    includedIds,
    extraCbs,
    extraPrice,
    extraDur,
    promoPrice,
    promoDur,
    totalPrice,
    totalDuration,
    summary,
    catalogSum,
    baselineOrig,
    savings,
  };
}

function renderApptPromoHint() {
  const hintEl = document.getElementById('apptPromoAppliedHint');
  const box = document.getElementById('apptCatalogPicker');
  const priceInput = document.getElementById('apptPriceInput');
  const summaryInput = document.getElementById('apptServicesSummaryInput');
  const dateInput = document.getElementById('apptDateInput');
  if (!hintEl) return;

  const targetDate = String(dateInput?.value || '').trim();
  const checkedCbs = box ? Array.from(box.querySelectorAll('input:checked')) : [];
  const checkedIds = new Set(checkedCbs.map((cb) => String(cb.value)));
  const currentPrice = Math.round(Number(priceInput?.value || 0) * 100) / 100;
  const activePromoId = Number(STATE.selectedApptPromoId || 0);
  const activePromo = activePromoId > 0
    ? (STATE.promotions || []).find((p) => Number(p.id) === activePromoId)
    : null;

  if (activePromo) {
    const quote = computePromoCombinedQuote(activePromo, checkedCbs, box);
    const priceDiffers = Math.abs(currentPrice - quote.totalPrice) >= 0.01;
    const extrasTxt = quote.extraCbs.length > 0 ? ` + ${quote.extraCbs.length} extra (${formatPromoEuroAmount(quote.extraPrice)} €)` : '';
    const savingsTxt = quote.savings > 0 ? ` • risparmi ${formatPromoEuroAmount(quote.savings)} €` : '';
    hintEl.className = 'appt-promo-hint is-applied';
    hintEl.hidden = false;
    hintEl.innerHTML = `
      <span>🏷️ Promo attiva: <strong>${escapeHtml(activePromo.title)}</strong> (${formatPromoEuroAmount(quote.promoPrice)} €${extrasTxt}${savingsTxt})</span>
      <span class="appt-promo-hint-actions">
        ${priceDiffers ? `<button type="button" class="btn-outline-sm btn-xs appt-promo-align-btn">Allinea a ${formatPromoEuroAmount(quote.totalPrice)} €</button>` : ''}
        <button type="button" class="btn-outline-sm btn-xs appt-promo-remove-btn">Rimuovi promo</button>
      </span>`;
    hintEl.querySelector('.appt-promo-align-btn')?.addEventListener('click', () => {
      applyApptPromoSelection(activePromo.id, { keepExistingExtras: true });
    });
    hintEl.querySelector('.appt-promo-remove-btn')?.addEventListener('click', () => {
      applyApptPromoSelection(0);
    });
    return;
  }

  const matched = findBestMatchingPromoForCheckedIds(checkedIds, targetDate, summaryInput?.value || '', box);
  if (matched) {
    const quote = computePromoCombinedQuote(matched, checkedCbs, box);
    const compareRef = Math.max(quote.baselineOrig, currentPrice);
    if (compareRef > quote.totalPrice || checkedIds.size > 0) {
      const compareTxt = compareRef > quote.totalPrice ? ` invece di ${formatPromoEuroAmount(compareRef)} €` : '';
      hintEl.className = 'appt-promo-hint is-suggestion';
      hintEl.hidden = false;
      hintEl.innerHTML = `
        <span>💡 Rientra nella promo <strong>${escapeHtml(matched.title)}</strong>: <strong>${formatPromoEuroAmount(quote.totalPrice)} €</strong>${compareTxt}</span>
        <span class="appt-promo-hint-actions">
          <button type="button" class="btn-outline-sm btn-xs appt-promo-apply-btn">Applica Promo</button>
        </span>`;
      hintEl.querySelector('.appt-promo-apply-btn')?.addEventListener('click', () => {
        applyApptPromoSelection(matched.id, { keepExistingExtras: true });
      });
      return;
    }
  }

  hintEl.hidden = true;
  hintEl.innerHTML = '';
}

function applyApptPromoSelection(promoId, { keepExistingExtras = false } = {}) {
  const box = document.getElementById('apptCatalogPicker');
  const promoSel = document.getElementById('apptPromoSelect');
  const summaryInput = document.getElementById('apptServicesSummaryInput');
  const priceInput = document.getElementById('apptPriceInput');
  const durInput = document.getElementById('apptDurationInput');
  const checkedBefore = box ? Array.from(box.querySelectorAll('input:checked')) : [];
  const checkedSig = checkedBefore.map((cb) => String(cb.value)).sort().join(',');

  if (!promoId || Number(promoId) <= 0) {
    STATE.selectedApptPromoId = 0;
    STATE.apptPromoOptOutSig = checkedSig;
    if (promoSel) promoSel.value = '';
    if (checkedBefore.length > 0) {
      if (summaryInput) summaryInput.value = checkedBefore.map((c) => c.dataset.name).join(' + ');
      if (priceInput) priceInput.value = Math.round(checkedBefore.reduce((s, c) => s + Number(c.dataset.price || 0), 0) * 100) / 100;
      if (durInput) durInput.value = Math.max(10, checkedBefore.reduce((s, c) => s + Number(c.dataset.duration || 0), 0));
    } else {
      if (summaryInput && /^promo:/i.test(summaryInput.value.trim())) summaryInput.value = '';
      if (priceInput) priceInput.value = 0;
    }
    renderApptPromoHint();
    return;
  }

  const promo = (STATE.promotions || []).find((p) => Number(p.id) === Number(promoId));
  if (!promo) return;

  STATE.apptPromoOptOutSig = '';
  STATE.selectedApptPromoId = Number(promo.id);
  if (promoSel) promoSel.value = String(promo.id);

  const includedIds = getPromoIncludedCatalogIdSet(promo, box);
  if (box) {
    box.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      if (keepExistingExtras) {
        if (includedIds.has(String(cb.value))) cb.checked = true;
      } else {
        cb.checked = includedIds.has(String(cb.value));
      }
    });
  }

  const checkedAfter = box ? Array.from(box.querySelectorAll('input:checked')) : [];
  const quote = computePromoCombinedQuote(promo, checkedAfter, box);
  if (summaryInput) summaryInput.value = quote.summary;
  if (priceInput) priceInput.value = quote.totalPrice;
  if (durInput) durInput.value = quote.totalDuration;
  renderApptPromoHint();
}

function populateApptPromoSelector(targetDate = '', ensurePromoId = 0) {
  const groupEl = document.getElementById('apptPromoGroup');
  const sel = document.getElementById('apptPromoSelect');
  if (!sel || !groupEl) return;
  const refDate = String(targetDate || document.getElementById('apptDateInput')?.value || '').trim();
  const activePromos = getAppointmentEligiblePromos(refDate, Number(ensurePromoId || STATE.selectedApptPromoId || 0));
  groupEl.hidden = activePromos.length === 0;
  const prev = sel.value;
  sel.innerHTML = `<option value="">— Nessuna promozione applicata —</option>${activePromos
    .map((p) => {
      const oldTxt = Number(p.original_price) > Number(p.promo_price)
        ? ` (listino ${formatPromoEuroAmount(p.original_price)}€)`
        : '';
      return `<option value="${p.id}">${escapeHtml(p.title)} — ${formatPromoEuroAmount(p.promo_price)}€${oldTxt} • ${p.duration_minutes}m</option>`;
    })
    .join('')}`;
  if (prev && activePromos.some((p) => String(p.id) === String(prev))) {
    sel.value = prev;
  }
}

async function loadPromotions() {
  try {
    const data = await apiFetch('admin/promotions', { method: 'GET' });
    STATE.promotions = data.promotions || [];
  } catch {
    STATE.promotions = [];
  }
  const activeCount = getActivePromotionsList().length;
  const navBadge = document.getElementById('promoNavBadge');
  if (navBadge) {
    navBadge.textContent = String(activeCount);
    navBadge.hidden = activeCount === 0;
  }
  populateApptPromoSelector();
  populateGiftCardSelectors();
}

async function loadAdminUsers() {
  const data = await apiFetch('admin/users', { method: 'GET' });
  STATE.adminUsers = data.users || [];
}

async function loadInsights() {
  const days = Number(STATE.inactiveDaysFilter || 30);
  const data = await apiFetch(`admin/insights?days=${days}`, { method: 'GET' });
  STATE.insights = data.insights || null;
  if (data.insights?.studio_costs || data.studio_costs) {
    STATE.studioCosts = data.insights?.studio_costs || data.studio_costs;
  }
  STATE.geminiEnabled = Boolean(data.ai_enabled ?? data.gemini_enabled);
  STATE.aiProvider = data.ai_provider || (STATE.geminiEnabled ? 'gemini' : 'local');
  if (data.privacy_version) STATE.privacyVersion = data.privacy_version;
}

async function loadTomorrowReminders({ silentLoader = false } = {}) {
  const tomorrow = getTomorrowIso();
  const data = await apiFetch(`admin/appointments?start_date=${tomorrow}&end_date=${tomorrow}`, { method: 'GET', silentLoader });
  STATE.tomorrowAppointments = (data.appointments || []).filter((a) => a.status !== 'cancelled');
}

async function loadClients(query = '', { silentLoader = false } = {}) {
  const qParam = query ? `?q=${encodeURIComponent(query)}` : '';
  const data = await apiFetch(`admin/clients${qParam}`, { method: 'GET', silentLoader });
  STATE.clients = data.clients || [];
  populateClientSelect();
}

function getCalendarScopeKey() {
  return [
    STATE.calMode,
    toIsoDate(STATE.anchorDate),
    STATE.statusFilter || '',
    Number(STATE.operatorFilter || 0),
  ].join('|');
}

async function loadAppointments({ silentLoader = false } = {}) {
  const requestScope = getCalendarScopeKey();
  const params = new URLSearchParams();
  if (STATE.calMode === 'week') {
    const mon = getMondayOfWeek(STATE.anchorDate);
    const sun = new Date(mon);
    sun.setDate(sun.getDate() + 6);
    params.set('start_date', toIsoDate(mon));
    params.set('end_date', toIsoDate(sun));
  } else if (STATE.calMode === 'day') {
    const iso = toIsoDate(STATE.anchorDate);
    params.set('start_date', iso);
    params.set('end_date', iso);
  } else if (STATE.calMode === 'month') {
    const gridDays = getMonthCalendarGridDates(STATE.anchorDate.getFullYear(), STATE.anchorDate.getMonth());
    params.set('start_date', toIsoDate(gridDays[0]));
    params.set('end_date', toIsoDate(gridDays[gridDays.length - 1]));
  }
  if (STATE.statusFilter) {
    params.set('status', STATE.statusFilter);
  }
  if (STATE.operatorFilter > 0) {
    params.set('operator_id', String(STATE.operatorFilter));
  }

  const data = await apiFetch(`admin/appointments?${params.toString()}`, { method: 'GET', silentLoader });
  if (getCalendarScopeKey() === requestScope) {
    STATE.appointments = data.appointments || [];
  }
}

function updateKpis() {
  const todayStr = toIsoDate(new Date());
  const todayCount = STATE.appointments.filter(
    (a) => a.appointment_date === todayStr && a.status !== 'cancelled'
  ).length;
  const weekActive = STATE.appointments.filter((a) => a.status !== 'cancelled').length;
  const pendingCount = STATE.appointments.filter((a) => a.status === 'pending').length;

  document.getElementById('kpiTodayCount').textContent = todayCount;
  document.getElementById('kpiWeekCount').textContent = weekActive;
  document.getElementById('kpiPendingCount').textContent = pendingCount;
  document.getElementById('kpiClientsCount').textContent = STATE.clients.length;
  const weekPaidEl = document.getElementById('kpiWeekPaidAmount');
  if (weekPaidEl) {
    const val = Number(STATE.paymentSummary?.week_collected || 0);
    weekPaidEl.textContent = `${formatPromoEuroAmount(val)} €`;
  }
  const monthNetLblEl = document.getElementById('kpiMonthNetLabel');
  const monthNetEl = document.getElementById('kpiMonthNetAmount');
  const monthNetHintEl = document.getElementById('kpiMonthNetHint');
  if (monthNetEl) {
    const sum = STATE.paymentSummary || {};
    const anchor = STATE.anchorDate instanceof Date && !Number.isNaN(STATE.anchorDate.getTime())
      ? STATE.anchorDate
      : new Date();
    const ym = `${anchor.getFullYear()}-${String(anchor.getMonth() + 1).padStart(2, '0')}`;
    const monthName = MONTHS_IT[anchor.getMonth()] || 'Mese';
    if (monthNetLblEl) {
      monthNetLblEl.textContent = `Incasso Netto (${monthName})`;
    }
    const byMonth = sum.by_month && typeof sum.by_month === 'object' ? sum.by_month : null;
    const isCurrentMonth = !sum.current_month || ym === sum.current_month;
    const gross =
      byMonth && Object.prototype.hasOwnProperty.call(byMonth, ym)
        ? Number(byMonth[ym] || 0)
        : isCurrentMonth
        ? Number(sum.month_collected || 0)
        : 0;
    const coeff = Number(sum.profitability_coeff_pct ?? STATE.studioCosts?.profitability_coeff_pct ?? 67);
    const taxRate = Number(sum.tax_rate_pct ?? STATE.studioCosts?.tax_rate_pct ?? 15);
    const inps = Number(sum.monthly_inps ?? STATE.studioCosts?.monthly_inps ?? 0);
    const fixed = Number(sum.monthly_fixed_total ?? STATE.studioCosts?.monthly_fixed_total ?? 400);
    const taxableNet = Math.max(0, Math.round((gross * (coeff / 100) - inps + Number.EPSILON) * 100) / 100);
    const estTaxes = Math.round((taxableNet * (taxRate / 100) + Number.EPSILON) * 100) / 100;
    const stateOutflow = Math.round((estTaxes + inps + Number.EPSILON) * 100) / 100;
    const net = Math.round((gross - stateOutflow - fixed + Number.EPSILON) * 100) / 100;

    monthNetEl.textContent = `${net >= 0 ? '+' : ''}${formatPromoEuroAmount(net)} €`;
    monthNetEl.style.color = net >= 0 ? '#166534' : '#91384a';
    if (monthNetHintEl) {
      monthNetHintEl.textContent = `Lordo ${formatPromoEuroAmount(gross)} € • Tasse -${formatPromoEuroAmount(stateOutflow)} € • Fisse -${formatPromoEuroAmount(fixed)} €`;
    }
  }

  const unsentCount = STATE.tomorrowAppointments.filter((a) => !a.reminder_sent_at).length;
  const badgeEl = document.getElementById('tomorrowRemindersBadge');
  if (badgeEl) {
    badgeEl.textContent = unsentCount > 0 ? `${unsentCount}` : `${STATE.tomorrowAppointments.length}`;
  }
}

function renderSmartAssistBar() {
  const bar = document.getElementById('smartAssistBar');
  if (!bar) return;

  const cards = [];

  if (STATE.tomorrowAppointments.length > 0) {
    const unsent = STATE.tomorrowAppointments.filter((a) => !a.reminder_sent_at).length;
    const summaryText = unsent > 0
      ? `${STATE.tomorrowAppointments.length} appuntamenti domani • ${unsent} promemoria da inviare`
      : `Tutti i ${STATE.tomorrowAppointments.length} promemoria di domani già inviati ✓`;
    cards.push(`
      <div class="assist-card">
        <div>
          <span class="assist-card-title">📲 Promemoria per Domani (${escapeHtml(formatShortItDate(getTomorrowIso()))})</span>
          <span class="assist-card-sub">${escapeHtml(summaryText)}</span>
        </div>
        <div class="assist-actions">
          <button type="button" class="btn-outline-sm" id="assistOpenRemindersBtn">Invia WhatsApp</button>
        </div>
      </div>
    `);
  }

  const upcomingBirthdays = STATE.clients
    .map((c) => ({ client: c, days: getDaysUntilBirthday(c.birth_date) }))
    .filter((item) => item.days !== null && item.days <= 14)
    .sort((a, b) => a.days - b.days);

  if (upcomingBirthdays.length > 0) {
    const first = upcomingBirthdays[0];
    const whenLabel = first.days === 0 ? 'Oggi!' : first.days === 1 ? 'Domani' : `tra ${first.days} gg (${formatShortItDate(first.client.birth_date)})`;
    const extraCount = upcomingBirthdays.length > 1 ? ` (+${upcomingBirthdays.length - 1})` : '';
    cards.push(`
      <div class="assist-card assist-card-birthday">
        <div>
          <span class="assist-card-title">🎂 Compleanni in Arrivo${extraCount}</span>
          <span class="assist-card-sub"><strong>${escapeHtml(first.client.full_name)}</strong> — ${escapeHtml(whenLabel)}</span>
        </div>
        <div class="assist-actions">
          <button type="button" class="btn-outline-sm" id="assistBirthdayWishBtn" data-client-id="${first.client.id}">🎂 Auguri WhatsApp</button>
        </div>
      </div>
    `);
  }

  if (cards.length === 0) {
    bar.hidden = true;
    bar.innerHTML = '';
    return;
  }

  bar.innerHTML = cards.join('');
  bar.hidden = false;

  const btn = document.getElementById('assistOpenRemindersBtn');
  if (btn) {
    btn.addEventListener('click', openRemindersModal);
  }
  const bdayBtn = document.getElementById('assistBirthdayWishBtn');
  if (bdayBtn) {
    bdayBtn.addEventListener('click', async () => {
      const c = (STATE.clients || []).find((x) => Number(x.id) === Number(bdayBtn.dataset.clientId));
      if (!c) return;
      bdayBtn.disabled = true;
      try {
        await sendWhatsAppViaBusinessOrFallback({
          clientId: c.id,
          recipientPhone: c.phone,
          recipientName: c.full_name,
          templateCode: 'birthday_wishes',
          vars: { nome: c.full_name },
          triggerSource: 'manual',
        });
      } catch (err) {
        showAgendaToast(err.message, 'error');
      } finally {
        bdayBtn.disabled = false;
      }
    });
  }
}

async function openRemindersModal() {
  const modal = document.getElementById('remindersModal');
  const container = document.getElementById('remindersListContainer');
  const subtitle = document.getElementById('remindersDateSubtitle');
  const tomorrow = getTomorrowIso();

  subtitle.textContent = `Appuntamenti di domani (${formatShortItDate(tomorrow)}): invia il promemoria WhatsApp personalizzato con un clic.`;
  container.innerHTML = '<p class="muted-text">Caricamento appuntamenti di domani...</p>';
  modal.classList.add('open');

  await loadTomorrowReminders();
  updateKpis();
  renderSmartAssistBar();

  const sendAllBtn = document.getElementById('sendAllRemindersBtn');
  const unsentAppts = STATE.tomorrowAppointments.filter((a) => !a.reminder_sent_at);
  if (sendAllBtn) {
    sendAllBtn.hidden = unsentAppts.length === 0;
    sendAllBtn.disabled = false;
    sendAllBtn.textContent =
      unsentAppts.length > 0
        ? `📲 Invia Prossimo da Inviare (${unsentAppts.length} rimasti)`
        : '📲 Tutti Inviati ✓';
    sendAllBtn.onclick = async () => {
      const nextAppt = STATE.tomorrowAppointments.find((a) => !a.reminder_sent_at);
      if (!nextAppt) return;
      sendAllBtn.disabled = true;
      try {
        const { vars, messageText } = getTomorrowReminderTemplatePayload(nextAppt);
        await sendWhatsAppSemiautomatic({
          clientId: nextAppt.client_id || null,
          appointmentId: nextAppt.id,
          recipientPhone: nextAppt.client_phone,
          recipientName: nextAppt.client_name,
          templateCode: 'reminder_tomorrow',
          vars,
          messageText,
          triggerSource: 'manual',
        });
        await openRemindersModal();
        await refreshAllData();
      } catch (err) {
        showAgendaToast(err.message || 'Errore invio promemoria', 'error');
      } finally {
        sendAllBtn.disabled = false;
      }
    };
  }

  if (STATE.tomorrowAppointments.length === 0) {
    container.innerHTML = `<div style="padding:28px;text-align:center;color:var(--ink-soft);">Nessun appuntamento attivo in agenda per domani (${escapeHtml(formatShortItDate(tomorrow))}).</div>`;
    return;
  }

  container.innerHTML = STATE.tomorrowAppointments
    .map((appt) => {
      const sent = Boolean(appt.reminder_sent_at);
      const sentLabel = sent ? `✓ Inviato (${escapeHtml(String(appt.reminder_sent_at).slice(0, 16))})` : 'Da inviare';
      return `
        <div class="reminder-item-card ${sent ? 'is-sent' : ''}" data-reminder-appt-id="${appt.id}">
          <div style="flex:1;min-width:220px;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <strong>${escapeHtml(appt.start_time)} — ${escapeHtml(appt.client_name)}</strong>
              <span class="status-badge ${sent ? 'badge-privacy-ok' : 'badge-pending'}">${sentLabel}</span>
            </div>
            <div style="font-size:0.8rem;color:var(--ink-soft);margin-top:3px;">
              ${escapeHtml(appt.services_summary)} • ${escapeHtml(appt.client_phone)}
            </div>
            ${appt.notes ? `<div class="reminder-msg-preview">📝 Nota: ${escapeHtml(appt.notes)}</div>` : ''}
          </div>
          <div class="assist-actions">
            <button type="button" class="btn-primary-admin js-send-wa-reminder" data-id="${appt.id}">
              💬 Invia WhatsApp
            </button>
            ${sent
              ? `<button type="button" class="btn-outline-sm js-toggle-reminder" data-id="${appt.id}" data-reset="1">Segna da inviare</button>`
              : `<button type="button" class="btn-outline-sm js-toggle-reminder" data-id="${appt.id}" data-reset="0">✓ Segna inviato</button>`}
          </div>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('.js-send-wa-reminder').forEach((btnEl) => {
    btnEl.addEventListener('click', async () => {
      const id = Number(btnEl.dataset.id);
      const appt = STATE.tomorrowAppointments.find((a) => Number(a.id) === id);
      if (!appt) return;
      btnEl.disabled = true;
      try {
        const { vars, messageText } = getTomorrowReminderTemplatePayload(appt);
        await sendWhatsAppViaBusinessOrFallback({
          clientId: appt.client_id || null,
          appointmentId: appt.id,
          recipientPhone: appt.client_phone,
          recipientName: appt.client_name,
          templateCode: 'reminder_tomorrow',
          vars,
          messageText,
          triggerSource: 'manual',
        });
        await openRemindersModal();
      } catch (err) {
        showAgendaToast(err.message || 'Errore invio promemoria', 'error');
      } finally {
        btnEl.disabled = false;
      }
    });
  });

  container.querySelectorAll('.js-toggle-reminder').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.id);
      const reset = btn.dataset.reset === '1';
      await apiFetch('admin/appointments', {
        method: 'POST',
        body: JSON.stringify({ action: 'mark_reminder', id, reset }),
      });
      await openRemindersModal();
    });
  });
}

/* ==========================================================================
   GOOGLE CALENDAR-STYLE AGENDA RENDERER
   ========================================================================== */
/* ==========================================================================
   CALENDAR VIEW (WEEK / DAY / LIST + INTERACTIVE DRAG, RESIZE & LONG-PRESS)
   ========================================================================== */
const CAL_START_HOUR = 8;
const CAL_END_HOUR = 21; // Ultimo blocco 20:00-21:00
const CAL_SNAP_MIN = 15;
const CAL_MIN_DURATION = 15;
const CAL_MAX_DURATION = 480;
const CAL_LONG_PRESS_MS = 480;
const CAL_AUTO_REFRESH_MS = 20000;
const CAL_AUTO_REFRESH_STORAGE_KEY = 'gb_cal_autorefresh';

// 0 = Domenica, 1 = Lunedì, 2 = Martedì, 3 = Mercoledì, 4 = Giovedì, 5 = Venerdì, 6 = Sabato
const STUDIO_WEEKLY_HOURS = {
  0: { enabled: false, start: '09:00', end: '18:00', break_start: '', break_end: '' },
  1: { enabled: true, start: '09:00', end: '15:00', break_start: '', break_end: '' },
  2: { enabled: false, start: '09:00', end: '18:00', break_start: '', break_end: '' },
  3: { enabled: true, start: '09:00', end: '18:00', break_start: '', break_end: '' },
  4: { enabled: true, start: '13:00', end: '21:00', break_start: '', break_end: '' },
  5: { enabled: true, start: '09:00', end: '19:00', break_start: '', break_end: '' },
  6: { enabled: true, start: '08:00', end: '18:00', break_start: '', break_end: '' },
};

function getInitialCalAutoRefresh() {
  try {
    return localStorage.getItem(CAL_AUTO_REFRESH_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

function getCalHourPx() {
  const v = Number(STATE.calHourPx);
  return CAL_HOUR_PX_OPTIONS.includes(v) ? v : CAL_HOUR_PX_DEFAULT;
}

const CAL_UI = {
  suppressClickUntil: 0,
  toastTimer: null,
  cleanupGesture: null,
  isGestureActive: false,
  ctxDismissHandler: null,
  ctxKeyHandler: null,
  ctxLastOpenedId: 0,
  ctxLastOpenedAt: 0,
  noteHideTimer: null,
  notePinnedId: 0,
  noteDismissHandler: null,
  noteKeyHandler: null,
  duplicatingAppt: null,
  duplicateStartedAt: 0,
  duplicateSaving: false,
  duplicateKeyHandler: null,
  lastDuplicatedId: 0,
  cleanupDupHover: null,
  miniPickerOpen: false,
  miniPickerMonth: null,
  miniPickerDismissHandler: null,
  miniPickerKeyHandler: null,
  autoRefreshEnabled: getInitialCalAutoRefresh(),
  autoRefreshTimer: null,
  autoRefreshListenersBound: false,
  autoRefreshInFlight: false,
  lastCalendarSyncAt: 0,
  lastCalendarSyncLabel: '',
  lastApptsSnapshotSig: '',
  lastScheduleSnapshotSig: '',
  lastMetaSnapshotSig: '',
  viewStartHour: CAL_START_HOUR,
  viewEndHour: CAL_END_HOUR,
};

function getCalendarStartHour() {
  const h = Number(CAL_UI.viewStartHour);
  return Number.isFinite(h) ? h : CAL_START_HOUR;
}

function getCalendarEndHour() {
  const h = Number(CAL_UI.viewEndHour);
  return Number.isFinite(h) && h > getCalendarStartHour() ? h : CAL_END_HOUR;
}

function getOperatorScheduleObject(op) {
  const out = {};
  for (let dow = 0; dow <= 6; dow += 1) {
    out[dow] = { ...STUDIO_WEEKLY_HOURS[dow] };
  }
  if (!op) return out;
  let parsed = op.weekly_schedule;
  if (!parsed && op.weekly_schedule_json) {
    try {
      parsed = typeof op.weekly_schedule_json === 'string'
        ? JSON.parse(op.weekly_schedule_json)
        : op.weekly_schedule_json;
    } catch {
      parsed = null;
    }
  }
  if (parsed && typeof parsed === 'object') {
    for (let dow = 0; dow <= 6; dow += 1) {
      const entry = parsed[String(dow)] || parsed[dow];
      if (entry && typeof entry === 'object') {
        out[dow] = {
          enabled: Boolean(entry.enabled),
          start: /^\d{2}:\d{2}$/.test(entry.start || '') ? entry.start : out[dow].start,
          end: /^\d{2}:\d{2}$/.test(entry.end || '') ? entry.end : out[dow].end,
          break_start: /^\d{2}:\d{2}$/.test(entry.break_start || '') ? entry.break_start : '',
          break_end: /^\d{2}:\d{2}$/.test(entry.break_end || '') ? entry.break_end : '',
        };
      }
    }
  }
  return out;
}

function formatCompactHoursRange(startStr, endStr) {
  const s = String(startStr || '').endsWith(':00') ? String(startStr).slice(0, 2) : String(startStr || '');
  const e = String(endStr || '').endsWith(':00') ? String(endStr).slice(0, 2) : String(endStr || '');
  return `${s}–${e}`;
}

function getDayWorkingSchedule(isoDate, dowInput = null, operatorIdFilter = STATE.operatorFilter) {
  let dow = dowInput;
  if (dow === null || dow === undefined) {
    const parsedDate = parseIsoDate(isoDate);
    dow = parsedDate ? parsedDate.getDay() : 1;
  }

  const allOps = Array.isArray(STATE.operators) ? STATE.operators : [];
  let candidateOps = [];
  if (Number(operatorIdFilter) > 0) {
    const single = allOps.find((o) => Number(o.id) === Number(operatorIdFilter));
    if (single && Number(single.active) !== 0) candidateOps = [single];
  } else {
    candidateOps = allOps.filter((o) => Number(o.active) !== 0);
  }

  const rawIntervals = [];
  if (allOps.length === 0) {
    const defCfg = STUDIO_WEEKLY_HOURS[dow];
    if (defCfg && defCfg.enabled) {
      rawIntervals.push({
        startMin: parseTimeToMinutes(defCfg.start),
        endMin: parseTimeToMinutes(defCfg.end),
      });
    }
  } else {
    for (const op of candidateOps) {
      const fullDayAbs = (STATE.absences || []).some(
        (abs) =>
          Number(abs.operator_id) === Number(op.id) &&
          isoDate >= abs.start_date &&
          isoDate <= abs.end_date &&
          (!abs.start_time || !abs.end_time)
      );
      if (fullDayAbs) continue;
      const cfg = getOperatorScheduleObject(op)[dow];
      if (!cfg || !cfg.enabled) continue;
      const startMin = parseTimeToMinutes(cfg.start);
      const endMin = parseTimeToMinutes(cfg.end);
      if (endMin <= startMin) continue;

      if (cfg.break_start && cfg.break_end) {
        const bStart = parseTimeToMinutes(cfg.break_start);
        const bEnd = parseTimeToMinutes(cfg.break_end);
        if (bEnd > bStart && bStart < endMin && bEnd > startMin) {
          if (bStart > startMin) rawIntervals.push({ startMin, endMin: Math.min(endMin, bStart) });
          if (bEnd < endMin) rawIntervals.push({ startMin: Math.max(startMin, bEnd), endMin });
          continue;
        }
      }
      rawIntervals.push({ startMin, endMin });
    }
  }

  if (rawIntervals.length === 0) {
    return {
      isClosed: true,
      label: 'Chiuso',
      compactLabel: 'Chiuso',
      openWindows: [],
      workStartMin: null,
      workEndMin: null,
      defaultStartTime: STUDIO_WEEKLY_HOURS[dow]?.start || '09:00',
    };
  }

  rawIntervals.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const openWindows = [];
  for (const iv of rawIntervals) {
    const prev = openWindows[openWindows.length - 1];
    if (!prev || iv.startMin > prev.endMin) {
      openWindows.push({ startMin: iv.startMin, endMin: iv.endMin });
    } else {
      prev.endMin = Math.max(prev.endMin, iv.endMin);
    }
  }

  const label = openWindows
    .map((w) => `${minutesToTimeStr(w.startMin)}–${minutesToTimeStr(w.endMin)}`)
    .join(' / ');
  const workStartMin = openWindows[0].startMin;
  const workEndMin = openWindows[openWindows.length - 1].endMin;
  const compactLabel =
    openWindows.length === 1
      ? formatCompactHoursRange(minutesToTimeStr(workStartMin), minutesToTimeStr(workEndMin))
      : label;
  const has10 = openWindows.some((w) => 600 >= w.startMin && 600 < w.endMin);
  const defaultStartTime = has10 ? '10:00' : minutesToTimeStr(workStartMin);

  return {
    isClosed: false,
    label,
    compactLabel,
    openWindows,
    workStartMin,
    workEndMin,
    defaultStartTime,
  };
}

function getOffHoursBandsForDay(daySched, gridStartMin, gridEndMin) {
  if (!daySched || daySched.isClosed || daySched.openWindows.length === 0) return [];
  const offBands = [];
  let cursor = gridStartMin;
  for (const win of daySched.openWindows) {
    const wStart = Math.max(gridStartMin, win.startMin);
    const wEnd = Math.min(gridEndMin, win.endMin);
    if (wStart > cursor) {
      offBands.push({ startMin: cursor, endMin: wStart });
    }
    if (wEnd > cursor) cursor = wEnd;
  }
  if (cursor < gridEndMin) {
    offBands.push({ startMin: cursor, endMin: gridEndMin });
  }
  return offBands;
}

function getAppointmentNoteInfo(appt) {
  const apptNote = String(appt?.notes || '').trim();
  const allergyNote = String(appt?.allergies_notes || '').trim();
  const clientNote = String(appt?.preferences_notes || '').trim();
  const parts = [];
  if (allergyNote) parts.push(`⚠ ${allergyNote}`);
  if (apptNote) parts.push(`📝 ${apptNote}`);
  return {
    apptNote,
    allergyNote,
    clientNote,
    hasCardNote: Boolean(apptNote || allergyNote),
    hasAnyNote: Boolean(apptNote || allergyNote || clientNote),
    cardPreviewText: parts.join(' • '),
  };
}

function getEventCardHeightClasses(heightPx, hasCardNote) {
  const isCompact = heightPx < 34;
  const isNotePriority = Boolean(hasCardNote) && !isCompact && heightPx < 62;
  const isNoService = !isCompact && !isNotePriority && heightPx < 42;
  const isNoteSingleLine = Boolean(hasCardNote) && !isCompact && heightPx < 62;
  const isNoteTall = Boolean(hasCardNote) && heightPx >= 115;
  return { isCompact, isNotePriority, isNoService, isNoteSingleLine, isNoteTall };
}

function syncCardHeightClasses(cardEl, heightPx, hasCardNote) {
  const flags = getEventCardHeightClasses(heightPx, hasCardNote);
  cardEl.classList.toggle('is-compact', flags.isCompact);
  cardEl.classList.toggle('is-note-priority', flags.isNotePriority);
  cardEl.classList.toggle('is-no-service', flags.isNoService);
  cardEl.classList.toggle('is-note-single-line', flags.isNoteSingleLine);
  cardEl.classList.toggle('is-note-tall', flags.isNoteTall);
}

function parseTimeToMinutes(hhmm) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || '09:00').trim());
  if (!match) return 9 * 60;
  return Number(match[1]) * 60 + Number(match[2]);
}

function minutesToTimeStr(totalMins) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMins)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function snapMinutes(mins, step = CAL_SNAP_MIN) {
  return Math.round(mins / step) * step;
}

function computeEventTopPx(startTimeStr) {
  const hourPx = getCalHourPx();
  const minutesFromStart = parseTimeToMinutes(startTimeStr) - getCalendarStartHour() * 60;
  return Math.round((Math.max(0, minutesFromStart) / 60) * hourPx * 10) / 10 + 1;
}

function computeEventHeightPx(durationMinutes) {
  const hourPx = getCalHourPx();
  const dur = Math.max(10, Number(durationMinutes) || 60);
  const idealHeight = (dur / 60) * hourPx - 2;
  return Math.max(20, Math.round(idealHeight * 10) / 10);
}

function formatTimeRangeLabel(startTimeStr, durationMinutes) {
  const startMin = parseTimeToMinutes(startTimeStr);
  const endMin = startMin + Math.max(10, Number(durationMinutes) || 60);
  return `${minutesToTimeStr(startMin)} – ${minutesToTimeStr(endMin)}`;
}

function layoutDayEvents(dayAppts) {
  const items = dayAppts
    .map((appt) => {
      const startMin = parseTimeToMinutes(appt.start_time);
      const durMin = Math.max(10, Number(appt.duration_minutes) || 60);
      const topPx = computeEventTopPx(appt.start_time);
      const heightPx = computeEventHeightPx(durMin);
      const bottomPx = Math.round((topPx + heightPx) * 10) / 10;
      return {
        id: Number(appt.id),
        start: startMin,
        end: startMin + durMin,
        topPx,
        heightPx,
        bottomPx,
      };
    })
    .sort((a, b) => a.topPx - b.topPx || b.bottomPx - a.bottomPx || a.id - b.id);

  const layoutMap = new Map();
  let cluster = [];
  let clusterEndPx = -1;

  function flushCluster() {
    if (cluster.length === 0) return;
    const laneEndsPx = [];
    const placed = [];
    for (const item of cluster) {
      let lane = laneEndsPx.findIndex((endY) => endY <= item.topPx + 0.5);
      if (lane === -1) {
        lane = laneEndsPx.length;
        laneEndsPx.push(item.bottomPx);
      } else {
        laneEndsPx[lane] = Math.max(laneEndsPx[lane], item.bottomPx);
      }
      placed.push({ item, lane });
    }
    const laneCount = Math.max(1, laneEndsPx.length);
    for (const entry of placed) {
      let colSpan = 1;
      for (let nextLane = entry.lane + 1; nextLane < laneCount; nextLane++) {
        const blocked = placed.some(
          (other) =>
            other.lane === nextLane &&
            other.item.bottomPx > entry.item.topPx + 0.5 &&
            entry.item.bottomPx > other.item.topPx + 0.5
        );
        if (blocked) break;
        colSpan++;
      }
      layoutMap.set(entry.item.id, {
        lane: entry.lane,
        laneCount,
        colSpan,
        topPx: entry.item.topPx,
        heightPx: entry.item.heightPx,
        bottomPx: entry.item.bottomPx,
      });
    }
    cluster = [];
    clusterEndPx = -1;
  }

  for (const item of items) {
    if (cluster.length > 0 && item.topPx >= clusterEndPx - 0.5) {
      flushCluster();
    }
    cluster.push(item);
    clusterEndPx = Math.max(clusterEndPx, item.bottomPx);
  }
  flushCluster();
  return layoutMap;
}

function showAgendaToast(message, variant = 'info') {
  const toastEl = document.getElementById('calToast');
  if (!toastEl) return;
  clearTimeout(CAL_UI.toastTimer);
  toastEl.textContent = message;
  toastEl.classList.toggle('is-error', variant === 'error');
  toastEl.hidden = false;
  CAL_UI.toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2700);
}

function closeCalendarNotePopover(force = true) {
  clearTimeout(CAL_UI.noteHideTimer);
  CAL_UI.noteHideTimer = null;
  if (!force && CAL_UI.notePinnedId) return;
  CAL_UI.notePinnedId = 0;
  const pop = document.getElementById('calNotePopover');
  if (pop) {
    pop.hidden = true;
    pop.innerHTML = '';
  }
  if (CAL_UI.noteDismissHandler) {
    document.removeEventListener('pointerdown', CAL_UI.noteDismissHandler, true);
    CAL_UI.noteDismissHandler = null;
  }
  if (CAL_UI.noteKeyHandler) {
    document.removeEventListener('keydown', CAL_UI.noteKeyHandler, true);
    CAL_UI.noteKeyHandler = null;
  }
}

function scheduleHideCalendarNotePopover() {
  clearTimeout(CAL_UI.noteHideTimer);
  if (CAL_UI.notePinnedId) return;
  CAL_UI.noteHideTimer = setTimeout(() => {
    closeCalendarNotePopover(false);
  }, 150);
}

function openCalendarNotePopover(appt, anchorEl, { pinned = false } = {}) {
  const pop = document.getElementById('calNotePopover');
  if (!pop || !appt) return;
  const info = getAppointmentNoteInfo(appt);
  if (!info.hasAnyNote) return;

  clearTimeout(CAL_UI.noteHideTimer);
  if (pinned && !pop.hidden && CAL_UI.notePinnedId === Number(appt.id)) {
    closeCalendarNotePopover(true);
    return;
  }

  closeCalendarNotePopover(true);
  CAL_UI.notePinnedId = pinned ? Number(appt.id) : 0;

  const dur = Math.max(10, Number(appt.duration_minutes) || 60);
  const timeRange = formatTimeRangeLabel(appt.start_time, dur);
  const opName = appt.operator_name || 'Giulia';

  pop.innerHTML = `
    <div class="cal-note-pop-head">
      <div>
        <div class="cal-note-pop-title">${escapeHtml(appt.client_name)}</div>
        <div class="cal-note-pop-sub">${escapeHtml(timeRange)} • ${escapeHtml(appt.services_summary)} • ${escapeHtml(opName)}</div>
      </div>
      <button type="button" class="cal-note-pop-close" aria-label="Chiudi note">✕</button>
    </div>
    ${info.apptNote ? `<div class="cal-note-pop-block"><span class="cal-note-pop-label">📝 Nota Appuntamento</span>${escapeHtml(info.apptNote)}</div>` : ''}
    ${info.allergyNote ? `<div class="cal-note-pop-block is-allergy"><span class="cal-note-pop-label">⚠ Allergie / Attenzione</span>${escapeHtml(info.allergyNote)}</div>` : ''}
    ${info.clientNote ? `<div class="cal-note-pop-block is-client"><span class="cal-note-pop-label">👩 Note Scheda Cliente</span>${escapeHtml(info.clientNote)}</div>` : ''}
  `;

  pop.style.visibility = 'hidden';
  pop.hidden = false;

  const rect = anchorEl?.getBoundingClientRect?.() || { left: 120, right: 280, top: 160, bottom: 200 };
  const popW = pop.offsetWidth || 310;
  const popH = pop.offsetHeight || 160;
  const pad = 12;
  const winW = window.innerWidth || 1024;
  const winH = window.innerHeight || 768;

  let left = rect.right + 10;
  if (left + popW + pad > winW) {
    left = rect.left - popW - 10;
  }
  if (left < pad) {
    left = Math.max(pad, Math.min(winW - popW - pad, rect.left));
  }
  const top = Math.max(pad, Math.min(winH - popH - pad, rect.top));

  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
  pop.style.visibility = 'visible';

  const closeBtn = pop.querySelector('.cal-note-pop-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeCalendarNotePopover(true);
    });
  }

  pop.onmouseenter = () => clearTimeout(CAL_UI.noteHideTimer);
  pop.onmouseleave = () => scheduleHideCalendarNotePopover();

  if (pinned) {
    CAL_UI.noteDismissHandler = (ev) => {
      if (!pop.contains(ev.target) && !ev.target.closest?.('.cal-event-note-flag')) {
        closeCalendarNotePopover(true);
      }
    };
    CAL_UI.noteKeyHandler = (ev) => {
      if (ev.key === 'Escape') closeCalendarNotePopover(true);
    };
    setTimeout(() => {
      if (!pop.hidden) {
        document.addEventListener('pointerdown', CAL_UI.noteDismissHandler, true);
        document.addEventListener('keydown', CAL_UI.noteKeyHandler, true);
      }
    }, 0);
  }
}

function closeCalendarContextMenu() {
  const menu = document.getElementById('calContextMenu');
  if (menu) {
    menu.hidden = true;
    menu.innerHTML = '';
  }
  if (CAL_UI.ctxDismissHandler) {
    document.removeEventListener('pointerdown', CAL_UI.ctxDismissHandler, true);
    CAL_UI.ctxDismissHandler = null;
  }
  if (CAL_UI.ctxKeyHandler) {
    document.removeEventListener('keydown', CAL_UI.ctxKeyHandler, true);
    CAL_UI.ctxKeyHandler = null;
  }
}

async function performDeleteAppointment(id) {
  const target = STATE.appointments.find((a) => Number(a.id) === Number(id));
  await apiFetch('admin/appointments', {
    method: 'POST',
    body: JSON.stringify({ action: 'delete', id: Number(id) }),
  });
  STATE.appointments = STATE.appointments.filter((a) => Number(a.id) !== Number(id));
  closeCalendarContextMenu();
  document.getElementById('apptModal')?.classList.remove('open');
  renderCalendar();
  updateKpis();
  loadTomorrowReminders().then(updateKpis).catch(() => {});
  loadInsights().catch(() => {});
  showAgendaToast(target ? `Appuntamento di ${target.client_name} eliminato` : 'Appuntamento eliminato');
}

async function persistAppointmentQuickChange(appt, patch, successMsg) {
  const prev = {
    appointment_date: appt.appointment_date,
    start_time: appt.start_time,
    duration_minutes: appt.duration_minutes,
    operator_id: appt.operator_id,
    status: appt.status,
  };
  Object.assign(appt, patch);
  renderCalendar();
  updateKpis();

  try {
    await apiFetch('admin/appointments', {
      method: 'POST',
      body: JSON.stringify({
        action: 'reschedule',
        id: Number(appt.id),
        appointment_date: appt.appointment_date,
        start_time: appt.start_time,
        duration_minutes: Number(appt.duration_minutes) || 60,
        operator_id: appt.operator_id ? Number(appt.operator_id) : undefined,
        status: appt.status,
      }),
    });
    if (successMsg) showAgendaToast(successMsg);
    loadTomorrowReminders().then(updateKpis).catch(() => {});
  } catch (err) {
    Object.assign(appt, prev);
    renderCalendar();
    updateKpis();
    showAgendaToast(err.message || 'Errore nel salvataggio della modifica', 'error');
  }
}

function parseAppointmentServices(appt) {
  if (!appt) return [];
  if (Array.isArray(appt.services)) return appt.services;
  if (typeof appt.services_json === 'string' && appt.services_json.trim()) {
    try {
      const parsed = JSON.parse(appt.services_json);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function computeSlotTimeFromDayColY(colEl, clientY, stepMin = CAL_SNAP_MIN) {
  if (!colEl) return null;
  const hourPx = getCalHourPx() || 88;
  const startHour = getCalendarStartHour();
  const endHour = getCalendarEndHour();
  const rect = colEl.getBoundingClientRect();
  const relY = Math.max(0, clientY - rect.top);
  const rawMins = startHour * 60 + (relY / hourPx) * 60;
  const step = Math.max(5, Number(stepMin) || CAL_SNAP_MIN);
  const maxStartMin = endHour * 60 - CAL_SNAP_MIN;
  const snapped = Math.floor(rawMins / step) * step;
  const totalMins = Math.max(startHour * 60, Math.min(maxStartMin, snapped));
  return { totalMins, timeStr: minutesToTimeStr(totalMins) };
}

function syncDuplicateBanner() {
  const banner = document.getElementById('calDuplicateBanner');
  if (!banner) return;
  const appt = CAL_UI.duplicatingAppt;
  if (!appt) {
    banner.hidden = true;
    CAL_UI.cleanupDupHover?.();
    return;
  }

  const textEl = document.getElementById('calDupBannerText');
  const waWrap = document.getElementById('calDupSendWaWrap');
  const duration = Math.max(10, Number(appt.duration_minutes) || 60);
  const summary = appt.services_summary || 'Appuntamento';
  if (textEl) {
    textEl.innerHTML = `Duplicando <strong>${escapeHtml(appt.client_name || 'Cliente')}</strong> — ${escapeHtml(summary)} (${duration} min). Tocca uno slot in agenda (Esc per annullare).`;
  }
  if (waWrap) {
    waWrap.hidden = false;
  }
  banner.hidden = false;
}

function cancelAppointmentDuplicateMode({ silent = false, rerender = true } = {}) {
  const wasActive = Boolean(CAL_UI.duplicatingAppt);
  CAL_UI.duplicatingAppt = null;
  CAL_UI.duplicateStartedAt = 0;
  CAL_UI.duplicateSaving = false;
  if (CAL_UI.duplicateKeyHandler) {
    document.removeEventListener('keydown', CAL_UI.duplicateKeyHandler, true);
    CAL_UI.duplicateKeyHandler = null;
  }
  CAL_UI.cleanupDupHover?.();
  syncDuplicateBanner();
  if (rerender && STATE.activeView === 'agenda') {
    renderCalendar();
  }
  if (!silent && wasActive) {
    showAgendaToast('Duplicazione annullata');
  }
}

async function startAppointmentDuplicateMode(appt) {
  if (!appt) return;
  closeCalendarNotePopover(true);
  closeCalendarContextMenu();
  CAL_UI.cleanupGesture?.();
  document.getElementById('apptModal')?.classList.remove('open');

  CAL_UI.duplicatingAppt = appt;
  CAL_UI.duplicateStartedAt = Date.now();
  CAL_UI.duplicateSaving = false;

  const waCheck = document.getElementById('calDupSendWaCheck');
  if (waCheck) {
    waCheck.checked = false;
  }

  if (CAL_UI.duplicateKeyHandler) {
    document.removeEventListener('keydown', CAL_UI.duplicateKeyHandler, true);
  }
  CAL_UI.duplicateKeyHandler = (ev) => {
    if (ev.key === 'Escape' && CAL_UI.duplicatingAppt) {
      ev.preventDefault();
      ev.stopPropagation();
      cancelAppointmentDuplicateMode();
    }
  };
  document.addEventListener('keydown', CAL_UI.duplicateKeyHandler, true);

  if (STATE.calMode === 'list' || STATE.calMode === 'month') {
    STATE.calMode = 'week';
    syncCalModePills();
    syncDuplicateBanner();
    try {
      await loadAppointments();
    } catch {}
    CAL_UI.duplicateStartedAt = Date.now();
    renderCalendar();
  } else {
    syncDuplicateBanner();
    renderCalendar();
  }

  document.getElementById('calDuplicateBanner')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function executeDuplicateAppointmentAtSlot(targetDate, targetTime) {
  const src = CAL_UI.duplicatingAppt;
  if (!src || CAL_UI.duplicateSaving || !targetDate || !targetTime) return;

  CAL_UI.duplicateSaving = true;
  const clientId = resolveAppointmentClientId(src);
  const opId = STATE.operatorFilter > 0 ? STATE.operatorFilter : Number(src.operator_id) || undefined;
  const sendWa = Boolean(document.getElementById('calDupSendWaCheck')?.checked);

  const payload = {
    action: 'create',
    client_id: clientId > 0 ? clientId : undefined,
    client_name: src.client_name || '',
    client_phone: src.client_phone || '',
    operator_id: opId,
    appointment_date: targetDate,
    start_time: targetTime,
    duration_minutes: Math.max(10, Number(src.duration_minutes) || 60),
    services: parseAppointmentServices(src),
    services_summary: String(src.services_summary || '').trim(),
    total_price: Number(src.total_price) || 0,
    mode: src.mode === 'voucher' ? 'voucher' : 'booking',
    payment_method: src.payment_method || 'studio',
    status: 'confirmed',
    notes: String(src.notes || '').trim(),
    send_whatsapp: sendWa,
  };

  const preWaWin = sendWa ? preopenWhatsAppWindow() : null;

  try {
    const res = await apiFetch('admin/appointments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const newId = Number(res?.id || 0);
    cancelAppointmentDuplicateMode({ silent: true, rerender: false });
    CAL_UI.lastDuplicatedId = newId;
    await Promise.all([
      loadAppointments(),
      loadTomorrowReminders(),
      ...(res?.whatsapp_sent ? [loadMessagesData()] : []),
    ]);
    updateKpis();
    renderSmartAssistBar();
    renderCalendar();
    setTimeout(() => {
      if (CAL_UI.lastDuplicatedId === newId) CAL_UI.lastDuplicatedId = 0;
    }, 1800);

    const dateLabel = formatShortItDate(targetDate);
    if (res?.whatsapp_dispatch?.wa_url) {
      const opened = openWhatsAppTargetUrl(res.whatsapp_dispatch.wa_url, {
        preOpenedWindow: preWaWin,
        recipientName: src.client_name || '',
        recipientPhone: src.client_phone || '',
      });
      showAgendaToast(
        opened
          ? `Appuntamento duplicato su ${dateLabel} ${targetTime} e aperto su WhatsApp ✓`
          : `Appuntamento duplicato su ${dateLabel} ${targetTime} ✓ Tocca "Apri WhatsApp Ora"`
      );
    } else {
      closePreopenedWhatsAppWindow(preWaWin);
      if (res?.whatsapp_dispatch?.error) {
        showAgendaToast(`Duplicato su ${dateLabel} ${targetTime} (${res.whatsapp_dispatch.error})`, 'error');
      } else {
        showAgendaToast(`Appuntamento duplicato su ${dateLabel} alle ${targetTime} ✓`);
      }
    }
  } catch (err) {
    closePreopenedWhatsAppWindow(preWaWin);
    CAL_UI.duplicateSaving = false;
    showAgendaToast(err.message || 'Errore durante la duplicazione', 'error');
  }
}

function handleDuplicateGridTap(colEl, clientY) {
  if (!CAL_UI.duplicatingAppt || CAL_UI.duplicateSaving) return false;
  if (Date.now() - CAL_UI.duplicateStartedAt < 350) return true;
  const targetDate = colEl?.dataset?.date;
  const slotInfo = computeSlotTimeFromDayColY(colEl, clientY, CAL_SNAP_MIN);
  if (!targetDate || !slotInfo) return true;
  executeDuplicateAppointmentAtSlot(targetDate, slotInfo.timeStr);
  return true;
}

function closeMiniCalendarPicker() {
  CAL_UI.miniPickerOpen = false;
  const pop = document.getElementById('calMiniPicker');
  if (pop) {
    pop.hidden = true;
    pop.innerHTML = '';
  }
  const btn = document.getElementById('calQuickJumpBtn');
  btn?.setAttribute('aria-expanded', 'false');
  if (CAL_UI.miniPickerDismissHandler) {
    document.removeEventListener('pointerdown', CAL_UI.miniPickerDismissHandler, true);
    CAL_UI.miniPickerDismissHandler = null;
  }
  if (CAL_UI.miniPickerKeyHandler) {
    document.removeEventListener('keydown', CAL_UI.miniPickerKeyHandler, true);
    CAL_UI.miniPickerKeyHandler = null;
  }
}

async function jumpAgendaToDate(targetDate, { nextMode = null, closePicker = true } = {}) {
  if (!(targetDate instanceof Date) || Number.isNaN(targetDate.getTime())) return;
  STATE.anchorDate = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());

  const resolvedMode = nextMode || (STATE.calMode === 'list' ? 'week' : null);
  if (resolvedMode && resolvedMode !== STATE.calMode) {
    STATE.calMode = resolvedMode;
    syncCalModePills();
    if ((STATE.calMode === 'list' || STATE.calMode === 'month') && CAL_UI.duplicatingAppt) {
      cancelAppointmentDuplicateMode({ silent: true, rerender: false });
    }
  }

  if (closePicker) {
    closeMiniCalendarPicker();
  }
  await loadAppointments();
  updateKpis();
  renderCalendar();
}

async function stepAgendaPeriod(direction) {
  const dir = direction < 0 ? -1 : 1;
  if (STATE.calMode === 'month') {
    STATE.anchorDate = addMonthsClamped(STATE.anchorDate, dir);
  } else {
    const stepDays = STATE.calMode === 'day' ? dir : dir * 7;
    const next = new Date(STATE.anchorDate.getFullYear(), STATE.anchorDate.getMonth(), STATE.anchorDate.getDate() + stepDays);
    STATE.anchorDate = next;
  }
  if (CAL_UI.miniPickerOpen) {
    CAL_UI.miniPickerMonth = new Date(STATE.anchorDate.getFullYear(), STATE.anchorDate.getMonth(), 1);
  }
  await loadAppointments();
  updateKpis();
  renderCalendar();
}

function renderMiniCalendarPopover() {
  const pop = document.getElementById('calMiniPicker');
  if (!pop || !CAL_UI.miniPickerOpen) return;

  const viewMonth = CAL_UI.miniPickerMonth || new Date(STATE.anchorDate.getFullYear(), STATE.anchorDate.getMonth(), 1);
  const y = viewMonth.getFullYear();
  const m = viewMonth.getMonth();
  const gridDays = getMonthCalendarGridDates(y, m);
  const todayIso = toIsoDate(new Date());
  const anchorIso = toIsoDate(STATE.anchorDate);
  const weekStart = getMondayOfWeek(STATE.anchorDate);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  const weekStartIso = toIsoDate(weekStart);
  const weekEndIso = toIsoDate(weekEnd);
  const weekHighlight = STATE.calMode === 'week';

  const weekdaysHtml = ['L', 'M', 'M', 'G', 'V', 'S', 'D']
    .map((label) => `<div>${label}</div>`)
    .join('');

  const daysHtml = gridDays
    .map((d) => {
      const iso = toIsoDate(d);
      const dow = d.getDay();
      const daySched = getDayWorkingSchedule(iso, dow);
      const cls = [
        'cal-mini-day',
        d.getMonth() !== m ? 'is-other-month' : '',
        daySched.isClosed ? 'is-closed' : '',
        weekHighlight && iso >= weekStartIso && iso <= weekEndIso ? 'is-in-week' : '',
        iso === todayIso ? 'is-today' : '',
        iso === anchorIso ? 'is-selected' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<button type="button" class="${cls}" data-mini-iso="${iso}" title="${escapeHtml(daySched.label)}" aria-label="${d.getDate()} ${MONTHS_IT[d.getMonth()]} ${d.getFullYear()} (${escapeHtml(daySched.label)})">${d.getDate()}</button>`;
    })
    .join('');

  pop.innerHTML = `
    <div class="cal-mini-header">
      <button type="button" class="cal-mini-nav-btn" data-mini-nav="-1" title="Mese precedente">‹</button>
      <span class="cal-mini-month-label">${escapeHtml(MONTHS_IT[m])} ${y}</span>
      <button type="button" class="cal-mini-nav-btn" data-mini-nav="1" title="Mese successivo">›</button>
    </div>
    <div class="cal-mini-presets">
      <button type="button" class="cal-mini-preset-btn" data-mini-preset="today">Oggi</button>
      <button type="button" class="cal-mini-preset-btn" data-mini-preset="w1">+1 sett</button>
      <button type="button" class="cal-mini-preset-btn" data-mini-preset="w3">+3 sett</button>
      <button type="button" class="cal-mini-preset-btn" data-mini-preset="m1">+1 mese</button>
    </div>
    <div class="cal-mini-weekdays">${weekdaysHtml}</div>
    <div class="cal-mini-days">${daysHtml}</div>
  `;

  pop.querySelectorAll('[data-mini-nav]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      CAL_UI.miniPickerMonth = addMonthsClamped(viewMonth, Number(btn.dataset.miniNav));
      renderMiniCalendarPopover();
    });
  });

  pop.querySelectorAll('[data-mini-preset]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const preset = btn.dataset.miniPreset;
      let nextDate = new Date();
      if (preset === 'w1') {
        nextDate = new Date(STATE.anchorDate.getFullYear(), STATE.anchorDate.getMonth(), STATE.anchorDate.getDate() + 7);
      } else if (preset === 'w3') {
        nextDate = new Date(STATE.anchorDate.getFullYear(), STATE.anchorDate.getMonth(), STATE.anchorDate.getDate() + 21);
      } else if (preset === 'm1') {
        nextDate = addMonthsClamped(STATE.anchorDate, 1);
      }
      jumpAgendaToDate(nextDate);
    });
  });

  pop.querySelectorAll('[data-mini-iso]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const picked = parseIsoDateLocal(btn.dataset.miniIso);
      if (picked) jumpAgendaToDate(picked);
    });
  });
}

function toggleMiniCalendarPicker() {
  if (CAL_UI.miniPickerOpen) {
    closeMiniCalendarPicker();
    return;
  }
  const pop = document.getElementById('calMiniPicker');
  if (!pop) return;

  closeCalendarNotePopover(true);
  closeCalendarContextMenu();
  CAL_UI.miniPickerOpen = true;
  CAL_UI.miniPickerMonth = new Date(STATE.anchorDate.getFullYear(), STATE.anchorDate.getMonth(), 1);
  pop.hidden = false;
  document.getElementById('calQuickJumpBtn')?.setAttribute('aria-expanded', 'true');
  renderMiniCalendarPopover();

  CAL_UI.miniPickerDismissHandler = (e) => {
    if (e.target.closest('#calJumpAnchor') || e.target.closest('#calRangeTitle')) return;
    closeMiniCalendarPicker();
  };
  document.addEventListener('pointerdown', CAL_UI.miniPickerDismissHandler, true);

  CAL_UI.miniPickerKeyHandler = (e) => {
    if (e.key === 'Escape' && CAL_UI.miniPickerOpen) {
      e.preventDefault();
      e.stopPropagation();
      closeMiniCalendarPicker();
    }
  };
  document.addEventListener('keydown', CAL_UI.miniPickerKeyHandler, true);
}

function formatSyncClockLabel(dt = new Date()) {
  const d = dt instanceof Date ? dt : new Date(dt);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function computeCalendarSnapshots() {
  const scopeKey = getCalendarScopeKey();

  const sortedAppts = [...(STATE.appointments || [])].sort((a, b) => Number(a.id) - Number(b.id));
  const apptsSig = `${scopeKey}::${sortedAppts
    .map((a) =>
      [
        Number(a.id),
        String(a.appointment_date || '').slice(0, 10),
        String(a.start_time || '').slice(0, 5),
        Number(a.duration_minutes || 0),
        String(a.status || ''),
        String(a.client_name || ''),
        String(a.client_phone || ''),
        String(a.services_summary || ''),
        Number(a.total_price || 0),
        String(a.notes || ''),
        String(a.allergies_notes || ''),
        String(a.preferences_notes || ''),
        Number(a.operator_id || 0),
        String(a.operator_name || ''),
        String(a.operator_color || ''),
        String(a.reminder_sent_at || ''),
      ].join('\u001f')
    )
    .join('\u001e')}`;

  const opsSig = [...(STATE.operators || [])]
    .sort((a, b) => Number(a.id) - Number(b.id))
    .map((o) => `${o.id}|${o.name || ''}|${o.role || ''}|${o.color || ''}|${Number(o.active) !== 0 ? 1 : 0}`)
    .join(';');

  const absSig = [...(STATE.absences || [])]
    .sort((a, b) => Number(a.id || 0) - Number(b.id || 0))
    .map((ab) => `${ab.id || ''}|${ab.operator_id || ''}|${ab.start_date || ''}|${ab.end_date || ''}|${ab.start_time || ''}|${ab.end_time || ''}|${ab.type || ''}`)
    .join(';');

  const tomorrowSig = [...(STATE.tomorrowAppointments || [])]
    .sort((a, b) => Number(a.id) - Number(b.id))
    .map((a) => `${a.id}|${a.status || ''}|${a.reminder_sent_at || ''}`)
    .join(';');

  return {
    scopeKey,
    apptsSig,
    scheduleSig: `${opsSig}##${absSig}`,
    metaSig: `${tomorrowSig}##${(STATE.clients || []).length}`,
  };
}

function markCalendarSnapshotCurrent() {
  const snap = computeCalendarSnapshots();
  CAL_UI.lastApptsSnapshotSig = snap.apptsSig;
  CAL_UI.lastScheduleSnapshotSig = snap.scheduleSig;
  CAL_UI.lastMetaSnapshotSig = snap.metaSig;
  return snap;
}

function isAgendaInteractionBusy() {
  if (document.hidden) return true;
  if (STATE.activeView !== 'agenda') return true;
  if (CAL_UI.isGestureActive) return true;
  if (CAL_UI.duplicatingAppt || CAL_UI.duplicateSaving) return true;
  if (CAL_UI.miniPickerOpen) return true;
  if (CAL_UI.notePinnedId > 0) return true;
  const notePop = document.getElementById('calNotePopover');
  if (notePop && !notePop.hidden) return true;
  const ctxMenu = document.getElementById('calContextMenu');
  if (ctxMenu && !ctxMenu.hidden) return true;
  if (document.querySelector('.admin-modal-overlay.open')) return true;
  return false;
}

function updateAutoRefreshBadgeUi(statusState = 'idle') {
  const toggleBtn = document.getElementById('calAutoRefreshToggleBtn');
  const labelEl = document.getElementById('calAutoRefreshLabel');
  const manualBtn = document.getElementById('calManualRefreshBtn');
  if (!toggleBtn || !labelEl) return;

  toggleBtn.setAttribute('aria-pressed', CAL_UI.autoRefreshEnabled ? 'true' : 'false');
  toggleBtn.classList.toggle('is-active', CAL_UI.autoRefreshEnabled);
  toggleBtn.classList.toggle('is-paused', !CAL_UI.autoRefreshEnabled);
  toggleBtn.classList.toggle('is-error', statusState === 'error');
  if (manualBtn) {
    manualBtn.classList.toggle('is-syncing', statusState === 'syncing');
  }

  if (!CAL_UI.autoRefreshEnabled) {
    labelEl.textContent = 'Auto off';
    return;
  }
  if (statusState === 'error') {
    labelEl.textContent = 'Offline • ritento';
    return;
  }
  if (statusState === 'syncing') {
    labelEl.textContent = CAL_UI.lastCalendarSyncLabel ? `Sync • ${CAL_UI.lastCalendarSyncLabel}` : 'Aggiorno…';
    return;
  }
  labelEl.textContent = CAL_UI.lastCalendarSyncLabel ? `Auto • ${CAL_UI.lastCalendarSyncLabel}` : 'Auto';
}

function stopAgendaAutoRefresh() {
  if (CAL_UI.autoRefreshTimer) {
    clearInterval(CAL_UI.autoRefreshTimer);
    CAL_UI.autoRefreshTimer = null;
  }
}

async function syncAgendaAutomatically({ force = false, reason = 'interval' } = {}) {
  if (!STATE.admin || !document.getElementById('adminWorkspace')) return false;
  if (!force && !CAL_UI.autoRefreshEnabled) return false;
  if (!force && isAgendaInteractionBusy()) return false;
  if (CAL_UI.autoRefreshInFlight) return false;

  const startScopeKey = getCalendarScopeKey();
  const prevApptsSig = CAL_UI.lastApptsSnapshotSig;
  const prevScheduleSig = CAL_UI.lastScheduleSnapshotSig;
  const prevMetaSig = CAL_UI.lastMetaSnapshotSig;
  const prevScopeKey = prevApptsSig ? prevApptsSig.split('::')[0] : '';

  CAL_UI.autoRefreshInFlight = true;
  updateAutoRefreshBadgeUi('syncing');

  try {
    const reqOpts = { silentLoader: true };
    const searchInputVal = document.getElementById('clientSearchInput')?.value.trim() || '';
    const tasks = [
      loadOperators(reqOpts),
      loadAppointments(reqOpts),
      loadTomorrowReminders(reqOpts),
      loadInboxData(reqOpts),
    ];
    if (!searchInputVal) {
      tasks.push(loadClients('', reqOpts));
    }
    await Promise.all(tasks);

    if (getCalendarScopeKey() !== startScopeKey) {
      updateAutoRefreshBadgeUi('idle');
      return false;
    }

    // Avoid tearing down DOM if the user started a gesture/menu/modal mid-request
    if (!force && isAgendaInteractionBusy()) {
      if (STATE.activeView === 'inbox') renderInboxView();
    CAL_UI.lastCalendarSyncAt = Date.now();
      CAL_UI.lastCalendarSyncLabel = formatSyncClockLabel(new Date());
      updateAutoRefreshBadgeUi('idle');
      return false;
    }

    const nextSnaps = computeCalendarSnapshots();
    const sameScope = !prevScopeKey || prevScopeKey === nextSnaps.scopeKey;
    const apptsChanged = nextSnaps.apptsSig !== prevApptsSig;
    const scheduleChanged = nextSnaps.scheduleSig !== prevScheduleSig;
    const metaChanged = nextSnaps.metaSig !== prevMetaSig;

    if (apptsChanged || scheduleChanged) {
      updateKpis();
      renderSmartAssistBar();
      renderCalendar();
      if (!force && prevApptsSig && sameScope && apptsChanged) {
        showAgendaToast('Agenda aggiornata automaticamente');
      } else if (force) {
        showAgendaToast('Agenda aggiornata ✓');
      }
    } else if (metaChanged) {
      updateKpis();
      renderSmartAssistBar();
      markCalendarSnapshotCurrent();
      if (force) {
        showAgendaToast('Agenda già aggiornata ✓');
      }
    } else if (force) {
      showAgendaToast('Agenda già aggiornata ✓');
    }

    if (STATE.activeView === 'inbox') renderInboxView();
    CAL_UI.lastCalendarSyncAt = Date.now();
    CAL_UI.lastCalendarSyncLabel = formatSyncClockLabel(new Date());
    updateAutoRefreshBadgeUi('idle');
    return true;
  } catch (err) {
    if (err && err.status === 401) {
      stopAgendaAutoRefresh();
      window.location.replace('admin.html');
      return false;
    }
    updateAutoRefreshBadgeUi('error');
    if (force) {
      showAgendaToast(err.message || 'Impossibile aggiornare l’agenda', 'error');
    }
    return false;
  } finally {
    CAL_UI.autoRefreshInFlight = false;
  }
}

function setAgendaAutoRefreshEnabled(enabled) {
  CAL_UI.autoRefreshEnabled = Boolean(enabled);
  try {
    localStorage.setItem(CAL_AUTO_REFRESH_STORAGE_KEY, CAL_UI.autoRefreshEnabled ? '1' : '0');
  } catch {}
  updateAutoRefreshBadgeUi('idle');
  if (CAL_UI.autoRefreshEnabled) {
    syncAgendaAutomatically({ force: true, reason: 'resume' });
  } else {
    showAgendaToast('Aggiornamento automatico in pausa');
  }
}

function startAgendaAutoRefresh() {
  stopAgendaAutoRefresh();
  CAL_UI.lastCalendarSyncAt = Date.now();
  CAL_UI.lastCalendarSyncLabel = formatSyncClockLabel(new Date());
  markCalendarSnapshotCurrent();
  updateAutoRefreshBadgeUi('idle');

  CAL_UI.autoRefreshTimer = setInterval(() => {
    syncAgendaAutomatically({ reason: 'interval' });
  }, CAL_AUTO_REFRESH_MS);

  if (!CAL_UI.autoRefreshListenersBound) {
    CAL_UI.autoRefreshListenersBound = true;
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && Date.now() - CAL_UI.lastCalendarSyncAt >= 5000) {
        syncAgendaAutomatically({ reason: 'visibility' });
      }
    });
    window.addEventListener('focus', () => {
      if (!document.hidden && Date.now() - CAL_UI.lastCalendarSyncAt >= 5000) {
        syncAgendaAutomatically({ reason: 'focus' });
      }
    });
  }
}

const ALL_ADMIN_VIEWS = ['agenda', 'inbox', 'clients', 'inventory', 'messages', 'giftcards', 'fidelity', 'promotions', 'catalog', 'insights', 'settings'];

let __syncAdminTabsScrollUi = null;

function initAdminTabsScrollControls() {
  const shell = document.getElementById('adminTabsShell');
  const nav = document.getElementById('adminTabsNav');
  const prevBtn = document.getElementById('adminTabsPrevBtn');
  const nextBtn = document.getElementById('adminTabsNextBtn');
  if (!shell || !nav || nav.dataset.scrollBound === '1') return;
  nav.dataset.scrollBound = '1';

  const syncUi = () => {
    const maxScroll = Math.max(0, nav.scrollWidth - nav.clientWidth);
    const hasOverflow = maxScroll > 4;
    const canLeft = hasOverflow && nav.scrollLeft > 4;
    const canRight = hasOverflow && nav.scrollLeft < maxScroll - 4;
    shell.classList.toggle('has-overflow', hasOverflow);
    shell.classList.toggle('can-scroll-left', canLeft);
    shell.classList.toggle('can-scroll-right', canRight);
    if (prevBtn) prevBtn.hidden = !canLeft;
    if (nextBtn) nextBtn.hidden = !canRight;
  };
  __syncAdminTabsScrollUi = syncUi;

  prevBtn?.addEventListener('click', () => {
    nav.scrollBy({ left: -240, behavior: 'smooth' });
  });
  nextBtn?.addEventListener('click', () => {
    nav.scrollBy({ left: 240, behavior: 'smooth' });
  });

  nav.addEventListener('scroll', syncUi, { passive: true });
  window.addEventListener('resize', syncUi, { passive: true });
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(syncUi);
    ro.observe(nav);
    ro.observe(shell);
  }

  nav.addEventListener(
    'wheel',
    (e) => {
      if (nav.scrollWidth <= nav.clientWidth + 4) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        nav.scrollLeft += e.deltaY;
      }
    },
    { passive: false }
  );

  let dragState = null;
  let suppressClickUntil = 0;

  nav.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || nav.scrollWidth <= nav.clientWidth + 4) return;
    dragState = {
      startX: e.clientX,
      startScrollLeft: nav.scrollLeft,
      moved: false,
    };
  });

  window.addEventListener('mousemove', (e) => {
    if (!dragState) return;
    const dx = e.clientX - dragState.startX;
    if (!dragState.moved && Math.abs(dx) >= 6) {
      dragState.moved = true;
      nav.classList.add('is-dragging');
    }
    if (dragState.moved) {
      nav.scrollLeft = dragState.startScrollLeft - dx;
      syncUi();
    }
  });

  const endDrag = () => {
    if (!dragState) return;
    if (dragState.moved) {
      suppressClickUntil = Date.now() + 140;
    }
    dragState = null;
    nav.classList.remove('is-dragging');
  };

  window.addEventListener('mouseup', endDrag);
  window.addEventListener('blur', endDrag);

  nav.addEventListener(
    'click',
    (e) => {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );

  syncUi();
}

function switchAdminView(viewName) {
  if (!ALL_ADMIN_VIEWS.includes(viewName)) return;
  if (viewName !== 'agenda') {
    closeMiniCalendarPicker();
    if (CAL_UI.duplicatingAppt) {
      cancelAppointmentDuplicateMode({ silent: true, rerender: false });
    }
  }
  STATE.activeView = viewName;
  document.querySelectorAll('.admin-tab-btn').forEach((b) => {
    const isActive = b.dataset.view === viewName;
    b.classList.toggle('active', isActive);
    b.setAttribute('aria-selected', isActive ? 'true' : 'false');
    if (isActive && b.parentElement && b.parentElement.scrollWidth > b.parentElement.clientWidth + 4) {
      b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  });
  if (__syncAdminTabsScrollUi) __syncAdminTabsScrollUi();
  ALL_ADMIN_VIEWS.forEach((v) => {
    const el = document.getElementById(`view${v.charAt(0).toUpperCase()}${v.slice(1)}`);
    if (el) el.hidden = v !== viewName;
  });
  if (viewName === 'agenda' && STATE.admin && Date.now() - CAL_UI.lastCalendarSyncAt >= 5000) {
    syncAgendaAutomatically({ reason: 'view' });
  }
  if (viewName === 'inbox') {
    loadInboxData({ silentLoader: true }).then(() => renderInboxView()).catch(() => {});
    renderInboxView();
  }
  if (viewName === 'clients') renderClientsTable();
  if (viewName === 'inventory') renderInventoryView();
  if (viewName === 'messages') renderMessagesView();
  if (viewName === 'giftcards') renderGiftCardsView();
  if (viewName === 'fidelity') {
    loadFidelityAdminData({ silentLoader: true }).then(() => renderFidelityView()).catch(() => {});
    renderFidelityView();
  }
  if (viewName === 'promotions') renderPromotionsView();
  if (viewName === 'catalog') renderCatalogView();
  if (viewName === 'insights') renderInsightsView();
  if (viewName === 'settings') renderSettingsView();
}

function resolveAppointmentClientId(appt) {
  if (!appt) return 0;
  if (Number(appt.client_id) > 0) return Number(appt.client_id);
  const cleanPhone = String(appt.client_phone || '').replace(/[^\d]/g, '');
  const matched = (STATE.clients || []).find((c) => {
    const cp = String(c.phone || '').replace(/[^\d]/g, '');
    return (cleanPhone && cp && cp.endsWith(cleanPhone.slice(-9))) ||
      (appt.client_name && String(c.full_name || '').toLowerCase() === String(appt.client_name).toLowerCase());
  });
  return matched ? Number(matched.id) : 0;
}

async function redirectToClientProfile(appt) {
  const clientId = typeof appt === 'number' ? appt : resolveAppointmentClientId(appt);
  if (!clientId) {
    showAgendaToast('Scheda cliente non trovata per questo appuntamento.', 'error');
    return;
  }
  closeCalendarContextMenu();
  document.getElementById('apptModal')?.classList.remove('open');
  switchAdminView('clients');
  await openClientModal(clientId);
}

function openCalendarContextMenu(appt, clientX, clientY) {
  const menu = document.getElementById('calContextMenu');
  if (!menu || !appt) return;
  const now = Date.now();
  if (!menu.hidden && CAL_UI.ctxLastOpenedId === Number(appt.id) && now - CAL_UI.ctxLastOpenedAt < 450) {
    return;
  }

  closeCalendarNotePopover(true);
  closeCalendarContextMenu();
  CAL_UI.ctxLastOpenedId = Number(appt.id);
  CAL_UI.ctxLastOpenedAt = now;
  try {
    window.getSelection?.()?.removeAllRanges?.();
  } catch {}

  const dur = Number(appt.duration_minutes) || 60;
  const dateObj = parseIsoDate(appt.appointment_date);
  const dateLabel = `${DAYS_IT[dateObj.getDay()]} ${dateObj.getDate()} ${MONTHS_IT[dateObj.getMonth()].slice(0, 3)}`;
  const timeRange = formatTimeRangeLabel(appt.start_time, dur);
  const paySt = appt.payment_status || 'unpaid';
  const payLbl = PAYMENT_STATUS_LABELS[paySt] || 'Da saldare';
  const payMethodLbl = PAYMENT_METHOD_LABELS[appt.payment_method] || appt.payment_method || 'Studio';
  const paidNum = Number(appt.paid_amount || 0);
  const totalNum = Number(appt.total_price || 0);
  const payMetaText =
    paySt === 'paid'
      ? `✓ ${payLbl} (${formatPromoEuroAmount(paidNum || totalNum)} € • ${payMethodLbl})`
      : paySt === 'partial'
      ? `◐ Acconto ${formatPromoEuroAmount(paidNum)} € / ${formatPromoEuroAmount(totalNum)} €`
      : `${payLbl} (${formatPromoEuroAmount(totalNum)} €)`;
  const noteInfo = getAppointmentNoteInfo(appt);
  const ctxNotesHtml = noteInfo.hasAnyNote
    ? `<div class="cal-ctx-notes">
        ${noteInfo.apptNote ? `<div>📝 ${escapeHtml(noteInfo.apptNote)}</div>` : ''}
        ${noteInfo.allergyNote ? `<div class="cal-ctx-notes-warn">⚠ Allergie: ${escapeHtml(noteInfo.allergyNote)}</div>` : ''}
        ${!noteInfo.apptNote && noteInfo.clientNote ? `<div>👩 ${escapeHtml(noteInfo.clientNote)}</div>` : ''}
      </div>`
    : '';

  menu.innerHTML = `
    <div class="cal-ctx-header">
      <div class="cal-ctx-client">${escapeHtml(appt.client_name)}</div>
      <div class="cal-ctx-meta">${escapeHtml(dateLabel)} • ${escapeHtml(timeRange)} (${dur} min)</div>
      <div class="cal-ctx-meta">${escapeHtml(appt.services_summary)}</div>
      <div class="cal-ctx-meta" style="margin-top:3px;font-weight:600;">${escapeHtml(payMetaText)}</div>
      ${ctxNotesHtml}
    </div>
    <button type="button" class="cal-ctx-btn" data-ctx-action="edit">✏️ Apri / Modifica dettaglio</button>
    <button type="button" class="cal-ctx-btn" data-ctx-action="duplicate">📋 Duplica su altro orario…</button>
    <button type="button" class="cal-ctx-btn" data-ctx-action="open-client">👩 Vai alla Scheda Cliente</button>
    ${appt.status !== 'confirmed' ? '<button type="button" class="cal-ctx-btn" data-ctx-action="status-confirmed">✓ Segna Confermato</button>' : ''}
    ${appt.status !== 'completed' ? '<button type="button" class="cal-ctx-btn" data-ctx-action="status-completed">★ Segna Completato</button>' : ''}
    ${
      paySt !== 'paid' && appt.status !== 'cancelled'
        ? `<div class="cal-ctx-divider"></div>
           <div class="cal-ctx-section-title">Cassa Rapida</div>
           <button type="button" class="cal-ctx-btn" data-ctx-action="pay-contanti">💶 Incassato Contanti</button>
           <button type="button" class="cal-ctx-btn" data-ctx-action="pay-pos">💳 Incassato POS / Carta</button>
           <button type="button" class="cal-ctx-btn" data-ctx-action="pay-satispay">📱 Incassato Satispay</button>`
        : ''
    }
    <div class="cal-ctx-divider"></div>
    <button type="button" class="cal-ctx-btn is-danger" data-ctx-action="ask-delete">🗑️ Elimina appuntamento</button>
    <div class="cal-ctx-confirm" data-ctx-confirm hidden>
      <p>Eliminare definitivamente questo appuntamento?</p>
      <div class="cal-ctx-confirm-actions">
        <button type="button" class="cal-ctx-btn-yes" data-ctx-action="confirm-delete">Sì, elimina</button>
        <button type="button" class="cal-ctx-btn-no" data-ctx-action="cancel-delete">Annulla</button>
      </div>
    </div>
  `;

  const repositionMenu = (targetX, targetY) => {
    const pad = 10;
    const menuW = menu.offsetWidth || 250;
    const menuH = menu.offsetHeight || 220;
    const x = Number.isFinite(targetX) ? targetX : window.innerWidth / 2;
    const y = Number.isFinite(targetY) ? targetY : window.innerHeight / 2;
    const maxLeft = Math.max(pad, window.innerWidth - menuW - pad);
    const maxTop = Math.max(pad, window.innerHeight - menuH - pad);
    menu.style.left = `${Math.max(pad, Math.min(maxLeft, x))}px`;
    menu.style.top = `${Math.max(pad, Math.min(maxTop, y))}px`;
  };

  menu.style.visibility = 'hidden';
  menu.hidden = false;
  repositionMenu(clientX || window.innerWidth / 2, clientY || window.innerHeight / 2);
  menu.style.visibility = 'visible';

  const confirmBox = menu.querySelector('[data-ctx-confirm]');
  const askDeleteBtn = menu.querySelector('[data-ctx-action="ask-delete"]');

  menu.querySelectorAll('[data-ctx-action]').forEach((btn) => {
    btn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const action = btn.dataset.ctxAction;
      if (action === 'edit') {
        closeCalendarContextMenu();
        openAppointmentModal(appt);
      } else if (action === 'duplicate') {
        await startAppointmentDuplicateMode(appt);
      } else if (action === 'open-client') {
        await redirectToClientProfile(appt);
      } else if (action === 'status-confirmed' || action === 'status-completed') {
        const nextStatus = action === 'status-confirmed' ? 'confirmed' : 'completed';
        closeCalendarContextMenu();
        await persistAppointmentQuickChange(
          appt,
          { status: nextStatus },
          `Stato aggiornato: ${STATUS_LABELS[nextStatus] || nextStatus}`
        );
      } else if (action === 'pay-contanti' || action === 'pay-pos' || action === 'pay-satispay') {
        const payMethod = action.replace('pay-', '');
        closeCalendarContextMenu();
        await recordQuickAppointmentPayment(appt, payMethod);
      } else if (action === 'ask-delete') {
        if (askDeleteBtn) askDeleteBtn.hidden = true;
        if (confirmBox) confirmBox.hidden = false;
        repositionMenu(parseFloat(menu.style.left), parseFloat(menu.style.top));
        confirmBox?.scrollIntoView({ block: 'nearest' });
      } else if (action === 'cancel-delete') {
        if (confirmBox) confirmBox.hidden = true;
        if (askDeleteBtn) askDeleteBtn.hidden = false;
        repositionMenu(parseFloat(menu.style.left), parseFloat(menu.style.top));
      } else if (action === 'confirm-delete') {
        btn.disabled = true;
        btn.textContent = 'Elimino...';
        try {
          await performDeleteAppointment(appt.id);
        } catch (err) {
          closeCalendarContextMenu();
          showAgendaToast(err.message || 'Errore durante eliminazione', 'error');
        }
      }
    });
  });

  CAL_UI.ctxDismissHandler = (ev) => {
    if (!menu.contains(ev.target)) {
      closeCalendarContextMenu();
    }
  };
  CAL_UI.ctxKeyHandler = (ev) => {
    if (ev.key === 'Escape') {
      closeCalendarContextMenu();
    }
  };
  setTimeout(() => {
    if (!menu.hidden) {
      document.addEventListener('pointerdown', CAL_UI.ctxDismissHandler, true);
      document.addEventListener('keydown', CAL_UI.ctxKeyHandler, true);
    }
  }, 20);
}

function attachLongPressAndContextMenu(el, getAppt) {
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    CAL_UI.suppressClickUntil = Date.now() + 450;
    const appt = getAppt();
    if (appt) openCalendarContextMenu(appt, e.clientX, e.clientY);
  });

  let lpTimer = null;
  let startX = 0;
  let startY = 0;

  const cancelLp = () => {
    clearTimeout(lpTimer);
    lpTimer = null;
    el.classList.remove('is-pressing');
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || CAL_UI.duplicatingAppt) return;
    startX = e.clientX;
    startY = e.clientY;
    cancelLp();
    lpTimer = setTimeout(() => {
      lpTimer = null;
      CAL_UI.suppressClickUntil = Date.now() + 650;
      try {
        navigator.vibrate?.(25);
      } catch {}
      const appt = getAppt();
      if (appt) openCalendarContextMenu(appt, startX, startY);
    }, CAL_LONG_PRESS_MS);
  });

  el.addEventListener('pointermove', (e) => {
    if (!lpTimer) return;
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 8) {
      cancelLp();
    }
  });
  el.addEventListener('pointerup', cancelLp);
  el.addEventListener('pointercancel', cancelLp);
}

function bindInteractiveCalendarGrid(container) {
  if (CAL_UI.cleanupGesture) {
    CAL_UI.cleanupGesture();
    CAL_UI.cleanupGesture = null;
  }

  const dayCols = Array.from(container.querySelectorAll('.cal-day-col'));
  let g = null;
  let autoScrollRaf = null;

  function findDayColAtX(clientX) {
    if (dayCols.length === 0) return null;
    for (const col of dayCols) {
      const r = col.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right) return col;
    }
    let nearest = dayCols[0];
    let bestDist = Infinity;
    for (const col of dayCols) {
      const r = col.getBoundingClientRect();
      const center = (r.left + r.right) / 2;
      const dist = Math.abs(clientX - center);
      if (dist < bestDist) {
        bestDist = dist;
        nearest = col;
      }
    }
    return nearest;
  }

  function updateDragVisuals() {
    if (!g || g.mode !== 'drag') return;
    const hourPx = getCalHourPx();
    const deltaScrollY = container.scrollTop - g.startScrollTop;
    const totalDeltaY = g.lastY - g.startY + deltaScrollY;
    const deltaMins = snapMinutes((totalDeltaY / hourPx) * 60);
    const maxStartMin = getCalendarEndHour() * 60 - CAL_SNAP_MIN;
    g.targetStartMin = Math.max(getCalendarStartHour() * 60, Math.min(maxStartMin, g.initialStartMin + deltaMins));

    const targetCol = STATE.calMode === 'week' ? findDayColAtX(g.lastX) || g.originColEl : g.originColEl;
    if (targetCol && targetCol !== g.currentDropCol) {
      g.currentDropCol?.classList.remove('is-drop-target');
      targetCol.classList.add('is-drop-target');
      targetCol.appendChild(g.ghostEl);
      g.currentDropCol = targetCol;
    }
    g.targetDate = targetCol?.dataset.date || g.initialDate;

    const nextStartStr = minutesToTimeStr(g.targetStartMin);
    const topPx = computeEventTopPx(nextStartStr);
    const heightPx = computeEventHeightPx(g.initialDuration);
    g.ghostEl.style.top = `${topPx}px`;
    g.ghostEl.style.height = `${heightPx}px`;

    const rangeLabel = formatTimeRangeLabel(nextStartStr, g.initialDuration);
    let prefix = '';
    if (STATE.calMode === 'week' && g.targetDate !== g.initialDate) {
      const dObj = parseIsoDate(g.targetDate);
      prefix = `${DAYS_IT[dObj.getDay()]} ${dObj.getDate()} • `;
    }
    g.livePillEl.textContent = `${prefix}${rangeLabel}`;
  }

  function updateResizeVisuals() {
    if (!g || g.mode !== 'resize') return;
    const hourPx = getCalHourPx();
    const deltaScrollY = container.scrollTop - g.startScrollTop;
    const totalDeltaY = g.lastY - g.startY + deltaScrollY;
    const deltaMins = snapMinutes((totalDeltaY / hourPx) * 60);
    const maxEndMin = getCalendarEndHour() * 60;
    const maxAllowedDur = Math.min(CAL_MAX_DURATION, maxEndMin - g.initialStartMin);
    g.targetDuration = Math.max(CAL_MIN_DURATION, Math.min(maxAllowedDur, g.initialDuration + deltaMins));

    const heightPx = computeEventHeightPx(g.targetDuration);
    g.cardEl.style.height = `${heightPx}px`;
    const nInfo = getAppointmentNoteInfo(g.appt);
    syncCardHeightClasses(g.cardEl, heightPx, nInfo.hasCardNote);

    const startStr = minutesToTimeStr(g.initialStartMin);
    const rangeLabel = formatTimeRangeLabel(startStr, g.targetDuration);
    g.livePillEl.textContent = `${rangeLabel} • ${g.targetDuration} min`;
  }

  function runAutoScroll() {
    autoScrollRaf = null;
    if (!g || (g.mode !== 'drag' && g.mode !== 'resize')) return;
    const rect = container.getBoundingClientRect();
    const edge = 44;
    let dx = 0;
    let dy = 0;

    if (g.lastY < rect.top + edge) {
      dy = -Math.ceil(((rect.top + edge - g.lastY) / edge) * 10);
    } else if (g.lastY > rect.bottom - edge) {
      dy = Math.ceil(((g.lastY - (rect.bottom - edge)) / edge) * 10);
    }

    if (g.mode === 'drag' && STATE.calMode === 'week') {
      if (g.lastX < rect.left + edge) {
        dx = -Math.ceil(((rect.left + edge - g.lastX) / edge) * 12);
      } else if (g.lastX > rect.right - edge) {
        dx = Math.ceil(((g.lastX - (rect.right - edge)) / edge) * 12);
      }
    }

    if (dx !== 0 || dy !== 0) {
      container.scrollTop += dy;
      container.scrollLeft += dx;
      if (g.mode === 'drag') updateDragVisuals();
      else updateResizeVisuals();
      autoScrollRaf = requestAnimationFrame(runAutoScroll);
    }
  }

  function ensureAutoScrollRunning() {
    if (!autoScrollRaf) {
      autoScrollRaf = requestAnimationFrame(runAutoScroll);
    }
  }

  function cleanupActiveGesture() {
    if (!g) return;
    clearTimeout(g.pressTimer);
    clearTimeout(g.longPressTimer);
    cancelAnimationFrame(autoScrollRaf);
    autoScrollRaf = null;
    g.cardEl.classList.remove('is-pressing', 'is-dragging', 'is-resizing');
    g.currentDropCol?.classList.remove('is-drop-target');
    g.ghostEl?.remove();
    if (g.resizePillEl) g.resizePillEl.remove();
    if (g.cardEl && g.mode === 'resize') {
      const origH = computeEventHeightPx(g.initialDuration);
      g.cardEl.style.height = `${origH}px`;
      const nInfo = getAppointmentNoteInfo(g.appt);
      syncCardHeightClasses(g.cardEl, origH, nInfo.hasCardNote);
    }
    window.removeEventListener('pointermove', onWindowPointerMove);
    window.removeEventListener('pointerup', onWindowPointerUp);
    window.removeEventListener('pointercancel', onWindowPointerCancel);
    g = null;
    CAL_UI.isGestureActive = false;
  }

  CAL_UI.cleanupGesture = cleanupActiveGesture;

  function onWindowPointerMove(e) {
    if (!g || e.pointerId !== g.pointerId) return;
    g.lastX = e.clientX;
    g.lastY = e.clientY;

    if (g.mode === 'pending') {
      const threshold = g.isResize ? 3 : g.pointerType === 'mouse' ? 5 : 8;
      if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) < threshold) {
        return;
      }

      clearTimeout(g.pressTimer);
      clearTimeout(g.longPressTimer);
      g.cardEl.classList.remove('is-pressing');
      closeCalendarNotePopover(true);
      closeCalendarContextMenu();
      try {
        g.cardEl.setPointerCapture?.(g.pointerId);
      } catch {}

      if (g.isResize) {
        g.mode = 'resize';
        g.cardEl.classList.add('is-resizing');
        const pill = document.createElement('div');
        pill.className = 'cal-live-pill is-bottom';
        g.cardEl.appendChild(pill);
        g.livePillEl = pill;
        g.resizePillEl = pill;
        updateResizeVisuals();
      } else {
        g.mode = 'drag';
        g.cardEl.classList.add('is-dragging');
        const ghost = document.createElement('div');
        ghost.className = 'cal-drag-ghost';
        ghost.style.borderLeftColor = g.cardEl.style.borderLeftColor || 'var(--rose)';
        ghost.innerHTML = `
          <div class="cal-live-pill"></div>
          <div class="cal-event-client">${escapeHtml(g.appt.client_name)}</div>
          <div class="cal-event-service">${escapeHtml(g.appt.services_summary)}</div>
        `;
        g.ghostEl = ghost;
        g.livePillEl = ghost.querySelector('.cal-live-pill');
        g.currentDropCol = g.originColEl;
        g.currentDropCol?.classList.add('is-drop-target');
        g.currentDropCol?.appendChild(ghost);
        updateDragVisuals();
      }
      ensureAutoScrollRunning();
      return;
    }

    if (g.mode === 'drag') {
      e.preventDefault();
      updateDragVisuals();
      ensureAutoScrollRunning();
    } else if (g.mode === 'resize') {
      e.preventDefault();
      updateResizeVisuals();
      ensureAutoScrollRunning();
    }
  }

  async function onWindowPointerUp(e) {
    if (!g || e.pointerId !== g.pointerId) return;
    const finished = g;
    if (finished.mode === 'drag') {
      CAL_UI.suppressClickUntil = Date.now() + 350;
      const newDate = finished.targetDate;
      const newStartStr = minutesToTimeStr(finished.targetStartMin);
      const changed = newDate !== finished.initialDate || finished.targetStartMin !== finished.initialStartMin;
      cleanupActiveGesture();
      if (changed) {
        const dObj = parseIsoDate(newDate);
        const dateTxt = `${DAYS_IT[dObj.getDay()]} ${dObj.getDate()} ${MONTHS_IT[dObj.getMonth()].slice(0, 3)}`;
        await persistAppointmentQuickChange(
          finished.appt,
          { appointment_date: newDate, start_time: newStartStr },
          `Spostato a ${dateTxt}, ore ${newStartStr}`
        );
      }
      return;
    }

    if (finished.mode === 'resize') {
      CAL_UI.suppressClickUntil = Date.now() + 350;
      const newDur = finished.targetDuration;
      const changed = newDur !== finished.initialDuration;
      cleanupActiveGesture();
      if (changed) {
        const rangeTxt = formatTimeRangeLabel(finished.appt.start_time, newDur);
        await persistAppointmentQuickChange(
          finished.appt,
          { duration_minutes: newDur },
          `Durata aggiornata: ${newDur} min (${rangeTxt})`
        );
      }
      return;
    }

    cleanupActiveGesture();
  }

  function onWindowPointerCancel(e) {
    if (!g || e.pointerId !== g.pointerId) return;
    cleanupActiveGesture();
  }

  container.querySelectorAll('.cal-event-card').forEach((cardEl) => {
    const getAppt = () => STATE.appointments.find((a) => Number(a.id) === Number(cardEl.dataset.apptId));

    cardEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      CAL_UI.suppressClickUntil = Date.now() + 450;
      cleanupActiveGesture();
      const appt = getAppt();
      if (appt) openCalendarContextMenu(appt, e.clientX, e.clientY);
    });

    cardEl.addEventListener('pointerdown', (e) => {
      if (CAL_UI.duplicatingAppt) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const appt = getAppt();
      if (!appt) return;

      cleanupActiveGesture();
      CAL_UI.isGestureActive = true;
      const isResize = Boolean(e.target.closest('.cal-resize-handle'));
      const initialStartMin = parseTimeToMinutes(appt.start_time);
      const initialDuration = Math.max(CAL_MIN_DURATION, Number(appt.duration_minutes) || 60);

      g = {
        cardEl,
        appt,
        pointerId: e.pointerId,
        pointerType: e.pointerType || 'mouse',
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        isResize,
        mode: 'pending',
        initialStartMin,
        initialDuration,
        initialDate: appt.appointment_date,
        targetDate: appt.appointment_date,
        targetStartMin: initialStartMin,
        targetDuration: initialDuration,
        originColEl: cardEl.closest('.cal-day-col'),
        startScrollTop: container.scrollTop,
        startScrollLeft: container.scrollLeft,
        currentDropCol: null,
        ghostEl: null,
        livePillEl: null,
        resizePillEl: null,
        pressTimer: null,
        longPressTimer: null,
      };

      if (!isResize && g.pointerType !== 'mouse') {
        g.pressTimer = setTimeout(() => {
          if (g && g.mode === 'pending') {
            g.cardEl.classList.add('is-pressing');
          }
        }, 180);

        g.longPressTimer = setTimeout(() => {
          if (!g || g.mode !== 'pending') return;
          const openX = g.lastX;
          const openY = g.lastY;
          const targetAppt = g.appt;
          CAL_UI.suppressClickUntil = Date.now() + 650;
          cleanupActiveGesture();
          try {
            navigator.vibrate?.(25);
          } catch {}
          openCalendarContextMenu(targetAppt, openX, openY);
        }, CAL_LONG_PRESS_MS);
      }

      window.addEventListener('pointermove', onWindowPointerMove, { passive: false });
      window.addEventListener('pointerup', onWindowPointerUp);
      window.addEventListener('pointercancel', onWindowPointerCancel);
    });

    cardEl.addEventListener('pointerenter', (e) => {
      if (g || (e.pointerType && e.pointerType !== 'mouse')) return;
      if (CAL_UI.notePinnedId) return;
      const appt = getAppt();
      if (!appt) return;
      const info = getAppointmentNoteInfo(appt);
      if (info.hasAnyNote) {
        openCalendarNotePopover(appt, cardEl, { pinned: false });
      }
    });

    cardEl.addEventListener('pointerleave', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      scheduleHideCalendarNotePopover();
    });

    cardEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (Date.now() < CAL_UI.suppressClickUntil) return;
      if (CAL_UI.duplicatingAppt) {
        handleDuplicateGridTap(cardEl.closest('.cal-day-col'), e.clientY);
        return;
      }
      if (e.target.closest('.cal-resize-handle')) return;
      const noteTrigger = e.target.closest('.cal-event-note-flag');
      if (noteTrigger) {
        const appt = getAppt();
        if (appt) openCalendarNotePopover(appt, noteTrigger, { pinned: true });
        return;
      }
      const appt = getAppt();
      if (appt) openAppointmentModal(appt);
    });
  });
}

function bindDuplicateHoverPreview(container) {
  CAL_UI.cleanupDupHover?.();
  const src = CAL_UI.duplicatingAppt;
  if (!src || !container) return;

  let ghostEl = null;
  let lastKey = '';
  const duration = Math.max(10, Number(src.duration_minutes) || 60);

  const removeGhost = () => {
    if (ghostEl) {
      ghostEl.remove();
      ghostEl = null;
    }
    lastKey = '';
  };

  const onPointerMove = (e) => {
    if (e.pointerType !== 'mouse' || !CAL_UI.duplicatingAppt || CAL_UI.duplicateSaving) {
      removeGhost();
      return;
    }
    const colEl = e.target.closest?.('.cal-day-col');
    if (!colEl) {
      removeGhost();
      return;
    }
    const slotInfo = computeSlotTimeFromDayColY(colEl, e.clientY, CAL_SNAP_MIN);
    if (!slotInfo) {
      removeGhost();
      return;
    }
    if (!ghostEl) {
      ghostEl = document.createElement('div');
      ghostEl.className = 'cal-dup-slot-ghost';
    }
    if (ghostEl.parentElement !== colEl) {
      colEl.appendChild(ghostEl);
    }
    const topPx = computeEventTopPx(slotInfo.timeStr);
    const heightPx = computeEventHeightPx(duration);
    ghostEl.style.top = `${topPx}px`;
    ghostEl.style.height = `${heightPx}px`;
    const key = `${colEl.dataset.date || ''}_${slotInfo.timeStr}`;
    if (key !== lastKey) {
      lastKey = key;
      ghostEl.innerHTML = `
        <div class="cal-live-pill">${escapeHtml(formatTimeRangeLabel(slotInfo.timeStr, duration))}</div>
        <div class="cal-event-client">${escapeHtml(src.client_name || 'Cliente')}</div>
        <div class="cal-event-service">${escapeHtml(src.services_summary || 'Appuntamento')}</div>
      `;
    }
  };

  const onPointerLeave = () => removeGhost();

  container.addEventListener('pointermove', onPointerMove);
  container.addEventListener('pointerleave', onPointerLeave);
  CAL_UI.cleanupDupHover = () => {
    container.removeEventListener('pointermove', onPointerMove);
    container.removeEventListener('pointerleave', onPointerLeave);
    removeGhost();
    CAL_UI.cleanupDupHover = null;
  };
}

function renderCalendar() {
  const container = document.getElementById('calendarContainer');
  const titleEl = document.getElementById('calRangeTitle');
  const prevScrollTop = container.scrollTop;
  const prevScrollLeft = container.scrollLeft;

  if (CAL_UI.cleanupGesture) {
    CAL_UI.cleanupGesture();
    CAL_UI.cleanupGesture = null;
  }
  closeCalendarNotePopover(true);
  closeCalendarContextMenu();

  if (STATE.calMode === 'list') {
    titleEl.textContent = 'Elenco Appuntamenti';
    renderListCalendar(container);
    container.scrollTop = prevScrollTop;
    container.scrollLeft = prevScrollLeft;
    if (CAL_UI.miniPickerOpen) renderMiniCalendarPopover();
    markCalendarSnapshotCurrent();
    return;
  }

  if (STATE.calMode === 'month') {
    titleEl.textContent = `${MONTHS_IT[STATE.anchorDate.getMonth()]} ${STATE.anchorDate.getFullYear()}`;
    renderMonthCalendar(container);
    container.scrollTop = prevScrollTop;
    container.scrollLeft = prevScrollLeft;
    if (CAL_UI.miniPickerOpen) renderMiniCalendarPopover();
    markCalendarSnapshotCurrent();
    return;
  }

  const days = [];
  if (STATE.calMode === 'week') {
    const mon = getMondayOfWeek(STATE.anchorDate);
    const sun = new Date(mon);
    sun.setDate(sun.getDate() + 6);
    titleEl.textContent = `${mon.getDate()} ${MONTHS_IT[mon.getMonth()]} – ${sun.getDate()} ${MONTHS_IT[sun.getMonth()]} ${sun.getFullYear()}`;
    for (let i = 0; i < 7; i++) {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      days.push(d);
    }
  } else {
    const d = STATE.anchorDate;
    titleEl.textContent = `${DAYS_IT[d.getDay()]} ${d.getDate()} ${MONTHS_IT[d.getMonth()]} ${d.getFullYear()}`;
    days.push(d);
  }

  let nextStartHour = CAL_START_HOUR;
  let nextEndHour = CAL_END_HOUR;
  const rawMeta = days.map((d) => {
    const iso = toIsoDate(d);
    const dow = d.getDay();
    const workSched = getDayWorkingSchedule(iso, dow);
    const dayAppts = STATE.appointments.filter((a) => a.appointment_date === iso);
    if (!workSched.isClosed && workSched.openWindows.length > 0) {
      nextStartHour = Math.min(nextStartHour, Math.floor(workSched.workStartMin / 60));
      nextEndHour = Math.max(nextEndHour, Math.ceil(workSched.workEndMin / 60));
    }
    dayAppts.forEach((a) => {
      const sMin = parseTimeToMinutes(a.start_time);
      const eMin = sMin + Math.max(15, Number(a.duration_minutes) || 60);
      nextStartHour = Math.min(nextStartHour, Math.floor(sMin / 60));
      nextEndHour = Math.max(nextEndHour, Math.ceil(eMin / 60));
    });
    return { d, iso, dow, workSched, isClosed: workSched.isClosed, dayAppts };
  });

  const viewStartHour = Math.max(0, nextStartHour);
  const viewEndHour = Math.min(24, Math.max(viewStartHour + 1, nextEndHour));
  CAL_UI.viewStartHour = viewStartHour;
  CAL_UI.viewEndHour = viewEndHour;

  const hours = [];
  for (let h = viewStartHour; h < viewEndHour; h++) {
    hours.push(h);
  }

  const hourPx = getCalHourPx();
  container.style?.setProperty?.('--cal-hour-px', `${hourPx}px`);
  container.style?.setProperty?.('--cal-hours-count', String(hours.length));

  const todayIso = toIsoDate(new Date());
  const gridClass = STATE.calMode === 'week' ? 'week-grid' : 'day-grid';

  const daysMeta = rawMeta.map((meta) => {
    const lanesMap = layoutDayEvents(meta.dayAppts);
    let maxLanes = 1;
    lanesMap.forEach((info) => {
      if (info.laneCount > maxLanes) maxLanes = info.laneCount;
    });
    return { ...meta, lanesMap, maxLanes };
  });

  let gridInlineStyle = `--cal-hour-px:${hourPx}px; --cal-hours-count:${hours.length};`;
  if (STATE.calMode === 'week') {
    const dayTracks = [];
    let totalMinW = 70;
    daysMeta.forEach((meta) => {
      const minW = meta.maxLanes <= 1 ? 160 : Math.min(440, meta.maxLanes * 124);
      const fr = meta.maxLanes <= 1 ? '1' : (1 + (meta.maxLanes - 1) * 0.45).toFixed(2);
      dayTracks.push(`minmax(${minW}px, ${fr}fr)`);
      totalMinW += minW;
    });
    gridInlineStyle += ` grid-template-columns: 70px ${dayTracks.join(' ')}; min-width: ${totalMinW}px;`;
  }

  let html = `<div class="${gridClass}" style="${gridInlineStyle}">`;
  html += `<div class="cal-corner-cell"><span class="cal-day-name">Ora</span></div>`;

  daysMeta.forEach(({ d, iso, dow, workSched, isClosed }) => {
    const isToday = iso === todayIso;
    const dayAbsences = (STATE.absences || []).filter(
      (abs) =>
        iso >= abs.start_date &&
        iso <= abs.end_date &&
        (!STATE.operatorFilter || Number(abs.operator_id) === Number(STATE.operatorFilter))
    );
    const absHtml = dayAbsences
      .map((abs) => {
        const isBusy = String(abs.type || '').toLowerCase() === 'occupato';
        const ico = isBusy ? '🔒' : '🏖️';
        const timePart = abs.start_time && abs.end_time ? ` ${abs.start_time.slice(0, 5)}–${abs.end_time.slice(0, 5)}` : '';
        const lbl = isBusy ? `Occupato${timePart}` : `${abs.operator_name} (${abs.type})${timePart}`;
        return `<div class="cal-absence-pill is-clickable js-del-busy-block-btn" data-absence-id="${abs.id}" title="Clicca per rimuovere questo blocco">${ico} ${escapeHtml(lbl)} ×</div>`;
      })
      .join('');
    const schedBadgeHtml = isClosed
      ? '<span class="cal-closed-tag">Chiuso</span>'
      : `<span class="cal-hours-tag">${escapeHtml(workSched.label)}</span>`;
    html += `
      <div class="cal-day-header ${isToday ? 'is-today' : ''} ${isClosed ? 'is-closed' : ''}">
        <span class="cal-day-name">${DAYS_IT[dow]}</span>
        <span class="cal-day-num">${d.getDate()}</span>
        ${schedBadgeHtml}
        ${absHtml}
      </div>
    `;
  });

  // Time column
  html += `<div class="cal-time-col">`;
  hours.forEach((h) => {
    html += `<div class="cal-time-label">${String(h).padStart(2, '0')}:00</div>`;
  });
  html += `</div>`;

  // Day columns
  const gridStartMin = viewStartHour * 60;
  const gridEndMin = viewEndHour * 60;
  daysMeta.forEach(({ iso, workSched, isClosed, dayAppts, lanesMap }) => {
    html += `<div class="cal-day-col ${isClosed ? 'is-closed' : ''}" data-date="${iso}">`;
    hours.forEach((h) => {
      const slotTime = `${String(h).padStart(2, '0')}:00`;
      html += `<div class="cal-hour-slot" data-date="${iso}" data-hour="${h}" data-time="${slotTime}" title="Clicca per aggiungere appuntamento alle ${slotTime} (${escapeHtml(workSched.label)})"></div>`;
    });

    if (!isClosed) {
      const offBands = getOffHoursBandsForDay(workSched, gridStartMin, gridEndMin);
      offBands.forEach((band) => {
        const topPx = Math.round(((band.startMin - gridStartMin) / 60) * hourPx * 10) / 10;
        const heightPx = Math.max(8, Math.round(((band.endMin - band.startMin) / 60) * hourPx * 10) / 10);
        const isMorningBand = band.startMin === gridStartMin && band.endMin < gridEndMin;
        const isEveningBand = band.endMin === gridEndMin && band.startMin > gridStartMin;
        const bandCls = [
          'cal-offhours-band',
          isMorningBand ? 'is-morning-band' : '',
          isEveningBand ? 'is-evening-band' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const bandLabel = isMorningBand
          ? `Apertura ${minutesToTimeStr(band.endMin)}`
          : isEveningBand
            ? `Chiusura ${minutesToTimeStr(band.startMin)}`
            : `Pausa ${minutesToTimeStr(band.startMin)}–${minutesToTimeStr(band.endMin)}`;
        html += `<div class="${bandCls}" style="top:${topPx}px; height:${heightPx}px;"><span class="cal-offhours-label">${escapeHtml(bandLabel)}</span></div>`;
      });
    }

    // Visual timed busy blocks (Occupato / Permessi orari)
    const timedAbsences = (STATE.absences || []).filter(
      (abs) =>
        iso >= abs.start_date &&
        iso <= abs.end_date &&
        abs.start_time &&
        abs.end_time &&
        (!STATE.operatorFilter || Number(abs.operator_id) === Number(STATE.operatorFilter))
    );
    timedAbsences.forEach((abs) => {
      const sMin = Math.max(gridStartMin, parseTimeToMinutes(abs.start_time));
      const eMin = Math.min(gridEndMin, parseTimeToMinutes(abs.end_time));
      if (eMin <= sMin) return;
      const topPx = Math.round(((sMin - gridStartMin) / 60) * hourPx * 10) / 10;
      const heightPx = Math.max(26, Math.round(((eMin - sMin) / 60) * hourPx * 10) / 10);
      const isBusy = String(abs.type || '').toLowerCase() === 'occupato';
      const titleTxt = `${isBusy ? '🔒 Occupato' : `🏖️ ${abs.type}`} ${String(abs.start_time).slice(0, 5)}–${String(abs.end_time).slice(0, 5)}`;
      const noteTxt = abs.notes ? abs.notes : 'Non prenotabile online';
      html += `
        <div class="cal-busy-block" style="top:${topPx}px; height:${heightPx}px;" title="${escapeHtml(titleTxt)}${abs.notes ? ` • ${escapeHtml(abs.notes)}` : ''}">
          <div class="cal-busy-block-info">
            <span class="cal-busy-block-title">${escapeHtml(titleTxt)}</span>
            ${heightPx >= 42 ? `<span class="cal-busy-block-note">${escapeHtml(noteTxt)}</span>` : ''}
          </div>
          <button type="button" class="cal-busy-block-del js-del-busy-block-btn" data-absence-id="${abs.id}" title="Rimuovi blocco orario" aria-label="Rimuovi blocco orario">✕</button>
        </div>
      `;
    });

    dayAppts.forEach((appt) => {
      const laneInfo = lanesMap.get(Number(appt.id)) || {
        lane: 0,
        laneCount: 1,
        colSpan: 1,
        topPx: computeEventTopPx(appt.start_time),
        heightPx: computeEventHeightPx(appt.duration_minutes),
      };
      const topPx = laneInfo.topPx;
      const heightPx = laneInfo.heightPx;
      const colSpan = Math.max(1, laneInfo.colSpan || 1);
      const laneStyle =
        laneInfo.laneCount > 1
          ? `left: calc(${(laneInfo.lane * 100) / laneInfo.laneCount}% + 2px); width: calc(${(colSpan * 100) / laneInfo.laneCount}% - 4px); right: auto;`
          : '';

      const noteInfo = getAppointmentNoteInfo(appt);
      const opColor = appt.operator_color || '#d47491';
      const opName = appt.operator_name || 'Giulia';
      const dur = Math.max(10, Number(appt.duration_minutes) || 60);
      const heightFlags = getEventCardHeightClasses(heightPx, noteInfo.hasCardNote);
      const isNarrow = laneInfo.laneCount > 1 && colSpan === 1;
      const tooltipParts = [`${formatTimeRangeLabel(appt.start_time, dur)} (${dur} min)`, appt.client_name, appt.services_summary, opName];
      const payStTooltip = PAYMENT_STATUS_LABELS[appt.payment_status || 'unpaid'] || 'Da saldare';
      tooltipParts.push(`Pagamento: ${payStTooltip} (${formatPromoEuroAmount(appt.paid_amount || 0)} / ${formatPromoEuroAmount(appt.total_price)} €)`);
      if (noteInfo.apptNote) tooltipParts.push(`Note: ${noteInfo.apptNote}`);
      if (noteInfo.allergyNote) tooltipParts.push(`Allergie: ${noteInfo.allergyNote}`);
      if (noteInfo.clientNote) tooltipParts.push(`Scheda cliente: ${noteInfo.clientNote}`);
      const rangeTooltip = tooltipParts.join(' • ');
      const dupSourceId = Number(CAL_UI.duplicatingAppt?.id || 0);
      const clsList = [
        'cal-event-card',
        `status-${escapeHtml(appt.status)}`,
        heightFlags.isCompact ? 'is-compact' : '',
        heightFlags.isNotePriority ? 'is-note-priority' : '',
        heightFlags.isNoService ? 'is-no-service' : '',
        heightFlags.isNoteSingleLine ? 'is-note-single-line' : '',
        heightFlags.isNoteTall ? 'is-note-tall' : '',
        isNarrow ? 'is-narrow' : '',
        dupSourceId && Number(appt.id) === dupSourceId ? 'is-duplicate-source' : '',
        CAL_UI.lastDuplicatedId && Number(appt.id) === CAL_UI.lastDuplicatedId ? 'is-just-duplicated' : '',
      ]
        .filter(Boolean)
        .join(' ');
      const noteChipHtml = noteInfo.hasCardNote
        ? `<button type="button" class="cal-event-note-flag${noteInfo.allergyNote ? ' is-allergy' : ''}" title="Clicca per leggere le note complete senza aprire la modifica">${escapeHtml(noteInfo.cardPreviewText)}</button>`
        : '';
      html += `
        <div class="${clsList}"
             data-appt-id="${appt.id}"
             title="${escapeHtml(rangeTooltip)}"
             style="top:${topPx}px; height:${heightPx}px; ${laneStyle} border-left: 4px solid ${escapeHtml(opColor)};">
          <div class="cal-event-time">${escapeHtml(appt.start_time)} • ${formatPromoEuroAmount(appt.total_price)}€ <span class="cal-op-inline" style="opacity:0.85;">• ${escapeHtml(opName)}</span> ${renderCalendarPayPillHtml(appt, { compact: heightFlags.isCompact })} ${appt.reminder_sent_at ? '📲' : ''}</div>
          <div class="cal-event-client">${escapeHtml(appt.client_name)}</div>
          <div class="cal-event-service">${isAppointmentPromo(appt) ? '<span class="promo-appt-badge">Promo</span>' : ''}${escapeHtml(appt.services_summary)}</div>
          ${noteChipHtml}
          <div class="cal-resize-handle" title="Trascina per modificare la durata"></div>
        </div>
      `;
    });

    html += `</div>`;
  });

  html += `</div>`;
  container.innerHTML = html;
  container.scrollTop = prevScrollTop;
  container.scrollLeft = prevScrollLeft;
  container.classList.toggle('is-duplicating', Boolean(CAL_UI.duplicatingAppt));
  syncDuplicateBanner();

  container.querySelectorAll('.cal-hour-slot').forEach((slotEl) => {
    slotEl.addEventListener('click', (e) => {
      if (Date.now() < CAL_UI.suppressClickUntil) return;
      const colEl = slotEl.closest('.cal-day-col');
      if (handleDuplicateGridTap(colEl, e.clientY)) return;
      const stepMin = hourPx >= 80 ? CAL_SNAP_MIN : 30;
      const slotInfo = computeSlotTimeFromDayColY(colEl, e.clientY, stepMin);
      if (slotInfo) {
        openAppointmentModal(null, slotEl.dataset.date, slotInfo.timeStr);
      }
    });
  });

  container.querySelectorAll('.js-del-busy-block-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const absId = Number(btn.dataset.absenceId || 0);
      if (absId > 0) deleteCalendarBusyBlock(absId);
    });
  });

  bindInteractiveCalendarGrid(container);
  bindDuplicateHoverPreview(container);
  if (CAL_UI.miniPickerOpen) renderMiniCalendarPopover();
  markCalendarSnapshotCurrent();
}

function renderMonthCalendar(container) {
  container.classList.remove('is-duplicating');
  CAL_UI.cleanupDupHover?.();
  syncDuplicateBanner();

  const year = STATE.anchorDate.getFullYear();
  const month = STATE.anchorDate.getMonth();
  const gridDays = getMonthCalendarGridDates(year, month);
  const todayIso = toIsoDate(new Date());
  const selectedIso = toIsoDate(STATE.anchorDate);

  const byDate = new Map();
  STATE.appointments.forEach((a) => {
    const key = a.appointment_date;
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key).push(a);
  });

  const dowOrder = [1, 2, 3, 4, 5, 6, 0];
  const dowHeaders = dowOrder.map((dow) => ({
    label: DAYS_IT[dow],
    closed: !Object.values(STUDIO_WEEKLY_HOURS).length ? false : getDayWorkingSchedule(toIsoDate(STATE.anchorDate), dow).isClosed,
  }));

  let html = '<div class="month-grid">';
  dowHeaders.forEach((d) => {
    html += `<div class="cal-month-dow${d.closed ? ' is-closed-dow' : ''}">${d.label}</div>`;
  });

  gridDays.forEach((d) => {
    const iso = toIsoDate(d);
    const dow = d.getDay();
    const daySched = getDayWorkingSchedule(iso, dow);
    const isClosed = daySched.isClosed;
    const dayAppts = (byDate.get(iso) || []).slice().sort((a, b) => String(a.start_time).localeCompare(String(b.start_time)));
    const activeCount = dayAppts.filter((a) => a.status !== 'cancelled').length;
    const cellCls = [
      'cal-month-cell',
      d.getMonth() !== month ? 'is-other-month' : '',
      isClosed ? 'is-closed' : '',
      iso === todayIso ? 'is-today' : '',
      iso === selectedIso ? 'is-selected' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const visibleAppts = dayAppts.slice(0, 3);
    const extraCount = dayAppts.length - visibleAppts.length;
    const apptsHtml = visibleAppts
      .map((a) => {
        const opColor = a.operator_color || '#d47491';
        const nInfo = getAppointmentNoteInfo(a);
        const noteTag = nInfo.allergyNote ? ' ⚠' : nInfo.apptNote ? ' 📝' : '';
        return `
          <button type="button"
                  class="cal-month-appt status-${escapeHtml(a.status)}"
                  data-appt-id="${a.id}"
                  style="border-left: 3px solid ${escapeHtml(opColor)};"
                  title="${escapeHtml(a.start_time)} • ${escapeHtml(a.client_name)} — ${escapeHtml(a.services_summary)}">
            <span class="cal-month-appt-time">${escapeHtml(String(a.start_time || '').slice(0, 5))}</span>
            <span class="cal-month-appt-client">${escapeHtml(a.client_name)}${noteTag}</span>
          </button>
        `;
      })
      .join('');

    const dayAbsences = (STATE.absences || []).filter((abs) => iso >= abs.start_date && iso <= abs.end_date);
    const absHtml = dayAbsences
      .slice(0, 1)
      .map((abs) => `<div class="cal-absence-pill">🏖️ ${escapeHtml(abs.operator_name)}</div>`)
      .join('');

    html += `
      <div class="${cellCls}" data-month-date="${iso}" title="Clicca per aprire il giorno ${formatShortItDate(iso)} (${escapeHtml(daySched.label)})">
        <div class="cal-month-cell-head">
          <button type="button" class="cal-month-day-btn" data-month-day="${iso}" title="Apri vista giorno">${d.getDate()}</button>
          <div class="cal-month-head-actions">
            <span class="cal-month-hours">${escapeHtml(daySched.compactLabel)}</span>
            ${activeCount > 0 ? `<span class="cal-month-count">${activeCount}</span>` : ''}
            <button type="button" class="cal-month-week-btn" data-month-week="${iso}" title="Apri la settimana di questo giorno">Sett.</button>
          </div>
        </div>
        ${absHtml}
        <div class="cal-month-appts">
          ${apptsHtml}
          ${extraCount > 0 ? `<div class="cal-month-more">+${extraCount} altri…</div>` : ''}
        </div>
      </div>
    `;
  });

  html += '</div>';
  container.innerHTML = html;

  container.querySelectorAll('.cal-month-appt[data-appt-id]').forEach((btnEl) => {
    const getAppt = () => STATE.appointments.find((a) => Number(a.id) === Number(btnEl.dataset.apptId));
    attachLongPressAndContextMenu(btnEl, getAppt);
    btnEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (Date.now() < CAL_UI.suppressClickUntil) return;
      const appt = getAppt();
      if (appt) openAppointmentModal(appt);
    });
  });

  container.querySelectorAll('[data-month-week]').forEach((weekBtn) => {
    weekBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = parseIsoDateLocal(weekBtn.dataset.monthWeek);
      if (target) jumpAgendaToDate(target, { nextMode: 'week' });
    });
  });

  container.querySelectorAll('.cal-month-cell[data-month-date]').forEach((cellEl) => {
    cellEl.addEventListener('click', () => {
      const target = parseIsoDateLocal(cellEl.dataset.monthDate);
      if (target) jumpAgendaToDate(target, { nextMode: 'day' });
    });
  });
}

function renderListCalendar(container) {
  if (STATE.appointments.length === 0) {
    container.innerHTML = `<div style="padding: 36px; text-align: center; color: var(--ink-soft);">Nessun appuntamento trovato per i filtri selezionati.</div>`;
    return;
  }

  let rows = '';
  STATE.appointments.forEach((a) => {
    const nInfo = getAppointmentNoteInfo(a);
    rows += `
      <tr data-appt-id="${a.id}" style="cursor: pointer;">
        <td><strong>${escapeHtml(a.appointment_date)}</strong><br /><span style="font-size:0.75rem;color:var(--ink-muted);">${escapeHtml(a.start_time)} (${a.duration_minutes} min)</span></td>
        <td><strong>${escapeHtml(a.client_name)}</strong><br /><span style="font-size:0.75rem;color:var(--ink-soft);">${escapeHtml(a.client_phone)}</span></td>
        <td>
          ${escapeHtml(a.services_summary)}
          ${nInfo.apptNote ? `<br /><span style="font-size:0.74rem;color:#4b1d24;background:#fff9ec;padding:1px 6px;border-radius:6px;display:inline-block;margin-top:3px;">📝 ${escapeHtml(nInfo.apptNote)}</span>` : ''}
          ${nInfo.allergyNote ? `<br /><span style="font-size:0.74rem;color:#7c2d08;background:#fff1e6;padding:1px 6px;border-radius:6px;display:inline-block;margin-top:3px;">⚠ ${escapeHtml(nInfo.allergyNote)}</span>` : ''}
          ${!nInfo.apptNote && nInfo.clientNote ? `<br /><span style="font-size:0.72rem;color:var(--ink-muted);">👩 ${escapeHtml(nInfo.clientNote)}</span>` : ''}
        </td>
        <td>
          <strong>${formatPromoEuroAmount(a.total_price)} €</strong>
          <br />
          ${renderCalendarPayPillHtml(a, { compact: false })}
          <span style="font-size:0.7rem;color:var(--ink-muted);display:inline-block;margin-left:3px;">${escapeHtml(PAYMENT_METHOD_LABELS[a.payment_method] || a.payment_method || 'In Studio')}</span>
        </td>
        <td>
          <span class="status-badge badge-${escapeHtml(a.status)}">${escapeHtml(STATUS_LABELS[a.status] || a.status)}</span>
          ${a.reminder_sent_at ? '<br /><span style="font-size:0.68rem;color:#2e6b4a;">📲 Promemoria inviato</span>' : ''}
        </td>
        <td>
          <div class="list-actions-cell">
            <button type="button" class="btn-outline-sm">Apri</button>
            <button type="button" class="btn-outline-sm list-duplicate-btn" title="Duplica appuntamento in agenda">📋 Duplica</button>
            <button type="button" class="btn-outline-sm list-open-client-btn" title="Vai alla scheda cliente">👩 Scheda</button>
          </div>
        </td>
      </tr>
    `;
  });

  container.innerHTML = `
    <div class="list-appts-wrap">
      <table class="admin-table">
        <thead>
          <tr>
            <th>Data &amp; Ora</th>
            <th>Cliente</th>
            <th>Trattamenti</th>
            <th>Importo</th>
            <th>Stato</th>
            <th>Azioni</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  container.classList.remove('is-duplicating');
  CAL_UI.cleanupDupHover?.();
  container.querySelectorAll('tr[data-appt-id]').forEach((tr) => {
    const getAppt = () => STATE.appointments.find((a) => Number(a.id) === Number(tr.dataset.apptId));
    attachLongPressAndContextMenu(tr, getAppt);
    tr.querySelector('.list-duplicate-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const appt = getAppt();
      if (appt) startAppointmentDuplicateMode(appt);
    });
    tr.querySelector('.list-open-client-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const appt = getAppt();
      if (appt) redirectToClientProfile(appt);
    });
    tr.addEventListener('click', () => {
      if (Date.now() < CAL_UI.suppressClickUntil) return;
      const appt = getAppt();
      if (appt) openAppointmentModal(appt);
    });
  });
}

/* ==========================================================================
   APPOINTMENT MODAL (CREATE / EDIT / WHATSAPP REMINDER)
   ========================================================================== */
function populateClientSelect() {
  const select = document.getElementById('apptClientSelect');
  if (!select) return;
  let opts = '<option value="">— Seleziona una cliente —</option>';
  STATE.clients.forEach((c) => {
    opts += `<option value="${c.id}">${escapeHtml(c.full_name)} (${escapeHtml(c.phone)})</option>`;
  });
  select.innerHTML = opts;
}

function buildCatalogPicker(preserveCheckedIds = null) {
  const box = document.getElementById('apptCatalogPicker');
  if (!box || !window.STUDIO_CATALOG) return;
  const checkedBefore =
    preserveCheckedIds instanceof Set
      ? preserveCheckedIds
      : new Set(Array.from(box.querySelectorAll('input:checked')).map((c) => String(c.value)));
  let html = '';
  window.STUDIO_CATALOG.forEach((cat) => {
    (cat.subgroups || []).forEach((sg) => {
      (sg.items || []).forEach((item) => {
        const isChecked = checkedBefore.has(String(item.id));
        html += `
          <label class="catalog-pick-item" data-search-text="${escapeHtml(`${cat.title} ${item.name} ${item.price}`).toLowerCase()}">
            <input type="checkbox" value="${escapeHtml(item.id)}" data-name="${escapeHtml(item.name)}" data-price="${item.price}" data-duration="${item.duration}"${isChecked ? ' checked' : ''} />
            <span>${escapeHtml(item.name)} (${item.price}€)</span>
          </label>
        `;
      });
    });
  });
  box.innerHTML = html;
  filterApptCatalogPickerItems();

  box.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const checked = Array.from(box.querySelectorAll('input:checked'));
      const checkedIds = new Set(checked.map((c) => String(c.value)));
      const checkedSig = Array.from(checkedIds).sort().join(',');
      const targetDate = String(document.getElementById('apptDateInput')?.value || '').trim();
      const promoSel = document.getElementById('apptPromoSelect');
      const summaryInput = document.getElementById('apptServicesSummaryInput');
      const priceInput = document.getElementById('apptPriceInput');
      const durInput = document.getElementById('apptDurationInput');

      if (STATE.apptPromoOptOutSig && STATE.apptPromoOptOutSig !== checkedSig) {
        STATE.apptPromoOptOutSig = '';
      }

      let activePromo = Number(STATE.selectedApptPromoId || 0) > 0
        ? (STATE.promotions || []).find((p) => Number(p.id) === Number(STATE.selectedApptPromoId))
        : null;

      if (activePromo) {
        const includedIds = getPromoIncludedCatalogIdSet(activePromo, box);
        const allIncludedStillChecked = includedIds.size > 0
          ? Array.from(includedIds).every((id) => checkedIds.has(id))
          : true;
        if (!allIncludedStillChecked) {
          STATE.selectedApptPromoId = 0;
          activePromo = null;
          if (promoSel) promoSel.value = '';
        }
      }

      if (!activePromo && checkedIds.size > 0 && STATE.apptPromoOptOutSig !== checkedSig) {
        const matched = findBestMatchingPromoForCheckedIds(checkedIds, targetDate, '', box);
        if (matched) {
          activePromo = matched;
          STATE.selectedApptPromoId = Number(matched.id);
          if (promoSel) promoSel.value = String(matched.id);
        }
      }

      if (activePromo) {
        const quote = computePromoCombinedQuote(activePromo, checked, box);
        if (summaryInput) summaryInput.value = quote.summary;
        if (priceInput) priceInput.value = quote.totalPrice;
        if (durInput) durInput.value = quote.totalDuration;
      } else if (checked.length > 0) {
        const names = checked.map((c) => c.dataset.name);
        const totalP = Math.round(checked.reduce((s, c) => s + Number(c.dataset.price || 0), 0) * 100) / 100;
        const totalD = Math.max(10, checked.reduce((s, c) => s + Number(c.dataset.duration || 0), 0));
        if (summaryInput) summaryInput.value = names.join(' + ');
        if (priceInput) priceInput.value = totalP;
        if (durInput) durInput.value = totalD;
      } else {
        if (summaryInput) summaryInput.value = '';
        if (priceInput) priceInput.value = 0;
        if (durInput) durInput.value = 60;
      }
      renderApptPromoHint();
    });
  });

  const promoSel = document.getElementById('apptPromoSelect');
  if (promoSel && promoSel.dataset.promoBound !== '1') {
    promoSel.dataset.promoBound = '1';
    promoSel.addEventListener('change', () => {
      applyApptPromoSelection(Number(promoSel.value || 0), { keepExistingExtras: false });
    });
  }

  const apptDateEl = document.getElementById('apptDateInput');
  if (apptDateEl && apptDateEl.dataset.promoBound !== '1') {
    apptDateEl.dataset.promoBound = '1';
    apptDateEl.addEventListener('change', () => {
      populateApptPromoSelector(apptDateEl.value, STATE.selectedApptPromoId);
      renderApptPromoHint();
    });
  }

  ['apptPriceInput', 'apptServicesSummaryInput'].forEach((fid) => {
    const el = document.getElementById(fid);
    if (el && el.dataset.promoBound !== '1') {
      el.dataset.promoBound = '1';
      el.addEventListener('input', () => renderApptPromoHint());
    }
  });

  const apptModalEl = document.getElementById('apptModal');
  if (apptModalEl && apptModalEl.dataset.promoObserved !== '1') {
    apptModalEl.dataset.promoObserved = '1';
    const obs = new MutationObserver(() => {
      if (apptModalEl.classList.contains('open')) {
        STATE.apptPromoOptOutSig = '';
        const dVal = document.getElementById('apptDateInput')?.value || '';
        populateApptPromoSelector(dVal, STATE.selectedApptPromoId);
        const selEl = document.getElementById('apptPromoSelect');
        if (selEl) selEl.value = STATE.selectedApptPromoId > 0 ? String(STATE.selectedApptPromoId) : '';
        renderApptPromoHint();
      }
    });
    obs.observe(apptModalEl, { attributes: true, attributeFilter: ['class'] });
  }
}

function renderSelectedClientNotePreview(clientId) {
  const preview = document.getElementById('apptSelectedClientInfo');
  if (!preview) return;
  const c = STATE.clients.find((item) => Number(item.id) === Number(clientId));
  if (!c) {
    preview.hidden = true;
    preview.innerHTML = '';
    return;
  }

  const lines = [];
  if (c.birth_date) {
    const days = getDaysUntilBirthday(c.birth_date);
    const bLabel = days === 0 ? '🎂 Compleanno Oggi!' : `🎂 ${formatShortItDate(c.birth_date)}`;
    lines.push(`<strong>${escapeHtml(bLabel)}</strong>`);
  }
  if (c.allergies_notes) {
    lines.push(`<strong>⚠ Allergie:</strong> ${escapeHtml(c.allergies_notes)}`);
  }
  if (c.preferences_notes) {
    lines.push(`<strong>📝 Note Cliente:</strong> ${escapeHtml(c.preferences_notes)}`);
  }
  if (lines.length === 0) {
    lines.push('Nessuna nota tecnica o compleanno salvato per questa cliente.');
  }

  preview.innerHTML = `
    <div>${lines.join('<br />')}</div>
    <div style="margin-top:6px;">
      <button type="button" class="btn-outline-sm" id="editPickedClientDossierBtn">Apri / Modifica Scheda &amp; Note</button>
    </div>
  `;
  preview.hidden = false;
  document.getElementById('editPickedClientDossierBtn').addEventListener('click', () => {
    openClientModal(Number(c.id));
  });
}

function setClientPickerMode(mode) {
  STATE.clientPickerMode = mode;
  document.getElementById('pickExistingClientTab').classList.toggle('active', mode === 'existing');
  document.getElementById('createInlineClientTab').classList.toggle('active', mode === 'new');
  document.getElementById('existingClientPickGroup').hidden = mode !== 'existing';
  document.getElementById('inlineClientFields').hidden = mode !== 'new';
}

function openAppointmentModal(appt = null, presetDate = null, presetTime = null) {
  closeCalendarNotePopover(true);
  const modal = document.getElementById('apptModal');
  const alertEl = document.getElementById('apptModalAlert');
  alertEl.hidden = true;
  const quickSearch = document.getElementById('apptCatalogSearchInput');
  const quickNewBox = document.getElementById('apptQuickNewServiceBox');
  if (quickSearch) quickSearch.value = '';
  if (quickNewBox) quickNewBox.hidden = true;
  filterApptCatalogPickerItems();

  // Reset checkboxes & promo selector
  document.querySelectorAll('#apptCatalogPicker input[type="checkbox"]').forEach((c) => {
    c.checked = false;
  });
  populateApptPromoSelector();
  STATE.selectedApptPromoId = 0;
  const promoSelEl = document.getElementById('apptPromoSelect');
  if (promoSelEl) promoSelEl.value = '';

  const deleteBtn = document.getElementById('deleteApptBtn');
  const duplicateBtn = document.getElementById('duplicateApptBtn');
  const waBtn = document.getElementById('apptWhatsappReminderBtn');
  const sendWaWrap = document.getElementById('apptSendWaConfirmWrap');
  const sendWaCheck = document.getElementById('apptSendWaConfirmCheck');
  const clientSection = document.getElementById('apptClientSection');
  const existingClientBar = document.getElementById('apptExistingClientBar');
  const existingClientNameEl = document.getElementById('apptExistingClientName');
  const existingClientMetaEl = document.getElementById('apptExistingClientMeta');
  const openClientFromApptBtn = document.getElementById('openClientFromApptBtn');

  if (appt) {
    STATE.currentEditingAppt = appt;
    const parsedApptServices = parseAppointmentServices(appt);
    const matchedIds = new Set();
    parsedApptServices.forEach((s) => {
      if (s?.id) matchedIds.add(String(s.id));
      if (Array.isArray(s?.included_services)) {
        s.included_services.forEach((sub) => {
          if (sub?.id) matchedIds.add(String(sub.id));
        });
      }
      if ((s?.is_promotion || Number(s?.promo_id) > 0) && promoSelEl) {
        const pid = Number(s.promo_id || 0);
        if (pid > 0) {
          STATE.selectedApptPromoId = pid;
          if ([...promoSelEl.options].some((o) => Number(o.value) === pid)) {
            promoSelEl.value = String(pid);
          }
        }
      }
    });
    document.querySelectorAll('#apptCatalogPicker input[type="checkbox"]').forEach((c) => {
      if (matchedIds.has(String(c.value))) c.checked = true;
    });
    if (sendWaWrap) sendWaWrap.hidden = true;
    const switchBlockWrap = document.getElementById('apptSwitchToBlockWrap');
    if (switchBlockWrap) switchBlockWrap.hidden = true;
    document.getElementById('apptModalTitle').textContent = `Appuntamento • ${appt.client_name}`;
    document.getElementById('apptIdInput').value = appt.id;
    clientSection.hidden = true;
    if (existingClientBar) {
      const clientObj = (STATE.clients || []).find((c) => Number(c.id) === resolveAppointmentClientId(appt));
      const metaParts = [];
      if (appt.client_phone) metaParts.push(appt.client_phone);
      if (clientObj?.allergies_notes) metaParts.push(`⚠ Allergie: ${clientObj.allergies_notes}`);
      else if (appt.allergies_notes) metaParts.push(`⚠ Allergie: ${appt.allergies_notes}`);
      if (clientObj && Number(clientObj.privacy_accepted) !== 1) metaParts.push('GDPR da firmare');
      if (existingClientNameEl) existingClientNameEl.textContent = appt.client_name || 'Cliente';
      if (existingClientMetaEl) existingClientMetaEl.textContent = metaParts.join(' • ') || 'Cliente registrata';
      if (openClientFromApptBtn) {
        openClientFromApptBtn.onclick = () => redirectToClientProfile(appt);
      }
      existingClientBar.hidden = false;
    }
    document.getElementById('apptDateInput').value = appt.appointment_date;
    document.getElementById('apptTimeInput').value = appt.start_time;
    document.getElementById('apptDurationInput').value = appt.duration_minutes;
    const opSel = document.getElementById('apptOperatorSelect');
    if (opSel && appt.operator_id) opSel.value = String(appt.operator_id);
    document.getElementById('apptServicesSummaryInput').value = appt.services_summary;
    document.getElementById('apptPriceInput').value = appt.total_price;
    document.getElementById('apptStatusSelect').value = appt.status;
    document.getElementById('apptNotesInput').value = appt.notes || '';
    const payStatusEl = document.getElementById('apptPaymentStatusSelect');
    const payMethodEl = document.getElementById('apptPaymentMethodSelect');
    const payPaidEl = document.getElementById('apptPaidAmountInput');
    const payNotesEl = document.getElementById('apptPaymentNotesInput');
    const refundBtn = document.getElementById('apptRefundBtn');
    if (payStatusEl) payStatusEl.value = appt.payment_status || 'unpaid';
    if (payMethodEl) payMethodEl.value = appt.payment_method || 'studio';
    if (payPaidEl) payPaidEl.value = Number(appt.paid_amount || 0);
    if (payNotesEl) payNotesEl.value = appt.payment_notes || '';
    if (refundBtn) refundBtn.hidden = !(Number(appt.paid_amount || 0) > 0);
    renderAppointmentPaymentHistory(appt.id);

    deleteBtn.hidden = false;
    if (duplicateBtn) {
      duplicateBtn.hidden = false;
      duplicateBtn.onclick = () => startAppointmentDuplicateMode(appt);
    }
    waBtn.hidden = false;
    const { vars, messageText } = getTomorrowReminderTemplatePayload(appt);
    waBtn.href = `https://wa.me/${formatWaNumber(appt.client_phone)}?text=${encodeURIComponent(messageText)}`;
    waBtn.onclick = async (e) => {
      e.preventDefault();
      waBtn.style.pointerEvents = 'none';
      try {
        await sendWhatsAppViaBusinessOrFallback({
          clientId: appt.client_id || resolveAppointmentClientId(appt) || null,
          appointmentId: appt.id,
          recipientPhone: appt.client_phone,
          recipientName: appt.client_name,
          templateCode: 'reminder_tomorrow',
          vars,
          messageText,
          triggerSource: 'manual',
        });
      } catch (err) {
        showAgendaToast(err.message || 'Errore invio WhatsApp', 'error');
      } finally {
        waBtn.style.pointerEvents = '';
      }
    };
  } else {
    STATE.currentEditingAppt = null;
    if (sendWaWrap) sendWaWrap.hidden = false;
    const switchBlockWrap = document.getElementById('apptSwitchToBlockWrap');
    if (switchBlockWrap) switchBlockWrap.hidden = false;
    if (sendWaCheck) sendWaCheck.checked = false;
    document.getElementById('apptModalTitle').textContent = 'Nuovo Appuntamento';
    document.getElementById('apptIdInput').value = '';
    if (existingClientBar) existingClientBar.hidden = true;
    clientSection.hidden = false;
    setClientPickerMode(STATE.clients.length > 0 ? 'existing' : 'new');
    document.getElementById('apptClientSelect').value = '';
    renderSelectedClientNotePreview(0);
    document.getElementById('apptNewClientName').value = '';
    document.getElementById('apptNewClientPhone').value = '';
    document.getElementById('apptNewClientEmail').value = '';
    document.getElementById('apptNewClientBirthDate').value = '';
    document.getElementById('apptNewClientPrefNotes').value = '';
    document.getElementById('apptNewClientPrivacy').checked = false;
    const targetDate = presetDate || toIsoDate(STATE.anchorDate);
    const opSel = document.getElementById('apptOperatorSelect');
    const selectedOpId = opSel && opSel.value ? Number(opSel.value) : 0;
    const defaultDaySched = getDayWorkingSchedule(targetDate, null, selectedOpId);
    document.getElementById('apptDateInput').value = targetDate;
    document.getElementById('apptTimeInput').value = presetTime || defaultDaySched.defaultStartTime;
    document.getElementById('apptDurationInput').value = 60;
    document.getElementById('apptServicesSummaryInput').value = '';
    document.getElementById('apptPriceInput').value = 0;
    document.getElementById('apptStatusSelect').value = 'confirmed';
    document.getElementById('apptNotesInput').value = '';
    const payStatusEl = document.getElementById('apptPaymentStatusSelect');
    const payMethodEl = document.getElementById('apptPaymentMethodSelect');
    const payPaidEl = document.getElementById('apptPaidAmountInput');
    const payNotesEl = document.getElementById('apptPaymentNotesInput');
    const refundBtn = document.getElementById('apptRefundBtn');
    const histBox = document.getElementById('apptPaymentHistoryBox');
    if (payStatusEl) payStatusEl.value = 'unpaid';
    if (payMethodEl) payMethodEl.value = 'studio';
    if (payPaidEl) payPaidEl.value = 0;
    if (payNotesEl) payNotesEl.value = '';
    if (refundBtn) refundBtn.hidden = true;
    if (histBox) {
      histBox.hidden = true;
      histBox.innerHTML = '';
    }
    deleteBtn.hidden = true;
    if (duplicateBtn) {
      duplicateBtn.hidden = true;
      duplicateBtn.onclick = null;
    }
    waBtn.hidden = true;
    waBtn.onclick = null;
  }

  updateApptScheduleHint();
  modal.classList.add('open');
}

function updateApptScheduleHint() {
  const hintEl = document.getElementById('apptScheduleHint');
  if (!hintEl) return;
  const dateStr = document.getElementById('apptDateInput')?.value || '';
  if (!dateStr) {
    hintEl.hidden = true;
    return;
  }
  const timeStr = document.getElementById('apptTimeInput')?.value || '';
  const durMin = Math.max(10, Number(document.getElementById('apptDurationInput')?.value) || 60);
  const opVal = Number(document.getElementById('apptOperatorSelect')?.value || 0);
  const daySched = getDayWorkingSchedule(dateStr, null, opVal > 0 ? opVal : 0);
  const parsedDate = parseIsoDate(dateStr);
  const dayLabel = parsedDate ? DAY_NAMES_IT[parsedDate.getDay()] : dateStr;

  if (daySched.isClosed) {
    hintEl.className = 'appt-schedule-hint is-warning';
    hintEl.textContent = `⚠ ${dayLabel} lo studio risulta chiuso (${daySched.label}). Puoi comunque salvare come eccezione.`;
    hintEl.hidden = false;
    return;
  }

  let outside = false;
  if (/^\d{2}:\d{2}/.test(timeStr)) {
    const startMin = parseTimeToMinutes(timeStr);
    const endMin = startMin + durMin;
    outside = !daySched.openWindows.some((w) => startMin >= w.startMin && endMin <= w.endMin);
  }

  hintEl.className = outside ? 'appt-schedule-hint is-warning' : 'appt-schedule-hint';
  hintEl.textContent = outside
    ? `⚠ Orario selezionato fuori dal turno di ${dayLabel} (${daySched.label}).`
    : `Orario lavorativo ${dayLabel}: ${daySched.label}`;
  hintEl.hidden = false;
}

/* ==========================================================================
   CLIENTS CRM TABLE & DOSSIER MODAL (GDPR)
   ========================================================================== */
function renderClientsTable() {
  const container = document.getElementById('clientsListContainer');
  if (STATE.clients.length === 0) {
    container.innerHTML = `<div style="padding: 36px; text-align: center; color: var(--ink-soft);">Nessuna cliente presente nel database.</div>`;
    return;
  }

  let rows = '';
  STATE.clients.forEach((c) => {
    const privacyOk = Number(c.privacy_accepted) === 1;
    const needsReSign = privacyOk && c.privacy_version && c.privacy_version !== STATE.privacyVersion;
    const privacyDate = c.privacy_accepted_at ? String(c.privacy_accepted_at).slice(0, 10) : '';
    const hasAllergy = c.allergies_notes && c.allergies_notes.trim() !== '';
    const hasNotes = c.preferences_notes && c.preferences_notes.trim() !== '';
    const activeCards = Number(c.active_cards_count || 0);
    const morphoCount = Number(c.morpho_count || 0);
    const daysBday = getDaysUntilBirthday(c.birth_date);
    let bdayHtml = '—';
    if (c.birth_date) {
      const dateTxt = formatShortItDate(c.birth_date);
      if (daysBday === 0) {
        bdayHtml = `<span class="status-badge badge-birthday">🎂 Oggi (${escapeHtml(dateTxt)})</span>`;
      } else if (daysBday !== null && daysBday <= 14) {
        bdayHtml = `<span class="status-badge badge-birthday">🎂 Tra ${daysBday}gg (${escapeHtml(dateTxt)})</span>`;
      } else {
        bdayHtml = `🎂 ${escapeHtml(dateTxt)}`;
      }
    }

    const privBadge = !privacyOk
      ? '<span class="status-badge badge-privacy-no">Da firmare</span>'
      : needsReSign
        ? `<span class="status-badge badge-pending">⚠ Rifirmare (${escapeHtml(c.privacy_version)})</span>`
        : `<span class="status-badge badge-privacy-ok">✓ Firmata ${escapeHtml(privacyDate)}</span>`;

    rows += `
      <tr data-client-id="${c.id}" style="cursor: pointer;">
        <td>
          <strong>${escapeHtml(c.full_name)}</strong>
          ${hasAllergy ? '<span class="status-badge badge-allergy">⚠ Allergie</span>' : ''}
          ${activeCards > 0 ? `<span class="status-badge badge-confirmed" style="margin-left:4px;">🎟️ ${activeCards}</span>` : ''}
          ${morphoCount > 0 ? `<span class="status-badge" style="background:#eef6fb;color:#1f5878;margin-left:4px;">📏 ${morphoCount}</span>` : ''}
          ${hasNotes ? '<span class="status-badge" style="background:#f7eceb;color:var(--ink-soft);">📝 Note</span>' : ''}
          ${c.email ? `<br /><span style="font-size:0.74rem;color:var(--ink-muted);">${escapeHtml(c.email)}</span>` : ''}
          ${hasNotes ? `<br /><span style="font-size:0.73rem;color:var(--ink-muted);">${escapeHtml(c.preferences_notes.slice(0, 58))}${c.preferences_notes.length > 58 ? '…' : ''}</span>` : ''}
        </td>
        <td>${escapeHtml(c.phone)}</td>
        <td>${bdayHtml}</td>
        <td>${Number(c.appointments_count || 0)}</td>
        <td><strong>${Number(c.total_spent || 0).toFixed(0)} €</strong></td>
        <td>${c.last_visit ? escapeHtml(c.last_visit) : '—'}</td>
        <td>${privBadge}</td>
        <td><button type="button" class="btn-outline-sm">Scheda</button></td>
      </tr>
    `;
  });

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>Cliente &amp; Note</th>
          <th>Telefono / WA</th>
          <th>Compleanno 🎂</th>
          <th>Visite</th>
          <th>Spesa Tot.</th>
          <th>Ultima Visita</th>
          <th>Privacy GDPR</th>
          <th>Azione</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;

  container.querySelectorAll('tr[data-client-id]').forEach((tr) => {
    tr.addEventListener('click', () => {
      openClientModal(Number(tr.dataset.clientId));
    });
  });
}

function renderClientCardsList(cards = []) {
  const listEl = document.getElementById('clientCardsList');
  if (!listEl) return;
  if (cards.length === 0) {
    listEl.innerHTML = '<p class="muted-text" style="font-size:0.78rem;">Nessuna carta o pacchetto attivo per questa cliente.</p>';
    return;
  }
  listEl.innerHTML = cards
    .map((card) => {
      const remSessions = Math.max(0, Number(card.total_sessions || 0) - Number(card.used_sessions || 0));
      const detail =
        Number(card.total_sessions || 0) > 0
          ? `Sedute: <strong>${remSessions}/${card.total_sessions} rimaste</strong>`
          : `Credito residuo: <strong>${Number(card.remaining_credit || 0).toFixed(2)} €</strong>`;
      return `
        <div class="client-card-item">
          <div>
            <strong>${escapeHtml(card.title)}</strong>
            <span class="status-badge ${card.status === 'active' ? 'badge-confirmed' : 'badge-completed'}" style="margin-left:6px;">${escapeHtml(card.status)}</span>
            <div style="font-size:0.74rem;color:var(--ink-soft);margin-top:2px;">${detail}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${Number(card.total_sessions || 0) > 0 && card.status === 'active'
              ? `<button type="button" class="btn-outline-sm js-use-card" data-card-id="${card.id}" data-sessions="1" data-credit="0">-1 Seduta</button>`
              : ''}
            ${Number(card.remaining_credit || 0) > 0 && card.status === 'active'
              ? `<button type="button" class="btn-outline-sm js-use-card" data-card-id="${card.id}" data-sessions="0" data-credit="10">Scala €</button>`
              : ''}
            <button type="button" class="btn-danger-outline js-del-card" data-card-id="${card.id}" style="padding:4px 8px;font-size:0.7rem;">✕</button>
          </div>
        </div>`;
    })
    .join('');

  listEl.querySelectorAll('.js-use-card').forEach((btn) => {
    btn.addEventListener('click', async () => {
      let creditDelta = Number(btn.dataset.credit || 0);
      if (creditDelta > 0) {
        const val = window.prompt('Importo in € da scalare dalla prepagata:', '10');
        if (val === null) return;
        creditDelta = Number(val) || 0;
      }
      await apiFetch(`admin/cards/${btn.dataset.cardId}/use`, {
        method: 'POST',
        body: JSON.stringify({
          sessions_delta: Number(btn.dataset.sessions || 0),
          credit_delta: creditDelta,
        }),
      });
      if (STATE.currentDossierClient) {
        await openClientModal(STATE.currentDossierClient.id);
      }
    });
  });

  listEl.querySelectorAll('.js-del-card').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Eliminare questa carta/pacchetto?')) return;
      await apiFetch(`admin/cards/${btn.dataset.cardId}/use`, {
        method: 'POST',
        body: JSON.stringify({ action: 'delete' }),
      });
      if (STATE.currentDossierClient) {
        await openClientModal(STATE.currentDossierClient.id);
      }
    });
  });
}

async function openClientModal(clientId = null) {
  const modal = document.getElementById('clientModal');
  const alertEl = document.getElementById('clientModalAlert');
  const historyGrid = document.getElementById('clientDossierHistory');
  const quickTools = document.getElementById('clientQuickToolsBar');
  const otpBox = document.getElementById('privacyOtpResultBox');
  const quickWaBox = document.getElementById('clientQuickWaBox');
  const delBtn = document.getElementById('deleteClientGdprBtn');
  const exportBtn = document.getElementById('exportClientJsonBtn');
  const waBtn = document.getElementById('clientWhatsappBtn');

  alertEl.hidden = true;
  if (otpBox) otpBox.hidden = true;
  if (quickWaBox) quickWaBox.hidden = true;

  if (!clientId) {
    STATE.currentDossierClient = null;
    if (quickTools) quickTools.hidden = true;
    document.getElementById('clientModalTitle').textContent = 'Nuova Cliente nel Database';
    document.getElementById('clientIdInput').value = '';
    document.getElementById('clientFullNameInput').value = '';
    document.getElementById('clientPhoneCrmInput').value = '';
    document.getElementById('clientEmailCrmInput').value = '';
    document.getElementById('clientBirthDateInput').value = '';
    document.getElementById('clientAllergiesInput').value = '';
    document.getElementById('clientPreferencesInput').value = '';
    document.getElementById('clientPrivacyCrmCheck').checked = false;
    document.getElementById('clientMarketingCrmCheck').checked = false;
    historyGrid.hidden = true;
    delBtn.hidden = true;
    exportBtn.hidden = true;
    waBtn.hidden = true;
    waBtn.onclick = null;
    modal.classList.add('open');
    return;
  }

  try {
    const data = await apiFetch(`admin/clients?id=${clientId}`, { method: 'GET' });
    const c = data.client;
    STATE.currentDossierClient = c;
    if (quickTools) quickTools.hidden = false;

    document.getElementById('clientModalTitle').textContent = `Scheda Cliente • ${c.full_name}`;
    document.getElementById('clientIdInput').value = c.id;
    document.getElementById('clientFullNameInput').value = c.full_name || '';
    document.getElementById('clientPhoneCrmInput').value = c.phone || '';
    document.getElementById('clientEmailCrmInput').value = c.email || '';
    document.getElementById('clientBirthDateInput').value = c.birth_date ? String(c.birth_date).slice(0, 10) : '';
    document.getElementById('clientAllergiesInput').value = c.allergies_notes || '';
    document.getElementById('clientPreferencesInput').value = c.preferences_notes || '';
    document.getElementById('clientPrivacyCrmCheck').checked = Number(c.privacy_accepted) === 1;
    document.getElementById('clientMarketingCrmCheck').checked = Number(c.marketing_consent) === 1;

    renderClientCardsList(data.cards || []);

    const apptsHtml = (data.appointments || []).length
      ? data.appointments
          .map(
            (a) => `<div class="history-row">
              <strong>${escapeHtml(a.appointment_date)} (${escapeHtml(a.start_time)})</strong> • ${escapeHtml(a.operator_name || 'Giulia')} — ${formatPromoEuroAmount(a.total_price)} €
              <span class="status-badge badge-${escapeHtml(a.status)}" style="float:right;">${escapeHtml(STATUS_LABELS[a.status] || a.status)}</span><br />
              <span>${escapeHtml(a.services_summary)}</span>
            </div>`
          )
          .join('')
      : '<p class="muted-text">Nessun appuntamento registrato.</p>';

    const logsHtml = (data.privacy_logs || []).length
      ? data.privacy_logs
          .map(
            (l) => `<div class="history-row">
              <strong>✓ ${escapeHtml(l.consent_type)}</strong> (${escapeHtml(l.consent_version)})<br />
              <span style="color:var(--ink-muted);">Accettato il: ${escapeHtml(l.accepted_at)}</span>
            </div>`
          )
          .join('')
      : '<p class="muted-text">Nessun log consenso registrato.</p>';

    document.getElementById('clientApptsHistoryList').innerHTML = apptsHtml;
    document.getElementById('clientPrivacyLogsList').innerHTML = logsHtml;

    historyGrid.hidden = false;
    delBtn.hidden = false;
    exportBtn.hidden = false;
    waBtn.hidden = false;

    const waClean = formatWaNumber(c.phone || '');
    waBtn.href = waClean ? `https://wa.me/${waClean}` : 'https://wa.me/';
    waBtn.onclick = (e) => {
      e.preventDefault();
      if (!quickWaBox) {
        openWhatsAppTargetUrl(waBtn.href, { recipientName: c.full_name, recipientPhone: c.phone });
        return;
      }
      const tplSel = document.getElementById('clientQuickWaTemplate');
      const txtEl = document.getElementById('clientQuickWaText');
      const statusEl = document.getElementById('clientQuickWaStatus');
      if (statusEl) statusEl.textContent = '';
      if (tplSel) {
        tplSel.innerHTML = `<option value="">— Messaggio personalizzato —</option>${(STATE.messageTemplates || [])
          .map((t) => `<option value="${escapeHtml(t.code)}">${escapeHtml(t.title)}</option>`)
          .join('')}`;
        tplSel.value = '';
        tplSel.onchange = () => {
          if (!tplSel.value) return;
          if (txtEl) {
            txtEl.value = renderMessageTemplate(tplSel.value, {
              nome: c.full_name,
              data: toIsoDate(new Date()),
              ora: '10:00',
              servizi: 'Trattamento Beauty',
              trattamenti: 'Trattamento Beauty',
              operatore: 'Giulia',
              giorni_assenza: '45',
            });
          }
        };
      }
      if (txtEl && !txtEl.value.trim()) {
        txtEl.value = `Ciao ${c.full_name} ♡ `;
      }
      quickWaBox.hidden = false;
      txtEl?.focus();
    };

    exportBtn.onclick = () => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scheda-gdpr-${c.full_name.toLowerCase().replace(/\s+/g, '-')}.json`;
      a.click();
      URL.revokeObjectURL(url);
    };

    modal.classList.add('open');
  } catch (err) {
    alert(err.message);
  }
}

function exportClientsToCsv() {
  if (STATE.clients.length === 0) {
    alert('Nessuna cliente da esportare.');
    return;
  }
  const headers = ['ID', 'Nome Completo', 'Telefono', 'Email', 'Compleanno', 'Allergie', 'Note Tecniche', 'Privacy Accettata', 'Data Consenso Privacy', 'Versione Privacy', 'Visite', 'Totale Speso EUR'];
  const lines = [headers.join(';')];
  STATE.clients.forEach((c) => {
    const vals = [
      c.id,
      c.full_name,
      c.phone,
      c.email || '',
      c.birth_date ? String(c.birth_date).slice(0, 10) : '',
      (c.allergies_notes || '').replace(/[\r\n;]+/g, ' '),
      (c.preferences_notes || '').replace(/[\r\n;]+/g, ' '),
      Number(c.privacy_accepted) === 1 ? 'SI' : 'NO',
      c.privacy_accepted_at || '',
      c.privacy_version || '',
      c.appointments_count || 0,
      c.total_spent || 0,
    ];
    lines.push(vals.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';'));
  });

  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `clienti-giulia-beauty-${toIsoDate(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ==========================================================================
   EVENT BINDINGS
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
  checkAuth();

  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const alertEl = document.getElementById('loginAlert');
      alertEl.hidden = true;
      try {
        await apiFetch('auth/login', {
          method: 'POST',
          body: JSON.stringify({
            username: document.getElementById('loginUsername').value.trim(),
            password: document.getElementById('loginPassword').value,
          }),
        });
        window.location.href = 'agenda.html';
      } catch (err) {
        alertEl.hidden = false;
        alertEl.textContent = err.message;
      }
    });
  }

  const workspace = document.getElementById('adminWorkspace');
  if (!workspace) {
    return;
  }

  buildCatalogPicker();
  STATE.morphoManager = window.MorphoManager
    ? window.MorphoManager.init(apiFetch, () => toIsoDate(new Date()), escapeHtml)
    : null;

  // Logout
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    stopAgendaAutoRefresh();
    await apiFetch('auth/logout', { method: 'POST' });
    window.location.href = 'admin.html';
  });

  // Main View Tabs + Draggable / Scrollable Tab Bar
  initAdminTabsScrollControls();
  document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchAdminView(btn.dataset.view));
  });

  // Calendar Navigation & Modes
  document.getElementById('calPrevBtn').addEventListener('click', () => stepAgendaPeriod(-1));
  document.getElementById('calNextBtn').addEventListener('click', () => stepAgendaPeriod(1));
  document.getElementById('calTodayBtn').addEventListener('click', () => {
    jumpAgendaToDate(new Date());
  });

  document.getElementById('calAutoRefreshToggleBtn')?.addEventListener('click', () => {
    setAgendaAutoRefreshEnabled(!CAL_UI.autoRefreshEnabled);
  });
  document.getElementById('calManualRefreshBtn')?.addEventListener('click', () => {
    syncAgendaAutomatically({ force: true, reason: 'manual' });
  });
  updateAutoRefreshBadgeUi('idle');

  document.getElementById('calQuickJumpBtn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMiniCalendarPicker();
  });

  const rangeTitleEl = document.getElementById('calRangeTitle');
  if (rangeTitleEl) {
    rangeTitleEl.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleMiniCalendarPicker();
    });
    rangeTitleEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleMiniCalendarPicker();
      }
    });
  }

  document.getElementById('calStatusFilter').addEventListener('change', async (e) => {
    STATE.statusFilter = e.target.value;
    await loadAppointments();
    renderCalendar();
  });

  const opFilterEl = document.getElementById('calOperatorFilter');
  if (opFilterEl) {
    opFilterEl.addEventListener('change', async (e) => {
      STATE.operatorFilter = Number(e.target.value) || 0;
      await loadAppointments();
      renderCalendar();
    });
  }

  const densityEl = document.getElementById('calDensitySelect');
  if (densityEl) {
    densityEl.value = String(getCalHourPx());
    densityEl.addEventListener('change', (e) => {
      const next = Number(e.target.value);
      STATE.calHourPx = CAL_HOUR_PX_OPTIONS.includes(next) ? next : CAL_HOUR_PX_DEFAULT;
      try {
        localStorage.setItem('gb_cal_hour_px', String(STATE.calHourPx));
      } catch {}
      renderCalendar();
    });
  }

  document.querySelectorAll('.mode-pill').forEach((pill) => {
    pill.addEventListener('click', async () => {
      STATE.calMode = pill.dataset.calmode;
      syncCalModePills();
      if ((STATE.calMode === 'list' || STATE.calMode === 'month') && CAL_UI.duplicatingAppt) {
        cancelAppointmentDuplicateMode({ silent: true, rerender: false });
      }
      await loadAppointments();
      updateKpis();
      renderCalendar();
    });
  });

  document.getElementById('calDupCancelBtn')?.addEventListener('click', () => {
    cancelAppointmentDuplicateMode();
  });

  // New Appointment Quick Button, Reminders Modal & Tabs
  document.getElementById('openRemindersModalBtn').addEventListener('click', openRemindersModal);
  document.getElementById('closeRemindersModalBtn').addEventListener('click', () => {
    document.getElementById('remindersModal').classList.remove('open');
  });
  document.getElementById('apptClientSelect').addEventListener('change', (e) => {
    renderSelectedClientNotePreview(e.target.value);
  });
  document.getElementById('newApptQuickBtn').addEventListener('click', () => openAppointmentModal());
  ['apptDateInput', 'apptTimeInput', 'apptDurationInput', 'apptOperatorSelect'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', updateApptScheduleHint);
    el.addEventListener('change', updateApptScheduleHint);
  });
  document.getElementById('pickExistingClientTab').addEventListener('click', () => setClientPickerMode('existing'));
  document.getElementById('createInlineClientTab').addEventListener('click', () => setClientPickerMode('new'));
  document.getElementById('closeApptModalBtn').addEventListener('click', () => {
    document.getElementById('apptModal').classList.remove('open');
  });

  // Save Appointment Form
  document.getElementById('apptForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('apptModalAlert');
    alertEl.hidden = true;

    const id = document.getElementById('apptIdInput').value;
    const opSelect = document.getElementById('apptOperatorSelect');
    const summaryVal = document.getElementById('apptServicesSummaryInput').value.trim();
    const priceVal = Number(document.getElementById('apptPriceInput').value) || 0;
    const durVal = Number(document.getElementById('apptDurationInput').value) || 60;

    let selectedServicesPayload = [];
    if (Number(STATE.selectedApptPromoId) > 0) {
      const activePromo = (STATE.promotions || []).find((p) => Number(p.id) === Number(STATE.selectedApptPromoId));
      if (activePromo) {
        selectedServicesPayload = [
          {
            id: `promo-${activePromo.id}`,
            promo_id: activePromo.id,
            is_promotion: true,
            name: summaryVal || `Promo: ${activePromo.title}`,
            price: priceVal,
            original_price: Number(activePromo.original_price || 0),
            duration: durVal,
            included_services: activePromo.services || [],
          },
        ];
      }
    }
    if (selectedServicesPayload.length === 0) {
      const checkedBoxes = Array.from(document.querySelectorAll('#apptCatalogPicker input[type="checkbox"]:checked'));
      if (checkedBoxes.length > 0) {
        selectedServicesPayload = checkedBoxes.map((c) => ({
          id: c.value,
          name: c.dataset.name,
          price: Number(c.dataset.price || 0),
          duration: Number(c.dataset.duration || 30),
        }));
      } else if (summaryVal) {
        selectedServicesPayload = [{ id: null, name: summaryVal, price: priceVal, duration: durVal }];
      }
    }

    const payload = {
      action: id ? 'update' : 'create',
      id: id ? Number(id) : undefined,
      operator_id: opSelect && opSelect.value ? Number(opSelect.value) : undefined,
      appointment_date: document.getElementById('apptDateInput').value,
      start_time: document.getElementById('apptTimeInput').value,
      duration_minutes: durVal,
      services: selectedServicesPayload,
      services_summary: summaryVal,
      total_price: priceVal,
      status: document.getElementById('apptStatusSelect').value,
      notes: document.getElementById('apptNotesInput').value.trim(),
      payment_status: document.getElementById('apptPaymentStatusSelect')?.value || 'unpaid',
      payment_method: document.getElementById('apptPaymentMethodSelect')?.value || 'studio',
      paid_amount: Number(document.getElementById('apptPaidAmountInput')?.value || 0) || 0,
      payment_notes: document.getElementById('apptPaymentNotesInput')?.value.trim() || '',
    };

    if (!id) {
      payload.send_whatsapp = Boolean(document.getElementById('apptSendWaConfirmCheck')?.checked);
      if (STATE.clientPickerMode === 'existing') {
        payload.client_id = Number(document.getElementById('apptClientSelect').value);
      } else {
        payload.client_name = document.getElementById('apptNewClientName').value.trim();
        payload.client_phone = document.getElementById('apptNewClientPhone').value.trim();
        payload.client_email = document.getElementById('apptNewClientEmail').value.trim();
        payload.client_birth_date = document.getElementById('apptNewClientBirthDate').value;
        payload.client_notes = document.getElementById('apptNewClientPrefNotes').value.trim();
        payload.privacy_accepted = document.getElementById('apptNewClientPrivacy').checked;
      }
    }

    const shouldOpenWaOnSave = Boolean(payload.send_whatsapp && payload.status === 'confirmed');
    const preWaWin = shouldOpenWaOnSave ? preopenWhatsAppWindow() : null;

    try {
      const res = await apiFetch('admin/appointments', { method: 'POST', body: JSON.stringify(payload) });
      document.getElementById('apptModal').classList.remove('open');
      await refreshAllData();
      if (res?.whatsapp_dispatch?.wa_url) {
        const opened = openWhatsAppTargetUrl(res.whatsapp_dispatch.wa_url, {
          preOpenedWindow: preWaWin,
          recipientName: payload.client_name || document.getElementById('apptExistingClientName')?.textContent || '',
          recipientPhone: payload.client_phone || '',
        });
        showAgendaToast(
          opened
            ? 'Appuntamento salvato e aperto su WhatsApp ✓'
            : 'Appuntamento salvato ✓ Tocca "Apri WhatsApp Ora"'
        );
      } else {
        closePreopenedWhatsAppWindow(preWaWin);
        if (res?.whatsapp_dispatch?.error) {
          showAgendaToast(`Appuntamento salvato (${res.whatsapp_dispatch.error})`, 'error');
        }
      }
    } catch (err) {
      closePreopenedWhatsAppWindow(preWaWin);
      alertEl.hidden = false;
      alertEl.textContent = err.message;
    }
  });

  // Delete Appointment
  document.getElementById('deleteApptBtn').addEventListener('click', async () => {
    const id = Number(document.getElementById('apptIdInput').value);
    if (!id || !confirm('Eliminare definitivamente questo appuntamento dall\'agenda?')) return;
    try {
      await performDeleteAppointment(id);
    } catch (err) {
      showAgendaToast(err.message || 'Errore durante eliminazione', 'error');
    }
  });

  // Client Search & CRM Modals
  let searchTimer = null;
  document.getElementById('clientSearchInput').addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(async () => {
      await loadClients(e.target.value.trim());
      renderClientsTable();
    }, 220);
  });

  document.getElementById('newClientBtn').addEventListener('click', () => openClientModal(null));
  document.getElementById('closeClientModalBtn').addEventListener('click', () => {
    document.getElementById('clientModal').classList.remove('open');
  });

  document.getElementById('clientForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('clientModalAlert');
    alertEl.hidden = true;
    const id = document.getElementById('clientIdInput').value;

    const payload = {
      action: 'save',
      id: id ? Number(id) : 0,
      full_name: document.getElementById('clientFullNameInput').value.trim(),
      phone: document.getElementById('clientPhoneCrmInput').value.trim(),
      email: document.getElementById('clientEmailCrmInput').value.trim(),
      birth_date: document.getElementById('clientBirthDateInput').value,
      allergies_notes: document.getElementById('clientAllergiesInput').value.trim(),
      preferences_notes: document.getElementById('clientPreferencesInput').value.trim(),
      privacy_accepted: document.getElementById('clientPrivacyCrmCheck').checked,
      marketing_consent: document.getElementById('clientMarketingCrmCheck').checked,
    };

    try {
      await apiFetch('admin/clients', { method: 'POST', body: JSON.stringify(payload) });
      document.getElementById('clientModal').classList.remove('open');
      await refreshAllData();
    } catch (err) {
      alertEl.hidden = false;
      alertEl.textContent = err.message;
    }
  });

  document.getElementById('deleteClientGdprBtn').addEventListener('click', async () => {
    const id = Number(document.getElementById('clientIdInput').value);
    if (!id || !confirm('Attenzione: verranno eliminati definitivamente tutti i dati anagrafici, gli appuntamenti e i log della cliente (Diritto all\'Oblio GDPR). Procedere?')) return;
    await apiFetch('admin/clients', {
      method: 'POST',
      body: JSON.stringify({ action: 'delete', id }),
    });
    document.getElementById('clientModal').classList.remove('open');
    await refreshAllData();
  });

  document.getElementById('exportClientsCsvBtn').addEventListener('click', exportClientsToCsv);
  document.getElementById('exportCsvSettingsBtn').addEventListener('click', exportClientsToCsv);

  // Change Password
  document.getElementById('changePasswordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('passwordChangeMsg');
    msgEl.hidden = true;
    try {
      const res = await apiFetch('auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: document.getElementById('currentPasswordInput').value,
          new_password: document.getElementById('newPasswordInput').value,
        }),
      });
      msgEl.className = 'admin-alert admin-alert-ok';
      msgEl.textContent = res.message || 'Password aggiornata.';
      msgEl.hidden = false;
      e.target.reset();
    } catch (err) {
      msgEl.className = 'admin-alert admin-alert-error';
      msgEl.textContent = err.message;
      msgEl.hidden = false;
    }
  });

  // AI Insights & Studio Reports Controls
  const inactiveFilterEl = document.getElementById('inactiveDaysFilter');
  if (inactiveFilterEl) {
    inactiveFilterEl.addEventListener('change', async (e) => {
      STATE.inactiveDaysFilter = Number(e.target.value) || 30;
      await loadInsights();
      renderInsightsView();
    });
  }

  document.querySelectorAll('.ai-prompt-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      sendAiQuestion(chip.dataset.question);
    });
  });

  const aiForm = document.getElementById('aiChatForm');
  if (aiForm) {
    aiForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('aiQuestionInput');
      const q = input.value.trim();
      if (!q) return;
      input.value = '';
      sendAiQuestion(q);
    });
  }

  const printReportBtn = document.getElementById('printStudioReportBtn');
  if (printReportBtn) {
    printReportBtn.addEventListener('click', printStudioReport);
  }

  const jsonReportBtn = document.getElementById('downloadReportJsonBtn');
  if (jsonReportBtn) {
    jsonReportBtn.addEventListener('click', downloadReportJson);
  }

  // Client Dossier: Morpho, Privacy Link+OTP, Client Cards
  const openMorphoBtn = document.getElementById('openMorphoModalBtn');
  if (openMorphoBtn) {
    openMorphoBtn.addEventListener('click', async () => {
      const clientId = Number(document.getElementById('clientIdInput').value);
      const client = STATE.clients.find((c) => Number(c.id) === clientId);
      if (client && STATE.morphoManager) {
        await STATE.morphoManager.openForClient(client);
      }
    });
  }

  const sendPrivacyOtpBtn = document.getElementById('sendPrivacyOtpBtn');
  if (sendPrivacyOtpBtn) {
    sendPrivacyOtpBtn.addEventListener('click', async () => {
      const clientId = Number(document.getElementById('clientIdInput').value);
      const box = document.getElementById('privacyOtpResultBox');
      if (!clientId || !box) return;
      const preWaWin = preopenWhatsAppWindow();
      sendPrivacyOtpBtn.disabled = true;
      try {
        const res = await apiFetch(`admin/clients/${clientId}/privacy-request`, {
          method: 'POST',
          body: JSON.stringify({ send_whatsapp: true }),
        });
        const req = res.request;
        const dispatch = res.whatsapp_dispatch;
        const signUrl = `${window.location.origin}/privacy-sign.html?token=${encodeURIComponent(req.token)}`;
        const vars = {
          nome: req.client.full_name,
          link: signUrl,
          otp: req.otp_code,
        };
        const msg = dispatch?.message_text || renderMessageTemplate('privacy_sign', vars);
        const waNum = formatWaNumber(req.client?.phone || '');
        const directWaUrl =
          dispatch?.wa_url ||
          dispatch?.fallback_url ||
          (waNum ? `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}` : `https://wa.me/?text=${encodeURIComponent(msg)}`);
        const hasValidPhone = Boolean(req.client?.phone && waNum.length >= 8 && dispatch?.sent);

        box.hidden = false;
        box.className = 'admin-alert admin-alert-ok';

        let openedPopup = false;
        if (hasValidPhone && directWaUrl) {
          openedPopup = openWhatsAppTargetUrl(directWaUrl, {
            preOpenedWindow: preWaWin,
            recipientName: req.client?.full_name || '',
            recipientPhone: req.client?.phone || '',
          });
          await loadMessagesData();
          if (STATE.activeView === 'messages') renderMessagesView();
        } else {
          closePreopenedWhatsAppWindow(preWaWin);
        }

        const waBadgeHtml = hasValidPhone
          ? openedPopup
            ? '<div style="margin-top:6px;color:#155733;font-size:0.8rem;"><strong>✓ Aperto su WhatsApp e registrato nello storico messaggi!</strong> (Se il browser ha bloccato il popup, usa il pulsante qui sotto)</div>'
            : '<div style="margin-top:6px;color:#155733;font-size:0.8rem;"><strong>✓ Messaggio preparato e registrato nello storico!</strong> Tocca <strong>Apri / Reinvia su WhatsApp</strong> qui sotto per aprire WhatsApp su iPhone/iPad.</div>'
          : `<div style="margin-top:6px;color:#9a5b13;font-size:0.78rem;">⚠ ${escapeHtml(dispatch?.error || 'Numero telefono non valido: puoi copiare link + OTP o aprire il selettore WhatsApp.')}</div>`;

        box.innerHTML = `
          <div><strong>Link firma generato</strong> • Codice OTP: <strong style="font-size:1.05rem;letter-spacing:2px;">${escapeHtml(req.otp_code)}</strong></div>
          <div style="margin-top:6px;word-break:break-all;font-size:0.78rem;"><a href="${escapeHtml(signUrl)}" target="_blank" rel="noopener">${escapeHtml(signUrl)}</a></div>
          ${waBadgeHtml}
          <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;">
            <a href="${escapeHtml(directWaUrl)}" target="_blank" rel="noopener" id="sendPrivacyWaManualBtn" class="btn-outline-sm" style="background:#fff;text-decoration:none;">📲 Apri / Reinvia su WhatsApp</a>
            <button type="button" id="copyPrivacyOtpMsgBtn" class="btn-outline-sm" style="background:#fff;">📋 Copia Messaggio + OTP</button>
          </div>
        `;

        document.getElementById('copyPrivacyOtpMsgBtn')?.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(msg);
            showAgendaToast('Messaggio Privacy + OTP copiato ✓');
          } catch {
            showAgendaToast('Copia manuale dagli appunti');
          }
        });
      } catch (err) {
        closePreopenedWhatsAppWindow(preWaWin);
        box.hidden = false;
        box.className = 'admin-alert admin-alert-error';
        box.textContent = `Errore generazione link privacy: ${err.message}`;
      } finally {
        sendPrivacyOtpBtn.disabled = false;
      }
    });
  }

  document.getElementById('closeClientQuickWaBtn')?.addEventListener('click', () => {
    const qBox = document.getElementById('clientQuickWaBox');
    if (qBox) qBox.hidden = true;
  });

  document.getElementById('sendClientQuickWaBtn')?.addEventListener('click', async () => {
    const c = STATE.currentDossierClient;
    const textEl = document.getElementById('clientQuickWaText');
    const tplEl = document.getElementById('clientQuickWaTemplate');
    const statusEl = document.getElementById('clientQuickWaStatus');
    const btn = document.getElementById('sendClientQuickWaBtn');
    const msg = (textEl?.value || '').trim();
    if (!c || !msg) return;
    if (btn) btn.disabled = true;
    try {
      const res = await sendWhatsAppViaBusinessOrFallback({
        clientId: c.id,
        recipientPhone: c.phone,
        recipientName: c.full_name,
        templateCode: tplEl?.value || null,
        messageText: msg,
        triggerSource: 'manual',
      });
      if (statusEl) {
        statusEl.textContent = res.wa_url || res.fallback_url
          ? '✓ Aperto su WhatsApp e salvato nello storico'
          : res.error || 'Errore invio';
      }
    } catch (err) {
      if (statusEl) statusEl.textContent = err.message;
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  const newCardForm = document.getElementById('newClientCardForm');
  if (newCardForm) {
    newCardForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const clientId = Number(document.getElementById('clientIdInput').value);
      if (!clientId) return;
      await apiFetch(`admin/clients/${clientId}/cards`, {
        method: 'POST',
        body: JSON.stringify({
          title: document.getElementById('cardTitleInput').value.trim(),
          card_type: document.getElementById('cardTypeSelect').value,
          total_sessions: Number(document.getElementById('cardSessionsInput').value) || 0,
          remaining_credit: Number(document.getElementById('cardCreditInput').value) || 0,
        }),
      });
      newCardForm.reset();
      await loadClients();
      renderClientsTable();
      const updated = STATE.clients.find((c) => Number(c.id) === clientId);
      if (updated) renderClientCardsList(updated);
    });
  }

  // Inventory Controls & Modals
  const invSearch = document.getElementById('invSearchInput');
  if (invSearch) invSearch.addEventListener('input', () => renderInventoryView());
  const newSupBtn = document.getElementById('newSupplierBtn');
  if (newSupBtn) newSupBtn.addEventListener('click', () => openSupplierModal(null));
  const newProdBtn = document.getElementById('newProductBtn');
  if (newProdBtn) newProdBtn.addEventListener('click', () => openProductModal(null));

  const closeProdBtn = document.getElementById('closeProductModalBtn');
  if (closeProdBtn) closeProdBtn.addEventListener('click', () => document.getElementById('productModal').classList.remove('open'));
  const closeSupBtn = document.getElementById('closeSupplierModalBtn');
  if (closeSupBtn) closeSupBtn.addEventListener('click', () => document.getElementById('supplierModal').classList.remove('open'));
  const closeMovBtn = document.getElementById('closeMovementModalBtn');
  if (closeMovBtn) closeMovBtn.addEventListener('click', () => document.getElementById('movementModal').classList.remove('open'));

  const prodForm = document.getElementById('productForm');
  if (prodForm) {
    prodForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await apiFetch('admin/inventory/products', {
        method: 'POST',
        body: JSON.stringify({
          action: 'save',
          id: Number(document.getElementById('prodIdInput').value) || 0,
          name: document.getElementById('prodNameInput').value.trim(),
          sku: document.getElementById('prodSkuInput').value.trim(),
          category: document.getElementById('prodCategorySelect').value,
          supplier_id: Number(document.getElementById('prodSupplierSelect').value) || null,
          unit: document.getElementById('prodUnitInput').value.trim() || 'pz',
          cost_price: Number(document.getElementById('prodCostInput').value) || 0,
          sell_price: Number(document.getElementById('prodSellInput').value) || 0,
          stock_qty: Number(document.getElementById('prodStockInput').value) || 0,
          min_stock_qty: Number(document.getElementById('prodMinStockInput').value) || 2,
        }),
      });
      document.getElementById('productModal').classList.remove('open');
      await refreshAllData();
      renderInventoryView();
    });
  }

  const delProdBtn = document.getElementById('deleteProductBtn');
  if (delProdBtn) {
    delProdBtn.addEventListener('click', async () => {
      const id = Number(document.getElementById('prodIdInput').value);
      if (!id || !confirm('Eliminare questo prodotto dal magazzino?')) return;
      await apiFetch('admin/inventory/products', { method: 'POST', body: JSON.stringify({ action: 'delete', id }) });
      document.getElementById('productModal').classList.remove('open');
      await refreshAllData();
      renderInventoryView();
    });
  }

  const supForm = document.getElementById('supplierForm');
  if (supForm) {
    supForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await apiFetch('admin/inventory/suppliers', {
        method: 'POST',
        body: JSON.stringify({
          action: 'save',
          id: Number(document.getElementById('supIdInput').value) || 0,
          name: document.getElementById('supNameInput').value.trim(),
          contact_name: document.getElementById('supContactInput').value.trim(),
          phone: document.getElementById('supPhoneInput').value.trim(),
          email: document.getElementById('supEmailInput').value.trim(),
          notes: document.getElementById('supNotesInput').value.trim(),
        }),
      });
      document.getElementById('supplierModal').classList.remove('open');
      await loadInventoryData();
      renderInventoryView();
    });
  }

  const delSupBtn = document.getElementById('deleteSupplierBtn');
  if (delSupBtn) {
    delSupBtn.addEventListener('click', async () => {
      const id = Number(document.getElementById('supIdInput').value);
      if (!id || !confirm('Eliminare questo fornitore?')) return;
      await apiFetch('admin/inventory/suppliers', { method: 'POST', body: JSON.stringify({ action: 'delete', id }) });
      document.getElementById('supplierModal').classList.remove('open');
      await loadInventoryData();
      renderInventoryView();
    });
  }

  const movForm = document.getElementById('movementForm');
  if (movForm) {
    movForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await apiFetch('admin/inventory/movements', {
        method: 'POST',
        body: JSON.stringify({
          product_id: Number(document.getElementById('movProductIdInput').value),
          movement_type: document.getElementById('movTypeSelect').value,
          quantity: Number(document.getElementById('movQtyInput').value) || 1,
          unit_price: Number(document.getElementById('movUnitPriceInput').value) || 0,
          client_id: Number(document.getElementById('movClientSelect').value) || null,
          notes: document.getElementById('movNotesInput').value.trim(),
        }),
      });
      document.getElementById('movementModal').classList.remove('open');
      await refreshAllData();
      renderInventoryView();
    });
  }

  // Message Center
  const msgClientSel = document.getElementById('msgClientSelect');
  const msgTplSel = document.getElementById('msgTemplateSelect');
  if (msgClientSel) msgClientSel.addEventListener('change', syncQuickMessagePreview);
  if (msgTplSel) msgTplSel.addEventListener('change', syncQuickMessagePreview);

  const quickMsgForm = document.getElementById('quickMessageForm');
  if (quickMsgForm) {
    quickMsgForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const clientId = Number(document.getElementById('msgClientSelect').value);
      const client = STATE.clients.find((c) => Number(c.id) === clientId);
      const text = document.getElementById('msgPreviewText').value.trim();
      const tplCode = document.getElementById('msgTemplateSelect').value;
      const alertBox = document.getElementById('quickMessageAlert');
      const submitBtn = document.getElementById('quickMsgSubmitBtn');
      if (!client || !text) return;

      if (alertBox) alertBox.hidden = true;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const res = await sendWhatsAppViaBusinessOrFallback({
          clientId: client.id,
          recipientPhone: client.phone,
          recipientName: client.full_name,
          templateCode: tplCode,
          vars: {
            nome: client.full_name,
            data: toIsoDate(new Date()),
            ora: '10:00',
            servizi: 'Trattamento Beauty',
            trattamenti: 'Trattamento Beauty',
            operatore: 'Giulia',
            giorni_assenza: '45',
            link: `${window.location.origin}/privacy-sign.html`,
            otp: '123456',
          },
          messageText: text,
          triggerSource: 'manual',
          silentToast: true,
        });
        if (alertBox) {
          alertBox.hidden = false;
          alertBox.className = `admin-alert ${res.wa_url || res.fallback_url ? 'admin-alert-ok' : 'admin-alert-error'}`;
          alertBox.textContent =
            res.wa_url || res.fallback_url
              ? `✓ Messaggio registrato nello storico e aperto su WhatsApp per ${client.full_name}.`
              : res.error || 'Errore durante la preparazione del messaggio.';
        }
        renderMessagesView();
      } catch (err) {
        if (alertBox) {
          alertBox.hidden = false;
          alertBox.className = 'admin-alert admin-alert-error';
          alertBox.textContent = err.message;
        }
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  // Operators, Absences & Admin Users
  const newOpBtn = document.getElementById('newOperatorBtn');
  if (newOpBtn) newOpBtn.addEventListener('click', () => openOperatorModal(null));
  const closeOpBtn = document.getElementById('closeOperatorModalBtn');
  if (closeOpBtn) closeOpBtn.addEventListener('click', () => document.getElementById('operatorModal').classList.remove('open'));

  const opForm = document.getElementById('operatorForm');
  if (opForm) {
    opForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = opForm.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      try {
        const schedule = {};
        opForm.querySelectorAll('.op-sched-row[data-day]').forEach((row) => {
          const day = row.dataset.day;
          const enabledEl = row.querySelector('.op-sched-enabled');
          if (!day || !enabledEl) return;
          const defCfg = STUDIO_WEEKLY_HOURS[Number(day)] || { start: '09:00', end: '18:00' };
          schedule[day] = {
            enabled: Boolean(enabledEl.checked),
            start: normalizeScheduleTimeInput(row.querySelector('.op-sched-start')?.value, defCfg.start),
            end: normalizeScheduleTimeInput(row.querySelector('.op-sched-end')?.value, defCfg.end),
            break_start: normalizeScheduleTimeInput(row.querySelector('.op-sched-bstart')?.value, ''),
            break_end: normalizeScheduleTimeInput(row.querySelector('.op-sched-bend')?.value, ''),
          };
        });
        await apiFetch('admin/operators', {
          method: 'POST',
          body: JSON.stringify({
            action: 'save',
            id: Number(document.getElementById('opIdInput').value) || 0,
            name: document.getElementById('opNameInput').value.trim(),
            role: document.getElementById('opRoleInput').value.trim(),
            color: document.getElementById('opColorInput').value,
            active: document.getElementById('opActiveCheck').checked,
            weekly_schedule: schedule,
          }),
        });
        document.getElementById('operatorModal').classList.remove('open');
        await refreshAllData();
        renderSettingsView();
        showAgendaToast('Orari di lavoro operatore salvati');
      } catch (err) {
        showAgendaToast(err.message || 'Errore nel salvataggio degli orari di lavoro', 'error');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  const delOpBtn = document.getElementById('deleteOperatorBtn');
  if (delOpBtn) {
    delOpBtn.addEventListener('click', async () => {
      const id = Number(document.getElementById('opIdInput').value);
      if (!id || !confirm('Eliminare questo operatore dallo studio?')) return;
      await apiFetch('admin/operators', { method: 'POST', body: JSON.stringify({ action: 'delete', id }) });
      document.getElementById('operatorModal').classList.remove('open');
      await refreshAllData();
      renderSettingsView();
    });
  }

  const absForm = document.getElementById('absenceForm');
  if (absForm) {
    absForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await apiFetch('admin/absences', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create',
          operator_id: Number(document.getElementById('absOperatorSelect').value),
          type: document.getElementById('absTypeSelect').value,
          start_date: document.getElementById('absStartDateInput').value,
          end_date: document.getElementById('absEndDateInput').value || document.getElementById('absStartDateInput').value,
          start_time: document.getElementById('absStartTimeInput').value.trim(),
          end_time: document.getElementById('absEndTimeInput').value.trim(),
          notes: document.getElementById('absNotesInput').value.trim(),
        }),
      });
      absForm.reset();
      await refreshAllData();
      renderSettingsView();
    });
  }

  const newUserForm = document.getElementById('newAdminUserForm');
  if (newUserForm) {
    newUserForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      await apiFetch('admin/users', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create',
          username: document.getElementById('newAdminUsername').value.trim(),
          display_name: document.getElementById('newAdminDisplayName').value.trim(),
          password: document.getElementById('newAdminPassword').value,
          role: document.getElementById('newAdminRole').value,
        }),
      });
      newUserForm.reset();
      await loadAdminUsers();
      renderSettingsView();
    });
  }

  initPaymentSettingsControls();
  initGiftCardGeneratorControls();
  initPromotionsControls();
  initCatalogControls();
  initFloatingAiWidget();
});

/* ==========================================================================
   AI INSIGHTS, INACTIVE CLIENTS & REPORTS RENDERER
   ========================================================================== */
function formatAiTextToSafeHtml(rawText) {
  let safe = escapeHtml(String(rawText || '').trim());
  safe = safe.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/\*(.+?)\*/g, '<em>$1</em>');
  return safe;
}

function updateAiStatusLabels(engineUsed = '') {
  const isExternal = STATE.geminiEnabled || (engineUsed && engineUsed !== 'local-analytics-ai');
  const badgeText =
    STATE.aiProvider === 'openai_compatible' || String(engineUsed).startsWith('ai (')
      ? 'Giul✦IA (Connessa) • Dati Reali'
      : isExternal
      ? 'Giul✦IA Attiva + Dati Reali'
      : 'Giul✦IA Locale • Dati Studio';
  const widgetText =
    STATE.aiProvider === 'openai_compatible' || String(engineUsed).startsWith('ai (')
      ? 'Online AI • Dati reali Studio'
      : isExternal
      ? 'AI Connessa • Dati reali Studio'
      : 'Analisi Locale • Dati reali Studio';

  const badgeEl = document.getElementById('aiEngineBadge');
  if (badgeEl) badgeEl.textContent = badgeText;
  const subEl = document.getElementById('aiWidgetStatusLabel');
  if (subEl) subEl.textContent = widgetText;
}

function buildWinBackWhatsAppUrl(client) {
  const waNum = formatWaNumber(client.phone);
  const msg = renderMessageTemplate('winback_inactive', {
    nome: client.full_name,
    giorni_assenza: client.days_since,
  });
  return `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`;
}

function renderInsightsView() {
  const ins = STATE.insights;
  const kpiGrid = document.getElementById('aiKpiHighlights');
  const recBox = document.getElementById('aiRecommendationsBox');
  const inactiveBox = document.getElementById('inactiveClientsContainer');
  const svcBox = document.getElementById('topServicesReportList');
  const vipBox = document.getElementById('vipClientsReportList');

  if (!ins || !kpiGrid) return;
  updateAiStatusLabels();

  const s = ins.summary;
  const deltaText =
    s.revenue_delta_pct === null
      ? `Mese prec.: ${s.prev_month_revenue.toFixed(0)} €`
      : `${s.revenue_delta_pct >= 0 ? '+' : ''}${s.revenue_delta_pct}% vs mese scorso`;

  kpiGrid.innerHTML = `
    <div class="kpi-card">
      <span class="kpi-label">Fatturato Mese (${escapeHtml(ins.current_month)})</span>
      <strong class="kpi-value">${s.month_revenue.toFixed(0)} €</strong>
      <span style="font-size:0.74rem;color:var(--ink-muted);margin-top:4px;display:block;">${escapeHtml(deltaText)}</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">Ricavo Netto Reale (dopo Tasse &amp; Fisse)</span>
      <strong class="kpi-value">${Number(s.month_net_real ?? s.month_net_after_fixed ?? 0) >= 0 ? '+' : ''}${Number(s.month_net_real ?? s.month_net_after_fixed ?? 0).toFixed(0)} €</strong>
      <span style="font-size:0.74rem;color:var(--ink-muted);margin-top:4px;display:block;">Tasse ${Number(s.tax_rate_pct ?? 15)}% su ${Number(s.profitability_coeff_pct ?? 67)}%: -${Number(s.month_estimated_taxes || 0).toFixed(0)} € • Fisse: -${Number(s.monthly_fixed_costs || 400).toFixed(0)} €</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">Ticket Medio Studio</span>
      <strong class="kpi-value">${s.avg_ticket.toFixed(0)} €</strong>
      <span style="font-size:0.74rem;color:var(--ink-muted);margin-top:4px;display:block;">Su ${s.total_active_appointments} app. • ${s.active_promotions_count || 0} promo (${s.month_promo_bookings_count || 0} nel mese)</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">Assenti 30+ / 60+ Giorni</span>
      <strong class="kpi-value">${s.inactive_30_plus} / ${s.inactive_60_plus}</strong>
      <span style="font-size:0.74rem;color:var(--ink-muted);margin-top:4px;display:block;">90+ gg: ${s.inactive_90_plus} • Mai tornate: ${s.never_visited_count}</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">Conformità Privacy GDPR</span>
      <strong class="kpi-value">${s.privacy_accepted_clients}/${s.total_clients}</strong>
      <span style="font-size:0.74rem;color:var(--ink-muted);margin-top:4px;display:block;">Clienti con consenso salvato</span>
    </div>
  `;

  recBox.innerHTML = `
    <h3 style="margin-bottom:10px;">Analisi &amp; Consigli AI di Oggi</h3>
    ${(ins.recommendations || [])
      .map((r) => `<div class="rec-item"><strong>${escapeHtml(r.icon)}</strong> ${escapeHtml(r.text)}</div>`)
      .join('')}
  `;

  const inactiveList = ins.inactive_clients || [];
  if (inactiveList.length === 0) {
    inactiveBox.innerHTML = `<div style="padding:26px;text-align:center;color:var(--ink-soft);">Nessuna cliente assente da oltre ${ins.inactive_threshold_days} giorni. Ottimo lavoro!</div>`;
  } else {
    inactiveBox.innerHTML = `
      <table class="admin-table">
        <thead>
          <tr>
            <th>Cliente</th>
            <th>Ultima Visita</th>
            <th>Giorni di Assenza</th>
            <th>Ultimo Trattamento</th>
            <th>Spesa Totale</th>
            <th>Richiamo</th>
          </tr>
        </thead>
        <tbody>
          ${inactiveList
            .map(
              (c) => `<tr>
                <td><strong>${escapeHtml(c.full_name)}</strong><br /><span style="font-size:0.74rem;color:var(--ink-muted);">${escapeHtml(c.phone)}</span></td>
                <td>${escapeHtml(c.last_visit)}</td>
                <td><span class="status-badge badge-birthday">${c.days_since} giorni fa</span></td>
                <td>${escapeHtml(c.last_services || '—')}</td>
                <td><strong>${Number(c.total_spent || 0).toFixed(0)} €</strong> (${c.visits_count} visite)</td>
                <td><button type="button" class="btn-outline-sm js-winback-wa-btn" data-client-id="${c.id}" data-days="${c.days_since}">💬 Richiama WhatsApp</button></td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;

    inactiveBox.querySelectorAll('.js-winback-wa-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cid = Number(btn.dataset.clientId);
        const target = inactiveList.find((x) => Number(x.id) === cid);
        if (!target) return;
        btn.disabled = true;
        try {
          await sendWhatsAppViaBusinessOrFallback({
            clientId: target.id,
            recipientPhone: target.phone,
            recipientName: target.full_name,
            templateCode: 'winback_inactive',
            vars: {
              nome: target.full_name,
              giorni_assenza: target.days_since,
            },
            triggerSource: 'manual',
          });
        } catch (err) {
          showAgendaToast(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  const winbackBatchBtn = document.getElementById('runWinbackBatchBtn');
  if (winbackBatchBtn) {
    winbackBatchBtn.hidden = inactiveList.length === 0;
    winbackBatchBtn.onclick = async () => {
      const target = inactiveList[0];
      if (!target) return;
      winbackBatchBtn.disabled = true;
      try {
        await sendWhatsAppSemiautomatic({
          clientId: target.id,
          recipientPhone: target.phone,
          recipientName: target.full_name,
          templateCode: 'winback_inactive',
          vars: {
            nome: target.full_name,
            giorni_assenza: target.days_since,
          },
          triggerSource: 'manual',
        });
      } catch (err) {
        showAgendaToast(err.message, 'error');
      } finally {
        winbackBatchBtn.disabled = false;
      }
    };
  }

  const topServices = ins.top_services || [];
  if (topServices.length === 0) {
    svcBox.innerHTML = '<p class="muted-text">Nessun trattamento registrato negli appuntamenti.</p>';
  } else {
    const maxCount = Math.max(1, topServices[0].count);
    svcBox.innerHTML = topServices
      .map((t) => {
        const pct = Math.round((t.count / maxCount) * 100);
        return `
          <div class="report-bar-row">
            <div class="report-bar-label">
              <span><strong>${escapeHtml(t.name)}</strong></span>
              <span>${t.count}× • ${Number(t.revenue).toFixed(0)} €</span>
            </div>
            <div class="report-bar-track"><div class="report-bar-fill" style="width:${pct}%;"></div></div>
          </div>
        `;
      })
      .join('');
  }

  const vipClients = ins.vip_clients || [];
  if (vipClients.length === 0) {
    vipBox.innerHTML = '<p class="muted-text">Nessuna cliente con visite attive ancora registrate.</p>';
  } else {
    const maxSpent = Math.max(1, vipClients[0].total_spent);
    vipBox.innerHTML = vipClients
      .map((c) => {
        const pct = Math.round((c.total_spent / maxSpent) * 100);
        return `
          <div class="report-bar-row">
            <div class="report-bar-label">
              <span><strong>${escapeHtml(c.full_name)}</strong></span>
              <span>${c.visits_count} visite • ${Number(c.total_spent).toFixed(0)} € LTV</span>
            </div>
            <div class="report-bar-track"><div class="report-bar-fill" style="width:${pct}%;"></div></div>
          </div>
        `;
      })
      .join('');
  }

  const opBox = document.getElementById('operatorStatsReportList');
  if (opBox) {
    const ops = ins.operator_stats || [];
    if (ops.length === 0) {
      opBox.innerHTML = '<p class="muted-text">Nessun dato operatore disponibile.</p>';
    } else {
      const maxOpRev = Math.max(1, ...ops.map((o) => Number(o.revenue || 0)));
      opBox.innerHTML = ops
        .map((o) => {
          const pct = Math.round((Number(o.revenue || 0) / maxOpRev) * 100);
          return `
            <div class="report-bar-row">
              <div class="report-bar-label">
                <span><span class="op-dot" style="background:${escapeHtml(o.color || '#b85675')}"></span><strong>${escapeHtml(o.operator_name)}</strong> (${o.appointments_count} app.)</span>
                <span>${Number(o.revenue || 0).toFixed(0)} € • media ${Number(o.avg_ticket || 0).toFixed(0)} €</span>
              </div>
              <div class="report-bar-track"><div class="report-bar-fill" style="width:${pct}%;background:${escapeHtml(o.color || 'var(--rose-gold)')};"></div></div>
            </div>
          `;
        })
        .join('');
    }
  }

  const invBox = document.getElementById('inventoryReorderReportList');
  if (invBox) {
    const forecasts = ins.reorder_forecasts || [];
    const crossSell = ins.cross_sell || [];
    let html = '';
    if (forecasts.length === 0) {
      html += '<p class="muted-text">Scorte magazzino regolari: nessun prodotto sotto soglia.</p>';
    } else {
      html += forecasts
        .map(
          (f) => `<div class="rec-item" style="margin-bottom:8px;">
            <strong>${f.needs_reorder ? '⚠️ Riordino consigliato' : '📦 Monitoraggio'}: ${escapeHtml(f.name)}</strong><br />
            <span class="muted-text">Scorta: ${f.stock_qty} (min ${f.min_stock_qty}) • Consumo 60gg: ${f.used_last_60d} • Autonomia: ${f.days_left === null ? 'n.d.' : `${f.days_left} gg`}${f.supplier_name ? ` • Fornitore: ${escapeHtml(f.supplier_name)}` : ''}</span>
          </div>`
        )
        .join('');
    }
    if (crossSell.length > 0) {
      html += `<div style="margin-top:12px;"><strong>Vendite incrociate più frequenti (Servizio + Prodotto):</strong></div>`;
      html += crossSell
        .map((c) => `<div style="font-size:0.84rem;padding:4px 0;">• ${escapeHtml(c.pair)} <strong>(${c.count}×)</strong></div>`)
        .join('');
    }
    invBox.innerHTML = html;
  }
}

let __sendingAiQuestion = false;

function getAiMessageContainers() {
  return [
    document.getElementById('aiChatMessages'),
    document.getElementById('aiWidgetMessages'),
  ].filter(Boolean);
}

function appendAiChatBubblePair(role, { html = '', isLoading = false } = {}) {
  const created = [];
  for (const box of getAiMessageContainers()) {
    const bubble = document.createElement('div');
    bubble.className = `ai-msg ${role === 'user' ? 'ai-msg-user' : 'ai-msg-bot'}`;
    if (isLoading) {
      bubble.innerHTML =
        '<span class="ai-typing-dots" aria-label="Elaborazione"><span></span><span></span><span></span></span>';
    } else {
      bubble.innerHTML = html;
    }
    box.appendChild(bubble);
    box.scrollTop = box.scrollHeight;
    created.push({ box, bubble });
  }
  return created;
}

let __activeVoiceDictation = null;

function stopActiveVoiceDictation() {
  if (__activeVoiceDictation && typeof __activeVoiceDictation.stop === 'function') {
    __activeVoiceDictation.stop();
  }
}

function bindVoiceDictationButton({ btnId, inputId }) {
  const btnEl = document.getElementById(btnId);
  const inputEl = document.getElementById(inputId);
  if (!btnEl || !inputEl || btnEl.dataset.micBound === '1') return;
  btnEl.dataset.micBound = '1';

  const getCtor = () => window.SpeechRecognition || window.webkitSpeechRecognition || null;
  if (!getCtor()) {
    btnEl.classList.add('is-unsupported');
  }

  let recognition = null;
  let prevPlaceholder = inputEl.placeholder || '';
  let basePrefix = '';

  const cleanup = () => {
    btnEl.classList.remove('is-listening');
    btnEl.setAttribute('aria-pressed', 'false');
    btnEl.title = 'Dettatura vocale (Italiano)';
    btnEl.setAttribute('aria-label', 'Avvia dettatura vocale');
    inputEl.classList.remove('is-dictating');
    inputEl.placeholder = prevPlaceholder;
    if (__activeVoiceDictation && __activeVoiceDictation.btnEl === btnEl) {
      __activeVoiceDictation = null;
    }
    recognition = null;
  };

  const stopThis = () => {
    const rec = recognition;
    recognition = null;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // ignore if already stopped
      }
    }
    cleanup();
  };

  btnEl.addEventListener('click', () => {
    const Ctor = getCtor();
    if (!Ctor) {
      btnEl.classList.add('is-unsupported');
      showAgendaToast('Dettatura vocale non supportata su questo browser: usa Chrome, Edge o Safari.', 'error');
      return;
    }

    if (recognition && btnEl.classList.contains('is-listening')) {
      stopThis();
      inputEl.focus();
      return;
    }

    stopActiveVoiceDictation();
    btnEl.classList.remove('is-unsupported');
    prevPlaceholder = inputEl.getAttribute('placeholder') || '';
    basePrefix = inputEl.value.trim() ? `${inputEl.value.trimEnd()} ` : '';

    try {
      const rec = new Ctor();
      rec.lang = 'it-IT';
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 1;
      recognition = rec;

      __activeVoiceDictation = { btnEl, stop: stopThis };
      btnEl.classList.add('is-listening');
      btnEl.setAttribute('aria-pressed', 'true');
      btnEl.title = 'Ascolto in corso… clicca per fermare';
      btnEl.setAttribute('aria-label', 'Ferma dettatura vocale');
      inputEl.classList.add('is-dictating');
      inputEl.placeholder = '🎤 Sto ascoltando… parla ora';
      inputEl.focus();

      rec.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          const piece = event.results[i]?.[0]?.transcript || '';
          transcript += piece;
        }
        const combined = `${basePrefix}${transcript}`.replace(/\s+/g, ' ').trimStart();
        inputEl.value = combined;
      };

      rec.onerror = (event) => {
        const code = String(event?.error || '');
        if (code !== 'aborted') {
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            showAgendaToast("Consenti l'accesso al microfono dal browser per usare la dettatura.", 'error');
          } else if (code === 'no-speech') {
            showAgendaToast('Nessuna voce rilevata: riprova a parlare.');
          } else if (code === 'audio-capture') {
            showAgendaToast('Nessun microfono rilevato sul dispositivo.', 'error');
          } else if (code === 'network') {
            showAgendaToast('Errore di rete durante il riconoscimento vocale.', 'error');
          }
        }
        cleanup();
      };

      rec.onend = () => {
        cleanup();
        inputEl.focus();
      };

      rec.start();
    } catch (err) {
      cleanup();
      showAgendaToast(err?.message || 'Impossibile avviare la dettatura vocale.', 'error');
    }
  });
}

function resetAiConversationThreads() {
  stopActiveVoiceDictation();
  STATE.aiChatHistory = [];
  const tabBox = document.getElementById('aiChatMessages');
  if (tabBox) {
    tabBox.innerHTML = `<div class="ai-msg ai-msg-bot">Ciao Giulia ♡ Sono Giul✦IA: analizzo automaticamente agenda, operatori, clienti, LTV, magazzino e riordini reali del tuo studio. Scegli una domanda rapida qui sopra oppure scrivimi cosa vuoi verificare.</div>`;
  }
  const floatBox = document.getElementById('aiWidgetMessages');
  if (floatBox) {
    floatBox.innerHTML = `<div class="ai-msg ai-msg-bot">Ciao Giulia ♡ Sono Giul✦IA, sempre pronta in qualsiasi sezione: puoi farmi domande oppure chiedermi di agire al posto tuo (es. "Crea appuntamento", "Segna pagato", "Nuova cliente", "Emetti Gift Card", "Scarica prodotto").</div>`;
  }
}

function toggleFloatingAiWidget(forceOpen = null) {
  const panel = document.getElementById('aiWidgetPanel');
  const fab = document.getElementById('aiWidgetFab');
  if (!panel || !fab) return;
  const shouldOpen = forceOpen !== null ? Boolean(forceOpen) : panel.hidden;
  panel.hidden = !shouldOpen;
  fab.classList.toggle('is-open', shouldOpen);
  fab.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
  if (shouldOpen) {
    const box = document.getElementById('aiWidgetMessages');
    if (box) box.scrollTop = box.scrollHeight;
    document.getElementById('aiWidgetInput')?.focus();
  } else {
    stopActiveVoiceDictation();
  }
}

function initFloatingAiWidget() {
  const fab = document.getElementById('aiWidgetFab');
  const closeBtn = document.getElementById('aiWidgetCloseBtn');
  const resetBtn = document.getElementById('aiWidgetResetBtn');
  const form = document.getElementById('aiWidgetForm');
  const input = document.getElementById('aiWidgetInput');
  if (!fab || fab.dataset.bound === '1') return;
  fab.dataset.bound = '1';

  bindVoiceDictationButton({ btnId: 'aiWidgetMicBtn', inputId: 'aiWidgetInput' });
  bindVoiceDictationButton({ btnId: 'aiChatMicBtn', inputId: 'aiQuestionInput' });

  fab.addEventListener('click', () => toggleFloatingAiWidget());
  closeBtn?.addEventListener('click', () => toggleFloatingAiWidget(false));
  resetBtn?.addEventListener('click', () => {
    resetAiConversationThreads();
    input?.focus();
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    stopActiveVoiceDictation();
    const q = (input?.value || '').trim();
    if (!q) return;
    if (input) input.value = '';
    sendAiQuestion(q);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const panel = document.getElementById('aiWidgetPanel');
      if (panel && !panel.hidden) {
        toggleFloatingAiWidget(false);
      }
    } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'a') {
      const workspace = document.getElementById('adminWorkspace');
      if (workspace && !workspace.hidden) {
        e.preventDefault();
        toggleFloatingAiWidget();
      }
    }
  });

  updateAiStatusLabels();
}

async function sendAiQuestion(question) {
  stopActiveVoiceDictation();
  const qText = String(question || '').trim();
  if (!qText || __sendingAiQuestion) return;
  const containers = getAiMessageContainers();
  if (containers.length === 0) return;

  __sendingAiQuestion = true;
  const sendBtns = [
    document.getElementById('aiSendBtn'),
    document.getElementById('aiWidgetSendBtn'),
  ].filter(Boolean);

  appendAiChatBubblePair('user', { html: escapeHtml(qText) });
  const loadingPairs = appendAiChatBubblePair('bot', { isLoading: true });
  sendBtns.forEach((b) => {
    b.disabled = true;
  });

  try {
    const res = await apiFetch('admin/ai-chat', {
      method: 'POST',
      silentLoader: true,
      body: JSON.stringify({
        question: qText,
        history: (STATE.aiChatHistory || []).slice(-8),
        active_view: STATE.activeView || 'agenda',
      }),
    });
    const safeHtml = formatAiTextToSafeHtml(res.answer || '');
    const actions = Array.isArray(res.actions_executed) ? res.actions_executed : [];
    const actionsHtml =
      actions.length > 0
        ? `<div class="ai-actions-row">${actions
            .map((act) => {
              const parts = [];
              const viewAttr = act.view ? ` data-ai-view="${escapeHtml(act.view)}"` : '';
              const dateAttr = act.focus_date ? ` data-ai-date="${escapeHtml(act.focus_date)}"` : '';
              parts.push(
                `<button type="button" class="ai-action-pill"${viewAttr}${dateAttr}>✓ ${escapeHtml(
                  act.summary || act.tool
                )}</button>`
              );
              if (act.wa_url) {
                parts.push(
                  `<a href="${escapeHtml(
                    act.wa_url
                  )}" target="_blank" rel="noopener" class="ai-action-pill is-wa">📲 Apri WhatsApp</a>`
                );
              }
              return parts.join('');
            })
            .join('')}</div>`
        : '';

    loadingPairs.forEach(({ box, bubble }) => {
      bubble.innerHTML = `${safeHtml}${actionsHtml}`;
      bubble.querySelectorAll('.ai-action-pill[data-ai-view], .ai-action-pill[data-ai-date]').forEach((pillBtn) => {
        pillBtn.addEventListener('click', () => {
          const targetView = pillBtn.dataset.aiView;
          const targetDate = pillBtn.dataset.aiDate;
          if (targetView) switchAdminView(targetView);
          if (targetDate && /^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
            jumpAgendaToDate(parseIsoDate(targetDate));
          }
        });
      });
      box.scrollTop = box.scrollHeight;
    });
    STATE.aiChatHistory.push({ role: 'user', content: qText });
    STATE.aiChatHistory.push({ role: 'assistant', content: String(res.answer || '') });
    if (STATE.aiChatHistory.length > 20) {
      STATE.aiChatHistory = STATE.aiChatHistory.slice(-20);
    }
    if (res.engine) updateAiStatusLabels(res.engine);
    if (res.insights) {
      STATE.insights = res.insights;
      if (res.insights.studio_costs) {
        STATE.studioCosts = res.insights.studio_costs;
        renderStudioCostsPanel();
      }
      renderInsightsView();
    }

    const hasMutating = actions.some((a) => a.mutating);
    if (hasMutating) {
      await refreshAllData();
    }
    const dir = res.ui_directives || {};
    if (dir.navigate_view) {
      switchAdminView(dir.navigate_view);
    }
    if (dir.focus_date && /^\d{4}-\d{2}-\d{2}$/.test(dir.focus_date)) {
      if (dir.navigate_view === 'agenda' || STATE.activeView === 'agenda') {
        jumpAgendaToDate(parseIsoDate(dir.focus_date));
      }
    }
  } catch (err) {
    const errText = `Errore durante l'analisi: ${err.message}`;
    loadingPairs.forEach(({ box, bubble }) => {
      bubble.textContent = errText;
      box.scrollTop = box.scrollHeight;
    });
  } finally {
    __sendingAiQuestion = false;
    sendBtns.forEach((b) => {
      b.disabled = false;
    });
  }
}

function downloadReportJson() {
  if (!STATE.insights) return;
  const blob = new Blob([JSON.stringify(STATE.insights, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `report-giulia-beauty-${toIsoDate(new Date())}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function printStudioReport() {
  const ins = STATE.insights;
  if (!ins) return;
  const s = ins.summary;
  const win = window.open('', '_blank', 'width=900,height=720');
  if (!win) {
    alert('Consenti i popup per aprire il report stampabile.');
    return;
  }

  const inactiveRows = (ins.inactive_all_30_plus || [])
    .map(
      (c) => `<tr><td>${escapeHtml(c.full_name)}</td><td>${escapeHtml(c.phone)}</td><td>${escapeHtml(c.last_visit)}</td><td>${c.days_since} gg</td><td>${escapeHtml(c.last_services)}</td></tr>`
    )
    .join('');

  const servicesRows = (ins.top_services || [])
    .map((t) => `<tr><td>${escapeHtml(t.name)}</td><td>${t.count}</td><td>${Number(t.revenue).toFixed(2)} €</td></tr>`)
    .join('');

  win.document.write(`<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <title>Report Gestionale — Giulia Beauty Studio (${escapeHtml(ins.generated_at)})</title>
  <style>
    body { font-family: Georgia, serif; color: #3d1218; padding: 32px; max-width: 820px; margin: 0 auto; }
    h1 { margin: 0 0 4px; font-size: 26px; }
    .sub { color: #6e3b42; font-family: Arial, sans-serif; font-size: 13px; margin-bottom: 24px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; font-family: Arial, sans-serif; }
    .kpi { border: 1px solid #d9b6b9; border-radius: 10px; padding: 12px; }
    .kpi span { display: block; font-size: 11px; text-transform: uppercase; color: #6e3b42; }
    .kpi strong { font-size: 20px; }
    h2 { font-size: 18px; border-bottom: 1px solid #d9b6b9; padding-bottom: 6px; margin-top: 26px; }
    table { width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 13px; margin-top: 10px; }
    th, td { text-align: left; padding: 8px; border-bottom: 1px solid #f0dede; }
    th { background: #fdf6f5; }
    @media print { .no-print { display: none; } }
  </style>
</head>
<body>
  <button class="no-print" onclick="window.print()" style="float:right;padding:8px 16px;cursor:pointer;">Stampa / Salva PDF</button>
  <h1>Giulia Beauty Studio — Report Gestionale AI</h1>
  <div class="sub">Via Principe Amedeo, 17 - Verdellino (BG) • Generato il ${escapeHtml(ins.generated_at)}</div>
  <div class="kpis">
    <div class="kpi"><span>Fatturato Mese</span><strong>${s.month_revenue.toFixed(0)} €</strong></div>
    <div class="kpi"><span>Tasse (${Number(s.tax_rate_pct ?? 15)}% su ${Number(s.profitability_coeff_pct ?? 67)}%)</span><strong>-${Number(s.month_estimated_taxes || 0).toFixed(0)} €</strong></div>
    <div class="kpi"><span>Costi Fissi / Mese</span><strong>-${Number(s.monthly_fixed_costs || 400).toFixed(0)} €</strong></div>
    <div class="kpi"><span>Ricavo Netto Reale</span><strong>${Number(s.month_net_real || 0) >= 0 ? '+' : ''}${Number(s.month_net_real || 0).toFixed(0)} €</strong></div>
  </div>
  <h2>Clienti che non vengono da 30+ giorni</h2>
  ${inactiveRows ? `<table><thead><tr><th>Cliente</th><th>Telefono</th><th>Ultima Visita</th><th>Assenza</th><th>Ultimo Trattamento</th></tr></thead><tbody>${inactiveRows}</tbody></table>` : '<p style="font-family:Arial,sans-serif;font-size:13px;">Nessuna cliente assente da oltre 30 giorni.</p>'}
  <h2>Classifica Trattamenti</h2>
  ${servicesRows ? `<table><thead><tr><th>Trattamento</th><th>Prenotazioni</th><th>Ricavo</th></tr></thead><tbody>${servicesRows}</tbody></table>` : '<p style="font-family:Arial,sans-serif;font-size:13px;">Nessun trattamento registrato.</p>'}
</body>
</html>`);
  win.document.close();
}

/* ==========================================================================
   INVENTORY (MAGAZZINO, PRODOTTI, FORNITORI & MOVIMENTI)
   ========================================================================== */
function renderInventoryView() {
  const kpiStrip = document.getElementById('invKpiStrip');
  const prodBox = document.getElementById('productsListContainer');
  const supBox = document.getElementById('suppliersListContainer');
  const movBox = document.getElementById('movementsListContainer');
  if (!kpiStrip || !prodBox || !supBox || !movBox) return;

  const query = (document.getElementById('invSearchInput')?.value || '').trim().toLowerCase();
  const products = STATE.products || [];
  const suppliers = STATE.suppliers || [];
  const movements = STATE.movements || [];

  const lowCount = products.filter((p) => Number(p.stock_qty) <= Number(p.min_stock_qty)).length;
  const stockValue = products.reduce((acc, p) => acc + Number(p.stock_qty || 0) * Number(p.cost_price || 0), 0);

  kpiStrip.innerHTML = `
    <div class="kpi-card"><span class="kpi-label">Prodotti a Catalogo</span><strong class="kpi-value">${products.length}</strong></div>
    <div class="kpi-card"><span class="kpi-label">Sotto Scorta Minima</span><strong class="kpi-value" style="color:${lowCount > 0 ? '#a12a2e' : 'var(--ink)'};">${lowCount}</strong></div>
    <div class="kpi-card"><span class="kpi-label">Valore Magazzino (Costo)</span><strong class="kpi-value">${stockValue.toFixed(0)} €</strong></div>
    <div class="kpi-card"><span class="kpi-label">Fornitori Attivi</span><strong class="kpi-value">${suppliers.length}</strong></div>
  `;

  const filtered = query
    ? products.filter(
        (p) =>
          (p.name || '').toLowerCase().includes(query) ||
          (p.sku || '').toLowerCase().includes(query) ||
          (p.category || '').toLowerCase().includes(query)
      )
    : products;

  if (filtered.length === 0) {
    prodBox.innerHTML = '<div style="padding:26px;text-align:center;color:var(--ink-soft);">Nessun prodotto registrato. Clicca <strong>+ Nuovo Prodotto</strong> per iniziare.</div>';
  } else {
    prodBox.innerHTML = `
      <table class="admin-table">
        <thead>
          <tr><th>Prodotto</th><th>Categoria</th><th>Giacenza</th><th>Prezzi (Acq / Vend)</th><th>Fornitore</th><th>Azioni</th></tr>
        </thead>
        <tbody>
          ${filtered
            .map((p) => {
              const low = Number(p.stock_qty) <= Number(p.min_stock_qty);
              const badgeClass = low ? 'stock-low' : 'stock-ok';
              return `<tr>
                <td><strong>${escapeHtml(p.name)}</strong>${p.sku ? `<br /><span class="muted-text">SKU: ${escapeHtml(p.sku)}</span>` : ''}</td>
                <td>${escapeHtml(p.category === 'cabin' ? 'Cabina' : 'Rivendita')}</td>
                <td><span class="stock-badge ${badgeClass}">${Number(p.stock_qty)} ${escapeHtml(p.unit || 'pz')}</span><div class="muted-text" style="font-size:0.72rem;">Min: ${Number(p.min_stock_qty)}</div></td>
                <td>${Number(p.cost_price || 0).toFixed(2)} € / <strong>${Number(p.sell_price || 0).toFixed(2)} €</strong></td>
                <td>${escapeHtml(p.supplier_name || '—')}</td>
                <td>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button type="button" class="btn-outline-sm inv-mov-btn" data-id="${p.id}" data-type="sale">🛍️ Vendi</button>
                    <button type="button" class="btn-outline-sm inv-mov-btn" data-id="${p.id}" data-type="restock">📥 Carica</button>
                    <button type="button" class="btn-outline-sm inv-edit-prod-btn" data-id="${p.id}">Modifica</button>
                  </div>
                </td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    `;
    prodBox.querySelectorAll('.inv-mov-btn').forEach((btn) => {
      btn.addEventListener('click', () => openMovementModal(Number(btn.dataset.id), btn.dataset.type));
    });
    prodBox.querySelectorAll('.inv-edit-prod-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const prod = products.find((p) => Number(p.id) === Number(btn.dataset.id));
        if (prod) openProductModal(prod);
      });
    });
  }

  supBox.innerHTML =
    suppliers.length === 0
      ? '<p class="muted-text">Nessun fornitore ancora salvato.</p>'
      : suppliers
          .map(
            (s) => `<div class="rec-item" style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px;">
              <div><strong>${escapeHtml(s.name)}</strong><div class="muted-text">${escapeHtml(s.contact_name || '')} ${s.phone ? `• ${escapeHtml(s.phone)}` : ''} ${s.email ? `• ${escapeHtml(s.email)}` : ''}</div></div>
              <button type="button" class="btn-outline-sm inv-edit-sup-btn" data-id="${s.id}">Modifica</button>
            </div>`
          )
          .join('');
  supBox.querySelectorAll('.inv-edit-sup-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sup = suppliers.find((s) => Number(s.id) === Number(btn.dataset.id));
      if (sup) openSupplierModal(sup);
    });
  });

  const typeLabel = { sale: '🛍️ Vendita', restock: '📥 Carico', cabin_use: '🧴 Uso Cabina', adjustment: '⚖️ Rettifica' };
  movBox.innerHTML =
    movements.length === 0
      ? '<p class="muted-text">Nessun movimento registrato.</p>'
      : movements
          .slice(0, 20)
          .map(
            (m) => `<div class="rec-item" style="margin-bottom:8px;">
              <div style="display:flex;justify-content:space-between;">
                <strong>${typeLabel[m.movement_type] || escapeHtml(m.movement_type)} • ${escapeHtml(m.product_name || '')}</strong>
                <span>${m.quantity} pz${Number(m.total_amount) > 0 ? ` • ${Number(m.total_amount).toFixed(2)} €` : ''}</span>
              </div>
              <div class="muted-text" style="font-size:0.75rem;">${escapeHtml((m.created_at || '').slice(0, 16).replace('T', ' '))}${m.client_name ? ` • Cliente: ${escapeHtml(m.client_name)}` : ''}${m.notes ? ` • ${escapeHtml(m.notes)}` : ''}</div>
            </div>`
          )
          .join('');
}

function openProductModal(prod) {
  const modal = document.getElementById('productModal');
  const supSel = document.getElementById('prodSupplierSelect');
  if (supSel) {
    supSel.innerHTML = '<option value="">— Nessun fornitore —</option>';
    (STATE.suppliers || []).forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.name;
      supSel.appendChild(opt);
    });
  }
  document.getElementById('productModalTitle').textContent = prod ? 'Modifica Prodotto' : 'Nuovo Prodotto';
  document.getElementById('prodIdInput').value = prod ? prod.id : '';
  document.getElementById('prodNameInput').value = prod ? prod.name : '';
  document.getElementById('prodSkuInput').value = prod ? prod.sku || '' : '';
  document.getElementById('prodCategorySelect').value = prod ? prod.category || 'retail' : 'retail';
  if (supSel) supSel.value = prod && prod.supplier_id ? String(prod.supplier_id) : '';
  document.getElementById('prodUnitInput').value = prod ? prod.unit || 'pz' : 'pz';
  document.getElementById('prodCostInput').value = prod ? Number(prod.cost_price || 0) : 0;
  document.getElementById('prodSellInput').value = prod ? Number(prod.sell_price || 0) : 0;
  document.getElementById('prodStockInput').value = prod ? Number(prod.stock_qty || 0) : 0;
  document.getElementById('prodMinStockInput').value = prod ? Number(prod.min_stock_qty || 2) : 2;
  document.getElementById('deleteProductBtn').hidden = !prod;
  modal.classList.add('open');
}

function openSupplierModal(sup) {
  const modal = document.getElementById('supplierModal');
  document.getElementById('supplierModalTitle').textContent = sup ? 'Modifica Fornitore' : 'Nuovo Fornitore';
  document.getElementById('supIdInput').value = sup ? sup.id : '';
  document.getElementById('supNameInput').value = sup ? sup.name : '';
  document.getElementById('supContactInput').value = sup ? sup.contact_name || '' : '';
  document.getElementById('supPhoneInput').value = sup ? sup.phone || '' : '';
  document.getElementById('supEmailInput').value = sup ? sup.email || '' : '';
  document.getElementById('supNotesInput').value = sup ? sup.notes || '' : '';
  document.getElementById('deleteSupplierBtn').hidden = !sup;
  modal.classList.add('open');
}

function openMovementModal(productId, defaultType = 'sale') {
  const prod = (STATE.products || []).find((p) => Number(p.id) === Number(productId));
  if (!prod) return;
  const cliSel = document.getElementById('movClientSelect');
  if (cliSel) {
    cliSel.innerHTML = '<option value="">— Nessuna cliente (movimento interno) —</option>';
    (STATE.clients || []).forEach((c) => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.full_name} (${c.phone})`;
      cliSel.appendChild(opt);
    });
  }
  document.getElementById('movementModalTitle').textContent = `Movimento: ${prod.name} (giacenza ${prod.stock_qty})`;
  document.getElementById('movProductIdInput').value = prod.id;
  document.getElementById('movTypeSelect').value = defaultType;
  document.getElementById('movQtyInput').value = 1;
  document.getElementById('movUnitPriceInput').value = defaultType === 'restock' ? Number(prod.cost_price || 0) : Number(prod.sell_price || 0);
  document.getElementById('movNotesInput').value = '';
  document.getElementById('movementModal').classList.add('open');
}

/* ==========================================================================
   MESSAGE CENTER (TEMPLATE PERSONALIZZABILI & STORICO INVII)
   ========================================================================== */
function syncQuickMessagePreview() {
  const cliSel = document.getElementById('msgClientSelect');
  const tplSel = document.getElementById('msgTemplateSelect');
  const preview = document.getElementById('msgPreviewText');
  if (!cliSel || !tplSel || !preview) return;
  const client = STATE.clients.find((c) => Number(c.id) === Number(cliSel.value));
  const topPromo = getActivePromotionsList()[0] || null;
  const promoOrig = Number(topPromo?.original_price || 0);
  const promoVal = Number(topPromo?.promo_price || 0);
  const promoSconto =
    topPromo && promoOrig > promoVal && promoOrig > 0
      ? `(invece di ${promoOrig.toFixed(0)} €, -${Math.round(((promoOrig - promoVal) / promoOrig) * 100)}%)`
      : '';
  preview.value = renderMessageTemplate(tplSel.value, {
    nome: client ? client.full_name : 'Cliente',
    data: toIsoDate(new Date()),
    ora: '10:00',
    servizi: 'Trattamento Beauty',
    giorni_assenza: '45',
    link: `${window.location.origin}/privacy-sign.html`,
    otp: '123456',
    promo_titolo: topPromo ? topPromo.title : 'Rituale Promo del Mese',
    promo_prezzo: topPromo ? `${promoVal.toFixed(0)} €` : '55 €',
    promo_listino: topPromo ? `${promoOrig.toFixed(0)} €` : '62 €',
    promo_sconto: promoSconto,
    promo_descrizione: topPromo?.description || 'Offerta esclusiva valida questo mese in studio.',
  });
}

function renderMessagesView() {
  const cliSel = document.getElementById('msgClientSelect');
  const tplSel = document.getElementById('msgTemplateSelect');
  const edList = document.getElementById('msgTemplatesEditorList');
  const logsBox = document.getElementById('messageLogsContainer');
  const banner = document.getElementById('waMessagesStatusBanner');
  const submitBtn = document.getElementById('quickMsgSubmitBtn');
  if (!cliSel || !tplSel || !edList || !logsBox) return;

  if (banner) {
    banner.className = 'wa-status-banner is-active';
    banner.innerHTML = `
      <div>
        <strong>🟢 WhatsApp Semiautomatico Attivo (<code>wa.me</code>)</strong>
        <div style="font-size:0.78rem;margin-top:2px;">
          Tutti gli invii (Promemoria, Privacy OTP, Compleanni, Richiami, Gift Card, Promo e Conferme) aprono WhatsApp già precompilato con il template personalizzato e registrano l'invio nello storico.
        </div>
      </div>
    `;
  }

  if (submitBtn) {
    submitBtn.textContent = '📲 Apri WhatsApp & Registra Invio';
  }

  const prevCli = cliSel.value;
  cliSel.innerHTML = '';
  (STATE.clients || []).forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = `${c.full_name} (${c.phone})`;
    cliSel.appendChild(opt);
  });
  if (prevCli) cliSel.value = prevCli;

  const prevTpl = tplSel.value;
  tplSel.innerHTML = '';
  (STATE.messageTemplates || []).forEach((t) => {
    const opt = document.createElement('option');
    opt.value = t.code;
    opt.textContent = t.title;
    tplSel.appendChild(opt);
  });
  if (prevTpl) tplSel.value = prevTpl;
  syncQuickMessagePreview();

  edList.innerHTML = (STATE.messageTemplates || [])
    .map(
      (t) => `<form class="msg-tpl-editor-form rec-item" data-code="${escapeHtml(t.code)}" style="margin-bottom:10px;">
        <div class="admin-field" style="margin-bottom:6px;">
          <label>Titolo Template (${escapeHtml(t.code)})</label>
          <input type="text" class="tpl-title-input" value="${escapeHtml(t.title)}" required />
        </div>
        <div class="admin-field" style="margin-bottom:8px;">
          <label>Testo Messaggio</label>
          <textarea rows="2" class="tpl-body-input" required>${escapeHtml(t.body_template)}</textarea>
        </div>
        <button type="submit" class="btn-outline-sm">💾 Salva Template</button>
      </form>`
    )
    .join('');

  edList.querySelectorAll('.msg-tpl-editor-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      await apiFetch('admin/messages/templates', {
        method: 'POST',
        body: JSON.stringify({
          code: form.dataset.code,
          title: form.querySelector('.tpl-title-input').value.trim(),
          body_template: form.querySelector('.tpl-body-input').value.trim(),
        }),
      });
      await loadMessagesData();
      renderMessagesView();
      showAgendaToast('Template salvato ✓');
    });
  });

  const logs = STATE.messageLogs || [];
  const sourceLabels = {
    manual: 'Manuale',
    auto_booking: 'Conferma Appuntamento',
    auto_privacy: 'Privacy OTP',
    auto_gift_card: 'Gift Card',
    job_reminder: 'Promemoria',
    job_birthday: 'Auguri Compleanno',
    job_winback: 'Richiamo Assenti',
  };
  logsBox.innerHTML =
    logs.length === 0
      ? '<p class="muted-text">Nessun messaggio registrato nello storico invii.</p>'
      : logs
          .map((l) => {
            const st = l.status || 'wa_me';
            const stBadge =
              st === 'failed'
                ? '<span class="status-badge badge-wa-failed">✕ Non valido</span>'
                : '<span class="status-badge badge-wa-cloud">✓ Inviato (WhatsApp)</span>';
            const srcBadge = l.trigger_source
              ? `<span class="status-badge badge-wa-source">${escapeHtml(sourceLabels[l.trigger_source] || l.trigger_source)}</span>`
              : '';
            return `<div class="rec-item" style="margin-bottom:8px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.84rem;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>📲 ${escapeHtml(l.recipient_name || l.recipient_phone || 'Cliente')}</strong>
                  ${stBadge}
                  ${srcBadge}
                </div>
                <span class="muted-text">${escapeHtml((l.sent_at || '').slice(0, 16).replace('T', ' '))}</span>
              </div>
              <div class="muted-text" style="margin-top:4px;font-size:0.82rem;white-space:pre-line;">${escapeHtml(l.message_text)}</div>
              ${l.error_message ? `<div style="margin-top:4px;font-size:0.74rem;color:#991b1b;">Nota: ${escapeHtml(l.error_message)}</div>` : ''}
            </div>`;
          })
          .join('');
}

/* ==========================================================================
   SETTINGS: OPERATORI, ORARI SETTIMANALI, ASSENZE & UTENTI ADMIN
   ========================================================================== */
const DAY_NAMES_IT = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];

function formatOperatorWeeklySummary(op) {
  const sched = getOperatorScheduleObject(op);
  const shortDays = { 1: 'Lun', 2: 'Mar', 3: 'Mer', 4: 'Gio', 5: 'Ven', 6: 'Sab', 0: 'Dom' };
  const parts = [1, 2, 3, 4, 5, 6, 0].map((dow) => {
    const cfg = sched[dow];
    return cfg && cfg.enabled
      ? `${shortDays[dow]} ${formatCompactHoursRange(cfg.start, cfg.end)}`
      : `${shortDays[dow]} Chiuso`;
  });
  return parts.join(' • ');
}

function normalizeScheduleTimeInput(raw, fallback = '') {
  const cleaned = String(raw || '').trim().replace('.', ':');
  if (!cleaned) return fallback;
  const match = /^(\d{1,2}):(\d{2})$/.exec(cleaned);
  if (!match) return fallback;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return fallback;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function renderScheduleGrid(scheduleObj) {
  const grid = document.getElementById('opScheduleGrid');
  if (!grid) return;
  const order = ['1', '2', '3', '4', '5', '6', '0'];
  const headerHtml = `
    <div class="op-sched-head">
      <span>Giorno</span>
      <span>Apertura</span>
      <span>Chiusura</span>
      <span>Pausa da</span>
      <span>Pausa a</span>
    </div>
  `;
  grid.innerHTML = headerHtml + order
    .map((day) => {
      const defCfg = STUDIO_WEEKLY_HOURS[Number(day)] || {
        enabled: day !== '0' && day !== '2',
        start: '09:00',
        end: '18:00',
        break_start: '',
        break_end: '',
      };
      const cfg = (scheduleObj && (scheduleObj[day] || scheduleObj[Number(day)])) || defCfg;
      return `
        <div class="op-sched-row" data-day="${day}">
          <label class="op-sched-day"><input type="checkbox" class="op-sched-enabled" ${cfg.enabled ? 'checked' : ''} /> ${DAY_NAMES_IT[Number(day)]}</label>
          <input type="text" class="op-sched-start" value="${escapeHtml(cfg.start || defCfg.start)}" placeholder="${escapeHtml(defCfg.start)}" />
          <input type="text" class="op-sched-end" value="${escapeHtml(cfg.end || defCfg.end)}" placeholder="${escapeHtml(defCfg.end)}" />
          <input type="text" class="op-sched-bstart" value="${escapeHtml(cfg.break_start || '')}" placeholder="Pausa inizio" />
          <input type="text" class="op-sched-bend" value="${escapeHtml(cfg.break_end || '')}" placeholder="Pausa fine" />
        </div>
      `;
    })
    .join('');
}

function openOperatorModal(op) {
  const modal = document.getElementById('operatorModal');
  document.getElementById('operatorModalTitle').textContent = op ? `Operatore: ${op.name}` : 'Nuovo Operatore';
  document.getElementById('opIdInput').value = op ? op.id : '';
  document.getElementById('opNameInput').value = op ? op.name : '';
  document.getElementById('opRoleInput').value = op ? op.role || '' : 'Estetista / Beauty Specialist';
  document.getElementById('opColorInput').value = op ? op.color || '#b85675' : '#b85675';
  document.getElementById('opActiveCheck').checked = op ? Boolean(op.active) : true;
  document.getElementById('deleteOperatorBtn').hidden = !op;
  renderScheduleGrid(op ? getOperatorScheduleObject(op) : null);
  modal.classList.add('open');
}

function renderSettingsView() {
  const opsBox = document.getElementById('operatorsListContainer');
  const absBox = document.getElementById('absencesListContainer');
  const usersBox = document.getElementById('adminUsersListContainer');

  if (opsBox) {
    opsBox.innerHTML =
      STATE.operators.length === 0
        ? '<p class="muted-text">Nessun operatore configurato.</p>'
        : STATE.operators
            .map(
              (op) => `<div class="rec-item" style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:8px;">
                <div>
                  <span class="op-dot" style="background:${escapeHtml(op.color || '#b85675')}"></span>
                  <strong>${escapeHtml(op.name)}</strong> ${!op.active ? '<span class="muted-text">(Disattivo)</span>' : ''}
                  <div class="muted-text" style="font-size:0.78rem;">${escapeHtml(op.role || '')}</div>
                  <div class="muted-text" style="font-size:0.72rem;margin-top:2px;">${escapeHtml(formatOperatorWeeklySummary(op))}</div>
                </div>
                <button type="button" class="btn-outline-sm edit-op-btn" data-id="${op.id}">Orari &amp; Modifica</button>
              </div>`
            )
            .join('');
    opsBox.querySelectorAll('.edit-op-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const op = STATE.operators.find((o) => Number(o.id) === Number(btn.dataset.id));
        if (op) openOperatorModal(op);
      });
    });
  }

  if (absBox) {
    absBox.innerHTML =
      STATE.absences.length === 0
        ? '<p class="muted-text">Nessuna assenza/ferie pianificata.</p>'
        : STATE.absences
            .map(
              (a) => `<div class="rec-item" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <div>
                  <strong>${escapeHtml(a.operator_name || 'Operatore')}</strong> • <span style="text-transform:capitalize;">${escapeHtml(a.type)}</span>
                  <div class="muted-text" style="font-size:0.78rem;">${escapeHtml(a.start_date)} → ${escapeHtml(a.end_date)}${a.start_time ? ` (${escapeHtml(a.start_time)}-${escapeHtml(a.end_time)})` : ' (Tutto il giorno)'}${a.notes ? ` • ${escapeHtml(a.notes)}` : ''}</div>
                </div>
                <button type="button" class="btn-outline-sm del-abs-btn" data-id="${a.id}" style="color:#a12a2e;border-color:#e0b5b5;">Rimuovi</button>
              </div>`
            )
            .join('');
    absBox.querySelectorAll('.del-abs-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await apiFetch('admin/absences', { method: 'POST', body: JSON.stringify({ action: 'delete', id: Number(btn.dataset.id) }) });
        await refreshAllData();
        renderSettingsView();
      });
    });
  }

  if (usersBox) {
    usersBox.innerHTML = (STATE.adminUsers || [])
      .map(
        (u) => `<div class="rec-item" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <div>
            <strong>${escapeHtml(u.display_name)}</strong> <span class="muted-text">(${escapeHtml(u.username)} • ${escapeHtml(u.role)})</span>
          </div>
          ${
            STATE.admin && Number(u.id) !== Number(STATE.admin.id)
              ? `<button type="button" class="btn-outline-sm del-user-btn" data-id="${u.id}" style="color:#a12a2e;border-color:#e0b5b5;">Elimina</button>`
              : '<span class="muted-text" style="font-size:0.76rem;">Sessione attiva</span>'
          }
        </div>`
      )
      .join('');
    usersBox.querySelectorAll('.del-user-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Eliminare questa utenza gestionale?')) return;
        await apiFetch('admin/users', { method: 'POST', body: JSON.stringify({ action: 'delete', id: Number(btn.dataset.id) }) });
        await loadAdminUsers();
        renderSettingsView();
      });
    });
  }

  renderPaymentSettingsPanel();
  renderStudioCostsPanel();
  renderBackupStatusHint();
}

async function loadBackupStatus() {
  try {
    const data = await apiFetch('admin/backup/status', { method: 'GET', silentLoader: true });
    STATE.backupStatus = data || null;
  } catch {
    STATE.backupStatus = null;
  }
}

function renderBackupStatusHint() {
  const el = document.getElementById('backupStatusHint');
  if (!el) return;
  const st = STATE.backupStatus;
  if (!st) {
    el.textContent = 'Puoi scaricare in qualsiasi momento una copia completa dei dati studio sul tuo dispositivo.';
    return;
  }
  const sb = st.server_backup;
  const recTxt = `${Number(st.total_records || 0)} record totali protetti`;
  if (sb && sb.last_backup_at) {
    const dt = new Date(sb.last_backup_at);
    const when = Number.isNaN(dt.getTime())
      ? sb.last_backup_at
      : dt.toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const kb = Math.max(1, Math.round(Number(sb.last_size_bytes || 0) / 1024));
    const kept = Number(sb.counts?.total || 1);
    el.textContent = `✓ Backup automatico server attivo (${kept} copie salvate • ultimo: ${when}, ${kb} KB) • ${recTxt}.`;
  } else {
    el.textContent = `${recTxt}. Scarica periodicamente una copia JSON sul tuo PC o iPad per protezione extra.`;
  }
}

function renderStudioCostsPanel() {
  const sc = STATE.studioCosts || {
    monthly_rent: 400,
    monthly_utilities: 0,
    monthly_other_fixed: 0,
    monthly_fixed_total: 400,
    profitability_coeff_pct: 67,
    tax_rate_pct: 15,
    monthly_inps: 0,
    notes: '',
  };
  const rentIn = document.getElementById('studioRentInput');
  const utilIn = document.getElementById('studioUtilitiesInput');
  const otherIn = document.getElementById('studioOtherFixedInput');
  const coeffIn = document.getElementById('studioProfitCoeffInput');
  const taxIn = document.getElementById('studioTaxRateInput');
  const inpsIn = document.getElementById('studioInpsInput');
  const notesIn = document.getElementById('studioCostsNotesInput');
  const badge = document.getElementById('studioFixedTotalBadge');
  if (rentIn && document.activeElement !== rentIn) rentIn.value = Number(sc.monthly_rent ?? 400);
  if (utilIn && document.activeElement !== utilIn) utilIn.value = Number(sc.monthly_utilities || 0);
  if (otherIn && document.activeElement !== otherIn) otherIn.value = Number(sc.monthly_other_fixed || 0);
  if (coeffIn && document.activeElement !== coeffIn) coeffIn.value = Number(sc.profitability_coeff_pct ?? 67);
  if (taxIn && document.activeElement !== taxIn) taxIn.value = Number(sc.tax_rate_pct ?? 15);
  if (inpsIn && document.activeElement !== inpsIn) inpsIn.value = Number(sc.monthly_inps || 0);
  if (notesIn && document.activeElement !== notesIn) notesIn.value = sc.notes || '';
  if (badge) {
    const tot = Number(sc.monthly_fixed_total ?? 400);
    const coeff = Number(sc.profitability_coeff_pct ?? 67);
    const tax = Number(sc.tax_rate_pct ?? 15);
    badge.textContent = `${tot % 1 === 0 ? tot.toFixed(0) : tot.toFixed(2)} €/mese • ${tax}% su ${coeff}%`;
  }
}

/* ==========================================================================
   GIFT CARD GENERATOR, HIGH-RES PNG CANVAS EXPORT & ARCHIVE REGISTRY
   ========================================================================== */
function generateRandomGiftCardCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `GBS-${suffix}`;
}

function getDefaultGiftCardExpiryIso() {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return toIsoDate(d);
}

function formatItDateSlash(isoStr) {
  if (!isoStr || !/^\d{4}-\d{2}-\d{2}/.test(isoStr)) return '12 mesi dall\'emissione';
  const [y, m, d] = String(isoStr).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

function getGiftCardValueBadgeText(card) {
  const amt = Math.max(0, Number(card.amount || 0));
  if (card.gift_mode === 'treatment' && Number(card.hide_price) === 1) {
    return 'RITUALE REGALO';
  }
  if (card.gift_mode === 'treatment' && amt <= 0) {
    return 'EXPERIENCE';
  }
  return `${amt % 1 === 0 ? amt.toFixed(0) : amt.toFixed(2)} €`;
}

function readGiftCardFormDraft() {
  const code = (document.getElementById('gcCodeInput')?.value || '').trim().toUpperCase() || generateRandomGiftCardCode();
  const theme = document.getElementById('gcThemeInput')?.value || 'rose';
  const giftMode = document.getElementById('gcModeInput')?.value === 'treatment' ? 'treatment' : 'amount';
  const amount = Math.max(0, Number(document.getElementById('gcAmountInput')?.value || 0) || 0);
  const hidePrice = Boolean(document.getElementById('gcHidePriceCheck')?.checked);
  const serviceTitle = (document.getElementById('gcServiceTitleInput')?.value || '').trim();
  const recipientName = (document.getElementById('gcRecipientInput')?.value || '').trim() || 'Te';
  const senderName = (document.getElementById('gcSenderInput')?.value || '').trim();
  const recipientPhone = (document.getElementById('gcPhoneInput')?.value || '').trim();
  const clientId = Number(document.getElementById('gcClientSelect')?.value || 0) || 0;
  const message = (document.getElementById('gcMessageInput')?.value || '').trim() ||
    'Un momento di pura bellezza e relax pensato solo per te.';
  const expiresAt = document.getElementById('gcExpiresInput')?.value || getDefaultGiftCardExpiryIso();

  return {
    code,
    theme,
    gift_mode: giftMode,
    amount,
    hide_price: hidePrice ? 1 : 0,
    service_title: serviceTitle,
    recipient_name: recipientName,
    sender_name: senderName,
    recipient_phone: recipientPhone,
    client_id: clientId || null,
    message,
    expires_at: expiresAt,
  };
}

function updateGiftCardLivePreview(cardInput = null) {
  const card = cardInput || readGiftCardFormDraft();
  const preview = document.getElementById('gcLivePreviewCard');
  if (!preview) return;

  preview.dataset.theme = card.theme || 'rose';
  const badgeEl = document.getElementById('gcPrevValueBadge');
  const recEl = document.getElementById('gcPrevRecipient');
  const treatEl = document.getElementById('gcPrevTreatment');
  const msgEl = document.getElementById('gcPrevMessage');
  const senderEl = document.getElementById('gcPrevSender');
  const codeEl = document.getElementById('gcPrevCode');
  const expEl = document.getElementById('gcPrevExpiry');

  if (badgeEl) badgeEl.textContent = getGiftCardValueBadgeText(card);
  if (recEl) recEl.textContent = card.recipient_name || 'Te';
  if (treatEl) {
    const showTreat = card.gift_mode === 'treatment' && Boolean(card.service_title);
    treatEl.hidden = !showTreat;
    treatEl.textContent = showTreat ? `✦ ${card.service_title}` : '';
  }
  if (msgEl) msgEl.textContent = `“${card.message || ''}”`;
  if (senderEl) {
    senderEl.hidden = !card.sender_name;
    senderEl.textContent = card.sender_name ? `Con affetto, da ${card.sender_name}` : '';
  }
  if (codeEl) codeEl.textContent = `CODICE: ${card.code}`;
  if (expEl) expEl.textContent = card.expires_at ? `Valida fino al ${formatItDateSlash(card.expires_at)}` : 'Valida 12 mesi';
}

function loadGiftCardFormFromRecord(gc) {
  if (!gc) return;
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val ?? '';
  };

  setVal('gcThemeInput', gc.theme || 'rose');
  document.querySelectorAll('#gcThemePills .gc-choice-pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.gctheme === (gc.theme || 'rose'));
  });

  const mode = gc.gift_mode === 'treatment' ? 'treatment' : 'amount';
  setVal('gcModeInput', mode);
  document.querySelectorAll('#gcModePills .gc-choice-pill').forEach((p) => {
    p.classList.toggle('active', p.dataset.gcmode === mode);
  });
  const amtSec = document.getElementById('gcAmountSection');
  const treatSec = document.getElementById('gcTreatmentSection');
  if (amtSec) amtSec.hidden = mode !== 'amount';
  if (treatSec) treatSec.hidden = mode !== 'treatment';

  setVal('gcAmountInput', Number(gc.amount || 0));
  document.querySelectorAll('#gcAmountPresetRow .gc-chip-btn').forEach((c) => {
    c.classList.toggle('active', Number(c.dataset.gcamount) === Number(gc.amount));
  });
  setVal('gcServiceTitleInput', gc.service_title || '');
  const hideCheck = document.getElementById('gcHidePriceCheck');
  if (hideCheck) hideCheck.checked = Boolean(Number(gc.hide_price));
  setVal('gcRecipientInput', gc.recipient_name || '');
  setVal('gcSenderInput', gc.sender_name || '');
  setVal('gcPhoneInput', gc.recipient_phone || '');
  setVal('gcClientSelect', gc.client_id ? String(gc.client_id) : '');
  setVal('gcMessageInput', gc.message || '');
  setVal('gcCodeInput', gc.code || generateRandomGiftCardCode());
  setVal('gcExpiresInput', gc.expires_at ? String(gc.expires_at).slice(0, 10) : getDefaultGiftCardExpiryIso());

  updateGiftCardLivePreview();
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapCanvasText(ctx, text, maxWidth, maxLines = 4) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        while (i + 1 < words.length && ctx.measureText(`${current} ${words[i + 1]}…`).width <= maxWidth) {
          i++;
          current += ` ${words[i]}`;
        }
        if (i < words.length - 1) current += '…';
        break;
      }
    }
  }
  lines.push(current);
  return lines;
}

async function exportGiftCardToPng(cardInput = null) {
  const card = cardInput || readGiftCardFormDraft();
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {}
  }

  const W = 1400;
  const H = 840;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const palettes = {
    rose: {
      c0: '#fceeed',
      c1: '#f3d2d6',
      c2: '#e6b8c0',
      glow: 'rgba(255, 255, 255, 0.85)',
      ink: '#3f131a',
      inkSoft: 'rgba(63, 19, 26, 0.78)',
      border: 'rgba(145, 78, 86, 0.42)',
      pillBg: 'rgba(255, 255, 255, 0.88)',
      pillInk: '#3f131a',
      watermark: 'rgba(145, 78, 86, 0.08)',
    },
    bordeaux: {
      c0: '#270b11',
      c1: '#441620',
      c2: '#2e0d14',
      glow: 'rgba(176, 76, 98, 0.34)',
      ink: '#fdf5f2',
      inkSoft: 'rgba(253, 245, 242, 0.8)',
      border: 'rgba(232, 189, 176, 0.48)',
      pillBg: 'rgba(253, 244, 239, 0.95)',
      pillInk: '#3c1118',
      watermark: 'rgba(255, 232, 224, 0.06)',
    },
    pearl: {
      c0: '#ffffff',
      c1: '#fbf5f0',
      c2: '#f0e2d6',
      glow: 'rgba(255, 255, 255, 0.96)',
      ink: '#3a171c',
      inkSoft: 'rgba(58, 23, 28, 0.78)',
      border: 'rgba(181, 139, 98, 0.46)',
      pillBg: 'rgba(255, 255, 255, 0.92)',
      pillInk: '#3a171c',
      watermark: 'rgba(181, 139, 98, 0.08)',
    },
  };
  const pal = palettes[card.theme] || palettes.rose;

  // Card surface
  drawRoundedRectPath(ctx, 0, 0, W, H, 46);
  ctx.save();
  ctx.clip();

  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, pal.c0);
  grad.addColorStop(0.55, pal.c1);
  grad.addColorStop(1, pal.c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const radGlow = ctx.createRadialGradient(260, 180, 20, 260, 180, 560);
  radGlow.addColorStop(0, pal.glow);
  radGlow.addColorStop(1, 'transparent');
  ctx.fillStyle = radGlow;
  ctx.fillRect(0, 0, W, H);

  // Heart watermark
  ctx.fillStyle = pal.watermark;
  ctx.font = '400 320px Georgia, serif';
  ctx.fillText('♡', W - 340, H / 2 + 120);

  // Inner double border
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2.5;
  drawRoundedRectPath(ctx, 26, 26, W - 52, H - 52, 32);
  ctx.stroke();

  // Header brand
  ctx.fillStyle = pal.ink;
  ctx.font = '600 48px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('G I U L I A', 74, 122);
  ctx.fillStyle = pal.inkSoft;
  ctx.font = '600 18px "Montserrat", Arial, sans-serif';
  ctx.fillText('BEAUTY STUDIO  •  NAILS & MAKEUP', 74, 156);

  // Value / Ritual Pill on top right
  const badgeText = getGiftCardValueBadgeText(card);
  ctx.font = '600 44px "Cormorant Garamond", Georgia, serif';
  const badgeTw = ctx.measureText(badgeText).width;
  const pillW = Math.max(190, badgeTw + 68);
  const pillH = 74;
  const pillX = W - 74 - pillW;
  const pillY = 82;
  ctx.fillStyle = pal.pillBg;
  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 37);
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = pal.pillInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, pillX + pillW / 2, pillY + pillH / 2 + 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Recipient block
  let curY = 278;
  ctx.fillStyle = pal.inkSoft;
  ctx.font = '600 19px "Montserrat", Arial, sans-serif';
  ctx.fillText('UN DONO SPECIALE PER', 74, curY);
  curY += 68;

  ctx.fillStyle = pal.ink;
  ctx.font = 'italic 600 72px "Cormorant Garamond", Georgia, serif';
  const recLines = wrapCanvasText(ctx, card.recipient_name || 'Te', W - 160, 2);
  recLines.forEach((line, idx) => {
    ctx.fillText(line, 74, curY + idx * 72);
  });
  curY += (recLines.length - 1) * 72 + 24;

  // Optional Treatment Pill
  if (card.gift_mode === 'treatment' && card.service_title) {
    ctx.font = '600 22px "Montserrat", Arial, sans-serif';
    const trTxt = `✦ ${card.service_title}`;
    const trW = Math.min(W - 150, ctx.measureText(trTxt).width + 40);
    ctx.fillStyle = pal.pillBg;
    drawRoundedRectPath(ctx, 74, curY, trW, 44, 22);
    ctx.fill();
    ctx.fillStyle = pal.pillInk;
    ctx.fillText(trTxt, 94, curY + 29);
    curY += 74;
  } else {
    curY += 26;
  }

  // Message
  ctx.fillStyle = pal.inkSoft;
  ctx.font = 'italic 400 29px "Cormorant Garamond", Georgia, serif';
  const msgLines = wrapCanvasText(ctx, `“${card.message || ''}”`, W - 180, 3);
  msgLines.forEach((line, idx) => {
    ctx.fillText(line, 74, curY + idx * 38);
  });
  curY += msgLines.length * 38 + 18;

  // Sender
  if (card.sender_name) {
    ctx.fillStyle = pal.ink;
    ctx.font = '600 21px "Montserrat", Arial, sans-serif';
    ctx.fillText(`Con affetto, da ${card.sender_name}`, 74, Math.min(H - 156, curY + 6));
  }

  // Bottom bar
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(74, H - 118);
  ctx.lineTo(W - 74, H - 118);
  ctx.stroke();

  // Unique Code Pill
  const codeLabel = `CODICE: ${card.code}`;
  ctx.font = '700 21px "Montserrat", Arial, sans-serif';
  const codeW = ctx.measureText(codeLabel).width + 38;
  ctx.fillStyle = pal.pillBg;
  drawRoundedRectPath(ctx, 74, H - 96, codeW, 44, 10);
  ctx.fill();
  ctx.fillStyle = pal.pillInk;
  ctx.fillText(codeLabel, 93, H - 66);

  // Expiry & studio info
  ctx.fillStyle = pal.inkSoft;
  ctx.font = '500 18px "Montserrat", Arial, sans-serif';
  const expText = card.expires_at ? `Valida fino al ${formatItDateSlash(card.expires_at)}` : 'Valida 12 mesi';
  ctx.fillText(expText, 74 + codeW + 28, H - 67);

  ctx.textAlign = 'right';
  ctx.fillText('Via Principe Amedeo 17, Verdellino (BG) • +39 331 504 5135', W - 74, H - 67);
  ctx.textAlign = 'left';
  ctx.restore();

  const triggerDownload = (href, revoke) => {
    const a = document.createElement('a');
    a.download = `GiftCard-${card.code}.png`;
    a.href = href;
    document.body?.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      if (revoke) URL.revokeObjectURL(href);
    }, 300);
    showAgendaToast(`Gift Card PNG scaricata (${card.code})`);
  };

  if (typeof canvas.toBlob === 'function') {
    canvas.toBlob((blob) => {
      if (blob) {
        triggerDownload(URL.createObjectURL(blob), true);
      } else {
        triggerDownload(canvas.toDataURL('image/png'), false);
      }
    }, 'image/png');
  } else {
    triggerDownload(canvas.toDataURL('image/png'), false);
  }
}

function buildGiftCardTemplatePayload(card) {
  const whatGift =
    card.gift_mode === 'treatment' && card.service_title
      ? (Number(card.hide_price) === 1 || Number(card.amount) <= 0
          ? `*${card.service_title}*`
          : `*${card.service_title}* (valore ${Number(card.amount).toFixed(0)} €)`)
      : `un credito regalo di *${Number(card.amount).toFixed(0)} €*`;
  const fromPart = card.sender_name ? ` da parte di *${card.sender_name}*` : '';
  const expPart = card.expires_at ? ` (valida fino al ${formatItDateSlash(card.expires_at)})` : '';
  const dedica = card.message ? `✨ _"${card.message}"_` : '';
  const vars = {
    nome: card.recipient_name || '',
    da_parte: fromPart,
    regalo: whatGift,
    scadenza: expPart,
    dedica,
    codice: card.code || '',
  };
  const messageText = renderMessageTemplate('gift_card', vars);
  return { vars, messageText };
}

function buildGiftCardWhatsappUrl(card) {
  const { messageText } = buildGiftCardTemplatePayload(card);
  const waNum = formatWaNumber(card.recipient_phone || '');
  return waNum
    ? `https://wa.me/${waNum}?text=${encodeURIComponent(messageText)}`
    : `https://wa.me/?text=${encodeURIComponent(messageText)}`;
}

async function sendGiftCardViaWhatsapp(card, { preOpenedWindow } = {}) {
  const preWin = preOpenedWindow !== undefined ? preOpenedWindow : preopenWhatsAppWindow();
  const { vars, messageText } = buildGiftCardTemplatePayload(card);
  const phone = String(card.recipient_phone || '').trim();
  if (!phone || formatWaNumber(phone).length < 8) {
    showAgendaToast('Numero destinatario non indicato: apro selettore WhatsApp');
    openWhatsAppTargetUrl(buildGiftCardWhatsappUrl(card), {
      preOpenedWindow: preWin,
      recipientName: card.recipient_name || '',
    });
    return;
  }
  await sendWhatsAppViaBusinessOrFallback({
    clientId: card.client_id || null,
    recipientPhone: phone,
    recipientName: card.recipient_name || '',
    templateCode: 'gift_card',
    vars,
    messageText,
    triggerSource: 'auto_gift_card',
    preOpenedWindow: preWin,
  });
}

function populateGiftCardSelectors() {
  const catSel = document.getElementById('gcCatalogSelect');
  if (catSel && window.STUDIO_CATALOG) {
    const prev = catSel.value;
    const firstOpt = '<option value="">— Oppure scrivi manualmente qui sotto —</option>';
    const opts = [];
    const activePromos = getActivePromotionsList();
    if (activePromos.length > 0) {
      opts.push('<optgroup label="🏷️ Promozioni del Mese Attive">');
      activePromos.forEach((p) => {
        opts.push(
          `<option value="${escapeHtml(p.title)}" data-price="${Number(p.promo_price || 0)}">🏷️ ${escapeHtml(p.title)} — ${Number(p.promo_price || 0)} €</option>`
        );
      });
      opts.push('</optgroup>');
    }
    window.STUDIO_CATALOG.forEach((cat) => {
      opts.push(`<optgroup label="${escapeHtml(cat.title)}">`);
      const itemsList = Array.isArray(cat.items)
        ? cat.items
        : (cat.subgroups || []).flatMap((sg) => sg.items || []);
      itemsList.forEach((item) => {
        opts.push(
          `<option value="${escapeHtml(item.name)}" data-price="${Number(item.price || 0)}">${escapeHtml(item.name)} — ${Number(item.price || 0)} €</option>`
        );
      });
      opts.push('</optgroup>');
    });
    catSel.innerHTML = firstOpt + opts.join('');
    if (prev) catSel.value = prev;
  }

  const cliSel = document.getElementById('gcClientSelect');
  if (cliSel) {
    const prev = cliSel.value;
    cliSel.innerHTML = `<option value="">— Nessun collegamento —</option>${(STATE.clients || [])
      .map((c) => `<option value="${c.id}">${escapeHtml(c.full_name)} (${escapeHtml(c.phone)})</option>`)
      .join('')}`;
    if (prev) cliSel.value = prev;
  }
}

function initGiftCardGeneratorControls() {
  const form = document.getElementById('giftCardGeneratorForm');
  if (!form) return;

  const codeEl = document.getElementById('gcCodeInput');
  const expEl = document.getElementById('gcExpiresInput');
  if (codeEl && !codeEl.value) codeEl.value = generateRandomGiftCardCode();
  if (expEl && !expEl.value) expEl.value = getDefaultGiftCardExpiryIso();

  populateGiftCardSelectors();
  updateGiftCardLivePreview();

  document.querySelectorAll('#gcThemePills .gc-choice-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#gcThemePills .gc-choice-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('gcThemeInput').value = btn.dataset.gctheme;
      updateGiftCardLivePreview();
    });
  });

  document.querySelectorAll('#gcModePills .gc-choice-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#gcModePills .gc-choice-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const mode = btn.dataset.gcmode;
      document.getElementById('gcModeInput').value = mode;
      document.getElementById('gcAmountSection').hidden = mode !== 'amount';
      document.getElementById('gcTreatmentSection').hidden = mode !== 'treatment';
      updateGiftCardLivePreview();
    });
  });

  document.querySelectorAll('#gcAmountPresetRow .gc-chip-btn').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#gcAmountPresetRow .gc-chip-btn').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      document.getElementById('gcAmountInput').value = chip.dataset.gcamount;
      updateGiftCardLivePreview();
    });
  });

  document.getElementById('gcCatalogSelect')?.addEventListener('change', (e) => {
    const opt = e.target.selectedOptions?.[0];
    if (!opt || !opt.value) return;
    document.getElementById('gcServiceTitleInput').value = opt.value;
    const price = Number(opt.dataset.price || 0);
    if (price > 0) document.getElementById('gcAmountInput').value = price;
    updateGiftCardLivePreview();
  });

  document.getElementById('gcClientSelect')?.addEventListener('change', (e) => {
    const c = (STATE.clients || []).find((x) => Number(x.id) === Number(e.target.value));
    if (!c) return;
    const recEl = document.getElementById('gcRecipientInput');
    const phoneEl = document.getElementById('gcPhoneInput');
    if (recEl && (!recEl.value.trim() || recEl.value.trim() === 'Chiara')) recEl.value = c.full_name;
    if (phoneEl && !phoneEl.value.trim()) phoneEl.value = c.phone || '';
    updateGiftCardLivePreview();
  });

  document.querySelectorAll('#gcOccasionPills [data-occasion]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('gcMessageInput').value = btn.dataset.occasion;
      updateGiftCardLivePreview();
    });
  });

  document.getElementById('gcRegenCodeBtn')?.addEventListener('click', () => {
    document.getElementById('gcCodeInput').value = generateRandomGiftCardCode();
    updateGiftCardLivePreview();
  });

  document.getElementById('gcResetFormBtn')?.addEventListener('click', () => {
    document.getElementById('gcCodeInput').value = generateRandomGiftCardCode();
    document.getElementById('gcExpiresInput').value = getDefaultGiftCardExpiryIso();
    document.getElementById('gcRecipientInput').value = '';
    document.getElementById('gcSenderInput').value = '';
    document.getElementById('gcPhoneInput').value = '';
    document.getElementById('gcClientSelect').value = '';
    document.getElementById('gcServiceTitleInput').value = '';
    document.getElementById('gcAmountInput').value = 50;
    document.getElementById('gcGeneratorAlert').hidden = true;
    updateGiftCardLivePreview();
  });

  ['gcAmountInput', 'gcExpiresInput', 'gcRecipientInput', 'gcSenderInput', 'gcPhoneInput', 'gcServiceTitleInput', 'gcHidePriceCheck', 'gcMessageInput', 'gcCodeInput']
    .forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', () => updateGiftCardLivePreview());
        el.addEventListener('change', () => updateGiftCardLivePreview());
      }
    });

  document.getElementById('gcDownloadPngBtn')?.addEventListener('click', () => {
    exportGiftCardToPng(readGiftCardFormDraft());
  });

  document.getElementById('gcPrintBtn')?.addEventListener('click', () => {
    updateGiftCardLivePreview();
    document.body.classList.add('printing-giftcard');
    const cleanupPrint = () => {
      document.body.classList.remove('printing-giftcard');
      window.removeEventListener('afterprint', cleanupPrint);
    };
    window.addEventListener('afterprint', cleanupPrint);
    window.print();
    setTimeout(cleanupPrint, 1200);
  });

  document.getElementById('gcWhatsappShareBtn')?.addEventListener('click', async () => {
    try {
      await sendGiftCardViaWhatsapp(readGiftCardFormDraft());
    } catch (err) {
      showAgendaToast(err.message, 'error');
    }
  });

  document.getElementById('gcSearchInput')?.addEventListener('input', () => renderGiftCardsView());
  document.getElementById('gcStatusFilter')?.addEventListener('change', () => renderGiftCardsView());

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('gcGeneratorAlert');
    alertEl.hidden = true;
    const draft = readGiftCardFormDraft();

    try {
      const res = await apiFetch('admin/gift-cards', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create',
          ...draft,
        }),
      });
      await loadGiftCards();
      renderGiftCardsView();
      if (res.gift_card) loadGiftCardFormFromRecord(res.gift_card);
      showAgendaToast(`Gift Card ${draft.code} emessa e salvata!`);
    } catch (err) {
      alertEl.hidden = false;
      alertEl.textContent = err.message;
    }
  });
}

function renderGiftCardsView() {
  populateGiftCardSelectors();

  const kpiStrip = document.getElementById('gcKpiStrip');
  const regBox = document.getElementById('gcRegistryContainer');
  if (!regBox) return;

  const list = STATE.giftCards || [];
  const active = list.filter((g) => g.status === 'active');
  const sum = STATE.giftCardsSummary || {
    active_count: active.length,
    redeemed_count: list.filter((g) => g.status === 'redeemed').length,
    active_remaining_total: active.reduce((s, g) => s + Number(g.remaining_amount || 0), 0),
    total_issued_amount: list.filter((g) => g.status !== 'cancelled').reduce((s, g) => s + Number(g.amount || 0), 0),
  };

  if (kpiStrip) {
    kpiStrip.innerHTML = `
      <div class="insight-kpi-card"><span class="kpi-label">Gift Card Attive</span><strong>${sum.active_count}</strong></div>
      <div class="insight-kpi-card"><span class="kpi-label">Credito Residuo Attivo</span><strong>${Number(sum.active_remaining_total || 0).toFixed(0)} €</strong></div>
      <div class="insight-kpi-card"><span class="kpi-label">Totale Emesso</span><strong>${Number(sum.total_issued_amount || 0).toFixed(0)} €</strong></div>
      <div class="insight-kpi-card"><span class="kpi-label">Riscattate 100%</span><strong>${sum.redeemed_count}</strong></div>
    `;
  }

  const q = (document.getElementById('gcSearchInput')?.value || '').trim().toLowerCase();
  const statusFilter = document.getElementById('gcStatusFilter')?.value || '';
  const filtered = list.filter((g) => {
    if (statusFilter && g.status !== statusFilter) return false;
    if (!q) return true;
    return [g.code, g.recipient_name, g.sender_name, g.service_title, g.client_name]
      .some((v) => String(v || '').toLowerCase().includes(q));
  });

  if (filtered.length === 0) {
    regBox.innerHTML = '<div style="padding:28px;text-align:center;" class="muted-text">Nessuna Gift Card presente o corrispondente ai filtri.</div>';
    return;
  }

  const statusLabels = { active: 'Attiva', redeemed: 'Riscattata', cancelled: 'Annullata' };
  const statusClasses = { active: 'badge-confirmed', redeemed: 'badge-completed', cancelled: 'badge-cancelled' };

  regBox.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>Codice &amp; Stile</th>
          <th>Destinatario / Mittente</th>
          <th>Regalo &amp; Credito Residuo</th>
          <th>Scadenza</th>
          <th>Stato</th>
          <th>Azioni &amp; Riscatto</th>
        </tr>
      </thead>
      <tbody>
        ${filtered
          .map((g) => {
            const amt = Number(g.amount || 0);
            const rem = Number(g.remaining_amount || 0);
            const stCls = statusClasses[g.status] || 'badge-pending';
            const stLbl = statusLabels[g.status] || g.status;
            return `
              <tr data-gc-id="${g.id}">
                <td>
                  <strong style="letter-spacing:0.06em;">${escapeHtml(g.code)}</strong>
                  <div class="muted-text" style="font-size:0.72rem;text-transform:capitalize;">Tema: ${escapeHtml(g.theme || 'rose')}</div>
                </td>
                <td>
                  <strong>Per ${escapeHtml(g.recipient_name)}</strong>
                  ${g.sender_name ? `<div class="muted-text" style="font-size:0.74rem;">Da: ${escapeHtml(g.sender_name)}</div>` : ''}
                  ${g.client_name ? `<div class="muted-text" style="font-size:0.72rem;">CRM: ${escapeHtml(g.client_name)}</div>` : ''}
                </td>
                <td>
                  ${g.gift_mode === 'treatment' && g.service_title ? `<div><strong>${escapeHtml(g.service_title)}</strong></div>` : ''}
                  <div>${amt > 0 ? `Residuo: <strong>${rem.toFixed(0)} €</strong> / ${amt.toFixed(0)} €` : '<em>Trattamento senza importo esposto</em>'}</div>
                </td>
                <td>${escapeHtml(formatItDateSlash(g.expires_at))}</td>
                <td><span class="status-badge ${stCls}">${escapeHtml(stLbl)}</span></td>
                <td>
                  <div style="display:flex;gap:5px;flex-wrap:wrap;">
                    <button type="button" class="btn-outline-sm gc-load-btn" data-id="${g.id}" title="Ricarica in anteprima per scaricare PNG o stampare">🎨 PNG</button>
                    <button type="button" class="btn-outline-sm gc-wa-btn" data-id="${g.id}" title="Invia su WhatsApp">📲</button>
                    ${g.status === 'active' ? `<button type="button" class="btn-outline-sm gc-full-redeem-btn" data-id="${g.id}">✓ Riscatta 100%</button>` : ''}
                    <button type="button" class="btn-outline-sm gc-del-btn" data-id="${g.id}" style="color:#a12a2e;border-color:#e0b5b5;">✕</button>
                  </div>
                  ${
                    g.status === 'active' && amt > 0
                      ? `<div class="gc-redeem-inline">
                           <input type="number" class="gc-partial-input" min="1" max="${rem}" step="1" value="${Math.min(rem, 20)}" aria-label="Importo da scalare" />
                           <button type="button" class="btn-outline-sm gc-partial-btn" data-id="${g.id}">Scala €</button>
                         </div>`
                      : ''
                  }
                </td>
              </tr>
            `;
          })
          .join('')}
      </tbody>
    </table>
  `;

  regBox.querySelectorAll('.gc-load-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const gc = (STATE.giftCards || []).find((x) => Number(x.id) === Number(btn.dataset.id));
      if (gc) {
        loadGiftCardFormFromRecord(gc);
        showAgendaToast(`Card ${gc.code} caricata nell'anteprima`);
      }
    });
  });

  regBox.querySelectorAll('.gc-wa-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const gc = (STATE.giftCards || []).find((x) => Number(x.id) === Number(btn.dataset.id));
      if (!gc) return;
      btn.disabled = true;
      try {
        await sendGiftCardViaWhatsapp(gc);
      } catch (err) {
        showAgendaToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });

  regBox.querySelectorAll('.gc-partial-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const row = btn.closest('tr');
      const val = Number(row?.querySelector('.gc-partial-input')?.value || 0);
      if (!(val > 0)) return;
      await apiFetch('admin/gift-cards', {
        method: 'POST',
        body: JSON.stringify({ action: 'redeem', id: Number(btn.dataset.id), redeem_amount: val }),
      });
      await loadGiftCards();
      renderGiftCardsView();
      showAgendaToast(`Scalati ${val} € dalla Gift Card`);
    });
  });

  regBox.querySelectorAll('.gc-full-redeem-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiFetch('admin/gift-cards', {
        method: 'POST',
        body: JSON.stringify({ action: 'redeem', id: Number(btn.dataset.id), mark_full: true }),
      });
      await loadGiftCards();
      renderGiftCardsView();
      showAgendaToast('Gift Card segnata come riscattata');
    });
  });

  regBox.querySelectorAll('.gc-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = 'Conferma';
        setTimeout(() => {
          if (btn.isConnected) {
            btn.dataset.armed = '0';
            btn.textContent = '✕';
          }
        }, 3000);
        return;
      }
      await apiFetch('admin/gift-cards', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete', id: Number(btn.dataset.id) }),
      });
      await loadGiftCards();
      renderGiftCardsView();
      showAgendaToast('Gift Card eliminata');
    });
  });
}

/* ==========================================================================
   PROMOZIONI DEL MESE (GESTIONE COMPLETA + ANTEPRIMA VETRINA)
   ========================================================================== */
function populatePromoCatalogDropdown() {
  const sel = document.getElementById('promoCatalogAddSelect');
  if (!sel || !window.STUDIO_CATALOG) return;
  const opts = ['<option value="">— Aggiungi un trattamento dal listino —</option>'];
  window.STUDIO_CATALOG.forEach((cat) => {
    opts.push(`<optgroup label="${escapeHtml(cat.title)}">`);
    const itemsList = (cat.subgroups || []).flatMap((sg) => sg.items || []);
    itemsList.forEach((item) => {
      opts.push(
        `<option value="${escapeHtml(item.id)}" data-name="${escapeHtml(item.name)}" data-price="${Number(item.price || 0)}" data-duration="${Number(item.duration || 30)}">${escapeHtml(item.name)} — ${Number(item.price || 0)} € (${Number(item.duration || 30)} min)</option>`
      );
    });
    opts.push('</optgroup>');
  });
  sel.innerHTML = opts.join('');
}

function renderPromoSelectedItems() {
  const box = document.getElementById('promoItemsContainer');
  if (!box) return;
  const items = STATE.promoEditorItems || [];
  if (items.length === 0) {
    box.innerHTML = '<p class="muted-text" style="font-size:0.78rem;margin:4px 0 0;">Nessun trattamento ancora aggiunto (opzionale ma consigliato per calcolare durata e listino).</p>';
    return;
  }
  box.innerHTML = items
    .map(
      (item, idx) => `
      <div class="promo-selected-item-row">
        <div>
          <strong>${escapeHtml(item.name)}</strong>
          <span class="promo-selected-item-meta"> • ${Number(item.price || 0).toFixed(0)} € • ${Number(item.duration || 30)} min</span>
        </div>
        <button type="button" class="btn-outline-sm btn-xs promo-remove-item-btn" data-idx="${idx}" title="Rimuovi voce">✕</button>
      </div>`
    )
    .join('');

  box.querySelectorAll('.promo-remove-item-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      STATE.promoEditorItems.splice(idx, 1);
      renderPromoSelectedItems();
      recalcPromoTotalsFromItems();
      updatePromoLivePreview();
    });
  });
}

function recalcPromoTotalsFromItems() {
  const items = STATE.promoEditorItems || [];
  const sumPrice = items.reduce((s, it) => s + Number(it.price || 0), 0);
  const sumDur = items.reduce((s, it) => s + Math.max(5, Number(it.duration || 30)), 0);
  const origInput = document.getElementById('promoOriginalPriceInput');
  const priceInput = document.getElementById('promoPriceInput');
  const durInput = document.getElementById('promoDurationInput');
  if (origInput && items.length > 0) origInput.value = sumPrice;
  if (durInput && items.length > 0) durInput.value = sumDur;
  if (priceInput && Number(priceInput.value || 0) === 0 && sumPrice > 0) {
    priceInput.value = sumPrice;
  }
}

function readPromoFormDraft() {
  const originalPrice = Math.max(0, Number(document.getElementById('promoOriginalPriceInput')?.value || 0));
  const promoPrice = Math.max(0, Number(document.getElementById('promoPriceInput')?.value || 0));
  return {
    id: Number(document.getElementById('promoEditIdInput')?.value || 0) || null,
    title: document.getElementById('promoTitleInput')?.value.trim() || 'Promozione del Mese',
    badge_text: document.getElementById('promoBadgeInput')?.value.trim() || 'Offerta Esclusiva',
    month_label: document.getElementById('promoMonthLabelInput')?.value.trim() || '',
    description: document.getElementById('promoDescInput')?.value.trim() || '',
    services: [...(STATE.promoEditorItems || [])],
    original_price: originalPrice,
    promo_price: promoPrice,
    duration_minutes: Math.max(10, Number(document.getElementById('promoDurationInput')?.value || 60)),
    valid_from: document.getElementById('promoValidFromInput')?.value || null,
    valid_until: document.getElementById('promoValidUntilInput')?.value || null,
    sort_order: Number(document.getElementById('promoSortOrderInput')?.value || 0) || 0,
    active: document.getElementById('promoActiveCheck')?.checked ? 1 : 0,
    featured: document.getElementById('promoFeaturedCheck')?.checked ? 1 : 0,
    show_on_hero: document.getElementById('promoHeroCheck')?.checked ? 1 : 0,
  };
}

function updatePromoLivePreview() {
  const wrap = document.getElementById('promoLivePreviewWrap');
  const savingsBadge = document.getElementById('promoSavingsPreviewBadge');
  if (!wrap) return;
  const draft = readPromoFormDraft();
  const hasDiscount = draft.original_price > draft.promo_price && draft.original_price > 0;
  const pct = hasDiscount ? Math.round(((draft.original_price - draft.promo_price) / draft.original_price) * 100) : 0;

  if (savingsBadge) {
    savingsBadge.hidden = !hasDiscount;
    savingsBadge.textContent = `Sconto: -${pct}% (${(draft.original_price - draft.promo_price).toFixed(0)} €)`;
  }

  const itemsHtml =
    draft.services.length > 0
      ? `<ul class="promo-preview-includes">${draft.services
          .map(
            (it) =>
              `<li><span>${escapeHtml(it.name)}</span><span>${Number(it.price || 0).toFixed(0)} €</span></li>`
          )
          .join('')}</ul>`
      : '';

  const validityTxt =
    draft.valid_from || draft.valid_until
      ? `Validità: ${draft.valid_from ? formatShortItDate(draft.valid_from) : 'subito'} → ${draft.valid_until ? formatShortItDate(draft.valid_until) : 'fine mese'}`
      : '';

  wrap.innerHTML = `
    <article class="promo-preview-card ${draft.featured ? 'is-featured' : ''}">
      <div class="promo-preview-badges">
        <span class="promo-preview-badge">${escapeHtml(draft.badge_text || 'Promo del Mese')}</span>
        ${draft.month_label ? `<span class="promo-preview-month">${escapeHtml(draft.month_label)}</span>` : ''}
        ${hasDiscount ? `<span class="promo-preview-month">-${pct}%</span>` : ''}
        ${draft.show_on_hero ? `<span class="promo-preview-month">⭐ Hero Home</span>` : ''}
      </div>
      <h4 class="promo-preview-title">${escapeHtml(draft.title || 'Titolo Promozione')}</h4>
      ${draft.description ? `<p class="promo-preview-desc">${escapeHtml(draft.description)}</p>` : ''}
      ${itemsHtml}
      <div class="promo-preview-footer">
        <div>
          <span class="kpi-label" style="display:block;">${hasDiscount ? 'Prezzo Promo Riservato' : 'Prezzo Promozionale'} • ${draft.duration_minutes} min</span>
          ${hasDiscount ? `<span class="promo-price-old">${draft.original_price.toFixed(0)} €</span>` : ''}
          <span class="promo-price-new">${draft.promo_price.toFixed(0)} €</span>
          ${validityTxt ? `<div class="muted-text" style="font-size:0.72rem;margin-top:4px;">${escapeHtml(validityTxt)}</div>` : ''}
        </div>
        <span class="btn-primary-admin" style="pointer-events:none;">+ Seleziona Promo</span>
      </div>
    </article>
  `;
}

function resetPromoEditorForm() {
  document.getElementById('promoEditIdInput').value = '';
  document.getElementById('promoFormHeading').textContent = '🏷️ Nuova Promozione del Mese';
  document.getElementById('promoSaveSubmitBtn').textContent = '💾 Salva Promozione';
  document.getElementById('promoTitleInput').value = '';
  const now = new Date();
  const curMonthName = `${MONTHS_IT[now.getMonth()]} ${now.getFullYear()}`;
  document.getElementById('promoBadgeInput').value = `♡ Promo ${MONTHS_IT[now.getMonth()]}`;
  document.getElementById('promoMonthLabelInput').value = curMonthName;
  document.getElementById('promoDescInput').value = '';
  document.getElementById('promoOriginalPriceInput').value = 0;
  document.getElementById('promoPriceInput').value = 0;
  document.getElementById('promoDurationInput').value = 60;
  document.getElementById('promoValidFromInput').value = '';
  document.getElementById('promoValidUntilInput').value = '';
  document.getElementById('promoSortOrderInput').value = String((STATE.promotions || []).length + 1);
  document.getElementById('promoActiveCheck').checked = true;
  document.getElementById('promoFeaturedCheck').checked = false;
  document.getElementById('promoHeroCheck').checked = false;
  const alertEl = document.getElementById('promoFormAlert');
  if (alertEl) alertEl.hidden = true;
  STATE.promoEditorItems = [];
  renderPromoSelectedItems();
  updatePromoLivePreview();
}

function loadPromoIntoEditor(promo) {
  if (!promo) return;
  document.getElementById('promoEditIdInput').value = promo.id;
  document.getElementById('promoFormHeading').textContent = `✏️ Modifica Promo • ${promo.title}`;
  document.getElementById('promoSaveSubmitBtn').textContent = '💾 Aggiorna Promozione';
  document.getElementById('promoTitleInput').value = promo.title || '';
  document.getElementById('promoBadgeInput').value = promo.badge_text || '';
  document.getElementById('promoMonthLabelInput').value = promo.month_label || '';
  document.getElementById('promoDescInput').value = promo.description || '';
  document.getElementById('promoOriginalPriceInput').value = Number(promo.original_price || 0);
  document.getElementById('promoPriceInput').value = Number(promo.promo_price || 0);
  document.getElementById('promoDurationInput').value = Number(promo.duration_minutes || 60);
  document.getElementById('promoValidFromInput').value = promo.valid_from || '';
  document.getElementById('promoValidUntilInput').value = promo.valid_until || '';
  document.getElementById('promoSortOrderInput').value = Number(promo.sort_order || 0);
  document.getElementById('promoActiveCheck').checked = Number(promo.active) === 1;
  document.getElementById('promoFeaturedCheck').checked = Number(promo.featured) === 1;
  document.getElementById('promoHeroCheck').checked = Number(promo.show_on_hero) === 1;
  const alertEl = document.getElementById('promoFormAlert');
  if (alertEl) alertEl.hidden = true;
  STATE.promoEditorItems = Array.isArray(promo.services) ? promo.services.map((s) => ({ ...s })) : [];
  renderPromoSelectedItems();
  updatePromoLivePreview();
}

function initPromotionsControls() {
  const form = document.getElementById('promoEditorForm');
  if (!form) return;

  populatePromoCatalogDropdown();
  resetPromoEditorForm();

  document.getElementById('promoResetFormBtn')?.addEventListener('click', () => {
    resetPromoEditorForm();
    document.getElementById('promoTitleInput')?.focus();
  });

  document.getElementById('promoCatalogAddBtn')?.addEventListener('click', () => {
    const sel = document.getElementById('promoCatalogAddSelect');
    const opt = sel?.selectedOptions?.[0];
    if (!opt || !opt.value) return;
    STATE.promoEditorItems.push({
      id: opt.value,
      name: opt.dataset.name || opt.textContent,
      price: Number(opt.dataset.price || 0),
      duration: Number(opt.dataset.duration || 30),
    });
    sel.value = '';
    renderPromoSelectedItems();
    recalcPromoTotalsFromItems();
    updatePromoLivePreview();
  });

  document.getElementById('promoCustomAddBtn')?.addEventListener('click', () => {
    const nameEl = document.getElementById('promoCustomNameInput');
    const priceEl = document.getElementById('promoCustomPriceInput');
    const durEl = document.getElementById('promoCustomDurInput');
    const name = nameEl?.value.trim();
    if (!name) return;
    STATE.promoEditorItems.push({
      id: null,
      name,
      price: Math.max(0, Number(priceEl?.value || 0)),
      duration: Math.max(5, Number(durEl?.value || 20)),
    });
    nameEl.value = '';
    if (priceEl) priceEl.value = '';
    if (durEl) durEl.value = '';
    renderPromoSelectedItems();
    recalcPromoTotalsFromItems();
    updatePromoLivePreview();
  });

  document.getElementById('promoSetCurrentMonthBtn')?.addEventListener('click', () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const first = `${y}-${String(m + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(y, m + 1, 0).getDate();
    const last = `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    document.getElementById('promoValidFromInput').value = first;
    document.getElementById('promoValidUntilInput').value = last;
    const mlInput = document.getElementById('promoMonthLabelInput');
    if (mlInput && !mlInput.value.trim()) {
      mlInput.value = `${MONTHS_IT[m]} ${y}`;
    }
    updatePromoLivePreview();
  });

  [
    'promoTitleInput',
    'promoBadgeInput',
    'promoMonthLabelInput',
    'promoDescInput',
    'promoOriginalPriceInput',
    'promoPriceInput',
    'promoDurationInput',
    'promoValidFromInput',
    'promoValidUntilInput',
    'promoSortOrderInput',
    'promoActiveCheck',
    'promoFeaturedCheck',
    'promoHeroCheck',
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', updatePromoLivePreview);
    el.addEventListener('change', updatePromoLivePreview);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('promoFormAlert');
    if (alertEl) alertEl.hidden = true;
    const draft = readPromoFormDraft();
    try {
      const res = await apiFetch('admin/promotions', {
        method: 'POST',
        body: JSON.stringify({
          action: draft.id ? 'update' : 'create',
          id: draft.id || undefined,
          title: draft.title,
          badge_text: draft.badge_text,
          month_label: draft.month_label,
          description: draft.description,
          services: draft.services,
          original_price: draft.original_price,
          promo_price: draft.promo_price,
          duration_minutes: draft.duration_minutes,
          valid_from: draft.valid_from,
          valid_until: draft.valid_until,
          sort_order: draft.sort_order,
          active: draft.active === 1,
          featured: draft.featured === 1,
          show_on_hero: draft.show_on_hero === 1,
        }),
      });
      await loadPromotions();
      renderPromotionsView();
      renderMessagesView();
      await loadInsights();
      renderInsightsView();
      if (res?.promotion) loadPromoIntoEditor(res.promotion);
      showAgendaToast(draft.id ? 'Promozione aggiornata e sincronizzata sul sito ✓' : 'Promozione pubblicata sul sito vetrina ✓');
    } catch (err) {
      if (alertEl) {
        alertEl.hidden = false;
        alertEl.textContent = err.message || 'Errore salvataggio promozione.';
      }
    }
  });
}

function renderPromotionsView() {
  const kpiStrip = document.getElementById('promoKpiStrip');
  const listBox = document.getElementById('promoListContainer');
  if (!listBox) return;

  const todayIso = toIsoDate(new Date());
  const promos = STATE.promotions || [];
  const activePromos = promos.filter((p) => getPromotionComputedStatus(p, todayIso) === 'active');
  const heroPromo = activePromos.find((p) => Number(p.show_on_hero) === 1);
  const monthBookings = Number(STATE.insights?.summary?.month_promo_bookings_count || 0);

  if (kpiStrip) {
    kpiStrip.innerHTML = `
      <div class="insight-kpi-card"><span class="kpi-label">Promo Attive Vetrina</span><strong>${activePromos.length}</strong></div>
      <div class="insight-kpi-card"><span class="kpi-label">Totale Configurate</span><strong>${promos.length}</strong></div>
      <div class="insight-kpi-card"><span class="kpi-label">Prenotazioni Promo (Mese)</span><strong>${monthBookings}</strong></div>
      <div class="insight-kpi-card"><span class="kpi-label">In Evidenza Hero</span><strong>${heroPromo ? escapeHtml(heroPromo.title) : 'Standard'}</strong></div>
    `;
  }

  if (promos.length === 0) {
    listBox.innerHTML =
      '<div style="padding:22px;text-align:center;" class="muted-text">Nessuna promozione configurata. Crea la prima promozione del mese usando il modulo a sinistra!</div>';
    return;
  }

  const statusMeta = {
    active: { label: 'Attiva Vetrina', cls: 'badge-confirmed' },
    scheduled: { label: 'Programmata', cls: 'badge-pending' },
    expired: { label: 'Scaduta', cls: 'badge-cancelled' },
    inactive: { label: 'Disattivata', cls: 'badge-cancelled' },
  };

  listBox.innerHTML = `<div class="promo-admin-list">${promos
    .map((p) => {
      const st = getPromotionComputedStatus(p, todayIso);
      const stInfo = statusMeta[st] || statusMeta.inactive;
      const orig = Number(p.original_price || 0);
      const val = Number(p.promo_price || 0);
      const pct = orig > val && orig > 0 ? Math.round(((orig - val) / orig) * 100) : 0;
      const validityTxt =
        p.valid_from || p.valid_until
          ? `${p.valid_from ? formatShortItDate(p.valid_from) : '...'} → ${p.valid_until ? formatShortItDate(p.valid_until) : '...'}`
          : 'Sempre valida finché attiva';
      return `
        <div class="promo-admin-row ${st !== 'active' ? 'is-inactive' : ''}">
          <div style="flex:1;min-width:210px;">
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:4px;">
              <span class="status-badge ${stInfo.cls}">${stInfo.label}</span>
              ${Number(p.featured) === 1 ? '<span class="status-badge badge-pending">♡ In Evidenza</span>' : ''}
              ${Number(p.show_on_hero) === 1 ? '<span class="status-badge badge-confirmed">⭐ Hero Home</span>' : ''}
              ${pct > 0 ? `<span class="status-badge badge-confirmed">-${pct}%</span>` : ''}
            </div>
            <strong>${escapeHtml(p.title)}</strong>
            <div class="muted-text" style="font-size:0.78rem;margin-top:2px;">
              ${orig > val ? `<del>${formatPromoEuroAmount(orig)} €</del> → ` : ''}<strong>${formatPromoEuroAmount(val)} €</strong> • ${Number(p.duration_minutes || 60)} min • ${escapeHtml(validityTxt)}
            </div>
            ${p.services && p.services.length > 0 ? `<div class="muted-text" style="font-size:0.74rem;margin-top:2px;">Include: ${p.services.map((s) => escapeHtml(s.name)).join(' + ')}</div>` : ''}
          </div>
          <div class="promo-admin-row-actions">
            <button type="button" class="btn-outline-sm btn-xs promo-toggle-btn" data-id="${p.id}">
              ${Number(p.active) === 1 ? '⏸ Disattiva' : '▶ Attiva'}
            </button>
            <button type="button" class="btn-outline-sm btn-xs promo-sync-agenda-btn" data-id="${p.id}" title="Applica il prezzo promo agli appuntamenti futuri corrispondenti in Agenda">🔄 Applica Agenda</button>
            <button type="button" class="btn-outline-sm btn-xs promo-edit-btn" data-id="${p.id}">✏️ Modifica</button>
            <button type="button" class="btn-outline-sm btn-xs promo-wa-broadcast-btn" data-id="${p.id}" title="Prepara messaggio WhatsApp promo">📣 WA</button>
            <button type="button" class="btn-outline-sm btn-xs promo-del-btn" data-id="${p.id}" title="Elimina">✕</button>
          </div>
        </div>
      `;
    })
    .join('')}</div>`;

  listBox.querySelectorAll('.promo-sync-agenda-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const p = (STATE.promotions || []).find((item) => Number(item.id) === Number(btn.dataset.id));
      if (!p) return;
      if (Number(p.active) !== 1) {
        showAgendaToast('Attiva prima la promozione per applicarla agli appuntamenti futuri', 'error');
        return;
      }
      const todayIso = getRomeToday();
      const endDt = new Date();
      endDt.setDate(endDt.getDate() + 180);
      const endIso = `${endDt.getFullYear()}-${String(endDt.getMonth() + 1).padStart(2, '0')}-${String(endDt.getDate()).padStart(2, '0')}`;
      btn.disabled = true;
      try {
        const res = await apiFetch(`admin/appointments?start_date=${todayIso}&end_date=${endIso}`, { method: 'GET' });
        const upcoming = (res.appointments || []).filter(
          (a) => a.status !== 'cancelled' && a.status !== 'completed' && String(a.appointment_date || '') >= todayIso
        );
        const promoCatalogIds = (p.services || [])
          .map((s) => String(s?.id || '').trim())
          .filter((id) => id && !id.startsWith('custom-'));
        const promoServiceNames = (p.services || [])
          .map((s) => String(s?.name || '').trim().toLowerCase())
          .filter(Boolean);

        let updatedCount = 0;
        for (const appt of upcoming) {
          const d = String(appt.appointment_date || '');
          if (p.valid_from && d < String(p.valid_from)) continue;
          if (p.valid_until && d > String(p.valid_until)) continue;

          const parsed = parseAppointmentServices(appt);
          const alreadyPromoLinked = parsed.some((s) => s && Number(s.promo_id) === Number(p.id));
          const apptCatalogIds = new Set(parsed.map((s) => String(s?.id || '').trim()).filter(Boolean));
          const allCatalogIdsPresent = promoCatalogIds.length > 0 && promoCatalogIds.every((id) => apptCatalogIds.has(id));
          const normSummary = String(appt.services_summary || '').trim().toLowerCase();
          const allNamesInSummary = promoServiceNames.length > 0 && promoServiceNames.every((n) => normSummary.includes(n));

          if (!alreadyPromoLinked && !allCatalogIdsPresent && !allNamesInSummary) continue;

          const includedSet = new Set(promoCatalogIds);
          const extraItems = parsed.filter(
            (s) => s && !s.is_promotion && Number(s.promo_id || 0) !== Number(p.id) && !includedSet.has(String(s.id || '').trim())
          );
          const extraPrice = Math.round(extraItems.reduce((sum, s) => sum + Number(s.price || 0), 0) * 100) / 100;
          const extraDur = extraItems.reduce((sum, s) => sum + Number(s.duration || 0), 0);
          const targetTotal = Math.round((Number(p.promo_price || 0) + extraPrice) * 100) / 100;
          const targetDur = Math.max(10, Number(p.duration_minutes || 60) + extraDur);
          const targetSummary = extraItems.length > 0
            ? `Promo: ${p.title} + ${extraItems.map((s) => s.name).filter(Boolean).join(' + ')}`
            : `Promo: ${p.title}`;

          if (alreadyPromoLinked && Math.abs(Number(appt.total_price || 0) - targetTotal) < 0.01 && Number(appt.duration_minutes || 0) === targetDur) {
            continue;
          }

          const nextServices = [
            {
              id: `promo-${p.id}`,
              is_promotion: true,
              promo_id: Number(p.id),
              name: `Promo: ${p.title}`,
              price: Number(p.promo_price || 0),
              original_price: Number(p.original_price || 0),
              duration: Number(p.duration_minutes || 60),
              included_services: p.services || [],
            },
            ...extraItems,
          ];

          await apiFetch('admin/appointments', {
            method: 'POST',
            body: JSON.stringify({
              action: 'update',
              id: appt.id,
              appointment_date: appt.appointment_date,
              start_time: String(appt.start_time || '').slice(0, 5),
              duration_minutes: targetDur,
              operator_id: appt.operator_id || undefined,
              services: nextServices,
              services_summary: targetSummary,
              total_price: targetTotal,
              status: appt.status,
              notes: appt.notes || '',
            }),
          });
          updatedCount += 1;
        }

        if (updatedCount > 0) {
          await Promise.all([loadAppointments(), loadInsights()]);
          updateKpis();
          renderCalendar();
          showAgendaToast(`Aggiornati ${updatedCount} appuntamenti futuri in Agenda con la promo ✓`);
        } else {
          showAgendaToast('Nessun appuntamento futuro corrispondente da aggiornare');
        }
      } catch (err) {
        showAgendaToast(err.message || 'Errore sincronizzazione agenda', 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });

  listBox.querySelectorAll('.promo-edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = (STATE.promotions || []).find((item) => Number(item.id) === Number(btn.dataset.id));
      if (p) {
        loadPromoIntoEditor(p);
        document.getElementById('promoTitleInput')?.focus();
      }
    });
  });

  listBox.querySelectorAll('.promo-toggle-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await apiFetch('admin/promotions', {
        method: 'POST',
        body: JSON.stringify({ action: 'toggle_active', id: Number(btn.dataset.id) }),
      });
      await loadPromotions();
      renderPromotionsView();
      renderMessagesView();
      showAgendaToast('Stato promozione aggiornato sul sito ✓');
    });
  });

  listBox.querySelectorAll('.promo-wa-broadcast-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = (STATE.promotions || []).find((item) => Number(item.id) === Number(btn.dataset.id));
      switchAdminView('messages');
      const tplSel = document.getElementById('msgTemplateSelect');
      if (tplSel && [...tplSel.options].some((o) => o.value === 'promo_monthly')) {
        tplSel.value = 'promo_monthly';
      }
      const previewEl = document.getElementById('msgPreviewText');
      if (previewEl && p) {
        const cliSel = document.getElementById('msgClientSelect');
        const client = (STATE.clients || []).find((c) => Number(c.id) === Number(cliSel?.value));
        const orig = Number(p.original_price || 0);
        const val = Number(p.promo_price || 0);
        const sconto = orig > val && orig > 0 ? `(invece di ${orig.toFixed(0)} €, -${Math.round(((orig - val) / orig) * 100)}%)` : '';
        previewEl.value = renderMessageTemplate('promo_monthly', {
          nome: client ? client.full_name : 'Cliente',
          promo_titolo: p.title,
          promo_prezzo: `${val.toFixed(0)} €`,
          promo_listino: `${orig.toFixed(0)} €`,
          promo_sconto: sconto,
          promo_descrizione: p.description || '',
        });
      }
      showAgendaToast('Messaggio promo pronto in Centro Messaggi');
    });
  });

  listBox.querySelectorAll('.promo-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = 'Conferma';
        setTimeout(() => {
          if (btn.isConnected) {
            btn.dataset.armed = '0';
            btn.textContent = '✕';
          }
        }, 3000);
        return;
      }
      await apiFetch('admin/promotions', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete', id: Number(btn.dataset.id) }),
      });
      if (Number(document.getElementById('promoEditIdInput')?.value || 0) === Number(btn.dataset.id)) {
        resetPromoEditorForm();
      }
      await loadPromotions();
      renderPromotionsView();
      renderMessagesView();
      showAgendaToast('Promozione eliminata');
    });
  });
}

/* ==========================================================================
   PAYMENTS, CASSA & STRIPE SETTINGS CONTROLLER
   ========================================================================== */
async function loadPaymentsData(methodFilter = STATE.paymentMethodFilter) {
  try {
    const q = new URLSearchParams();
    if (methodFilter) q.set('method', methodFilter);
    const data = await apiFetch(`admin/payments${q.toString() ? `?${q.toString()}` : ''}`, {
      method: 'GET',
      silentLoader: true,
    });
    STATE.paymentSettings = data.settings || null;
    STATE.paymentWebhookUrl = data.webhook_url || '';
    STATE.paymentPaypalWebhookUrl = data.paypal_webhook_url || '';
    STATE.paymentSummary = data.summary || null;
    STATE.paymentTransactions = data.transactions || [];
  } catch (err) {
    console.warn('[Admin Payments] load skipped:', err?.message || err);
  }
}

async function recordQuickAppointmentPayment(appt, method) {
  if (!appt) return;
  try {
    const total = Number(appt.total_price || 0);
    await apiFetch('admin/appointments', {
      method: 'POST',
      body: JSON.stringify({
        action: 'record_payment',
        id: Number(appt.id),
        payment_method: method,
        payment_status: 'paid',
        paid_amount: total,
        confirm_appointment: true,
        transaction_notes: `Incassato in agenda (${PAYMENT_METHOD_LABELS[method] || method})`,
      }),
    });
    await refreshAllData();
    showAgendaToast(`Incasso ${formatPromoEuroAmount(total)} € registrato (${PAYMENT_METHOD_LABELS[method] || method}) ✓`);
  } catch (err) {
    showAgendaToast(err.message || 'Errore registrazione incasso', 'error');
  }
}

function renderAppointmentPaymentHistory(appointmentId) {
  const box = document.getElementById('apptPaymentHistoryBox');
  if (!box) return;
  const rows = (STATE.paymentTransactions || []).filter((t) => Number(t.appointment_id) === Number(appointmentId));
  if (rows.length === 0) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  box.hidden = false;
  box.innerHTML = `
    <div style="font-weight:700;margin-bottom:4px;color:var(--ink);">Movimenti registrati (${rows.length})</div>
    ${rows
      .map((t) => {
        const isRefund = t.direction === 'refund';
        const sign = isRefund ? '-' : '+';
        const clr = isRefund ? '#91384a' : '#166534';
        const mLbl = PAYMENT_METHOD_LABELS[t.payment_method] || t.payment_method;
        return `
          <div class="appt-pay-history-row">
            <span>${escapeHtml(String(t.created_at || '').slice(0, 16))} • ${escapeHtml(mLbl)}${t.notes ? ` — ${escapeHtml(t.notes)}` : ''}</span>
            <strong style="color:${clr};">${sign}${formatPromoEuroAmount(t.amount)} €</strong>
          </div>
        `;
      })
      .join('')}
  `;
}

function renderPaymentSettingsPanel() {
  const s = STATE.paymentSettings;
  const sum = STATE.paymentSummary || {};
  const badgeEl = document.getElementById('stripeSettingsStatusBadge');
  if (badgeEl && s) {
    if (s.stripe_ready) {
      badgeEl.className = 'status-badge badge-confirmed';
      badgeEl.textContent = s.stripe_mode === 'live' ? 'Stripe LIVE ✓' : 'Stripe TEST ✓';
    } else if (s.stripe_enabled) {
      badgeEl.className = 'status-badge badge-pending';
      badgeEl.textContent = 'Mancano Chiavi Stripe';
    } else {
      badgeEl.className = 'status-badge badge-pending';
      badgeEl.textContent = 'Solo In Studio';
    }
  }

  if (s) {
    const enabledCheck = document.getElementById('stripeEnabledCheck');
    const modeSel = document.getElementById('stripeModeSelect');
    const pkInput = document.getElementById('stripePublishableKeyInput');
    const skHint = document.getElementById('stripeSecretKeyHint');
    const whHint = document.getElementById('stripeWebhookSecretHint');
    const allowStudio = document.getElementById('stripeAllowStudioCheck');
    const allowFull = document.getElementById('stripeAllowFullCheck');
    const autoConfirm = document.getElementById('stripeAutoConfirmCheck');
    const whUrlInput = document.getElementById('stripeWebhookUrlInput');

    if (enabledCheck) enabledCheck.checked = Boolean(s.stripe_enabled);
    if (modeSel) modeSel.value = s.stripe_mode === 'live' ? 'live' : 'test';
    if (pkInput) pkInput.value = s.stripe_publishable_key || '';
    if (skHint) {
      skHint.textContent = s.has_secret_key
        ? `Chiave salvata in sicurezza (${s.stripe_secret_key_masked})`
        : 'Nessuna Stripe Secret Key salvata';
    }
    if (whHint) {
      whHint.textContent = s.has_webhook_secret
        ? `Webhook Secret salvato (${s.stripe_webhook_secret_masked})`
        : 'Webhook Secret non configurato';
    }
    if (allowStudio) allowStudio.checked = s.allow_pay_in_studio !== false;
    if (allowFull) allowFull.checked = s.allow_online_full !== false;
    if (autoConfirm) autoConfirm.checked = s.auto_confirm_on_paid !== false;
    if (whUrlInput) whUrlInput.value = STATE.paymentWebhookUrl || `${window.location.origin}/api/webhooks/stripe`;
  }

  const ppBadgeEl = document.getElementById('paypalSettingsStatusBadge');
  if (ppBadgeEl && s) {
    if (s.paypal_ready) {
      ppBadgeEl.className = 'status-badge badge-confirmed';
      ppBadgeEl.textContent = s.paypal_mode === 'live' ? 'PayPal LIVE ✓' : 'PayPal SANDBOX ✓';
    } else if (s.paypal_enabled) {
      ppBadgeEl.className = 'status-badge badge-pending';
      ppBadgeEl.textContent = 'Mancano Chiavi PayPal';
    } else {
      ppBadgeEl.className = 'status-badge badge-pending';
      ppBadgeEl.textContent = 'Solo In Studio';
    }
  }

  if (s) {
    const ppEnabled = document.getElementById('paypalEnabledCheck');
    const ppMode = document.getElementById('paypalModeSelect');
    const ppCid = document.getElementById('paypalClientIdInput');
    const ppSecHint = document.getElementById('paypalSecretHint');
    const ppWhId = document.getElementById('paypalWebhookIdInput');
    const ppWhUrl = document.getElementById('paypalWebhookUrlInput');

    if (ppEnabled) ppEnabled.checked = Boolean(s.paypal_enabled);
    if (ppMode) ppMode.value = s.paypal_mode === 'live' ? 'live' : 'sandbox';
    if (ppCid) ppCid.value = s.paypal_client_id || '';
    if (ppSecHint) {
      ppSecHint.textContent = s.has_paypal_client_secret
        ? `Client Secret salvato (${s.paypal_client_secret_masked})`
        : 'Nessun Client Secret PayPal salvato';
    }
    if (ppWhId) ppWhId.value = s.paypal_webhook_id || '';
    if (ppWhUrl) ppWhUrl.value = STATE.paymentPaypalWebhookUrl || `${window.location.origin}/api/webhooks/paypal`;
  }

  const elToday = document.getElementById('paySumToday');
  const elWeek = document.getElementById('paySumWeek');
  const elMonth = document.getElementById('paySumMonth');
  const elMonthTaxes = document.getElementById('paySumMonthTaxes');
  const elMonthTaxesLbl = document.getElementById('paySumMonthTaxesLabel');
  const elMonthNetReal = document.getElementById('paySumMonthNetReal');
  const elOut = document.getElementById('paySumOutstanding');
  if (elToday) elToday.textContent = `${formatPromoEuroAmount(sum.today_collected || 0)} €`;
  if (elWeek) elWeek.textContent = `${formatPromoEuroAmount(sum.week_collected || 0)} €`;
  if (elMonth) elMonth.textContent = `${formatPromoEuroAmount(sum.month_collected || 0)} €`;
  if (elMonthTaxesLbl) {
    elMonthTaxesLbl.textContent = `Tasse Stato Mese (${Number(sum.tax_rate_pct ?? 15)}% su ${Number(sum.profitability_coeff_pct ?? 67)}%)`;
  }
  if (elMonthTaxes) elMonthTaxes.textContent = `-${formatPromoEuroAmount(sum.month_total_state_outflow ?? sum.month_estimated_taxes ?? 0)} €`;
  if (elMonthNetReal) {
    const netVal = Number(sum.month_net_real ?? 0);
    elMonthNetReal.textContent = `${netVal >= 0 ? '+' : ''}${formatPromoEuroAmount(netVal)} €`;
    elMonthNetReal.style.color = netVal >= 0 ? '#166534' : '#91384a';
  }
  if (elOut) elOut.textContent = `${formatPromoEuroAmount(sum.outstanding_total || 0)} €`;

  renderPaymentsLedger();
}

function renderPaymentsLedger() {
  const container = document.getElementById('paymentsLedgerContainer');
  if (!container) return;
  const txs = STATE.paymentTransactions || [];
  if (txs.length === 0) {
    container.innerHTML = `<div class="muted-text" style="padding:18px;text-align:center;">Nessun movimento cassa o pagamento online ancora registrato.</div>`;
    return;
  }

  const rowsHtml = txs
    .map((tx) => {
      const isRefund = tx.direction === 'refund';
      const amtColor = isRefund ? '#91384a' : '#166534';
      const sign = isRefund ? '-' : '+';
      const mLabel = PAYMENT_METHOD_LABELS[tx.payment_method] || tx.payment_method;
      return `
        <tr>
          <td>${escapeHtml(String(tx.created_at || '').slice(0, 16))}</td>
          <td>
            <strong>${escapeHtml(tx.client_name || 'Cassa Studio')}</strong>
            ${tx.booking_code ? `<br /><span style="font-size:0.72rem;color:var(--ink-muted);">${escapeHtml(tx.booking_code)}</span>` : ''}
          </td>
          <td>${escapeHtml(tx.notes || tx.services_summary || 'Movimento cassa')}</td>
          <td><span class="status-badge badge-confirmed">${escapeHtml(mLabel)}</span></td>
          <td>${isRefund ? 'Rimborso' : 'Incasso'}</td>
          <td style="text-align:right;font-weight:700;color:${amtColor};">${sign}${formatPromoEuroAmount(tx.amount)} €</td>
          <td style="text-align:right;white-space:nowrap;">
            <button type="button" class="btn-outline-sm js-edit-pay-tx-btn" data-id="${tx.id}" title="Modifica movimento">✎ Modifica</button>
            <button type="button" class="btn-outline-sm js-del-pay-tx-btn" data-id="${tx.id}" title="Elimina movimento" style="color:#a12a2e;border-color:#e0b5b5;">🗑</button>
          </td>
        </tr>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="list-appts-wrap">
      <table class="admin-table pay-ledger-table">
        <thead>
          <tr>
            <th>Data &amp; Ora</th>
            <th>Cliente</th>
            <th>Dettaglio</th>
            <th>Metodo</th>
            <th>Tipo</th>
            <th style="text-align:right;">Importo</th>
            <th style="text-align:right;">Azioni</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;

  container.querySelectorAll('.js-edit-pay-tx-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tx = (STATE.paymentTransactions || []).find((t) => Number(t.id) === Number(btn.dataset.id));
      if (tx) openPaymentTxModal(tx);
    });
  });

  container.querySelectorAll('.js-del-pay-tx-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.id);
      const tx = (STATE.paymentTransactions || []).find((t) => Number(t.id) === id);
      if (!tx) return;
      const label = `${tx.direction === 'refund' ? '-' : '+'}${formatPromoEuroAmount(tx.amount)} € (${PAYMENT_METHOD_LABELS[tx.payment_method] || tx.payment_method})`;
      if (!confirm(`Eliminare il movimento di cassa ${label}? Se collegato a un appuntamento, il saldo verrà ricalcolato automaticamente.`)) {
        return;
      }
      btn.disabled = true;
      try {
        await apiFetch('admin/payments/transactions', {
          method: 'POST',
          body: JSON.stringify({ action: 'delete', id }),
        });
        await refreshAllData();
        showAgendaToast('Movimento di incasso eliminato ✓');
      } catch (err) {
        showAgendaToast(err.message || 'Errore eliminazione movimento', 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
}

function toDatetimeLocalInput(rawStr) {
  const s = String(rawStr || '').trim().replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return s.slice(0, 16);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function openPaymentTxModal(tx = null) {
  const modal = document.getElementById('paymentTxModal');
  if (!modal) return;
  const titleEl = document.getElementById('paymentTxModalTitle');
  const idEl = document.getElementById('payTxIdInput');
  const dirEl = document.getElementById('payTxDirectionSelect');
  const amtEl = document.getElementById('payTxAmountInput');
  const methEl = document.getElementById('payTxMethodSelect');
  const dateEl = document.getElementById('payTxDateInput');
  const notesEl = document.getElementById('payTxNotesInput');
  const delBtn = document.getElementById('deletePayTxBtn');
  const alertEl = document.getElementById('payTxAlert');
  if (alertEl) alertEl.hidden = true;

  if (tx) {
    if (titleEl) titleEl.textContent = `Modifica Movimento #${tx.id}`;
    if (idEl) idEl.value = String(tx.id);
    if (dirEl) dirEl.value = tx.direction === 'refund' ? 'refund' : 'payment';
    if (amtEl) amtEl.value = Number(tx.amount || 0).toFixed(2);
    if (methEl) methEl.value = tx.payment_method || 'contanti';
    if (dateEl) dateEl.value = toDatetimeLocalInput(tx.created_at);
    if (notesEl) notesEl.value = tx.notes || tx.services_summary || '';
    if (delBtn) delBtn.hidden = false;
  } else {
    if (titleEl) titleEl.textContent = 'Nuovo Incasso / Movimento Cassa';
    if (idEl) idEl.value = '';
    if (dirEl) dirEl.value = 'payment';
    if (amtEl) amtEl.value = '';
    if (methEl) methEl.value = 'contanti';
    if (dateEl) dateEl.value = toDatetimeLocalInput('');
    if (notesEl) notesEl.value = '';
    if (delBtn) delBtn.hidden = true;
  }

  modal.classList.add('open');
  amtEl?.focus();
}

async function loadInboxData({ silentLoader = false } = {}) {
  try {
    const data = await apiFetch('admin/inbox', { method: 'GET', silentLoader });
    STATE.inboxItems = Array.isArray(data.items) ? data.items : [];
    STATE.inboxCounts = data.counts || { total: 0, unread: 0, pending: 0, website: 0, badge: 0 };
    updateInboxBadge();
  } catch (err) {
    console.warn('[Admin Inbox] load skipped:', err?.message || err);
  }
}

function updateInboxBadge() {
  const c = STATE.inboxCounts || { total: 0, unread: 0, pending: 0, website: 0, badge: 0 };
  const navBadge = document.getElementById('inboxNavBadge');
  const badgeVal = Number(c.badge || 0);
  if (navBadge) {
    navBadge.textContent = badgeVal > 99 ? '99+' : String(badgeVal);
    navBadge.hidden = badgeVal <= 0;
  }
  const elAll = document.getElementById('inboxCountAll');
  const elUnread = document.getElementById('inboxCountUnread');
  const elPending = document.getElementById('inboxCountPending');
  if (elAll) elAll.textContent = String(c.total || 0);
  if (elUnread) elUnread.textContent = String(c.unread || 0);
  if (elPending) elPending.textContent = String(c.pending || 0);
}

async function markInboxItemReadState(action, id = 0) {
  const res = await apiFetch('admin/inbox/read', {
    method: 'POST',
    silentLoader: true,
    body: JSON.stringify(id > 0 ? { action, id } : { action }),
  });
  STATE.inboxItems = Array.isArray(res.items) ? res.items : STATE.inboxItems;
  STATE.inboxCounts = res.counts || STATE.inboxCounts;
  updateInboxBadge();
  renderInboxView();
}

function renderInboxView() {
  updateInboxBadge();
  const container = document.getElementById('inboxListContainer');
  if (!container) return;

  const filter = STATE.inboxFilter || 'all';
  const q = String(document.getElementById('inboxSearchInput')?.value || '')
    .trim()
    .toLowerCase();

  document.querySelectorAll('#inboxFilterPills .inbox-filter-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.inboxFilter === filter);
  });

  const filtered = (STATE.inboxItems || []).filter((item) => {
    if (filter === 'unread' && !item.is_unread) return false;
    if (filter === 'pending' && item.status !== 'pending') return false;
    if (q) {
      const hay = `${item.client_name} ${item.client_phone} ${item.services_summary} ${item.booking_code} ${item.notes} ${item.appointment_date}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    const emptyMsg =
      filter === 'unread'
        ? 'Nessuna nuova prenotazione non letta dal sito. Tutto aggiornato! ✨'
        : filter === 'pending'
        ? 'Nessuna richiesta dal sito in attesa di conferma. ✓'
        : 'Casella di posta vuota — qui appariranno in tempo reale solo le nuove prenotazioni ricevute dal sito.';
    container.innerHTML = `<div class="muted-text" style="padding:26px;text-align:center;">${emptyMsg}</div>`;
    return;
  }

  container.innerHTML = filtered
    .map((item) => {
      const statusBadgeCls =
        item.status === 'pending'
          ? 'badge-pending'
          : item.status === 'confirmed'
          ? 'badge-confirmed'
          : item.status === 'cancelled'
          ? 'badge-cancelled'
          : 'badge-completed';
      const statusLbl = STATUS_LABELS[item.status] || item.status;
      const payLbl =
        item.payment_status === 'paid'
          ? `✓ Pagato (${PAYMENT_METHOD_LABELS[item.payment_method] || item.payment_method})`
          : item.payment_status === 'partial'
          ? `◐ Acconto ${formatPromoEuroAmount(item.paid_amount)} €`
          : 'Da saldare in studio';
      const receivedTxt = item.created_at ? String(item.created_at).slice(0, 16).replace('T', ' ') : '';
      const apptDateLabel = item.appointment_date ? formatShortItDate(item.appointment_date) : '';
      const rowCls = [
        'inbox-row',
        item.is_unread ? 'is-unread' : '',
        item.status === 'pending' ? 'is-pending' : '',
      ]
        .filter(Boolean)
        .join(' ');

      return `
        <article class="${rowCls}" data-inbox-id="${item.id}">
          <div class="inbox-row-top">
            <div class="inbox-row-title-wrap">
              ${item.is_unread ? '<span class="inbox-unread-dot" title="Non letta"></span>' : ''}
              <span class="inbox-row-subject">${escapeHtml(item.subject)} — ${escapeHtml(item.client_name)}</span>
              <span class="inbox-source-pill ${item.is_public ? '' : 'is-studio'}">${item.is_public ? '🌐 Dal Sito' : '🗓️ Agenda'}</span>
              <span class="status-badge ${statusBadgeCls}">${escapeHtml(statusLbl)}</span>
            </div>
            <span class="inbox-row-time">Ricevuta: ${escapeHtml(receivedTxt)}</span>
          </div>
          <div class="inbox-row-meta">
            <span>📅 <strong>${escapeHtml(apptDateLabel)}</strong> alle <strong>${escapeHtml(item.start_time)}</strong> (${item.duration_minutes}m)</span>
            <span>💅 ${escapeHtml(item.services_summary)}</span>
            <span>💶 <strong>${formatPromoEuroAmount(item.total_price)} €</strong> • ${escapeHtml(payLbl)}</span>
            <span>👩‍🎨 ${escapeHtml(item.operator_name)}</span>
            ${item.client_phone ? `<span>📞 ${escapeHtml(item.client_phone)}</span>` : ''}
            ${item.booking_code ? `<span style="color:var(--ink-muted);">#${escapeHtml(item.booking_code)}</span>` : ''}
          </div>
          ${item.notes ? `<div class="inbox-row-note">📝 ${escapeHtml(item.notes)}</div>` : ''}
          <div class="inbox-row-actions">
            ${
              item.status === 'pending'
                ? `<button type="button" class="btn-primary-admin js-inbox-confirm-btn" data-id="${item.id}">✓ Conferma</button>`
                : ''
            }
            <button type="button" class="btn-outline-sm js-inbox-agenda-btn" data-id="${item.id}" data-date="${escapeHtml(item.appointment_date)}">📅 Vedi in Agenda</button>
            <button type="button" class="btn-outline-sm js-inbox-open-btn" data-id="${item.id}">✎ Apri Scheda</button>
            ${
              item.client_phone
                ? `<button type="button" class="btn-outline-sm js-inbox-wa-btn" data-id="${item.id}">💬 WhatsApp</button>`
                : ''
            }
            <button type="button" class="btn-outline-sm js-inbox-toggle-read-btn" data-id="${item.id}" data-unread="${item.is_unread ? '1' : '0'}">${
              item.is_unread ? '✓ Segna letta' : '● Segna non letta'
            }</button>
          </div>
        </article>
      `;
    })
    .join('');

  container.querySelectorAll('.js-inbox-confirm-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.id);
      btn.disabled = true;
      try {
        await apiFetch('admin/appointments', {
          method: 'POST',
          body: JSON.stringify({ action: 'update_status', id, status: 'confirmed' }),
        });
        await markInboxItemReadState('mark_read', id);
        await refreshAllData();
        showAgendaToast('Appuntamento confermato ✓');
      } catch (err) {
        showAgendaToast(err.message || 'Errore conferma appuntamento', 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });

  container.querySelectorAll('.js-inbox-agenda-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.id);
      const dateStr = btn.dataset.date || '';
      markInboxItemReadState('mark_read', id).catch(() => {});
      switchAdminView('agenda');
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        jumpAgendaToDate(parseIsoDate(dateStr));
      }
    });
  });

  container.querySelectorAll('.js-inbox-open-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.id);
      const item = (STATE.inboxItems || []).find((x) => Number(x.id) === id);
      markInboxItemReadState('mark_read', id).catch(() => {});
      let appt = (STATE.appointments || []).find((a) => Number(a.id) === id);
      if (!appt && item && item.appointment_date) {
        await loadAppointments({ startDate: item.appointment_date, endDate: item.appointment_date, silentLoader: true });
        appt = (STATE.appointments || []).find((a) => Number(a.id) === id) || item;
      }
      openAppointmentModal(appt || item);
    });
  });

  container.querySelectorAll('.js-inbox-wa-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.id);
      const item = (STATE.inboxItems || []).find((x) => Number(x.id) === id);
      if (!item || !item.client_phone) return;
      btn.disabled = true;
      try {
        await sendWhatsAppViaBusinessOrFallback({
          clientId: item.client_id || null,
          appointmentId: item.id,
          recipientPhone: item.client_phone,
          recipientName: item.client_name,
          templateCode: 'booking_confirmed',
          vars: {
            nome: item.client_name,
            data: formatShortItDate(item.appointment_date),
            ora: item.start_time,
            trattamenti: item.services_summary,
            servizi: item.services_summary,
            operatore: item.operator_name,
            codice: item.booking_code,
          },
          triggerSource: 'manual',
        });
        markInboxItemReadState('mark_read', id).catch(() => {});
      } catch (err) {
        showAgendaToast(err.message || 'Errore apertura WhatsApp', 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });

  container.querySelectorAll('.js-inbox-toggle-read-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.id);
      const isUnread = btn.dataset.unread === '1';
      btn.disabled = true;
      try {
        await markInboxItemReadState(isUnread ? 'mark_read' : 'mark_unread', id);
      } catch (err) {
        showAgendaToast(err.message || 'Errore aggiornamento notifica', 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
}

function addMinutesToTimeStr(hhmm, deltaMin) {
  const base = parseTimeToMinutes(hhmm || '13:00');
  const next = Math.min(23 * 60 + 45, Math.max(0, base + Number(deltaMin || 0)));
  return minutesToTimeStr(next);
}

async function deleteCalendarBusyBlock(absId) {
  const abs = (STATE.absences || []).find((a) => Number(a.id) === Number(absId));
  const label = abs
    ? `${abs.start_date}${abs.start_time && abs.end_time ? ` (${abs.start_time.slice(0, 5)}–${abs.end_time.slice(0, 5)})` : ' (Tutto il giorno)'}`
    : `#${absId}`;
  if (!confirm(`Rimuovere il blocco "${label}" e riaprire la fascia alle prenotazioni?`)) return;
  try {
    await apiFetch('admin/absences', {
      method: 'POST',
      body: JSON.stringify({ action: 'delete', id: Number(absId) }),
    });
    await refreshAllData();
    showAgendaToast('Blocco orario rimosso: fascia di nuovo prenotabile ✓');
  } catch (err) {
    showAgendaToast(err.message || 'Errore rimozione blocco', 'error');
  }
}

function openBlockTimeModal({ date = '', startTime = '', endTime = '', operatorId = 0 } = {}) {
  const modal = document.getElementById('blockTimeModal');
  if (!modal) return;
  const opSel = document.getElementById('blockOperatorSelect');
  const dateEl = document.getElementById('blockDateInput');
  const endDateEl = document.getElementById('blockEndDateInput');
  const startEl = document.getElementById('blockStartTimeInput');
  const endEl = document.getElementById('blockEndTimeInput');
  const allDayEl = document.getElementById('blockAllDayCheck');
  const notesEl = document.getElementById('blockNotesInput');
  const alertEl = document.getElementById('blockTimeAlert');

  if (alertEl) alertEl.hidden = true;
  const targetDate = date || toIsoDate(STATE.anchorDate || new Date());
  const defaultOp = Number(operatorId || STATE.operatorFilter || STATE.operators[0]?.id || 0);
  if (opSel && defaultOp > 0) opSel.value = String(defaultOp);
  if (dateEl) dateEl.value = targetDate;
  if (endDateEl) endDateEl.value = '';
  const st = startTime || '13:00';
  const en = endTime || addMinutesToTimeStr(st, 60);
  if (startEl) {
    startEl.value = st;
    startEl.disabled = false;
  }
  if (endEl) {
    endEl.value = en;
    endEl.disabled = false;
  }
  if (allDayEl) allDayEl.checked = false;
  if (notesEl) notesEl.value = '';
  modal.classList.add('open');
  startEl?.focus();
}

function initPaymentSettingsControls() {
  // Modal Cassa Quick Presets & Refund
  document.querySelectorAll('[data-pay-quick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const quick = btn.dataset.payQuick;
      const total = Number(document.getElementById('apptPriceInput')?.value || 0) || 0;
      const payStEl = document.getElementById('apptPaymentStatusSelect');
      const payMethodEl = document.getElementById('apptPaymentMethodSelect');
      const payPaidEl = document.getElementById('apptPaidAmountInput');
      if (quick === 'full') {
        if (payStEl) payStEl.value = 'paid';
        if (payPaidEl) payPaidEl.value = total.toFixed(2);
        if (payMethodEl && payMethodEl.value === 'studio') payMethodEl.value = 'contanti';
      } else if (quick === 'deposit') {
        const pct = Number(STATE.paymentSettings?.deposit_percent || 30);
        const dep = Math.round(((total * pct) / 100 + Number.EPSILON) * 100) / 100;
        if (payStEl) payStEl.value = 'partial';
        if (payPaidEl) payPaidEl.value = dep.toFixed(2);
        if (payMethodEl && payMethodEl.value === 'studio') payMethodEl.value = 'contanti';
      } else if (quick === 'unpaid') {
        if (payStEl) payStEl.value = 'unpaid';
        if (payPaidEl) payPaidEl.value = '0';
      }
    });
  });

  document.getElementById('apptPaymentStatusSelect')?.addEventListener('change', (e) => {
    const val = e.target.value;
    const total = Number(document.getElementById('apptPriceInput')?.value || 0) || 0;
    const paidEl = document.getElementById('apptPaidAmountInput');
    const methodEl = document.getElementById('apptPaymentMethodSelect');
    if (val === 'paid' && paidEl && Number(paidEl.value || 0) <= 0 && total > 0) {
      paidEl.value = total.toFixed(2);
      if (methodEl && methodEl.value === 'studio') methodEl.value = 'contanti';
    } else if (val === 'unpaid' && paidEl) {
      paidEl.value = '0';
    }
  });

  document.getElementById('apptRefundBtn')?.addEventListener('click', async () => {
    const id = Number(document.getElementById('apptIdInput')?.value || 0);
    const paid = Number(document.getElementById('apptPaidAmountInput')?.value || 0);
    if (!id || paid <= 0) return;
    const isStripe = Boolean(STATE.currentEditingAppt?.stripe_payment_intent);
    const isPaypal = Boolean(STATE.currentEditingAppt?.paypal_capture_id);
    const providerHint = isStripe ? ' (su Stripe)' : isPaypal ? ' (su PayPal)' : '';
    if (!confirm(`Registrare il rimborso${providerHint} di € ${formatPromoEuroAmount(paid)} per questo appuntamento?`)) return;
    try {
      await apiFetch('admin/payments/refund', {
        method: 'POST',
        body: JSON.stringify({
          appointment_id: id,
          amount: paid,
          call_stripe: isStripe,
          call_paypal: isPaypal,
        }),
      });
      document.getElementById('apptModal')?.classList.remove('open');
      await refreshAllData();
      showAgendaToast('Rimborso registrato correttamente ✓');
    } catch (err) {
      showAgendaToast(err.message || 'Errore registrazione rimborso', 'error');
    }
  });

  const copyWebhookUrlInput = async (inputId, successMsg) => {
    const el = document.getElementById(inputId);
    const val = el?.value || '';
    if (!val) return;
    try {
      await navigator.clipboard.writeText(val);
      showAgendaToast(successMsg);
    } catch {
      el?.select();
      showAgendaToast("Seleziona e copia l'URL manualmente");
    }
  };

  // Stripe Settings Form
  const form = document.getElementById('stripeSettingsForm');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const alertEl = document.getElementById('stripeSettingsAlert');
      const saveBtn = document.getElementById('saveStripeSettingsBtn');
      if (alertEl) alertEl.hidden = true;
      if (saveBtn) saveBtn.disabled = true;

      const payload = {
        stripe_enabled: Boolean(document.getElementById('stripeEnabledCheck')?.checked),
        stripe_mode: document.getElementById('stripeModeSelect')?.value || 'test',
        stripe_publishable_key: (document.getElementById('stripePublishableKeyInput')?.value || '').trim(),
        allow_pay_in_studio: Boolean(document.getElementById('stripeAllowStudioCheck')?.checked),
        allow_online_full: Boolean(document.getElementById('stripeAllowFullCheck')?.checked),
        allow_online_deposit: false,
        auto_confirm_on_paid: Boolean(document.getElementById('stripeAutoConfirmCheck')?.checked),
      };
      const rawSk = (document.getElementById('stripeSecretKeyInput')?.value || '').trim();
      const rawWh = (document.getElementById('stripeWebhookSecretInput')?.value || '').trim();
      if (rawSk) payload.stripe_secret_key = rawSk;
      if (rawWh) payload.stripe_webhook_secret = rawWh;

      try {
        const res = await apiFetch('admin/payments/settings', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        STATE.paymentSettings = res.settings;
        STATE.paymentWebhookUrl = res.webhook_url || STATE.paymentWebhookUrl;
        STATE.paymentPaypalWebhookUrl = res.paypal_webhook_url || STATE.paymentPaypalWebhookUrl;
        const skIn = document.getElementById('stripeSecretKeyInput');
        const whIn = document.getElementById('stripeWebhookSecretInput');
        if (skIn) skIn.value = '';
        if (whIn) whIn.value = '';
        renderPaymentSettingsPanel();
        if (alertEl) {
          alertEl.hidden = false;
          alertEl.className = 'admin-alert admin-alert-ok';
          alertEl.textContent = 'Impostazioni Stripe & Pagamenti salvate ✓';
        }
        showAgendaToast('Impostazioni pagamenti salvate ✓');
      } catch (err) {
        if (alertEl) {
          alertEl.hidden = false;
          alertEl.className = 'admin-alert admin-alert-error';
          alertEl.textContent = err.message;
        }
      } finally {
        if (saveBtn) saveBtn.disabled = false;
      }
    });
  }

  document.getElementById('stripeClearSecretBtn')?.addEventListener('click', async () => {
    if (!confirm('Rimuovere la Secret Key Stripe salvata?')) return;
    const res = await apiFetch('admin/payments/settings', {
      method: 'POST',
      body: JSON.stringify({ clear_secret_key: true, stripe_enabled: false }),
    });
    STATE.paymentSettings = res.settings;
    renderPaymentSettingsPanel();
    showAgendaToast('Secret Key Stripe rimossa');
  });

  document.getElementById('stripeClearWebhookBtn')?.addEventListener('click', async () => {
    if (!confirm('Rimuovere il Webhook Signing Secret salvato?')) return;
    const res = await apiFetch('admin/payments/settings', {
      method: 'POST',
      body: JSON.stringify({ clear_webhook_secret: true }),
    });
    STATE.paymentSettings = res.settings;
    renderPaymentSettingsPanel();
    showAgendaToast('Webhook Secret rimosso');
  });

  document.getElementById('copyStripeWebhookUrlBtn')?.addEventListener('click', () => {
    copyWebhookUrlInput('stripeWebhookUrlInput', 'URL Webhook Stripe copiato ✓');
  });

  document.getElementById('testStripeConnBtn')?.addEventListener('click', async () => {
    const fb = document.getElementById('stripeTestFeedback');
    const btn = document.getElementById('testStripeConnBtn');
    if (fb) fb.hidden = true;
    if (btn) btn.disabled = true;
    try {
      const rawSk = (document.getElementById('stripeSecretKeyInput')?.value || '').trim();
      const bodyPayload = rawSk ? { stripe_secret_key: rawSk } : {};
      const res = await apiFetch('admin/payments/test-stripe', {
        method: 'POST',
        body: JSON.stringify(bodyPayload),
      });
      if (fb) {
        fb.hidden = false;
        fb.className = 'admin-alert admin-alert-ok';
        fb.textContent = `✓ Connessione Stripe verificata (${res.mode || 'test'}): ${res.business_name || res.account_id || 'Account attivo'}`;
      }
    } catch (err) {
      if (fb) {
        fb.hidden = false;
        fb.className = 'admin-alert admin-alert-error';
        fb.textContent = err.message || 'Verifica Stripe fallita';
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // PayPal Settings Form
  const paypalForm = document.getElementById('paypalSettingsForm');
  if (paypalForm) {
    paypalForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const alertEl = document.getElementById('paypalSettingsAlert');
      const saveBtn = document.getElementById('savePaypalSettingsBtn');
      if (alertEl) alertEl.hidden = true;
      if (saveBtn) saveBtn.disabled = true;

      const payload = {
        paypal_enabled: Boolean(document.getElementById('paypalEnabledCheck')?.checked),
        paypal_mode: document.getElementById('paypalModeSelect')?.value === 'live' ? 'live' : 'sandbox',
        paypal_client_id: (document.getElementById('paypalClientIdInput')?.value || '').trim(),
        paypal_webhook_id: (document.getElementById('paypalWebhookIdInput')?.value || '').trim(),
      };
      const rawSecret = (document.getElementById('paypalClientSecretInput')?.value || '').trim();
      if (rawSecret) payload.paypal_client_secret = rawSecret;

      try {
        const res = await apiFetch('admin/payments/settings', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        STATE.paymentSettings = res.settings;
        STATE.paymentWebhookUrl = res.webhook_url || STATE.paymentWebhookUrl;
        STATE.paymentPaypalWebhookUrl = res.paypal_webhook_url || STATE.paymentPaypalWebhookUrl;
        const secIn = document.getElementById('paypalClientSecretInput');
        if (secIn) secIn.value = '';
        renderPaymentSettingsPanel();
        if (alertEl) {
          alertEl.hidden = false;
          alertEl.className = 'admin-alert admin-alert-ok';
          alertEl.textContent = 'Impostazioni PayPal Checkout salvate ✓';
        }
        showAgendaToast('Impostazioni PayPal salvate ✓');
      } catch (err) {
        if (alertEl) {
          alertEl.hidden = false;
          alertEl.className = 'admin-alert admin-alert-error';
          alertEl.textContent = err.message;
        }
      } finally {
        if (saveBtn) saveBtn.disabled = false;
      }
    });
  }

  document.getElementById('paypalClearSecretBtn')?.addEventListener('click', async () => {
    if (!confirm('Rimuovere il Client Secret PayPal salvato?')) return;
    const res = await apiFetch('admin/payments/settings', {
      method: 'POST',
      body: JSON.stringify({ clear_paypal_secret: true, paypal_enabled: false }),
    });
    STATE.paymentSettings = res.settings;
    renderPaymentSettingsPanel();
    showAgendaToast('Client Secret PayPal rimosso');
  });

  document.getElementById('copyPaypalWebhookUrlBtn')?.addEventListener('click', () => {
    copyWebhookUrlInput('paypalWebhookUrlInput', 'URL Webhook PayPal copiato ✓');
  });

  document.getElementById('testPaypalConnBtn')?.addEventListener('click', async () => {
    const fb = document.getElementById('paypalTestFeedback');
    const btn = document.getElementById('testPaypalConnBtn');
    if (fb) fb.hidden = true;
    if (btn) btn.disabled = true;
    try {
      const payload = {
        paypal_mode: document.getElementById('paypalModeSelect')?.value === 'live' ? 'live' : 'sandbox',
      };
      const rawCid = (document.getElementById('paypalClientIdInput')?.value || '').trim();
      const rawSec = (document.getElementById('paypalClientSecretInput')?.value || '').trim();
      if (rawCid) payload.paypal_client_id = rawCid;
      if (rawSec) payload.paypal_client_secret = rawSec;
      const res = await apiFetch('admin/payments/test-paypal', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (fb) {
        fb.hidden = false;
        fb.className = 'admin-alert admin-alert-ok';
        fb.textContent = `✓ Connessione PayPal verificata (${res.mode || 'sandbox'})${res.app_id ? ` • App ID: ${res.app_id}` : ''}`;
      }
    } catch (err) {
      if (fb) {
        fb.hidden = false;
        fb.className = 'admin-alert admin-alert-error';
        fb.textContent = err.message || 'Verifica PayPal fallita';
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.getElementById('paymentsMethodFilterSelect')?.addEventListener('change', async (e) => {
    STATE.paymentMethodFilter = e.target.value || '';
    await loadPaymentsData(STATE.paymentMethodFilter);
    renderPaymentSettingsPanel();
  });

  document.getElementById('refreshPaymentsLedgerBtn')?.addEventListener('click', async () => {
    await loadPaymentsData(STATE.paymentMethodFilter);
    renderPaymentSettingsPanel();
    showAgendaToast('Registro incassi aggiornato ✓');
  });

  document.getElementById('newPaymentTxBtn')?.addEventListener('click', () => {
    openPaymentTxModal(null);
  });

  document.getElementById('closePaymentTxModalBtn')?.addEventListener('click', () => {
    document.getElementById('paymentTxModal')?.classList.remove('open');
  });

  document.getElementById('paymentTxModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'paymentTxModal') {
      e.target.classList.remove('open');
    }
  });

  document.getElementById('paymentTxForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('payTxAlert');
    const saveBtn = document.getElementById('savePayTxBtn');
    if (alertEl) alertEl.hidden = true;
    if (saveBtn) saveBtn.disabled = true;

    const editId = Number(document.getElementById('payTxIdInput')?.value || 0);
    const payload = {
      action: editId > 0 ? 'update' : 'create',
      id: editId > 0 ? editId : undefined,
      direction: document.getElementById('payTxDirectionSelect')?.value || 'payment',
      amount: Number(document.getElementById('payTxAmountInput')?.value || 0),
      payment_method: document.getElementById('payTxMethodSelect')?.value || 'contanti',
      created_at: document.getElementById('payTxDateInput')?.value || '',
      notes: (document.getElementById('payTxNotesInput')?.value || '').trim(),
    };

    try {
      await apiFetch('admin/payments/transactions', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      document.getElementById('paymentTxModal')?.classList.remove('open');
      await refreshAllData();
      showAgendaToast(editId > 0 ? 'Incasso aggiornato ✓' : 'Nuovo incasso registrato ✓');
    } catch (err) {
      if (alertEl) {
        alertEl.hidden = false;
        alertEl.textContent = err.message || 'Errore salvataggio incasso';
      }
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });

  document.querySelectorAll('#inboxFilterPills .inbox-filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      STATE.inboxFilter = btn.dataset.inboxFilter || 'all';
      renderInboxView();
    });
  });

  document.getElementById('inboxSearchInput')?.addEventListener('input', () => {
    renderInboxView();
  });

  document.getElementById('inboxMarkAllReadBtn')?.addEventListener('click', async () => {
    try {
      await markInboxItemReadState('mark_all_read');
      showAgendaToast('Tutte le notifiche segnate come lette ✓');
    } catch (err) {
      showAgendaToast(err.message || 'Errore aggiornamento posta', 'error');
    }
  });

  document.getElementById('inboxRefreshBtn')?.addEventListener('click', async () => {
    await loadInboxData();
    renderInboxView();
    showAgendaToast('Casella di posta aggiornata ✓');
  });

  document.getElementById('quickBlockTimeBtn')?.addEventListener('click', () => {
    openBlockTimeModal({ date: toIsoDate(STATE.anchorDate || new Date()) });
  });

  document.getElementById('switchApptToBlockBtn')?.addEventListener('click', () => {
    const d = document.getElementById('apptDateInput')?.value || toIsoDate(STATE.anchorDate || new Date());
    const t = document.getElementById('apptTimeInput')?.value || '13:00';
    const op = Number(document.getElementById('apptOperatorSelect')?.value || 0);
    document.getElementById('apptModal')?.classList.remove('open');
    openBlockTimeModal({ date: d, startTime: t, endTime: addMinutesToTimeStr(t, 60), operatorId: op });
  });

  document.getElementById('closeBlockTimeModalBtn')?.addEventListener('click', () => {
    document.getElementById('blockTimeModal')?.classList.remove('open');
  });

  document.getElementById('blockTimeModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'blockTimeModal') e.target.classList.remove('open');
  });

  document.getElementById('blockAllDayCheck')?.addEventListener('change', (e) => {
    const checked = Boolean(e.target.checked);
    const sEl = document.getElementById('blockStartTimeInput');
    const eEl = document.getElementById('blockEndTimeInput');
    if (sEl) sEl.disabled = checked;
    if (eEl) eEl.disabled = checked;
  });

  document.querySelectorAll('.js-block-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      const sEl = document.getElementById('blockStartTimeInput');
      const eEl = document.getElementById('blockEndTimeInput');
      const allDayEl = document.getElementById('blockAllDayCheck');
      if (allDayEl) allDayEl.checked = false;
      if (sEl) sEl.disabled = false;
      if (eEl) eEl.disabled = false;
      if (preset === 'morning') {
        if (sEl) sEl.value = '08:00';
        if (eEl) eEl.value = '13:00';
      } else if (preset === 'afternoon') {
        if (sEl) sEl.value = '13:00';
        if (eEl) eEl.value = '18:00';
      } else if (preset === 'plus30' && sEl && eEl) {
        eEl.value = addMinutesToTimeStr(sEl.value || '13:00', 30);
      } else if (preset === 'plus60' && sEl && eEl) {
        eEl.value = addMinutesToTimeStr(sEl.value || '13:00', 60);
      } else if (preset === 'plus120' && sEl && eEl) {
        eEl.value = addMinutesToTimeStr(sEl.value || '13:00', 120);
      }
    });
  });

  document.getElementById('blockTimeForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('blockTimeAlert');
    const saveBtn = document.getElementById('saveBlockTimeBtn');
    if (alertEl) alertEl.hidden = true;
    if (saveBtn) saveBtn.disabled = true;

    const allDay = Boolean(document.getElementById('blockAllDayCheck')?.checked);
    const startDate = document.getElementById('blockDateInput')?.value || '';
    const endDate = document.getElementById('blockEndDateInput')?.value || startDate;
    const payload = {
      operator_id: Number(document.getElementById('blockOperatorSelect')?.value || 0),
      type: 'occupato',
      start_date: startDate,
      end_date: endDate,
      start_time: allDay ? '' : (document.getElementById('blockStartTimeInput')?.value || ''),
      end_time: allDay ? '' : (document.getElementById('blockEndTimeInput')?.value || ''),
      notes: (document.getElementById('blockNotesInput')?.value || '').trim(),
    };

    try {
      await apiFetch('admin/absences', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      document.getElementById('blockTimeModal')?.classList.remove('open');
      await refreshAllData();
      showAgendaToast('🔒 Orario bloccato: non prenotabile dal sito ✓');
    } catch (err) {
      if (alertEl) {
        alertEl.hidden = false;
        alertEl.textContent = err.message || 'Errore durante il salvataggio del blocco orario.';
      }
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });

  document.getElementById('deletePayTxBtn')?.addEventListener('click', async () => {
    const editId = Number(document.getElementById('payTxIdInput')?.value || 0);
    if (!editId) return;
    if (!confirm('Eliminare definitivamente questo movimento di cassa?')) return;
    try {
      await apiFetch('admin/payments/transactions', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete', id: editId }),
      });
      document.getElementById('paymentTxModal')?.classList.remove('open');
      await refreshAllData();
      showAgendaToast('Movimento eliminato ✓');
    } catch (err) {
      showAgendaToast(err.message || 'Errore eliminazione movimento', 'error');
    }
  });

  document.getElementById('downloadFullBackupBtn')?.addEventListener('click', async () => {
    const btn = document.getElementById('downloadFullBackupBtn');
    if (btn) btn.disabled = true;
    try {
      const res = await fetch(`${API_BASE}/admin/backup/download`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Errore durante la creazione del backup completo.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `giulia-beauty-backup-${toIsoDate(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showAgendaToast('Backup completo studio scaricato ✓');
    } catch (err) {
      showAgendaToast(err.message || 'Errore download backup', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  document.getElementById('studioCostsForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('studioCostsAlert');
    const saveBtn = document.getElementById('saveStudioCostsBtn');
    if (alertEl) alertEl.hidden = true;
    if (saveBtn) saveBtn.disabled = true;
    try {
      const payload = {
        monthly_rent: Number(document.getElementById('studioRentInput')?.value || 0),
        monthly_utilities: Number(document.getElementById('studioUtilitiesInput')?.value || 0),
        monthly_other_fixed: Number(document.getElementById('studioOtherFixedInput')?.value || 0),
        profitability_coeff_pct: Number(document.getElementById('studioProfitCoeffInput')?.value || 67),
        tax_rate_pct: Number(document.getElementById('studioTaxRateInput')?.value || 15),
        monthly_inps: Number(document.getElementById('studioInpsInput')?.value || 0),
        notes: (document.getElementById('studioCostsNotesInput')?.value || '').trim(),
      };
      const res = await apiFetch('admin/studio-costs', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      STATE.studioCosts = res.studio_costs || STATE.studioCosts;
      await Promise.all([loadInsights(), loadPaymentsData(STATE.paymentMethodFilter)]);
      updateKpis();
      renderStudioCostsPanel();
      renderPaymentSettingsPanel();
      renderInsightsView();
      if (alertEl) {
        alertEl.hidden = false;
        alertEl.className = 'admin-alert admin-alert-ok';
        alertEl.textContent = 'Costi fissi mensili salvati ✓ (usati subito da Giul✦IA e nei Report)';
      }
      showAgendaToast('Costi fissi studio salvati ✓');
    } catch (err) {
      if (alertEl) {
        alertEl.hidden = false;
        alertEl.className = 'admin-alert admin-alert-error';
        alertEl.textContent = err.message || 'Errore salvataggio costi fissi';
      }
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });
}

/* ==========================================================================
   CONFIGURABLE SERVICE CATALOG (CATEGORIES, SERVICES & APPT QUICK ADD)
   ========================================================================== */
function filterApptCatalogPickerItems() {
  const box = document.getElementById('apptCatalogPicker');
  const q = String(document.getElementById('apptCatalogSearchInput')?.value || '')
    .trim()
    .toLowerCase();
  if (!box) return;
  box.querySelectorAll('.catalog-pick-item').forEach((labelEl) => {
    const txt = labelEl.dataset.searchText || labelEl.textContent.toLowerCase();
    labelEl.hidden = Boolean(q && !txt.includes(q));
  });
}

function applyCatalogPayloadToUi(data = {}) {
  STATE.catalogCategories = data.categories || [];
  STATE.catalogServices = data.services || [];
  STATE.catalogStructured = data.catalog || [];
  STATE.catalogActive = data.activeCatalog || data.active_catalog || [];

  const activeRuntimeCatalog = STATE.catalogActive.length > 0 ? STATE.catalogActive : window.STUDIO_CATALOG || [];
  if (typeof window.rebuildServiceMap === 'function') {
    window.rebuildServiceMap(activeRuntimeCatalog);
  } else {
    window.STUDIO_CATALOG = activeRuntimeCatalog;
  }

  const badge = document.getElementById('catalogNavBadge');
  if (badge) {
    const activeCount = (STATE.catalogServices || []).filter((s) => Number(s.active) === 1).length;
    badge.textContent = String(activeCount);
    badge.hidden = activeCount === 0;
  }

  buildCatalogPicker();
  populateGiftCardSelectors();
  populatePromoCatalogDropdown();
  populateCatalogCategorySelects();
}

async function loadCatalogData() {
  try {
    const data = await apiFetch('admin/catalog', { method: 'GET', silentLoader: true });
    if (data && data.ok) {
      applyCatalogPayloadToUi(data);
    }
  } catch (err) {
    console.warn('[Admin Catalog] fallback catalog.js:', err?.message || err);
  }
}

function populateCatalogCategorySelects() {
  const cats = STATE.catalogCategories || [];
  const srvCatSel = document.getElementById('catSrvCategorySelect');
  const quickCatSel = document.getElementById('quickNewSrvCatSelect');
  const filterSel = document.getElementById('catalogAdminCatFilter');
  const sgDatalist = document.getElementById('catalogSubgroupSuggestions');

  const activeOpts = cats.map(
    (c) => `<option value="${escapeHtml(c.slug)}">${escapeHtml(c.title)}${Number(c.active) !== 1 ? ' (Nascosta)' : ''}</option>`
  );

  if (srvCatSel) {
    const prev = srvCatSel.value;
    srvCatSel.innerHTML = activeOpts.join('');
    if (prev && cats.some((c) => c.slug === prev)) srvCatSel.value = prev;
  }
  if (quickCatSel) {
    const prev = quickCatSel.value;
    quickCatSel.innerHTML = activeOpts.join('');
    if (prev && cats.some((c) => c.slug === prev)) quickCatSel.value = prev;
  }
  if (filterSel) {
    const prev = filterSel.value;
    filterSel.innerHTML = `<option value="">Tutte le categorie (${cats.length})</option>${activeOpts.join('')}`;
    if (prev) filterSel.value = prev;
  }
  if (sgDatalist) {
    const uniqueSubgroups = Array.from(
      new Set((STATE.catalogServices || []).map((s) => String(s.subgroup_label || '').trim()).filter(Boolean))
    );
    sgDatalist.innerHTML = uniqueSubgroups.map((sg) => `<option value="${escapeHtml(sg)}"></option>`).join('');
  }
}

function resetCatalogServiceForm() {
  const idEl = document.getElementById('catSrvEditIdInput');
  const titleEl = document.getElementById('catalogSrvEditorTitle');
  const resetBtn = document.getElementById('resetCatalogServiceBtn');
  const alertEl = document.getElementById('catalogServiceAlert');
  if (idEl) idEl.value = '';
  if (titleEl) titleEl.textContent = 'Nuovo Trattamento';
  if (resetBtn) resetBtn.hidden = true;
  if (alertEl) alertEl.hidden = true;

  const nameEl = document.getElementById('catSrvNameInput');
  const sgEl = document.getElementById('catSrvSubgroupInput');
  const priceEl = document.getElementById('catSrvPriceInput');
  const durEl = document.getElementById('catSrvDurationInput');
  const sortEl = document.getElementById('catSrvSortInput');
  const descEl = document.getElementById('catSrvDescInput');
  const activeEl = document.getElementById('catSrvActiveCheck');
  const storeEl = document.getElementById('catSrvStorefrontCheck');
  if (nameEl) nameEl.value = '';
  if (sgEl) sgEl.value = '';
  if (priceEl) priceEl.value = '35';
  if (durEl) durEl.value = '60';
  if (sortEl) sortEl.value = '100';
  if (descEl) descEl.value = '';
  if (activeEl) activeEl.checked = true;
  if (storeEl) storeEl.checked = true;
}

function loadCatalogServiceIntoEditor(srv) {
  if (!srv) return;
  document.getElementById('catSrvEditIdInput').value = String(srv.id);
  document.getElementById('catalogSrvEditorTitle').textContent = `Modifica: ${srv.name}`;
  document.getElementById('resetCatalogServiceBtn').hidden = false;
  document.getElementById('catSrvNameInput').value = srv.name || '';
  document.getElementById('catSrvCategorySelect').value = srv.category_slug || '';
  document.getElementById('catSrvSubgroupInput').value = srv.subgroup_label || '';
  document.getElementById('catSrvPriceInput').value = Number(srv.price || 0);
  document.getElementById('catSrvDurationInput').value = Number(srv.duration_minutes || 30);
  document.getElementById('catSrvSortInput').value = Number(srv.sort_order || 0);
  document.getElementById('catSrvDescInput').value = srv.description || '';
  document.getElementById('catSrvActiveCheck').checked = Number(srv.active) === 1;
  document.getElementById('catSrvStorefrontCheck').checked = Number(srv.show_in_storefront) === 1;
  document.getElementById('catalogServiceAlert').hidden = true;
}

function resetCatalogCategoryForm() {
  document.getElementById('catCatEditIdInput').value = '';
  document.getElementById('resetCatalogCatBtn').hidden = true;
  document.getElementById('catCatTitleInput').value = '';
  document.getElementById('catCatMottoInput').value = '';
  document.getElementById('catCatColumnSelect').value = 'right';
  document.getElementById('catCatSortInput').value = '70';
  document.getElementById('catCatActiveCheck').checked = true;
  document.getElementById('catalogCategoryAlert').hidden = true;
}

function loadCatalogCategoryIntoEditor(cat) {
  if (!cat) return;
  document.getElementById('catCatEditIdInput').value = String(cat.id);
  document.getElementById('resetCatalogCatBtn').hidden = false;
  document.getElementById('catCatTitleInput').value = cat.title || '';
  document.getElementById('catCatMottoInput').value = cat.motto || '';
  document.getElementById('catCatColumnSelect').value = cat.column_side === 'left' ? 'left' : 'right';
  document.getElementById('catCatSortInput').value = Number(cat.sort_order || 0);
  document.getElementById('catCatActiveCheck').checked = Number(cat.active) === 1;
  document.getElementById('catalogCategoryAlert').hidden = true;
}

function renderCatalogView() {
  populateCatalogCategorySelects();
  const catListBox = document.getElementById('catalogCategoriesList');
  if (catListBox) {
    const cats = STATE.catalogCategories || [];
    if (cats.length === 0) {
      catListBox.innerHTML = '<p class="muted-text" style="font-size:0.8rem;">Nessuna categoria configurata.</p>';
    } else {
      catListBox.innerHTML = cats
        .map((c) => {
          const count = (STATE.catalogServices || []).filter((s) => s.category_slug === c.slug).length;
          return `
            <div class="catalog-category-pill-row">
              <div>
                <strong>${escapeHtml(c.title)}</strong>
                <span class="muted-text" style="font-size:0.72rem;"> • ${count} voci • ${c.column_side === 'left' ? 'Col. Sx' : 'Col. Dx'}${Number(c.active) !== 1 ? ' • Nascosta' : ''}</span>
              </div>
              <div style="display:flex;gap:4px;">
                <button type="button" class="btn-outline-sm btn-xs cat-edit-btn" data-id="${c.id}" title="Modifica categoria">✏️</button>
                <button type="button" class="btn-outline-sm btn-xs cat-del-btn" data-id="${c.id}" title="Elimina categoria vuota">✕</button>
              </div>
            </div>
          `;
        })
        .join('');

      catListBox.querySelectorAll('.cat-edit-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cat = (STATE.catalogCategories || []).find((c) => Number(c.id) === Number(btn.dataset.id));
          if (cat) loadCatalogCategoryIntoEditor(cat);
        });
      });

      catListBox.querySelectorAll('.cat-del-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            const res = await apiFetch('admin/catalog', {
              method: 'POST',
              body: JSON.stringify({ action: 'delete_category', id: Number(btn.dataset.id) }),
            });
            applyCatalogPayloadToUi(res);
            renderCatalogView();
            showAgendaToast('Categoria eliminata');
          } catch (err) {
            showAgendaToast(err.message || 'Errore eliminazione categoria', 'error');
          }
        });
      });
    }
  }

  const listBox = document.getElementById('catalogServicesListContainer');
  if (!listBox) return;

  const q = String(document.getElementById('catalogAdminSearchInput')?.value || '')
    .trim()
    .toLowerCase();
  const catFilter = String(document.getElementById('catalogAdminCatFilter')?.value || '').trim();
  const cats = STATE.catalogCategories || [];
  const allServices = STATE.catalogServices || [];

  const blocks = cats
    .filter((c) => !catFilter || c.slug === catFilter)
    .map((cat) => {
      const catServices = allServices.filter((s) => {
        if (s.category_slug !== cat.slug) return false;
        if (!q) return true;
        return (
          String(s.name || '').toLowerCase().includes(q) ||
          String(s.subgroup_label || '').toLowerCase().includes(q) ||
          String(s.description || '').toLowerCase().includes(q) ||
          String(cat.title || '').toLowerCase().includes(q)
        );
      });
      if (catServices.length === 0) return '';

      const rowsHtml = catServices
        .map((s) => {
          const isActive = Number(s.active) === 1;
          const onWeb = Number(s.show_in_storefront) === 1;
          return `
            <div class="catalog-service-row${!isActive ? ' is-inactive' : ''}">
              <div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>${escapeHtml(s.name)}</strong>
                  ${s.subgroup_label ? `<span class="status-badge" style="background:#f5eff1;color:#6f4b53;">${escapeHtml(s.subgroup_label)}</span>` : ''}
                  ${!isActive ? '<span class="status-badge badge-cancelled">Disattivato</span>' : ''}
                  ${isActive && !onWeb ? '<span class="status-badge badge-pending">Solo Agenda</span>' : ''}
                </div>
                <div class="catalog-service-meta">
                  <strong>${formatPromoEuroAmount(s.price)} €</strong> • ${Number(s.duration_minutes || 30)} min
                  ${s.description ? ` — ${escapeHtml(s.description)}` : ''}
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn-outline-sm btn-xs srv-edit-btn" data-id="${s.id}">Modifica</button>
                <button type="button" class="btn-outline-sm btn-xs srv-toggle-btn" data-id="${s.id}">${isActive ? 'Nascondi' : 'Attiva'}</button>
                <button type="button" class="btn-danger-outline btn-xs srv-del-btn" data-id="${s.id}" title="Elimina trattamento">✕</button>
              </div>
            </div>
          `;
        })
        .join('');

      return `
        <div class="catalog-group-block">
          <div class="catalog-group-header">
            <strong>${escapeHtml(cat.title)} (${catServices.length})</strong>
            <span class="muted-text" style="font-size:0.75rem;">${cat.motto ? escapeHtml(cat.motto) : ''}</span>
          </div>
          ${rowsHtml}
        </div>
      `;
    })
    .filter(Boolean);

  if (blocks.length === 0) {
    listBox.innerHTML = '<div class="muted-text" style="padding:24px;text-align:center;">Nessun trattamento trovato con i filtri attuali.</div>';
    return;
  }
  listBox.innerHTML = blocks.join('');

  listBox.querySelectorAll('.srv-edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const srv = (STATE.catalogServices || []).find((s) => Number(s.id) === Number(btn.dataset.id));
      if (srv) {
        loadCatalogServiceIntoEditor(srv);
        document.getElementById('catSrvNameInput')?.focus();
      }
    });
  });

  listBox.querySelectorAll('.srv-toggle-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const res = await apiFetch('admin/catalog', {
        method: 'POST',
        body: JSON.stringify({ action: 'toggle_service', id: Number(btn.dataset.id) }),
      });
      applyCatalogPayloadToUi(res);
      renderCatalogView();
      showAgendaToast('Visibilità trattamento aggiornata ✓');
    });
  });

  listBox.querySelectorAll('.srv-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = 'Conferma';
        setTimeout(() => {
          if (btn.isConnected) {
            btn.dataset.armed = '0';
            btn.textContent = '✕';
          }
        }, 3000);
        return;
      }
      const res = await apiFetch('admin/catalog', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete_service', id: Number(btn.dataset.id) }),
      });
      if (Number(document.getElementById('catSrvEditIdInput')?.value || 0) === Number(btn.dataset.id)) {
        resetCatalogServiceForm();
      }
      applyCatalogPayloadToUi(res);
      renderCatalogView();
      showAgendaToast('Trattamento rimosso dal listino');
    });
  });
}

function initCatalogControls() {
  document.getElementById('apptCatalogSearchInput')?.addEventListener('input', () => {
    filterApptCatalogPickerItems();
  });

  document.getElementById('apptQuickNewServiceToggleBtn')?.addEventListener('click', () => {
    const box = document.getElementById('apptQuickNewServiceBox');
    if (!box) return;
    box.hidden = !box.hidden;
    if (!box.hidden) {
      populateCatalogCategorySelects();
      document.getElementById('quickNewSrvAlert').hidden = true;
      document.getElementById('quickNewSrvNameInput')?.focus();
    }
  });

  document.getElementById('quickNewSrvCancelBtn')?.addEventListener('click', () => {
    const box = document.getElementById('apptQuickNewServiceBox');
    if (box) box.hidden = true;
  });

  document.getElementById('apptGoManageCatalogBtn')?.addEventListener('click', () => {
    document.getElementById('apptModal')?.classList.remove('open');
    switchAdminView('catalog');
  });

  document.getElementById('quickNewSrvSaveBtn')?.addEventListener('click', async () => {
    const name = (document.getElementById('quickNewSrvNameInput')?.value || '').trim();
    const catSlug = document.getElementById('quickNewSrvCatSelect')?.value || '';
    const price = Number(document.getElementById('quickNewSrvPriceInput')?.value || 0);
    const dur = Number(document.getElementById('quickNewSrvDurationInput')?.value || 30);
    const subgroup = (document.getElementById('quickNewSrvSubgroupInput')?.value || '').trim();
    const showWeb = Boolean(document.getElementById('quickNewSrvStorefrontCheck')?.checked);
    const alertEl = document.getElementById('quickNewSrvAlert');
    const saveBtn = document.getElementById('quickNewSrvSaveBtn');

    if (alertEl) alertEl.hidden = true;
    if (saveBtn) saveBtn.disabled = true;

    try {
      const box = document.getElementById('apptCatalogPicker');
      const checkedBefore = new Set(
        Array.from(box?.querySelectorAll('input:checked') || []).map((c) => String(c.value))
      );
      const res = await apiFetch('admin/catalog', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create_service',
          category_slug: catSlug,
          subgroup_label: subgroup,
          name,
          price,
          duration_minutes: dur,
          show_in_storefront: showWeb,
          active: 1,
        }),
      });
      if (res?.service?.service_key) {
        checkedBefore.add(String(res.service.service_key));
      }
      applyCatalogPayloadToUi(res);
      buildCatalogPicker(checkedBefore);
      renderCatalogView();

      const newCheckbox = res?.service?.service_key
        ? document.querySelector(`#apptCatalogPicker input[value="${CSS.escape(res.service.service_key)}"]`)
        : null;
      if (newCheckbox) {
        newCheckbox.checked = true;
        newCheckbox.dispatchEvent(new Event('change', { bubbles: true }));
      }

      document.getElementById('quickNewSrvNameInput').value = '';
      document.getElementById('quickNewSrvSubgroupInput').value = '';
      document.getElementById('apptQuickNewServiceBox').hidden = true;
      showAgendaToast('Nuovo trattamento salvato nel Listino e selezionato ✓');
    } catch (err) {
      if (alertEl) {
        alertEl.hidden = false;
        alertEl.textContent = err.message || 'Errore salvataggio trattamento';
      }
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });

  document.getElementById('resetCatalogServiceBtn')?.addEventListener('click', resetCatalogServiceForm);
  document.getElementById('resetCatalogCatBtn')?.addEventListener('click', resetCatalogCategoryForm);

  document.getElementById('catalogAdminSearchInput')?.addEventListener('input', () => renderCatalogView());
  document.getElementById('catalogAdminCatFilter')?.addEventListener('change', () => renderCatalogView());

  document.getElementById('catalogServiceForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = Number(document.getElementById('catSrvEditIdInput')?.value || 0);
    const alertEl = document.getElementById('catalogServiceAlert');
    const saveBtn = document.getElementById('saveCatalogServiceBtn');
    if (alertEl) alertEl.hidden = true;
    if (saveBtn) saveBtn.disabled = true;

    const payload = {
      action: editId > 0 ? 'update_service' : 'create_service',
      id: editId > 0 ? editId : undefined,
      name: (document.getElementById('catSrvNameInput')?.value || '').trim(),
      category_slug: document.getElementById('catSrvCategorySelect')?.value || '',
      subgroup_label: (document.getElementById('catSrvSubgroupInput')?.value || '').trim(),
      price: Number(document.getElementById('catSrvPriceInput')?.value || 0),
      duration_minutes: Number(document.getElementById('catSrvDurationInput')?.value || 30),
      sort_order: Number(document.getElementById('catSrvSortInput')?.value || 100),
      description: (document.getElementById('catSrvDescInput')?.value || '').trim(),
      active: Boolean(document.getElementById('catSrvActiveCheck')?.checked),
      show_in_storefront: Boolean(document.getElementById('catSrvStorefrontCheck')?.checked),
    };

    try {
      const res = await apiFetch('admin/catalog', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      applyCatalogPayloadToUi(res);
      resetCatalogServiceForm();
      renderCatalogView();
      if (alertEl) {
        alertEl.hidden = false;
        alertEl.className = 'admin-alert admin-alert-ok';
        alertEl.textContent = editId > 0 ? 'Trattamento aggiornato in Agenda e Vetrina ✓' : 'Trattamento aggiunto al Listino ✓';
      }
      showAgendaToast(editId > 0 ? 'Trattamento aggiornato ✓' : 'Nuovo trattamento aggiunto al Listino ✓');
    } catch (err) {
      if (alertEl) {
        alertEl.hidden = false;
        alertEl.className = 'admin-alert admin-alert-error';
        alertEl.textContent = err.message;
      }
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  });

  document.getElementById('catalogCategoryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = Number(document.getElementById('catCatEditIdInput')?.value || 0);
    const alertEl = document.getElementById('catalogCategoryAlert');
    if (alertEl) alertEl.hidden = true;

    try {
      const res = await apiFetch('admin/catalog', {
        method: 'POST',
        body: JSON.stringify({
          action: editId > 0 ? 'update_category' : 'create_category',
          id: editId > 0 ? editId : undefined,
          title: (document.getElementById('catCatTitleInput')?.value || '').trim(),
          motto: (document.getElementById('catCatMottoInput')?.value || '').trim(),
          column_side: document.getElementById('catCatColumnSelect')?.value || 'right',
          sort_order: Number(document.getElementById('catCatSortInput')?.value || 70),
          active: Boolean(document.getElementById('catCatActiveCheck')?.checked),
        }),
      });
      applyCatalogPayloadToUi(res);
      resetCatalogCategoryForm();
      renderCatalogView();
      showAgendaToast(editId > 0 ? 'Categoria aggiornata ✓' : 'Nuova categoria creata ✓');
    } catch (err) {
      if (alertEl) {
        alertEl.hidden = false;
        alertEl.className = 'admin-alert admin-alert-error';
        alertEl.textContent = err.message;
      }
    }
  });
}

/* ==========================================================================
   WEB PUSH NOTIFICATIONS (PWA / HOME SCREEN)
   ========================================================================== */
const PUSH_UI = {
  initialized: false,
  swReg: null,
  vapidPublicKey: '',
  currentSubscription: null,
  subscriptionsCount: 0,
  busy: false,
};

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function isIosDevice() {
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isStandalonePwa() {
  return (
    window.navigator.standalone === true ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
  );
}

function renderPushUiState(customMessage = '') {
  const card = document.getElementById('pushNotifCard');
  const statusEl = document.getElementById('pushNotifStatusText');
  const toggleBtn = document.getElementById('pushToggleBtn');
  const testBtn = document.getElementById('pushTestBtn');
  if (!card || !statusEl || !toggleBtn || !testBtn) return;

  const supportsSw = 'serviceWorker' in navigator;
  const supportsPush = 'PushManager' in window && 'Notification' in window;

  if (customMessage) {
    statusEl.textContent = customMessage;
  }

  if (isIosDevice() && !isStandalonePwa()) {
    card.classList.remove('is-active');
    statusEl.textContent =
      'Su iPhone/iPad aggiungi prima il gestionale alla schermata Home (Condividi □↑ → «Aggiungi alla schermata Home»), poi aprilo dall’icona con il logo per attivare le notifiche.';
    toggleBtn.disabled = true;
    toggleBtn.textContent = '📲 Apri da Schermata Home';
    testBtn.hidden = true;
    return;
  }

  if (!supportsSw || !supportsPush) {
    card.classList.remove('is-active');
    statusEl.textContent = 'Questo browser non supporta le notifiche push. Apri il gestionale da Safari (Schermata Home) o Chrome.';
    toggleBtn.disabled = true;
    toggleBtn.textContent = 'Non supportato';
    testBtn.hidden = true;
    return;
  }

  if (!PUSH_UI.vapidPublicKey) {
    card.classList.remove('is-active');
    statusEl.textContent = 'Configurazione push non ancora disponibile sul server.';
    toggleBtn.disabled = true;
    toggleBtn.textContent = '🔔 Attiva Notifiche';
    testBtn.hidden = true;
    return;
  }

  if (Notification.permission === 'denied') {
    card.classList.remove('is-active');
    statusEl.textContent = 'Notifiche bloccate nelle impostazioni del dispositivo/browser. Riabilitale dalle Impostazioni per riceverle.';
    toggleBtn.disabled = true;
    toggleBtn.textContent = '🔕 Bloccate';
    testBtn.hidden = true;
    return;
  }

  if (PUSH_UI.currentSubscription) {
    card.classList.add('is-active');
    const devCount = Math.max(1, Number(PUSH_UI.subscriptionsCount || 1));
    statusEl.textContent =
      devCount > 1
        ? `Attive su questo dispositivo (${devCount} dispositivi collegati). Riceverai subito un avviso per ogni prenotazione dal sito.`
        : 'Attive su questo dispositivo ✓ Riceverai subito un avviso appena arriva una prenotazione dal sito.';
    toggleBtn.disabled = PUSH_UI.busy;
    toggleBtn.className = 'btn-outline-sm';
    toggleBtn.textContent = PUSH_UI.busy ? 'Attendere...' : '🔕 Disattiva su questo dispositivo';
    testBtn.hidden = false;
    testBtn.disabled = PUSH_UI.busy;
  } else {
    card.classList.remove('is-active');
    statusEl.textContent = 'Attiva gli avvisi istantanei su questo dispositivo per ogni nuova prenotazione ricevuta dal sito.';
    toggleBtn.disabled = PUSH_UI.busy;
    toggleBtn.className = 'btn-primary-admin';
    toggleBtn.textContent = PUSH_UI.busy ? 'Attivazione...' : '🔔 Attiva Notifiche';
    testBtn.hidden = true;
  }
}

async function initAdminPushNotifications() {
  if (PUSH_UI.initialized) return;
  PUSH_UI.initialized = true;

  const toggleBtn = document.getElementById('pushToggleBtn');
  const testBtn = document.getElementById('pushTestBtn');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      togglePushSubscription();
    });
  }
  if (testBtn) {
    testBtn.addEventListener('click', () => {
      sendTestPushNotification();
    });
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'GBS_OPEN_INBOX') {
        switchAdminView('inbox');
        loadInboxData({ silentLoader: true }).then(() => renderInboxView()).catch(() => {});
      }
    });
  }

  try {
    const cfg = await apiFetch('admin/push/config', { method: 'GET', silentLoader: true });
    PUSH_UI.vapidPublicKey = cfg.publicKey || '';
    PUSH_UI.subscriptionsCount = Number(cfg.subscriptionsCount || 0);
  } catch {
    PUSH_UI.vapidPublicKey = '';
  }

  if ('serviceWorker' in navigator) {
    try {
      PUSH_UI.swReg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      if ('PushManager' in window && PUSH_UI.swReg?.pushManager) {
        const existingSub = await PUSH_UI.swReg.pushManager.getSubscription();
        PUSH_UI.currentSubscription = existingSub || null;
        // Re-sync existing subscription silently with backend so it's always registered
        if (existingSub && PUSH_UI.vapidPublicKey) {
          apiFetch('admin/push/subscribe', {
            method: 'POST',
            silentLoader: true,
            body: JSON.stringify({ subscription: existingSub.toJSON() }),
          }).catch(() => {});
        }
      }
    } catch {
      PUSH_UI.swReg = null;
    }
  }

  renderPushUiState();
}

async function togglePushSubscription() {
  if (PUSH_UI.busy) return;
  PUSH_UI.busy = true;
  renderPushUiState();

  try {
    if (!PUSH_UI.swReg && 'serviceWorker' in navigator) {
      PUSH_UI.swReg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    }
    if (!PUSH_UI.swReg?.pushManager) {
      throw new Error('Service Worker non disponibile su questo dispositivo.');
    }

    if (PUSH_UI.currentSubscription) {
      const endpoint = PUSH_UI.currentSubscription.endpoint;
      await PUSH_UI.currentSubscription.unsubscribe().catch(() => {});
      const res = await apiFetch('admin/push/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({ endpoint }),
      });
      PUSH_UI.currentSubscription = null;
      PUSH_UI.subscriptionsCount = Number(res.total || 0);
      showAgendaToast('Notifiche push disattivate su questo dispositivo.');
    } else {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        showAgendaToast('Permesso notifiche non concesso.', 'error');
        return;
      }
      const sub = await PUSH_UI.swReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(PUSH_UI.vapidPublicKey),
      });
      const res = await apiFetch('admin/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      PUSH_UI.currentSubscription = sub;
      PUSH_UI.subscriptionsCount = Number(res.total || 1);
      showAgendaToast('Notifiche push attivate! ✓');
    }
  } catch (err) {
    showAgendaToast(err.message || 'Errore configurazione notifiche push', 'error');
  } finally {
    PUSH_UI.busy = false;
    renderPushUiState();
  }
}

async function sendTestPushNotification() {
  if (PUSH_UI.busy || !PUSH_UI.currentSubscription) return;
  PUSH_UI.busy = true;
  renderPushUiState();
  try {
    const res = await apiFetch('admin/push/test', {
      method: 'POST',
      body: JSON.stringify({ endpoint: PUSH_UI.currentSubscription.endpoint }),
    });
    if (res.sent > 0) {
      showAgendaToast('Notifica di prova inviata! Controlla il telefono 🔔');
    } else {
      showAgendaToast('Nessuna notifica recapitata: prova a disattivare e riattivare.', 'error');
    }
  } catch (err) {
    showAgendaToast(err.message || 'Errore invio notifica di prova', 'error');
  } finally {
    PUSH_UI.busy = false;
    renderPushUiState();
  }
}


/* ==========================================================================
   INSTAGRAM GALLERY UPLOADER (ADMIN SETTINGS)
   ========================================================================== */
const IG_GALLERY_ADMIN = {
  initialized: false,
  items: [],
};

function compressGalleryImageToDataUrl(file, maxDim = 1080, quality = 0.84) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossibile leggere il file selezionato.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File immagine non valido.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function renderAdminInstagramGallery() {
  const grid = document.getElementById('igGalleryAdminGrid');
  if (!grid) return;
  if (!IG_GALLERY_ADMIN.items.length) {
    grid.innerHTML =
      '<p class="muted-text" style="grid-column:1/-1;margin:0;">Nessuna foto personalizzata caricata: sul sito vengono mostrate le foto editoriali di default finché non carichi i tuoi lavori.</p>';
    return;
  }
  grid.innerHTML = IG_GALLERY_ADMIN.items
    .map(
      (item) => `
      <div class="ig-admin-thumb-card">
        <img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.caption || 'Foto Instagram')}" loading="lazy" />
        <div class="ig-admin-thumb-meta">
          <span style="color:var(--ink);font-weight:500;">${escapeHtml(item.caption || 'Senza didascalia')}</span>
          <button type="button" class="btn-outline-sm ig-admin-del-btn" data-id="${escapeHtml(item.id)}" style="width:100%;">🗑️ Rimuovi</button>
        </div>
      </div>`
    )
    .join('');

  grid.querySelectorAll('.ig-admin-del-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      if (!id) return;
      btn.disabled = true;
      try {
        const res = await apiFetch('admin/gallery', {
          method: 'POST',
          body: JSON.stringify({ action: 'delete', id }),
        });
        IG_GALLERY_ADMIN.items = res.items || [];
        renderAdminInstagramGallery();
        showAgendaToast('Foto rimossa dalla galleria ✓');
      } catch (err) {
        showAgendaToast(err.message || 'Errore rimozione foto', 'error');
        btn.disabled = false;
      }
    });
  });
}

async function loadAdminInstagramGallery() {
  try {
    const res = await apiFetch('admin/gallery', { method: 'GET', silentLoader: true });
    IG_GALLERY_ADMIN.items = Array.isArray(res.items) ? res.items : [];
    renderAdminInstagramGallery();
  } catch {
    // ignore non-critical load error
  }
}

function initAdminInstagramGallery() {
  if (IG_GALLERY_ADMIN.initialized) {
    loadAdminInstagramGallery();
    return;
  }
  IG_GALLERY_ADMIN.initialized = true;

  const form = document.getElementById('igGalleryUploadForm');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fileInput = document.getElementById('igGalleryFileInput');
      const captionInput = document.getElementById('igGalleryCaptionInput');
      const btn = document.getElementById('igGalleryUploadBtn');
      const file = fileInput?.files?.[0];
      if (!file) {
        showAgendaToast('Seleziona una foto da caricare.', 'error');
        return;
      }
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Caricamento...';
      }
      try {
        const dataUrl = await compressGalleryImageToDataUrl(file);
        const res = await apiFetch('admin/gallery', {
          method: 'POST',
          body: JSON.stringify({
            action: 'add',
            image_data: dataUrl,
            caption: (captionInput?.value || '').trim(),
          }),
        });
        IG_GALLERY_ADMIN.items = res.items || [];
        renderAdminInstagramGallery();
        if (fileInput) fileInput.value = '';
        if (captionInput) captionInput.value = '';
        showAgendaToast('Foto aggiunta alla Galleria Lavori sul sito ✓');
      } catch (err) {
        showAgendaToast(err.message || 'Errore caricamento foto', 'error');
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = '+ Aggiungi Foto';
        }
      }
    });
  }

  loadAdminInstagramGallery();
}


/* ==========================================================================
   DIGITAL FIDELITY CARD MANAGEMENT (ADMIN TAB)
   ========================================================================== */
const FIDELITY_UI = {
  initialized: false,
  config: null,
  stats: { active_cards: 0, total_stamps: 0, rewards_ready: 0, total_redeemed: 0 },
  cards: [],
};

async function loadFidelityAdminData({ silentLoader = false } = {}) {
  try {
    const res = await apiFetch('admin/fidelity', { method: 'GET', silentLoader });
    if (res && res.ok) {
      FIDELITY_UI.config = res.config || null;
      FIDELITY_UI.stats = res.stats || FIDELITY_UI.stats;
      FIDELITY_UI.cards = Array.isArray(res.cards) ? res.cards : [];
      updateFidelityNavBadge();
      populateFidelityConfigForm();
    }
  } catch {
    // non-critical background fetch
  }
}

function updateFidelityNavBadge() {
  const badge = document.getElementById('fidelityNavBadge');
  if (!badge) return;
  const ready = Number(FIDELITY_UI.stats?.rewards_ready || 0);
  badge.textContent = String(ready);
  badge.hidden = ready <= 0;
}

function populateFidelityConfigForm() {
  const cfg = FIDELITY_UI.config;
  if (!cfg) return;
  const en = document.getElementById('fidCfgEnabledCheck');
  const auto = document.getElementById('fidCfgAutoStampCheck');
  const req = document.getElementById('fidCfgStampsInput');
  const wel = document.getElementById('fidCfgWelcomeInput');
  const title = document.getElementById('fidCfgRewardTitleInput');
  const desc = document.getElementById('fidCfgRewardDescInput');
  const geo = document.getElementById('fidCfgGeoMsgInput');
  if (en) en.checked = Boolean(cfg.enabled);
  if (auto) auto.checked = Boolean(cfg.auto_stamp_on_complete);
  if (req) req.value = String(cfg.stamps_required || 10);
  if (wel) wel.value = String(cfg.welcome_stamps || 0);
  if (title) title.value = cfg.reward_title || '';
  if (desc) desc.value = cfg.reward_description || '';
  if (geo) geo.value = cfg.geofence_message || '';
}

function renderFidelityView() {
  const s = FIDELITY_UI.stats || {};
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };
  setTxt('fidStatCards', s.active_cards || 0);
  setTxt('fidStatStamps', s.total_stamps || 0);
  setTxt('fidStatReady', s.rewards_ready || 0);
  setTxt('fidStatRedeemed', s.total_redeemed || 0);
  updateFidelityNavBadge();

  const container = document.getElementById('fidClientsContainer');
  if (!container) return;

  const q = (document.getElementById('fidSearchInput')?.value || '').trim().toLowerCase();
  const filt = document.getElementById('fidFilterSelect')?.value || 'all';

  const rows = (FIDELITY_UI.cards || []).filter((c) => {
    if (filt === 'ready' && !c.reward_ready) return false;
    if (filt === 'active' && Number(c.stamps || 0) <= 0) return false;
    if (!q) return true;
    const hay = `${c.client_name || ''} ${c.client_phone || ''} ${c.code || ''}`.toLowerCase();
    return hay.includes(q);
  });

  if (!rows.length) {
    container.innerHTML = '<p class="muted-text" style="margin:8px 0;">Nessuna cliente trovata con i filtri attuali.</p>';
    return;
  }

  const reqStamps = Number(FIDELITY_UI.config?.stamps_required || 10);
  container.innerHTML = rows
    .map((c) => {
      const pct = Math.min(100, Math.round((Number(c.stamps || 0) / Math.max(1, reqStamps)) * 100));
      const readyPill = c.reward_ready
        ? '<span class="fid-badge-ready">🎁 Premio Pronto!</span>'
        : `<span class="fid-badge-progress">${c.stamps} / ${reqStamps} ♡</span>`;
      const waDigits = formatWaNumber(c.client_phone);
      return `
        <div class="fid-client-row ${c.reward_ready ? 'is-ready' : ''}">
          <div class="fid-client-main">
            <div class="fid-client-top">
              <strong>${escapeHtml(c.client_name)}</strong>
              ${readyPill}
              ${c.code ? `<code style="font-size:0.72rem;opacity:0.75;">${escapeHtml(c.code)}</code>` : ''}
            </div>
            <div class="fid-client-sub">
              ${escapeHtml(c.client_phone || 'Nessun telefono')}${c.client_email ? ` · ${escapeHtml(c.client_email)}` : ''} · Premi riscattati: <strong>${Number(c.rewards_redeemed || 0)}</strong>
            </div>
            <div class="fid-admin-bar"><div class="fid-admin-bar-fill" style="width:${pct}%;"></div></div>
          </div>
          <div class="fid-client-actions">
            <button type="button" class="btn-primary-admin fid-act-btn" data-act="add_stamp" data-cid="${c.client_id}">+1 ♡</button>
            <button type="button" class="btn-outline-sm fid-act-btn" data-act="remove_stamp" data-cid="${c.client_id}" ${c.stamps <= 0 ? 'disabled' : ''}>-1</button>
            ${c.reward_ready ? `<button type="button" class="btn-primary-admin fid-act-btn" data-act="redeem" data-cid="${c.client_id}" style="background:#b45309;">🎁 Riscatta</button>` : ''}
            ${waDigits ? `<button type="button" class="btn-outline-sm fid-wa-btn" data-cid="${c.client_id}">📲 WhatsApp</button>` : ''}
            ${c.client_email ? `<button type="button" class="btn-outline-sm fid-mail-btn" data-cid="${c.client_id}">✉️ Email</button>` : ''}
            <button type="button" class="btn-outline-sm fid-open-btn" data-cid="${c.client_id}">👁️ Apri</button>
          </div>
        </div>`;
    })
    .join('');

  container.querySelectorAll('.fid-act-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const act = btn.dataset.act;
      const cid = Number(btn.dataset.cid || 0);
      if (!cid || !act) return;
      if (act === 'redeem') {
        const ok = window.confirm(`Confermi il riscatto del premio (${FIDELITY_UI.config?.reward_title || 'Premio'})? Verranno scalati ${reqStamps} timbri.`);
        if (!ok) return;
      }
      btn.disabled = true;
      try {
        const res = await apiFetch('admin/fidelity/action', {
          method: 'POST',
          body: JSON.stringify({ action: act, client_id: cid }),
        });
        FIDELITY_UI.config = res.config || FIDELITY_UI.config;
        FIDELITY_UI.stats = res.stats || FIDELITY_UI.stats;
        FIDELITY_UI.cards = res.cards || FIDELITY_UI.cards;
        renderFidelityView();
        showAgendaToast(
          act === 'redeem'
            ? 'Premio riscattato e registrato nello storico 🎁'
            : act === 'add_stamp'
            ? 'Timbro +1 aggiunto alla tessera ♡'
            : 'Timbro rettificato (-1)'
        );
      } catch (err) {
        showAgendaToast(err.message || 'Errore aggiornamento tessera', 'error');
        btn.disabled = false;
      }
    });
  });

  const ensureAndGetCard = async (cid) => {
    let found = FIDELITY_UI.cards.find((x) => Number(x.client_id) === Number(cid));
    if (!found || !found.card_url) {
      const res = await apiFetch('admin/fidelity/action', {
        method: 'POST',
        body: JSON.stringify({ action: 'ensure_card', client_id: cid }),
      });
      FIDELITY_UI.cards = res.cards || FIDELITY_UI.cards;
      FIDELITY_UI.stats = res.stats || FIDELITY_UI.stats;
      found = FIDELITY_UI.cards.find((x) => Number(x.client_id) === Number(cid));
      renderFidelityView();
    }
    return found;
  };

  container.querySelectorAll('.fid-open-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cid = Number(btn.dataset.cid || 0);
      try {
        const found = await ensureAndGetCard(cid);
        if (found?.card_url) window.open(found.card_url, '_blank', 'noopener');
      } catch (err) {
        showAgendaToast(err.message || 'Impossibile aprire tessera', 'error');
      }
    });
  });

  container.querySelectorAll('.fid-wa-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cid = Number(btn.dataset.cid || 0);
      const preWin = preopenWhatsAppWindow();
      try {
        const found = await ensureAndGetCard(cid);
        const waDigits = formatWaNumber(found?.client_phone);
        if (!waDigits || !found?.card_url) {
          closePreopenedWhatsAppWindow(preWin);
          showAgendaToast('Numero WhatsApp mancante per questa cliente.', 'error');
          return;
        }
        const rewardTitle = FIDELITY_UI.config?.reward_title || 'il tuo premio esclusivo';
        const msg = found.reward_ready
          ? `Ciao ${found.client_name} ♡ Hai raggiunto ${found.stamps}/${found.stamps_required} timbri sulla tua Tessera Fedeltà di *Giulia Beauty Studio* e hai sbloccato: *${rewardTitle}*! 🎁\nApri qui la tua tessera: ${found.card_url}`
          : `Ciao ${found.client_name} ♡ Ecco la tua *Tessera Fedeltà Digitale* di Giulia Beauty Studio (${found.stamps}/${found.stamps_required} timbri — premio: ${rewardTitle})!\nAprila qui e salvala sulla schermata Home: ${found.card_url}`;
        const url = `https://wa.me/${waDigits}?text=${encodeURIComponent(msg)}`;
        openWhatsAppTargetUrl(url, {
          preOpenedWindow: preWin,
          recipientName: found.client_name,
          recipientPhone: found.client_phone,
        });
      } catch (err) {
        closePreopenedWhatsAppWindow(preWin);
        showAgendaToast(err.message || 'Errore apertura WhatsApp', 'error');
      }
    });
  });

  container.querySelectorAll('.fid-mail-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cid = Number(btn.dataset.cid || 0);
      btn.disabled = true;
      try {
        const res = await apiFetch('admin/fidelity/action', {
          method: 'POST',
          body: JSON.stringify({ action: 'send_email', client_id: cid }),
        });
        FIDELITY_UI.cards = res.cards || FIDELITY_UI.cards;
        FIDELITY_UI.stats = res.stats || FIDELITY_UI.stats;
        renderFidelityView();
        showAgendaToast('Tessera Fedeltà inviata via email ✓');
      } catch (err) {
        showAgendaToast(err.message || 'Errore invio email tessera', 'error');
        btn.disabled = false;
      }
    });
  });
}

function initFidelityAdminControls() {
  if (FIDELITY_UI.initialized) return;
  FIDELITY_UI.initialized = true;

  document.getElementById('fidSearchInput')?.addEventListener('input', () => renderFidelityView());
  document.getElementById('fidFilterSelect')?.addEventListener('change', () => renderFidelityView());
  document.getElementById('fidRefreshBtn')?.addEventListener('click', async () => {
    await loadFidelityAdminData();
    renderFidelityView();
    showAgendaToast('Tessere Fedeltà aggiornate ✓');
  });

  document.getElementById('fidConfigForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('fidCfgSaveBtn');
    if (btn) btn.disabled = true;
    try {
      const res = await apiFetch('admin/fidelity/config', {
        method: 'POST',
        body: JSON.stringify({
          enabled: Boolean(document.getElementById('fidCfgEnabledCheck')?.checked),
          auto_stamp_on_complete: Boolean(document.getElementById('fidCfgAutoStampCheck')?.checked),
          stamps_required: Number(document.getElementById('fidCfgStampsInput')?.value || 10),
          welcome_stamps: Number(document.getElementById('fidCfgWelcomeInput')?.value || 0),
          reward_title: (document.getElementById('fidCfgRewardTitleInput')?.value || '').trim(),
          reward_description: (document.getElementById('fidCfgRewardDescInput')?.value || '').trim(),
          geofence_message: (document.getElementById('fidCfgGeoMsgInput')?.value || '').trim(),
        }),
      });
      FIDELITY_UI.config = res.config || FIDELITY_UI.config;
      FIDELITY_UI.stats = res.stats || FIDELITY_UI.stats;
      FIDELITY_UI.cards = res.cards || FIDELITY_UI.cards;
      populateFidelityConfigForm();
      renderFidelityView();
      showAgendaToast('Regole Programma Fedeltà salvate ✓');
    } catch (err) {
      showAgendaToast(err.message || 'Errore salvataggio regole Fidelity', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}
