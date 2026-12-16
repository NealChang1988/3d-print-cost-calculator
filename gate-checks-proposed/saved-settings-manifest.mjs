// Site: 3dprintcosting.com
// Date: 2026-12-16
// Acceptance item: 3
// Tool pages say settings are saved on this device, offer Reset defaults, link a manifest, and do not prompt to install.

export const name = "saved-settings-manifest";
export const toolPagesOnly = true;

export async function check(page, ctx = {}) {
  if (ctx.toolPage === false) return [];
  const data = await page.evaluate(async () => {
    const texts = [];
    for (const script of document.scripts) {
      if (script.src) {
        try {
          texts.push(await (await fetch(script.src)).text());
        } catch {
          /* ignore a script that cannot be read */
        }
      } else {
        texts.push(script.textContent || "");
      }
    }
    return {
      text: document.body ? document.body.innerText : "",
      manifest: Boolean(document.querySelector('link[rel="manifest"]')),
      install: texts.join("\n").includes("beforeinstallprompt"),
    };
  });
  const reasons = [];
  if (!/saved on this device/i.test(data.text)) reasons.push("no note about saving on this device");
  if (!/Reset defaults/.test(data.text)) reasons.push("no Reset defaults control");
  if (!data.manifest) reasons.push("no manifest link");
  if (data.install) reasons.push("install prompt code is present");
  return reasons;
}
