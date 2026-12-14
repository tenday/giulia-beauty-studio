/**
 * GIULIA BEAUTY STUDIO — Transactional Email Mailer (SMTP via Nodemailer)
 * Sends:
 *  1) Instant booking alert email to the studio (SMTP_NOTIFY_TO / prenotazioni@giuliabeautystudio.com)
 *  2) Boutique booking confirmation email to the client (when clientEmail is provided)
 */

const fs = require('fs');
const path = require('path');

const MAIL_LOGO_CID = 'gbs-logo@giuliabeautystudio.com';
const MAIL_LOGO_PATH = path.join(__dirname, '..', 'assets', 'apple-touch-icon.png');

let nodemailer = null;
try {
  nodemailer = require('nodemailer');
} catch {
  nodemailer = null;
}

let cachedTransport = null;
let cachedTransportKey = '';

function getSmtpConfig() {
  const host = String(process.env.SMTP_HOST || '').trim();
  const port = Number.parseInt(String(process.env.SMTP_PORT || '465'), 10) || 465;
  const secureEnv = String(process.env.SMTP_SECURE || '').trim().toLowerCase();
  const secure = secureEnv ? secureEnv === 'true' || secureEnv === '1' : port === 465;
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '').trim();
  const from = String(process.env.SMTP_FROM || (user ? `Giulia Beauty Studio <${user}>` : '')).trim();
  const notifyTo = String(process.env.SMTP_NOTIFY_TO || user || '').trim();
  const configured = Boolean(nodemailer && host && user && pass);
  return { configured, host, port, secure, user, pass, from, notifyTo };
}

function getTransport() {
  const cfg = getSmtpConfig();
  if (!cfg.configured) return null;
  const key = `${cfg.host}:${cfg.port}:${cfg.secure}:${cfg.user}:${cfg.pass.length}`;
  if (cachedTransport && cachedTransportKey === key) return cachedTransport;
  cachedTransport = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 15000,
  });
  cachedTransportKey = key;
  return cachedTransport;
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatItDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) return String(isoDate || '');
  const months = [
    'Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno',
    'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre',
  ];
  const [y, m, d] = String(isoDate).split('-').map(Number);
  return `${d} ${months[(m || 1) - 1] || ''} ${y}`.trim();
}

function formatEuro(amount) {
  const n = Number(amount || 0);
  return `€ ${n.toFixed(2).replace('.', ',')}`;
}

function formatWaPhone(phone) {
  let clean = String(phone || '').replace(/[^\d]/g, '');
  if (!clean) return '';
  if (clean.startsWith('00')) clean = clean.slice(2);
  return clean.startsWith('39') ? clean : `39${clean}`;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function wrapBoutiqueHtml({ preheader, title, subtitle, bodyHtml, ctaLabel, ctaUrl }) {
  const ctaBlock = ctaLabel && ctaUrl
    ? `<div style="margin:26px 0 8px;text-align:center;">
         <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:12px 26px;background:#5A222B;color:#FFFFFF;text-decoration:none;border-radius:999px;font-family:Montserrat,Arial,sans-serif;font-size:13px;font-weight:600;letter-spacing:0.4px;">${escapeHtml(ctaLabel)}</a>
       </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="it">
<head><meta charset="UTF-8" /></head>
<body style="margin:0;padding:0;background:#FCF7F8;font-family:Montserrat,Arial,sans-serif;color:#3B1B21;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader || title)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FCF7F8;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#FFFFFF;border:1px solid #F0DDE1;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:#5A222B;padding:24px 24px 20px;text-align:center;">
              <div style="margin:0 auto 10px;width:64px;height:64px;border-radius:16px;overflow:hidden;background:#FCF7F8;border:2px solid #F3C6CE;">
                <img src="cid:${MAIL_LOGO_CID}" alt="Giulia Beauty Studio" width="64" height="64" style="display:block;width:64px;height:64px;border:0;outline:none;" />
              </div>
              <div style="font-family:Georgia,serif;font-size:21px;letter-spacing:1.2px;color:#FFF8F9;font-weight:600;">GIULIA BEAUTY STUDIO</div>
              <div style="font-size:11px;letter-spacing:1.6px;color:#F3C6CE;margin-top:4px;text-transform:uppercase;">Nails &amp; Makeup · Verdellino (BG)</div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 24px 20px;">
              <h1 style="margin:0 0 6px;font-family:Georgia,serif;font-size:22px;color:#5A222B;font-weight:600;">${escapeHtml(title)}</h1>
              ${subtitle ? `<p style="margin:0 0 18px;font-size:13px;color:#7A5159;line-height:1.5;">${escapeHtml(subtitle)}</p>` : ''}
              ${bodyHtml}
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="background:#FDF8F9;border-top:1px solid #F0DDE1;padding:16px 24px;text-align:center;font-size:11px;color:#8D656D;line-height:1.6;">
              Giulia Beauty Studio · Via Principe Amedeo 17, Verdellino (BG) · P.IVA 04957160163<br/>
              WhatsApp: +39 331 504 5135 · <a href="https://giuliabeautystudio.com" style="color:#5A222B;text-decoration:none;">giuliabeautystudio.com</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function sendRawEmail({ to, subject, text, html, replyTo = '' }) {
  const cfg = getSmtpConfig();
  if (process.env.GBS_DISABLE_EMAIL === '1') {
    return { sent: true, dryRun: true, to };
  }
  if (!cfg.configured) {
    return { sent: false, skipped: true, reason: 'SMTP_NOT_CONFIGURED' };
  }
  const transport = getTransport();
  const attachments = [];
  if (html && html.includes(`cid:${MAIL_LOGO_CID}`) && fs.existsSync(MAIL_LOGO_PATH)) {
    attachments.push({
      filename: 'giulia-beauty-logo.png',
      path: MAIL_LOGO_PATH,
      cid: MAIL_LOGO_CID,
      contentDisposition: 'inline',
    });
  }
  const info = await transport.sendMail({
    from: cfg.from,
    to,
    subject,
    text,
    html,
    ...(attachments.length ? { attachments } : {}),
    ...(replyTo ? { replyTo } : {}),
  });
  return { sent: true, messageId: info && info.messageId ? info.messageId : '' };
}

async function sendBookingEmails(booking) {
  const cfg = getSmtpConfig();
  if (!cfg.configured && process.env.GBS_DISABLE_EMAIL !== '1') {
    return { admin: { sent: false, skipped: true }, client: { sent: false, skipped: true } };
  }

  const isVoucher = booking.mode === 'voucher';
  const clientName = String(booking.clientName || 'Cliente').trim();
  const clientPhone = String(booking.clientPhoneRaw || booking.clientPhone || '').trim();
  const clientEmail = String(booking.clientEmail || '').trim();
  const dateLabel = formatItDate(booking.appointmentDate);
  const timeLabel = String(booking.startTime || '').slice(0, 5);
  const services = String(booking.servicesSummary || 'Trattamento').trim();
  const totalEuro = formatEuro(booking.totalPrice);
  const bookingCode = String(booking.bookingCode || '').trim();
  const notes = String(booking.notes || '').trim();
  const paymentMethod = String(booking.paymentMethod || 'studio');
  const paymentLabel =
    paymentMethod === 'stripe_online'
      ? 'Carta / Apple Pay (Online)'
      : paymentMethod === 'paypal_online'
      ? 'PayPal (Online)'
      : 'Pagamento in Studio';

  const origin = String(booking.origin || 'https://giuliabeautystudio.com').replace(/\/+$/, '');
  const inboxUrl = `${origin}/agenda.html?view=inbox`;
  const waDigits = formatWaPhone(clientPhone);
  const waLink = waDigits ? `https://wa.me/${waDigits}` : '';

  const results = { admin: null, client: null };

  // 1) Admin notification email to studio mailbox
  if (cfg.notifyTo) {
    const adminSubject = isVoucher
      ? `✨ Nuova richiesta Voucher dal sito: ${clientName}`
      : `✨ Nuova prenotazione dal sito: ${clientName} (${dateLabel} ${timeLabel})`;

    const adminRows = [
      ['Cliente', escapeHtml(clientName)],
      ['Telefono', waLink ? `<a href="${escapeHtml(waLink)}" style="color:#5A222B;font-weight:600;text-decoration:none;">${escapeHtml(clientPhone)} (WhatsApp)</a>` : escapeHtml(clientPhone || '—')],
      ...(clientEmail ? [['Email', escapeHtml(clientEmail)]] : []),
      ...(!isVoucher ? [['Data e ora', `<strong>${escapeHtml(dateLabel)}</strong> alle <strong>${escapeHtml(timeLabel)}</strong>`]] : []),
      ['Trattamento', escapeHtml(services)],
      ['Importo', `<strong>${escapeHtml(totalEuro)}</strong> (${escapeHtml(paymentLabel)})`],
      ...(bookingCode ? [['Codice', `<code>${escapeHtml(bookingCode)}</code>`]] : []),
      ...(notes ? [['Note cliente', escapeHtml(notes)]] : []),
    ];

    const adminTable = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:13px;">
      ${adminRows.map(([k, v]) => `<tr>
        <td style="padding:8px 10px;border-bottom:1px solid #F3E4E7;color:#7A5159;width:34%;vertical-align:top;">${k}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #F3E4E7;color:#3B1B21;vertical-align:top;">${v}</td>
      </tr>`).join('')}
    </table>`;

    const adminHtml = wrapBoutiqueHtml({
      preheader: `${clientName} ha prenotato ${services}`,
      title: isVoucher ? 'Nuova richiesta Voucher dal sito' : 'Nuova prenotazione ricevuta dal sito',
      subtitle: 'Questa prenotazione è già presente nella Casella di Posta e in Agenda.',
      bodyHtml: adminTable,
      ctaLabel: 'Apri Casella di Posta',
      ctaUrl: inboxUrl,
    });

    const adminText = [
      isVoucher ? 'Nuova richiesta Voucher dal sito' : 'Nuova prenotazione dal sito',
      `Cliente: ${clientName}`,
      `Telefono: ${clientPhone || '-'}`,
      clientEmail ? `Email: ${clientEmail}` : '',
      !isVoucher ? `Quando: ${dateLabel} alle ${timeLabel}` : '',
      `Trattamento: ${services}`,
      `Importo: ${totalEuro} (${paymentLabel})`,
      bookingCode ? `Codice: ${bookingCode}` : '',
      notes ? `Note: ${notes}` : '',
      `Gestionale: ${inboxUrl}`,
    ].filter(Boolean).join('\n');

    try {
      results.admin = await sendRawEmail({
        to: cfg.notifyTo,
        subject: adminSubject,
        text: adminText,
        html: adminHtml,
        replyTo: isValidEmail(clientEmail) ? clientEmail : '',
      });
    } catch (err) {
      console.error('[MAILER ADMIN ERROR]', err && err.message ? err.message : err);
      results.admin = { sent: false, error: err && err.message ? err.message : 'SMTP error' };
    }
  }

  // 2) Confirmation email to the client (only if client provided a valid email)
  if (isValidEmail(clientEmail)) {
    const clientSubject = isVoucher
      ? 'Richiesta Voucher ricevuta — Giulia Beauty Studio'
      : `Prenotazione confermata: ${dateLabel} ore ${timeLabel} — Giulia Beauty Studio`;

    const clientRows = [
      ...(!isVoucher ? [['Quando', `<strong>${escapeHtml(dateLabel)}</strong> alle <strong>${escapeHtml(timeLabel)}</strong>`]] : []),
      ['Trattamento', escapeHtml(services)],
      ['Importo', `<strong>${escapeHtml(totalEuro)}</strong> (${escapeHtml(paymentLabel)})`],
      ...(bookingCode ? [['Codice prenotazione', `<code>${escapeHtml(bookingCode)}</code>`]] : []),
      ['Dove', 'Via Principe Amedeo 17, Verdellino (BG)'],
    ];

    const clientTable = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:13px;">
      ${clientRows.map(([k, v]) => `<tr>
        <td style="padding:8px 10px;border-bottom:1px solid #F3E4E7;color:#7A5159;width:36%;vertical-align:top;">${k}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #F3E4E7;color:#3B1B21;vertical-align:top;">${v}</td>
      </tr>`).join('')}
    </table>`;

    const clientHtml = wrapBoutiqueHtml({
      preheader: isVoucher
        ? 'Abbiamo ricevuto la tua richiesta Voucher da Giulia Beauty Studio.'
        : `Ti aspettiamo il ${dateLabel} alle ${timeLabel} da Giulia Beauty Studio.`,
      title: `Ciao ${clientName} ♡`,
      subtitle: isVoucher
        ? 'Grazie per la tua richiesta! Ti contatteremo a breve per preparare il tuo Voucher personalizzato.'
        : 'La tua prenotazione presso Giulia Beauty Studio è registrata. Ecco il riepilogo del tuo appuntamento:',
      bodyHtml: clientTable,
      ctaLabel: 'Scrivici su WhatsApp',
      ctaUrl: 'https://wa.me/393315045135',
    });

    const clientText = [
      `Ciao ${clientName},`,
      isVoucher
        ? 'abbiamo ricevuto la tua richiesta Voucher presso Giulia Beauty Studio.'
        : 'la tua prenotazione presso Giulia Beauty Studio è confermata!',
      !isVoucher ? `Data e ora: ${dateLabel} alle ${timeLabel}` : '',
      `Trattamento: ${services}`,
      `Importo: ${totalEuro} (${paymentLabel})`,
      bookingCode ? `Codice: ${bookingCode}` : '',
      'Indirizzo: Via Principe Amedeo 17, Verdellino (BG)',
      'Per qualsiasi necessità scrivici su WhatsApp: +39 331 504 5135',
    ].filter(Boolean).join('\n');

    try {
      results.client = await sendRawEmail({
        to: clientEmail,
        subject: clientSubject,
        text: clientText,
        html: clientHtml,
      });
    } catch (err) {
      console.error('[MAILER CLIENT ERROR]', err && err.message ? err.message : err);
      results.client = { sent: false, error: err && err.message ? err.message : 'SMTP error' };
    }
  }

  return results;
}

async function sendPostAppointmentFeedbackEmail(appt) {
  const cfg = getSmtpConfig();
  const clientEmail = String(appt.client_email || appt.clientEmail || '').trim();
  if (!isValidEmail(clientEmail)) {
    return { sent: false, skipped: true, reason: 'INVALID_CLIENT_EMAIL' };
  }
  if (!cfg.configured && process.env.GBS_DISABLE_EMAIL !== '1') {
    return { sent: false, skipped: true, reason: 'SMTP_NOT_CONFIGURED' };
  }

  const clientName = String(appt.client_name || appt.clientName || 'Cliente').trim();
  const services = String(appt.services_summary || appt.servicesSummary || 'il tuo trattamento').trim();
  const dateLabel = formatItDate(appt.appointment_date || appt.appointmentDate || '');
  const reviewUrl = String(
    process.env.GOOGLE_REVIEW_URL || 'https://share.google/Qiq9lctmmpxYgzFgI'
  ).trim();
  const waFeedbackText = encodeURIComponent(
    `Ciao Giulia ♡ Volevo condividere con te il mio feedback sull'appuntamento di oggi (${services})!`
  );
  const waUrl = `https://wa.me/393315045135?text=${waFeedbackText}`;
  const igUrl = 'https://www.instagram.com/giuliabeautystudio_bergamo/';

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:13.5px;color:#3B1B21;line-height:1.65;">
      È stato un vero piacere averti in studio${dateLabel ? ` il <strong>${escapeHtml(dateLabel)}</strong>` : ''} per <strong>${escapeHtml(services)}</strong>.
    </p>
    <p style="margin:0 0 16px;font-size:13.5px;color:#3B1B21;line-height:1.65;">
      La tua opinione per noi è preziosissima: raccontaci com’è andata la tua esperienza! Bastano 30 secondi per lasciarci un feedback o una recensione e aiutarci a coccolarti sempre meglio.
    </p>
    <div style="background:#FDF7F8;border:1px solid #F0DDE1;border-radius:12px;padding:14px 16px;margin:16px 0 8px;font-size:12.5px;color:#5A222B;line-height:1.65;">
      <strong>Altri modi per condividere la tua esperienza:</strong><br/>
      💬 <a href="${escapeHtml(waUrl)}" style="color:#5A222B;font-weight:600;">Scrivici un messaggio su WhatsApp</a><br/>
      📸 <a href="${escapeHtml(igUrl)}" style="color:#5A222B;font-weight:600;">Taggaci su Instagram @giuliabeautystudio_bergamo</a> nelle tue storie<br/>
      ✉️ Oppure <strong>rispondi direttamente a questa email</strong>: leggiamo ogni messaggio personalmente!
    </div>`;

  const html = wrapBoutiqueHtml({
    preheader: `Grazie ${clientName} ♡ Raccontaci com'è andata la tua esperienza da Giulia Beauty Studio!`,
    title: `Grazie per la tua visita, ${clientName} ♡`,
    subtitle: 'Com’è andato il tuo appuntamento? Ci piacerebbe tantissimo conoscere il tuo parere.',
    bodyHtml,
    ctaLabel: '⭐ Lascia una Recensione su Google',
    ctaUrl: reviewUrl,
  });

  const text = [
    `Ciao ${clientName} ♡`,
    '',
    `Grazie per essere stata da Giulia Beauty Studio per: ${services}.`,
    'Ci piacerebbe tantissimo sapere com’è andata la tua esperienza!',
    '',
    `⭐ Lascia una recensione su Google: ${reviewUrl}`,
    `💬 Scrivici su WhatsApp: ${waUrl}`,
    `📸 Taggaci su Instagram: ${igUrl}`,
    '✉️ Oppure rispondi direttamente a questa email con il tuo feedback.',
    '',
    'A prestissimo,',
    'Giulia Beauty Studio — Verdellino (BG)',
  ].join('\n');

  return sendRawEmail({
    to: clientEmail,
    subject: 'Com’è andata oggi? Condividi la tua esperienza ✨ — Giulia Beauty Studio',
    text,
    html,
    replyTo: cfg.user || 'prenotazioni@giuliabeautystudio.com',
  });
}

async function sendTestEmail(toOverride = '', type = 'test') {
  const cfg = getSmtpConfig();
  const target = String(toOverride || cfg.notifyTo || '').trim();
  if (!isValidEmail(target)) {
    const err = new Error('Indirizzo email destinatario non valido.');
    err.status = 422;
    throw err;
  }
  if (type === 'feedback') {
    return sendPostAppointmentFeedbackEmail({
      client_name: 'Giulia (Anteprima)',
      client_email: target,
      services_summary: 'Refill Gel + Nail Art',
      appointment_date: new Date().toISOString().slice(0, 10),
    });
  }
  const html = wrapBoutiqueHtml({
    preheader: 'Test configurazione SMTP Giulia Beauty Studio',
    title: 'Email SMTP configurata correttamente ✓',
    subtitle: 'Il server di Giulia Beauty Studio è pronto a inviare conferme alle clienti e notifiche prenotazioni.',
    bodyHtml: `<p style="font-size:13px;color:#3B1B21;line-height:1.6;margin:0;">Casella attiva: <strong>${escapeHtml(cfg.user || target)}</strong><br/>Server SMTP: <code>${escapeHtml(cfg.host)}:${escapeHtml(cfg.port)}</code></p>`,
    ctaLabel: 'Apri il Gestionale',
    ctaUrl: 'https://giuliabeautystudio.com/agenda.html?view=inbox',
  });
  return sendRawEmail({
    to: target,
    subject: '✓ Test Email SMTP — Giulia Beauty Studio',
    text: `Email SMTP configurata correttamente per Giulia Beauty Studio (${cfg.user || target}).`,
    html,
  });
}

async function sendFidelityCardEmail({ clientName, clientEmail, cardUrl, code, stamps, stampsRequired, rewardTitle }) {
  const cfg = getSmtpConfig();
  const target = String(clientEmail || '').trim();
  if (!isValidEmail(target)) {
    const err = new Error('La cliente non ha un indirizzo email valido in scheda.');
    err.status = 422;
    throw err;
  }
  const safeName = String(clientName || 'Cliente').trim();
  const reqNum = Math.max(1, Number(stampsRequired || 10));
  const curNum = Math.max(0, Number(stamps || 0));
  const rem = Math.max(0, reqNum - curNum);
  const ready = curNum >= reqNum;

  const progressMsg = ready
    ? `🎉 <strong>Hai già sbloccato il tuo premio!</strong> Mostra la tua tessera in studio per riscattare: <strong>${escapeHtml(rewardTitle)}</strong>.`
    : `Hai attualmente <strong>${curNum} di ${reqNum} timbri</strong>: ti ${rem === 1 ? 'manca solo 1 trattamento' : `mancano ${rem} trattamenti`} per sbloccare <strong>${escapeHtml(rewardTitle)}</strong>!`;

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:13.5px;color:#3B1B21;line-height:1.65;">
      Ecco la tua <strong>Tessera Fedeltà Digitale</strong> di Giulia Beauty Studio: puoi salvarla sulla schermata Home del telefono e controllare i tuoi timbri in qualsiasi momento.
    </p>
    <div style="background:#FDF7F8;border:1px solid #F0DDE1;border-radius:14px;padding:16px 18px;margin:14px 0;text-align:center;">
      <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#8D5A64;margin-bottom:6px;">Codice Tessera · ${escapeHtml(code || '')}</div>
      <div style="font-family:Georgia,serif;font-size:28px;font-weight:700;color:#5A222B;margin-bottom:6px;">${curNum} / ${reqNum} ♡</div>
      <div style="font-size:12.5px;color:#5A222B;line-height:1.5;">${progressMsg}</div>
    </div>`;

  const html = wrapBoutiqueHtml({
    preheader: `La tua Tessera Fedeltà Giulia Beauty Studio (${curNum}/${reqNum} timbri)`,
    title: `La tua Tessera Fedeltà, ${safeName} ♡`,
    subtitle: 'Club Esclusivo Giulia Beauty Studio — Verdellino (BG)',
    bodyHtml,
    ctaLabel: '💳 Apri la Tua Tessera Fedeltà',
    ctaUrl: cardUrl,
  });

  const text = [
    `Ciao ${safeName} ♡`,
    `Ecco la tua Tessera Fedeltà Giulia Beauty Studio (${code || ''}).`,
    `Timbri attuali: ${curNum} su ${reqNum}.`,
    ready ? `PREMIO SBLOCCATO: ${rewardTitle}!` : `Ti mancano ${rem} timbri per: ${rewardTitle}.`,
    `Apri la tua tessera qui: ${cardUrl}`,
  ].join('\n');

  return sendRawEmail({
    to: target,
    subject: ready
      ? '🎁 Hai sbloccato il tuo Premio Fedeltà! — Giulia Beauty Studio'
      : `💳 La tua Tessera Fedeltà (${curNum}/${reqNum} ♡) — Giulia Beauty Studio`,
    text,
    html,
    replyTo: cfg.user || 'prenotazioni@giuliabeautystudio.com',
  });
}

async function sendClientResetOtpEmail({ email, code }) {
  const cfg = getSmtpConfig();
  const target = String(email || '').trim();
  if (!isValidEmail(target)) return { sent: false, skipped: true };

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:13.5px;color:#3B1B21;line-height:1.6;">
      Hai richiesto il recupero password per la tua <strong>Area Cliente &amp; Tessera Fedeltà</strong> di Giulia Beauty Studio.
    </p>
    <div style="background:#FDF7F8;border:1px solid #F0DDE1;border-radius:14px;padding:18px;margin:14px 0;text-align:center;">
      <div style="font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#8D5A64;margin-bottom:6px;">Codice di verifica (valido 15 minuti)</div>
      <div style="font-family:monospace;font-size:30px;font-weight:700;letter-spacing:6px;color:#5A222B;">${escapeHtml(code)}</div>
    </div>
    <p style="margin:0;font-size:12px;color:#7A5159;">Se non hai richiesto tu questa operazione puoi ignorare questa email.</p>`;

  const html = wrapBoutiqueHtml({
    preheader: `Codice recupero password Area Cliente: ${code}`,
    title: 'Recupero Password Area Cliente',
    subtitle: 'Inserisci questo codice di 6 cifre nella pagina di accesso.',
    bodyHtml,
  });

  return sendRawEmail({
    to: target,
    subject: `Codice recupero password: ${code} — Giulia Beauty Studio`,
    text: `Il tuo codice di verifica per reimpostare la password dell'Area Cliente Giulia Beauty Studio è: ${code} (valido 15 minuti).`,
    html,
    replyTo: cfg.user || 'prenotazioni@giuliabeautystudio.com',
  });
}

module.exports = {
  getSmtpConfig,
  sendBookingEmails,
  sendPostAppointmentFeedbackEmail,
  sendFidelityCardEmail,
  sendClientResetOtpEmail,
  sendTestEmail,
};
