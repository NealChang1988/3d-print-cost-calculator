// @ts-nocheck
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkExpected } from "../scripts/check-expected.mjs";
import { sellingPrices } from "../src/price-calc.js";
import { DENSITY_ROWS, GRAMS_PER_LB, GRAMS_PER_OZ, convertDensity, round2 } from "../src/density.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("expected.json rows stay locked after the UltiMaker casing update", async () => {
  const raw = await readFile(path.join(root, "test", "fixtures", "expected.json"));
  assert.equal(
    createHash("sha256").update(raw).digest("hex"),
    "14ed158dbcc6b1d9b5d69688d3bb1654eba4003a874502e7989f4892096968da",
  );
  const { checks, failures, cases } = await checkExpected(root);
  assert.equal(failures.length, 0, failures.join("\n"));
  assert.equal(cases, 44);
  assert.ok(checks >= 111, String(checks));
});

test("fee zero is shown and a blank fee is omitted", () => {
  const base = {
    source: "known",
    knownCost: "10",
    currency: "USD",
    markupPercent: "50",
    marginPercent: "40",
    quantity: "1",
    feePercent: "",
  };
  const blank = sellingPrices(base);
  assert.equal(blank.ok, true);
  assert.equal(blank.markup.feeCents, undefined);
  const zero = sellingPrices({ ...base, feePercent: "0" });
  assert.equal(zero.markup.fee, "$0.00");
  assert.equal(zero.markup.left, "$15.00");
  assert.equal(zero.markup.leftMinusCost, "$5.00");
});

test("limits reject margin above 90, markup above 1000, and density outside 0.1 to 5", () => {
  const base = {
    source: "known",
    knownCost: "10",
    currency: "USD",
    markupPercent: "50",
    marginPercent: "40",
    quantity: "1",
    feePercent: "",
  };
  const margin = sellingPrices({ ...base, marginPercent: "90.01" });
  assert.equal(margin.ok, false);
  assert.equal(margin.reason, "margin");
  const markup = sellingPrices({ ...base, markupPercent: "1001" });
  assert.equal(markup.reason, "markup");
  assert.equal(convertDensity({ density: 0.05, volume: 20, volumeUnit: "cm3", direction: "toWeight" }).reason, "density");
  assert.equal(convertDensity({ density: 6, volume: 20, volumeUnit: "cm3", direction: "toWeight" }).reason, "density");
  assert.equal(convertDensity({ density: 1.24, volume: 0, volumeUnit: "cm3", direction: "toWeight" }).reason, "volume");
  const heavy = convertDensity({ density: 1.24, weight: 0, weightUnit: "g", direction: "toVolume" });
  assert.equal(heavy.ok, false);
  assert.equal(heavy.reason, "weight");
});

test("UltiMaker product names and the TPU 95A method stay with the datasheet", () => {
  const makers = DENSITY_ROWS.filter((row) => row.id.startsWith("ultimaker_"));
  assert.ok(makers.length >= 7);
  for (const row of makers) {
    assert.match(row.product, /^UltiMaker /);
    assert.equal(row.product.includes("Ultimaker"), false);
  }
  const tpu = DENSITY_ROWS.find((row) => row.id === "ultimaker_tpu95a");
  assert.equal(tpu.product, "UltiMaker TPU 95A");
  assert.equal(tpu.method, "ASTM D782");
  assert.equal(tpu.densityDisplay, "1.22");
  const abs = DENSITY_ROWS.find((row) => row.id === "ultimaker_abs");
  assert.equal(abs.densityDisplay, "1.1");
  const pvb = DENSITY_ROWS.find((row) => row.id === "prusament_pvb");
  assert.equal(pvb.densityDisplay, "1.10");
});

test("ml, oz, and lb convert through grams and cubic centimeters", () => {
  const ml = convertDensity({ density: 1.24, volume: 20, volumeUnit: "ml", direction: "toWeight" });
  assert.equal(ml.ok, true);
  assert.equal(ml.weightG, 24.8);
  assert.equal(ml.formula, "20 × 1.24 = 24.8 g");
  assert.equal(round2(24.8 / GRAMS_PER_OZ), 0.87);
  assert.equal(round2(24.8 / GRAMS_PER_LB), 0.05);
  const oz = convertDensity({ density: 1.24, weight: 1, weightUnit: "oz", direction: "toVolume" });
  assert.equal(oz.ok, true);
  assert.equal(oz.volumeCm3, 22.86);
  assert.equal(oz.volumeMm3, 22860);
  const lb = convertDensity({ density: 1.24, weight: 1, weightUnit: "lb", direction: "toVolume" });
  assert.equal(lb.ok, true);
  assert.equal(lb.volumeCm3, 365.8);
  assert.equal(lb.volumeMm3, 365800);
});
