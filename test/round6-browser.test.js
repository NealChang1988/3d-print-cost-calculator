/**
 * Browser checks for the checker round. One Chrome session, steps in order.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildSite } from "../scripts/build.js";
import { check as moneyCheck } from "../gate-checks-proposed/money-thousands.mjs";
import { check as emptyCheck } from "../gate-checks-proposed/empty-field-not-invalid.mjs";
import { check as longCheck } from "../gate-checks-proposed/long-decimal-quantity.mjs";

const CHROME = [
  process.env.CHROME_PATH,
  "/usr/local/bin/google-chrome",
  "/usr/bin/google-chrome",
].find((candidate) => candidate && existsSync(candidate));

function serve(root) {
  const server = createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(url.pathname);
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
      const type = target.endsWith(".js") ? "text/javascript" : target.endsWith(".css") ? "text/css" : "text/html";
      res.writeHead(file ? 200 : 404, { "content-type": `${type}; charset=utf-8` });
      res.end(body);
    }).catch(() => {
      res.writeHead(404);
      res.end("not found");
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

function cdp(ws) {
  let next = 0;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(JSON.stringify(message.error)));
      else waiter.resolve(message.result);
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
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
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
  await client.send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  return { ws, client };
}

async function goto(client, url) {
  await client.send("Page.navigate", { url });
  for (let i = 0; i < 50; i += 1) {
    const ready = await evaluate(client, "document.readyState === 'complete' && !!document.body");
    if (ready) {
      await evaluate(client, "new Promise((resolve) => setTimeout(resolve, 50))");
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Page did not load: ${url}`);
}

test("checker round holds in the browser", { timeout: 180000 }, async () => {
  assert.ok(CHROME, "Chrome is required");
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-round6-"));
  const profile = await mkdtemp(path.join(tmpdir(), "3dprint-chrome-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const server = await serve(outDir);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const debugPort = 9900 + Math.floor(Math.random() * 80);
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
    const tab = await openPage(debugPort);
    const page = pageApi(tab.client);
    await goto(tab.client, `${origin}/`);
    await evaluate(tab.client, "localStorage.clear()");
    await goto(tab.client, `${origin}/`);

    const names = await evaluate(tab.client, `[...document.querySelectorAll('nav[aria-label="Tools"] a')].map((a) => a.textContent.trim())`);
    assert.deepEqual(names, [
      "3D Print Cost Calculator",
      "3D Printing Cost Examples",
      "3D Printing Price Calculator",
      "Filament Density Chart",
      "Gridfinity Generator",
      "STL Repair Tool",
    ]);
    const gaps = await evaluate(tab.client, `(() => {
      const material = document.getElementById("mode-label").getBoundingClientRect();
      const note = document.getElementById("sample-note").getBoundingClientRect();
      const spool = document.getElementById("label-price").getBoundingClientRect();
      const materialField = document.getElementById("mode-label").closest(".field").getBoundingClientRect();
      return { sampleGap: material.top - note.bottom, fieldGap: spool.top - materialField.bottom };
    })()`);
    assert.ok(Math.abs(gaps.sampleGap - gaps.fieldGap) < 3, JSON.stringify(gaps));

    await evaluate(tab.client, `(() => {
      const price = document.getElementById("material-price");
      price.value = "19.99";
      price.dispatchEvent(new Event("input", { bubbles: true }));
      const use = document.getElementById("usage-amount");
      use.value = "5.01";
      use.dispatchEvent(new Event("input", { bubbles: true }));
      const pack = document.getElementById("package-amount");
      pack.value = "2.2";
      pack.dispatchEvent(new Event("input", { bubbles: true }));
      const other = document.getElementById("other-costs");
      other.value = "3.43";
      other.dispatchEvent(new Event("input", { bubbles: true }));
      const pct = document.getElementById("price-percent");
      pct.value = "60";
      pct.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("units-metric").click();
    })()`);
    const metric = await evaluate(tab.client, `document.getElementById("result-body").innerText`);
    assert.equal(/\d+\.\d{4,}\s?(g|kg|oz|lb)/.test(metric), false, metric);
    assert.match(metric, /\$11\.38/);
    assert.match(metric, /\$18\.21/);
    assert.match(metric, /142\.031 g/);
    assert.deepEqual(await longCheck(page), []);
    await evaluate(tab.client, `document.getElementById("units-us").click()`);

    await evaluate(tab.client, `(() => {
      const usage = document.getElementById("usage-amount");
      usage.value = "";
      usage.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const usError = await evaluate(tab.client, `document.getElementById("result-body").innerText`);
    assert.match(usError, /3\.08 oz/);
    await evaluate(tab.client, `document.getElementById("units-us").click()`);
    await evaluate(tab.client, `(() => {
      document.getElementById("usage-amount").value = "abc";
      document.getElementById("usage-amount").dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const bad = await evaluate(tab.client, `document.getElementById("result-body").innerText`);
    assert.match(bad, /3\.08 oz|1\.5 lb/);
    assert.equal(bad.includes("87.4 g"), false, bad);

    await evaluate(tab.client, `document.getElementById("reset-defaults").click()`);
    const sampleMoney = await evaluate(tab.client, `document.getElementById("result-body").innerText`);
    assert.match(sampleMoney, /\$7\.11/);
    assert.match(sampleMoney, /\$10\.67/);
    await evaluate(tab.client, `(() => {
      document.getElementById("power").value = "150W";
      document.getElementById("power").dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("electricity").value = "17¢";
      document.getElementById("electricity").dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("material-price").value = "２２．９９";
      document.getElementById("material-price").dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const read = await evaluate(tab.client, `document.getElementById("result-body").innerText`);
    assert.match(read, /Power 150 W/);
    assert.match(read, /Electricity price \$0\.17/);
    const perOz = await evaluate(tab.client, `document.getElementById("result-body").innerText`);
    assert.match(perOz, /Material cost per oz: \$0\.6518/);

    await evaluate(tab.client, `(() => {
      const usage = document.getElementById("usage-amount");
      usage.value = "120 g";
      usage.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const typedGram = await evaluate(tab.client, `document.getElementById("result-body").innerText`);
    assert.match(typedGram, /Print weight 120 g/);
    assert.equal(typedGram.includes("120 g oz"), false);
    await evaluate(tab.client, `(() => {
      const usage = document.getElementById("usage-amount");
      usage.value = "１２";
      usage.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const fullwidth = await evaluate(tab.client, `document.getElementById("result-body").innerText`);
    assert.match(fullwidth, /Print weight 12 oz/);
    assert.equal(fullwidth.includes("１２"), false);
    await evaluate(tab.client, `(() => {
      const usage = document.getElementById("usage-amount");
      usage.value = "3.083";
      usage.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);

    await evaluate(tab.client, `document.getElementById("mode-resin").click()`);
    const resin = await evaluate(tab.client, `({
      price: document.getElementById("material-price").value,
      volume: document.getElementById("usage-amount").value,
      text: document.getElementById("result-body").innerText,
      copy: document.getElementById("copy-result").disabled,
    })`);
    assert.equal(resin.price, "39.00");
    assert.equal(resin.volume, "1.302");
    assert.match(resin.text, /\$1\.50/);
    assert.equal(resin.copy, false);
    await evaluate(tab.client, `(() => {
      const price = document.getElementById("material-price");
      price.value = "12.50";
      price.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("mode-filament").click();
    })()`);
    await goto(tab.client, `${origin}/`);
    await evaluate(tab.client, `document.getElementById("mode-resin").click()`);
    const kept = await evaluate(tab.client, `document.getElementById("material-price").value`);
    assert.equal(kept, "12.50");

    const footer = await evaluate(tab.client, `(() => {
      const links = [...document.querySelectorAll("main .also a")].map((a) => ({
        text: a.textContent.trim(),
        color: getComputedStyle(a).color,
      }));
      return links;
    })()`);
    assert.deepEqual(footer.map((link) => link.text), [
      "3D Printing Cost Examples",
      "3D Printing Price Calculator",
      "Filament Density Chart",
    ]);
    assert.ok(footer.slice(1).every((link) => link.color === "rgb(13, 92, 86)"), JSON.stringify(footer));

    await goto(tab.client, `${origin}/3d-printing-price-calculator/`);
    await evaluate(tab.client, "localStorage.clear()");
    await goto(tab.client, `${origin}/3d-printing-price-calculator/`);
    await evaluate(tab.client, `document.getElementById("source-known").click()`);
    const known = await evaluate(tab.client, `({
      cost: document.getElementById("known-cost").value,
      text: document.getElementById("result-body").innerText,
      copy: document.getElementById("copy-result").disabled,
    })`);
    assert.equal(known.cost, "7.11");
    assert.match(known.text, /\$10\.67/);
    assert.match(known.text, /\$11\.85/);
    assert.equal(known.copy, false);
    await evaluate(tab.client, `(() => {
      const cost = document.getElementById("known-cost");
      cost.value = "14.50";
      cost.dispatchEvent(new Event("input", { bubbles: true }));
      const qty = document.getElementById("part-count");
      qty.value = "200";
      qty.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const totals = await evaluate(tab.client, `document.getElementById("result-body").innerText`);
    assert.match(totals, /\$2,900\.00/);
    assert.match(totals, /\$4,834\.00/);
    assert.deepEqual(await moneyCheck(page), []);
    await evaluate(tab.client, `document.getElementById("clear-refill").click()`);
    const cleared = await evaluate(tab.client, `document.getElementById("known-cost").value`);
    assert.equal(cleared, "");

    await goto(tab.client, `${origin}/filament-density-chart/`);
    const density = await evaluate(tab.client, `document.body.innerText`);
    assert.equal(density.includes("quote"), false);
    assert.match(density, /Take this result/);
    assert.match(density, /Copy result summary/);
    const notes = await evaluate(tab.client, `document.body.innerText.split("1 in³ = 16.387064 cm³").length - 1`);
    assert.equal(notes, 1);
    await evaluate(tab.client, `(() => {
      window.__copied = "";
      if (!navigator.clipboard) navigator.clipboard = {};
      navigator.clipboard.writeText = (text) => { window.__copied = text; return Promise.resolve(); };
      document.getElementById("copy-result").click();
    })()`);
    await evaluate(tab.client, "new Promise((resolve) => setTimeout(resolve, 80))");
    const copied = await evaluate(tab.client, "window.__copied || ''");
    const copiedLines = copied.split("\n").filter((line) => line.trim() && !line.startsWith("http"));
    assert.ok(copiedLines.length <= 7, copied);
    assert.equal(copied.includes("below"), false);
    assert.equal(copied.includes("16.387064"), false);
    assert.match(copied, /Typical value from the manufacturer datasheet/);

    await evaluate(tab.client, `document.getElementById("source-custom").click()`);
    assert.deepEqual(await emptyCheck(page), []);
    await evaluate(tab.client, `(() => {
      const field = document.getElementById("density-gcm3");
      field.value = "9";
      field.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const red = await evaluate(tab.client, `document.getElementById("density-gcm3").closest(".field").classList.contains("is-error")`);
    assert.equal(red, true);

    const earlyHtml = (await readFile(path.join(outDir, "index.html"), "utf8"))
      .replace('<script type="module" src="/app.js"></script>', "");
    await writeFile(path.join(outDir, "early.html"), earlyHtml);
    await goto(tab.client, `${origin}/early.html`);
    await evaluate(tab.client, `document.getElementById("units-metric").click()`);
    await evaluate(tab.client, `(() => {
      const script = document.createElement("script");
      script.type = "module";
      script.src = "/app.js";
      document.body.append(script);
      return new Promise((resolve) => {
        const wait = () => {
          const pressed = document.getElementById("units-metric").getAttribute("aria-pressed");
          if (pressed === "true" && document.getElementById("package-unit").value === "kg") resolve(true);
          else setTimeout(wait, 50);
        };
        wait();
      });
    })()`);
    const early = await evaluate(tab.client, `({
      pressed: document.getElementById("units-metric").getAttribute("aria-pressed"),
      unit: document.getElementById("package-unit").value,
      use: document.getElementById("usage-unit").value,
    })`);
    assert.equal(early.pressed, "true");
    assert.equal(early.unit, "kg");
    assert.equal(early.use, "g");
    tab.ws.close();
  } finally {
    chrome.kill();
    server.close();
    await new Promise((resolve) => setTimeout(resolve, 200));
    await rm(outDir, { recursive: true, force: true }).catch(() => {});
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
});
