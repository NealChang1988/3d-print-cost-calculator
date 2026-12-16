import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { calculate, displayQuantity, formatMoney, parseElectricity, parseLooseNumber, parsePower, plainText, quantityNote } from "../src/calc.js";
import { findLongQuantities } from "../gate-checks-proposed/long-decimal-quantity.mjs";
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

test("item 5 formula lines use the card's currency format", () => {
  const shown = { per: "oz", perFactor: 28.349523125, usage: "3.083 oz", pack: "2.205 lb", waste: "", used: "3.083 oz" };
  const big = calculate(exampleA({ materialPrice: "99999999", shown }));
  assert.equal(big.ok, true, big.errors && big.errors.join("; "));
  const material = big.lines.find((line) => line.id === "material");
  assert.equal(material.formula, "(3.083 oz ÷ 2.205 lb) × $99,999,999 = $8,739,999.91");
  assert.equal(big.successFormula, "$8,739,999.91 + $0.10 + $5.00 = $8,740,005.01");
  assert.equal(big.priceFormula, "$8,740,005.01 × (1 + 50/100) = $13,110,007.52");
  const copy = plainText(big, "3D Print Cost Calculator");
  assert.match(copy, /× \$99,999,999 = \$8,739,999\.91/);
  assert.match(copy, /\$8,739,999\.91 \+ \$0\.10 \+ \$5\.00 = \$8,740,005\.01/);
  assert.equal(copy.includes("99999999"), false);
  assert.equal(copy.includes("8739999.91"), false);
  const sample = calculate(exampleA());
  assert.equal(formatMoney(sample.successCents, "USD"), "$7.11");
  assert.equal(formatMoney(sample.priceCents, "USD"), "$10.67");
  assert.match(sample.priceFormula, /\$7\.11 × \(1 \+ 50\/100\) = \$10\.67/);
  const priced = sellingPrices({
    source: "known",
    knownCost: "7.11",
    currency: "USD",
    markupPercent: "50",
    marginPercent: "40",
    quantity: "1",
  });
  assert.equal(priced.ok, true);
  const quote = /** @type {any} */ (priced);
  assert.equal(quote.markup.formula, "$7.11 × (1 + 50/100) = $10.67");
  assert.match(pricePlainText(priced, "3D Printing Price Calculator"), /\$7\.11 × \(1 \+ 50\/100\) = \$10\.67/);
  const eur = calculate(exampleA({ currency: "EUR", materialPrice: "99999999", shown }));
  const eurMaterial = eur.lines.find((line) => line.id === "material").formula;
  assert.match(eurMaterial, /× 99\.999\.999 € = 8\.739\.999,91 €/);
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

test("item 1 footer and home links use the nav names", async () => {
  const outDir = await mkdtemp(path.join(tmpdir(), "names-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const home = await readFile(path.join(outDir, "index.html"), "utf8");
  const examples = await readFile(path.join(outDir, "3d-printing-cost-calculator", "index.html"), "utf8");
  const price = await readFile(path.join(outDir, "3d-printing-price-calculator", "index.html"), "utf8");
  const density = await readFile(path.join(outDir, "filament-density-chart", "index.html"), "utf8");
  assert.match(home, /href="\/3d-printing-cost-calculator\/">3D Printing Cost Examples</);
  assert.match(examples, /href="\/3d-printing-price-calculator\/">3D Printing Price Calculator</);
  assert.equal(examples.includes(">Turn a cost into a selling price<"), false);
  assert.match(price, /href="\/">3D Print Cost Calculator</);
  assert.match(price, /href="\/filament-density-chart\/">Filament Density Chart</);
  assert.match(density, /href="\/">3D Print Cost Calculator</);
  assert.match(density, /href="\/3d-printing-price-calculator\/">3D Printing Price Calculator</);
});

test("item 3 US resin errors use only US units", () => {
  const resin = calculate(exampleA({
    mode: "resin",
    usageAmount: "abc",
    usageUnit: "floz",
    packageUnit: "floz",
    shown: null,
  }));
  const text = resin.errors.join(" ");
  assert.match(text, /1\.3 fl oz or 0\.25 gal/);
  assert.equal(/\b(g|kg|ml|L)\b/.test(text), false, text);
  const huge = calculate(exampleA({
    mode: "resin",
    usageAmount: "999999",
    usageUnit: "floz",
    packageUnit: "gal",
    shown: null,
  }));
  const hugeText = huge.errors.join(" ");
  assert.match(hugeText, /fl oz|gal/);
  assert.equal(/\b(g|kg|ml|L)\b/.test(hugeText), false, hugeText);
  const metric = calculate(exampleA({
    mode: "resin",
    usageAmount: "abc",
    usageUnit: "ml",
    packageUnit: "ml",
    shown: null,
  }));
  assert.match(metric.errors.join(" "), /38\.5 ml or 1 L/);
});

test("item 4 Read as uses the parsed amount, and item 5 groups that money", () => {
  assert.equal(displayQuantity("１２", "weight", "oz"), "12 oz");
  assert.equal(displayQuantity("120 g", "weight", "oz"), "120 g");
  assert.equal(quantityNote("120 g", "weight", "oz").note, "Read as 120 g");
  assert.equal(quantityNote("120 g", "weight", "oz").note.includes("g oz"), false);
  const big = calculate(exampleA({ materialPrice: "99999999" }));
  assert.match(big.readAs, /Spool price \$99,999,999/);
  assert.equal(big.readAs.includes("$99999999"), false);
});

test("item 11 price copy uses the on-screen row names", () => {
  const priced = sellingPrices({
    source: "known",
    knownCost: "7.11",
    currency: "USD",
    markupPercent: "50",
    marginPercent: "40",
    quantity: "1",
    feePercent: "",
  });
  const copy = pricePlainText(priced, "3D Printing Price Calculator");
  assert.match(copy, /Markup price minus cost: \$3\.56/);
  assert.match(copy, /Margin price minus cost: \$4\.74/);
  assert.equal(copy.includes("Price minus cost:"), false);
});

test("item 12 currency menu does not say NT$", async () => {
  for (const file of ["src/page.html", "src/price.html"]) {
    const html = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    assert.equal(html.includes("NT$"), false, file);
    assert.match(html, /TWD \(Taiwan dollar\)/);
  }
  assert.equal(formatMoney(711, "TWD"), "NT$7.11");
});

test("long decimal check ignores rates such as oz/in³", () => {
  assert.deepEqual(findLongQuantities("2.4 in³ × 0.716765 oz/in³ = 2.791 in³"), []);
  assert.deepEqual(findLongQuantities("Density 1.240000 g/cm³"), []);
  assert.deepEqual(findLongQuantities("Print weight 142.031111 g"), [
    "quantity 142.031111 g has more than 3 decimal places",
  ]);
  assert.deepEqual(findLongQuantities("Bottle 1.30211 fl oz"), [
    "quantity 1.30211 fl oz has more than 3 decimal places",
  ]);
});

test("item 3 US empty amount names ounces, metric names grams", () => {
  const us = calculate(exampleA({ usageAmount: "", shown: null, usageUnit: "oz" }));
  assert.match(us.errors.join(" "), /for example 3\.08 oz/);
  assert.equal(us.errors.join(" ").includes("87.4 g"), false);
  const metric = calculate(exampleA({ usageAmount: "abc", shown: null, usageUnit: "g" }));
  assert.match(metric.errors.join(" "), /87\.4 or 1\.2 kg/);
});
