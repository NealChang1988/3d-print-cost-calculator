import { parseLooseNumber } from "./calc.js";
import { DENSITY_LIMITS } from "./copy.js";
import {
  DENSITY_ROWS,
  convertDensity,
  densityPlainText,
} from "./density.js";
import { fillSelect, onUnitChanged, putAmount, switchSystem } from "./fields.js";
import { buildQuery, hasResultParams, parseResultParams } from "./params.js";
import { DENSITY_SAMPLE } from "./sample.js";
import { clearStore, readStore, writeStore } from "./store.js";
import { UNIT_LABELS, UNIT_SETS, formatQty, fromGrams, toCm3, toGrams } from "./units.js";
import { copyText, resultUrl, setUnitPressed, showJobButtons, track, trackInputChange, wireRecommend, withBusy } from "./ui.js";

/** @param {string} id @returns {any} */
const $ = (id) => document.getElementById(id);

let syncing = false;
let restoring = false;
let direction = null;
let densitySide = "g";
let latest = null;
let latestDetail = null;
let latestView = null;
let system = "us";
let showingSample = false;
let jobEmpty = false;

const US_LIMITS = "Density is from 0.1 to 5 g/cm³. Volume is from 0.001 in³ to 30,512 in³. Weight is from 0.001 oz to 17,637 oz.";

function trimDisplay(n) {
  if (!Number.isFinite(n)) return "";
  const s = n.toFixed(6).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
}

function selectedRow() {
  const radio = /** @type {HTMLInputElement | null} */ (document.querySelector('input[name="density-row"]:checked'));
  if (!radio) return null;
  return DENSITY_ROWS.find((row) => row.id === radio.value) || null;
}

function markRows() {
  for (const row of document.querySelectorAll("#density-table tr[data-density-id]")) {
    const radio = /** @type {HTMLInputElement | null} */ (row.querySelector('input[name="density-row"]'));
    row.classList.toggle("is-selected", Boolean(radio && radio.checked));
  }
}

function readDensity() {
  if ($("source-custom").checked) {
    const raw = densitySide === "kg" ? $("density-kgm3").value : $("density-gcm3").value;
    if (String(raw).trim() === "") {
      return { error: "Enter my own density, a number from 0.1 to 5 g/cm³, or choose Use the selected row and pick a row." };
    }
    const parsed = parseLooseNumber(raw);
    if (!parsed.ok || parsed.value <= 0) {
      return { error: "Density must be greater than 0. Enter a number from 0.1 to 5 g/cm³." };
    }
    const value = densitySide === "kg" ? parsed.value / 1000 : parsed.value;
    if (value < 0.1 || value > 5) {
      return { error: "Density must be from 0.1 to 5 g/cm³ (100 to 5,000 kg/m³). Enter a number in that range." };
    }
    return { value, product: "", display: trimDisplay(value) };
  }
  const row = selectedRow();
  if (!row) {
    return { error: "Pick a row in the table below, or choose Enter my own density and type the number." };
  }
  return { value: row.density, product: row.product, display: row.densityDisplay };
}

function applySource() {
  $("custom-density").hidden = !$("source-custom").checked;
}

function paintUnits() {
  const vol = UNIT_SETS.densityVol[system];
  const wt = UNIT_SETS.densityWt[system];
  if (![...$("volume-unit").options].some((option) => vol.includes(option.value))) {
    fillSelect($("volume-unit"), vol, vol[0]);
  }
  if (![...$("weight-unit").options].some((option) => wt.includes(option.value))) {
    fillSelect($("weight-unit"), wt, wt[0]);
  }
  const limits = $("density-limits");
  if (limits) limits.textContent = system === "us" ? US_LIMITS : DENSITY_LIMITS;
}

function formatWeight(result) {
  const unit = $("weight-unit").value;
  if (unit === "g") return trimDisplay(result.weightG);
  if (unit === "kg") return trimDisplay(result.weightG / 1000);
  return formatQty(fromGrams(result.weightG, unit));
}

function formatVolume(result) {
  const unit = $("volume-unit").value;
  if (unit === "mm3") return trimDisplay(result.volumeMm3);
  if (unit === "cm3" || unit === "ml") return trimDisplay(result.volumeCm3);
  return formatQty(unit === "in3" ? result.volumeCm3 / 16.387064 : result.volumeCm3 / 29.5735295625);
}

function clearOpposite() {
  syncing = true;
  if (direction === "toWeight") $("weight").value = "";
  if (direction === "toVolume") $("volume").value = "";
  syncing = false;
}

function showMessage(message, alert) {
  const body = $("result-body");
  body.replaceChildren();
  const node = document.createElement("p");
  node.textContent = message;
  if (alert) {
    node.className = "errors";
    node.setAttribute("role", "alert");
  } else {
    node.className = "hint";
  }
  body.append(node);
  latest = null;
  latestDetail = null;
  latestView = null;
  if ($("copy-result").dataset.busy !== "1") $("copy-result").disabled = true;
  if ($("copy-link").dataset.busy !== "1") $("copy-link").disabled = true;
  if ($("print-page").dataset.busy !== "1") $("print-page").disabled = true;
}

function showResult(result, detail) {
  latest = result;
  latestDetail = detail;
  syncing = true;
  if (direction === "toWeight") {
    const shown = formatWeight(result);
    $("weight").value = shown;
    $("weight").dataset.base = String(result.weightG);
    $("weight").dataset.baseUnit = "g";
    $("weight").dataset.shown = shown;
  }
  if (direction === "toVolume") {
    const shown = formatVolume(result);
    $("volume").value = shown;
    $("volume").dataset.base = String(result.volumeCm3);
    $("volume").dataset.baseUnit = "cm3";
    $("volume").dataset.shown = shown;
  }
  syncing = false;
  const body = $("result-body");
  body.replaceChildren();
  const metricWeight = `${trimDisplay(result.weightG)} g`;
  const metricVolume = `${trimDisplay(result.volumeCm3)} cm³ (${Number(result.volumeMm3).toLocaleString("en-US")} mm³)`;
  const densityLine = `${detail.display} g/cm³ = ${Number(result.kgPerM3).toLocaleString("en-US")} kg/m³`;
  const volLabel = UNIT_LABELS[$("volume-unit").value] || $("volume-unit").value;
  const wtLabel = UNIT_LABELS[$("weight-unit").value] || $("weight-unit").value;
  const volShown = $("volume").value.trim();
  const wtShown = $("weight").value.trim();
  const product = detail.product ? detail.product : "Entered density";
  const perVolume = toCm3(1, $("volume-unit").value);
  const perWeight = toGrams(1, $("weight-unit").value);
  const rate = perVolume > 0 && perWeight > 0
    ? `${trimDisplay(result.density * perVolume / perWeight)} ${wtLabel}/${volLabel}`
    : `${trimDisplay(result.density)} g/cm³`;
  latestView = system === "us" ? {
    us: true,
    lead: `${volShown} ${volLabel} of ${product} = ${wtShown} ${wtLabel}`,
    formula: direction === "toVolume"
      ? `${wtShown} ${wtLabel} ÷ ${rate} = ${volShown} ${volLabel} (${result.formula})`
      : `${volShown} ${volLabel} × ${rate} = ${wtShown} ${wtLabel} (${result.formula})`,
    weight: `${wtShown} ${wtLabel} (${metricWeight})`,
    volume: `${volShown} ${volLabel} (${trimDisplay(result.volumeCm3)} cm³, ${Number(result.volumeMm3).toLocaleString("en-US")} mm³)`,
    density: densityLine,
  } : null;
  const title = document.createElement("p");
  title.className = "part";
  title.textContent = latestView ? latestView.lead : product;
  const formula = document.createElement("p");
  formula.className = "formula";
  formula.textContent = latestView ? latestView.formula : result.formula;
  const weight = document.createElement("p");
  weight.className = "line price";
  const weightStrong = document.createElement("strong");
  weightStrong.id = "density-weight";
  weightStrong.textContent = latestView ? latestView.weight : metricWeight;
  weight.append(weightStrong);
  const volume = document.createElement("p");
  volume.id = "density-volume";
  volume.textContent = latestView ? latestView.volume : metricVolume;
  const density = document.createElement("p");
  density.id = "density-kg";
  density.textContent = densityLine;
  body.append(title, weight, formula, volume, density);
  if ($("copy-result").dataset.busy !== "1") $("copy-result").disabled = false;
  if ($("copy-link").dataset.busy !== "1") $("copy-link").disabled = false;
  if ($("print-page").dataset.busy !== "1") $("print-page").disabled = false;
  for (const id of ["density-gcm3", "density-kgm3", "volume", "weight"]) {
    $(id).closest(".field").classList.remove("is-error");
  }
}

function markError(reason) {
  $("density-gcm3").closest(".field").classList.toggle("is-error", reason === "density" && $("source-custom").checked);
  $("density-kgm3").closest(".field").classList.toggle("is-error", reason === "density" && $("source-custom").checked);
  $("volume").closest(".field").classList.toggle("is-error", reason === "volume");
  $("weight").closest(".field").classList.toggle("is-error", reason === "weight");
}

function reasonMessage(reason) {
  if (reason === "density") return "Enter a density from 0.1 to 5 g/cm³. Zero, a blank, and a negative number are not used.";
  if (reason === "volume") {
    return system === "us"
      ? "Enter Volume from 0.001 in³ to 30,512 in³. Zero is not a finished answer."
      : "Enter Volume from 0.01 to 500,000 cm³, or the same amount in mm³. Zero is not a finished answer.";
  }
  if (reason === "weight") {
    return system === "us"
      ? "Enter Weight from 0.001 oz to 17,637 oz. Zero is not a finished answer."
      : "Enter Weight from 0.01 g to 500,000 g. Zero is not a finished answer.";
  }
  return "Enter Volume to see Weight, or enter Weight to see Volume.";
}

function amountFor(id, unitId, kind) {
  const input = $(id);
  if (input.dataset.base && input.value === input.dataset.shown && input.dataset.baseUnit) {
    return { value: input.dataset.base, unit: input.dataset.baseUnit };
  }
  return { value: input.value, unit: $(unitId).value };
}

function recalc() {
  applySource();
  markRows();
  paintUnits();
  const density = readDensity();
  if (!direction) {
    markError("");
    showMessage(density.error || "Enter Volume to see Weight, or enter Weight to see Volume.", Boolean(density.error && $("source-custom").checked && $("density-gcm3").value.trim()));
    return;
  }
  const sourceValue = direction === "toWeight" ? $("volume").value : $("weight").value;
  if (String(sourceValue).trim() === "") {
    clearOpposite();
    markError("");
    showMessage(density.error || "Enter Volume to see Weight, or enter Weight to see Volume.", false);
    return;
  }
  if (density.error) {
    clearOpposite();
    const typed = $("source-custom").checked && ($("density-gcm3").value.trim() || $("density-kgm3").value.trim());
    markError(typed ? "density" : "");
    showMessage(density.error, Boolean(typed));
    return;
  }
  const volume = amountFor("volume", "volume-unit", "cm3");
  const weight = amountFor("weight", "weight-unit", "weight");
  const result = convertDensity({
    density: density.value,
    volume: volume.value,
    volumeUnit: volume.unit,
    weight: weight.value,
    weightUnit: weight.unit,
    direction,
  });
  if (!result.ok) {
    clearOpposite();
    markError(result.reason);
    showMessage(reasonMessage(result.reason), true);
    return;
  }
  showResult(result, density);
}

function onDensityG() {
  if (syncing) return;
  densitySide = "g";
  const parsed = parseLooseNumber($("density-gcm3").value);
  syncing = true;
  $("density-kgm3").value = parsed.ok ? trimDisplay(parsed.value * 1000) : "";
  syncing = false;
}

function onDensityKg() {
  if (syncing) return;
  densitySide = "kg";
  const parsed = parseLooseNumber($("density-kgm3").value);
  syncing = true;
  $("density-gcm3").value = parsed.ok ? trimDisplay(parsed.value / 1000) : "";
  syncing = false;
}

function queryNow() {
  const row = selectedRow();
  return buildQuery({
    sys: system,
    row: row ? row.id : "",
    custom: $("source-custom").checked ? "1" : "0",
    dens: $("density-gcm3").value.trim(),
    vol: $("volume").value,
    volu: $("volume-unit").value,
    volb: $("volume").dataset.base || "",
    wt: $("weight").value,
    wtu: $("weight-unit").value,
    wtb: $("weight").dataset.base || "",
    dir: direction || "",
  });
}

function saveNow() {
  if (restoring) return;
  const prev = readStore() || {};
  const row = selectedRow();
  writeStore({
    ...prev,
    sys: system,
    density: {
      row: row ? row.id : "",
      custom: $("source-custom").checked ? "1" : "0",
      dens: $("density-gcm3").value.trim(),
      vol: $("volume").value,
      volu: $("volume-unit").value,
      volb: $("volume").dataset.base || "",
      wt: $("weight").value,
      wtu: $("weight-unit").value,
      wtb: $("weight").dataset.base || "",
      dir: direction || "",
      sample: showingSample,
      empty: jobEmpty,
    },
  });
}

function applyData(data, { sample = false } = {}) {
  restoring = true;
  system = data.sys === "metric" ? "metric" : "us";
  setUnitPressed(system);
  paintUnits();
  const custom = data.custom === "1";
  $("source-row").checked = !custom;
  $("source-custom").checked = custom;
  applySource();
  if (data.row) {
    for (const node of document.querySelectorAll('input[name="density-row"]')) {
      const radio = /** @type {HTMLInputElement} */ (node);
      radio.checked = radio.value === data.row;
    }
  }
  if (custom && data.dens) {
    $("density-gcm3").value = data.dens;
    onDensityG();
  }
  direction = data.dir === "toVolume" || data.dir === "toWeight" ? data.dir : null;
  putAmount($("volume"), $("volume-unit"), {
    amount: data.vol || "",
    unit: data.volu,
    base: data.volb,
    kind: "cm3",
    units: UNIT_SETS.densityVol[system],
  });
  putAmount($("weight"), $("weight-unit"), {
    amount: data.wt || "",
    unit: data.wtu,
    base: data.wtb,
    kind: "weight",
    units: UNIT_SETS.densityWt[system],
  });
  if (!data.vol && !data.volb) {
    $("volume").value = "";
  }
  showingSample = sample;
  jobEmpty = false;
  showJobButtons({ sample, empty: false });
  restoring = false;
  recalc();
}

function onEdit(event) {
  if (syncing || restoring) return;
  const target = event.target;
  if (target.id === "density-gcm3") onDensityG();
  if (target.id === "density-kgm3") onDensityKg();
  if (target.id === "volume-unit" || target.id === "weight-unit") {
    const prev = target.dataset.prev || target.value;
    const input = target.id === "volume-unit" ? $("volume") : $("weight");
    onUnitChanged(input, prev, target.value, target.id === "volume-unit" ? "cm3" : "weight");
    target.dataset.prev = target.value;
  } else if (target.id === "volume") {
    direction = "toWeight";
    delete target.dataset.base;
    delete target.dataset.shown;
  } else if (target.id === "weight") {
    direction = "toVolume";
    delete target.dataset.base;
    delete target.dataset.shown;
  }
  if (target.name === "density-source") applySource();
  if (target.name === "density-row") {
    $("source-row").checked = true;
    applySource();
  }
  showingSample = false;
  jobEmpty = false;
  showJobButtons({ sample: false, empty: false });
  recalc();
  saveNow();
  if (target.name === "density-source") {
    trackDensitySelection($("source-custom").checked ? "custom" : "preset");
  } else if (target.name !== "density-row") {
    trackInputChange();
  }
}

let densityEventLocked = false;
function trackDensitySelection(selectionType) {
  if (densityEventLocked) return;
  densityEventLocked = true;
  track("select_material_density", { selection_type: selectionType });
  setTimeout(() => {
    densityEventLocked = false;
  }, 0);
}

function setSystem(next) {
  if (next === system) return;
  system = next;
  setUnitPressed(system);
  switchSystem($("volume"), $("volume-unit"), "densityVol", system, "cm3");
  switchSystem($("weight"), $("weight-unit"), "densityWt", system, "weight");
  paintUnits();
  recalc();
  saveNow();
  track("unit_system_toggle", { unit_system: system === "metric" ? "metric" : "us" });
}

function clearJob() {
  direction = null;
  for (const id of ["volume", "weight"]) {
    delete $(id).dataset.base;
    delete $(id).dataset.shown;
    $(id).value = "";
  }
  showingSample = false;
  jobEmpty = true;
  showJobButtons({ sample: false, empty: true });
  recalc();
  saveNow();
}

function loadSample() {
  applyData({ ...DENSITY_SAMPLE, sys: system }, { sample: true });
  saveNow();
}

function resetDefaults() {
  clearStore();
  applyData({ ...DENSITY_SAMPLE, sys: "us" }, { sample: true });
  saveNow();
}

function boot() {
  wireRecommend(document.querySelector("h1").textContent.trim());
  const saved = readStore();
  if (hasResultParams(location.search, "density")) {
    const parsed = parseResultParams(location.search, "density");
    applyData({ ...DENSITY_SAMPLE, vol: "", wt: "", dir: "", ...parsed, sys: parsed.sys || "us" }, { sample: false });
  } else if (saved && saved.density && !saved.legacy) {
    applyData({
      ...saved.density,
      sys: saved.sys === "metric" ? "metric" : "us",
    }, { sample: Boolean(saved.density.sample) && !saved.density.empty });
    if (saved.density.empty) {
      jobEmpty = true;
      showingSample = false;
      showJobButtons({ sample: false, empty: true });
      direction = null;
      recalc();
    }
  } else {
    applyData({ ...DENSITY_SAMPLE, sys: saved && saved.sys === "metric" ? "metric" : "us" }, { sample: true });
  }
  const early = /** @type {any} */ (window).__earlyUnit;
  if ((early === "metric" || early === "us") && early !== system) setSystem(early);
  else saveNow();
}

$("calculator").addEventListener("input", onEdit);
$("calculator").addEventListener("change", onEdit);
$("density-table").addEventListener("click", (event) => {
  if (event.target.closest("a")) return;
  const row = event.target.closest("tr[data-density-id]");
  if (!row) return;
  const radio = row.querySelector('input[name="density-row"]');
  if (!radio) return;
  radio.checked = true;
  $("source-row").checked = true;
  applySource();
  showingSample = false;
  recalc();
  saveNow();
  trackDensitySelection("preset");
});
$("density-table").addEventListener("change", (event) => {
  if (event.target.name !== "density-row") return;
  $("source-row").checked = true;
  applySource();
  recalc();
  saveNow();
  trackDensitySelection("preset");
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
  const text = `${densityPlainText(latest, latestDetail, latestView)}\n${resultUrl(queryNow())}`;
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
      await copyText(resultUrl(queryNow()));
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

document.addEventListener("focusin", (event) => {
  const target = /** @type {HTMLElement | null} */ (event.target);
  if (target && target.matches("input, select, textarea")) document.body.classList.add("is-typing");
});
document.addEventListener("focusout", () => {
  document.body.classList.remove("is-typing");
});

boot();
