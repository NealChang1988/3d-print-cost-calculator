// Site: 3dprintcosting.com
// Date: 2026-12-16
// Acceptance item: 7
// At a phone width, another tool link is visible without opening a menu.

export const name = "tools-one-tap";
export const viewports = ["mobile"];

export async function check(page) {
  const data = await page.evaluate(() => {
    const nav = document.querySelector("nav");
    if (!nav) return { visible: 0 };
    const visible = [...nav.querySelectorAll("a")].filter((anchor) => {
      const style = getComputedStyle(anchor);
      const rect = anchor.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.height >= 1 && rect.width >= 1;
    });
    return { visible: visible.length };
  });
  const reasons = [];
  if (data.visible < 2) reasons.push("another tool link is not visible without opening a menu");
  return reasons;
}
