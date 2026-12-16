// Site: 3dprintcosting.com
// Date: 2026-12-16
// Checker recheck item 3. A visible link in the main content should not use the browser's default link color.

export const name = "default-link-color";

export async function check(page) {
  return page.evaluate(() => {
    const main = document.querySelector("main");
    if (!main) return [];
    const defaults = new Set(["rgb(0, 0, 238)", "rgb(85, 26, 139)"]);
    const reasons = [];
    for (const link of main.querySelectorAll("a")) {
      const style = getComputedStyle(link);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const rect = link.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (!defaults.has(style.color)) continue;
      const label = (link.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80);
      reasons.push(`link "${label}" uses the browser default link color ${style.color}`);
      if (reasons.length >= 8) break;
    }
    return reasons;
  });
}
