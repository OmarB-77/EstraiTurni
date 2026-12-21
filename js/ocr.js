/* OCR locale del turno medici (immagine) con Tesseract.js.
 * La geometria è quella del modello "medici" a 1250 px di larghezza e viene
 * scalata se l'immagine ha un'altra risoluzione (stessa impaginazione). */
(function (root) {
  'use strict';
  const BASE_W = 1250;
  const G = {
    x0: 165.5, passo: 32.6, giorni: 30,
    righeY: [122, 145, 167.5, 190.5, 213, 236, 258.5, 281.5, 304, 327, 349.5, 372.5, 395, 418, 440.5, 463.5, 486],
    nomi: [57, 163],
  };
  const SOGLIA = 45;
  const SIGLE = ['R','F','CO','rCOE','rSOCC','Eli1','Eli2','EliN','Op','AM','N','NA8','PS','PS12','4','8','MAA','REM'];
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
    if (n < 6) return null;
    const x0 = Math.max(xmin - 3, 0), y0 = Math.max(ymin - 3, 0);
    const x1 = Math.min(xmax + 4, c.w), y1 = Math.min(ymax + 4, c.h);
    const w = x1 - x0, h = y1 - y0;
    let max = 1;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) max = Math.max(max, diff[y*c.w + x]);
    const sub = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sub[y*w + x] = diff[(y0+y)*c.w + x0 + x] / max * 255;
    return { sub, w, h, larg: xmax - xmin + 1 };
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


  /** Caratteristiche di una cella: inchiostro ridotto a HxW (media per area), norma 1, + proporzioni. */
  const FH = 10, FW = 20;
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

  const DIST_MAX = 0.55, MARGINE = 0.08;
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
  async function celleAddestramento(file) {
    const bmp = await createImageBitmap(file);
    const f = bmp.width / BASE_W;
    const base = creaCanvas(bmp.width, bmp.height); base.getContext('2d').drawImage(bmp, 0, 0);
    const img = grigioCanvas(base), out = [];
    for (let r = 0; r < G.righeY.length - 1; r++) {
      const y0 = (G.righeY[r] + 2) * f, y1 = (G.righeY[r+1] - 2) * f;
      for (let d = 0; d < G.giorni; d++) {
        const ink = inchiostro(ritaglio(img, (G.x0 + d * G.passo + 1) * f, y0, (G.x0 + (d + 1) * G.passo - 2) * f, y1));
        if (ink) out.push({ r, d, f: caratteristiche(ink) });
      }
    }
    return out;
  }

  function pulisciNome(t) {
    t = t.replace(/^[^A-Za-z]+|[^A-Za-z.' ]+$/g, '').trim();
    return t.split(/\s+/).map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
  }

  /** Legge l'immagine e restituisce {giorni, righe:[{matricola:'',nome,turni:[]}]}. */
  async function estraiMedici(file, onProgress) {
    await caricaModelli();
    const bmp = await createImageBitmap(file);
    const f = bmp.width / BASE_W;
    const base = creaCanvas(bmp.width, bmp.height); base.getContext('2d').drawImage(bmp, 0, 0);
    const img = grigioCanvas(base);
    const wMulti = await Tesseract.createWorker('eng');
    await wMulti.setParameters({ tessedit_pageseg_mode: '7',
      tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789' });
    const wSingolo = await Tesseract.createWorker('eng');
    await wSingolo.setParameters({ tessedit_pageseg_mode: '10', tessedit_char_whitelist: 'RFN48' });
    const wNomi = await Tesseract.createWorker('eng');
    await wNomi.setParameters({ tessedit_pageseg_mode: '7' });

    const righe = [], singoli = [];
    const nRighe = G.righeY.length - 1, totale = nRighe * (G.giorni + 1);
    let fatte = 0;
    try {
      for (let r = 0; r < nRighe; r++) {
        const y0 = (G.righeY[r] + 2) * f, y1 = (G.righeY[r+1] - 2) * f;
        // nome (scala di grigi ingrandita, senza binarizzare)
        const cn = ritaglio(img, G.nomi[0] * f, y0, G.nomi[1] * f, y1);
        let nome = '';
        if (cn.w && (mediana(cn.g) - Math.min(...cn.g)) >= 60) {
          const big = conBordo(scala(canvasDaGrigi(Uint8ClampedArray.from(cn.g), cn.w, cn.h), 6), 30);
          nome = pulisciNome((await wNomi.recognize(big)).data.text);
        }
        onProgress && onProgress(++fatte / totale);
        const turni = [];
        for (let d = 0; d < G.giorni; d++) {
          const c = ritaglio(img, (G.x0 + d * G.passo + 1) * f, y0, (G.x0 + (d + 1) * G.passo - 2) * f, y1);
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
        righe.push({ matricola: '', nome, turni });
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
    return { giorni: G.giorni, righe };
  }

  const api = { estraiMedici, correggiSigla, celleAddestramento };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OcrMedici = api;
})(typeof window !== 'undefined' ? window : globalThis);
