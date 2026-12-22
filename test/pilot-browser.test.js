/**
 * Browser checks for GA4, CSP, interaction events, and default results.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildSite } from "../scripts/build.js";
import { handle } from "../src/worker.js";

const CHROME = [
  process.env.CHROME_PATH,
  "/usr/local/bin/google-chrome",
  "/usr/bin/google-chrome",
].find((candidate) => candidate && existsSync(candidate));

function mime(file) {
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".png")) return "image/png";
  if (file.endsWith(".txt")) return "text/plain; charset=utf-8";
  if (file.endsWith(".xml")) return "application/xml";
  if (file.endsWith(".webmanifest")) return "application/manifest+json";
  return "text/html; charset=utf-8";
}

function serve(root) {
  const assets = {
    async fetch(request) {
      const url = new URL(request.url);
      const pathname = decodeURIComponent(url.pathname);
      const filePath = path.normalize(path.join(root, pathname));
      if (!filePath.startsWith(root)) return new Response("forbidden", { status: 403 });
      const candidates = pathname.endsWith("/")
        ? [path.join(filePath, "index.html")]
        : [filePath, path.join(filePath, "index.html")];
      const file = candidates.find((candidate) => existsSync(candidate) && candidate.startsWith(root));
      const target = file || path.join(root, "404.html");
      const body = await readFile(target);
      return new Response(body, {
        status: file ? 200 : 404,
        headers: { "content-type": mime(target) },
      });
    },
  };
  const server = createServer(async (req, res) => {
    const url = `http://127.0.0.1${req.url || "/"}`;
    const response = await handle(new Request(url, { method: req.method }), {
      NOINDEX: "true",
      ASSETS: assets,
    });
    const headers = {};
    response.headers.forEach((value, key) => {
      headers[key] = value;
    });
    res.writeHead(response.status, headers);
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function cdp(ws) {
  let next = 0;
  const pending = new Map();
  const listeners = [];
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(JSON.stringify(message.error)));
      else waiter.resolve(message.result);
    } else {
      for (const listener of listeners) listener(message);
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
    on(listener) {
      listeners.push(listener);
    },
  };
}

async function evaluate(client, expression) {
  const result = await client.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}

async function openPage(port) {
  let response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`);
  if (!response.ok) response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
  const target = await response.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", () => reject(new Error("socket")));
  });
  const client = cdp(ws);
  await client.send("Page.enable");
  await client.send("Runtime.enable");
  await client.send("Network.enable");
  await client.send("Log.enable");
  await client.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.__csp=[];document.addEventListener("securitypolicyviolation",function(e){window.__csp.push((e.violatedDirective||"")+" "+(e.blockedURI||""));});`,
  });
  return { ws, client };
}

async function goto(client, url) {
  await client.send("Page.navigate", { url });
  for (let i = 0; i < 50; i += 1) {
    const ready = await evaluate(client, "document.readyState === 'complete' && !!document.body");
    if (ready) {
      await evaluate(client, "new Promise((resolve) => setTimeout(resolve, 80))");
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Page did not load: ${url}`);
}

function dataLayerEvents(raw) {
  return (raw || []).map((entry) => {
    const list = Array.isArray(entry) ? entry : Array.from(entry || []);
    return { cmd: list[0], name: list[1], params: list[2] || {} };
  }).filter((entry) => entry.cmd === "event");
}

function assertSafeEvent(event, name, toolPage) {
  assert.equal(event.name, name);
  assert.equal(event.params.tool_page, toolPage);
  assert.equal(event.params.site_language, "en");
  const blob = JSON.stringify(event.params);
  assert.equal(/@|mailto:|\d+\.\d+/.test(blob), false, blob);
  for (const key of Object.keys(event.params)) {
    assert.equal(["tool_page", "site_language", "unit_system", "method", "mode", "example_id", "selection_type"].includes(key), true, key);
  }
}

test("preview pages send GA4, keep CSP clean, fire tool events, and keep defaults", { timeout: 180000 }, async () => {
  assert.ok(CHROME, "Chrome is required");
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-pilot-browser-"));
  const profile = await mkdtemp(path.join(tmpdir(), "3dprint-chrome-pilot-"));
  await buildSite({ outDir, siteUrl: "https://3dprintcosting.com", beaconToken: "abc_123" });
  const server = await serve(outDir);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const debugPort = 9800 + Math.floor(Math.random() * 80);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
    `--remote-debugging-port=${debugPort}`, "--remote-allow-origins=*", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore" });
  const requests = [];
  const consoleErrors = [];
  try {
    for (let i = 0; i < 50; i += 1) {
      try {
        if ((await fetch(`http://127.0.0.1:${debugPort}/json/version`)).ok) break;
      } catch { /* starting */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const tab = await openPage(debugPort);
    tab.client.on((message) => {
      if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
      if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
        consoleErrors.push(message.params.entry.text);
      }
      if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
        consoleErrors.push((message.params.args || []).map((arg) => arg.value || arg.description || "").join(" "));
      }
    });

    const routes = [
      ["/", "cost_calculator"],
      ["/3d-printing-cost-calculator/", "cost_examples"],
      ["/3d-printing-price-calculator/", "price_calculator"],
      ["/filament-density-chart/", "density_chart"],
      ["/privacy/", "privacy"],
      ["/about/", "about"],
    ];
    for (const [route] of routes) {
      await goto(tab.client, `${origin}${route}`);
      const csp = await evaluate(tab.client, "window.__csp || []");
      assert.deepEqual(csp, [], `${route} CSP ${JSON.stringify(csp)}`);
      const hasGa = await evaluate(tab.client, `!!document.querySelector('script[src*="G-P8KFYX2TZ5"]') && typeof window.trackEvent === "function"`);
      assert.equal(hasGa, true, route);
    }

    await evaluate(tab.client, "new Promise((resolve) => setTimeout(resolve, 1500))");
    assert.equal(requests.some((url) => url.includes("googletagmanager.com/gtag/js?id=G-P8KFYX2TZ5")), true, requests.join("\n"));
    assert.equal(
      requests.some((url) => /google-analytics\.com|analytics\.google\.com|googletagmanager\.com\/g\/collect/.test(url)),
      true,
      requests.join("\n"),
    );
    const cspConsole = consoleErrors.filter((text) => /Content Security Policy|CSP/i.test(text));
    assert.deepEqual(cspConsole, []);

    await goto(tab.client, `${origin}/`);
    await evaluate(tab.client, "localStorage.clear()");
    await goto(tab.client, `${origin}/`);
    const defaults = await evaluate(tab.client, `({
      cost: document.getElementById("result-body").innerText,
      metric: document.getElementById("units-metric").getAttribute("aria-pressed"),
    })`);
    assert.match(defaults.cost, /\$7\.11/);
    assert.match(defaults.cost, /\$10\.67/);
    assert.equal(defaults.metric, "false");

    await evaluate(tab.client, `document.getElementById("units-metric").click()`);
    await evaluate(tab.client, `document.getElementById("copy-result").click()`);
    await evaluate(tab.client, `document.getElementById("copy-link").click()`);
    await evaluate(tab.client, `document.getElementById("share-email").addEventListener("click", (event) => event.preventDefault())`);
    await evaluate(tab.client, `document.getElementById("share-email").click()`);
    await evaluate(tab.client, `document.getElementById("share-copy-url").click()`);
    await evaluate(tab.client, `document.getElementById("reset-defaults").click()`);
    await evaluate(tab.client, `document.getElementById("clear-refill").click()`);
    await evaluate(tab.client, `(() => {
      const input = document.getElementById("material-price");
      input.value = "21.50";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await evaluate(tab.client, "new Promise((resolve) => setTimeout(resolve, 1500))");
    let events = dataLayerEvents(await evaluate(tab.client, "(window.dataLayer || []).map((entry) => Array.from(entry))"));
    const names = events.map((event) => event.name);
    for (const name of ["unit_system_toggle", "copy_quote_summary", "copy_result_link", "share_tool", "reset_defaults", "clear_inputs", "calculator_input_change"]) {
      assert.equal(names.includes(name), true, `${name} missing in ${names.join(",")}`);
    }
    assertSafeEvent(events.find((event) => event.name === "unit_system_toggle"), "unit_system_toggle", "cost_calculator");
    assert.equal(events.find((event) => event.name === "unit_system_toggle").params.unit_system, "metric");
    assertSafeEvent(events.find((event) => event.name === "copy_quote_summary"), "copy_quote_summary", "cost_calculator");
    assertSafeEvent(events.find((event) => event.name === "copy_result_link"), "copy_result_link", "cost_calculator");
    assert.equal(events.find((event) => event.name === "share_tool").params.method, "email");
    assertSafeEvent(events.find((event) => event.name === "calculator_input_change"), "calculator_input_change", "cost_calculator");
    assert.equal(events.find((event) => event.name === "calculator_input_change").params.mode, "filament");
    const leaked = JSON.stringify(events);
    assert.equal(leaked.includes("21.50"), false);
    assert.equal(leaked.includes("21.5"), false);

    await goto(tab.client, `${origin}/3d-printing-cost-calculator/`);
    await evaluate(tab.client, `document.querySelector('.load-example[data-example="A"]').click()`);
    events = dataLayerEvents(await evaluate(tab.client, "(window.dataLayer || []).map((entry) => Array.from(entry))"));
    const loaded = events.find((event) => event.name === "load_example");
    assert.ok(loaded);
    assert.equal(loaded.params.example_id, "A");
    assert.equal(loaded.params.tool_page, "cost_examples");

    await goto(tab.client, `${origin}/3d-printing-price-calculator/`);
    await evaluate(tab.client, "localStorage.clear()");
    await goto(tab.client, `${origin}/3d-printing-price-calculator/`);
    const priceDefaults = await evaluate(tab.client, `document.getElementById("result-body").innerText`);
    assert.match(priceDefaults, /\$11\.85/);
    await evaluate(tab.client, `document.getElementById("units-metric").click()`);
    await evaluate(tab.client, `document.getElementById("copy-result").click()`);
    await evaluate(tab.client, `document.getElementById("reset-defaults").click()`);
    events = dataLayerEvents(await evaluate(tab.client, "(window.dataLayer || []).map((entry) => Array.from(entry))"));
    assert.equal(events.some((event) => event.name === "unit_system_toggle" && event.params.tool_page === "price_calculator"), true);
    assert.equal(events.some((event) => event.name === "copy_quote_summary" && event.params.tool_page === "price_calculator"), true);

    await goto(tab.client, `${origin}/filament-density-chart/`);
    await evaluate(tab.client, "localStorage.clear()");
    await goto(tab.client, `${origin}/filament-density-chart/`);
    const densityDefaults = await evaluate(tab.client, `document.getElementById("result-body").innerText`);
    assert.match(densityDefaults, /0\.875/);
    await evaluate(tab.client, `document.querySelector('tr[data-density-id]:not(.is-selected)').click()`);
    events = dataLayerEvents(await evaluate(tab.client, "(window.dataLayer || []).map((entry) => Array.from(entry))"));
    assert.equal(events.filter((event) => event.name === "select_material_density" && event.params.selection_type === "preset").length, 1);
    await evaluate(tab.client, `document.querySelector('input[name="density-row"]:not(:checked)').click()`);
    events = dataLayerEvents(await evaluate(tab.client, "(window.dataLayer || []).map((entry) => Array.from(entry))"));
    assert.equal(events.filter((event) => event.name === "select_material_density" && event.params.selection_type === "preset").length, 2);
    await evaluate(tab.client, `document.getElementById("source-custom").click()`);
    events = dataLayerEvents(await evaluate(tab.client, "(window.dataLayer || []).map((entry) => Array.from(entry))"));
    assert.equal(events.filter((event) => event.name === "select_material_density" && event.params.selection_type === "custom").length, 1);

    const jsonLd = await evaluate(tab.client, `[...document.querySelectorAll('script[type="application/ld+json"]')].map((node) => JSON.parse(node.textContent)["@type"])`);
    assert.deepEqual(jsonLd, ["WebApplication", "BreadcrumbList", "FAQPage"]);

    tab.ws.close();
  } finally {
    try { chrome.kill("SIGKILL"); } catch { /* already exited */ }
    server.close();
    await new Promise((resolve) => setTimeout(resolve, 200));
    await rm(outDir, { recursive: true, force: true }).catch(() => {});
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
});

function collectFields(url, postData) {
  const fields = [];
  const pushParams = (params) => {
    for (const key of ["dl", "dr", "en", "ep.site_language", "npa", "gcs"]) {
      if (params.has(key)) fields.push([key, params.get(key)]);
    }
  };
  try {
    pushParams(new URL(url).searchParams);
  } catch { /* ignore malformed collect urls */ }
  if (postData) {
    for (const line of String(postData).split(/\r?\n/)) {
      if (line) pushParams(new URLSearchParams(line));
    }
  }
  return fields;
}

function assertCleanCollect(hit, secrets) {
  const fields = collectFields(hit.url, hit.postData);
  const blob = `${hit.url}\n${hit.postData || ""}`;
  for (const secret of secrets) {
    assert.equal(blob.includes(secret), false, `collect leaked ${secret}: ${blob}`);
  }
  for (const [key, value] of fields) {
    if (key !== "dl" && key !== "dr") continue;
    assert.equal(value.includes("?"), false, `${key} has query: ${value}`);
    assert.equal(value.includes("#"), false, `${key} has hash: ${value}`);
    for (const secret of secrets) {
      assert.equal(String(value).includes(secret), false, `${key} leaked ${secret}: ${value}`);
    }
  }
}

test("GA4 collect strips result-link queries from dl and dr", { timeout: 180000 }, async () => {
  assert.ok(CHROME, "Chrome is required");
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-pilot-collect-"));
  const profile = await mkdtemp(path.join(tmpdir(), "3dprint-chrome-collect-"));
  await buildSite({ outDir, siteUrl: "https://3dprintcosting.com" });
  const server = await serve(outDir);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const debugPort = 9700 + Math.floor(Math.random() * 80);
  const chrome = spawn(CHROME, [
    "--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu",
    `--remote-debugging-port=${debugPort}`, "--remote-allow-origins=*", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: "ignore" });
  const hits = [];
  const pendingPost = [];
  try {
    for (let i = 0; i < 50; i += 1) {
      try {
        if ((await fetch(`http://127.0.0.1:${debugPort}/json/version`)).ok) break;
      } catch { /* starting */ }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const tab = await openPage(debugPort);
    tab.client.on((message) => {
      if (message.method !== "Network.requestWillBeSent") return;
      const url = message.params.request.url;
      if (!/\/g\/collect(?:\?|$)/.test(url)) return;
      const hit = {
        url,
        postData: message.params.request.postData || "",
        requestId: message.params.requestId,
        hasPostData: Boolean(message.params.request.hasPostData),
      };
      hits.push(hit);
      if (hit.hasPostData && !hit.postData) pendingPost.push(hit);
    });

    const secrets = ["22.99", "3.083", "QuoteLeakName", "sys=us", "part=QuoteLeakName"];
    const resultUrl = `${origin}/?sys=us&mode=filament&cur=USD&price=22.99&pkg=2.205&use=3.083&time=5h+23m&part=QuoteLeakName#keep`;
    await goto(tab.client, resultUrl);
    for (let i = 0; i < 40; i += 1) {
      const ready = await evaluate(tab.client, "typeof window.gtag === 'function' && (window.dataLayer || []).length > 0");
      if (ready) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await evaluate(tab.client, `window.trackEvent("copy_quote_summary")`);
    for (let i = 0; i < 40; i += 1) {
      if (hits.some((hit) => `${hit.url}\n${hit.postData}`.includes("en=copy_quote_summary"))) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    await evaluate(tab.client, `document.querySelector('nav[aria-label="Tools"] a[href="/3d-printing-price-calculator/"]').click()`);
    for (let i = 0; i < 50; i += 1) {
      const ready = await evaluate(tab.client, "document.readyState === 'complete' && location.pathname === '/3d-printing-price-calculator/'");
      if (ready) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await evaluate(tab.client, `window.trackEvent("reset_defaults")`);
    for (let i = 0; i < 40; i += 1) {
      if (hits.some((hit) => `${hit.url}\n${hit.postData}`.includes("en=reset_defaults"))) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    for (const hit of hits) {
      if (hit.postData) continue;
      try {
        const body = await tab.client.send("Network.getRequestPostData", { requestId: hit.requestId });
        hit.postData = body.postData || "";
      } catch { /* request may already be gone */ }
    }

    assert.equal(hits.length > 0, true, "expected GA4 collect requests");
    const events = hits.flatMap((hit) => collectFields(hit.url, hit.postData).filter(([key]) => key === "en").map(([, value]) => value));
    assert.equal(events.includes("page_view"), true, JSON.stringify(events));
    assert.equal(events.includes("copy_quote_summary"), true, JSON.stringify(events));
    assert.equal(events.includes("reset_defaults"), true, JSON.stringify(events));
    const languageHits = hits.flatMap((hit) => collectFields(hit.url, hit.postData).filter(([key]) => key === "ep.site_language").map(([, value]) => value));
    assert.equal(languageHits.includes("en"), true, hits.map((hit) => hit.url + "\n" + hit.postData).join("\n---\n"));

    const referrer = await evaluate(tab.client, "document.referrer");
    assert.equal(String(referrer).includes("?"), false, referrer);
    assert.equal(String(referrer).includes("QuoteLeakName"), false, referrer);
    assert.equal(String(referrer).includes("22.99"), false, referrer);

    for (const hit of hits) assertCleanCollect(hit, secrets);
    for (const hit of hits) {
      const fields = collectFields(hit.url, hit.postData);
      const npa = fields.filter(([key]) => key === "npa").map(([, value]) => value);
      const gcs = fields.filter(([key]) => key === "gcs").map(([, value]) => value);
      assert.equal(npa.includes("1"), true, `expected npa=1: ${hit.url}\n${hit.postData}`);
      assert.equal(gcs.includes("G101"), true, `expected gcs=G101: ${hit.url}\n${hit.postData}`);
    }
    const dlValues = hits.flatMap((hit) => collectFields(hit.url, hit.postData).filter(([key]) => key === "dl").map(([, value]) => value));
    assert.equal(dlValues.length > 0, true, "expected dl on collect hits");
    for (const value of dlValues) {
      assert.equal(value.includes("?"), false, value);
      assert.match(value, /^http:\/\/127\.0\.0\.1:\d+\/(3d-printing-price-calculator\/)?$/);
    }

    tab.ws.close();
  } finally {
    try { chrome.kill("SIGKILL"); } catch { /* already exited */ }
    server.close();
    await new Promise((resolve) => setTimeout(resolve, 200));
    await rm(outDir, { recursive: true, force: true }).catch(() => {});
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
});
