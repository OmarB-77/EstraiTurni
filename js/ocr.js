/* OCR locale del turno medici (immagine) con Tesseract.js.
 * La geometria è quella del modello "medici" a 1250 px di larghezza e viene
 * scalata se l'immagine ha un'altra risoluzione (stessa impaginazione). */
(function (root) {
  'use strict';
  const BASE_W = 1250;                // larghezza di riferimento per le soglie in pixel
  const SOGLIA = 45;
  const SIGLE = ['R','F','CO','rCOE','rSOCC','Eli1','Eli2','EliN','Op','AM','N','NA8','PS','PS12','4','8','MAA','REM','PEP','X','rMaxi','NA4','COm','COA'];
  const MINUSC = Object.fromEntries(SIGLE.map(s => [s.toLowerCase(), s]));

  function distanzaModifica(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
    return d[a.length][b.length];
  }

  function correggiSigla(t) {
    const low = t.toLowerCase();
    if (['nag', 'nas', 'nab', 'na'].includes(low)) return 'NA8';
    if (MINUSC[low]) return MINUSC[low];
    const m = low.match(/^e[a-z]{0,3}([\dtilsn])$/);
    if (m) return 'Eli' + ({ '2': '2', 'n': 'N' }[m[1]] || '1');
    let best = null, bd = 1e9;
    for (const k of Object.keys(MINUSC)) {
      const d = distanzaModifica(low, k);
      if (d < bd) { bd = d; best = k; }
    }
    return best && 1 - bd / Math.max(low.length, best.length) >= 0.7 ? MINUSC[best] : t;
  }

  function mediana(arr) {
    const s = Float32Array.from(arr).sort();
    return s[s.length >> 1];
  }

  function otsu(grigi) {
    const h = new Array(256).fill(0);
    for (const v of grigi) h[v]++;
    const tot = grigi.length; let somma = 0;
    for (let i = 0; i < 256; i++) somma += i * h[i];
    let sB = 0, wB = 0, max = -1, soglia = 128;
    for (let t = 0; t < 256; t++) {
      wB += h[t]; if (!wB) continue;
      const wF = tot - wB; if (!wF) break;
      sB += t * h[t];
      const mB = sB / wB, mF = (somma - sB) / wF;
      const v = wB * wF * (mB - mF) * (mB - mF);
      if (v > max) { max = v; soglia = t; }
    }
    return soglia;
  }

  function creaCanvas(w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }

  function grigioCanvas(c) { // Float32Array della luminanza
    const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
    const g = new Float32Array(width * height);
    for (let i = 0; i < g.length; i++) g[i] = 0.299 * data[4*i] + 0.587 * data[4*i+1] + 0.114 * data[4*i+2];
    return { g, w: width, h: height };
  }

  function ritaglio(img, x0, y0, x1, y1) {
    x0 = Math.max(0, Math.round(x0)); y0 = Math.max(0, Math.round(y0));
    x1 = Math.min(img.w, Math.round(x1)); y1 = Math.min(img.h, Math.round(y1));
    const w = Math.max(0, x1 - x0), h = Math.max(0, y1 - y0);
    const g = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y*w + x] = img.g[(y0+y)*img.w + x0 + x];
    return { g, w, h };
  }

  /** Isola l'inchiostro rispetto allo sfondo (celle azzurre incluse). */
  function inchiostro(c) {
    if (!c.w || !c.h) return null;
    const sfondo = mediana(c.g);
    const diff = new Float32Array(c.g.length);
    let n = 0, xmin = 1e9, xmax = -1, ymin = 1e9, ymax = -1;
    for (let y = 0; y < c.h; y++) for (let x = 1; x < c.w; x++) {       // scarta il bordo tratteggiato
      const d = Math.max(0, sfondo - c.g[y*c.w + x]);
      diff[y*c.w + x] = d;
      if (d > SOGLIA) { n++; if (x < xmin) xmin = x; if (x > xmax) xmax = x; if (y < ymin) ymin = y; if (y > ymax) ymax = y; }
    }
    // tolgo le linee della griglia che entrano nel ritaglio (colonne o righe quasi tutte scure)
    for (let x = 0; x < c.w; x++) {
      let k = 0; for (let y = 0; y < c.h; y++) if (diff[y*c.w + x] > SOGLIA) k++;
      if (k >= 0.8 * c.h) for (let y = 0; y < c.h; y++) diff[y*c.w + x] = 0;
    }
    for (let y = 0; y < c.h; y++) {
      let k = 0; for (let x = 0; x < c.w; x++) if (diff[y*c.w + x] > SOGLIA) k++;
      if (k >= 0.8 * c.w) for (let x = 0; x < c.w; x++) diff[y*c.w + x] = 0;
    }
    n = 0; xmin = 1e9; xmax = -1; ymin = 1e9; ymax = -1;
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) if (diff[y*c.w + x] > SOGLIA) {
      n++; if (x < xmin) xmin = x; if (x > xmax) xmax = x; if (y < ymin) ymin = y; if (y > ymax) ymax = y;
    }
    if (n < 6) return null;
    const x0 = Math.max(xmin - 3, 0), y0 = Math.max(ymin - 3, 0);
    const x1 = Math.min(xmax + 4, c.w), y1 = Math.min(ymax + 4, c.h);
    const w = x1 - x0, h = y1 - y0;
    let max = 1;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) max = Math.max(max, diff[y*c.w + x]);
    const sub = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sub[y*w + x] = diff[(y0+y)*c.w + x0 + x] / max * 255;
    return { sub, w, h, larg: xmax - xmin + 1, sx: xmin };
  }

  function canvasDaGrigi(arr, w, h) {
    const c = creaCanvas(w, h), ctx = c.getContext('2d'), id = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { id.data[4*i] = id.data[4*i+1] = id.data[4*i+2] = arr[i]; id.data[4*i+3] = 255; }
    ctx.putImageData(id, 0, 0); return c;
  }

  function scala(c, f) {
    const o = creaCanvas(Math.round(c.width * f), Math.round(c.height * f)), x = o.getContext('2d');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(c, 0, 0, o.width, o.height); return o;
  }

  function conBordo(c, b) {
    const o = creaCanvas(c.width + 2*b, c.height + 2*b), x = o.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, b, b); return o;
  }

  /** Canvas pronto per Tesseract: inchiostro nero su bianco, ingrandito 6x. */
  function perOcr(ink) {
    const big = scala(canvasDaGrigi(ink.sub, ink.w, ink.h), 6);
    const { g, w, h } = grigioCanvas(big);
    const t = otsu(Uint8Array.from(g, v => Math.round(v)));
    const out = new Uint8ClampedArray(w * h);
    for (let i = 0; i < out.length; i++) out[i] = g[i] > t ? 0 : 255;    // inchiostro nero
    return conBordo(canvasDaGrigi(out, w, h), 40);
  }

  function formaCella(ink) {
    const c = scala(canvasDaGrigi(ink.sub, ink.w, ink.h), 1), o = creaCanvas(14, 18), x = o.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, 14, 18);
    const { g } = grigioCanvas(o); let n = 0; for (const v of g) n += v * v;
    n = Math.sqrt(n) || 1; return Array.from(g, v => v / n);
  }

  function kmeans(X, k, iter) {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const cen = [X[Math.floor(rnd() * X.length)].slice()];
    const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i]-b[i])**2; return s; };
    while (cen.length < k) {
      const d = X.map(x => Math.min(...cen.map(c => dist(x, c)))); const tot = d.reduce((a, b) => a + b, 0);
      let r = rnd() * tot, i = 0; while (i < d.length - 1 && (r -= d[i]) > 0) i++;
      cen.push(X[i].slice());
    }
    let lab = new Array(X.length).fill(0);
    for (let it = 0; it < iter; it++) {
      lab = X.map(x => { let b = 0, bd = 1e9; cen.forEach((c, i) => { const d = dist(x, c); if (d < bd) { bd = d; b = i; } }); return b; });
      for (let c = 0; c < k; c++) {
        const m = X.filter((_, i) => lab[i] === c); if (!m.length) continue;
        cen[c] = m[0].map((_, j) => m.reduce((s, v) => s + v[j], 0) / m.length);
      }
    }
    return lab;
  }



  /** Picchi di un profilo: posizioni (raggruppate) con valore sopra la soglia. */
  function picchi(prof, soglia, da, a) {
    const out = []; let inizio = -1;
    for (let i = da; i <= a; i++) {
      if (prof[i] >= soglia) { if (inizio < 0) inizio = i; }
      else if (inizio >= 0) { out.push((inizio + i - 1) / 2); inizio = -1; }
    }
    if (inizio >= 0) out.push((inizio + a) / 2);
    return out;
  }

  /** Ricava da sola colonne dei giorni, righe delle persone e colonna dei nomi. */
  function rilevaGriglia(img, giorniAtteso) {
    const { g, w: W, h: H } = img, f = W / BASE_W;
    const buio = (x, y) => (g[y * W + x] < 160 ? 1 : 0);
    // profilo verticale (linee tra le colonne) sulla fascia centrale della tabella
    const yA = Math.round(H * 0.30), yB = Math.round(H * 0.75);
    const L = new Float32Array(W);
    for (let x = 0; x < W; x++) { let n = 0; for (let y = yA; y < yB; y++) n += buio(x, y); L[x] = n / (yB - yA); }
    const forte = (x) => Math.max(L[Math.max(0, Math.round(x) - 1)] || 0, L[Math.round(x)] || 0, L[Math.min(W - 1, Math.round(x) + 1)] || 0);
    const debole = (x) => L[Math.min(W - 1, Math.max(0, Math.round(x)))] || 0;
    // griglia regolare: stima iniziale sulle prime colonne (contrasto linee/interno cella)
    let best = { s: -1e9, x0: 0, p: 0 };
    for (let p = 30 * f; p <= 38 * f; p += 0.05 * f) {
      for (let x0 = 0.08 * W; x0 <= 0.25 * W; x0 += 0.25) {
        let s = 0;
        for (let k = 0; k < 14; k++) s += forte(x0 + k * p) - debole(x0 + (k + 0.5) * p);
        if (s > best.s) best = { s, x0, p };
      }
    }
    if (best.s < 2) throw new Error('Griglia dei giorni non riconosciuta: immagine diversa dal modello medici?');
    // affinamento: uso le linee verticali marcate (bordi delle colonne colorate e della tabella)
    // per trovare passo e origine che le allineano meglio
    const L2 = new Float32Array(W);
    const yC = Math.round(H * 0.25), yD = Math.round(H * 0.78);
    for (let x = 0; x < W; x++) { let n = 0; for (let y = yC; y < yD; y++) n += (g[y * W + x] < 170 ? 1 : 0); L2[x] = n / (yD - yC); }
    const marcate = picchi(L2, 0.4, 0, W - 1);
    let x0 = best.x0, p = best.p, top = -1;
    for (let pp = best.p * 0.96; pp <= best.p * 1.04; pp += 0.01 * f) {
      for (let xx = best.x0 - 3 * f; xx <= best.x0 + 3 * f; xx += 0.25) {
        let sc = 0;
        for (const q of marcate) {
          if (q < xx - 3 * f) continue;
          const k = Math.round((q - xx) / pp), d = Math.abs(q - (xx + k * pp));
          if (k <= 32 && d < 2 * f) sc += 1 - d / (2 * f);
        }
        if (sc > top) { top = sc; x0 = xx; p = pp; }
      }
    }
    // se l'origine è finita su una colonna successiva alla prima, risalgo fino al primo bordo allineato
    for (let k = -4; k <= -1; k++) {
      if (x0 + k * p >= 0.08 * W && marcate.some(q => Math.abs(q - (x0 + k * p)) < 2 * f)) { x0 += k * p; break; }
    }
    let ultimo = 0;
    for (const q of marcate) {
      const k = Math.round((q - x0) / p);
      if (k >= 12 && k <= 32 && Math.abs(q - (x0 + k * p)) < 2 * f) ultimo = Math.max(ultimo, k);
    }
    if (ultimo < 28) ultimo = 28;
    let giorni = Math.min(31, ultimo);
    if (giorniAtteso && giorniAtteso >= 28 && giorniAtteso <= giorni) giorni = giorniAtteso;
    // colonna dei nomi: tra la seconda linea verticale da sinistra e l'inizio dei giorni
    const lineeV = picchi(L, 0.5, 0, Math.round(x0 - 20 * f));
    const nomi = [(lineeV.length > 1 ? lineeV[1] : (lineeV[0] || 0)) + 2 * f, x0 - 2 * f];
    // righe: linee orizzontali nell'area dei giorni
    const xa = Math.round(x0), xb = Math.round(x0 + giorni * p);
    const Hh = new Float32Array(H);
    for (let y = 0; y < H; y++) { let n = 0; for (let x = xa; x < xb; x++) n += buio(x, y); Hh[y] = n / (xb - xa); }
    const linee = picchi(Hh, 0.35, 0, H - 1);
    const pr = (a, b) => { const d = (b - a) / f; return d >= 18 && d <= 32; };
    let i0 = -1;
    for (let i = 0; i + 2 < linee.length; i++) if (pr(linee[i], linee[i+1]) && pr(linee[i+1], linee[i+2])) { i0 = i; break; }
    if (i0 < 0) throw new Error('Righe della tabella non riconosciute');
    const bordi = [linee[i0]];
    for (let i = i0 + 1; i < linee.length; i++) {
      const gap = (linee[i] - bordi[bordi.length - 1]) / f;
      if (gap >= 18 && gap <= 32) bordi.push(linee[i]);
      else if (gap >= 38 && gap <= 56) { bordi.push((bordi[bordi.length - 1] + linee[i]) / 2, linee[i]); }
      else if (gap > 56) break;
    }
    const righe = []; for (let i = 0; i + 1 < bordi.length; i++) righe.push([bordi[i], bordi[i + 1]]);
    return { x0, passo: p, giorni, righe, nomi };
  }

  /** Caratteristiche di una cella: inchiostro ridotto a HxW (media per area), norma 1, + proporzioni. */
  const FH = 8, FW = 16;
  function caratteristiche(ink) {
    const out = new Float32Array(FH * FW);
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      const ya = y * ink.h / FH, yb = (y + 1) * ink.h / FH, xa = x * ink.w / FW, xb = (x + 1) * ink.w / FW;
      let s = 0, a = 0;
      for (let j = Math.floor(ya); j < Math.ceil(yb); j++) for (let i = Math.floor(xa); i < Math.ceil(xb); i++) {
        const w = (Math.min(j + 1, yb) - Math.max(j, ya)) * (Math.min(i + 1, xb) - Math.max(i, xa));
        if (w > 0) { s += w * ink.sub[j * ink.w + i]; a += w; }
      }
      out[y * FW + x] = a ? s / a : 0;
    }
    let n = 0; for (const v of out) n += v * v; n = Math.sqrt(n) || 1;
    const f = Array.from(out, v => v / n);
    f.push(Math.min(ink.w / ink.h, 6) * 0.15);                 // proporzioni
    return f;
  }

  /** Carica (una volta) i modelli delle sigle, se la pagina non l'ha già fatto. */
  function caricaModelli() {
    if (root.ModelliMedici || !document.head || !document.head.appendChild) return Promise.resolve();
    return new Promise(res => {
      const s = document.createElement('script');
      s.src = 'js/modelli-medici.js'; s.onload = res; s.onerror = res;
      document.head.appendChild(s);
    });
  }

  const DIST_MAX = 0.45, MARGINE = 0.04;
  /** Cerca la sigla più simile tra i modelli (js/modelli-medici.js); null se nessuna è abbastanza vicina. */
  function classifica(f) {
    const M = root.ModelliMedici; if (!M) return null;
    let b1 = 1e9, b2 = 1e9, c1 = null, c2 = null;
    for (const t of M.t) {
      let d = 0; for (let i = 0; i < f.length; i++) { const e = f[i] - t.v[i] / 100; d += e * e; }
      d = Math.sqrt(d);
      if (d < b1) { b2 = b1; c2 = c1; b1 = d; c1 = t.c; } else if (d < b2 && t.c !== c1) { b2 = d; c2 = t.c; }
    }
    if (b1 > DIST_MAX) return null;
    if (c2 && c2 !== c1 && b2 - b1 < MARGINE) return null;     // troppo ambigua
    return c1;
  }

  /** Per costruire i modelli: restituisce le caratteristiche di tutte le celle non vuote. */
  async function celleAddestramento(file, giorniAtteso) {
    const bmp = await createImageBitmap(file);
    const base = creaCanvas(bmp.width, bmp.height); base.getContext('2d').drawImage(bmp, 0, 0);
    const img = grigioCanvas(base), gr = rilevaGriglia(img, giorniAtteso), out = [];
    gr.righe.forEach(([ya, yb], r) => {
      for (let d = 0; d < gr.giorni; d++) {
        const ink = inchiostro(ritaglio(img, gr.x0 + d * gr.passo + 1, ya + 2, gr.x0 + (d + 1) * gr.passo - 2, yb - 2));
        if (ink) out.push({ r, d, f: caratteristiche(ink), larg: ink.larg, w: ink.w, h: ink.h, sub: Array.from(ink.sub) });
      }
    });
    return { celle: out, griglia: gr };
  }

  function pulisciNome(t) {
    t = t.replace(/^[^A-Za-z]+|[^A-Za-z.' ]+$/g, '').trim();
    return t.split(/\s+/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
  }

  /** Legge l'immagine e restituisce {giorni, righe:[{matricola:'',nome,turni:[]}]}.
   *  opzioni.giorni: numero di giorni del mese (se noto dal nome del file). */
  async function estraiMedici(file, onProgress, opzioni) {
    await caricaModelli();
    const bmp = await createImageBitmap(file);
    const f = bmp.width / BASE_W;
    const base = creaCanvas(bmp.width, bmp.height); base.getContext('2d').drawImage(bmp, 0, 0);
    const img = grigioCanvas(base);
    const gr = rilevaGriglia(img, opzioni && opzioni.giorni);
    const wMulti = await Tesseract.createWorker('eng');
    await wMulti.setParameters({ tessedit_pageseg_mode: '7',
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789' });
    const wSingolo = await Tesseract.createWorker('eng');
    await wSingolo.setParameters({ tessedit_pageseg_mode: '10', tessedit_char_whitelist: 'RFNX48' });
    const wNomi = await Tesseract.createWorker('eng');
    await wNomi.setParameters({ tessedit_pageseg_mode: '7' });

    const righe = [], singoli = [];
    const nRighe = gr.righe.length, totale = nRighe * (gr.giorni + 1);
    let fatte = 0;
    try {
      for (let r = 0; r < nRighe; r++) {
        const y0 = gr.righe[r][0] + 2, y1 = gr.righe[r][1] - 2;
        // nome (scala di grigi ingrandita, senza binarizzare)
        const cn = ritaglio(img, gr.nomi[0], y0, gr.nomi[1], y1);
        let nome = '', etichetta = false;
        const inkNome = inchiostro(cn);
        if (inkNome && inkNome.sx > 0.35 * cn.w) etichetta = true;      // testo spostato a destra: non è una persona
        if (!etichetta && cn.w && (mediana(cn.g) - Math.min(...cn.g)) >= 60) {
          const big = conBordo(scala(canvasDaGrigi(Uint8ClampedArray.from(cn.g), cn.w, cn.h), 6), 30);
          nome = pulisciNome((await wNomi.recognize(big)).data.text);
        }
        onProgress && onProgress(++fatte / totale);
        const turni = [];
        for (let d = 0; d < gr.giorni; d++) {
          const c = ritaglio(img, gr.x0 + d * gr.passo + 1, y0, gr.x0 + (d + 1) * gr.passo - 2, y1);
          const ink = inchiostro(c);
          if (!ink) { turni.push(''); }
          else {
            const nota = classifica(caratteristiche(ink));
            if (nota) turni.push(nota);                            // riconosciuta per somiglianza
            else if (ink.larg <= 9 * f) {
              const t = (await wSingolo.recognize(perOcr(ink))).data.text.trim();
              turni.push(t || '?'); singoli.push({ r, d, t, forma: formaCella(ink) });
            } else {
              const t = (await wMulti.recognize(perOcr(ink))).data.text.trim();
              turni.push(t ? correggiSigla(t) : '?');
            }
          }
          onProgress && onProgress(++fatte / totale);
        }
        righe.push({ matricola: '', nome, turni, etichetta });  // le righe senza nome si scartano alla fine
      }
    } finally {
      await Promise.all([wMulti.terminate(), wSingolo.terminate(), wNomi.terminate()]);
    }
    // caratteri singoli: gruppi di forme simili, etichetta = la più frequente letta da Tesseract
    if (singoli.length >= 8) {
      const k = Math.min(6, singoli.length);
      const lab = kmeans(singoli.map(s => s.forma), k, 25);
      for (let c = 0; c < k; c++) {
        const voti = singoli.filter((s, i) => lab[i] === c && s.t).map(s => s.t);
        if (!voti.length) continue;
        const conta = {}; voti.forEach(v => conta[v] = (conta[v] || 0) + 1);
        const et = Object.keys(conta).sort((a, b) => conta[b] - conta[a])[0];
        singoli.forEach((s, i) => { if (lab[i] === c && !s.t) righe[s.r].turni[s.d] = et; });
      }
    }
    // righe che non sono persone: senza nome o etichette singole del blocco P.O.A.
    const persone = righe.filter(r => r.nome && !r.etichetta && !/^(turno|medico)$/i.test(r.nome.trim()))
      .map(({ matricola, nome, turni }) => ({ matricola, nome, turni }));
    return { giorni: gr.giorni, righe: persone };
  }

  const api = { estraiMedici, correggiSigla, celleAddestramento, rilevaGriglia, classifica, caratteristiche };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OcrMedici = api;
})(typeof window !== 'undefined' ? window : globalThis);
