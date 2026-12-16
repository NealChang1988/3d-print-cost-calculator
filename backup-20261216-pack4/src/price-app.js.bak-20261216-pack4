import { formatMoney, parseTime, quantityNote, retainCurrencyNote } from "./calc.js";
import { EMPTY_RESULT, materialLabels, slicerHint } from "./copy.js";
import { pricePlainText, sellingPrices } from "./price-calc.js";

const $ = (id) => document.getElementById(id);
const STORE = {
  power: "3dprint.power",
  electricity: "3dprint.electricity",
  spoolPrice: "3dprint.spoolPrice",
  bottlePrice: "3dprint.bottlePrice",
  hourly: "3dprint.hourlyRate",
};

let currentMode = "filament";
let latest = null;
let syncing = false;
let currencySticky = null;
let currencyLocked = false;
let knownCostTouched = false;

function load(key) {
  try {
    return localStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function save(key, value) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* private mode */
  }
}

function setUnits(select, units, selected) {
  const want = selected || select.value;
  select.replaceChildren();
  for (const unit of units) {
    const option = document.createElement("option");
    option.value = unit;
    option.textContent = unit;
    if (unit === want) option.selected = true;
    select.append(option);
  }
  if (select.value !== want) select.value = units[0];
}

function applyMode(next) {
  const labels = materialLabels(next);
  $("label-price").textContent = labels.price;
  $("label-pack").textContent = labels.pack;
  $("label-usage").textContent = labels.usage;
  $("hint-slicer").textContent = slicerHint(next);
  const units = next === "resin" ? ["ml", "L"] : ["g", "kg"];
  setUnits($("package-unit"), units, next === "resin" ? "ml" : "kg");
  setUnits($("usage-unit"), units, next === "resin" ? "ml" : "g");
  $("package-unit").setAttribute("aria-label", `${labels.pack} unit`);
  $("usage-unit").setAttribute("aria-label", `${labels.usage} unit`);
  $("package-amount").value = next === "resin" ? "1000" : "1";
  const saved = load(next === "resin" ? STORE.bottlePrice : STORE.spoolPrice);
  $("material-price").value = saved;
}

function applySource() {
  const calculate = $("source-calculate").checked;
  $("known-fields").hidden = calculate;
  $("calculate-fields").hidden = !calculate;
}

function readSelling() {
  const common = {
    markupPercent: $("markup-percent").value,
    marginPercent: $("margin-percent").value,
    quantity: $("part-count").value,
    feePercent: $("fee-percent").value,
    partName: $("part-name").value,
  };
  if (!$("source-calculate").checked) {
    return {
      source: "known",
      knownCost: $("known-cost").value,
      currency: $("currency").value,
      ...common,
    };
  }
  return {
    source: "calculate",
    ...common,
    calculateInput: {
      mode: $("mode-resin").checked ? "resin" : "filament",
      currency: $("currency").value,
      materialPrice: $("material-price").value,
      packageAmount: $("package-amount").value,
      packageUnit: $("package-unit").value,
      usageAmount: $("usage-amount").value,
      usageUnit: $("usage-unit").value,
      wasteAmount: $("waste-amount").value,
      wasteUnit: $("usage-unit").value,
      timeText: $("time-text").value,
      power: $("power").value,
      electricity: $("electricity").value,
      laborMinutes: $("labor-minutes").value,
      hourlyRate: $("hourly-rate").value,
      depreciationOn: $("depreciation-on").checked,
      machinePrice: $("machine-price").value,
      machineHours: $("machine-hours").value,
      otherCosts: $("other-costs").value,
      failureRate: $("failure-rate").value,
      partName: $("part-name").value,
    },
  };
}

function addLine(parent, label, amount, formula, className) {
  const row = document.createElement("div");
  row.className = className ? `line ${className}` : "line";
  const head = document.createElement("div");
  head.className = "line-head";
  const name = document.createElement("span");
  name.textContent = label;
  const strong = document.createElement("strong");
  strong.textContent = amount;
  head.append(name, strong);
  row.append(head);
  if (formula) {
    const formulaNode = document.createElement("p");
    formulaNode.className = "formula";
    formulaNode.textContent = formula;
    row.append(formulaNode);
  }
  parent.append(row);
  return strong;
}

function methodBlock(parent, title, quote, formulaLead) {
  const row = document.createElement("div");
  row.className = "line price";
  const head = document.createElement("div");
  head.className = "line-head";
  const name = document.createElement("span");
  name.textContent = title;
  const strong = document.createElement("strong");
  strong.id = title === "Markup" ? "price-markup" : "price-margin";
  strong.textContent = quote.price;
  head.append(name, strong);
  const formula = document.createElement("p");
  formula.className = "formula";
  formula.id = title === "Margin" ? "margin-formula" : "markup-formula";
  formula.textContent = `${formulaLead} ${quote.formula}`;
  row.append(head, formula);
  parent.append(row);
}

function feeBlock(parent, title, quote) {
  addLine(parent, `${title} fee (this percent of the price)`, quote.fee, quote.feeFormula);
  addLine(parent, `${title}: what is left after subtracting that amount`, quote.left, quote.leftFormula);
  addLine(parent, `${title}: what is left minus cost`, quote.leftMinusCost, quote.leftMinusCostFormula);
}

function render(result) {
  const body = $("result-body");
  body.replaceChildren();
  latest = result.ok ? result : null;
  if ($("copy-result").dataset.busy !== "1") $("copy-result").disabled = !result.ok;
  if ($("print-page").dataset.busy !== "1") $("print-page").disabled = !result.ok;
  const text = result.ok ? "" : result.errors.join(" ");
  for (const [id, on] of [
    ["known-cost", knownCostTouched && !result.ok && result.reason === "cost" && $("source-known").checked],
    ["markup-percent", /Markup percent/.test(text)],
    ["margin-percent", /Margin percent/.test(text)],
    ["fee-percent", /Fee percent/.test(text)],
    ["part-count", /Number of parts/.test(text)],
  ]) {
    $(id).closest(".field").classList.toggle("is-error", on);
  }
  if (!result.ok) {
    const intro = document.createElement("p");
    intro.textContent = EMPTY_RESULT;
    body.append(intro);
    const prompts = result.errors.filter((error) => error.startsWith("Enter "));
    const problems = result.errors.filter((error) => !error.startsWith("Enter "));
    if (prompts.length) {
      const prompt = document.createElement("p");
      prompt.className = "hint";
      prompt.textContent = prompts.join(" ");
      body.append(prompt);
    }
    if (problems.length) {
      const alert = document.createElement("p");
      alert.className = "errors";
      alert.setAttribute("role", "alert");
      alert.textContent = problems.join(" ");
      body.append(alert);
    }
    return;
  }
  if (result.partName) {
    const part = document.createElement("p");
    part.className = "part";
    part.textContent = `Part: ${result.partName}`;
    body.append(part);
  }
  const pair = document.createElement("div");
  pair.className = "pair";
  methodBlock(pair, "Markup", result.markup, "Price = cost × (1 + markup% / 100).");
  methodBlock(pair, "Margin", result.margin, "Price = cost ÷ (1 − margin% / 100).");
  body.append(pair);
  addLine(body, "Cost per part", result.cost, result.lineItems ? result.successFormula : "");
  addLine(
    body,
    "Markup price minus cost",
    result.markup.profit,
    `That is ${result.markup.profitSharePercent}% of the price.`,
  );
  addLine(
    body,
    "Margin price minus cost",
    result.margin.profit,
    `That is ${result.margin.profitSharePercent}% of the price.`,
  );
  const share = document.createElement("p");
  share.className = "note";
  share.textContent = "This share is price minus cost, divided by the price. After rounding to cents it can differ from the percent you typed.";
  body.append(share);
  if (result.markup.feeCents != null) {
    feeBlock(body, "Markup", result.markup);
    feeBlock(body, "Margin", result.margin);
  }
  if (result.totals) {
    addLine(body, "Total cost", result.totals.cost, `${result.quantity} × ${result.cost}`);
    addLine(body, "Total markup selling price", result.totals.markupPrice, `${result.quantity} × ${result.markup.price}`);
    addLine(body, "Total markup price minus cost", result.totals.markupProfit, `${result.quantity} × ${result.markup.profit}`);
    addLine(body, "Total margin selling price", result.totals.marginPrice, `${result.quantity} × ${result.margin.price}`);
    addLine(body, "Total margin price minus cost", result.totals.marginProfit, `${result.quantity} × ${result.margin.profit}`);
  }
  if (result.lineItems) {
    if (result.readAs) {
      const read = document.createElement("p");
      read.className = "reada";
      read.textContent = `Read as: ${result.readAs}`;
      body.append(read);
    }
    for (const item of result.lineItems) {
      addLine(body, item.label, formatMoney(item.cents, result.currency), item.formula);
    }
    if (result.showSubtotal) {
      addLine(body, "Subtotal", formatMoney(result.subtotalCents, result.currency), result.subtotalFormula);
      addLine(body, "Failure share", formatMoney(result.failureShareCents, result.currency), result.failureFormula);
    }
  }
}

function refreshQtyNotes() {
  if ($("calculate-fields").hidden) return;
  const kind = $("mode-resin").checked ? "volume" : "weight";
  const fields = [
    ["package-amount", "package-note", "package-unit", $("label-pack").textContent],
    ["usage-amount", "usage-note", "usage-unit", $("label-usage").textContent],
    ["waste-amount", "waste-note", "usage-unit", "Extra waste"],
  ];
  for (const [inputId, noteId, unitId, label] of fields) {
    const note = $(noteId);
    const raw = $(inputId).value;
    if (!raw.trim()) {
      note.textContent = "";
      note.classList.remove("field-error");
      continue;
    }
    const parsed = quantityNote(raw, kind, $(unitId).value);
    if (parsed.error) {
      note.textContent = `${label}: ${parsed.error}`;
      note.classList.add("field-error");
    } else {
      note.textContent = parsed.note;
      note.classList.remove("field-error");
    }
  }
}

function syncCurrency(fromSelector) {
  const decision = retainCurrencyNote({
    current: $("currency").value,
    raws: [
      $("known-cost").value,
      $("material-price").value,
      $("electricity").value,
      $("hourly-rate").value,
      $("machine-price").value,
      $("other-costs").value,
    ],
    sticky: currencySticky,
    fromSelector,
    locked: currencyLocked,
  });
  currencySticky = decision.sticky;
  currencyLocked = decision.locked;
  if (decision.currency !== $("currency").value) $("currency").value = decision.currency;
  const note = $("currency-note");
  note.textContent = decision.note;
  note.hidden = !decision.note;
}

function updateBar(result) {
  if (!result || !result.ok) {
    $("bar-markup").textContent = "—";
    $("bar-margin").textContent = "—";
    return;
  }
  $("bar-markup").textContent = result.markup.price;
  $("bar-margin").textContent = result.margin.price;
}

function recalc(fromSelector) {
  applySource();
  syncCurrency(fromSelector);
  refreshQtyNotes();
  const result = sellingPrices(readSelling());
  render(result);
  updateBar(result);
  if (result.ok) placeFormulaAboveBar();
}

function onTimeText() {
  if (syncing) return;
  const parsed = parseTime($("time-text").value);
  syncing = true;
  if (!parsed.ok) {
    $("time-hours").value = "";
    $("time-minutes").value = "";
  } else {
    $("time-hours").value = String(parsed.wholeHours);
    $("time-minutes").value = Number.isInteger(parsed.minutePart)
      ? String(parsed.minutePart)
      : String(Math.round(parsed.minutePart * 100) / 100);
  }
  syncing = false;
}

function onTimeParts() {
  if (syncing) return;
  const hours = $("time-hours").value.trim();
  const minutes = $("time-minutes").value.trim();
  syncing = true;
  $("time-text").value = hours === "" && minutes === ""
    ? ""
    : `${hours === "" ? "0" : hours}h ${minutes === "" ? "0" : minutes}m`;
  syncing = false;
}

function onModeChange() {
  const next = $("mode-resin").checked ? "resin" : "filament";
  if (next === currentMode) return;
  save(currentMode === "resin" ? STORE.bottlePrice : STORE.spoolPrice, $("material-price").value.trim());
  currentMode = next;
  applyMode(next);
}

function savePrefs() {
  save(STORE.power, $("power").value.trim());
  save(STORE.electricity, $("electricity").value.trim());
  save(STORE.hourly, $("hourly-rate").value.trim());
  const priceKey = currentMode === "resin" ? STORE.bottlePrice : STORE.spoolPrice;
  save(priceKey, $("material-price").value.trim());
}

function onEdit(event) {
  const target = event.target;
  if (target.id === "known-cost") knownCostTouched = true;
  if (target.name === "mode") onModeChange();
  if (target.name === "source") applySource();
  if (target.id === "time-text") onTimeText();
  if (target.id === "time-hours" || target.id === "time-minutes") onTimeParts();
  if (target.id === "depreciation-on") $("wear-fields").hidden = !target.checked;
  savePrefs();
  recalc(target.id === "currency");
}

async function withBusy(button, busyLabel, fn) {
  const label = button.dataset.label || button.textContent;
  button.dataset.label = label;
  button.dataset.busy = "1";
  button.disabled = true;
  button.textContent = busyLabel;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  try {
    await fn();
  } finally {
    button.dataset.busy = "0";
    button.textContent = label;
    button.disabled = button.id === "reset" ? false : !latest;
  }
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("copy failed");
}

function priceBarHeight() {
  const bar = $("price-bar");
  if (!bar) return 0;
  if (getComputedStyle(bar).display === "none") return 0;
  return bar.getBoundingClientRect().height;
}

function placeFormulaAboveBar() {
  const formula = $("margin-formula");
  if (!formula) return;
  const limit = window.innerHeight - priceBarHeight() - 8;
  const rect = formula.getBoundingClientRect();
  if (rect.bottom > limit || rect.top < 0) {
    window.scrollBy(0, rect.bottom - limit);
  }
}

function clearJob() {
  currencySticky = null;
  currencyLocked = false;
  knownCostTouched = false;
  for (const key of Object.values(STORE)) save(key, "");
  $("source-known").checked = true;
  $("mode-filament").checked = true;
  currentMode = "filament";
  applyMode("filament");
  applySource();
  for (const id of [
    "known-cost", "material-price", "usage-amount", "waste-amount", "time-text", "time-hours", "time-minutes",
    "power", "electricity", "labor-minutes", "hourly-rate", "machine-price", "machine-hours",
    "other-costs", "part-name", "fee-percent",
  ]) $(id).value = "";
  $("package-amount").value = "1";
  $("failure-rate").value = "0";
  $("markup-percent").value = "50";
  $("margin-percent").value = "40";
  $("part-count").value = "1";
  $("depreciation-on").checked = false;
  $("wear-fields").hidden = true;
  $("currency").value = "USD";
  recalc();
}

$("calculator").addEventListener("input", onEdit);
$("calculator").addEventListener("change", onEdit);
$("known-cost").addEventListener("blur", () => {
  knownCostTouched = true;
  recalc(false);
});

$("copy-result").addEventListener("click", () => {
  if (!latest) return;
  const text = pricePlainText(latest, document.querySelector("h1").textContent.trim());
  withBusy($("copy-result"), "Copying…", async () => {
    try {
      await copyText(text);
    } catch {
      const note = document.createElement("p");
      note.className = "errors";
      note.textContent = "Copy did not work. Select the result and copy it yourself.";
      $("result-body").append(note);
    }
  });
});

$("print-page").addEventListener("click", () => {
  if (!latest) return;
  withBusy($("print-page"), "Printing…", async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.print();
  });
});

$("reset").addEventListener("click", () => {
  withBusy($("reset"), "Resetting…", async () => {
    clearJob();
  });
});

$("price-bar").addEventListener("click", () => {
  const formula = $("margin-formula");
  if (formula) formula.scrollIntoView({ block: "end" });
  else $("results").scrollIntoView({ block: "end" });
  placeFormulaAboveBar();
});

document.addEventListener("focusin", (event) => {
  if (event.target.matches("input, select, textarea")) document.body.classList.add("is-typing");
});
document.addEventListener("focusout", (event) => {
  document.body.classList.remove("is-typing");
  if (event.target && event.target.id === "known-cost") {
    knownCostTouched = true;
    recalc(false);
  }
});

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    $("price-bar").classList.toggle("is-covered", entries.some((entry) => entry.isIntersecting));
  }, { threshold: 0.2 });
  observer.observe($("results"));
}

const restoredPower = load(STORE.power);
const restoredElectricity = load(STORE.electricity);
const restoredHourly = load(STORE.hourly);
const restoredSpool = load(STORE.spoolPrice);
if (restoredPower) $("power").value = restoredPower;
if (restoredElectricity) $("electricity").value = restoredElectricity;
if (restoredHourly) $("hourly-rate").value = restoredHourly;
if (restoredSpool) $("material-price").value = restoredSpool;

function syncRestoredFields() {
  if ($("mode-resin").checked) onModeChange();
  const timeText = $("time-text").value.trim();
  const hours = $("time-hours").value.trim();
  const minutes = $("time-minutes").value.trim();
  if (timeText) onTimeText();
  else if (hours || minutes) onTimeParts();
  $("wear-fields").hidden = !$("depreciation-on").checked;
  applySource();
}
syncRestoredFields();
recalc();
