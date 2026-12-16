import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { calculate, formatMoney, parseElectricity, parseLooseNumber, parsePower, plainText } from "../src/calc.js";
import { TOOL_HOME, TOOL_SYNONYM } from "../src/copy.js";
import { densityPlainText } from "../src/density.js";
import { pricePlainText, sellingPrices } from "../src/price-calc.js";
import { buildSite } from "../scripts/build.js";

function exampleA(overrides = {}) {
  return {
    mode: "filament",
    currency: "USD",
    materialPrice: "22.99",
    packageAmount: "1",
    packageUnit: "kg",
    usageAmount: "87.4",
    usageUnit: "g",
    wasteAmount: "",
    timeText: "5h 23m",
    power: "120",
    electricity: "0.16",
    laborMinutes: "15",
    hourlyRate: "20",
    depreciationOn: false,
    machinePrice: "",
    machineHours: "",
    otherCosts: "",
    failureRate: "0",
    priceMethod: "markup",
    pricePercent: "50",
    partName: "",
    shown: { per: "oz", perFactor: 28.349523125, usage: "3.083 oz", pack: "2.205 lb", waste: "", used: "3.083 oz" },
    ...overrides,
  };
}

test("item 13 replaces the stiff sentences with the short ones", async () => {
  const files = ["page.html", "price.html", "cost-fields.js", "copy.js"];
  let blob = "";
  for (const file of files) blob += await readFile(new URL(`../src/${file}`, import.meta.url), "utf8");
  for (const gone of [
    "Both percents are editable at the same time",
    "That difference is ordinary arithmetic",
    "This is not a platform rate",
    "Nothing here is tax",
    "Spool weight uses lb or oz",
  ]) {
    assert.equal(blob.includes(gone), false, gone);
  }
  assert.match(blob, /You can change both percents/);
  assert.match(blob, /This is normal rounding/);
  assert.match(blob, /we don't know your platform's rate/);
  assert.match(blob, /Don't include sales tax here/);
  assert.match(blob, /Choose lb or oz for each weight/);
});

test("item 1 example page name is distinct from the cost calculator", () => {
  assert.equal(TOOL_SYNONYM, "3D Printing Cost Examples");
  assert.notEqual(TOOL_SYNONYM, TOOL_HOME);
});

test("item 4 accepts fullwidth digits, cents, kWh, watts, and kilowatts", () => {
  assert.equal(parseLooseNumber("２２．９９").value, 22.99);
  assert.equal(parseLooseNumber("１２").value, 12);
  assert.equal(parseElectricity("$0.17/kWh").value, 0.17);
  assert.equal(parseElectricity("17¢").value, 0.17);
  assert.equal(parsePower("150W").value, 150);
  assert.equal(parsePower("0.15 kW").value, 150);
  const priced = calculate(exampleA({ materialPrice: "２２．９９", usageAmount: "１２", usageUnit: "g", shown: null }));
  assert.equal(priced.ok, true, priced.errors && priced.errors.join(" "));
  const powered = calculate(exampleA({ power: "150W", electricity: "17¢" }));
  assert.equal(powered.ok, true, powered.errors && powered.errors.join(" "));
  assert.match(powered.readAs, /Power 150 W/);
  assert.match(powered.readAs, /Electricity price \$0\.17/);
  const sample = calculate(exampleA({ shown: null }));
  assert.equal(formatMoney(sample.successCents, "USD"), "$7.11");
  assert.equal(formatMoney(sample.priceCents, "USD"), "$10.67");
});

test("item 5 groups money by thousands", () => {
  assert.equal(formatMoney(290000, "USD"), "$2,900.00");
  assert.equal(formatMoney(483400, "USD"), "$4,834.00");
  assert.equal(formatMoney(874000501, "USD"), "$8,740,005.01");
  assert.equal(formatMoney(201, "USD"), "$2.01");
  assert.match(formatMoney(290000, "EUR"), /2\.900,00/);
  assert.equal(formatMoney(201, "TWD"), "NT$2.01");
});

test("item 9 production build without SITE_URL fails and preview build still warns", async () => {
  await assert.rejects(
    () => buildSite({ production: true, outDir: path.join(tmpdir(), "no-site-url") }),
    /SITE_URL is required/,
  );
  const outDir = await mkdtemp(path.join(tmpdir(), "preview-build-"));
  const built = await buildSite({ outDir });
  const home = await readFile(path.join(built.outDir, "index.html"), "utf8");
  assert.match(home, /127\.0\.0\.1:8787/);
});

test("item 10 density copy is short and has no conversion table", () => {
  const text = densityPlainText({
    ok: true,
    density: 1.24,
    kgPerM3: 1240,
    weightG: 24.8,
    volumeCm3: 20,
    volumeMm3: 20000,
    formula: "20 × 1.24 = 24.8 g",
  }, { product: "Prusament PLA" });
  const lines = text.split("\n").filter((line) => line.trim());
  assert.ok(lines.length <= 8, text);
  assert.equal(text.includes("below"), false);
  assert.equal(text.includes("16.387064"), false);
  assert.match(text, /Typical value from the manufacturer datasheet\. Your spool may differ\./);
  assert.match(text, /Prusament PLA/);
  assert.match(text, /1\.24/);
});

test("item 11 copied money has a symbol and the same total names", () => {
  const result = calculate(exampleA());
  const text = plainText(result, "3D Print Cost Calculator");
  assert.match(text, /Material cost per oz: \$0\.6518/);
  assert.match(text, /Spool price \$22\.99/);
  const priced = sellingPrices({
    source: "known",
    knownCost: "14.50",
    currency: "USD",
    markupPercent: "50",
    marginPercent: "40",
    quantity: "200",
    feePercent: "",
  });
  const copy = pricePlainText(priced, "3D Printing Price Calculator");
  assert.match(copy, /Total markup price minus cost/);
  assert.match(copy, /Total margin price minus cost/);
  assert.equal(copy.includes("Total markup difference"), false);
  assert.match(copy, /\$2,900\.00/);
  assert.match(copy, /\$4,834\.00/);
});

test("item 14 material per ounce uses the unrounded material amount", () => {
  const result = calculate(exampleA());
  assert.equal(result.perUnitLabel, "Material cost per oz");
  assert.equal(result.perUnit.toFixed(4), "0.6518");
  const metric = calculate(exampleA({
    usageUnit: "g",
    packageUnit: "kg",
    shown: null,
  }));
  assert.equal(metric.perUnitLabel, "Material cost per gram");
  assert.equal(metric.perUnit.toFixed(4), "0.0230");
});

test("item 2 converted weights stay within 3 decimals and the money is unchanged", () => {
  const input = exampleA({
    materialPrice: "19.99",
    packageAmount: "2.2",
    packageUnit: "lb",
    usageAmount: "5.01",
    usageUnit: "oz",
    otherCosts: "3.43",
    pricePercent: "60",
    shown: {
      usage: "142.0 g",
      pack: "0.998 kg",
      waste: "",
      used: "142.0 g",
      per: "",
      perFactor: 0,
    },
  });
  const result = calculate(input);
  assert.equal(formatMoney(result.successCents, "USD"), "$11.38");
  assert.equal(formatMoney(result.priceCents, "USD"), "$18.21");
  assert.equal(/\d+\.\d{4,}\s?(g|kg|oz|lb)/.test(result.readAs), false, result.readAs);
  assert.match(result.readAs, /142\.0 g/);
});

test("item 3 US empty amount names ounces, metric names grams", () => {
  const us = calculate(exampleA({ usageAmount: "", shown: null, usageUnit: "oz" }));
  assert.match(us.errors.join(" "), /for example 3\.08 oz/);
  assert.equal(us.errors.join(" ").includes("87.4 g"), false);
  const metric = calculate(exampleA({ usageAmount: "abc", shown: null, usageUnit: "g" }));
  assert.match(metric.errors.join(" "), /87\.4 or 1\.2 kg/);
});
