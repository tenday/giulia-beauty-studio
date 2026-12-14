/**
 * GIULIA BEAUTY STUDIO — Authenticated Client Portal & Personal Fidelity Card
 */
(function () {
  'use strict';

  let deferredInstallPrompt = null;
  let currentCardCode = '';

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatItDate(str) {
    if (!str) return '';
    const m = String(str).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(str).slice(0, 16);
    return `${m[3]}/${m[2]}/${m[1]}`;
  }

  function showAuthAlert(msg, isOk = false) {
    const el = document.getElementById('fidAuthAlert');
    if (!el) return;
    if (!msg) {
      el.hidden = true;
      el.textContent = '';
      el.classList.remove('is-ok');
      return;
    }
    el.hidden = false;
    el.textContent = msg;
    el.classList.toggle('is-ok', Boolean(isOk));
  }

  function switchAuthMode(mode) {
    const loginTab = document.getElementById('fidTabLoginBtn');
    const regTab = document.getElementById('fidTabRegisterBtn');
    const loginForm = document.getElementById('fidLoginForm');
    const regForm = document.getElementById('fidRegisterForm');
    const resetPane = document.getElementById('fidResetPane');

    showAuthAlert('');
    const isReg = mode === 'register';
    const isReset = mode === 'reset';

    if (loginTab) {
      loginTab.classList.toggle('active', !isReg && !isReset);
      loginTab.setAttribute('aria-selected', String(!isReg && !isReset));
    }
    if (regTab) {
      regTab.classList.toggle('active', isReg);
      regTab.setAttribute('aria-selected', String(isReg));
    }
    if (loginForm) loginForm.hidden = isReg || isReset;
    if (regForm) regForm.hidden = !isReg;
    if (resetPane) resetPane.hidden = !isReset;
  }

  function showAuthPanel(initialMode = 'login', msg = '') {
    document.getElementById('fidLoadingPanel').hidden = true;
    document.getElementById('fidCardView').hidden = true;
    document.getElementById('fidLogoutBtn').hidden = true;
    document.getElementById('fidAuthPanel').hidden = false;
    switchAuthMode(initialMode);
    if (msg) showAuthAlert(msg);
  }

  function renderAuthenticatedView(payload, { isAuthenticatedSession = true } = {}) {
    const cfg = payload.config || {};
    const card = payload.card || {};
    currentCardCode = card.code || '';

    document.getElementById('fidLoadingPanel').hidden = true;
    document.getElementById('fidAuthPanel').hidden = true;
    document.getElementById('fidCardView').hidden = false;
    document.getElementById('fidLogoutBtn').hidden = !isAuthenticatedSession;

    document.getElementById('fidCardSubtitle').textContent = cfg.card_subtitle || 'Club Esclusivo Clienti';
    document.getElementById('fidMemberName').textContent = `${card.first_name || 'Cliente'} ♡`;
    document.getElementById('fidMemberCode').textContent = card.code || '';

    const req = Math.max(3, Number(card.stamps_required || cfg.stamps_required || 10));
    const cur = Math.max(0, Number(card.stamps || 0));
    const filledCount = Math.min(cur, req);
    const pct = Math.min(100, Math.round((cur / req) * 100));

    const grid = document.getElementById('fidStampsGrid');
    const slots = [];
    for (let i = 1; i <= req; i += 1) {
      const isFilled = i <= filledCount;
      const isLast = i === req;
      const cls = `fid-stamp-slot${isFilled ? ' is-filled' : ''}${isLast ? ' is-reward' : ''}`;
      const sym = isLast ? '🎁' : isFilled ? '♥' : '♡';
      slots.push(`<div class="${cls}" aria-label="Timbro ${i} ${isFilled ? 'completato' : 'vuoto'}">${sym}</div>`);
    }
    grid.innerHTML = slots.join('');

    document.getElementById('fidProgressLabel').textContent = `${cur} / ${req} timbri`;
    document.getElementById('fidRemainingLabel').textContent = card.reward_ready
      ? 'Premio pronto! ✨'
      : card.remaining === 1
      ? 'Manca solo 1 timbro!'
      : `Mancano ${card.remaining} timbri`;
    document.getElementById('fidProgressFill').style.width = `${pct}%`;

    const banner = document.getElementById('fidRewardBanner');
    banner.classList.toggle('is-unlocked', Boolean(card.reward_ready));
    if (card.reward_ready) {
      banner.innerHTML = `<strong>🎉 PREMIO SBLOCCATO!</strong><br/>Mostra questa tessera in studio per riscattare: <strong>${esc(cfg.reward_title)}</strong>.`;
    } else {
      banner.innerHTML = `<strong>🎁 Premio al ${req}° timbro:</strong> ${esc(cfg.reward_title)}<br/><span style="opacity:0.88;">${esc(cfg.reward_description || '')}</span>`;
    }

    // Personal Appointments (only when logged in with account)
    const apptPanel = document.getElementById('fidAppointmentsPanel');
    const apptList = document.getElementById('fidAppointmentsList');
    if (apptPanel && apptList) {
      const appts = Array.isArray(payload.appointments) ? payload.appointments : [];
      if (isAuthenticatedSession) {
        apptPanel.hidden = false;
        if (!appts.length) {
          apptList.innerHTML = '<div class="fid-history-item"><span>Nessun appuntamento registrato ancora. Prenota dal listino per iniziare a raccogliere timbri ♡</span></div>';
        } else {
          const statusMap = {
            confirmed: 'Confermato',
            pending: 'In attesa',
            completed: 'Completato ✓',
          };
          apptList.innerHTML = appts
            .slice(0, 8)
            .map((a) => `
              <div class="fid-history-item">
                <div>
                  <div style="font-weight:600;color:var(--ink);">${esc(a.services_summary)}</div>
                  <div style="font-size:0.72rem;color:var(--ink-soft);margin-top:2px;">${esc(formatItDate(a.appointment_date))} alle ${esc(a.start_time)} · ${esc(a.operator_name || 'Giulia')}</div>
                </div>
                <span class="fid-history-delta ${a.status === 'completed' ? 'is-plus' : 'is-redeem'}">${esc(statusMap[a.status] || a.status)}</span>
              </div>`)
            .join('');
        }
      } else {
        apptPanel.hidden = true;
      }
    }

    const totalEarned = Number(card.total_stamps_earned || 0);
    const redeemed = Number(card.rewards_redeemed || 0);
    document.getElementById('fidStatsSummary').textContent =
      `Timbri totali accumulati: ${totalEarned} · Premi già riscattati: ${redeemed}. Ogni appuntamento completato aggiunge automaticamente 1 timbro ♡`;

    const historyEl = document.getElementById('fidHistoryList');
    const history = Array.isArray(card.history) ? card.history : [];
    if (!history.length) {
      historyEl.innerHTML = '<div class="fid-history-item"><span>Nessun timbro registrato ancora — il tuo primo appuntamento completato attiverà la raccolta ♡</span></div>';
    } else {
      historyEl.innerHTML = history
        .map((ev) => {
          const deltaNum = Number(ev.delta || 0);
          const cls = ev.type === 'redeem' ? 'is-redeem' : deltaNum >= 0 ? 'is-plus' : 'is-minus';
          const badge = ev.type === 'redeem' ? '🎁 Premio' : deltaNum >= 0 ? `+${deltaNum} ♡` : `${deltaNum}`;
          return `
            <div class="fid-history-item">
              <div>
                <div style="font-weight:600;color:var(--ink);">${esc(ev.note || 'Aggiornamento tessera')}</div>
                <div style="font-size:0.71rem;color:var(--ink-soft);margin-top:2px;">${esc(formatItDate(ev.at))}</div>
              </div>
              <span class="fid-history-delta ${cls}">${badge}</span>
            </div>`;
        })
        .join('');
    }
  }

  async function bootstrapPortal() {
    const params = new URLSearchParams(window.location.search);
    const requestedMode = params.get('mode') === 'register' ? 'register' : 'login';
    const privateToken = (params.get('c') || params.get('token') || '').trim();

    // 1) First check authenticated personal session cookie
    try {
      const meRes = await fetch('api/client/me', { credentials: 'same-origin' });
      const meData = await meRes.json();
      if (meRes.ok && meData && meData.authenticated) {
        renderAuthenticatedView(meData, { isAuthenticatedSession: true });
        return;
      }
    } catch {}

    // 2) Only if Giulia shared a direct private cryptographic link (?c=gbs_fid_...)
    if (privateToken.length >= 16) {
      try {
        const res = await fetch(`api/public/fidelity/card?c=${encodeURIComponent(privateToken)}`);
        const data = await res.json();
        if (res.ok && data && data.ok) {
          renderAuthenticatedView(data, { isAuthenticatedSession: false });
          return;
        }
      } catch {}
    }

    // 3) Default: require login or registration (zero random/public card exposure!)
    showAuthPanel(requestedMode);
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('fidTabLoginBtn')?.addEventListener('click', () => switchAuthMode('login'));
    document.getElementById('fidTabRegisterBtn')?.addEventListener('click', () => switchAuthMode('register'));
    document.getElementById('fidOpenResetBtn')?.addEventListener('click', () => switchAuthMode('reset'));
    document.getElementById('fidBackToLoginBtn')?.addEventListener('click', () => switchAuthMode('login'));

    // Login
    document.getElementById('fidLoginForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      showAuthAlert('');
      const btn = document.getElementById('fidLoginSubmitBtn');
      if (btn) { btn.disabled = true; btn.textContent = 'Accesso in corso...'; }
      try {
        const res = await fetch('api/client/login', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: (document.getElementById('fidLoginIdentifier')?.value || '').trim(),
            password: document.getElementById('fidLoginPassword')?.value || '',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Accesso non riuscito.');
        renderAuthenticatedView(data, { isAuthenticatedSession: true });
      } catch (err) {
        showAuthAlert(err.message || 'Credenziali non valide.');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Accedi alla Mia Tessera →'; }
      }
    });

    // Register
    document.getElementById('fidRegisterForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      showAuthAlert('');
      const btn = document.getElementById('fidRegisterSubmitBtn');
      if (btn) { btn.disabled = true; btn.textContent = 'Creazione account...'; }
      try {
        const res = await fetch('api/client/register', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            full_name: (document.getElementById('fidRegName')?.value || '').trim(),
            phone: (document.getElementById('fidRegPhone')?.value || '').trim(),
            email: (document.getElementById('fidRegEmail')?.value || '').trim(),
            password: document.getElementById('fidRegPassword')?.value || '',
            privacy_accepted: Boolean(document.getElementById('fidRegPrivacyCheck')?.checked),
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Registrazione non riuscita.');
        renderAuthenticatedView(data, { isAuthenticatedSession: true });
      } catch (err) {
        showAuthAlert(err.message || 'Impossibile completare la registrazione.');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = '✦ Crea Account & Attiva Tessera'; }
      }
    });

    // Password reset step 1
    document.getElementById('fidResetRequestForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      showAuthAlert('');
      const btn = document.getElementById('fidResetReqBtn');
      if (btn) { btn.disabled = true; btn.textContent = 'Invio codice...'; }
      try {
        const email = (document.getElementById('fidResetEmail')?.value || '').trim();
        const res = await fetch('api/client/password-reset/request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Impossibile inviare il codice.');
        showAuthAlert(data.message || 'Codice inviato via email!', true);
        document.getElementById('fidResetConfirmForm').hidden = false;
      } catch (err) {
        showAuthAlert(err.message || 'Errore richiesta codice.');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Invia Codice via Email'; }
      }
    });

    // Password reset step 2
    document.getElementById('fidResetConfirmForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      showAuthAlert('');
      const btn = document.getElementById('fidResetConfirmBtn');
      if (btn) { btn.disabled = true; btn.textContent = 'Aggiornamento...'; }
      try {
        const res = await fetch('api/client/password-reset/confirm', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: (document.getElementById('fidResetEmail')?.value || '').trim(),
            code: (document.getElementById('fidResetCode')?.value || '').trim(),
            new_password: document.getElementById('fidResetNewPass')?.value || '',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Codice non valido.');
        renderAuthenticatedView(data, { isAuthenticatedSession: true });
      } catch (err) {
        showAuthAlert(err.message || 'Impossibile aggiornare la password.');
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Imposta Nuova Password & Accedi'; }
      }
    });

    // Logout
    document.getElementById('fidLogoutBtn')?.addEventListener('click', async () => {
      await fetch('api/client/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
      window.history.replaceState({}, '', window.location.pathname);
      showAuthPanel('login', 'Hai effettuato la disconnessione.');
      showAuthAlert('Hai effettuato la disconnessione.', true);
    });

    document.getElementById('fidSaveHomeBtn')?.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice.catch(() => {});
        deferredInstallPrompt = null;
        return;
      }
      const guide = document.getElementById('fidHomeGuide');
      if (guide) guide.hidden = !guide.hidden;
    });

    document.getElementById('fidCopyCodeBtn')?.addEventListener('click', async () => {
      if (!currentCardCode) return;
      const btn = document.getElementById('fidCopyCodeBtn');
      try {
        await navigator.clipboard.writeText(currentCardCode);
        if (btn) {
          btn.textContent = `✓ Copiato: ${currentCardCode}`;
          setTimeout(() => { btn.textContent = '📋 Copia Codice Tessera'; }, 2200);
        }
      } catch {
        window.prompt('Codice Tessera Fedeltà:', currentCardCode);
      }
    });

    bootstrapPortal();
  });
})();
