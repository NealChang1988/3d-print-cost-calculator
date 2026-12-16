// Site: 3dprintcosting.com
// Date: 2026-12-16
// Acceptance item: 6
// At a phone width, text is at least 16px, controls are at least 44px tall, and the page does not scroll sideways.

export const name = "type-and-tap-floor";
export const viewports = ["mobile"];

export async function check(page) {
  const reasons = await page.evaluate(() => {
    const found = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth + 1) found.push("page scrolls sideways");

    function hidden(el) {
      for (let node = el; node && node !== document.documentElement; node = node.parentElement) {
        if (node.hasAttribute("hidden")) return true;
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden") return true;
      }
      return false;
    }

    const seenText = new Set();
    for (const el of document.querySelectorAll("body *")) {
      if (hidden(el)) continue;
      if (el.closest("script, style")) continue;
      const direct = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
      if (!direct) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 16) {
        const key = `${el.tagName} ${size}`;
        if (!seenText.has(key)) {
          seenText.add(key);
          found.push(`text under 16px (${key})`);
        }
      }
      const style = getComputedStyle(el);
      if ((style.overflowX === "hidden" || style.overflowX === "clip") && el.scrollWidth > el.clientWidth + 2) {
        found.push(`text is cut off in ${el.tagName}`);
      }
    }

    for (const el of document.querySelectorAll("button, a, input, select, textarea, summary")) {
      if (hidden(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 && rect.height < 1) continue;
      let height = rect.height;
      if (el.matches('input[type="radio"], input[type="checkbox"]')) {
        const label = el.closest("label") || (el.id ? document.querySelector(`label[for="${el.id}"]`) : null);
        if (label) height = Math.max(height, label.getBoundingClientRect().height);
      }
      if (height < 44) {
        const name = el.id || el.getAttribute("aria-label") || el.textContent.trim().slice(0, 24) || el.tagName;
        found.push(`control under 44px (${name} ${Math.round(height)}px)`);
      }
    }
    return found.slice(0, 12);
  });
  return reasons;
}
