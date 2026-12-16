// @ts-nocheck
/**
 * Official selling-price and density cases.
 * node scripts/check-expected.mjs --repo .
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { convertDensity, DENSITY_ROWS } from "../src/density.js";
import { sellingPrices } from "../src/price-calc.js";

const SKIP = new Set([
  "formulaHas",
  "differsFrom",
  "sameMarkupPriceAs",
  "sameMarginPriceAs",
  "pricesDiffer",
  "densityDisplay",
  "raw",
]);

function priceInput(item) {
  if (item.source === "known") {
    return {
      source: "known",
      knownCost: item.knownCost,
      currency: item.currency,
      markupPercent: item.markupPercent,
      marginPercent: item.marginPercent,
      quantity: item.quantity,
      feePercent: item.feePercent,
    };
  }
  return {
    source: "calculate",
    calculateInput: item.calculateInput,
    markupPercent: item.markupPercent,
    marginPercent: item.marginPercent,
    quantity: item.quantity,
    feePercent: item.feePercent,
  };
}

function densityInput(item) {
  return {
    density: item.density,
    volume: item.volume,
    volumeUnit: item.volumeUnit,
    weight: item.weight,
    weightUnit: item.weightUnit,
    direction: item.direction,
  };
}

function finiteTree(value) {
  if (typeof value === "number") return Number.isFinite(value);
  if (value == null || typeof value !== "object") return true;
  return Object.values(value).every(finiteTree);
}

export async function checkExpected(repo = process.cwd()) {
  const file = path.join(repo, "test", "fixtures", "expected.json");
  const fixture = JSON.parse(await readFile(file, "utf8"));
  const failures = [];
  let checks = 0;
  const check = (ok, message) => {
    checks += 1;
    if (!ok) failures.push(message);
  };
  const byId = new Map();

  function match(actual, expected, label) {
    if (expected && typeof expected === "object" && !Array.isArray(expected)) {
      for (const [key, value] of Object.entries(expected)) {
        if (SKIP.has(key)) continue;
        match(actual ? actual[key] : undefined, value, `${label}.${key}`);
      }
      return;
    }
    check(
      JSON.stringify(actual) === JSON.stringify(expected),
      `${label}: ${JSON.stringify(actual)} !== ${JSON.stringify(expected)}`,
    );
  }

  for (const item of fixture.cases) {
    if (item.tool === "price") {
      const got = sellingPrices(priceInput(item));
      byId.set(item.id, got);
      check(finiteTree(got), `${item.id} has a non-finite number`);
      check(!JSON.stringify(got).includes("NaN") && !JSON.stringify(got).includes("Infinity"), `${item.id} shows NaN or Infinity`);
      match(got, item.expected, item.id);
      if (item.expected.sameMarkupPriceAs) {
        const other = byId.get(item.expected.sameMarkupPriceAs);
        check(other && got.markup.priceCents === other.markup.priceCents, `${item.id} markup price matches ${item.expected.sameMarkupPriceAs}`);
      }
      if (item.expected.sameMarginPriceAs) {
        const other = byId.get(item.expected.sameMarginPriceAs);
        check(other && got.margin.priceCents === other.margin.priceCents, `${item.id} margin price matches ${item.expected.sameMarginPriceAs}`);
      }
      if (item.expected.pricesDiffer) {
        check(got.ok && got.markup.priceCents !== got.margin.priceCents, `${item.id} prices differ`);
      }
      if (got.ok === false) check(Array.isArray(got.errors) && got.errors.length > 0, `${item.id} errors`);
    } else if (item.tool === "density") {
      const got = convertDensity(densityInput(item));
      byId.set(item.id, got);
      check(finiteTree(got), `${item.id} has a non-finite number`);
      check(!JSON.stringify(got).includes("NaN") && !JSON.stringify(got).includes("Infinity"), `${item.id} shows NaN or Infinity`);
      match(got, item.expected, item.id);
      if (item.expected.formulaHas) check(String(got.formula || "").includes(item.expected.formulaHas), `${item.id} formula ${got.formula}`);
      if (item.expected.differsFrom) {
        const other = byId.get(item.expected.differsFrom);
        check(other && got.weightG !== other.weightG, `${item.id} differs from ${item.expected.differsFrom}`);
      }
      if (Object.prototype.hasOwnProperty.call(item.expected, "raw")) {
        check(Math.abs(got.raw - item.expected.raw) < 1e-9, `${item.id} raw ${got.raw}`);
      }
      if (item.expected.densityDisplay) {
        const row = DENSITY_ROWS.find((entry) => entry.id === item.densityId);
        check(row && row.densityDisplay === item.expected.densityDisplay, `${item.id} density display`);
      }
      if (item.densityId) {
        const row = DENSITY_ROWS.find((entry) => entry.id === item.densityId);
        check(row && row.density === item.density, `${item.id} row density`);
      }
    } else if (item.tool === "density-table") {
      const expected = item.expected;
      check(DENSITY_ROWS.length === expected.rowCount, "row count");
      const groups = [];
      for (const row of DENSITY_ROWS) if (!groups.includes(row.group)) groups.push(row.group);
      check(JSON.stringify(groups) === JSON.stringify(expected.groupsOrder), "group order");
      const blob = JSON.stringify(DENSITY_ROWS);
      check(expected.noHips === true && !/hips/i.test(blob), "no HIPS");
      const abs = DENSITY_ROWS.find((row) => row.id === "ultimaker_abs");
      check(abs && abs.densityDisplay === expected.ultimakerAbsDisplay, "ABS display");
      const pa11 = DENSITY_ROWS.find((row) => row.id === "prusament_pa11_cf");
      check(pa11 && pa11.product === expected.pa11Product, "PA11 name");
      check(pa11 && /carbon-fiber/i.test(pa11.note || ""), "PA11 note");
      check(JSON.stringify(DENSITY_ROWS) === JSON.stringify(expected.rows), "density rows");
    } else {
      check(false, `unknown tool ${item.tool}`);
    }
  }
  return { checks, failures, cases: fixture.cases.length };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const repoFlag = process.argv.indexOf("--repo");
  const repo = repoFlag >= 0 ? path.resolve(process.argv[repoFlag + 1] || ".") : process.cwd();
  const { checks, failures, cases } = await checkExpected(repo);
  if (failures.length) {
    console.error(failures.join("\n"));
    console.error(`${failures.length} failed, ${checks} checks, ${cases} cases`);
    process.exit(1);
  }
  console.log(`ALL ASSERTIONS PASSED (${cases} cases, ${checks} checks)`);
}
