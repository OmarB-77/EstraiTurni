# EstraiTurni

Estrae **matricola, cognome/nome e turni giornalieri** dai file dei turni e li esporta in CSV, Excel o in un foglio Google.

**Tutto avviene nel browser**: i file non vengono caricati su nessun server. Il repository contiene solo il codice, mai i turni (vedi `.gitignore`).

## Uso

1. Apri la pagina (GitHub Pages) o `index.html` con un piccolo server locale.
2. Scegli il **modello** e il **file**.
3. Premi **Estrai**, controlla la tabella (le celle `?` sono dubbie ed è possibile modificarle) ed esporta.

Il mese e l'anno si ricavano dal nome del file. L'output ha le colonne `Matricola`, `Cognome Nome`, `1 … n` (28–31 giorni).

## Modelli

| Modello | Input | Note |
|---|---|---|
| OTAS | PDF | Lettura delle parole con le coordinate (pdf.js). La matricola è "Matr." |
| COE | PDF | L'ID corrisponde alla matricola. Il coordinatore, senza ID, ha la matricola vuota |
| Medici | JPG/PNG | OCR locale (Tesseract.js). Nessuna matricola: la colonna resta vuota. Esperimentale: controllare le celle `?` |

I colori e il significato delle sigle non vengono interpretati: i codici sono riportati così come scritti.

## Pubblicazione su GitHub Pages

*Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`*

## Come funziona

- `js/estrai.js`: logica di estrazione, indipendente dal browser. Le colonne dei giorni si ricavano dalla riga con i numeri 1…n; ogni parola è assegnata al giorno più vicino in base alla sua posizione, così le celle vuote e le righe incomplete non sfalsano i turni.
- `js/pdfparole.js`: trasforma una pagina di pdf.js in parole con coordinate.
- `js/ocr.js`: OCR delle immagini dei medici (geometria della tabella calibrata sul formato noto, scalata in base alla larghezza).
- `riferimento-python/`: versione Python usata come riferimento per verificare l'estrazione (PDF: stesso risultato cella per cella).

## Aggiungere un modello

Per un nuovo PDF basta una funzione in `estrai.js` che trovi le righe (l'"ancora" di ogni persona) e legga matricola e nome nelle colonne fisse; i turni si leggono con `celleRiga`.

## Limiti noti

- L'OCR delle immagini a bassa risoluzione non è perfetto: usare il PDF originale quando disponibile.
- Le dipendenze (pdf.js, Tesseract.js, SheetJS) sono caricate da CDN con versione fissata; l'OCR scarica al primo uso i dati della lingua.
