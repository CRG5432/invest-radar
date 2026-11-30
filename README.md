# Invest-Radar

Persönliches Markt-Dashboard: Kurse einer Watchlist, ein Markt-Thermometer zur KI-Zyklus-Lage, Themen-News und wöchentliche Analysen.

- `config/watchlist.json`: Watchlist und News-Themen
- `scripts/fetch.py`: holt Kurse (Yahoo Finance) und News (Google News) und schreibt `docs/data.json`
- `.github/workflows/update.yml`: läuft mehrmals täglich
- `docs/reports/`: Wochenberichte (siehe `REPORT_PROMPT.md`)

Keine Anlageberatung.
