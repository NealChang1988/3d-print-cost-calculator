import { parseQuantity } from "./calc.js";
import {
  UNIT_LABELS,
  UNIT_SETS,
  baseUnit,
  formatQty,
  fromBase,
  pairedUnit,
  toBase,
  toCm3,
} from "./units.js";

export function fillSelect(select, units, selected) {
  const want = selected || select.value;
  select.replaceChildren();
  for (const unit of units) {
    const option = document.createElement("option");
    option.value = unit;
    option.textContent = UNIT_LABELS[unit] || unit;
    select.append(option);
  }
  select.value = units.includes(want) ? want : units[0];
  select.dataset.prev = select.value;
}

export function clearStamp(input) {
  delete input.dataset.base;
  delete input.dataset.baseUnit;
  delete input.dataset.shown;
}

export function stamp(input, base, unitName, shown) {
  input.dataset.base = String(base);
  input.dataset.baseUnit = unitName;
  input.dataset.shown = shown;
  input.value = shown;
}

export function readStamped(input, fallbackUnit) {
  if (input.dataset.base && input.value === input.dataset.shown && input.dataset.baseUnit) {
    return { amount: input.dataset.base, unit: input.dataset.baseUnit };
  }
  return { amount: input.value, unit: fallbackUnit };
}

function currentBase(input, unit, kind) {
  if (input.dataset.base && input.value === input.dataset.shown) {
    const n = Number(input.dataset.base);
    return Number.isFinite(n) ? n : null;
  }
  const text = String(input.value || "").trim();
  if (!text) return null;
  if (kind === "cm3") {
    const plain = Number(text.replace(/,/g, ""));
    if (!Number.isFinite(plain)) return null;
    return toCm3(plain, unit);
  }
  const parsed = parseQuantity(text, kind === "weight" ? "weight" : "volume");
  if (!parsed.ok || !Number.isFinite(parsed.value)) return null;
  return toBase(parsed.value, parsed.unit || unit, kind);
}

export function putAmount(input, select, { amount, unit, base, kind, units }) {
  fillSelect(select, units, units.includes(unit) ? unit : units[0]);
  let exact = base != null && base !== "" && Number.isFinite(Number(base)) ? Number(base) : null;
  if (exact == null && amount != null && String(amount).trim() !== "") {
    exact = currentBase({ value: amount, dataset: {} }, unit || select.value, kind);
  }
  if (exact == null || !Number.isFinite(exact)) {
    input.value = amount == null ? "" : "";
    clearStamp(input);
    return;
  }
  const same = unit === select.value && amount != null && String(amount) !== "";
  const shown = same ? String(amount) : formatQty(fromBase(exact, select.value, kind));
  stamp(input, exact, baseUnit(kind), shown);
}

export function switchSystem(input, select, setKey, system, kind) {
  const prev = select.value;
  const exact = String(input.value || "").trim() || input.dataset.base ? currentBase(input, prev, kind) : null;
  const units = UNIT_SETS[setKey][system];
  const mapped = pairedUnit(prev);
  fillSelect(select, units, units.includes(mapped) ? mapped : units[0]);
  if (exact == null) {
    clearStamp(input);
    return;
  }
  stamp(input, exact, baseUnit(kind), formatQty(fromBase(exact, select.value, kind)));
}

/** Remember a typed amount in `unit` so a later unit change keeps the same physical quantity. */
export function ensureStamp(input, unit, kind) {
  if (input.dataset.base && input.value === input.dataset.shown) return;
  const text = String(input.value || "").trim();
  if (!text) return;
  const measure = kind === "weight" ? "weight" : "volume";
  const parsed = parseQuantity(text, measure);
  if (!parsed.ok || !Number.isFinite(parsed.value)) return;
  const exact = toBase(parsed.value, parsed.unit || unit, kind);
  if (exact == null || !Number.isFinite(exact)) return;
  stamp(input, exact, baseUnit(kind), text);
}

export function onUnitChanged(input, previous, next, kind) {
  if (!(input.dataset.base && input.value === input.dataset.shown)) return;
  const exact = Number(input.dataset.base);
  if (!Number.isFinite(exact)) return;
  stamp(input, exact, baseUnit(kind), formatQty(fromBase(exact, next, kind)));
}
