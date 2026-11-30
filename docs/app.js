"use strict";
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = (v, d = 2) => v == null ? "–" : v.toLocaleString("de-CH", { minimumFractionDigits: d, maximumFractionDigits: d });
const pctTxt = (v) => v == null ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "±") + nf(Math.abs(v), Math.abs(v) >= 10 ? 1 : 2) + " %";
const cls = (v) => v == null ? "" : v > 0 ? "up" : v < 0 ? "down" : "";
const LIGHT_TXT = { gruen: "ruhig", gelb: "aufpassen", rot: "angespannt", grau: "unbekannt" };
const fmtDate = (iso, opt = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) => iso ? new Date(iso).toLocaleString("de-CH", opt) : "";
const ago = (iso) => {
  if (!iso) return "";
  const h = (Date.now() - new Date(iso)) / 36e5;
  if (h < 1) return "vor " + Math.max(1, Math.round(h * 60)) + " Min.";
  if (h < 24) return "vor " + Math.round(h) + " Std.";
  return "vor " + Math.round(h / 24) + " T.";
};
const safeUrl = (u) => /^https?:\/\//i.test(u || "") ? u : "#";

let DATA = null;
let RANGE = localStorage.getItem("ir:range") || "m1";
const RANGE_LBL = { d1: "1 Tag", w1: "1 Woche", m1: "1 Monat", ytd: "seit Jan.", y1: "1 Jahr" };

function spark(vals, w = 240, h = 42, pad = 2) {
  if (!vals || vals.length < 2) return "";
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const pts = vals.map((v, i) => [pad + (i / (vals.length - 1)) * (w - 2 * pad), pad + (1 - (v - min) / span) * (h - 2 * pad)]);
  const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("");
  const up = vals[vals.length - 1] >= vals[0];
  const col = up ? "var(--up)" : "var(--down)";
  const area = d + `L${pts[pts.length - 1][0].toFixed(1)} ${h}L${pts[0][0].toFixed(1)} ${h}Z`;
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <path d="${area}" fill="${col}" opacity=".09"/><path d="${d}" fill="none" stroke="${col}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}

function newsList(items) {
  if (!items || !items.length) return `<p class="muted">Keine aktuellen Meldungen.</p>`;
  return `<ul class="news">${items.map((n) => `<li><a href="${esc(safeUrl(n.link))}" target="_blank" rel="noopener">${esc(n.title)}</a><span class="src">${esc(n.source)} · ${ago(n.date)}</span></li>`).join("")}</ul>`;
}

function renderIndicators() {
  $("#indicators").innerHTML = DATA.indicators.map((i) => `
    <div class="card ind l-${i.light}">
      <div class="row"><span class="nm">${esc(i.name)}</span><span class="lamp l-${i.light}" title="${LIGHT_TXT[i.light]}"></span></div>
      <div class="val">${esc(i.value)}</div>
      <p>${esc(i.explain)}</p>
    </div>`).join("");
}

function renderAlerts() {
  const a = DATA.alerts || [];
  if (!a.length) { $("#alerts").innerHTML = ""; return; }
  $("#alerts").innerHTML = `<div class="alert"><b>Auffällig:</b>${a.map((x) => {
    const v = x.d1 ?? x.w1;
    return `<span class="chip" data-t="${esc(x.t)}">${esc(x.name)} <span class="chg ${cls(v)}">${pctTxt(v)}</span><small class="muted">${x.d1 != null ? "heute" : "Woche"}</small></span>`;
  }).join("")}</div>`;
}

function renderGroups() {
  document.querySelectorAll("#range-seg button").forEach((b) => b.classList.toggle("on", b.dataset.k === RANGE));
  $("#groups").innerHTML = DATA.groups.map((g) => `
    <div class="group">
      <h3>${esc(g.name)}</h3>
      <p>${esc(g.desc)}</p>
      <div class="tiles">${g.items.map((i) => {
        const q = i.q;
        if (!q) return `<div class="card tile"><div class="hd"><span class="nm">${esc(i.name)}</span><span class="tk">${esc(i.t)}</span></div><span class="muted">Keine Kursdaten</span></div>`;
        const v = q[RANGE];
        return `<div class="card tile" data-t="${esc(i.t)}" tabindex="0">
          <div class="hd"><span class="nm">${esc(i.name)}</span><span class="tk">${esc(i.t)}</span></div>
          <div class="px"><span class="price">${nf(q.price, q.price > 1000 ? 0 : 2)} <small class="muted">${esc(q.currency || "")}</small></span><span class="chg ${cls(v)}">${pctTxt(v)}</span></div>
          ${spark(q.spark)}
          <div class="meta"><span>vom Hoch ${pctTxt(q.fromHigh)}${q.stale ? " · alter Stand" : ""}</span><span class="badge">${i.news?.length ? i.news.length + " News" : ""}</span></div>
        </div>`;
      }).join("")}</div>
    </div>`).join("");
}

function renderThemes() {
  $("#themes").innerHTML = DATA.themes.map((t) => `<div class="card"><h3>${esc(t.name)}</h3>${newsList(t.news)}</div>`).join("");
}

function findItem(t) {
  for (const g of DATA.groups) for (const i of g.items) if (i.t === t) return { ...i, group: g.name };
  return null;
}

function openItem(t) {
  const i = findItem(t);
  if (!i) return;
  const q = i.q || {};
  $("#dlg-body").innerHTML = `
    <span class="tag">${esc(i.group)}</span>
    <h2 style="margin-top:8px">${esc(i.name)} <small class="muted">${esc(i.t)}</small></h2>
    <p class="muted" style="margin:0">${esc(i.note || "")}${q.longName ? " · " + esc(q.longName) : ""}</p>
    <div class="stats">
      <div><small>Kurs</small><b>${nf(q.price)} ${esc(q.currency || "")}</b></div>
      <div><small>1 Tag</small><b class="${cls(q.d1)}">${pctTxt(q.d1)}</b></div>
      <div><small>1 Monat</small><b class="${cls(q.m1)}">${pctTxt(q.m1)}</b></div>
      <div><small>1 Jahr</small><b class="${cls(q.y1)}">${pctTxt(q.y1)}</b></div>
      <div><small>Seit Jan.</small><b class="${cls(q.ytd)}">${pctTxt(q.ytd)}</b></div>
      <div><small>3 Monate</small><b class="${cls(q.m3)}">${pctTxt(q.m3)}</b></div>
      <div><small>vom 1-J.-Hoch</small><b class="${cls(q.fromHigh)}">${pctTxt(q.fromHigh)}</b></div>
      <div><small>vs. 200-T.-Schnitt</small><b class="${cls(q.vsMa200)}">${pctTxt(q.vsMa200)}</b></div>
    </div>
    ${spark(q.spark, 600, 120, 4)}
    <p class="fine">Verlauf der letzten 12 Monate · Stand ${fmtDate(q.asOf)}</p>
    <h3 style="margin-top:16px">News</h3>${newsList(i.news)}`;
  $("#dlg").showModal();
}

/* ---------- Plan ---------- */
function fv(monthly, rate, years) {
  const r = rate / 12, n = years * 12;
  return monthly * ((Math.pow(1 + r, n) - 1) / r);
}
function renderPlan() {
  const b = +$("#betrag").value, a = +$("#anteil").value;
  localStorage.setItem("ir:plan", JSON.stringify({ b, a }));
  const ki = Math.round(b * a / 100), kern = b - ki;
  $("#betrag-out").textContent = b + " CHF";
  $("#anteil-out").textContent = a + " %";
  $("#bar-kern").style.width = (100 - a) + "%";
  $("#bar-ki").style.width = a + "%";
  $("#kern-chf").textContent = kern + " CHF";
  $("#ki-chf").textContent = ki + " CHF";
  $("#proj").innerHTML = [5, 10, 20, 30].map((y) => {
    const v = fv(kern, 0.06, y) + fv(ki, 0.09, y), ein = b * 12 * y;
    return `<div class="proj"><div class="y">nach ${y} Jahren</div><div class="v">${Math.round(v).toLocaleString("de-CH")} CHF</div><div class="e">eingezahlt ${ein.toLocaleString("de-CH")}</div></div>`;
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
      ${t.quellen?.length ? `<div class="quellen">Quellen: ${t.quellen.map((q) => `<a href="${esc(safeUrl(q.url))}" target="_blank" rel="noopener">${esc(q.titel)}</a>`).join(" · ")}</div>` : ""}
    </div>`).join("");
  const warn = (r.warnzeichen || []).map((w) => `<div>${lamp(w.status)}<span><b>${esc(w.name)}:</b> ${esc(w.text)}</span></div>`).join("");
  const ideen = (r.ideen || []).map((i) => `
    <div class="thema"><h3>${esc(i.titel)}</h3><p>${esc(i.text)}</p>
      <span class="tag">${esc(i.horizont || "")}</span> <span class="tag r-${esc(i.risiko || "")}">Risiko ${esc(i.risiko || "?")}</span></div>`).join("");
  const andere = (r.andere_richtungen || []).map((i) => `<div class="thema"><h3>${esc(i.titel)}</h3><p>${esc(i.text)}</p></div>`).join("");
  $("#report").innerHTML = `
    <div class="date">${fmtDate(r.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
    <h3 class="title">${esc(r.title)}</h3>
    ${r.stimmung ? `<span class="stimmung">${lamp(r.stimmung)}${esc(r.stimmung_text || LIGHT_TXT[r.stimmung])}</span>` : ""}
    <p class="summary">${esc(r.summary)}</p>
    ${themen ? `<h3 style="margin-top:18px">Was diese Woche wichtig war</h3><div class="rep-grid">${themen}</div>` : ""}
    ${warn ? `<h3 style="margin-top:18px">Glasfaser-Warnzeichen</h3><div class="warn-list">${warn}</div>` : ""}
    ${ideen ? `<h3 style="margin-top:18px">Gedanken voraus</h3><div class="rep-grid">${ideen}</div>` : ""}
    ${andere ? `<h3 style="margin-top:18px">Andere Richtungen</h3><div class="rep-grid">${andere}</div>` : ""}
    ${r.fuer_dich ? `<div class="fuerdich"><b>Was heisst das für deinen Sparplan?</b><p style="margin:6px 0 0">${esc(r.fuer_dich)}</p></div>` : ""}`;
}

async function loadReports() {
  try {
    const idx = await (await fetch("reports/index.json", { cache: "no-store" })).json();
    if (!idx.length) return;
    idx.sort((a, b) => b.date.localeCompare(a.date));
    const show = async (file) => renderReport(await (await fetch("reports/" + file, { cache: "no-store" })).json());
    await show(idx[0].file);
    if (idx.length > 1) {
      $("#archive-wrap").hidden = false;
      $("#archive").innerHTML = idx.map((r) => `<li><a href="#bericht" data-f="${esc(r.file)}">${fmtDate(r.date, { day: "numeric", month: "long", year: "numeric" })}: ${esc(r.title)}</a></li>`).join("");
      $("#archive").addEventListener("click", (e) => { const f = e.target.closest("a")?.dataset.f; if (f) show(f); });
    }
  } catch (e) { /* noch keine Berichte */ }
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
  $("#stand").textContent = "Stand " + fmtDate(DATA.generated) + " · " + RANGE_LBL[RANGE];
  renderIndicators(); renderAlerts(); renderGroups(); renderThemes();
  $("#range-seg").addEventListener("click", (e) => {
    const k = e.target.closest("button")?.dataset.k; if (!k) return;
    RANGE = k; localStorage.setItem("ir:range", k); renderGroups();
    $("#stand").textContent = "Stand " + fmtDate(DATA.generated) + " · " + RANGE_LBL[RANGE];
  });
  document.addEventListener("click", (e) => { const t = e.target.closest("[data-t]")?.dataset.t; if (t) openItem(t); });
  document.addEventListener("keydown", (e) => { if (e.key === "Enter") { const t = e.target.closest?.("[data-t]")?.dataset.t; if (t) openItem(t); } });
}
init();
