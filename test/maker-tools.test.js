// @ts-nocheck
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { buildSite } from "../scripts/build.js";
import { GRIDFINITY_DEFAULTS, exportGridfinityStl, gridfinityReport, validateGridfinity, write3mf } from "../src/gridfinity.js";
import { parseStl, triangleCount } from "../src/mesh.js";
import { diagnoseMesh, rejectStlFile, repairAndReport, sampleBrokenCube } from "../src/stl-repair-core.js";
import { listZipNames, readZipFile } from "../src/zip.js";
import { writeBinaryStl } from "../src/mesh.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function visibleWords(html) {
  const text = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.split(" ").filter(Boolean);
}

function jsonLdBlocks(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
}

function faqCount(html) {
  const match = String(html).match(/<section class="faq"[^>]*>[\s\S]*?<\/section>/);
  if (!match) return 0;
  return (match[0].match(/<h3>/g) || []).length;
}

test("Gridfinity 2x2x3U bin matches the hand-calc size, volume, STL, and 3MF", () => {
  const report = gridfinityReport({
    ...GRIDFINITY_DEFAULTS,
    type: "bin",
    gridX: 2,
    gridY: 2,
    heightU: 3,
    wall: 1.2,
    lip: true,
    magnets: false,
    material: "PLA",
  });
  assert.equal(report.ok, true, report.errors && report.errors.join(" "));
  assert.equal(report.widthMm, 83.5);
  assert.equal(report.depthMm, 83.5);
  assert.ok(Math.abs(report.heightMm - 25.4) < 0.05, String(report.heightMm));
  assert.ok(report.metrics.bbox.x === 83.5 && report.metrics.bbox.y === 83.5);
  assert.ok(Math.abs(report.metrics.bbox.z - 25.4) < 0.05, String(report.metrics.bbox.z));
  const boxVol = (report.metrics.bbox.x * report.metrics.bbox.y * report.metrics.bbox.z) / 1000;
  assert.ok(report.metrics.triangles > 100, String(report.metrics.triangles));
  assert.ok(report.volumeCm3 < 0.45 * boxVol, `${report.volumeCm3} vs ${boxVol}`);
  assert.ok(report.signedVolumeMm3 > 0, String(report.signedVolumeMm3));
  assert.equal(report.metrics.openEdges, 0);
  assert.equal(report.metrics.nonManifold, 0);
  assert.equal(report.metrics.watertight, true);

  const stl = exportGridfinityStl(report.mesh);
  const count = new DataView(stl.buffer, stl.byteOffset, stl.byteLength).getUint32(80, true);
  assert.equal(stl.length, 84 + 50 * count);
  assert.equal(count, triangleCount(report.mesh));
  const parsed = parseStl(stl);
  const again = diagnoseMesh(parsed);
  assert.equal(again.openEdges, 0);
  assert.equal(again.watertight, true);

  const mf = write3mf(report.mesh, "Gridfinity");
  const names = listZipNames(mf).map((row) => row.name);
  assert.ok(names.includes("[Content_Types].xml"));
  assert.ok(names.includes("_rels/.rels"));
  assert.ok(names.includes("3D/3dmodel.model"));
  const model = new TextDecoder().decode(readZipFile(mf, "3D/3dmodel.model"));
  assert.match(model, /unit="millimeter"/);
  assert.match(model, /<vertex /);
  assert.match(model, /<triangle /);
});

function assertWatertight(report, label) {
  assert.equal(report.ok, true, label);
  assert.equal(report.metrics.openEdges, 0, label);
  assert.equal(report.metrics.nonManifold, 0, label);
  assert.ok(report.signedVolumeMm3 > 0, label);
  assert.ok(report.volumeCm3 > 0, label);
}

test("Gridfinity baseplate is a hollow 84 mm frame and stays watertight", () => {
  const report = gridfinityReport({ ...GRIDFINITY_DEFAULTS, type: "baseplate", gridX: 2, gridY: 2 });
  assertWatertight(report, "baseplate");
  assert.equal(report.widthMm, 84);
  assert.equal(report.depthMm, 84);
  assert.equal(report.metrics.bbox.x, 84);
  assert.equal(report.metrics.bbox.y, 84);
  const boxVol = (report.metrics.bbox.x * report.metrics.bbox.y * report.metrics.bbox.z) / 1000;
  assert.ok(report.volumeCm3 < 0.55 * boxVol, `${report.volumeCm3} vs ${boxVol}`);
});

test("Gridfinity parameter changes alter the mesh and stay watertight", () => {
  const base = gridfinityReport({ ...GRIDFINITY_DEFAULTS });
  assertWatertight(base, "default");
  const variants = [
    ["baseplate", { type: "baseplate" }],
    ["wall", { wall: 2.4 }],
    ["dividers", { divX: 1, divY: 1 }],
    ["lip", { lip: false }],
    ["label", { label: true }],
    ["magnets", { magnets: true }],
  ];
  for (const [label, patch] of variants) {
    const report = gridfinityReport({ ...GRIDFINITY_DEFAULTS, ...patch });
    assertWatertight(report, label);
    const changed = report.metrics.triangles !== base.metrics.triangles || Math.abs(report.volumeCm3 - base.volumeCm3) > 0.05;
    assert.equal(changed, true, label);
  }
});

test("Gridfinity rejects a grid above 8x8 and a height above 12U", () => {
  const wide = validateGridfinity({ ...GRIDFINITY_DEFAULTS, gridX: 9, gridY: 2 });
  assert.equal(wide.ok, false);
  assert.match(wide.errors.join(" "), /8/);
  const tall = validateGridfinity({ ...GRIDFINITY_DEFAULTS, heightU: 13 });
  assert.equal(tall.ok, false);
  assert.match(tall.errors.join(" "), /12U/);
});

test("Gridfinity rejects decimal Grid X, Grid Y, and Height U instead of rounding", () => {
  for (const patch of [{ gridX: "2.5" }, { gridY: 2.5 }, { heightU: "3.5" }]) {
    const checked = validateGridfinity({ ...GRIDFINITY_DEFAULTS, ...patch });
    assert.equal(checked.ok, false, JSON.stringify(patch));
    assert.match(checked.errors.join(" "), /whole number/);
  }
  const whole = validateGridfinity({ ...GRIDFINITY_DEFAULTS, gridX: "2", gridY: "2", heightU: "3" });
  assert.equal(whole.ok, true, whole.errors.join(" "));
});

test("Gridfinity guide copy matches the hollow stepped-feet volume and PLA weight", async () => {
  const report = gridfinityReport({ ...GRIDFINITY_DEFAULTS });
  assert.equal(report.volumeCm3.toFixed(2), "45.51");
  assert.equal(report.weightG.toFixed(2), "56.43");
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-gf-copy-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const html = await readFile(path.join(outDir, "gridfinity-generator", "index.html"), "utf8");
  assert.match(html, /45\.51 cm³/);
  assert.match(html, /56\.43 g/);
  assert.equal(html.includes("23 cm³"), false);
  assert.equal(html.includes("29 g"), false);
  await rm(outDir, { recursive: true, force: true });
});

test("STL repair sample cube goes from 10 triangles and 4 open edges to a watertight 8 cm³ solid", () => {
  const sample = sampleBrokenCube();
  const before = diagnoseMesh(sample);
  assert.equal(before.triangles, 10);
  assert.equal(before.openEdges, 4);
  assert.equal(before.watertight, false);
  const result = repairAndReport(sample, {}, "mm", "PLA");
  assert.equal(result.after.triangles, 12);
  assert.equal(result.after.openEdges, 0);
  assert.equal(result.after.watertight, true);
  assert.equal(Number(result.after.bbox.x.toFixed(1)), 20);
  assert.equal(Number(result.after.bbox.y.toFixed(1)), 20);
  assert.equal(Number(result.after.bbox.z.toFixed(1)), 20);
  assert.equal(Number(result.after.volumeCm3.toFixed(2)), 8);
  assert.equal(Number(result.weightG.toFixed(2)), 9.92);
  const stl = writeBinaryStl(result.repaired);
  assert.equal(stl.length, 84 + 50 * 12);
});

test("STL repair rejects non-STL files and files over 50 MB", () => {
  assert.match(rejectStlFile({ name: "part.obj", size: 1200 }), /stl/i);
  assert.match(rejectStlFile({ name: "part.stl", size: 0 }), /empty/i);
  assert.match(rejectStlFile({ name: "part.stl", size: 50 * 1024 * 1024 + 1 }), /50 MB/);
});

test("new maker pages have WebApplication JSON-LD, 800 words, 5 FAQs, and no forbidden schema", async () => {
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-maker-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  for (const file of ["gridfinity-generator/index.html", "stl-repair/index.html"]) {
    const html = await readFile(path.join(outDir, file), "utf8");
    const blocks = jsonLdBlocks(html);
    const types = blocks.map((block) => block["@type"]);
    assert.ok(types.includes("WebApplication"), file);
    assert.equal(types.includes("FAQPage"), false, file);
    assert.equal(types.includes("HowTo"), false, file);
    assert.equal(html.includes("aggregateRating"), false, file);
    assert.equal(html.includes("FAQPage"), false, file);
    const app = blocks.find((block) => block["@type"] === "WebApplication");
    assert.equal(app.applicationCategory, "UtilitiesApplication");
    assert.equal(app.operatingSystem, "Any");
    assert.equal(app.isAccessibleForFree, true);
    assert.deepEqual(app.offers, { "@type": "Offer", price: "0", priceCurrency: "USD" });
    assert.ok(visibleWords(html).length >= 800, `${file} words ${visibleWords(html).length}`);
    assert.equal(faqCount(html), 5, file);
    assert.match(html, /href="\/filament-density-chart\/"/);
    assert.match(html, /href="\/3d-printing-price-calculator\/"/);
    assert.match(html, /Calculate Print Cost/);
    assert.equal(/<script(?![^>]*src=)(?![^>]*application\/ld\+json)/.test(html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")), false, file);
    assert.equal(/\sstyle=/.test(html), false, file);
    assert.equal(html.includes("cdn."), false, file);
  }
  const home = await readFile(path.join(outDir, "index.html"), "utf8");
  const density = await readFile(path.join(outDir, "filament-density-chart", "index.html"), "utf8");
  for (const html of [home, density]) {
    assert.match(html, /Free Maker Utilities/);
    assert.match(html, /href="\/gridfinity-generator\/"/);
    assert.match(html, /href="\/stl-repair\/"/);
  }
  const sitemap = await readFile(path.join(outDir, "sitemap.xml"), "utf8");
  assert.match(sitemap, /gridfinity-generator/);
  assert.match(sitemap, /stl-repair/);
});

test("homepage prefill query names are documented in app.js and GA4 still strips them", async () => {
  const app = await readFile(path.join(root, "src", "app.js"), "utf8");
  assert.match(app, /volumeCm3/);
  assert.match(app, /weightG/);
  assert.match(app, /source !== "gridfinity"/);
  assert.match(app, /stlrepair/);

  const analyticsPath = path.join(root, "src", "analytics.js");
  const source = await readFile(analyticsPath, "utf8");
  const href = "https://3dprintcosting.com/?volumeCm3=23.19&weightG=28.75&material=PLA&source=gridfinity#HASHPROBE";
  const start = new URL(href);
  const location = {
    href: start.href,
    origin: start.origin,
    pathname: start.pathname,
    search: start.search,
    hash: start.hash,
  };
  const window = { dataLayer: [], location };
  window.window = window;
  function XMLHttpRequest() {}
  XMLHttpRequest.prototype.open = function open() {};
  XMLHttpRequest.prototype.send = function send() {};
  const context = {
    window,
    location,
    document: { referrer: "https://3dprintcosting.com/gridfinity-generator/?volumeCm3=23.19" },
    navigator: {},
    XMLHttpRequest,
    URL,
    URLSearchParams,
    Date,
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  const queued = window.dataLayer.map((entry) => Array.from(entry));
  const serialized = JSON.stringify(queued);
  assert.equal(serialized.includes("volumeCm3"), false, serialized);
  assert.equal(serialized.includes("weightG"), false, serialized);
  assert.equal(serialized.includes("HASHPROBE"), false, serialized);
  const cfg = queued.find((item) => item[0] === "config");
  assert.equal(cfg[2].page_location, "https://3dprintcosting.com/");
  assert.equal(String(cfg[2].page_location).includes("?"), false);
  assert.equal(String(cfg[2].page_referrer).includes("?"), false);
  assert.equal(cfg[2].page_referrer, "https://3dprintcosting.com/gridfinity-generator/");
});

const CHROME = [
  process.env.CHROME_PATH,
  "/usr/local/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/google-chrome",
].find((candidate) => candidate && existsSync(candidate));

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
    const target = file || path.join(root, "404.html");
    readFile(target).then((body) => {
      const ext = path.extname(target);
      const types = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
      };
      res.writeHead(file ? 200 : 404, { "content-type": types[ext] || "application/octet-stream" });
      res.end(body);
    }).catch(() => {
      res.writeHead(404);
      res.end("not found");
    });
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
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}

test("browser prefills the homepage and runs both maker tools at 375px", { timeout: 120000 }, async () => {
  assert.ok(CHROME, "Chrome is required");
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-maker-browser-"));
  const profile = await mkdtemp(path.join(tmpdir(), "3dprint-maker-chrome-"));
  await buildSite({ outDir, siteUrl: "http://127.0.0.1" });
  const server = await serve(outDir);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const debugPort = 9800 + Math.floor(Math.random() * 80);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
    `--remote-debugging-port=${debugPort}`, "--remote-allow-origins=*", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore" });
  try {
    for (let i = 0; i < 50; i += 1) {
      try {
        if ((await fetch(`http://127.0.0.1:${debugPort}/json/version`)).ok) break;
      } catch { /* starting */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    let response = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`);
    if (!response.ok) response = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: "PUT" });
    const target = await response.json();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve);
      ws.addEventListener("error", () => reject(new Error("Chrome socket failed")));
    });
    const client = cdp(ws);
    await client.send("Page.enable");
    await client.send("Runtime.enable");
    await client.send("Emulation.setDeviceMetricsOverride", {
      width: 375, height: 812, deviceScaleFactor: 1, mobile: true,
    });

    await client.send("Page.navigate", { url: `${origin}/gridfinity-generator/` });
    for (let i = 0; i < 50; i += 1) {
      if (await evaluate(client, "document.readyState === 'complete' && !!document.getElementById('gf-dims') && document.getElementById('gf-dims').textContent !== '—'")) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const grid = await evaluate(client, `({
      h1: document.querySelector("h1").textContent,
      dims: document.getElementById("gf-dims").textContent,
      volume: document.getElementById("gf-volume").textContent,
      href: document.getElementById("gf-cost").getAttribute("href"),
      canvas: document.getElementById("gf-canvas").getBoundingClientRect().height,
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    })`);
    assert.match(grid.h1, /Gridfinity Generator/);
    assert.match(grid.dims, /83\.5/);
    assert.match(grid.volume, /45\.51/);
    assert.match(grid.href, /source=gridfinity/);
    const decimal = await evaluate(client, `(() => {
      const input = document.getElementById("gf-x");
      input.value = "2.5";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return {
        error: document.getElementById("gf-error").textContent,
        hidden: document.getElementById("gf-error").hidden,
        stl: document.getElementById("gf-stl").disabled,
        mf: document.getElementById("gf-3mf").disabled,
      };
    })()`);
    assert.equal(decimal.hidden, false);
    assert.match(decimal.error, /whole number/);
    assert.equal(decimal.stl, true);
    assert.equal(decimal.mf, true);
    await evaluate(client, `(() => {
      const input = document.getElementById("gf-x");
      input.value = "2";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    assert.ok(grid.canvas >= 260 && grid.canvas <= 320, JSON.stringify(grid));
    assert.ok(grid.scroll <= grid.client + 1, JSON.stringify(grid));

    await client.send("Page.navigate", { url: `${origin}/?volumeCm3=23.19&weightG=28.75&material=PLA&source=gridfinity` });
    for (let i = 0; i < 50; i += 1) {
      if (await evaluate(client, "document.readyState === 'complete' && !!document.getElementById('usage-amount') && !!document.getElementById('maker-prefill-note')")) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const prefill = await evaluate(client, `({
      usage: document.getElementById("usage-amount").value,
      unit: document.getElementById("usage-unit").value,
      note: document.getElementById("maker-prefill-note").textContent,
      result: document.getElementById("result-body").innerText,
      location: location.pathname + location.search,
    })`);
    assert.match(prefill.usage, /28\.75/);
    assert.equal(prefill.unit, "g");
    assert.match(prefill.note, /Gridfinity Generator/);
    assert.match(prefill.result, /\$5\.76/);
    const queued = await evaluate(client, "(window.dataLayer || []).map((entry) => Array.from(entry))");
    const serialized = JSON.stringify(queued);
    assert.equal(serialized.includes("volumeCm3"), false, serialized);
    assert.equal(serialized.includes("weightG"), false, serialized);

    await client.send("Page.navigate", { url: `${origin}/stl-repair/` });
    for (let i = 0; i < 50; i += 1) {
      if (await evaluate(client, "document.readyState === 'complete' && !!document.getElementById('stl-sample')")) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await evaluate(client, "document.getElementById('stl-sample').click()");
    for (let i = 0; i < 50; i += 1) {
      const ready = await evaluate(client, "document.getElementById('stl-table').innerText.includes('10') && document.getElementById('stl-repair').disabled === false");
      if (ready) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await evaluate(client, "document.getElementById('stl-repair').click()");
    for (let i = 0; i < 50; i += 1) {
      const ready = await evaluate(client, "document.getElementById('stl-table').innerText.includes('12') && document.getElementById('stl-download').disabled === false");
      if (ready) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const repaired = await evaluate(client, `({
      table: document.getElementById("stl-table").innerText,
      href: document.getElementById("stl-cost").getAttribute("href"),
      canvas: document.getElementById("stl-canvas").getBoundingClientRect().height,
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    })`);
    assert.match(repaired.table, /12/);
    assert.match(repaired.table, /Yes/);
    assert.match(repaired.table, /8\.00/);
    assert.match(repaired.href, /source=stlrepair/);
    assert.ok(repaired.canvas >= 260 && repaired.canvas <= 320, JSON.stringify(repaired));
    assert.ok(repaired.scroll <= repaired.client + 1, JSON.stringify(repaired));
    await evaluate(client, `(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(["not an stl"], "notes.txt", { type: "text/plain" }));
      const input = document.getElementById("stl-file");
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    const cleared = await evaluate(client, `({
      error: document.getElementById("stl-error").textContent,
      hidden: document.getElementById("stl-error").hidden,
      table: document.getElementById("stl-table").innerText,
      download: document.getElementById("stl-download").disabled,
      repair: document.getElementById("stl-repair").disabled,
      cost: document.getElementById("stl-cost").getAttribute("aria-disabled"),
      status: document.getElementById("stl-status").textContent,
    })`);
    assert.equal(cleared.hidden, false);
    assert.match(cleared.error, /stl/i);
    assert.equal(cleared.table.trim(), "");
    assert.equal(cleared.download, true);
    assert.equal(cleared.repair, true);
    assert.equal(cleared.cost, "true");
    assert.match(cleared.status, /Load an STL/);
    ws.close();
  } finally {
    try { chrome.kill("SIGKILL"); } catch { /* already exited */ }
    server.close();
    await rm(outDir, { recursive: true, force: true }).catch(() => {});
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
});
