/** Unit conversion. Cost math stays in grams and milliliters. */

export const GRAMS_PER_OZ = 28.349523125;
export const GRAMS_PER_LB = 453.59237;
export const ML_PER_FL_OZ = 29.5735295625;
export const ML_PER_GAL = 29.5735295625 * 128;
export const CM3_PER_IN3 = 16.387064;

export const UNIT_LABELS = {
  g: "g",
  kg: "kg",
  oz: "oz",
  lb: "lb",
  ml: "ml",
  L: "L",
  floz: "fl oz",
  gal: "gal",
  cm3: "cm³",
  mm3: "mm³",
  in3: "in³",
};

export const UNIT_SETS = {
  filamentPack: { us: ["lb", "oz"], metric: ["kg", "g"] },
  filamentUse: { us: ["oz", "lb"], metric: ["g", "kg"] },
  resinPack: { us: ["floz", "gal"], metric: ["ml", "L"] },
  resinUse: { us: ["floz", "gal"], metric: ["ml", "L"] },
  densityVol: { us: ["in3", "floz"], metric: ["cm3", "ml", "mm3"] },
  densityWt: { us: ["oz", "lb"], metric: ["g", "kg"] },
};

const PAIR = {
  g: "oz",
  oz: "g",
  kg: "lb",
  lb: "kg",
  ml: "floz",
  floz: "ml",
  L: "gal",
  gal: "L",
  cm3: "in3",
  in3: "cm3",
  mm3: "in3",
};

export function pairedUnit(unit) {
  return PAIR[unit] || "";
}

export function formatQty(n) {
  if (!Number.isFinite(n)) return "";
  const rounded = Math.round((n + Number.EPSILON) * 1000) / 1000;
  let text = rounded.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  if (text === "-0" || text === "") text = "0";
  return text;
}

/** Converted weights in g or kg use everyday digits. Everything else keeps at most 3 decimals. */
export function formatDisplayQty(n, unit) {
  if (!Number.isFinite(n)) return "";
  const grams = unit === "g" || unit === "kg";
  if (!grams) return formatQty(n);
  const abs = Math.abs(n);
  const places = abs >= 1000 ? 0 : abs >= 10 ? 1 : 3;
  const factor = 10 ** places;
  const rounded = Math.round((n + Number.EPSILON) * factor) / factor;
  const text = rounded.toFixed(places);
  return text === "-0" ? "0" : text;
}

export function toGrams(amount, unit) {
  if (unit === "kg") return amount * 1000;
  if (unit === "lb") return amount * GRAMS_PER_LB;
  if (unit === "oz") return amount * GRAMS_PER_OZ;
  if (unit === "g") return amount;
  return null;
}

export function fromGrams(grams, unit) {
  if (unit === "kg") return grams / 1000;
  if (unit === "lb") return grams / GRAMS_PER_LB;
  if (unit === "oz") return grams / GRAMS_PER_OZ;
  if (unit === "g") return grams;
  return null;
}

export function toMl(amount, unit) {
  if (unit === "L") return amount * 1000;
  if (unit === "floz") return amount * ML_PER_FL_OZ;
  if (unit === "gal") return amount * ML_PER_GAL;
  if (unit === "ml") return amount;
  return null;
}

export function fromMl(ml, unit) {
  if (unit === "L") return ml / 1000;
  if (unit === "floz") return ml / ML_PER_FL_OZ;
  if (unit === "gal") return ml / ML_PER_GAL;
  if (unit === "ml") return ml;
  return null;
}

export function toCm3(amount, unit) {
  if (unit === "mm3") return amount / 1000;
  if (unit === "in3") return amount * CM3_PER_IN3;
  if (unit === "floz") return amount * ML_PER_FL_OZ;
  if (unit === "ml" || unit === "cm3") return amount;
  return null;
}

export function fromCm3(cm3, unit) {
  if (unit === "mm3") return cm3 * 1000;
  if (unit === "in3") return cm3 / CM3_PER_IN3;
  if (unit === "floz") return cm3 / ML_PER_FL_OZ;
  if (unit === "ml" || unit === "cm3") return cm3;
  return null;
}

export function baseUnit(kind) {
  if (kind === "weight") return "g";
  if (kind === "liquid") return "ml";
  return "cm3";
}

export function toBase(amount, unit, kind) {
  if (kind === "weight") return toGrams(amount, unit);
  if (kind === "liquid") return toMl(amount, unit);
  return toCm3(amount, unit);
}

export function fromBase(base, unit, kind) {
  if (kind === "weight") return fromGrams(base, unit);
  if (kind === "liquid") return fromMl(base, unit);
  return fromCm3(base, unit);
}
