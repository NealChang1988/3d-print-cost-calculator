// Site: 3dprintcosting.com
// Date: 2026-12-16
// Checker item 3. An example in a hint should use the unit selected beside it.

export const name = "hint-unit-mismatch";

export async function check(page) {
  const reasons = await page.evaluate(() => {
    const found = [];
    const metric = /\b\d+(?:\.\d+)?\s?(?:g|kg|ml)\b/;
    const us = /\b\d+(?:\.\d+)?\s?(?:oz|lb|fl oz)\b/;
    for (const select of document.querySelectorAll("select")) {
      const style = getComputedStyle(select);
      if (style.display === "none") continue;
      const unit = (select.selectedOptions[0] && select.selectedOptions[0].textContent || "").trim().toLowerCase();
      const field = select.closest(".field") || select.parentElement;
      if (!field) continue;
      const hint = [...field.querySelectorAll("p, .hint")].map((node) => node.textContent || "").join(" ");
      const example = hint.match(/for example[^.]*/i);
      if (!example) continue;
      const sentence = example[0];
      if ((unit === "oz" || unit === "lb" || unit === "fl oz") && metric.test(sentence) && !us.test(sentence)) {
        found.push(`hint example uses a metric unit while ${unit} is selected`);
      }
      if ((unit === "g" || unit === "kg" || unit === "ml") && us.test(sentence) && !metric.test(sentence)) {
        found.push(`hint example uses a US unit while ${unit} is selected`);
      }
    }
    return found;
  });
  return reasons;
}
