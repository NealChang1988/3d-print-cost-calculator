// @ts-nocheck
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildSite, faqItemsFromHtml } from "../scripts/build.js";
import { CONTENT_SECURITY_POLICY } from "../src/csp.js";
import { handle } from "../src/worker.js";
import {
  DENSITY_DESCRIPTION,
  HOME_DESCRIPTION,
  PRICE_DESCRIPTION,
  SYNONYM_DESCRIPTION,
  TOOL_DENSITY,
  TOOL_DENSITY_TITLE,
  TOOL_HOME,
  TOOL_PRICE,
  TOOL_SYNONYM,
} from "../src/copy.js";

const PAGES = [
  "index.html",
  "3d-printing-cost-calculator/index.html",
  "3d-printing-price-calculator/index.html",
  "filament-density-chart/index.html",
  "gridfinity-generator/index.html",
  "stl-repair/index.html",
  "privacy/index.html",
  "about/index.html",
];

const TOOLS = [
  {
    file: "index.html",
    path: "/",
    name: TOOL_HOME,
    crumb: TOOL_HOME,
    description: HOME_DESCRIPTION,
  },
  {
    file: "3d-printing-cost-calculator/index.html",
    path: "/3d-printing-cost-calculator/",
    name: TOOL_SYNONYM,
    crumb: TOOL_SYNONYM,
    description: SYNONYM_DESCRIPTION,
  },
  {
    file: "3d-printing-price-calculator/index.html",
    path: "/3d-printing-price-calculator/",
    name: TOOL_PRICE,
    crumb: TOOL_PRICE,
    description: PRICE_DESCRIPTION,
  },
  {
    file: "filament-density-chart/index.html",
    path: "/filament-density-chart/",
    name: TOOL_DENSITY_TITLE,
    crumb: TOOL_DENSITY,
    description: DENSITY_DESCRIPTION,
  },
];

function jsonLdBlocks(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((match) => JSON.parse(match[1]));
}

async function built(siteUrl = "https://calc.example") {
  const outDir = await mkdtemp(path.join(tmpdir(), "3dprint-pilot-"));
  await buildSite({ outDir, siteUrl });
  return outDir;
}

test("every page loads GA4 G-P8KFYX2TZ5 from analytics.js", async () => {
  const outDir = await built();
  for (const file of [...PAGES, "404.html"]) {
    const html = await readFile(path.join(outDir, file), "utf8");
    assert.match(html, /src="\/analytics\.js"/, file);
    assert.match(html, /src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-P8KFYX2TZ5"/, file);
    assert.match(html, /<script async src="https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-P8KFYX2TZ5"><\/script>/, file);
    assert.equal(/<script>(?!\s*<\/script>)/.test(html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, "")), false, file);
  }
  const analytics = await readFile(path.join(outDir, "analytics.js"), "utf8");
  assert.match(analytics, /G-P8KFYX2TZ5/);
  assert.match(analytics, /window\.dataLayer = window\.dataLayer \|\| \[\]/);
  assert.match(analytics, /function gtag\(\)/);
  assert.match(analytics, /window\.trackEvent/);
  assert.match(analytics, /site_language: "en"/);
  assert.match(analytics, /allow_google_signals: false/);
  assert.match(analytics, /allow_ad_personalization_signals: false/);
  assert.equal(/(^|[^_])language: "en"/.test(analytics), false);
  assert.match(analytics, /page_referrer/);
  const privacy = await readFile(path.join(outDir, "privacy", "index.html"), "utf8");
  assert.match(privacy, /Google Analytics 4/);
  assert.match(privacy, /anonymous usage analytics/);
  assert.match(privacy, /does not collect personal data/);
  assert.match(privacy, /stay in this browser/);
  assert.match(privacy, /Cloudflare Web Analytics/);
});

test("CSP allows GA4 and Cloudflare analytics without unsafe-inline", async () => {
  assert.match(CONTENT_SECURITY_POLICY, /default-src 'self'/);
  assert.match(CONTENT_SECURITY_POLICY, /script-src[^;]*https:\/\/www\.googletagmanager\.com/);
  assert.match(CONTENT_SECURITY_POLICY, /script-src[^;]*https:\/\/www\.google-analytics\.com/);
  assert.match(CONTENT_SECURITY_POLICY, /script-src[^;]*https:\/\/\*\.google-analytics\.com/);
  assert.match(CONTENT_SECURITY_POLICY, /script-src[^;]*https:\/\/\*\.analytics\.google\.com/);
  assert.match(CONTENT_SECURITY_POLICY, /script-src[^;]*https:\/\/static\.cloudflareinsights\.com/);
  assert.match(CONTENT_SECURITY_POLICY, /connect-src[^;]*https:\/\/www\.google-analytics\.com/);
  assert.match(CONTENT_SECURITY_POLICY, /connect-src[^;]*https:\/\/\*\.google-analytics\.com/);
  assert.match(CONTENT_SECURITY_POLICY, /connect-src[^;]*https:\/\/\*\.analytics\.google\.com/);
  assert.match(CONTENT_SECURITY_POLICY, /connect-src[^;]*https:\/\/www\.google\.com/);
  assert.match(CONTENT_SECURITY_POLICY, /img-src[^;]*https:\/\/www\.google-analytics\.com/);
  assert.match(CONTENT_SECURITY_POLICY, /img-src[^;]*https:\/\/www\.google\.com/);
  assert.equal(CONTENT_SECURITY_POLICY.includes("unsafe-inline"), false);
  assert.equal(CONTENT_SECURITY_POLICY.includes("unsafe-eval"), false);

  const page = await handle(new Request("https://example.com/"), {
    NOINDEX: "false",
    ASSETS: {
      async fetch() {
        return new Response("<p>ok</p>", { headers: { "content-type": "text/html; charset=utf-8" } });
      },
    },
  });
  const csp = page.headers.get("Content-Security-Policy") || "";
  assert.match(csp, /script-src[^;]*googletagmanager\.com/);
  assert.match(csp, /connect-src[^;]*google-analytics\.com/);
  assert.match(csp, /connect-src[^;]*https:\/\/www\.google\.com/);
  assert.equal(page.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(page.headers.get("Referrer-Policy"), "strict-origin");
  assert.equal(await page.text(), "<p>ok</p>");
});

function jsonLdTypes(node, types = []) {
  if (!node || typeof node !== "object") return types;
  if (Array.isArray(node)) {
    for (const item of node) jsonLdTypes(item, types);
    return types;
  }
  const value = node["@type"];
  if (Array.isArray(value)) types.push(...value);
  else if (value) types.push(value);
  for (const child of Object.values(node)) {
    if (child && typeof child === "object") jsonLdTypes(child, types);
  }
  return types;
}

test("JSON-LD on the four tool pages is valid and visible FAQ HTML remains", async () => {
  const origin = "https://3dprintcosting.com";
  const outDir = await built(origin);
  for (const tool of TOOLS) {
    const html = await readFile(path.join(outDir, tool.file), "utf8");
    const blocks = jsonLdBlocks(html);
    assert.ok(blocks.length >= 2, tool.file);
    const app = blocks.find((block) => block["@type"] === "WebApplication");
    const crumbs = blocks.find((block) => block["@type"] === "BreadcrumbList");
    assert.ok(app, tool.file);
    assert.equal(app.name, tool.name);
    assert.equal(app.url, `${origin}${tool.path}`);
    assert.equal(app.description, tool.description);
    assert.equal(app.applicationCategory, "UtilitiesApplication");
    assert.equal(app.operatingSystem, "Any");
    assert.equal(app.inLanguage, "en");
    assert.equal(app.isAccessibleForFree, true);
    assert.deepEqual(app.offers, { "@type": "Offer", price: "0", priceCurrency: "USD" });
    assert.ok(crumbs, tool.file);
    const items = crumbs.itemListElement;
    assert.equal(items[items.length - 1].name, tool.crumb);
    assert.equal(items[items.length - 1].item, `${origin}${tool.path}`);
    if (tool.path !== "/") {
      assert.equal(items[0].name, TOOL_HOME);
      assert.equal(items[0].item, `${origin}/`);
    }
    const visible = faqItemsFromHtml(html);
    assert.ok(visible.length > 0, tool.file);
    assert.match(html, /<section class="faq"/);
    assert.match(html, new RegExp(`<meta name="description" content="${tool.description.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}">`));
  }
});

test("built HTML has zero FAQPage and HowTo JSON-LD and keeps WebApplication on tool pages", async () => {
  const outDir = await built("https://3dprintcosting.com");
  const toolFiles = [
    "index.html",
    "3d-printing-cost-calculator/index.html",
    "3d-printing-price-calculator/index.html",
    "filament-density-chart/index.html",
    "gridfinity-generator/index.html",
    "stl-repair/index.html",
  ];
  for (const file of [...PAGES, "404.html"]) {
    const html = await readFile(path.join(outDir, file), "utf8");
    const types = jsonLdBlocks(html).flatMap((block) => jsonLdTypes(block));
    assert.equal(types.includes("FAQPage"), false, file);
    assert.equal(types.includes("HowTo"), false, file);
    if (toolFiles.includes(file)) {
      assert.equal(types.includes("WebApplication"), true, file);
    }
  }
});
