import { CURRENCIES, calculate, formatAmount, formatMoney, parseTime, plainText, quantityNote, retainCurrencyNote } from "./calc.js";
import { EMPTY_RESULT } from "./copy.js";
import { WORKED } from "./examples.js";
import {
  costQuery,
  kindOf,
  modeOf,
  paintMode,
  putCostAmounts,
  readAmounts,
  shownAmounts,
  switchCostUnits,
} from "./cost-fields.js";
import { clearStamp, ensureStamp, onUnitChanged } from "./fields.js";
import { parseResultParams, hasResultParams, buildQuery } from "./params.js";
import { COST_SAMPLE } from "./sample.js";
import { clearStore, readStore, writeStore } from "./store.js";
import { copyText, resultUrl, setUnitPressed, showJobButtons, track, trackInputChange, wireRecommend, withBusy } from "./ui.js";

/** @param {string} id @returns {any} */
const $ = (id) => document.getElementById(id);

let currentMode = "filament";
let system = "us";
let latest = null;
let syncing = false;
let restoring = false;
let showingSample = false;
let jobEmpty = false;
let resinCustom = false;
let currencySticky = null;
let currencyLocked = false;
let spoolPrice = "";
let bottlePrice = "";

function blankCost() {
  return {
    mode: "filament",
    cur: "USD",
    price: "",
    pkg: "1",
    pkgu: "kg",
    use: "",
    useu: "g",
    waste: "",
    time: "",
    w: "",
    kwh: "",
    labor: "",
    rate: "",
    wear: "0",
    machine: "",
    hours: "",
    other: "",
    fail: "0",
    method: "markup",
    pct: "50",
    part: "",
  };
}

function readInput() {
  const amounts = readAmounts();
  return {
    mode: $("mode-resin").checked ? "resin" : "filament",
    currency: $("currency").value,
    materialPrice: $("material-price").value,
    packageAmount: amounts.pack.amount,
    packageUnit: amounts.pack.unit,
    usageAmount: amounts.use.amount,
    usageUnit: amounts.use.unit,
    wasteAmount: amounts.waste.amount,
    wasteUnit: amounts.waste.unit,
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
    priceMethod: $("method-margin").checked ? "margin" : "markup",
    pricePercent: $("price-percent").value,
    partName: $("part-name").value,
    shown: shownAmounts(),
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
}

function render(result) {
  const body = $("result-body");
  body.replaceChildren();
  latest = result.ok ? result : null;
  if ($("copy-result").dataset.busy !== "1") $("copy-result").disabled = !result.ok;
  if ($("copy-link").dataset.busy !== "1") $("copy-link").disabled = !result.ok;
  if ($("print-page").dataset.busy !== "1") $("print-page").disabled = !result.ok;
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
  const read = document.createElement("p");
  read.className = "reada";
  read.textContent = `Read as: ${result.readAs}`;
  body.append(read);
  for (const item of result.lines) {
    addLine(body, item.label, formatMoney(item.cents, result.currency), item.formula);
  }
  if (result.showSubtotal) {
    addLine(body, "Subtotal", formatMoney(result.subtotalCents, result.currency), result.subtotalFormula);
    addLine(body, "Failure share", formatMoney(result.failureShareCents, result.currency), result.failureFormula);
  }
  addLine(body, "Cost of one successful part", formatMoney(result.successCents, result.currency), result.successFormula);
  addLine(body, "Suggested price", formatMoney(result.priceCents, result.currency), result.priceFormula, "price");
  const sentence = document.createElement("p");
  sentence.className = "note";
  sentence.textContent = result.priceSentence;
  const perUnit = document.createElement("p");
  perUnit.className = "formula";
  perUnit.textContent = `${result.perUnitLabel}: ${formatAmount(result.perUnit, result.currency, 4)}`;
  const perHour = document.createElement("p");
  perHour.className = "formula";
  perHour.textContent = `Cost per hour: ${formatMoney(result.perHourCents, result.currency)}. ${result.perHourFormula}`;
  body.append(sentence, perUnit, perHour);
}

function refreshQtyNotes() {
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
    $("bar-cost").textContent = "—";
    $("bar-price").textContent = "—";
    return;
  }
  $("bar-cost").textContent = formatMoney(result.successCents, result.currency);
  $("bar-price").textContent = formatMoney(result.priceCents, result.currency);
}

function recalc(fromSelector) {
  syncCurrency(fromSelector);
  refreshQtyNotes();
  const result = calculate(readInput());
  render(result);
  updateBar(result);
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

function rememberPrices() {
  const price = $("material-price").value.trim();
  if (currentMode === "resin") bottlePrice = price;
  else spoolPrice = price;
}

function saveNow() {
  if (restoring) return;
  rememberPrices();
  const prev = readStore() || {};
  const snap = costQuery(system, currentMode, {
    method: $("method-margin").checked ? "margin" : "markup",
    pct: $("price-percent").value.trim(),
  });
  writeStore({
    ...prev,
    sys: system,
    cur: $("currency").value,
    power: $("power").value.trim(),
    electricity: $("electricity").value.trim(),
    hourlyRate: $("hourly-rate").value.trim(),
    spoolPrice,
    bottlePrice,
    labor: $("labor-minutes").value.trim(),
    fail: $("failure-rate").value.trim(),
    cost: { ...snap, sample: showingSample, empty: jobEmpty },
  });
}

function applyData(data, { sample = false } = {}) {
  restoring = true;
  system = data.sys === "metric" ? "metric" : "us";
  setUnitPressed(system);
  const mode = data.mode === "resin" ? "resin" : "filament";
  $("mode-filament").checked = mode !== "resin";
  $("mode-resin").checked = mode === "resin";
  currentMode = mode;
  paintMode(mode, system);
  if (data.cur && [...$("currency").options].some((option) => option.value === data.cur)) {
    $("currency").value = data.cur;
  }
  $("material-price").value = data.price || "";
  putCostAmounts(data, system, mode);
  $("time-text").value = data.time || "";
  onTimeText();
  $("power").value = data.w || "";
  $("electricity").value = data.kwh || "";
  $("labor-minutes").value = data.labor || "";
  $("hourly-rate").value = data.rate || "";
  $("depreciation-on").checked = data.wear === "1";
  $("wear-fields").hidden = data.wear !== "1";
  $("machine-price").value = data.machine || "";
  $("machine-hours").value = data.hours || "";
  $("other-costs").value = data.other || "";
  $("failure-rate").value = data.fail == null || data.fail === "" ? "0" : data.fail;
  const margin = data.method === "margin";
  $("method-markup").checked = !margin;
  $("method-margin").checked = margin;
  $("label-percent").textContent = margin ? "Margin percent" : "Markup percent";
  $("price-percent").value = data.pct || "50";
  $("part-name").value = data.part || "";
  rememberPrices();
  showingSample = sample;
  jobEmpty = false;
  showJobButtons({ sample, empty: false });
  restoring = false;
  recalc();
}

function paintExamples() {
  for (const node of document.querySelectorAll("[data-example-us]")) {
    const item = /** @type {HTMLElement} */ (node);
    node.textContent = system === "metric" ? item.dataset.exampleMetric : item.dataset.exampleUs;
  }
}

function onModeChange() {
  const next = modeOf();
  if (next === currentMode) return;
  rememberPrices();
  currentMode = next;
  paintMode(next, system);
  if (next === "resin" && !resinCustom) {
    if (!bottlePrice) bottlePrice = "39.00";
    $("material-price").value = bottlePrice;
    putCostAmounts({ pkg: "1", pkgu: "L", use: "38.5", useu: "ml", waste: "" }, system, "resin");
  } else {
    const pkg = next === "resin" ? { pkg: "1", pkgu: "L", use: "", waste: "" } : { pkg: "1", pkgu: "kg", use: "", waste: "" };
    putCostAmounts(pkg, system, next);
    $("material-price").value = next === "resin" ? bottlePrice : spoolPrice;
    clearStamp($("usage-amount"));
    $("usage-amount").value = "";
    clearStamp($("waste-amount"));
    $("waste-amount").value = "";
  }
}

function setSystem(next) {
  if (next === system) return;
  system = next;
  setUnitPressed(system);
  switchCostUnits(system, currentMode);
  paintMode(currentMode, system);
  paintExamples();
  recalc();
  saveNow();
  track("unit_system_toggle", { unit_system: system === "metric" ? "metric" : "us" });
}

function onEdit(event) {
  if (restoring) return;
  const target = event.target;
  if (target.id === "package-unit" || target.id === "usage-unit") {
    const prev = target.dataset.prev || target.value;
    const kind = kindOf(currentMode);
    if (target.id === "usage-unit") {
      ensureStamp($("waste-amount"), prev, kind);
      onUnitChanged($("waste-amount"), prev, target.value, kind);
    }
    onUnitChanged(target.id === "package-unit" ? $("package-amount") : $("usage-amount"), prev, target.value, kind);
    target.dataset.prev = target.value;
  } else if (target.id === "package-amount" || target.id === "usage-amount" || target.id === "waste-amount") {
    clearStamp(target);
  }
  if (currentMode === "resin" && (target.id === "material-price" || target.id === "usage-amount" || target.id === "package-amount")) {
    resinCustom = true;
  }
  if (target.name === "mode") onModeChange();
  if (target.id === "time-text") onTimeText();
  if (target.id === "time-hours" || target.id === "time-minutes") onTimeParts();
  if (target.id === "depreciation-on") $("wear-fields").hidden = !target.checked;
  if (target.name === "method") {
    $("label-percent").textContent = $("method-margin").checked ? "Margin percent" : "Markup percent";
  }
  showingSample = false;
  jobEmpty = false;
  showJobButtons({ sample: false, empty: false });
  saveNow();
  recalc(target.id === "currency");
  trackInputChange(currentMode === "resin" ? "resin" : "filament");
}

function loadExample(id) {
  const example = WORKED.find((item) => item.id === id);
  if (!example) return;
  const { mode, method, depreciation, values } = example.input;
  applyData({
    sys: system,
    mode,
    method,
    cur: values.currency || $("currency").value,
    price: values["material-price"],
    pkg: values["package-amount"],
    pkgu: values["package-unit"],
    use: values["usage-amount"],
    useu: values["usage-unit"],
    waste: values["waste-amount"],
    time: values["time-text"],
    w: values.power,
    kwh: values.electricity,
    labor: values["labor-minutes"],
    rate: values["hourly-rate"],
    wear: depreciation ? "1" : "0",
    machine: values["machine-price"],
    hours: values["machine-hours"],
    other: values["other-costs"],
    fail: values["failure-rate"],
    pct: values["price-percent"],
    part: values["part-name"] || "",
  }, { sample: false });
  saveNow();
  $("results").scrollIntoView({ behavior: "smooth", block: "start" });
}

function quoteText() {
  const link = resultUrl(buildQuery(costQuery(system, currentMode, {
    method: $("method-margin").checked ? "margin" : "markup",
    pct: $("price-percent").value.trim(),
  })));
  return `${plainText(latest, document.querySelector("h1").textContent.trim())}\n${link}`;
}

function clearJob() {
  for (const id of ["usage-amount", "waste-amount"]) {
    clearStamp($(id));
    $(id).value = "";
  }
  $("time-text").value = "";
  $("time-hours").value = "";
  $("time-minutes").value = "";
  $("other-costs").value = "";
  $("part-name").value = "";
  showingSample = false;
  jobEmpty = true;
  showJobButtons({ sample: false, empty: true });
  recalc();
  saveNow();
}

function loadSample() {
  applyData({ ...COST_SAMPLE, sys: system, cur: $("currency").value || "USD" }, { sample: true });
  saveNow();
}

function resetDefaults() {
  clearStore();
  spoolPrice = "";
  bottlePrice = "";
  currencySticky = null;
  currencyLocked = false;
  applyData({ ...COST_SAMPLE, sys: "us" }, { sample: true });
  saveNow();
}

function makerPrefill() {
  const params = new URLSearchParams(location.search);
  const source = params.get("source");
  if (source !== "gridfinity" && source !== "stlrepair") return false;
  const weight = Number(params.get("weightG"));
  const volume = Number(params.get("volumeCm3"));
  const material = String(params.get("material") || "PLA").toUpperCase();
  const density = material === "PETG" ? 1.27 : material === "ABS" ? 1.04 : 1.24;
  let grams = Number.isFinite(weight) && weight > 0 ? weight : NaN;
  if (!Number.isFinite(grams) && Number.isFinite(volume) && volume > 0) grams = volume * density;
  if (!Number.isFinite(grams) || grams <= 0) return false;
  applyData({
    ...COST_SAMPLE,
    sys: "metric",
    mode: "filament",
    use: String(Math.round(grams * 100) / 100),
    useu: "g",
    part: `${material} from ${source}`,
  }, { sample: false });
  const note = document.createElement("p");
  note.className = "notice";
  note.id = "maker-prefill-note";
  const volumeText = Number.isFinite(volume) && volume > 0 ? ` Volume ${volume} cm³.` : "";
  note.textContent = `Filled from the ${source === "gridfinity" ? "Gridfinity Generator" : "STL Repair Tool"}: ${grams.toFixed(2)} g ${material}.${volumeText}`;
  $("result-body").prepend(note);
  return true;
}

function boot() {
  wireRecommend(document.querySelector("h1").textContent.trim());
  const saved = readStore();
  if (saved) {
    spoolPrice = saved.spoolPrice || "";
    bottlePrice = saved.bottlePrice || "";
  }
  if (makerPrefill()) {
    /* query values from a maker tool win over saved sample numbers */
  } else if (hasResultParams(location.search, "cost")) {
    const parsed = parseResultParams(location.search, "cost");
    applyData({ ...blankCost(), ...parsed, sys: parsed.sys || "us" }, { sample: false });
  } else if (saved && saved.cost && !saved.legacy) {
    const data = {
      ...saved.cost,
      sys: saved.sys === "metric" ? "metric" : "us",
      cur: saved.cur || "USD",
    };
    if (saved.power) data.w = saved.power;
    if (saved.electricity) data.kwh = saved.electricity;
    if (saved.hourlyRate) data.rate = saved.hourlyRate;
    if (saved.labor) data.labor = saved.labor;
    if (saved.fail) data.fail = saved.fail;
    if (data.mode === "resin") data.price = saved.bottlePrice || data.price || "";
    else data.price = saved.spoolPrice || data.price || "";
    applyData(data, { sample: Boolean(saved.cost.sample) && !saved.cost.empty });
    if (saved.cost.empty) {
      jobEmpty = true;
      showingSample = false;
      showJobButtons({ sample: false, empty: true });
    }
  } else {
    const data = { ...COST_SAMPLE, sys: saved && saved.sys === "metric" ? "metric" : "us" };
    let sample = true;
    if (saved) {
      if (saved.legacy) sample = false;
      if (saved.power) data.w = saved.power;
      if (saved.electricity) data.kwh = saved.electricity;
      if (saved.hourlyRate) data.rate = saved.hourlyRate;
      if (saved.spoolPrice) data.price = saved.spoolPrice;
      if (saved.labor) data.labor = saved.labor;
    }
    applyData(data, { sample });
  }
  paintExamples();
  const early = /** @type {any} */ (window).__earlyUnit;
  if ((early === "metric" || early === "us") && early !== system) setSystem(early);
  else saveNow();
}

$("calculator").addEventListener("input", onEdit);
$("calculator").addEventListener("change", onEdit);
$("units-us").addEventListener("click", () => setSystem("us"));
$("units-metric").addEventListener("click", () => setSystem("metric"));
$("clear-refill").addEventListener("click", () => {
  clearJob();
  track("clear_inputs");
  withBusy($("clear-refill"), "Clearing…", async () => {});
});
$("load-sample").addEventListener("click", () => loadSample());
$("reset-defaults").addEventListener("click", () => {
  resetDefaults();
  track("reset_defaults");
  withBusy($("reset-defaults"), "Resetting…", async () => {});
});

$("copy-result").addEventListener("click", () => {
  if (!latest) return;
  track("copy_quote_summary");
  const text = quoteText();
  withBusy($("copy-result"), "Copying…", async () => {
    try {
      await copyText(text);
    } catch {
      const note = document.createElement("p");
      note.className = "errors";
      note.textContent = "Copy did not work. Select the result and copy it yourself.";
      $("result-body").append(note);
      throw new Error("copy");
    }
  }, "Copied!").catch(() => {});
});

$("copy-link").addEventListener("click", () => {
  if (!latest) return;
  track("copy_result_link");
  const link = resultUrl(buildQuery(costQuery(system, currentMode, {
    method: $("method-margin").checked ? "margin" : "markup",
    pct: $("price-percent").value.trim(),
  })));
  withBusy($("copy-link"), "Copying…", async () => {
    try {
      await copyText(link);
    } catch {
      const note = document.createElement("p");
      note.className = "errors";
      note.textContent = "Copy did not work. Select the address and copy it yourself.";
      $("result-body").append(note);
      throw new Error("copy");
    }
  }, "Copied!").catch(() => {});
});

$("print-page").addEventListener("click", () => {
  if (!latest) return;
  withBusy($("print-page"), "Printing…", async () => {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.print();
  });
});

for (const button of document.querySelectorAll(".load-example")) {
  button.addEventListener("click", () => {
    const exampleId = /** @type {HTMLElement} */ (button).dataset.example;
    loadExample(exampleId);
    if (exampleId) track("load_example", { example_id: exampleId });
    withBusy(button, "Loading…", async () => {});
  });
}

$("price-bar").addEventListener("click", () => {
  $("results").scrollIntoView({ behavior: "smooth", block: "start" });
});

document.addEventListener("focusin", (event) => {
  const target = /** @type {HTMLElement | null} */ (event.target);
  if (target && target.matches("input, select, textarea")) document.body.classList.add("is-typing");
});
document.addEventListener("focusout", () => {
  document.body.classList.remove("is-typing");
});

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    $("price-bar").classList.toggle("is-covered", entries.some((entry) => entry.isIntersecting));
  }, { threshold: 0.2 });
  observer.observe($("results"));
}

boot();
