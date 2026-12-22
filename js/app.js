(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = { modello: $('modello'), file: $('file'), vai: $('vai'), barra: $('barra'), stato: $('stato'),
               ris: $('risultato'), tab: $('tabella'), riep: $('riepilogo') };
  let dati = null, nomeBase = 'turni';

  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

  const stato = (t, err) => { el.stato.textContent = t; el.stato.className = err ? 'err' : ''; };

  function suggerisciModello(f) {
    if (/\.pdf$/i.test(f.name)) { if (!['otas', 'coe', 'medici'].includes(el.modello.value)) el.modello.value = /coe/i.test(f.name) ? 'coe' : /medic/i.test(f.name) ? 'medici' : 'otas'; }
    else el.modello.value = 'medici';
  }

  el.file.addEventListener('change', () => {
    const f = el.file.files[0]; el.vai.disabled = !f;
    if (f) suggerisciModello(f);
  });

  el.vai.addEventListener('click', async () => {
    const f = el.file.files[0]; if (!f) return;
    el.vai.disabled = true; el.ris.hidden = true; el.barra.hidden = false; el.barra.value = 0;
    const modello = el.modello.value, isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
    try {
      if (modello !== 'medici' && !isPdf) throw new Error('Il modello scelto richiede un PDF.');
      stato('Lettura in corso…');
      let r;
      if (modello === 'medici' && !isPdf) {
        stato('OCR in corso: può richiedere un paio di minuti…');
        const ma = Estrai.meseAnnoDaNome(f.name);
        const giorni = ma.mese && ma.anno ? new Date(ma.anno, ma.mese, 0).getDate() : undefined;
        r = await OcrMedici.estraiMedici(f, p => { el.barra.value = p; }, { giorni });
      } else {
        const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
        const pagine = [];
        for (let i = 1; i <= doc.numPages; i++) pagine.push(await PdfParole.paroleDaPagina(await doc.getPage(i)));
        r = Estrai.estraiPdf(modello, pagine);
      }
      nomeBase = f.name.replace(/\.[^.]+$/, '');
      dati = r; mostra();
      stato('Fatto.');
    } catch (e) { stato('Errore: ' + e.message, true); }
    finally { el.vai.disabled = false; el.barra.hidden = true; }
  });

  function mostra() {
    const { righe, giorni } = dati;
    const ma = Estrai.meseAnnoDaNome(nomeBase);
    const dubbi = righe.reduce((n, r) => n + r.turni.filter(c => c === '?').length, 0);
    el.riep.textContent = `${righe.length} persone, ${giorni} giorni` +
      (ma.mese && ma.anno ? ` · ${Estrai.MESI[ma.mese - 1]} ${ma.anno}` : '') +
      (dubbi ? ` · ${dubbi} celle da controllare` : '');
    let h = '<thead><tr><th>Matricola</th><th>Cognome Nome</th>';
    for (let d = 1; d <= giorni; d++) h += `<th>${d}</th>`;
    h += '</tr></thead><tbody>';
    righe.forEach((r, i) => {
      h += `<tr><td contenteditable data-i="${i}" data-c="m">${esc(r.matricola)}</td>` +
           `<td class="nome" contenteditable data-i="${i}" data-c="n">${esc(r.nome)}</td>`;
      r.turni.forEach((t, d) => { h += `<td contenteditable data-i="${i}" data-d="${d}"${t === '?' ? ' class="dubbio"' : ''}>${esc(t)}</td>`; });
      h += '</tr>';
    });
    el.tab.innerHTML = h + '</tbody>';
    el.ris.hidden = false;
  }
  const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  el.tab.addEventListener('input', e => {
    const td = e.target.closest('td'); if (!td) return;
    const r = dati.righe[+td.dataset.i], v = td.textContent.trim();
    if (td.dataset.c === 'm') r.matricola = v; else if (td.dataset.c === 'n') r.nome = v; else r.turni[+td.dataset.d] = v;
    if (td.dataset.d !== undefined) td.classList.toggle('dubbio', v === '?');
  });

  const matrice = () => [['Matricola', 'Cognome Nome', ...Array.from({ length: dati.giorni }, (_, i) => i + 1)],
    ...dati.righe.map(r => [r.matricola, r.nome, ...r.turni])];

  function nomeFile(est) {
    const ma = Estrai.meseAnnoDaNome(nomeBase);
    const suff = ma.mese && ma.anno ? `${ma.anno}-${String(ma.mese).padStart(2, '0')}` : '';
    return `${nomeBase.replace(/[^\w\-]+/g, '_')}${suff ? '_' + suff : ''}.${est}`;
  }
  function scarica(blob, nome) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  $('csv').addEventListener('click', () => {
    const csv = matrice().map(r => r.map(c => /[;"\n]/.test(c) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(';')).join('\r\n');
    scarica(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), nomeFile('csv'));
  });
  $('xlsx').addEventListener('click', () => {
    const ws = XLSX.utils.aoa_to_sheet(matrice()), wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Turni');
    XLSX.writeFile(wb, nomeFile('xlsx'));
  });
  $('copia').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(matrice().map(r => r.join('\t')).join('\n')); stato('Copiato: incolla in un foglio Google (Ctrl+V).'); }
    catch (e) { stato('Copia non riuscita: usa il CSV o l\'Excel.', true); }
  });
})();
