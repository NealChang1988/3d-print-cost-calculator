import { materialLabels, howMaterial, slicerHint } from "./copy.js";
import { clearStamp, ensureStamp, fillSelect, onUnitChanged, putAmount, readStamped, stamp, switchSystem } from "./fields.js";
import { GRAMS_PER_LB, GRAMS_PER_OZ, ML_PER_FL_OZ, ML_PER_GAL, UNIT_LABELS, UNIT_SETS, baseUnit, formatQty, fromBase, toBase } from "./units.js";

/** @param {string} id @returns {any} */
const $ = (id) => document.getElementById(id);

export function modeOf() {
  return $("mode-resin") && $("mode-resin").checked ? "resin" : "filament";
}

export function kindOf(mode) {
  return mode === "resin" ? "liquid" : "weight";
}

export function setsOf(mode) {
  return mode === "resin"
    ? { pack: "resinPack", use: "resinUse" }
    : { pack: "filamentPack", use: "filamentUse" };
}

export function unitHint(mode, system) {
  if (mode === "resin") {
    return system === "us"
      ? "Bottle volume and print volume use fl oz or gal."
      : "Bottle volume and print volume use ml or L.";
  }
  return system === "us"
    ? "Spool weight uses lb or oz. Print weight and extra waste use oz or lb."
    : "Spool weight uses kg or g. Print weight and extra waste use g or kg.";
}

export function paintMode(mode, system) {
  const labels = materialLabels(mode);
  if ($("label-price")) $("label-price").textContent = labels.price;
  if ($("label-pack")) $("label-pack").textContent = labels.pack;
  if ($("label-usage")) $("label-usage").textContent = labels.usage;
  const how = $("how-material");
  if (how) how.textContent = howMaterial(mode);
  const slicer = $("hint-slicer");
  if (slicer) slicer.textContent = slicerHint(mode);
  const hint = $("unit-hint");
  if (hint) hint.textContent = unitHint(mode, system);
  $("package-unit").setAttribute("aria-label", `${labels.pack} unit`);
  $("usage-unit").setAttribute("aria-label", `${labels.usage} unit`);
  const sets = setsOf(mode);
  if (![...$("package-unit").options].some((option) => UNIT_SETS[sets.pack][system].includes(option.value))) {
    fillSelect($("package-unit"), UNIT_SETS[sets.pack][system], UNIT_SETS[sets.pack][system][0]);
  }
  if (![...$("usage-unit").options].some((option) => UNIT_SETS[sets.use][system].includes(option.value))) {
    fillSelect($("usage-unit"), UNIT_SETS[sets.use][system], UNIT_SETS[sets.use][system][0]);
  }
}

export function putCostAmounts(data, system, mode) {
  const sets = setsOf(mode);
  const kind = kindOf(mode);
  putAmount($("package-amount"), $("package-unit"), {
    amount: data.pkg ?? "",
    unit: data.pkgu,
    base: data.pkgb,
    kind,
    units: UNIT_SETS[sets.pack][system],
  });
  putAmount($("usage-amount"), $("usage-unit"), {
    amount: data.use ?? "",
    unit: data.useu,
    base: data.useb,
    kind,
    units: UNIT_SETS[sets.use][system],
  });
  const waste = $("waste-amount");
  const wasteText = data.waste == null ? "" : String(data.waste);
  let exact = data.wasteb != null && data.wasteb !== "" && Number.isFinite(Number(data.wasteb))
    ? Number(data.wasteb)
    : null;
  if (exact == null && wasteText !== "") {
    const n = Number(String(wasteText).replace(/,/g, ""));
    if (Number.isFinite(n)) exact = toBase(n, data.useu || $("usage-unit").value, kind);
  }
  if (exact == null) {
    waste.value = "";
    clearStamp(waste);
    return;
  }
  const unit = $("usage-unit").value;
  const shown = data.useu === unit && wasteText !== "" ? wasteText : formatQty(fromBase(exact, unit, kind));
  stamp(waste, exact, baseUnit(kind), shown);
}

export function switchCostUnits(system, mode) {
  const sets = setsOf(mode);
  const kind = kindOf(mode);
  const prevUse = $("usage-unit").value;
  switchSystem($("package-amount"), $("package-unit"), sets.pack, system, kind);
  switchSystem($("usage-amount"), $("usage-unit"), sets.use, system, kind);
  ensureStamp($("waste-amount"), prevUse, kind);
  onUnitChanged($("waste-amount"), prevUse, $("usage-unit").value, kind);
  const hint = $("unit-hint");
  if (hint) hint.textContent = unitHint(mode, system);
}

const US_PER = {
  oz: ["oz", GRAMS_PER_OZ],
  lb: ["lb", GRAMS_PER_LB],
  floz: ["fl oz", ML_PER_FL_OZ],
  gal: ["gal", ML_PER_GAL],
};

/** Visible US amounts for the result wording. Money still uses the exact base quantity. */
export function shownAmounts() {
  const useUnit = $("usage-unit").value;
  const packUnit = $("package-unit").value;
  if (!US_PER[useUnit] && !US_PER[packUnit]) return null;
  const useLabel = UNIT_LABELS[useUnit] || useUnit;
  const packLabel = UNIT_LABELS[packUnit] || packUnit;
  const usage = $("usage-amount").value.trim();
  const pack = $("package-amount").value.trim();
  const waste = $("waste-amount").value.trim();
  const usageText = usage ? `${usage} ${useLabel}` : "";
  const wasteText = waste ? `${waste} ${useLabel}` : "";
  const per = US_PER[useUnit];
  return {
    usage: usageText,
    pack: pack ? `${pack} ${packLabel}` : "",
    waste: wasteText,
    used: usage && waste ? `${usageText} + ${wasteText}` : usageText,
    per: per ? per[0] : useLabel,
    perFactor: per ? per[1] : 1,
  };
}

export function readAmounts() {
  return {
    pack: readStamped($("package-amount"), $("package-unit").value),
    use: readStamped($("usage-amount"), $("usage-unit").value),
    waste: readStamped($("waste-amount"), $("usage-unit").value),
  };
}

export function costQuery(system, mode, extra = {}) {
  const pack = $("package-amount");
  const use = $("usage-amount");
  const waste = $("waste-amount");
  return {
    sys: system,
    mode,
    cur: $("currency") ? $("currency").value : "USD",
    price: $("material-price").value.trim(),
    pkg: pack.value,
    pkgu: $("package-unit").value,
    pkgb: pack.dataset.base || "",
    use: use.value,
    useu: $("usage-unit").value,
    useb: use.dataset.base || "",
    waste: waste.value,
    wasteb: waste.dataset.base || "",
    time: $("time-text").value.trim(),
    w: $("power").value.trim(),
    kwh: $("electricity").value.trim(),
    labor: $("labor-minutes").value.trim(),
    rate: $("hourly-rate").value.trim(),
    wear: $("depreciation-on").checked ? "1" : "0",
    machine: $("machine-price").value.trim(),
    hours: $("machine-hours").value.trim(),
    other: $("other-costs").value.trim(),
    fail: $("failure-rate").value.trim(),
    part: $("part-name").value.trim(),
    ...extra,
  };
}

export function sharedFromForm(mode) {
  const price = $("material-price").value.trim();
  return {
    power: $("power").value.trim(),
    electricity: $("electricity").value.trim(),
    hourlyRate: $("hourly-rate").value.trim(),
    spoolPrice: mode === "filament" ? price : undefined,
    bottlePrice: mode === "resin" ? price : undefined,
    labor: $("labor-minutes").value.trim(),
    fail: $("failure-rate").value.trim(),
    cur: $("currency") ? $("currency").value : "USD",
  };
}
