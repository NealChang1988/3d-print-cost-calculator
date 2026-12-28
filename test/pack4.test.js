/**
 * Pack 4 acceptance checks. Site-specific numbers and routes live here.
 * Generic checks live in gate-checks-proposed/ and are run from the browser test.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { parseQuantity } from "../src/calc.js";
import { ensureStamp, onUnitChanged } from "../src/fields.js";
import { parseResultParams } from "../src/params.js";
import { formatQty, GRAMS_PER_OZ } from "../src/units.js";
import { buildSite } from "../scripts/build.js";
import { check as footerCheck } from "../gate-checks-proposed/footer-privacy-about.mjs";
import { check as shareCheck } from "../gate-checks-proposed/share-groups.mjs";
import { check as savedCheck } from "../gate-checks-proposed/saved-settings-manifest.mjs";
import { check as resultCheck } from "../gate-checks-proposed/result-on-first-load.mjs";
import { check as floorCheck } from "../gate-checks-proposed/type-and-tap-floor.mjs";
import { check as navCheck } from "../gate-checks-proposed/tools-one-tap.mjs";
import { check as pressedCheck } from "../gate-checks-proposed/pressed-toggle-style.mjs";

const CHROME = [
  process.env.CHROME_PATH,
  "/usr/local/bin/google-chrome",
  "/usr/bin/google-chrome",
].find((candidate) => candidate && existsSync(candidate));

const TOOL_PATHS = [
  "/",
  "/3d-printing-cost-calculator/",
  "/3d-printing-price-calculator/",
  "/filament-density-chart/",
];

test("item 1 privacy and about pages are real, indexed, and footered", async () => {
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-pack4-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const privacy = await readFile(path.join(outDir, "privacy", "index.html"), "utf8");
  const about = await readFile(path.join(outDir, "about", "index.html"), "utf8");
  const sitemap = await readFile(path.join(outDir, "sitemap.xml"), "utf8");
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
  for (const html of [privacy, about]) {
    assert.match(html, /<html lang="en">/);
    assert.match(html, /<footer>/);
    assert.match(html, /href="\/privacy\/"/);
    assert.match(html, /href="\/about\/"/);
    assert.match(html, /mailto:alan\.chang198807@gmail\.com/);
    assert.match(html, /rel="canonical"/);
    assert.equal(html.includes("noindex"), false);
    assert.equal(html.includes("<form"), false);
  }
  assert.match(privacy, /this browser/i);
  assert.match(privacy, /not uploaded/i);
  assert.match(privacy, /Reset defaults/);
  assert.match(privacy, /Google AdSense/);
  assert.match(privacy, /cookies/i);
  assert.match(about, /3D Printing Price Calculator/);
  assert.match(about, /Filament Density Chart/);
  assert.match(about, /not financial, tax, or legal advice/i);
  const pages = [
    "index.html",
    "3d-printing-cost-calculator/index.html",
    "3d-printing-price-calculator/index.html",
    "filament-density-chart/index.html",
    "gridfinity-generator/index.html",
    "stl-repair/index.html",
    "privacy/index.html",
    "about/index.html",
    "404.html",
  ];
  for (const file of pages) {
    const html = await readFile(path.join(outDir, file), "utf8");
    assert.match(html, /<footer>/, file);
    assert.match(html, /mailto:alan\.chang198807@gmail\.com/, file);
    assert.match(html, /href="\/privacy\/"/, file);
    assert.match(html, /href="\/about\/"/, file);
  }
  await rm(outDir, { recursive: true, force: true });
});

test("item 2 share groups and per-page preview images", async () => {
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-pack4-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const pages = {
    "index.html": "https://calc.example/og.png",
    "3d-printing-cost-calculator/index.html": "https://calc.example/og-printing-cost.png",
    "3d-printing-price-calculator/index.html": "https://calc.example/og-price.png",
    "filament-density-chart/index.html": "https://calc.example/og-density.png",
    "privacy/index.html": "https://calc.example/og.png",
    "about/index.html": "https://calc.example/og.png",
    "404.html": "https://calc.example/og.png",
  };
  for (const [file, image] of Object.entries(pages)) {
    const html = await readFile(path.join(outDir, file), "utf8");
    assert.match(html, /property="og:title"/, file);
    assert.match(html, /property="og:description"/, file);
    assert.match(html, /property="og:url"/, file);
    assert.match(html, /property="og:type"/, file);
    assert.match(html, new RegExp(`property="og:image" content="${image.replace(/\//g, "\\/")}"`), file);
    assert.match(html, /property="og:image:width" content="1200"/, file);
    assert.match(html, /property="og:image:height" content="630"/, file);
    assert.match(html, /name="twitter:card" content="summary_large_image"/, file);
    assert.match(html, /name="twitter:title"/, file);
    assert.match(html, /name="twitter:description"/, file);
    assert.match(html, /name="twitter:image"/, file);
    const toolFile = file === "index.html" || TOOL_PATHS.some((route) => route !== "/" && file.startsWith(route.slice(1)));
    if (toolFile) {
      if (file.startsWith("filament-density-chart/")) {
        assert.match(html, />Take this result</, file);
        assert.match(html, />Copy result summary</, file);
        assert.equal(html.includes("quote"), false, file);
      } else {
        assert.match(html, />Take this quote</, file);
        assert.match(html, />Copy quote summary</, file);
      }
      assert.match(html, />Recommend this tool</, file);
      assert.match(html, />Copy result link</, file);
      assert.match(html, /reddit\.com\/submit\?url=/, file);
      assert.match(html, /x\.com\/intent\/post\?url=/, file);
      assert.match(html, /rel="noopener noreferrer"/, file);
    }
  }
  for (const name of ["og.png", "og-printing-cost.png", "og-price.png", "og-density.png"]) {
    const png = await readFile(path.join(outDir, name));
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", name);
    assert.equal(png.readUInt32BE(16), 1200, name);
    assert.equal(png.readUInt32BE(20), 630, name);
    assert.ok(png.length <= 150 * 1024, `${name} is ${png.length} bytes`);
  }
  const home = await readFile(path.join(outDir, "index.html"), "utf8");
  assert.equal(home.includes("beforeinstallprompt"), false);
  await rm(outDir, { recursive: true, force: true });
});

test("item 3 manifest is linked and valid, with no install prompt", async () => {
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-pack4-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const manifest = JSON.parse(await readFile(path.join(outDir, "manifest.webmanifest"), "utf8"));
  assert.equal(manifest.name, "3D Print Cost Calculator");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.display, "standalone");
  const sizes = manifest.icons.map((icon) => icon.sizes);
  assert.ok(sizes.includes("192x192"));
  assert.ok(sizes.includes("512x512"));
  assert.ok(manifest.icons.some((icon) => String(icon.purpose || "").includes("maskable")));
  for (const icon of manifest.icons) {
    const file = icon.src.replace(/^\//, "");
    assert.equal(existsSync(path.join(outDir, file)), true, file);
  }
  assert.equal(existsSync(path.join(outDir, "apple-touch-icon.png")), true);
  const home = await readFile(path.join(outDir, "index.html"), "utf8");
  assert.match(home, /rel="manifest"/);
  assert.match(home, /rel="apple-touch-icon"/);
  assert.match(home, /Reset defaults/);
  assert.match(home, /saved on this device/);
  const js = [
    "src/app.js",
    "src/price-app.js",
    "src/density-app.js",
    "src/ui.js",
    "src/store.js",
  ];
  let blob = home;
  for (const file of js) {
    if (existsSync(new URL(`../${file}`, import.meta.url))) {
      blob += await readFile(new URL(`../${file}`, import.meta.url), "utf8");
    }
  }
  assert.equal(blob.includes("beforeinstallprompt"), false);
  await rm(outDir, { recursive: true, force: true });
});

test("extra waste and pasted amounts survive a unit change and a result link", () => {
  const waste = { value: "0.5", dataset: {} };
  ensureStamp(waste, "oz", "weight");
  onUnitChanged(waste, "oz", "g", "weight");
  assert.equal(waste.value, formatQty(0.5 * GRAMS_PER_OZ));
  assert.ok(Math.abs(Number(waste.dataset.base) - 0.5 * GRAMS_PER_OZ) < 1e-9);

  const parsed = parseResultParams("?price=%2422.99&use=3%20oz&useu=oz&kwh=0.16", "cost");
  assert.equal(parsed.price, "$22.99");
  assert.equal(parsed.use, "3 oz");
  assert.equal(parsed.useu, "oz");
  const ignored = parseResultParams("?price=abc&use=zzz&pkgb=nope", "cost");
  assert.equal(ignored.price, undefined);
  assert.equal(ignored.use, undefined);
  assert.equal(ignored.pkgb, undefined);
});

test("item 5 accepts US units and a fresh page defaults to them", async () => {
  const ounces = parseQuantity("3 oz", "weight");
  assert.equal(ounces.ok, true);
  assert.equal(ounces.unit, "oz");
  const pounds = parseQuantity("1.5 lb", "weight");
  assert.equal(pounds.ok, true);
  assert.equal(pounds.unit, "lb");
  const fluid = parseQuantity("12 fl oz", "volume");
  assert.equal(fluid.ok, true);
  assert.equal(fluid.unit, "floz");
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-pack4-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const home = await readFile(path.join(outDir, "index.html"), "utf8");
  assert.match(home, /id="units-us"/);
  assert.match(home, /id="units-metric"/);
  assert.match(home, /value="lb"/);
  assert.match(home, /value="oz"/);
  assert.equal(/value="kg" selected/.test(home), false);
  await rm(outDir, { recursive: true, force: true });
});

function serve(root) {
  const server = createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    let pathname = decodeURIComponent(url.pathname);
    const filePath = path.normalize(path.join(root, pathname));
    if (!filePath.startsWith(root)) {
      res.writeHead(403);
      res.end();
      return;
    }
    const candidates = pathname.endsWith("/")
      ? [path.join(filePath, "index.html")]
      : [filePath, path.join(filePath, "index.html")];
    const file = candidates.find((candidate) => existsSync(candidate) && candidate.startsWith(root));
    const types = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".svg": "image/svg+xml",
      ".png": "image/png",
      ".txt": "text/plain; charset=utf-8",
      ".xml": "application/xml",
      ".webmanifest": "application/manifest+json",
    };
    const send = (status, body, type) => {
      res.writeHead(status, { "content-type": type });
      res.end(body);
    };
    const target = file || path.join(root, "404.html");
    readFile(target).then((body) => {
      send(file ? 200 : 404, body, types[path.extname(target)] || "application/octet-stream");
    }).catch(() => send(404, "not found", "text/plain; charset=utf-8"));
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function cdp(ws) {
  let next = 0;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    }
  });
  return {
    send(method, params = {}) {
      const id = ++next;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
  };
}

async function evaluate(client, expression) {
  const result = await client.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    const details = result.exceptionDetails;
    throw new Error(details.exception?.description || details.text || JSON.stringify(details));
  }
  return result.result.value;
}

function pageApi(client) {
  return {
    evaluate(fn, arg) {
      const argSource = arg === undefined ? "" : JSON.stringify(arg);
      return evaluate(client, `(${fn})(${argSource})`);
    },
  };
}

async function openPage(port, width, height) {
  let response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`);
  if (!response.ok) response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
  if (!response.ok) throw new Error(`Unable to open a Chrome tab (${response.status})`);
  const target = await response.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", () => reject(new Error("Chrome DevTools socket failed")));
  });
  const client = cdp(ws);
  await client.send("Page.enable");
  await client.send("Runtime.enable");
  await client.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 800,
  });
  return { ws, client };
}

async function goto(client, url) {
  await client.send("Page.navigate", { url });
  for (let i = 0; i < 50; i += 1) {
    const ready = await evaluate(client, "document.readyState === 'complete' && !!document.body");
    if (ready) {
      await evaluate(client, "new Promise((resolve) => setTimeout(resolve, 40))");
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Page did not load: ${url}`);
}

async function waitJson(url) {
  for (let i = 0; i < 50; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch {
      /* chrome still starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

test("items 1 to 7 hold in the browser on a fresh profile", { timeout: 180000 }, async () => {
  assert.ok(CHROME, "Chrome is required");
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-pack4-"));
  const profile = await mkdtemp(path.join(tmpdir(), "3dprint-chrome-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const server = await serve(outDir);
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const debugPort = 9600 + Math.floor(Math.random() * 300);
  const chrome = spawn(CHROME, [
    "--headless=new",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-gpu",
    `--remote-debugging-port=${debugPort}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${profile}`,
    "about:blank",
  ], { stdio: "ignore" });

  try {
    await waitJson(`http://127.0.0.1:${debugPort}/json/version`);
    const mobile = await openPage(debugPort, 375, 812);
    const page = pageApi(mobile.client);

    async function fresh(pathname) {
      await goto(mobile.client, `${origin}${pathname}`);
      await evaluate(mobile.client, "localStorage.clear(); sessionStorage.clear();");
      await goto(mobile.client, `${origin}${pathname}`);
    }

    await fresh("/");
    const home = await evaluate(mobile.client, `(() => ({
      text: document.body.innerText,
      unit: document.getElementById("package-unit") ? document.getElementById("package-unit").value : "",
      us: document.getElementById("units-us") ? document.getElementById("units-us").getAttribute("aria-pressed") : "",
      currency: document.getElementById("currency") ? document.getElementById("currency").value : "",
      bar: document.getElementById("price-bar") ? document.getElementById("price-bar").textContent : "",
      h1: document.querySelector("h1").getBoundingClientRect().bottom,
      lede: document.querySelector(".lede").getBoundingClientRect().bottom,
      material: document.getElementById("mode-filament").getBoundingClientRect().bottom,
      price: document.getElementById("material-price").getBoundingClientRect().bottom,
      navLabel: document.querySelector("nav") ? document.querySelector("nav").getAttribute("aria-label") : "",
      toggle: document.querySelector(".nav-toggle"),
      links: [...document.querySelectorAll('nav[aria-label="Tools"] a')].map((a) => ({
        text: a.textContent.trim(),
        current: a.getAttribute("aria-current"),
        top: a.getBoundingClientRect().top,
        height: a.getBoundingClientRect().height,
      })),
    }))()`);
    assert.match(home.text, /\$7\.11/);
    assert.match(home.text, /\$10\.67/);
    const readAs = await evaluate(mobile.client, `document.getElementById("result-body").innerText`);
    assert.match(readAs, /3\.083 oz/);
    assert.match(readAs, /2\.205 lb/);
    assert.equal(readAs.includes("87.4 g"), false);
    assert.equal(readAs.includes("1000 g"), false);
    const pressedLook = await evaluate(mobile.client, `(() => {
      const on = getComputedStyle(document.getElementById("units-us"));
      const off = getComputedStyle(document.getElementById("units-metric"));
      return { on: on.backgroundColor, off: off.backgroundColor, onColor: on.color, offColor: off.color };
    })()`);
    assert.notEqual(pressedLook.on, pressedLook.off);
    assert.notEqual(pressedLook.onColor, pressedLook.offColor);
    assert.deepEqual(await pressedCheck(page, { toolPage: true }), []);
    assert.match(home.bar, /\$7\.11/);
    assert.match(home.bar, /\$10\.67/);
    assert.equal(home.unit, "lb");
    assert.equal(home.us, "true");
    assert.equal(home.currency, "USD");
    assert.equal(home.navLabel, "Tools");
    assert.equal(home.toggle, null);
    assert.equal(home.links.length, 6);
    assert.ok(home.links.every((link) => link.height >= 44 && link.top >= 0 && link.top < 812));
    assert.equal(home.links.filter((link) => link.current === "page").length, 1);
    assert.ok(home.h1 > 0 && home.h1 < 812);
    assert.ok(home.lede > 0 && home.lede < 812);
    assert.ok(home.material > 0 && home.material < 812);
    assert.ok(home.price > 0 && home.price < 812);
    assert.deepEqual(await footerCheck(page), []);
    assert.deepEqual(await shareCheck(page, { toolPage: true }), []);
    assert.deepEqual(await savedCheck(page, { toolPage: true }), []);
    assert.deepEqual(await resultCheck(page, { toolPage: true }), []);
    assert.deepEqual(await floorCheck(page), []);
    assert.deepEqual(await navCheck(page), []);

    const cleared = await evaluate(mobile.client, `(() => {
      document.getElementById("clear-refill").click();
      const sample = document.getElementById("load-sample");
      return {
        usage: document.getElementById("usage-amount").value,
        price: document.getElementById("material-price").value,
        body: document.getElementById("result-body").textContent,
        sampleHidden: sample.hidden,
        clearHidden: document.getElementById("clear-refill").hidden,
      };
    })()`);
    assert.equal(cleared.usage, "");
    assert.equal(cleared.price, "22.99");
    assert.match(cleared.body, /Nothing is calculated/);
    assert.equal(cleared.sampleHidden, false);
    assert.equal(cleared.clearHidden, true);

    await evaluate(mobile.client, `document.getElementById("load-sample").click()`);
    const restored = await evaluate(mobile.client, `({
      usage: document.getElementById("usage-amount").value,
      body: document.getElementById("result-body").textContent,
      sampleHidden: document.getElementById("load-sample").hidden,
    })`);
    assert.notEqual(restored.usage, "");
    assert.match(restored.body, /\$10\.67/);
    assert.equal(restored.sampleHidden, true);

    await evaluate(mobile.client, `document.getElementById("units-metric").click()`);
    const metric = await evaluate(mobile.client, `({
      unit: document.getElementById("package-unit").value,
      pressed: document.getElementById("units-metric").getAttribute("aria-pressed"),
      body: document.getElementById("result-body").textContent,
    })`);
    assert.equal(metric.unit, "kg");
    assert.equal(metric.pressed, "true");
    assert.match(metric.body, /\$7\.11/);
    assert.match(metric.body, /\$10\.67/);
    await goto(mobile.client, `${origin}/`);
    const remembered = await evaluate(mobile.client, `({
      pressed: document.getElementById("units-metric").getAttribute("aria-pressed"),
      unit: document.getElementById("package-unit").value,
      body: document.getElementById("result-body").textContent,
    })`);
    assert.equal(remembered.pressed, "true");
    assert.equal(remembered.unit, "kg");
    assert.match(remembered.body, /\$10\.67/);

    await evaluate(mobile.client, `(() => {
      const labor = document.getElementById("labor-minutes");
      labor.value = "42";
      labor.dispatchEvent(new Event("input", { bubbles: true }));
      const power = document.getElementById("electricity");
      power.value = "0.33";
      power.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await goto(mobile.client, `${origin}/`);
    const kept = await evaluate(mobile.client, `({
      labor: document.getElementById("labor-minutes").value,
      electricity: document.getElementById("electricity").value,
    })`);
    assert.equal(kept.labor, "42");
    assert.equal(kept.electricity, "0.33");

    await evaluate(mobile.client, `document.getElementById("reset-defaults").click()`);
    const defaults = await evaluate(mobile.client, `({
      unit: document.getElementById("package-unit").value,
      us: document.getElementById("units-us").getAttribute("aria-pressed"),
      currency: document.getElementById("currency").value,
      electricity: document.getElementById("electricity").value,
      labor: document.getElementById("labor-minutes").value,
      body: document.getElementById("result-body").textContent,
      stored: Object.keys(localStorage).filter((key) => key.startsWith("3dprint.") && localStorage.getItem(key).includes("0.33")).length,
    })`);
    assert.equal(defaults.unit, "lb");
    assert.equal(defaults.us, "true");
    assert.equal(defaults.currency, "USD");
    assert.equal(defaults.electricity, "0.16");
    assert.equal(defaults.labor, "15");
    assert.match(defaults.body, /\$7\.11/);
    assert.equal(defaults.stored, 0);

    await evaluate(mobile.client, `(() => {
      window.__copied = "";
      if (!navigator.clipboard) navigator.clipboard = {};
      navigator.clipboard.writeText = (text) => { window.__copied = text; return Promise.resolve(); };
      document.getElementById("copy-result").click();
    })()`);
    await evaluate(mobile.client, "new Promise((resolve) => setTimeout(resolve, 80))");
    const quote = await evaluate(mobile.client, "window.__copied");
    assert.match(quote, /\$10\.67/);
    assert.match(quote, /\$7\.11/);
    const quoteLines = quote.trim().split("\n");
    assert.match(quoteLines[quoteLines.length - 1], /^https?:\/\/\S+$/);
    assert.match(quoteLines[quoteLines.length - 1], /\?/);

    await evaluate(mobile.client, `document.getElementById("copy-link").click()`);
    await evaluate(mobile.client, "new Promise((resolve) => setTimeout(resolve, 80))");
    const link = await evaluate(mobile.client, "window.__copied");
    assert.match(link, /^https?:\/\/\S+\?\S+$/);
    const reopened = new URL(link);
    await goto(mobile.client, `${origin}${reopened.pathname}${reopened.search}`);
    const again = await evaluate(mobile.client, `document.getElementById("result-body").textContent`);
    assert.match(again, /\$7\.11/);
    assert.match(again, /\$10\.67/);

    const recommend = await evaluate(mobile.client, `[...document.querySelectorAll("#share-email, #share-reddit, #share-x")].map((a) => a.getAttribute("href"))`);
    for (const href of recommend) {
      assert.equal(href.includes("87.4"), false, href);
      assert.equal(href.includes("22.99"), false, href);
    }
    const emailBody = decodeURIComponent(recommend[0].split("body=")[1] || "");
    assert.equal(emailBody.includes("?"), false);

    await evaluate(mobile.client, `location.href = ${JSON.stringify(`${origin}/?pkg=abc&mode=sideways&sys=nope&use=zzz`)}`);
    await evaluate(mobile.client, "new Promise((resolve) => setTimeout(resolve, 200))");
    const invalid = await evaluate(mobile.client, `document.body.innerText`);
    assert.equal(invalid.includes("NaN"), false);

    await fresh("/3d-printing-price-calculator/");
    const pricePos = await evaluate(mobile.client, `(() => {
      const box = (id) => document.getElementById(id).getBoundingClientRect();
      const markup = document.querySelector("#price-markup");
      const margin = document.querySelector("#price-margin");
      const markupLabel = markup ? markup.parentElement.querySelector("span").getBoundingClientRect() : null;
      const marginLabel = margin ? margin.parentElement.querySelector("span").getBoundingClientRect() : null;
      return {
        source: box("source-known").bottom,
        input: box("material-price").bottom,
        height: window.innerHeight,
        markupBelow: markup && markupLabel ? markup.getBoundingClientRect().top >= markupLabel.bottom - 1 : false,
        marginBelow: margin && marginLabel ? margin.getBoundingClientRect().top >= marginLabel.bottom - 1 : false,
      };
    })()`);
    assert.ok(pricePos.source <= pricePos.height, JSON.stringify(pricePos));
    assert.ok(pricePos.input <= pricePos.height, JSON.stringify(pricePos));
    assert.equal(pricePos.markupBelow, true);
    assert.equal(pricePos.marginBelow, true);
    const price = await evaluate(mobile.client, `document.getElementById("result-body").textContent`);
    assert.match(price, /\$7\.11/);
    assert.match(price, /\$10\.67/);
    assert.match(price, /\$11\.85/);
    await evaluate(mobile.client, `(() => {
      window.__copied = "";
      window.__clicks = 0;
      if (!navigator.clipboard) navigator.clipboard = {};
      navigator.clipboard.writeText = (text) => { window.__copied = text; return Promise.resolve(); };
      document.getElementById("copy-result").addEventListener("click", () => { window.__clicks += 1; });
      const margin = document.getElementById("margin-percent");
      margin.focus();
      margin.setSelectionRange(0, margin.value.length);
    })()`);
    await mobile.client.send("Input.insertText", { text: "35" });
    const copyBox = await evaluate(mobile.client, `(() => {
      const margin = document.getElementById("margin-percent");
      const button = document.getElementById("copy-result");
      const top = button.getBoundingClientRect().top + window.scrollY;
      window.scrollTo(0, Math.max(0, top - 24));
      const rect = button.getBoundingClientRect();
      return {
        value: margin.value,
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
        top: rect.top,
      };
    })()`);
    assert.equal(copyBox.value, "35");
    await mobile.client.send("Input.dispatchMouseEvent", {
      type: "mousePressed", x: copyBox.x, y: copyBox.y, button: "left", clickCount: 1,
    });
    await mobile.client.send("Input.dispatchMouseEvent", {
      type: "mouseReleased", x: copyBox.x, y: copyBox.y, button: "left", clickCount: 1,
    });
    await evaluate(mobile.client, "new Promise((resolve) => setTimeout(resolve, 80))");
    const once = await evaluate(mobile.client, "window.__copied || ''");
    const clicks = await evaluate(mobile.client, "window.__clicks || 0");
    assert.equal(clicks, 1, `first copy click missed (clicks=${clicks}, box=${JSON.stringify(copyBox)})`);
    assert.match(once, /35\/100/);
    await fresh("/");
    await evaluate(mobile.client, `(() => {
      const labor = document.getElementById("labor-minutes");
      labor.value = "42";
      labor.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await goto(mobile.client, `${origin}/3d-printing-price-calculator/`);
    const sharedLabor = await evaluate(mobile.client, `document.getElementById("labor-minutes").value`);
    assert.equal(sharedLabor, "42");
    assert.deepEqual(await floorCheck(page), []);
    assert.deepEqual(await navCheck(page), []);

    await fresh("/filament-density-chart/");
    const density = await evaluate(mobile.client, `({
      body: document.getElementById("result-body").textContent,
      volumeUnit: document.getElementById("volume-unit").value,
    })`);
    assert.match(density.body, /24\.8 g/);
    assert.equal(density.volumeUnit, "in3");
    assert.deepEqual(await resultCheck(page, { toolPage: true }), []);
    assert.deepEqual(await floorCheck(page), []);

    await evaluate(mobile.client, `document.getElementById("units-metric").click()`);
    const densityMetric = await evaluate(mobile.client, `({
      unit: document.getElementById("volume-unit").value,
      body: document.getElementById("result-body").textContent,
    })`);
    assert.equal(densityMetric.unit, "cm3");
    assert.match(densityMetric.body, /24\.8 g/);
    await goto(mobile.client, `${origin}/`);
    const sharedUnits = await evaluate(mobile.client, `({
      pressed: document.getElementById("units-metric").getAttribute("aria-pressed"),
      unit: document.getElementById("package-unit").value,
    })`);
    assert.equal(sharedUnits.pressed, "true");
    assert.equal(sharedUnits.unit, "kg");
    await goto(mobile.client, `${origin}/filament-density-chart/`);
    const densityStill = await evaluate(mobile.client, `document.getElementById("units-metric").getAttribute("aria-pressed")`);
    assert.equal(densityStill, "true");

    await fresh("/3d-printing-cost-calculator/");
    const examples = await evaluate(mobile.client, `(() => {
      const out = [];
      const buttons = [...document.querySelectorAll(".load-example")];
      for (const button of buttons) {
        button.click();
        out.push(document.getElementById("result-body").textContent);
      }
      return out.join("\\n---\\n");
    })()`);
    for (const money of ["$10.67", "$13.23", "$1.06", "$2.31", "$2.29"]) {
      assert.match(examples, new RegExp(money.replace("$", "\\$")));
    }

    for (const pathname of ["/privacy/", "/about/", "/no-such-page"]) {
      await goto(mobile.client, `${origin}${pathname}`);
      assert.deepEqual(await footerCheck(page), [], pathname);
      assert.deepEqual(await floorCheck(page), [], pathname);
      assert.deepEqual(await navCheck(page), [], pathname);
    }

    const desktop = await openPage(debugPort, 1280, 800);
    const desktopPage = pageApi(desktop.client);
    await goto(desktop.client, `${origin}/`);
    const row = await evaluate(desktop.client, `(() => {
      const links = [...document.querySelectorAll('nav[aria-label="Tools"] a')];
      const tops = links.map((link) => link.getBoundingClientRect().top);
      return {
        tops,
        height: links.map((link) => link.getBoundingClientRect().height),
        scroll: document.documentElement.scrollWidth,
        client: document.documentElement.clientWidth,
        text: Math.min(...links.map((link) => parseFloat(getComputedStyle(link).fontSize))),
      };
    })()`);
    assert.ok(new Set(row.tops.map((top) => Math.round(top))).size >= 1);
    assert.ok(row.height.every((height) => height >= 44));
    assert.ok(row.text >= 16);
    assert.ok(row.scroll <= row.client + 1);
    assert.deepEqual(await floorCheck(desktopPage), []);
    mobile.ws.close();
    desktop.ws.close();
  } finally {
    try { chrome.kill("SIGKILL"); } catch { /* already exited */ }
    await new Promise((resolve) => setTimeout(resolve, 200));
    await new Promise((resolve) => server.close(resolve));
    await rm(outDir, { recursive: true, force: true }).catch(() => {});
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
});
