/* GA4 bootstrap and a safe event helper. Loaded as a classic same-origin script. */
// @ts-nocheck
(function () {
  var MEASUREMENT_ID = "G-P8KFYX2TZ5";
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  window.gtag = gtag;
  gtag("consent", "default", {
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    analytics_storage: "granted",
  });

  function stripUrl(href) {
    if (!href) return "";
    try {
      var url = new URL(href, location.origin);
      return url.origin + url.pathname;
    } catch (error) {
      return "";
    }
  }

  function cleanPageLocation() {
    return location.origin + location.pathname;
  }

  function cleanReferrer() {
    return stripUrl(document.referrer);
  }

  function isCollectUrl(url) {
    return /\/g\/collect(?:\?|$)/.test(String(url || ""));
  }

  function sanitizeCollectUrl(url) {
    try {
      var parsed = new URL(String(url), location.origin);
      if (parsed.searchParams.has("dl")) parsed.searchParams.set("dl", stripUrl(parsed.searchParams.get("dl")));
      if (parsed.searchParams.has("dr")) parsed.searchParams.set("dr", stripUrl(parsed.searchParams.get("dr")));
      return parsed.toString();
    } catch (error) {
      return url;
    }
  }

  function sanitizeCollectBody(body) {
    if (body == null) return body;
    if (typeof body !== "string") return body;
    return body.split(/\r?\n/).map(function (line) {
      if (!line) return line;
      try {
        var params = new URLSearchParams(line);
        var changed = false;
        if (params.has("dl")) {
          params.set("dl", stripUrl(params.get("dl")));
          changed = true;
        }
        if (params.has("dr")) {
          params.set("dr", stripUrl(params.get("dr")));
          changed = true;
        }
        return changed ? params.toString() : line;
      } catch (error) {
        return line;
      }
    }).join("\n");
  }

  function installCollectGuard() {
    if (typeof navigator.sendBeacon === "function") {
      var originalBeacon = navigator.sendBeacon.bind(navigator);
      navigator.sendBeacon = function (url, data) {
        if (isCollectUrl(url)) return originalBeacon(sanitizeCollectUrl(url), sanitizeCollectBody(data));
        return originalBeacon(url, data);
      };
    }
    if (typeof window.fetch === "function") {
      var originalFetch = window.fetch.bind(window);
      window.fetch = function (input, init) {
        var url = typeof input === "string" ? input : input && input.url;
        if (!isCollectUrl(url)) return originalFetch(input, init);
        var nextInit = init ? Object.assign({}, init) : {};
        if (nextInit.body) nextInit.body = sanitizeCollectBody(nextInit.body);
        if (typeof input === "string") return originalFetch(sanitizeCollectUrl(input), nextInit);
        return originalFetch(sanitizeCollectUrl(url), nextInit);
      };
    }
    var xhrOpen = XMLHttpRequest.prototype.open;
    var xhrSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      var nextUrl = isCollectUrl(url) ? sanitizeCollectUrl(url) : url;
      this.__gaCollect = isCollectUrl(url);
      return xhrOpen.call(this, method, nextUrl);
    };
    XMLHttpRequest.prototype.send = function (body) {
      return xhrSend.call(this, this.__gaCollect ? sanitizeCollectBody(body) : body);
    };
  }

  installCollectGuard();

  var pageLocation = cleanPageLocation();
  var pageReferrer = cleanReferrer();
  gtag("set", {
    page_location: pageLocation,
    page_path: location.pathname,
    page_referrer: pageReferrer,
  });
  gtag("js", new Date());
  gtag("config", MEASUREMENT_ID, {
    anonymize_ip: true,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    send_page_view: true,
    page_location: pageLocation,
    page_path: location.pathname,
    page_referrer: pageReferrer,
  });

  function toolPage() {
    var path = location.pathname.replace(/\/+$/, "") || "/";
    if (path === "/" || path === "/index.html") return "cost_calculator";
    if (path.indexOf("/3d-printing-cost-calculator") === 0) return "cost_examples";
    if (path.indexOf("/3d-printing-price-calculator") === 0) return "price_calculator";
    if (path.indexOf("/filament-density-chart") === 0) return "density_chart";
    if (path.indexOf("/gridfinity-generator") === 0) return "gridfinity";
    if (path.indexOf("/stl-repair") === 0) return "stl_repair";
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
    var payload = {
      tool_page: toolPage(),
      site_language: "en",
    };
    gtag("set", {
      page_location: cleanPageLocation(),
      page_path: location.pathname,
      page_referrer: cleanReferrer(),
    });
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
