// Site: 3dprintcosting.com
// Date: 2026-12-16
// Acceptance item: 4
// A tool page shows a calculated result on first load, before the visitor types.

export const name = "result-on-first-load";
export const toolPagesOnly = true;

export async function check(page, ctx = {}) {
  if (ctx.toolPage === false) return [];
  const data = await page.evaluate(() => {
    const node = /** @type {HTMLElement | null} */ (document.querySelector("#result-body") || document.querySelector(".results"));
    return { body: node ? node.innerText : "" };
  });
  const reasons = [];
  if (!/\d/.test(data.body)) reasons.push("tool page does not show a result on first load");
  if (/Nothing is calculated until they are filled in/.test(data.body)) {
    reasons.push("result area still says nothing is calculated");
  }
  return reasons;
}
