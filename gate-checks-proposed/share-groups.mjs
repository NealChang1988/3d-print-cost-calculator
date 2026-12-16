// Site: 3dprintcosting.com
// Date: 2026-12-16
// Acceptance item: 2
// A tool page has two share groups. Recommend links carry the plain page URL, with no result query.

export const name = "share-groups";
export const toolPagesOnly = true;

function decodedUrlParam(href) {
  const match = href.match(/[?&]url=([^&]*)/);
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

export async function check(page, ctx = {}) {
  if (ctx.toolPage === false) return [];
  const data = await page.evaluate(() => {
    const heads = [...document.querySelectorAll("h2, h3")].map((heading) => heading.textContent.trim());
    const recommend = [...document.querySelectorAll("h2, h3")].find((heading) => heading.textContent.trim().startsWith("Recommend this tool"));
    const box = recommend ? (recommend.closest("section, div") || recommend.parentElement) : null;
    const hrefs = box ? [...box.querySelectorAll("a")].map((anchor) => anchor.getAttribute("href") || "") : [];
    return { heads, hrefs };
  });
  const reasons = [];
  if (!data.heads.some((heading) => heading.startsWith("Take this"))) {
    reasons.push("missing a heading that starts with Take this");
  }
  if (!data.heads.some((heading) => heading.startsWith("Recommend this tool"))) {
    reasons.push("missing a Recommend this tool heading");
  }
  for (const href of data.hrefs) {
    if (href.startsWith("mailto:")) {
      const body = decodeURIComponent((href.split("body=")[1] || "").split("&")[0]);
      if (body.includes("?")) reasons.push("email share carries a query string");
    } else {
      const shared = decodedUrlParam(href);
      if (shared.includes("?")) reasons.push("recommend link carries a query string");
    }
  }
  return reasons;
}
