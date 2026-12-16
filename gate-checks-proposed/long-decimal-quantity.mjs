// Site: 3dprintcosting.com
// Date: 2026-12-16
// Checker item 2. A shown weight or volume should not keep more than 3 decimal places.
// A unit followed by "/" is a rate, such as oz/in³ or g/cm³, and is not a weight.

export const name = "long-decimal-quantity";

const LONG_QUANTITY = /\d+\.\d{4,}\s?(?:fl oz|g|kg|oz|lb|ml|in³|cm³)\b(?!\/)/g;

export function findLongQuantities(text) {
  const found = [];
  const source = String(text || "");
  for (const match of source.matchAll(LONG_QUANTITY)) {
    const before = source.slice(Math.max(0, match.index - 16), match.index);
    if (before.includes("=")) continue;
    found.push(`quantity ${match[0]} has more than 3 decimal places`);
    if (found.length >= 8) break;
  }
  return found;
}

export async function check(page) {
  const text = await page.evaluate(() => (document.body ? document.body.innerText : ""));
  return findLongQuantities(text);
}
