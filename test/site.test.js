// @ts-nocheck
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  DISCLAIMER,
  FEEDBACK_EMAIL,
  HOME_DESCRIPTION,
  HOW_KEEP,
  HOW_TIME,
  MARKUP_NOTE,
  MARGIN_NOTE,
  FAQ_NUMBERS,
  LEDE,
  PRIVACY,
  SYNONYM_DESCRIPTION,
  SYNONYM_LEDE,
  DENSITY_DESCRIPTION,
  DENSITY_LEDE,
  FAILURE_HINT,
  HOW_DENSITY,
  HOW_PRICE,
  PRICE_ALSO,
  PRICE_DESCRIPTION,
  PRICE_LEDE,
  TOOL_DENSITY,
  TOOL_DENSITY_TITLE,
  TOOL_GRIDFINITY,
  TOOL_HOME,
  TOOL_PRICE,
  TOOL_STL,
  TOOL_SYNONYM,
  howMaterial,
} from "../src/copy.js";
import { DENSITY_DISCLAIMER, UNIT_NOTE } from "../src/density.js";
import { buildSite } from "../scripts/build.js";

const BANNED = [
  /\bprusa\b/i,
  /\bbambu\b/i,
  /\bcreality\b/i,
  /\bender-?\d/i,
  /\banycubic\b/i,
  /\belegoo\b/i,
  /\bformlabs\b/i,
  /\bultimaker\b/i,
  /\bflashforge\b/i,
  /\bprintpal\b/i,
  /\b3dprintforce\b/i,
  /\bguarantee/i,
  /\byou will (make|earn|profit)/i,
];

const LATER = [
  "3d-print-price-calculator",
  "filament-cost-calculator",
  "resin-print-cost-calculator",
];

const TOOL_NAMES = [TOOL_HOME, TOOL_SYNONYM, TOOL_PRICE, TOOL_DENSITY, TOOL_GRIDFINITY, TOOL_STL];

async function built() {
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const home = await readFile(path.join(outDir, "index.html"), "utf8");
  const other = await readFile(path.join(outDir, "3d-printing-cost-calculator", "index.html"), "utf8");
  const price = await readFile(path.join(outDir, "3d-printing-price-calculator", "index.html"), "utf8");
  const density = await readFile(path.join(outDir, "filament-density-chart", "index.html"), "utf8");
  return { outDir, home, other, price, density };
}

function navLinks(html) {
  const nav = html.match(/<nav\b[^>]*aria-label="Tools"[^>]*>[\s\S]*?<\/nav>/);
  assert.ok(nav, "nav");
  return [...nav[0].matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].map((match) => ({
    attrs: match[1],
    name: match[2],
  }));
}

function section(html, className) {
  const match = html.match(new RegExp(`<section class="${className}"[\\s\\S]*?</section>`));
  assert.ok(match, className);
  return match[0];
}

test("pages use the exact tool names and four trailing-slash routes", async () => {
  const { outDir, home, other, price, density } = await built();
  assert.match(home, new RegExp(`<title>${TOOL_HOME}</title>`));
  assert.match(other, new RegExp(`<title>${TOOL_SYNONYM}</title>`));
  assert.match(home, new RegExp(`<h1>${TOOL_HOME}</h1>`));
  assert.match(other, new RegExp(`<h1>${TOOL_SYNONYM}</h1>`));
  assert.equal(section(home, "calculator"), section(other, "calculator"));
  assert.match(home, new RegExp(`<meta name="description" content="${HOME_DESCRIPTION}">`));
  assert.match(other, new RegExp(`<meta name="description" content="${SYNONYM_DESCRIPTION}">`));
  assert.notEqual(HOME_DESCRIPTION, SYNONYM_DESCRIPTION);
  const pages = [
    [home, TOOL_HOME],
    [other, TOOL_SYNONYM],
    [price, TOOL_PRICE],
    [density, TOOL_DENSITY],
  ];
  for (const [html, current] of pages) {
    const links = navLinks(html);
    assert.deepEqual(links.map((link) => link.name), TOOL_NAMES);
    const marked = links.filter((link) => link.attrs.includes('aria-current="page"'));
    assert.equal(marked.length, 1);
    assert.equal(marked[0].name, current);
  }
  for (const later of LATER) {
    for (const html of [home, other, price, density]) assert.equal(html.includes(later), false, later);
    assert.equal((await readdir(outDir)).includes(later), false);
  }
  const sitemap = await readFile(path.join(outDir, "sitemap.xml"), "utf8");
  assert.match(sitemap, /<loc>https:\/\/calc\.example\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/calc\.example\/3d-printing-cost-calculator\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/calc\.example\/3d-printing-price-calculator\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/calc\.example\/filament-density-chart\/<\/loc>/);
  const locs = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);
  assert.deepEqual(locs, [
    "https://calc.example/",
    "https://calc.example/3d-printing-cost-calculator/",
    "https://calc.example/3d-printing-price-calculator/",
    "https://calc.example/filament-density-chart/",
    "https://calc.example/gridfinity-generator/",
    "https://calc.example/stl-repair/",
    "https://calc.example/privacy/",
    "https://calc.example/about/",
  ]);
  assert.equal(locs.length, 8);
  assert.ok(locs.every((loc) => loc.endsWith("/")));
});

test("markup and margin notes are both on the page and use different names", async () => {
  const { home } = await built();
  assert.ok(home.includes(MARKUP_NOTE));
  assert.ok(home.includes(MARGIN_NOTE));
  assert.match(home, /50% markup/);
  assert.match(home, /40% margin/);
  assert.match(home, />Markup</);
  assert.match(home, />Margin</);
  assert.equal(home.includes("Markup margin"), false);
});

test("no tax fields, no profit promise, no printer brands", async () => {
  const { outDir, home, other } = await built();
  const labels = [...home.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/gi)].map((match) => match[0]);
  assert.equal(labels.some((label) => /tax|vat/i.test(label)), false);
  assert.equal(/<input[^>]*(tax|vat)/i.test(home), false);
  assert.equal(home.includes("<form"), false);
  assert.equal(other.includes("<form"), false);
  const files = [
    "index.html",
    "3d-printing-cost-calculator/index.html",
    "3d-printing-price-calculator/index.html",
    "app.js",
    "calc.js",
    "copy.js",
    "examples.js",
    "price-calc.js",
    "price-app.js",
    "styles.css",
  ];
  let blob = "";
  for (const file of files) blob += await readFile(path.join(outDir, file), "utf8");
  for (const pattern of BANNED) assert.equal(pattern.test(blob), false, pattern);
  assert.equal(/noindex/i.test(home), false);
  assert.equal(/noindex/i.test(other), false);
});

test("privacy, disclaimer, formulas, copy, print, and mailto are present", async () => {
  const { home } = await built();
  assert.ok(home.includes(PRIVACY));
  assert.ok(home.includes(DISCLAIMER));
  assert.match(home, /id="copy-result"[^>]*>Copy quote summary</);
  assert.match(home, /id="print-page"[^>]*>Print</);
  assert.match(home, new RegExp(`mailto:${FEEDBACK_EMAIL}`));
  assert.equal(home.includes("<form"), false);
  assert.equal((home.match(/mailto:/g) || []).length, 2);
  const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
  assert.match(app, /Copying…/);
  assert.match(app, /Printing…/);
  assert.match(app, /Resetting…/);
  assert.equal(/\bfetch\s*\(/.test(app), false);
  assert.equal(/XMLHttpRequest|sendBeacon|gtag|google-analytics|plausible/.test(app), false);
  const worker = await readFile(new URL("../src/worker.js", import.meta.url), "utf8");
  assert.equal(/fetch\s*\(\s*["'`]https?:/.test(worker), false);
  assert.equal(worker.includes("google-analytics.com/g/collect"), false);
});

test("canonical, sitemap, robots, favicon, and og image use SITE_URL", async () => {
  const { outDir, home, other } = await built();
  assert.match(home, /<link rel="canonical" href="https:\/\/calc\.example\/">/);
  assert.match(other, /<link rel="canonical" href="https:\/\/calc\.example\/3d-printing-cost-calculator\/">/);
  assert.match(home, /property="og:image" content="https:\/\/calc\.example\/og\.png"/);
  assert.match(home, /rel="icon" href="\/favicon\.svg"/);
  const robots = await readFile(path.join(outDir, "robots.txt"), "utf8");
  assert.match(robots, /Allow: \//);
  assert.equal(robots.includes("Disallow: /"), false);
  assert.match(robots, /Sitemap: https:\/\/calc\.example\/sitemap\.xml/);
  const og = await readFile(path.join(outDir, "og.png"));
  assert.equal(og.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(og.readUInt32BE(16), 1200);
  assert.equal(og.readUInt32BE(20), 630);
  const icon = await readFile(path.join(outDir, "favicon-32.png"));
  assert.equal(icon.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  const svg = await readFile(path.join(outDir, "favicon.svg"), "utf8");
  assert.equal(svg.includes("<script"), false);
  const config = await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.match(config, /"name": "3d-print-cost-calculator"/);
  assert.match(config, /"NOINDEX": "false"/);
  assert.match(config, /"NOINDEX": "true"/);
  assert.match(config, /"directory": "\.\/dist"/);
  assert.match(config, /"run_worker_first": true/);
});

test("how to use has 3 boxes whose sentences use the field labels", async () => {
  const { home } = await built();
  const how = section(home, "how");
  assert.equal(how.match(/<li>/g).length, 3);
  assert.equal(how.match(/<svg/g).length, 3);
  assert.ok(how.includes(howMaterial("filament")));
  assert.ok(how.includes(HOW_TIME));
  assert.ok(how.includes(HOW_KEEP));
  for (const label of ["Filament", "Resin", "Spool price", "Spool weight", "Print weight", "Print time", "Hours", "Minutes", "Power (W)", "Electricity price", "Copy quote summary", "Print"]) {
    assert.ok(home.includes(label), label);
  }
});

test("the synonym page has its own examples and both pages mention visit counts", async () => {
  const { outDir, home, other } = await built();
  assert.match(home, /href="\/3d-printing-cost-calculator\/">3D Printing Cost Examples</);
  assert.equal(home.includes("Same calculator"), false);
  assert.equal(home.includes('id="worked-examples"'), false);
  assert.ok(home.includes(LEDE));
  assert.ok(other.includes(SYNONYM_LEDE));
  assert.equal(other.includes(LEDE), false);
  assert.ok(other.includes('id="worked-examples"'));
  for (const price of ["$10.67", "$13.23", "$1.06", "$2.31", "$2.29"]) {
    assert.ok(other.includes(price), price);
  }
  for (const id of ["A", "B", "C", "D", "E"]) {
    assert.ok(other.includes(`data-example="${id}"`), id);
    assert.ok(other.includes(`Load example ${id}`), id);
  }
  assert.ok(other.includes("Example D. Resin"));
  assert.match(other, /milliliters/);
  assert.equal(/millilitres|millilitre|litres|litre/i.test(home + other), false);
  assert.ok(home.includes(FAQ_NUMBERS));
  assert.ok(other.includes(FAQ_NUMBERS));
  assert.equal(home.includes("Nothing is uploaded"), false);
  assert.equal(other.includes("Nothing is uploaded"), false);
  assert.equal(home.includes("beacon.min.js"), false);
  const notFound = await readFile(path.join(outDir, "404.html"), "utf8");
  assert.equal(notFound.includes("beacon.min.js"), false);
  const css = await readFile(path.join(outDir, "styles.css"), "utf8");
  assert.match(css, /#price-bar|\.price-bar/);
  assert.match(css, /position:\s*fixed/);
  assert.match(css, /max-width:\s*859px/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.ok(home.includes('id="price-bar"'));
  assert.ok(other.includes('id="price-bar"'));
});

test("CF_BEACON_TOKEN adds the analytics script only when set", async () => {
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-beacon-"));
  await buildSite({ outDir, siteUrl: "https://calc.example", beaconToken: "abc_123" });
  for (const file of [
    "index.html",
    "3d-printing-cost-calculator/index.html",
    "3d-printing-price-calculator/index.html",
    "filament-density-chart/index.html",
    "gridfinity-generator/index.html",
    "stl-repair/index.html",
    "privacy/index.html",
    "about/index.html",
    "404.html",
  ]) {
    const html = await readFile(path.join(outDir, file), "utf8");
    assert.match(html, /src="https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js"/);
    assert.match(html, /data-cf-beacon='\{"token":"abc_123"\}'/);
    assert.equal(/beacon\.min\.js\?/.test(html), false);
  }
  await buildSite({ outDir, siteUrl: "https://calc.example", beaconToken: "" });
  const home = await readFile(path.join(outDir, "index.html"), "utf8");
  assert.equal(home.includes("cloudflareinsights"), false);
});

test("result example is a Before / After table", async () => {
  const { home } = await built();
  const example = section(home, "example");
  assert.match(example, /<th>Before<\/th><th>After<\/th>/);
  assert.match(example, /How pasted text is read/);
  assert.match(example, /\$22\.99/);
  assert.match(example, /1,000/);
  assert.match(example, /5 oz/);
  assert.equal(example.includes("87,4"), false);
  assert.equal(example.includes("NT$"), false);
});

test("selling price and density pages keep the fixed layout and the official words", async () => {
  const { home, other, price, density } = await built();
  assert.equal(price.includes("<form"), false);
  assert.equal(density.includes("<form"), false);
  assert.match(price, /<html lang="en">/);
  assert.match(density, /<html lang="en">/);
  assert.equal(price.includes("hreflang"), false);
  assert.equal(density.includes("hreflang"), false);
  assert.match(price, new RegExp(`<title>${TOOL_PRICE}</title>`));
  assert.match(price, new RegExp(`<h1>${TOOL_PRICE}</h1>`));
  assert.match(price, new RegExp(`<meta name="description" content="${PRICE_DESCRIPTION}">`));
  assert.match(price, new RegExp(`property="og:title" content="${TOOL_PRICE}"`));
  assert.match(price, new RegExp(`property="og:description" content="${PRICE_DESCRIPTION}"`));
  assert.match(price, /property="og:image" content="https:\/\/calc\.example\/og-price\.png"/);
  assert.match(price, /<link rel="canonical" href="https:\/\/calc\.example\/3d-printing-price-calculator\/">/);
  assert.ok(price.includes(PRICE_LEDE));
  assert.ok(price.includes(DISCLAIMER));
  assert.ok(price.includes(PRIVACY));
  assert.equal((price.match(new RegExp(DISCLAIMER.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length >= 1, true);
  for (const step of HOW_PRICE) assert.ok(price.includes(step), step);
  assert.match(price, /id="source-known"[^>]*checked/);
  assert.match(price, />I already know the cost</);
  assert.match(price, />Calculate the cost first</);
  assert.match(price, /<label for="known-cost">Cost<\/label>/);
  assert.match(price, /id="markup-percent"[^>]*value="50"/);
  assert.match(price, /id="margin-percent"[^>]*value="40"/);
  assert.match(price, /<label for="markup-percent">Markup percent<\/label>/);
  assert.match(price, /<label for="margin-percent">Margin percent<\/label>/);
  assert.match(price, /<label for="fee-percent">Fee percent<\/label>/);
  assert.match(price, /<label for="part-count">Number of parts<\/label>/);
  assert.match(price, /Cost 10\.00, markup 50%/);
  assert.match(price, /\$15\.00/);
  assert.match(price, /\$20\.00/);
  assert.equal(/etsy|ebay|shopify|amazon/i.test(price), false);
  assert.equal(/you will earn|you should charge|guaranteed|your margin target/i.test(price), false);
  assert.match(price, /id="copy-result"[^>]*>Copy quote summary</);
  assert.match(price, /id="print-page"[^>]*>Print</);
  assert.match(price, /id="price-bar"/);
  assert.equal((price.match(/mailto:/g) || []).length, 2);
  assert.ok(home.includes(PRICE_ALSO));
  assert.match(other, /href="\/3d-printing-price-calculator\/">3D Printing Price Calculator</);
  assert.match(other, /href="\/filament-density-chart\/">Filament Density Chart</);
  assert.match(home, /href="\/3d-printing-price-calculator\/"/);

  assert.ok(density.includes(`<title>${TOOL_DENSITY_TITLE}</title>`));
  assert.ok(density.includes(`<h1>${TOOL_DENSITY_TITLE}</h1>`));
  assert.notEqual(TOOL_DENSITY_TITLE, TOOL_DENSITY);
  assert.ok(density.includes(`<meta name="description" content="${DENSITY_DESCRIPTION}">`));
  assert.ok(density.includes(`property="og:title" content="${TOOL_DENSITY_TITLE}"`));
  assert.ok(density.includes(`property="og:description" content="${DENSITY_DESCRIPTION}"`));
  assert.match(density, /property="og:image" content="https:\/\/calc\.example\/og-density\.png"/);
  assert.match(density, /<link rel="canonical" href="https:\/\/calc\.example\/filament-density-chart\/">/);
  assert.ok(density.includes(DENSITY_LEDE));
  assert.ok(density.includes(DENSITY_DISCLAIMER));
  assert.ok(density.includes(UNIT_NOTE));
  assert.ok(density.includes(PRIVACY));
  assert.ok(density.includes("This site is not affiliated with these manufacturers."));
  for (const step of HOW_DENSITY) assert.ok(density.includes(step), step);
  assert.match(density, />Use the selected row</);
  assert.match(density, />Enter my own density</);
  assert.match(density, /<label for="volume">Volume<\/label>/);
  assert.match(density, /<label for="weight">Weight<\/label>/);
  assert.match(density, /<option value="in3"[^>]*>in³<\/option>/);
  assert.match(density, /<option value="floz"[^>]*>fl oz<\/option>/);
  assert.match(density, /<option value="oz"[^>]*>oz<\/option>/);
  assert.match(density, /<option value="lb"[^>]*>lb<\/option>/);
  assert.match(density, /name="density-row" value="prusament_pla"[^>]*checked/);
  assert.equal(density.includes('class="nav-toggle"'), false);
  assert.match(density, /aria-label="Tools"/);
  assert.ok(home.includes(FAILURE_HINT));
  assert.equal(FAILURE_HINT.includes("100 is not allowed"), false);
  assert.match(FAILURE_HINT, /0 to 80/);
  for (const name of ["UltiMaker PLA", "UltiMaker PETG", "UltiMaker ABS", "UltiMaker TPU 95A", "UltiMaker Nylon", "UltiMaker PP", "UltiMaker PVA"]) {
    assert.ok(density.includes(name), name);
    assert.equal(density.includes(name.replace("UltiMaker", "Ultimaker")), false, name);
  }
  assert.match(density, /UltiMaker TPU 95A[\s\S]*?ASTM D782/);
  assert.match(density, /20 cm³ at 1\.24 g\/cm³/);
  assert.match(density, /24\.8 g/);
  assert.match(density, /10,000 mm³/);
  assert.match(density, /id="copy-result"[^>]*>Copy result summary</);
  assert.match(density, />Take this result</);
  assert.equal(density.includes("quote"), false);
  assert.equal(density.includes('id="price-bar"'), false);
  assert.equal((density.match(/<a href="https:\/\//g) || []).length, 17);
  assert.match(density, />1\.1</);
  assert.match(density, />1\.10</);
  assert.match(density, /Prusament PA11 Carbon Fiber/);
  assert.match(density, /carbon-fiber filled, not plain nylon/);
  assert.equal(/hips/i.test(density), false);
  assert.equal(/you will earn|you should charge|guaranteed/i.test(density), false);
  assert.equal((density.match(/mailto:/g) || []).length, 2);
  assert.match(density, new RegExp(`href="/">${TOOL_HOME}</a>`));
  assert.match(density, new RegExp(`href="/3d-printing-price-calculator/">${TOOL_PRICE}</a>`));
  const priceJs = await readFile(new URL("../src/price-app.js", import.meta.url), "utf8");
  const densityJs = await readFile(new URL("../src/density-app.js", import.meta.url), "utf8");
  for (const source of [priceJs, densityJs]) {
    assert.match(source, /Copying…/);
    assert.match(source, /Printing…/);
    assert.match(source, /Resetting…/);
    assert.equal(/\bfetch\s*\(/.test(source), false);
  }
});
