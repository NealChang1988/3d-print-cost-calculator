/**
 * Filament density table (datasheet figures) and a volume ↔ weight converter.
 * Not a length or diameter converter.
 */

import { parseLooseNumber, toCents } from "./calc.js";
import { CM3_PER_IN3, GRAMS_PER_LB, GRAMS_PER_OZ, ML_PER_FL_OZ } from "./units.js";

export { GRAMS_PER_LB, GRAMS_PER_OZ };

export const DENSITY_DISCLAIMER =
  "Density differs by product, color, and additives. Figures below are typical values copied from the linked manufacturer datasheets. They are not a guarantee, and this is not a specification for safety-critical, food-contact, or medical parts. This site is not affiliated with these manufacturers. You can enter the number from your own datasheet.";

export const UNIT_NOTE = "1 g/cm³ = 1 g/ml = 1,000 kg/m³. 1 cm³ = 1 ml = 1,000 mm³. 1 in³ = 16.387064 cm³. 1 fl oz = 29.5735295625 ml. 1 oz = 28.349523125 g. 1 lb = 453.59237 g.";

export const DENSITY_ROWS = [
  {
    id: "prusament_pla",
    group: "PLA",
    product: "Prusament PLA",
    density: 1.24,
    densityDisplay: "1.24",
    method: "ISO 1183",
    source: "https://prusament.com/wp-content/uploads/2022/10/PLA_Prusament_TDS_2021_10_EN.pdf",
    note: null,
  },
  {
    id: "ultimaker_pla",
    group: "PLA",
    product: "UltiMaker PLA",
    density: 1.24,
    densityDisplay: "1.24",
    method: "ASTM D1505 (datasheet says Specific gravity)",
    source: "https://um-support-files.ultimaker.com/materials/2.85mm/tds/PLA/Ultimaker-PLA-TDS-v5.00.pdf",
    note: null,
  },
  {
    id: "polylite_pla",
    group: "PLA",
    product: "PolyLite PLA",
    density: 1.17,
    densityDisplay: "1.17",
    method: "ISO1183, GB/T1033, 23°C",
    source: "https://polymaker.com/wp-content/tech-docs/PolyLite_PLA_TDS_V5.3.pdf",
    note: null,
  },
  {
    id: "prusament_petg",
    group: "PETG",
    product: "Prusament PETG",
    density: 1.27,
    densityDisplay: "1.27",
    method: "ISO 1183",
    source: "https://prusament.com/wp-content/uploads/2022/10/PETG_Prusament_TDS_2021_10_EN.pdf",
    note: null,
  },
  {
    id: "ultimaker_petg",
    group: "PETG",
    product: "UltiMaker PETG",
    density: 1.27,
    densityDisplay: "1.27",
    method: "ISO 1183",
    source: "https://um-support-files.ultimaker.com/materials/2.85mm/tds/PETG/Ultimaker-PETG-TDS-v1.00.pdf",
    note: null,
  },
  {
    id: "polylite_petg",
    group: "PETG",
    product: "PolyLite PETG",
    density: 1.25,
    densityDisplay: "1.25",
    method: "ASTM D792 (ISO 1183, GB/T 1033), 21.5°C",
    source: "https://polymaker.com/wp-content/tech-docs/PolyLite_PETG_PIS_EN_V1.1.pdf",
    note: null,
  },
  {
    id: "ultimaker_abs",
    group: "ABS",
    product: "UltiMaker ABS",
    density: 1.1,
    densityDisplay: "1.1",
    method: "ISO 1183",
    source: "https://um-support-files.ultimaker.com/materials/2.85mm/tds/ABS/Ultimaker-ABS-TDS-v5.00.pdf",
    note: null,
  },
  {
    id: "polylite_abs",
    group: "ABS",
    product: "PolyLite ABS",
    density: 1.04,
    densityDisplay: "1.04",
    method: "ISO1183, GB/T1033, 23°C",
    source: "https://polymaker.com/download/827",
    note: null,
  },
  {
    id: "prusament_asa",
    group: "other",
    product: "Prusament ASA",
    density: 1.07,
    densityDisplay: "1.07",
    method: "ISO 1183",
    source: "https://prusament.com/wp-content/uploads/2022/10/ASA_Prusament_TDS_2022_16_EN.pdf",
    note: null,
  },
  {
    id: "prusament_tpu95a",
    group: "other",
    product: "Prusament TPU 95A",
    density: 1.25,
    densityDisplay: "1.25",
    method: "ISO 1183",
    source: "https://assets.prusa3d.com/media/file/69448e85-3569-4b68-a033-0fe9d36d0a61.pdf",
    note: null,
  },
  {
    id: "ultimaker_tpu95a",
    group: "other",
    product: "UltiMaker TPU 95A",
    density: 1.22,
    densityDisplay: "1.22",
    method: "ASTM D782",
    source: "https://um-support-files.ultimaker.com/materials/2.85mm/tds/TPU-95A/TDS-TPU95A-V2.01-250915.pdf",
    note: null,
  },
  {
    id: "ultimaker_nylon",
    group: "other",
    product: "UltiMaker Nylon",
    density: 1.14,
    densityDisplay: "1.14",
    method: "ISO 1183",
    source: "https://um-support-files.ultimaker.com/materials/2.85mm/tds/NYLON/Ultimaker-Nylon-TDS-v5.00.pdf",
    note: null,
  },
  {
    id: "prusament_pa11_cf",
    group: "other",
    product: "Prusament PA11 Carbon Fiber",
    density: 1.11,
    densityDisplay: "1.11",
    method: "ISO 1183",
    source: "https://prusament.com/wp-content/uploads/2022/08/TDS_PA11CFB.pdf",
    note: "carbon-fiber filled, not plain nylon",
  },
  {
    id: "prusament_pc_blend",
    group: "other",
    product: "Prusament PC Blend",
    density: 1.22,
    densityDisplay: "1.22",
    method: "Prusa Polymers",
    source: "https://prusament.com/wp-content/uploads/2022/10/PCBlend_Prusament_TDS_2022_16_EN.pdf",
    note: null,
  },
  {
    id: "ultimaker_pp",
    group: "other",
    product: "UltiMaker PP",
    density: 0.89,
    densityDisplay: "0.89",
    method: "ISO 1183",
    source: "https://um-support-files.ultimaker.com/materials/2.85mm/tds/PP/Ultimaker-PP-TDS-v3.00.pdf",
    note: null,
  },
  {
    id: "ultimaker_pva",
    group: "other",
    product: "UltiMaker PVA",
    density: 1.23,
    densityDisplay: "1.23",
    method: "ASTM D1505",
    source: "https://um-support-files.ultimaker.com/materials/2.85mm/tds/PVA/Ultimaker-PVA-TDS-v5.00.pdf",
    note: null,
  },
  {
    id: "prusament_pvb",
    group: "other",
    product: "Prusament PVB",
    density: 1.1,
    densityDisplay: "1.10",
    method: "Prusa Polymers",
    source: "https://prusament.com/wp-content/uploads/2022/10/PVB_Prusament_TDS_2021_10_EN.pdf",
    note: null,
  },
];

export function round2(n) {
  const cents = toCents(n);
  if (cents == null) return null;
  return cents / 100;
}

function trim(n) {
  const rounded = round2(n);
  if (rounded == null) return "";
  const s = rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return s === "-0" ? "0" : s;
}

function roundMm3(n) {
  if (!Number.isFinite(n)) return null;
  const nearest = Math.round(n);
  if (Math.abs(n - nearest) < 1e-6) return nearest;
  return round2(n);
}

function readDensity(raw) {
  if (raw == null || raw === "") return { ok: false };
  const parsed = typeof raw === "number"
    ? (Number.isFinite(raw) ? { ok: true, value: raw } : { ok: false })
    : parseLooseNumber(raw);
  if (!parsed.ok || parsed.value <= 0) return { ok: false };
  if (parsed.value < 0.1 || parsed.value > 5) return { ok: false };
  return { ok: true, value: parsed.value };
}

function readAmount(raw, unit, kind) {
  if (raw == null || raw === "") return { ok: false };
  const parsed = typeof raw === "number"
    ? (Number.isFinite(raw) ? { ok: true, value: raw } : { ok: false })
    : parseLooseNumber(raw);
  if (!parsed.ok || parsed.value <= 0) return { ok: false };
  let base;
  if (kind === "volume") {
    if (unit !== "cm3" && unit !== "mm3" && unit !== "ml" && unit !== "in3" && unit !== "floz") return { ok: false };
    if (unit === "mm3") base = parsed.value / 1000;
    else if (unit === "in3") base = parsed.value * CM3_PER_IN3;
    else if (unit === "floz") base = parsed.value * ML_PER_FL_OZ;
    else base = parsed.value;
    if (!(base >= 0.01 && base <= 500000)) return { ok: false };
  } else {
    if (unit !== "g" && unit !== "kg" && unit !== "oz" && unit !== "lb") return { ok: false };
    if (unit === "kg") base = parsed.value * 1000;
    else if (unit === "oz") base = parsed.value * GRAMS_PER_OZ;
    else if (unit === "lb") base = parsed.value * GRAMS_PER_LB;
    else base = parsed.value;
    if (!(base >= 0.01 && base <= 500000)) return { ok: false };
  }
  return { ok: true, base };
}

export function convertDensity(input) {
  const source = input || {};
  const direction = source.direction;
  if (direction !== "toWeight" && direction !== "toVolume") return { ok: false, reason: "direction" };
  const density = readDensity(source.density);
  if (!density.ok) return { ok: false, reason: "density" };

  let volumeCm3;
  let grams;
  if (direction === "toWeight") {
    const volume = readAmount(source.volume, source.volumeUnit || "cm3", "volume");
    if (!volume.ok) return { ok: false, reason: "volume" };
    volumeCm3 = volume.base;
    grams = volumeCm3 * density.value;
  } else {
    const weight = readAmount(source.weight, source.weightUnit || "g", "weight");
    if (!weight.ok) return { ok: false, reason: "weight" };
    grams = weight.base;
    volumeCm3 = grams / density.value;
  }

  const weightG = round2(grams);
  const volumeRounded = round2(volumeCm3);
  const weightKg = round2(grams / 1000);
  const kgPerM3 = round2(density.value * 1000);
  if (weightG == null || volumeRounded == null || weightKg == null || kgPerM3 == null) {
    return { ok: false, reason: direction === "toWeight" ? "volume" : "weight" };
  }
  const formula = direction === "toWeight"
    ? `${trim(volumeCm3)} × ${trim(density.value)} = ${trim(weightG)} g`
    : `${trim(grams)} ÷ ${trim(density.value)} = ${trim(volumeRounded)} cm³`;
  return {
    ok: true,
    density: density.value,
    kgPerM3,
    weightG,
    weightKg,
    volumeCm3: volumeRounded,
    volumeMm3: roundMm3(volumeRounded * 1000),
    formula,
    raw: direction === "toWeight" ? grams : volumeCm3,
  };
}

export function densityPlainText(result, detail, view) {
  if (!result || !result.ok) return "Enter a density and a volume or a weight.";
  const lines = [];
  lines.push("Filament Density Chart (PLA, ABS, PETG, TPU, and more)");
  if (view && view.us) {
    lines.push(view.lead);
    lines.push(`Density: ${view.density}`);
    lines.push(view.formula);
    lines.push(`Weight: ${view.weight}`);
    lines.push(`Volume: ${view.volume}`);
  } else {
    if (detail && detail.product) lines.push(detail.product);
    lines.push(`Density: ${trim(result.density)} g/cm³ (${result.kgPerM3.toLocaleString("en-US")} kg/m³)`);
    lines.push(result.formula);
    lines.push(`Weight: ${trim(result.weightG)} g`);
    lines.push(`Volume: ${trim(result.volumeCm3)} cm³ (${result.volumeMm3.toLocaleString("en-US")} mm³)`);
  }
  lines.push(UNIT_NOTE);
  lines.push(DENSITY_DISCLAIMER);
  return lines.join("\n");
}
