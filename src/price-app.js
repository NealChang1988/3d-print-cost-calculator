import { formatMoney, parseTime, quantityNote, retainCurrencyNote } from "./calc.js";
import { EMPTY_RESULT } from "./copy.js";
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
import { buildQuery, hasResultParams, parseResultParams } from "./params.js";
import { pricePlainText, sellingPrices } from "./price-calc.js";
import { PRICE_SAMPLE } from "./sample.js";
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
let quietScroll = false;
let currencySticky = null;
let currencyLocked = false;
let knownCostTouched = false;
let spoolPrice = "";
let bottlePrice = "";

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
      packageAmount: readAmounts().pack.amount,
      packageUnit: readAmounts().pack.unit,
      usageAmount: readAmounts().use.amount,
      usageUnit: readAmounts().use.unit,
      wasteAmount: readAmounts().waste.amount,
      wasteUnit: readAmounts().waste.unit,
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
      shown: shownAmounts(),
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
  if ($("copy-link").dataset.busy !== "1") $("copy-link").disabled = !result.ok;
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

function recalc(fromSelector, scroll) {
  applySource();
  syncCurrency(fromSelector);
  refreshQtyNotes();
  const result = sellingPrices(readSelling());
  render(result);
  updateBar(result);
  if (result.ok && !quietScroll && scroll) placeFormulaAboveBar();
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

function priceExtra() {
  return {
    src: $("source-calculate").checked ? "calc" : "known",
    cost: $("known-cost").value.trim(),
    mu: $("markup-percent").value.trim(),
    mg: $("margin-percent").value.trim(),
    qty: $("part-count").value.trim(),
    fee: $("fee-percent").value.trim(),
  };
}

function saveNow() {
  if (restoring) return;
  rememberPrices();
  const prev = readStore() || {};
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
    price: { ...costQuery(system, currentMode, priceExtra()), sample: showingSample, empty: jobEmpty },
  });
}

function blankPrice() {
  return {
    src: "calc",
    mode: "filament",
    cur: "USD",
    cost: "",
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
    mu: "50",
    mg: "40",
    qty: "1",
    fee: "",
    part: "",
  };
}

function applyData(data, { sample = false } = {}) {
  restoring = true;
  system = data.sys === "metric" ? "metric" : "us";
  setUnitPressed(system);
  const calc = data.src !== "known";
  $("source-known").checked = !calc;
  $("source-calculate").checked = calc;
  applySource();
  const mode = data.mode === "resin" ? "resin" : "filament";
  $("mode-filament").checked = mode !== "resin";
  $("mode-resin").checked = mode === "resin";
  currentMode = mode;
  paintMode(mode, system);
  if (data.cur && [...$("currency").options].some((option) => option.value === data.cur)) {
    $("currency").value = data.cur;
  }
  $("known-cost").value = data.cost || "";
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
  $("markup-percent").value = data.mu || "50";
  $("margin-percent").value = data.mg || "40";
  $("part-count").value = data.qty || "1";
  $("fee-percent").value = data.fee || "";
  $("part-name").value = data.part || "";
  knownCostTouched = false;
  rememberPrices();
  showingSample = sample;
  jobEmpty = false;
  showJobButtons({ sample, empty: false });
  restoring = false;
  recalc();
}

let resinCustom = false;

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

function fillKnownFromCalculation() {
  if ($("known-cost").value.trim()) return;
  $("source-calculate").checked = true;
  const selling = readSelling();
  $("source-known").checked = true;
  const result = sellingPrices(selling);
  const cents = result.ok ? /** @type {any} */ (result).costCents : 0;
  if (cents) $("known-cost").value = (cents / 100).toFixed(2);
}

function priceMode() {
  return $("source-calculate").checked ? "calculate_cost" : "known_cost";
}

function setSystem(next) {
  if (next === system) return;
  system = next;
  setUnitPressed(system);
  switchCostUnits(system, currentMode);
  paintMode(currentMode, system);
  recalc();
  saveNow();
  track("unit_system_toggle", { unit_system: system === "metric" ? "metric" : "us" });
}

function onEdit(event) {
  if (restoring) return;
  const target = event.target;
  if (target.id === "known-cost") knownCostTouched = true;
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
  if (target.id === "source-known") fillKnownFromCalculation();
  if (target.name === "source") applySource();
  if (target.id === "time-text") onTimeText();
  if (target.id === "time-hours" || target.id === "time-minutes") onTimeParts();
  if (target.id === "depreciation-on") $("wear-fields").hidden = !target.checked;
  showingSample = false;
  jobEmpty = false;
  showJobButtons({ sample: false, empty: false });
  saveNow();
  recalc(target.id === "currency", event.type === "input");
  trackInputChange(priceMode());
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

function resultLink() {
  return resultUrl(buildQuery(costQuery(system, currentMode, priceExtra())));
}

function clearJob() {
  knownCostTouched = false;
  $("known-cost").value = "";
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
  applyData({ ...PRICE_SAMPLE, sys: system, cur: $("currency").value || "USD" }, { sample: true });
  saveNow();
}

function resetDefaults() {
  clearStore();
  spoolPrice = "";
  bottlePrice = "";
  currencySticky = null;
  currencyLocked = false;
  applyData({ ...PRICE_SAMPLE, sys: "us" }, { sample: true });
  saveNow();
}

function boot() {
  quietScroll = true;
  wireRecommend(document.querySelector("h1").textContent.trim());
  const saved = readStore();
  if (saved) {
    spoolPrice = saved.spoolPrice || "";
    bottlePrice = saved.bottlePrice || "";
  }
  if (hasResultParams(location.search, "price")) {
    applyData({ ...blankPrice(), ...parseResultParams(location.search, "price"), sys: parseResultParams(location.search, "price").sys || "us" }, { sample: false });
  } else if (saved && saved.price && !saved.legacy) {
    const data = {
      ...saved.price,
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
    applyData(data, { sample: Boolean(saved.price.sample) && !saved.price.empty });
    if (saved.price.empty) {
      jobEmpty = true;
      showingSample = false;
      showJobButtons({ sample: false, empty: true });
    }
  } else {
    const data = { ...PRICE_SAMPLE, sys: saved && saved.sys === "metric" ? "metric" : "us", cur: (saved && saved.cur) || "USD" };
    if (saved) {
      if (saved.power) data.w = saved.power;
      if (saved.electricity) data.kwh = saved.electricity;
      if (saved.hourlyRate) data.rate = saved.hourlyRate;
      if (saved.spoolPrice) data.price = saved.spoolPrice;
      if (saved.labor) data.labor = saved.labor;
    }
    applyData(data, { sample: true });
  }
  const early = /** @type {any} */ (window).__earlyUnit;
  if ((early === "metric" || early === "us") && early !== system) setSystem(early);
  else saveNow();
  quietScroll = false;
}

$("calculator").addEventListener("input", onEdit);
$("calculator").addEventListener("change", onEdit);
$("known-cost").addEventListener("blur", () => {
  knownCostTouched = true;
  recalc(false);
});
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
  const text = `${pricePlainText(latest, document.querySelector("h1").textContent.trim())}\n${resultLink()}`;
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
  withBusy($("copy-link"), "Copying…", async () => {
    try {
      await copyText(resultLink());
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

$("price-bar").addEventListener("click", () => {
  const formula = $("margin-formula");
  if (formula) formula.scrollIntoView({ block: "end" });
  else $("results").scrollIntoView({ block: "end" });
  placeFormulaAboveBar();
});

document.addEventListener("focusin", (event) => {
  const target = /** @type {HTMLElement | null} */ (event.target);
  if (target && target.matches("input, select, textarea")) document.body.classList.add("is-typing");
});
document.addEventListener("focusout", (event) => {
  document.body.classList.remove("is-typing");
  const target = /** @type {HTMLElement | null} */ (event.target);
  if (target && target.id === "known-cost") {
    knownCostTouched = true;
    if (!restoring) recalc(false);
  }
});

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    $("price-bar").classList.toggle("is-covered", entries.some((entry) => entry.isIntersecting));
  }, { threshold: 0.2 });
  observer.observe($("results"));
}

boot();
