/* Logica di estrazione dei turni da parole con coordinate.
 * Una "parola" è {text, x0, x1, top}. Funziona sia nel browser sia in Node. */
(function (root) {
  'use strict';

  /** Trova la riga d'intestazione con i numeri 1..n e restituisce i centri x. */
  function colonneGiorni(parole) {
    const gruppi = new Map();
    for (const w of parole) {
      if (/^\d{1,2}$/.test(w.text) && +w.text >= 1 && +w.text <= 31) {
        const k = Math.round(w.top / 3);
        if (!gruppi.has(k)) gruppi.set(k, []);
        gruppi.get(k).push(w);
      }
    }
    let migliore = [];
    for (const ws of gruppi.values()) {
      ws.sort((a, b) => a.x0 - b.x0);
      const seq = [];
      let atteso = 1;
      for (const w of ws) if (+w.text === atteso) { seq.push(w); atteso++; }
      if (seq.length > migliore.length) migliore = seq;
    }
    if (migliore.length < 28) throw new Error('Intestazione dei giorni non trovata');
    return migliore.map(w => (w.x0 + w.x1) / 2);
  }

  function indiceGiorno(xc, centri) {
    const passo = (centri[centri.length - 1] - centri[0]) / (centri.length - 1);
    if (xc < centri[0] - passo / 2 || xc > centri[centri.length - 1] + passo / 2) return -1;
    let best = 0;
    for (let i = 1; i < centri.length; i++)
      if (Math.abs(centri[i] - xc) < Math.abs(centri[best] - xc)) best = i;
    return best;
  }

  function celleRiga(parole, centri, topMin, topMax) {
    const celle = centri.map(() => []);
    for (const w of parole) {
      if (w.top < topMin || w.top >= topMax) continue;
      const i = indiceGiorno((w.x0 + w.x1) / 2, centri);
      if (i >= 0) celle[i].push(w);
    }
    return celle.map(c => c
      .sort((a, b) => Math.round(a.top) - Math.round(b.top) || a.x0 - b.x0)
      .map(w => w.text).join(' '));
  }

  const ordina = rows => rows.sort((a, b) => Math.round(a.top) - Math.round(b.top) || a.x0 - b.x0);

  /** Modello OTAS: ancora = parola "Matr." a sinistra. */
  function paginaOtas(parole) {
    const centri = colonneGiorni(parole);
    const passo = (centri[centri.length - 1] - centri[0]) / (centri.length - 1);
    const sinistra = centri[0] - passo / 2;
    const righe = [];
    for (const a of parole.filter(w => w.text === 'Matr.' && w.x0 < 100)) {
      const t0 = a.top - 22, t1 = a.top + 8;
      const riga = parole.filter(w => w.top >= t0 && w.top < t1);
      const m = riga.find(w => /^\d{4,6}$/.test(w.text) && w.x0 < 100 && Math.abs(w.top - a.top) < 3);
      const matr = m ? m.text : '';
      const nome = ordina(riga.slice())
        .filter(w => w.x0 >= 40 && w.x1 < sinistra - 55 && w.text !== 'Matr.' && w.text !== matr &&
                     Math.abs(w.top - a.top) > 3)
        .map(w => w.text).join(' ');
      righe.push({ matricola: matr, nome, turni: celleRiga(parole, centri, t0, t1) });
    }
    return { righe, giorni: centri.length };
  }

  /** Modello COE: ancora = ore dovute "36,0" a sinistra; ID = matricola. */
  function paginaCoe(parole) {
    const centri = colonneGiorni(parole);
    const righe = [];
    for (const a of parole.filter(w => /^\d{1,2},\d$/.test(w.text) && w.x0 < 90)) {
      const t0 = a.top - 6.5, t1 = a.top + 6.5;
      const riga = parole.filter(w => w.top >= t0 && w.top < t1);
      const m = riga.find(w => /^\d{1,3}$/.test(w.text) && w.x0 >= 116 && w.x0 <= 131);
      const nome = riga.slice().sort((a, b) => a.x0 - b.x0)
        .filter(w => w.x0 >= 131 && w.x0 < centri[0] - 14 && /[A-Za-z]/.test(w.text))
        .map(w => w.text).join(' ');
      righe.push({ matricola: m ? m.text : '', nome, turni: celleRiga(parole, centri, t0, t1) });
    }
    return { righe, giorni: centri.length };
  }

  const MODELLI_PDF = { otas: paginaOtas, coe: paginaCoe };

  /** pagineParole: array (una voce per pagina) di array di parole. */
  function estraiPdf(modello, pagineParole) {
    const f = MODELLI_PDF[modello];
    if (!f) throw new Error('Modello PDF sconosciuto: ' + modello);
    let giorni = 0, righe = [];
    for (const parole of pagineParole) {
      try {
        const r = f(parole);
        giorni = giorni || r.giorni;
        righe = righe.concat(r.righe);
      } catch (e) { /* pagina senza tabella */ }
    }
    if (!righe.length) throw new Error('Nessuna riga trovata: modello corretto?');
    return { giorni, righe };
  }

  /** Mese e anno dal nome del file (es. "Turno_OTAS_Gennaio2027.pdf", "..._2026_-_11"). */
  const MESI = ['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto',
                'settembre','ottobre','novembre','dicembre'];
  function meseAnnoDaNome(nome) {
    const s = nome.toLowerCase();
    const anno = (s.match(/(20\d{2})/) || [])[1] || '';
    let mese = MESI.findIndex(m => s.includes(m)) + 1;
    if (!mese) {
      const cand = (s.replace(/20\d{2}/g, ' ').match(/(?:^|[^0-9])(1[0-2]|0?[1-9])(?=[^0-9]|$)/) || [])[1];
      mese = cand ? +cand : 0;
    }
    return { mese, anno: anno ? +anno : 0 };
  }

  const api = { colonneGiorni, estraiPdf, paginaOtas, paginaCoe, meseAnnoDaNome, MESI };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Estrai = api;
})(typeof window !== 'undefined' ? window : globalThis);
