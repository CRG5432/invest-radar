# Anleitung: Wöchentlicher Invest-Radar-Bericht

Du schreibst den wöchentlichen Bericht für das Invest-Radar. Der Leser ist ein junger Privatanleger in der Schweiz. Er spart monatlich etwa 150 CHF: 60 % in einen breiten Welt-ETF, 40 % in eine KI-Wette. Er hält lange und verkauft nicht in Panik. Er will **vorausdenken**: Wer profitiert von einem Boom, und wer danach?

## Denkmuster: das Glasfaser-Muster
Um 2000 verlegten Telekomfirmen auf Kredit weltweit Glasfaser. Cisco verkaufte die Ausrüstung. Es entstand Überkapazität, Global Crossing und WorldCom gingen pleite, und Cisco fiel um 85 %. Später bauten Google, Amazon und Netflix auf der billigen Glasfaser auf.
Übertrag auf heute: Nvidia, TSMC und Broadcom sind die «Ciscos». Die Hyperscaler, Oracle und CoreWeave sind die «Glasfaser-Verleger». Frag bei jedem Thema:
- Wer baut und zahlt? Mit eigenem Geld oder auf Kredit?
- Wer profitiert, wenn das Gebaute später billig wird?
- Welche Infrastruktur bleibt auch nach einem Crash nützlich (Strom, Netz, Kühlung)?
- Gibt es Kreisgeschäfte, etwa Nvidia investiert in Kunden, die dann Nvidia-Chips kaufen?
- Andere Richtungen ausserhalb von KI: Zinsen, Energie, Rohstoffe, Regulierung, Schweiz und CHF, Geopolitik (Taiwan, Exportkontrollen).

## Ablauf
1. Lies `docs/data.json`: aktuelle Kurse, Thermometer und News, die das System bereits gesammelt hat.
2. Recherchiere im Web die wichtigsten Entwicklungen der letzten 7 Tage zu den Themen oben. Nutze seriöse Quellen wie Reuters, Bloomberg, FT, WSJ, CNBC, NZZ, Handelszeitung oder Firmenmitteilungen.
3. Schreib den Bericht als JSON nach `docs/reports/JJJJ-MM-TT.json` (heutiges Datum).
4. Ergänze `docs/reports/index.json` vorne um `{"date": "JJJJ-MM-TT", "file": "JJJJ-MM-TT.json", "title": "..."}`.
5. Committe mit der Nachricht `Wochenbericht JJJJ-MM-TT` und pushe auf `main`.

## Format (JSON, alle Texte auf Deutsch, Schweizer Schreibweise ohne ß)
```json
{
  "date": "2026-12-07",
  "title": "Kurzer, konkreter Titel der Woche",
  "summary": "2–3 Sätze: Was war los, und was ist die wichtigste Erkenntnis?",
  "stimmung": "gruen | gelb | rot",
  "stimmung_text": "z. B. «Hype hält an, erste Risse beim Kredit»",
  "themen": [
    {
      "titel": "…",
      "text": "3–5 Sätze, einfach erklärt, ohne Fachjargon (oder Fachwörter kurz erklären)",
      "bauer": ["Wer baut oder zahlt"],
      "profiteure": ["Wer davon später profitieren könnte"],
      "quellen": [{ "titel": "Reuters: …", "url": "https://…" }]
    }
  ],
  "warnzeichen": [
    { "name": "Überkapazität (GPU-Mietpreise)", "status": "gruen|gelb|rot", "text": "1–2 Sätze mit Fakten" },
    { "name": "Schulden für Rechenzentren", "status": "…", "text": "…" },
    { "name": "Investitionen vs. KI-Umsätze", "status": "…", "text": "…" },
    { "name": "Kreisgeschäfte", "status": "…", "text": "…" },
    { "name": "Zinsen & Geldpolitik", "status": "…", "text": "…" }
  ],
  "ideen": [
    { "titel": "Gedanke voraus", "text": "Begründete Überlegung, wer in 1–5 Jahren profitieren könnte und warum. Inklusive Gegenargument.", "horizont": "1–3 Jahre", "risiko": "tief|mittel|hoch" }
  ],
  "andere_richtungen": [
    { "titel": "…", "text": "Thema ausserhalb von KI, das man im Auge behalten sollte" }
  ],
  "fuer_dich": "2–3 Sätze: Was heisst das konkret für den 60/40-Sparplan? Meistens: weitermachen. Nur bei echten Gründen eine Anpassung vorschlagen."
}
```

## Regeln
- 3–5 Themen, 2–4 Ideen, 1–3 andere Richtungen.
- Nur Fakten, die du in Quellen gefunden hast. Bei Themen immer Quellen-Links angeben.
- Ideen sind Denkanstösse und keine Kaufbefehle. Nenne immer auch das Gegenargument.
- Nicht reisserisch. Wenn wenig passiert ist, sag das ehrlich.
- Keine persönlichen Daten ins Repo, es ist öffentlich.
- Ändere keine anderen Dateien als die beiden Bericht-Dateien.
