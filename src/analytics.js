/* GA4 bootstrap and a safe event helper. Loaded as a classic same-origin script. */
// @ts-nocheck
(function () {
  var MEASUREMENT_ID = "G-P8KFYX2TZ5";
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  window.gtag = gtag;

  function cleanPageLocation() {
    return location.origin + location.pathname;
  }

  gtag("js", new Date());
  gtag("config", MEASUREMENT_ID, {
    anonymize_ip: true,
    send_page_view: true,
    page_location: cleanPageLocation(),
    page_path: location.pathname,
  });

  function toolPage() {
    var path = location.pathname.replace(/\/+$/, "") || "/";
    if (path === "/" || path === "/index.html") return "cost_calculator";
    if (path.indexOf("/3d-printing-cost-calculator") === 0) return "cost_examples";
    if (path.indexOf("/3d-printing-price-calculator") === 0) return "price_calculator";
    if (path.indexOf("/filament-density-chart") === 0) return "density_chart";
    if (path.indexOf("/privacy") === 0) return "privacy";
    if (path.indexOf("/about") === 0) return "about";
    return "other";
  }

  var ALLOWED = {
    unit_system: { us: true, metric: true },
    method: { email: true, reddit: true, x: true, native_share: true, copy_tool_url: true },
    mode: { filament: true, resin: true, calculate_cost: true, known_cost: true },
    example_id: { A: true, B: true, C: true, D: true, E: true },
    selection_type: { preset: true, custom: true },
  };

  window.trackEvent = function (name, params) {
    if (!name || typeof name !== "string" || !/^[a-z][a-z0-9_]*$/.test(name)) return;
    var payload = { tool_page: toolPage(), language: "en" };
    if (params && typeof params === "object") {
      Object.keys(params).forEach(function (key) {
        if (!Object.prototype.hasOwnProperty.call(ALLOWED, key)) return;
        var value = params[key];
        if (typeof value !== "string" || !ALLOWED[key][value]) return;
        payload[key] = value;
      });
    }
    gtag("event", name, payload);
  };
})();
