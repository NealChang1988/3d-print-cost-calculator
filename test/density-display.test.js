/**
 * Density chart follow-up: US result units, and radios that must not cover row text.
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
import { check as overlapCheck } from "../gate-checks-proposed/control-overlaps-text.mjs";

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
    const types = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".png": "image/png",
      ".svg": "image/svg+xml",
      ".webmanifest": "application/manifest+json",
    };
    const target = file || path.join(root, "404.html");
    readFile(target).then((body) => {
      res.writeHead(file ? 200 : 404, { "content-type": types[path.extname(target)] || "application/octet-stream" });
      res.end(body);
    }).catch(() => {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("not found");
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function cdp(ws) {
  let next = 0;
  /** @type {Map<number, {resolve: (value: any) => void, reject: (error: Error) => void}>} */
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

async function openPage(port) {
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
    width: 375,
    height: 812,
    deviceScaleFactor: 1,
    mobile: true,
  });
  return { ws, client };
}

async function goto(client, url) {
  await client.send("Page.navigate", { url });
  for (let i = 0; i < 50; i += 1) {
    const ready = await evaluate(client, "document.readyState === 'complete' && !!document.getElementById('volume')");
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

async function withDensityPage(run) {
  assert.ok(CHROME, "Chrome is required");
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-density-"));
  const profile = await mkdtemp(path.join(tmpdir(), "3dprint-chrome-"));
  await buildSite({ outDir, siteUrl: "https://calc.example" });
  const server = await serve(outDir);
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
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
  try {
    await waitJson(`http://127.0.0.1:${debugPort}/json/version`);
    const mobile = await openPage(debugPort);
    const page = pageApi(mobile.client);
    await goto(mobile.client, `${origin}/filament-density-chart/`);
    await evaluate(mobile.client, "localStorage.clear()");
    await goto(mobile.client, `${origin}/filament-density-chart/`);
    await run({ client: mobile.client, origin, page });
    mobile.ws.close();
  } finally {
    chrome.kill();
    server.close();
    await new Promise((resolve) => setTimeout(resolve, 200));
    await rm(outDir, { recursive: true, force: true }).catch(() => {});
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}

function formulaBalance(text) {
  const primary = String(text).split("(")[0];
  const match = primary.match(/([\d.]+)\s+\S+\s+([×÷])\s+([\d.]+)(?:\s+\S+)?\s+=\s+([\d.]+)/);
  assert.ok(match, `no US formula in: ${text}`);
  const left = match[2] === "×"
    ? Number(match[1]) * Number(match[3])
    : Number(match[1]) / Number(match[3]);
  const right = Number(match[4]);
  const diff = Math.abs(left - right);
  assert.ok(diff <= 0.001, `${primary.trim()} evaluates to ${left}, shown ${right}, diff ${diff}`);
}

function firstAmounts(text) {
  const volume = text.search(/in³|cm³/);
  const weight = text.search(/\boz\b|\bg\b/);
  return {
    volume: volume >= 0 ? text.slice(volume, volume + 3) : "",
    weight: weight >= 0 ? text.slice(weight, weight + 2).trim() : "",
  };
}

test("US density results lead with ounces and cubic inches", { timeout: 120000 }, async () => {
  await withDensityPage(async ({ client }) => {
    const petg = await evaluate(client, `(() => {
      document.querySelector('[data-density-id="prusament_petg"] td:nth-child(2)').click();
      const volume = document.getElementById("volume");
      volume.value = "2.4";
      volume.dispatchEvent(new Event("input", { bubbles: true }));
      return document.getElementById("result-body").innerText;
    })()`);
    assert.match(petg, /2\.4 in³ of Prusament PETG = 1\.762 oz/);
    assert.equal(firstAmounts(petg).volume, "in³");
    assert.equal(firstAmounts(petg).weight, "oz");
    assert.match(petg, /2\.4 in³ × 0\.734107 oz\/in³ = 1\.762 oz/);
    assert.match(petg, /39\.33 × 1\.27 = 49\.95 g/);

    await evaluate(client, `(() => {
      window.__copied = "";
      if (!navigator.clipboard) navigator.clipboard = {};
      navigator.clipboard.writeText = (text) => { window.__copied = text; return Promise.resolve(); };
      document.getElementById("copy-result").click();
    })()`);
    await evaluate(client, "new Promise((resolve) => setTimeout(resolve, 80))");
    const summary = await evaluate(client, "window.__copied || ''");
    assert.match(summary, /2\.4 in³ of Prusament PETG = 1\.762 oz/);
    assert.match(summary, /2\.4 in³ × 0\.734107 oz\/in³ = 1\.762 oz/);
    assert.match(summary, /Weight: 1\.762 oz/);
    assert.match(summary, /Volume: 2\.4 in³/);
    assert.ok(summary.indexOf("1.762 oz") < summary.indexOf("49.95 g"), summary);
    assert.ok(summary.indexOf("2.4 in³") < summary.indexOf("cm³"), summary);

    await evaluate(client, `document.getElementById("copy-link").click()`);
    await evaluate(client, "new Promise((resolve) => setTimeout(resolve, 80))");
    const link = await evaluate(client, "window.__copied || ''");
    await goto(client, link);
    const reopened = await evaluate(client, `document.getElementById("result-body").innerText`);
    assert.match(reopened, /2\.4 in³ of Prusament PETG = 1\.762 oz/);
    assert.equal(firstAmounts(reopened).volume, "in³");
    assert.equal(firstAmounts(reopened).weight, "oz");

    const pla = await evaluate(client, `(() => {
      document.querySelector('[data-density-id="prusament_pla"] td:nth-child(2)').click();
      const weight = document.getElementById("weight");
      weight.value = "2";
      weight.dispatchEvent(new Event("input", { bubbles: true }));
      return document.getElementById("result-body").innerText;
    })()`);
    assert.match(pla, /2\.791 in³/);
    assert.match(pla, /2 oz ÷ 0\.716765 oz\/in³ = 2\.791 in³/);
    assert.match(pla, /2 oz/);
    assert.equal(firstAmounts(pla).volume, "in³");
    assert.equal(firstAmounts(pla).weight, "oz");

    const metric = await evaluate(client, `(() => {
      document.getElementById("units-metric").click();
      return document.getElementById("result-body").innerText;
    })()`);
    assert.match(metric, /56\.7 g/);
    assert.match(metric, /45\.73 cm³/);
    assert.equal(metric.includes("in³"), false, metric);
    assert.equal(metric.includes("oz"), false, metric);
    await evaluate(client, `(() => {
      window.__copied = "";
      if (!navigator.clipboard) navigator.clipboard = {};
      navigator.clipboard.writeText = (text) => { window.__copied = text; return Promise.resolve(); };
      document.getElementById("copy-result").click();
    })()`);
    await evaluate(client, "new Promise((resolve) => setTimeout(resolve, 80))");
    const metricCopy = await evaluate(client, "window.__copied || ''");
    const metricLines = metricCopy.split("\n").filter((line) => /^(Weight:|Volume:)/.test(line) || line.includes("×") || line.includes("÷"));
    const metricBody = metricLines.join("\n");
    assert.equal(metricBody.includes("in³"), false, metricBody);
    assert.equal(metricBody.includes("oz"), false, metricBody);
    assert.match(metricBody, /56\.7 g/);
    assert.match(metricBody, /cm³/);
  });
});

test("US formula left side matches the right side for oz and lb", { timeout: 120000 }, async () => {
  await withDensityPage(async ({ client }) => {
    const cases = [
      { unit: "oz", direction: "volume", amount: "2.4" },
      { unit: "lb", direction: "volume", amount: "2.4" },
      { unit: "oz", direction: "weight", amount: "2" },
      { unit: "lb", direction: "weight", amount: "0.5" },
    ];
    for (const item of cases) {
      const card = await evaluate(client, `(() => {
        const select = document.getElementById("weight-unit");
        select.value = ${JSON.stringify(item.unit)};
        select.dispatchEvent(new Event("change", { bubbles: true }));
        const field = document.getElementById(${JSON.stringify(item.direction)});
        field.value = ${JSON.stringify(item.amount)};
        field.dispatchEvent(new Event("input", { bubbles: true }));
        return document.querySelector("#result-body .formula").textContent;
      })()`);
      formulaBalance(card);
      assert.match(card, new RegExp(item.unit === "oz" ? "\\boz\\b" : "\\blb\\b"));
      await evaluate(client, `(() => {
        window.__copied = "";
        if (!navigator.clipboard) navigator.clipboard = {};
        navigator.clipboard.writeText = (text) => { window.__copied = text; return Promise.resolve(); };
        document.getElementById("copy-result").click();
      })()`);
      await evaluate(client, "new Promise((resolve) => setTimeout(resolve, 80))");
      const summary = await evaluate(client, "window.__copied || ''");
      const line = summary.split("\n").find((entry) => /[×÷]/.test(entry) && new RegExp(item.unit === "oz" ? "\\boz\\b" : "\\blb\\b").test(entry));
      formulaBalance(line || summary);
    }
  });
});

test("density table radios do not cover the 17 rows at 375 or in print", { timeout: 120000 }, async () => {
  await withDensityPage(async ({ client, page }) => {
    const rows = await evaluate(client, `(() => {
      const data = [...document.querySelectorAll("#density-table tr[data-density-id]")].map((row) => {
        const cells = [...row.querySelectorAll("td")].map((cell) => cell.innerText.trim());
        const radio = row.querySelector("input");
        const box = radio.getBoundingClientRect();
        const name = row.querySelector("td:nth-child(2)");
        const node = name.firstChild;
        const range = document.createRange();
        range.setStart(node, 0);
        range.setEnd(node, 1);
        const letter = range.getBoundingClientRect();
        const hit = document.elementFromPoint(letter.left + 1, letter.top + letter.height / 2);
        return {
          cells,
          radio: { width: box.width, height: box.height },
          letterCovered: hit === radio || radio.contains(hit),
        };
      });
      return {
        rows: data,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      };
    })()`);
    assert.equal(rows.rows.length, 17);
    assert.deepEqual(await overlapCheck(page), []);
    for (const row of rows.rows) {
      assert.equal(row.cells.length, 5, JSON.stringify(row.cells));
      assert.ok(row.cells[1].length > 1, JSON.stringify(row.cells));
      assert.match(row.cells[2], /\d/);
      assert.ok(row.cells[3].length > 1, JSON.stringify(row.cells));
      assert.match(row.cells[4], /Datasheet/);
      assert.ok(row.radio.width >= 44 && row.radio.height >= 44, JSON.stringify(row.radio));
      assert.equal(row.letterCovered, false, JSON.stringify(row));
    }
    assert.ok(rows.scrollWidth <= rows.clientWidth + 1, JSON.stringify(rows));

    await client.send("Emulation.setEmulatedMedia", { media: "print" });
    assert.deepEqual(await overlapCheck(page), []);
    const printed = await evaluate(client, `(() => {
      return [...document.querySelectorAll("#density-table tr[data-density-id]")].map((row) => {
        const radio = row.querySelector("input");
        const name = row.querySelector("td:nth-child(2)");
        const method = row.querySelector("td:nth-child(4)");
        const letterOf = (cell) => {
          const node = cell.firstChild;
          const range = document.createRange();
          range.setStart(node, 0);
          range.setEnd(node, 1);
          const letter = range.getBoundingClientRect();
          const radioBox = radio.getBoundingClientRect();
          const overlaps = letter.width > 0
            && letter.left < radioBox.right - 1
            && letter.right > radioBox.left + 1
            && letter.top < radioBox.bottom - 1
            && letter.bottom > radioBox.top + 1;
          const hit = document.elementFromPoint(letter.left + 1, letter.top + Math.min(letter.height / 2, 8));
          return Boolean(overlaps || hit === radio || (hit && radio.contains(hit)));
        };
        return { name: letterOf(name), method: letterOf(method), text: name.innerText };
      });
    })()`);
    assert.equal(printed.length, 17);
    for (const row of printed) {
      assert.equal(row.name, false, row.text);
      assert.equal(row.method, false, row.text);
    }
    await client.send("Emulation.setEmulatedMedia", { media: "screen" });

    const selected = await evaluate(client, `(() => {
      document.querySelector('[data-density-id="prusament_petg"] input').click();
      document.querySelector('[data-density-id="prusament_pla"] td:nth-child(2)').click();
      return document.querySelector('[data-density-id="prusament_pla"] input').checked;
    })()`);
    assert.equal(selected, true);
  });
});
