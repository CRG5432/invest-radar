#!/usr/bin/env python3
"""Holt Kurse (Yahoo Finance) und News (Google News RSS) und schreibt docs/data.json.

Nur Standardbibliothek, damit es lokal und in GitHub Actions ohne Installation läuft.
"""
import json
import re
import sys
import time
import http.cookiejar
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "config" / "watchlist.json"
OUT = ROOT / "docs" / "data.json"
UA = "Mozilla/5.0"  # ausführliche Browser-Kennungen bekommen bei Yahoo 429


JAR = http.cookiejar.CookieJar()
OPENER = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(JAR))
CRUMB = None
YAHOO_FAILS = 0  # aufeinanderfolgende Yahoo-Fehler; ab 4 wird Yahoo für diesen Lauf übersprungen


def get(url, tries=3):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "de-CH,de;q=0.9,en;q=0.8"})
            with OPENER.open(req, timeout=20) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            last = e
            if isinstance(e, urllib.error.HTTPError) and e.code in (401, 403, 404):
                break
            time.sleep(3 * (i + 1) if "429" in str(e) else 1.5 * (i + 1))
    raise last


def yahoo_session():
    """Cookie + Crumb holen (wie es der Yahoo-Webauftritt macht); hilft gegen 401/429 auf Cloud-IPs."""
    global CRUMB
    try:
        OPENER.open(urllib.request.Request("https://fc.yahoo.com", headers={"User-Agent": UA}), timeout=15).read()
    except Exception:  # noqa: BLE001  (antwortet mit 404, setzt aber das Cookie)
        pass
    try:
        CRUMB = get("https://query2.finance.yahoo.com/v1/test/getcrumb", tries=2).decode().strip() or None
    except Exception as e:  # noqa: BLE001
        print(f"  ! Crumb: {e}", file=sys.stderr)
    print(f"Yahoo-Session: {'mit' if CRUMB else 'ohne'} Crumb")


def pct(a, b):
    if a is None or b in (None, 0):
        return None
    return round((a / b - 1) * 100, 2)


def quote(ticker):
    global YAHOO_FAILS
    if YAHOO_FAILS >= 4:
        return None
    q = urllib.parse.quote(ticker)
    extra = f"&crumb={urllib.parse.quote(CRUMB)}" if CRUMB else ""
    data = None
    for host in ("query2", "query1"):
        try:
            raw = get(f"https://{host}.finance.yahoo.com/v8/finance/chart/{q}?range=1y&interval=1d{extra}", tries=2)
            data = json.loads(raw)["chart"]["result"][0]
            break
        except Exception as e:  # noqa: BLE001
            print(f"  ! {ticker} via {host}: {e}", file=sys.stderr)
    if not data:
        YAHOO_FAILS += 1
        if YAHOO_FAILS == 4:
            print("  ! Yahoo blockiert – restliche Kurse aus letztem Stand", file=sys.stderr)
        return None
    YAHOO_FAILS = 0
    meta = data["meta"]
    ts = data.get("timestamp") or []
    closes = (data.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
    series = [(t, c) for t, c in zip(ts, closes) if c is not None]
    if len(series) < 2:
        return None
    price = meta.get("regularMarketPrice") or series[-1][1]
    vals = [c for _, c in series]
    # letzten Wert durch Live-Preis ersetzen, falls neuer
    vals[-1] = price

    def back(days):
        cutoff = series[-1][0] - days * 86400
        for t, c in reversed(series):
            if t <= cutoff:
                return c
        return vals[0]

    year_start = datetime(datetime.now(timezone.utc).year, 1, 1, tzinfo=timezone.utc).timestamp()
    ytd_base = next((c for t, c in reversed(series) if t < year_start), vals[0])
    hi = max(vals)
    ma200 = sum(vals[-200:]) / len(vals[-200:])
    # Sparkline: ca. 60 Punkte
    step = max(1, len(vals) // 60)
    spark = [round(v, 4) for v in vals[::step]]
    if spark[-1] != round(vals[-1], 4):
        spark.append(round(vals[-1], 4))
    return {
        "price": round(price, 4),
        "currency": meta.get("currency"),
        "longName": meta.get("longName") or meta.get("shortName"),
        "d1": pct(vals[-1], vals[-2]),
        "w1": pct(vals[-1], back(7)),
        "m1": pct(vals[-1], back(30)),
        "m3": pct(vals[-1], back(91)),
        "ytd": pct(vals[-1], ytd_base),
        "y1": pct(vals[-1], vals[0]),
        "fromHigh": pct(vals[-1], hi),
        "vsMa200": pct(vals[-1], ma200),
        "spark": spark,
        "asOf": datetime.fromtimestamp(meta.get("regularMarketTime") or series[-1][0], timezone.utc).isoformat(),
    }


def fundamentals(ticker):
    """Kennzahlen aus Yahoo quoteSummary. Gibt None zurück, wenn nichts kommt."""
    if YAHOO_FAILS >= 4:
        return None
    q = urllib.parse.quote(ticker)
    extra = f"&crumb={urllib.parse.quote(CRUMB)}" if CRUMB else ""
    url = f"https://query2.finance.yahoo.com/v10/finance/quoteSummary/{q}?modules=summaryDetail,defaultKeyStatistics,financialData,quoteType{extra}"
    try:
        res = json.loads(get(url, tries=2))["quoteSummary"]["result"][0]
    except Exception as e:  # noqa: BLE001
        print(f"  ! Kennzahlen {ticker}: {e}", file=sys.stderr)
        return None
    flat = {}
    for mod in res.values():
        for k, v in (mod or {}).items():
            if isinstance(v, dict) and "raw" in v:
                flat[k] = v["raw"]
    r = lambda v, d=1: None if v is None else round(v, d)  # noqa: E731
    pc = lambda v: None if v is None else round(v * 100, 1)  # noqa: E731
    etf = (res.get("quoteType") or {}).get("quoteType") in ("ETF", "MUTUALFUND")
    f = {
        "etf": etf,
        "kgv": r(flat.get("trailingPE")),
        "fkgv": r(flat.get("forwardPE")),
        "peg": r(flat.get("pegRatio"), 2),
        "umsatz": pc(flat.get("revenueGrowth")),
        "gewinnW": pc(flat.get("earningsGrowth")),
        "marge": pc(flat.get("profitMargins")),
        "schulden": r(flat.get("debtToEquity"), 0),
        "fcf": flat.get("freeCashflow"),
        "asOf": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    if not etf:
        f.update(rate(f))
    return f


def rate(f):
    """Vier Ampeln und Gesamturteil. Bewusst einfache Faustregeln."""
    c = {}
    u = f["umsatz"]
    c["wachstum"] = ("grau", "keine Daten") if u is None else (
        ("gruen" if u >= 10 else "gelb" if u >= 0 else "rot"), f"Umsatz {u:+.0f} % zum Vorjahr")
    m = f["marge"]
    c["gewinn"] = ("grau", "keine Daten") if m is None else (
        ("gruen" if m >= 15 else "gelb" if m >= 5 else "rot"), f"Verlust ({m:.0f} % Marge)" if m < 0 else f"{m:.0f} Rp. Gewinn pro Franken")
    peg, k = f["peg"], f["fkgv"] or f["kgv"]
    if peg is not None and peg > 0:
        c["bewertung"] = ("gruen" if peg <= 1.5 else "gelb" if peg <= 3 else "rot",
                          f"PEG {peg:.1f}" + (f" · KGV {k:.0f}" if k else ""))
    elif k is not None and k > 0:
        c["bewertung"] = ("gruen" if k <= 20 else "gelb" if k <= 35 else "rot", f"KGV {k:.0f}")
    else:
        c["bewertung"] = ("rot" if m is not None and m < 0 else "grau", "kein Gewinn, kein KGV" if m is not None and m < 0 else "keine Daten")
    d, fcf = f["schulden"], f["fcf"]
    if fcf is not None and fcf < 0:
        c["finanzen"] = ("rot", "gibt mehr aus, als reinkommt")
    elif d is None:
        c["finanzen"] = ("grau" if fcf is None else "gruen", "Cashflow positiv" if fcf else "keine Daten")
    else:
        c["finanzen"] = ("gruen" if d <= 100 else "gelb" if d <= 200 else "rot",
                         f"Schulden {d:.0f} % des Eigenkapitals")
    pts = {"gruen": 2, "gelb": 1, "rot": 0}
    known = [v[0] for v in c.values() if v[0] != "grau"]
    score = round(sum(pts[x] for x in known) / (2 * len(known)) * 100) if len(known) >= 3 else None
    urteil = None if score is None else "gut" if score >= 75 and "rot" not in known else "schwach" if score < 45 else "gemischt"
    return {"checks": {k: {"l": v[0], "txt": v[1]} for k, v in c.items()}, "score": score, "urteil": urteil}


def news(query, days=3, limit=6, lang="en"):
    params = {"q": f"{query} when:{days}d"}
    if lang == "de":
        params.update(hl="de", gl="CH", ceid="CH:de")
    else:
        params.update(hl="en-US", gl="US", ceid="US:en")
    url = "https://news.google.com/rss/search?" + urllib.parse.urlencode(params)
    try:
        root = ET.fromstring(get(url))
    except Exception as e:  # noqa: BLE001
        print(f"  ! News '{query}': {e}", file=sys.stderr)
        return []
    out, seen = [], set()
    for it in root.iter("item"):
        title = (it.findtext("title") or "").strip()
        src = (it.findtext("source") or "").strip()
        if src and title.endswith(" - " + src):
            title = title[: -len(src) - 3]
        key = re.sub(r"\W+", "", title.lower())[:60]
        if not title or key in seen:
            continue
        seen.add(key)
        try:
            when = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc).isoformat()
        except Exception:  # noqa: BLE001
            when = None
        out.append({"title": title, "link": it.findtext("link"), "source": src, "date": when})
    out.sort(key=lambda n: n["date"] or "", reverse=True)
    return out[:limit]


def light(value, green, red, reverse=False):
    """Ampel: green/red sind Schwellen. reverse=True heisst: tiefer Wert ist schlecht."""
    if value is None:
        return "grau"
    if not reverse:
        return "gruen" if value < green else ("rot" if value >= red else "gelb")
    return "gruen" if value > green else ("rot" if value <= red else "gelb")


def indicators(q):
    vix, tnx, smh, ndx = q.get("^VIX"), q.get("^TNX"), q.get("SMH"), q.get("^NDX")
    orcl, crwv = q.get("ORCL"), q.get("CRWV")
    out = []
    if vix:
        v = vix["price"]
        out.append({
            "id": "vix", "name": "Angst-Barometer (VIX)", "value": f"{v:.1f}",
            "light": light(v, 18, 28),
            "explain": "Wie nervös die Börse ist. Unter 18 ruhig, über 28 Panik. Panik ist oft eine Kaufgelegenheit für Langfristige.",
        })
    if smh:
        v = smh["vsMa200"]
        st = "gruen" if v is not None and v < 15 else ("rot" if v is not None and v >= 35 else "gelb")
        if v is not None and v < -10:
            st = "gelb"
        out.append({
            "id": "hype", "name": "KI-Hype-Thermometer", "value": f"{v:+.0f} %" if v is not None else "–",
            "light": st,
            "explain": "Abstand der Chip-Aktien (SMH) zu ihrem 200-Tage-Schnitt. Über +35 % ist der Markt überhitzt, unter −10 % kühlt der Hype ab.",
        })
    if ndx:
        v = ndx["fromHigh"]
        out.append({
            "id": "dd", "name": "Tech-Rückgang vom Hoch", "value": f"{v:.1f} %" if v is not None else "–",
            "light": light(v, -5, -15, reverse=True),
            "explain": "Wie weit der Nasdaq-100 unter seinem 1-Jahres-Hoch liegt. Ab −15 % spricht man von einer echten Korrektur.",
        })
    if tnx:
        v = tnx["price"]
        out.append({
            "id": "zins", "name": "US-Zins 10 Jahre", "value": f"{v:.2f} %",
            "light": light(v, 4.0, 4.75),
            "explain": "Je höher, desto teurer werden Kredite, vor allem für Rechenzentren auf Pump. Hohe Zinsen haben 2000 die Blase mit platzen lassen.",
        })
    credit = [x["fromHigh"] for x in (orcl, crwv) if x and x.get("fromHigh") is not None]
    if credit:
        v = sum(credit) / len(credit)
        out.append({
            "id": "kredit", "name": "KI-Kredit-Stress", "value": f"{v:.0f} %",
            "light": light(v, -20, -45, reverse=True),
            "explain": "Durchschnittlicher Rückgang vom Hoch bei Oracle und CoreWeave, die stark auf Schulden bauen. Fallen sie stark, ist das das «Global-Crossing-Signal».",
        })
    return out


def main():
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    old = {}
    if OUT.exists():
        try:
            prev = json.loads(OUT.read_text(encoding="utf-8"))
            old = {i["t"]: i for g in prev.get("groups", []) for i in g["items"]}
            old.update({k: {"q": v} for k, v in prev.get("extra", {}).items()})
        except Exception:  # noqa: BLE001
            pass
    yahoo_session()
    tickers = [i["t"] for g in cfg["groups"] for i in g["items"]] + cfg.get("indicators_extra", [])
    quotes = {}
    for t in dict.fromkeys(tickers):
        print(f"Kurs {t}")
        r = quote(t)
        if not r and (old.get(t) or {}).get("q"):
            r = {**old[t]["q"], "stale": True}
            print(f"  -> alte Werte für {t}")
        if r:
            quotes[t] = r
        time.sleep(0.6)

    # Kennzahlen ändern sich nur mit den Quartalszahlen: einmal pro Tag reicht
    funds = {}
    for t in dict.fromkeys(i["t"] for g in cfg["groups"] if g["id"] != "markt" for i in g["items"]):
        prev = (old.get(t) or {}).get("f")
        fresh = prev and prev.get("asOf") and (datetime.now(timezone.utc) - datetime.fromisoformat(prev["asOf"])).total_seconds() < 20 * 3600
        if fresh:
            funds[t] = prev
            continue
        print(f"Kennzahlen {t}")
        funds[t] = fundamentals(t) or prev
        time.sleep(0.6)

    groups = []
    for g in cfg["groups"]:
        items = []
        for i in g["items"]:
            q = quotes.get(i["t"])
            n = []
            if g["id"] not in ("markt",):
                print(f"News {i['name']}")
                n = news(f"\"{i['name']}\"", days=4, limit=4) or (old.get(i["t"]) or {}).get("news", [])
                time.sleep(0.3)
            items.append({**i, "q": q, "f": funds.get(i["t"]), "news": n})
        groups.append({k: g[k] for k in ("id", "name", "desc")} | {"items": items})

    themes = []
    for th in cfg["themes"]:
        print(f"Thema {th['name']}")
        lang = "de" if th["id"] == "ch" else "en"
        themes.append({"id": th["id"], "name": th["name"], "news": news(th["q"], days=5, limit=6, lang=lang)})
        time.sleep(0.3)

    alerts = []
    for g in groups:
        for i in g["items"]:
            q = i["q"]
            if not q or q["d1"] is None:
                continue
            lim = 8 if i["t"] == "BTC-USD" else 5
            if abs(q["d1"]) >= lim:
                alerts.append({"t": i["t"], "name": i["name"], "d1": q["d1"]})
            elif q["w1"] is not None and abs(q["w1"]) >= 12:
                alerts.append({"t": i["t"], "name": i["name"], "w1": q["w1"]})

    data = {
        "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "indicators": indicators(quotes),
        "alerts": alerts,
        "groups": groups,
        "themes": themes,
        "extra": {t: quotes[t] for t in cfg.get("indicators_extra", []) if t in quotes},
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    # Kompakte Fassung für den Wochenbericht (spart Tokens): nur Zahlen und Schlagzeilen
    brief = {
        "stand": data["generated"][:16],
        "thermometer": {i["name"]: f'{i["value"]} ({i["light"]})' for i in data["indicators"]},
        "auffaellig": alerts,
        "kurse": {g["name"]: {i["name"]: {k: (i["q"] or {}).get(k) for k in ("d1", "w1", "m1", "ytd", "fromHigh")} for i in g["items"]} for g in groups},
        "firmencheck": {i["name"]: f'{i["f"]["urteil"]} ({i["f"]["score"]})' for g in groups for i in g["items"] if (i.get("f") or {}).get("urteil")},
        "schlagzeilen": {t["name"]: [f'{n["title"]} ({n["source"]})' for n in t["news"][:4]] for t in themes},
    }
    (ROOT / "docs" / "brief.json").write_text(json.dumps(brief, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    missing = [t for t in dict.fromkeys(tickers) if t not in quotes]
    print(f"OK: {len(quotes)} Kurse, {sum(len(t['news']) for t in themes)} Themen-News. Fehlend: {missing}")


if __name__ == "__main__":
    main()
