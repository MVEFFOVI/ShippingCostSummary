const CARRIERS = [
  { id: "zasilkovna", name: "Zásilkovna", logo: "zasilkovna.jpg" },
  { id: "balikovna",  name: "Balíkovna",  logo: "balikovna.png" },
  { id: "gls",        name: "GLS",        logo: "gls.png" },
  { id: "dpd",        name: "DPD",        logo: "dpd.jpg" },
  { id: "ppl",        name: "PPL",        logo: "ppl.png" },
  { id: "posta",      name: "Česká pošta", logo: "ceska%20posta.png" },
];

const STORAGE_KEY = "shipping-costs";
let entries = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
let selected = null;

const $ = (id) => document.getElementById(id);
const fmt = (n) =>
  new Intl.NumberFormat("cs-CZ", { style: "currency", currency: "CZK", minimumFractionDigits: 2 }).format(n);

function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}

function setStatus(text, type = "") {
  const el = $("status");
  el.textContent = text;
  el.className = "status " + type;
}

function renderCarriers() {
  $("carriers").innerHTML = CARRIERS.map(
    (c) => `
    <label class="carrier">
      <input type="radio" name="carrier" value="${c.id}">
      <div class="tile">
        <div class="logo"><img src="${c.logo}" alt="${c.name}"></div>
        <span class="name">${c.name}</span>
      </div>
    </label>`
  ).join("");

  document.querySelectorAll('input[name="carrier"]').forEach((input) =>
    input.addEventListener("change", () => {
      selected = input.value;
      $("price").focus();
    })
  );
}

const qty = (e) => e.count || 1; // starší záznamy bez počtu = 1 zásilka
const totalCount = () => entries.reduce((s, e) => s + qty(e), 0);
let mode = "unit"; // "unit" = cena za zásilku, "total" = celková cena

function readForm() {
  const price = parseFloat($("price").value.replace(",", "."));
  const count = parseInt($("count").value, 10);
  if (isNaN(price) || price < 0 || isNaN(count) || count < 1) return null;
  const total = mode === "unit" ? Math.round(price * count * 100) / 100 : price;
  return { price, count, total };
}

function updatePreview() {
  const f = readForm();
  const el = $("preview");
  if (!f) { el.textContent = ""; return; }
  el.textContent = mode === "unit"
    ? `${f.count} × ${fmt(f.price)} = ${fmt(f.total)}`
    : `Celkem ${fmt(f.total)} za ${f.count} ${plural(f.count)} (${fmt(f.total / f.count)} / zásilka)`;
}

function setMode(m) {
  mode = m;
  document.querySelectorAll(".mode button").forEach((b) => {
    const on = b.dataset.mode === m;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on);
  });
  $("priceLabel").textContent = m === "unit" ? "Cena za jednu zásilku (Kč)" : "Celková cena (Kč)";
  updatePreview();
}

function addEntry() {
  if (!selected) return setStatus("Nejprve vyberte dopravce.", "error");
  const f = readForm();
  if (!f) return setStatus("Zadejte platnou cenu a počet zásilek (min. 1).", "error");

  entries.push({ carrier: selected, price: f.total, count: f.count });
  persist();
  $("price").value = "";
  $("count").value = 1;
  updatePreview();
  $("price").focus();
  const c = CARRIERS.find((x) => x.id === selected);
  setStatus(`Zapsáno: ${c.name} – ${f.count} ${plural(f.count)}, ${fmt(f.total)} (celkem zásilek: ${totalCount()})`, "ok");
  if (!$("summary").hidden) renderSummary();
}

function computeSummary() {
  const total = entries.reduce((s, e) => s + e.price, 0);
  const rows = CARRIERS.map((c) => {
    const items = entries.filter((e) => e.carrier === c.id);
    return { ...c, count: items.reduce((s, e) => s + qty(e), 0), sum: items.reduce((s, e) => s + e.price, 0) };
  }).filter((r) => r.count > 0);
  return { total, rows };
}

function renderSummary() {
  if (!entries.length) {
    $("summary").hidden = true;
    return setStatus("Zatím nejsou zapsány žádné zásilky.", "error");
  }
  const { total, rows } = computeSummary();
  $("totalPrice").textContent = fmt(total);
  $("totalCount").textContent = `${totalCount()} ${plural(totalCount())}`;
  $("breakdown").innerHTML = rows
    .map(
      (r) => `
    <li>
      <div class="logo"><img src="${r.logo}" alt="${r.name}"></div>
      <div class="info"><b>${r.name}</b><small>${r.count} ${plural(r.count)}</small></div>
      <div class="sum">${fmt(r.sum)}</div>
    </li>`
    )
    .join("");
  $("summary").hidden = false;
}

function plural(n) {
  return n === 1 ? "zásilka" : n >= 2 && n <= 4 ? "zásilky" : "zásilek";
}

function buildText() {
  const { total, rows } = computeSummary();
  const date = new Date().toLocaleString("cs-CZ");
  const lines = [
    "SOUHRN CEN ZA DOPRAVU",
    `Vytvořeno: ${date}`,
    "",
    "=".repeat(40),
    `CELKEM: ${fmt(total)} (${totalCount()} ${plural(totalCount())})`,
    "=".repeat(40),
    "",
    "Rozpis podle dopravců:",
    ...rows.map((r) => `- ${r.name}: ${r.count}x, ${fmt(r.sum)}`),
  ];
  return lines.join("\r\n").replace(/ /g, " ");
}

async function saveFile() {
  const text = buildText();
  const name = `doprava-souhrn-${new Date().toISOString().slice(0, 10)}.txt`;
  const blob = new Blob(["﻿" + text], { type: "text/plain;charset=utf-8" });

  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: "Textový dokument", accept: { "text/plain": [".txt"] } }],
      });
      const w = await handle.createWritable();
      await w.write(blob);
      await w.close();
      return setStatus("Soubor byl uložen.", "ok");
    } catch (err) {
      if (err.name === "AbortError") return;
    }
  }
  // Záloha: běžné stažení (umístění určuje prohlížeč)
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
  setStatus("Soubor byl stažen.", "ok");
}

function clearAll() {
  if (!confirm("Opravdu vyčistit všechny zapsané ceny?")) return;
  entries = [];
  persist();
  $("summary").hidden = true;
  setStatus("Paměť byla vyčištěna.", "ok");
}

renderCarriers();
$("addBtn").addEventListener("click", addEntry);
$("summaryBtn").addEventListener("click", renderSummary);
$("clearBtn").addEventListener("click", clearAll);
$("saveBtn").addEventListener("click", saveFile);
document.querySelectorAll(".mode button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
$("price").addEventListener("input", updatePreview);
$("count").addEventListener("input", updatePreview);
$("count").addEventListener("keydown", (e) => e.key === "Enter" && addEntry());
$("price").addEventListener("keydown", (e) => e.key === "Enter" && addEntry());

// PWA: offline režim a ochrana uložených dat před automatickým smazáním
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js"));
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();

// Po otevření aplikace ukaž, kolik zásilek je už zapsáno z minula
if (entries.length) {
  setStatus(`Načteno z minula: ${totalCount()} ${plural(totalCount())}. Můžete pokračovat v zápisu.`, "ok");
}
