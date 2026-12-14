/**
 * GIULIA BEAUTY STUDIO — Public Beauty Consultation Engine
 * Guides website visitors to the right treatment(s) from the live studio catalog.
 * Uses configured AI model (AI_API_KEY / AI_BASE_URL / AI_MODEL) with strict catalog grounding
 * and a fast deterministic Italian beauty fallback so consultation NEVER fails.
 */

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function buildServiceLookup(catalogData) {
  const services = (catalogData && Array.isArray(catalogData.services) ? catalogData.services : []).filter(
    (s) => Number(s.active) === 1 && Number(s.show_in_storefront) === 1
  );
  const byKey = new Map();
  for (const s of services) {
    byKey.set(String(s.service_key), {
      id: String(s.service_key),
      name: String(s.name || ''),
      category_slug: String(s.category_slug || ''),
      subgroup_label: String(s.subgroup_label || ''),
      price: Number(s.price || 0),
      duration: Number(s.duration_minutes || 30),
      desc: String(s.description || ''),
    });
  }
  return { services, byKey };
}

function pickExisting(byKey, keys) {
  const out = [];
  const seen = new Set();
  for (const k of keys || []) {
    const id = String(k || '').trim();
    if (!id || seen.has(id) || !byKey.has(id)) continue;
    seen.add(id);
    out.push(byKey.get(id));
  }
  return out;
}

function runDeterministicConsultation(rawQuery, byKey) {
  const q = normalizeText(rawQuery);
  const primary = [];
  const optional = [];
  const reasons = [];
  let tip = 'Prenotando dalla Beauty Bag puoi abbinare più trattamenti nella stessa seduta e vedere subito gli orari disponibili.';

  // 1. Bridal / Events / Makeup
  if (/\bsposa\b|matrimonio mio|mi sposo/.test(q)) {
    primary.push('makeup-1');
    optional.push('viso-2', 'nails-13', 'lashes-1');
    reasons.push('Per il giorno del matrimonio il Make up Sposa include studio morfologico, prova dedicata e altissima tenuta fotografica.');
    tip = 'Consiglio di Giulia: prenota il Trattamento Viso Relax 3–5 giorni prima e Manicure/Ciglia 1–2 giorni prima delle nozze.';
  } else if (/cerimonia|matrimonio|laurea|festa|gala|evento|testimone|invitata|damigella/.test(q)) {
    primary.push('makeup-2');
    optional.push('nails-14', 'lashes-4');
    reasons.push('Per cerimonie ed eventi speciali il Make up Cerimonia garantisce un finish sofisticato e a lunga durata anche in foto.');
  } else if (/make ?up|trucco/.test(q)) {
    primary.push('makeup-3');
    optional.push('lashes-6');
    reasons.push('Il Make up Giorno valorizza i lineamenti con un effetto luminoso, naturale ed elegante.');
  }

  // 2. Nails / Hands
  if (/mangio|onicofag|cortissim|allung|ricostru/.test(q)) {
    if (/lung|molto lung|slanciat/.test(q)) {
      primary.push('nails-18');
      reasons.push('La Ricostruzione Lunga con cartina permette di creare un allungamento strutturato e slanciato anche partendo da unghie corte.');
    } else {
      primary.push('nails-17');
      reasons.push('La Ricostruzione in gel con cartina ricostruisce un’architettura armoniosa e resistente anche su unghie corte o mangiate.');
    }
    optional.push('nails-3');
  } else if (/refill|ritocco|gia il gel|ho il gel|ricrescita/.test(q)) {
    if (/french|baby ?boomer|nail ?art|decor|strass|disegn|lavorazion/.test(q)) {
      primary.push('nails-16');
      reasons.push('Il Ritocco con lavorazioni extra è perfetto per il refill del gel con french, babyboomer o nail art su misura.');
    } else {
      primary.push('nails-15');
      reasons.push('Il Ritocco (unghie semplici) rinnova la struttura del gel con un colore monocromatico o nude impeccabile.');
    }
  } else if (/fragil|sfaldan|spezzan|debol|si rompon|rinforz|gel/.test(q) && /unghi|mani|semipermanente|gel|smalto/.test(q)) {
    if (/gel|massima tenuta|durare/.test(q)) {
      primary.push('nails-14');
      reasons.push('La Copertura in Gel rinforza l’unghia naturale creando uno scudo resistente contro urti e rotture.');
    } else {
      primary.push('nails-13');
      reasons.push('La Manicure + Semipermanente Rinforzato crea una leggera bombatura protettiva ideale per unghie che si sfaldano o si spezzano.');
    }
  } else if (/manicure|unghi|semipermanente|mani/.test(q)) {
    if (/spa|relax|massaggio|secche/.test(q)) {
      primary.push('nails-3');
      optional.push('nails-12');
      reasons.push('La Manicure Spa unisce cura delle cuticole, scrub esfoliante, maschera nutriente e massaggio distensivo.');
    } else if (/senza smalto|naturale|solo cura/.test(q)) {
      primary.push('nails-1');
      reasons.push('La Manicure classica riordina cuticole, forma e idratazione lasciando le mani curate al naturale.');
    } else {
      primary.push('nails-12');
      optional.push('nails-13');
      reasons.push('La Manicure + Semipermanente offre un colore brillante e impeccabile fino a 2–3 settimane.');
    }
  }

  // 3. Feet / Pedicure
  if (/pied|pedicur|call|tallon/.test(q)) {
    if (/call|tallon|duroni|profond|secc/.test(q)) {
      primary.push(/semipermanente|colore|lunga/.test(q) ? 'nails-9' : 'nails-10');
      reasons.push('La Pedicure Profonda tratta in modo intensivo callosità e talloni secchi restituendo comfort immediato.');
    } else if (/spa|relax|massaggio/.test(q)) {
      primary.push(/smalto/.test(q) ? 'nails-7' : 'nails-6');
      reasons.push('La Pedicure Spa è un percorso benessere completo con bagno aromatico, scrub levigante e impacco idratante.');
    } else {
      primary.push('nails-8');
      reasons.push('La Pedicure Estetica + Semipermanente garantisce piedi ordinati e colore brillante a lunga tenuta.');
    }
  }

  // 4. Lashes & Brows
  if (/ciglia|sguardo|extension|laminazion|sopraccigli|henne/.test(q)) {
    if (/extension|volume|lunghe|effetto wow/.test(q)) {
      primary.push('lashes-5');
      reasons.push('Le Extension Ciglia donano uno sguardo intenso, voluminoso e magnetico senza bisogno di mascara.');
    } else if (/corean/.test(q)) {
      primary.push('lashes-4');
      reasons.push('La Laminazione Ciglia Coreana offre un sollevamento panoramico ultra-delicato e nutriente.');
    } else if (/ciglia/.test(q)) {
      primary.push('lashes-1');
      optional.push('lashes-4');
      reasons.push('La Laminazione Ciglia curva, tinge e nutre alla cheratina le tue ciglia naturali per settimane.');
    }

    if (/henne|vuoti|radi|riemp/.test(q)) {
      primary.push('lashes-3');
      reasons.push('L’Henné Sopracciglia riempie delicatamente i piccoli vuoti su pelo e pelle con un risultato naturale.');
    } else if (/mappatura|forma|tinta|disegn/.test(q)) {
      primary.push('lashes-6');
      reasons.push('La Mappatura + Tinta studia le proporzioni del tuo viso per definire l’arcata sopraccigliare ideale.');
    } else if (/sopraccigli/.test(q)) {
      primary.push('lashes-2');
      reasons.push('La Laminazione Sopracciglia disciplina e fissa il pelo per un effetto pieno, ordinato e naturale.');
    }
  }

  // 5. Hair Removal / Epilation
  if (/ceretta|epilazion|brasilian|peli|inguine|gambe|ascelle|baffett/.test(q)) {
    const wantsBras = /brasilian|sensibil|dolor|delicat|rossor|irritaz/.test(q);
    if (/inguine/.test(q)) {
      primary.push(wantsBras ? (/parzial|bikini/.test(q) ? 'bras-1' : 'bras-2') : (/parzial|bikini/.test(q) ? 'epi-3' : 'epi-4'));
    }
    if (/ascell/.test(q)) primary.push(wantsBras ? 'bras-3' : 'epi-5');
    if (/gamb/.test(q)) primary.push(/mezza/.test(q) ? 'epi-2' : 'epi-1');
    if (/baffett/.test(q)) primary.push(wantsBras ? 'bras-4' : 'epi-7');
    if (!primary.length) {
      primary.push('bras-2', 'bras-3');
    }
    reasons.push(
      wantsBras
        ? 'La Resina Brasiliana ingloba solo il pelo senza aderire alla pelle: è ideale per zone delicate, pelli sensibili e riduce drasticamente il fastidio.'
        : 'La nostra epilazione in studio lascia la pelle liscia e lenita a lungo; per le zone più delicate puoi anche optare per la linea Brasiliana.'
    );
  }

  // 6. Facial
  if (/viso|pelle|punti neri|impur|acne|pulizia|luminos|rilass/.test(q)) {
    if (/relax|massaggio|stress|idrat|stanc/.test(q)) {
      primary.push('viso-2');
      reasons.push('Il Trattamento Viso Relax abbina massaggio olistico viso-collo-décolleté ad attivi idratanti e distensivi.');
    } else {
      primary.push('viso-1');
      reasons.push('La Pulizia Viso offre detersione profonda, esfoliazione, purificazione e maschera illuminante su misura.');
    }
  }

  // Fallback if query is generic
  if (!primary.length) {
    primary.push('nails-12', 'lashes-6');
    optional.push('viso-2');
    reasons.push('Per iniziare con un rituale versatile e amatissimo in studio, ti consigliamo l’abbinamento Mani + Sguardo: curato, elegante e adatto a ogni giorno.');
  }

  const primaryServices = pickExisting(byKey, primary);
  const primarySet = new Set(primaryServices.map((s) => s.id));
  const optionalServices = pickExisting(byKey, optional).filter((s) => !primarySet.has(s.id)).slice(0, 3);

  return {
    mode: 'smart_guide',
    headline: 'Consulenza Su Misura per Te',
    explanation: reasons.join(' '),
    tip,
    primary_services: primaryServices,
    optional_services: optionalServices,
  };
}

async function runPublicBeautyConsultation({ query, catalogData, activePromotions = [] }) {
  const cleanQuery = String(query || '').trim().slice(0, 500);
  const { services, byKey } = buildServiceLookup(catalogData);
  if (!cleanQuery) {
    const err = new Error('Scrivi la tua esigenza per ricevere una consulenza personalizzata.');
    err.status = 422;
    throw err;
  }

  const aiApiKey = String(process.env.AI_API_KEY || '').trim();
  const baseUrl = String(process.env.AI_BASE_URL || 'https://openlimits.app/v1').trim().replace(/\/+$/, '');
  const model = String(process.env.AI_MODEL || 'openai/gpt-6-luna').trim();
  const fetchFn = globalThis.__GBS_AI_FETCH__ || fetch;

  if (!aiApiKey || process.env.GBS_DISABLE_PUBLIC_AI === '1') {
    return runDeterministicConsultation(cleanQuery, byKey);
  }

  const catalogCompact = services
    .map((s) => `- ${s.service_key} | ${s.name} | €${Number(s.price || 0)} | ${Number(s.duration_minutes || 30)}min | ${s.description || ''}`)
    .join('\n');

  const promosCompact = (activePromotions || [])
    .slice(0, 5)
    .map((p) => `- PROMO "${p.title}": €${Number(p.promo_price || 0)} (invece di €${Number(p.original_price || 0)})`)
    .join('\n');

  const systemPrompt = [
    'Sei la Consulente di Bellezza digitale di Giulia Beauty Studio (Nails & Makeup a Verdellino, BG).',
    'Il tuo compito è guidare la cliente alla scelta dei trattamenti PIÙ APPROPRIATI prendendoli ESCLUSIVAMENTE dal listino reale fornito sotto.',
    'Regole tassative:',
    '1. Rispondi SEMPRE in italiano elegante, caldo, rassicurante e conciso (max 3 frasi di spiegazione).',
    '2. Consiglia SOLO codici `service_key` presenti nel listino fornito. Non inventare mai servizi o prezzi.',
    '3. Distingui bene: unghie fragili/sfaldate -> nails-13 (semipermanente rinforzato) o nails-14 (copertura gel); unghie corte/onicofagia da allungare -> nails-17/nails-18; refill -> nails-15/nails-16; pelle sensibile epilazione -> linea bras-* (brasiliana); callosità piedi -> nails-9/nails-10.',
    '4. Restituisci ESCLUSIVAMENTE un oggetto JSON valido con questa struttura (nessun markdown, nessun testo fuori dal JSON):',
    '{"headline":"titolo breve max 7 parole","explanation":"spiegazione personalizzata del perché questi trattamenti sono ideali","tip":"un consiglio pratico breve di Giulia","primary_ids":["service_key1"],"optional_ids":["service_key2"]}',
    '',
    'LISTINO UFFICIALE:',
    catalogCompact,
    promosCompact ? `\nPROMO ATTIVE:\n${promosCompact}` : '',
  ].join('\n');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 11000);
  try {
    const apiRes = await fetchFn(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${aiApiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.35,
        max_tokens: 450,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: cleanQuery },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!apiRes.ok) {
      return runDeterministicConsultation(cleanQuery, byKey);
    }
    const payload = await apiRes.json();
    const rawContent = String(payload?.choices?.[0]?.message?.content || '').trim();
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return runDeterministicConsultation(cleanQuery, byKey);
    }
    const parsed = JSON.parse(jsonMatch[0]);
    const primaryServices = pickExisting(byKey, parsed.primary_ids).slice(0, 4);
    if (!primaryServices.length) {
      return runDeterministicConsultation(cleanQuery, byKey);
    }
    const primarySet = new Set(primaryServices.map((s) => s.id));
    const optionalServices = pickExisting(byKey, parsed.optional_ids)
      .filter((s) => !primarySet.has(s.id))
      .slice(0, 3);

    return {
      mode: 'ai',
      headline: String(parsed.headline || 'Il Consiglio di Giulia per Te').trim().slice(0, 90),
      explanation: String(parsed.explanation || '').trim().slice(0, 520),
      tip: String(parsed.tip || '').trim().slice(0, 260),
      primary_services: primaryServices,
      optional_services: optionalServices,
    };
  } catch {
    clearTimeout(timer);
    return runDeterministicConsultation(cleanQuery, byKey);
  }
}

module.exports = {
  runPublicBeautyConsultation,
};
