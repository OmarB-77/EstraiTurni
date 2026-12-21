#!/usr/bin/env python3
"""Estrae Matricola, Cognome/Nome e turni giornalieri dai PDF dei turni.

Uso:  python estrai_turni.py MODELLO file.pdf  [-o output.csv]
Modelli PDF: otas, coe
"""
import argparse, csv, re, sys
import pdfplumber


# ---------------------------------------------------------------- utilità
def colonne_giorni(parole):
    """Trova la riga d'intestazione con i numeri 1..n e restituisce i centri x."""
    righe = {}
    for w in parole:
        if re.fullmatch(r"\d{1,2}", w["text"]) and 1 <= int(w["text"]) <= 31:
            righe.setdefault(round(w["top"] / 3), []).append(w)
    migliore = []
    for ws in righe.values():
        ws = sorted(ws, key=lambda w: w["x0"])
        seq, atteso = [], 1
        for w in ws:
            if int(w["text"]) == atteso:
                seq.append(w)
                atteso += 1
        if len(seq) > len(migliore):
            migliore = seq
    if len(migliore) < 28:
        raise ValueError("intestazione dei giorni non trovata")
    return [(w["x0"] + w["x1"]) / 2 for w in migliore]


def indice_giorno(xc, centri):
    passo = (centri[-1] - centri[0]) / (len(centri) - 1)
    if xc < centri[0] - passo / 2 or xc > centri[-1] + passo / 2:
        return None
    return min(range(len(centri)), key=lambda i: abs(centri[i] - xc))


def celle_riga(parole, centri, top_min, top_max):
    celle = [[] for _ in centri]
    for w in parole:
        if not (top_min <= w["top"] < top_max):
            continue
        i = indice_giorno((w["x0"] + w["x1"]) / 2, centri)
        if i is not None:
            celle[i].append(w)
    return [" ".join(x["text"] for x in sorted(c, key=lambda x: (round(x["top"]), x["x0"])))
            for c in celle]


# ---------------------------------------------------------------- modelli
def pagina_otas(pagina):
    parole = pagina.extract_words(x_tolerance=1.5)
    centri = colonne_giorni(parole)
    passo = (centri[-1] - centri[0]) / (len(centri) - 1)
    sinistra = centri[0] - passo / 2
    ancore = [w for w in parole if w["text"] == "Matr." and w["x0"] < 100]
    out = []
    for a in ancore:
        t0, t1 = a["top"] - 22, a["top"] + 8
        riga = [w for w in parole if t0 <= w["top"] < t1]
        matr = next((w["text"] for w in riga
                     if re.fullmatch(r"\d{4,6}", w["text"]) and w["x0"] < 100 and abs(w["top"] - a["top"]) < 3), "")
        nome = " ".join(w["text"] for w in sorted(riga, key=lambda w: (round(w["top"]), w["x0"]))
                        if 40 <= w["x0"] and w["x1"] < sinistra - 55 and w["text"] not in ("Matr.", matr)
                        and abs(w["top"] - a["top"]) > 3)
        out.append((matr, nome, celle_riga(parole, centri, t0, t1)))
    return out, len(centri)


def pagina_coe(pagina):
    parole = pagina.extract_words(x_tolerance=1.5)
    centri = colonne_giorni(parole)
    ancore = [w for w in parole if re.fullmatch(r"\d{1,2},\d", w["text"]) and w["x0"] < 90]
    out = []
    for a in ancore:
        t0, t1 = a["top"] - 6.5, a["top"] + 6.5
        riga = [w for w in parole if t0 <= w["top"] < t1]
        matr = next((w["text"] for w in riga if re.fullmatch(r"\d{1,3}", w["text"]) and 116 <= w["x0"] <= 131), "")
        nome = " ".join(w["text"] for w in sorted(riga, key=lambda w: w["x0"])
                        if 131 <= w["x0"] < centri[0] - 14 and re.search(r"[A-Za-z]", w["text"]))
        out.append((matr, nome, celle_riga(parole, centri, t0, t1)))
    return out, len(centri)


MODELLI = {"otas": pagina_otas, "coe": pagina_coe}


# ---------------------------------------------------------------- main
def estrai_pdf(modello, percorso):
    righe, n = [], None
    with pdfplumber.open(percorso) as pdf:
        for p in pdf.pages:
            try:
                r, n_p = MODELLI[modello](p)
            except ValueError:
                continue
            n = n or n_p
            righe += r
    return n, righe


def scrivi_csv(percorso, n, righe):
    with open(percorso, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["Matricola", "Cognome Nome"] + list(range(1, n + 1)))
        for matr, nome, celle in righe:
            w.writerow([matr, nome] + celle)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("modello", choices=MODELLI)
    ap.add_argument("file")
    ap.add_argument("-o", "--output", default=None)
    a = ap.parse_args()
    n, righe = estrai_pdf(a.modello, a.file)
    out = a.output or re.sub(r"\.pdf$", "", a.file, flags=re.I) + ".csv"
    scrivi_csv(out, n, righe)
    print(f"{len(righe)} persone, {n} giorni -> {out}")
