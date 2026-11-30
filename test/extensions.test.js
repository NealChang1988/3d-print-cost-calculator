import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkExpected } from "../scripts/check-expected.mjs";
import { sellingPrices } from "../src/price-calc.js";
import { convertDensity } from "../src/density.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("expected.json matches the official sha256 and every case", async () => {
  const raw = await readFile(path.join(root, "test", "fixtures", "expected.json"));
  assert.equal(
    createHash("sha256").update(raw).digest("hex"),
    "984a8bc622efa986fab53b2ddd53f1d15b526fc4421e41847d32782c1f67fbc0",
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
