/**
 * GIULIA BEAUTY STUDIO — Public Digital Fidelity Card Client
 */
(function () {
  'use strict';

  const STORAGE_TOKEN_KEY = 'gbs_fidelity_token_v1';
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

  function formatHistoryDate(str) {
    if (!str) return '';
    const m = String(str).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(str).slice(0, 16);
    return `${m[3]}/${m[2]}/${m[1]}`;
  }

  function showLookup(errorMsg = '') {
    document.getElementById('fidLoadingPanel').hidden = true;
    document.getElementById('fidCardView').hidden = true;
    document.getElementById('fidLookupPanel').hidden = false;
    const alertEl = document.getElementById('fidLookupAlert');
    if (alertEl) {
      alertEl.hidden = !errorMsg;
      alertEl.textContent = errorMsg || '';
    }
  }

  function renderCard(payload) {
    const cfg = payload.config || {};
    const card = payload.card || {};
    currentCardCode = card.code || '';

    document.getElementById('fidLoadingPanel').hidden = true;
    document.getElementById('fidLookupPanel').hidden = true;
    document.getElementById('fidCardView').hidden = false;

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
      const sym = isLast ? (isFilled ? '🎁' : '🎁') : isFilled ? '♥' : '♡';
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

    const totalEarned = Number(card.total_stamps_earned || 0);
    const redeemed = Number(card.rewards_redeemed || 0);
    document.getElementById('fidStatsSummary').textContent =
      `Timbri totali accumulati: ${totalEarned} · Premi già riscattati: ${redeemed}. Ogni appuntamento completato aggiunge automaticamente 1 timbro ♡`;

    const historyEl = document.getElementById('fidHistoryList');
    const history = Array.isArray(card.history) ? card.history : [];
    if (!history.length) {
      historyEl.innerHTML = '<div class="fid-history-item"><span>Nessun timbro registrato ancora — il tuo primo appuntamento attiverà la raccolta ♡</span></div>';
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
                <div style="font-size:0.71rem;color:var(--ink-soft);margin-top:2px;">${esc(formatHistoryDate(ev.at))}</div>
              </div>
              <span class="fid-history-delta ${cls}">${badge}</span>
            </div>`;
        })
        .join('');
    }
  }

  async function loadCardByToken(token) {
    try {
      const res = await fetch(`api/public/fidelity/card?c=${encodeURIComponent(token)}`);
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Tessera non trovata.');
      }
      try { localStorage.setItem(STORAGE_TOKEN_KEY, token); } catch {}
      renderCard(data);
    } catch (err) {
      showLookup(err.message || 'Tessera non trovata.');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    let token = (params.get('c') || params.get('token') || '').trim();
    if (!token) {
      try { token = localStorage.getItem(STORAGE_TOKEN_KEY) || ''; } catch {}
    }

    if (token) {
      loadCardByToken(token);
    } else {
      showLookup('');
    }

    document.getElementById('fidLookupForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const phone = (document.getElementById('fidPhoneInput')?.value || '').trim();
      const btn = document.getElementById('fidLookupBtn');
      const alertEl = document.getElementById('fidLookupAlert');
      if (alertEl) alertEl.hidden = true;
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Ricerca in corso...';
      }
      try {
        const res = await fetch('api/public/fidelity/lookup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Impossibile verificare il numero.');
        }
        if (!data.found) {
          if (alertEl) {
            alertEl.hidden = false;
            alertEl.textContent = data.message || 'Numero non trovato nel Club Fedeltà.';
          }
          return;
        }
        const nextUrl = `${window.location.pathname}?c=${encodeURIComponent(data.token)}`;
        window.history.replaceState({}, '', nextUrl);
        await loadCardByToken(data.token);
      } catch (err) {
        if (alertEl) {
          alertEl.hidden = false;
          alertEl.textContent = err.message || 'Errore di connessione.';
        }
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Apri la mia Tessera →';
        }
      }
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
  });
})();
