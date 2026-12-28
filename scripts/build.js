import { mkdir, readFile, writeFile, cp } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  CURRENCY_HINT,
  DISCLAIMER,
    FAILURE_HINT,
    FAQ_NUMBERS,
    FEEDBACK_EMAIL,
  DENSITY_DESCRIPTION,
  DENSITY_LEDE,
  DENSITY_LIMITS,
  GRIDFINITY_DESCRIPTION,
  GRIDFINITY_LEDE,
  STL_DESCRIPTION,
  STL_LEDE,
  HOME_DESCRIPTION,
  HOW_DENSITY,
  HOW_KEEP,
  HOW_PRICE,
  HOW_TIME,
  KWH_HINT,
  LEDE,
  MARKUP_NOTE,
  MARGIN_NOTE,
  PRICE_ALSO,
  PRICE_DESCRIPTION,
  PRICE_HINT,
  PRICE_LEDE,
  PRICE_LIMITS,
  PRIVACY,
  SLICER_HINT,
  SYNONYM_DESCRIPTION,
  TIME_HINT,
  SYNONYM_INTRO,
  SYNONYM_LEDE,
  TOOL_DENSITY,
  TOOL_DENSITY_TITLE,
  TOOL_GRIDFINITY,
  TOOL_GRIDFINITY_TITLE,
  TOOL_HOME,
  TOOL_PRICE,
  TOOL_STL,
  TOOL_STL_TITLE,
  TOOL_SYNONYM,
  WATT_HINT,
  WEAR_HINT,
  howMaterial,
} from "../src/copy.js";
import { DENSITY_DISCLAIMER, DENSITY_ROWS, UNIT_NOTE } from "../src/density.js";
import { WORKED } from "../src/examples.js";
import { faviconPng, iconPng, ogCard, ogPng } from "./png.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function normalizeSiteUrl(raw) {
  const value = raw || "http://127.0.0.1:8787";
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("SITE_URL must be an absolute http(s) URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("SITE_URL must be http or https");
  }
  if (url.username || url.password) throw new Error("SITE_URL must not include a password");
  if (url.pathname !== "/" && url.pathname !== "") {
    throw new Error("SITE_URL must be an origin without a path");
  }
  if (url.search || url.hash) throw new Error("SITE_URL must not include a query or hash");
  return url.origin;
}

function esc(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fill(template, map) {
  return template.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_, key) => {
    if (!Object.prototype.hasOwnProperty.call(map, key)) throw new Error(`Missing placeholder ${key}`);
    return esc(map[key]);
  });
}

export function beaconTag(token) {
  const value = String(token || "").trim();
  if (!value) return "";
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("CF_BEACON_TOKEN has unexpected characters");
  return `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${value}"}'></script>\n`;
}

const GA_MEASUREMENT_ID = "G-P8KFYX2TZ5";

function analyticsHead() {
  return `<script src="/early-units.js"></script>
  <script src="/analytics.js"></script>
  <script async src="https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}"></script>`;
}

function decodeEntities(text) {
  return String(text)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function visibleText(html) {
  return decodeEntities(String(html).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

export function faqItemsFromHtml(html) {
  const match = String(html).match(/<section class="faq"[^>]*>[\s\S]*?<\/section>/);
  if (!match) return [];
  const items = [];
  const parts = match[0].split(/<h3>/).slice(1);
  for (const part of parts) {
    const end = part.indexOf("</h3>");
    if (end < 0) continue;
    const question = visibleText(part.slice(0, end));
    const rest = part.slice(end + 5);
    const answer = visibleText(rest.split(/<\/section>/)[0]);
    if (question && answer) items.push({ question, answer });
  }
  return items;
}

function jsonLdScript(data) {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
}

export function toolJsonLd({ origin, path: pagePath, name, breadcrumbName, description, html, includeFaq = true }) {
  const url = `${origin}${pagePath}`;
  const crumbs = pagePath === "/"
    ? [{ "@type": "ListItem", position: 1, name: breadcrumbName, item: url }]
    : [
      { "@type": "ListItem", position: 1, name: TOOL_HOME, item: `${origin}/` },
      { "@type": "ListItem", position: 2, name: breadcrumbName, item: url },
    ];
  /** @type {any[]} */
  const blocks = [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name,
      url,
      description,
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "Any",
      inLanguage: "en",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: crumbs,
    },
  ];
  const faq = includeFaq ? faqItemsFromHtml(html) : [];
  if (faq.length) {
    blocks.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    });
  }
  return blocks.map(jsonLdScript).join("\n  ");
}

function recommendHtml(title, canonical) {
  const subject = encodeURIComponent(title);
  const url = encodeURIComponent(canonical);
  return `<section class="share-recommend" aria-labelledby="recommend-title">
    <h2 id="recommend-title">Recommend this tool</h2>
    <div class="actions">
      <a class="button" id="share-email" href="mailto:?subject=${subject}&amp;body=${url}">Email</a>
      <a class="button" id="share-reddit" target="_blank" rel="noopener noreferrer" href="https://www.reddit.com/submit?url=${url}&amp;title=${subject}">Reddit</a>
      <a class="button" id="share-x" target="_blank" rel="noopener noreferrer" href="https://x.com/intent/post?url=${url}&amp;text=${subject}">X</a>
      <button type="button" id="share-phone" hidden>Share from phone</button>
      <button type="button" id="share-copy-url">Copy tool link</button>
    </div>
  </section>`;
}

function workedSection(recommend) {
  const articles = WORKED.map((example) => `    <article class="worked-item" id="example-${example.id}">
      <h3>${esc(example.heading)}</h3>
      ${example.steps.map((step, index) => {
        const us = example.usSteps && example.usSteps[index] ? example.usSteps[index] : step;
        return `<p data-example-us="${esc(us)}" data-example-metric="${esc(step)}">${esc(us)}</p>`;
      }).join("\n      ")}
      <p><strong>${esc(example.priceLabel)}</strong></p>
      <button type="button" class="load-example" data-example="${example.id}">Load example ${example.id}</button>
    </article>`).join("\n");
  return `<section class="worked" id="worked-examples" aria-labelledby="worked-title">
    <h2 id="worked-title">Worked examples</h2>
    <p>${esc(SYNONYM_INTRO)}</p>
    ${articles}
  </section>
  <section class="faq" aria-labelledby="syn-faq-title">
    <h2 id="syn-faq-title">FAQ</h2>
    <h3>Why are these prices so exact?</h3>
    <p>They are practice numbers so you can check every line. They are not a quote and not a shop price.</p>
    <h3>Does resin use different math?</h3>
    <p>No. Example D only swaps grams for milliliters. Material, electricity, markup, and the suggested price use the same steps, and that example ends at $2.31.</p>
    <h3>Are my numbers sent anywhere?</h3>
    <p>${esc(FAQ_NUMBERS)}</p>
  </section>
  ${recommend}
  <p class="also"><a href="/3d-printing-price-calculator/">${esc(TOOL_PRICE)}</a></p>
  <p class="also"><a href="/filament-density-chart/">${esc(TOOL_DENSITY)}</a></p>`;
}

const TOOLS = [
  ["/", TOOL_HOME],
  ["/3d-printing-cost-calculator/", TOOL_SYNONYM],
  ["/3d-printing-price-calculator/", TOOL_PRICE],
  ["/filament-density-chart/", TOOL_DENSITY],
  ["/gridfinity-generator/", TOOL_GRIDFINITY],
  ["/stl-repair/", TOOL_STL],
];

function navHtml(self) {
  return TOOLS.map(([href, name]) => {
    const current = href === self ? ' aria-current="page"' : "";
    return `<a href="${href}"${current}>${esc(name)}</a>`;
  }).join("\n      ");
}

function densityRowsHtml() {
  let html = "";
  let group = "";
  for (const row of DENSITY_ROWS) {
    if (row.group !== group) {
      group = row.group;
      const label = group === "other" ? "Other filaments" : group;
      html += `          <tr class="group"><th colspan="5" scope="colgroup">${esc(label)}</th></tr>\n`;
    }
    const note = row.note ? `<p class="hint">${esc(row.note)}</p>` : "";
    html += `          <tr data-density-id="${esc(row.id)}">
            <td><input type="radio" name="density-row" value="${esc(row.id)}" aria-label="${esc(row.product)}"${row.id === "prusament_pla" ? " checked" : ""}></td>
            <td>${esc(row.product)}${note}</td>
            <td>${esc(row.densityDisplay)}</td>
            <td>${esc(row.method)}</td>
            <td><a href="${esc(row.source)}">Datasheet</a></td>
          </tr>\n`;
  }
  return html;
}

function chooseTail(html, kind, recommend) {
  if (kind === "home") {
    return html
      .replace(/<!--SYNONYM_AFTER-->[\s\S]*?<!--\/SYNONYM_AFTER-->/, "")
      .replaceAll("<!--HOME_AFTER-->", "")
      .replaceAll("<!--/HOME_AFTER-->", "")
      .replaceAll("{{RECOMMEND}}", recommend);
  }
  return html
    .replace(/<!--HOME_AFTER-->[\s\S]*?<!--\/HOME_AFTER-->/, workedSection(recommend))
    .replaceAll("<!--SYNONYM_AFTER-->", "")
    .replaceAll("<!--/SYNONYM_AFTER-->", "");
}

/**
 * @param {{ outDir?: string, siteUrl?: string, beaconToken?: string, production?: boolean }} [options]
 */
export async function buildSite(options = {}) {
  const { outDir = path.join(root, "dist"), siteUrl, beaconToken } = options;
  const production = options.production === true || process.argv.includes("--production") || process.env.NOINDEX === "false";
  const explicit = siteUrl || process.env.SITE_URL;
  if (!explicit && production) {
    throw new Error("SITE_URL is required for a production build (NOINDEX=false). Set SITE_URL=https://3dprintcosting.com before wrangler deploy.");
  }
  if (!explicit) {
    console.warn("SITE_URL is not set. Using http://127.0.0.1:8787 for canonical, sitemap, and og:image URLs.");
  }
  const origin = normalizeSiteUrl(explicit);
  const beacon = beaconTag(beaconToken ?? process.env.CF_BEACON_TOKEN ?? "");
  await mkdir(outDir, { recursive: true });
  await mkdir(path.join(outDir, "3d-printing-cost-calculator"), { recursive: true });
  await mkdir(path.join(outDir, "3d-printing-price-calculator"), { recursive: true });
  await mkdir(path.join(outDir, "filament-density-chart"), { recursive: true });
  await mkdir(path.join(outDir, "gridfinity-generator"), { recursive: true });
  await mkdir(path.join(outDir, "stl-repair"), { recursive: true });
  await mkdir(path.join(outDir, "privacy"), { recursive: true });
  await mkdir(path.join(outDir, "about"), { recursive: true });

  const template = await readFile(path.join(root, "src", "page.html"), "utf8");
  const shared = {
    LEDE,
    PRIVACY,
    DISCLAIMER,
    HOW_MATERIAL: howMaterial("filament"),
    HOW_TIME,
    HOW_KEEP,
    MARKUP_NOTE,
    MARGIN_NOTE,
    SLICER_HINT,
    KWH_HINT,
    WATT_HINT,
    FAILURE_HINT,
    WEAR_HINT,
    TIME_HINT,
    PRICE_HINT,
    CURRENCY_HINT,
    EMAIL: FEEDBACK_EMAIL,
    FAQ_NUMBERS,
    PRICE_ALSO,
    TOOL_DENSITY,
    TOOL_GRIDFINITY,
    TOOL_STL,
    TOOL_HOME,
    TOOL_SYNONYM,
    TOOL_PRICE,
    PRICE_LIMITS,
    DENSITY_LIMITS,
    DENSITY_DISCLAIMER,
    UNIT_NOTE,
    HOW_PRICE_1: HOW_PRICE[0],
    HOW_PRICE_2: HOW_PRICE[1],
    HOW_PRICE_3: HOW_PRICE[2],
    HOW_DENSITY_1: HOW_DENSITY[0],
    HOW_DENSITY_2: HOW_DENSITY[1],
    HOW_DENSITY_3: HOW_DENSITY[2],
  };
  const pages = [
    {
      file: "index.html",
      kind: "home",
      title: TOOL_HOME,
      description: HOME_DESCRIPTION,
      lede: LEDE,
      self: "/",
      canonical: `${origin}/`,
      otherHref: "/3d-printing-cost-calculator/",
      otherName: TOOL_SYNONYM,
      image: `${origin}/og.png`,
      homeJump: `<p class="also"><a href="/3d-printing-cost-calculator/">${esc(TOOL_SYNONYM)}</a></p>`,
      breadcrumbName: TOOL_HOME,
    },
    {
      file: "3d-printing-cost-calculator/index.html",
      kind: "synonym",
      title: TOOL_SYNONYM,
      description: SYNONYM_DESCRIPTION,
      lede: SYNONYM_LEDE,
      self: "/3d-printing-cost-calculator/",
      canonical: `${origin}/3d-printing-cost-calculator/`,
      otherHref: "/",
      otherName: TOOL_HOME,
      image: `${origin}/og-printing-cost.png`,
      homeJump: "",
      breadcrumbName: TOOL_SYNONYM,
    },
  ];
  for (const page of pages) {
    const recommend = recommendHtml(page.title, page.canonical);
    let html = fill(template.replaceAll("{{NAV}}", navHtml(page.self)).replaceAll("{{RECOMMEND}}", recommend).replaceAll("{{HOME_JUMP}}", page.homeJump || ""), {
      ...shared,
      TITLE: page.title,
      DESCRIPTION: page.description,
      LEDE: page.lede,
      CANONICAL: page.canonical,
      SELF: page.self,
      OTHER_HREF: page.otherHref,
      OTHER_NAME: page.otherName,
      OG_IMAGE: page.image,
    });
    html = chooseTail(html, page.kind, recommend).replace("<!--BEACON-->", beacon);
    html = html.replace("<!--JSONLD-->", toolJsonLd({
      origin,
      path: page.self,
      name: page.title,
      breadcrumbName: page.breadcrumbName,
      description: page.description,
      html,
    }));
    if (html.includes("{{")) throw new Error(`Unresolved placeholder in ${page.file}`);
    await writeFile(path.join(outDir, page.file), html);
  }

  const extraPages = [
    {
      file: "3d-printing-price-calculator/index.html",
      template: "price.html",
      title: TOOL_PRICE,
      description: PRICE_DESCRIPTION,
      lede: PRICE_LEDE,
      self: "/3d-printing-price-calculator/",
      image: `${origin}/og-price.png`,
      breadcrumbName: TOOL_PRICE,
    },
    {
      file: "filament-density-chart/index.html",
      template: "density.html",
      title: TOOL_DENSITY_TITLE,
      description: DENSITY_DESCRIPTION,
      lede: DENSITY_LEDE,
      self: "/filament-density-chart/",
      image: `${origin}/og-density.png`,
      breadcrumbName: TOOL_DENSITY,
    },
    {
      file: "gridfinity-generator/index.html",
      template: "gridfinity.html",
      title: TOOL_GRIDFINITY_TITLE,
      description: GRIDFINITY_DESCRIPTION,
      lede: GRIDFINITY_LEDE,
      self: "/gridfinity-generator/",
      image: `${origin}/og-gridfinity.png`,
      breadcrumbName: TOOL_GRIDFINITY,
      includeFaq: false,
    },
    {
      file: "stl-repair/index.html",
      template: "stl-repair.html",
      title: TOOL_STL_TITLE,
      description: STL_DESCRIPTION,
      lede: STL_LEDE,
      self: "/stl-repair/",
      image: `${origin}/og-stl-repair.png`,
      breadcrumbName: TOOL_STL,
      includeFaq: false,
    },
  ];
  for (const page of extraPages) {
    const source = await readFile(path.join(root, "src", page.template), "utf8");
    const canonical = `${origin}${page.self}`;
    let html = fill(source.replaceAll("{{NAV}}", navHtml(page.self)).replaceAll("{{RECOMMEND}}", recommendHtml(page.title, canonical)), {
      ...shared,
      TITLE: page.title,
      DESCRIPTION: page.description,
      LEDE: page.lede,
      CANONICAL: canonical,
      OG_IMAGE: page.image,
    });
    html = html.replace("<!--DENSITY_ROWS-->", densityRowsHtml()).replace("<!--BEACON-->", beacon);
    html = html.replace("<!--JSONLD-->", toolJsonLd({
      origin,
      path: page.self,
      name: page.title,
      breadcrumbName: page.breadcrumbName,
      description: page.description,
      html,
      includeFaq: page.includeFaq !== false,
    }));
    if (html.includes("{{")) throw new Error(`Unresolved placeholder in ${page.file}`);
    await writeFile(path.join(outDir, page.file), html);
  }

  for (const file of [
    "app.js", "calc.js", "copy.js", "examples.js", "styles.css", "price-calc.js", "price-app.js",
    "density.js", "density-app.js", "units.js", "store.js", "params.js", "fields.js", "ui.js",
    "sample.js", "cost-fields.js", "analytics.js", "early-units.js",
    "mesh.js", "zip.js", "gridfinity.js", "gridfinity-app.js", "viewer3d.js",
    "stl-repair-core.js", "stl-repair-app.js", "stl-repair-worker.js",
  ]) {
    await cp(path.join(root, "src", file), path.join(outDir, file));
  }
  await writeFile(path.join(outDir, "og.png"), ogPng());
  await writeFile(path.join(outDir, "og-printing-cost.png"), ogCard("3D PRINTING COST", "CALCULATOR"));
  await writeFile(path.join(outDir, "og-price.png"), ogCard("3D PRINTING PRICE", "CALCULATOR"));
  await writeFile(path.join(outDir, "og-density.png"), ogCard("FILAMENT DENSITY", "CHART"));
  await writeFile(path.join(outDir, "og-gridfinity.png"), ogCard("GRIDFINITY", "GENERATOR"));
  await writeFile(path.join(outDir, "og-stl-repair.png"), ogCard("STL REPAIR", "TOOL"));
  await writeFile(path.join(outDir, "icon-192.png"), iconPng(192));
  await writeFile(path.join(outDir, "icon-512.png"), iconPng(512));
  await writeFile(path.join(outDir, "icon-512-maskable.png"), iconPng(512, true));
  await writeFile(path.join(outDir, "apple-touch-icon.png"), iconPng(180));
  await writeFile(path.join(outDir, "manifest.webmanifest"), `${JSON.stringify({
    name: "3D Print Cost Calculator",
    short_name: "Print Cost",
    start_url: "/",
    display: "standalone",
    background_color: "#f3efe4",
    theme_color: "#0d5c56",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }, null, 2)}\n`);
  await writeFile(path.join(outDir, "favicon-32.png"), faviconPng());
  await writeFile(path.join(outDir, "favicon.svg"), `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="6" fill="#efe6d4"/>
  <rect x="6" y="8" width="20" height="4" rx="1" fill="#0d5c56"/>
  <rect x="9" y="14" width="14" height="4" rx="1" fill="#1c1915"/>
  <rect x="6" y="20" width="20" height="4" rx="1" fill="#0d5c56"/>
</svg>
`);
  await writeFile(path.join(outDir, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`);
  await writeFile(path.join(outDir, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${origin}/</loc></url>
  <url><loc>${origin}/3d-printing-cost-calculator/</loc></url>
  <url><loc>${origin}/3d-printing-price-calculator/</loc></url>
  <url><loc>${origin}/filament-density-chart/</loc></url>
  <url><loc>${origin}/gridfinity-generator/</loc></url>
  <url><loc>${origin}/stl-repair/</loc></url>
  <url><loc>${origin}/privacy/</loc></url>
  <url><loc>${origin}/about/</loc></url>
</urlset>
`);
  const footer = `<footer>
    <nav class="footer-nav" aria-label="Site">
      <a href="/gridfinity-generator/">Gridfinity Generator</a>
      <a href="/stl-repair/">STL Repair Tool</a>
      <a href="/privacy/">Privacy</a>
      <a href="/about/">About</a>
      <a href="mailto:${esc(FEEDBACK_EMAIL)}">Send feedback</a>
    </nav>
    <p>${esc(PRIVACY)}</p>
    <p>On a phone, you can add this site to your home screen from the browser menu.</p>
  </footer>`;
  /**
   * @param {{ title: string, description: string, canonical: string, main: string, robots?: string, file?: string }} page
   */
  function infoPage(page) {
    const { title, description, canonical, robots, main } = page;
    const image = `${origin}/og.png`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  ${robots ? `<meta name="robots" content="${esc(robots)}">` : ""}
  <link rel="canonical" href="${esc(canonical)}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:image" content="${esc(image)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:type" content="website">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${esc(image)}">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <meta name="theme-color" content="#0d5c56">
  <link rel="stylesheet" href="/styles.css">
  ${analyticsHead()}
  ${beacon}
</head>
<body>
  <header>
    <nav id="tool-nav" aria-label="Tools">
      ${navHtml("")}
    </nav>
  </header>
  <main>
    <h1>${esc(title)}</h1>
    ${main}
  </main>
  ${footer}
</body>
</html>
`;
  }
  await writeFile(path.join(outDir, "privacy", "index.html"), infoPage({
    title: "Privacy",
    description: "How 3D Print Cost Calculator handles the numbers you type, settings saved on this device, and page visits.",
    canonical: `${origin}/privacy/`,
    main: `<p>The numbers you type are calculated in your browser. They are not uploaded or stored on a server.</p>
    <p>Settings you choose to keep, such as your last inputs and your unit system, are saved only in this browser on this device. You can remove them with Reset defaults, or by clearing this site's data in your browser.</p>
    <p>A result link carries the numbers only inside the link you copy yourself. Nothing is sent unless you share that link.</p>
    <p>Page visits may be counted anonymously with Cloudflare Web Analytics. That count does not include the numbers you type.</p>
    <p>This site also uses Google Analytics 4 for anonymous usage analytics. Google Analytics 4 does not collect personal data, and the numbers you type stay in this browser.</p>
    <p>There is no account and no form. ${esc(PRIVACY)}</p>
    <p>The site does not show ads today, but may show Google AdSense ads in the future. Google and its partners may then use cookies or similar technology to show and measure ads. You can manage or opt out of personalized ads in <a href="https://adssettings.google.com/">Google's ad settings</a>. This page will be updated before ads appear.</p>
    <p>Questions: <a href="mailto:${esc(FEEDBACK_EMAIL)}">Send feedback</a>.</p>`,
  }));
  await writeFile(path.join(outDir, "about", "index.html"), infoPage({
    title: "About",
    description: "Free browser calculators for 3D print cost, selling price, and filament density. Results are estimates.",
    canonical: `${origin}/about/`,
    main: `<p>This is a free set of calculators for 3D print cost, selling price, and filament density.</p>
    <ul class="plain">
      <li><a href="/">${esc(TOOL_HOME)}</a></li>
      <li><a href="/3d-printing-cost-calculator/">${esc(TOOL_SYNONYM)}</a></li>
      <li><a href="/3d-printing-price-calculator/">${esc(TOOL_PRICE)}</a></li>
      <li><a href="/filament-density-chart/">${esc(TOOL_DENSITY)}</a></li>
      <li><a href="/gridfinity-generator/">${esc(TOOL_GRIDFINITY)}</a></li>
      <li><a href="/stl-repair/">${esc(TOOL_STL)}</a></li>
    </ul>
    <p>The math runs in your browser. ${esc(PRIVACY)}</p>
    <p>${esc(DISCLAIMER)}</p>
    <p>This is a small independent project. It is not a company, and it is not affiliated with filament or printer makers.</p>
    <p>Questions: <a href="mailto:${esc(FEEDBACK_EMAIL)}">Send feedback</a>.</p>`,
  }));
  await writeFile(path.join(outDir, "404.html"), infoPage({
    title: "Page not found",
    description: "That page is not on 3D Print Cost Calculator.",
    canonical: `${origin}/`,
    robots: "noindex",
    main: `<p>That page is not here.</p>
    <p><a href="/">${esc(TOOL_HOME)}</a></p>`,
  }));
  return { outDir, origin };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  buildSite().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
