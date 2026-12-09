"use strict";
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = (v, d = 2) => v == null ? "–" : v.toLocaleString("de-CH", { minimumFractionDigits: d, maximumFractionDigits: d });
const pctTxt = (v) => v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "±") + nf(Math.abs(v), Math.abs(v) >= 10 ? 1 : 2) + " %";
const cls = (v) => v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "";
const priceTxt = (q) => q ? nf(q.price, q.price >= 1000 ? 0 : 2) : "–";
const fmtDate = (iso, opt = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) => iso ? new Date(iso).toLocaleString("de-CH", opt) : "";
const ago = (iso) => {
  if (!iso) return "";
  const h = (Date.now() - new Date(iso)) / 36e5;
  if (h < 1) return "vor " + Math.max(1, Math.round(h * 60)) + " Min.";
  if (h < 24) return "vor " + Math.round(h) + " Std.";
  return "vor " + Math.round(h / 24) + " T.";
};
const safeUrl = (u) => /^https?:\/\//i.test(u || "") ? u : "#";
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

let DATA = null;
let RANGE = localStorage.getItem("ir:range") || "m1";
let THEME = 0;
const RANGE_LBL = { d1: "1 Tag", w1: "1 Woche", m1: "1 Monat", ytd: "seit Januar", y1: "1 Jahr" };
const RANGE_SCALE = { d1: 4, w1: 8, m1: 15, ytd: 35, y1: 50 };
const LIGHT_TXT = { gruen: "ruhig", gelb: "aufpassen", rot: "angespannt", grau: "unbekannt" };
const SHORT = { "Vanguard FTSE All-World": "All-World", "UBS Core SPI": "SPI", "Xtrackers AI & Big Data": "KI-ETF", "iShares Global Semiconductors": "Chip-ETF", "Siemens Energy": "Siemens En.", "Xtrackers World Health Care": "Health-ETF", "Xtrackers World Consumer Staples": "Konsum-ETF", "Johnson & Johnson": "J&J", "Procter & Gamble": "P&G", "Zurich Insurance": "Zurich", "USD/CHF": "USD/CHF" };
// Positionen der Ampel-Skala (0 = ruhig, 1 = angespannt), damit der Punkt auf dem Balken sitzt
const SCALE = {
  vix: (v) => (v - 10) / 30,
  hype: (v) => (v + 20) / 70,
  dd: (v) => -v / 30,
  zins: (v) => (v - 3) / 2.5,
  kredit: (v) => -v / 70,
};

/* ---------- Grafik-Helfer ---------- */
function spark(vals, w = 130, h = 34, pad = 2) {
  if (!vals || vals.length < 2) return "";
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const pts = vals.map((v, i) => [pad + (i / (vals.length - 1)) * (w - 2 * pad), pad + (1 - (v - min) / span) * (h - 2 * pad)]);
  const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
  const col = vals[vals.length - 1] >= vals[0] ? "var(--up)" : "var(--down)";
  const id = "g" + Math.random().toString(36).slice(2, 8);
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".28"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    <path d="${d}L${(w - pad).toFixed(1)} ${h}L${pad} ${h}Z" fill="url(#${id})"/>
    <path d="${d}" fill="none" stroke="${col}" stroke-width="1.7" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}

function heatColor(v) {
  if (v == null) return "var(--card2)";
  const t = Math.min(1, Math.abs(v) / RANGE_SCALE[RANGE]);
  const base = v >= 0 ? [22, 163, 74] : [220, 38, 38];
  const neutral = [60, 70, 68];
  const mix = neutral.map((n, i) => Math.round(n + (base[i] - n) * (0.25 + 0.75 * t)));
  return `rgb(${mix.join(",")})`;
}

function gauge(score) { // score 0..1
  const cx = 130, cy = 120, r = 96, a0 = Math.PI, segs = 40;
  let arcs = "";
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs - 0.004;
    const p = (t) => [cx + r * Math.cos(a0 - t * Math.PI), cy - r * Math.sin(a0 - t * Math.PI)];
    const [x0, y0] = p(t0), [x1, y1] = p(t1);
    const col = t0 < 0.33 ? "var(--gruen)" : t0 < 0.66 ? "var(--gelb)" : "var(--rot)";
    const op = t0 <= score ? 1 : 0.18;
    arcs += `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" stroke="${col}" stroke-opacity="${op}" stroke-width="16" fill="none"/>`;
  }
  const ang = a0 - score * Math.PI;
  const nx = cx + (r - 26) * Math.cos(ang), ny = cy - (r - 26) * Math.sin(ang);
  const word = score < 0.33 ? "Ruhig" : score < 0.66 ? "Nervös" : "Angespannt";
  return `<svg viewBox="0 0 260 156" role="img" aria-label="Marktlage ${word}">
    ${arcs}
    <line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="var(--ink)" stroke-width="4" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${cy}" r="7" fill="var(--ink)"/>
    <text x="${cx}" y="${cy + 30}" text-anchor="middle" fill="var(--ink)" font-size="21" font-weight="750">${word}</text>
    <text x="${cx - r}" y="${cy + 14}" fill="var(--faint)" font-size="10" text-anchor="middle">ruhig</text>
    <text x="${cx + r}" y="${cy + 14}" fill="var(--faint)" font-size="10" text-anchor="middle">angespannt</text>
  </svg>`;
}

/* ---------- Rendering ---------- */
function renderTape() {
  const m = DATA.groups.find((g) => g.id === "markt");
  if (!m) return;
  const items = [...m.items];
  const vix = DATA.extra?.["^VIX"];
  if (vix) items.push({ name: "VIX", q: vix });
  $("#tape").innerHTML = items.map((i) => i.q ? `<span><b>${esc(i.name)}</b>${priceTxt(i.q)}<span class="${cls(i.q.d1)}">${pctTxt(i.q.d1)}</span></span>` : "").join("");
}

function renderOverview() {
  const ind = DATA.indicators || [];
  const pts = { gruen: 0, gelb: 0.5, rot: 1, grau: 0.5 };
  const score = ind.length ? ind.reduce((s, i) => s + pts[i.light], 0) / ind.length : 0.5;
  $("#gauge").innerHTML = gauge(Math.max(0.03, Math.min(0.97, score)));
  const n = (l) => ind.filter((i) => i.light === l).length;
  $("#gauge-txt").textContent = `${n("rot")}× rot, ${n("gelb")}× gelb, ${n("gruen")}× grün. ` +
    (score >= 0.66 ? "Viel Stress im System. Für Langfrist-Sparer sind das oft gute Einkaufstage." : score >= 0.33 ? "Gemischtes Bild: aufmerksam bleiben, Sparplan weiterlaufen lassen." : "Ruhige Lage. Gut für den Sparplan, aber nicht übermütig werden.");
  $("#indicators").innerHTML = ind.map((i) => {
    const num = parseFloat(String(i.value).replace("−", "-").replace(/[^\d.-]/g, ""));
    const pos = SCALE[i.id] && !isNaN(num) ? Math.max(0.02, Math.min(0.98, SCALE[i.id](num))) : 0.5;
    return `<div class="sig" tabindex="0">
      <span class="lamp l-${i.light}"></span><span class="nm">${esc(i.name)}</span><span class="val">${esc(i.value)}</span>
      <span class="scale"><i style="left:${(pos * 100).toFixed(1)}%"></i></span>
      <span class="ex">${esc(i.explain)}</span></div>`;
  }).join("");
  $("#indicators").onclick = (e) => e.target.closest(".sig")?.classList.toggle("open");
}

function renderAlerts() {
  const a = DATA.alerts || [];
  $("#alerts").innerHTML = a.length ? `<div class="alert"><b>Auffällig</b>${a.map((x) => {
    const v = x.d1 ?? x.w1;
    return `<button class="chip" data-t="${esc(x.t)}">${esc(x.name)} <b class="${cls(v)}">${pctTxt(v)}</b><small class="muted">${x.d1 != null ? "heute" : "Woche"}</small></button>`;
  }).join("")}</div>` : "";
}

function renderHeat() {
  document.querySelectorAll("#range-seg button").forEach((b) => b.classList.toggle("on", b.dataset.k === RANGE));
  $("#heatmap").innerHTML = DATA.groups.filter((g) => g.id !== "markt").map((g) => {
    const n = g.items.length;
    return `<div class="hgroup" style="flex:${n} 1 ${Math.min(n, 4) * 100}px"><span class="lbl">${esc(g.name.replace(/\s*\(.*\)$/, ""))}</span>${g.items.map((i) => {
      const v = i.q?.[RANGE];
      return `<div class="hcell${g.id === "kern" || g.id === "ki-etf" ? " big" : ""}" data-t="${esc(i.t)}" style="background:${heatColor(v)}" title="${esc(i.name)}">
        <span class="n">${esc(SHORT[i.name] || i.name)}</span><span class="c">${pctTxt(v)}</span></div>`;
    }).join("")}</div>`;
  }).join("");
  const s = RANGE_SCALE[RANGE];
  $("#legend").innerHTML = `<span>−${s} %</span><span class="grad" style="background:linear-gradient(90deg,${heatColor(-s)},${heatColor(0)},${heatColor(s)})"></span><span>+${s} %</span>`;
  $("#range-lbl").textContent = "Veränderung: " + RANGE_LBL[RANGE];
}

function renderGroups() {
  $("#groups").innerHTML = DATA.groups.map((g) => `
    <div class="wgroup">
      <div class="wgroup-hd"><h3>${esc(g.name)}</h3><p>${esc(g.desc)}</p></div>
      <div class="wtable">${g.items.map((i) => {
        const q = i.q;
        if (!q) return `<div class="wrow"><div class="nm"><b>${esc(i.name)}</b><small>${esc(i.t)} · keine Daten</small></div></div>`;
        const v = q[RANGE];
        const hi = Math.max(0, Math.min(100, 100 + (q.fromHigh ?? 0)));
        return `<div class="wrow" data-t="${esc(i.t)}" tabindex="0">
          <div class="nm"><b>${esc(i.name)}</b><small data-price="${priceTxt(q)} ${esc(q.currency || "")}">${esc(i.t)}${q.stale ? " · alter Stand" : ""}</small></div>
          ${spark(q.spark)}
          <div class="price">${priceTxt(q)}<small>${esc(q.currency || "")}</small></div>
          <span class="pill ${cls(v)}">${pctTxt(v)}</span>
          <div class="hibar">vom Hoch ${pctTxt(q.fromHigh)}<span><i style="width:${hi}%"></i></span></div>
        </div>`;
      }).join("")}</div>
    </div>`).join("");
}

/* ---------- Firmen-Check ---------- */
const CHECK_LBL = { wachstum: "Wachstum", gewinn: "Gewinn", bewertung: "Bewertung", finanzen: "Finanzen" };
const URTEIL = { gut: "Gut in Form", gemischt: "Gemischt", schwach: "Schwach" };
const URTEIL_L = { gut: "gruen", gemischt: "gelb", schwach: "rot" };
function checkCells(f) {
  return Object.keys(CHECK_LBL).map((k) => {
    const c = f.checks?.[k] || { l: "grau", txt: "keine Daten" };
    return `<div class="ck"><span class="lamp l-${esc(c.l)}"></span><span><small>${CHECK_LBL[k]}</small>${esc(c.txt)}</span></div>`;
  }).join("");
}
function renderChecks() {
  const all = [];
  for (const g of DATA.groups) for (const i of g.items) if (i.f) all.push(i);
  const etfs = all.filter((i) => i.f.etf && i.f.kgv != null);
  $("#etf-kgv").innerHTML = etfs.length ? `<span class="hint">KGV der ETFs</span>` + etfs.map((i) =>
    `<button class="chip" data-t="${esc(i.t)}">${esc(SHORT[i.name] || i.name)} <b>${i.f.kgv != null ? nf(i.f.kgv, 0) : "–"}</b></button>`).join("") : "";
  const firms = all.filter((i) => !i.f.etf && i.f.score != null).sort((a, b) => b.f.score - a.f.score);
  $("#checks").innerHTML = firms.length ? firms.map((i) => `
    <div class="crow" data-t="${esc(i.t)}" tabindex="0">
      <div class="nm"><b>${esc(i.name)}</b><small>${esc(i.t)}</small></div>
      <span class="verdict v-${esc(i.f.urteil)}"><span class="lamp l-${URTEIL_L[i.f.urteil]}"></span>${URTEIL[i.f.urteil]}<small>${i.f.score}</small></span>
      <div class="cks">${checkCells(i.f)}</div>
    </div>`).join("") : `<p class="muted" style="padding:16px;margin:0">Noch keine Kennzahlen. Sie kommen mit der nächsten Aktualisierung.</p>`;
}

function newsList(items) {
  if (!items || !items.length) return `<p class="muted">Keine aktuellen Meldungen.</p>`;
  return `<ul class="news">${items.map((n) => `<li><a href="${esc(safeUrl(n.link))}" target="_blank" rel="noopener">${esc(n.title)}</a><span class="meta">${esc(n.source)} · ${ago(n.date)}</span></li>`).join("")}</ul>`;
}

function renderThemes() {
  const t = DATA.themes || [];
  $("#theme-chips").innerHTML = t.map((x, i) => `<button class="chip${i === THEME ? " on" : ""}" data-i="${i}">${esc(x.name)}</button>`).join("");
  $("#theme-news").innerHTML = t[THEME] ? newsList(t[THEME].news) : "";
}

function findItem(t) {
  for (const g of DATA.groups) for (const i of g.items) if (i.t === t) return { ...i, group: g.name };
  return null;
}

function openItem(t) {
  const i = findItem(t);
  if (!i) return;
  const q = i.q || {};
  const st = (l, v) => `<div><small>${l}</small><b class="${cls(v)}">${pctTxt(v)}</b></div>`;
  $("#dlg-body").innerHTML = `
    <div class="eyebrow">${esc(i.group)}</div>
    <h2 style="margin:6px 40px 2px 0">${esc(i.name)}</h2>
    <div class="muted" style="font-size:13px">${esc(i.t)} · ${esc(i.note || "")}</div>
    <div style="margin-top:12px"><span class="d-price">${priceTxt(q)}</span> <span class="muted">${esc(q.currency || "")}</span> &nbsp;<span class="pill ${cls(q.d1)}" style="display:inline-block">${pctTxt(q.d1)} heute</span></div>
    <div class="bigspark">${spark(q.spark, 600, 140, 4)}</div>
    <div class="hint">12 Monate · Stand ${fmtDate(q.asOf)}</div>
    <div class="stats">${st("1 Woche", q.w1)}${st("1 Monat", q.m1)}${st("3 Monate", q.m3)}${st("seit Jan.", q.ytd)}${st("1 Jahr", q.y1)}${st("vom Hoch", q.fromHigh)}${st("vs. 200-T.", q.vsMa200)}<div><small>Währung</small><b>${esc(q.currency || "–")}</b></div></div>
    ${fundBlock(i.f)}
    <h3 style="margin:16px 0 8px">News</h3>${newsList(i.news)}`;
  $("#dlg").showModal();
}

function fundBlock(f) {
  if (!f) return "";
  const kv = (l, v) => `<div><small>${l}</small><b>${v}</b></div>`;
  const n = (v, d = 1) => v == null ? "–" : nf(v, d);
  const p = (v) => v == null ? "–" : pctTxt(v);
  if (f.etf) return `<h3 style="margin:16px 0 8px">Kennzahlen</h3><div class="stats">${kv("KGV (Schnitt)", n(f.kgv, 0))}</div>
    <p class="hint">Durchschnittliches KGV aller Firmen im ETF. Bei ETFs zählen Kosten, Inhalt und Streuung mehr.</p>`;
  return `<h3 style="margin:16px 0 8px">Firmen-Check ${f.urteil ? `<span class="verdict v-${esc(f.urteil)}"><span class="lamp l-${URTEIL_L[f.urteil]}"></span>${URTEIL[f.urteil]}<small>${f.score}</small></span>` : ""}</h3>
    <div class="cks cks-dlg">${checkCells(f)}</div>
    <div class="stats">${kv("KGV", n(f.kgv, 0))}${kv("KGV erwartet", n(f.fkgv, 0))}${kv("PEG", n(f.peg, 2))}${kv("Umsatz-Wachstum", p(f.umsatz))}${kv("Gewinn-Wachstum", p(f.gewinnW))}${kv("Gewinnmarge", f.marge == null ? "–" : nf(f.marge, 0) + " %")}${kv("Schulden/Eigenk.", f.schulden == null ? "–" : nf(f.schulden, 0) + " %")}${kv("Stand", fmtDate(f.asOf, { day: "numeric", month: "short" }))}</div>`;
}

/* ---------- Sparplan ---------- */
function fv(monthly, rate, years) {
  const r = rate / 12, n = years * 12;
  return monthly * ((Math.pow(1 + r, n) - 1) / r);
}
function donut(kernPct) {
  const r = 62, c = 2 * Math.PI * r, k = c * kernPct;
  return `<svg viewBox="0 0 170 170"><g transform="rotate(-90 85 85)">
    <circle cx="85" cy="85" r="${r}" fill="none" stroke="var(--ki)" stroke-width="22"/>
    <circle cx="85" cy="85" r="${r}" fill="none" stroke="var(--kern)" stroke-width="22" stroke-dasharray="${k.toFixed(1)} ${c.toFixed(1)}"/></g>
    <text x="85" y="82" text-anchor="middle" fill="var(--ink)" font-size="26" font-weight="750">${Math.round(kernPct * 100)}/${Math.round(100 - kernPct * 100)}</text>
    <text x="85" y="102" text-anchor="middle" fill="var(--muted)" font-size="11.5">Kern / KI</text></svg>`;
}
function projChart(kern, ki) {
  const Y = 30, w = 520, h = 150, pad = 4;
  const tot = [], ein = [];
  for (let y = 0; y <= Y; y++) { tot.push(y ? fv(kern, 0.06, y) + fv(ki, 0.09, y) : 0); ein.push((kern + ki) * 12 * y); }
  const max = tot[Y] || 1;
  const X = (y) => pad + (y / Y) * (w - 2 * pad), Yp = (v) => h - pad - (v / max) * (h - 2 * pad - 10);
  const line = (arr) => arr.map((v, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Yp(v).toFixed(1)).join("");
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
    <defs><linearGradient id="pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".35"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    <path d="${line(tot)}L${X(Y)} ${h}L${X(0)} ${h}Z" fill="url(#pg)"/>
    <path d="${line(tot)}" fill="none" stroke="var(--accent)" stroke-width="2.2" vector-effect="non-scaling-stroke"/>
    <path d="${line(ein)}" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/></svg>`;
}
function renderPlan() {
  const b = +$("#betrag").value, a = +$("#anteil").value;
  localStorage.setItem("ir:plan", JSON.stringify({ b, a }));
  const ki = Math.round(b * a / 100), kern = b - ki;
  $("#betrag-out").textContent = b + " CHF";
  $("#anteil-out").textContent = a + " %";
  $("#kern-chf").textContent = kern + " CHF";
  $("#ki-chf").textContent = ki + " CHF";
  $("#donut").innerHTML = donut(1 - a / 100);
  $("#proj-chart").innerHTML = projChart(kern, ki);
  $("#proj").innerHTML = [5, 10, 20, 30].map((y) => {
    const v = fv(kern, 0.06, y) + fv(ki, 0.09, y), e = b * 12 * y;
    return `<div class="proj"><div class="y">${y} Jahre</div><div class="v">${Math.round(v / 100) * 100 >= 1e5 ? Math.round(v / 1000) + "k" : Math.round(v).toLocaleString("de-CH")}</div><div class="e">eingez. ${e.toLocaleString("de-CH")}</div></div>`;
  }).join("");
}

/* ---------- Bericht ---------- */
const lamp = (s) => `<span class="lamp l-${esc(s || "grau")}"></span>`;
function renderReport(r) {
  const themen = (r.themen || []).map((t) => `
    <div class="thema">
      <h3>${esc(t.titel)}</h3>
      <p>${esc(t.text)}</p>
      ${(t.bauer?.length || t.profiteure?.length) ? `<div class="flow">
        <div><h5>Baut / zahlt</h5><ul>${(t.bauer || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
        <div class="arrow">→</div>
        <div><h5>Profitiert danach</h5><ul>${(t.profiteure || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
      </div>` : ""}
      ${t.quellen?.length ? `<div class="src">${t.quellen.map((q) => `<a href="${esc(safeUrl(q.url))}" target="_blank" rel="noopener">${esc(q.titel)}</a>`).join(" · ")}</div>` : ""}
    </div>`).join("");
  const warn = (r.warnzeichen || []).map((w) => `<div>${lamp(w.status)}<span><b>${esc(w.name)}:</b> ${esc(w.text)}</span></div>`).join("");
  const ideen = (r.ideen || []).map((i) => `
    <div class="thema"><h3>${esc(i.titel)}</h3><p>${esc(i.text)}</p>
      <div class="tags"><span class="tag">${esc(i.horizont || "")}</span><span class="tag r-${esc(i.risiko || "")}">Risiko ${esc(i.risiko || "?")}</span></div></div>`).join("");
  const andere = (r.andere_richtungen || []).map((i) => `<div class="thema"><h3>${esc(i.titel)}</h3><p>${esc(i.text)}</p></div>`).join("");
  $("#report").innerHTML = `
    <div class="rep-head">
      <div>
        <div class="rep-date">${fmtDate(r.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
        <div class="rep-title">${esc(r.title)}</div>
      </div>
      ${r.stimmung ? `<span class="mood">${lamp(r.stimmung)}${esc(r.stimmung_text || LIGHT_TXT[r.stimmung])}</span>` : ""}
    </div>
    <p class="rep-sum">${esc(r.summary)}</p>
    ${r.fuer_dich ? `<div class="fuerdich"><b>Was heisst das für deinen Sparplan?</b><p>${esc(r.fuer_dich)}</p></div>` : ""}
    ${themen ? `<div class="rep-sec"><h4>Was diese Woche wichtig war</h4><div class="rep-grid">${themen}</div></div>` : ""}
    ${warn ? `<div class="rep-sec"><h4>Glasfaser-Warnzeichen</h4><div class="warn">${warn}</div></div>` : ""}
    ${ideen ? `<div class="rep-sec"><h4>Gedanken voraus</h4><div class="rep-grid">${ideen}</div></div>` : ""}
    ${andere ? `<div class="rep-sec"><h4>Andere Richtungen</h4><div class="rep-grid">${andere}</div></div>` : ""}`;
}

async function loadReports() {
  try {
    const idx = await (await fetch("reports/index.json", { cache: "no-store" })).json();
    if (!idx.length) return;
    idx.sort((a, b) => b.date.localeCompare(a.date));
    const show = async (file) => renderReport(await (await fetch("reports/" + file, { cache: "no-store" })).json());
    await show(idx[0].file);
    if (idx.length > 1) {
      const sel = $("#archive");
      sel.hidden = false;
      sel.innerHTML = idx.map((r) => `<option value="${esc(r.file)}">${fmtDate(r.date, { day: "numeric", month: "short", year: "numeric" })}</option>`).join("");
      sel.onchange = () => show(sel.value);
    }
  } catch (e) { /* noch keine Berichte */ }
}

/* ---------- Start ---------- */
function setRange(k) {
  RANGE = k; localStorage.setItem("ir:range", k);
  renderHeat(); renderGroups();
}

async function init() {
  const saved = JSON.parse(localStorage.getItem("ir:plan") || "null");
  if (saved) { $("#betrag").value = saved.b; $("#anteil").value = saved.a; }
  ["#betrag", "#anteil"].forEach((s) => $(s).addEventListener("input", renderPlan));
  renderPlan();
  loadReports();
  try {
    DATA = await (await fetch("data.json", { cache: "no-store" })).json();
  } catch (e) {
    $("#stand").textContent = "Daten konnten nicht geladen werden.";
    return;
  }
  $("#stand").textContent = "Stand " + fmtDate(DATA.generated);
  renderTape(); renderOverview(); renderAlerts(); renderHeat(); renderGroups(); renderChecks(); renderThemes();
  $("#range-seg").addEventListener("click", (e) => { const k = e.target.closest("button")?.dataset.k; if (k) setRange(k); });
  $("#theme-chips").addEventListener("click", (e) => { const i = e.target.closest("[data-i]")?.dataset.i; if (i != null) { THEME = +i; renderThemes(); } });
  document.addEventListener("click", (e) => { const t = e.target.closest("[data-t]")?.dataset.t; if (t) openItem(t); });
  document.addEventListener("keydown", (e) => { if (e.key === "Enter") { const t = e.target.closest?.("[data-t]")?.dataset.t; if (t) openItem(t); } });
  $("#dlg").addEventListener("click", (e) => { if (e.target.id === "dlg") e.target.close(); });
}
init();
