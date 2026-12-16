// Site: 3dprintcosting.com
// Date: 2026-12-16
// Acceptance item: 5 (preview follow-up)
// A pressed toggle must look different from the unpressed one.

export const name = "pressed-toggle-style";
export const toolPagesOnly = true;

export async function check(page, ctx = {}) {
  if (ctx.toolPage === false) return [];
  const same = await page.evaluate(() => {
    const reasons = [];
    for (const group of document.querySelectorAll('[role="group"]')) {
      const pressed = group.querySelector('[aria-pressed="true"]');
      const idle = group.querySelector('[aria-pressed="false"]');
      if (!pressed || !idle) continue;
      const on = getComputedStyle(pressed);
      const off = getComputedStyle(idle);
      if (on.backgroundColor === off.backgroundColor && on.color === off.color && on.borderTopColor === off.borderTopColor) {
        reasons.push("pressed control looks the same as the unpressed one");
      }
    }
    return reasons;
  });
  return same;
}
