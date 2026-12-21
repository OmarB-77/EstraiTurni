#!/usr/bin/env python3
"""OCR locale del turno medici (immagine JPG/PNG) -> CSV.

Uso: python estrai_medici_ocr.py immagine.jpg [-o output.csv]
Richiede: opencv-python, pytesseract, numpy e il programma tesseract.
"""
import argparse, csv, re
import cv2, numpy as np, pytesseract

# Geometria del modello "medici" (immagine 1250 x 622). Per altre risoluzioni
# la griglia va ricavata dalle linee: qui è fissa per il formato noto.
X0, PASSO, N_GIORNI = 165.5, 32.6, 30
RIGHE_Y = [122, 145, 167.5, 190.5, 213, 236, 258.5, 281.5, 304, 327,
           349.5, 372.5, 395, 418, 440.5, 463.5, 486]
COL_NOMI = (57, 163)
SOGLIA = 45                                   # contrasto minimo dell'inchiostro
LISTA_BIANCA = ("-c tessedit_char_whitelist="
                "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")
SIGLE = ["R", "F", "CO", "rCOE", "rSOCC", "Eli1", "Eli2", "EliN", "Op", "AM",
         "N", "NA8", "PS", "PS12", "4", "8", "MAA", "REM"]
_MINUSC = {s.lower(): s for s in SIGLE}


def correggi_sigla(t):
    low = t.lower()
    if low in ("nag", "nas", "nab", "na"):
        return "NA8"
    if low in _MINUSC:
        return _MINUSC[low]
    m = re.match(r"^e[a-z]{0,3}([\dtilsn])$", low)          # famiglia Eli1/Eli2/EliN
    if m:
        return "Eli" + {"2": "2", "n": "N"}.get(m.group(1), "1")
    import difflib
    c = difflib.get_close_matches(low, list(_MINUSC), n=1, cutoff=0.7)
    return _MINUSC[c[0]] if c else t


def inchiostro(cella):
    sfondo = np.median(cella)
    diff = np.clip(sfondo - cella.astype(float), 0, None)
    diff[:, :1] = 0                                           # bordo tratteggiato
    maschera = diff > SOGLIA
    if maschera.sum() < 6:
        return None
    ys, xs = np.where(maschera)
    sub = diff[max(ys.min() - 3, 0):ys.max() + 4, max(xs.min() - 3, 0):xs.max() + 4]
    sub = (sub / max(sub.max(), 1) * 255).astype(np.uint8)
    return sub, xs.max() - xs.min() + 1


def leggi(sub, psm, extra):
    big = cv2.resize(sub, None, fx=6, fy=6, interpolation=cv2.INTER_CUBIC)
    _, b = cv2.threshold(big, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    b = cv2.copyMakeBorder(255 - b, 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=255)
    return pytesseract.image_to_string(b, config=f"--psm {psm} {extra}").strip()


def leggi_nome(cella):
    """Nomi: meglio la scala di grigi ingrandita che l'immagine binarizzata."""
    if (np.median(cella) - cella.min()) < 60:
        return ""
    big = cv2.resize(cella, None, fx=6, fy=6, interpolation=cv2.INTER_LANCZOS4)
    big = cv2.copyMakeBorder(big, 30, 30, 30, 30, cv2.BORDER_CONSTANT, value=255)
    t = pytesseract.image_to_string(big, config="--psm 7").strip()
    t = re.sub(r"^[^A-Za-z]+|[^A-Za-z.' ]+$", "", t).strip()
    return " ".join(p[:1].upper() + p[1:] for p in t.split())


def forma(sub):
    f = cv2.resize(sub, (14, 18), interpolation=cv2.INTER_AREA).astype(float)
    return f / max(np.linalg.norm(f), 1e-6)


def estrai(percorso):
    g = cv2.cvtColor(cv2.imread(percorso), cv2.COLOR_BGR2GRAY)
    persone, singoli = [], []
    for r in range(len(RIGHE_Y) - 1):
        y0, y1 = int(RIGHE_Y[r] + 2), int(RIGHE_Y[r + 1] - 2)
        nome = leggi_nome(g[y0:y1, COL_NOMI[0]:COL_NOMI[1]])
        celle = []
        for d in range(N_GIORNI):
            c = g[y0:y1, int(X0 + d * PASSO + 1):int(X0 + (d + 1) * PASSO - 2)]
            ink = inchiostro(c)
            if ink is None:
                celle.append("")
                continue
            sub, larg = ink
            if larg <= 9:                                      # un solo carattere
                t = leggi(sub, 10, "-c tessedit_char_whitelist=RFN48")
                celle.append(t or "?")
                singoli.append((len(persone), d, forma(sub), t))
            else:
                t = leggi(sub, 7, LISTA_BIANCA)
                celle.append(correggi_sigla(t) if t else "?")
        persone.append([nome, celle])
    # caratteri singoli: raggruppo le forme simili (k-means) e do a ogni gruppo
    # l'etichetta più frequente tra quelle lette da Tesseract
    if len(singoli) >= 8:
        X = np.array([f.ravel() for _, _, f, _ in singoli], dtype=np.float32)
        k = min(6, len(X))
        crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 100, 1e-4)
        _, lab, _ = cv2.kmeans(X, k, None, crit, 10, cv2.KMEANS_PP_CENTERS)
        lab = lab.ravel()
        for c in range(k):
            voti = [t for (_, _, _, t), l in zip(singoli, lab) if l == c and t]
            if not voti:
                continue
            etichetta = max(set(voti), key=voti.count)
            for (p, d, _, t), l in zip(singoli, lab):
                if l == c and (not t or t in ("R", "N", "F")):
                    persone[p][1][d] = etichetta
    return persone


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("file")
    ap.add_argument("-o", "--output", default=None)
    a = ap.parse_args()
    persone = estrai(a.file)
    out = a.output or re.sub(r"\.\w+$", "", a.file) + ".csv"
    with open(out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["Matricola", "Cognome Nome"] + list(range(1, N_GIORNI + 1)))
        for nome, celle in persone:
            w.writerow(["", nome] + celle)
    dubbi = sum(c == "?" for _, celle in persone for c in celle)
    print(f"{len(persone)} persone, {N_GIORNI} giorni, {dubbi} celle dubbie -> {out}")
