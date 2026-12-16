// Site: 3dprintcosting.com
// Date: 2026-12-16
// Checker item 15. An empty field must not look invalid before the visitor types.

export const name = "empty-field-not-invalid";

export async function check(page) {
  const reasons = await page.evaluate(() => {
    const found = [];
    for (const node of document.querySelectorAll("input, textarea")) {
      const input = /** @type {HTMLInputElement} */ (node);
      if (input.hidden || input.disabled || input.type === "radio" || input.type === "checkbox") continue;
      const style = getComputedStyle(input);
      if (style.display === "none" || style.visibility === "hidden") continue;
      if (String(input.value || "").trim() !== "") continue;
      const box = input.getBoundingClientRect();
      if (box.width < 1 || box.height < 1) continue;
      const field = input.closest(".field, .form-field, [data-field]") || input.parentElement;
      const invalid = input.getAttribute("aria-invalid") === "true"
        || (field && (field.classList.contains("is-error") || field.classList.contains("error") || field.classList.contains("invalid")));
      if (invalid) found.push(`empty field ${input.id || input.name || "input"} is already marked invalid`);
    }
    return found;
  });
  return reasons;
}
