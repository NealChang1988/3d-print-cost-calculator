// Site: 3dprintcosting.com
// Date: 2026-12-16
// Acceptance item: 1
// Every page has a footer that links to a privacy page, an about page, and a mailto contact.

export const name = "footer-privacy-about";

export async function check(page) {
  const data = await page.evaluate(() => {
    const footer = document.querySelector("footer");
    if (!footer) return { footer: false, links: [] };
    return {
      footer: true,
      links: [...footer.querySelectorAll("a")].map((anchor) => anchor.getAttribute("href") || ""),
    };
  });
  const reasons = [];
  if (!data.footer) reasons.push("page has no footer");
  else {
    if (!data.links.some((href) => href.includes("/privacy"))) reasons.push("footer does not link to privacy");
    if (!data.links.some((href) => href.includes("/about"))) reasons.push("footer does not link to about");
    if (!data.links.some((href) => href.startsWith("mailto:"))) reasons.push("footer has no mailto link");
  }
  return reasons;
}
