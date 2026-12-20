export function canonicalUrl() {
  const link = /** @type {HTMLLinkElement | null} */ (document.querySelector('link[rel="canonical"]'));
  if (!link) return `${location.origin}${location.pathname}`;
  const url = new URL(link.href);
  url.search = "";
  url.hash = "";
  return url.href;
}

export function resultUrl(query) {
  const url = new URL(location.href);
  url.search = query ? `?${query}` : "";
  url.hash = "";
  return url.href;
}

export function track(name, params) {
  const fn = /** @type {any} */ (window).trackEvent;
  if (typeof fn === "function") fn(name, params);
}

let inputTimer = 0;
export function trackInputChange(mode) {
  window.clearTimeout(inputTimer);
  inputTimer = window.setTimeout(() => {
    track("calculator_input_change", mode ? { mode } : undefined);
  }, 1300);
}

export function wireRecommend(title) {
  const plain = canonicalUrl();
  const email = /** @type {HTMLAnchorElement | null} */ (document.getElementById("share-email"));
  const reddit = /** @type {HTMLAnchorElement | null} */ (document.getElementById("share-reddit"));
  const x = /** @type {HTMLAnchorElement | null} */ (document.getElementById("share-x"));
  if (email) {
    email.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(plain)}`;
    email.addEventListener("click", () => track("share_tool", { method: "email" }));
  }
  if (reddit) {
    reddit.href = `https://www.reddit.com/submit?url=${encodeURIComponent(plain)}&title=${encodeURIComponent(title)}`;
    reddit.addEventListener("click", () => track("share_tool", { method: "reddit" }));
  }
  if (x) {
    x.href = `https://x.com/intent/post?url=${encodeURIComponent(plain)}&text=${encodeURIComponent(title)}`;
    x.addEventListener("click", () => track("share_tool", { method: "x" }));
  }
  const phone = document.getElementById("share-phone");
  if (phone && typeof navigator.share === "function") {
    phone.hidden = false;
    phone.addEventListener("click", () => {
      track("share_tool", { method: "native_share" });
      navigator.share({ title, url: plain }).catch(() => {});
    });
  }
  const copyUrl = document.getElementById("share-copy-url");
  if (copyUrl) {
    copyUrl.addEventListener("click", () => {
      track("share_tool", { method: "copy_tool_url" });
      copyText(plain).catch(() => {});
    });
  }
}

export function setUnitPressed(system) {
  const us = document.getElementById("units-us");
  const metric = document.getElementById("units-metric");
  if (us) us.setAttribute("aria-pressed", system === "us" ? "true" : "false");
  if (metric) metric.setAttribute("aria-pressed", system === "metric" ? "true" : "false");
}

export function showJobButtons({ sample, empty }) {
  const note = document.getElementById("sample-note");
  const clear = document.getElementById("clear-refill");
  const load = document.getElementById("load-sample");
  if (note) note.hidden = !sample;
  if (clear) clear.hidden = Boolean(empty);
  if (load) load.hidden = Boolean(sample);
}

export async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("copy failed");
}

export async function withBusy(button, busyLabel, fn, doneLabel) {
  const label = button.dataset.label || button.textContent;
  button.dataset.label = label;
  button.dataset.busy = "1";
  button.disabled = true;
  button.textContent = busyLabel;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  let failed = false;
  try {
    await fn();
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    button.dataset.busy = "0";
    button.textContent = !failed && doneLabel ? doneLabel : label;
    button.disabled = false;
  }
  if (doneLabel) {
    const status = document.getElementById("copy-status");
    if (status) status.textContent = doneLabel;
    setTimeout(() => {
      if (button.dataset.busy === "1") return;
      button.textContent = label;
      if (status && status.textContent === doneLabel) status.textContent = "";
    }, 1500);
  }
}
