/**
 * Recheck of the three leftover items. The slow-network check delays the
 * page program so a Metric click can happen before that program runs.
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
import { check as defaultLinkColor } from "../gate-checks-proposed/default-link-color.mjs";
import { pricePlainText, sellingPrices } from "../src/price-calc.js";

const CHROME = [
  process.env.CHROME_PATH,
  "/usr/local/bin/google-chrome",
  "/usr/bin/google-chrome",
].find((candidate) => candidate && existsSync(candidate));

const FEE_NAMES = [
  "Markup fee (this percent of the price)",
  "Markup: what is left after subtracting that amount",
  "Markup: what is left minus cost",
  "Margin fee (this percent of the price)",
  "Margin: what is left after subtracting that amount",
  "Margin: what is left minus cost",
];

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
      const entry = /\/(app|price-app|density-app)\.js$/.test(target);
      const send = () => {
        res.writeHead(file ? 200 : 404, { "content-type": `${type}; charset=utf-8` });
        res.end(body);
      };
      if (entry) setTimeout(send, 4000);
      else send();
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
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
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

async function openPage(port, width) {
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
  await client.send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.clear();" });
  await client.send("Emulation.setDeviceMetricsOverride", {
    width,
    height: width === 375 ? 812 : 900,
    deviceScaleFactor: 1,
    mobile: width === 375,
  });
  return { ws, client };
}

async function launchChrome(profile) {
  const debugPort = 9700 + Math.floor(Math.random() * 200);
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
  for (let i = 0; i < 50; i += 1) {
    try {
      if ((await fetch(`http://127.0.0.1:${debugPort}/json/version`)).ok) break;
    } catch { /* starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return { chrome, debugPort };
}

test("item 2 fee copy uses the same six names as the screen", () => {
  const result = sellingPrices({
    source: "known",
    knownCost: "14.50",
    currency: "USD",
    markupPercent: "50",
    marginPercent: "45",
    feePercent: "9.5",
    quantity: "5",
  });
  assert.equal(result.ok, true);
  const copy = pricePlainText(result, "3D Printing Price Calculator");
  const copyLabels = copy.split("\n")
    .map((line) => line.trim())
    .filter((line) => /fee|what is left/i.test(line))
    .map((line) => line.replace(/:\s*[^:]+$/, ""));
  assert.deepEqual(copyLabels, FEE_NAMES);
});

test("item 1 a Metric click before the program loads is kept", { timeout: 240000 }, async () => {
  assert.ok(CHROME, "Chrome is required");
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-recheck-"));
  const profile = await mkdtemp(path.join(tmpdir(), "3dprint-chrome-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const server = await serve(outDir);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { chrome, debugPort } = await launchChrome(profile);
  const pages = [
    ["/", "cost"],
    ["/3d-printing-cost-calculator/", "cost"],
    ["/3d-printing-price-calculator/", "cost"],
    ["/filament-density-chart/", "density"],
  ];
  try {
    const tab = await openPage(debugPort, 375);
    const problems = [];
    for (const [pathname, kind] of pages) {
      for (let run = 1; run <= 3; run += 1) {
        await tab.client.send("Page.navigate", { url: `${origin}${pathname}` });
        let button = false;
        for (let i = 0; i < 40; i += 1) {
          button = await evaluate(tab.client, `!!document.getElementById("units-metric")`);
          if (button) break;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        assert.equal(button, true, `${pathname} run ${run} never showed Metric`);
        await evaluate(tab.client, `document.getElementById("units-metric").click()`);
        const immediate = await evaluate(tab.client, `document.getElementById("units-metric").getAttribute("aria-pressed")`);
        const settled = await evaluate(tab.client, `new Promise((resolve) => {
          const start = Date.now();
          const read = () => {
            if (document.readyState === "complete" || Date.now() - start > 12000) resolve(document.readyState);
            else setTimeout(read, 100);
          };
          read();
        })`);
        const units = await evaluate(tab.client, kind === "density"
          ? `({
              pressed: document.getElementById("units-metric").getAttribute("aria-pressed"),
              volume: document.getElementById("volume-unit").selectedOptions[0].textContent,
              weight: document.getElementById("weight-unit").value,
            })`
          : `({
              pressed: document.getElementById("units-metric").getAttribute("aria-pressed"),
              pack: document.getElementById("package-unit").value,
              use: document.getElementById("usage-unit").value,
            })`);
        const want = kind === "density"
          ? units.pressed === "true" && units.volume === "cm³" && units.weight === "g"
          : units.pressed === "true" && units.pack === "kg" && units.use === "g";
        if (immediate !== "true" || !want) {
          problems.push(`${pathname} run ${run}: pressed at click ${immediate}, after load ${JSON.stringify(units)}, wait ${settled}`);
        }
      }
    }
    assert.deepEqual(problems, []);
    tab.ws.close();
  } finally {
    chrome.kill();
    server.close();
    await new Promise((resolve) => setTimeout(resolve, 200));
    await rm(outDir, { recursive: true, force: true }).catch(() => {});
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
});

test("item 3 about and privacy links match the tool footer", { timeout: 60000 }, async () => {
  assert.ok(CHROME, "Chrome is required");
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-links-"));
  const profile = await mkdtemp(path.join(tmpdir(), "3dprint-chrome-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const server = await serve(outDir);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const { chrome, debugPort } = await launchChrome(profile);
  try {
    const tab = await openPage(debugPort, 1280);
    const page = pageApi(tab.client);
    await tab.client.send("Page.navigate", { url: `${origin}/` });
    for (let i = 0; i < 50; i += 1) {
      const ready = await evaluate(tab.client, `document.readyState === "complete" && !!document.querySelector("main .also a")`);
      if (ready) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const footer = await evaluate(tab.client, `(() => {
      const link = document.querySelector("main .also a");
      const style = getComputedStyle(link);
      return { color: style.color, decoration: style.textDecorationLine || style.textDecoration };
    })()`);
    assert.equal(footer.color, "rgb(13, 92, 86)");
    for (const pathname of ["/about/", "/privacy/"]) {
      await tab.client.send("Page.navigate", { url: `${origin}${pathname}` });
      for (let i = 0; i < 50; i += 1) {
        const ready = await evaluate(tab.client, `document.readyState === "complete" && document.querySelectorAll("main a").length > 0`);
        if (ready) break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      const links = await evaluate(tab.client, `[...document.querySelectorAll("main a")].map((link) => {
        const style = getComputedStyle(link);
        return {
          text: link.textContent.trim(),
          color: style.color,
          decoration: style.textDecorationLine || style.textDecoration,
        };
      })`);
      assert.ok(links.length > 0, pathname);
      for (const link of links) {
        assert.equal(link.color, footer.color, `${pathname} ${link.text}`);
        assert.equal(link.decoration, footer.decoration, `${pathname} ${link.text}`);
      }
      assert.deepEqual(await defaultLinkColor(page), []);
    }
    await tab.client.send("Page.navigate", { url: `${origin}/3d-printing-price-calculator/` });
    for (let i = 0; i < 80; i += 1) {
      const ready = await evaluate(tab.client, `document.readyState === "complete" && !!document.getElementById("copy-result")`);
      if (ready) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    await evaluate(tab.client, `(() => {
      const set = (id, value) => {
        const field = document.getElementById(id);
        field.value = value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set("known-cost", "14.50");
      set("margin-percent", "45");
      set("part-count", "5");
      set("fee-percent", "9.5");
      window.__copied = "";
      if (!navigator.clipboard) navigator.clipboard = {};
      navigator.clipboard.writeText = (text) => { window.__copied = text; return Promise.resolve(); };
      document.getElementById("copy-result").click();
    })()`);
    await evaluate(tab.client, "new Promise((resolve) => setTimeout(resolve, 150))");
    const compared = await evaluate(tab.client, `(() => {
      const names = ${JSON.stringify(FEE_NAMES)};
      const screen = document.getElementById("result-body").innerText;
      const copy = window.__copied || "";
      return names.filter((name) => !screen.includes(name) || !copy.includes(name));
    })()`);
    assert.deepEqual(compared, []);
    tab.ws.close();
  } finally {
    chrome.kill();
    server.close();
    await new Promise((resolve) => setTimeout(resolve, 200));
    await rm(outDir, { recursive: true, force: true }).catch(() => {});
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
});
