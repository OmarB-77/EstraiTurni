/* Converte una pagina di pdf.js in "parole" con coordinate {text,x0,x1,top}.
 * Gli elementi di testo che contengono spazi vengono divisi in token. */
(function (root) {
  'use strict';
  async function paroleDaPagina(page) {
    const vp = page.getViewport({ scale: 1 });
    const H = vp.height;
    const tc = await page.getTextContent();
    const out = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const [, , , , e, f] = it.transform;
      const h = it.height || Math.abs(it.transform[3]) || 8;
      const top = H - f - h * 0.85;            // approssima il "top" di pdfplumber
      const len = it.str.length, w = it.width;
      const re = /\S+/g; let m;
      while ((m = re.exec(it.str))) {
        out.push({ text: m[0], x0: e + w * m.index / len, x1: e + w * (m.index + m[0].length) / len, top });
      }
    }
    // unisce pezzi adiacenti sulla stessa riga (es. "5B" + "$" scritti come elementi separati)
    out.sort((a, b) => a.x0 - b.x0);
    const uniti = [];
    for (const w of out) {
      let p = null;
      for (let k = uniti.length - 1, n = 0; k >= 0 && n < 80; k--, n++) {
        const c = uniti[k];
        if (Math.abs(c.top - w.top) < 8 && w.x0 - c.x1 >= -0.5 && w.x0 - c.x1 < 1.5) { p = c; break; }
      }
      if (p) { p.text += w.text; p.x1 = w.x1; } else uniti.push({ ...w });
    }
    return uniti;
  }
  const api = { paroleDaPagina };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PdfParole = api;
})(typeof window !== 'undefined' ? window : globalThis);
