// Date: 2026-12-16
// A radio or checkbox must not cover visible text in the same row.
// Run at a phone width and again with print media. No site-specific conditions.

export const name = "control-overlaps-text";

export async function check(page) {
  const reasons = await page.evaluate(() => {
    const found = [];
    const controls = [...document.querySelectorAll('input[type="radio"], input[type="checkbox"], [role="radio"], [role="checkbox"]')];

    function shown(el) {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }

    function overlaps(a, b) {
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return x > 1 && y > 1;
    }

    for (const control of controls) {
      if (!shown(control)) continue;
      const row = control.closest("tr, [role='row'], li") || control.parentElement;
      if (!row) continue;
      const box = control.getBoundingClientRect();
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      let hit = "";
      let node = walker.nextNode();
      while (node) {
        const current = node;
        node = walker.nextNode();
        if (control.contains(current)) continue;
        const text = (current.textContent || "").replace(/\s+/g, " ").trim();
        if (!text) continue;
        const parent = current.parentElement;
        if (!parent || !shown(parent)) continue;
        const range = document.createRange();
        range.selectNodeContents(current);
        for (const rect of range.getClientRects()) {
          if (rect.width > 0 && rect.height > 0 && overlaps(box, rect)) {
            hit = text.slice(0, 40);
            break;
          }
        }
        if (hit) break;
      }
      if (hit) found.push(`control covers "${hit}"`);
    }
    return found;
  });
  return reasons;
}
