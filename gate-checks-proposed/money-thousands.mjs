// Site: 3dprintcosting.com
// Date: 2026-12-16
// Checker item 5. Money of 1000 or more needs a thousands separator.

export const name = "money-thousands";

export async function check(page) {
  const reasons = await page.evaluate(() => {
    const text = document.body ? document.body.innerText : "";
    const bare = text.match(/(?:US\$|CA\$|A\$|NT\$|\$|€|£)\s?\d{4,}(?:\.\d+)?/g) || [];
    return bare.map((amount) => `money amount ${amount} has no thousands separator`);
  });
  return reasons;
}
