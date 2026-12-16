// Site: 3dprintcosting.com
// Date: 2026-12-16
// Checker item 2. A shown weight or volume should not keep more than 3 decimal places.

export const name = "long-decimal-quantity";

export async function check(page) {
  const reasons = await page.evaluate(() => {
    const text = document.body ? document.body.innerText : "";
    const pattern = /\d+\.\d{4,}\s?(?:g|kg|oz|lb|ml|fl oz|in³|cm³)\b/g;
    const found = [];
    for (const match of text.matchAll(pattern)) {
      const before = text.slice(Math.max(0, match.index - 16), match.index);
      if (before.includes("=")) continue;
      found.push(`quantity ${match[0]} has more than 3 decimal places`);
      if (found.length >= 8) break;
    }
    return found;
  });
  return reasons;
}
